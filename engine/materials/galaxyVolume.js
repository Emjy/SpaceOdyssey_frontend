import * as THREE from 'three';
import { SUN_MODEL, BAR_ANGLE, MODEL_UNIT_LY, SUN_TO_CENTER_LY } from '../geometry/milkyWayModel';

const STEPS = { desktop: { fine: 30, coarse: 12 }, mobile: { fine: 18, coarse: 7 } };
const glsl = (v) => v.toFixed(6);

const vertexShader = /* glsl */ `
uniform mat4 uProjectionInverse;
uniform mat4 uCameraWorld;
varying vec3 vRay;
void main() {
    vec4 view = uProjectionInverse * vec4(position.xy, 1.0, 1.0);
    vRay = mat3(uCameraWorld) * (view.xyz / view.w);
    gl_Position = vec4(position.xy, 1.0, 1.0);
}`;

/**
 * Lancer de rayons dans le repère du modèle (1 = 100 al, centre galactique à l'origine, y = hauteur).
 * Trois tronçons d'avant en arrière : au-dessus de la tranche mince (bulbe, barre, disque épais : analytiques),
 * la tranche mince (textures de lumière et de poussière, à pas fins), puis l'autre côté.
 */
const fragmentShader = /* glsl */ `
uniform sampler2D uGlow;
uniform sampler2D uDust;
uniform vec3 uCameraPosition;
uniform float uOpacity;
uniform float uTextureSize;
uniform float uPixel; // angle d'un pixel (tangente)
varying vec3 vRay;

const float EXTENT = 560.0;      // demi-côté des textures
const float BOX_HEIGHT = 70.0;   // demi-hauteur du volume (7 000 al)
const float SLAB = 14.0;         // demi-épaisseur de la tranche mince
const float THIN = 2.4;          // échelle de hauteur des étoiles du disque mince (240 al)
const float DUST_H = 1.0;        // échelle de hauteur de la poussière (100 al)
const float DUST_DEPTH = 3.2;    // épaisseur optique d'un sillon vu de dessus
const float EXPOSURE = 1.9;
const vec2 SUN_U = vec2(${glsl(Math.cos(SUN_MODEL.theta))}, ${glsl(Math.sin(SUN_MODEL.theta))});
const vec2 BAR = vec2(${glsl(Math.cos(BAR_ANGLE))}, ${glsl(Math.sin(BAR_ANGLE))});
const vec3 OLD = vec3(1.0, 0.86, 0.55);       // barre et bulbe : crème
const vec3 HAZE = vec3(0.66, 0.7, 1.0);        // halo et disque épais : bleu-lavande

/** Scène (al, origine au Soleil) → modèle : même correspondance que sceneToModel. */
vec3 toModel(vec3 p, float origin) {
    float along = origin - p.x / ${glsl(MODEL_UNIT_LY)};
    float perp = p.z / ${glsl(MODEL_UNIT_LY)};
    return vec3(along * SUN_U.x - perp * SUN_U.y, p.y / ${glsl(MODEL_UNIT_LY)}, along * SUN_U.y + perp * SUN_U.x);
}

/** Bulbe, barre et disque épais : lumière par unité de longueur. */
vec3 smoothLight(vec3 p) {
    float r = length(p.xz);
    vec2 b = vec2(dot(p.xz, BAR), dot(p.xz, vec2(-BAR.y, BAR.x)));
    // profils exponentiels : le bulbe se fond dans le disque sans bord net
    // barre longue (11 000 × 3 600 al) : corps crème bien dessiné, bord fondu
    float q = b.x * b.x / 12100.0 + b.y * b.y / 1296.0 + p.y * p.y / 196.0;
    float bar = 0.085 * exp(-1.5 * pow(q, 0.7));
    float core = 0.012 * exp(-(r * r + p.y * p.y * 1.9) / 700.0);
    float R = sqrt(r * r + p.y * p.y * 3.2);
    float halo = 0.008 * exp(-R / 30.0) + 0.0016 * exp(-R / 95.0);
    float fade = r > 430.0 ? exp(-pow((r - 430.0) / 70.0, 2.0)) : 1.0;
    float thick = 0.006 * exp(-r / 175.0) * fade * exp(-abs(p.y) / 9.0);
    float top = 1.0 - smoothstep(0.45 * BOX_HEIGHT, BOX_HEIGHT, abs(p.y)); // s'éteint avant le bord du volume
    return (OLD * (bar + core + 0.35 * halo) + HAZE * (0.65 * halo + thick)) * top;
}

vec2 boxHit(vec3 ro, vec3 inv, vec3 size) {
    vec3 a = (-size - ro) * inv, b = (size - ro) * inv;
    vec3 lo = min(a, b), hi = max(a, b);
    return vec2(max(max(lo.x, lo.y), lo.z), min(min(hi.x, hi.y), hi.z));
}

float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}
float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
/** Grain fin des nuages d'étoiles, plus fin que les textures : chaque octave s'efface quand elle passe sous le pixel. */
float grain(vec2 p, float footprint) {
    float g = 1.0;
    float scale = 6.0;
    for (int i = 0; i < 3; i++) {
        float w = 1.0 - smoothstep(0.05 * scale, 0.16 * scale, footprint); // visible à partir de ~6 px par motif
        g += 0.36 * w * (vnoise(p / scale + float(i) * 17.3) - 0.5);
        scale *= 0.32;
    }
    return g;
}

void march(vec3 ro, vec3 rd, float t0, float t1, int steps, bool thin, float jitter, float detail, inout vec3 light, inout vec3 through) {
    if (t1 - t0 < 1e-3) return;
    float dt = (t1 - t0) / float(steps);
    float lod = max(0.0, log2(dt * length(rd.xz) * uTextureSize / (2.0 * EXTENT)) - 0.7);
    for (int i = 0; i < steps; i++) {
        vec3 p = ro + rd * (t0 + (float(i) + jitter) * dt);
        vec3 emit = smoothLight(p);
        vec3 tau = vec3(0.0);
        if (thin) {
            vec2 uv = vec2(p.x / EXTENT + 1.0, 1.0 - p.z / EXTENT) * 0.5;
            float h = abs(p.y);
            emit += textureLod(uGlow, uv, lod).rgb * detail * exp(-h / THIN) / (2.0 * THIN);
            // voile diffus en plus des filaments : invisible de dessus, il fait la bande sombre vue par la tranche
            float veil = 0.14 * (1.0 - smoothstep(380.0, 500.0, length(p.xz)));
            float dust = (textureLod(uDust, uv, lod).r * DUST_DEPTH + veil) * exp(-h / DUST_H) / (2.0 * DUST_H);
            tau = dust * dt * vec3(0.5, 1.0, 1.5); // le bleu est plus absorbé : filaments bruns
        }
        light += through * emit * dt * exp(-0.5 * tau);
        through *= exp(-tau);
    }
}

void main() {
    vec3 ro = toModel(uCameraPosition, ${glsl(SUN_TO_CENTER_LY / MODEL_UNIT_LY)});
    vec3 rd = normalize(toModel(vRay, 0.0));
    vec3 inv = 1.0 / (rd + vec3(equal(rd, vec3(0.0))) * 1e-6);
    vec2 box = boxHit(ro, inv, vec3(EXTENT, BOX_HEIGHT, EXTENT));
    float t0 = max(box.x, 0.0), t1 = box.y;
    if (t1 <= t0) discard;
    float ya = (-SLAB - ro.y) * inv.y, yb = (SLAB - ro.y) * inv.y;
    float s0 = clamp(min(ya, yb), t0, t1), s1 = clamp(max(ya, yb), t0, t1);

    float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    vec3 light = vec3(0.0), through = vec3(1.0);
    float tPlane = clamp(-ro.y * inv.y, s0, s1); // là où le rayon traverse le plan galactique
    float detail = grain((ro + rd * tPlane).xz, tPlane * uPixel);
    march(ro, rd, t0, s0, COARSE_STEPS, false, jitter, 1.0, light, through);
    march(ro, rd, s0, s1, FINE_STEPS, true, jitter, detail, light, through);
    march(ro, rd, s1, t1, COARSE_STEPS, false, jitter, 1.0, light, through);

    // hautes lumières : la teinte est en partie conservée, le cœur reste doré au lieu de virer au blanc pur
    vec3 c = light * EXPOSURE;
    float peak = max(c.r, max(c.g, c.b));
    vec3 color = 0.94 * mix(c * (1.0 - exp(-peak)) / max(peak, 1e-4), 1.0 - exp(-c), 0.45);
    float alpha = 1.0 - dot(through, vec3(1.0 / 3.0));
    gl_FragColor = vec4(color, alpha) * uOpacity; // prémultiplié : la poussière cache aussi le fond
}`;

/**
 * Voie lactée en volume : un triangle plein écran, la lumière et la poussière sont intégrées le long
 * de chaque rayon. Donne l'épaisseur du disque, le bulbe et la bande sombre vus par la tranche.
 * `material.opacity` règle le fondu.
 */
export function makeGalaxyVolume({ profile = 'desktop' } = {}) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    const steps = STEPS[profile] ?? STEPS.desktop;
    const material = new THREE.ShaderMaterial({
        vertexShader,
        fragmentShader,
        defines: { FINE_STEPS: steps.fine, COARSE_STEPS: steps.coarse },
        uniforms: {
            uGlow: { value: null },
            uDust: { value: null },
            uProjectionInverse: { value: new THREE.Matrix4() },
            uCameraWorld: { value: new THREE.Matrix4() },
            uCameraPosition: { value: new THREE.Vector3() },
            uOpacity: { value: 1 },
            uTextureSize: { value: 2048 },
            uPixel: { value: 0.001 },
        },
        transparent: true,
        depthTest: false,
        depthWrite: false,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    const size = new THREE.Vector2();
    mesh.onBeforeRender = (renderer, scene, camera) => {
        const u = material.uniforms;
        u.uPixel.value = 2 / (camera.projectionMatrix.elements[5] * Math.max(1, renderer.getDrawingBufferSize(size).y));
        u.uProjectionInverse.value.copy(camera.projectionMatrixInverse);
        u.uCameraWorld.value.copy(camera.matrixWorld);
        u.uCameraPosition.value.setFromMatrixPosition(camera.matrixWorld);
        u.uOpacity.value = material.opacity;
    };
    return mesh;
}
