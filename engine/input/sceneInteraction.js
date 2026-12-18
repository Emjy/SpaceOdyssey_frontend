/**
 * Traduit les gestes (PointerInput) en actions du moteur : survol (infobulle + anneau),
 * clic (sélection ou plongée vers une étoile), zoom et rotation de la galaxie.
 * @param {import('../SpaceEngine').SpaceEngine} engine
 */
export function createSceneInteraction(engine) {
    let hoveredRing = null;

    const hideRing = () => {
        if (hoveredRing) hoveredRing.material.opacity = 0;
        hoveredRing = null;
    };
    const showRing = (sprite) => {
        if (hoveredRing && hoveredRing !== sprite) hoveredRing.material.opacity = 0;
        if (sprite) sprite.material.opacity = 0.72;
        hoveredRing = sprite ?? null;
    };
    const tooltip = (value) => engine.emitter.emit('tooltip', value);

    const labelFor = (userData) => userData.label
        ?? engine.data.planets.find((p) => p.id === userData.name)?.englishName
        ?? userData.name ?? '';

    return {
        getObjects: () => engine.getInteractiveObjects(),

        onInteract: () => engine.loop.boost(),

        onHover(hit, pos) {
            if (!hit || engine.transition.active) {
                tooltip(null);
                hideRing();
                return;
            }
            const data = hit.object.userData;
            if (engine.isGalaxyMode()) {
                hideRing();
                if (data.type === 'galaxy-star') tooltip({ text: data.label ?? '', ...pos });
                else tooltip(null);
                return;
            }
            tooltip({ text: labelFor(data), ...pos });
            showRing(data.type === 'planet' ? engine.findPlanetEntry(data.name)?.hoverSprite : null);
        },

        onClick(data) {
            if (engine.transition.active) return;
            const { type, name, systemId, parentName } = data;
            if (type === 'galaxy-star') {
                const marker = engine.galaxy.getStarMarker(systemId) ?? engine.galaxy.getStarMarker('solar');
                if (engine.transition.startApproach(marker, systemId)) {
                    tooltip(null);
                    engine.setOverlay(0);
                }
            } else if (type === 'star') {
                engine.emitter.emit('select', { type, id: systemId, systemId });
            } else if (type === 'planet') {
                engine.emitter.emit('select', { type, id: name, systemId });
            } else if (type === 'asteroid') {
                engine.emitter.emit('select', { type, id: name });
            } else if (type === 'moon') {
                engine.emitter.emit('select', { type, id: name, parentId: parentName });
            }
        },

        onZoom(ndcX, ndcY, sign) {
            engine.loop.boost();
            if (engine.isGalaxyMode() || engine.view.externalGalaxy) return; // pas de zoom en vue galaxie (comme l'original)
            const { planet, moon, asteroid } = engine.view.selection;
            engine.rig.zoomAt(ndcX, ndcY, sign, { minDist: engine.getMinDistance(), free: !planet && !moon && !asteroid });
        },

        onGalaxyDrag(dx) {
            if (!engine.isGalaxyMode() || engine.view.externalGalaxy) return;
            engine.galaxy.spinBy(dx);
            engine.loop.boost();
        },
    };
}
