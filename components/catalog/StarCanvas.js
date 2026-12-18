'use client';

import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { now as clockNow } from '../../lib/testMode';
import { makeStarShaderMaterial } from '../../engine/materials/starShader';

export default function StarCanvas({ sys, size = 320 }) {
    const canvasRef  = useRef(null);
    const rendererRef = useRef(null);

    // Init : uniquement quand l'étoile change (pas quand size change)
    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;

        const color    = sys.starColor    ?? '#ffe880';
        const emissive = sys.starEmissive ?? (sys.isSolar ? '#ffaa22' : color);
        const activity = sys.starActivity ?? (sys.isSolar ? 0.12 : 0.2);
        const radius   = 1.0;

        const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        renderer.setSize(size, size, true);
        rendererRef.current = renderer;

        const scene  = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
        camera.position.set(0, 0, 3.2);

        const mat  = makeStarShaderMaterial(color, emissive, activity, radius, { catalog: true });
        const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 64, 64), mat);
        scene.add(mesh);
        scene.add(new THREE.AmbientLight(0xffffff, 0.1));

        let rafId;
        const t0 = clockNow();
        function animate() {
            rafId = requestAnimationFrame(animate);
            mat.uniforms.uTime.value = clockNow() - t0;
            renderer.render(scene, camera);
        }
        animate();

        return () => {
            cancelAnimationFrame(rafId);
            mat.dispose();
            mesh.geometry.dispose();
            renderer.dispose();
            rendererRef.current = null;
        };
    }, [sys.id]); // eslint-disable-line react-hooks/exhaustive-deps

    // Resize : sans recréer le renderer
    useEffect(() => {
        const renderer = rendererRef.current;
        if (!renderer) return;
        renderer.setSize(size, size, true);
    }, [size]);

    return (
        <canvas
            ref={canvasRef}
            style={{
                width: size,
                height: size,
                display: 'block',
            }}
        />
    );
}
