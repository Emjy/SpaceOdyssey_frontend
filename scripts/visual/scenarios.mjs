// Scénarios de parité visuelle. Chaque scénario agit sur l'interface puis fait avancer
// l'horloge du mode test (?test=1) d'un nombre fixe d'images avant la capture.

const FRAME_MS = 1000 / 60;

export async function stepFrames(page, frames) {
    await page.evaluate(async ({ frames: n, frameMs }) => {
        for (let i = 0; i < n; i++) {
            window.__SPACE_TEST__.advanceClock(frameMs);
            await new Promise((r) => requestAnimationFrame(() => r()));
        }
    }, { frames, frameMs: FRAME_MS });
}

async function pick(page, menuLabel, itemLabel) {
    await page.getByText(menuLabel, { exact: true }).first().click();
    await page.waitForTimeout(300);
    await page.getByText(itemLabel, { exact: true }).first().click();
}

async function setting(page, label) {
    await page.getByRole('button', { name: label, exact: true }).click(); // barre des vues
}

/** Clique là où au moins deux systèmes tombent dans le rayon de prise (liste de choix attendue). */
async function clickCrowdedSystem(page) {
    const point = await page.evaluate(() => {
        const engine = window.__SPACE_TEST__.engine;
        const { camera, milkyWay } = engine;
        const viewport = engine.viewportSize();
        const v = camera.position.clone();
        for (const s of milkyWay.systems) {
            v.set(s.galactic.x, s.galactic.y, s.galactic.z).project(camera);
            if (v.z > 1 || Math.abs(v.x) > 0.8 || Math.abs(v.y) > 0.8) continue;
            const cursor = { x: (v.x + 1) / 2 * viewport.width, y: (1 - v.y) / 2 * viewport.height };
            if (milkyWay.pickSystems(camera, cursor, viewport).length >= 2) return cursor;
        }
        return null;
    });
    if (!point) throw new Error('aucun groupe de systèmes à l\'écran pour la liste de choix');
    await page.mouse.click(point.x, point.y);
    await page.getByRole('listbox').waitFor({ timeout: 5000 });
}

// Joués dans l'ordre, sur une même page.
export const SCENARIOS = [
    { name: '01-voie-lactee', frames: 60, run: async () => {} },
    { name: '02-systeme-solaire', frames: 400, run: (p) => pick(p, 'Choisir une étoile', 'Soleil') },
    { name: '03-focus-terre', frames: 240, run: (p) => pick(p, 'Choisir un corps', 'Terre') },
    { name: '04-focus-lune', frames: 240, run: async (p) => { await p.getByText('Choisir une lune', { exact: true }).first().click(); await p.waitForTimeout(300); await p.getByRole('button', { name: 'Lune', exact: true }).last().click(); } },
    { name: '05-exo-HOST-0003', frames: 400, run: (p) => pick(p, 'Soleil', 'HOST-0003') },
    { name: '06-exoplanete-HOST-0003-b', frames: 240, run: (p) => pick(p, 'Choisir un corps', 'HOST-0003 b') },
    { name: '07-retour-solaire', frames: 400, run: (p) => pick(p, 'HOST-0003', 'Soleil') },
    { name: '08-catalogue', frames: 60, run: (p) => p.getByText('Catalogue', { exact: true }).click() },
    { name: '09-vue-dessus', frames: 120, run: async (p) => { await p.getByText('Vue orbitale', { exact: true }).click(); await setting(p, 'Vue du dessus'); } },
    { name: '10-vue-cote', frames: 120, run: (p) => setting(p, 'Vue de face') },
    { name: '11-reset', frames: 120, run: (p) => p.keyboard.press('r') },
    { name: '12-voisinage', frames: 400, run: (p) => pick(p, 'Soleil', 'Voisinage solaire') },
    { name: '13-vue-ensemble', frames: 400, run: (p) => p.getByRole('button', { name: "Vue d'ensemble" }).click() },
    { name: '14-par-la-tranche', frames: 400, run: (p) => p.getByRole('button', { name: 'Par la tranche' }).click() },
    { name: '15-aller-au-soleil', frames: 400, run: (p) => p.getByRole('button', { name: 'Aller au Soleil' }).click() },
    { name: '16-liste-choix', frames: 30, run: async (p) => { await pick(p, 'Soleil', 'Voisinage solaire'); await stepFrames(p, 400); await clickCrowdedSystem(p); } },
];
