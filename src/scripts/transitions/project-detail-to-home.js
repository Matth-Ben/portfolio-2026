import gsap from 'gsap';
import { getHomeSlider, measureCarousel, sliderZoomRest } from '../home-slider.js';
import { readSliderState } from '../slider-state.js';
import { playProjectClose, playProjectMotion, settleProjectBackground, PROJECT_CONFIG } from '../project-background.js';
import { EASE_PANEL } from '../easing.js';

// Retour au carrousel (inverse de l'ouverture depuis le carrousel) : le fond
// du projet rétrécit en carte juste avant la fin de la remontée du panneau,
// pendant que l'image revient au cadrage exact avec la vague
const SHRINK = { at: 0.85, duration: 0.8, ease: 'power3.inOut' };

import { OVERLAY_LIGHT, outroProjectPage, prepareHomePage, introHomePage, showHomeWhenReady } from './utils.js';

// Mouvement de l'image en cours : la carte de la home le reprend (zoom et vague)
let motion = null;
// La home est déjà affichée (WebGL prêt) : pas de fondu à l'intro
let shown = false;

/**
 * Transition: Project Detail → Home (prototype)
 * Retour en haut de la page si on a scrollé, puis le panneau remonte dans la
 * ligne (1 s) pendant que l'image revient à sa taille de la home avec la
 * vague tissu. Les textes de la home reviennent ensuite comme à l'intro, et
 * la barre, pleine, se replie avant que le défilement reprenne.
 *
 * Mode carrousel (inverse de l'ouverture depuis le carrousel) : l'image revient
 * au cadrage exact avec la vague pendant que le panneau remonte, puis le fond
 * rétrécit en carte ; la vague continue sur la carte de la home pendant que
 * ses voisines arrivent depuis les bords.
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
        tl.to(links, { opacity: 0, y: 10, duration: 0.5, ease: 'power2.inOut' }, 0);

        const outro = outroProjectPage(container);
        tl.add(outro, 0);
        const closeAt = outro.data?.closeAt ?? 0;

        // Pendant que le panneau remonte : l'image revient à sa taille de la home
        // (cadrage exact dans le carrousel) avec la vague, qui s'éteint à la fin ;
        // l'ondulation au repos s'arrête aussi, et la home la relance en douceur.
        // Le voile retrouve sa valeur de la home.
        motion = null;
        tl.to(container.querySelectorAll('.project-bg__overlay'), { backgroundColor: OVERLAY_LIGHT, duration: PROJECT_CONFIG.close, ease: 'power2.out' }, closeAt);

        if (returningToCarousel && projectBg) {
            // Un seul mouvement de l'image, de la remontée du panneau à la fin
            // du rétrécissement ; la vague continue ensuite sur la home
            const image = projectBg.querySelector('.project-bg__mask > img');
            tl.add(() => {
                // Aussi long qu'à l'ouverture : il se termine sur la carte de la home
                motion = playProjectMotion({
                    from: image ? Number(gsap.getProperty(image, 'scale')) || 1 : 1,
                    to: 1,
                    duration: PROJECT_CONFIG.open,
                    ease: EASE_PANEL,
                });
            }, closeAt);
            // `inset: 0` + `margin: auto` gardent le bloc centré pendant qu'il rétrécit
            const { width, height } = measureCarousel(container);
            tl.set(projectBg, { margin: 'auto' }, closeAt);
            tl.to(projectBg, { width, height, duration: SHRINK.duration, ease: SHRINK.ease }, closeAt + SHRINK.at);
        } else {
            tl.add(() => playProjectClose(container, { to: sliderZoomRest() }), closeAt);
            tl.add(() => settleProjectBackground(container, PROJECT_CONFIG.close), closeAt);
        }

        await tl;
    },

    async beforeEnter({ next }) {
        // Slider et infos masqués ; les liens et la ligne restent en place.
        // La barre est pleine : c'est la ligne dans laquelle le panneau est remonté.
        prepareHomePage(next.container, { nav: false, line: false, section: true });
        const slider = getHomeSlider();
        if (readSliderState().mode !== 'carousel') {
            slider?.setBarFull();
        } else if (slider) {
            // La carte reprend le mouvement de l'image (zoom et vague) là où il
            // en est, et ses voisines arrivent depuis les bords
            if (motion) {
                motion.targets.add((values) => slider.setActiveZoom(values.scale));
                slider.adoptPulse(motion);
            }
            slider.revealCarousel();
        }
        motion = null;
        shown = await showHomeWhenReady(next.container);
    },

    afterEnter({ current, next }) {
        // Les deux lignes se superposent pendant le fondu : celle du projet s'efface
        gsap.to(current.container.querySelectorAll('.progress-back'), { opacity: 0, duration: 0.5, ease: 'power2.out' });
        return introHomePage(next.container, { nav: false, line: false, section: !shown, retractBar: true });
    },
};
