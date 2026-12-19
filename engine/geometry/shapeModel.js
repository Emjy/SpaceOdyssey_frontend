import * as THREE from 'three';

// Format binaire des modèles de forme (scripts/data/build-shapes.py) :
//   Uint32[2]  nombre de sommets n, nombre d'indices m
//   Float32[3n] positions (km, repère Three : y vers le pôle nord du corps)
//   Float32[2n] UV planétocentriques (longitude, latitude)
//   Uint16[m] si n < 65536, sinon Uint32[m]

const indexType = (n) => (n < 65536 ? Uint16Array : Uint32Array);

/** Encode un modèle (utilisé par les tests ; le script Python écrit le même format). */
export function encodeShapeModel({ positions, uvs, indices }) {
    const n = positions.length / 3;
    const Index = indexType(n);
    const bytes = 8 + positions.length * 4 + uvs.length * 4 + indices.length * Index.BYTES_PER_ELEMENT;
    const buffer = new ArrayBuffer(bytes);
    new Uint32Array(buffer, 0, 2).set([n, indices.length]);
    new Float32Array(buffer, 8, positions.length).set(positions);
    new Float32Array(buffer, 8 + positions.length * 4, uvs.length).set(uvs);
    new Index(buffer, 8 + (positions.length + uvs.length) * 4, indices.length).set(indices);
    return buffer;
}

/** Géométrie indexée, normales calculées ; userData.meanRadius = distance moyenne des sommets au centre. */
export function parseShapeModel(buffer) {
    const [n, m] = new Uint32Array(buffer, 0, 2);
    const positions = new Float32Array(buffer, 8, n * 3);
    const uvs = new Float32Array(buffer, 8 + n * 12, n * 2);
    const Index = indexType(n);
    const indices = new Index(buffer, 8 + n * 20, m);

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(new THREE.BufferAttribute(indices, 1));
    geo.computeVertexNormals();
    geo.computeBoundingSphere();

    let sum = 0;
    for (let i = 0; i < n; i++) sum += Math.hypot(positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]);
    geo.userData.meanRadius = n ? sum / n : 1;
    return geo;
}

/** Chargeur par défaut : fetch du fichier binaire depuis public/. */
export function defaultLoadShape(url, onLoad, onError) {
    if (typeof fetch !== 'function') { onError?.(new Error('fetch indisponible')); return; }
    fetch(url)
        .then((res) => {
            if (!res.ok) throw new Error(`${url} : ${res.status}`);
            return res.arrayBuffer();
        })
        .then((buffer) => onLoad(parseShapeModel(buffer)))
        .catch((err) => onError?.(err));
}
