import React, { StrictMode } from 'react';
import { render, act, screen, fireEvent } from '@testing-library/react';

const instances = [];
jest.mock('../../engine/SpaceEngine', () => ({
    SpaceEngine: jest.fn().mockImplementation(() => {
        const listeners = {};
        const engine = {
            listeners,
            disposed: false,
            on: jest.fn((type, fn) => { listeners[type] = fn; return () => { delete listeners[type]; }; }),
            setData: jest.fn(),
            setView: jest.fn(),
            setMoons: jest.fn(),
            resetView: jest.fn(),
            topView: jest.fn(),
            sideView: jest.fn(),
            focusStar: jest.fn(),
            travelTo: jest.fn(() => true),
            flyToView: jest.fn(() => true),
            choosePick: jest.fn(() => true),
            goToSystem: jest.fn(() => true),
            closePickList: jest.fn(),
            getNeighborhoodStar: jest.fn((id) => ({ id, name: 'Sirius', spect: 'A1V', distanceLy: 8.6 })),
            dispose: jest.fn(() => { engine.disposed = true; }),
        };
        instances.push(engine);
        return engine;
    }),
}));
const mockNeighborhood = { stars: [], status: 'ready' }; // stable, comme le résultat mémorisé du vrai hook
jest.mock('../../hooks/useNeighborhoodData', () => ({
    __esModule: true,
    default: jest.fn(() => mockNeighborhood),
}));
jest.mock('../../lib/solarApi', () => ({
    fetchBody: jest.fn(() => Promise.resolve(null)),
    getMoonStubsFromPlanet: jest.fn(() => []),
}));

import SpaceScene from '../../components/SpaceScene';

const baseProps = {
    planets: [{ id: 'mars', englishName: 'Mars' }],
    selectedMilkyWay: 'Solar System',
    focusPlanet: jest.fn(),
    focusMoon: jest.fn(),
    focusAsteroid: jest.fn(),
    focusStarSystem: jest.fn(),
    focusNeighborhood: jest.fn(),
};

beforeEach(() => { instances.length = 0; jest.clearAllMocks(); });

describe('SpaceScene', () => {
    test('StrictMode : un seul moteur vivant, l’autre est libéré', () => {
        const { unmount } = render(<StrictMode><SpaceScene {...baseProps} /></StrictMode>);
        const alive = instances.filter((e) => !e.disposed);
        expect(instances.length).toBeGreaterThanOrEqual(1);
        expect(alive).toHaveLength(1);
        instances.filter((e) => e !== alive[0]).forEach((e) => expect(e.dispose).toHaveBeenCalled());
        unmount();
        expect(alive[0].dispose).toHaveBeenCalled();
    });

    test('crédit des textures affiché dans le système solaire seulement', () => {
        const credit = 'Textures : Solar System Scope (CC BY 4.0), NASA / USGS';
        const { rerender } = render(<SpaceScene {...baseProps} />);
        expect(screen.getByText(credit)).toBeInTheDocument();
        rerender(<SpaceScene {...baseProps} selectedMilkyWay={null} />);
        expect(screen.queryByText(credit)).toBeNull();
    });

    test('les données et la vue sont transmises au moteur', () => {
        render(<SpaceScene {...baseProps} selectedPlanet="mars" showHZ={false} />);
        const engine = instances.at(-1);
        expect(engine.setData).toHaveBeenCalledWith(expect.objectContaining({ planets: baseProps.planets }));
        expect(engine.setView).toHaveBeenLastCalledWith(expect.objectContaining({
            system: 'solar',
            selection: { planet: 'mars', moon: null, asteroid: null },
            showHabitableZone: false,
        }));
    });

    test('incrémenter topDownNonce → topView appelé une fois (rien au montage)', () => {
        const { rerender } = render(<SpaceScene {...baseProps} topDownNonce={2} />);
        const engine = instances.at(-1);
        expect(engine.topView).not.toHaveBeenCalled();
        rerender(<SpaceScene {...baseProps} topDownNonce={3} />);
        expect(engine.topView).toHaveBeenCalledTimes(1);
    });

    test('un select planète → focusPlanet(id, systemId)', () => {
        render(<SpaceScene {...baseProps} />);
        const engine = instances.at(-1);
        act(() => engine.listeners.select({ type: 'planet', id: 'mars', systemId: 'solar' }));
        expect(baseProps.focusPlanet).toHaveBeenCalledWith('mars', 'solar');
        act(() => engine.listeners.select({ type: 'galaxy-star', id: 'HOST-1', systemId: 'HOST-1' }));
        expect(baseProps.focusStarSystem).toHaveBeenCalledWith('HOST-1');
        act(() => engine.listeners.select({ type: 'moon', id: 'lune', parentId: 'terre' }));
        expect(baseProps.focusMoon).toHaveBeenCalledWith('lune', 'terre');
    });

    test('plongée vers le Soleil → système solaire ; arrivée sur une étoile à planètes → son système', () => {
        render(<SpaceScene {...baseProps} />);
        const engine = instances.at(-1);
        act(() => engine.listeners.select({ type: 'galaxy-star', id: 'solar', systemId: 'solar' }));
        expect(baseProps.focusStarSystem).toHaveBeenCalledWith('solar');
        expect(baseProps.focusNeighborhood).not.toHaveBeenCalled();
        act(() => engine.listeners.select({ type: 'neighborhood-star', id: 'hyg:9', systemId: 'exo_x' }));
        expect(baseProps.focusStarSystem).toHaveBeenCalledWith('exo_x');
    });

    test('Voie lactée : vue transmise (system null), panneau de recherche et fiche d\'arrivée', () => {
        const { container } = render(<SpaceScene {...baseProps} selectedMilkyWay={null} />);
        const engine = instances.at(-1);
        expect(engine.setView).toHaveBeenLastCalledWith(expect.objectContaining({ system: null }));
        expect(screen.getByRole('button', { name: 'Rechercher une étoile' })).toBeTruthy();
        act(() => engine.listeners.select({ type: 'neighborhood-star', id: 'hyg:1', systemId: null }));
        expect(container.textContent).toContain('8,6 al du Soleil');
    });

    test('overlay et infobulle passent par le DOM, sans re-render', () => {
        const { container } = render(<SpaceScene {...baseProps} />);
        const engine = instances.at(-1);
        act(() => engine.listeners.overlay(0.5));
        act(() => engine.listeners.tooltip({ text: 'MARS', x: 10, y: 20 }));
        expect(container.textContent).toContain('MARS');
        const tooltip = container.querySelector('[data-role="tooltip"]');
        expect(tooltip.style.opacity).toBe('1');
        expect(tooltip.style.left).toBe('10px');
        expect(container.querySelector('[data-role="overlay"]').style.opacity).toBe('0.5');
        act(() => engine.listeners.tooltip(null));
        expect(tooltip.style.opacity).toBe('0');
    });

    test('voisinage : la recherche utilise les entrées du moteur (une étoile appariée = une suggestion)', () => {
        render(<SpaceScene {...baseProps} selectedMilkyWay={null} />);
        const engine = instances.at(-1);
        act(() => engine.listeners.neighborhoodEntries([
            { id: 'hyg:2', name: 'ε Eridani', aliases: ['eps Eri'] },
            { id: 'hyg:3', name: 'Véga', aliases: [] },
        ]));
        fireEvent.click(screen.getByRole('button', { name: 'Rechercher une étoile' }));
        fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'eps' } });
        const buttons = screen.getAllByRole('button').filter((b) => b.textContent === 'ε Eridani');
        expect(buttons).toHaveLength(1);
        fireEvent.click(buttons[0]);
        expect(engine.travelTo).toHaveBeenCalledWith('hyg:2');
    });

    test('boutons de vue et voisinage par nonce → flyToView', () => {
        const { rerender } = render(<SpaceScene {...baseProps} selectedMilkyWay={null} flyNeighborhoodNonce={0} />);
        const engine = instances.at(-1);
        fireEvent.click(screen.getByRole('button', { name: 'Par la tranche' }));
        expect(engine.flyToView).toHaveBeenCalledWith('edge');
        rerender(<SpaceScene {...baseProps} selectedMilkyWay={null} flyNeighborhoodNonce={1} />);
        expect(engine.flyToView).toHaveBeenLastCalledWith('neighborhood');
    });

    test('étoile choisie au menu depuis la Voie lactée → vol (goToSystem)', () => {
        const { rerender } = render(<SpaceScene {...baseProps} selectedMilkyWay={null} flyToSystemRequest={{ id: null, nonce: 0 }} />);
        const engine = instances.at(-1);
        rerender(<SpaceScene {...baseProps} selectedMilkyWay={null} flyToSystemRequest={{ id: 'exo_a', nonce: 1 }} />);
        expect(engine.goToSystem).toHaveBeenCalledWith('exo_a');
    });

    test('étoile sans position (vol impossible) → ouverture directe', () => {
        const { rerender } = render(<SpaceScene {...baseProps} selectedMilkyWay={null} />);
        const engine = instances.at(-1);
        engine.goToSystem.mockReturnValue(false);
        rerender(<SpaceScene {...baseProps} selectedMilkyWay={null} flyToSystemRequest={{ id: 'exo_x', nonce: 1 }} />);
        expect(baseProps.focusStarSystem).toHaveBeenCalledWith('exo_x');
    });

    test('liste de choix : affichée sur l\'événement, un choix appelle choosePick', () => {
        render(<SpaceScene {...baseProps} selectedMilkyWay={null} />);
        const engine = instances.at(-1);
        act(() => engine.listeners.pickList({ x: 10, y: 10, items: [
            { systemId: 'A', name: 'Alpha', distanceLy: 10 }, { systemId: 'B', name: 'Beta', distanceLy: 20 },
        ] }));
        fireEvent.click(screen.getByRole('option', { name: /Beta/ }));
        expect(engine.choosePick).toHaveBeenCalledWith('B');
        act(() => engine.listeners.pickList(null));
        expect(screen.queryByRole('listbox')).toBeNull();
    });

    test('dans un système : vues du système (remontées à la page) et zone habitable', () => {
        const onSystemView = jest.fn();
        const onToggleHZ = jest.fn();
        render(<SpaceScene {...baseProps} onSystemView={onSystemView} onToggleHZ={onToggleHZ} />);
        expect(screen.queryByRole('button', { name: 'Par la tranche' })).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: 'Vue du dessus' }));
        expect(onSystemView).toHaveBeenCalledWith('top');
        fireEvent.click(screen.getByRole('button', { name: 'Zone habitable' }));
        expect(onToggleHZ).toHaveBeenCalled();
    });

    test('sans planètes ni astéroïdes en props : un nouveau rendu ne renvoie pas de nouvelles données au moteur', () => {
        const props = { ...baseProps };
        delete props.planets;
        const { rerender } = render(<SpaceScene {...props} />);
        const engine = instances.at(-1);
        const calls = engine.setData.mock.calls.length;
        rerender(<SpaceScene {...props} showHZ={false} />);
        expect(engine.setData.mock.calls.length).toBe(calls);
    });
});
