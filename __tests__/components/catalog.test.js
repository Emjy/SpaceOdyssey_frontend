import React from 'react';
import { render, screen } from '@testing-library/react';
import { getNiceScaleKm, formatGalaxyDistance, formatScaleExponent } from '../../components/catalog/scale';
import { getSpectralClass } from '../../components/catalog/visuals';

jest.mock('next/dynamic', () => () => function StarCanvasStub() { return null; });
jest.mock('../../lib/solarApi', () => ({
    fetchBody: jest.fn(() => Promise.resolve(null)),
    getMoonStubsFromPlanet: jest.fn(() => []),
}));

// eslint-disable-next-line import/first
import CatalogView from '../../components/catalog/CatalogView';

describe('échelles du catalogue (valeurs figées avant le découpage)', () => {
    test('getNiceScaleKm arrondit à 1, 2 ou 5 × 10^n', () => {
        expect(getNiceScaleKm(12345)).toBe(10000);
        expect(getNiceScaleKm(34000)).toBe(20000);
        expect(getNiceScaleKm(-1)).toBeNull();
    });

    test('formatGalaxyDistance', () => {
        expect(formatGalaxyDistance({ distanceMly: 2.537 })).toBe("à 2,5 millions d'années-lumière");
        expect(formatGalaxyDistance({ distanceMly: 2400 })).toBe("à 2,4 milliards d'années-lumière");
    });

    test('formatScaleExponent', () => {
        expect(formatScaleExponent(12345)).toBe('1,2 × 10^4');
        expect(formatScaleExponent(1000)).toBe('10^3');
    });

    test('getSpectralClass', () => {
        expect(getSpectralClass(5778)).toBe('G');
        expect(getSpectralClass(3000)).toBe('M');
    });
});

describe('CatalogView', () => {
    test('affiche le premier système au niveau étoiles', () => {
        const systems = [{ id: 'kepler', name: 'Kepler-90', milkyWayKey: 'kepler-90', starColor: '#ffcc88', planets: [] }];
        render(
            <CatalogView
                allExtraSystems={systems}
                galaxies={[]}
                solarPlanets={[]}
                moons={[]}
                selectedMilkyWay="kepler-90"
            />
        );
        expect(screen.getByText('Étoiles')).toBeInTheDocument();
        expect(screen.getAllByText('Kepler-90').length).toBeGreaterThan(0);
    });
});
