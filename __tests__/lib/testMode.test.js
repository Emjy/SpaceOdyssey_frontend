function loadTestMode() {
    let mod;
    jest.isolateModules(() => { mod = require('../../lib/testMode'); });
    return mod;
}

afterEach(() => {
    window.history.pushState({}, '', '/');
    delete window.__SPACE_TEST__;
});

test('hors mode test, random et now délèguent à Math.random et performance.now', () => {
    const tm = loadTestMode();
    expect(tm.isTestMode()).toBe(false);
    const spy = jest.spyOn(Math, 'random').mockReturnValue(0.42);
    expect(tm.random()).toBe(0.42);
    spy.mockRestore();
    expect(Math.abs(tm.now() - performance.now())).toBeLessThan(50);
});

test('avec ?test=1, deux chargements donnent la même suite aléatoire', () => {
    window.history.pushState({}, '', '/?test=1');
    const a = loadTestMode();
    const seqA = Array.from({ length: 5 }, () => a.random());
    const b = loadTestMode();
    const seqB = Array.from({ length: 5 }, () => b.random());
    expect(a.isTestMode()).toBe(true);
    expect(seqA).toEqual(seqB);
    seqA.forEach((v) => { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThan(1); });
});

test('avec ?test=1, l\'horloge n\'avance que via advanceClock', () => {
    window.history.pushState({}, '', '/?test=1');
    const tm = loadTestMode();
    expect(tm.now()).toBe(0);
    tm.advanceClock(16);
    expect(tm.now()).toBe(16);
    expect(window.__SPACE_TEST__.advanceClock).toBe(tm.advanceClock);
});

test('avec ?test=1, randomStream(nom) ne dépend pas des tirages faits ailleurs', () => {
    window.history.pushState({}, '', '/?test=1');
    const a = loadTestMode();
    const seqA = Array.from({ length: 4 }, a.randomStream('solar'));
    const b = loadTestMode();
    for (let i = 0; i < 1000; i++) b.random(); // un autre monde a beaucoup tiré
    const seqB = Array.from({ length: 4 }, b.randomStream('solar'));
    expect(seqB).toEqual(seqA);
    expect(Array.from({ length: 4 }, b.randomStream('exo'))).not.toEqual(seqA);
});

test('hors mode test, randomStream délègue à Math.random', () => {
    const tm = loadTestMode();
    const spy = jest.spyOn(Math, 'random').mockReturnValue(0.42);
    expect(tm.randomStream('solar')()).toBe(0.42);
    spy.mockRestore();
});
