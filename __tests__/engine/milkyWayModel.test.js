import {
    MODEL_UNIT_LY, ARMS, model, armProfile, SUN_MODEL, modelToScene, sceneToModel, BAR_ANGLE, armAngle,
} from '../../engine/geometry/milkyWayModel';

const CENTER = 26000;
const armIndex = (name) => ARMS.findIndex((a) => a.name === name);

/** Rayons (al, depuis le centre) des maxima locaux du profil d'un bras sur la droite centre → Soleil → anticentre. */
function crestsAlongSunLine(index, fromLy, toLy) {
    const values = [];
    for (let r = fromLy; r <= toLy; r += 50) {
        const m = sceneToModel(CENTER - r, 0); // point de la droite à r al du centre (côté Soleil)
        values.push([r, armProfile(index, m.x, m.z)]);
    }
    const peaks = [];
    for (let i = 1; i < values.length - 1; i++) {
        if (values[i][1] > values[i - 1][1] && values[i][1] >= values[i + 1][1] && values[i][1] > 0.05) peaks.push(values[i][0]);
    }
    return peaks;
}

/** Angle (rad) d'un point de scène autour du centre galactique. */
const sceneAngle = (p) => Math.atan2(p.z, p.x - CENTER);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

describe('modèle de la Voie lactée', () => {
    test('déterministe, unité de 100 al', () => {
        expect(MODEL_UNIT_LY).toBe(100);
        expect(model(123, -45)).toEqual(model(123, -45));
    });

    test('Soleil à l\'origine, centre à 26 000 al sur +x', () => {
        const c = modelToScene(0, 0);
        expect(c.x).toBeCloseTo(CENTER, -1);
        expect(Math.abs(c.z)).toBeLessThan(1);
        const s = modelToScene(Math.cos(SUN_MODEL.theta) * SUN_MODEL.r, Math.sin(SUN_MODEL.theta) * SUN_MODEL.r);
        expect(Math.hypot(s.x, s.z)).toBeLessThan(1);
        const back = sceneToModel(1234, -567);
        const again = modelToScene(back.x, back.z);
        expect(again.x).toBeCloseTo(1234, 3);
        expect(again.z).toBeCloseTo(-567, 3);
    });

    test('bras du Sagittaire à l\'intérieur : crête à 5 000–6 500 al du Soleil', () => {
        const peaks = crestsAlongSunLine(armIndex('Bras du Sagittaire'), 10000, 26000);
        expect(peaks.some((r) => r >= 19500 && r <= 21000)).toBe(true);
        expect(peaks.filter((r) => r > 21000)).toEqual([]);
    });

    test('bras de Persée à l\'extérieur : crête à 6 000–7 000 al du Soleil', () => {
        const peaks = crestsAlongSunLine(armIndex('Bras de Persée'), 26000, 45000);
        expect(peaks.some((r) => r >= 32000 && r <= 33000)).toBe(true);
        expect(peaks.filter((r) => r < 32000)).toEqual([]);
    });

    test('barre à 27° ± 10° de la ligne Soleil–centre, extrémité proche côté l ∈ ]0°, 90°[', () => {
        const a = modelToScene(Math.cos(BAR_ANGLE) * 60, Math.sin(BAR_ANGLE) * 60);
        const b = modelToScene(-Math.cos(BAR_ANGLE) * 60, -Math.sin(BAR_ANGLE) * 60);
        const near = Math.hypot(a.x, a.z) < Math.hypot(b.x, b.z) ? a : b;
        // angle entre (extrémité proche − centre) et (Soleil − centre) = −x
        const angle = Math.acos(((near.x - CENTER) * -1) / Math.hypot(near.x - CENTER, near.z)) * 180 / Math.PI;
        expect(angle).toBeGreaterThan(17);
        expect(angle).toBeLessThan(37);
        expect(near.z).toBeLessThan(0); // l = 90° est vers −z dans le repère direct
    });

    test('bras traînants : la rotation fait croître l\'angle, l\'angle des bras décroît avec le rayon', () => {
        // rotation : le Soleil se déplace vers l = 90° (−z) ; vu du centre, son angle croît
        const sun = sceneAngle({ x: 0, z: 0 });
        const sunLater = sceneAngle({ x: 0, z: -100 });
        expect(wrap(sunLater - sun)).toBeGreaterThan(0);
        ARMS.forEach((arm) => {
            const at = (rModel) => {
                const t = armAngle(arm, rModel);
                return sceneAngle(modelToScene(Math.cos(t) * rModel, Math.sin(t) * rModel));
            };
            expect(wrap(at(300) - at(150))).toBeLessThan(0);
        });
    });
});
