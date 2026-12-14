import gsap from 'gsap';
import { measureCarousel, sliderZoomRest } from '../home-slider.js';
import { readSliderState } from '../slider-state.js';
import { settleProjectBackground } from '../project-background.js';
import { OVERLAY_LIGHT, outroProjectPage, prepareHomePage, introHomePage } from './utils.js';

/**
 * Transition: Project Detail → Home
 *
 * Mode slider   : le panneau se referme → l'interface de la home réapparaît
 * Mode carrousel: le panneau se referme → le fond du projet rétrécit à la
 *                 taille d'un slide du carrousel → la home s'affiche avec le
 *                 carrousel déjà en place
 */
export default {
    name: 'project-detail-to-home',
    from: { namespace: ['project-detail'] },
    to: { namespace: ['home'] },

    async leave({ current }) {
        const container = current.container;
        const projectBg = container.querySelector('.project-bg');
        const returningToCarousel = readSliderState().mode === 'carousel';

        const tl = gsap.timeline();

        // En mode slider, About / Contact restent en place : seul "Back" disparaît.
        // En mode carrousel, la home n'affiche pas ces liens : tous disparaissent.
        const links = container.querySelectorAll(returningToCarousel ? '.transition-link' : '.back-link');
        tl.to(links, { opacity: 0, y: -10, duration: 0.2, ease: 'power2.in' }, 0);

        tl.add(outroProjectPage(container), 0.1);

        // L'image retrouve le voile clair de la home
        tl.to(container.querySelectorAll('.project-bg__overlay'), { backgroundColor: OVERLAY_LIGHT, duration: 0.5, ease: 'power2.out' }, '<');

        // La vague se calme avant le changement de page : l'image passe ensuite
        // de la page projet à la home sans saut, et la home la relance en douceur
        const settle = settleProjectBackground(container, 0.6);
        if (settle) tl.add(settle, 0.1);

        // Retour au slider : l'image prend le léger agrandissement qu'elle a dans la home
        const image = projectBg?.querySelector('img');
        if (!returningToCarousel && image) {
            tl.to(image, { scale: sliderZoomRest(), duration: 0.6, ease: 'power2.inOut' }, 0.1);
        }

        if (returningToCarousel && projectBg) {
            // `inset: 0` + `margin: auto` gardent le bloc centré pendant qu'il rétrécit
            const { width, height } = measureCarousel(container);
            tl.set(projectBg, { margin: 'auto' });
            tl.to(projectBg, { width, height, duration: 0.6, ease: 'power3.inOut' }, '>-0.15');
        }

        await tl;
    },

    beforeEnter({ next }) {
        // Slider et infos masqués ; les liens et la ligne restent en place
        prepareHomePage(next.container, { nav: false, line: false, section: true });
    },

    afterEnter({ current, next }) {
        // Les deux lignes se superposent pendant le fondu : celle du projet s'efface
        gsap.to(current.container.querySelectorAll('.progress-back'), { opacity: 0, duration: 0.5, ease: 'power2.out' });
        return introHomePage(next.container, { nav: false, line: false, section: true });
    },
};
