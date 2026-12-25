// Noms français des corps célestes, pour l'affichage et pour Wikipédia.

const NAMES = {
    soleil: 'Soleil',
    terre: 'Terre',
    lune: 'Lune',
    milkyway: 'Voie Lactée',
    sagittariusA: 'Sagittarius A*',
};

/** Nom affiché : français, sans article ni numéro d'astéroïde (« (1) Cérès » → « Cérès »). */
export function displayName(body) {
    if (!body) return '';
    const name = NAMES[body.id] ?? body.name ?? body.englishName ?? body.id ?? '';
    return String(name).replace(/^\(\d+\)\s*/, '');
}

// Titres exacts : « Mercure » ou « Mars » seuls mènent à une page d'homonymie, « La Terre » au roman de Zola.
const WIKI_TITLES = {
    soleil: ['Soleil', 'Sun'],
    lune: ['Lune', 'Moon'],
    mercure: ['Mercure (planète)', 'Mercury (planet)'],
    venus: ['Vénus (planète)', 'Venus'],
    terre: ['Terre', 'Earth'],
    mars: ['Mars (planète)', 'Mars'],
    jupiter: ['Jupiter (planète)', 'Jupiter'],
    saturne: ['Saturne (planète)', 'Saturn'],
    uranus: ['Uranus (planète)', 'Uranus'],
    neptune: ['Neptune (planète)', 'Neptune'],
    pluton: ['Pluton (planète naine)', 'Pluto'],
    milkyway: ['Voie lactée', 'Milky Way'],
    andromeda: ["Galaxie d'Andromède", 'Andromeda Galaxy'],
};

/**
 * Pages Wikipédia à essayer dans l'ordre, françaises d'abord.
 * @returns {[('fr'|'en'), string][]}
 */
export function wikipediaTitles(body) {
    if (!body) return [];
    const known = WIKI_TITLES[body.id];
    if (known) return [['fr', known[0]], ['en', known[1]]];

    const fr = displayName(body) || null;
    const en = body.englishName?.trim() || null;
    let titles;
    if (body.bodyType === 'Moon') {
        titles = [['fr', `${fr} (lune)`], ['fr', fr], ['en', en && `${en} (moon)`], ['en', en]];
    } else if (body.bodyType === 'Asteroid') {
        titles = [['fr', body.name], ['en', en]]; // titres « (1) Cérès », « 4 Vesta »
    } else if (body.bodyType === 'Galaxy') {
        const galaxyEn = body.sourceId?.trim() || (en && (en.includes('Galaxy') ? en : `${en} Galaxy`));
        titles = [['fr', body.name?.trim()], ['en', galaxyEn]];
    } else {
        titles = [['fr', fr], ['en', en]];
    }
    const seen = new Set();
    return titles.filter(([lang, title]) => {
        const key = `${lang}:${title}`;
        if (!title || title.startsWith('null') || seen.has(key)) return false;
        seen.add(key);
        return true;
    });
}
