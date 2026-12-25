import * as THREE from 'three';
import { equatorialToGalactic } from '../../lib/astro/coordinates';
import { ARMS, armAngle, modelToScene, SUN_MODEL, MODEL_UNIT_LY, SUN_TO_CENTER_LY } from '../geometry/milkyWayModel';
import { STAR_LAYER_COUNTS, STAR_LAYER_SIZES, starLayerChunks } from '../geometry/milkyWayStars';
import { pickOnScreen } from '../input/screenPick';
import { makeFixedSizePointsMaterial } from '../materials/fixedSizePoints';
import { disposeObject3D } from '../utils/dispose';
import { layerOpacities } from './milkyWayLod';
import { makeLabelSprite } from './neighborhoodLabels';

const FRAME_BUDGET_MS = 4;
const TEXTURE_EXTENT = 560; // unités du modèle (±56 000 al autour du centre)
const DUST_HEIGHT = 0.4; // unités du modèle (40 al au-dessus du plan)
const BASE_OPACITY = { background: 0.7 };
const SYSTEM_MARKER_SIZE = 6;
const SYSTEM_MARKER_SIZE_FAR = 2;
export const GALACTIC_CENTER = new THREE.Vector3(SUN_TO_CENTER_LY, 0, 0);

/** Téléphone : moins d'étoiles. */
function detectProfile() {
    if (typeof window === 'undefined') return 'desktop';
    const small = window.matchMedia?.('(max-width: 768px)')?.matches;
    const weak = typeof navigator !== 'undefined' && navigator.hardwareConcurrency > 0 && navigator.hardwareConcurrency <= 4;
    return small || weak ? 'mobile' : 'desktop';
}

/** Quadrilatère couvrant la texture (coordonnées du modèle), placé dans la scène par modelToScene. */
function makeModelPlane(texture, { additive, height = 0, renderOrder }) {
    const E = TEXTURE_EXTENT;
    const corners = [[-E, -E], [E, -E], [E, E], [-E, E]];
    const positions = new Float32Array(12), uvs = new Float32Array(8);
    corners.forEach(([x, z], i) => {
        const p = modelToScene(x, z, height);
        positions.set([p.x, p.y, p.z], i * 3);
        uvs.set([(x / E + 1) / 2, (1 - z / E) / 2], i * 2); // texture retournée (flipY)
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    geometry.computeBoundingSphere();
    const material = new THREE.MeshBasicMaterial({
        map: texture, transparent: true, depthWrite: false, side: THREE.DoubleSide,
        blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.renderOrder = renderOrder;
    return mesh;
}

/** Repères aux vraies coordonnées (al, repère de la scène). */
function landmarks() {
    const sky = (ra, dec, ly) => {
        const p = equatorialToGalactic(ra, dec, ly);
        return new THREE.Vector3(p.x, p.y, p.z);
    };
    const armLabel = (arm) => {
        const r = 400, t = armAngle(arm, r);
        const p = modelToScene(Math.cos(t) * r, Math.sin(t) * r);
        return { text: arm.name, position: new THREE.Vector3(p.x, p.y, p.z), group: 'labelsGalaxy' };
    };
    // Bras d'Orion : point de l'éperon local à 30 unités du Soleil le long de la couche « orion ».
    const s = 30, t = SUN_MODEL.theta + (s / SUN_MODEL.r) * 0.9, r = SUN_MODEL.r + s * 0.35;
    const orion = modelToScene(Math.cos(t) * r, Math.sin(t) * r);
    return [ // du plus important au moins important : en cas de chevauchement, le premier reste
        { text: 'Soleil', position: new THREE.Vector3(), group: 'sun' },
        { text: 'Sagittarius A*', position: GALACTIC_CENTER.clone(), group: 'labelsGalaxy' },
        ...ARMS.map(armLabel),
        { text: "Bras d'Orion", position: new THREE.Vector3(orion.x, 0, orion.z), group: 'labelsLocal' },
        { text: 'Pléiades', position: sky(56.75, 24.117, 444), group: 'labelsLocal' },
        { text: "Nébuleuse d'Orion", position: sky(83.822, -5.391, 1344), group: 'labelsLocal' },
        { text: 'Nébuleuse de la Carène', position: sky(161.265, -59.867, 7500), group: 'labelsLocal' },
        { text: 'Proxima du Centaure', position: sky(217.429, -62.68, 4.24), group: 'proxima' },
    ];
}

/**
 * La Voie lactée simulée, dans un seul espace continu à 1 unité = 1 al (origine au Soleil) :
 * lueur et poussière précalculées, étoiles résolues générées par tranches, systèmes NASA cliquables, repères.
 */
export class MilkyWayWorld {
    /**
     * @param {{ scene: THREE.Scene, sharedTextures: { starSprite: THREE.Texture }, loadTexture: Function }} ctx
     * @param {{ clock?: () => number, profile?: 'desktop'|'mobile', chunk?: number }} [options]
     */
    constructor(ctx, { clock = () => performance.now(), profile = detectProfile(), chunk = 500 } = {}) {
        this.ctx = ctx;
        this.clock = clock;
        this.profile = profile;
        this.chunkSize = chunk;
        this.root = new THREE.Group();
        this.root.visible = false;
        ctx.scene.add(this.root);
        this.layers = new Map();
        this.filled = {};
        this.chunksGenerated = 0;
        this.generator = null;
        this.disposed = false;
        this.systems = [];
        this.systemKey = '';
        this.systemPoints = null;
        this.systemPositions = new Float32Array(3);
        this.labelSprites = [];
        this.systemsShown = true;
        this.tmp = new THREE.Vector3();
    }

    build() {
        const { ctx } = this;
        this.glow = makeModelPlane(null, { additive: true, renderOrder: 0 });
        this.dust = makeModelPlane(null, { additive: false, height: DUST_HEIGHT, renderOrder: 3 });
        this.root.add(this.glow, this.dust);
        ctx.loadTexture('/textures/galaxy/glow.webp', (tex) => this.setPlaneTexture(this.glow, tex));
        ctx.loadTexture('/textures/galaxy/dust.webp', (tex) => this.setPlaneTexture(this.dust, tex));

        for (const [layer, count] of Object.entries(STAR_LAYER_COUNTS[this.profile])) {
            const geometry = new THREE.BufferGeometry();
            geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
            geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
            geometry.setDrawRange(0, 0);
            const points = new THREE.Points(geometry, makeFixedSizePointsMaterial({
                size: STAR_LAYER_SIZES[layer], map: ctx.sharedTextures.starSprite, opacity: BASE_OPACITY[layer] ?? 1,
            }));
            points.frustumCulled = false;
            points.renderOrder = 1;
            this.layers.set(layer, points);
            this.filled[layer] = 0;
            this.root.add(points);
        }
        this.generator = starLayerChunks({ profile: this.profile, chunk: this.chunkSize });

        const sgr = new THREE.Sprite(new THREE.SpriteMaterial({
            map: ctx.sharedTextures.starSprite, color: 0xfff2d0, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.7,
        }));
        sgr.scale.setScalar(14 * MODEL_UNIT_LY);
        sgr.position.copy(GALACTIC_CENTER);
        this.sgr = sgr;
        this.root.add(sgr);
        this.sunMarker = new THREE.Sprite(new THREE.SpriteMaterial({
            map: ctx.sharedTextures.starSprite, color: 0xffc861, blending: THREE.AdditiveBlending,
            depthWrite: false, sizeAttenuation: false,
        }));
        this.sunMarker.scale.setScalar(0.03);
        this.root.add(this.sunMarker);

        for (const mark of landmarks()) {
            const sprite = makeLabelSprite(mark.text);
            sprite.position.copy(mark.position);
            sprite.userData.group = mark.group;
            this.labelSprites.push(sprite);
            this.root.add(sprite);
        }
        this.rebuildSystemPoints();
        return this;
    }

    setPlaneTexture(plane, texture) {
        if (this.disposed) { texture.dispose?.(); return; }
        plane.material.map = texture;
        plane.material.needsUpdate = true;
    }

    layer(name) {
        return this.layers.get(name) ?? null;
    }

    /** Matériau d'une couche (étoiles, 'glow' ou 'dust'). */
    layerMaterial(name) {
        if (name === 'glow') return this.glow.material;
        if (name === 'dust') return this.dust.material;
        return this.layers.get(name)?.material ?? null;
    }

    layerCounts() {
        return { ...this.filled };
    }

    isComplete() {
        return this.generator === null;
    }

    /** Ajoute des tranches d'étoiles tant que le budget de l'image le permet. */
    generate() {
        if (!this.generator) return;
        const start = this.clock();
        do {
            const next = this.generator.next();
            if (next.done) { this.generator = null; return; }
            this.chunksGenerated++;
            const { layer, positions, colors } = next.value;
            if (!positions.length) continue;
            const points = this.layers.get(layer);
            const offset = this.filled[layer];
            const pos = points.geometry.attributes.position, col = points.geometry.attributes.color;
            pos.array.set(positions, offset * 3);
            col.array.set(colors, offset * 3);
            pos.addUpdateRange(offset * 3, positions.length);
            col.addUpdateRange(offset * 3, colors.length);
            pos.needsUpdate = true;
            col.needsUpdate = true;
            this.filled[layer] = offset + positions.length / 3;
            points.geometry.setDrawRange(0, this.filled[layer]);
        } while (this.clock() - start < FRAME_BUDGET_MS);
    }

    /**
     * @param {{ now: number }} frame
     * @param {THREE.PerspectiveCamera} camera
     * @param {{ distance: number }} view distance caméra–cible (al)
     */
    update(frame, camera, { distance } = {}) {
        if (this.disposed) return;
        this.generate();
        if (!camera) return;
        const o = layerOpacities(distance ?? camera.position.length());
        this.glow.material.opacity = o.glow;
        this.dust.material.opacity = o.dust;
        this.glow.visible = o.glow > 0;
        this.dust.visible = o.dust > 0;
        for (const [name, points] of this.layers) {
            const v = name === 'giants' ? o.disk : name === 'background' ? 1 : o[name];
            points.material.opacity = (BASE_OPACITY[name] ?? 1) * v;
            points.visible = v > 0;
        }
        for (const sprite of this.labelSprites) {
            const group = sprite.userData.group;
            const v = group === 'sun' ? 1 - o.hyg : o[group];
            sprite.material.opacity = v;
            sprite.visible = v > 0.01;
        }
        this.arrangeLabels(camera);
        this.systemsShown = o.systems > 0.01;
        this.systemPoints.material.opacity = o.systems;
        this.systemPoints.material.size = THREE.MathUtils.lerp(SYSTEM_MARKER_SIZE_FAR, SYSTEM_MARKER_SIZE, o.systems); // serrés, ils rapetissent
        this.systemPoints.visible = this.systemsShown;
        this.sunMarker.material.opacity = 1 - o.hyg;
        // halo de 1 400 al : vu de loin seulement (il remplirait l'écran de près)
        this.sgr.material.opacity = 0.7 * o.labelsGalaxy;
        this.sgr.visible = o.labelsGalaxy > 0;
        const background = this.layers.get('background');
        background.position.copy(camera.position);
        background.scale.setScalar(camera.far * 0.5);
    }

    /** Étiquette à droite du repère, sinon à gauche ; cachée si elle en recouvre une autre ou sort de l'écran. */
    arrangeLabels(camera) {
        const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
        const placed = [];
        const fits = ([x0, y0, x1, y1]) => x0 >= -1 && x1 <= 1
            && placed.every((p) => x1 < p[0] || x0 > p[2] || y1 < p[1] || y0 > p[3]);
        for (const sprite of this.labelSprites) {
            if (!sprite.visible) continue;
            const { x, y, z } = this.tmp.copy(sprite.position).project(camera);
            const width = sprite.scale.x / (tan * camera.aspect), half = sprite.scale.y / tan / 2;
            const gap = 1.6 * half / camera.aspect;
            const right = [x + gap, y - half, x + gap + width, y + half];
            const left = [x - gap - width, y - half, x - gap, y + half];
            const box = z > -1 && z < 1 ? [right, left].find(fits) : null;
            sprite.visible = !!box;
            if (!box) continue;
            placed.push(box);
            sprite.center.set(box === right ? -gap / width : 1 + gap / width, 0.5);
        }
    }

    /** Un point par système ayant une position galactique ; même liste → rien ne change. */
    setSystems(systems = []) {
        const usable = systems.filter((s) => s?.galactic);
        const key = usable.map((s) => `${s.id}:${s.galactic.x},${s.galactic.y},${s.galactic.z}`).join('|');
        if (key === this.systemKey) return;
        this.systemKey = key;
        this.systems = usable;
        this.rebuildSystemPoints();
    }

    systemCount() {
        return this.systems.length;
    }

    rebuildSystemPoints() {
        if (this.disposed) return;
        if (this.systemPoints) {
            this.systemPoints.removeFromParent();
            this.systemPoints.geometry.dispose();
        }
        const n = this.systems.length;
        // le Soleil en dernier : cliquable comme les autres systèmes
        const positions = new Float32Array((n + 1) * 3);
        const colors = new Float32Array(n * 3);
        const c = new THREE.Color();
        this.systems.forEach((s, i) => {
            positions.set([s.galactic.x, s.galactic.y, s.galactic.z], i * 3);
            c.set(s.starColor ?? '#ffffff').toArray(colors, i * 3);
        });
        this.systemPositions = positions;
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.BufferAttribute(positions.slice(0, n * 3), 3));
        geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        geometry.computeBoundingSphere();
        const material = this.systemPoints?.material ?? makeFixedSizePointsMaterial({
            size: SYSTEM_MARKER_SIZE, map: this.ctx.sharedTextures.starSprite,
        });
        this.systemPoints = new THREE.Points(geometry, material);
        this.systemPoints.renderOrder = 2;
        this.root.add(this.systemPoints);
    }

    /** Systèmes projetés à moins de `radiusPx` px CSS du curseur, du plus proche au plus lointain ; de très loin, le Soleil seul. */
    pickSystems(camera, cursor, viewport, radiusPx = 14) {
        const hits = pickOnScreen({ positions: this.systemPositions, camera, cursor, viewport, radiusPx });
        return hits.filter(({ index }) => this.systemsShown || !this.systems[index]).map(({ index, distPx }) => {
            const s = this.systems[index];
            if (!s) return { systemId: 'solar', name: 'Soleil', distanceLy: 0, distPx };
            return { systemId: s.id, name: s.name, distanceLy: s.distanceLy ?? Math.hypot(s.galactic.x, s.galactic.y, s.galactic.z), distPx };
        });
    }

    getSystemPosition(systemId) {
        if (systemId === 'solar') return new THREE.Vector3();
        const s = this.systems.find((x) => x.id === systemId);
        return s ? new THREE.Vector3(s.galactic.x, s.galactic.y, s.galactic.z) : null;
    }

    /** La prise passe par pickSystems (espace écran). */
    getInteractiveObjects() {
        return [];
    }

    setVisible(visible) {
        this.root.visible = visible;
    }

    dispose() {
        this.disposed = true;
        this.generator = null;
        this.root.removeFromParent();
        disposeObject3D(this.root);
        this.layers.clear();
        this.labelSprites = [];
        this.systemPoints = null;
    }
}
