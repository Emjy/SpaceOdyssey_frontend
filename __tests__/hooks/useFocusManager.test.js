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

    test('depuis un autre système : retour dans la Voie lactée puis vol', () => {
        const { result } = renderHook(() => useFocusManager([], [], systems));
        act(() => result.current.focusStarSystem('solar'));
        act(() => result.current.flyToStarSystem('exo_a'));
        expect(result.current.selectedMilkyWay).toBeNull();
        expect(result.current.flyToSystemRequest).toEqual({ id: 'exo_a', nonce: 1 });
    });

    test('étoile déjà ouverte : vue d’ensemble du système, sans vol', () => {
        const { result } = renderHook(() => useFocusManager([], [], systems));
        act(() => result.current.focusStarSystem('exo_a'));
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

describe('useFocusManager : fiches et zoom arrière', () => {
    const { fetchBody } = jest.requireMock('../../lib/solarApi');
    const planets = [{ id: 'saturne', englishName: 'Saturn' }, { id: 'mars', englishName: 'Mars' }];

    test('une fiche de lune en retard ne remplace pas la planète choisie depuis', async () => {
        let resolve;
        fetchBody.mockImplementationOnce(() => new Promise((r) => { resolve = r; }));
        const { result } = renderHook(() => useFocusManager(planets, [], systems));
        await act(async () => { await result.current.focusPlanet('saturne'); });
        act(() => { result.current.focusMoon('mimas'); });
        await act(async () => { await result.current.focusPlanet('mars'); });
        await act(async () => { resolve({ id: 'mimas' }); });
        expect(result.current.infos.id).toBe('mars');
    });

    test('leaveTo : lune → planète → système → galaxie', async () => {
        const { result } = renderHook(() => useFocusManager(planets, [], systems));
        await act(async () => { await result.current.focusPlanet('saturne'); });
        await act(async () => { await result.current.focusMoon('mimas'); });
        act(() => result.current.leaveTo('planet'));
        expect(result.current).toMatchObject({ selectedMoon: null, selectedPlanet: 'saturne', infos: { id: 'saturne' } });
        const nonce = result.current.focusStarNonce;
        act(() => result.current.leaveTo('system'));
        expect(result.current).toMatchObject({ selectedPlanet: null, selectedMilkyWay: 'Solar System', infos: { id: 'soleil' }, focusStarNonce: nonce });
        act(() => result.current.leaveTo('galaxy'));
        expect(result.current).toMatchObject({ selectedMilkyWay: null, infos: { id: 'milkyway' } });
    });
});
