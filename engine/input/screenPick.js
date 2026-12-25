/**
 * Prise au pointeur en espace écran : renvoie les points projetés à moins de `radiusPx` px CSS du curseur.
 * Tout se calcule en px CSS (taille courante du canvas), le devicePixelRatio n'intervient pas.
 */
import { Vector3 } from 'three';

const tmp = new Vector3();

/**
 * @param {{ positions: Float32Array, camera: import('three').Camera, cursor: {x:number,y:number},
 *           viewport: {width:number,height:number}, radiusPx?: number }} args
 * @returns {{ index: number, distPx: number }[]} triés par distance croissante (indice croissant à égalité)
 */
export function pickOnScreen({ positions, camera, cursor, viewport, radiusPx = 14 }) {
    const hits = [];
    const r2 = radiusPx * radiusPx;
    for (let i = 0, n = positions.length / 3; i < n; i++) {
        tmp.set(positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]).project(camera);
        if (tmp.z < -1 || tmp.z > 1) continue; // derrière la caméra ou hors du cône
        const dx = (tmp.x + 1) / 2 * viewport.width - cursor.x;
        const dy = (1 - tmp.y) / 2 * viewport.height - cursor.y;
        const d2 = dx * dx + dy * dy;
        if (d2 <= r2) hits.push({ index: i, distPx: Math.sqrt(d2) });
    }
    return hits.sort((a, b) => a.distPx - b.distPx || a.index - b.index);
}
