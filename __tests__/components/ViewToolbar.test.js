import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import ViewToolbar from '../../components/ViewToolbar';

describe('ViewToolbar', () => {
    test.each([
        ["Vue d'ensemble", 'overview'],
        ['Par la tranche', 'edge'],
        ['Aller au Soleil', 'sun'],
        ['Voisinage solaire', 'neighborhood'],
    ])('Voie lactée : « %s » → onView(%s)', (label, view) => {
        const onView = jest.fn();
        render(<ViewToolbar context="milkyway" onView={onView} />);
        fireEvent.click(screen.getByRole('button', { name: label }));
        expect(onView).toHaveBeenCalledWith(view);
    });

    test.each([
        ['Vue par défaut', 'reset'],
        ['Vue de face', 'side'],
        ['Vue du dessus', 'top'],
    ])('système : « %s » → onView(%s)', (label, view) => {
        const onView = jest.fn();
        render(<ViewToolbar context="system" onView={onView} />);
        fireEvent.click(screen.getByRole('button', { name: label }));
        expect(onView).toHaveBeenCalledWith(view);
    });

    test('système : zone habitable en bouton bascule (aria-pressed)', () => {
        const onToggleHZ = jest.fn();
        const { rerender } = render(<ViewToolbar context="system" onView={jest.fn()} showHZ={false} onToggleHZ={onToggleHZ} />);
        const hz = screen.getByRole('button', { name: 'Zone habitable' });
        expect(hz.getAttribute('aria-pressed')).toBe('false');
        fireEvent.click(hz);
        expect(onToggleHZ).toHaveBeenCalled();
        rerender(<ViewToolbar context="system" onView={jest.fn()} showHZ onToggleHZ={onToggleHZ} />);
        expect(screen.getByRole('button', { name: 'Zone habitable' }).getAttribute('aria-pressed')).toBe('true');
    });

    test('les vues de la Voie lactée ne sont pas proposées dans un système, et inversement', () => {
        const { rerender } = render(<ViewToolbar context="system" onView={jest.fn()} />);
        expect(screen.queryByRole('button', { name: 'Par la tranche' })).toBeNull();
        rerender(<ViewToolbar context="milkyway" onView={jest.fn()} />);
        expect(screen.queryByRole('button', { name: 'Vue du dessus' })).toBeNull();
    });

    test('raccourcis clavier indiqués dans l’info-bulle', () => {
        render(<ViewToolbar context="system" onView={jest.fn()} onToggleHZ={jest.fn()} />);
        expect(screen.getByRole('button', { name: 'Vue par défaut' }).title).toContain('R');
        expect(screen.getByRole('button', { name: 'Zone habitable' }).title).toContain('H');
    });
});
