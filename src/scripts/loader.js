import gsap from 'gsap';
import homeData from '../data/home-data.json';
import { measureCarousel, sliderZoomRest } from './home-slider.js';
import { readSliderState } from './slider-state.js';
import { isSidebarPage, shrinkToSidebar, OVERLAY_DARK_ALPHA } from './transitions/utils.js';

/**
 * Loader — une bande d'images de projets arrive de la droite, décélère et
 * s'arrête sur l'image de la page. Cette image prend ensuite la place qu'elle
 * occupe dans la page (plein écran, carrousel ou bande latérale) : quand le
 * loader s'efface, la page est déjà dans le même état, sans saut.
 *
 * Tailles et espacement viennent des mêmes variables CSS que le carrousel.
 */
export const LOADER_CONFIG = {
    lead: 8, // nombre d'images qui défilent avant l'image cible
    duration: 2.6, // durée du défilement (s)
    ease: 'power3.out',
    edgeDim: 0.7, // voile des images au bord de l'écran
    baseDim: 0.2, // voile de l'image centrée (= voile du slider)
};

const prefersReducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

let loader = null;
let slots = []; // { el, overlay, setX, finalX, visible }
let target = null; // slot de l'image cible
let metrics = null; // { width, height, spacing }
let travel = 0; // distance parcourue par la bande (px)
let imagesReady = Promise.resolve();
const state = { progress: 0 };

/**
 * Construit la bande d'images. À appeler dès que possible, une fois les états
 * initiaux de la page posés (l'index du slide courant est lu en session).
 */
export function initLoader() {
    loader = document.getElementById('page-loader');
    const strip = document.getElementById('loader-carousel');
    const projects = homeData.projects;
    if (!loader || !strip || !projects.length || prefersReducedMotion()) return;

    const count = projects.length;
    const targetIndex = gsap.utils.clamp(0, count - 1, parseInt(readSliderState().index, 10) || 0);

    metrics = measureCarousel(loader);
    const { width, spacing } = metrics;
    const halfView = window.innerWidth / 2 + width / 2;

    // Images encore visibles à droite de la cible une fois la bande arrêtée
    const trailing = Math.ceil(halfView / spacing);
    // La première image part juste hors de l'écran, à droite
    travel = halfView + LOADER_CONFIG.lead * spacing + 40;

    const fragment = document.createDocumentFragment();
    const decodes = [];

    for (let offset = -LOADER_CONFIG.lead; offset <= trailing; offset++) {
        const project = projects[gsap.utils.wrap(0, count, targetIndex + offset)];

        const el = document.createElement('div');
        el.className = 'loader-item';

        const img = new Image();
        img.alt = '';
        img.src = project.image;
        decodes.push(img.decode().catch(() => {}));

        const overlay = document.createElement('div');
        overlay.className = 'loader-item__overlay';

        el.append(img, overlay);
        fragment.appendChild(el);
        gsap.set(el, { xPercent: -50, yPercent: -50 });

        const slot = { el, img, overlay, setX: gsap.quickSetter(el, 'x', 'px'), finalX: offset * spacing, visible: true };
        slots.push(slot);
        if (offset === 0) target = slot;
    }

    strip.appendChild(fragment);
    imagesReady = Promise.all(decodes);
    render();
}

/** Place les images selon la progression ; seules les images à l'écran bougent. */
function render() {
    const shift = travel * (1 - state.progress);
    const limit = window.innerWidth / 2 + metrics.width / 2 + 60;
    const reach = window.innerWidth / 2 + metrics.width;
    const { baseDim, edgeDim } = LOADER_CONFIG;

    for (const slot of slots) {
        const x = slot.finalX + shift;
        const visible = Math.abs(x) < limit;
        if (!visible && !slot.visible) continue;
        slot.visible = visible;

        slot.setX(x);
        // Plus une image est loin du centre, plus elle est sombre
        const dim = baseDim + (edgeDim - baseDim) * Math.min(Math.abs(x) / reach, 1);
        slot.overlay.style.opacity = dim.toFixed(3);
    }
}

/**
 * Joue le loader puis le retire.
 * @param {string} namespace - namespace Barba de la page chargée
 * @returns {Promise<void>} résolue quand la page est visible
 */
export async function playLoader(namespace) {
    if (!loader) return;

    if (target) {
        await imagesReady;
        loader.classList.add('is-playing'); // masque le spinner

        await gsap.to(state, { progress: 1, duration: LOADER_CONFIG.duration, ease: LOADER_CONFIG.ease, onUpdate: render });
        await settle(namespace);
    }

    await gsap.to(loader, { opacity: 0, duration: 0.35, ease: 'power2.out' });

    loader.remove();
    loader = null;
    target = null;
    slots = [];
}

/** Amène l'image cible à la place qu'elle occupe dans la page. */
function settle(namespace) {
    const isHome = namespace === 'home';
    const isProject = namespace === 'project-detail';
    const isSidebar = isSidebarPage(namespace);

    // Carrousel de la home : la bande d'images est déjà à la bonne place.
    // Page inconnue : rien à raccorder, le loader s'efface simplement.
    if (isHome && readSliderState().mode === 'carousel') return Promise.resolve();
    if (!isHome && !isProject && !isSidebar) return Promise.resolve();

    const tl = gsap.timeline();

    // Les voisines s'écartent
    slots.forEach((slot) => {
        if (slot === target || !slot.visible) return;
        const side = slot.finalX < 0 ? -1 : 1;
        tl.to(slot.el, { x: slot.finalX + side * 150, opacity: 0, duration: 0.4, ease: 'power2.in' }, 0);
    });

    // L'image cible est épinglée au centre (même rectangle), prête à changer de taille
    gsap.set(target.el, {
        x: 0,
        xPercent: 0,
        yPercent: 0,
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
        margin: 'auto',
        width: metrics.width,
        height: metrics.height,
        aspectRatio: 'auto',
        zIndex: 2,
    });

    if (isSidebar) {
        tl.add(shrinkToSidebar(target.el, namespace), 0);
    } else {
        tl.to(target.el, { width: '100%', height: '100%', duration: 0.8, ease: 'power3.inOut' }, 0);
    }

    // Home (mode slider) : l'image prend le léger agrandissement qu'elle a dans le slider
    if (isHome) {
        tl.to(target.img, { scale: sliderZoomRest(), duration: 0.8, ease: 'power3.inOut' }, 0);
    }

    // Les pages projet ont un voile plus sombre
    if (isProject) {
        tl.to(target.overlay, { opacity: OVERLAY_DARK_ALPHA, duration: 0.6, ease: 'power2.out' }, 0);
    }

    return tl;
}
