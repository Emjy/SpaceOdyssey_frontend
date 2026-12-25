/**
 * Modèle de densité de la Voie lactée (porté de l'exemple validé, formes inchangées).
 *
 * Unités du modèle : 1 = 100 al, centre galactique à l'origine, plan (x, z).
 * Placement selon la réalité (et non selon l'exemple) :
 * - bras du Sagittaire à ~6 000 al à l'intérieur du Soleil, bras de Persée à ~6 500 al à l'extérieur ;
 * - barre à 27° de la ligne Soleil–centre, extrémité proche côté l ∈ ]0°, 90°[ ;
 * - bras traînants dans le repère direct de la scène (rotation horaire vue du pôle nord galactique).
 * Pur : aucun accès à Three.js ni au DOM.
 */

export const MODEL_UNIT_LY = 100;
export const SUN_TO_CENTER_LY = 26000;

const DEG = Math.PI / 180;
const PITCH = Math.tan(17 * DEG);
const R0 = 95;
const SUN_R = SUN_TO_CENTER_LY / MODEL_UNIT_LY; // 260

function h2(x, y) {
    let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function vnoise(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), w = yf * yf * (3 - 2 * yf);
    const a = h2(xi, yi), b = h2(xi + 1, yi), c = h2(xi, yi + 1), d = h2(xi + 1, yi + 1);
    return a + (b - a) * u + (c - a) * w + (a - b - c + d) * u * w;
}

/** Bruit fractal (5 octaves), valeurs dans [0, 1[. */
export function fbm(x, z) {
    let v = 0, a = 0.5;
    for (let i = 0; i < 5; i++) {
        v += a * vnoise(x, z);
        x *= 2.03; z *= 2.03; a *= 0.5;
    }
    return v;
}

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const spiral = (r) => Math.log(Math.sqrt(r * r + R0 * R0) / (R0 * 1.414)) / PITCH;

/** Angle du Soleil dans le modèle (choisi librement : seule la géométrie relative compte). */
const SUN_THETA = 1.2;

/** Barre : 27° de la ligne Soleil–centre ; extrémité proche du côté l ∈ ]0°, 90°[. */
export const BAR_ANGLE = SUN_THETA - 27 * DEG;

// Décalages calés pour placer les crêtes réelles le long de la ligne Soleil–centre
// (Persée à ~325 unités, Sagittaire à ~202 ; petite correction du bruit d'angle), Scutum-Centaure opposé à Persée, la Règle opposée au Sagittaire.
const PERSEUS_OFF = SUN_THETA - spiral(325) - 0.12;
const SAGITTARIUS_OFF = SUN_THETA - spiral(202) - 0.06;

export const ARMS = [
    { name: 'Bras Scutum-Centaure', off: PERSEUS_OFF + Math.PI, w: 1.0 },
    { name: 'Bras de Persée', off: PERSEUS_OFF, w: 1.0 },
    { name: 'Bras du Sagittaire', off: SAGITTARIUS_OFF, w: 0.55 },
    { name: 'Bras de la Règle', off: SAGITTARIUS_OFF + Math.PI, w: 0.55 },
];

export const SUN_MODEL = { r: SUN_R, theta: SUN_THETA };

/** Angle (rad, modèle) de la crête d'un bras au rayon r (unités du modèle). */
export const armAngle = (arm, r) => arm.off + spiral(r);

/** Angle perturbé commun au disque et aux bras (ondulations + bruit, comme l'exemple). */
function perturbedAngle(x, z, r) {
    const a0 = Math.atan2(z, x);
    return a0 + 0.1 * Math.sin(a0 * 2 + r * 0.011) + 0.06 * Math.sin(a0 * 3 - r * 0.02 + 1.7)
        + (fbm(x * 0.004 + 9, z * 0.004) - 0.5) * 0.3;
}

function armTerm(arm, x, z, r, th) {
    const grow = Math.min(1, Math.max(0, (r - R0 * 0.85) / 40));
    const wd = 30 + r * 0.16;
    const d = wrap(th - armAngle(arm, r)) * r;
    const along = Math.exp(-Math.max(0, r - R0) / 330);
    const clump = 0.3 + 1.2 * fbm(x * 0.018 + arm.off * 7, z * 0.018);
    const stars = arm.w * Math.exp(-((d / wd) ** 2)) * clump * grow * along;
    const dd = wrap(th - armAngle(arm, r) + 0.12) * r;
    const dust = arm.w * Math.exp(-((dd / (wd * 0.45)) ** 2)) * grow * along;
    return { stars, dust };
}

/** Contribution d'un seul bras en (x, z) du modèle (même formule que dans `model`). */
export function armProfile(armIndex, x, z) {
    const r = Math.hypot(x, z);
    return armTerm(ARMS[armIndex], x, z, r, perturbedAngle(x, z, r)).stars;
}

/** Densités du modèle en (x, z) : disque, bulbe et barre, bras, poussière. */
export function model(x, z) {
    const r = Math.hypot(x, z);
    const th = perturbedAngle(x, z, r);
    const fade = r > 430 ? Math.exp(-(((r - 430) / 70) ** 2)) : 1;
    const disk = Math.exp(-r / 175) * fade;
    const cb = Math.cos(BAR_ANGLE), sb = Math.sin(BAR_ANGLE);
    const bx = x * cb + z * sb, bz = -x * sb + z * cb;
    const bulge = Math.exp(-((bx / 80) ** 2 + (bz / 26) ** 2)) * 0.75 + Math.exp(-((r / 32) ** 2)) * 0.9;
    let arms = 0, dust = 0;
    for (const arm of ARMS) {
        const t = armTerm(arm, x, z, r, th);
        arms += t.stars;
        dust += t.dust;
    }
    const fil = fbm(x * 0.06 + 3, z * 0.06 - 5);
    dust = Math.min(1, dust * fil * fil * fil * 3.2 * fade * Math.min(1, r / 60));
    return { r, disk, bulge, arms, dust };
}

/**
 * Structure fine le long des bras, pour les textures : sillon de poussière au cœur du bras (`lane`),
 * enveloppe large des bras (`broad`) et direction locale de la spirale (`tx`, `tz`, unitaire).
 */
export function armStructure(x, z) {
    const r = Math.hypot(x, z) || 1e-6;
    const th = perturbedAngle(x, z, r);
    const grow = Math.min(1, Math.max(0, (r - R0 * 0.85) / 40));
    const along = Math.exp(-Math.max(0, r - R0) / 420);
    const wd = 30 + r * 0.16;
    let lane = 0, broad = 0;
    for (const arm of ARMS) {
        const d = wrap(th - armAngle(arm, r)) * r;
        const dl = wrap(th - armAngle(arm, r) + 0.045) * r;
        lane += Math.sqrt(arm.w) * Math.exp(-((dl / (wd * 0.22)) ** 2)) * grow * along;
        broad += arm.w * Math.exp(-((d / (wd * 1.7)) ** 2)) * grow * along;
    }
    const q = (r * r) / ((r * r + R0 * R0) * PITCH); // part tangentielle de la spirale pour un pas radial de 1
    const n = Math.hypot(1, q);
    return { lane, broad, tx: (x - q * z) / (r * n), tz: (z + q * x) / (r * n) };
}

// Repère de la scène : origine au Soleil, x vers le centre, z vers l = 270°.
// u = direction centre → Soleil dans le modèle, v = u tourné de +90°.
// La correspondance est une symétrie (u → −x, v → +z) : elle rend les bras traînants dans la scène.
const UX = Math.cos(SUN_THETA), UZ = Math.sin(SUN_THETA);
const VX = -UZ, VZ = UX;

/** Point du modèle → scène (al, origine Soleil, centre galactique en +x). */
export function modelToScene(mx, mz, my = 0) {
    const along = mx * UX + mz * UZ;
    const perp = mx * VX + mz * VZ;
    return {
        x: SUN_TO_CENTER_LY - along * MODEL_UNIT_LY,
        y: my * MODEL_UNIT_LY,
        z: perp * MODEL_UNIT_LY,
    };
}

/** Point de la scène (al) → modèle. */
export function sceneToModel(x, z) {
    const along = (SUN_TO_CENTER_LY - x) / MODEL_UNIT_LY;
    const perp = z / MODEL_UNIT_LY;
    return { x: along * UX + perp * VX, z: along * UZ + perp * VZ };
}
