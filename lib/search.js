/** Normalise un nom pour la recherche : minuscules, sans accents, espaces réduits. */
export function normalizeName(value) {
    return String(value ?? '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/\s+/g, ' ')
        .trim();
}

/**
 * Recherche par nom : ceux qui commencent par la requête, puis ceux qui la contiennent.
 * @param {Array<{ id: string, name: string }>} entries
 * @param {string} query
 * @param {number} [limit]
 */
export function searchEntries(entries, query, limit = 8) {
    const q = normalizeName(query);
    if (!q) return [];
    const starts = [];
    const contains = [];
    for (const entry of entries) {
        const name = normalizeName(entry.name);
        if (name.startsWith(q)) starts.push(entry);
        else if (name.includes(q)) contains.push(entry);
        if (starts.length >= limit) break;
    }
    return [...starts, ...contains].slice(0, limit);
}
