'use client';

import { useEffect, useRef, useCallback, useState, useMemo } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { fetchBody, getMoonStubsFromPlanet } from '../lib/solarApi';
import { EXTRA_STAR_SYSTEMS } from '../data/starSystems';
import { getGalaxyBySelection } from '../data/galaxies';
import { random, now as clockNow, isTestMode } from '../lib/testMode';
import { PLANET_DATA, MOON_TEXTURE_BASE, DEFAULT_CAM_DIST, MOON_VISIBLE_SIZE_FACTOR, MOON_VISIBLE_SIZE_MIN, MOON_VISIBLE_SIZE_MAX_FACTOR, MOON_FOCUS_MIN_RADIUS, SELECTED_MOON_VISIBLE_MIN, SUN_RADIUS, GALAXY_ROTATION_SPEED, GALAXY_HALO_ROTATION_SPEED, GALAXY_SUN_ORBIT_RADIUS, GALAXY_SUN_FOCUS_DISTANCE, GALAXY_TO_SOLAR_APPROACH_STEP, GALAXY_TO_SOLAR_FADE_TRIGGER, SOLAR_SYSTEM_INTRO_STEP, SOLAR_SYSTEM_DEFAULT_POSITION, SOLAR_SYSTEM_INTRO_POSITION, FRAME_TIME_60FPS, GALAXY_IDLE_FPS, SOLAR_SYSTEM_IDLE_FPS, INTERACTION_BOOST_MS, SUN_PULSE_SPEED } from '../engine/config';
import { hashString } from '../engine/utils/random';
import { makeStarShaderMaterial } from '../engine/materials/starShader';
import { makeExoPlanetTexture } from '../engine/materials/exoPlanetTexture';
import { makePlanetAtmosphere, makePlanetClouds, makePlanetRings } from '../engine/materials/planetLayers';
import { makeTrailArc, makeSphere, makeDashedCircle } from '../engine/geometry/primitives';
import { disposeObject3D } from '../engine/utils/dispose';
import { getMoonColor, makeMoonMesh } from '../engine/geometry/moonShape';
import { getObjectRenderRadius, getDistanceForScreenFraction } from '../engine/scale/screenFraction';
import { primeBoilingMesh, updateBoilingMesh } from '../engine/geometry/boiling';
import { makeStarSpriteTexture, makeExternalGalaxyVignette, computeGalaxyPlaneSize, makeSelectionRingTexture } from '../engine/materials/sprites';
import { getCompressedPlanetRadius, getCompressedPlanetSpeed, getCompressedMoonRadius, getCompressedMoonSpeed, getOrbitalInclination } from '../engine/scale/compressedScale';


function followTarget(controls, camera, desiredTarget, smoothing = 1) {
    if (!controls || !camera || !desiredTarget) return;

    const delta = desiredTarget.clone().sub(controls.target).multiplyScalar(smoothing);
    controls.target.add(delta);
    camera.position.add(delta);
}

function findPlanetEntryByName(planetsMap, extraSystemsMap, planetName) {
    if (!planetName) return null;

    return planetsMap[planetName]
        ?? Object.values(extraSystemsMap)
            .flatMap((system) => system.planets)
            .find((planet) => planet.mesh.userData.name === planetName)
        ?? null;
}

function getActiveTargetMinDistance(camera, selectedMoon, selectedAsteroid, selectedPlanet, moons, asteroids, planetsMap, extraSystemsMap = {}) {
    if (!camera) return 0.05;

    if (selectedMoon) {
        const moonEntry = moons.find(m => m.mesh.userData.name === selectedMoon);
        const moonSize = getObjectRenderRadius(moonEntry?.mesh);
        if (Number.isFinite(moonSize) && moonSize > 0) {
            const zoomLockRadius = Math.max(moonSize, MOON_FOCUS_MIN_RADIUS);
            return getDistanceForScreenFraction(zoomLockRadius, camera, 0.5);
        }
    }

    if (selectedAsteroid) {
        const asteroidEntry = asteroids.find(a => a.mesh.userData.name === selectedAsteroid);
        const asteroidSize = asteroidEntry?.mesh.geometry.parameters.radius;
        if (Number.isFinite(asteroidSize) && asteroidSize > 0) {
            return getDistanceForScreenFraction(asteroidSize, camera, 0.5);
        }
    }

    const selectedPlanetEntry = findPlanetEntryByName(planetsMap, extraSystemsMap, selectedPlanet);
    if (selectedPlanetEntry) {
        const planetSize = getObjectRenderRadius(selectedPlanetEntry.mesh);
        if (Number.isFinite(planetSize) && planetSize > 0) {
            return getDistanceForScreenFraction(planetSize, camera, 0.5);
        }
    }

    return getDistanceForScreenFraction(SUN_RADIUS, camera, 0.5);
}

// ─── Composant ───────────────────────────────────────────────────────────────

export default function SolarSystemScene({
    planets = [],
    asteroids = [],
    exoplanetSystems = [],
    galaxies = [],
    infos = null,
    focusOnPlanet = false,
    resetViewNonce = 0,
    selectedMilkyWay,
    selectedPlanet,
    selectedAsteroid,
    selectedMoon,
    moons = [],
    nbMoons = 0,
    focusStarSystem,
    focusPlanet,
    focusAsteroid,
    focusMoon,
    paused = false,
    focusStarNonce = 0,
    showHZ = true,
    topDownNonce = 0,
    sideViewNonce = 0,
}) {
    // Combine systèmes statiques (Kepler, Sirius, Vega) + exoplanètes NASA dynamiques
    const allStarSystems = useMemo(
        () => [...EXTRA_STAR_SYSTEMS, ...exoplanetSystems],
        [exoplanetSystems]
    );
    const allStarSystemsRef = useRef(allStarSystems);
    allStarSystemsRef.current = allStarSystems;

    const [moonDataVersion, setMoonDataVersion] = useState(0);
    const [proximityPlanet, setProximityPlanet] = useState(null);
    const mountRef = useRef(null);
    const frameRef = useRef(null);
    const sceneRef = useRef(null);
    const cameraRef = useRef(null);
    const ctrlRef = useRef(null);
    const planetsRef = useRef({});   // name → { orbitGroup, group, mesh, arc, ring, angle, r, speed }
    const asteroidsRef = useRef([]); // [{ mesh, angle, r, speed }]
    const moonsRef = useRef([]);   // [{ mesh, arc, angle, speed, radius, parentName }]
    const moonDataCacheRef = useRef({});
    const moonTexCacheRef = useRef({});    // id → THREE.Texture (textures spécifiques par lune)
    const galaxySpinRef   = useRef({ momentum: 0, lastX: null }); // drag-to-spin galaxy
    const galaxyStarsRef = useRef({});    // systemId → mesh
    const galaxyExternalPlaneRef = useRef(null);
    const galaxyAnnotationPlaneRef = useRef(null);
    const galaxyVignettePlaneRef = useRef(null);
    const extraSystemsRef = useRef({});   // systemId → { root, planets[], hzRings[] }
    const solarHZRingsRef = useRef([]);
    const showHZRef = useRef(showHZ);
    const activeStarSystemRef = useRef(null);
    const focusStarSystemRef = useRef(null);
    const selectedExternalGalaxyRef = useRef(null);
    const tooltipTextRef = useRef(null);
    const hoveredRingRef = useRef(null);

    const selectedPlanetRef = useRef(selectedPlanet);
    const selectedAsteroidRef = useRef(selectedAsteroid);
    const selectedMoonRef = useRef(selectedMoon);
    const targetCamDistRef = useRef(DEFAULT_CAM_DIST);
    const minCamDistRef = useRef(0.05);
    const focusMoonWorldPosRef = useRef(new THREE.Vector3());
    const focusMoonCamDirRef = useRef(new THREE.Vector3());
    const proximityPlanetRef = useRef(null);
    const solarSystemRootRef = useRef(null);
    const solarStarRef = useRef(null);
    const galaxyRootRef = useRef(null);
    const galaxySunRef = useRef(null);
    const galaxyPlaneRef = useRef(null);
    const isMilkyWayModeRef = useRef(
        selectedMilkyWay !== 'Solar System'
        && !allStarSystems.some((system) => system.milkyWayKey === selectedMilkyWay)
    );
    const overlayRef = useRef(null);
    const sunTooltipRef = useRef(null);
    const raycasterRef = useRef(new THREE.Raycaster());
    const pointerNdcRef = useRef(new THREE.Vector2());
    const pointerRef = useRef({ down: false, moved: false });
    const galaxyTransitionRef = useRef({
        phase: 'idle',
        progress: 0,
        startDistance: DEFAULT_CAM_DIST,
        startCamera: new THREE.Vector3(),
        startTarget: new THREE.Vector3(),
        cameraDir: new THREE.Vector3(0, 0, 1),
        sunWorld: new THREE.Vector3(),
        introStartCamera: new THREE.Vector3(),
        introEndCamera: new THREE.Vector3(
            SOLAR_SYSTEM_DEFAULT_POSITION.x,
            SOLAR_SYSTEM_DEFAULT_POSITION.y,
            SOLAR_SYSTEM_DEFAULT_POSITION.z
        ),
    });
    const sceneVisibilityRef = useRef(true);
    const interactionBoostUntilRef = useRef(0);

    const moonsHostPlanet = useMemo(() => {
        if (selectedMoon && selectedPlanet) return selectedPlanet;
        if (focusOnPlanet && selectedPlanet) return selectedPlanet;
        return proximityPlanet;
    }, [focusOnPlanet, proximityPlanet, selectedMoon, selectedPlanet]);

    const activeStarSystem = selectedMilkyWay === 'Solar System'
        ? 'solar'
        : allStarSystems.find((system) => system.milkyWayKey === selectedMilkyWay)?.id ?? null;
    const isMilkyWayMode = activeStarSystem === null;
    const selectedExternalGalaxy = useMemo(() => (
        infos?.bodyType === 'Galaxy' && infos?.id !== 'milkyway' ? infos : null
    ), [infos]);

    useEffect(() => {
        isMilkyWayModeRef.current = isMilkyWayMode;
    }, [isMilkyWayMode]);

    useEffect(() => {
        selectedExternalGalaxyRef.current = selectedExternalGalaxy;
        if (selectedExternalGalaxy) {
            const camera = cameraRef.current;
            const controls = ctrlRef.current;
            if (camera && controls) {
                camera.up.set(0, 1, 0);
                camera.position.set(0, 220, 0);
                camera.lookAt(0, 0, 0);
                controls.target.set(0, 0, 0);
                controls.enabled = false;
                controls.update();
            }
        }
    }, [selectedExternalGalaxy]);

    useEffect(() => {
        const galaxyPlane = galaxyPlaneRef.current;
        const galaxyExternalPlane = galaxyExternalPlaneRef.current;
        if (!galaxyPlane?.material || !galaxyExternalPlane?.material) return;

        const dynamicGalaxy = selectedExternalGalaxy ?? getGalaxyBySelection(selectedMilkyWay, galaxies);
        const isExternalGalaxy = !!dynamicGalaxy && dynamicGalaxy.id !== 'milkyway';

        const milkyWayTexture = new THREE.TextureLoader().load('/milkyway_background.jpg');
        galaxyPlane.material.map = milkyWayTexture;
        galaxyPlane.material.needsUpdate = true;
        galaxyPlane.visible = !isExternalGalaxy;

        if (isExternalGalaxy && dynamicGalaxy.image) {
            galaxyExternalPlane.visible = false;
            new THREE.TextureLoader().load(dynamicGalaxy.image, (tex) => {
                if (!galaxyExternalPlane) return;
                const aspect = tex.image.naturalWidth / tex.image.naturalHeight || 1;
                const gpH = computeGalaxyPlaneSize(cameraRef.current).h * 0.8;
                galaxyExternalPlane.geometry.dispose();
                galaxyExternalPlane.geometry = new THREE.PlaneGeometry(gpH * aspect, gpH);
                galaxyExternalPlane.userData.imageAspect = aspect;
                const oldVig = galaxyExternalPlane.material.alphaMap;
                galaxyExternalPlane.material.alphaMap = makeExternalGalaxyVignette(aspect);
                if (oldVig) oldVig.dispose();
                tex.center.set(0.5, 0.5);
                galaxyExternalPlane.material.map = tex;
                galaxyExternalPlane.material.needsUpdate = true;
                galaxyExternalPlane.visible = true;
            });
        } else {
            if (galaxyExternalPlane.material.map) {
                galaxyExternalPlane.material.map.dispose();
                galaxyExternalPlane.material.map = null;
                galaxyExternalPlane.material.needsUpdate = true;
            }
            galaxyExternalPlane.visible = false;
        }
        if (galaxyAnnotationPlaneRef.current) galaxyAnnotationPlaneRef.current.visible = !isExternalGalaxy;
        if (galaxyVignettePlaneRef.current) galaxyVignettePlaneRef.current.visible = !isExternalGalaxy;
        if (galaxyRootRef.current?._floatStars) galaxyRootRef.current._floatStars.visible = !isExternalGalaxy;
        if (galaxyRootRef.current?._escStars) galaxyRootRef.current._escStars.visible = !isExternalGalaxy;

        if (galaxySunRef.current) galaxySunRef.current.visible = !isExternalGalaxy;
        Object.values(galaxyStarsRef.current).forEach((star) => {
            if (star) star.visible = !isExternalGalaxy;
        });
    }, [selectedMilkyWay, selectedExternalGalaxy, galaxies]);

    // Construction paresseuse des systèmes exoplanétaires : seul le système actif
    // existe dans la scène, les autres sont libérés (mémoire GPU + boucle de rendu).
    const buildExtraSystemRef = useRef(null);
    const addGalaxyStarMarkerRef = useRef(null);
    const ensureExtraSystem = useCallback((systemId) => {
        Object.keys(extraSystemsRef.current).forEach((id) => {
            if (id === systemId) return;
            const entry = extraSystemsRef.current[id];
            entry.root.removeFromParent();
            disposeObject3D(entry.root);
            delete extraSystemsRef.current[id];
        });
        if (!systemId || systemId === 'solar') return null;
        if (extraSystemsRef.current[systemId]) return extraSystemsRef.current[systemId];
        const build = buildExtraSystemRef.current;
        const sys = allStarSystemsRef.current.find((system) => system.id === systemId);
        if (!build || !sys) return null;
        return build(sys);
    }, []);

    useEffect(() => {
        activeStarSystemRef.current = activeStarSystem;
        ensureExtraSystem(activeStarSystem);
    }, [activeStarSystem, ensureExtraSystem]);

    // Les systèmes NASA arrivent après le premier rendu : on ajoute leurs marqueurs.
    useEffect(() => {
        const addMarker = addGalaxyStarMarkerRef.current;
        if (addMarker) allStarSystems.forEach(addMarker);
    }, [allStarSystems]);

    const pausedRef = useRef(paused);
    useEffect(() => {
        pausedRef.current = paused;
    }, [paused]);

    useEffect(() => {
        focusStarSystemRef.current = focusStarSystem;
    }, [focusStarSystem]);

    useEffect(() => { showHZRef.current = showHZ; }, [showHZ]);

    const markInteractionHot = useCallback((duration = INTERACTION_BOOST_MS) => {
        if (typeof performance === 'undefined') return;
        interactionBoostUntilRef.current = clockNow() + duration;
    }, []);

    const focusCameraOnGalaxy = useCallback(() => {
        const camera = cameraRef.current;
        const controls = ctrlRef.current;
        if (!camera || !controls) return;

        controls.target.set(0, 0, 0);
        camera.up.set(0, 0, -1);
        camera.position.set(0, 220, 0);
        controls.enabled = false; // géré manuellement (zoom + drag-to-spin)
        camera.lookAt(0, 0, 0);
        minCamDistRef.current = 12;
        targetCamDistRef.current = camera.position.distanceTo(controls.target);
        controls.update();
    }, []);

    const setOverlayOpacity = useCallback((opacity) => {
        if (!overlayRef.current) return;
        overlayRef.current.style.opacity = `${THREE.MathUtils.clamp(opacity, 0, 1)}`;
    }, []);

    useEffect(() => {
        if (!focusStarNonce) return;
        const camera = cameraRef.current;
        const controls = ctrlRef.current;
        if (!camera || !controls) return;
        if (galaxyTransitionRef.current.phase !== 'idle') return;
        controls.target.set(0, 0, 0);
        camera.position.set(SOLAR_SYSTEM_DEFAULT_POSITION.x, SOLAR_SYSTEM_DEFAULT_POSITION.y, SOLAR_SYSTEM_DEFAULT_POSITION.z);
        camera.lookAt(0, 0, 0);
        controls.enabled = true;
        const activeId = activeStarSystemRef.current;
        const extraEntry = extraSystemsRef.current[activeId];
        const starRadius = extraEntry?.starMesh?.userData?.renderRadius ?? SUN_RADIUS;
        minCamDistRef.current = getDistanceForScreenFraction(starRadius, camera, 0.5);
        targetCamDistRef.current = camera.position.distanceTo(controls.target);
        setOverlayOpacity(0);
        controls.update();
    }, [focusStarNonce, setOverlayOpacity]);

    const hideSunTooltip = useCallback(() => {
        if (sunTooltipRef.current) sunTooltipRef.current.style.opacity = '0';
        if (mountRef.current) mountRef.current.style.cursor = pointerRef.current.down ? 'grabbing' : 'grab';
    }, []);

    const showSunTooltip = useCallback((x, y) => {
        if (!sunTooltipRef.current) return;
        sunTooltipRef.current.style.left = `${x}px`;
        sunTooltipRef.current.style.top = `${y}px`;
        sunTooltipRef.current.style.opacity = '1';
        if (mountRef.current) mountRef.current.style.cursor = 'pointer';
    }, []);

    const hideHoverRing = useCallback(() => {
        if (!hoveredRingRef.current) return;
        hoveredRingRef.current.material.opacity = 0;
        hoveredRingRef.current = null;
    }, []);

    const showHoverRing = useCallback((ringSprite) => {
        if (hoveredRingRef.current && hoveredRingRef.current !== ringSprite) {
            hoveredRingRef.current.material.opacity = 0;
        }
        if (ringSprite) ringSprite.material.opacity = 0.72;
        hoveredRingRef.current = ringSprite ?? null;
    }, []);

    const findPlanetHoverRing = useCallback((planetName) => (
        planetsRef.current[planetName]?.hoverSprite
        ?? Object.values(extraSystemsRef.current)
            .flatMap((system) => system.planets)
            .find((planet) => planet.mesh.userData.name === planetName)
            ?.hoverSprite
        ?? null
    ), []);

    const findCurrentPlanetEntry = useCallback((planetName) => (
        findPlanetEntryByName(planetsRef.current, extraSystemsRef.current, planetName)
    ), []);

    const getActiveSystemStar = useCallback(() => {
        const activeSystemId = activeStarSystemRef.current;
        if (activeSystemId === 'solar') return solarStarRef.current;
        return extraSystemsRef.current[activeSystemId]?.starMesh ?? null;
    }, []);

    const getActiveSystemInteractiveObjects = useCallback(() => {
        const activeSystemId = activeStarSystemRef.current;
        if (activeSystemId === 'solar') {
            return [
                solarStarRef.current,
                ...Object.values(planetsRef.current).map((planet) => planet.mesh),
                ...Object.values(planetsRef.current).map((planet) => planet.proxy).filter(Boolean),
                ...asteroidsRef.current.map((asteroid) => asteroid.mesh),
                ...moonsRef.current.map((moon) => moon.mesh),
            ].filter(Boolean);
        }

        const activeSystem = extraSystemsRef.current[activeSystemId];
        if (!activeSystem) return [];

        return [
            activeSystem.starMesh,
            ...activeSystem.planets.map((planet) => planet.mesh),
            ...activeSystem.planets.map((planet) => planet.proxy).filter(Boolean),
        ].filter(Boolean);
    }, []);

    const getPointerHit = useCallback((clientX, clientY, objects) => {
        const el = mountRef.current;
        const camera = cameraRef.current;
        if (!el || !camera || !objects.length) return null;

        const rect = el.getBoundingClientRect();
        pointerNdcRef.current.set(
            ((clientX - rect.left) / rect.width) * 2 - 1,
            ((clientY - rect.top) / rect.height) * -2 + 1
        );
        raycasterRef.current.setFromCamera(pointerNdcRef.current, camera);

        return raycasterRef.current.intersectObjects(objects)[0] ?? null;
    }, []);

    const startGalaxySunTransition = useCallback((systemId) => {
        const camera = cameraRef.current;
        const controls = ctrlRef.current;
        const starEntry = galaxyStarsRef.current[systemId] ?? galaxyStarsRef.current['solar'];
        if (!camera || !controls || !starEntry) return;

        const transition = galaxyTransitionRef.current;
        if (transition.phase !== 'idle') return;

        starEntry.updateWorldMatrix(true, false);
        starEntry.getWorldPosition(transition.sunWorld);
        transition.targetStarMesh = starEntry;
        transition.phase = 'galaxy-approach';
        transition.progress = 0;
        transition.pendingSystemId = systemId;
        transition.startCamera.copy(camera.position);
        transition.startTarget.copy(controls.target);
        transition.startDistance = camera.position.distanceTo(controls.target);
        transition.cameraDir.subVectors(camera.position, controls.target).normalize();
        if (transition.cameraDir.lengthSq() === 0) {
            transition.cameraDir.set(-0.28, 0.42, 1).normalize();
        }
        hideSunTooltip();
        setOverlayOpacity(0);
    }, [hideSunTooltip, setOverlayOpacity]);

    const focusCameraOnMoon = useCallback((moonName) => {
        const controls = ctrlRef.current;
        const camera = cameraRef.current;
        const moonEntry = moonsRef.current.find(m => m.mesh.userData.name === moonName);
        if (!moonEntry || !controls || !camera) return false;

        const moonSize = getObjectRenderRadius(moonEntry.mesh);
        const focusDist = getDistanceForScreenFraction(moonSize, camera, 0.2);
        minCamDistRef.current = getDistanceForScreenFraction(Math.max(moonSize, MOON_FOCUS_MIN_RADIUS), camera, 0.5);
        targetCamDistRef.current = focusDist;
        moonEntry.mesh.updateWorldMatrix(true, false);
        moonEntry.mesh.getWorldPosition(focusMoonWorldPosRef.current);
        controls.target.copy(focusMoonWorldPosRef.current);
        focusMoonCamDirRef.current.subVectors(camera.position, controls.target);
        if (focusMoonCamDirRef.current.lengthSq() === 0) {
            focusMoonCamDirRef.current.set(0, 0.4, 1);
        }
        camera.position.copy(
            controls.target.clone().add(
                focusMoonCamDirRef.current.normalize().multiplyScalar(targetCamDistRef.current)
            )
        );
        return true;
    }, []);

    useEffect(() => {
        selectedPlanetRef.current = selectedPlanet;
        if (selectedMoonRef.current || selectedAsteroidRef.current) return; // cible prioritaire
        if (selectedPlanet) {
            const camera = cameraRef.current;
            const planetEntry = findCurrentPlanetEntry(selectedPlanet);
            const planetSize = getObjectRenderRadius(planetEntry?.mesh);
            if (Number.isFinite(planetSize) && camera) {
                minCamDistRef.current = getDistanceForScreenFraction(planetSize, camera, 0.5);
                targetCamDistRef.current = getDistanceForScreenFraction(planetSize, camera, 0.3);
            } else {
                targetCamDistRef.current = DEFAULT_CAM_DIST;
            }
        } else {
            const camera = cameraRef.current;
            minCamDistRef.current = camera
                ? getDistanceForScreenFraction(SUN_RADIUS, camera, 0.5)
                : 0.05;
            targetCamDistRef.current = DEFAULT_CAM_DIST;
        }
    }, [findCurrentPlanetEntry, selectedPlanet]);

    useEffect(() => {
        selectedMoonRef.current = selectedMoon;
        if (!selectedMoon && !selectedAsteroidRef.current) {
            // Retour au zoom planète si encore sélectionnée
            const camera = cameraRef.current;
            const planetEntry = findCurrentPlanetEntry(selectedPlanetRef.current);
            const planetSize = getObjectRenderRadius(planetEntry?.mesh);
            if (Number.isFinite(planetSize) && camera) {
                minCamDistRef.current = getDistanceForScreenFraction(planetSize, camera, 0.5);
                targetCamDistRef.current = getDistanceForScreenFraction(planetSize, camera, 0.3);
            } else {
                targetCamDistRef.current = DEFAULT_CAM_DIST;
            }
        }
    }, [findCurrentPlanetEntry, selectedMoon]);

    useEffect(() => {
        selectedAsteroidRef.current = selectedAsteroid;
        if (selectedAsteroid) {
            const asteroidEntry = asteroidsRef.current.find(a => a.mesh.userData.name === selectedAsteroid);
            const asteroidSize = asteroidEntry ? asteroidEntry.mesh.geometry.parameters.radius : 0.08;
            const camera = cameraRef.current;
            if (camera) {
                minCamDistRef.current = getDistanceForScreenFraction(asteroidSize, camera, 0.5);
                targetCamDistRef.current = getDistanceForScreenFraction(asteroidSize, camera, 0.3);
            } else {
                targetCamDistRef.current = Math.max(asteroidSize * 34, 2.2);
            }
        } else if (!selectedPlanetRef.current && !selectedMoonRef.current) {
            const camera = cameraRef.current;
            minCamDistRef.current = camera
                ? getDistanceForScreenFraction(SUN_RADIUS, camera, 0.5)
                : 0.05;
            targetCamDistRef.current = DEFAULT_CAM_DIST;
        }
    }, [selectedAsteroid]);

    useEffect(() => {
        const camera = cameraRef.current;
        const controls = ctrlRef.current;
        if (!camera || !controls) return;

        camera.up.set(0, 1, 0);
        if (resetViewNonce === 0) {
            controls.target.set(0, 0, 0);
            camera.position.set(
                SOLAR_SYSTEM_DEFAULT_POSITION.x,
                SOLAR_SYSTEM_DEFAULT_POSITION.y,
                SOLAR_SYSTEM_DEFAULT_POSITION.z
            );
            camera.lookAt(0, 0, 0);
        } else if (isMilkyWayModeRef.current) {
            // En mode galactique : revenir au système solaire
            controls.target.set(0, 0, 0);
            camera.position.set(
                SOLAR_SYSTEM_DEFAULT_POSITION.x,
                SOLAR_SYSTEM_DEFAULT_POSITION.y,
                SOLAR_SYSTEM_DEFAULT_POSITION.z
            );
            camera.lookAt(0, 0, 0);
        } else {
            // Vue orbitale du dessus centrée sur l'objet actuellement focusé
            const target = controls.target.clone();
            const dist = Math.max(camera.position.distanceTo(controls.target), 15);
            camera.position.set(
                target.x,
                target.y + dist * 0.555,
                target.z + dist * 0.832
            );
            camera.lookAt(target);
        }

        controls.enabled = true;
        galaxyTransitionRef.current.phase = 'idle';
        setOverlayOpacity(0);
        minCamDistRef.current = getDistanceForScreenFraction(SUN_RADIUS, camera, 0.5);
        targetCamDistRef.current = camera.position.distanceTo(controls.target);
        controls.update();
    }, [resetViewNonce, setOverlayOpacity]);

    useEffect(() => {
        if (topDownNonce === 0) return;
        const camera = cameraRef.current;
        const controls = ctrlRef.current;
        if (!camera || !controls) return;
        controls.target.set(0, 0, 0);
        camera.up.set(0, 0, -1);
        camera.position.set(0, 110, 0);
        camera.lookAt(0, 0, 0);
        controls.enabled = true;
        galaxyTransitionRef.current.phase = 'idle';
        setOverlayOpacity(0);
        minCamDistRef.current = getDistanceForScreenFraction(SUN_RADIUS, camera, 0.5);
        targetCamDistRef.current = camera.position.distanceTo(controls.target);
        controls.update();
    }, [topDownNonce, setOverlayOpacity]);

    useEffect(() => {
        if (sideViewNonce === 0) return;
        const camera = cameraRef.current;
        const controls = ctrlRef.current;
        if (!camera || !controls) return;
        controls.target.set(0, 0, 0);
        camera.up.set(0, 1, 0);
        camera.position.set(0, 4, 90);
        camera.lookAt(0, 0, 0);
        controls.enabled = true;
        galaxyTransitionRef.current.phase = 'idle';
        setOverlayOpacity(0);
        minCamDistRef.current = getDistanceForScreenFraction(SUN_RADIUS, camera, 0.5);
        targetCamDistRef.current = camera.position.distanceTo(controls.target);
        controls.update();
    }, [sideViewNonce, setOverlayOpacity]);

    useEffect(() => {
        hideSunTooltip();
        if (isMilkyWayMode) {
            galaxyTransitionRef.current.phase = 'idle';
            setOverlayOpacity(0);
            focusCameraOnGalaxy();
            return;
        }

        const camera = cameraRef.current;
        const controls = ctrlRef.current;
        if (!camera || !controls) return;

        const transition = galaxyTransitionRef.current;
        controls.target.set(0, 0, 0);
        if (transition.phase === 'await-solar-system' || transition.phase === 'solar-arrival') {
            camera.position.set(
                SOLAR_SYSTEM_INTRO_POSITION.x,
                SOLAR_SYSTEM_INTRO_POSITION.y,
                SOLAR_SYSTEM_INTRO_POSITION.z
            );
            camera.lookAt(0, 0, 0);
            controls.enabled = false;
            transition.phase = 'solar-arrival';
            transition.progress = 0;
            transition.introStartCamera.copy(camera.position);
            transition.introEndCamera.set(
                SOLAR_SYSTEM_DEFAULT_POSITION.x,
                SOLAR_SYSTEM_DEFAULT_POSITION.y,
                SOLAR_SYSTEM_DEFAULT_POSITION.z
            );
            minCamDistRef.current = getDistanceForScreenFraction(SUN_RADIUS, camera, 0.5);
            targetCamDistRef.current = transition.introEndCamera.length();
            setOverlayOpacity(1);
            controls.update();
            return;
        }

        controls.target.set(0, 0, 0);
        camera.position.set(
            SOLAR_SYSTEM_DEFAULT_POSITION.x,
            SOLAR_SYSTEM_DEFAULT_POSITION.y,
            SOLAR_SYSTEM_DEFAULT_POSITION.z
        );
        camera.lookAt(0, 0, 0);
        controls.enabled = true;
        minCamDistRef.current = getDistanceForScreenFraction(SUN_RADIUS, camera, 0.5);
        targetCamDistRef.current = camera.position.distanceTo(controls.target);
        setOverlayOpacity(0);
        controls.update();
    }, [focusCameraOnGalaxy, hideSunTooltip, isMilkyWayMode, activeStarSystem, setOverlayOpacity]);

    // ── Init scène ────────────────────────────────────────────────────────
    useEffect(() => {
        const el = mountRef.current;
        if (!el) return;

        const scene = new THREE.Scene();
        sceneRef.current = scene;
        const solarSystemRoot = new THREE.Group();
        const galaxyRoot = new THREE.Group();
        solarSystemRootRef.current = solarSystemRoot;
        galaxyRootRef.current = galaxyRoot;
        scene.add(solarSystemRoot);
        scene.add(galaxyRoot);

        const transitionPhase = galaxyTransitionRef.current.phase;
        const camera = new THREE.PerspectiveCamera(50, el.clientWidth / el.clientHeight, 0.005, 2000);
        if (isMilkyWayModeRef.current) {
            camera.up.set(0, 0, -1);
            camera.position.set(0, 220, 0);
        } else if (transitionPhase === 'await-solar-system' || transitionPhase === 'solar-arrival') {
            camera.position.set(
                SOLAR_SYSTEM_INTRO_POSITION.x,
                SOLAR_SYSTEM_INTRO_POSITION.y,
                SOLAR_SYSTEM_INTRO_POSITION.z
            );
        } else {
            camera.position.set(
                SOLAR_SYSTEM_DEFAULT_POSITION.x,
                SOLAR_SYSTEM_DEFAULT_POSITION.y,
                SOLAR_SYSTEM_DEFAULT_POSITION.z
            );
        }
        camera.lookAt(0, 0, 0);
        cameraRef.current = camera;

        const renderer = new THREE.WebGLRenderer({ antialias: true });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        renderer.setSize(el.clientWidth, el.clientHeight);
        renderer.setClearColor(0x000000);
        el.appendChild(renderer.domElement);

        const controls = new OrbitControls(camera, renderer.domElement);
        controls.enableZoom = false;  // géré manuellement (zoom vers curseur)
        controls.enablePan = false;
        controls.enableDamping = true;
        controls.dampingFactor = 0.05;
        controls.rotateSpeed = 0.65;
        // En mode galaxie image, on gère tout manuellement
        if (isMilkyWayModeRef.current) {
            controls.enabled = false;
        }
        if (!isMilkyWayModeRef.current && (transitionPhase === 'await-solar-system' || transitionPhase === 'solar-arrival')) {
            controls.enabled = false;
            galaxyTransitionRef.current.phase = 'solar-arrival';
            galaxyTransitionRef.current.progress = 0;
            galaxyTransitionRef.current.introStartCamera.copy(camera.position);
            galaxyTransitionRef.current.introEndCamera.set(
                SOLAR_SYSTEM_DEFAULT_POSITION.x,
                SOLAR_SYSTEM_DEFAULT_POSITION.y,
                SOLAR_SYSTEM_DEFAULT_POSITION.z
            );
            setOverlayOpacity(1);
        }
        ctrlRef.current = controls;
        const handleControlsInteraction = () => {
            markInteractionHot();
        };
        controls.addEventListener('start', handleControlsInteraction);
        controls.addEventListener('change', handleControlsInteraction);

        const starSpriteTexture = makeStarSpriteTexture();
        const selectionRingTex = makeSelectionRingTexture();
        selectionRingTex.userData.shared = true;
        const HOVER_RING_SIZE = 3.5; // taille fixe en world units — indépendante de la planète

        // Étoiles de fond
        const STAR_COUNT = 10000;
        const starPositions = new Float32Array(STAR_COUNT * 3);
        const starColors = new Float32Array(STAR_COUNT * 3);
        for (let i = 0; i < STAR_COUNT; i++) {
            starPositions[i * 3]     = (random() - 0.5) * 900;
            starPositions[i * 3 + 1] = (random() - 0.5) * 900;
            starPositions[i * 3 + 2] = (random() - 0.5) * 900;
            // Légère variation de teinte : blanc pur, blanc-bleuté, blanc-jaunâtre
            const tint = random();
            if (tint < 0.5) {
                starColors[i * 3] = 1; starColors[i * 3 + 1] = 1; starColors[i * 3 + 2] = 1;
            } else if (tint < 0.75) {
                starColors[i * 3] = 0.88; starColors[i * 3 + 1] = 0.93; starColors[i * 3 + 2] = 1;
            } else {
                starColors[i * 3] = 1; starColors[i * 3 + 1] = 0.97; starColors[i * 3 + 2] = 0.88;
            }
        }
        const starsGeo = new THREE.BufferGeometry();
        starsGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
        starsGeo.setAttribute('color', new THREE.BufferAttribute(starColors, 3));
        scene.add(new THREE.Points(starsGeo, new THREE.PointsMaterial({
            map: starSpriteTexture,
            vertexColors: true,
            size: 0.30,
            sizeAttenuation: true,
            transparent: true,
            opacity: 0.92,
            depthWrite: false,
            alphaTest: 0.02,
        })));
        const galaxyDisk = new THREE.Group();
        galaxyRoot.add(galaxyDisk);

        const armDefinitions = [
            { phase: 0.28, twist: 0.168, width: 0.125, start: 5, end: 92, weight: 1.3, primary: true, sway: 0.045 },
            { phase: Math.PI + 0.28, twist: 0.168, width: 0.125, start: 5, end: 92, weight: 1.3, primary: true, sway: 0.045 },
            { phase: Math.PI / 2 + 0.72, twist: 0.154, width: 0.17, start: 8, end: 84, weight: 0.72, primary: false, sway: 0.038 },
            { phase: (Math.PI * 3) / 2 + 0.72, twist: 0.154, width: 0.17, start: 8, end: 84, weight: 0.72, primary: false, sway: 0.038 },
        ];
        const getArmCenterPoint = (arm, radius) => {
            const localRadius = Math.max(radius - arm.start, 0);
            const wave = Math.sin(localRadius * 0.085 + arm.phase * 1.3) * arm.sway;
            const angle = arm.phase + localRadius * arm.twist + wave;
            return {
                angle,
                x: Math.cos(angle) * radius,
                z: Math.sin(angle) * radius,
            };
        };
        // Variables accessibles dans la boucle d'animation quelle que soit la branche
        let halo = null;
        let escStars = null, escPos = null, escVel = null, ESC_COUNT = 0;
        let labelsContainer = null; // div container pour les étiquettes de bras (image mode)

        // ── Galaxie image (milkyway_background.jpg + annotation) ─────────

        // Masque circulaire pour fondre les bords
        const maskCanvas = document.createElement('canvas');
        maskCanvas.width = 512; maskCanvas.height = 512;
        const maskCtx = maskCanvas.getContext('2d');
        const radialGrad = maskCtx.createRadialGradient(256, 256, 155, 256, 256, 256);
        radialGrad.addColorStop(0,    'rgba(255,255,255,1)');
        radialGrad.addColorStop(0.90, 'rgba(255,255,255,1)');
        radialGrad.addColorStop(1,    'rgba(255,255,255,0)');
        maskCtx.fillStyle = radialGrad;
        maskCtx.fillRect(0, 0, 512, 512);
        const maskTex = new THREE.CanvasTexture(maskCanvas);

        // Plan de fond
        const galaxyImageTex = new THREE.TextureLoader().load('/milkyway_background.jpg');
        const galaxyPlane = new THREE.Mesh(
            new THREE.CircleGeometry(170, 128),
            new THREE.MeshBasicMaterial({
                map: galaxyImageTex,
                alphaMap: maskTex,
                transparent: true,
                depthWrite: false,
                side: THREE.DoubleSide,
            })
        );
        galaxyPlane.rotation.x = -Math.PI / 2;
        galaxyDisk.add(galaxyPlane);
        galaxyPlaneRef.current = galaxyPlane;

        const externalGalaxyVignette = makeExternalGalaxyVignette();
        const externalGalaxyPlane = new THREE.Mesh(
            new THREE.PlaneGeometry(1, 1),
            new THREE.MeshBasicMaterial({
                transparent: true,
                depthWrite: false,
                side: THREE.DoubleSide,
                alphaMap: externalGalaxyVignette,
            })
        );
        externalGalaxyPlane.rotation.x = -Math.PI / 2;
        externalGalaxyPlane.position.y = 0.02;
        externalGalaxyPlane.visible = false;
        galaxyDisk.add(externalGalaxyPlane);
        galaxyExternalPlaneRef.current = externalGalaxyPlane;

        // ── Canvas d'annotation ───────────────────────────────────────────
        const ANN = 2048;
        const PLANE_R = 170;
        const SCALE = ANN / (PLANE_R * 2);   // pixels par unité Three.js
        const CX = ANN / 2, CY = ANN / 2;
        const lyToU = (ly) => ly * PLANE_R / 75000;
        const fontBase = 'system-ui, sans-serif';

        const annCanvas = document.createElement('canvas');
        annCanvas.width = ANN; annCanvas.height = ANN;
        const annCtx = annCanvas.getContext('2d');

        // Texte courbe le long d'un bras spiral
        // reversed=true : parcourt de rEnd→rStart pour que le texte soit lisible

        // Cercles concentriques (distances)
        const lyRings = [15000, 30000, 45000, 60000, 75000];
        annCtx.setLineDash([5, 12]);
        lyRings.forEach((ly, i) => {
            const r = lyToU(ly) * SCALE;
            annCtx.strokeStyle = `rgba(140, 190, 255, ${i < 4 ? 0.20 : 0.12})`;
            annCtx.lineWidth = 1.2;
            annCtx.beginPath();
            annCtx.arc(CX, CY, r, 0, Math.PI * 2);
            annCtx.stroke();
        });

        // Lignes radiales tous les 30°
        annCtx.lineWidth = 0.8;
        annCtx.strokeStyle = 'rgba(140, 190, 255, 0.09)';
        for (let L = 0; L < 360; L += 30) {
            const Lr = L * Math.PI / 180;
            const r1 = lyToU(8000) * SCALE, r2 = lyToU(72000) * SCALE;
            annCtx.beginPath();
            annCtx.moveTo(CX - r1 * Math.sin(Lr), CY - r1 * Math.cos(Lr));
            annCtx.lineTo(CX - r2 * Math.sin(Lr), CY - r2 * Math.cos(Lr));
            annCtx.stroke();
        }
        annCtx.setLineDash([]);

        // Labels de degrés
        annCtx.textAlign = 'center';
        annCtx.textBaseline = 'middle';
        for (let L = 0; L < 360; L += 30) {
            const Lr = L * Math.PI / 180;
            const rd = lyToU(79000) * SCALE;
            annCtx.font = `bold 30px ${fontBase}`;
            annCtx.fillStyle = 'rgba(180, 215, 255, 0.72)';
            annCtx.fillText(`${L}°`, CX - rd * Math.sin(Lr), CY - rd * Math.cos(Lr));
        }

        // "Galactic Longitude" au 0°
        annCtx.font = `22px ${fontBase}`;
        annCtx.fillStyle = 'rgba(180, 215, 255, 0.50)';
        const rTop = lyToU(84000) * SCALE;
        annCtx.fillText('Galactic Longitude', CX, CY - rTop);

        // Labels de distance (axe légèrement décalé du 0°)
        annCtx.textAlign = 'left';
        annCtx.font = `20px ${fontBase}`;
        annCtx.fillStyle = 'rgba(140, 190, 255, 0.45)';
        lyRings.forEach(ly => {
            const Lr2 = 3 * Math.PI / 180;
            const r2 = lyToU(ly) * SCALE;
            annCtx.fillText(`${ly / 1000}k ly`, CX - r2 * Math.sin(Lr2) + 6, CY - r2 * Math.cos(Lr2));
        });

        if (!selectedExternalGalaxy) {
            // Marqueur du Soleil
            const sunPt3d = getArmCenterPoint(armDefinitions[0], GALAXY_SUN_ORBIT_RADIUS);
            const sCx = CX + sunPt3d.x * SCALE;
            const sCy = CY + sunPt3d.z * SCALE;
            annCtx.beginPath();
            annCtx.arc(sCx, sCy, 7, 0, Math.PI * 2);
            annCtx.fillStyle = 'rgba(255,245,160,0.92)';
            annCtx.fill();
            annCtx.strokeStyle = 'rgba(255,245,160,0.45)';
            annCtx.lineWidth = 1.5;
            annCtx.stroke();
            annCtx.font = `bold 22px ${fontBase}`;
            annCtx.fillStyle = 'rgba(255,250,190,0.88)';
            annCtx.textAlign = 'center';
            annCtx.textBaseline = 'top';
            annCtx.fillText('Sun', sCx, sCy + 13);
        }

        const annTex = new THREE.CanvasTexture(annCanvas);
        const annPlane = new THREE.Mesh(
            new THREE.PlaneGeometry(PLANE_R * 2, PLANE_R * 2),
            new THREE.MeshBasicMaterial({
                map: annTex, transparent: true, depthWrite: false, side: THREE.DoubleSide,
            })
        );
        annPlane.rotation.x = -Math.PI / 2;
        annPlane.position.y = 0.05;
        if (selectedExternalGalaxyRef.current) annPlane.visible = false;
        galaxyDisk.add(annPlane);
        galaxyAnnotationPlaneRef.current = annPlane;

        // ── Vignette : fondu radial noir sur les bords de la galaxie ─────────
        const vigSize = 1024;
        const vigCanvas = document.createElement('canvas');
        vigCanvas.width = vigSize; vigCanvas.height = vigSize;
        const vigCtx = vigCanvas.getContext('2d');
        const vigGrad = vigCtx.createRadialGradient(
            vigSize / 2, vigSize / 2, vigSize * 0.34,
            vigSize / 2, vigSize / 2, vigSize * 0.5
        );
        vigGrad.addColorStop(0, 'rgba(0,0,0,0)');
        vigGrad.addColorStop(0.6, 'rgba(0,0,0,0.55)');
        vigGrad.addColorStop(1.0, 'rgba(0,0,0,1)');
        vigCtx.fillStyle = vigGrad;
        vigCtx.fillRect(0, 0, vigSize, vigSize);
        const vigTex = new THREE.CanvasTexture(vigCanvas);
        const vigPlane = new THREE.Mesh(
            new THREE.PlaneGeometry(PLANE_R * 2.6, PLANE_R * 2.6),
            new THREE.MeshBasicMaterial({
                map: vigTex, transparent: true, depthWrite: false,
                side: THREE.DoubleSide, blending: THREE.NormalBlending,
            })
        );
        vigPlane.rotation.x = -Math.PI / 2;
        vigPlane.position.y = 0.06;
        if (selectedExternalGalaxyRef.current) vigPlane.visible = false;
        galaxyDisk.add(vigPlane);
        galaxyVignettePlaneRef.current = vigPlane;

        // Halo dummy
        halo = new THREE.Group();
        galaxyRoot.add(halo);

        // ── Étoiles jaillissant du centre vers la caméra (effet de profondeur) ──
        ESC_COUNT = 500;
        escPos = new Float32Array(ESC_COUNT * 3);
        escVel = new Float32Array(ESC_COUNT * 3);
        const escCol = new Float32Array(ESC_COUNT * 3);
        for (let i = 0; i < ESC_COUNT; i++) {
            // Position initiale aléatoire entre Y=0 et Y=200 pour une répartition fluide
            const r0    = random() * 18;
            const angle = random() * Math.PI * 2;
            const yInit = random() * 200;
            escPos[i*3]   = Math.cos(angle) * r0;
            escPos[i*3+1] = yInit;
            escPos[i*3+2] = Math.sin(angle) * r0;
            // Vitesse : majoritairement vers le haut (vers la caméra à Y=220)
            const spd = 0.06 + Math.pow(random(), 1.5) * 0.14;
            escVel[i*3]   = (random() - 0.5) * 0.008;
            escVel[i*3+1] = spd;
            escVel[i*3+2] = (random() - 0.5) * 0.008;
            const t = random();
            if (t < 0.5)       { escCol[i*3]=1;    escCol[i*3+1]=1;    escCol[i*3+2]=1; }
            else if (t < 0.75) { escCol[i*3]=0.72; escCol[i*3+1]=0.86; escCol[i*3+2]=1; }
            else               { escCol[i*3]=1;    escCol[i*3+1]=0.94; escCol[i*3+2]=0.70; }
        }
        const escGeo = new THREE.BufferGeometry();
        escGeo.setAttribute('position', new THREE.BufferAttribute(escPos, 3));
        escGeo.setAttribute('color',    new THREE.BufferAttribute(escCol, 3));
        escStars = new THREE.Points(escGeo, new THREE.PointsMaterial({
            map: starSpriteTexture, vertexColors: true, size: 0.55,
            sizeAttenuation: true, transparent: true, opacity: 0.90,
            depthWrite: false, alphaTest: 0.02,
        }));
        galaxyRoot.add(escStars);
        galaxyRootRef.current._escStars = escStars;

        // ── Étoiles flottantes (effet de profondeur / parallaxe) ─────────
        const FLOAT_COUNT = 160;
        const floatPos   = new Float32Array(FLOAT_COUNT * 3);
        const floatPhase = new Float32Array(FLOAT_COUNT); // phase sinusoïdale individuelle
        const floatAmp   = new Float32Array(FLOAT_COUNT); // amplitude verticale
        const floatCol   = new Float32Array(FLOAT_COUNT * 3);
        for (let i = 0; i < FLOAT_COUNT; i++) {
            const r = 15 + random() * 170;
            const a = random() * Math.PI * 2;
            floatPos[i*3]   = Math.cos(a) * r;
            floatPos[i*3+1] = (random() - 0.5) * 55; // répartis en hauteur
            floatPos[i*3+2] = Math.sin(a) * r;
            floatPhase[i] = random() * Math.PI * 2;
            floatAmp[i]   = 3 + random() * 12;
            const t2 = random();
            if (t2 < 0.5)       { floatCol[i*3]=1;    floatCol[i*3+1]=1;    floatCol[i*3+2]=1; }
            else if (t2 < 0.75) { floatCol[i*3]=0.75; floatCol[i*3+1]=0.88; floatCol[i*3+2]=1; }
            else               { floatCol[i*3]=1;    floatCol[i*3+1]=0.92; floatCol[i*3+2]=0.65; }
        }
        const floatGeo = new THREE.BufferGeometry();
        floatGeo.setAttribute('position', new THREE.BufferAttribute(floatPos, 3));
        floatGeo.setAttribute('color',    new THREE.BufferAttribute(floatCol, 3));
        const floatStars = new THREE.Points(floatGeo, new THREE.PointsMaterial({
            map: starSpriteTexture, vertexColors: true, size: 0.38,
            sizeAttenuation: true, transparent: true, opacity: 0.70,
            depthWrite: false, alphaTest: 0.02,
        }));
        galaxyRoot.add(floatStars);

        // Stocker pour la boucle d'animation
        galaxyRootRef.current._floatPos   = floatPos;
        galaxyRootRef.current._floatPhase = floatPhase;
        galaxyRootRef.current._floatAmp   = floatAmp;
        galaxyRootRef.current._floatStars = floatStars;
        galaxyRootRef.current._floatCount = FLOAT_COUNT;

        const galaxySunPoint = getArmCenterPoint(armDefinitions[0], GALAXY_SUN_ORBIT_RADIUS);
        const galaxySun = makeSphere(0.9, '#fff3b0', '#ffcf66', 20);
        galaxySun.position.set(galaxySunPoint.x, 0.16, galaxySunPoint.z);
        galaxySun.userData = { type: 'galaxy-star', systemId: 'solar', label: 'Soleil' };
        galaxySun.visible = selectedMilkyWay !== 'Andromeda';
        galaxyDisk.add(galaxySun);
        galaxySunRef.current = galaxySun;
        galaxyStarsRef.current['solar'] = galaxySun;

        // Étoiles extra-systèmes (Kepler, Sirius, Vega + exoplanètes NASA)
        // Les marqueurs dans la galaxie sont légers (une géométrie partagée) et créés pour
        // tous les systèmes, y compris ceux qui arrivent après le montage (données NASA).
        const galaxyStarMarkerGeo = new THREE.SphereGeometry(0.75, 16, 16);
        const addGalaxyStarMarker = (sys) => {
            if (galaxyStarsRef.current[sys.id]) return;
            const arm = armDefinitions[sys.galaxyArmIndex] ?? armDefinitions[0];
            const pt = getArmCenterPoint(arm, sys.galaxyOrbitRadius);
            const star = new THREE.Mesh(galaxyStarMarkerGeo, new THREE.MeshPhongMaterial({
                color: new THREE.Color(sys.starColor),
                emissive: new THREE.Color(sys.starColor),
                emissiveIntensity: 1.0,
                specular: new THREE.Color(0x2a2a3e),
                shininess: 18,
                transparent: true,
                opacity: 1.0,
            }));
            star.position.set(pt.x, 0.12, pt.z);
            star.userData = { type: 'galaxy-star', systemId: sys.id, label: sys.name };
            star.visible = galaxySun.visible;
            galaxyDisk.add(star);
            galaxyStarsRef.current[sys.id] = star;
        };
        allStarSystemsRef.current.forEach(addGalaxyStarMarker);
        addGalaxyStarMarkerRef.current = addGalaxyStarMarker;

        // Système planétaire complet : construit uniquement quand on l'ouvre
        // (voir ensureExtraSystem), puis libéré quand on en change.
        const buildExtraSystem = (sys) => {
            const sysRoot = new THREE.Group();
            scene.add(sysRoot);
            sysRoot.visible = false;

            // Étoile exo — shader GLSL procédural (pas de canvas, pas de couture UV)
            const sysActivity = sys.starActivity ?? 0;
            const starRadius  = sys.starRadius ?? 4.2;
            const starMat  = makeStarShaderMaterial(sys.starColor, sys.starEmissive, sysActivity, starRadius);
            const starMesh = new THREE.Mesh(new THREE.SphereGeometry(starRadius, 64, 64), starMat);
            starMesh.userData = { type: 'star', systemId: sys.id, label: sys.name, renderRadius: starRadius };
            sysRoot.add(starMesh);

            // Seed déterministe par système pour les textures planètes
            const sysSeed = sys.id.split('').reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) & 0x7fffffff, 0);

            const sysPlanets = [];
            sys.planets.forEach((cfg, pi) => {
                const orbitGroup = new THREE.Group();
                orbitGroup.rotation.x = getOrbitalInclination(cfg, 0);
                sysRoot.add(orbitGroup);
                const arc = makeTrailArc(cfg.r);
                orbitGroup.add(arc);
                const group = new THREE.Group();
                orbitGroup.add(group);
                const tiltGroup = new THREE.Group();
                tiltGroup.rotation.z = THREE.MathUtils.degToRad(cfg.tilt ?? 0);
                group.add(tiltGroup);

                const mesh = makeSphere(cfg.size, cfg.color, cfg.emissive, 32);
                mesh.userData = { type: 'planet', name: cfg.name, label: cfg.name.toUpperCase(), systemId: sys.id };

                // Texture procédurale selon type de planète (seed basé sur le nom pour cohérence avec le catalogue)
                if (cfg.visualType) {
                    const planetSeed = hashString(cfg.name ?? String(pi));
                    const planetTex = makeExoPlanetTexture(cfg.visualType, cfg.color, planetSeed);
                    mesh.material.map = planetTex;
                    mesh.material.color.set(0xffffff);
                    if (cfg.visualType === 'lava-world') {
                        mesh.material.emissiveMap = planetTex;
                        mesh.material.emissive.set(cfg.emissive);
                        mesh.material.emissiveIntensity = 0.85;
                    } else {
                        mesh.material.emissive.set(0x000000);
                        mesh.material.emissiveIntensity = 0;
                    }
                    mesh.material.needsUpdate = true;
                }

                tiltGroup.add(mesh);

                // Atmosphère
                let atmosphere = null;
                if (cfg.hasAtmosphere && cfg.atmosphereColor) {
                    atmosphere = makePlanetAtmosphere(cfg.size, cfg.atmosphereColor);
                    tiltGroup.add(atmosphere);
                }

                // Couche de nuages (géantes gazeuses froides, tempérés)
                let clouds = null;
                if (cfg.hasClouds) {
                    const planetSeed2 = (sysSeed * 53 + pi * 999_983) & 0x7fffffff;
                    clouds = makePlanetClouds(cfg.size, planetSeed2);
                    tiltGroup.add(clouds);
                }

                const proxy = new THREE.Mesh(
                    new THREE.SphereGeometry(cfg.size * 2.5, 8, 8),
                    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
                );
                proxy.userData = mesh.userData;
                tiltGroup.add(proxy);
                const hoverSprite = new THREE.Sprite(
                    new THREE.SpriteMaterial({ map: selectionRingTex, transparent: true, opacity: 0, depthTest: false, depthWrite: false })
                );
                hoverSprite.scale.setScalar(HOVER_RING_SIZE);
                tiltGroup.add(hoverSprite);
                let ring = null;
                if (cfg.rings) {
                    ring = makePlanetRings(cfg.size, cfg.rings);
                    tiltGroup.add(ring);
                }
                const initAngle = random() * Math.PI * 2;
                group.position.set(Math.cos(initAngle) * cfg.r, 0, Math.sin(initAngle) * cfg.r);
                sysPlanets.push({
                    orbitGroup, group, mesh, arc, ring, proxy, hoverSprite, atmosphere, clouds,
                    angle: initAngle, r: cfg.r, speed: cfg.speed, rotDir: cfg.rotDir ?? 1,
                    orbitInclination: orbitGroup.rotation.x,
                    size: cfg.size,
                    massEarth: cfg.massEarth ?? 0,
                });
            });

            // Anneaux zone habitable
            const hzRings = [];
            if (sys.habitableZone) {
                const { innerR, outerR } = sys.habitableZone;
                // Zone remplie subtile
                const fillGeo = new THREE.RingGeometry(innerR, outerR, 128);
                fillGeo.rotateX(-Math.PI / 2);
                const fillMesh = new THREE.Mesh(fillGeo, new THREE.MeshBasicMaterial({ color: '#22ff66', transparent: true, opacity: 0.025, side: THREE.DoubleSide, depthWrite: false }));
                sysRoot.add(fillMesh);
                hzRings.push(fillMesh);
                const inner = makeDashedCircle(innerR, '#44ff88', 0.55);
                const outer = makeDashedCircle(outerR, '#22cc55', 0.30);
                sysRoot.add(inner);
                sysRoot.add(outer);
                hzRings.push(inner, outer);
            }

            extraSystemsRef.current[sys.id] = { root: sysRoot, starMesh, planets: sysPlanets, hzRings };
            return extraSystemsRef.current[sys.id];
        };
        buildExtraSystemRef.current = buildExtraSystem;
        ensureExtraSystem(activeStarSystemRef.current);

        // Éclairage
        // Ambiance faible → côté nuit sombre, côté jour tranché
        scene.add(new THREE.AmbientLight(0x334466, 1.8));
        // Soleil : distance=0 (pas de coupure), decay=1 (1/r au lieu de 1/r²) pour atteindre les planètes lointaines
        const sunLight = new THREE.PointLight(0xfff5e0, 420, 0, 1);
        scene.add(sunLight);

        // Soleil
        const sunMesh = makeSphere(5.5, '#ffe880', '#000000');
        sunMesh.material.emissive.set(0xffaa22);
        sunMesh.material.emissiveIntensity = 2.5;
        sunMesh.userData = { type: 'star', systemId: 'solar', label: 'Soleil' };
        primeBoilingMesh(sunMesh);
        solarStarRef.current = sunMesh;
        solarSystemRoot.add(sunMesh);

        // Zone habitable du système solaire (Sun L=1 → inner≈0.953 AU, outer≈1.374 AU, 1 AU = r=16)
        {
            const hzInner = 0.953 * 16;
            const hzOuter = 1.374 * 16;
            const fillGeo = new THREE.RingGeometry(hzInner, hzOuter, 128);
            fillGeo.rotateX(-Math.PI / 2);
            const fill = new THREE.Mesh(fillGeo, new THREE.MeshBasicMaterial({ color: '#22ff66', transparent: true, opacity: 0.025, side: THREE.DoubleSide, depthWrite: false }));
            const inner = makeDashedCircle(hzInner, '#44ff88', 0.55);
            const outer = makeDashedCircle(hzOuter, '#22cc55', 0.30);
            solarSystemRoot.add(fill, inner, outer);
            solarHZRingsRef.current = [fill, inner, outer];
        }

        // Planètes
        PLANET_DATA.forEach((cfg, i) => {
            const orbitRadius = getCompressedPlanetRadius(cfg.name, planets);
            const orbitSpeed = getCompressedPlanetSpeed(cfg.name, planets);
            const orbitGroup = new THREE.Group();
            orbitGroup.rotation.x = getOrbitalInclination(
                planets.find((planet) => planet.id === cfg.name),
                0
            );
            solarSystemRoot.add(orbitGroup);

            // Arc de traîne 180° dans le même plan orbital que la planète.
            const arc = makeTrailArc(orbitRadius);
            orbitGroup.add(arc);

            const group = new THREE.Group();
            orbitGroup.add(group);

            // tiltGroup : axe de rotation incliné, fixe
            const tiltGroup = new THREE.Group();
            tiltGroup.rotation.z = THREE.MathUtils.degToRad(cfg.tilt);
            group.add(tiltGroup);

            const mesh = makeSphere(cfg.size, cfg.color, cfg.emissive, 48);
            mesh.userData = { type: 'planet', name: cfg.name, systemId: 'solar' };
            tiltGroup.add(mesh);

            const proxy = new THREE.Mesh(
                new THREE.SphereGeometry(cfg.size * 2.5, 8, 8),
                new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
            );
            proxy.userData = { type: 'planet', name: cfg.name, systemId: 'solar' };
            tiltGroup.add(proxy);

            const hoverSprite = new THREE.Sprite(
                new THREE.SpriteMaterial({ map: selectionRingTex, transparent: true, opacity: 0, depthTest: false, depthWrite: false })
            );
            hoverSprite.scale.setScalar(HOVER_RING_SIZE);
            tiltGroup.add(hoverSprite);

            let ring = null;
            if (cfg.rings) {
                ring = makePlanetRings(cfg.size, cfg.rings);
                tiltGroup.add(ring);
            }

            const initAngle = random() * Math.PI * 2;
            group.position.set(Math.cos(initAngle) * orbitRadius, 0, Math.sin(initAngle) * orbitRadius);

            planetsRef.current[cfg.name] = { orbitGroup, group, mesh, arc, ring, proxy, hoverSprite, angle: initAngle, r: orbitRadius, speed: orbitSpeed };
        });

        const marsRadius = getCompressedPlanetRadius('mars', planets);
        const jupiterRadius = getCompressedPlanetRadius('jupiter', planets);
        const asteroidBeltInner = marsRadius + (jupiterRadius - marsRadius) * 0.28;
        const asteroidBeltOuter = marsRadius + (jupiterRadius - marsRadius) * 0.62;

        asteroids.forEach((asteroid, i) => {
            const beltSpread = Math.max(asteroidBeltOuter - asteroidBeltInner, 1.5);
            const orbitRadius = asteroidBeltInner + (i / Math.max(asteroids.length - 1, 1)) * beltSpread + ((i % 3) - 1) * 0.22;
            const size = THREE.MathUtils.clamp((asteroid.meanRadius ?? 40) / 900, 0.035, 0.18);
            const mesh = makeSphere(size, '#a59a8a', '#120f0b', 18);
            const angle = random() * Math.PI * 2;
            const height = ((i % 5) - 2) * 0.08;

            mesh.position.set(Math.cos(angle) * orbitRadius, height, Math.sin(angle) * orbitRadius);
            mesh.userData = { type: 'asteroid', name: asteroid.id };
            solarSystemRoot.add(mesh);

            asteroidsRef.current.push({
                mesh,
                angle,
                r: orbitRadius,
                speed: 0.004 + (i % 5) * 0.0005,
                y: height,
            });
        });

        // Ceinture d'astéroïdes — anneau diffus visible depuis la vue globale
        const beltGeo = new THREE.RingGeometry(asteroidBeltInner, asteroidBeltOuter, 128);
        const beltMat = new THREE.MeshBasicMaterial({
            color: 0xa59a8a,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.03,
            depthWrite: false,
        });
        const beltRingMesh = new THREE.Mesh(beltGeo, beltMat);
        beltRingMesh.rotation.x = -Math.PI / 2;
        solarSystemRoot.add(beltRingMesh);

        // Textures planètes
        const loader = new THREE.TextureLoader();

        // Planètes — /textures/planets/{id}.jpg
        Object.keys(planetsRef.current).forEach((name) => {
            loader.load(`/textures/planets/${name}.jpg`, (tex) => {
                tex.colorSpace = THREE.SRGBColorSpace;
                const planet = planetsRef.current[name];
                if (!planet) return;
                planet.mesh.material.map = tex;
                planet.mesh.material.color.set(0xffffff);
                planet.mesh.material.emissive.set(0x000000);
                planet.mesh.material.emissiveIntensity = 0;
                planet.mesh.material.needsUpdate = true;
            });
        });

        // Soleil — /textures/stars/soleil.jpg
        loader.load('/textures/stars/soleil.jpg', (tex) => {
            tex.colorSpace = THREE.SRGBColorSpace;

            // On applique la texture comme couleur de base
            sunMesh.material.map = tex;
            // On l'applique aussi sur l'émission pour qu'elle brille avec ses propres motifs
            sunMesh.material.emissiveMap = tex;

            // On réinitialise les couleurs à blanc pour que la texture s'affiche avec ses couleurs réelles
            sunMesh.material.color.set(0xffffff);
            sunMesh.material.emissive.set(0xffffff);

            sunMesh.material.needsUpdate = true;

            if (galaxySunRef.current) {
                galaxySunRef.current.material.map = tex;
                galaxySunRef.current.material.emissiveMap = tex;
                galaxySunRef.current.material.color.set(0xffffff);
                galaxySunRef.current.material.emissive.set(0xffffff);
                galaxySunRef.current.material.emissiveIntensity = 1.9;
                galaxySunRef.current.material.needsUpdate = true;
            }
        });

        PLANET_DATA.forEach((cfg) => {
            if (!cfg.rings?.texturePath) return;
            loader.load(cfg.rings.texturePath, (tex) => {
                tex.colorSpace = THREE.SRGBColorSpace;
                const ring = planetsRef.current[cfg.name]?.ring;
                if (!ring) return;
                ring.material.map = tex;
                if (cfg.name === 'saturne') {
                    ring.material.color.set('#fff4d0');
                    ring.material.opacity = 0.92;
                    ring.userData.baseOpacity = 0.92;
                } else {
                    ring.material.color.set(0xffffff);
                }
                ring.material.alphaTest = 0.02;
                ring.material.needsUpdate = true;
            });
        });

        // Resize
        const onResize = () => {
            const w = el.clientWidth, h = el.clientHeight;
            camera.aspect = w / h;
            camera.updateProjectionMatrix();
            renderer.setSize(w, h);
            markInteractionHot();
            // Le plan orbital des galaxies externes garde ses dimensions définies au chargement de la texture (ratio image constant)
        };
        window.addEventListener('resize', onResize);

        const onVisibilityChange = () => {
            sceneVisibilityRef.current = !document.hidden;
            markInteractionHot();
        };
        sceneVisibilityRef.current = !document.hidden;
        document.addEventListener('visibilitychange', onVisibilityChange);

        // ── Zoom vers le curseur / pinch ──────────────────────────────────
        const MAX_DIST_SOLAR  = 180;
        const MAX_DIST_GALAXY = 360;
        const MIN_DIST_GALAXY = 75;
        const zoomRc = new THREE.Raycaster();
        const zoomAnchor = new THREE.Vector3();
        const zoomOffset = new THREE.Vector3();
        const cameraForward = new THREE.Vector3();
        const targetPlane = new THREE.Plane();

        const applyZoom = (clientX, clientY, sign) => {
            // sign > 0 = zoom out, sign < 0 = zoom in
            if (selectedExternalGalaxyRef.current) return;
            if (isMilkyWayModeRef.current) return;
            const rect = el.getBoundingClientRect();
            const ndx = ((clientX - rect.left) / rect.width) * 2 - 1;
            const ndy = -((clientY - rect.top) / rect.height) * 2 + 1;

            zoomRc.setFromCamera(new THREE.Vector2(ndx, ndy), camera);

            const dist = camera.position.distanceTo(controls.target);
            const step = dist * 0.06 * sign;
            const newDist = dist + step;
            const minDist = getActiveTargetMinDistance(
                camera,
                selectedMoonRef.current,
                selectedAsteroidRef.current,
                selectedPlanetRef.current,
                moonsRef.current,
                asteroidsRef.current,
                planetsRef.current,
                extraSystemsRef.current,
            );
            const isGalaxy = isMilkyWayModeRef.current;
            const effectiveMin = isGalaxy ? MIN_DIST_GALAXY : minDist;
            const effectiveMax = isGalaxy ? MAX_DIST_GALAXY : MAX_DIST_SOLAR;
            minCamDistRef.current = effectiveMin;
            if (newDist < effectiveMin || newDist > effectiveMax) return;

            const isSolarSystemMode = !selectedPlanetRef.current && !selectedMoonRef.current && !selectedAsteroidRef.current;
            if (isSolarSystemMode) {
                zoomOffset.copy(camera.position).sub(controls.target).setLength(newDist);
                camera.position.copy(controls.target).add(zoomOffset);
                targetCamDistRef.current = newDist;
                return;
            }

            camera.getWorldDirection(cameraForward);
            targetPlane.setFromNormalAndCoplanarPoint(cameraForward, controls.target);

            if (zoomRc.ray.intersectPlane(targetPlane, zoomAnchor)) {
                const zoomRatio = 1 - (newDist / dist);
                zoomOffset.copy(zoomAnchor).sub(controls.target).multiplyScalar(zoomRatio);
                controls.target.add(zoomOffset);
                camera.position.add(zoomOffset);
            }

            zoomOffset.copy(camera.position).sub(controls.target).setLength(newDist);
            camera.position.copy(controls.target).add(zoomOffset);
            targetCamDistRef.current = newDist;
        };

        const onWheel = (e) => {
            e.preventDefault();
            markInteractionHot();
            applyZoom(e.clientX, e.clientY, e.deltaY > 0 ? 1 : -1);
        };

        let pinchDist = 0;
        const onTouchStart = (e) => {
            markInteractionHot();
            if (e.touches.length === 2) {
                pinchDist = Math.hypot(
                    e.touches[0].clientX - e.touches[1].clientX,
                    e.touches[0].clientY - e.touches[1].clientY,
                );
            }
        };
        const onTouchMove = (e) => {
            if (e.touches.length !== 2 || !pinchDist) return;
            markInteractionHot();
            const d = Math.hypot(
                e.touches[0].clientX - e.touches[1].clientX,
                e.touches[0].clientY - e.touches[1].clientY,
            );
            const midX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
            const midY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
            // delta positif = doigts se rapprochent = zoom in
            applyZoom(midX, midY, (pinchDist - d) * 0.04);
            pinchDist = d;
        };
        const onTouchEnd = () => {
            pinchDist = 0;
            markInteractionHot();
        };

        el.addEventListener('wheel', onWheel, { passive: false });
        el.addEventListener('touchstart', onTouchStart, { passive: true });
        el.addEventListener('touchmove', onTouchMove, { passive: true });
        el.addEventListener('touchend', onTouchEnd);

        // ── Rotation galaxie par drag (plein écran, toute direction) ─────────
        let galaxyDragActive = false;
        let galaxyDragLastX  = 0;
        const onGalaxyPointerDown = (e) => {
            if (!isMilkyWayModeRef.current || selectedExternalGalaxyRef.current) return;
            galaxyDragActive = true;
            galaxyDragLastX  = e.clientX;
        };
        const onGalaxyPointerMove = (e) => {
            if (!galaxyDragActive) return;
            const dx = e.clientX - galaxyDragLastX;
            galaxyDragLastX = e.clientX;
            if (dx !== 0) {
                galaxyDisk.rotation.y += dx * 0.005;
                markInteractionHot();
            }
        };
        const onGalaxyPointerUp = () => { galaxyDragActive = false; };
        window.addEventListener('pointerdown',  onGalaxyPointerDown);
        window.addEventListener('pointermove',  onGalaxyPointerMove);
        window.addEventListener('pointerup',    onGalaxyPointerUp);
        window.addEventListener('pointercancel', onGalaxyPointerUp);

        // ── Boucle de rendu ────────────────────────────────────────────────
        const camDir = new THREE.Vector3();
        const moonWorldPos = new THREE.Vector3();
        const focusTargetWorldPos = new THREE.Vector3();
        const transitionCameraPos = new THREE.Vector3();
        const transitionTarget = new THREE.Vector3();
        let lastRenderTime = clockNow() - FRAME_TIME_60FPS;

        const animate = () => {
            const now = clockNow();
            frameRef.current = requestAnimationFrame(animate);
            if (!sceneVisibilityRef.current || pausedRef.current) {
                lastRenderTime = now;
                return;
            }

            const transition = galaxyTransitionRef.current;
            const isMilkyWay = isMilkyWayModeRef.current;
            const isInteractive = pointerRef.current.down || now < interactionBoostUntilRef.current || transition.phase !== 'idle';
            const targetFps = isInteractive
                ? 60
                : (isMilkyWay ? GALAXY_IDLE_FPS : SOLAR_SYSTEM_IDLE_FPS);
            const targetFrameTime = FRAME_TIME_60FPS * (60 / targetFps);
            const elapsed = now - lastRenderTime;
            if (elapsed < targetFrameTime) return;

            const deltaMs = Math.min(elapsed, 100);
            const deltaFrames = deltaMs / FRAME_TIME_60FPS;
            const damp = (base) => 1 - Math.pow(1 - base, deltaFrames);
            lastRenderTime = now;

            const activeSystem = activeStarSystemRef.current;
            solarSystemRoot.visible = !isMilkyWay && activeSystem === 'solar';
            solarHZRingsRef.current.forEach(r => { r.visible = showHZRef.current; });
            galaxyRoot.visible = isMilkyWay;
            Object.entries(extraSystemsRef.current).forEach(([sid, { root }]) => {
                root.visible = !isMilkyWay && activeSystem === sid;
            });

            if (isMilkyWay) {
                if (!selectedExternalGalaxyRef.current) {
                    // Rotation horaire (vue du dessus)
                    galaxyDisk.rotation.y -= GALAXY_ROTATION_SPEED * deltaFrames;
                    if (halo) halo.rotation.y -= GALAXY_HALO_ROTATION_SPEED * deltaFrames;
                } else {
                    galaxyDisk.rotation.y = 0;
                    if (halo) halo.rotation.y = 0;
                }

                // Mode image : float stars + labels
                if (!selectedExternalGalaxyRef.current) {
                    // Float stars
                    const fr = galaxyRootRef.current;
                    if (fr && fr._floatStars) {
                        const fp = fr._floatPos, fph = fr._floatPhase, fa = fr._floatAmp;
                        const posA = fr._floatStars.geometry.attributes.position;
                        for (let i = 0; i < fr._floatCount; i++) {
                            posA.setY(i, fp[i*3+1] + Math.sin(now * 0.00045 + fph[i]) * fa[i]);
                        }
                        posA.needsUpdate = true;
                    }

                }

                // Mise à jour des étoiles du centre vers la caméra
                if (escStars && escPos && escVel) {
                    const posAttr = escStars.geometry.attributes.position;
                    for (let i = 0; i < ESC_COUNT; i++) {
                        escPos[i*3]   += escVel[i*3]   * deltaFrames;
                        escPos[i*3+1] += escVel[i*3+1] * deltaFrames;
                        escPos[i*3+2] += escVel[i*3+2] * deltaFrames;
                        // Réinitialiser quand l'étoile a dépassé la caméra
                        if (escPos[i*3+1] > 215) {
                            const r0    = random() * 18;
                            const a     = random() * Math.PI * 2;
                            escPos[i*3]   = Math.cos(a) * r0;
                            escPos[i*3+1] = 0;
                            escPos[i*3+2] = Math.sin(a) * r0;
                        }
                    }
                    posAttr.needsUpdate = true;
                }

                Object.values(galaxyStarsRef.current).forEach(s => { s.rotation.y += 0.01 * deltaFrames; });
                if (transition.phase === 'galaxy-approach') {
                    const approachStar = transition.targetStarMesh ?? galaxySun;
                    approachStar.updateWorldMatrix(true, false);
                    approachStar.getWorldPosition(transition.sunWorld);
                    transition.progress = Math.min(transition.progress + GALAXY_TO_SOLAR_APPROACH_STEP * deltaFrames, 1);
                    const eased = 1 - Math.pow(1 - transition.progress, 3);
                    transitionTarget.lerpVectors(transition.startTarget, transition.sunWorld, eased);
                    controls.target.copy(transitionTarget);
                    transitionCameraPos.copy(transition.cameraDir).multiplyScalar(
                        THREE.MathUtils.lerp(transition.startDistance, GALAXY_SUN_FOCUS_DISTANCE, eased)
                    );
                    camera.position.copy(controls.target).add(transitionCameraPos);
                    setOverlayOpacity(THREE.MathUtils.smoothstep(transition.progress, GALAXY_TO_SOLAR_FADE_TRIGGER, 1));
                    controls.enabled = false;
                    if (transition.progress >= 1) {
                        transition.phase = 'await-solar-system';
                        focusStarSystemRef.current?.(transition.pendingSystemId ?? 'solar');
                    }
                } else {
                    // En mode image, on gère zoom+spin nous-mêmes ; OrbitControls doit rester désactivé
                    controls.enabled = false;
                    setOverlayOpacity(0);
                }
                controls.update();
                renderer.render(scene, camera);
                return;
            }

            if (transition.phase === 'solar-arrival') {
                controls.enableRotate = true;
                controls.enablePan    = false;
                camera.up.set(0, 1, 0);
                transition.progress = Math.min(transition.progress + SOLAR_SYSTEM_INTRO_STEP * deltaFrames, 1);
                const eased = 1 - Math.pow(1 - transition.progress, 4);
                camera.position.lerpVectors(transition.introStartCamera, transition.introEndCamera, eased);
                controls.target.set(0, 0, 0);
                setOverlayOpacity(1 - THREE.MathUtils.smoothstep(transition.progress, 0.08, 0.9));
                if (transition.progress >= 1) {
                    transition.phase = 'idle';
                    controls.enabled = true;
                    const pendingPlanet = selectedPlanetRef.current;
                    if (pendingPlanet) {
                        const planetEntry = findPlanetEntryByName(planetsRef.current, extraSystemsRef.current, pendingPlanet);
                        const planetSize = getObjectRenderRadius(planetEntry?.mesh);
                        if (Number.isFinite(planetSize) && planetSize > 0) {
                            minCamDistRef.current = getDistanceForScreenFraction(planetSize, camera, 0.5);
                            targetCamDistRef.current = getDistanceForScreenFraction(planetSize, camera, 0.3);
                        } else {
                            minCamDistRef.current = getDistanceForScreenFraction(SUN_RADIUS, camera, 0.5);
                            targetCamDistRef.current = camera.position.distanceTo(controls.target);
                        }
                    } else {
                        minCamDistRef.current = getDistanceForScreenFraction(SUN_RADIUS, camera, 0.5);
                        targetCamDistRef.current = camera.position.distanceTo(controls.target);
                    }
                    setOverlayOpacity(0);
                }
                controls.update();
                renderer.render(scene, camera);
                return;
            }

            // Réactiver la rotation caméra dans le mode solaire
            controls.enableRotate = true;
            controls.enablePan    = false;

            const activeStarMesh = getActiveSystemStar() ?? sunMesh;
            const isShaderStar = !!activeStarMesh.material?.uniforms?.uTime;
            if (isShaderStar) {
                // Étoile exo — mise à jour du temps shader + pulsation légère
                activeStarMesh.material.uniforms.uTime.value = now;
                const _eu = activeStarMesh.material.uniforms;
                const _ec = _eu.uEmissive.value;
                sunLight.color.setRGB(_ec.r * 0.65 + 0.35, _ec.g * 0.65 + 0.35, _ec.b * 0.65 + 0.35);
            } else {
                // Soleil — système existant (boiling CPU + texture)
                updateBoilingMesh(activeStarMesh, now);
                const _ems = activeStarMesh.material.emissive;
                sunLight.color.setRGB(_ems.r * 0.65 + 0.35, _ems.g * 0.65 + 0.35, _ems.b * 0.65 + 0.35);
                activeStarMesh.material.emissiveIntensity = 2.45
                    + Math.sin(now * SUN_PULSE_SPEED * 1.3) * 0.14
                    + Math.sin(now * SUN_PULSE_SPEED * 2.6) * 0.06;
            }
            const sunPulse = 1
                + Math.sin(now * SUN_PULSE_SPEED) * 0.01
                + Math.sin(now * SUN_PULSE_SPEED * 1.91) * 0.005;
            activeStarMesh.scale.setScalar(sunPulse);
            activeStarMesh.rotation.y += 0.0016 * deltaFrames;
            sunLight.intensity = 420
                + Math.sin(now * SUN_PULSE_SPEED * 1.2) * 10
                + Math.sin(now * SUN_PULSE_SPEED * 2.1) * 5;

            const sel = selectedPlanetRef.current;
            const selAsteroid = selectedAsteroidRef.current;

            PLANET_DATA.forEach(cfg => {
                const p = planetsRef.current[cfg.name];
                if (!p) return;

                // Orbite
                p.angle += THREE.MathUtils.degToRad(p.speed) * deltaFrames;
                p.group.position.set(Math.cos(p.angle) * p.r, 0, Math.sin(p.angle) * p.r);
                p.mesh.rotation.y += 0.004 * cfg.rotDir * deltaFrames;

                // Aligne l'extrémité de la traînée sur le centre courant de la planète.
                p.arc.rotation.y = Math.PI - p.angle;

                // Opacité : lors d'un focus, cacher tout sauf la planète sélectionnée
                const isSel = cfg.name === sel;
                const targetMeshOp = sel && !isSel ? 0 : 1.0;
                const targetArcOp  = sel ? (isSel ? 0.4 : 0) : 0.4;
                p.mesh.material.opacity = THREE.MathUtils.lerp(p.mesh.material.opacity, targetMeshOp, damp(0.06));
                p.arc.material.opacity  = THREE.MathUtils.lerp(p.arc.material.opacity,  targetArcOp,  damp(0.06));
                if (p.ring?.material) {
                    const baseOp = p.ring.userData.baseOpacity ?? p.ring.material.opacity;
                    const targetRingOp = sel ? (isSel ? baseOp : 0) : baseOp;
                    p.ring.material.opacity = THREE.MathUtils.lerp(p.ring.material.opacity, targetRingOp, damp(0.06));
                }
            });

            // Animation systèmes extra (Kepler…)
            Object.values(extraSystemsRef.current).forEach(({ starMesh: sm, planets: sysPlanets, hzRings }) => {
                if (sm) {
                    sm.rotation.y += 0.0016 * deltaFrames;
                    if (sm.material?.uniforms?.uTime) sm.material.uniforms.uTime.value = now;
                }

                if (hzRings) hzRings.forEach(r => { r.visible = showHZRef.current; });

                sysPlanets.forEach((p) => {
                    p.angle += THREE.MathUtils.degToRad(p.speed) * deltaFrames;
                    p.group.position.set(Math.cos(p.angle) * p.r, 0, Math.sin(p.angle) * p.r);
                    p.arc.visible = true;
                    p.arc.rotation.y = Math.PI - p.angle;

                    p.mesh.rotation.y += 0.004 * p.rotDir * deltaFrames;
                    if (p.clouds) p.clouds.rotation.y += 0.0028 * deltaFrames;
                    if (p.atmosphere) p.atmosphere.rotation.y += 0.0010 * deltaFrames;

                    const isSel = p.mesh.userData.name === sel;
                    const targetMeshOp = sel ? (isSel ? 1 : 0) : 1.0;
                    const targetArcOp  = sel ? (isSel ? 0.4 : 0) : 0.4;
                    p.mesh.material.opacity = THREE.MathUtils.lerp(p.mesh.material.opacity, targetMeshOp, damp(0.06));
                    p.arc.material.opacity  = THREE.MathUtils.lerp(p.arc.material.opacity,  targetArcOp,  damp(0.06));
                    if (p.clouds) p.clouds.material.opacity = p.mesh.material.opacity * 0.52;
                    if (p.atmosphere) p.atmosphere.material.opacity = p.mesh.material.opacity * 0.09;
                    if (p.ring?.material) {
                        const baseOp = p.ring.userData.baseOpacity ?? p.ring.material.opacity;
                        const targetRingOp = sel ? (isSel ? baseOp : 0) : baseOp;
                        p.ring.material.opacity = THREE.MathUtils.lerp(p.ring.material.opacity, targetRingOp, damp(0.06));
                    }
                });
            });

            asteroidsRef.current.forEach((asteroid) => {
                asteroid.angle += asteroid.speed * deltaFrames;
                asteroid.mesh.position.set(
                    Math.cos(asteroid.angle) * asteroid.r,
                    asteroid.y,
                    Math.sin(asteroid.angle) * asteroid.r
                );

                const isSel = asteroid.mesh.userData.name === selAsteroid;
                const targetOpacity = sel ? 0 : (selAsteroid ? (isSel ? 1 : 0.25) : 0.85);
                asteroid.mesh.material.opacity = THREE.MathUtils.lerp(asteroid.mesh.material.opacity, targetOpacity, damp(0.08));
            });

            // Lunes
            moonsRef.current.forEach(m => {
                m.angle -= THREE.MathUtils.degToRad(m.speed) * deltaFrames;
                m.mesh.position.set(Math.cos(m.angle) * m.radius, 0, Math.sin(m.angle) * m.radius);
                // Même logique pour les lunes : l'extrémité lumineuse doit passer par le centre.
                m.arc.rotation.y = -m.angle;
                m.mesh.rotation.y -= 0.008 * deltaFrames;
            });

            // Suivi cible
            const selMoon = selectedMoonRef.current;
            if (selMoon) {
                const moonEntry = moonsRef.current.find(m => m.mesh.userData.name === selMoon);
                if (moonEntry) {
                    moonEntry.mesh.getWorldPosition(moonWorldPos);
                    followTarget(controls, camera, moonWorldPos);
                }
            } else if (selAsteroid) {
                const asteroidEntry = asteroidsRef.current.find(a => a.mesh.userData.name === selAsteroid);
                if (asteroidEntry) {
                    focusTargetWorldPos.copy(asteroidEntry.mesh.position);
                    followTarget(controls, camera, focusTargetWorldPos);
                }
            } else if (sel) {
                const selectedPlanetEntry = findPlanetEntryByName(planetsRef.current, extraSystemsRef.current, sel);
                if (selectedPlanetEntry) {
                    selectedPlanetEntry.group.getWorldPosition(focusTargetWorldPos);
                    followTarget(controls, camera, focusTargetWorldPos);
                }
            }

            if (!selectedPlanetRef.current && !selectedMoonRef.current && !selectedAsteroidRef.current) {
                let nearestPlanet = null;
                let nearestDistance = Infinity;

                Object.entries(planetsRef.current).forEach(([name, planetEntry]) => {
                    planetEntry.group.getWorldPosition(focusTargetWorldPos);
                    const distanceToSurface = camera.position.distanceTo(focusTargetWorldPos) - planetEntry.mesh.geometry.parameters.radius;
                    if (distanceToSurface < nearestDistance) {
                        nearestDistance = distanceToSurface;
                        nearestPlanet = name;
                    }
                });

                const nextProximityPlanet = nearestDistance <= 10 ? nearestPlanet : null;
                if (proximityPlanetRef.current !== nextProximityPlanet) {
                    proximityPlanetRef.current = nextProximityPlanet;
                    setProximityPlanet(nextProximityPlanet);
                }
            } else if (proximityPlanetRef.current !== null) {
                proximityPlanetRef.current = null;
                setProximityPlanet(null);
            }

            // Zoom programmé — targetCamDistRef est mis à jour par les useEffect de focus
            // ET par applyZoom (zoom manuel), donc les deux coexistent sans conflit.
            camDir.subVectors(camera.position, controls.target);
            const currentDist = camDir.length();
            const minAllowedDist = getActiveTargetMinDistance(
                camera,
                selectedMoonRef.current,
                selectedAsteroidRef.current,
                selectedPlanetRef.current,
                moonsRef.current,
                asteroidsRef.current,
                planetsRef.current,
                extraSystemsRef.current,
            );
            minCamDistRef.current = minAllowedDist;
            const desiredDist = Math.max(targetCamDistRef.current, minAllowedDist);
            // Pour les lunes : correction immédiate (rate=1) car elles bougent vite
            // par rapport à focusDist — un lerp lent créerait un lag de plusieurs unités.
            const camRate = selMoon ? 1.0 : damp(0.06);
            if (currentDist < minAllowedDist - 0.001) {
                camera.position.copy(controls.target.clone().add(camDir.normalize().multiplyScalar(minAllowedDist)));
            } else if (Math.abs(currentDist - desiredDist) > 0.001) {
                const newDist = THREE.MathUtils.lerp(currentDist, desiredDist, camRate);
                camera.position.copy(controls.target.clone().add(camDir.normalize().multiplyScalar(newDist)));
            }
            // Quand aucune cible, synchroniser pour que le prochain focus parte de la bonne distance
            if (!selectedPlanetRef.current && !selectedMoonRef.current && !selectedAsteroidRef.current) {
                minCamDistRef.current = getDistanceForScreenFraction(SUN_RADIUS, camera, 0.5);
                targetCamDistRef.current = currentDist;
            }

            controls.update();
            renderer.render(scene, camera);
            if (isTestMode() && window.__SPACE_TEST__) window.__SPACE_TEST__.ready = true;
        };
        animate();

        return () => {
            cancelAnimationFrame(frameRef.current);
            controls.dispose();
            controls.removeEventListener('start', handleControlsInteraction);
            controls.removeEventListener('change', handleControlsInteraction);
            disposeObject3D(scene);
            scene.clear();
            selectionRingTex.dispose();
            renderer.dispose();
            asteroidsRef.current = [];
            extraSystemsRef.current = {};
            galaxyStarsRef.current = {};
            buildExtraSystemRef.current = null;
            addGalaxyStarMarkerRef.current = null;
            window.removeEventListener('resize', onResize);
            document.removeEventListener('visibilitychange', onVisibilityChange);
            el.removeEventListener('wheel', onWheel);
            el.removeEventListener('touchstart', onTouchStart);
            el.removeEventListener('touchmove', onTouchMove);
            el.removeEventListener('touchend', onTouchEnd);
            window.removeEventListener('pointerdown',  onGalaxyPointerDown);
            window.removeEventListener('pointermove',  onGalaxyPointerMove);
            window.removeEventListener('pointerup',    onGalaxyPointerUp);
            window.removeEventListener('pointercancel', onGalaxyPointerUp);
            if (labelsContainer && el.contains(labelsContainer)) el.removeChild(labelsContainer);
            if (el.contains(renderer.domElement)) el.removeChild(renderer.domElement);
        };
    }, []); // eslint-disable-line react-hooks/exhaustive-deps

    // ── Lunes ─────────────────────────────────────────────────────────────
    useEffect(() => {
        const scene = sceneRef.current;
        if (!scene) return;

        moonsRef.current.forEach(m => {
            const parent = planetsRef.current[m.parentName];
            if (parent) { parent.group.remove(m.orbitGroup); }
            m.mesh.geometry.dispose(); m.mesh.material.dispose();
            m.arc.geometry.dispose(); m.arc.material.dispose();
        });
        moonsRef.current = [];

        const pData = PLANET_DATA.find(c => c.name === moonsHostPlanet);
        const parent = planetsRef.current[moonsHostPlanet];
        const parentBody = planets.find((planet) => planet.id === moonsHostPlanet);
        if (!pData || !parent || !parentBody) return;

        const availableMoons = selectedPlanet === moonsHostPlanet && moons.length
            ? moons
            : getMoonStubsFromPlanet(parentBody);
        if (!availableMoons.length) return;

        const baseMoons = availableMoons.slice(0, nbMoons);
        const visibleMoons = moonsHostPlanet
            ? (selectedMoon && !baseMoons.some(m => m.id === selectedMoon)
                ? [...baseMoons, availableMoons.find(m => m.id === selectedMoon)].filter(Boolean)
                : baseMoons)
            : [];

        if (!visibleMoons.length) return;
        const moonBodies = visibleMoons.map(moon => moonDataCacheRef.current[moon.id]).filter(Boolean);
        const semimajorAxes = moonBodies.map(body => body?.semimajorAxis).filter(value => Number.isFinite(value) && value > 0);
        const orbitPeriods = moonBodies.map(body => body?.sideralOrbit).filter(value => Number.isFinite(value) && value > 0);
        const minMoonAxis = semimajorAxes.length ? Math.min(...semimajorAxes) : null;
        const maxMoonAxis = semimajorAxes.length ? Math.max(...semimajorAxes) : null;
        const minMoonPeriod = orbitPeriods.length ? Math.min(...orbitPeriods) : null;
        const maxMoonPeriod = orbitPeriods.length ? Math.max(...orbitPeriods) : null;

        visibleMoons.forEach((moonData, i) => {
            const moonBody = moonDataCacheRef.current[moonData.id];
            const moonOrbitR = getCompressedMoonRadius(moonBody?.semimajorAxis, minMoonAxis, maxMoonAxis)
                ?? (pData.size * 2.8 + i * pData.size * 1.1);
            const orbitGroup = new THREE.Group();
            orbitGroup.rotation.x = getOrbitalInclination(moonBody, 0);
            parent.group.add(orbitGroup);

            // Arc de lune 180° — dans l'espace local du groupe planète
            const physicalMoonSize = moonBody?.meanRadius && parentBody?.meanRadius
                ? pData.size * (moonBody.meanRadius / parentBody.meanRadius)
                : Math.max(pData.size * 0.05, 0.025);
            const isSelected = moonData.id === selectedMoon;
            const moonSize = isSelected
                ? Math.max(physicalMoonSize, SELECTED_MOON_VISIBLE_MIN)
                : THREE.MathUtils.clamp(
                    physicalMoonSize * MOON_VISIBLE_SIZE_FACTOR,
                    MOON_VISIBLE_SIZE_MIN,
                    pData.size * MOON_VISIBLE_SIZE_MAX_FACTOR
                );
            const arc = makeTrailArc(moonOrbitR, 0xd0d0d0, 0.3, true);
            orbitGroup.add(arc);
            const { color: moonColor, emissive: moonEmissive } = getMoonColor(moonBody);
            const mesh = makeMoonMesh(moonData.id, moonBody, moonSize, moonColor, moonEmissive, 24);
            mesh.userData = {
                ...mesh.userData,
                type: 'moon',
                name: moonData.id,
                parentName: moonsHostPlanet,
            };

            // Texture depuis le cache si déjà chargée, sinon tentative de chargement
            // (échec silencieux → couleur API conservée)
            const cachedTex = moonTexCacheRef.current[moonData.id];
            if (cachedTex) {
                mesh.material.map = cachedTex;
                mesh.material.color.set(0xffffff);
                mesh.material.emissive.set(0x000000);
                mesh.material.emissiveIntensity = 0;
                mesh.material.needsUpdate = true;
            } else {
                new THREE.TextureLoader().load(
                    `${MOON_TEXTURE_BASE}/${moonData.id}.jpg`,
                    (tex) => {
                        tex.colorSpace = THREE.SRGBColorSpace;
                        moonTexCacheRef.current[moonData.id] = tex;
                        mesh.material.map = tex;
                        mesh.material.color.set(0xffffff);
                        mesh.material.emissive.set(0x000000);
                        mesh.material.emissiveIntensity = 0;
                        mesh.material.needsUpdate = true;
                    },
                    undefined,
                    () => { /* pas de texture → couleur dérivée de l'API */ }
                );
            }
            orbitGroup.add(mesh);

            const initAngle = random() * Math.PI * 2;
            mesh.position.set(Math.cos(initAngle) * moonOrbitR, 0, Math.sin(initAngle) * moonOrbitR);
            moonsRef.current.push({
                orbitGroup,
                mesh, arc,
                angle: initAngle,
                speed: getCompressedMoonSpeed(moonBody?.sideralOrbit, minMoonPeriod, maxMoonPeriod)
                    ?? Math.max(0.04, 0.18 / (i + 1)),
                radius: moonOrbitR,
                parentName: moonsHostPlanet,
            });
        });

        if (selectedMoon) {
            // Forcer la mise à jour des matrices monde avant de lire getWorldPosition
            parent.group.updateWorldMatrix(true, true);
            focusCameraOnMoon(selectedMoon);
        }
    }, [focusOnPlanet, moonsHostPlanet, selectedMoon, moons, nbMoons, moonDataVersion, focusCameraOnMoon, planets]);

    useEffect(() => {
        let cancelled = false;
        const hostBody = planets.find((planet) => planet.id === moonsHostPlanet);
        const sourceMoons = selectedPlanet === moonsHostPlanet && moons.length
            ? moons
            : getMoonStubsFromPlanet(hostBody);
        const moonIds = sourceMoons.map(moon => moon.id).filter(Boolean);
        const missingIds = moonIds.filter(id => !moonDataCacheRef.current[id]);

        if (!moonsHostPlanet || !missingIds.length) return undefined;

        Promise.all(
            missingIds.map(async (id) => {
                try {
                    const body = await fetchBody(id);
                    return [id, body];
                } catch {
                    return [id, null];
                }
            })
        ).then((entries) => {
            if (cancelled) return;
            let didUpdate = false;
            entries.forEach(([id, body]) => {
                moonDataCacheRef.current[id] = body;
                didUpdate = true;
            });
            if (didUpdate) setMoonDataVersion(version => version + 1);
        });

        return () => {
            cancelled = true;
        };
    }, [moonsHostPlanet, moons]);

    // ── Raycasting ────────────────────────────────────────────────────────
    const handlePointerDown = useCallback((e) => {
        pointerRef.current = { down: true, moved: false };
        if (isMilkyWayMode) galaxySpinRef.current.lastX = e.clientX;
        hideSunTooltip();
        hideHoverRing();
        if (mountRef.current) mountRef.current.style.cursor = 'grabbing';
    }, [hideHoverRing, hideSunTooltip, isMilkyWayMode]);

    const handlePointerMove = useCallback((e) => {
        if (pointerRef.current.down) {
            pointerRef.current.moved = true;
            // Drag-to-spin en mode galaxie image : sens horaire uniquement
            if (isMilkyWayMode) {
                const spin = galaxySpinRef.current;
                if (spin.lastX !== null) {
                    const dx = e.clientX - spin.lastX;
                    // drag gauche (dx < 0) = sens horaire → on ajoute du momentum positif
                    // drag droit (dx > 0) = sens anti-horaire → on ignore (momentum ≥ 0)
                    const delta = -dx * 0.00018;
                    spin.momentum = Math.max(0, spin.momentum + delta);
                }
                spin.lastX = e.clientX;
            }
            return;
        }
        if (galaxyTransitionRef.current.phase !== 'idle') {
            hideSunTooltip();
            hideHoverRing();
            return;
        }

        const rect = mountRef.current?.getBoundingClientRect();
        if (!rect) return;
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;

        if (isMilkyWayMode) {
            // Vue galaxie : tooltip sur toutes les étoiles cliquables
            hideHoverRing();
            const stars = Object.values(galaxyStarsRef.current);
            const hit = stars.length ? getPointerHit(e.clientX, e.clientY, stars) : null;
            if (hit?.object.userData.type === 'galaxy-star') {
                if (tooltipTextRef.current) tooltipTextRef.current.textContent = hit.object.userData.label ?? '';
                showSunTooltip(x, y);
            } else {
                hideSunTooltip();
            }
        } else {
            const hit = getPointerHit(e.clientX, e.clientY, getActiveSystemInteractiveObjects());
            if (hit) {
                const label = hit.object.userData.label
                    ?? planets.find(p => p.id === hit.object.userData.name)?.englishName
                    ?? hit.object.userData.name ?? '';
                if (tooltipTextRef.current) tooltipTextRef.current.textContent = label;
                showSunTooltip(x, y);
                const hitName = hit.object.userData.name;
                let newRing = null;
                if (hit.object.userData.type === 'planet') {
                    newRing = findPlanetHoverRing(hitName);
                }
                showHoverRing(newRing);
            } else {
                hideSunTooltip();
                hideHoverRing();
            }
        }
    }, [findPlanetHoverRing, galaxySpinRef, getActiveSystemInteractiveObjects, getPointerHit, hideHoverRing, hideSunTooltip, isMilkyWayMode, planets, showHoverRing, showSunTooltip]);

    const handlePointerUp = useCallback((e) => {
        const { down, moved } = pointerRef.current;
        pointerRef.current = { down: false, moved: false };
        galaxySpinRef.current.lastX = null;
        if (mountRef.current) mountRef.current.style.cursor = 'grab';
        if (!down || moved) return;

        if (galaxyTransitionRef.current.phase !== 'idle') return;

        const meshes = [
            ...Object.values(galaxyStarsRef.current),
            ...getActiveSystemInteractiveObjects(),
        ];
        const hit = getPointerHit(e.clientX, e.clientY, meshes);
        if (!hit) return;

        const { type, name, systemId, parentName } = hit.object.userData;
        if (type === 'galaxy-star') { startGalaxySunTransition(systemId); }
        else if (type === 'star') { focusStarSystem(systemId); }
        else if (type === 'planet') { focusPlanet(name, systemId); }
        else if (type === 'asteroid') { focusAsteroid(name); }
        else if (type === 'moon') { focusMoon(name, parentName); }
    }, [focusAsteroid, focusMoon, focusPlanet, focusStarSystem, getActiveSystemInteractiveObjects, getPointerHit, startGalaxySunTransition]);

    const handlePointerLeave = useCallback(() => {
        pointerRef.current = { down: false, moved: false };
        galaxySpinRef.current.lastX = null;
        hideSunTooltip();
        hideHoverRing();
        if (mountRef.current) mountRef.current.style.cursor = 'grab';
    }, [hideHoverRing, hideSunTooltip]);

    return (
        <div style={{ position: 'absolute', inset: 0, background: '#000' }}>
            <div
                ref={mountRef}
                style={{ position: 'absolute', inset: 0, cursor: 'grab' }}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerLeave={handlePointerLeave}
            />
            <div
                ref={overlayRef}
                style={{
                    position: 'absolute',
                    inset: 0,
                    opacity: 0,
                    pointerEvents: 'none',
                    background: 'radial-gradient(circle at center, rgba(0,0,0,0.02) 0%, rgba(0,0,0,0.22) 38%, rgba(0,0,0,0.96) 100%)',
                }}
            />
            <div
                ref={sunTooltipRef}
                style={{
                    position: 'absolute',
                    left: 0,
                    top: 0,
                    opacity: 0,
                    pointerEvents: 'none',
                    transform: 'translate(-50%, calc(-100% - 14px))',
                    padding: '6px 10px',
                    borderRadius: 999,
                    background: 'rgba(6, 10, 16, 0.88)',
                    border: '1px solid rgba(255, 243, 183, 0.28)',
                    color: '#fff3bf',
                    fontSize: '12px',
                    letterSpacing: '0.04em',
                    textTransform: 'uppercase',
                    backdropFilter: 'blur(6px)',
                    WebkitBackdropFilter: 'blur(6px)',
                }}
            >
                <span ref={tooltipTextRef} />
            </div>
        </div>
    );
}
