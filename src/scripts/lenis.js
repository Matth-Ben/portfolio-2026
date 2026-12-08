import Lenis from 'lenis';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

let lenis = null;

// Un seul callback de ticker pour toute la durée de vie de la page :
// il lit la variable `lenis` courante, donc aucune fuite si l'instance change.
const raf = (time) => lenis?.raf(time * 1000);

/**
 * Initialise Lenis pour un scroll fluide (idempotent).
 */
export function initLenis() {
    if (lenis) return lenis;

    lenis = new Lenis({
        duration: 1.2,
        easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
        orientation: 'vertical',
        smoothWheel: true,
        wheelMultiplier: 1,
        touchMultiplier: 2,
    });

    // Synchroniser Lenis avec GSAP ScrollTrigger
    lenis.on('scroll', ScrollTrigger.update);

    gsap.ticker.add(raf);
    gsap.ticker.lagSmoothing(0);

    return lenis;
}

/**
 * Détruit l'instance Lenis
 */
export function destroyLenis() {
    if (!lenis) return;
    gsap.ticker.remove(raf);
    lenis.destroy();
    lenis = null;
}

/**
 * Scroll vers le haut de la page, sans animation.
 */
export function scrollToTop() {
    if (lenis) {
        lenis.scrollTo(0, { immediate: true, force: true });
    } else {
        window.scrollTo(0, 0);
    }
}

/**
 * À appeler quand la hauteur du document change (entrée / sortie d'une page
 * projet) : remet le scroll à zéro et recalcule les limites de Lenis.
 */
export function resetScroll() {
    window.scrollTo(0, 0);
    if (lenis) {
        lenis.resize();
        lenis.scrollTo(0, { immediate: true, force: true });
    }
}

/** Place le scroll à `y` sans animation (après un changement de hauteur du document). */
export function scrollToImmediate(y) {
    window.scrollTo(0, y);
    if (lenis) {
        lenis.resize();
        lenis.scrollTo(y, { immediate: true, force: true });
    }
}

/** Défile en douceur jusqu'à `y`, puis appelle `onComplete`. */
export function scrollToSmooth(y, { onComplete } = {}) {
    if (!lenis) {
        window.scrollTo({ top: y, behavior: 'smooth' });
        return;
    }
    lenis.resize();
    lenis.scrollTo(y, { duration: 1.4, onComplete });
}

/** Bloque / débloque le scroll utilisateur (pendant les transitions). */
export function lockScroll() {
    lenis?.stop();
}

export function unlockScroll() {
    lenis?.start();
}
