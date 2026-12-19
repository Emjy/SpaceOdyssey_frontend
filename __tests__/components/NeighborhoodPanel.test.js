import React from 'react';
import { render, fireEvent, screen } from '@testing-library/react';
import NeighborhoodPanel from '../../components/NeighborhoodPanel';

const entries = [{ id: 'hyg:1', name: 'Sirius' }, { id: 'hyg:2', name: 'Véga' }, { id: 'exo_t1', name: 'TRAPPIST-1' }];

describe('NeighborhoodPanel', () => {
    test('choisir une suggestion lance le voyage', () => {
        const onTravel = jest.fn();
        render(<NeighborhoodPanel status="ready" entries={entries} onTravel={onTravel} />);
        fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'veg' } });
        fireEvent.click(screen.getByRole('button', { name: /Véga/ }));
        expect(onTravel).toHaveBeenCalledWith('hyg:2');
    });

    test('Entrée lance le voyage vers la première suggestion', () => {
        const onTravel = jest.fn();
        render(<NeighborhoodPanel status="ready" entries={entries} onTravel={onTravel} />);
        const box = screen.getByRole('searchbox');
        fireEvent.change(box, { target: { value: 'sir' } });
        fireEvent.submit(box.closest('form'));
        expect(onTravel).toHaveBeenCalledWith('hyg:1');
    });

    test('échec du chargement : message, et la recherche des systèmes reste utilisable', () => {
        const onTravel = jest.fn();
        render(<NeighborhoodPanel status="error" entries={[entries[2]]} onTravel={onTravel} />);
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
});
