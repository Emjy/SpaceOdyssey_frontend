import { renderHook } from '@testing-library/react';
import usePreventPageZoom from '../../hooks/usePreventPageZoom';

const fire = (type, props = {}) => {
    const e = new Event(type, { cancelable: true });
    Object.assign(e, props);
    document.dispatchEvent(e);
    return e.defaultPrevented;
};

describe('usePreventPageZoom (Safari iOS)', () => {
    test('pincement et double-tap ne zooment pas la page ; un défilement à un doigt passe', () => {
        const { unmount } = renderHook(() => usePreventPageZoom());
        expect(fire('gesturestart')).toBe(true);
        expect(fire('gesturechange')).toBe(true);
        expect(fire('touchmove', { touches: [{}, {}], scale: 1.4 })).toBe(true);
        expect(fire('touchmove', { touches: [{}], scale: 1 })).toBe(false);
        unmount();
        expect(fire('gesturestart')).toBe(false);
    });
});
