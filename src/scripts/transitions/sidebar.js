import gsap from 'gsap';
import { getHomeSlider, sliderZoomRest } from '../home-slider.js';
import { animateHomeUIOut } from '../home-ui.js';
import { readSliderState, writeSliderState } from '../slider-state.js';
import { resetScroll } from '../lenis.js';
import { settleProjectBackground } from '../project-background.js';
import {
    SIDES,
    OVERLAY_LIGHT,
    prepareSidebarPage,
    introSidebarPage,
    outroSidebarPage,
    shrinkToSidebar,
    expandSidebar,
    prepareHomePage,
    introHomePage,
    prepareProjectPage,
    introProjectPage,
    outroProjectPage,
} from './utils.js';

/**
 * Transitions vers / depuis les pages "sidebar" (About à droite, Contact à
 * gauche). Les deux pages partagent exactement la même chorégraphie : seul le
 * côté change, il est déduit du namespace.
 */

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
            await getHomeSlider()?.prepareLeave({ expand: true });

            const tl = gsap.timeline();
            tl.add(animateHomeUIOut(container, { lineOrigin: SIDES[namespace].origin }), 0);
            tl.add(shrinkToSidebar(container.querySelector('.mainHome'), namespace), 0.3);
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

            const tl = gsap.timeline();
            tl.add(outroSidebarPage(current.container, namespace), 0);
            tl.add(expandSidebar(current.container, namespace), 0.3);
            // L'image prend le léger agrandissement qu'elle a dans le slider de la home
            const image = current.container.querySelector('.transition-section img');
            if (image) tl.to(image, { scale: sliderZoomRest(), duration: 0.8, ease: 'power3.inOut' }, 0.3);
            await tl;
        },

        beforeEnter({ next }) {
            prepareHomePage(next.container, { section: true });
        },

        afterEnter({ next }) {
            return introHomePage(next.container, { section: true });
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
                // La bande d'À propos / Contact est immobile : la vague s'arrête
                tl.add(shrinkToSidebar(projectBg, namespace, { fixed: true }), '>-0.1');
                const settle = settleProjectBackground(container, 0.8);
                if (settle) tl.add(settle, '<');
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

/**
 * About / Contact → Projet (lien "Back" quand on venait d'un projet)
 * La bande reprend tout l'écran, puis le panneau du projet s'ouvre.
 */
export function createSidebarToProject(namespace) {
    return {
        name: `${namespace}-to-project-detail`,
        from: { namespace: [namespace] },
        to: { namespace: ['project-detail'] },

        async leave({ current }) {
            const tl = gsap.timeline();
            tl.add(outroSidebarPage(current.container, namespace), 0);
            tl.add(expandSidebar(current.container, namespace), 0.3);
            await tl;
        },

        beforeEnter({ next }) {
            prepareProjectPage(next.container, { panelClosed: true, linksHidden: true, lightOverlay: true });
        },

        afterEnter({ next }) {
            // Retour effectué : le prochain "Back" d'une page sidebar repart de zéro
            if (readSliderState().projectUrl) writeSliderState({ projectUrl: undefined });
            return introProjectPage(next.container);
        },
    };
}
