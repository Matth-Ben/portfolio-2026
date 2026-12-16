import gsap from 'gsap';
import { getHomeSlider, measureCarousel, sliderZoomRest } from '../home-slider.js';
import { readSliderState } from '../slider-state.js';
import { playProjectClose, playProjectMotion, settleProjectBackground, PROJECT_CONFIG } from '../project-background.js';
import { EASE_PANEL } from '../easing.js';
import { closePanelToLine, PANEL_CONFIG } from './panel.js';
import { stopProjectScroll } from '../project.js';
import { animateHomeUIIn } from '../home-ui.js';
import { resetScroll } from '../lenis.js';
import { initPageContent } from '../animations.js';

// Retour au carrousel (inverse de l'ouverture depuis le carrousel) : le fond
// du projet rétrécit en carte juste avant la fin de la remontée du panneau,
// pendant que l'image revient au cadrage exact avec la vague
const SHRINK = { at: 0.85, duration: 0.8, ease: 'power3.inOut' };

import { OVERLAY_LIGHT, OVERLAY_DARK_ALPHA, outroProjectPage, prepareHomePage, introHomePage, showHomeWhenReady } from './utils.js';

// Retour au slider (prototype V4) : le masque de la page se referme par le haut
// et par le bas vers la ligne ; les textes de la home réapparaissent dès
// `homeIn` de la fermeture, dévoilés par le masque qui se referme. L'image
// garde le voile sombre de la page projet jusqu'à la fin de la fermeture, puis
// s'éclaircit (approche exponentielle, `dimRate` par seconde, comme le proto).
const CLOSE = { homeIn: 0.25, dim: 0.2, dimRate: 5, dimDuration: 1.2 };

// Approche exponentielle (proto : lerp(a, b, 1 - exp(-dt × rate)) à chaque
// frame), ramenée à 1 à la fin de `duration`
const expApproach = (rate, duration) => {
    const end = 1 - Math.exp(-rate * duration);
    return (p) => (1 - Math.exp(-rate * duration * p)) / end;
};

// Mouvement de l'image en cours : la carte de la home le reprend (zoom et vague)
let motion = null;
// Instant (gsap.ticker.time) où le panneau a fini de se refermer
let closeEndsAt = 0;
// La home est déjà affichée (WebGL prêt) : pas de fondu à l'intro
let shown = false;

/**
 * L'image de la home reprend le mouvement de l'image du projet (zoom et
 * vague). Le zoom n'est repris que tant qu'il change : pendant la fin de la
 * vague (follow-through), le slider garde la main sur son zoom.
 */
function handOffMotion(slider) {
    if (!slider || !motion) return;
    let last = null;
    motion.targets.add((values) => {
        if (values.scale === last) return;
        last = values.scale;
        slider.setActiveZoom(values.scale);
    });
    slider.adoptPulse(motion);
}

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

        if (!returningToCarousel) return leaveToSlider(container);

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
        if (readSliderState().mode !== 'carousel') return enterSlider(next.container);

        // Slider et infos masqués ; les liens et la ligne restent en place
        prepareHomePage(next.container, { nav: false, line: false, section: true });
        const slider = getHomeSlider();
        if (slider) {
            // La carte reprend le mouvement de l'image (zoom et vague) là où il
            // en est, et ses voisines arrivent depuis les bords
            handOffMotion(slider);
            slider.revealCarousel();
        }
        motion = null;
        shown = await showHomeWhenReady(next.container);
    },

    afterEnter({ current, next }) {
        // Les deux lignes se superposent pendant le fondu : celle du projet s'efface
        gsap.to(current.container.querySelectorAll('.progress-back'), { opacity: 0, duration: 0.5, ease: 'power2.out' });
        if (readSliderState().mode !== 'carousel') return afterEnterSlider(next.container);
        return introHomePage(next.container, { nav: false, line: false, section: !shown, retractBar: true });
    },
};

/**
 * Arrivée sur le slider, `homeIn` après le clic (prototype V4) : les textes de
 * la home reviennent tout de suite, dévoilés par le panneau qui finit de se
 * refermer au-dessus. Les images de la home restent cachées tant que leur
 * WebGL ne dessine pas : dessous, l'image du projet (la même) reste affichée,
 * avec sa vague.
 */
function enterSlider(container) {
    prepareHomePage(container, { nav: false, line: false });
    container.querySelector('.wrapperProjects')?.classList.add('is-awaiting-gl');

    const slider = getHomeSlider();
    if (slider) {
        // La barre est pleine : c'est la ligne dans laquelle le panneau remonte
        slider.setBarFull();
        // Même voile sombre que la page projet jusqu'à la fin de la fermeture
        slider.holdActiveDim(OVERLAY_DARK_ALPHA);
        handOffMotion(slider);
    }
    motion = null;

    resetScroll();
    animateHomeUIIn(container, { nav: false, line: false });

    // Panneau refermé : l'image s'éclaircit, la barre se replie puis le
    // défilement reprend
    gsap.delayedCall(Math.max(0, closeEndsAt - gsap.ticker.time), () => {
        const home = getHomeSlider();
        if (!home || home !== slider) return;
        const dim = { a: OVERLAY_DARK_ALPHA };
        gsap.to(dim, {
            a: CLOSE.dim,
            duration: CLOSE.dimDuration,
            ease: expApproach(CLOSE.dimRate, CLOSE.dimDuration),
            onUpdate: () => home.holdActiveDim(dim.a),
            onComplete: () => home.holdActiveDim(null),
        });
        home.start({ retractBar: true });
    });
}

/** Les images de la home s'affichent dès que leur WebGL dessine. */
async function afterEnterSlider(container) {
    const media = container.querySelector('.wrapperProjects');
    await getHomeSlider()?.whenGLReady();
    media?.classList.remove('is-awaiting-gl');
    initPageContent(container);
}

/**
 * Retour au slider (prototype V4). Le masque de la page projet se referme par
 * le haut et par le bas (la page reste où on l'a laissée) pendant que l'image
 * revient à sa taille de la home avec la vague. À `CLOSE.homeIn` de la
 * fermeture, la home prend la place de la page : le panneau, sorti de la page
 * et posé par-dessus, finit de se refermer pendant que les textes de la home
 * réapparaissent dessous (le titre ligne par ligne dans ses masques).
 */
async function leaveToSlider(container) {
    const mainProject = container.querySelector('.mainProject');
    const panel = container.querySelector('.progress-project');
    const image = container.querySelector('.project-bg__mask > img');
    const duration = PANEL_CONFIG.close;

    stopProjectScroll();
    gsap.to(container.querySelectorAll('.back-link'), { opacity: 0, y: 10, duration: 0.5, ease: 'power2.inOut' });

    // L'image revient à sa taille de la home avec la vague (sans décalage
    // rouge / bleu, comme le proto), qui finit de s'éteindre sur la home.
    // Le voile reste celui de la page projet (la home l'éclaircit ensuite).
    motion = playProjectMotion({
        from: image ? Number(gsap.getProperty(image, 'scale')) || 1 : 1,
        to: sliderZoomRest(),
        duration,
        ease: EASE_PANEL,
        split: false,
    });
    closeEndsAt = gsap.ticker.time + duration;

    const close = panel ? closePanelToLine(panel, { duration }) : null;
    await new Promise((resolve) => gsap.delayedCall(duration * CLOSE.homeIn, resolve));

    // Le panneau quitte la page (qui va être retirée) et finit de se refermer
    // au-dessus de la home : ses textes apparaissent sous le masque
    if (mainProject && close?.isActive()) {
        mainProject.style.zIndex = '30';
        document.body.appendChild(mainProject);
        close.eventCallback('onComplete', () => mainProject.remove());
    }
}
