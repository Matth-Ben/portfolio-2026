/**
 * Courbes `cubic-bezier()` du prototype, utilisables comme `ease` GSAP.
 */

/** Équivalent JS de `cubic-bezier(x1, y1, x2, y2)` en CSS. */
export function cubicBezier(x1, y1, x2, y2) {
    const A = (a, b) => 1 - 3 * b + 3 * a;
    const B = (a, b) => 3 * b - 6 * a;
    const C = (a) => 3 * a;
    const at = (t, a, b) => ((A(a, b) * t + B(a, b)) * t + C(a)) * t;
    const slope = (t, a, b) => 3 * A(a, b) * t * t + 2 * B(a, b) * t + C(a);

    return (x) => {
        if (x <= 0 || x >= 1) return Math.min(Math.max(x, 0), 1);
        let t = x;
        for (let i = 0; i < 8; i++) {
            const d = slope(t, x1, x2);
            if (!d) break;
            t -= (at(t, x1, x2) - x) / d;
        }
        return at(t, y1, y2);
    };
}

/** Ouverture / fermeture du panneau projet (proto Figma) : départ lent, arrivée très douce. */
export const EASE_PANEL = cubicBezier(0.5, 0, 0, 1);

/** Projet suivant : la page actuelle part tout de suite vers le haut. */
export const EASE_LEAVE = cubicBezier(0.25, 0.15, 0, 1);
