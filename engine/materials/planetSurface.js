import * as THREE from 'three';

export const HD_MIN_TEXTURE_SIZE = 4096;

/** Chargeur par défaut : texture couleur en sRGB, cartes techniques (normale, spéculaire) en linéaire. */
export function defaultLoadTexture(url, onLoad, onError, { color = true } = {}) {
    new THREE.TextureLoader().load(
        url,
        (tex) => {
            if (color) tex.colorSpace = THREE.SRGBColorSpace;
            onLoad(tex);
        },
        undefined,
        (err) => onError?.(err)
    );
}

/** Relief tiré de la carte de couleur elle-même (pas de fichier supplémentaire). */
export function applyBump(material, tex, scale) {
    if (!(scale > 0)) return;
    material.bumpMap = tex;
    material.bumpScale = scale;
    material.needsUpdate = true;
}

/** Couche de nuages : sphère légèrement plus grande, opacité donnée par la carte (alphaMap). */
export function makeCloudLayer(radius, texture) {
    const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(radius * 1.008, 64, 64),
        new THREE.MeshPhongMaterial({
            color: 0xffffff,
            alphaMap: texture,
            transparent: true,
            opacity: 0.9,
            depthWrite: false,
            shininess: 0,
        })
    );
    mesh.userData = { baseOpacity: 0.9 };
    mesh.raycast = () => {};
    return mesh;
}
