import * as THREE from 'three';
import { getGalaxyBySelection } from '../../data/galaxies';
import { random } from '../../lib/testMode';
import { GALAXY_ROTATION_SPEED, GALAXY_HALO_ROTATION_SPEED, GALAXY_SUN_ORBIT_RADIUS } from '../config';
import { ARM_DEFINITIONS, getArmCenterPoint } from '../geometry/galaxyArms';
import { toGalaxyMap } from '../geometry/galacticMap';
import { NEIGHBORHOOD_RADIUS_LY } from '../config';
import { makeSphere } from '../geometry/primitives';
import { makeExternalGalaxyVignette, computeGalaxyPlaneSize } from '../materials/sprites';
import {
    GALAXY_PLANE_RADIUS,
    makeGalaxyMaskTexture,
    makeGalaxyAnnotationTexture,
    makeGalaxyEdgeVignetteTexture,
} from '../materials/galaxyOverlays';
import { disposeObject3D } from '../utils/dispose';

const ESC_COUNT = 500;
const FLOAT_COUNT = 160;
const DRAG_SPIN_FACTOR = 0.005;

function flatPlane(geometry, material, y = 0) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = y;
    return mesh;
}

/** Étoiles qui jaillissent du centre vers la caméra (effet de profondeur). */
function makeEscapingStars(starSprite) {
    const pos = new Float32Array(ESC_COUNT * 3);
    const vel = new Float32Array(ESC_COUNT * 3);
    const col = new Float32Array(ESC_COUNT * 3);
    for (let i = 0; i < ESC_COUNT; i++) {
        const r0 = random() * 18;
        const angle = random() * Math.PI * 2;
        const yInit = random() * 200;
        pos[i * 3] = Math.cos(angle) * r0;
        pos[i * 3 + 1] = yInit;
        pos[i * 3 + 2] = Math.sin(angle) * r0;
        const spd = 0.06 + Math.pow(random(), 1.5) * 0.14;
        vel[i * 3] = (random() - 0.5) * 0.008;
        vel[i * 3 + 1] = spd;
        vel[i * 3 + 2] = (random() - 0.5) * 0.008;
        const t = random();
        if (t < 0.5) { col[i * 3] = 1; col[i * 3 + 1] = 1; col[i * 3 + 2] = 1; }
        else if (t < 0.75) { col[i * 3] = 0.72; col[i * 3 + 1] = 0.86; col[i * 3 + 2] = 1; }
        else { col[i * 3] = 1; col[i * 3 + 1] = 0.94; col[i * 3 + 2] = 0.70; }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const points = new THREE.Points(geo, new THREE.PointsMaterial({
        map: starSprite, vertexColors: true, size: 0.55,
        sizeAttenuation: true, transparent: true, opacity: 0.90,
        depthWrite: false, alphaTest: 0.02,
    }));
    return { points, pos, vel };
}

/** Étoiles flottantes au-dessus du disque (parallaxe). */
function makeFloatingStars(starSprite) {
    const pos = new Float32Array(FLOAT_COUNT * 3);
    const phase = new Float32Array(FLOAT_COUNT);
    const amp = new Float32Array(FLOAT_COUNT);
    const col = new Float32Array(FLOAT_COUNT * 3);
    for (let i = 0; i < FLOAT_COUNT; i++) {
        const r = 15 + random() * 170;
        const a = random() * Math.PI * 2;
        pos[i * 3] = Math.cos(a) * r;
        pos[i * 3 + 1] = (random() - 0.5) * 55;
        pos[i * 3 + 2] = Math.sin(a) * r;
        phase[i] = random() * Math.PI * 2;
        amp[i] = 3 + random() * 12;
        const t = random();
        if (t < 0.5) { col[i * 3] = 1; col[i * 3 + 1] = 1; col[i * 3 + 2] = 1; }
        else if (t < 0.75) { col[i * 3] = 0.75; col[i * 3 + 1] = 0.88; col[i * 3 + 2] = 1; }
        else { col[i * 3] = 1; col[i * 3 + 1] = 0.92; col[i * 3 + 2] = 0.65; }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const points = new THREE.Points(geo, new THREE.PointsMaterial({
        map: starSprite, vertexColors: true, size: 0.38,
        sizeAttenuation: true, transparent: true, opacity: 0.70,
        depthWrite: false, alphaTest: 0.02,
    }));
    return { points, pos, phase, amp };
}

/**
 * Vue « Voie lactée » : image du disque annotée, étoiles décoratives et un marqueur
 * cliquable par système stellaire. Une galaxie externe remplace l'image et masque le reste.
 */
export class GalaxyWorld {
    /** @param {{ scene: THREE.Scene, camera: THREE.Camera, sharedTextures: { starSprite: THREE.Texture } }} ctx */
    constructor(ctx) {
        this.ctx = ctx;
        this.markers = {};
        this.isExternal = false;
        this.externalRequest = 0;
    }

    build() {
        const { scene, sharedTextures } = this.ctx;
        this.root = new THREE.Group();
        scene.add(this.root);
        this.disk = new THREE.Group();
        this.root.add(this.disk);

        this.milkyWayPlane = flatPlane(
            new THREE.CircleGeometry(GALAXY_PLANE_RADIUS, 128),
            new THREE.MeshBasicMaterial({
                map: new THREE.TextureLoader().load('/milkyway_background.jpg'),
                alphaMap: makeGalaxyMaskTexture(),
                transparent: true,
                depthWrite: false,
                side: THREE.DoubleSide,
            })
        );
        this.disk.add(this.milkyWayPlane);

        this.externalPlane = flatPlane(
            new THREE.PlaneGeometry(1, 1),
            new THREE.MeshBasicMaterial({
                transparent: true,
                depthWrite: false,
                side: THREE.DoubleSide,
                alphaMap: makeExternalGalaxyVignette(),
            }),
            0.02
        );
        this.externalPlane.visible = false;
        this.disk.add(this.externalPlane);

        const sunPoint = getArmCenterPoint(ARM_DEFINITIONS[0], GALAXY_SUN_ORBIT_RADIUS);
        this.annotationPlane = flatPlane(
            new THREE.PlaneGeometry(GALAXY_PLANE_RADIUS * 2, GALAXY_PLANE_RADIUS * 2),
            new THREE.MeshBasicMaterial({
                map: makeGalaxyAnnotationTexture(sunPoint), transparent: true, depthWrite: false, side: THREE.DoubleSide,
            }),
            0.05
        );
        this.disk.add(this.annotationPlane);

        this.edgeVignettePlane = flatPlane(
            new THREE.PlaneGeometry(GALAXY_PLANE_RADIUS * 2.6, GALAXY_PLANE_RADIUS * 2.6),
            new THREE.MeshBasicMaterial({
                map: makeGalaxyEdgeVignetteTexture(), transparent: true, depthWrite: false,
                side: THREE.DoubleSide, blending: THREE.NormalBlending,
            }),
            0.06
        );
        this.disk.add(this.edgeVignettePlane);

        this.halo = new THREE.Group();
        this.root.add(this.halo);

        const esc = makeEscapingStars(sharedTextures.starSprite);
        this.escStars = esc.points;
        this.escPos = esc.pos;
        this.escVel = esc.vel;
        this.root.add(this.escStars);

        const float = makeFloatingStars(sharedTextures.starSprite);
        this.floatStars = float.points;
        this.floatPos = float.pos;
        this.floatPhase = float.phase;
        this.floatAmp = float.amp;
        this.root.add(this.floatStars);

        this.sun = makeSphere(0.9, '#fff3b0', '#ffcf66', 20);
        this.sun.position.set(sunPoint.x, 0.16, sunPoint.z);
        this.sun.userData = { type: 'galaxy-star', systemId: 'solar', label: 'Soleil' };
        this.disk.add(this.sun);
        this.markers.solar = this.sun;

        this.markerGeometry = new THREE.SphereGeometry(0.75, 16, 16);
        return this;
    }

    /** Ajoute un marqueur par système encore absent (les données NASA arrivent après le montage). */
    addStarMarkers(systems = []) {
        systems.forEach((sys) => {
            if (this.markers[sys.id]) return;
            // Pas de position inventée ; les systèmes proches vivent dans le voisinage solaire.
            if (!sys.galactic || !(sys.distanceLy > NEIGHBORHOOD_RADIUS_LY)) return;
            const pt = toGalaxyMap(sys.galactic, { x: this.sun.position.x, z: this.sun.position.z }, { x: 0, z: 0 });
            const star = new THREE.Mesh(this.markerGeometry, new THREE.MeshPhongMaterial({
                color: new THREE.Color(sys.starColor),
                emissive: new THREE.Color(sys.starColor),
                emissiveIntensity: 1.0,
                specular: new THREE.Color(0x2a2a3e),
                shininess: 18,
                transparent: true,
                opacity: 1.0,
            }));
            star.position.set(pt.x, 0.12, pt.z);
            star.userData = { type: 'galaxy-star', systemId: sys.id, label: sys.name };
            star.visible = this.sun.visible;
            this.disk.add(star);
            this.markers[sys.id] = star;
        });
    }

    /** @param {string} systemId `'solar'` pour le Soleil */
    getStarMarker(systemId) {
        return this.markers[systemId] ?? null;
    }

    /** Applique la texture du Soleil (chargée par le système solaire) au marqueur galactique. */
    setSunTexture(tex) {
        const mat = this.sun.material;
        const old = mat.map;
        if (old && old !== tex && old.userData?.shared) old.dispose(); // remplacée après une reconstruction
        mat.map = tex;
        mat.emissiveMap = tex;
        mat.color.set(0xffffff);
        mat.emissive.set(0xffffff);
        mat.emissiveIntensity = 1.9;
        mat.needsUpdate = true;
    }

    /** Galaxie affichée : Voie lactée annotée, ou image d'une galaxie externe. */
    setSelection({ selectedMilkyWay, externalGalaxy = null, galaxies = [] } = {}) {
        const galaxy = externalGalaxy ?? getGalaxyBySelection(selectedMilkyWay, galaxies);
        const isExternal = !!galaxy && galaxy.id !== 'milkyway';
        this.isExternal = isExternal;
        const request = ++this.externalRequest;

        this.milkyWayPlane.visible = !isExternal;
        const plane = this.externalPlane;
        if (isExternal && galaxy.image) {
            plane.visible = false;
            new THREE.TextureLoader().load(galaxy.image, (tex) => {
                if (request !== this.externalRequest || !this.root) { tex.dispose(); return; }
                const aspect = tex.image.naturalWidth / tex.image.naturalHeight || 1;
                const h = computeGalaxyPlaneSize(this.ctx.camera).h * 0.8;
                plane.geometry.dispose();
                plane.geometry = new THREE.PlaneGeometry(h * aspect, h);
                plane.userData.imageAspect = aspect;
                const oldVignette = plane.material.alphaMap;
                plane.material.alphaMap = makeExternalGalaxyVignette(aspect);
                if (oldVignette) oldVignette.dispose();
                tex.center.set(0.5, 0.5);
                plane.material.map = tex;
                plane.material.needsUpdate = true;
                plane.visible = true;
            });
        } else {
            if (plane.material.map) {
                plane.material.map.dispose();
                plane.material.map = null;
                plane.material.needsUpdate = true;
            }
            plane.visible = false;
        }
        this.annotationPlane.visible = !isExternal;
        this.edgeVignettePlane.visible = !isExternal;
        this.floatStars.visible = !isExternal;
        this.escStars.visible = !isExternal;
        Object.values(this.markers).forEach((star) => { star.visible = !isExternal; });
    }

    /** Rotation du disque au glisser (px horizontaux). Sans effet sur une galaxie externe. */
    spinBy(deltaX) {
        if (this.isExternal || !deltaX) return;
        this.disk.rotation.y += deltaX * DRAG_SPIN_FACTOR;
    }

    update({ now, deltaFrames }) {
        if (!this.isExternal) {
            this.disk.rotation.y -= GALAXY_ROTATION_SPEED * deltaFrames;
            this.halo.rotation.y -= GALAXY_HALO_ROTATION_SPEED * deltaFrames;
            const posA = this.floatStars.geometry.attributes.position;
            for (let i = 0; i < FLOAT_COUNT; i++) {
                posA.setY(i, this.floatPos[i * 3 + 1] + Math.sin(now * 0.00045 + this.floatPhase[i]) * this.floatAmp[i]);
            }
            posA.needsUpdate = true;
        } else {
            this.disk.rotation.y = 0;
            this.halo.rotation.y = 0;
        }

        const p = this.escPos, v = this.escVel;
        for (let i = 0; i < ESC_COUNT; i++) {
            p[i * 3] += v[i * 3] * deltaFrames;
            p[i * 3 + 1] += v[i * 3 + 1] * deltaFrames;
            p[i * 3 + 2] += v[i * 3 + 2] * deltaFrames;
            if (p[i * 3 + 1] > 215) {
                const r0 = random() * 18;
                const a = random() * Math.PI * 2;
                p[i * 3] = Math.cos(a) * r0;
                p[i * 3 + 1] = 0;
                p[i * 3 + 2] = Math.sin(a) * r0;
            }
        }
        this.escStars.geometry.attributes.position.needsUpdate = true;

        Object.values(this.markers).forEach((s) => { s.rotation.y += 0.01 * deltaFrames; });
    }

    getInteractiveObjects() {
        return Object.values(this.markers);
    }

    setVisible(visible) {
        this.root.visible = visible;
    }

    dispose() {
        if (!this.root) return;
        this.externalRequest++;
        this.root.removeFromParent();
        const sunMap = this.sun?.material?.map;
        if (sunMap?.userData?.shared) sunMap.dispose();
        disposeObject3D(this.root);
        this.root = null;
        this.markers = {};
    }
}
