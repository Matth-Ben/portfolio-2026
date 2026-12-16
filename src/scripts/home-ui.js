import gsap from 'gsap';
import { getHomeSlider } from './home-slider.js';
import { headingHide, headingIn, headingOut } from './heading.js';

/**
 * Chorégraphie de l'interface de la home (liens, titre, ligne, infos projet).
 *
 * Une seule définition de l'entrée et de la sortie, utilisée par le premier
 * chargement (après le loader) comme par toutes les transitions Barba.
 *
 * Options communes :
 * - nav  : inclure les liens About / Contact (false quand ils restent en place,
 *          par ex. entre la home et une page projet)
 * - line : inclure la ligne horizontale
 */

function getElements(container) {
    return {
        section: container.querySelector('.mainHome'),
        navLinks: Array.from(container.querySelectorAll('.mainHome nav .transition-link')),
        line: container.querySelector('.mainHome .progress-back'),
        bar: container.querySelector('.mainHome .progress-bar'),
        // Grand titre : ses lignes glissent dans leurs masques (heading.js), sans fondu
        heading: container.querySelector('.mainHome h1'),
        // Dans l'ordre d'apparition
        content: [
            container.querySelector('.project-info'),
            container.querySelector('.discover-btn'),
            ...container.querySelectorAll('.carousel-btn'),
            container.querySelector('.all-projects-btn'),
        ].filter(Boolean),
    };
}

/** En mode carrousel, les liens de navigation restent masqués par le slider. */
const navIsManagedBySlider = () => getHomeSlider()?.mode === 'carousel';

/**
 * Masque instantanément l'interface (à appeler avant que la page soit visible).
 * @param {{ nav?: boolean, line?: boolean, section?: boolean }} options
 *        section: masque aussi toute la section (slider compris)
 */
export function hideHomeUI(container, { nav = true, line = true, section = false } = {}) {
    const ui = getElements(container);

    if (section && ui.section) gsap.set(ui.section, { opacity: 0 });
    gsap.set(ui.content, { opacity: 0, y: 20 });
    headingHide(ui.heading);
    if (nav && !navIsManagedBySlider()) gsap.set(ui.navLinks, { opacity: 0, yPercent: 100 });
    if (line && ui.line) gsap.set(ui.line, { scaleX: 0, transformOrigin: 'left center' });
    if (ui.bar) gsap.set(ui.bar, { scaleX: 0, xPercent: 0, transformOrigin: 'left center' });
}

/**
 * Anime l'entrée de l'interface. Suppose qu'elle a été masquée par hideHomeUI().
 * @returns {gsap.core.Timeline}
 */
export function animateHomeUIIn(container, { nav = true, line = true, section = false } = {}) {
    const ui = getElements(container);
    const tl = gsap.timeline();

    if (section && ui.section) {
        tl.to(ui.section, { opacity: 1, duration: 0.5, ease: 'power2.out' }, 0);
    }

    if (nav && !navIsManagedBySlider() && ui.navLinks.length) {
        tl.to(ui.navLinks, { opacity: 1, yPercent: 0, duration: 0.5, stagger: 0.1, ease: 'power2.out' }, 0.1);
    }

    if (line && ui.line) {
        tl.to(ui.line, { scaleX: 1, duration: 0.8, ease: 'power2.out' }, 0.15);
    }

    // Le titre remonte ligne par ligne, fin très douce, dès le début (comme le
    // proto) ; les autres textes montent de 20 px, en cascade
    if (ui.heading) tl.add(() => headingIn(ui.heading), 0);
    if (ui.content.length) {
        tl.to(ui.content, { opacity: 1, y: 0, duration: 0.5, stagger: 0.06, ease: 'power2.out' }, 0.26);
    }

    return tl;
}

/**
 * Anime la sortie de l'interface.
 * @param {{ nav?: boolean, line?: boolean, bar?: boolean, lineOrigin?: 'left' | 'right', duration?: number }} options
 *        bar: false laisse la barre de progression (elle file jusqu'au bout vers une page projet)
 * @returns {gsap.core.Timeline}
 */
export function animateHomeUIOut(container, { nav = true, line = true, bar = true, lineOrigin = 'left', duration = 0.3 } = {}) {
    const ui = getElements(container);
    const tl = gsap.timeline();

    // Le titre descend dans ses masques, ligne par ligne
    if (ui.heading) tl.add(headingOut(ui.heading), 0);
    if (ui.content.length) {
        tl.to(ui.content, { opacity: 0, y: 20, duration, stagger: 0.03, ease: 'power2.in' }, 0);
    }

    if (bar && ui.bar) {
        gsap.killTweensOf(ui.bar);
        tl.to(ui.bar, { opacity: 0, duration: 0.2, ease: 'power2.in' }, 0);
    }

    if (line && ui.line) {
        tl.set(ui.line, { transformOrigin: `${lineOrigin} center` }, 0);
        tl.to(ui.line, { scaleX: 0, duration: 0.35, ease: 'power2.in' }, 0);
    }

    if (nav && !navIsManagedBySlider() && ui.navLinks.length) {
        tl.to(ui.navLinks, { opacity: 0, yPercent: 100, duration: 0.3, stagger: 0.05, ease: 'power2.in' }, 0.05);
    }

    return tl;
}
