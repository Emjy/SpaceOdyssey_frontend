import * as THREE from 'three';
import { BodyPreview } from '../../engine/preview/BodyPreview';
import { createPreviewRenderer } from '../../engine/preview/PreviewRenderer';
import { PLANET_TEXTURES } from '../../engine/materials/textureManifest';
import { makeExoPlanetTexture } from '../../engine/materials/exoPlanetTexture';
import { hashString } from '../../engine/utils/random';
import { fakeScheduler } from '../helpers/engine';

function fakeLoader() {
    const calls = [];
    const load = (url, onLoad, onError, opts) => calls.push({ url, onLoad, onError, opts });
    const resolve = (url) => {
        const call = calls.find((c) => c.url === url && !c.done);
        call.done = true;
        const tex = new THREE.Texture();
        tex.dispose = jest.fn();
        call.onLoad(tex);
        return tex;
    };
    return { load, calls, urls: () => calls.map((c) => c.url), resolve };
}

describe('BodyPreview (aperçu du catalogue, même construction que l\'orbite)', () => {
    test('Terre : 2K et les 4 cartes demandées, jamais la 4K', () => {
        const loader = fakeLoader();
        const preview = new BodyPreview({ kind: 'planet', body: { id: 'terre' }, loadTexture: loader.load });
        expect(loader.urls()).toEqual(expect.arrayContaining([PLANET_TEXTURES.terre.base, ...Object.values(PLANET_TEXTURES.terre.extras)]));
        expect(loader.urls().some((u) => u.includes('/hd/'))).toBe(false);
        Object.values(PLANET_TEXTURES.terre.extras).forEach((u) => loader.resolve(u));
        expect(preview.body.clouds).toBeTruthy();
        expect(preview.body.mesh.material.emissiveMap).toBeTruthy();
        preview.dispose();
    });

    test('nom anglais du catalogue (Earth) reconnu', () => {
        const loader = fakeLoader();
        const preview = new BodyPreview({ kind: 'planet', body: { id: 'earth', englishName: 'Earth' }, loadTexture: loader.load });
        expect(loader.urls()).toContain(PLANET_TEXTURES.terre.base);
        preview.dispose();
    });

    test('Saturne : anneau texturé et ombres actives après chargement', () => {
        const loader = fakeLoader();
        const preview = new BodyPreview({ kind: 'planet', body: { id: 'saturne' }, loadTexture: loader.load });
        const ringTex = loader.resolve('/textures/planets/saturne_anneaux.png');
        expect(preview.body.ring.material.map).toBe(ringTex);
        expect(preview.body.shadow.uHasRingMap.value).toBe(true);
        preview.update(1);
        expect(preview.body.shadow.uPlanetRadius.value).toBeGreaterThan(0);
        preview.dispose();
    });

    test('exoplanète : même texture que l\'orbite, générée au premier work()', () => {
        const planet = { name: 'HOST-1 b', size: 0.8, color: '#88aaff', emissive: '#000000', visualType: 'ice-world' };
        const preview = new BodyPreview({ kind: 'exo', body: planet });
        expect(preview.needsWork).toBe(true);
        preview.work();
        expect(preview.needsWork).toBe(false);
        expect(preview.body.mesh.material.map).toBe(makeExoPlanetTexture('ice-world', '#88aaff', hashString('HOST-1 b')));
        preview.dispose();
    });

    test('lune : texture photo ; Phobos : vraie forme demandée', () => {
        const loader = fakeLoader();
        const shapes = [];
        const preview = new BodyPreview({ kind: 'moon', body: { id: 'phobos', meanRadius: 11 }, loadTexture: loader.load, loadShape: (url, ok) => shapes.push({ url, ok }) });
        expect(loader.urls()).toContain('/textures/moons/phobos.jpg');
        expect(shapes.map((s) => s.url)).toEqual(['/models/phobos.bin']);
        preview.dispose();
    });

    test('lune sans photo : aucune requête, surface procédurale au premier travail', () => {
        const loader = fakeLoader();
        const preview = new BodyPreview({ kind: 'moon', body: { id: 'pandore', meanRadius: 40.7, dimension: '103×80×64' }, loadTexture: loader.load, loadShape: () => {} });
        expect(loader.urls()).toEqual([]);
        expect(preview.needsWork).toBe(true);
        preview.work();
        expect(preview.body.mesh.material.map).toBeInstanceOf(THREE.DataTexture);
        preview.dispose();
    });

    test('texture arrivée après dispose : libérée, non appliquée', () => {
        const loader = fakeLoader();
        const preview = new BodyPreview({ kind: 'planet', body: { id: 'mars' }, loadTexture: loader.load });
        preview.dispose();
        const tex = loader.resolve(PLANET_TEXTURES.mars.base);
        expect(tex.dispose).toHaveBeenCalled();
        expect(preview.body.mesh.material.map).not.toBe(tex);
    });

    test('le corps tient dans le champ de la caméra (anneaux compris)', () => {
        const preview = new BodyPreview({ kind: 'planet', body: { id: 'saturne' }, loadTexture: () => {} });
        const half = THREE.MathUtils.degToRad(preview.camera.fov / 2);
        const visibleRadius = preview.camera.position.length() * Math.tan(half);
        expect(visibleRadius).toBeGreaterThanOrEqual(preview.frameRadius);
        preview.dispose();
    });
});

function fakeRendererFactory() {
    const made = [];
    const factory = () => {
        const canvas = document.createElement('canvas');
        const r = {
            domElement: canvas, render: jest.fn(), setSize: jest.fn(), setPixelRatio() {}, setClearColor() {},
            setViewport: jest.fn(), setScissor: jest.fn(), setScissorTest: jest.fn(), dispose: jest.fn(),
        };
        made.push(r);
        return r;
    };
    factory.made = made;
    return factory;
}

function fakePreview() {
    return { scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), update: jest.fn(), work: jest.fn(), needsWork: true, dispose: jest.fn() };
}

const canvas2d = (w = 100, h = 100) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

describe('PreviewRenderer (un seul contexte WebGL pour tout le catalogue)', () => {
    function setup() {
        const scheduler = fakeScheduler();
        let t = 0;
        const factory = fakeRendererFactory();
        const pr = createPreviewRenderer({ rendererFactory: factory, scheduler, now: () => t });
        const advance = (ms = 40) => { t += ms; scheduler.tick(); };
        return { pr, factory, advance };
    }

    test('seuls les aperçus visibles sont rendus, un seul renderer', () => {
        const { pr, factory, advance } = setup();
        const a = fakePreview(); const b = fakePreview();
        pr.register(canvas2d(), a);
        const cb = canvas2d();
        pr.register(cb, b);
        pr.setVisible(cb, false);
        advance();
        expect(factory.made).toHaveLength(1);
        expect(a.update).toHaveBeenCalled();
        expect(b.update).not.toHaveBeenCalled();
        expect(factory.made[0].render).toHaveBeenCalledWith(a.scene, a.camera);
    });

    test('au plus un travail lourd (texture d\'exoplanète) par image', () => {
        const { pr, advance } = setup();
        const a = fakePreview(); const b = fakePreview();
        pr.register(canvas2d(), a);
        pr.register(canvas2d(), b);
        advance();
        expect(a.work.mock.calls.length + b.work.mock.calls.length).toBe(1);
    });

    test('unregister libère l\'aperçu ; plus rien à rendre', () => {
        const { pr, factory, advance } = setup();
        const a = fakePreview();
        const off = pr.register(canvas2d(), a);
        off();
        expect(a.dispose).toHaveBeenCalled();
        advance();
        expect(factory.made[0]?.render ?? jest.fn()).not.toHaveBeenCalled();
    });

    test('WebGL indisponible : register renvoie null, aucune exception', () => {
        const pr = createPreviewRenderer({ rendererFactory: () => { throw new Error('no webgl'); }, scheduler: fakeScheduler(), now: () => 0 });
        expect(pr.register(canvas2d(), fakePreview())).toBeNull();
    });
});
