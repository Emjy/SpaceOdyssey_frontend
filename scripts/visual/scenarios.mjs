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
    await page.getByLabel('Options').click();
    await page.getByText(label, { exact: true }).click();
}

// Joués dans l'ordre, sur une même page.
export const SCENARIOS = [
    { name: '01-voie-lactee', frames: 60, run: async () => {} },
    { name: '02-systeme-solaire', frames: 360, run: (p) => pick(p, 'Étoiles', 'Soleil') },
    { name: '03-focus-terre', frames: 240, run: (p) => pick(p, 'Corps célestes', 'Earth') },
    { name: '04-focus-lune', frames: 240, run: (p) => pick(p, 'Lunes', 'La Lune') },
    { name: '05-exo-HOST-0003', frames: 360, run: (p) => pick(p, 'Soleil', 'HOST-0003') },
    { name: '06-exoplanete-HOST-0003-b', frames: 240, run: (p) => pick(p, 'Corps célestes', 'HOST-0003 b') },
    { name: '07-retour-solaire', frames: 360, run: (p) => pick(p, 'HOST-0003', 'Soleil') },
    { name: '08-catalogue', frames: 60, run: (p) => p.getByText('Catalogue', { exact: true }).click() },
    { name: '09-vue-dessus', frames: 120, run: async (p) => { await p.getByText('Vue orbitale', { exact: true }).click(); await setting(p, 'Vue du dessus'); } },
    { name: '10-vue-cote', frames: 120, run: (p) => setting(p, 'Vue de face') },
    { name: '11-reset', frames: 120, run: (p) => p.keyboard.press('r') },
    { name: '12-voisinage', frames: 120, run: (p) => pick(p, 'Soleil', 'Voisinage solaire') },
];
