import React from 'react';
import { render, screen, act, fireEvent } from '@testing-library/react';
import { getNiceScaleKm, formatGalaxyDistance, formatScaleExponent } from '../../components/catalog/scale';
import { getSpectralClass } from '../../components/catalog/visuals';

jest.mock('next/dynamic', () => () => function StarCanvasStub() { return null; });
jest.mock('../../lib/solarApi', () => ({
    fetchMoons: jest.fn(() => Promise.resolve([])), fetchBody: jest.fn(() => Promise.resolve(null)),
    getMoonStubsFromPlanet: jest.fn((planet) => (planet?.moons ?? []).map((m) => ({ id: m.rel.split('/').pop(), englishName: m.moon }))),
}));

import CatalogView from '../../components/catalog/CatalogView';
import BodyVisual from '../../components/catalog/BodyVisual';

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

describe('carrousel des lunes', () => {
    const ids = ['mimas', 'encelade', 'tethys', 'dione', 'rhea', 'titan', 'hyperion', 'japet', 'phoebe', 'janus'];
    const saturn = { id: 'saturne', englishName: 'Saturn', moons: ids.map((id) => ({ moon: id, rel: `https://x/bodies/${id}` })) };
    const centered = (container) => container.querySelector('[class*="carouselItemCentered"]')?.dataset.carouselKey;
    const props = { allExtraSystems: [], galaxies: [], solarPlanets: [saturn], moons: [], selectedMilkyWay: 'Solar System', selectedPlanet: 'Saturn' };

    test('la lune choisie dans le fil d’Ariane est centrée, et le carrousel suit les changements', () => {
        const { container, rerender } = render(<CatalogView {...props} selectedMoon="titan" />);
        expect(centered(container)).toBe('titan');
        act(() => { rerender(<CatalogView {...props} selectedMoon="janus" />); });
        expect(centered(container)).toBe('janus');
        act(() => { rerender(<CatalogView {...props} selectedMoon="encelade" />); });
        expect(centered(container)).toBe('encelade');
    });
});

describe('lunes irrégulières du catalogue', () => {
    test('Phobos et Deimos : vignette du vrai modèle de forme, sans disque ni étirement', () => {
        for (const id of ['phobos', 'deimos']) {
            const { container, unmount } = render(<BodyVisual body={{ id, englishName: id, meanRadius: 11, dimension: '27×22×18' }} kind="moon" size={80} />);
            const img = container.querySelector(`img[src="/textures/moons/shape/${id}.png"]`);
            expect(img).not.toBeNull();
            expect(img.style.display).not.toBe('none');
            expect(container.firstChild.style.transform).toBe('');
            expect(container.querySelector('[class*="sphereSurface"]')).toBeNull();
            unmount();
        }
    });

    test('une lune sphérique garde le disque texturé', () => {
        const { container } = render(<BodyVisual body={{ id: 'lune', englishName: 'Moon', meanRadius: 1737 }} kind="moon" size={80} />);
        expect(container.querySelector('img[src*="/shape/"]')).toBeNull();
        expect(container.querySelector('[class*="sphereSurface"]')).not.toBeNull();
    });
});

describe('CatalogHeader sur téléphone', () => {
    beforeEach(() => {
        window.matchMedia = () => ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} });
    });
    afterEach(() => { delete window.matchMedia; });

    test('tris et filtres rangés derrière un bouton, fermés au toucher à côté', () => {
        const CatalogHeader = require('../../components/catalog/CatalogHeader').default;
        const onSort = jest.fn();
        render(
            <CatalogHeader title="Étoiles" count="3 systèmes" sorts={[['size', 'Taille']]} sort="size" sortDir="asc" onSort={onSort} activeFilters={1}>
                {() => <button type="button">Jaune</button>}
            </CatalogHeader>,
        );
        expect(screen.queryByText('Jaune')).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: 'Trier et filtrer (1)' }));
        fireEvent.click(screen.getByRole('button', { name: 'Trier par Taille' }));
        expect(onSort).toHaveBeenCalledWith('size');
        expect(screen.getByText('Jaune')).toBeTruthy();
        fireEvent.pointerDown(document.body);
        expect(screen.queryByText('Jaune')).toBeNull();
    });
});
