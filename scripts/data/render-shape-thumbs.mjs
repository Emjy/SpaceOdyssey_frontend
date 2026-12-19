// Vignettes du catalogue pour les lunes irrégulières : rendu hors ligne du vrai modèle de forme
// (public/models/*.bin + texture) en PNG transparent, éclairé comme les sphères du catalogue
// (lumière en haut à gauche).
// Usage : node scripts/data/render-shape-thumbs.mjs
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SIZE = 384;
const BODIES = ['phobos', 'deimos'];
const OUT_DIR = path.join(ROOT, 'public/textures/moons/shape');

const TYPES = { '.js': 'text/javascript', '.html': 'text/html', '.bin': 'application/octet-stream', '.jpg': 'image/jpeg' };

const PAGE = `<!doctype html><html><body style="margin:0;background:transparent">
<script type="importmap">{ "imports": { "three": "/node_modules/three/build/three.module.js" } }</script>
<script type="module">
import * as THREE from 'three';
import { parseShapeModel } from '/engine/geometry/shapeModel.js';
window.renderShape = async (name, size) => {
    const buf = await (await fetch('/public/models/' + name + '.bin')).arrayBuffer();
    const geometry = parseShapeModel(buf);
    const tex = await new THREE.TextureLoader().loadAsync('/public/textures/moons/' + name + '.jpg');
    tex.colorSpace = THREE.SRGBColorSpace;
    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
    renderer.setSize(size, size);
    renderer.setClearColor(0x000000, 0);
    const scene = new THREE.Scene();
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ map: tex, roughness: 1, metalness: 0 }));
    // Grand axe (x, vers Mars) à l'horizontale, vue depuis l'hémisphère avant (Stickney visible sur Phobos).
    mesh.rotation.set(0.25, -0.9, 0);
    scene.add(mesh);
    mesh.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(mesh, true); // précis : la boîte locale tournée surestime
    const half = Math.max(box.max.x - box.min.x, box.max.y - box.min.y) / 2 * 1.06;
    const center = box.getCenter(new THREE.Vector3());
    const camera = new THREE.OrthographicCamera(-half, half, half, -half, 0.1, 1000);
    camera.position.set(center.x, center.y, center.z + 200);
    camera.lookAt(center);
    scene.add(new THREE.AmbientLight(0xffffff, 0.35));
    const sun = new THREE.DirectionalLight(0xffffff, 2.6);
    sun.position.set(-1, 0.8, 1.1);
    scene.add(sun);
    renderer.render(scene, camera);
    return renderer.domElement.toDataURL('image/png');
};
window.ready = true;
</script></body></html>`;

const server = http.createServer((req, res) => {
    const url = decodeURIComponent(req.url.split('?')[0]);
    if (url === '/') { res.writeHead(200, { 'content-type': 'text/html' }); res.end(PAGE); return; }
    const file = path.join(ROOT, url);
    if (!file.startsWith(ROOT) || !fs.existsSync(file)) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, r));
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage();
page.on('pageerror', (e) => console.error(e));
await page.goto(`http://localhost:${server.address().port}/`);
await page.waitForFunction(() => window.ready);
fs.mkdirSync(OUT_DIR, { recursive: true });
for (const name of BODIES) {
    const dataUrl = await page.evaluate(([n, s]) => window.renderShape(n, s), [name, SIZE]);
    fs.writeFileSync(path.join(OUT_DIR, `${name}.png`), Buffer.from(dataUrl.split(',')[1], 'base64'));
    console.log(`${name}.png`);
}
await browser.close();
server.close();
