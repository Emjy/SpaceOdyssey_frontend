import { renderHook, waitFor } from '@testing-library/react';
import useNeighborhoodData from '../../hooks/useNeighborhoodData';

// Ordre voulu : l'échec d'abord (il vide le cache du module), puis le chargement réussi.
describe('useNeighborhoodData', () => {
    afterEach(() => { delete global.fetch; });

    test('échec réseau → status error, sans exception', async () => {
        jest.spyOn(console, 'error').mockImplementation(() => {});
        global.fetch = jest.fn(() => Promise.resolve({ ok: false, status: 404 }));
        const { result } = renderHook(() => useNeighborhoodData(true));
        await waitFor(() => expect(result.current.status).toBe('error'));
        expect(result.current.stars).toEqual([]);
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
