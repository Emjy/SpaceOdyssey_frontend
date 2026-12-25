import * as THREE from 'three';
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

test('petite lune (Pandore 103 × 80 × 64 km) : proportions réelles et relief, maillage fin', () => {
    const mesh = makeMoonMesh('pandore', { meanRadius: 40.7, dimension: '103×80×64' }, 1, '#888888', '#000000');
    const pos = mesh.geometry.attributes.position;
    const box = new THREE.Box3().setFromBufferAttribute(pos);
    const size = box.getSize(new THREE.Vector3());
    expect(size.x / size.y).toBeGreaterThan(1.35); // 103/64 ≈ 1,6 avant relief
    expect(pos.count).toBeGreaterThan(49 * 25);
});
