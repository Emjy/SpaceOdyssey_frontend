import { getSolarBodies } from '../../../lib/server/solarBodies';

const PLANET_IDS = ['mercure', 'venus', 'terre', 'mars', 'jupiter', 'saturne', 'uranus', 'neptune', 'pluton'];

export const dynamic = 'force-dynamic'; // le cache est géré par les en-têtes et par solarBodies

export async function GET() {
    const { byId, headers } = await getSolarBodies();
    return Response.json(PLANET_IDS.map((id) => byId.get(id)).filter(Boolean), { headers });
}
