/**
 * Transforme les lignes du catalogue HYG (CSV, champs texte) en données du voisinage solaire.
 * Le fichier produit dérive de HYG Database (astronexus) et reste sous licence CC BY-SA 4.0.
 */
import { equatorialToGalactic, PC_TO_LY } from '../../lib/astro/coordinates.js';

const UNKNOWN_DIST_PC = 100000;

const GREEK = {
    Alp: 'α', Bet: 'β', Gam: 'γ', Del: 'δ', Eps: 'ε', Zet: 'ζ', Eta: 'η', The: 'θ',
    Iot: 'ι', Kap: 'κ', Lam: 'λ', Mu: 'μ', Nu: 'ν', Xi: 'ξ', Omi: 'ο', Pi: 'π',
    Rho: 'ρ', Sig: 'σ', Tau: 'τ', Ups: 'υ', Phi: 'φ', Chi: 'χ', Psi: 'ψ', Ome: 'ω',
};

const text = (v) => (v == null || v === '' ? null : String(v).trim() || null);
const num = (v) => (text(v) == null ? null : Number(v));
const round2 = (v) => Math.round(v * 100) / 100;
const roundOrNull = (v) => (v == null ? null : round2(v));

/** Nom lisible : nom propre, Bayer, Flamsteed, Gliese, HD, puis HIP. */
export function nameOf(row) {
    if (text(row.proper)) return text(row.proper);
    const con = text(row.con);
    const bayer = text(row.bayer);
    if (bayer && con) {
        const [letter, index] = bayer.split('-');
        return `${GREEK[letter] ?? letter}${index ? index : ''} ${con}`;
    }
    if (text(row.flam) && con) return `${text(row.flam)} ${con}`;
    if (text(row.gl)) return text(row.gl);
    if (text(row.hd)) return `HD ${text(row.hd)}`;
    if (text(row.hip)) return `HIP ${text(row.hip)}`;
    return `HYG ${row.id}`;
}

/**
 * @param {object[]} rows lignes HYG (ra en heures, dec en degrés, dist en parsecs)
 * @param {{ maxLy?: number }} [options]
 */
export function buildNeighborhood(rows, { maxLy = 100 } = {}) {
    const stars = [];
    for (const row of rows) {
        const isSun = String(row.id) === '0';
        const distPc = num(row.dist);
        if (!isSun && (distPc == null || distPc <= 0 || distPc >= UNKNOWN_DIST_PC)) continue;
        const distLy = isSun ? 0 : distPc * PC_TO_LY;
        if (distLy > maxLy) continue;
        const p = isSun ? { x: 0, y: 0, z: 0 } : equatorialToGalactic(num(row.ra) * 15, num(row.dec), distLy);
        stars.push({
            id: `hyg:${row.id}`,
            name: isSun ? 'Soleil' : nameOf(row),
            x: round2(p.x), y: round2(p.y), z: round2(p.z),
            mag: roundOrNull(num(row.mag)),
            absmag: roundOrNull(num(row.absmag)),
            bv: roundOrNull(num(row.ci)),
            spect: text(row.spect),
            hip: text(row.hip),
            hd: text(row.hd),
            gl: text(row.gl),
        });
    }
    return { version: 1, source: 'HYG Database v4.1 (astronexus)', license: 'CC BY-SA 4.0', stars };
}
