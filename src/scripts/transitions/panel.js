import gsap from 'gsap';
import { EASE_PANEL } from '../easing.js';
import { protoPx } from '../webgl/fabric.js';

/**
 * Panneau de contenu des pages projet : « la ligne devient la page ».
 *
 * À l'ouverture, le panneau se déroule vers le bas depuis la ligne du milieu
 * (clip-path) ; pendant la descente, son bord bas ondule comme un tissu, avec
 * l'ombre des plis et une ombre portée sur l'image. À la fermeture, il
 * remonte dans la ligne, bord droit. Mêmes réglages que le prototype.
 */
export const PANEL_CONFIG = {
    delay: 0.5, // s entre le clic (Discover) et le début de la descente
    open: 1.5, // durée de la descente, s (cubic-bezier(.5, 0, 0, 1), voir EASE_PANEL)
    close: 1, // durée de la remontée, s
    wave: {
        amount: 22, // amplitude de l'ondulation du bord (px sur une maquette de 1440 px)
        start: 0.5, // s après le début de la descente
        duration: 0.9, // l'ondulation monte puis s'éteint, avant la fin de la descente
        speed: 3.125, // vitesse de déplacement des plis, rad/s
    },
    shade: {
        band: 160, // hauteur de la zone ombrée au-dessus du bord (px à 1440)
        max: 0.32, // ombre des plis max
        drop: 0.4, // ombre portée max
    },
};

const prefersReducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** Bande ombrée qui suit les plis près du bord bas (créée à la demande). */
function getShade(panel) {
    let shade = panel.querySelector(':scope > .panel-shade');
    if (!shade) {
        shade = document.createElement('div');
        shade.className = 'panel-shade';
        shade.setAttribute('aria-hidden', 'true');
        panel.appendChild(shade);
    }
    return shade;
}

/**
 * Découpe le panneau jusqu'à la hauteur `height` (px), bord bas ondulé
 * d'amplitude `amp` (px). Deux ondes glissent en sens contraire : un pli de
 * tissu plutôt qu'une sinusoïde régulière.
 */
function clipPanel(panel, height, amp = 0, phase = 0) {
    const width = panel.offsetWidth;
    const points = ['0px 0px', `${width}px 0px`];
    const stops = [];
    const segments = 48;
    const { shade: SHADE, wave } = PANEL_CONFIG;
    const strength = Math.min(amp / protoPx(wave.amount), 1); // 0 → 1

    for (let i = segments; i >= 0; i--) {
        const u = i / segments;
        const a1 = u * Math.PI * 2.4 + phase;
        const a2 = u * Math.PI * 5.2 - phase * 1.4;
        const fold = 0.7 * Math.sin(a1) + 0.3 * Math.sin(a2);
        const y = Math.max(0, height + amp * fold);
        points.push(`${(width * u).toFixed(1)}px ${y.toFixed(1)}px`);
        if (strength > 0.01) {
            // Plus sombre sur les pentes tournées vers le bas et dans les creux
            const slope = (0.7 * 2.4 * Math.cos(a1) + 0.3 * 5.2 * Math.cos(a2)) / 3.24;
            const alpha = Math.min(Math.max(0.45 + 0.35 * slope - 0.25 * fold, 0), 1) * SHADE.max;
            stops.unshift(`rgba(40, 30, 20, ${alpha.toFixed(3)}) ${(u * 100).toFixed(1)}%`);
        }
    }
    panel.style.clipPath = `polygon(${points.join(',')})`;

    const shade = getShade(panel);
    const wrap = panel.parentElement;
    if (strength > 0.01) {
        const band = protoPx(SHADE.band);
        shade.style.top = `${height + amp - band}px`;
        shade.style.height = `${band}px`;
        shade.style.background = `linear-gradient(to right, ${stops.join(',')})`;
        shade.style.opacity = strength.toFixed(3);
        if (wrap) {
            const rem = protoPx(10);
            wrap.style.filter = `drop-shadow(0 ${(1.2 * rem * strength).toFixed(1)}px ${(1.8 * rem).toFixed(1)}px rgba(0, 0, 0, ${(SHADE.drop * strength).toFixed(3)}))`;
        }
    } else {
        shade.style.opacity = 0;
        if (wrap) wrap.style.filter = '';
    }
}

/** Hauteur qui couvre le panneau jusqu'en bas de l'écran (px). */
const fullHeight = (panel) => window.innerHeight - panel.getBoundingClientRect().top + 20;

/** Panneau fermé : réduit à la ligne (avant son ouverture). */
export function closePanelInstant(panel) {
    if (!panel) return;
    panel.dataset.panelClosed = '';
    clipPanel(panel, 0);
}

export const isPanelClosed = (panel) => !!panel && panel.dataset.panelClosed !== undefined;

/** Panneau entièrement visible : plus de découpe, d'ombre ni de filtre. */
export function resetPanel(panel) {
    if (!panel) return;
    delete panel.dataset.panelClosed;
    panel.style.clipPath = '';
    const shade = panel.querySelector(':scope > .panel-shade');
    if (shade) shade.style.opacity = 0;
    if (panel.parentElement) panel.parentElement.style.filter = '';
}

/**
 * Le panneau se déroule vers le bas depuis la ligne, bord ondulé.
 * @returns {gsap.core.Tween}
 */
export function openPanel(panel, { delay = 0, duration = PANEL_CONFIG.open } = {}) {
    const state = { t: 0 };
    const { wave } = PANEL_CONFIG;
    const amount = prefersReducedMotion() ? 0 : protoPx(wave.amount);
    let height = fullHeight(panel);

    return gsap.to(state, {
        t: duration,
        duration,
        delay,
        ease: 'none',
        onStart: () => {
            height = fullHeight(panel);
        },
        onUpdate: () => {
            const k = state.t / duration;
            const tw = (state.t - wave.start) / wave.duration;
            const envelope = tw > 0 && tw < 1 ? Math.sin(Math.PI * tw) : 0;
            clipPanel(panel, height * EASE_PANEL(k), amount * envelope, gsap.ticker.time * wave.speed);
        },
        onComplete: () => resetPanel(panel),
    });
}

/**
 * Fermeture vers la home (prototype V4) : le masque de la page se referme par
 * le haut ET par le bas en même temps, jusqu'à redevenir la ligne du milieu de
 * l'écran. La page reste où on l'a laissée (pas de retour en haut).
 * @returns {gsap.core.Tween}
 */
export function closePanelToLine(panel, { duration = PANEL_CONFIG.close } = {}) {
    const state = { k: 0 };
    let top0 = 0;
    return gsap.to(state, {
        k: 1,
        duration,
        ease: 'none',
        onStart: () => {
            resetPanel(panel);
            panel.dataset.panelClosed = '';
            top0 = panel.getBoundingClientRect().top; // haut du panneau à l'écran au départ
        },
        onUpdate: () => {
            const e = EASE_PANEL(state.k);
            const vh = window.innerHeight;
            const mid = vh / 2 - top0; // la ligne du milieu, dans le repère du panneau
            const width = panel.offsetWidth;
            const top = Math.max(0, mid * e);
            const bottom = Math.max(top + (state.k >= 1 ? 0 : 1), vh - top0 + (mid - (vh - top0)) * e);
            panel.style.clipPath = `polygon(0px ${top.toFixed(1)}px, ${width}px ${top.toFixed(1)}px, ${width}px ${bottom.toFixed(1)}px, 0px ${bottom.toFixed(1)}px)`;
        },
    });
}

/**
 * Le panneau remonte dans la ligne, bord droit.
 * @returns {gsap.core.Tween}
 */
export function closePanel(panel, { duration = PANEL_CONFIG.close } = {}) {
    const state = { k: 0 };
    let height = fullHeight(panel);
    return gsap.to(state, {
        k: 1,
        duration,
        ease: 'none',
        onStart: () => {
            height = fullHeight(panel);
            panel.dataset.panelClosed = '';
        },
        onUpdate: () => clipPanel(panel, height * (1 - EASE_PANEL(state.k))),
    });
}
