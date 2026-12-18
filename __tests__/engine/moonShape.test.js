import { makeMoonMesh } from '../../engine/geometry/moonShape';

test('une lune irrégulière a toujours la même forme', () => {
    const a = makeMoonMesh('phobos', { meanRadius: 11, dimension: '27x22x18' }, 0.1, '#888888', '#000000');
    const b = makeMoonMesh('phobos', { meanRadius: 11, dimension: '27x22x18' }, 0.1, '#888888', '#000000');
    expect(Array.from(a.geometry.attributes.position.array)).toEqual(Array.from(b.geometry.attributes.position.array));
    expect(a.userData.renderRadius).toBeGreaterThan(0);
});

test('une grande lune reste sphérique', () => {
    const mesh = makeMoonMesh('lune', { meanRadius: 1737 }, 1, '#888888', '#000000');
    expect(mesh.userData.renderRadius).toBeCloseTo(1, 5);
});
