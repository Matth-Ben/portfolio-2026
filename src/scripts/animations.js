import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { initTextAnimations } from './text-animations.js';
import { initVideos } from './videos.js';

gsap.registerPlugin(ScrollTrigger);

// ScrollTriggers créés par initPageAnimations (les seuls que l'on nettoie ici :
// le scroll des pages projet gère son propre cycle de vie dans project.js)
let fadeTriggers = [];

/**
 * Initialise les animations GSAP des éléments `.fade-in` d'un conteneur.
 * Les éléments déjà visibles apparaissent en cascade, les autres au scroll.
 * @param {ParentNode} [root=document]
 */
export function initPageAnimations(root = document) {
    const scope = root || document;
    const fadeElements = scope.querySelectorAll('.fade-in');
    let visibleIndex = 0;

    fadeElements.forEach((el) => {
        const isInViewport = el.getBoundingClientRect().top < window.innerHeight * 0.85;

        if (isInViewport) {
            gsap.fromTo(
                el,
                { opacity: 0, y: 30 },
                { opacity: 1, y: 0, duration: 0.6, delay: visibleIndex++ * 0.1, ease: 'power2.out' }
            );
            return;
        }

        const tween = gsap.fromTo(
            el,
            { opacity: 0, y: 30 },
            {
                opacity: 1,
                y: 0,
                duration: 0.6,
                ease: 'power2.out',
                scrollTrigger: {
                    trigger: el,
                    start: 'top 85%',
                    end: 'top 20%',
                    toggleActions: 'play none none reverse',
                },
            }
        );
        if (tween.scrollTrigger) fadeTriggers.push(tween.scrollTrigger);
    });
}

/**
 * Nettoie les ScrollTriggers des animations `.fade-in`
 */
export function cleanupScrollTriggers() {
    fadeTriggers.forEach((trigger) => trigger.kill());
    fadeTriggers = [];
}

// Conteneurs dont le contenu a déjà été initialisé (évite les doubles init)
const initialized = new WeakSet();

/**
 * Point d'entrée unique pour animer le contenu d'une page (textes découpés,
 * éléments `.fade-in`, vidéos en lecture automatique). Sans effet si le conteneur a déjà été initialisé.
 * @param {HTMLElement} container - Conteneur Barba de la page
 * @param {{ delay?: number }} [options]
 */
export function initPageContent(container, { delay = 0 } = {}) {
    if (!container || initialized.has(container)) return;
    initialized.add(container);

    initPageAnimations(container);
    initTextAnimations(container, { delay });
    initVideos(container);
}
