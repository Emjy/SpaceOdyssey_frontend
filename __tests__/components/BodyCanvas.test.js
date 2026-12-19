import React from 'react';
import { render } from '@testing-library/react';

const mockRenderer = { register: jest.fn(), setVisible: jest.fn() };
jest.mock('../../engine/preview/PreviewRenderer', () => ({ getPreviewRenderer: () => mockRenderer }));
jest.mock('../../engine/preview/BodyPreview', () => {
    const actual = jest.requireActual('../../engine/preview/BodyPreview');
    return {
        ...actual,
        BodyPreview: jest.fn().mockImplementation(({ kind }) => ({ kind, extent: kind === 'planet' ? 2.4 : 1.06, dispose: jest.fn() })),
    };
});

import BodyVisual from '../../components/catalog/BodyVisual';
import { BodyPreview } from '../../engine/preview/BodyPreview';

beforeEach(() => {
    jest.clearAllMocks();
    mockRenderer.register.mockImplementation(() => jest.fn());
});

describe('BodyVisual : aperçu 3D comme en orbite', () => {
    test.each([
        [{ id: 'saturne', bodyType: 'Planet' }, 'planet', 'planet'],
        [{ name: 'HOST-1 b', visualType: 'ice-world', size: 0.8, color: '#88aaff' }, 'planet', 'exo'],
        [{ id: 'europe' }, 'moon', 'moon'],
        [{ id: 'phobos', meanRadius: 11 }, 'moon', 'moon'],
    ])('%o (%s) → aperçu %s enregistré, sans vignette plate', (body, kind, previewKind) => {
        const { container, unmount } = render(<BodyVisual body={body} kind={kind} size={100} />);
        expect(BodyPreview).toHaveBeenCalledWith(expect.objectContaining({ kind: previewKind, body }));
        expect(mockRenderer.register).toHaveBeenCalledTimes(1);
        const canvas = container.querySelector('canvas');
        expect(mockRenderer.register.mock.calls[0][0]).toBe(canvas);
        expect(container.querySelector('[class*="sphereSurface"]')).toBeNull();
        const off = mockRenderer.register.mock.results[0].value;
        unmount();
        expect(off).toHaveBeenCalled();
    });

    test('les anneaux agrandissent le canvas autour de la sphère (la place occupée reste size)', () => {
        const { container } = render(<BodyVisual body={{ id: 'saturne', bodyType: 'Planet' }} kind="planet" size={100} />);
        expect(container.firstChild.style.width).toBe('100px');
        expect(container.querySelector('canvas').style.width).toBe('240px');
    });

    test('corps géant (Jupiter vu depuis Mars) : résolution du canvas plafonnée, taille affichée intacte', () => {
        const { container } = render(<BodyVisual body={{ id: 'jupiter', bodyType: 'Planet' }} kind="planet" size={5776} />);
        const canvas = container.querySelector('canvas');
        expect(canvas.width).toBeLessThanOrEqual(1024);
        expect(canvas.height).toBe(canvas.width);
        expect(canvas.style.width).toBe(`${Math.round(5776 * 2.4)}px`);
    });

    test('sans WebGL (register → null) : la vignette du catalogue revient', () => {
        mockRenderer.register.mockReturnValue(null);
        const { container } = render(<BodyVisual body={{ id: 'mars', bodyType: 'Planet' }} kind="planet" size={100} />);
        expect(container.querySelector('canvas')).toBeNull();
        expect(container.querySelector('[class*="sphereSurface"]')).not.toBeNull();
    });
});
