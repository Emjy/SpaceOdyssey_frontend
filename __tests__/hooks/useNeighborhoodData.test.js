import { renderHook, waitFor } from '@testing-library/react';
import useNeighborhoodData from '../../hooks/useNeighborhoodData';

// Ordre voulu : l'échec d'abord (il vide le cache du module), puis le chargement réussi.
describe('useNeighborhoodData', () => {
    let idle = [];
    beforeEach(() => {
        idle = [];
        // moment calme simulé : le rappel part au prochain tour, et reste observable
        window.requestIdleCallback = jest.fn((fn) => { idle.push(fn); return setTimeout(fn, 0); });
        window.cancelIdleCallback = jest.fn((id) => clearTimeout(id));
    });
    afterEach(() => { delete global.fetch; delete window.requestIdleCallback; delete window.cancelIdleCallback; });

    test('attend un moment calme du navigateur avant de télécharger', () => {
        global.fetch = jest.fn(() => new Promise(() => {}));
        renderHook(() => useNeighborhoodData(true));
        expect(window.requestIdleCallback).toHaveBeenCalledTimes(1);
        expect(global.fetch).not.toHaveBeenCalled();
    });

    test('échec réseau → status error, sans exception', async () => {
        jest.spyOn(console, 'error').mockImplementation(() => {});
        global.fetch = jest.fn(() => Promise.resolve({ ok: false, status: 404 }));
        const { result } = renderHook(() => useNeighborhoodData(true));
        await waitFor(() => expect(result.current.status).toBe('error'));
        expect(result.current.stars).toEqual([]);
        console.error.mockRestore();
    });

    test('nouvelle tentative après un échec : « chargement », pas l\'ancienne erreur', async () => {
        jest.spyOn(console, 'error').mockImplementation(() => {});
        global.fetch = jest.fn(() => Promise.resolve({ ok: false, status: 503 }));
        const { result, rerender } = renderHook(({ active }) => useNeighborhoodData(active), { initialProps: { active: true } });
        await waitFor(() => expect(result.current.status).toBe('error'));
        let finish;
        global.fetch = jest.fn(() => new Promise((resolve) => { finish = resolve; })); // nouvelle requête en cours
        rerender({ active: false });
        rerender({ active: true });
        expect(result.current.status).toBe('loading');
        await waitFor(() => expect(global.fetch).toHaveBeenCalled()); // requête lancée au moment calme
        finish({ ok: false, status: 503 }); // échoue à nouveau : le cache du module est vidé pour le test suivant
        await waitFor(() => expect(result.current.status).toBe('error'));
        console.error.mockRestore();
    });

    test('ne charge rien tant que le niveau est fermé, puis une seule fois', async () => {
        global.fetch = jest.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve({ stars: [{ id: 'hyg:0' }] }) }));
        const { result, rerender } = renderHook(({ active }) => useNeighborhoodData(active), { initialProps: { active: false } });
        expect(global.fetch).not.toHaveBeenCalled();
        rerender({ active: true });
        await waitFor(() => expect(result.current.status).toBe('ready'));
        expect(result.current.stars).toHaveLength(1);
        rerender({ active: false });
        rerender({ active: true });
        expect(global.fetch).toHaveBeenCalledTimes(1);
    });
});
