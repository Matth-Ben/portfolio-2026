import barba from '@barba/core';

import homeToAbout from './transitions/home-to-about.js';
import aboutToHome from './transitions/about-to-home.js';
import homeToContact from './transitions/home-to-contact.js';
import contactToHome from './transitions/contact-to-home.js';
import homeToProjectDetail from './transitions/home-to-project-detail.js';
import projectDetailToHome from './transitions/project-detail-to-home.js';
import projectDetailToAbout from './transitions/project-detail-to-about.js';
import projectDetailToContact from './transitions/project-detail-to-contact.js';
import aboutToProjectDetail from './transitions/about-to-project-detail.js';
import contactToProjectDetail from './transitions/contact-to-project-detail.js';
import projectToProject from './transitions/project-to-project.js';
import defaultTransition from './transitions/default.js';

import { cleanupScrollTriggers, initPageContent } from './animations.js';
import { cleanupTextAnimations } from './text-animations.js';
import { cleanupVideos } from './videos.js';
import { destroyHomeSlider } from './home-slider.js';
import { stopProjectScroll } from './project.js';
import { destroyProjectBackground } from './project-background.js';
import { destroyCaseReveal } from './case-reveal.js';
import { destroySidebarPage } from './sidebar-page.js';
import { destroyAboutPhoto } from './about-photo.js';
import { destroyContactMail } from './contact-mail.js';
import { updateLangSwitch } from './i18n.js';
import { langFromPath } from '../i18n/index.js';

/**
 * Initialise Barba.js.
 *
 * Cycle d'une navigation (identique pour toutes les transitions) :
 *   leave        l'ancienne page s'anime vers l'état commun aux deux pages
 *   beforeEnter  la nouvelle page est dans le DOM, par-dessus : on pose ses
 *                états initiaux (preparePage ou équivalent)
 *   afterEnter   animation d'entrée ; l'ancienne page est retirée à la fin
 *   after        nettoyage de l'ancienne page (ci-dessous)
 *
 * Les hooks globaux s'exécutent avant ceux de la transition.
 */
export function initBarba() {
    barba.init({
        debug: false,
        timeout: 8000,
        // Une navigation à la fois : les clics pendant une transition sont ignorés
        preventRunning: true,

        // Du plus spécifique au plus général : la transition par défaut couvre
        // tout couple de pages sans transition dédiée
        transitions: [
            homeToAbout,
            aboutToHome,
            homeToContact,
            contactToHome,
            homeToProjectDetail,
            projectDetailToHome,
            projectDetailToAbout,
            projectDetailToContact,
            aboutToProjectDetail,
            contactToProjectDetail,
            projectToProject,
            defaultTransition,
        ],
    });

    barba.hooks.beforeEnter(() => {
        // L'ancienne page a fini de sortir : ses déclencheurs de scroll ne
        // doivent plus réagir pendant que la nouvelle s'installe
        cleanupScrollTriggers();
    });

    barba.hooks.after(({ current, next }) => {
        // L'ancien conteneur vient de quitter le DOM
        cleanupTextAnimations(current.container);
        cleanupVideos(current.container);
        if (current.namespace === 'home' && next.namespace !== 'home') destroyHomeSlider();
        if (current.namespace === 'project-detail' && next.namespace !== 'project-detail') stopProjectScroll();
        // Fond WebGL d'une page projet ou de la bande d'À propos / Contact (sans effet ailleurs)
        destroyProjectBackground(current.container);
        destroyCaseReveal(current.container);
        // Bande d'À propos / Contact (survol), photo d'À propos, adresse de Contact
        destroySidebarPage(current.container);
        destroyAboutPhoto(current.container);
        destroyContactMail(current.container);

        // Filet de sécurité : sans effet si la transition a déjà animé le contenu
        initPageContent(next.container);

        // Langue de la page affichée (un retour arrière peut ramener une page
        // dans l'autre langue), puis sélecteur FR / EN à jour
        document.documentElement.lang = langFromPath(window.location.pathname);
        updateLangSwitch();

        if (import.meta.env.DEV) window.refreshTextAnimationDebugger?.();
    });
}
