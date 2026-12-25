import { getSolarBodies } from '../../../../lib/server/solarBodies';

export async function GET(_req, { params }) {
    const { id } = await params;
    const { byId, headers } = await getSolarBodies();
    const body = byId.get(id);
    if (!body) return Response.json({ error: 'Corps inconnu' }, { status: 404, headers: { 'Cache-Control': 'public, s-maxage=60' } });
    return Response.json(body, { headers });
}
