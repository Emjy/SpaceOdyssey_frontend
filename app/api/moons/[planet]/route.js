import { getSolarBodies, moonsOf } from '../../../../lib/server/solarBodies';

/** Toutes les lunes nommées d'une planète en une seule réponse. */
export async function GET(_req, { params }) {
    const { planet: id } = await params;
    const { byId, headers } = await getSolarBodies();
    const planet = byId.get(id);
    if (!planet) return Response.json({ error: 'Planète inconnue' }, { status: 404, headers: { 'Cache-Control': 'public, s-maxage=60' } });
    return Response.json(moonsOf(byId, planet), { headers });
}
