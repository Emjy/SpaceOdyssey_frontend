test('jsdom fournit un contexte canvas 2D', () => {
    const ctx = document.createElement('canvas').getContext('2d');
    expect(ctx).not.toBeNull();
});
