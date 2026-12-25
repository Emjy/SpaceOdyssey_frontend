/**
 * Traduit les gestes (PointerInput) en actions du moteur : survol (infobulle + anneau),
 * clic (sélection, vol vers un système, liste de choix), zoom ancré dans la Voie lactée.
 * @param {import('../SpaceEngine').SpaceEngine} engine
 */
const formatLy = (ly) => ly.toLocaleString('fr-FR', { maximumFractionDigits: ly < 10 ? 2 : 1 });

/** Infobulle d'une étoile du voisinage : « Sirius · 8,6 al ». */
/** Distance caméra du système le plus proche parmi ceux sous le pointeur (Infinity s'il n'y en a pas). */
function nearestSystemDistance(engine, items) {
    let best = Infinity;
    for (const { systemId } of items) {
        const p = engine.milkyWay.getSystemPosition(systemId);
        if (p) best = Math.min(best, p.distanceTo(engine.camera.position));
    }
    return best;
}

export function neighborhoodLabel(entry) {
    return entry.distanceLy === 0 ? entry.name : `${entry.name} · ${formatLy(entry.distanceLy)} al`;
}

/** Infobulle d'un système de la Voie lactée : « Kepler-90 · 2 840 al ». */
export function systemLabel(item) {
    return item.distanceLy === 0 ? item.name : `${item.name} · ${formatLy(item.distanceLy)} al`;
}

export function createSceneInteraction(engine) {
    let hoveredRing = null;
    let hoveredSystemId = null;
    const busy = () => engine.transition.active || engine.flight.active;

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
            if (engine.isMilkyWayMode()) {
                hideRing();
                hoveredSystemId = null;
                if (!pos || busy() || engine.travel.active) { tooltip(null); return; }
                const [system] = engine.milkyWay.pickSystems(engine.camera, pos, engine.viewportSize());
                if (system) {
                    hoveredSystemId = system.systemId;
                    tooltip({ text: systemLabel(system), ...pos });
                    return;
                }
                const entry = hit ? engine.neighborhood.pick(hit) : null;
                tooltip(entry ? { text: neighborhoodLabel(entry), ...pos } : null);
                return;
            }
            if (!hit || engine.transition.active) {
                tooltip(null);
                hideRing();
                return;
            }
            const data = hit.object.userData;
            tooltip({ text: labelFor(data), ...pos });
            showRing(data.type === 'planet' ? engine.findPlanetEntry(data.name)?.hoverSprite : null);
        },

        /** Clic dans la Voie lactée : 1 système → vol ; plusieurs → liste ; sinon étoile HYG. */
        onPointerClick(pos, hit) {
            if (!engine.isMilkyWayMode()) return false;
            if (busy()) return true;
            const items = engine.milkyWay.pickSystems(engine.camera, pos, engine.viewportSize());
            const star = hit ? engine.neighborhood.pick(hit) : null;
            // une étoile proche passe devant les systèmes plus lointains sous le pointeur
            if (star && hit.distance < nearestSystemDistance(engine, items)) {
                engine.closePickList();
                engine.travelTo(star.id);
            } else if (items.length >= 2) {
                engine.openPickList({ x: pos.x, y: pos.y, items });
            } else if (items.length === 1) {
                engine.closePickList();
                engine.goToSystem(items[0].systemId);
            } else {
                engine.closePickList();
            }
            tooltip(null);
            return true;
        },

        onClick(data, hit) {
            if (engine.transition.active) return;
            const { type, name, systemId, parentName } = data;
            if (type === 'neighborhood') {
                const entry = engine.neighborhood.pick(hit);
                if (entry) engine.travelTo(entry.id);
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
            if (engine.view.externalGalaxy) return; // image fixe d'une galaxie externe
            if (engine.isMilkyWayMode()) {
                engine.closePickList();
                if (busy() || engine.travel.active) return;
                const anchor = hoveredSystemId ? engine.milkyWay.getSystemPosition(hoveredSystemId) : null;
                engine.rig.zoomAt(ndcX, ndcY, sign, { mode: 'milkyway', anchor });
                return;
            }
            const { planet, moon, asteroid } = engine.view.selection;
            engine.rig.zoomAt(ndcX, ndcY, sign, { minDist: engine.getMinDistance(), free: !planet && !moon && !asteroid });
        },

        onGalaxyDrag() {
            // la Voie lactée se parcourt (glisser = se déplacer) : plus de rotation de l'image
        },
    };
}
