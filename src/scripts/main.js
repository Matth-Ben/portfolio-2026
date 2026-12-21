import gsap from 'gsap';
import { initLenis } from './lenis.js';
import { initBarba } from './barba.js';
import { initLoader, playLoader } from './loader.js';
import { preparePage, introPage } from './transitions/utils.js';

// En développement, GSAP est accessible depuis la console (ralentir une
// animation : `gsap.globalTimeline.timeScale(0.2)`)
if (import.meta.env.DEV) window.gsap = gsap;

/**
 * Outil de réglage des animations (debug/animation-debugger.js) : ouvert avec
 * `#debug` dans l'adresse, en production aussi, et par défaut en
 * développement. Il reste ouvert pendant la visite ; `#nodebug` le ferme.
 * Son code n'est téléchargé que s'il est demandé.
 */
const DEBUG_STORAGE_KEY = 'animation-debug';

function debugRequested() {
    const { hash } = window.location;
    try {
        if (hash === '#debug') sessionStorage.setItem(DEBUG_STORAGE_KEY, 'on');
        if (hash === '#nodebug') sessionStorage.setItem(DEBUG_STORAGE_KEY, 'off');
        const saved = sessionStorage.getItem(DEBUG_STORAGE_KEY);
        if (saved) return saved === 'on';
    } catch {
        if (hash === '#debug') return true;
    }
    return import.meta.env.DEV;
}

function openDebugger() {
    return import('./debug/animation-debugger.js')
        .then(({ initAnimationDebugger }) => initAnimationDebugger())
        .catch((error) => console.error('[debug] Outil indisponible :', error));
}

window.addEventListener('hashchange', () => {
    if (window.location.hash === '#debug') openDebugger();
    else if (window.location.hash === '#nodebug') {
        import('./debug/animation-debugger.js').then(({ closeAnimationDebugger }) => closeAnimationDebugger());
    }
});

// Un nouveau tween reprend la main sur un tween en cours qui anime la même
// propriété du même élément : une transition lancée pendant une animation
// d'entrée ne peut pas entrer en conflit avec elle.
gsap.defaults({ overwrite: 'auto' });

/** Délai maximum d'attente des ressources avant de lancer le loader (ms). */
const MAX_LOAD_WAIT = 8000;

/**
 * Point d'entrée de l'application.
 *
 * Le premier chargement suit le même cycle que les transitions Barba :
 * préparation de la page (états initiaux) → révélation → animation d'entrée.
 * Seule la révélation change : le loader au lieu d'une transition.
 */
async function init() {
    // Outil de réglage : ouvert avant le loader (sa vitesse s'applique aussi au loader)
    if (debugRequested()) await openDebugger();

    const container = document.querySelector('[data-barba="container"]');
    const namespace = container?.dataset.barbaNamespace;

    // 1. États initiaux de la page, sous le loader
    const prepared = Promise.resolve(container && preparePage(namespace, container)).catch((error) => {
        console.error('[main] Préparation de la page impossible :', error);
    });

    // 2. Loader (lit l'index du slide courant, posé par la préparation)
    initLoader();

    // 3. Scroll fluide et transitions de page
    initLenis();
    initBarba();

    // 4. Le loader se joue une fois les ressources prêtes
    await Promise.all([prepared, pageLoaded()]);
    await playLoader(namespace);

    // 5. Animation d'entrée de la page. Page projet : le loader la rend dès que
    // sa carte remplit l'écran, le panneau descend aussitôt (même mouvement)
    if (container) await introPage(namespace, container, namespace === 'project-detail' ? { panelDelay: 0 } : {});

}

/** Attend l'événement `load` (styles, polices, images), avec un délai de secours. */
function pageLoaded() {
    if (document.readyState === 'complete') return Promise.resolve();

    return new Promise((resolve) => {
        window.addEventListener('load', resolve, { once: true });
        window.setTimeout(resolve, MAX_LOAD_WAIT);
    });
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
} else {
    init();
}
