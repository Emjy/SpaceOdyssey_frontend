import * as THREE from 'three';
import { getGalaxyBySelection } from '../../data/galaxies';
import { makeExternalGalaxyVignette, computeGalaxyPlaneSize } from '../materials/sprites';
import { disposeObject3D } from '../utils/dispose';

/**
 * Image d'une galaxie externe (Andromède…), face à la caméra en vue d'ensemble.
 * La Voie lactée, elle, est simulée par MilkyWayWorld.
 */
export class ExternalGalaxyWorld {
    /** @param {{ scene: THREE.Scene, camera: THREE.Camera }} ctx */
    constructor(ctx) {
        this.ctx = ctx;
        this.isExternal = false;
        this.request = 0;
    }

    build() {
        this.root = new THREE.Group();
        this.ctx.scene.add(this.root);
        this.plane = new THREE.Mesh(
            new THREE.PlaneGeometry(1, 1),
            new THREE.MeshBasicMaterial({
                transparent: true,
                depthWrite: false,
                side: THREE.DoubleSide,
                alphaMap: makeExternalGalaxyVignette(),
            })
        );
        this.plane.rotation.x = -Math.PI / 2;
        this.plane.visible = false;
        this.root.add(this.plane);
        return this;
    }

    /** Affiche l'image de la galaxie sélectionnée si elle est externe ; sinon rien. */
    setSelection({ selectedMilkyWay, externalGalaxy = null, galaxies = [] } = {}) {
        const galaxy = externalGalaxy ?? getGalaxyBySelection(selectedMilkyWay, galaxies);
        this.isExternal = !!galaxy && galaxy.id !== 'milkyway';
        const request = ++this.request;
        const { plane } = this;
        plane.visible = false;
        if (!this.isExternal) {
            if (plane.material.map) {
                plane.material.map.dispose();
                plane.material.map = null;
                plane.material.needsUpdate = true;
            }
            return;
        }
        if (!galaxy.image) return;
        new THREE.TextureLoader().load(galaxy.image, (tex) => {
            if (request !== this.request || !this.root) { tex.dispose(); return; }
            const aspect = tex.image.naturalWidth / tex.image.naturalHeight || 1;
            const h = computeGalaxyPlaneSize(this.ctx.camera).h * 0.8;
            plane.geometry.dispose();
            plane.geometry = new THREE.PlaneGeometry(h * aspect, h);
            const oldVignette = plane.material.alphaMap;
            plane.material.alphaMap = makeExternalGalaxyVignette(aspect);
            oldVignette?.dispose();
            plane.material.map?.dispose();
            tex.center.set(0.5, 0.5);
            plane.material.map = tex;
            plane.material.needsUpdate = true;
            plane.visible = true;
        });
    }

    update() {}

    getInteractiveObjects() {
        return [];
    }

    setVisible(visible) {
        this.root.visible = visible;
    }

    dispose() {
        if (!this.root) return;
        this.request++;
        this.root.removeFromParent();
        disposeObject3D(this.root);
        this.root = null;
    }
}
