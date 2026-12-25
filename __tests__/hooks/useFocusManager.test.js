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
