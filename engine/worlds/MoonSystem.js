import * as THREE from 'three';
import { randomStream } from '../../lib/testMode';
import {
    MOON_VISIBLE_SIZE_FACTOR, MOON_VISIBLE_SIZE_MIN, MOON_VISIBLE_SIZE_MAX_FACTOR, SELECTED_MOON_VISIBLE_MIN,
} from '../config';
import { makeTrailArc } from '../geometry/primitives';
import { buildMoonBody, fitShape, moonTextureUrl, applyProceduralSurface, orientMoon } from '../bodies/moon';
import { getCompressedMoonRadius, getCompressedMoonSpeed, getOrbitalInclination } from '../scale/compressedScale';
import { applySurfaceTexture } from './planetParts';
import { MOON_HD, MOON_BUMP } from '../materials/textureManifest';
import {
    defaultLoadTexture, applyBump, updateHalo, HD_MIN_TEXTURE_SIZE,
} from '../materials/planetSurface';

import { SHAPE_MODELS } from '../config';
import { defaultLoadShape } from '../geometry/shapeModel';

const finiteValues = (values) => values.filter((v) => Number.isFinite(v) && v > 0);

/**
 * Lunes autour d'une planète du système solaire. Chaque lune est un objet de l'API
 * (ou un simple { id } tant que ses données ne sont pas chargées) : les champs absents
 * prennent les valeurs de repli.
 */
export class MoonSystem {
    /** @param {{ loadTexture?: Function, maxTextureSize?: number }} ctx */
    constructor(ctx = {}) {
        this.ctx = ctx;
        this.entries = [];
        this.textureCache = {}; // id → texture photo (2K puis 4K), conservée entre deux reconstructions
        this.hdState = {};      // id → 'loading' | 'done' | 'failed'
        this.shapes = {};       // id → géométrie réelle partagée, ou 'loading' / 'failed'
        this.pendingSurfaces = []; // lunes sans photo : surface générée une par image (≈ 50 ms la première fois)
    }

    loadTexture(url, onLoad, onError) {
        (this.ctx.loadTexture ?? defaultLoadTexture)(url, onLoad, onError);
    }

    /**
     * Remplace les lunes affichées.
     * @param {{ hostEntry?: object, hostBody?: object, hostConfig?: object, moons?: object[],
     *           count?: number, selectedMoon?: string|null }} params
     *   hostEntry : entrée planète du monde solaire ; hostConfig : sa ligne de PLANET_DATA.
     */
    setMoons({ hostEntry, hostBody, hostConfig, moons = [], count = 0, selectedMoon = null } = {}) {
        this.clear();
        if (!hostEntry || !hostBody || !hostConfig || !moons.length) return;

        const base = moons.slice(0, count);
        const visible = selectedMoon && !base.some((m) => m.id === selectedMoon)
            ? [...base, moons.find((m) => m.id === selectedMoon)].filter(Boolean)
            : base;
        if (!visible.length) return;

        const axes = finiteValues(visible.map((m) => m.semimajorAxis));
        const periods = finiteValues(visible.map((m) => m.sideralOrbit));
        const minAxis = axes.length ? Math.min(...axes) : null;
        const maxAxis = axes.length ? Math.max(...axes) : null;
        const minPeriod = periods.length ? Math.min(...periods) : null;
        const maxPeriod = periods.length ? Math.max(...periods) : null;
        const hostSize = hostConfig.size;

        const random = randomStream(`moons:${hostBody.id}`); // même suite à chaque reconstruction (captures stables)
        visible.forEach((moon, i) => {
            const radius = getCompressedMoonRadius(moon.semimajorAxis, minAxis, maxAxis) ?? (hostSize * 2.8 + i * hostSize * 1.1);
            const orbitGroup = new THREE.Group();
            orbitGroup.rotation.x = getOrbitalInclination(moon, 0);
            hostEntry.group.add(orbitGroup);

            const physicalSize = moon.meanRadius && hostBody.meanRadius
                ? hostSize * (moon.meanRadius / hostBody.meanRadius)
                : Math.max(hostSize * 0.05, 0.025);
            const size = moon.id === selectedMoon
                ? Math.max(physicalSize, SELECTED_MOON_VISIBLE_MIN)
                : THREE.MathUtils.clamp(physicalSize * MOON_VISIBLE_SIZE_FACTOR, MOON_VISIBLE_SIZE_MIN, hostSize * MOON_VISIBLE_SIZE_MAX_FACTOR);

            const arc = makeTrailArc(radius, 0xd0d0d0, 0.3, true);
            orbitGroup.add(arc);
            const { mesh, halo } = buildMoonBody(moon, size); // même construction que le catalogue
            mesh.userData = { ...mesh.userData, type: 'moon', name: moon.id, parentName: hostBody.id };
            this.applyTexture(moon, mesh);
            this.applyShape(moon.id, mesh);
            orbitGroup.add(mesh);

            const angle = random() * Math.PI * 2;
            mesh.position.set(Math.cos(angle) * radius, 0, Math.sin(angle) * radius);
            orientMoon(mesh, moon.id, angle);
            this.entries.push({
                orbitGroup, mesh, arc, halo, angle, radius,
                speed: getCompressedMoonSpeed(moon.sideralOrbit, minPeriod, maxPeriod) ?? Math.max(0.04, 0.18 / (i + 1)),
                parentName: hostBody.id,
            });
        });
        hostEntry.group.updateWorldMatrix(true, true);
        if (selectedMoon) this.upgradeToHd(selectedMoon);
    }

    /** Carte 4K d'une lune (la Lune), chargée une fois à sa sélection ; remplace la 2K du cache. */
    upgradeToHd(id) {
        const url = MOON_HD[id];
        if (!url || this.hdState[id]) return;
        if ((this.ctx.maxTextureSize ?? HD_MIN_TEXTURE_SIZE) < HD_MIN_TEXTURE_SIZE) return;
        this.hdState[id] = 'loading';
        this.loadTexture(url, (tex) => {
            if (this.disposed) { tex.dispose(); return; }
            tex.userData.shared = true;
            const old = this.textureCache[id];
            this.textureCache[id] = tex;
            this.hdState[id] = 'done';
            const entry = this.getMoonEntry(id);
            if (entry) this.applyCached(entry.mesh, tex);
            if (old && old !== tex) old.dispose();
        }, () => { this.hdState[id] = 'failed'; });
    }

    /** Forme réelle (Phobos, Deimos) : géométrie partagée, mise à l'échelle du rayon affiché. */
    applyShape(id, mesh) {
        const url = SHAPE_MODELS[id];
        if (!url) return;
        const shape = this.shapes[id];
        if (shape?.isBufferGeometry) { this.useShape(mesh, shape); return; }
        if (shape) return; // en cours ou en échec : forme procédurale
        this.shapes[id] = 'loading';
        (this.ctx.loadShape ?? defaultLoadShape)(url, (geo) => {
            if (this.disposed) { geo.dispose(); return; }
            geo.userData.shared = true;
            this.shapes[id] = geo;
            const entry = this.getMoonEntry(id);
            if (entry) this.useShape(entry.mesh, geo);
        }, () => { this.shapes[id] = 'failed'; });
    }

    useShape(mesh, geo) {
        fitShape(mesh, geo);
    }

    applyCached(mesh, tex) {
        applySurfaceTexture(mesh.material, tex);
        applyBump(mesh.material, tex, MOON_BUMP);
    }

    /** Photo si la lune en a une (échec silencieux : la couleur dérivée de l'API reste), sinon surface procédurale. */
    applyTexture(moon, mesh) {
        const { id } = moon;
        const url = moonTextureUrl(id);
        if (!url) { this.pendingSurfaces.push({ moon, mesh }); return; }
        const cached = this.textureCache[id];
        if (cached) { this.applyCached(mesh, cached); return; }
        this.loadTexture(url, (tex) => {
            tex.userData.shared = true; // gardée en cache après la disparition de la lune
            if (this.disposed || this.textureCache[id]) { tex.dispose(); return; }
            this.textureCache[id] = tex;
            const entry = this.getMoonEntry(id);
            this.applyCached(entry?.mesh ?? mesh, tex);
        }, () => {});
    }

    getMoonEntry(id) {
        return this.entries.find((m) => m.mesh.userData.name === id) ?? null;
    }

    getInteractiveObjects() {
        return this.entries.map((m) => m.mesh);
    }

    update({ deltaFrames }, sunWorldPosition) {
        const next = this.pendingSurfaces.shift();
        if (next && this.entries.some((m) => m.mesh === next.mesh)) applyProceduralSurface(next.mesh, next.moon);
        this.entries.forEach((m) => {
            if (m.halo && sunWorldPosition) updateHalo(m.halo, sunWorldPosition);
            m.angle -= THREE.MathUtils.degToRad(m.speed) * deltaFrames;
            m.mesh.position.set(Math.cos(m.angle) * m.radius, 0, Math.sin(m.angle) * m.radius);
            m.arc.rotation.y = -m.angle;
            orientMoon(m.mesh, m.mesh.userData.name, m.angle, deltaFrames);
        });
    }

    clear() {
        this.pendingSurfaces = [];
        this.entries.forEach((m) => {
            m.orbitGroup.removeFromParent();
            if (!m.mesh.geometry.userData.shared) m.mesh.geometry.dispose();
            m.mesh.material.dispose();
            if (m.halo) { m.halo.geometry.dispose(); m.halo.material.dispose(); }
            m.arc.geometry.dispose(); m.arc.material.dispose();
        });
        this.entries = [];
    }

    dispose() {
        this.clear();
        this.disposed = true;
        Object.values(this.textureCache).forEach((tex) => tex.dispose());
        this.textureCache = {};
        Object.values(this.shapes).forEach((geo) => geo?.isBufferGeometry && geo.dispose());
        this.shapes = {};
    }
}
