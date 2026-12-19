import * as THREE from 'three';
import { makeDashedCircle } from '../geometry/primitives';

// Pièces communes aux planètes du système solaire et des exo-systèmes.
const HOVER_RING_SIZE = 3.5; // taille fixe en unités monde, indépendante de la planète

/** Sphère invisible plus large que la planète, pour faciliter le clic. */
export function makePickProxy(size, userData) {
    const proxy = new THREE.Mesh(
        new THREE.SphereGeometry(size * 2.5, 8, 8),
        new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
    );
    proxy.userData = userData;
    return proxy;
}

/** Anneau de survol (texture partagée, opacité 0 au repos). */
export function makeHoverSprite(selectionRing) {
    const sprite = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: selectionRing, transparent: true, opacity: 0, depthTest: false, depthWrite: false })
    );
    sprite.scale.setScalar(HOVER_RING_SIZE);
    return sprite;
}

/** Zone habitable : disque très léger + deux cercles pointillés. Renvoie les 3 objets. */
export function makeHabitableZone(innerR, outerR) {
    const fillGeo = new THREE.RingGeometry(innerR, outerR, 128);
    fillGeo.rotateX(-Math.PI / 2);
    const fill = new THREE.Mesh(fillGeo, new THREE.MeshBasicMaterial({
        color: '#22ff66', transparent: true, opacity: 0.025, side: THREE.DoubleSide, depthWrite: false,
    }));
    return [fill, makeDashedCircle(innerR, '#44ff88', 0.55), makeDashedCircle(outerR, '#22cc55', 0.30)];
}

/** Fait avancer une planète sur son orbite et oriente sa traînée. */
export function advanceOrbit(p, deltaFrames) {
    p.angle += THREE.MathUtils.degToRad(p.speed) * deltaFrames;
    p.group.position.set(Math.cos(p.angle) * p.r, 0, Math.sin(p.angle) * p.r);
    p.arc.rotation.y = Math.PI - p.angle;
}

/** Fondu : en focus, seule la planète sélectionnée (et sa traînée/ses anneaux) reste visible. */
export function fadeForSelection(p, selected, damp) {
    const isSel = p.mesh.userData.name === selected;
    const targetMeshOp = selected && !isSel ? 0 : 1.0;
    const targetArcOp = selected ? (isSel ? 0.4 : 0) : 0.4;
    p.mesh.material.opacity = THREE.MathUtils.lerp(p.mesh.material.opacity, targetMeshOp, damp(0.06));
    p.arc.material.opacity = THREE.MathUtils.lerp(p.arc.material.opacity, targetArcOp, damp(0.06));
    if (p.ring?.material) {
        const baseOp = p.ring.userData.baseOpacity ?? p.ring.material.opacity;
        const targetRingOp = selected ? (isSel ? baseOp : 0) : baseOp;
        p.ring.material.opacity = THREE.MathUtils.lerp(p.ring.material.opacity, targetRingOp, damp(0.06));
    }
}

/** Applique une texture photo à une sphère Phong (la couleur de secours est neutralisée). */
export function applySurfaceTexture(material, tex) {
    material.map = tex;
    material.color.set(0xffffff);
    if (!material.emissiveMap) { // garder les lumières de nuit déjà posées
        material.emissive.set(0x000000);
        material.emissiveIntensity = 0;
    }
    material.needsUpdate = true;
}
