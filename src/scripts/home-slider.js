import gsap from 'gsap';
import { SplitText } from 'gsap/SplitText';
import { readSliderState, writeSliderState } from './slider-state.js';
import { getStage } from './webgl/stage.js';
import { fabricPulse, protoPx } from './webgl/fabric.js';
import { url } from './i18n.js';
import { headingSwap } from './heading.js';

/**
 * Réglages du slider — tout ce qui se "sent" à l'écran est ici.
 */
export const SLIDER_CONFIG = {
    // Durée (secondes) du remplissage de la barre de progression : il démarre
    // une fois la barre repliée, et le slide change quand elle est pleine
    autoSlideDelay: 6,

    // Barre de progression au changement de slide : si elle n'était pas pleine
    // (clic, clavier, molette, glisser), elle finit de se remplir (`complete`),
    // puis elle se replie vers la droite (`retract`). Le remplissage suivant ne
    // part qu'une fois la barre repliée. power2 = courbe cubique de la maquette.
    progress: { complete: 0.5, completeEase: 'power2.out', retract: 1.4, retractEase: 'power2.inOut' },

    // false : tout passe par le DOM (balayage par masque, voiles et gris en CSS)
    webgl: true,

    // Clic sur une image : une onde part du point cliqué (voir CLICK_WAVE dans
    // webgl/stage.js), et l'ouverture du projet démarre `clickOpen` s plus tard,
    // pendant l'onde (maquette V2)
    clickOpen: 0.28,

    // Changement de slide en WebGL (voir webgl/shaders/effects)
    // 'halftone' (trame de points) · 'wave' (balayage liquide, ~1.3 s) · 'dissolve' · 'fade'
    // halftone : `ease: 'none'`, la bande de points traverse l'image à vitesse constante
    // (elle entre par un bord et sort par l'autre, un ease la ferait traîner sur les bords).
    // Sa largeur se règle dans halftone.glsl (HT_BAND, HT_WOBBLE)
    transition: { effect: 'halftone', duration: 1, ease: 'none' },
    // Vague façon tissu (WebGL) : l'image ondule légèrement au repos (slider,
    // carrousel et fond des pages projet), et la vague accélère pendant le
    // changement de slide (×`boost` à mi-parcours). `speed` en rad/s.
    // Amplitudes et décalage rouge / bleu : constantes de plane.frag et webgl/fabric.js.
    // `fadeIn` : durée d'installation de la vague quand la home passe en WebGL.
    // Pas de vague avec « réduire les animations ».
    wave: { speed: 1.7, boost: 5.2, fadeIn: 1 },
    // Repli sans WebGL : balayage par masque
    fallbackTransition: { duration: 0.7, ease: 'power2.inOut' },

    // Léger zoom des images en mode slider (1 = cadrage `object-fit: cover` exact).
    // Au repos l'image est à `rest`, un peu agrandie. Au changement, celle qui part
    // revient à `outTo` pendant la transition ; celle qui arrive descend de
    // `inFrom` à `rest`, un peu plus longtemps que la transition, pour finir en douceur.
    // Pas de zoom avec « réduire les animations ».
    // (prototype V4 : un peu plus de marge au repos, pour la translation ci-dessous)
    zoom: { rest: 1.1, outTo: 1.04, outEase: 'power2.inOut', inFrom: 1.25, inDuration: 1.8, inEase: 'power2.out' },

    // Translation horizontale des images au changement de slide (en largeur
    // d'image) : celle qui part glisse de `out` vers le bord de sortie pendant la
    // transition, la nouvelle arrive décalée de `in` côté entrée et glisse jusqu'à
    // sa place, en même temps que son dézoom (zoom.inDuration, zoom.inEase).
    shift: { out: 0.02, in: 0.07 },

    // Titre, compteur et libellé "Tous les projets / Fermer" au changement.
    // Titre : chaque ligne sort vers le haut, en cascade (`stagger` par ligne),
    // puis les nouvelles entrent par le bas. Compteur : le numéro disparaît puis
    // réapparaît sur place. power2.inOut = cubic-bezier(.65, 0, .35, 1)
    text: { duration: 0.45, stagger: 0.09, ease: 'power2.inOut' },

    // Mode slider : molette / trackpad et glisser (tactile ou souris)
    slider: {
        wheelThreshold: 480, // px de molette cumulés d'affilée pour changer de slide (geste franc)
        wheelIdle: 300, // ms sans molette pour remettre le compteur à zéro et déverrouiller
        wheelLock: 1.5, // s minimum entre deux changements à la molette (transition + marge)
        swipeThreshold: 60, // px de glisser vertical (tactile) pour changer de slide
        // Glisser horizontal de l'image, avec élastique (prototype V4) : l'image
        // suit le pointeur en résistant, la trame du projet suivant (vers la
        // gauche) ou précédent (vers la droite) apparaît depuis le bord. Lâcher
        // assez loin, ou d'un geste vif, lance la transition là où on l'a laissée ;
        // sinon tout revient avec un léger rebond.
        drag: {
            move: 0.06, // déplacement max de l'image (part de sa largeur) juste avant le passage
            peek: 0.5, // avancement de la trame au moment où on atteint la limite
            auto: 0.42, // tirer sur 42 % de la largeur d'écran = passage, sans lâcher
            commit: 0.12, // lâcher au-delà de 12 % de la largeur = passage
            flick: 0.6, // ou geste vif : px/ms (avec au moins 3 % de déplacement)
            resist: 1.25, // résistance (1 = linéaire, plus grand = plus dur au début)
            settle: 1.8, // après le passage, le décalage du glisser s'efface (1/s)
            fabric: 0.008, // vague tissu pendant le glisser (en largeur d'image)
            springK: 190,
            springC: 16,
        },
    },

    // En dessous de ce déplacement (px), un appui est un clic : il ouvre le projet
    clickTolerance: 6,

    carousel: {
        // Passage plein écran ⇄ carrousel : l'image se réduit en carte au centre
        // (power3.inOut = easeInOutQuart), les voisines arrivent depuis les bords
        // de l'écran (`push` × largeur d'écran) en apparaissant. `toProject` :
        // clic sur la carte du centre, elle reprend tout l'écran plus vite.
        toggle: { duration: 2.2, ease: 'power3.inOut', push: 0.6, toProject: 1.2 },
        damping: 7, // vitesse de rattrapage de la position (1/s)
        dragDamping: 18, // rattrapage pendant un glisser (l'image suit le pointeur de près)
        dragInertia: 120, // ms d'élan conservées au lâcher
        maxDragVelocity: 4, // px/ms : plafond de l'élan (≈ 1 slide de plus pour un geste vif)
        wheelPerSlide: 450, // px de molette pour passer d'un projet au suivant
        snapDelay: 140, // ms sans molette avant de s'aligner sur le projet le plus proche
        skew: 0, // inclinaison (degrés) par px de retard — 0 pour désactiver
        maxSkew: 6,
        // Défilement (molette, glisser), en WebGL : les cartes se plient comme un
        // tissu et des plis courent sur leurs bords, d'autant plus que le
        // défilement est rapide (effet maximal à `velocity` projets / s).
        // `bend` / `ripple` : px sur une maquette de 1440 px ; `fabric` : vague
        // dans l'image, en largeur de carte. 0 pour désactiver.
        scroll: { velocity: 4, bend: 28, ripple: 6, fabric: 0.008, smoothing: 6, bendSmoothing: 5 },
    },

    // Voiles posés sur les images (rgb 0..1 + opacité) — identiques au CSS
    overlay: {
        base: { r: 0, g: 0, b: 0, a: 0.2 }, // #00000033
        // Carrousel : la carte du centre a un voile noir de 30 %, qui passe à
        // #232323 à 80 % (avec le gris) quand elle s'éloigne d'un cran
        center: { r: 0, g: 0, b: 0, a: 0.3 },
        inactive: { r: 35 / 255, g: 35 / 255, b: 35 / 255, a: 0.8 }, // #232323CC
    },
};

const { carousel: CAROUSEL, overlay: OVERLAY, slider: SLIDER, zoom: ZOOM, shift: SHIFT, text: TEXT } = SLIDER_CONFIG;
const DRAG = SLIDER.drag;

gsap.registerPlugin(SplitText);
const DEG2RAD = Math.PI / 180;
const lerp = (a, b, k) => a + (b - a) * k;
const easeOutCubic = (t) => 1 - (1 - t) ** 3;
const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const prefersReducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const escapeHtml = (text = '') => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/**
 * Agrandissement de l'image au repos en mode slider. Les transitions qui
 * amènent une image vers la home (loader, retour d'un projet, d'À propos ou
 * de Contact) l'animent jusqu'à cette valeur, pour un raccord sans saut.
 */
export function sliderZoomRest() {
    return prefersReducedMotion() ? 1 : SLIDER_CONFIG.zoom.rest;
}

/**
 * Taille d'un item du carrousel et espacement, lus depuis les variables CSS
 * (`--carousel-item-width`, `--carousel-item-ratio`, `--carousel-gap`).
 * Le CSS reste la seule source de vérité : le slider, le loader et les
 * transitions de page mesurent tous ici.
 * @param {HTMLElement} [parent=document.body] - élément dans lequel mesurer
 * @returns {{ width: number, height: number, gap: number, spacing: number }}
 */
export function measureCarousel(parent = document.body) {
    const probe = document.createElement('div');
    probe.style.cssText =
        'position:absolute;visibility:hidden;pointer-events:none;width:var(--carousel-item-width);aspect-ratio:var(--carousel-item-ratio);margin-left:var(--carousel-gap);';
    parent.appendChild(probe);
    const width = probe.offsetWidth || 690;
    const height = probe.offsetHeight || 432;
    const gap = parseFloat(getComputedStyle(probe).marginLeft) || 0;
    probe.remove();

    return { width, height, gap, spacing: width + gap };
}

/**
 * HomeSlider — slider de la page d'accueil.
 *
 * Deux modes :
 * - "slider"   : une image plein écran, changement par shader WebGL
 * - "carousel" : carrousel infini, positionné à partir d'une progression
 *
 * Molette, trackpad ou glisser changent de slide (slider) ou font défiler
 * le carrousel ; un clic sur une image ouvre son projet.
 *
 * Le DOM porte la mise en page dans les deux modes. Quand WebGL est disponible,
 * les images sont dessinées dans un canvas qui suit les rectangles du DOM
 * (voir webgl/stage.js) ; sinon les <img> restent visibles et tout fonctionne
 * à l'identique, avec un balayage par masque à la place du shader.
 */
class HomeSlider {
    constructor(container = document, { autoStart = true } = {}) {
        this.root = container;
        this.wrapper = container.querySelector('.wrapperProjects');
        this.items = Array.from(container.querySelectorAll('.slider-slide')).map((slide) => {
            const mask = slide.querySelector('.slider-slide__mask');
            return {
                slide,
                mask,
                img: mask?.querySelector('img'),
                overlay: slide.querySelector('.slider-slide__overlay'),
                plane: null,
                zoom: { value: 1 }, // agrandissement de l'image (voir SLIDER_CONFIG.zoom)
                // translation horizontale (voir SLIDER_CONFIG.shift) : arrivée + départ
                shift: { in: 0, out: 0 },
                setX: gsap.quickSetter(slide, 'x', 'px'),
                opacity: -1,
            };
        });

        this.prevBtn = container.querySelector('.carousel-btn-prev');
        this.nextBtn = container.querySelector('.carousel-btn-next');
        this.titleEl = container.querySelector('.project-title');
        // Grand titre : nom du site, ou nom du projet en mode « Tous les projets »
        this.headingEl = container.querySelector('.mainHome h1');
        this._listHeading = false;
        this.counterEl = container.querySelector('.project-counter');
        this.discoverBtn = container.querySelector('.discover-btn');
        this.toggleBtn = container.querySelector('.all-projects-btn');
        this.section = container.querySelector('.mainHome');
        this.toggleLabel = container.querySelector('.all-projects-label');
        this.navLinks = container.querySelectorAll('.mainHome nav .transition-link');
        this.progressBar = container.querySelector('.progress-bar');

        this.projects = [];
        this.currentIndex = 0;
        this.mode = 'slider';
        this.isAnimating = false; // un changement de slide ou de mode est en cours
        this.leaving = false; // une transition de page a pris la main
        this.destroyed = false;

        // WebGL
        this.stage = null;
        this.glReady = false;
        this.glActive = false;
        this._handoffWave = 0;
        // Résolue quand les images sont dessinées en WebGL (ou que c'est impossible)
        this._glSettled = new Promise((resolve) => {
            this._settleGL = resolve;
        });

        // Timelines en cours
        this.progressTween = null;
        this._slideTl = null;
        this._toggleTl = null;
        this._infoTl = null;

        // Compteur "01 / 12" : le numéro courant disparaît puis réapparaît sur place
        this._counterCurrent = null;
        this._counterIndex = -1;

        // Moteur du carrousel
        this.carouselRunning = false;
        this.carouselProgress = 0;
        this.carouselTarget = 0;
        this.itemWidth = 0;
        this.itemHeight = 0;
        this.spacing = 0;
        this._wrap = (value) => value;
        this._renderedProgress = null;
        this._wheeling = false;
        this._wheelStart = 0;
        this._wheelTimeout = 0;
        this._pinned = false;

        // Molette en mode slider, glisser, ouverture d'un projet au clic
        this._wheelAccum = 0;
        this._wheelLock = false;
        this._wheelLockedUntil = 0;
        this._sliderWheelTimeout = 0;
        this._drag = null;
        this._pendingOpen = false;
        // Glisser de l'image en mode slider (élastique) : position `x` (-1 → 1,
        // ±1 à la limite), vitesse `v`, trame visible `peek`, cible `target`
        this._pull = { x: 0, v: 0, peek: 0, dir: 1, target: -1, fired: false, from: null };
        this._dragShift = 0; // décalage de l'image dû au glisser (en largeur d'image)
        this._suppressClick = false;

        // Zoom : l'image entrante d'une transition WebGL est dessinée par le plan sortant
        this._zoomOutgoing = null;
        this._zoomIncoming = null;
        this._titleSplit = null;

        // Barre de progression : segment visible de `a` à `b` (0 → 1, en
        // largeur de la ligne). Phases : 'fill' (remplissage), 'complete' (fin
        // du remplissage après un clic), 'retract' (le bout gauche rattrape le
        // droit), 'list' (carrousel : la barre est vide et ne bouge plus)
        this._bar = { a: 0, b: 0 };
        this._barPhase = 'fill';
        this._barExitTl = null;
        this._leaveWave = 0; // force de la vague en quittant la home (voir prepareLeave)

        // Vague (WebGL) : `_pulse` = vague d'un changement d'échelle (passage
        // carrousel, loader, ouverture d'un projet) ; `_scrollFx` / `_bendFx` =
        // vitesse lissée du défilement du carrousel (0 → 1, et -1 → 1 signée)
        this._pulse = null;
        this._scrollFx = 0;
        this._bendFx = 0;
        this._flowDir = 0;
        // Carrousel : 0 = cartes voisines hors de l'écran, 1 = à leur place
        this._listE = 1;

        this._abort = new AbortController();
        this._tick = this._tick.bind(this);

        if (!this.wrapper || this.items.length === 0) return;

        this._init(autoStart);
    }

    get activeItem() {
        return this.items[this.currentIndex];
    }

    get activeSlide() {
        return this.activeItem?.slide || null;
    }

    _init(autoStart) {
        this.projects = this._parseProjects();

        const saved = readSliderState();
        const count = this.items.length;
        this.currentIndex = Math.min(Math.max(parseInt(saved.index, 10) || 0, 0), count - 1);
        this.mode = saved.mode === 'carousel' ? 'carousel' : 'slider';
        this._listHeading = this.mode === 'carousel';

        this._layoutSlider();
        this._setZoomAll(this.mode === 'carousel' ? 1 : this._zoomRest());
        this._buildCounter();
        this._setInfo(this.currentIndex);
        this._save();
        this._bindEvents();
        this._setupGL();

        gsap.ticker.add(this._tick);

        if (this.mode === 'carousel') {
            this._enterCarouselInstant();
        } else if (autoStart) {
            this.startAutoSlide();
        }
    }

    /**
     * Démarre le défilement automatique (après l'animation d'entrée de la page).
     * @param {{ retractBar?: boolean }} [options] - retractBar : la barre est
     *        pleine (retour d'une page projet) ; elle se replie d'abord
     */
    start({ retractBar = false } = {}) {
        if (this.destroyed || this.leaving) return;
        if (this.mode !== 'slider' || this.isAnimating) return;
        if (retractBar && this.progressBar) {
            this._barPhase = 'retract';
            this._exitProgressBar();
        }
        this.startAutoSlide();
    }

    _parseProjects() {
        try {
            return JSON.parse(this.wrapper.getAttribute('data-projects')) || [];
        } catch {
            return [];
        }
    }

    _bindEvents() {
        const { signal } = this._abort;

        this.prevBtn?.addEventListener('click', () => this.navigate('prev'), { signal });
        this.nextBtn?.addEventListener('click', () => this.navigate('next'), { signal });
        this.toggleBtn?.addEventListener('click', () => this.toggleCarousel(), { signal });
        this._bindToggleBlink(signal);

        window.addEventListener(
            'keydown',
            (event) => {
                if (event.key === 'Escape' && this.mode === 'carousel') this.toggleCarousel();
                if (event.key === 'ArrowRight') this.navigate('next');
                if (event.key === 'ArrowLeft') this.navigate('prev');
            },
            { signal }
        );

        // Glisser (souris, tactile) et clic sur une image : écoutés sur toute
        // la section, car le texte et le canvas WebGL recouvrent les slides
        const area = this.section || this.wrapper;
        area.addEventListener('pointerdown', (event) => this._onPointerDown(event), { signal });
        window.addEventListener('pointermove', (event) => this._onPointerMove(event), { signal });
        window.addEventListener('pointerup', (event) => this._onPointerUp(event), { signal });
        window.addEventListener('pointercancel', () => this._cancelDrag(), { signal });
        // Un glisser de souris ne doit pas déclencher le « glisser-déposer » natif des images
        area.addEventListener('dragstart', (event) => event.preventDefault(), { signal });

        window.addEventListener('wheel', (event) => this._onWheel(event), { signal, passive: false });
        window.addEventListener('resize', () => this._onResize(), { signal });
    }

    /**
     * « Tous les projets » : son carré clignote au survol, comme le curseur
     * d'un vieux terminal (classe `is-blinking`, animation dans global.css).
     * En sortant pendant une phase éteinte, on attend la fin de cette phase
     * avant d'arrêter : le carré se rallume au rythme normal, sans flash.
     */
    _bindToggleBlink(signal) {
        const button = this.toggleBtn;
        const square = button?.querySelector('.all-projects-icon');
        if (!button || !square) return;

        const BLINK = 1060; // ms, = --blink-duration
        const canHover = window.matchMedia('(hover: hover)');
        let stopTimer = null;

        const start = () => {
            if (stopTimer) {
                // On revient avant la fin de la phase éteinte : il clignote déjà
                clearTimeout(stopTimer);
                stopTimer = null;
                return;
            }
            button.classList.add('is-blinking');
        };

        const stop = () => {
            if (stopTimer || !button.classList.contains('is-blinking')) return;
            const animation = square.getAnimations()[0];
            const time = animation ? Number(animation.currentTime) % BLINK : BLINK;
            const wait = time < BLINK / 2 ? BLINK / 2 - time : 0; // phase éteinte en cours ?
            stopTimer = setTimeout(() => {
                button.classList.remove('is-blinking');
                stopTimer = null;
            }, wait);
        };

        button.addEventListener('mouseenter', () => canHover.matches && start(), { signal });
        button.addEventListener('mouseleave', stop, { signal });
        button.addEventListener('focus', () => button.matches(':focus-visible') && start(), { signal });
        button.addEventListener('blur', () => !button.matches(':hover') && stop(), { signal });
        signal.addEventListener('abort', () => clearTimeout(stopTimer));
    }

    // ==========================================
    // WebGL
    // ==========================================

    _setupGL() {
        const stage = SLIDER_CONFIG.webgl ? getStage() : null;
        if (!stage) return;

        // Le canvas n'est repris qu'une fois les textures prêtes (voir
        // _enableGLWhenIdle) : jusque-là, la page quittée continue de dessiner
        // ses images, avec leur vague
        this.stage = stage;

        const loads = this.items.map((item) => {
            const plane = stage.addPlane(item.slide);
            item.plane = plane;
            this._applyZoom(item);
            return stage.loadTexture(item.img.currentSrc || item.img.src).then((texture) => {
                plane.texture = texture;
            });
        });

        Promise.all(loads)
            .then(() => {
                if (this.destroyed || this._released) return;
                this.glReady = true;
                this._enableGLWhenIdle();
            })
            .catch((error) => {
                console.warn('[home-slider] WebGL désactivé :', error);
                this._settleGL();
            });
    }

    /**
     * Attend que les images soient dessinées en WebGL (au plus `timeout` ms).
     * @returns {Promise<boolean>} true si le WebGL est actif
     */
    async whenGLReady(timeout = 800) {
        if (!this.stage) return false;
        await Promise.race([this._glSettled, new Promise((resolve) => setTimeout(resolve, timeout))]);
        return this.glActive;
    }

    /** Reprend le canvas partagé (la page quittée repasse sur ses <img>). */
    _mountStage() {
        const stage = this.stage;
        if (stage.owner === this && stage.mounted) return;
        const ours = new Set(this.items.map((item) => item.plane).filter(Boolean));
        // Vague de la page quittée, qui dessinait jusqu'ici : la home la reprend sans saut
        const previous = stage.mounted && stage.canvas.isConnected ? stage.planes.filter((plane) => !ours.has(plane) && plane.enabled) : [];
        this._handoffWave = previous.reduce((max, plane) => Math.max(max, plane.wave), 0);

        stage.mount(this.wrapper, this);
        stage.setEffect(prefersReducedMotion() ? 'fade' : SLIDER_CONFIG.transition.effect);
        stage.onContextLost = () => this._disableGL();
        stage.waveSpeed = SLIDER_CONFIG.wave.speed;
        stage.waveBoost = SLIDER_CONFIG.wave.boost;
        // Plans retirés si la page quittée a démonté le canvas entre-temps
        ours.forEach((plane) => {
            if (!stage.planes.includes(plane)) stage.planes.push(plane);
        });
    }

    /** Le passage DOM → WebGL se fait hors d'un balayage DOM, pour être invisible. */
    _enableGLWhenIdle() {
        if (!this.glReady || this.glActive || this.destroyed || this._released || this._slideTl) return;

        this._mountStage();
        this.glActive = true;
        this._syncPlanes();
        // La vague part de celle de l'image affichée jusqu'ici (0 pour des <img>
        // immobiles, celle de la page quittée sinon) et s'installe en douceur
        const wave = this._waveAmount();
        const from = Math.min(this._handoffWave, wave);
        if (wave > from) {
            this.items.forEach((item) => {
                if (!item.plane) return;
                item.plane.wave = from;
                gsap.to(item.plane, { wave, duration: SLIDER_CONFIG.wave.fadeIn, ease: 'power1.inOut', overwrite: 'auto' });
            });
        }
        if (this.wrapper.classList.contains('carousel-mode')) this._renderCarousel(true);
        this._applyFx();
        // Première image dessinée avant de masquer les <img>
        this.stage.render(gsap.ticker.time, true);
        this.wrapper.classList.add('is-gl');
        this._settleGL();
    }

    /**
     * Une page projet reprend le canvas pendant la transition : la home
     * repasse sur ses <img> (même image, même zoom, même voile) jusqu'à sa
     * disparition.
     */
    releaseStage() {
        this._released = true;
        if (this.stage) this.items.forEach((item) => item.plane && this.stage.removePlane(item.plane));
        this.items.forEach((item) => {
            item.plane = null;
        });
        this._disableGL();
    }

    _disableGL() {
        this._settleGL();
        this.glActive = false;
        this.glReady = false;
        this.wrapper.classList.remove('is-gl');
    }

    /**
     * Force de la vague (slider et carrousel ; 0 avec « réduire les animations »).
     * En quittant la home : celle choisie par prepareLeave (la page projet ondule
     * aussi, les autres pages sont immobiles).
     */
    _waveAmount() {
        if (prefersReducedMotion()) return 0;
        return this.leaving ? this._leaveWave : 1;
    }

    /** Aligne l'état des plans (visibilité, voile, gris, vague) sur le mode courant. */
    _syncPlanes() {
        const carousel = this.wrapper.classList.contains('carousel-mode');
        this.items.forEach((item, index) => {
            const plane = item.plane;
            if (!plane) return;

            const active = index === this.currentIndex;
            // En quittant la home, le voile de l'image active est animé par la
            // transition (voir dimActive) : il ne doit pas revenir d'un coup
            const keepDim = active && this.leaving;
            if (!keepDim) gsap.killTweensOf(plane.dim);
            gsap.killTweensOf(plane, 'gray');

            plane.enabled = carousel || active;
            plane.progress = 0;
            plane.nextTexture = null;
            plane.gray = carousel && !active ? 1 : 0;
            plane.wave = this._waveAmount();
            if (!keepDim) Object.assign(plane.dim, carousel && !active ? OVERLAY.inactive : OVERLAY.base);
            // Voile imposé par une transition (retour d'une page projet)
            if (active && this._heldDim != null) Object.assign(plane.dim, { r: 0, g: 0, b: 0, a: this._heldDim });
        });
    }

    /**
     * Vague, plis et décalage rouge / bleu des plans, à chaque frame : la vague
     * d'un changement d'échelle en cours et celle du défilement du carrousel.
     */
    _applyFx() {
        const pulse = this._pulse?.values;
        const { scroll } = CAROUSEL;
        const pull = Math.abs(this._pull.x);
        const fabric = Math.max(pulse?.fabric || 0, scroll.fabric * this._scrollFx, DRAG.fabric * pull);
        const split = pulse?.split || 0;
        const boost = Math.max(pulse?.boost || 0, this._scrollFx, Math.min(pull, 1));
        const bend = protoPx(scroll.bend) * this._bendFx;
        const ripple = protoPx(scroll.ripple) * this._scrollFx;
        this.items.forEach(({ plane }) => {
            if (!plane) return;
            plane.fabric = fabric;
            plane.split = split;
            plane.waveBoost = boost;
            plane.bend = bend;
            plane.ripple = ripple;
            if (this._flowDir) plane.direction = this._flowDir;
        });
    }

    /**
     * Vague sur les images pendant un changement d'échelle (voir webgl/fabric.js).
     * @param {number} duration - durée du mouvement (s)
     * @param {{ followThrough?: boolean }} [options] - false : la vague est nulle à la fin
     */
    pulse(duration, options) {
        this._pulse?.kill();
        this._pulse = fabricPulse(duration, options);
        return this._pulse;
    }

    /**
     * Reprend une vague lancée ailleurs (loader, ouverture d'un projet) : ses
     * valeurs s'appliquent aux images de la home tant qu'elle dure.
     * @param {{ values: { fabric: number, split: number, boost: number } }} pulse
     */
    adoptPulse(pulse) {
        if (pulse === this._pulse) return;
        this._pulse?.kill?.();
        this._pulse = pulse ? { values: pulse.values, kill() {} } : null;
    }

    _tick(time, deltaMs) {
        const dt = Math.min(deltaMs, 100) / 1000;
        if (this.carouselRunning) this._updateCarousel(dt);
        else if (this._scrollFx || this._bendFx) this._decayScrollFx(dt);
        if (this.glActive) this._updatePull(dt);
        if (this.glActive) this._applyFx();
        // Pendant une transition vers une page projet, celle-ci a repris le canvas
        // et le dessine (plans de la home compris)
        if (this.glActive && this.stage.owner === this) this.stage.render(time);
    }

    // ==========================================
    // Navigation
    // ==========================================

    navigate(direction) {
        if (this.isAnimating || this.leaving || this.destroyed || this._openTimer) return;

        if (this.mode === 'carousel') {
            this._carouselStep(direction);
            return;
        }

        const total = this.items.length;
        const next = direction === 'prev' ? (this.currentIndex - 1 + total) % total : (this.currentIndex + 1) % total;
        this._goTo(next, direction);
    }

    /**
     * Change de slide (mode slider). La barre de progression se vide pendant
     * que l'image change, puis le défilement automatique repart.
     */
    _goTo(nextIndex, direction, p0 = 0) {
        if (this.isAnimating || nextIndex === this.currentIndex) return;
        this.isAnimating = true;

        const prevIndex = this.currentIndex;
        this.currentIndex = nextIndex;

        this._exitProgressBar();
        this._setInfo(nextIndex, true);
        this._save();

        const tl = this.glActive
            ? this._slideWithShader(prevIndex, nextIndex, direction, p0)
            : this._slideWithMask(prevIndex, nextIndex, direction);

        this._slideTl = tl;
        tl.eventCallback('onComplete', () => {
            this._slideTl = null;
            this.isAnimating = false;
            this._enableGLWhenIdle();
            if (!this.leaving) this.startAutoSlide();
        });
    }

    /**
     * Changement de slide en WebGL (halftone).
     * @param {number} p0 - avancement de départ (0 → 1) : la transition reprend là
     *        où un glisser l'a laissée (voir _updatePull), sans saut
     */
    _slideWithShader(prevIndex, nextIndex, direction, p0 = 0) {
        const prev = this.items[prevIndex];
        const next = this.items[nextIndex];
        const from = prev.plane;
        const to = next.plane;
        const { duration, ease } = SLIDER_CONFIG.transition;

        const time = prefersReducedMotion() ? 0.5 : duration;
        const dir = direction === 'prev' ? -1 : 1;

        from.nextTexture = to.texture;
        from.direction = dir;
        from.progress = p0;
        this._zoomOutgoing = prev;
        this._zoomIncoming = next;
        this._slideZoom(prevIndex, nextIndex, time, dir, p0);

        return gsap
            .timeline()
            .to(from, { progress: 1, duration: time * (1 - p0), ease })
            .add(() => {
                // Le plan sortant affiche déjà la nouvelle image : on passe le relais
                to.enabled = true;
                from.enabled = false;
                from.progress = 0;
                from.nextTexture = null;
                from.nextScale = 1;
                from.nextShift = 0;
                gsap.killTweensOf(prev.shift);
                prev.shift.in = prev.shift.out = 0;
                to.direction = from.direction; // la vague garde le sens du dernier balayage
                this._zoomOutgoing = this._zoomIncoming = null;
                this._layoutSlider();
                this._applyShift();
            });
    }

    _slideWithMask(prevIndex, nextIndex, direction) {
        const next = this.items[nextIndex];
        const prev = this.items[prevIndex];
        const enter = direction === 'prev' ? -100 : 100;
        this._slideZoom(prevIndex, nextIndex, SLIDER_CONFIG.fallbackTransition.duration);

        return gsap
            .timeline({ defaults: SLIDER_CONFIG.fallbackTransition })
            .fromTo(next.mask, { xPercent: enter }, { xPercent: 0 }, 0)
            .fromTo(next.img, { xPercent: -enter }, { xPercent: 0 }, 0)
            .fromTo(prev.mask, { xPercent: 0 }, { xPercent: -enter }, 0)
            .fromTo(prev.img, { xPercent: 0 }, { xPercent: enter }, 0);
    }

    // ==========================================
    // Zoom des images (mode slider)
    // ==========================================

    /** Agrandissement de l'image au repos en mode slider. */
    _zoomRest() {
        return sliderZoomRest();
    }

    /** Agrandissement actuel de l'image active (repris par la page projet). */
    get activeZoom() {
        return this.activeItem?.zoom.value ?? 1;
    }

    /** Reporte l'agrandissement d'un slide sur son plan WebGL et son <img>. */
    _applyZoom(item) {
        const scale = item.zoom.value;
        if (item.plane) item.plane.scale = scale;
        if (item.img) gsap.set(item.img, { scale });
        // Pendant une transition WebGL, l'image entrante est dessinée par le plan sortant
        if (item === this._zoomIncoming && this._zoomOutgoing?.plane) {
            this._zoomOutgoing.plane.nextScale = scale;
        }
    }

    _setZoom(item, value) {
        gsap.killTweensOf(item.zoom);
        item.zoom.value = value;
        this._applyZoom(item);
    }

    _setZoomAll(value) {
        this.items.forEach((item) => this._setZoom(item, value));
    }

    _zoomTo(item, value, vars) {
        return gsap.to(item.zoom, { value, ...vars, overwrite: true, onUpdate: () => this._applyZoom(item) });
    }

    /**
     * Changement de slide : l'image qui part revient presque au cadrage exact
     * (`zoom.outTo`) en glissant vers le bord de sortie ; celle qui arrive se pose
     * en dézoomant et en glissant depuis le côté d'entrée, un peu plus longtemps
     * que la transition. `p0` : avancement de départ (reprise d'un glisser).
     */
    _slideZoom(prevIndex, nextIndex, duration, dir = 1, p0 = 0) {
        if (prefersReducedMotion()) return;
        const prev = this.items[prevIndex];
        const next = this.items[nextIndex];
        const pull = this._pull.from;
        const zoomFrom = pull ? pull.zoom : prev.zoom.value;
        const shiftFrom = pull ? pull.shift : prev.shift.in;
        this._pull.from = null;

        const out = gsap.fromTo(
            prev.zoom,
            { value: zoomFrom },
            { value: ZOOM.outTo, duration, ease: ZOOM.outEase, overwrite: true, onUpdate: () => this._applyZoom(prev) }
        );
        const outShift = gsap.fromTo(
            prev.shift,
            { in: shiftFrom, out: 0 },
            { in: shiftFrom, out: dir * SHIFT.out, duration, ease: ZOOM.outEase, overwrite: true, onUpdate: () => this._applyShift() }
        );
        // L'arrivée dure `zoom.inDuration` : déjà avancée d'autant que la transition
        const arrive = gsap.fromTo(
            next.zoom,
            { value: ZOOM.inFrom },
            { value: ZOOM.rest, duration: ZOOM.inDuration, ease: ZOOM.inEase, overwrite: true, onUpdate: () => this._applyZoom(next) }
        );
        const arriveShift = gsap.fromTo(
            next.shift,
            { in: -dir * SHIFT.in, out: 0 },
            { in: 0, out: 0, duration: ZOOM.inDuration, ease: ZOOM.inEase, overwrite: true, onUpdate: () => this._applyShift() }
        );
        if (p0 > 0) {
            out.progress(p0);
            outShift.progress(p0);
            const kIn = Math.min((p0 * duration) / ZOOM.inDuration, 1);
            arrive.progress(kIn);
            arriveShift.progress(kIn);
        }
    }

    /**
     * Reporte la translation des images (arrivée, départ, glisser) sur les plans
     * WebGL. L'image entrante d'une transition est dessinée par le plan sortant.
     */
    _applyShift() {
        const drag = this._dragShift;
        this.items.forEach((item) => {
            if (item.plane) item.plane.shift = item.shift.in + item.shift.out + drag;
        });
        const incoming = this._zoomIncoming;
        const outgoing = this._zoomOutgoing?.plane;
        if (incoming && outgoing) outgoing.nextShift = incoming.shift.in + incoming.shift.out + drag;
    }

    /** État de repos du mode slider : seul le slide actif est dans le cadre. */
    _layoutSlider() {
        this.items.forEach((item, index) => {
            const active = index === this.currentIndex;
            gsap.set(item.mask, { xPercent: active ? 0 : 100 });
            gsap.set(item.img, { xPercent: active ? 0 : -100 });
        });
    }

    // ==========================================
    // Défilement automatique & barre de progression
    // ==========================================

    startAutoSlide() {
        this.progressTween?.kill();
        this.progressTween = null;
        if (this.mode !== 'slider' || this.leaving || this.destroyed) return;

        const next = () => {
            this.progressTween = null;
            if (this.mode !== 'slider' || this.isAnimating || this.leaving) return;
            this._goTo((this.currentIndex + 1) % this.items.length, 'next');
        };

        if (!this.progressBar) {
            this.progressTween = gsap.delayedCall(SLIDER_CONFIG.autoSlideDelay, next);
            return;
        }

        // La barre se remplit une fois repliée (le repli peut durer plus que le changement d'image)
        const exit = this._barExitTl;
        const wait = exit?.isActive() ? exit.duration() - exit.time() : 0;
        if (!wait) {
            this._barExitTl?.kill();
            this._barExitTl = null;
            this._barPhase = 'fill';
            this._setBar(0, 0);
        }

        this.progressTween = gsap.to(this._bar, {
            b: 1,
            duration: SLIDER_CONFIG.autoSlideDelay,
            ease: 'none',
            delay: wait,
            onStart: () => {
                this._barPhase = 'fill';
                this._bar.a = 0;
            },
            onUpdate: () => this._renderBar(),
            onComplete: next,
        });
    }

    stopAutoSlide(resetVisually = true) {
        this.progressTween?.kill();
        this.progressTween = null;
        this._barExitTl?.kill();
        this._barExitTl = null;
        gsap.killTweensOf(this._bar);
        if (this._barPhase !== 'list') this._barPhase = 'fill';
        if (resetVisually) this._setBar(0, 0);
    }

    /** Segment visible de la barre de progression (0 → 1). */
    _setBar(a, b) {
        this._bar.a = a;
        this._bar.b = b;
        this._renderBar();
    }

    _renderBar() {
        if (!this.progressBar) return;
        const { a, b } = this._bar;
        gsap.set(this.progressBar, { xPercent: a * 100, scaleX: Math.max(0, b - a), transformOrigin: 'left center' });
    }

    /** La barre file jusqu'au bout (départ vers une page projet). */
    fillBar(duration = 0.4) {
        this.stopAutoSlide(false);
        this._barPhase = 'project';
        return gsap.to(this._bar, { a: 0, b: 1, duration, ease: 'power2.out', onUpdate: () => this._renderBar() });
    }

    /** Barre pleine, sans animation (retour d'une page projet : elle se repliera). */
    setBarFull() {
        this.stopAutoSlide(false);
        this._setBar(0, 1);
    }

    /**
     * Changement de slide : la barre finit de se remplir si besoin, puis se
     * replie vers la droite (dans les deux sens de navigation, comme la maquette).
     * Un nouveau changement pendant le remplissage final le laisse finir ;
     * pendant le repli, le repli repart de là où il en était.
     */
    _exitProgressBar() {
        this.progressTween?.kill();
        this.progressTween = null;
        if (!this.progressBar) return;
        if (this._barPhase === 'complete' && this._barExitTl?.isActive()) return;

        this._barExitTl?.kill();
        gsap.killTweensOf(this._bar);
        const { complete, completeEase, retract, retractEase } = SLIDER_CONFIG.progress;
        const tl = gsap.timeline({
            onComplete: () => {
                this._barPhase = 'fill';
                this._setBar(0, 0);
            },
        });
        this._barExitTl = tl;

        const filling = this._barPhase === 'fill';
        if (filling && 1 - this._bar.b > 0.001) {
            this._barPhase = 'complete';
            tl.to(this._bar, { b: 1, duration: complete, ease: completeEase, onUpdate: () => this._renderBar() });
        }
        tl.add(() => {
            this._barPhase = 'retract';
        });
        // Repli : l'extrémité gauche rattrape la droite
        tl.to(this._bar, { a: () => this._bar.b, duration: retract, ease: retractEase, onUpdate: () => this._renderBar() });
    }

    // ==========================================
    // Bascule slider ⇄ carrousel
    // ==========================================

    toggleCarousel() {
        if (this.isAnimating || this.leaving || this.destroyed || this._openTimer) return;

        if (this.mode === 'slider') {
            this._toCarousel();
        } else {
            this._toSlider();
        }
    }

    /**
     * Slider → Carrousel (prototype) : l'image plein écran se réduit en carte
     * au centre, avec la vague tissu ; les autres projets arrivent depuis les
     * bords de l'écran en apparaissant. La barre suit ensuite la position dans
     * la liste, et les liens About / Contact s'effacent.
     */
    _toCarousel() {
        this.isAnimating = true;
        this.stopAutoSlide(false);
        this._barPhase = 'list';
        // La barre se replie puis reste vide tant que le carrousel est ouvert
        gsap.to(this._bar, { a: this._bar.b, duration: 0.6, ease: 'power2.inOut', onUpdate: () => this._renderBar() });
        this._measureCarousel();

        const index = this.currentIndex;
        const active = this.items[index];
        this.carouselProgress = this.carouselTarget = -index * this.spacing;
        const { duration, ease } = CAROUSEL.toggle;

        // Tous les slides passent en mise en page carrousel ; le slide actif
        // reste épinglé plein écran par des styles inline, le temps de rétrécir.
        this.wrapper.classList.add('carousel-mode');
        this._pin(active.slide, '100%', '100%');
        this._markActive(index);
        this.items.forEach((item) => {
            gsap.set([item.mask, item.img], { xPercent: 0 });
            if (item.plane) item.plane.enabled = true;
            if (item !== active) {
                this._setZoom(item, 1);
                gsap.set(item.slide, { xPercent: -50, yPercent: -50 });
            }
        });
        this._listE = 0;
        this._renderCarousel(true);

        const tl = gsap.timeline({
            onComplete: () => {
                this._unpin(active.slide);
                this._toggleTl = null;
                this.isAnimating = false;
                this.mode = 'carousel';
                this._save();
                this._startCarousel();
            },
        });
        this._toggleTl = tl;

        tl.to(this, { _listE: 1, duration, ease, onUpdate: () => this._renderCarousel(true) }, 0);
        tl.to(active.slide, { width: this.itemWidth, height: this.itemHeight, duration, ease }, 0);
        // Le carrousel montre les images au cadrage exact
        tl.add(this._zoomTo(active, 1, { duration, ease }), 0);
        tl.to(this.navLinks, { autoAlpha: 0, duration: 0.6, ease: 'power2.inOut' }, 0);
        this.items.forEach((item) => {
            if (item.plane) item.plane.wave = this._waveAmount();
        });
        this.pulse(duration);
        this._setToggleLabel('close', true);
        this._setHeading(true, true);
    }

    /**
     * Carrousel → Slider : la carte du centre reprend tout l'écran pendant que
     * les autres repartent vers les bords, puis le défilement automatique
     * reprend (la barre se replie d'abord).
     */
    _toSlider() {
        this.isAnimating = true;
        const { duration } = CAROUSEL.toggle;

        const tl = this._buildCarouselExit({ duration });
        this._toggleTl = tl;
        tl.to(this.navLinks, { autoAlpha: 1, duration: 0.6, ease: 'power2.inOut' }, 0);
        this._setToggleLabel('open', true);
        this._setHeading(false, true);
        // La barre se replie depuis là où elle en était ; le remplissage reprendra ensuite
        this._exitProgressBar();
        tl.add(() => {
            const rest = this._zoomRest();
            this.items.forEach((item) => item !== this.activeItem && this._setZoom(item, rest));
            this._finishCarouselExit();
            this._toggleTl = null;
            this.isAnimating = false;
            this.mode = 'slider';
            this._save();
            this.startAutoSlide();
        });
    }

    /**
     * Sortie du carrousel, partagée par la bascule et les transitions de page :
     * le projet visé passe au centre et reprend tout l'écran, les autres cartes
     * repartent vers les bords en s'effaçant, avec la vague tissu.
     * @param {{ duration?: number, zoom?: number }} options
     *        zoom : agrandissement final de l'image (par défaut celui du slider)
     */
    _buildCarouselExit({ duration = CAROUSEL.toggle.duration, zoom = this._zoomRest() } = {}) {
        this._stopCarousel();
        const { ease, push } = CAROUSEL.toggle;

        // Si on quitte en plein défilement, le projet visé gagne
        const index = this._targetIndex();
        if (index !== this.currentIndex) {
            this.currentIndex = index;
            this._setInfo(index, true);
            this._save();
        }
        this._markActive(index);
        if (this._barPhase === 'list') this._barPhase = 'retract';

        const active = this.items[index];
        const activeX = gsap.getProperty(active.slide, 'x');
        const tl = gsap.timeline();
        const reach = window.innerWidth * push;

        this.items.forEach((item) => {
            if (item === active) return;
            const x = gsap.getProperty(item.slide, 'x');
            const side = x >= activeX ? 1 : -1;
            tl.to(item.slide, { x: x + side * reach, opacity: 0, duration, ease }, 0);
        });

        // La carte du centre garde sa position du moment, puis se recentre en grandissant
        this._pin(active.slide, this.itemWidth, this.itemHeight);
        gsap.set(active.slide, { x: activeX });
        tl.to(active.slide, { x: 0, width: '100%', height: '100%', duration, ease }, 0);
        tl.add(this._zoomTo(active, zoom, { duration, ease }), 0);
        if (active.plane) {
            tl.to(active.plane.dim, { ...OVERLAY.base, duration, ease }, 0);
            tl.to(active.plane, { gray: 0, duration, ease }, 0);
        }
        this.pulse(duration);

        return tl;
    }

    /** Retour à la mise en page slider une fois le slide actif plein écran. */
    _finishCarouselExit() {
        this._pinned = false;
        this._listE = 1;
        this.wrapper.classList.remove('carousel-mode');
        this.items.forEach((item) => {
            gsap.killTweensOf(item.slide);
            gsap.set(item.slide, { clearProps: 'all' });
            item.slide.classList.remove('active');
            item.opacity = -1;
        });
        this._layoutSlider();
        this._syncPlanes();
    }

    /** Épingle un slide au centre du wrapper, à une taille donnée (styles inline). */
    _pin(slide, width, height) {
        this._pinned = true;
        gsap.set(slide, {
            x: 0,
            xPercent: 0,
            yPercent: 0,
            position: 'absolute',
            // (pas le raccourci `inset` : GSAP ne sait pas le poser correctement)
            top: 0,
            right: 0,
            bottom: 0,
            left: 0,
            margin: 'auto',
            width,
            height,
            aspectRatio: 'auto',
            zIndex: 2,
            opacity: 1,
        });
    }

    /** Rend le slide épinglé à la mise en page carrousel (même rectangle). */
    _unpin(slide) {
        this._pinned = false;
        gsap.set(slide, { clearProps: 'position,top,right,bottom,left,margin,width,height,aspectRatio,zIndex' });
        gsap.set(slide, { xPercent: -50, yPercent: -50, x: 0 });
    }

    /**
     * Retour d'une page projet vers le carrousel (inverse de la sortie) : la
     * carte du centre est déjà en place, ses voisines arrivent depuis les bords
     * en apparaissant et elle prend son voile de carrousel.
     * @returns {gsap.core.Tween|null}
     */
    revealCarousel({ duration = CAROUSEL.toggle.toProject, ease = CAROUSEL.toggle.ease } = {}) {
        const active = this.activeItem;
        if (this.mode !== 'carousel' || !active || this.destroyed) return null;
        this._pin(active.slide, this.itemWidth, this.itemHeight);
        this._listE = 0;
        this._renderCarousel(true);
        return gsap.to(this, {
            _listE: 1,
            duration,
            ease,
            onUpdate: () => this._renderCarousel(true),
            onComplete: () => {
                this._unpin(active.slide);
                this._renderCarousel(true);
            },
        });
    }

    /** Restaure le mode carrousel sans animation (état sauvegardé en session). */
    _enterCarouselInstant() {
        this.stopAutoSlide(true);
        this._measureCarousel();

        this.wrapper.classList.add('carousel-mode');
        this.items.forEach((item) => {
            gsap.set([item.mask, item.img], { xPercent: 0 });
            gsap.set(item.slide, { xPercent: -50, yPercent: -50 });
        });
        gsap.set(this.navLinks, { autoAlpha: 0 });
        this._setToggleLabel('close');
        this._barPhase = 'list';
        this._setBar(0, 0);

        this.carouselProgress = this.carouselTarget = -this.currentIndex * this.spacing;
        this._markActive(this.currentIndex);
        this._syncPlanes();
        this._startCarousel();
    }

    /**
     * Après un changement de langue sans rechargement : le titre, le compteur,
     * le lien "Discover" et le libellé du bouton suivent le slide et le mode
     * courants (le balisage de l'autre langue porte ceux du premier slide).
     */
    refreshLang() {
        this._setInfo(this.currentIndex);
        this._setToggleLabel(this.mode === 'carousel' ? 'close' : 'open');
    }

    /**
     * Libellé du bouton "Tous les projets" / "Fermer", dans la langue de la page.
     * animate : l'ancien libellé sort vers le haut, le nouveau entre par le bas.
     */
    _setToggleLabel(state, animate = false) {
        if (!this.toggleLabel) return;
        const button = this.toggleLabel.closest('[data-label-open]');
        const text = state === 'close' ? button?.dataset.labelClose : button?.dataset.labelOpen;
        if (!text) return;

        // Le texte est dans un span intérieur, qui glisse dans le libellé (masque)
        let inner = this.toggleLabel.querySelector('.all-projects-label__text');
        if (!inner) {
            inner = document.createElement('span');
            inner.className = 'all-projects-label__text';
            inner.textContent = this.toggleLabel.textContent;
            this.toggleLabel.replaceChildren(inner);
        }

        gsap.killTweensOf(inner);
        if (!animate || prefersReducedMotion()) {
            inner.textContent = text;
            gsap.set(inner, { clearProps: 'transform,opacity' });
            return;
        }

        const { duration, ease } = TEXT;
        gsap.to(inner, {
            yPercent: -100,
            opacity: 0,
            duration,
            ease,
            onComplete: () => {
                inner.textContent = text;
                gsap.fromTo(inner, { yPercent: 100, opacity: 0 }, { yPercent: 0, opacity: 1, duration, ease });
            },
        });
    }

    // ==========================================
    // Moteur du carrousel (infini, basé sur une progression)
    // ==========================================

    /** Met à jour la taille d'un item et l'espacement (variables CSS). */
    _measureCarousel() {
        const { width, height, spacing } = measureCarousel(this.wrapper);
        this.itemWidth = width;
        this.itemHeight = height;
        this.spacing = spacing;

        const half = (this.items.length * this.spacing) / 2;
        this._wrap = gsap.utils.wrap(-half, half);
    }

    _positionOf(index, progress = this.carouselProgress) {
        return this._wrap(index * this.spacing + progress);
    }

    /** Opacité d'un slide selon sa distance au centre (1 → 0.5 à deux slides). */
    _opacityAt(position) {
        const distance = Math.min(Math.abs(position) / (this.spacing * 2), 1);
        return Math.round((1 - 0.5 * distance) * 1000) / 1000;
    }

    _closestIndex() {
        let closest = this.currentIndex;
        let min = Infinity;
        this.items.forEach((_, i) => {
            const distance = Math.abs(this._positionOf(i));
            if (distance < min) {
                min = distance;
                closest = i;
            }
        });
        return closest;
    }

    /** Index visé par la cible du défilement (en avance sur la position affichée). */
    _targetIndex() {
        const total = this.items.length;
        return (((-Math.round(this.carouselTarget / this.spacing)) % total) + total) % total;
    }

    _startCarousel() {
        this.carouselRunning = true;
        this._wheeling = false;
        this._renderCarousel(true);
    }

    _stopCarousel() {
        this.carouselRunning = false;
        this._wheeling = false;
        this._pendingOpen = false;
        this._drag = null;
        this.section?.classList.remove('is-dragging');
        window.clearTimeout(this._wheelTimeout);
        this._lastCarouselProgress = null;
        if (this.stage) this.stage.skew = 0;
    }

    /** Déplacement de molette en px, horizontal ou vertical (le plus grand des deux). */
    _wheelDelta(event) {
        let delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
        if (event.deltaMode === 1) delta *= 16;
        if (event.deltaMode === 2) delta *= window.innerHeight;
        return delta;
    }

    _onWheel(event) {
        if (this.mode === 'slider' && !this.wrapper.classList.contains('carousel-mode')) {
            this._onSliderWheel(event);
            return;
        }
        if (!this.carouselRunning) return;
        event.preventDefault();

        const delta = this._wheelDelta(event);
        this._pendingOpen = false;

        if (!this._wheeling) {
            this._wheeling = true;
            this._wheelStart = this.carouselTarget;
        }
        this.carouselTarget -= (delta * this.spacing) / CAROUSEL.wheelPerSlide;

        // Fin du geste (inertie du trackpad comprise) : on s'aligne sur un slide
        window.clearTimeout(this._wheelTimeout);
        this._wheelTimeout = window.setTimeout(() => this._snapCarousel(), CAROUSEL.snapDelay);
    }

    /**
     * Mode slider : il faut un geste franc (`wheelThreshold` px d'affilée) pour
     * changer de slide. Ensuite c'est verrouillé jusqu'à la fin de la transition
     * ET jusqu'à ce que la molette (ou l'inertie du trackpad) se soit arrêtée,
     * pour ne jamais sauter deux slides d'un coup.
     */
    _onSliderWheel(event) {
        if (this.leaving || this.destroyed) {
            this._wheelAccum = 0;
            return;
        }
        event.preventDefault();

        window.clearTimeout(this._sliderWheelTimeout);
        this._sliderWheelTimeout = window.setTimeout(() => {
            this._wheelLock = false;
            this._wheelAccum = 0;
        }, SLIDER.wheelIdle);

        if (this._wheelLock || this.isAnimating || performance.now() < this._wheelLockedUntil) return;

        this._wheelAccum += this._wheelDelta(event);
        if (Math.abs(this._wheelAccum) < SLIDER.wheelThreshold) return;

        this._wheelLock = true;
        this._wheelLockedUntil = performance.now() + SLIDER.wheelLock * 1000;
        this.navigate(this._wheelAccum > 0 ? 'next' : 'prev');
        this._wheelAccum = 0;
    }

    // ==========================================
    // Glisser & clic
    // ==========================================

    _onPointerDown(event) {
        if (event.button !== 0 || !event.isPrimary || this.leaving || this.destroyed) return;
        // Liens et boutons gardent leur comportement
        if (event.target.closest('a, button, input, label')) return;

        const carousel = this.carouselRunning;
        this._drag = {
            pointerId: event.pointerId,
            startX: event.clientX,
            startY: event.clientY,
            lastX: event.clientX,
            lastTime: event.timeStamp,
            velocity: 0, // px/ms, moyenne glissante
            startTarget: this.carouselTarget,
            carousel,
            // Mode slider : l'image se tire sur le côté (WebGL, hors transition)
            pull: !carousel && this.mode === 'slider' && this.glActive && !this.isAnimating && !this._openTimer && !prefersReducedMotion(),
            moved: false,
            axis: null,
        };

        if (carousel) {
            window.clearTimeout(this._wheelTimeout);
            this._wheeling = false;
            this._pendingOpen = false;
        }
    }

    _onPointerMove(event) {
        const drag = this._drag;
        if (!drag || event.pointerId !== drag.pointerId) return;

        const dx = event.clientX - drag.startX;
        const dy = event.clientY - drag.startY;
        if (!drag.moved && Math.hypot(dx, dy) > SLIDER_CONFIG.clickTolerance) {
            drag.moved = true;
            drag.axis = Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y';
            if (drag.carousel || (drag.pull && drag.axis === 'x')) this.section?.classList.add('is-dragging');
            // Le défilement automatique s'arrête tant qu'on tient l'image
            if (drag.pull && drag.axis === 'x') this.progressTween?.pause();
        }

        // Vitesse (px/ms) : intervalle minimal de 8 ms et plafond, pour que
        // deux événements quasi simultanés ne donnent pas un élan démesuré
        const dt = Math.max(event.timeStamp - drag.lastTime, 8);
        const instant = gsap.utils.clamp(-CAROUSEL.maxDragVelocity, CAROUSEL.maxDragVelocity, (event.clientX - drag.lastX) / dt);
        drag.velocity = drag.velocity * 0.6 + instant * 0.4;
        drag.lastX = event.clientX;
        drag.lastTime = event.timeStamp;

        if (drag.carousel && drag.moved && this.carouselRunning) {
            this.carouselTarget = drag.startTarget + dx;
        }

        // Limite franchie : passage au projet suivant tout de suite, sans attendre le lâcher
        if (drag.pull && drag.axis === 'x' && Math.abs(dx) / window.innerWidth >= DRAG.auto) {
            this._drag = null;
            this.section?.classList.remove('is-dragging');
            this._suppressClick = true;
            this._firePull(dx);
        }
    }

    _onPointerUp(event) {
        const drag = this._drag;
        if (!drag || event.pointerId !== drag.pointerId) {
            // Passage déclenché pendant le glisser : le lâcher n'est pas un clic
            this._suppressClick = false;
            return;
        }
        this._drag = null;
        this.section?.classList.remove('is-dragging');

        const dx = event.clientX - drag.startX;
        const dy = event.clientY - drag.startY;

        // Simple clic : ouvre le projet sous le pointeur
        if (!drag.moved && !this._suppressClick) {
            const index = this._slideIndexAt(event.clientX, event.clientY);
            if (index !== -1) this._openProject(index, { x: event.clientX, y: event.clientY });
            return;
        }

        if (drag.carousel) {
            if (!this.carouselRunning) return;
            // Un pointeur immobile avant le lâcher n'a plus d'élan
            const velocity = event.timeStamp - drag.lastTime > 80 ? 0 : drag.velocity;
            this.carouselTarget += velocity * CAROUSEL.dragInertia;
            this._wheelStart = drag.startTarget;
            this._wheeling = true;
            this._snapCarousel();
            return;
        }

        // Mode slider, glisser horizontal : passage si on a lâché assez loin ou
        // d'un geste vif ; sinon l'élastique ramène l'image (voir _updatePull)
        if (drag.axis === 'x') {
            const r = dx / window.innerWidth;
            const velocity = event.timeStamp - drag.lastTime > 80 ? 0 : drag.velocity;
            const flick = Math.abs(velocity) > DRAG.flick && Math.abs(r) > 0.03 && Math.sign(velocity) === Math.sign(r);
            if (Math.abs(r) > DRAG.commit || flick) {
                if (drag.pull) this._firePull(dx);
                else this.navigate(dx < 0 ? 'next' : 'prev');
            } else if (drag.pull) {
                this.progressTween?.resume();
            }
            return;
        }

        // Glisser vertical (tactile) : vers le haut = suivant
        if (Math.abs(dy) >= SLIDER.swipeThreshold) this.navigate(dy < 0 ? 'next' : 'prev');
    }

    /**
     * Glisser de l'image en mode slider, à chaque frame : ressort vers la
     * position du pointeur (avec résistance), l'image se décale, la vague se
     * réveille et la trame du projet visé apparaît depuis le bord. Mêmes calculs
     * que la transition (_slideZoom) : le relais au déclenchement est sans saut.
     */
    _updatePull(dt) {
        const pull = this._pull;
        const drag = this._drag;
        const holding = !!(drag?.pull && drag.axis === 'x');
        const r = holding ? (drag.lastX - drag.startX) / window.innerWidth : 0;
        const target = holding ? Math.sign(r) * (1 - (1 - Math.min(Math.abs(r) / DRAG.auto, 1)) ** DRAG.resist) : 0;

        if (holding) pull.fired = false;
        if (pull.fired) {
            // Transition lancée : le décalage du glisser s'efface en douceur
            pull.x *= Math.exp(-dt * DRAG.settle);
            if (Math.abs(pull.x) < 0.002) {
                pull.x = 0;
                pull.fired = false;
            }
        } else {
            for (let left = dt; left > 0; left -= 1 / 120) {
                const step = Math.min(left, 1 / 120);
                pull.v += (DRAG.springK * (target - pull.x) - DRAG.springC * pull.v) * step;
                pull.x += pull.v * step;
            }
            if (!target && Math.abs(pull.x) < 0.001 && Math.abs(pull.v) < 0.001) pull.x = pull.v = 0;
        }
        this._dragShift = -pull.x * DRAG.move;

        // Trame du projet visé (pas pendant une transition : elle a repris la main)
        if (!this.isAnimating && this.mode === 'slider' && (holding || pull.peek > 0)) {
            const side = holding ? (r < 0 ? 1 : -1) : pull.x < 0 ? 1 : -1;
            const peek = DRAG.peek * Math.min(Math.abs(pull.x), 1);
            if (!holding && peek < 0.003) this._resetPeek();
            else this._showPeek(side, peek);
        }
        this._applyShift();
        if (pull.peek > 0 && pull.target !== -1) {
            const plane = this.activeItem?.plane;
            const kIn = easeOutCubic(Math.min((pull.peek * SLIDER_CONFIG.transition.duration) / ZOOM.inDuration, 1));
            if (plane) plane.nextShift = -pull.dir * SHIFT.in * (1 - kIn) + this._dragShift;
        }
    }

    /** Aperçu de la transition vers le projet voisin (côté `side`), avancée à `peek`. */
    _showPeek(side, peek) {
        const pull = this._pull;
        const total = this.items.length;
        const item = this.activeItem;
        const plane = item?.plane;
        if (!plane) return;
        const index = (this.currentIndex + side + total) % total;
        const next = this.items[index];
        if (!next?.plane?.texture) return;

        if (pull.target !== index) {
            pull.target = index;
            pull.dir = side;
            plane.nextTexture = next.plane.texture;
        }
        pull.peek = peek;
        const kIn = easeOutCubic(Math.min((peek * SLIDER_CONFIG.transition.duration) / ZOOM.inDuration, 1));
        const zoom = item.zoom.value;
        pull.from = { zoom, shift: item.shift.in };
        plane.direction = side;
        plane.progress = peek;
        plane.scale = zoom + (ZOOM.outTo - zoom) * easeInOutCubic(peek);
        plane.nextScale = ZOOM.inFrom + (ZOOM.rest - ZOOM.inFrom) * kIn;
        item.shift.out = side * SHIFT.out * easeInOutCubic(peek);
    }

    /** Fin de l'aperçu : l'image courante seule, à sa place. */
    _resetPeek() {
        const pull = this._pull;
        const item = this.activeItem;
        pull.peek = 0;
        pull.target = -1;
        pull.from = null;
        if (!item?.plane) return;
        item.plane.nextTexture = null;
        item.plane.progress = 0;
        item.plane.nextScale = 1;
        item.shift.out = 0;
        this._applyZoom(item);
    }

    /** Glisser assez loin (ou vif) : la transition part de là où le glisser l'a laissée. */
    _firePull(dx) {
        const pull = this._pull;
        const side = dx < 0 ? 1 : -1; // tirer vers la gauche = projet suivant
        const total = this.items.length;
        const index = (this.currentIndex + side + total) % total;
        const p0 = pull.target === index ? pull.peek : 0;
        if (pull.target !== index) pull.from = null;
        pull.peek = 0;
        pull.target = -1;
        pull.fired = true;
        pull.v = 0;
        this._goTo(index, side > 0 ? 'next' : 'prev', p0);
    }

    _cancelDrag() {
        const drag = this._drag;
        this._drag = null;
        this._suppressClick = false;
        this.section?.classList.remove('is-dragging');
        if (drag?.pull) this.progressTween?.resume();
        if (drag?.carousel && drag.moved && this.carouselRunning) {
            this._wheelStart = drag.startTarget;
            this._wheeling = true;
            this._snapCarousel();
        }
    }

    /** Slide sous un point de l'écran (-1 si aucun). */
    _slideIndexAt(x, y) {
        if (!this.wrapper.classList.contains('carousel-mode')) return this.currentIndex;
        return this.items.findIndex(({ slide }) => {
            const rect = slide.getBoundingClientRect();
            return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
        });
    }

    /**
     * Ouvre la page d'un projet. En mode carrousel, un slide qui n'est pas au
     * centre y glisse d'abord, puis la transition part de lui.
     */
    _openProject(index, point = null) {
        if (this.leaving || this.destroyed || this.isAnimating || this._openTimer) return;

        if (this.mode === 'carousel' && this.carouselRunning) {
            const settled = Math.abs(this.carouselTarget - this.carouselProgress) < 2;
            if (index !== this.currentIndex || !settled || Math.abs(this._positionOf(index)) > 2) {
                this._carouselGoTo(index);
                this._pendingOpen = true;
                return;
            }
        } else if (this.mode !== 'slider' || index !== this.currentIndex) {
            return;
        }

        this._visitProject(point);
    }

    /**
     * Suit le lien « Découvrir » (tenu à jour sur le projet courant) : Barba fait la transition.
     * @param {{x: number, y: number}|null} point - point cliqué sur l'image : une
     *        onde en part, et l'ouverture démarre pendant l'onde
     */
    _visitProject(point = null) {
        if (!this.discoverBtn) return;
        if (!point || !this.glActive || prefersReducedMotion()) {
            this.discoverBtn.click();
            return;
        }
        this.stage.pulseClick(point.x, point.y);
        this._openTimer = window.setTimeout(() => {
            this._openTimer = null;
            if (!this.destroyed) this.discoverBtn.click();
        }, SLIDER_CONFIG.clickOpen * 1000);
    }

    /** Centre de l'image active à l'écran (onde d'un slide arrivé au centre du carrousel). */
    _activeCenter() {
        const rect = this.activeItem?.slide.getBoundingClientRect();
        return rect ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 } : null;
    }

    /** Fin d'un geste : on s'aligne sur le projet le plus proche de la cible. */
    _snapCarousel() {
        if (!this._wheeling) return;
        this._wheeling = false;
        this.carouselTarget = Math.round(this.carouselTarget / this.spacing) * this.spacing;
    }

    _carouselStep(direction) {
        this._pendingOpen = false;
        window.clearTimeout(this._wheelTimeout);
        this._wheeling = false;
        const step = direction === 'next' ? -1 : 1;
        this.carouselTarget = (Math.round(this.carouselTarget / this.spacing) + step) * this.spacing;
    }

    _carouselGoTo(index) {
        if (!this.carouselRunning || this.isAnimating || this.leaving) return;
        window.clearTimeout(this._wheelTimeout);
        this._wheeling = false;
        const snapped = Math.round(this.carouselTarget / this.spacing) * this.spacing;
        this.carouselTarget = snapped - this._positionOf(index, snapped);
    }

    _onResize() {
        if (!this.wrapper.classList.contains('carousel-mode') || this._pinned) return;

        const previous = this.spacing;
        this._measureCarousel();

        // La progression est remise à l'échelle : le slide courant reste centré
        if (previous > 0) {
            const ratio = this.spacing / previous;
            this.carouselProgress *= ratio;
            this.carouselTarget *= ratio;
        }
        if (this.carouselRunning) this._renderCarousel(true);
    }

    _updateCarousel(dt) {
        const diff = this.carouselTarget - this.carouselProgress;

        if (Math.abs(diff) < 0.05) {
            this.carouselProgress = this.carouselTarget;
        } else {
            // Amortissement indépendant du framerate (plus serré pendant un glisser)
            const damping = this._drag?.moved ? CAROUSEL.dragDamping : CAROUSEL.damping;
            this.carouselProgress += diff * (1 - Math.exp(-damping * dt));
        }

        const moved = this.carouselProgress - (this._lastCarouselProgress ?? this.carouselProgress);
        this._lastCarouselProgress = this.carouselProgress;

        this._renderCarousel();
        this._updateScrollFx(moved, dt);

        if (this.stage && CAROUSEL.skew) {
            const degrees = gsap.utils.clamp(-CAROUSEL.maxSkew, CAROUSEL.maxSkew, diff * CAROUSEL.skew);
            const target = -Math.tan(degrees * DEG2RAD);
            const skew = this.stage.skew + (target - this.stage.skew) * (1 - Math.exp(-12 * dt));
            this.stage.skew = Math.abs(skew) < 0.0002 ? 0 : skew;
        }

        const index = this._targetIndex();
        if (index !== this.currentIndex) {
            this.currentIndex = index;
            this._markActive(index);
            this._setInfo(index, true);
            this._save();
        }

        // Slide cliqué arrivé au centre : on ouvre son projet
        if (this._pendingOpen && Math.abs(this.carouselTarget - this.carouselProgress) < 2) {
            this._pendingOpen = false;
            this._visitProject(this._activeCenter());
        }
    }

    /**
     * Vitesse du défilement → pli des cartes, plis sur leurs bords et vague
     * dans l'image (voir _applyFx), lissés pour monter et retomber sans à-coup.
     * @param {number} moved - déplacement des images depuis la frame précédente (px)
     */
    _updateScrollFx(moved, dt) {
        if (!dt || !this.spacing) return;
        const { velocity, smoothing, bendSmoothing } = CAROUSEL.scroll;
        // Vitesse en projets / s, positive quand la liste avance (les cartes vont vers la gauche)
        const speed = prefersReducedMotion() ? 0 : -moved / this.spacing / dt;
        this._scrollFx = lerp(this._scrollFx, Math.min(Math.abs(speed) / velocity, 1), 1 - Math.exp(-dt * smoothing));
        this._bendFx = lerp(this._bendFx, gsap.utils.clamp(-1, 1, -speed / velocity), 1 - Math.exp(-dt * bendSmoothing));
        if (Math.abs(speed) > 0.01) this._flowDir = Math.sign(speed);
        if (this._scrollFx < 0.0005 && Math.abs(this._bendFx) < 0.0005) this._scrollFx = this._bendFx = 0;
    }

    /** Hors du carrousel, le pli et la vague du défilement retombent. */
    _decayScrollFx(dt) {
        const { smoothing, bendSmoothing } = CAROUSEL.scroll;
        this._scrollFx = lerp(this._scrollFx, 0, 1 - Math.exp(-dt * smoothing));
        this._bendFx = lerp(this._bendFx, 0, 1 - Math.exp(-dt * bendSmoothing));
        if (this._scrollFx < 0.0005 && Math.abs(this._bendFx) < 0.0005) this._scrollFx = this._bendFx = 0;
    }

    _renderCarousel(force = false) {
        if (!force && this._renderedProgress === this.carouselProgress) return;
        this._renderedProgress = this.carouselProgress;

        const e = this._listE;
        const reach = window.innerWidth * CAROUSEL.toggle.push;
        const active = this.activeItem;

        this.items.forEach((item, i) => {
            const position = this._positionOf(i);
            const pinned = this._pinned && item === active;

            if (!pinned) {
                // Pendant l'ouverture du carrousel, les cartes arrivent depuis les bords
                item.setX(position + (1 - e) * reach * (position >= 0 ? 1 : -1));
                const opacity = this.glActive ? e : e * this._opacityAt(position);
                if (opacity !== item.opacity) {
                    item.opacity = opacity;
                    item.slide.style.opacity = opacity;
                }
            }
            if (item.plane && this.glActive) this._applyLook(item, position / this.spacing, pinned ? e : 1);
        });
    }

    /**
     * Voile et gris d'une carte selon son écart au centre (en crans) : voile
     * noir de 30 % au centre, #232323 à 80 % et niveaux de gris à un cran.
     * focus : 0 → 1, part de l'aspect plein écran de la home (voile de 20 %).
     */
    _applyLook(item, offset, focus = 1) {
        const d = Math.min(Math.abs(offset), 1);
        const { base, center, inactive } = OVERLAY;
        const dim = item.plane.dim;
        gsap.killTweensOf(dim);
        gsap.killTweensOf(item.plane, 'gray');
        const r = lerp(center.r, inactive.r, d);
        const g = lerp(center.g, inactive.g, d);
        const b = lerp(center.b, inactive.b, d);
        const a = lerp(center.a, inactive.a, d);
        dim.r = lerp(base.r, r, focus);
        dim.g = lerp(base.g, g, focus);
        dim.b = lerp(base.b, b, focus);
        dim.a = lerp(base.a, a, focus);
        item.plane.gray = d * focus;
    }

    /** Met en avant un slide du carrousel (classe CSS : voile et gris sans WebGL). */
    _markActive(index) {
        this.items.forEach((item, i) => item.slide.classList.toggle('active', i === index));
    }

    // ==========================================
    // API pour les transitions de page
    // ==========================================

    /**
     * Fige le slider avant de quitter la home : termine vite l'animation en
     * cours et, en mode carrousel, ramène le projet visé en plein écran.
     * @param {{ keepZoom?: boolean, keepWave?: boolean, duration?: number }} options
     *        keepZoom: true garde l'agrandissement de l'image (la page suivante le
     *        reprend, voir activeZoom) ; sinon il revient à 1
     *        keepWave: true laisse l'image onduler (la page projet ondule aussi) ;
     *        sinon elle s'immobilise
     *        duration: durée du retour en plein écran depuis le carrousel (s)
     */
    async prepareLeave({ keepZoom = false, keepWave = false, duration = CAROUSEL.toggle.toProject } = {}) {
        if (this.destroyed) return;
        this._leaveWave = keepWave ? 1 : 0;
        this.leaving = true;
        this.stopAutoSlide(false);

        if (this._slideTl) await this._slideTl.timeScale(4);
        if (this._toggleTl) await this._toggleTl.timeScale(3);

        const zoom = keepZoom ? this._zoomRest() : 1;
        // Le zoom revient au cadrage exact, sauf si la page suivante le reprend
        if (this.mode === 'slider' && this.activeItem && !keepZoom) {
            this._zoomTo(this.activeItem, 1, { duration: 0.6, ease: 'power2.inOut' });
        }
        // La vague s'arrête si la page suivante est immobile
        const plane = this.activeItem?.plane;
        if (plane) gsap.to(plane, { wave: this._waveAmount(), duration: 0.6, ease: 'power2.inOut', overwrite: 'auto' });

        if (this.mode === 'carousel' && this.wrapper.classList.contains('carousel-mode')) {
            await this._buildCarouselExit({ duration, zoom });
            this._finishCarouselExit();
            // Le plan du slide actif retrouve la vague choisie pour la page suivante
            if (plane) plane.wave = this._waveAmount();
        }
    }

    /**
     * Applique un agrandissement à l'image active (animation pilotée par une
     * transition de page, voir project-background.js).
     */
    setActiveZoom(value) {
        const item = this.activeItem;
        if (!item || this.destroyed) return;
        gsap.killTweensOf(item.zoom);
        item.zoom.value = value;
        this._applyZoom(item);
    }

    /**
     * Voile imposé au slide actif (retour d'une page projet), gardé même quand
     * le WebGL se met en place ; `null` rend la main au slider.
     */
    holdActiveDim(alpha) {
        this._heldDim = alpha;
        if (alpha != null) this.setActiveDim(alpha);
    }

    /** Voile du slide actif, sans animation (relais depuis une page projet). */
    setActiveDim(alpha) {
        const item = this.activeItem;
        if (!item) return;
        if (item.overlay) gsap.set(item.overlay, { backgroundColor: `rgba(0, 0, 0, ${alpha})` });
        if (item.plane) {
            gsap.killTweensOf(item.plane.dim);
            Object.assign(item.plane.dim, { r: 0, g: 0, b: 0, a: alpha });
        }
    }

    /** Assombrit (ou éclaircit) le voile du slide actif. */
    dimActive(alpha, duration = 0.3) {
        const item = this.activeItem;
        if (!item) return;
        if (item.overlay) gsap.to(item.overlay, { backgroundColor: `rgba(0, 0, 0, ${alpha})`, duration, ease: 'power2.out' });
        if (item.plane) gsap.to(item.plane.dim, { r: 0, g: 0, b: 0, a: alpha, duration, ease: 'power2.out', overwrite: true });
    }

    // ==========================================
    // Infos du projet
    // ==========================================

    _activeImage() {
        return this.activeItem?.img?.getAttribute('src') || null;
    }

    _save() {
        writeSliderState({ index: this.currentIndex, mode: this.mode, image: this._activeImage() });
    }

    /**
     * Met à jour titre, compteur et lien "Discover". Si `animate` : les lignes
     * du titre sortent vers le haut en cascade puis les nouvelles entrent par
     * le bas (chaque ligne dans son masque), et les chiffres du compteur qui
     * changent défilent.
     */
    _setInfo(index, animate = false) {
        const project = this.projects[index];
        if (!project) return;

        if (this.discoverBtn) this.discoverBtn.href = url(`/${project.slug}`);
        this._setCounter(index, animate);
        if (this._listHeading) headingSwap(this.headingEl, escapeHtml(project.title), { animate });

        this._infoTl?.kill();
        this._infoTl = null;
        if (!this.titleEl) return;

        const apply = () => {
            this._unsplitTitle();
            this.titleEl.textContent = project.title;
        };

        if (!animate || prefersReducedMotion()) {
            apply();
            return;
        }

        const { duration, stagger, ease } = TEXT;
        this._infoTl = gsap.to(this._splitTitle(), {
            yPercent: -100,
            opacity: 0,
            duration,
            stagger,
            ease,
            onComplete: () => {
                apply();
                this._infoTl = gsap.fromTo(
                    this._splitTitle(),
                    { yPercent: 100, opacity: 0 },
                    { yPercent: 0, opacity: 1, duration, stagger, ease, onComplete: () => this._unsplitTitle() }
                );
            },
        });
    }

    /**
     * Grand titre : le nom du projet courant en mode « Tous les projets »
     * (prototype V4), le nom du site sinon. Les lignes changent dans leurs masques.
     */
    _setHeading(list, animate = false) {
        if (!this.headingEl) return;
        this._listHeading = list;
        const project = this.projects[this.currentIndex];
        const html = list ? escapeHtml(project?.title || '') : this.headingEl.dataset.homeTitle;
        if (html !== undefined) headingSwap(this.headingEl, html, { animate });
    }

    /** Découpe le titre affiché en lignes, chacune dans un masque. */
    _splitTitle() {
        this._unsplitTitle();
        this._titleSplit = SplitText.create(this.titleEl, { type: 'lines', mask: 'lines' });
        return this._titleSplit.lines;
    }

    /** Rend au titre son texte d'un seul bloc (il se recoupe seul au redimensionnement). */
    _unsplitTitle() {
        this._titleSplit?.revert();
        this._titleSplit = null;
    }

    /**
     * Compteur : le numéro courant (dans un span, qui disparaît puis réapparaît
     * au changement) suivi du total, qui ne bouge pas. Rendu identique au
     * texte d'origine ("(01/12)", maquette V2).
     */
    _buildCounter() {
        if (!this.counterEl) return;
        const total = String(this.projects.length || this.items.length).padStart(2, '0');

        const current = document.createElement('span');
        current.className = 'project-counter__current';
        this._counterCurrent = current;
        this.counterEl.replaceChildren(document.createTextNode('('), current, document.createTextNode(`/${total})`));
        this._counterIndex = -1;
    }

    /** Affiche le numéro d'un slide : l'ancien s'efface, le nouveau apparaît sur place. */
    _setCounter(index, animate = false) {
        const current = this._counterCurrent;
        if (!current) return;

        const previous = this._counterIndex;
        this._counterIndex = index;
        const text = String(index + 1).padStart(2, '0');

        gsap.killTweensOf(current);
        if (!animate || previous === -1 || prefersReducedMotion()) {
            current.textContent = text;
            gsap.set(current, { clearProps: 'opacity' });
            return;
        }

        const { duration, ease } = TEXT;
        gsap.to(current, {
            opacity: 0,
            duration,
            ease,
            onComplete: () => {
                current.textContent = text;
                gsap.to(current, { opacity: 1, duration, ease });
            },
        });
    }

    // ==========================================
    // Nettoyage
    // ==========================================

    destroy() {
        if (this.destroyed) return;
        this.destroyed = true;

        this._abort.abort();
        window.clearTimeout(this._openTimer);
        this._openTimer = null;
        this._stopCarousel();
        window.clearTimeout(this._sliderWheelTimeout);
        gsap.ticker.remove(this._tick);

        this.progressTween?.kill();
        this._barExitTl?.kill();
        this._slideTl?.kill();
        this._toggleTl?.kill();
        this._infoTl?.kill();
        this._unsplitTitle();
        if (this._counterCurrent) gsap.killTweensOf(this._counterCurrent);
        this._pulse?.kill();
        gsap.killTweensOf(this._bar);

        if (this.progressBar) gsap.killTweensOf(this.progressBar);
        gsap.killTweensOf(this.navLinks);
        this.items.forEach((item) => {
            gsap.killTweensOf([item.slide, item.mask, item.img, item.overlay, item.zoom].filter(Boolean));
            if (item.plane) {
                gsap.killTweensOf(item.plane);
                gsap.killTweensOf(item.plane.dim);
            }
        });

        if (this.stage) {
            this.items.forEach((item) => item.plane && this.stage.removePlane(item.plane));
            this.stage.unmount(this);
        }
        this.stage = null;
        this.glActive = false;
    }
}

// ---------------------------------------------------------
// Instance unique
// ---------------------------------------------------------

let instance = null;

/** Retourne le slider actif (ou null hors de la home). */
export function getHomeSlider() {
    return instance;
}

/**
 * Crée le slider de la home pour un conteneur Barba (détruit le précédent).
 * @param {ParentNode} container
 * @param {{ autoStart?: boolean }} [options]
 */
export function initHomeSlider(container = document, options = {}) {
    destroyHomeSlider();
    if (!container.querySelector('.wrapperProjects')) return null;
    instance = new HomeSlider(container, options);
    return instance;
}

export function destroyHomeSlider() {
    instance?.destroy();
    instance = null;
}

export default HomeSlider;
