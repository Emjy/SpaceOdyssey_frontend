import React from 'react';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { act } from 'react';
import NavigationMenu from '../../components/NavigationMenu';

const noop = () => {};
const systems = [
    { id: 'far', name: 'Lointaine', milkyWayKey: 'Lointaine', starColor: '#fff', distanceLy: 2000, planets: [{}, {}] },
    { id: 'near', name: 'Proche', milkyWayKey: 'Proche', starColor: '#fff', distanceLy: 12.5, planets: [{}] },
];

function renderMenu(props = {}) {
    return render(
        <NavigationMenu
            planets={[]} asteroids={[]} moons={[]} exoplanetSystems={systems} galaxies={[]}
            focusMilkyWay={noop} focusStarSystem={noop} focusPlanet={noop} focusCatalogGalaxy={noop}
            selectedMilkyWay={null}
            {...props}
        />,
    );
}
const openSegment = (label) => fireEvent.click(screen.getByRole('button', { name: new RegExp(label) }));
const menuTexts = (container) => Array.from(container.querySelectorAll('[class*="navDropdown"] button, [class*="navDropdownSection"]'))
    .map((el) => el.textContent);

describe('NavigationMenu', () => {
    test('« Voisinage solaire » appelle focusNeighborhood ; plus de niveau « Voisinage solaire » dans le fil', () => {
        const focusNeighborhood = jest.fn();
        renderMenu({ focusNeighborhood });
        expect(screen.queryByRole('button', { name: /^Voisinage solaire/ })).toBeNull(); // plus un niveau du fil
        openSegment('Choisir une étoile');
        fireEvent.click(screen.getByRole('button', { name: /Voisinage solaire/ }));
        expect(focusNeighborhood).toHaveBeenCalled();
    });

    test('étoiles : rubriques, exoétoiles triées par distance avec la distance affichée', () => {
        const { container } = renderMenu({ focusNeighborhood: noop });
        openSegment('Choisir une étoile');
        const texts = menuTexts(container);
        expect(texts).toContain('Près de nous');
        expect(texts.some((t) => t.startsWith('Exoétoiles (2)'))).toBe(true);
        const near = texts.findIndex((t) => t.startsWith('Proche'));
        const far = texts.findIndex((t) => t.startsWith('Lointaine'));
        expect(near).toBeLessThan(far);
        expect(texts[near]).toContain('12,5 al');
        expect(texts[near]).toContain('1 planète');
    });

    test('galaxies : « Notre galaxie » puis « Autres galaxies »', () => {
        const { container } = renderMenu({ galaxies: [{ id: 'm31', name: 'Andromède' }] });
        openSegment('Voie Lactée');
        const texts = menuTexts(container);
        expect(texts.indexOf('Notre galaxie')).toBeGreaterThanOrEqual(0);
        expect(texts.indexOf('Autres galaxies')).toBeGreaterThan(texts.indexOf('Notre galaxie'));
    });

    test('chaque niveau du fil est légendé (galaxie, étoile, corps, lune)', () => {
        renderMenu({
            selectedMilkyWay: 'Solar System',
            planets: [{ id: 'terre', englishName: 'Earth' }],
            moons: [{ id: 'lune', englishName: 'La Lune' }],
        });
        expect(screen.getByRole('button', { name: 'Galaxie : Voie Lactée' })).toBeTruthy();
        expect(screen.getByRole('button', { name: 'Étoile : Soleil' })).toBeTruthy();
        expect(screen.getByRole('button', { name: 'Corps céleste : Choisir un corps' })).toBeTruthy();
        expect(screen.getByRole('button', { name: 'Lune : Choisir une lune' })).toBeTruthy();
    });

    test('dans la Voie lactée : invite « Choisir une étoile »', () => {
        renderMenu();
        expect(screen.getByRole('button', { name: 'Étoile : Choisir une étoile' })).toBeTruthy();
    });

    test('clavier ouvert (iPhone) : la hauteur visible est publiée pour borner les menus déroulants', () => {
        const listeners = {};
        window.visualViewport = { height: 412, addEventListener: (t, f) => { listeners[t] = f; }, removeEventListener: jest.fn() };
        const { unmount } = renderMenu();
        expect(document.documentElement.style.getPropertyValue('--vv-h')).toBe('412px');
        window.visualViewport.height = 300;
        act(() => listeners.resize());
        expect(document.documentElement.style.getPropertyValue('--vv-h')).toBe('300px');
        unmount();
        expect(document.documentElement.style.getPropertyValue('--vv-h')).toBe('');
        delete window.visualViewport;
    });
});

describe('NavigationMenu sur téléphone', () => {
    const solar = {
        selectedMilkyWay: 'Solar System',
        planets: [{ id: 'terre', englishName: 'Earth', name: 'La Terre' }, { id: 'mars', englishName: 'Mars', name: 'Mars' }],
        moons: [{ id: 'lune', englishName: 'La Lune' }],
    };
    beforeEach(() => {
        window.matchMedia = () => ({ matches: true, addEventListener: noop, removeEventListener: noop });
    });
    afterEach(() => { delete window.matchMedia; });
    const trigger = () => screen.getByRole('button', { name: /^Changer de lieu/ });

    test('une seule ligne : l’astre choisi, son chemin, et le choix de vue', () => {
        renderMenu({ ...solar, selectedPlanet: 'terre', modeTabs: <button type="button">Catalogue</button> });
        expect(screen.getAllByRole('button')).toHaveLength(2);
        expect(trigger().textContent).toContain('Voie Lactée › Soleil');
        expect(trigger().textContent).toContain('Terre');
    });

    test('ouvre le niveau à choisir, change de niveau, et se referme au choix', () => {
        const focusPlanet = jest.fn();
        renderMenu({ ...solar, focusPlanet });
        fireEvent.click(trigger());
        expect(screen.getByRole('button', { name: 'Planètes' }).getAttribute('aria-pressed')).toBe('true');
        fireEvent.click(screen.getByRole('button', { name: 'Étoiles' }));
        expect(screen.getByRole('button', { name: /Proche/ })).toBeTruthy();
        expect(document.activeElement.tagName).not.toBe('INPUT'); // pas de clavier imposé
        fireEvent.click(screen.getByRole('button', { name: 'Planètes' }));
        fireEvent.click(screen.getByRole('button', { name: 'Mars' }));
        expect(focusPlanet).toHaveBeenCalledWith('mars', 'solar');
        expect(trigger().getAttribute('aria-expanded')).toBe('false');
    });

    test('dans la Voie lactée : ouvre la liste des étoiles', () => {
        renderMenu();
        fireEvent.click(trigger());
        expect(screen.getByRole('button', { name: 'Étoiles' }).getAttribute('aria-pressed')).toBe('true');
    });
});
