import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import MilkyWayControls from '../../components/MilkyWayControls';

describe('MilkyWayControls', () => {
    test.each([
        ["Vue d'ensemble", 'overview'],
        ['Par la tranche', 'edge'],
        ['Aller au Soleil', 'sun'],
        ['Voisinage solaire', 'neighborhood'],
    ])('« %s » → onView(%s)', (label, view) => {
        const onView = jest.fn();
        render(<MilkyWayControls onView={onView} />);
        fireEvent.click(screen.getByRole('button', { name: label }));
        expect(onView).toHaveBeenCalledWith(view);
    });
});
