import gsap from 'gsap';
import homeData from '../data/home-data.json';
import { getHomeSlider, measureCarousel, sliderZoomRest, SLIDER_CONFIG } from './home-slider.js';
import { readSliderState } from './slider-state.js';
import { isSidebarPage, shrinkToSidebar, OVERLAY_DARK_ALPHA } from './transitions/utils.js';
import { createStage } from './webgl/stage.js';
import { fabricPulse, protoPx } from './webgl/fabric.js';
import { playProjectMotion, projectZoom, PROJECT_CONFIG } from './project-background.js';

/**
 * Loader (prototype) — une bande de cartes (taille des cartes du carrousel)
 * arrive de la droite, ralentit et s'arrête sur l'image de la page ; les
 * cartes s'assombrissent vers les bords. Pendant qu'elle file, la bande se
 * plie légèrement comme un tissu (comme le carrousel au défilement).
 * Juste avant qu'elle s'arrête, la carte du centre prend la place qu'elle
 * occupe dans la page (plein écran, bande latérale) avec la vague tissu,
 * pendant que ses voisines s'écartent en s'effaçant : quand le loader
 * s'efface, la page est déjà dans le même état, sans saut.
 *
 * Les images sont dessinées dans un canvas WebGL propre au loader (le stage
 * partagé est déjà pris par la page) ; sans WebGL, les <img> restent visibles.
 * Tailles et espacement viennent des mêmes variables CSS que le carrousel.
 */
export const LOADER_CONFIG = {
    lead: 3, // nombre de cartes qui défilent avant la carte cible
    duration: 2, // durée du défilement de la bande (s)
    ease: 'power3.out', // = easeOutQuart : la bande est presque posée quand la carte grandit
    edgeDim: 0.7, // voile des cartes au bord de l'écran
    baseDim: 0.2, // voile de la carte centrée (= voile du slider)
    open: 1, // agrandissement de la carte du centre (s)
    openEase: 'power3.inOut',
    centerLead: 0.25, // la carte du centre commence à grandir 0,25 s avant la fin de la bande
    // Les voisines restent collées aux bords de la carte qui grandit (elles ne
    // passent jamais dessous), s'écartent en plus de `spread` px et s'effacent
    out: 0.8,
    outEase: 'power2.in',
    spread: 150,
    bend: 0.7, // part du pli tissu du carrousel pendant que la bande file (0 = aucun)
    disposeDelay: 2.5, // page projet : attente (s) avant de détruire le canvas du loader (fin du zoom et du panneau)
};

const prefersReducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const lerp = (a, b, k) => a + (b - a) * k;

let loader = null;
let slots = []; // { el, img, overlay, plane, setX, finalX, visible, dim }
let target = null; // slot de l'image cible
let metrics = null; // { width, height, spacing }
let travel = 0; // distance parcourue par la bande (px)
let imagesReady = Promise.resolve();
let pinned = false; // la carte cible a quitté la bande
let onCardFull = null; // page projet : la carte du centre remplit l'écran
const state = { progress: 0 };
const spreadOut = { p: 0 }; // écart en plus des voisines (0 → 1)

// WebGL
let glStage = null;
let centerPulse = null; // vague de la carte du centre pendant qu'elle grandit
const centerDim = { a: LOADER_CONFIG.baseDim };
const motion = { previous: null, bend: 0, scroll: 0 };
const owner = { releaseStage() {} };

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

    glStage = SLIDER_CONFIG.webgl ? createStage() : null;
    if (glStage) {
        glStage.mount(loader, owner);
        glStage.setEffect('fade');
        glStage.waveSpeed = SLIDER_CONFIG.wave.speed;
        glStage.waveBoost = SLIDER_CONFIG.wave.boost;
    }

    const fragment = document.createDocumentFragment();
    const decodes = [];
    const textures = [];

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

        const slot = { el, img, overlay, plane: null, setX: gsap.quickSetter(el, 'x', 'px'), finalX: offset * spacing, visible: true, dim: 0 };
        if (glStage) {
            const plane = glStage.addPlane(el);
            plane.wave = 1;
            plane.direction = 1;
            slot.plane = plane;
            textures.push(
                glStage.loadTexture(project.image).then((texture) => {
                    plane.texture = texture;
                })
            );
        }
        slots.push(slot);
        if (offset === 0) target = slot;
    }

    strip.appendChild(fragment);

    // WebGL prêt : le canvas dessine les cartes ; sinon les <img> restent
    imagesReady = glStage
        ? Promise.all(textures)
              .then(() => {
                  slots.forEach((slot) => {
                      slot.plane.enabled = true;
                  });
                  loader.classList.add('is-gl');
                  gsap.ticker.add(tick);
              })
              .catch((error) => {
                  console.warn('[loader] WebGL désactivé :', error);
                  disposeGL();
                  return Promise.all(decodes);
              })
        : Promise.all(decodes);
    render();
}

/** Place les images selon la progression ; seules les images à l'écran bougent. */
function render() {
    const shift = travel * (1 - state.progress);
    const limit = window.innerWidth / 2 + metrics.width / 2 + 60;
    const reach = window.innerWidth / 2 + metrics.width;
    const { baseDim, edgeDim, spread } = LOADER_CONFIG;

    // La carte du centre grandit : ses voisines sont poussées par ses bords
    let pushLeft = 0;
    let pushRight = 0;
    if (pinned) {
        const rect = target.el.getBoundingClientRect();
        const center = window.innerWidth / 2;
        const half = metrics.width / 2;
        pushLeft = Math.min(0, rect.left - center + half) - spread * spreadOut.p;
        pushRight = Math.max(0, rect.right - center - half) + spread * spreadOut.p;
    }

    for (const slot of slots) {
        if (pinned && slot === target) continue;
        const x = slot.finalX + shift + (slot.finalX < 0 ? pushLeft : pushRight);
        const visible = Math.abs(x) < limit;
        if (!visible && !slot.visible) continue;
        slot.visible = visible;

        slot.setX(x);
        // Plus une image est loin du centre, plus elle est sombre
        slot.dim = baseDim + (edgeDim - baseDim) * Math.min(Math.abs(x) / reach, 1);
        slot.overlay.style.opacity = slot.dim.toFixed(3);
        if (slot.plane) slot.plane.dim.a = slot.dim;
    }
    if (target && !pinned) centerDim.a = target.dim;
}

/**
 * Frame WebGL : vitesse de la bande → pli tissu des cartes (comme le
 * carrousel au défilement), vague de la carte du centre pendant qu'elle grandit.
 */
function tick(time, deltaMs) {
    if (!glStage) return;
    const dt = Math.min(deltaMs, 100) / 1000;
    const shift = travel * (1 - state.progress);
    const { scroll } = SLIDER_CONFIG.carousel;
    // Vitesse en cartes / s (positive : la bande va vers la gauche)
    const velocity = motion.previous === null || !dt ? 0 : (motion.previous - shift) / metrics.spacing / dt;
    motion.previous = shift;
    const k = 1 - Math.exp(-dt * 5);
    motion.bend = lerp(motion.bend, gsap.utils.clamp(-1, 1, -velocity / scroll.velocity) * LOADER_CONFIG.bend, k);
    motion.scroll = lerp(motion.scroll, Math.min(Math.abs(velocity) / scroll.velocity, 1) * LOADER_CONFIG.bend, k);

    const bend = protoPx(scroll.bend) * motion.bend;
    const ripple = protoPx(scroll.ripple) * motion.scroll;
    const fabric = scroll.fabric * motion.scroll;
    const boost = Math.min(Math.abs(velocity) / scroll.velocity, 1);
    const pulse = centerPulse?.values;

    for (const slot of slots) {
        const plane = slot.plane;
        plane.bend = bend;
        plane.ripple = ripple;
        plane.fabric = fabric;
        plane.waveBoost = boost;
        plane.split = 0;
    }
    if (target?.plane) {
        const plane = target.plane;
        plane.scale = Number(gsap.getProperty(target.img, 'scale')) || 1;
        plane.dim.a = centerDim.a;
        if (pulse) {
            plane.fabric = Math.max(fabric, pulse.fabric);
            plane.split = pulse.split;
            plane.waveBoost = Math.max(boost, pulse.boost);
        }
    }

    glStage.render(time);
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

        const { duration, ease, centerLead } = LOADER_CONFIG;
        const tl = gsap.timeline();
        // Page projet : la page prend le relais dès que la carte remplit l'écran
        const cardFull = namespace === 'project-detail' ? new Promise((resolve) => (onCardFull = resolve)) : null;
        tl.to(state, { progress: 1, duration, ease, onUpdate: render }, 0);
        tl.add(() => {
            const settled = settle(namespace);
            if (settled) tl.add(settled, tl.time());
        }, Math.max(0, duration - centerLead));

        if (cardFull) {
            // Un seul mouvement : le zoom et la vague de la page continuent, et
            // son panneau descend pendant que le loader s'efface par-dessus
            // (même image, même cadrage : rien ne saute)
            await Promise.race([cardFull, tl.then()]);
            hideLoader(tl);
            return;
        }

        await tl;
        // Le temps de la sortie des voisines (la timeline a pu s'allonger)
        if (tl.duration() > tl.time()) await tl;
    }

    // La home reprend la fin de la vague de la carte du centre (follow-through)
    if (namespace === 'home' && centerPulse) getHomeSlider()?.adoptPulse(centerPulse);

    await hideLoader();
}

/**
 * Efface le loader et le retire.
 * @param {gsap.core.Timeline|null} tl - page projet : timeline du loader encore
 *        en cours. La page s'anime par-dessous (zoom, vague, panneau) : le canvas
 *        du loader n'est détruit et retiré qu'une fois ces animations finies,
 *        pendant un temps mort, pour ne pas figer la page en plein mouvement.
 */
async function hideLoader(tl = null) {
    const el = loader;
    onCardFull = null;
    await gsap.to(el, { opacity: 0, duration: 0.35, ease: 'power2.out' });

    // Plus rien à dessiner : on arrête le canvas du loader tout de suite
    gsap.ticker.remove(tick);
    el.style.visibility = 'hidden';

    if (tl) {
        if (tl.progress() < 1) await tl;
        await new Promise((resolve) => gsap.delayedCall(LOADER_CONFIG.disposeDelay, resolve));
        await new Promise((resolve) => (window.requestIdleCallback ? window.requestIdleCallback(resolve, { timeout: 1000 }) : setTimeout(resolve, 0)));
    }

    disposeGL();
    el.remove();
    if (loader === el) {
        loader = null;
        target = null;
        slots = [];
    }
}

function disposeGL() {
    gsap.ticker.remove(tick);
    glStage?.destroy();
    glStage = null;
    loader?.classList.remove('is-gl');
}

/** Amène l'image cible à la place qu'elle occupe dans la page. */
function settle(namespace) {
    const isHome = namespace === 'home';
    const isProject = namespace === 'project-detail';
    const isSidebar = isSidebarPage(namespace);

    // Carrousel de la home : la bande d'images est déjà à la bonne place.
    // Page inconnue : rien à raccorder, le loader s'efface simplement.
    if (isHome && readSliderState().mode === 'carousel') return null;
    if (!isHome && !isProject && !isSidebar) return null;

    const { open, openEase, centerLead, out, outEase } = LOADER_CONFIG;
    const tl = gsap.timeline();

    // Les voisines suivent les bords de la carte du centre (voir render) et
    // s'effacent ; la timeline les replace à chaque frame, même après la bande
    const neighbours = slots.filter((slot) => slot !== target).map((slot) => slot.el);
    tl.to(spreadOut, { p: 1, duration: out, ease: 'power2.out' }, centerLead);
    tl.to(neighbours, { opacity: 0, duration: out, ease: outEase }, centerLead);
    tl.eventCallback('onUpdate', render);

    // L'image cible est épinglée au centre (même rectangle), prête à changer de
    // taille ; dans le canvas, elle est dessinée par-dessus ses voisines
    pinned = true;
    if (glStage && target.plane) {
        glStage.planes = glStage.planes.filter((plane) => plane !== target.plane).concat(target.plane);
    }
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

    // Vague tissu pendant le changement de taille ; la bande d'À propos / Contact
    // part d'une vague calme. Page projet : l'ouverture du projet (zoom et vague,
    // comme au clic depuis la home) démarre avec la carte, et le fond de la page
    // la suit en dessous ; la page reprend la main quand la carte remplit l'écran.
    if (isProject) {
        // L'image de la carte est gardée ici : le mouvement continue après le
        // retrait du loader (où `target` est vidé)
        const cardImage = target.img;
        centerPulse = playProjectMotion({
            from: 1,
            to: projectZoom(),
            duration: PROJECT_CONFIG.open,
            target: (values) => gsap.set(cardImage, { scale: values.scale }),
        });
        tl.call(() => onCardFull?.(), null, open);
    } else {
        centerPulse = fabricPulse(isSidebar ? 0.8 : open, { followThrough: isHome });
    }

    if (isSidebar) {
        tl.add(shrinkToSidebar(target.el, namespace), 0);
    } else {
        tl.to(target.el, { width: '100%', height: '100%', duration: open, ease: openEase }, 0);
    }

    // Home (mode slider) : l'image prend le léger agrandissement qu'elle a dans le slider
    if (isHome) {
        tl.to(target.img, { scale: sliderZoomRest(), duration: open, ease: openEase }, 0);
    }

    // Voile de la page : 20 % (home, bande latérale), 40 % (page projet)
    const dim = isProject ? OVERLAY_DARK_ALPHA : LOADER_CONFIG.baseDim;
    tl.to(centerDim, { a: dim, duration: open, ease: openEase, onUpdate: () => (target.overlay.style.opacity = centerDim.a.toFixed(3)) }, 0);

    return tl;
}
