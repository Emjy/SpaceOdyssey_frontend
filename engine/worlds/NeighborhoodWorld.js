import * as THREE from 'three';
import { bvToColor } from '../../lib/astro/coordinates';
import { NEIGHBORHOOD_RADIUS_LY } from '../config';
import { pickOnScreen } from '../input/screenPick';
import { disposeObject3D } from '../utils/dispose';
import { pickLabels, makeLabelSprite } from './neighborhoodLabels';

const MATCH_RADIUS_LY = 0.5;
const LABEL_REFRESH_FRAMES = 12;

/**
 * Voisinage solaire : étoiles HYG à moins de 100 al (un seul THREE.Points), appariées aux systèmes NASA
 * (les marqueurs des systèmes sont dans MilkyWayWorld). 1 unité de scène = 1 année-lumière, repère galactique (y = pôle nord).
 *
 * Entrée : { id, name, position, hasPlanets, systemId, distanceLy, spect, absmag }.
 */
const SUN_STAR = { id: 'hyg:0', name: 'Soleil', x: 0, y: 0, z: 0, absmag: 4.85, bv: 0.66, spect: 'G2V' };

export class NeighborhoodWorld {
    /** @param {{ scene: THREE.Scene, sharedTextures: { starSprite: THREE.Texture, selectionRing: THREE.Texture } }} ctx */
    constructor(ctx) {
        this.ctx = ctx;
        this.root = new THREE.Group();
        this.root.visible = false;
        ctx.scene.add(this.root);
        this.stars = [];
        this.systems = [];
        this.entries = [];
        this.byId = new Map();
        this.points = null;
        this.labels = new THREE.Group();
        this.root.add(this.labels);
        this.labelSprites = new Map();
        this.frameCount = 0;
        this.opacity = 1;
        this.labelOpacity = 1;
    }

    /** @param {{ stars?: object[], systems?: object[] }} data */
    setData({ stars, systems } = {}) {
        if (stars) this.stars = stars;
        if (systems) this.systems = systems;
        const before = this.entries.length;
        this.rebuildEntries();
        this.clearLabels(); // noms et positions ont pu changer : étiquettes recréées à la demande
        if (stars || this.entries.length !== before || !this.points) this.rebuildPoints();
        this.frameCount = 0;
    }

    rebuildEntries() {
        // Le Soleil existe même si le catalogue HYG n'a pas pu être chargé.
        const stars = this.stars.some((s) => s.id === 'hyg:0') ? this.stars : [SUN_STAR, ...this.stars];
        const entries = stars.map((s) => ({
            id: s.id,
            name: s.name,
            position: new THREE.Vector3(s.x, s.y, s.z),
            hasPlanets: s.id === 'hyg:0',
            systemId: s.id === 'hyg:0' ? 'solar' : null,
            distanceLy: Math.hypot(s.x, s.y, s.z),
            spect: s.spect ?? null,
            absmag: s.absmag ?? null,
            bv: s.bv ?? null,
            hd: s.hd ?? null,
            hip: s.hip ?? null,
            aliases: [],
        }));
        const byHd = new Map(entries.filter((e) => e.hd).map((e) => [e.hd, e]));
        const byHip = new Map(entries.filter((e) => e.hip).map((e) => [e.hip, e]));
        for (const sys of this.systems) {
            if (!sys.galactic || !(sys.distanceLy <= NEIGHBORHOOD_RADIUS_LY)) continue;
            const pos = new THREE.Vector3(sys.galactic.x, sys.galactic.y, sys.galactic.z);
            let match = (sys.hd && byHd.get(sys.hd)) || (sys.hip && byHip.get(sys.hip)) || null;
            if (match?.systemId) match = null; // étoile déjà prise (deux systèmes NASA de même HD) : entrée à part
            if (!match) {
                let best = MATCH_RADIUS_LY;
                for (const e of entries) {
                    const d = e.position.distanceTo(pos);
                    if (d < best && !e.systemId) { best = d; match = e; }
                }
            }
            if (match) {
                match.hasPlanets = true;
                match.systemId = sys.id;
                if (sys.name && sys.name !== match.name) match.aliases.push(sys.name); // trouvé aussi par son nom NASA
            } else {
                entries.push({
                    id: sys.id, name: sys.name, position: pos, hasPlanets: true, systemId: sys.id,
                    distanceLy: pos.length(), spect: null, absmag: null, bv: null, hd: sys.hd ?? null, hip: sys.hip ?? null, aliases: [],
                });
            }
        }
        this.entries = entries;
        this.byId = new Map(entries.map((e) => [e.id, e]));
    }

    rebuildPoints() {
        if (this.points) {
            this.points.removeFromParent();
            this.points.geometry.dispose();
        }
        const n = this.entries.length;
        const pos = new Float32Array(n * 3);
        const col = new Float32Array(n * 3);
        const c = new THREE.Color();
        this.entries.forEach((e, i) => {
            e.position.toArray(pos, i * 3);
            c.setHex(bvToColor(e.bv));
            // éclat : les étoiles lumineuses ressortent, les naines restent visibles
            const glow = e.absmag == null ? 0.8 : THREE.MathUtils.clamp(1.3 - e.absmag * 0.07, 0.35, 1.4);
            c.multiplyScalar(glow);
            c.toArray(col, i * 3);
        });
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        geometry.setAttribute('color', new THREE.BufferAttribute(col, 3));
        geometry.computeBoundingSphere();
        const material = this.points?.material ?? new THREE.PointsMaterial({
            size: 4, sizeAttenuation: false, vertexColors: true, map: this.ctx.sharedTextures.starSprite,
            transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        });
        this.points = new THREE.Points(geometry, material);
        this.points.visible = this.opacity > 0;
        this.points.userData = { type: 'neighborhood' };
        this.root.add(this.points);
    }

    /** Entrée par id d'étoile, ou par id de système NASA (recherche par nom d'hôte). */
    getStar(id) {
        return this.byId.get(id) ?? this.entries.find((e) => e.systemId === id) ?? null;
    }

    getEntries() {
        return this.entries;
    }

    /** Entrées pour la recherche par nom : une par étoile, le nom NASA d'un système apparié en alias. */
    getSearchEntries() {
        return this.entries.map((e) => ({ id: e.id, name: e.name, aliases: e.aliases }));
    }

    getInteractiveObjects() {
        return this.points ? [this.points] : [];
    }

    /**
     * Étoile sous le curseur, prise en px à l'écran : le lancer de rayon de Three.js a un seuil fixe
     * en années-lumière, trop large de près et inatteignable de loin.
     * @returns {{ entry: object, distPx: number, distance: number } | null} distance : à la caméra (al)
     */
    pickAt(camera, cursor, viewport, radiusPx = 10) {
        if (!this.points?.visible) return null;
        const positions = this.points.geometry.getAttribute('position').array;
        const hits = pickOnScreen({ positions, camera, cursor, viewport, radiusPx })
            .filter(({ distPx }, _, [first]) => distPx <= first.distPx + 1) // alignées : la plus proche de la caméra
            .map(({ index, distPx }) => ({ entry: this.entries[index], distPx, distance: this.entries[index].position.distanceTo(camera.position) }));
        return hits.sort((p, q) => p.distance - q.distance)[0] ?? null;
    }

    /** Étiquettes recalculées toutes les quelques images (coûteux sur 4 000 étoiles). */
    update(frame, camera) {
        if (!this.root.visible || !this.labels.visible || !camera) return;
        if (this.frameCount++ % LABEL_REFRESH_FRAMES !== 0) return;
        const shown = new Set(pickLabels(this.entries, camera).map((e) => e.id));
        for (const [id, sprite] of this.labelSprites) sprite.visible = shown.has(id);
        for (const id of shown) {
            if (this.labelSprites.has(id)) continue;
            const e = this.byId.get(id);
            const sprite = makeLabelSprite(e.name);
            sprite.userData.label = true;
            sprite.material.opacity = this.labelOpacity;
            sprite.position.copy(e.position);
            this.labels.add(sprite);
            this.labelSprites.set(id, sprite);
        }
    }

    clearLabels() {
        for (const sprite of this.labelSprites.values()) {
            sprite.removeFromParent();
            sprite.material.map?.dispose();
            sprite.material.dispose();
        }
        this.labelSprites.clear();
    }

    /** Fondu de la couche (étoiles et étiquettes) ; cachée à 0. */
    setOpacity(value, labels = 1) {
        this.opacity = value;
        this.labelOpacity = value * labels;
        if (this.points) {
            this.points.material.opacity = value;
            this.points.visible = value > 0;
        }
        this.labels.visible = this.labelOpacity > 0.01;
        for (const sprite of this.labelSprites.values()) sprite.material.opacity = this.labelOpacity;
    }

    setVisible(visible) {
        this.root.visible = visible;
        if (visible) this.frameCount = 0;
    }

    dispose() {
        this.root.removeFromParent();
        disposeObject3D(this.root);
        this.points = null;
        this.entries = [];
        this.byId.clear();
        this.labelSprites.clear();
    }
}
