import React from 'react';
import { render, screen, fireEvent, within } from '@testing-library/react';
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
        expect(screen.queryByRole('button', { name: /^Voisinage solaire/ })).toBeNull();
        openSegment('Étoiles');
        fireEvent.click(screen.getByRole('button', { name: /Voisinage solaire/ }));
        expect(focusNeighborhood).toHaveBeenCalled();
    });

    test('ancienne valeur « Neighborhood » : le fil affiche « Étoiles »', () => {
        renderMenu({ selectedMilkyWay: 'Neighborhood' });
        expect(screen.getByRole('button', { name: /Étoiles/ })).toBeTruthy();
    });

    test('étoiles : rubriques, exoétoiles triées par distance avec la distance affichée', () => {
        const { container } = renderMenu({ focusNeighborhood: noop });
        openSegment('Étoiles');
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
});
