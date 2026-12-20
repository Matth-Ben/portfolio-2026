import gsap from 'gsap';
import { protoPx } from './webgl/fabric.js';
import { setBackgroundHover } from './project-background.js';

/**
 * Pages À propos / Contact : la bande image (maquette V2).
 *
 * Survol : la bande glisse un peu vers la page, ses bords ondulent comme un
 * tissu et son milieu traîne derrière le mouvement (fond WebGL, voir
 * project-background.js). "Retour" et la ligne restent en place (le
 * glissement, `--peek`, est compensé dans le balisage).
 * Clic n'importe où sur la bande : retour (comme le lien "Retour").
 *
 * Monté à l'entrée de la page (introSidebarPage) ; à la sortie, le survol se
 * relâche pendant que la bande reprend tout l'écran.
 */
export const STRIP_HOVER = {
    peek: 40, // px de la maquette (1440) : glissement de la bande vers la page
    ripple: 6, // px : ondulation des bords
    bend: 9, // px : le milieu de la bande traîne
    fabric: 0.009, // vague tissu légère (0,3 × celle d'un changement de taille)
    boost: 0.22, // la vague accélère un peu
    rate: 5, // vitesse du lissage (1/s), comme le prototype
    edge: 4, // px de tolérance côté page
    release: 0.8, // s : retour au repos quand on quitte la page
};

// +1 : bande à droite (À propos), -1 : bande à gauche (Contact)
const SIDE = { about: 1, contact: -1 };

let current = null;

const prefersReducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** px de la maquette → px à l'écran (à l'échelle à partir de 768px, comme --fluid). */
const unit = (px) => (window.innerWidth >= 768 ? protoPx(px) : px);

export function initSidebarPage(container, namespace) {
    destroySidebarPage();

    const side = SIDE[namespace];
    const section = container?.querySelector('.transition-section');
    const backLink = section?.querySelector('.transition-link');
    if (!side || !section || !backLink) return;

    const abort = new AbortController();
    const { signal } = abort;
    const state = { container, section, side, abort, hover: 0, pointer: null, peek: 0, tick: null };
    current = state;

    // Clic n'importe où sur la bande (image, marges) : retour
    section.addEventListener(
        'click',
        (event) => {
            if (event.target.closest('a')) return; // "Retour" lui-même
            event.preventDefault();
            backLink.click();
        },
        { signal }
    );

    if (prefersReducedMotion() || !window.matchMedia('(hover: hover)').matches) return;

    window.addEventListener(
        'pointermove',
        (event) => {
            state.pointer = event.pointerType === 'touch' ? null : { x: event.clientX, y: event.clientY };
        },
        { signal }
    );
    // Le curseur sort de la fenêtre
    document.addEventListener(
        'pointerout',
        (event) => {
            if (!event.relatedTarget) state.pointer = null;
        },
        { signal }
    );

    state.tick = (time, deltaTime) => {
        const dt = Math.min(deltaTime, 100) / 1000;
        const target = state.pointer && isOverStrip(state, state.pointer) ? 1 : 0;
        if (target === state.hover) return;

        state.hover += (target - state.hover) * (1 - Math.exp(-dt * STRIP_HOVER.rate));
        if (Math.abs(target - state.hover) < 0.002) state.hover = target;
        applyHover(state);
    };
    gsap.ticker.add(state.tick);
}

/**
 * Le curseur est-il sur la bande ? Zone de la bande au repos (sans son
 * glissement) : la bande qui avance sous le curseur ne change rien.
 */
function isOverStrip({ section, side, peek }, { x, y }) {
    const rect = section.getBoundingClientRect();
    if (y < rect.top || y > rect.bottom) return false;
    return side > 0 ? x >= rect.left + peek - STRIP_HOVER.edge : x <= rect.right - peek + STRIP_HOVER.edge;
}

function applyHover(state, { peek = true } = {}) {
    const h = state.hover;
    if (peek) {
        state.peek = unit(STRIP_HOVER.peek) * h;
        state.section.style.setProperty('--peek', `${state.peek.toFixed(2)}px`);
    }
    setBackgroundHover(state.container, {
        fabric: STRIP_HOVER.fabric * h,
        boost: STRIP_HOVER.boost * h,
        bend: state.side * unit(STRIP_HOVER.bend) * h,
        ripple: unit(STRIP_HOVER.ripple) * h,
    });
}

/**
 * Sortie de la page : le survol ne réagit plus. Le glissement est gardé (la
 * bande reprend tout l'écran depuis là où elle est), la vague du survol
 * s'éteint pendant le mouvement.
 */
export function releaseSidebarPage() {
    const state = current;
    if (!state) return;
    current = null;

    state.abort.abort();
    if (state.tick) gsap.ticker.remove(state.tick);
    if (state.hover > 0) {
        gsap.to(state, {
            hover: 0,
            duration: STRIP_HOVER.release,
            ease: 'power2.out',
            onUpdate: () => applyHover(state, { peek: false }),
        });
    }
}

/**
 * Nettoyage : rien ne doit rester actif.
 * @param {Element} [container] - seulement si la bande active est celle de cette page
 */
export function destroySidebarPage(container) {
    const state = current;
    if (!state || (container && state.container !== container)) return;
    current = null;

    state.abort.abort();
    if (state.tick) gsap.ticker.remove(state.tick);
    gsap.killTweensOf(state);
}
