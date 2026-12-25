import { Vector3 } from 'three';
import { CameraFlight } from '../../engine/camera/CameraFlight';

describe('CameraFlight', () => {
    const from = { fromPos: new Vector3(0, 0, 100000), fromTarget: new Vector3(0, 0, 0) };
    const to = { toPos: new Vector3(500, 0, 1), toTarget: new Vector3(500, 0, 0) };

    test('galaxie → étoile : la cible reste dans le champ, sans saut de distance', () => {
        const flight = new CameraFlight();
        flight.start({ fromPos: new Vector3(26000, 90000, 52000), fromTarget: new Vector3(26000, 0, 0), toPos: new Vector3(0, 0.13, 0.2), toTarget: new Vector3(), now: 0, durationMs: 5000 });
        let previous = Infinity;
        for (let t = 20; t < 5000; t += 20) {
            const { position, target } = flight.step(t);
            const d = position.distanceTo(target);
            expect(target.length()).toBeLessThan(d * 0.6); // le Soleil ne sort jamais de l'écran
            expect(d).toBeLessThanOrEqual(previous * 1.0001);
            if (previous < Infinity) expect(d / previous).toBeGreaterThan(0.85);
            previous = d;
        }
        expect(previous).toBeLessThan(0.25);
    });

    test('d’une étoile à une autre, lointaine : la caméra recule puis se rapproche', () => {
        const flight = new CameraFlight();
        flight.start({ fromPos: new Vector3(0, 0, 1), fromTarget: new Vector3(), toPos: new Vector3(500, 0, 1), toTarget: new Vector3(500, 0, 0), now: 0, durationMs: 2000 });
        const { position, target } = flight.step(1000);
        expect(position.distanceTo(target)).toBeGreaterThan(100);
        expect(target.x).toBeCloseTo(250, 0);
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

    test('durée par défaut selon la longueur du trajet (1,2 à 6,5 s)', () => {
        const flight = new CameraFlight();
        flight.start({ ...from, ...to, now: 0 });
        expect(flight.durationMs).toBeGreaterThan(4000);
        expect(flight.durationMs).toBeLessThanOrEqual(6500);
        flight.start({ fromPos: new Vector3(0, 0, 10), fromTarget: new Vector3(), toPos: new Vector3(0, 0, 10), toTarget: new Vector3(), now: 0 });
        expect(flight.durationMs).toBe(1200);
    });
});
