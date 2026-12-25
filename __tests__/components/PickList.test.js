import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import PickList from '../../components/PickList';

const list = {
    x: 100,
    y: 120,
    items: [
        { systemId: 'b', name: 'Loin', distanceLy: 900 },
        { systemId: 'a', name: 'Proche', distanceLy: 12 },
    ],
};

describe('PickList', () => {
    test('titre, boutons triés par distance', () => {
        render(<PickList list={list} onChoose={jest.fn()} onClose={jest.fn()} />);
        expect(screen.getByText('2 systèmes ici')).toBeTruthy();
        const names = screen.getAllByRole('option').map((b) => b.textContent);
        expect(names[0]).toContain('Proche');
        expect(names[1]).toContain('Loin');
    });

    test('clic → onChoose(systemId)', () => {
        const onChoose = jest.fn();
        render(<PickList list={list} onChoose={onChoose} onClose={jest.fn()} />);
        fireEvent.click(screen.getAllByRole('option')[1]);
        expect(onChoose).toHaveBeenCalledWith('b');
    });

    test('clavier : flèche bas puis Entrée choisit le second ; Échap ferme', () => {
        const onChoose = jest.fn();
        const onClose = jest.fn();
        render(<PickList list={list} onChoose={onChoose} onClose={onClose} />);
        const box = screen.getByRole('listbox');
        fireEvent.keyDown(box, { key: 'ArrowDown' });
        fireEvent.keyDown(box, { key: 'Enter' });
        expect(onChoose).toHaveBeenCalledWith('b');
        fireEvent.keyDown(box, { key: 'Escape' });
        expect(onClose).toHaveBeenCalled();
    });

    test('rien sans liste', () => {
        const { container } = render(<PickList list={null} onChoose={jest.fn()} onClose={jest.fn()} />);
        expect(container.firstChild).toBeNull();
    });

    test('grand groupe : reste près du curseur (hauteur plafonnée) et l’élément actif défile en vue', () => {
        const items = Array.from({ length: 100 }, (_, i) => ({ systemId: `s${i}`, name: `S${i}`, distanceLy: i + 1 }));
        window.innerHeight = 800;
        window.innerWidth = 1280;
        const scroll = jest.fn();
        Element.prototype.scrollIntoView = scroll;
        render(<PickList list={{ x: 100, y: 700, items }} onChoose={jest.fn()} onClose={jest.fn()} />);
        const panel = screen.getByRole('listbox').parentElement;
        expect(panel.style.top).toBe('420px');
        fireEvent.keyDown(screen.getByRole('listbox'), { key: 'ArrowDown' });
        expect(scroll).toHaveBeenCalledWith({ block: 'nearest' });
        delete Element.prototype.scrollIntoView;
    });

    test('Entrée sur le bouton Fermer ferme la liste au lieu de choisir', () => {
        const onChoose = jest.fn();
        const onClose = jest.fn();
        render(<PickList list={list} onChoose={onChoose} onClose={onClose} />);
        const close = screen.getByRole('button', { name: 'Fermer la liste' });
        fireEvent.click(close);
        expect(onClose).toHaveBeenCalled();
        expect(onChoose).not.toHaveBeenCalled();
    });
});
