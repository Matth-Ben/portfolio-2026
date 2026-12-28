import gsap from 'gsap';
import barba from '@barba/core';
import { lockScroll } from './lenis.js';
import { EASE_LEAVE, EASE_PANEL } from './easing.js';
import { scrubProjectNext, PROJECT_CONFIG } from './project-background.js';
import { revealNextCover } from './case-reveal.js';

/**
 * Fin de page et passage au projet suivant (prototype).
 *
 * Le scroll s'arrête quand l'espace « Projet suivant » est entré de `peek`
 * dans l'écran. Au-delà, la molette ne fait plus défiler : elle « tire » la
 * page vers le haut (jusqu'à `pull` × la hauteur d'écran) et accumule une
 * force. À `force` px, le passage part tout seul, en deux temps :
 *   1. la page actuelle part vers le haut (`leave` s) pendant que la trame de
 *      la home remplace l'image de fond par celle du projet suivant, du bas
 *      vers le haut (PROJECT_CONFIG.next s) ;
 *   2. le haut de la page suivante monte (`arrive` s, à partir de `arriveAt` s)
 *      jusqu'à sa place : on change alors de page sans saut.
 * Si on lâche avant, la page redescend doucement.
 */
export const NEXT_CONFIG = {
    peek: 0.1, // part de l'écran où l'espace "Projet suivant" est visible avant la résistance
    force: 500, // px de molette à accumuler (≈ 5 crans)
    pull: 0.2, // la page monte au plus de 20 % de l'écran pendant qu'on tire
    release: 350, // ms sans molette avant que la force retombe
    leave: 0.9,
    arriveAt: 0.45,
    arrive: 1.3,
};

// Lissage du défilement, en plus de celui de Lenis (comme le `scrub: 1` de la
// première version) : la page rattrape le scroll en douceur, et les crans de
// molette se fondent en un seul mouvement au lieu de « avancer, s'arrêter,
// repartir ». `smooth` : constante de temps (s), plus grand = plus coulé.
export const SCROLL_CONFIG = {
    smooth: 0.35,
};

let teardown = null;
let sync = null;

const clamp01 = (value) => Math.min(Math.max(value, 0), 1);
const lerp = (a, b, k) => a + (b - a) * k;
const easeOutCubic = (t) => 1 - (1 - t) ** 3;

/**
 * Décalage vertical initial de `.mainProject` : la ligne (juste sous la nav)
 * se retrouve au milieu de l'écran, comme sur la home.
 */
export function getProjectOffset(container = document) {
    const nav = container.querySelector('.mainProject nav');
    return window.innerHeight * 0.5 - (nav?.offsetHeight || 52);
}

/**
 * Initialise le scroll en deux phases des pages projet :
 *  - Phase 1 : `.mainProject` remonte de 50vh → 0
 *  - Phase 2 : le contenu du panneau défile vers le haut
 *
 * Le scroll de la page (lissé par Lenis) est suivi avec un second lissage
 * (SCROLL_CONFIG.smooth) : la page le rattrape en douceur.
 * @param {ParentNode} [container=document]
 */
export function initProjectScroll(container = document) {
    stopProjectScroll();

    const mainProject = container.querySelector('.mainProject');
    const panel = container.querySelector('.progress-project');
    const inner = container.querySelector('.project-content-inner');
    if (!mainProject || !inner) return;

    const setMainY = gsap.quickSetter(mainProject, 'y', 'px');
    const moveInner = gsap.quickSetter(inner, 'y', 'px');
    const frame = container.querySelector('.case-frame');
    let frameMax = 0; // marge du visuel principal
    let bodyHeight = 0; // hauteur du fond beige

    // Bord beige en haut du panneau : apparaît dès qu'on défile, et se retire
    // avec la fin du fond beige (il ne déborde pas sur l'espace transparent)
    const setInnerY = (y) => {
        moveInner(y);
        frame?.style.setProperty('--frame-h', `${Math.max(0, Math.min(frameMax, -y, bodyHeight + y)).toFixed(2)}px`);
    };

    const nextBlock = container.querySelector('.case-next');
    const nextBg = container.querySelector('.project-bg-next');
    const href = nextBlock?.getAttribute('href');

    let phase1 = 0; // course de `.mainProject`
    let phase2 = 0; // course du contenu : le haut de la page suivante arrive en haut du panneau
    let limit = 0; // course du contenu au-delà de laquelle la molette « tire » la page
    let maxScroll = 0;
    let force = 0;
    let pull = 0;
    let lastPull = 0;
    let passage = null; // passage automatique en cours
    let shown = window.scrollY; // scroll affiché : rattrape window.scrollY en douceur

    const contentOffset = (scroll) => Math.min(Math.max(scroll - phase1, 0), Math.min(phase2, limit));

    const apply = () => {
        // Mouvement terminé, page suivante en chargement : le haut de la page
        // suivante reste calé en haut du panneau si le contenu change encore
        if (passage?.done) setInnerY(-phase2);
        if (passage) return;
        setMainY(Math.max(0, phase1 - shown));
        setInnerY(-(contentOffset(shown) + pull));
    };

    // Le scroll vient d'être placé d'un coup (arrivée depuis le projet précédent) : pas de rattrapage
    sync = () => {
        shown = window.scrollY;
        apply();
    };

    const measure = () => {
        phase1 = getProjectOffset(container);
        const panelHeight = panel?.offsetHeight || window.innerHeight * 0.5;
        frameMax = container.querySelector('.case-cover')?.offsetLeft ?? 0;
        bodyHeight = container.querySelector('.case-body')?.offsetHeight ?? 0;
        // Une fois le panneau en haut, sa hauteur est la zone visible du contenu
        phase2 = Math.max(0, inner.offsetHeight - panelHeight);
        limit = phase2;
        if (nextBlock && href) {
            // Haut du panneau une fois la navigation arrivée en haut de l'écran
            const panelTop = (panel?.getBoundingClientRect().top ?? 0) - gsap.getProperty(mainProject, 'y');
            const nextTop = nextBlock.getBoundingClientRect().top - inner.getBoundingClientRect().top;
            limit = Math.min(phase2, Math.max(0, panelTop + nextTop - window.innerHeight * (1 - NEXT_CONFIG.peek)));
        }
        maxScroll = phase1 + limit;
        document.body.style.height = `${maxScroll + window.innerHeight}px`;
        apply();
    };

    // Le contenu change de hauteur quand ses images se chargent
    const resizeObserver = new ResizeObserver(measure);
    resizeObserver.observe(inner);

    window.addEventListener('resize', measure);
    measure();

    // ---- Résistance en bas de page -------------------------------------
    const atEnd = () => !!href && limit < phase2 && window.scrollY >= maxScroll - 4;

    const addForce = (delta) => {
        if (passage || !atEnd()) return;
        if (delta > 0) {
            force += delta;
            lastPull = performance.now();
            if (force >= NEXT_CONFIG.force) startPassage();
        } else if (force > 0) {
            force = Math.max(0, force + delta);
        }
    };

    const onWheel = (event) => addForce(event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY);
    let touchY = null;
    const onTouchStart = (event) => {
        touchY = event.touches[0].clientY;
    };
    const onTouchMove = (event) => {
        if (touchY === null) return;
        const y = event.touches[0].clientY;
        addForce((touchY - y) * 1.2);
        touchY = y;
    };
    const onTouchEnd = () => {
        touchY = null;
    };

    // La page rattrape le scroll ; la force retombe si on arrête de tirer, et la page suit la force
    const tick = (time, deltaMs) => {
        if (passage) return;
        const dt = Math.min(deltaMs, 100) / 1000;
        let moved = false;

        const scroll = window.scrollY;
        if (shown !== scroll) {
            shown = Math.abs(scroll - shown) < 0.1 ? scroll : lerp(shown, scroll, 1 - Math.exp(-dt / SCROLL_CONFIG.smooth));
            moved = true;
        }

        if (performance.now() - lastPull > NEXT_CONFIG.release) force *= Math.exp(-dt * 4);
        if (force < 0.5) force = 0;
        const target = window.innerHeight * NEXT_CONFIG.pull * easeOutCubic(Math.min(force / NEXT_CONFIG.force, 1));
        if (pull || target) {
            pull = Math.abs(target - pull) < 0.2 ? target : lerp(pull, target, 1 - Math.exp(-dt * 10));
            moved = true;
        }

        if (moved) apply();
    };

    // ---- Passage automatique au projet suivant ---------------------------
    const startPassage = () => {
        if (passage || !href) return;
        passage = { t: 0 };
        force = 0;
        lockScroll();
        barba.prefetch?.(href);
        // L'image de l'aperçu apparaîtra avec la trame en entrant dans l'écran
        revealNextCover(container);

        const panelHeight = panel?.offsetHeight || window.innerHeight * 0.5;
        const from = contentOffset(shown) + pull;
        const { leave, arriveAt, arrive } = NEXT_CONFIG;
        const shader = PROJECT_CONFIG.next;
        const total = Math.max(leave, arriveAt + arrive, shader);

        setMainY(0);
        gsap.to(passage, {
            t: total,
            duration: total,
            ease: 'none',
            onUpdate: () => {
                const { t } = passage;
                // Arrivée relue à chaque image : des images qui finissent de se
                // charger pendant le mouvement allongent le contenu (phase2 est
                // remesuré par le ResizeObserver), le haut de la page suivante
                // doit quand même finir exactement en haut du panneau
                const to = phase2;
                const mid = to - panelHeight; // le haut de la page suivante est juste sous l'écran
                // Les deux mouvements s'additionnent : la page suivante monte avant la fin du départ
                const offset = from + (mid - from) * EASE_LEAVE(clamp01(t / leave)) + (to - mid) * EASE_PANEL(clamp01((t - arriveAt) / arrive));
                setInnerY(-offset);
                // Trame du bas vers le haut (WebGL), sinon l'image se dévoile par le bas
                const progress = clamp01(t / shader);
                if (!scrubProjectNext(container, progress) && nextBg) {
                    nextBg.style.clipPath = `inset(${((1 - progress) * 100).toFixed(2)}% 0 0 0)`;
                }
            },
            onComplete: () => {
                passage.done = true;
                apply();
                barba.go(href);
            },
        });
    };

    const onNextClick = (event) => {
        event.preventDefault();
        startPassage();
    };

    nextBlock?.addEventListener('click', onNextClick);
    window.addEventListener('wheel', onWheel, { passive: true });
    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('touchend', onTouchEnd, { passive: true });
    gsap.ticker.add(tick);

    teardown = () => {
        sync = null;
        nextBlock?.removeEventListener('click', onNextClick);
        resizeObserver.disconnect();
        window.removeEventListener('resize', measure);
        window.removeEventListener('wheel', onWheel);
        window.removeEventListener('touchstart', onTouchStart);
        window.removeEventListener('touchmove', onTouchMove);
        window.removeEventListener('touchend', onTouchEnd);
        gsap.ticker.remove(tick);
    };
}

/** À appeler après avoir placé le scroll d'un coup : la page s'y met sans rattrapage. */
export function syncProjectScroll() {
    sync?.();
}

/**
 * Stoppe le scroll projet et libère la hauteur du body SANS toucher aux
 * positions : la transition de sortie les anime elle-même.
 */
export function stopProjectScroll() {
    teardown?.();
    teardown = null;
    document.body.style.height = '';
}
