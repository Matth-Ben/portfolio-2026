import gsap from 'gsap';
import { getHomeSlider, sliderZoomRest } from '../home-slider.js';
import { animateHomeUIOut } from '../home-ui.js';
import { readSliderState, writeSliderState } from '../slider-state.js';
import { resetScroll } from '../lenis.js';
import { playProjectMotion, projectZoom, PROJECT_CONFIG } from '../project-background.js';
import { PANEL_CONFIG } from './panel.js';
import { EASE_PANEL } from '../easing.js';
import {
    SIDES,
    OVERLAY_LIGHT,
    OVERLAY_DARK,
    prepareSidebarPage,
    introSidebarPage,
    outroSidebarPage,
    shrinkToSidebar,
    expandSidebar,
    prepareHomePage,
    introHomePage,
    showHomeWhenReady,
    prepareProjectPage,
    introProjectPage,
    outroProjectPage,
} from './utils.js';

/**
 * Transitions vers / depuis les pages "sidebar" (About à droite, Contact à
 * gauche). Les deux pages partagent exactement la même chorégraphie : seul le
 * côté change, il est déduit du namespace.
 *
 * L'image de la bande ondule comme celles de la home (fond WebGL, voir
 * project-background.js). À chaque changement de taille, elle change aussi
 * d'agrandissement avec la vague tissu, comme entre la home et un projet.
 */

// Rétrécissement / agrandissement de la bande (voir shrinkToSidebar,
// expandSidebar) : même courbe que le panneau des pages projet
const BAND = { duration: 1.4, ease: EASE_PANEL };
// Le mouvement de l'image (zoom + vague) dure comme à l'ouverture d'un projet
const MOTION = { duration: PROJECT_CONFIG.open, ease: EASE_PANEL };

/** Agrandissement actuel de l'image d'un fond (page projet ou bande). */
const currentScale = (container) => {
    const image = container.querySelector('.project-bg__mask > img, .sidebar-bg > img');
    return image ? Number(gsap.getProperty(image, 'scale')) || 1 : 1;
};

/**
 * Home → About / Contact
 * Interface out → la section rétrécit en bande latérale → contenu de la page in
 */
export function createHomeToSidebar(namespace) {
    return {
        name: `home-to-${namespace}`,
        from: { namespace: ['home'] },
        to: { namespace: [namespace] },

        async leave({ current }) {
            const container = current.container;

            // Depuis la home, "Back" doit ramener à la home
            writeSliderState({ projectUrl: undefined });

            // En mode carrousel, le slide actif reprend d'abord tout l'écran
            const slider = getHomeSlider();
            await slider?.prepareLeave({ keepZoom: true, keepWave: true });

            const tl = gsap.timeline();
            tl.add(animateHomeUIOut(container, { lineOrigin: SIDES[namespace].origin }), 0);
            tl.add(shrinkToSidebar(container.querySelector('.mainHome'), namespace, BAND), 0.2);
            // L'image revient au cadrage exact avec la vague pendant qu'elle
            // rétrécit ; la bande reprend la fin de la vague
            tl.add(() => {
                if (!slider) return;
                const motion = playProjectMotion({
                    from: slider.activeZoom,
                    to: 1,
                    ...MOTION,
                    target: (values) => slider.setActiveZoom(values.scale),
                });
                slider.adoptPulse(motion);
            }, 0);
            await tl;
        },

        beforeEnter({ next }) {
            return prepareSidebarPage(next.container);
        },

        afterEnter({ next }) {
            introSidebarPage(next.container, namespace);
        },
    };
}

/**
 * About / Contact → Home
 * Textes et lien out → la bande reprend tout l'écran → interface de la home in
 */
export function createSidebarToHome(namespace) {
    return {
        name: `${namespace}-to-home`,
        from: { namespace: [namespace] },
        to: { namespace: ['home'] },

        async leave({ current }) {
            // La bande reprend tout l'écran : la home revient en mode slider
            writeSliderState({ mode: 'slider', projectUrl: undefined });

            const container = current.container;
            const tl = gsap.timeline();
            tl.add(outroSidebarPage(container, namespace), 0);
            tl.add(expandSidebar(container, namespace, BAND), 0.2);
            // L'image prend le léger agrandissement qu'elle a dans le slider de la
            // home, avec la vague, qui s'éteint quand la home prend le relais
            tl.add(() => playProjectMotion({ from: currentScale(container), to: sliderZoomRest(), duration: BAND.duration + 0.2, ease: EASE_PANEL, followThrough: false }), 0);
            await tl;
        },

        async beforeEnter({ next }) {
            prepareHomePage(next.container, { section: true });
            shown = await showHomeWhenReady(next.container);
        },

        afterEnter({ next }) {
            return introHomePage(next.container, { section: !shown });
        },
    };
}

/**
 * Projet → About / Contact
 * Le panneau se referme, puis le fond du projet rétrécit en bande latérale.
 */
export function createProjectToSidebar(namespace) {
    return {
        name: `project-detail-to-${namespace}`,
        from: { namespace: ['project-detail'] },
        to: { namespace: [namespace] },

        async leave({ current }) {
            const container = current.container;
            const projectBg = container.querySelector('.project-bg');
            const image = projectBg?.querySelector('img');

            // L'image du projet devient celle de la bande, et "Back" reviendra ici.
            // (Barba a déjà changé l'URL de la fenêtre : on lit celle de la page quittée)
            writeSliderState({
                projectUrl: current.url.path,
                ...(image && { image: image.getAttribute('src') }),
            });

            const tl = gsap.timeline();
            tl.to(container.querySelectorAll('.transition-link'), { opacity: 0, yPercent: 100, duration: 0.3, stagger: 0.05, ease: 'power2.in' }, 0);
            tl.add(outroProjectPage(container), 0.1);
            tl.to(container.querySelector('.mainProject'), { opacity: 0, duration: 0.3, ease: 'power2.in' }, '>-0.15');

            if (projectBg) {
                // L'image rétrécit en bande et revient au cadrage exact avec la
                // vague ; la bande d'À propos / Contact reprend la fin de la vague
                tl.add(shrinkToSidebar(projectBg, namespace, { fixed: true, ...BAND }), '>-0.1');
                tl.add(() => playProjectMotion({ from: currentScale(container), to: 1, ...MOTION }), '<');
                tl.to(projectBg.querySelector('.project-bg__overlay'), { backgroundColor: OVERLAY_LIGHT, duration: 0.6, ease: 'power2.out' }, '<');
            }

            await tl;
        },

        beforeEnter({ next }) {
            return prepareSidebarPage(next.container);
        },

        afterEnter({ next }) {
            resetScroll();
            introSidebarPage(next.container, namespace);
        },
    };
}

// Instant du clic : le panneau du projet descend PANEL_CONFIG.delay s plus tard
let openedAt = 0;
// Retour sur la home : déjà affichée (WebGL prêt), pas de fondu à l'intro
let shown = false;

/**
 * About / Contact → Projet (lien "Back" quand on venait d'un projet)
 * Comme depuis la home : dès le clic, l'image grossit (×1,3) avec la vague
 * tissu et s'assombrit, pendant que la bande reprend tout l'écran ; le
 * panneau du projet se déroule ensuite depuis la ligne, bord ondulé.
 */
export function createSidebarToProject(namespace) {
    return {
        name: `${namespace}-to-project-detail`,
        from: { namespace: [namespace] },
        to: { namespace: ['project-detail'] },

        async leave({ current }) {
            const container = current.container;
            openedAt = performance.now();
            playProjectMotion({ from: currentScale(container), to: projectZoom(), ...MOTION });

            const tl = gsap.timeline();
            tl.add(outroSidebarPage(container, namespace), 0);
            tl.add(expandSidebar(container, namespace, BAND), 0.1);
            tl.to(container.querySelectorAll('.sidebar-bg > .absolute'), { backgroundColor: OVERLAY_DARK, duration: 0.6, ease: 'power2.out' }, 0);
            await tl;
        },

        beforeEnter({ next }) {
            prepareProjectPage(next.container, { panelClosed: true, linksHidden: true });
        },

        afterEnter({ next }) {
            // Retour effectué : le prochain "Back" d'une page sidebar repart de zéro
            if (readSliderState().projectUrl) writeSliderState({ projectUrl: undefined });
            const elapsed = (performance.now() - openedAt) / 1000;
            return introProjectPage(next.container, { panelDelay: Math.max(0, PANEL_CONFIG.delay - elapsed) });
        },
    };
}
