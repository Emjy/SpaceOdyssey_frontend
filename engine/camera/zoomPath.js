/**
 * Trajet « zoom et déplacement » perçu à vitesse constante (van Wijk & Nuij, 2003).
 * `from` et `to` : distances caméra–cible ; `travel` : distance entre les deux cibles.
 * Pour un long trajet, la caméra recule, avance, puis se rapproche ; pour une plongée, la cible
 * reste dans le champ jusqu'au bout.
 * @returns {{ length: number, at: (t: number) => { fraction: number, distance: number } }}
 *   length : longueur perçue (sert à la durée) ; fraction : part du chemin entre les cibles.
 */
const RHO = Math.SQRT2;

export function zoomPath(from, to, travel) {
    if (travel < 1e-9 * Math.max(from, to)) {
        const k = Math.log(to / from);
        return { length: Math.abs(k) / RHO, at: (t) => ({ fraction: t, distance: from * Math.exp(k * t) }) };
    }
    const rho2 = RHO * RHO, rho4 = rho2 * rho2, d2 = travel * travel;
    const r0 = -Math.asinh((to * to - from * from + rho4 * d2) / (2 * from * rho2 * travel));
    const r1 = -Math.asinh((to * to - from * from - rho4 * d2) / (2 * to * rho2 * travel));
    const length = (r1 - r0) / RHO;
    // sinh(a) / (cosh(r0)·cosh(b)) est stable aux grandes valeurs, contrairement à cosh·tanh − sinh
    return {
        length,
        at: (t) => {
            const a = RHO * length * t;
            const b = a + r0;
            return {
                fraction: Math.min(1, Math.max(0, from / (rho2 * travel) * Math.sinh(a) / Math.cosh(b))),
                distance: from * Math.cosh(r0) / Math.cosh(b),
            };
        },
    };
}
