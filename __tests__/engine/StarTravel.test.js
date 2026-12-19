import * as THREE from 'three';
import { StarTravel, travelDuration } from '../../engine/camera/StarTravel';

const entry = (id, x, y = 0, z = 0) => ({ id, name: id, position: new THREE.Vector3(x, y, z) });

describe('travelDuration', () => {
    test('1,2 s au minimum, 4 s au maximum, logarithmique entre les deux', () => {
        expect(travelDuration(0)).toBe(1200);
        expect(travelDuration(8.6)).toBeCloseTo(2084, 0);
        expect(travelDuration(1e6)).toBe(4000);
    });
});

describe('StarTravel', () => {
    test('à mi-durée : progression 0,5 au milieu du segment ; à la fin : arrivé', () => {
        const travel = new StarTravel();
        const to = entry('b', 10);
        travel.start(new THREE.Vector3(0, 0, 0), to, 0);
        const half = travelDuration(10) / 2;
        const mid = travel.update(half);
        expect(mid.progress).toBeCloseTo(0.5, 6);
        expect(mid.position.x).toBeCloseTo(5, 6);
        expect(mid.done).toBe(false);
        const end = travel.update(half * 2);
        expect(end.done).toBe(true);
        expect(end.traveledLy).toBe(end.totalLy);
        expect(end.target).toBe(to);
        expect(travel.active).toBe(false);
    });

    test('re-ciblage en plein vol : le nouveau vol part de la position courante', () => {
        const travel = new StarTravel();
        travel.start(new THREE.Vector3(0, 0, 0), entry('a', 10), 0);
        const last = travel.update(travelDuration(10) / 2).position.clone();
        travel.start(travel.position, entry('b', 0, 0, 20), 1000);
        const first = travel.update(1000).position;
        expect(first.distanceTo(last)).toBeCloseTo(0, 6);
        expect(travel.update(1000).totalLy).toBeCloseTo(last.distanceTo(new THREE.Vector3(0, 0, 20)), 6);
    });

    test('cancel arrête le vol', () => {
        const travel = new StarTravel();
        travel.start(new THREE.Vector3(), entry('a', 1), 0);
        travel.cancel();
        expect(travel.active).toBe(false);
        expect(travel.update(100)).toBeNull();
    });
});
