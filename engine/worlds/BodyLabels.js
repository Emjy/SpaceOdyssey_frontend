import * as THREE from 'three';
import { makeLabelSprite } from './neighborhoodLabels';

const GAP_PX = 6;
const MAX_RADIUS_PX = 60; // planète en gros plan : son nom est déjà dans le menu
const LABEL_SCALE = 0.024; // hauteur des étiquettes (makeLabelSprite)

/** Noms des planètes du système visité, mêmes étiquettes que les étoiles ; jamais l'une sur l'autre. */
export class BodyLabels {
    constructor(scene) {
        this.root = new THREE.Group();
        scene.add(this.root);
        this.sprites = new Map();
        this.boxes = []; // noms affichés : { mesh, box } en px, pour le clic
    }

    /**
     * @param {{ key: string, name: string, mesh: THREE.Object3D, x: number, y: number, radius: number, hidden: boolean }[]} bodies
     *   position et rayon apparents (px) ; `star` : disque de l'étoile, jamais recouvert
     */
    update(bodies, { opacity, fov, height, star = null }) {
        const keys = new Set(bodies.map((b) => b.key));
        for (const [key, sprite] of this.sprites) if (!keys.has(key)) this.remove(key, sprite);
        this.root.visible = opacity > 0;
        this.boxes = [];
        if (!this.root.visible) return;

        const labelPx = LABEL_SCALE / (2 * Math.tan(THREE.MathUtils.degToRad(fov / 2))) * height;
        const placed = star ? [[star.x - star.radius, star.y - star.radius, star.x + star.radius, star.y + star.radius]] : [];
        const isFree = (box) => placed.every((p) => box[2] < p[0] || box[0] > p[2] || box[3] < p[1] || box[1] > p[3]);
        for (const body of [...bodies].sort((a, b) => b.radius - a.radius)) {
            let sprite = this.sprites.get(body.key);
            if (!sprite) {
                sprite = makeLabelSprite(body.name);
                this.sprites.set(body.key, sprite);
                this.root.add(sprite);
            }
            const width = labelPx * sprite.scale.x / sprite.scale.y;
            const gap = body.radius + GAP_PX;
            const boxFrom = (left) => [left, body.y - labelPx / 2, left + width, body.y + labelPx / 2];
            const right = boxFrom(body.x + gap);
            const left = boxFrom(body.x - gap - width);
            const box = [right, left].find(isFree); // à droite, sinon à gauche, sinon pas de nom
            sprite.visible = !body.hidden && body.radius < MAX_RADIUS_PX && !!box;
            if (!sprite.visible) continue;
            placed.push(box);
            this.boxes.push({ mesh: body.mesh, box });
            sprite.center.set(box === right ? -gap / width : 1 + gap / width, 0.5);
            sprite.material.opacity = opacity;
            body.mesh.getWorldPosition(sprite.position);
        }
    }

    /** Astre dont le nom est sous le pointeur (px), sinon null. */
    pickAt({ x, y }, pad = 6) {
        const hit = this.boxes.find(({ box }) => x >= box[0] - pad && x <= box[2] + pad && y >= box[1] - pad && y <= box[3] + pad);
        return hit?.mesh ?? null;
    }

    remove(key, sprite) {
        sprite.removeFromParent();
        sprite.material.map?.dispose();
        sprite.material.dispose();
        this.sprites.delete(key);
    }

    dispose() {
        for (const [key, sprite] of this.sprites) this.remove(key, sprite);
        this.root.removeFromParent();
    }
}
