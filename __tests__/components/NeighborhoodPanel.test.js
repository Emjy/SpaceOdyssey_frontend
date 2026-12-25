import React from 'react';
import { render, fireEvent, screen } from '@testing-library/react';
import NeighborhoodPanel from '../../components/NeighborhoodPanel';

const openSearch = () => fireEvent.click(screen.getByRole('button', { name: 'Rechercher une étoile' }));
const entries = [{ id: 'hyg:1', name: 'Sirius' }, { id: 'hyg:2', name: 'Véga' }, { id: 'exo_t1', name: 'TRAPPIST-1' }];

describe('NeighborhoodPanel', () => {
    test('choisir une suggestion lance le voyage', () => {
        const onTravel = jest.fn();
        render(<NeighborhoodPanel status="ready" entries={entries} onTravel={onTravel} />);
        openSearch();
        fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'veg' } });
        fireEvent.click(screen.getByRole('button', { name: /Véga/ }));
        expect(onTravel).toHaveBeenCalledWith('hyg:2');
    });

    test('Entrée lance le voyage vers la première suggestion', () => {
        const onTravel = jest.fn();
        render(<NeighborhoodPanel status="ready" entries={entries} onTravel={onTravel} />);
        openSearch();
        const box = screen.getByRole('searchbox');
        fireEvent.change(box, { target: { value: 'sir' } });
        fireEvent.submit(box.closest('form'));
        expect(onTravel).toHaveBeenCalledWith('hyg:1');
    });

    test('échec du chargement : message, et la recherche des systèmes reste utilisable', () => {
        const onTravel = jest.fn();
        render(<NeighborhoodPanel status="error" entries={[entries[2]]} onTravel={onTravel} />);
        openSearch();
        expect(screen.getByText("Le catalogue d'étoiles n'a pas pu être chargé.")).toBeTruthy();
        fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'trap' } });
        fireEvent.click(screen.getByRole('button', { name: /TRAPPIST-1/ }));
        expect(onTravel).toHaveBeenCalledWith('exo_t1');
    });

    test('attribution HYG et panneau d’arrivée', () => {
        render(<NeighborhoodPanel status="ready" entries={entries} onTravel={() => {}}
            arrival={{ name: 'Sirius', spect: 'A1V', distanceLy: 8.6 }} />);
        expect(screen.getByText(/HYG Database \(astronexus\), CC BY-SA 4\.0/)).toBeTruthy();
        expect(screen.getByText('Sirius')).toBeTruthy();
        expect(screen.getByText(/8,6 al du Soleil/)).toBeTruthy();
    });

    test('replié au départ : un bouton ouvre la recherche (focus dans le champ), Échap la referme', () => {
        render(<NeighborhoodPanel status="ready" entries={entries} onTravel={() => {}} />);
        expect(screen.queryByRole('searchbox')).toBeNull();
        const toggle = screen.getByRole('button', { name: 'Rechercher une étoile' });
        expect(toggle.getAttribute('aria-expanded')).toBe('false');
        fireEvent.click(toggle);
        const box = screen.getByRole('searchbox');
        expect(document.activeElement).toBe(box);
        fireEvent.keyDown(box, { key: 'Escape' });
        expect(screen.queryByRole('searchbox')).toBeNull();
    });

    test('bouton Fermer ; ouvert d’office pendant un voyage ou à l’arrivée', () => {
        const { rerender } = render(<NeighborhoodPanel status="ready" entries={entries} onTravel={() => {}} />);
        openSearch();
        fireEvent.click(screen.getByRole('button', { name: 'Fermer la recherche' }));
        expect(screen.queryByRole('searchbox')).toBeNull();
        rerender(<NeighborhoodPanel status="ready" entries={entries} onTravel={() => {}} traveling />);
        expect(screen.getByRole('searchbox')).toBeTruthy();
    });
});
