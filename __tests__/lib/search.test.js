import { normalizeName, searchEntries } from '../../lib/search';

const entries = [
    { id: 'a', name: 'Véga' },
    { id: 'b', name: 'Proxima Centauri' },
    { id: 'c', name: 'α Cen' },
    { id: 'd', name: 'HD 10700' },
    { id: 'e', name: 'Barnard’s Proxima' },
];

describe('recherche', () => {
    test('normalizeName : minuscules, sans accents, espaces réduits', () => {
        expect(normalizeName('  Véga   Lyr ')).toBe('vega lyr');
    });
    test('« vega » trouve « Véga » (insensible aux accents)', () => {
        expect(searchEntries(entries, 'vega').map((e) => e.id)).toEqual(['a']);
    });
    test('« prox » : les noms qui commencent par la requête d’abord', () => {
        expect(searchEntries(entries, 'prox').map((e) => e.id)).toEqual(['b', 'e']);
    });
    test('requête vide → aucun résultat ; limite respectée', () => {
        expect(searchEntries(entries, '  ')).toEqual([]);
        expect(searchEntries(entries, 'e', 2)).toHaveLength(2);
    });
    test('un alias (nom NASA d\'une étoile appariée) trouve l\'entrée, une seule fois', () => {
        const withAlias = [{ id: 'hyg:2', name: 'ε Eridani', aliases: ['eps Eri'] }, { id: 'x', name: 'Epsilon Indi' }];
        expect(searchEntries(withAlias, 'eps eri').map((e) => e.id)).toEqual(['hyg:2']);
        expect(searchEntries(withAlias, 'eri').map((e) => e.id)).toEqual(['hyg:2']);
    });
});
