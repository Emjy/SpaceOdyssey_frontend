'use client';

import React from 'react';
import styles from '../../styles/CatalogView.module.css';
import { getMoonStretch } from '../../lib/bodies';
import { solarConfigFor } from '../../engine/preview/BodyPreview';
import BodyCanvas from './BodyCanvas';
import { hashString } from '../../engine/utils/random';
import { RING_TILT, getBodyVisual } from './visuals';
import { hexToRgbObj, _rgba, _shift, drawExoPlanetCanvas } from './exoPlanetCanvas';

const EXO_VISUAL_TYPES = new Set(['gas-giant', 'lava-world', 'ice-world', 'temperate', 'rocky']);

function ExoPlanetSphere({ visualType, color, name, size }) {
    const canvasRef = React.useRef(null);
    const seed = React.useMemo(() => hashString(name ?? 'unknown'), [name]);
    React.useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        drawExoPlanetCanvas(canvas.getContext('2d'), visualType, color ?? '#888', seed, size);
    }, [visualType, color, seed, size]);
    return (
        <canvas
            ref={canvasRef}
            width={size}
            height={size}
            style={{ borderRadius: '50%', width: size, height: size, display: 'block', boxShadow: 'inset -6px -10px 18px rgba(0,0,0,0.54), inset 6px 6px 14px rgba(255,255,255,0.06)' }}
        />
    );
}

// ── Anneaux canvas — rendu identique à la vue orbitale ────────────────────

function _buildImgGradient(ctx, img, innerR, outerR, opacity) {
    const N = 64;
    const tmp = document.createElement('canvas');
    tmp.width = N; tmp.height = 1;
    const tctx = tmp.getContext('2d');
    tctx.drawImage(img, 0, 0, N, 1);
    const px = tctx.getImageData(0, 0, N, 1).data;
    // U=0 → bord interne, U=1 → bord externe (même convention que les UVs 3D)
    const grad = ctx.createRadialGradient(0, 0, innerR, 0, 0, outerR);
    for (let i = 0; i < N; i++) {
        const t = i / (N - 1);
        const a = (px[i * 4 + 3] / 255) * (opacity ?? 0.75);
        grad.addColorStop(t, `rgba(${px[i * 4]},${px[i * 4 + 1]},${px[i * 4 + 2]},${a})`);
    }
    return grad;
}

function _drawRingHalf(ctx, canvasSize, sphereR, rd, half, img) {
    const cx = canvasSize / 2;
    const cy = canvasSize / 2;
    const innerR = sphereR * rd.innerScale;
    const outerR = sphereR * rd.outerScale;
    const tiltRad = ((rd.tilt ?? 0) * Math.PI) / 180;

    ctx.clearRect(0, 0, canvasSize, canvasSize);
    ctx.save();

    // Centrer, appliquer le tilt axial, puis aplatir en ellipse via scale(1, RING_TILT).
    // Le gradient et la géométrie sont définis en espace circulaire — le scale
    // les projette en ellipse exactement comme le fait la perspective 3D.
    ctx.translate(cx, cy);
    ctx.rotate(tiltRad);
    ctx.scale(1, RING_TILT);

    // Clip dans l'espace local des anneaux pour que la séparation avant/arrière
    // suive bien l'orientation des anneaux et n'introduise pas de couture écran.
    ctx.beginPath();
    if (half === 'back') {
        ctx.rect(-outerR * 2, 0, outerR * 4, outerR * 2);
    } else {
        ctx.rect(-outerR * 2, -outerR * 2, outerR * 4, outerR * 2);
    }
    ctx.clip();

    const col = hexToRgbObj(rd.color);
    if (img?.complete && img.naturalWidth > 0) {
        ctx.fillStyle = _buildImgGradient(ctx, img, innerR, outerR, rd.opacity);
    } else if (rd.banded) {
        const grad = ctx.createRadialGradient(0, 0, innerR, 0, 0, outerR);
        grad.addColorStop(0,    _rgba(col, 0.1));
        grad.addColorStop(0.06, _rgba(_shift(col, 0.72), rd.opacity * 0.85));
        grad.addColorStop(0.18, _rgba(col, rd.opacity));
        grad.addColorStop(0.32, _rgba(_shift(col, 1.18), rd.opacity * 0.9));
        grad.addColorStop(0.48, _rgba(_shift(col, 0.88), rd.opacity * 0.95));
        grad.addColorStop(0.62, _rgba(_shift(col, 1.12), rd.opacity));
        grad.addColorStop(0.78, _rgba(_shift(col, 0.78), rd.opacity * 0.85));
        grad.addColorStop(0.92, _rgba(col, rd.opacity * 0.6));
        grad.addColorStop(1,    _rgba(col, 0.05));
        ctx.fillStyle = grad;
    } else {
        ctx.fillStyle = _rgba(col, rd.opacity);
    }

    // Dessiner des cercles en espace circulaire — le scale(1, RING_TILT) les aplatit en ellipses
    ctx.beginPath();
    ctx.arc(0, 0, outerR, 0, Math.PI * 2);
    ctx.arc(0, 0, innerR, 0, Math.PI * 2, true);
    ctx.fill('evenodd');
    ctx.restore();
}

function RingCanvas({ sphereSize, ringData }) {
    const backRef = React.useRef(null);
    const frontRef = React.useRef(null);
    const imgRef = React.useRef(null);
    const sphereR = sphereSize / 2;
    const canvasSize = Math.ceil(ringData.outerScale * sphereSize * 1.08);

    React.useEffect(() => {
        const back  = backRef.current;
        const front = frontRef.current;
        if (!back || !front) return;

        const draw = (img) => {
            _drawRingHalf(back.getContext('2d'),  canvasSize, sphereR, ringData, 'back',  img);
            _drawRingHalf(front.getContext('2d'), canvasSize, sphereR, ringData, 'front', img);
        };

        if (ringData.texturePath) {
            const cached = imgRef.current;
            if (cached && cached.dataset.src === ringData.texturePath) {
                if (cached.complete && cached.naturalWidth > 0) draw(cached);
                else cached.addEventListener('load', () => draw(cached), { once: true });
            } else {
                const img = new Image();
                img.dataset.src = ringData.texturePath;
                imgRef.current = img;
                img.addEventListener('load', () => draw(img), { once: true });
                img.src = ringData.texturePath;
            }
        } else {
            draw(null);
        }
    }, [canvasSize, sphereR, ringData]);

    const pos = {
        position: 'absolute',
        top: '50%',
        left: '50%',
        transform: 'translate(-50%, -50%)',
        pointerEvents: 'none',
        width: canvasSize,
        height: canvasSize,
    };

    return (
        <>
            <canvas ref={backRef}  width={canvasSize} height={canvasSize} style={{ ...pos, zIndex: 1 }} />
            <canvas ref={frontRef} width={canvasSize} height={canvasSize} style={{ ...pos, zIndex: 3 }} />
        </>
    );
}

// ── Composants visuels ────────────────────────────────────────────────────

function FlatBodyVisual({ body, kind = 'planet', size = 64, className = '' }) {
    const visual = getBodyVisual(body, kind);
    const [textureOk, setTextureOk] = React.useState(true);
    React.useEffect(() => { setTextureOk(true); }, [visual.texture]);
    const useTexture = !!visual.texture && textureOk;
    const hasRings = !!visual.ringData;

    // Lunes irrégulières : vignette rendue depuis le vrai modèle de forme
    if (visual.shapeImage) {
        return (
            <div className={[styles.shapeThumb, className].filter(Boolean).join(' ')} style={{ width: size, height: size }}>
                <img src={visual.shapeImage} alt="" aria-hidden="true" width={size} height={size} />
            </div>
        );
    }

    const moonStretch = kind === 'moon' ? getMoonStretch(body) : null;
    const shapeStyle = moonStretch ? {
        transform: `scale(${moonStretch.x}, ${moonStretch.y})`,
        transformOrigin: 'center center',
    } : undefined;

    // Exoplanètes : canvas génératif identique à la vue orbitale
    const isExo = kind === 'planet' && !visual.texture && EXO_VISUAL_TYPES.has(body?.visualType);
    if (isExo) {
        return (
            <div
                className={[styles.sphere, className, hasRings ? styles.sphereWithRings : ''].filter(Boolean).join(' ')}
                style={{ width: size, height: size, '--glow': `${visual.glowColor}88`, ...shapeStyle }}
            >
                <ExoPlanetSphere
                    visualType={body.visualType}
                    color={body.color ?? visual.glowColor}
                    name={body.name ?? body.englishName ?? body.id ?? 'unknown'}
                    size={size}
                />
                {hasRings && <RingCanvas sphereSize={size} ringData={visual.ringData} />}
            </div>
        );
    }

    const fallbackBg = `radial-gradient(circle at 42% 36%, rgba(255,255,255,0.18) 0%, rgba(255,255,255,0) 28%), radial-gradient(circle at 50% 50%, ${visual.glowColor ?? '#888'}cc 0%, rgba(0,0,0,0.85) 120%)`;
    return (
        <div
            className={[
                styles.sphere,
                className,
                visual.variant === 'star' ? styles.sphereStar : '',
                visual.variant === 'moon' ? styles.sphereMoon : '',
                hasRings ? styles.sphereWithRings : '',
            ].filter(Boolean).join(' ')}
            style={{
                width: size,
                height: size,
                '--glow': `${visual.glowColor}88`,
                ...shapeStyle,
            }}
        >
            {visual.texture && (
                <img
                    key={visual.texture}
                    src={visual.texture}
                    alt=""
                    aria-hidden="true"
                    onError={() => setTextureOk(false)}
                    style={{ display: 'none' }}
                />
            )}
            {visual.variant === 'star' && visual.starBackground && (
                <div
                    className={styles.starCore}
                    style={{ background: visual.starBackground }}
                />
            )}
            <div
                className={`${styles.sphereSurface} ${useTexture ? styles.sphereSurfaceImage : styles.sphereSurfaceGradient}`}
                style={useTexture ? { backgroundImage: `url(${visual.texture})` } : { background: visual.background ?? fallbackBg }}
            />
            {visual.variant === 'moon' && visual.tintColor && (
                <div
                    className={styles.sphereTint}
                    style={{ background: visual.tintColor }}
                />
            )}
            {hasRings && <RingCanvas sphereSize={size} ringData={visual.ringData} />}
        </div>
    );
}

/** Type d'aperçu 3D : planète du système solaire, exoplanète ou lune ; null pour le reste. */
function getPreviewKind(body, kind) {
    if (kind === 'moon') return 'moon';
    if (kind !== 'planet') return null;
    if ((body?.isSolar || body?.bodyType === 'Planet') && solarConfigFor(body)) return 'planet';
    return 'exo';
}

/**
 * Corps céleste du catalogue : rendu 3D identique à la vue orbitale (BodyCanvas) ;
 * la vignette plate ne sert qu'en secours, sans WebGL.
 */
export default function BodyVisual(props) {
    const { body, kind = 'planet', size = 64, className = '' } = props;
    const [unavailable, setUnavailable] = React.useState(false);
    const onUnavailable = React.useCallback(() => setUnavailable(true), []);
    const previewKind = getPreviewKind(body, kind);
    if (previewKind && !unavailable) {
        return (
            <BodyCanvas
                body={body}
                kind={previewKind}
                size={size}
                className={[styles.bodyCanvas, className].filter(Boolean).join(' ')}
                onUnavailable={onUnavailable}
            />
        );
    }
    return <FlatBodyVisual {...props} />;
}
