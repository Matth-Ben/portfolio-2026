import gsap from 'gsap';

/**
 * Vague façon tissu pendant un changement d'échelle (passage plein écran ⇄
 * carrousel, loader, ouverture d'un projet) : elle monte jusqu'au milieu du
 * mouvement, redescend à `settleAmount` à la fin, puis s'éteint doucement en
 * `settle` s (follow-through léger). Mêmes réglages que le prototype.
 */
export const FABRIC = {
    amount: 0.03, // amplitude max de la vague, en largeur d'image
    split: 0.004, // décalage rouge / bleu max, en largeur d'image
    settle: 1, // durée du follow-through (s)
    settleAmount: 0.2, // force de la vague à la fin du mouvement (1 = force max)
};

const prefersReducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const lerp = (a, b, k) => a + (b - a) * k;
const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const easeOutCubic = (t) => 1 - (1 - t) ** 3;

/** px du prototype (maquette de 1440 px de large) → px à l'écran. */
export const protoPx = (px) => (px * window.innerWidth) / 1440;

/**
 * Enveloppe de la vague, `t` secondes après le début d'un mouvement de `duration` s.
 * followThrough: false → simple arche, nulle à la fin du mouvement (avant une
 * page où l'image est immobile).
 */
export function fabricEnvelope(t, duration, followThrough = true) {
    const vt = Math.min(Math.max(t / duration, 0), 1);
    if (!followThrough) return vt < 1 ? Math.sin(Math.PI * vt) : 0;
    const tail = (t - duration) / FABRIC.settle;
    if (vt < 0.5) return Math.sin(Math.PI * vt);
    if (vt < 1) return lerp(1, FABRIC.settleAmount, easeInOutCubic((vt - 0.5) * 2));
    return tail < 1 ? FABRIC.settleAmount * (1 - easeOutCubic(tail)) : 0;
}

/**
 * Lance une vague sur la durée d'un mouvement. Les valeurs (`fabric`, `split`,
 * `boost`) sont tenues à jour dans `pulse.values` ; `onUpdate` les reçoit à
 * chaque frame. Rien avec « réduire les animations ».
 * @returns {{ values: { fabric: number, split: number, boost: number }, tween: gsap.core.Tween|null, kill: () => void }}
 */
export function fabricPulse(duration, { amount = FABRIC.amount, split = FABRIC.split, followThrough = true, onUpdate } = {}) {
    const values = { fabric: 0, split: 0, boost: 0 };
    if (prefersReducedMotion() || !(duration > 0)) return { values, tween: null, kill() {} };

    const total = duration + (followThrough ? FABRIC.settle : 0);
    const clock = { t: 0 };
    const update = () => {
        const envelope = fabricEnvelope(clock.t, duration, followThrough);
        values.fabric = amount * envelope;
        values.split = clock.t < duration ? split * Math.sin((Math.PI * clock.t) / duration) : 0;
        values.boost = envelope;
        onUpdate?.(values);
    };
    const tween = gsap.to(clock, {
        t: total,
        duration: total,
        ease: 'none',
        overwrite: false,
        onUpdate: update,
        onComplete: () => {
            values.fabric = values.split = values.boost = 0;
            onUpdate?.(values);
        },
    });
    return { values, tween, kill: () => tween.kill() };
}

/** Reporte les valeurs d'une vague sur un plan WebGL. */
export function applyFabric(plane, values) {
    if (!plane) return;
    plane.fabric = values.fabric;
    plane.split = values.split;
    plane.waveBoost = values.boost;
}
