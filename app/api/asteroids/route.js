import { getSolarBodies } from '../../../lib/server/solarBodies';

const ASTEROID_IDS = ['ceres', 'vesta', 'pallas', 'hygie', 'eugenia', 'junon', 'iris', 'hebe', 'eros', 'mathilde', 'kleopatra', 'sylvia'];

export const dynamic = 'force-dynamic';

export async function GET() {
    const { byId, headers } = await getSolarBodies();
    return Response.json(ASTEROID_IDS.map((id) => byId.get(id)).filter(Boolean), { headers });
}
