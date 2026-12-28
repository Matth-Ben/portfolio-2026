import gsap from 'gsap';
import { initPageContent } from '../animations.js';
import { animateTextOut } from '../text-animations.js';
import { readSliderState, writeSliderState } from '../slider-state.js';
import { resetScroll } from '../lenis.js';
import { getProjectOffset, initProjectScroll, stopProjectScroll } from '../project.js';
import { initHomeSlider, getHomeSlider } from '../home-slider.js';
import { initProjectBackground, playProjectOpen } from '../project-background.js';
import { PANEL_CONFIG, closePanelInstant, closePanel, isPanelClosed, openPanel, resetPanel } from './panel.js';
import { hideHomeUI, animateHomeUIIn } from '../home-ui.js';
import { prepareCaseReveal, playCaseReveal, CASE_REVEAL_DELAY } from '../case-reveal.js';
import { initCoverParallax } from '../cover-parallax.js';
import { initSidebarPage, releaseSidebarPage } from '../sidebar-page.js';
import { prepareAboutPhoto, playAboutPhoto, hideAboutPhoto } from '../about-photo.js';
import { prepareContactMail, initContactMail, hideContactMail } from '../contact-mail.js';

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
    // Photo d'À propos : masquée, son canvas se prépare pendant ce temps
    const photo = prepareAboutPhoto(container);
    // Adresse e-mail de Contact (curseur) : masquée
    prepareContactMail(container);

    gsap.set(container.querySelectorAll('.transition-link'), { opacity: 0, yPercent: 100 });
    gsap.set(container.querySelectorAll('.progress-back'), { scaleX: 0, opacity: 0 });

    // En venant d'un projet, "Back" y retourne ; sinon il ramène à la home
    if (backLink) backLink.setAttribute('href', state.projectUrl || '/');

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

    // Image de la bande en WebGL : elle ondule comme celles de la home
    initProjectBackground(container);
    await photo;
}

/**
 * Entrée d'une page sidebar : lien, ligne, puis textes (et, après le titre,
 * la photo d'À propos ou l'adresse e-mail de Contact) ; survol de la bande actif.
 */
export function introSidebarPage(container, namespace) {
    const { origin } = SIDES[namespace];
    const tl = gsap.timeline();
    initSidebarPage(container, namespace);

    tl.to(container.querySelectorAll('.transition-link'), { opacity: 1, yPercent: 0, duration: 0.4, stagger: 0.1, ease: 'power2.out' }, 0);
    tl.fromTo(
        container.querySelectorAll('.progress-back'),
        { scaleX: 0, opacity: 0, transformOrigin: `${origin} center` },
        { scaleX: 1, opacity: 1, duration: 0.6, ease: 'power2.out' },
        0
    );

    initPageContent(container, { delay: 0.15 });
    playAboutPhoto(container, { delay: 0.55 });
    initContactMail(container);
    return tl;
}

/** Sortie d'une page sidebar : textes, photo ou adresse, lien et ligne en même temps. */
export function outroSidebarPage(container, namespace) {
    const { origin } = SIDES[namespace];
    const tl = gsap.timeline();
    releaseSidebarPage();
    const fadeElements = container.querySelectorAll('.fade-in');
    const photo = hideAboutPhoto(container);
    const mail = hideContactMail(container);

    tl.add(animateTextOut(container, { duration: 0.4, stagger: 0.02 }), 0);
    if (photo) tl.add(photo, 0);
    if (mail) tl.add(mail, 0);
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
export function shrinkToSidebar(element, namespace, { fixed = false, duration = 0.8, ease = 'power3.inOut' } = {}) {
    const { width, height } = getSidebarSize();
    const vars = {
        width,
        height,
        [SIDES[namespace].edge]: `calc(100% - ${width})`,
        duration,
        ease,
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
 * repartirait d'un point. Largeur et hauteur de départ sont donc explicites :
 * celles de la bande à l'écran, glissement du survol compris (sidebar-page.js).
 * Le bord, lui, est un `calc()` : GSAP le lit correctement tout seul (style
 * calculé), mais pas quand on le lui passe comme valeur de départ.
 */
export function expandSidebar(container, namespace, { duration = 0.8, ease = 'power3.inOut' } = {}) {
    const section = container.querySelector('.transition-section');
    const rect = section?.getBoundingClientRect();
    const { width, height } = rect?.width ? { width: rect.width, height: rect.height } : getSidebarSize();
    return gsap.fromTo(
        section,
        { width, height },
        {
            width: '100%',
            height: '100%',
            [SIDES[namespace].edge]: 0,
            duration,
            ease,
        }
    );
}

// ==========================================
// Pages projet
// ==========================================

/**
 * Prépare une page projet avant son affichage.
 * @param {{ panelClosed?: boolean, linksHidden?: boolean, lightOverlay?: boolean, zoom?: number }} options
 *        panelClosed  : le panneau de contenu part fermé, réduit à la ligne (il se
 *                       déroulera à l'intro)
 *        linksHidden  : les liens de navigation partent masqués
 *        lightOverlay : l'image part avec le voile clair de la page précédente
 *        zoom         : agrandissement de départ de l'image de fond
 */
export function prepareProjectPage(container, { panelClosed = false, linksHidden = false, lightOverlay = false, zoom } = {}) {
    const mainProject = container.querySelector('.mainProject');
    const panel = container.querySelector('.progress-project');
    const background = container.querySelector('.project-bg');
    const overlay = container.querySelector('.project-bg__overlay');

    if (zoom !== undefined) {
        const image = background?.querySelector('.project-bg__mask > img');
        if (image) gsap.set(image, { scale: zoom });
    }

    // Fond WebGL (vague façon tissu) : il reprend le canvas dès que son image est prête
    initProjectBackground(container);

    // Le slider de la home se cale sur ce projet : au retour, l'image de fond
    // et le slide actif sont les mêmes (y compris en arrivant directement ici)
    const sliderIndex = parseInt(background?.dataset.sliderIndex, 10);
    if (sliderIndex >= 0) {
        writeSliderState({ index: sliderIndex, image: background.querySelector('img')?.getAttribute('src') });
    }

    if (mainProject) gsap.set(mainProject, { y: getProjectOffset(container) });

    if (panelClosed) closePanelInstant(panel);

    // Titre, petits textes et images partent cachés : ils apparaissent pendant
    // la descente du panneau (case-reveal.js). Panneau déjà ouvert (projet
    // suivant) : seules les images des blocs apparaîtront, au scroll.
    prepareCaseReveal(container, { head: panelClosed });
    initCoverParallax(container);

    if (linksHidden) {
        gsap.set(container.querySelectorAll('.transition-link'), { opacity: 0, yPercent: -100 });
        gsap.set(container.querySelectorAll('.progress-back'), { scaleX: 0, transformOrigin: 'left center' });
    } else {
        // Seul "Back" est nouveau quand on vient de la home
        gsap.set(container.querySelectorAll('.back-link'), { opacity: 0, y: -10 });
    }

    if (lightOverlay && overlay) gsap.set(overlay, { backgroundColor: OVERLAY_LIGHT });
}

/**
 * Entrée d'une page projet (prototype) : l'image grossit avec la vague tissu,
 * le panneau se déroule depuis la ligne (bord ondulé), "Back" apparaît.
 * Le scroll n'est actif qu'une fois le panneau ouvert.
 * @param {{ panelDelay?: number }} options - attente avant la descente du panneau (s)
 */
export function introProjectPage(container, { panelDelay = PANEL_CONFIG.delay } = {}) {
    const panel = container.querySelector('.progress-project');
    const tl = gsap.timeline();

    resetScroll();
    playProjectOpen(container);

    tl.to(container.querySelectorAll('.transition-link'), { opacity: 1, y: 0, yPercent: 0, duration: 0.5, stagger: 0.08, ease: 'power2.inOut' }, 0.2);
    tl.to(container.querySelectorAll('.progress-back'), { scaleX: 1, duration: 0.6, ease: 'power2.out' }, 0);
    tl.to(container.querySelectorAll('.project-bg__overlay'), { backgroundColor: OVERLAY_DARK, duration: 0.6, ease: 'power2.out' }, 0);

    if (isPanelClosed(panel)) {
        tl.add(openPanel(panel, { delay: panelDelay }), 0);
        tl.add(() => initProjectScroll(container));
        // Les textes apparaissent peu après le début de la descente du panneau
        playCaseReveal(container, { delay: panelDelay + CASE_REVEAL_DELAY });
    } else {
        initProjectScroll(container);
        playCaseReveal(container);
    }

    initPageContent(container);
    return tl;
}

/**
 * Sortie d'une page projet (prototype) : retour en haut de la page si on a
 * scrollé, puis le panneau remonte dans la ligne.
 * `tl.data.closeAt` : instant (s) où le panneau commence à remonter.
 * @returns {gsap.core.Timeline}
 */
export function outroProjectPage(container) {
    const mainProject = container.querySelector('.mainProject');
    const panel = container.querySelector('.progress-project');
    const inner = container.querySelector('.project-content-inner');
    const tl = gsap.timeline();

    stopProjectScroll();
    resetPanel(panel);

    const offset = getProjectOffset(container);
    const scrolled =
        (mainProject && Math.abs(gsap.getProperty(mainProject, 'y') - offset) > 2) ||
        (inner && Math.abs(gsap.getProperty(inner, 'y')) > 2);

    if (scrolled) {
        if (inner) tl.to(inner, { y: 0, duration: 0.5, ease: 'power2.inOut' }, 0);
        if (mainProject) tl.to(mainProject, { y: offset, duration: 0.5, ease: 'power2.inOut' }, 0);
    }

    const closeAt = scrolled ? 0.5 : 0;
    if (panel) tl.add(closePanel(panel), closeAt);
    tl.data = { closeAt };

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

/**
 * Retour sur la home depuis une page dont l'image est déjà à la place de la
 * sienne (projet, À propos / Contact) : la home s'affiche d'un coup, sans
 * fondu, dans la frame où ses images sont dessinées en WebGL. Jusque-là, la
 * page quittée continue de dessiner la sienne, avec sa vague : aucun flash.
 * @returns {Promise<boolean>} true si la home est affichée (sinon : fondu à l'intro)
 */
export async function showHomeWhenReady(container) {
    const slider = getHomeSlider();
    if (!slider || !(await slider.whenGLReady())) return false;
    const section = container.querySelector('.mainHome');
    if (section) gsap.set(section, { opacity: 1 });
    return true;
}

/**
 * Entrée de la home : interface, puis démarrage du défilement automatique.
 * @param {{ retractBar?: boolean }} ui - voir animateHomeUIIn ; retractBar : la
 *        barre est pleine (retour d'un projet), elle se replie avant de repartir
 */
export async function introHomePage(container, { retractBar = false, ...ui } = {}) {
    resetScroll();
    await animateHomeUIIn(container, ui);
    getHomeSlider()?.start({ retractBar });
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
export function introPage(namespace, container, options = {}) {
    if (namespace === 'home') return introHomePage(container);
    if (isSidebarPage(namespace)) return introSidebarPage(container, namespace);
    if (namespace === 'project-detail') return introProjectPage(container, options);
    initPageContent(container);
    return undefined;
}
