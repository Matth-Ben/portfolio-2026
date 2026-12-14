import gsap from 'gsap';
import { initPageContent } from '../animations.js';
import { animateTextOut } from '../text-animations.js';
import { readSliderState, writeSliderState } from '../slider-state.js';
import { resetScroll } from '../lenis.js';
import { getProjectOffset, initProjectScroll, stopProjectScroll } from '../project.js';
import { initHomeSlider, getHomeSlider } from '../home-slider.js';
import { initProjectBackground, playProjectArrival } from '../project-background.js';
import { hideHomeUI, animateHomeUIIn } from '../home-ui.js';
import { url } from '../i18n.js';

/**
 * Briques partagées par les transitions Barba.
 *
 * Trois familles de pages :
 * - home            : slider plein écran (home-slider.js / home-ui.js)
 * - about, contact  : pages "sidebar" — l'image devient une bande latérale
 * - project-detail  : image de fond + panneau de contenu qui défile
 *
 * Chaque famille expose une préparation (états initiaux, avant que la page
 * soit visible) et une intro (animation d'entrée). Le premier chargement et
 * toutes les transitions passent par ces mêmes fonctions.
 */

// ==========================================
// Pages sidebar (About / Contact)
// ==========================================

/**
 * Dimensions de la bande, lues dans le CSS (`--sidebar-width`,
 * `--sidebar-height`) : le CSS reste la seule source de vérité, et la bande
 * est plus étroite en mobile.
 */
function getSidebarSize() {
    const styles = getComputedStyle(document.documentElement);
    return {
        width: styles.getPropertyValue('--sidebar-width').trim() || '7.8rem',
        height: styles.getPropertyValue('--sidebar-height').trim() || '90%',
    };
}

/**
 * Côté de la bande selon la page.
 * - edge   : propriété CSS animée pour pousser la bande contre son bord
 * - origin : côté d'où part la ligne horizontale
 */
export const SIDES = {
    about: { edge: 'left', origin: 'right' }, // bande à droite
    contact: { edge: 'right', origin: 'left' }, // bande à gauche
};

export const isSidebarPage = (namespace) => namespace in SIDES;

/** Overlays des images : mêmes valeurs que les classes Tailwind du balisage. */
export const OVERLAY_LIGHT = 'rgba(0, 0, 0, 0.2)'; // #00000033 — home, sidebar
export const OVERLAY_DARK = 'rgba(0, 0, 0, 0.4)'; // #00000066 — page projet
export const OVERLAY_DARK_ALPHA = 0.4;

/**
 * Prépare une page sidebar avant son affichage : image du slide courant,
 * destination du lien "Back", éléments d'interface masqués.
 * La bande reste invisible tant que son image n'est pas décodée.
 */
export async function prepareSidebarPage(container) {
    const state = readSliderState();
    const section = container.querySelector('.transition-section');
    const image = container.querySelector('#transition-image');
    const backLink = container.querySelector('.transition-section .transition-link');

    gsap.set(container.querySelectorAll('.transition-link'), { opacity: 0, yPercent: 100 });
    gsap.set(container.querySelectorAll('.progress-back'), { scaleX: 0, opacity: 0 });

    // En venant d'un projet, "Back" y retourne ; sinon il ramène à la home
    if (backLink) backLink.setAttribute('href', url(state.projectUrl || '/'));

    if (image && state.image && image.getAttribute('src') !== state.image) {
        if (section) gsap.set(section, { autoAlpha: 0 });
        image.src = state.image;
        try {
            await image.decode();
        } catch {
            /* image introuvable : on affiche la bande quand même */
        }
        if (section) gsap.set(section, { autoAlpha: 1 });
    }
}

/** Entrée d'une page sidebar : lien, ligne, puis textes. */
export function introSidebarPage(container, namespace) {
    const { origin } = SIDES[namespace];
    const tl = gsap.timeline();

    tl.to(container.querySelectorAll('.transition-link'), { opacity: 1, yPercent: 0, duration: 0.4, stagger: 0.1, ease: 'power2.out' }, 0);
    tl.fromTo(
        container.querySelectorAll('.progress-back'),
        { scaleX: 0, opacity: 0, transformOrigin: `${origin} center` },
        { scaleX: 1, opacity: 1, duration: 0.6, ease: 'power2.out' },
        0
    );

    initPageContent(container, { delay: 0.15 });
    return tl;
}

/** Sortie d'une page sidebar : textes, lien et ligne en même temps. */
export function outroSidebarPage(container, namespace) {
    const { origin } = SIDES[namespace];
    const tl = gsap.timeline();
    const fadeElements = container.querySelectorAll('.fade-in');

    tl.add(animateTextOut(container, { duration: 0.4, stagger: 0.02 }), 0);
    if (fadeElements.length) {
        tl.to(fadeElements, { opacity: 0, y: 20, duration: 0.3, stagger: 0.05, ease: 'power2.in' }, 0);
    }
    tl.to(container.querySelectorAll('.transition-link'), { opacity: 0, yPercent: 100, duration: 0.3, ease: 'power2.in' }, 0.1);
    tl.to(
        container.querySelectorAll('.progress-back'),
        { scaleX: 0, opacity: 0, transformOrigin: `${origin} center`, duration: 0.3, ease: 'power2.in' },
        0.1
    );

    return tl;
}

/** Rétrécit un bloc plein écran (section home, fond projet) jusqu'à la bande. */
export function shrinkToSidebar(element, namespace, { fixed = false } = {}) {
    const { width, height } = getSidebarSize();
    const vars = {
        width,
        height,
        [SIDES[namespace].edge]: `calc(100% - ${width})`,
        duration: 0.8,
        ease: 'power3.inOut',
    };
    // Un bloc `fixed inset-0` n'est pas centré par `margin: auto` : on anime `top`
    if (fixed) vars.top = `${(100 - parseFloat(height)) / 2}%`;
    return gsap.to(element, vars);
}

/**
 * Agrandit la bande d'une page sidebar jusqu'au plein écran.
 *
 * La bande est dimensionnée en `var(--sidebar-*)` dans le balisage, et GSAP
 * ne sait pas partir d'une valeur `var()` : il la lit comme 0 et la bande
 * repartirait d'un point. Largeur et hauteur de départ sont donc explicites.
 * Le bord, lui, est un `calc()` : GSAP le lit correctement tout seul (style
 * calculé), mais pas quand on le lui passe comme valeur de départ.
 */
export function expandSidebar(container, namespace) {
    const { width, height } = getSidebarSize();
    return gsap.fromTo(
        container.querySelector('.transition-section'),
        { width, height },
        {
            width: '100%',
            height: '100%',
            [SIDES[namespace].edge]: 0,
            duration: 0.8,
            ease: 'power3.inOut',
        }
    );
}

// ==========================================
// Pages projet
// ==========================================

/**
 * Prépare une page projet avant son affichage.
 * @param {{ panelClosed?: boolean, linksHidden?: boolean, lightOverlay?: boolean }} options
 *        panelClosed  : le panneau de contenu part fermé (il s'ouvrira à l'intro)
 *        linksHidden  : les liens de navigation partent masqués
 *        lightOverlay : l'image part avec le voile clair de la page précédente
 */
export function prepareProjectPage(container, { panelClosed = false, linksHidden = false, lightOverlay = false } = {}) {
    const mainProject = container.querySelector('.mainProject');
    const panel = container.querySelector('.progress-project');
    const background = container.querySelector('.project-bg');
    const overlay = container.querySelector('.project-bg__overlay');

    // Fond WebGL (vague façon tissu) : il reprend le canvas dès maintenant
    initProjectBackground(container);

    // Le slider de la home se cale sur ce projet : au retour, l'image de fond
    // et le slide actif sont les mêmes (y compris en arrivant directement ici)
    const sliderIndex = parseInt(background?.dataset.sliderIndex, 10);
    if (sliderIndex >= 0) {
        writeSliderState({ index: sliderIndex, image: background.querySelector('img')?.getAttribute('src') });
    }

    if (mainProject) gsap.set(mainProject, { y: getProjectOffset(container) });

    if (panelClosed && panel) {
        panel.dataset.openHeight = panel.offsetHeight; // hauteur ouverte, en px
        panel.dataset.openStyle = panel.style.height; // valeur d'origine du balisage
        gsap.set(panel, { height: 0 });
    }

    if (linksHidden) {
        gsap.set(container.querySelectorAll('.transition-link'), { opacity: 0, yPercent: -100 });
        gsap.set(container.querySelectorAll('.progress-back'), { scaleX: 0, transformOrigin: 'left center' });
    } else {
        // Seul "Back" est nouveau quand on vient de la home
        gsap.set(container.querySelectorAll('.back-link'), { opacity: 0, y: -10 });
    }

    if (lightOverlay && overlay) gsap.set(overlay, { backgroundColor: OVERLAY_LIGHT });
}

/** Entrée d'une page projet : scroll, contenu et éléments masqués à la préparation. */
export function introProjectPage(container) {
    const panel = container.querySelector('.progress-project');
    const tl = gsap.timeline();

    resetScroll();
    playProjectArrival(container);

    tl.to(container.querySelectorAll('.transition-link'), { opacity: 1, y: 0, yPercent: 0, duration: 0.4, stagger: 0.08, ease: 'power2.out' }, 0);
    tl.to(container.querySelectorAll('.progress-back'), { scaleX: 1, duration: 0.6, ease: 'power2.out' }, 0);
    tl.to(container.querySelectorAll('.project-bg__overlay'), { backgroundColor: OVERLAY_DARK, duration: 0.6, ease: 'power2.out' }, 0);

    if (panel && panel.dataset.openHeight !== undefined) {
        const { openHeight, openStyle } = panel.dataset;
        delete panel.dataset.openHeight;
        delete panel.dataset.openStyle;

        tl.to(panel, { height: Number(openHeight), duration: 0.7, ease: 'power3.inOut' }, 0);
        // Le panneau retrouve sa hauteur fluide, puis le scroll se mesure dessus
        tl.add(() => {
            panel.style.height = openStyle;
            initProjectScroll(container);
        }, 0.7);
    } else {
        initProjectScroll(container);
    }

    initPageContent(container);
    return tl;
}

/**
 * Sortie d'une page projet : ramène le scroll au départ puis referme le panneau.
 * @returns {gsap.core.Timeline}
 */
export function outroProjectPage(container) {
    const mainProject = container.querySelector('.mainProject');
    const panel = container.querySelector('.progress-project');
    const inner = container.querySelector('.project-content-inner');
    const tl = gsap.timeline();

    stopProjectScroll();

    const offset = getProjectOffset(container);
    const scrolled =
        (mainProject && Math.abs(gsap.getProperty(mainProject, 'y') - offset) > 2) ||
        (inner && Math.abs(gsap.getProperty(inner, 'y')) > 2);

    if (scrolled) {
        if (inner) tl.to(inner, { y: 0, duration: 0.5, ease: 'power2.inOut' }, 0);
        if (mainProject) tl.to(mainProject, { y: offset, duration: 0.5, ease: 'power2.inOut' }, 0);
    }

    if (panel) tl.to(panel, { height: 0, duration: 0.6, ease: 'power3.inOut' }, scrolled ? 0.4 : 0);

    return tl;
}

// ==========================================
// Home
// ==========================================

/**
 * Prépare la home avant son affichage : slider (index et mode restaurés) et
 * interface masquée.
 * @param {{ nav?: boolean, line?: boolean, section?: boolean }} ui - voir hideHomeUI
 */
export function prepareHomePage(container, ui = {}) {
    initHomeSlider(container, { autoStart: false });
    hideHomeUI(container, ui);
}

/** Entrée de la home : interface, puis démarrage du défilement automatique. */
export async function introHomePage(container, ui = {}) {
    resetScroll();
    await animateHomeUIIn(container, ui);
    getHomeSlider()?.start();
    initPageContent(container);
}

// ==========================================
// Aiguillage générique (premier chargement, transition par défaut)
// ==========================================

/** États initiaux d'une page, selon son namespace. */
export function preparePage(namespace, container) {
    if (namespace === 'home') return prepareHomePage(container);
    if (isSidebarPage(namespace)) return prepareSidebarPage(container);
    if (namespace === 'project-detail') return prepareProjectPage(container, { panelClosed: true, linksHidden: true });
    return undefined;
}

/** Animation d'entrée d'une page, selon son namespace. */
export function introPage(namespace, container) {
    if (namespace === 'home') return introHomePage(container);
    if (isSidebarPage(namespace)) return introSidebarPage(container, namespace);
    if (namespace === 'project-detail') return introProjectPage(container);
    initPageContent(container);
    return undefined;
}
