import * as THREE from 'three';

// Arc de traîne 180° avec dégradé.
// reversed=false : φ=0 sombre (queue), φ=π lumineux (tête à la planète) — arc.rotation.y = Math.PI - angle
// reversed=true  : φ=0 lumineux (tête à la lune),  φ=π sombre (queue)   — arc.rotation.y = -angle
export function makeTrailArc(radius, color = 0xffffff, opacity = 0.4, reversed = false) {
    const N = 128;
    const pts = new THREE.EllipseCurve(0, 0, radius, radius, 0, Math.PI, false, 0)
        .getPoints(N)
        .map(p => new THREE.Vector3(p.x, 0, p.y));
    const geo = new THREE.BufferGeometry().setFromPoints(pts);

    const c = new THREE.Color(color);
    const colorArr = new Float32Array((N + 1) * 3);
    for (let i = 0; i <= N; i++) {
        const t = reversed ? 1 - i / N : i / N;
        colorArr[i * 3]     = c.r * t;
        colorArr[i * 3 + 1] = c.g * t;
        colorArr[i * 3 + 2] = c.b * t;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colorArr, 3));

    const mat = new THREE.LineBasicMaterial({
        vertexColors: true,
        opacity,
        transparent: true,
        depthWrite: false,
        linewidth: 2,
    });
    return new THREE.Line(geo, mat);
}

export function makeSphere(radius, color, emissive, segments = radius >= 3 ? 64 : radius >= 0.6 ? 48 : radius >= 0.18 ? 32 : 24) {
    const geo = new THREE.SphereGeometry(radius, segments, segments);
    const mat = new THREE.MeshPhongMaterial({
        color:             new THREE.Color(color),
        emissive:          new THREE.Color(emissive),
        emissiveIntensity: 2.5,
        specular:          new THREE.Color(0x2a2a3e),
        shininess:         18,
        transparent:       true,
        opacity:           1.0,
    });
    return new THREE.Mesh(geo, mat);
}

// Cercle pointillé dans le plan XZ (limites de la zone habitable).
export function makeDashedCircle(radius, color, opacity) {
    const pts = Array.from({ length: 129 }, (_, i) => {
        const a = (i / 128) * Math.PI * 2;
        return new THREE.Vector3(Math.cos(a) * radius, 0, Math.sin(a) * radius);
    });
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const mat = new THREE.LineDashedMaterial({ color, dashSize: 1.2, gapSize: 0.8, transparent: true, opacity, depthWrite: false });
    const line = new THREE.Line(geo, mat);
    line.computeLineDistances();
    return line;
}
