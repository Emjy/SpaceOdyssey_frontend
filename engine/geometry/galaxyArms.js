// Bras spiraux de la Voie lactée (vue du dessus) : sert à placer le Soleil et les étoiles.
export const ARM_DEFINITIONS = [
    { phase: 0.28, twist: 0.168, width: 0.125, start: 5, end: 92, weight: 1.3, primary: true, sway: 0.045 },
    { phase: Math.PI + 0.28, twist: 0.168, width: 0.125, start: 5, end: 92, weight: 1.3, primary: true, sway: 0.045 },
    { phase: Math.PI / 2 + 0.72, twist: 0.154, width: 0.17, start: 8, end: 84, weight: 0.72, primary: false, sway: 0.038 },
    { phase: (Math.PI * 3) / 2 + 0.72, twist: 0.154, width: 0.17, start: 8, end: 84, weight: 0.72, primary: false, sway: 0.038 },
];

export function getArmCenterPoint(arm, radius) {
    const localRadius = Math.max(radius - arm.start, 0);
    const wave = Math.sin(localRadius * 0.085 + arm.phase * 1.3) * arm.sway;
    const angle = arm.phase + localRadius * arm.twist + wave;
    return {
        angle,
        x: Math.cos(angle) * radius,
        z: Math.sin(angle) * radius,
    };
}
