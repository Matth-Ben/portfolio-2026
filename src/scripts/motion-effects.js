/**
 * Effets d'apparition partagés par les textes animés (text-animations.js),
 * le grand titre de la home (heading.js) et les fiches projet (case-reveal.js).
 *
 * Un effet décrit l'état de DÉPART d'un morceau de texte, en plus de son
 * mouvement de base (glissement dans le masque, fondu…) :
 *   { opacity, x, y, xPercent, yPercent, rotate, rotateX, rotateY,
 *     skewX, skewY, scale, scaleX, scaleY, blur, transformOrigin }
 * (x, y, blur en px ; rotations et inclinaisons en degrés.) L'arrivée est
 * l'état neutre de chaque propriété (opacité 1, échelle 1, le reste à 0).
 *
 * Les effets sont vides par défaut : ils servent à l'outil de réglage
 * (`#debug`), et à reporter dans le code ce que le designer y a trouvé.
 */
import gsap from 'gsap';
import { cubicBezier } from './easing.js';

/**
 * `cubic-bezier(x1, y1, x2, y2)` devient une courbe GSAP comme les autres :
 * toute option `ease` du site l'accepte (`ease: 'cubic-bezier(0.16, 1, 0.3, 1)'`),
 * y compris les réglages faits avec l'outil `#debug`.
 */
const beziers = new Map();
const bezierEase = cubicBezier(0.25, 0.1, 0.25, 1); // = ease en CSS
bezierEase.config = (...points) => {
    const key = points.join(',');
    if (!beziers.has(key)) beziers.set(key, cubicBezier(...points.map(Number)));
    return beziers.get(key);
};
gsap.registerEase('cubic-bezier', bezierEase);

/** Propriétés d'un effet, avec leur unité et leur valeur neutre (arrivée). */
export const EFFECT_PROPS = {
    opacity: { unit: '', neutral: 1, min: 0, max: 1, step: 0.01 },
    x: { unit: 'px', neutral: 0, min: -400, max: 400, step: 1 },
    y: { unit: 'px', neutral: 0, min: -400, max: 400, step: 1 },
    xPercent: { unit: '%', neutral: 0, min: -200, max: 200, step: 1 },
    yPercent: { unit: '%', neutral: 0, min: -200, max: 200, step: 1 },
    rotate: { unit: '°', neutral: 0, min: -180, max: 180, step: 0.5 },
    rotateX: { unit: '°', neutral: 0, min: -180, max: 180, step: 1 },
    rotateY: { unit: '°', neutral: 0, min: -180, max: 180, step: 1 },
    skewX: { unit: '°', neutral: 0, min: -60, max: 60, step: 0.5 },
    skewY: { unit: '°', neutral: 0, min: -60, max: 60, step: 0.5 },
    scale: { unit: '×', neutral: 1, min: 0, max: 3, step: 0.01 },
    scaleX: { unit: '×', neutral: 1, min: 0, max: 3, step: 0.01 },
    scaleY: { unit: '×', neutral: 1, min: 0, max: 3, step: 0.01 },
    blur: { unit: 'px', neutral: 0, min: 0, max: 40, step: 0.5 },
};

/** Variables GSAP d'un état de départ (le flou devient un `filter`). */
export function effectVars(effect = {}) {
    const vars = {};
    Object.entries(effect).forEach(([key, value]) => {
        if (value === undefined || value === null || value === '') return;
        if (key === 'blur') vars.filter = `blur(${value}px)`;
        else vars[key] = value;
    });
    return vars;
}

/** Variables GSAP de l'arrivée : chaque propriété de l'effet à sa valeur neutre. */
export function neutralVars(effect = {}) {
    const vars = {};
    Object.keys(effect).forEach((key) => {
        if (effect[key] === undefined || effect[key] === null || effect[key] === '') return;
        if (key === 'blur') vars.filter = 'blur(0px)';
        else if (key in EFFECT_PROPS) vars[key] = EFFECT_PROPS[key].neutral;
    });
    return vars;
}

/**
 * Courbe d'animation : nom GSAP (`expo.out`), `cubic-bezier(x1, y1, x2, y2)`
 * comme en CSS, ou fonction. Renvoie `fallback` si la courbe est vide ou inconnue.
 */
export function resolveEase(ease, fallback) {
    if (!ease) return fallback;
    if (typeof ease === 'function') return ease;
    const bezier = /^cubic-bezier\(\s*([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)\s*\)$/i.exec(String(ease).trim());
    if (bezier) return cubicBezier(...bezier.slice(1).map(Number));
    return gsap.parseEase(ease) ? ease : fallback;
}
