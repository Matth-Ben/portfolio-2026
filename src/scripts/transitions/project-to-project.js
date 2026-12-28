import gsap from 'gsap';
import { initPageContent } from '../animations.js';
import { lockScroll, scrollToImmediate, unlockScroll } from '../lenis.js';
import { getProjectOffset, initProjectScroll, stopProjectScroll, syncProjectScroll } from '../project.js';
import { prepareProjectPage } from './utils.js';
import { adoptCoverVideos, continueCoverReveal, playCaseReveal, takeNextCover } from '../case-reveal.js';
import { projectZoom } from '../project-background.js';

/**
 * Transition : Projet → Projet suivant
 * Le mouvement se fait sur la page actuelle (voir `initProjectScroll`) : la
 * trame remplace l'image de fond par celle du projet suivant, et le haut de
 * sa page remonte jusqu'à sa place. Arrivé là, l'écran est identique au haut
 * de la page suivante : on remplace la page sans animation, la navigation en haut.
 */
export default {
    name: 'project-to-project',
    from: { namespace: ['project-detail'] },
    to: { namespace: ['project-detail'] },
    sync: true,

    leave() {
        // L'élan du scroll (molette, trackpad) s'arrête net : il ne doit pas se
        // reporter sur la page suivante
        lockScroll();
        stopProjectScroll();
    },

    enter({ current, next }) {
        const container = next.container;
        const carry = takeNextCover(current.container);
        adoptCoverVideos(current.container, container);
        // Même agrandissement d'image que la page quittée
        prepareProjectPage(container, { zoom: projectZoom() });
        // L'image principale continue l'apparition commencée dans l'aperçu
        continueCoverReveal(container, carry);
        // Même état que l'aperçu : navigation en haut, contenu au début
        gsap.set(container.querySelector('.mainProject'), { y: 0 });
        gsap.set(container.querySelectorAll('.back-link'), { opacity: 1, y: 0 });
    },

    afterEnter({ next }) {
        const container = next.container;
        // Le scroll se place là où la navigation est en haut (fin de la phase 1)
        initProjectScroll(container);
        scrollToImmediate(getProjectOffset(container));
        syncProjectScroll();
        initPageContent(container);
        // Images des blocs : trame à leur entrée dans l'écran (l'en-tête est
        // déjà là, identique à l'aperçu)
        playCaseReveal(container);

        // Court temps mort : les impulsions de molette déjà en route sont
        // ignorées, le défilement reprend ensuite normalement
        setTimeout(unlockScroll, 350);
    },
};
