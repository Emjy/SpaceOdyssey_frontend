import { PerspectiveCamera } from 'three';
import { pickOnScreen } from '../../engine/input/screenPick';

/** Caméra à l'origine regardant −z, FOV 50°, écran 800 × 600 px CSS. */
function makeCamera() {
    const camera = new PerspectiveCamera(50, 800 / 600, 0.1, 1000);
    camera.position.set(0, 0, 0);
    camera.lookAt(0, 0, -1);
    camera.updateMatrixWorld();
    return camera;
}
const viewport = { width: 800, height: 600 };
const center = { x: 400, y: 300 };
/** Décalage horizontal (unités monde, à 100 de profondeur) qui donne `px` pixels sur 600 px de haut. */
const worldForPx = (px, height = 600) => px * (2 * 100 * Math.tan((25 * Math.PI) / 180)) / height;

describe('prise au pointeur en espace écran', () => {
    test('point au centre, curseur au centre', () => {
        const hits = pickOnScreen({ positions: new Float32Array([0, 0, -100]), camera: makeCamera(), cursor: center, viewport });
        expect(hits).toHaveLength(1);
        expect(hits[0].index).toBe(0);
        expect(hits[0].distPx).toBeCloseTo(0, 3);
    });

    test('deux points proches triés par distance', () => {
        const positions = new Float32Array([worldForPx(8), 0, -100, worldForPx(5), 0, -100]);
        const hits = pickOnScreen({ positions, camera: makeCamera(), cursor: center, viewport });
        expect(hits.map((h) => h.index)).toEqual([1, 0]);
        expect(hits[0].distPx).toBeCloseTo(5, 1);
    });

    test('point à 20 px : rien', () => {
        const positions = new Float32Array([worldForPx(20), 0, -100]);
        expect(pickOnScreen({ positions, camera: makeCamera(), cursor: center, viewport })).toEqual([]);
    });

    test('point derrière la caméra, sur l\'axe : rien', () => {
        const positions = new Float32Array([0, 0, 100]);
        expect(pickOnScreen({ positions, camera: makeCamera(), cursor: center, viewport })).toEqual([]);
    });

    test('deux points à la même position : les deux, indices stables', () => {
        const positions = new Float32Array([0, 0, -100, 0, 0, -100]);
        const hits = pickOnScreen({ positions, camera: makeCamera(), cursor: center, viewport });
        expect(hits.map((h) => h.index)).toEqual([0, 1]);
    });

    test('viewport doublé : distance en px doublée', () => {
        const positions = new Float32Array([worldForPx(5), 0, -100]);
        const a = pickOnScreen({ positions, camera: makeCamera(), cursor: center, viewport });
        const b = pickOnScreen({ positions, camera: makeCamera(), cursor: { x: 800, y: 600 }, viewport: { width: 1600, height: 1200 } });
        expect(b[0].distPx).toBeCloseTo(a[0].distPx * 2, 3);
    });
});
