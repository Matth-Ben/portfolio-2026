import gsap from 'gsap';
import { getHomeSlider } from '../home-slider.js';
import { animateHomeUIOut } from '../home-ui.js';
import { writeSliderState } from '../slider-state.js';
import { OVERLAY_DARK_ALPHA, prepareProjectPage, introProjectPage } from './utils.js';
import { PANEL_CONFIG } from './panel.js';
import { playProjectMotion, projectZoom, PROJECT_CONFIG } from '../project-background.js';

// Instant du clic (fin du retour plein écran du carrousel) : le panneau de la
// page projet commence à descendre PANEL_CONFIG.delay s plus tard
let openedAt = 0;
// Départ depuis le carrousel : les liens About / Contact y sont masqués
let fromCarousel = false;

// Depuis le carrousel, la carte du centre reprend tout l'écran pendant que
// l'image commence à grossir : un seul mouvement jusqu'à la fiche projet
const EXPAND = { duration: 0.8 };

/**
 * Transition: Home → Project Detail (prototype : « la ligne devient la page »)
 *   0 s     les textes de la home partent, la barre file jusqu'au bout, l'image
 *           s'assombrit (voile de 20 → 40 %) ;
 *   0 → 2 s l'image grossit (×1,3) avec la vague tissu du shader de la home ;
 *           le fond de la page projet reprend ce mouvement là où il en est ;
 *   0,5 s   le panneau de la page projet se déroule depuis la ligne (1,5 s),
 *           son bord bas ondule pendant la descente.
 * Depuis le carrousel, la carte du centre reprend tout l'écran (0,8 s) en même
 * temps : le panneau se déroule dès qu'elle y est.
 */
export default {
    name: 'home-to-project-detail',
    from: { namespace: ['home'] },
    to: { namespace: ['project-detail'] },

    async leave({ current }) {
        const container = current.container;
        const slider = getHomeSlider();

        writeSliderState({ projectUrl: undefined });
        fromCarousel = slider?.mode === 'carousel';

        // Carrousel : la carte du centre reprend tout l'écran ; sinon, l'animation
        // en cours se termine vite. Pas d'attente : l'image grossit en même temps.
        const leaving = slider?.prepareLeave({ keepZoom: true, keepWave: true, duration: EXPAND.duration });
        openedAt = performance.now();

        // L'image prend le voile sombre de la page projet et grossit avec la vague
        if (slider) {
            slider.dimActive(OVERLAY_DARK_ALPHA, 0.6);
            const motion = playProjectMotion({
                from: slider.activeZoom,
                to: projectZoom(),
                duration: PROJECT_CONFIG.open,
                target: (values) => slider.setActiveZoom(values.scale),
            });
            slider.adoptPulse(motion);
        }

        // Les textes partent pendant que la barre file jusqu'au bout
        await Promise.all([
            leaving,
            animateHomeUIOut(container, { nav: false, line: false, bar: false, duration: 0.35 }),
            slider?.fillBar(0.4),
        ]);
    },

    beforeEnter({ next }) {
        // Les liens About / Contact restent en place : seul "Back" apparaît.
        // Le panneau part fermé, réduit à la ligne.
        prepareProjectPage(next.container, { panelClosed: true });
        // Depuis le carrousel, ils n'étaient pas affichés : ils apparaissent à l'intro
        if (fromCarousel) gsap.set(next.container.querySelectorAll('.transition-link'), { opacity: 0, yPercent: -100 });
    },

    afterEnter({ next }) {
        const elapsed = (performance.now() - openedAt) / 1000;
        introProjectPage(next.container, { panelDelay: Math.max(0, PANEL_CONFIG.delay - elapsed) });
    },
};
