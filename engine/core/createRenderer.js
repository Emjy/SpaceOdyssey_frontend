import * as THREE from 'three';

/**
 * Crée le WebGLRenderer dans `container` et renvoie de quoi le redimensionner et le libérer.
 * Un conteneur masqué (taille nulle) est traité comme 1×1 pour éviter un aspect infini.
 */
export function createRenderer(container) {
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setClearColor(0x000000);
    container.appendChild(renderer.domElement);

    let size = '';
    const resize = () => {
        const width = Math.max(1, container.clientWidth);
        const height = Math.max(1, container.clientHeight);
        // même taille : ne pas revider le canvas (éclair noir)
        if (size !== `${width}x${height}`) {
            size = `${width}x${height}`;
            renderer.setSize(width, height);
        }
        return { width, height };
    };
    resize();

    const dispose = () => {
        renderer.dispose();
        renderer.forceContextLoss?.(); // rend le contexte WebGL tout de suite (les navigateurs en limitent le nombre)
        if (container.contains(renderer.domElement)) container.removeChild(renderer.domElement);
    };

    return { renderer, resize, dispose };
}
