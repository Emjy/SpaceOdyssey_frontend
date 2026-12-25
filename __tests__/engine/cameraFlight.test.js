import { Vector3 } from 'three';
import { CameraFlight } from '../../engine/camera/CameraFlight';

describe('CameraFlight', () => {
    const from = { fromPos: new Vector3(0, 0, 100000), fromTarget: new Vector3(0, 0, 0) };
    const to = { toPos: new Vector3(500, 0, 1), toTarget: new Vector3(500, 0, 0) };

    test('distance interpolée en logarithme : √(d0·d1) à mi-parcours', () => {
        const flight = new CameraFlight();
        flight.start({ ...from, ...to, now: 0, durationMs: 2000 });
        expect(flight.active).toBe(true);
        const mid = flight.step(1000); // easeInOut(0,5) = 0,5
        const d = mid.position.distanceTo(mid.target);
        expect(d / Math.sqrt(100000 * 1)).toBeCloseTo(1, 2);
        expect(mid.target.x).toBeCloseTo(250, 5);
        expect(mid.done).toBe(false);
    });

    test('fin exacte et inactive', () => {
        const flight = new CameraFlight();
        flight.start({ ...from, ...to, now: 0, durationMs: 2000 });
        const end = flight.step(2500);
        expect(end.done).toBe(true);
        expect(end.position.toArray()).toEqual([500, 0, 1]);
        expect(end.target.toArray()).toEqual([500, 0, 0]);
        expect(flight.active).toBe(false);
    });

    test('durée par défaut selon le rapport des distances (1,2 à 4,5 s)', () => {
        const flight = new CameraFlight();
        flight.start({ ...from, ...to, now: 0 });
        expect(flight.durationMs).toBe(4500);
        flight.start({ fromPos: new Vector3(0, 0, 10), fromTarget: new Vector3(), toPos: new Vector3(0, 0, 10), toTarget: new Vector3(), now: 0 });
        expect(flight.durationMs).toBe(1200);
    });
});
