import { renderHook, act } from '@testing-library/react';
import useFocusManager from '../../hooks/useFocusManager';

jest.mock('../../lib/solarApi', () => ({
    fetchBody: jest.fn(() => Promise.resolve(null)),
    getMoonStubsFromPlanet: jest.fn(() => []),
}));

const systems = [{ id: 'exo_a', name: 'A', milkyWayKey: 'A', planets: [{ name: 'A b' }], starColor: '#fff' }];

describe('useFocusManager : choix d’une étoile dans le menu', () => {
    test('depuis la Voie lactée : demande de vol (le système s’ouvre à l’arrivée)', () => {
        const { result } = renderHook(() => useFocusManager([], [], systems));
        expect(result.current.selectedMilkyWay).toBeNull();
        act(() => result.current.flyToStarSystem('exo_a'));
        expect(result.current.flyToSystemRequest).toEqual({ id: 'exo_a', nonce: 1 });
        expect(result.current.selectedMilkyWay).toBeNull();
    });

    test('depuis un système : ouverture directe', () => {
        const { result } = renderHook(() => useFocusManager([], [], systems));
        act(() => result.current.focusStarSystem('solar'));
        act(() => result.current.flyToStarSystem('exo_a'));
        expect(result.current.selectedMilkyWay).toBe('A');
        expect(result.current.flyToSystemRequest.nonce).toBe(0);
    });
});

describe('useFocusManager : lune déjà choisie', () => {
    test('vue orbitale : la rechoisir la désélectionne (comportement inchangé)', async () => {
        const { result } = renderHook(() => useFocusManager([], [], systems));
        await act(async () => { await result.current.focusMoon('mimas', 'Saturn'); });
        expect(result.current.selectedMoon).toBe('mimas');
        await act(async () => { await result.current.focusMoon('mimas', 'Saturn'); });
        expect(result.current.selectedMoon).toBeNull();
    });

    test('catalogue (toggle: false) : la rechoisir ne change rien', async () => {
        const { result } = renderHook(() => useFocusManager([], [], systems));
        await act(async () => { await result.current.focusMoon('mimas', 'Saturn'); });
        await act(async () => { await result.current.focusMoon('mimas', 'Saturn', { toggle: false }); });
        expect(result.current.selectedMoon).toBe('mimas');
    });
});
