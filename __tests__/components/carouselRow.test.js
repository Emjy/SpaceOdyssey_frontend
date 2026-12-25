import React from 'react';
import { render, fireEvent } from '@testing-library/react';
import CarouselRow from '../../components/catalog/CarouselRow';

const items = ['terre', 'mars', 'jupiter'];

test('le premier glissement sélectionne le corps centré, même si la sélection vient d’ailleurs', () => {
    const onFocusItem = jest.fn();
    const row = (activeKey) => <CarouselRow items={items} getKey={(x) => x} activeKey={activeKey} onFocusItem={onFocusItem} renderItem={(x) => x} />;
    const { container, rerender } = render(row('terre'));
    fireEvent.wheel(container.firstChild, { deltaY: 100 });
    expect(onFocusItem).toHaveBeenLastCalledWith('mars');
    onFocusItem.mockClear();
    rerender(row('jupiter')); // choisi dans le menu : rien à renvoyer
    expect(onFocusItem).not.toHaveBeenCalled();
});
