#!/usr/bin/env python3
"""Prépare les modèles de forme de Phobos et Deimos (public/models/*.bin) et leurs textures.

Usage : PYTHONPATH=<dossier avec fast_simplification> python3 scripts/data/build-shapes.py <cache> <dossier NASA-3D-Resources>

Sources :
  - Formes : NASA NAIF, noyaux DSK de Mars Express (données publiques)
      PHOBOS_K137_DLR_V01.OBJ (DLR, imagerie HRSC de Mars Express)
      DEIMOS_K005_THO_V02.OBJ (P. Thomas, imagerie Viking)
  - Textures : NASA 3D Resources, « Images and Textures/Mars - Phobos » et « Mars - Deimos ».
Format .bin : voir engine/geometry/shapeModel.js.
"""
import math
import os
import struct
import sys
import urllib.request

import numpy as np
from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
NAIF = 'https://naif.jpl.nasa.gov/pub/naif/MEX/kernels/dsk/'
BODIES = {
    'phobos': ('PHOBOS_K137_DLR_V01.OBJ', 12000, 'Mars - Phobos'),
    'deimos': ('DEIMOS_K005_THO_V02.OBJ', None, 'Mars - Deimos'),
}


def read_obj(path):
    verts, faces = [], []
    with open(path) as f:
        for line in f:
            parts = line.split()
            if not parts:
                continue
            if parts[0] == 'v':
                verts.append([float(x) for x in parts[1:4]])
            elif parts[0] == 'f':
                faces.append([int(x.split('/')[0]) - 1 for x in parts[1:4]])
    return np.array(verts, dtype=np.float64), np.array(faces, dtype=np.int64)


def simplify(verts, faces, target):
    if not target or len(faces) <= target:
        return verts, faces
    import fast_simplification
    v, f = fast_simplification.simplify(verts.astype(np.float32), faces.astype(np.int32), 1 - target / len(faces))
    return v.astype(np.float64), f.astype(np.int64)


def with_uvs(verts, faces):
    """UV planétocentriques ; les triangles à cheval sur la couture (±180°) reçoivent des sommets dupliqués."""
    lon = np.arctan2(verts[:, 1], verts[:, 0])
    lat = np.arcsin(np.clip(verts[:, 2] / np.linalg.norm(verts, axis=1), -1, 1))
    u = lon / (2 * math.pi) + 0.5
    v = lat / math.pi + 0.5
    out_v, out_u, out_t = list(verts), list(u), list(v)
    out_f = []
    for tri in faces:
        us = u[tri]
        if us.max() - us.min() > 0.5:  # traverse la couture : ramener les petits u de l'autre côté
            new = []
            for idx in tri:
                if u[idx] < 0.5:
                    out_v.append(verts[idx]); out_u.append(u[idx] + 1.0); out_t.append(v[idx])
                    new.append(len(out_v) - 1)
                else:
                    new.append(idx)
            out_f.append(new)
        else:
            out_f.append(list(tri))
    return np.array(out_v), np.array(out_u), np.array(out_t), np.array(out_f)


def write_bin(path, verts, u, v, faces):
    # Repère du corps (z = pôle nord) → repère Three (y vers le haut) : (x, y, z) → (x, z, -y)
    three = np.stack([verts[:, 0], verts[:, 2], -verts[:, 1]], axis=1).astype('<f4')
    uvs = np.stack([u, v], axis=1).astype('<f4')
    n = len(three)
    idx = faces.reshape(-1).astype('<u2' if n < 65536 else '<u4')
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'wb') as f:
        f.write(struct.pack('<II', n, len(idx)))
        f.write(three.tobytes()); f.write(uvs.tobytes()); f.write(idx.tobytes())


def main():
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    cache, nasa3d = sys.argv[1], sys.argv[2]
    os.makedirs(cache, exist_ok=True)
    for name, (obj, target, tex_dir) in BODIES.items():
        src = os.path.join(cache, obj)
        if not os.path.exists(src):
            urllib.request.urlretrieve(NAIF + obj, src)
        verts, faces = simplify(*read_obj(src), target)
        verts, u, v, faces = with_uvs(verts, faces)
        out = os.path.join(ROOT, 'public', 'models', f'{name}.bin')
        write_bin(out, verts, u, v, faces)
        tex = os.path.join(nasa3d, 'Images and Textures', tex_dir, f'{tex_dir}.jpg')
        Image.open(tex).convert('RGB').save(os.path.join(ROOT, 'public', 'textures', 'moons', f'{name}.jpg'),
                                            'JPEG', quality=88, progressive=True, optimize=True)
        r = np.linalg.norm(verts, axis=1)
        print(f'{name}: {len(verts)} sommets, {len(faces)} triangles, rayon moyen {r.mean():.2f} km, '
              f'{os.path.getsize(out) // 1024} Ko')


if __name__ == '__main__':
    main()
