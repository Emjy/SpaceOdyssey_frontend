import { AdaptiveResolution } from '../../engine/core/AdaptiveResolution';

const feed = (res, ms, n = 600) => { for (let i = 0; i < n; i++) res.sample(ms); };

test('appareil fluide : la résolution ne bouge pas', () => {
    const apply = jest.fn();
    feed(new AdaptiveResolution({ ratio: 2, apply }), 16.7);
    expect(apply).not.toHaveBeenCalled();
});

test('appareil lent : la résolution baisse par paliers, jamais sous 1', () => {
    const apply = jest.fn();
    const res = new AdaptiveResolution({ ratio: 2, apply });
    feed(res, 60, 3000);
    const ratios = apply.mock.calls.map(([r]) => r);
    expect(ratios.length).toBeGreaterThan(1);
    expect(ratios).toEqual([...ratios].sort((a, b) => b - a));
    expect(ratios.at(-1)).toBe(1);
});
