import * as THREE from 'three';
import {
    makeMoonRelief, reliefAmplitude, renderMoonMaps, makeMoonSurfaceTextures, displaceMoonGeometry,
} from '../../engine/materials/moonRelief';

const W = 128, H = 64;
const gray = (rgba, x, y) => rgba[(y * W + x) * 4];
const std = (rgba) => {
    let s = 0, s2 = 0; const n = rgba.length / 4;
    for (let i = 0; i < n; i++) { const v = rgba[i * 4]; s += v; s2 += v * v; }
    return Math.sqrt(s2 / n - (s / n) ** 2);
};

describe('relief procédural des lunes', () => {
    test('même lune → même surface ; deux lunes → surfaces différentes', () => {
        const a = renderMoonMaps('pandore', '#aaaaaa', W, H);
        const b = renderMoonMaps('pandore', '#aaaaaa', W, H);
        const c = renderMoonMaps('atlas', '#aaaaaa', W, H);
        expect(Array.from(a.height)).toEqual(Array.from(b.height));
        expect(Array.from(a.height)).not.toEqual(Array.from(c.height));
    });

    test('cratères et collines : la carte de hauteur varie nettement', () => {
        const { height, albedo } = renderMoonMaps('pandore', '#aaaaaa', W, H);
        expect(std(height)).toBeGreaterThan(12);
        expect(std(albedo)).toBeGreaterThan(4);
    });

    test('sans couture : la dernière colonne rejoint la première', () => {
        const { height } = renderMoonMaps('pandore', '#aaaaaa', W, H);
        let seam = 0, inner = 0;
        for (let y = 0; y < H; y++) {
            seam += Math.abs(gray(height, 0, y) - gray(height, W - 1, y));
            inner += Math.abs(gray(height, 10, y) - gray(height, 10 + W / 2, y));
        }
        expect(seam).toBeLessThan(inner / 3);
    });

    test('la couleur de base est respectée (moyenne proche)', () => {
        const { albedo } = renderMoonMaps('pandore', '#c08040', W, H);
        let r = 0, b = 0; const n = W * H;
        for (let i = 0; i < n; i++) { r += albedo[i * 4]; b += albedo[i * 4 + 2]; }
        expect(r / n).toBeGreaterThan(b / n * 2.2);
        expect(Math.abs(r / n - 0xc0 * 0.8)).toBeLessThan(30);
    });

    test('textures en cache, partagées, en sRGB, avec mipmaps', () => {
        const t1 = makeMoonSurfaceTextures('pan', '#999999', 64);
        const t2 = makeMoonSurfaceTextures('pan', '#999999', 64);
        expect(t1).toBe(t2);
        expect(t1.map).toBeInstanceOf(THREE.DataTexture);
        expect(t1.map.colorSpace).toBe(THREE.SRGBColorSpace);
        expect(t1.map.generateMipmaps).toBe(true);
        expect(t1.map.userData.shared).toBe(true);
        expect(t1.bump.userData.shared).toBe(true);
    });

    test('amplitude du relief : forte pour les petits corps, nulle pour les grandes lunes rondes', () => {
        expect(reliefAmplitude(5)).toBeGreaterThan(reliefAmplitude(60));
        expect(reliefAmplitude(60)).toBeGreaterThan(reliefAmplitude(180));
        expect(reliefAmplitude(180)).toBeGreaterThan(0);
        expect(reliefAmplitude(198)).toBe(0); // Mimas
        expect(reliefAmplitude(1737)).toBe(0);
        expect(reliefAmplitude(null)).toBe(0);
    });

    test('déformation : rayon variable, sommets de couture toujours soudés', () => {
        const geo = new THREE.SphereGeometry(1, 32, 16);
        displaceMoonGeometry(geo, 'pandore', 0.12);
        const pos = geo.attributes.position;
        const radii = Array.from({ length: pos.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(pos, i).length());
        expect(Math.max(...radii) / Math.min(...radii)).toBeGreaterThan(1.08);
        // même direction de départ (couture u = 0 / u = 1) → même point
        const row = 33; // sommets par ligne
        for (let y = 1; y < 16; y++) {
            const a = new THREE.Vector3().fromBufferAttribute(pos, y * row);
            const b = new THREE.Vector3().fromBufferAttribute(pos, y * row + 32);
            expect(a.distanceTo(b)).toBeLessThan(1e-6);
        }
    });

    test('la fonction de relief est continue', () => {
        const h = makeMoonRelief('janus');
        const p = new THREE.Vector3(0.3, 0.5, 0.81).normalize();
        const q = p.clone().add(new THREE.Vector3(1e-4, 0, 0)).normalize();
        expect(Math.abs(h(p.x, p.y, p.z) - h(q.x, q.y, q.z))).toBeLessThan(0.02);
    });

    test('lunes glacées (couleur très claire) un peu assombries : pas de blanc brûlé, teinte bleutée gardée', () => {
        const mean = (hex) => {
            const { albedo } = renderMoonMaps('daphnis', hex, W, H);
            let r = 0, g = 0, b = 0; const n = W * H;
            for (let i = 0; i < n; i++) { r += albedo[i * 4]; g += albedo[i * 4 + 1]; b += albedo[i * 4 + 2]; }
            return [r / n, g / n, b / n];
        };
        const ice = mean('#cce0f2'); // couleur des lunes glacées (densité < 1,3)
        const lum = 0.2126 * ice[0] + 0.7152 * ice[1] + 0.0722 * ice[2];
        expect(lum).toBeLessThan(150);
        expect(lum).toBeGreaterThan(115);
        expect(ice[2]).toBeGreaterThan(ice[0]); // reste bleutée
        const rock = mean('#998c84'); // une lune rocheuse ne change pas
        expect(Math.abs(rock[0] - 0x99 * 0.8)).toBeLessThan(20);
    });
});
