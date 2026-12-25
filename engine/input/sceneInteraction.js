import { displayName } from '../../lib/bodyNames';
import { SUN_FIRST_LY } from '../camera/ContinuousZoom';

/**
 * Traduit les gestes (PointerInput) en actions du moteur : survol (infobulle + anneau),
 * clic (sélection, vol vers un système, liste de choix), zoom ancré dans la Voie lactée.
 * @param {import('../SpaceEngine').SpaceEngine} engine
 */
const formatLy = (ly) => ly.toLocaleString('fr-FR', { maximumFractionDigits: ly < 10 ? 2 : 1 });

/** Distance caméra du système le plus proche parmi ceux sous le pointeur (Infinity s'il n'y en a pas). */
function nearestSystemDistance(engine, items) {
    let best = Infinity;
    for (const { systemId } of items) {
        const p = engine.milkyWay.getSystemPosition(systemId);
        if (p) best = Math.min(best, p.distanceTo(engine.camera.position));
    }
    return best;
}

/** Infobulle d'une étoile du voisinage : « Sirius · 8,6 al ». */
export function neighborhoodLabel(entry) {
    return entry.distanceLy === 0 ? entry.name : `${entry.name} · ${formatLy(entry.distanceLy)} al`;
}

/** Infobulle d'un système de la Voie lactée : « Kepler-90 · 2 840 al ». */
export function systemLabel(item) {
    return item.distanceLy === 0 ? item.name : `${item.name} · ${formatLy(item.distanceLy)} al`;
}

export function createSceneInteraction(engine) {
    let hoveredRing = null;
    const busy = () => engine.flight.active || engine.entering !== null;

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
    /** Le zoom déplace la scène sous le curseur : l'infobulle ne désigne plus rien jusqu'au prochain survol. */
    const clearHover = () => { tooltip(null); hideRing(); };

    const labelFor = (userData) => userData.label
        ?? (displayName([...engine.data.planets, ...engine.data.asteroids, ...engine.moonParams.moons]
            .find((body) => body.id === userData.name)) || userData.name || '');

    return {
        getObjects: () => engine.getInteractiveObjects(),

        onInteract: () => engine.loop.boost(),

        /** À deux doigts, la vue ne tourne pas, même quand OrbitControls suit encore le premier doigt. */
        onMultiTouch(active) { engine.controls.enableRotate = !active; },

        /** @returns {boolean} vrai si un clic ferait quelque chose (curseur « main ») */
        onHover(hit, pos) {
            if (engine.isMilkyWayMode()) {
                hideRing();
                if (!pos || busy() || engine.travel.active) { tooltip(null); return false; }
                const [system] = engine.milkyWay.pickSystems(engine.camera, pos, engine.viewportSize());
                if (system) {
                    tooltip({ text: systemLabel(system), ...pos });
                    return true;
                }
                const near = engine.neighborhood.pickAt(engine.camera, pos, engine.viewportSize());
                tooltip(near ? { text: neighborhoodLabel(near.entry), ...pos } : null);
                return !!near;
            }
            if (!hit) {
                tooltip(null);
                hideRing();
                return false;
            }
            const data = hit.object.userData;
            tooltip({ text: labelFor(data), ...pos });
            showRing(data.type === 'planet' ? engine.findPlanetEntry(data.name)?.hoverSprite : null);
            return true;
        },

        /** Clic dans la Voie lactée : 1 système → vol ; plusieurs → liste ; sinon étoile HYG. */
        onPointerClick(pos) {
            if (!engine.isMilkyWayMode()) return false;
            if (busy()) return true;
            const items = engine.milkyWay.pickSystems(engine.camera, pos, engine.viewportSize());
            const star = engine.neighborhood.pickAt(engine.camera, pos, engine.viewportSize());
            // de loin, des centaines de systèmes se confondent avec le Soleil : c'est lui qu'on visite
            if (engine.rig.distance() > SUN_FIRST_LY && items.some(({ systemId }) => systemId === 'solar')) {
                engine.closePickList();
                engine.goToSystem('solar');
                tooltip(null);
                return true;
            }
            // une étoile proche passe devant les systèmes plus lointains sous le pointeur
            if (star && star.distance < nearestSystemDistance(engine, items)) {
                engine.closePickList();
                engine.travelTo(star.entry.id);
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

        onClick(data) {
            const { type, name, systemId, parentName } = data;
            if (type === 'star') {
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
            engine.closePickList();
            if (engine.entering !== null) return;
            clearHover();
            engine.interruptFlight();
            engine.zoom.push(ndcX, ndcY, sign);
        },

        /** Pincement : `ratio` = écart précédent / écart actuel des doigts. */
        onPinch(ndcX, ndcY, ratio) {
            engine.loop.boost();
            if (engine.view.externalGalaxy) return;
            engine.closePickList();
            if (engine.entering !== null) return;
            clearHover();
            engine.interruptFlight();
            engine.zoom.pinch(ndcX, ndcY, ratio);
        },

        /** Fin du pincement : l'élan des doigts se prolonge un court instant. */
        onPinchEnd(ndcX, ndcY, stepsPerSecond) {
            if (engine.view.externalGalaxy || engine.entering !== null) return;
            engine.zoom.push(ndcX, ndcY, stepsPerSecond);
        },

        onGalaxyDrag() {},
    };
}
