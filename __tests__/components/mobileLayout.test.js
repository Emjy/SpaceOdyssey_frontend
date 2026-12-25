import React from 'react';
import { render, screen } from '@testing-library/react';
import { getFocusDiameter } from '../../components/catalog/scale';
import NavigationMenu from '../../components/NavigationMenu';

describe('taille du corps centré selon l\'écran', () => {
    test('ordinateur 1280×800 : tailles inchangées', () => {
        expect(getFocusDiameter(280, { width: 1280, height: 800 })).toBe(280);
        expect(getFocusDiameter(360, { width: 1280, height: 800 })).toBe(360);
    });
    test('téléphone en paysage (932×430) : tient dans la hauteur', () => {
        expect(getFocusDiameter(280, { width: 932, height: 430 })).toBeLessThanOrEqual(430 - 275);
    });
    test('téléphone en portrait (390×844) : tient dans la largeur', () => {
        expect(getFocusDiameter(280, { width: 390, height: 844 })).toBeLessThanOrEqual(Math.round(390 * 0.62));
    });
    test('jamais sous 110 px', () => {
        expect(getFocusDiameter(280, { width: 200, height: 200 })).toBe(110);
    });
});

describe('en-tête mobile', () => {
    const noop = () => {};
    test('le choix Vue orbitale / Catalogue est rendu dans le bloc du fil d\'Ariane (pas superposé)', () => {
        const { container } = render(
            <NavigationMenu
                planets={[]} asteroids={[]} moons={[]} exoplanetSystems={[]} galaxies={[]}
                focusMilkyWay={noop} focusStarSystem={noop} focusPlanet={noop}
                modeTabs={<button type="button">Catalogue</button>}
            />,
        );
        const shell = container.querySelector('[class*="topNavShell"]');
        expect(shell).not.toBeNull();
        expect(shell.contains(screen.getByText('Catalogue'))).toBe(true);
        expect(screen.getByText('Catalogue').closest('[class*="modeTabsInline"]')).not.toBeNull();
    });
});
