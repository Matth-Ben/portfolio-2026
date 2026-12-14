import gsap from 'gsap';
import { getHomeSlider, SLIDER_CONFIG } from '../home-slider.js';
import { writeSliderState } from '../slider-state.js';
import { OVERLAY_DARK_ALPHA, prepareProjectPage, introProjectPage } from './utils.js';
import { startProjectArrival } from '../project-background.js';

const OVERLAY_ID = 'project-transition-overlay';

// Agrandissement de l'image de la home au moment du changement de page :
// l'image de la page projet part de là, puis se pose au cadrage exact
let handoffZoom = 1;

/**
 * Transition: Home → Project Detail
 * La barre de progression se remplit, puis un panneau part de la ligne et
 * descend jusqu'en bas de l'écran : c'est le panneau de contenu de la page
 * projet, qui apparaît en dessous quand il s'efface.
 */
export default {
    name: 'home-to-project-detail',
    from: { namespace: ['home'] },
    to: { namespace: ['project-detail'] },

    async leave({ current }) {
        const container = current.container;
        const slider = getHomeSlider();
        const progressBar = container.querySelector('.progress-bar');
        const panel = container.querySelector('.progress-project');

        writeSliderState({ projectUrl: undefined });

        // L'image prend le voile sombre de la page projet
        slider?.dimActive(OVERLAY_DARK_ALPHA, 0.4);

        // La barre se remplit pendant que le carrousel (s'il est ouvert) isole
        // son slide actif, encore à sa taille carrousel
        await Promise.all([
            slider?.prepareLeave({ expand: false, keepZoom: true, keepWave: true }),
            progressBar && gsap.to(progressBar, { scaleX: 1, duration: 0.3, ease: 'power2.out' }),
        ]);

        // Le panneau passe en `fixed`, calé sur la ligne, pour survivre au
        // changement de page (il sera retiré à la fin de l'entrée)
        let panelTween = null;
        if (panel) {
            const rect = panel.getBoundingClientRect();
            gsap.set(panel, {
                position: 'fixed',
                top: rect.top,
                left: rect.left,
                width: rect.width,
                height: 0,
                zIndex: 9999,
            });
            panelTween = gsap.to(panel, {
                height: window.innerHeight - rect.top,
                duration: 0.7,
                ease: 'power3.inOut',
            });
        }

        // La vague d'arrivée de la page projet démarre dès maintenant, sur
        // l'image de la home ; le fond de la page projet la poursuivra
        startProjectArrival(slider?.activeItem?.plane || null);

        // Image (mode carrousel) et panneau s'étendent ensemble
        await Promise.all([slider?.expandActive(0.7, 'power3.inOut'), panelTween]);
        handoffZoom = slider?.activeZoom ?? 1;

        if (panel) {
            panel.id = OVERLAY_ID;
            document.body.appendChild(panel);
        }
    },

    beforeEnter({ next }) {
        // Les liens About / Contact restent en place : seul "Back" apparaît
        prepareProjectPage(next.container);

        // Même agrandissement que l'image de la home : pas de saut au changement de page
        const image = next.container.querySelector('.project-bg img');
        if (image && handoffZoom !== 1) gsap.set(image, { scale: handoffZoom });
    },

    async afterEnter({ next }) {
        const overlay = document.getElementById(OVERLAY_ID);

        introProjectPage(next.container);

        // L'image se pose au cadrage exact, comme une image qui arrive dans le slider
        const image = next.container.querySelector('.project-bg img');
        if (image && handoffZoom !== 1) {
            const { inDuration, inEase } = SLIDER_CONFIG.zoom;
            gsap.to(image, { scale: 1, duration: inDuration, ease: inEase, clearProps: 'scale' });
        }
        handoffZoom = 1;

        // Le panneau de transition s'efface et révèle le contenu du projet
        if (overlay) {
            await gsap.to(overlay, { opacity: 0, duration: 0.4, ease: 'power2.out' });
            overlay.remove();
        }
    },
};
