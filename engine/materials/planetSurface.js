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
    mesh.renderOrder = 1; // après la surface (même centre : le tri par distance ne suffit pas)
    mesh.raycast = () => {};
    return mesh;
}

const HALO_VERTEX = /* glsl */`
varying vec3 vNormalW;
varying vec3 vPosW;
void main() {
    vNormalW = normalize(mat3(modelMatrix) * normal);
    vec4 world = modelMatrix * vec4(position, 1.0);
    vPosW = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
}`;

const HALO_FRAGMENT = /* glsl */`
uniform vec3 uColor;
uniform float uIntensity;
uniform float uOpacity;
uniform vec3 uSunPosition;
varying vec3 vNormalW;
varying vec3 vPosW;
void main() {
    vec3 n = normalize(vNormalW);
    vec3 v = normalize(cameraPosition - vPosW);
    vec3 l = normalize(uSunPosition - vPosW);
    float rim = pow(1.0 - max(dot(n, v), 0.0), 3.0);
    float day = smoothstep(-0.3, 0.4, dot(n, l));
    gl_FragColor = vec4(uColor * rim * day * uIntensity * uOpacity, 1.0);
}`;

/** Halo au limbe (Fresnel), éteint côté nuit ; additif, non cliquable. */
export function makeAtmosphereHalo(radius, { color, intensity }) {
    const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(radius * 1.025, 48, 48),
        new THREE.ShaderMaterial({
            uniforms: {
                uColor: { value: new THREE.Color(color) },
                uIntensity: { value: intensity },
                uOpacity: { value: 1 },
                uSunPosition: { value: new THREE.Vector3() },
            },
            vertexShader: HALO_VERTEX,
            fragmentShader: HALO_FRAGMENT,
            blending: THREE.AdditiveBlending,
            transparent: true,
            depthWrite: false,
        })
    );
    mesh.renderOrder = 2; // après la surface et les nuages
    mesh.raycast = () => {};
    return mesh;
}

export function updateHalo(mesh, sunWorldPosition) {
    mesh.material.uniforms.uSunPosition.value.copy(sunWorldPosition);
}
