import gsap from 'gsap';
import { SplitText } from 'gsap/SplitText';
import { readSliderState, writeSliderState } from './slider-state.js';
import { getStage } from './webgl/stage.js';
import { url } from './i18n.js';

/**
 * Réglages du slider — tout ce qui se "sent" à l'écran est ici.
 */
export const SLIDER_CONFIG = {
    // Pause (secondes) entre la fin d'un changement d'image et le début du suivant :
    // c'est le temps que met la barre de progression à se remplir
    autoSlideDelay: 2.3,

    // Barre de progression au changement de slide : si elle n'était pas pleine
    // (clic, clavier, molette, glisser), elle finit de se remplir (`complete`),
    // puis elle se replie vers la droite (`retract`). Le remplissage suivant ne
    // part qu'une fois la barre repliée. power2 = courbe cubique de la maquette.
    progress: { complete: 0.5, completeEase: 'power2.out', retract: 1.4, retractEase: 'power2.inOut' },

    // false : tout passe par le DOM (balayage par masque, voiles et gris en CSS)
    webgl: true,

    // Changement de slide en WebGL (voir webgl/shaders/effects)
    // 'halftone' (trame de points) · 'wave' (balayage liquide, ~1.3 s) · 'dissolve' · 'fade'
    // halftone : `ease: 'none'`, la bande de points traverse l'image à vitesse constante
    // (elle entre par un bord et sort par l'autre, un ease la ferait traîner sur les bords).
    // Sa largeur se règle dans halftone.glsl (HT_BAND, HT_WOBBLE)
    transition: { effect: 'halftone', duration: 1, ease: 'none' },
    // Vague façon tissu (WebGL) : l'image ondule légèrement au repos (slider,
    // carrousel et fond des pages projet), et la vague accélère pendant le
    // changement de slide (×`boost` à mi-parcours). `speed` en rad/s.
    // Amplitudes et décalage rouge / bleu : constantes de plane.frag.
    // Arrivée sur une page projet : la vague s'amplifie (`peak` × l'ondulation
    // au repos) et accélère en `rise` s, puis revient au calme en `settle` s.
    // `fadeIn` : durée d'installation de la vague quand la home passe en WebGL.
    // Pas de vague avec « réduire les animations ».
    wave: { speed: 2.2, boost: 4, fadeIn: 1, arrival: { peak: 3.5, rise: 0.5, settle: 1.4 } },
    // Repli sans WebGL : balayage par masque
    fallbackTransition: { duration: 0.7, ease: 'power2.inOut' },

    // Léger zoom des images en mode slider (1 = cadrage `object-fit: cover` exact).
    // Au repos l'image est à `rest`, un peu agrandie. Au changement, celle qui part
    // revient à `outTo` pendant la transition ; celle qui arrive descend de
    // `inFrom` à `rest`, un peu plus longtemps que la transition, pour finir en douceur.
    // Pas de zoom avec « réduire les animations ».
    zoom: { rest: 1.06, outTo: 1, outEase: 'power2.inOut', inFrom: 1.21, inDuration: 1.8, inEase: 'power2.out' },

    // Titre et compteur au changement de projet. Titre : chaque ligne sort vers
    // le haut, en cascade (`stagger` par ligne), puis les nouvelles entrent par
    // le bas. Compteur : seuls les chiffres qui changent défilent.
    // power2.inOut = cubic-bezier(.65, 0, .35, 1), la courbe des survols
    text: { duration: 0.45, stagger: 0.09, ease: 'power2.inOut' },

    // Mode slider : molette / trackpad et glisser (tactile ou souris)
    slider: {
        wheelThreshold: 30, // px de molette cumulés pour changer de slide (un seul changement par geste)
        swipeThreshold: 50, // px de glisser pour changer de slide
    },

    // En dessous de ce déplacement (px), un appui est un clic : il ouvre le projet
    clickTolerance: 6,

    carousel: {
        damping: 5, // vitesse de rattrapage de la position (1/s)
        dragDamping: 18, // rattrapage pendant un glisser (l'image suit le pointeur de près)
        dragInertia: 160, // ms d'élan conservées au lâcher
        maxDragVelocity: 4, // px/ms : plafond de l'élan (≈ 1 slide de plus pour un geste vif)
        wheelSpeed: 1.4, // px de défilement par px de molette
        snapThreshold: 0.12, // fraction d'un slide à dépasser pour passer au suivant
        enterOffset: 150, // px de décalage des slides à l'entrée / la sortie
        skew: 0.006, // inclinaison (degrés) par px de retard — 0 pour désactiver
        maxSkew: 6,
        // Ondulation des images au défilement (molette, glisser), en WebGL :
        // effet maximal à `speed` px/s, lissé par `damping` (1/s).
        // `bend` : courbure (fraction de la largeur), `wave` : hauteur des vagues
        // (fraction de la hauteur), `split` : décalage rouge / bleu (fraction de
        // la largeur). `bend: 0, wave: 0, split: 0` pour désactiver.
        flow: { speed: 2500, damping: 8, bend: 0.06, wave: 0.03, split: 0.01 },
    },

    // Voiles posés sur les images (rgb 0..1 + opacité) — identiques au CSS
    overlay: {
        base: { r: 0, g: 0, b: 0, a: 0.2 }, // #00000033
        inactive: { r: 35 / 255, g: 35 / 255, b: 35 / 255, a: 0.8 }, // #232323CC
    },
};

const { carousel: CAROUSEL, overlay: OVERLAY, slider: SLIDER, zoom: ZOOM, text: TEXT } = SLIDER_CONFIG;

gsap.registerPlugin(SplitText);
const DEG2RAD = Math.PI / 180;
const prefersReducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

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
                setX: gsap.quickSetter(slide, 'x', 'px'),
                opacity: -1,
            };
        });

        this.prevBtn = container.querySelector('.carousel-btn-prev');
        this.nextBtn = container.querySelector('.carousel-btn-next');
        this.titleEl = container.querySelector('.project-title');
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

        // Timelines en cours
        this.progressTween = null;
        this._slideTl = null;
        this._toggleTl = null;
        this._infoTl = null;

        // Compteur "01 / 12" : un emplacement par chiffre, qui défile quand le chiffre change
        this._counterSlots = [];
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
        this._sliderWheelTimeout = 0;
        this._drag = null;
        this._pendingOpen = false;

        // Zoom : l'image entrante d'une transition WebGL est dessinée par le plan sortant
        this._zoomOutgoing = null;
        this._zoomIncoming = null;
        this._titleSplit = null;

        // Barre de progression : 'fill' (remplissage), 'complete' (fin du
        // remplissage après un clic), 'retract' (repli vers la droite)
        this._barPhase = 'fill';
        this._barExitTl = null;
        this._leaveWave = 0; // force de la vague en quittant la home (voir prepareLeave)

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

    /** Démarre le défilement automatique (après l'animation d'entrée de la page). */
    start() {
        if (this.destroyed || this.leaving) return;
        if (this.mode === 'slider' && !this.isAnimating) this.startAutoSlide();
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

    // ==========================================
    // WebGL
    // ==========================================

    _setupGL() {
        const stage = SLIDER_CONFIG.webgl ? getStage() : null;
        if (!stage) return;

        this.stage = stage;
        stage.mount(this.wrapper, this);
        stage.setEffect(prefersReducedMotion() ? 'fade' : SLIDER_CONFIG.transition.effect);
        stage.onContextLost = () => this._disableGL();
        stage.waveSpeed = SLIDER_CONFIG.wave.speed;
        stage.waveBoost = SLIDER_CONFIG.wave.boost;
        stage.flowBend = CAROUSEL.flow.bend;
        stage.flowWave = CAROUSEL.flow.wave;
        stage.flowSplit = CAROUSEL.flow.split;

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
            .catch((error) => console.warn('[home-slider] WebGL désactivé :', error));
    }

    /** Le passage DOM → WebGL se fait hors d'un balayage DOM, pour être invisible. */
    _enableGLWhenIdle() {
        if (!this.glReady || this.glActive || this.destroyed || this._released || this._slideTl) return;

        this.glActive = true;
        this._syncPlanes();
        // Les <img> sont immobiles : la vague part de zéro et s'installe en
        // douceur, sinon l'image saute au passage DOM → WebGL
        const wave = this._waveAmount();
        if (wave > 0) {
            this.items.forEach((item) => {
                if (!item.plane) return;
                item.plane.wave = 0;
                gsap.to(item.plane, { wave, duration: SLIDER_CONFIG.wave.fadeIn, ease: 'power1.inOut', overwrite: 'auto' });
            });
        }
        // Première image dessinée avant de masquer les <img>
        this.stage.render(gsap.ticker.time, true);
        this.wrapper.classList.add('is-gl');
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
            gsap.killTweensOf(plane.dim);
            gsap.killTweensOf(plane, 'gray');

            plane.enabled = carousel || active;
            plane.progress = 0;
            plane.nextTexture = null;
            plane.gray = carousel && !active ? 1 : 0;
            plane.wave = this._waveAmount();
            Object.assign(plane.dim, carousel && !active ? OVERLAY.inactive : OVERLAY.base);
        });
    }

    _tick(time, deltaMs) {
        if (this.carouselRunning) this._updateCarousel(Math.min(deltaMs, 100) / 1000);
        // Pendant une transition vers une page projet, celle-ci a repris le canvas
        // et le dessine (plans de la home compris)
        if (this.glActive && this.stage.owner === this) this.stage.render(time);
    }

    // ==========================================
    // Navigation
    // ==========================================

    navigate(direction) {
        if (this.isAnimating || this.leaving || this.destroyed) return;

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
    _goTo(nextIndex, direction) {
        if (this.isAnimating || nextIndex === this.currentIndex) return;
        this.isAnimating = true;

        const prevIndex = this.currentIndex;
        this.currentIndex = nextIndex;

        this._exitProgressBar();
        this._setInfo(nextIndex, true);
        this._save();

        const tl = this.glActive
            ? this._slideWithShader(prevIndex, nextIndex, direction)
            : this._slideWithMask(prevIndex, nextIndex, direction);

        this._slideTl = tl;
        tl.eventCallback('onComplete', () => {
            this._slideTl = null;
            this.isAnimating = false;
            this._enableGLWhenIdle();
            if (!this.leaving) this.startAutoSlide();
        });
    }

    _slideWithShader(prevIndex, nextIndex, direction) {
        const from = this.items[prevIndex].plane;
        const to = this.items[nextIndex].plane;
        const { duration, ease } = SLIDER_CONFIG.transition;

        const time = prefersReducedMotion() ? 0.5 : duration;

        from.nextTexture = to.texture;
        from.direction = direction === 'prev' ? -1 : 1;
        from.progress = 0;
        this._zoomOutgoing = this.items[prevIndex];
        this._zoomIncoming = this.items[nextIndex];
        this._slideZoom(prevIndex, nextIndex, time);

        return gsap
            .timeline()
            .to(from, { progress: 1, duration: time, ease })
            .add(() => {
                // Le plan sortant affiche déjà la nouvelle image : on passe le relais
                to.enabled = true;
                from.enabled = false;
                from.progress = 0;
                from.nextTexture = null;
                from.nextScale = 1;
                to.direction = from.direction; // la vague garde le sens du dernier balayage
                this._zoomOutgoing = this._zoomIncoming = null;
                this._layoutSlider();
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
     * Changement de slide : l'image qui part revient au cadrage exact pendant
     * la transition (depuis sa taille du moment), celle qui arrive se pose.
     */
    _slideZoom(prevIndex, nextIndex, duration) {
        if (prefersReducedMotion()) return;
        const prev = this.items[prevIndex];
        const next = this.items[nextIndex];
        this._zoomTo(prev, ZOOM.outTo, { duration, ease: ZOOM.outEase });
        gsap.fromTo(
            next.zoom,
            { value: ZOOM.inFrom },
            { value: ZOOM.rest, duration: ZOOM.inDuration, ease: ZOOM.inEase, overwrite: true, onUpdate: () => this._applyZoom(next) }
        );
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
        }

        this.progressTween = gsap.fromTo(
            this.progressBar,
            { scaleX: 0, transformOrigin: 'left center' },
            {
                scaleX: 1,
                duration: SLIDER_CONFIG.autoSlideDelay,
                ease: 'none',
                delay: wait,
                immediateRender: !wait,
                onComplete: next,
            }
        );
    }

    stopAutoSlide(resetVisually = true) {
        this.progressTween?.kill();
        this.progressTween = null;
        this._barExitTl?.kill();
        this._barExitTl = null;
        this._barPhase = 'fill';

        if (this.progressBar) {
            gsap.killTweensOf(this.progressBar);
            if (resetVisually) gsap.set(this.progressBar, { scaleX: 0, transformOrigin: 'left center' });
        }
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
        gsap.killTweensOf(this.progressBar);
        const { complete, completeEase, retract, retractEase } = SLIDER_CONFIG.progress;
        const tl = gsap.timeline({
            onComplete: () => {
                this._barPhase = 'fill';
            },
        });
        this._barExitTl = tl;

        const filling = this._barPhase !== 'retract';
        const remaining = 1 - gsap.getProperty(this.progressBar, 'scaleX');
        if (filling && remaining > 0.001) {
            this._barPhase = 'complete';
            tl.to(this.progressBar, { scaleX: 1, duration: complete, ease: completeEase });
        }
        tl.add(() => {
            this._barPhase = 'retract';
        });
        // Repli : l'extrémité gauche rattrape la droite (la barre est pleine
        // ou déjà ancrée à droite : changer l'origine ne la fait pas bouger)
        tl.set(this.progressBar, { transformOrigin: 'right center' });
        tl.to(this.progressBar, { scaleX: 0, duration: retract, ease: retractEase });
    }

    // ==========================================
    // Bascule slider ⇄ carrousel
    // ==========================================

    toggleCarousel() {
        if (this.isAnimating || this.leaving || this.destroyed) return;

        if (this.mode === 'slider') {
            this._toCarousel();
        } else {
            this._toSlider();
        }
    }

    /**
     * Slider → Carrousel (une seule timeline) :
     * le slide actif rétrécit au centre pendant que les autres glissent à leur place.
     */
    _toCarousel() {
        this.isAnimating = true;
        this.stopAutoSlide(true);
        this._measureCarousel();

        const index = this.currentIndex;
        const active = this.items[index];
        this.carouselProgress = this.carouselTarget = -index * this.spacing;

        // Tous les slides passent en mise en page carrousel ; le slide actif
        // reste épinglé plein écran par des styles inline, le temps de rétrécir.
        this.wrapper.classList.add('carousel-mode');
        this._pin(active.slide, '100%', '100%');
        this._markActive(index, true);
        this.items.forEach((item) => {
            gsap.set([item.mask, item.img], { xPercent: 0 });
            if (item.plane) item.plane.enabled = true;
            if (item !== active) this._setZoom(item, 1);
        });

        const tl = gsap.timeline({
            onComplete: () => {
                this._unpin(active.slide);
                this._toggleTl = null;
                this.isAnimating = false;
                this.mode = 'carousel';
                this._save();
                this._setToggleLabel('close');
                this._startCarousel();
            },
        });
        this._toggleTl = tl;

        tl.to(this.navLinks, { y: -20, autoAlpha: 0, duration: 0.4, ease: 'power2.inOut' }, 0);
        tl.to(active.slide, { width: this.itemWidth, height: this.itemHeight, duration: 0.8, ease: 'power3.inOut' }, 0);
        // Le carrousel montre les images au cadrage exact
        tl.add(this._zoomTo(active, 1, { duration: 0.8, ease: 'power3.inOut' }), 0);
        this.items.forEach((item) => {
            if (item.plane) item.plane.wave = this._waveAmount();
        });

        // Les voisins entrent en cascade, du plus proche au plus éloigné
        const reach = window.innerWidth / 2 + this.itemWidth;
        this.items
            .map((item, i) => ({ item, pos: this._positionOf(i) }))
            .filter(({ item }) => item !== active)
            .sort((a, b) => Math.abs(a.pos) - Math.abs(b.pos))
            .forEach(({ item, pos }, rank) => {
                const opacity = this._opacityAt(pos);
                item.opacity = opacity;

                if (Math.abs(pos) > reach) {
                    gsap.set(item.slide, { xPercent: -50, yPercent: -50, x: pos, opacity });
                    return;
                }

                const offset = pos >= 0 ? CAROUSEL.enterOffset : -CAROUSEL.enterOffset;
                gsap.set(item.slide, { xPercent: -50, yPercent: -50, x: pos + offset, opacity: 0 });
                tl.to(item.slide, { x: pos, opacity, duration: 0.7, ease: 'power3.out' }, 0.35 + rank * 0.04);
            });
    }

    /**
     * Carrousel → Slider : les voisins s'effacent, le slide actif reprend
     * tout l'écran, puis les liens de navigation reviennent.
     */
    _toSlider() {
        this.isAnimating = true;

        const tl = this._buildCarouselExit({ expandDuration: 0.8 });
        this._toggleTl = tl;
        const active = this.activeItem;
        const rest = this._zoomRest();

        // L'image reprend son léger zoom en même temps qu'elle s'agrandit
        tl.add(this._zoomTo(active, rest, { duration: 0.8, ease: 'power3.inOut' }), 0.3);
        tl.to(this.navLinks, { y: 0, autoAlpha: 1, duration: 0.4, ease: 'power2.out' }, '-=0.35');
        tl.add(() => {
            this.items.forEach((item) => item !== active && this._setZoom(item, rest));
            this._finishCarouselExit();
            this._toggleTl = null;
            this.isAnimating = false;
            this.mode = 'slider';
            this._save();
            this._setToggleLabel('open');
            this.startAutoSlide();
        });
    }

    /**
     * Sortie du carrousel, partagée par la bascule et les transitions de page.
     * @param {{ expand?: boolean, expandDuration?: number }} options
     *        expand: false laisse le slide actif épinglé à sa taille carrousel
     */
    _buildCarouselExit({ expand = true, expandDuration = 0.8 } = {}) {
        this._stopCarousel();

        // Si on quitte en plein défilement, le slide le plus proche du centre gagne
        const index = this._closestIndex();
        if (index !== this.currentIndex) {
            this.currentIndex = index;
            this._setInfo(index, true);
            this._save();
        }
        this._markActive(index);

        const active = this.items[index];
        const activeX = gsap.getProperty(active.slide, 'x');
        const tl = gsap.timeline();

        this.items.forEach((item) => {
            if (item === active) return;
            const x = gsap.getProperty(item.slide, 'x');
            const offset = x >= activeX ? CAROUSEL.enterOffset : -CAROUSEL.enterOffset;
            tl.to(item.slide, { x: x + offset, opacity: 0, duration: 0.4, ease: 'power2.in' }, 0);
        });

        tl.to(active.slide, { x: 0, duration: 0.3, ease: 'power2.out' }, 0);
        tl.add(() => this._pin(active.slide, this.itemWidth, this.itemHeight), 0.3);

        if (expand) {
            tl.to(active.slide, { width: '100%', height: '100%', duration: expandDuration, ease: 'power3.inOut' }, 0.3);
        }

        return tl;
    }

    /** Retour à la mise en page slider une fois le slide actif plein écran. */
    _finishCarouselExit() {
        this._pinned = false;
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

    /** Restaure le mode carrousel sans animation (état sauvegardé en session). */
    _enterCarouselInstant() {
        this.stopAutoSlide(true);
        this._measureCarousel();

        this.wrapper.classList.add('carousel-mode');
        this.items.forEach((item) => {
            gsap.set([item.mask, item.img], { xPercent: 0 });
            gsap.set(item.slide, { xPercent: -50, yPercent: -50 });
        });
        gsap.set(this.navLinks, { y: -20, autoAlpha: 0 });
        this._setToggleLabel('close');

        this.carouselProgress = this.carouselTarget = -this.currentIndex * this.spacing;
        this._markActive(this.currentIndex, true);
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

    /** Libellé du bouton "Tous les projets" / "Fermer", dans la langue de la page. */
    _setToggleLabel(state) {
        if (!this.toggleLabel) return;
        const button = this.toggleLabel.closest('[data-label-open]');
        const text = state === 'close' ? button?.dataset.labelClose : button?.dataset.labelOpen;
        if (text) this.toggleLabel.textContent = text;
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
        if (this.stage) {
            this.stage.skew = 0;
            this.stage.flow = 0;
        }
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
        this.carouselTarget -= delta * CAROUSEL.wheelSpeed;

        // Fin du geste (inertie du trackpad comprise) : on s'aligne sur un slide
        window.clearTimeout(this._wheelTimeout);
        this._wheelTimeout = window.setTimeout(() => this._snapCarousel(), 120);
    }

    /**
     * Mode slider : un geste de molette ou de trackpad = un changement de slide.
     * Le geste (inertie du trackpad comprise) reste verrouillé tant que des
     * événements arrivent, pour ne pas enchaîner plusieurs slides d'un coup.
     */
    _onSliderWheel(event) {
        if (this.leaving || this.destroyed || this.isAnimating) {
            this._wheelAccum = 0;
            return;
        }
        event.preventDefault();

        window.clearTimeout(this._sliderWheelTimeout);
        this._sliderWheelTimeout = window.setTimeout(() => {
            this._wheelLock = false;
            this._wheelAccum = 0;
        }, 200);

        if (this._wheelLock) return;

        this._wheelAccum += this._wheelDelta(event);
        if (Math.abs(this._wheelAccum) < SLIDER.wheelThreshold) return;

        this._wheelLock = true;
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
            moved: false,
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
            if (drag.carousel) this.section?.classList.add('is-dragging');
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
    }

    _onPointerUp(event) {
        const drag = this._drag;
        if (!drag || event.pointerId !== drag.pointerId) return;
        this._drag = null;
        this.section?.classList.remove('is-dragging');

        const dx = event.clientX - drag.startX;
        const dy = event.clientY - drag.startY;

        // Simple clic : ouvre le projet sous le pointeur
        if (!drag.moved) {
            const index = this._slideIndexAt(event.clientX, event.clientY);
            if (index !== -1) this._openProject(index);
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

        // Mode slider : un glisser franc change de slide (vers la gauche ou le haut = suivant)
        const horizontal = Math.abs(dx) >= Math.abs(dy);
        const distance = horizontal ? dx : dy;
        if (Math.abs(distance) >= SLIDER.swipeThreshold) {
            this.navigate(distance < 0 ? 'next' : 'prev');
        }
    }

    _cancelDrag() {
        const drag = this._drag;
        this._drag = null;
        this.section?.classList.remove('is-dragging');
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
    _openProject(index) {
        if (this.leaving || this.destroyed || this.isAnimating) return;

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

        this._visitProject();
    }

    /** Suit le lien « Découvrir » (tenu à jour sur le projet courant) : Barba fait la transition. */
    _visitProject() {
        if (!this.discoverBtn) return;
        this.discoverBtn.click();
    }

    _snapCarousel() {
        if (!this._wheeling) return;
        this._wheeling = false;

        const start = Math.round(this._wheelStart / this.spacing);
        const raw = this.carouselTarget / this.spacing;
        const moved = raw - start;

        let snapped;
        if (Math.abs(moved) < CAROUSEL.snapThreshold) {
            snapped = start; // geste trop court : retour au slide de départ
        } else if (Math.abs(moved) < 1) {
            snapped = start + Math.sign(moved); // un petit geste suffit pour avancer d'un slide
        } else {
            snapped = Math.round(raw);
        }

        this.carouselTarget = snapped * this.spacing;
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
        this._updateFlow(moved, dt);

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
            this._visitProject();
        }
    }

    /**
     * Vitesse du défilement → ondulation des images (stage.flow, plane.vert).
     * @param {number} moved - déplacement des images depuis la frame précédente (px)
     */
    _updateFlow(moved, dt) {
        if (!this.stage || !dt) return;
        const { speed, damping } = CAROUSEL.flow;
        const target = prefersReducedMotion() ? 0 : gsap.utils.clamp(-1, 1, moved / dt / speed);
        const flow = this.stage.flow + (target - this.stage.flow) * (1 - Math.exp(-damping * dt));
        this.stage.flow = Math.abs(flow) < 0.002 && target === 0 ? 0 : flow;
    }

    _renderCarousel(force = false) {
        if (!force && this._renderedProgress === this.carouselProgress) return;
        this._renderedProgress = this.carouselProgress;

        this.items.forEach((item, i) => {
            const position = this._positionOf(i);
            item.setX(position);

            const opacity = this._opacityAt(position);
            if (opacity !== item.opacity) {
                item.opacity = opacity;
                item.slide.style.opacity = opacity;
            }
        });
    }

    /** Met en avant un slide du carrousel (classe CSS + voile / gris du plan). */
    _markActive(index, immediate = false) {
        this.items.forEach((item, i) => {
            const active = i === index;
            if (item.slide.classList.contains('active') === active && !immediate) return;
            item.slide.classList.toggle('active', active);

            if (!item.plane) return;
            const duration = immediate ? 0 : 0.4;
            gsap.to(item.plane.dim, { ...(active ? OVERLAY.base : OVERLAY.inactive), duration, ease: 'power1.out', overwrite: true });
            gsap.to(item.plane, { gray: active ? 0 : 1, duration, ease: 'power1.out', overwrite: 'auto' });
        });
    }

    // ==========================================
    // API pour les transitions de page
    // ==========================================

    /**
     * Fige le slider avant de quitter la home : termine vite l'animation en
     * cours et, en mode carrousel, isole le slide actif.
     * @param {{ expand?: boolean, keepZoom?: boolean }} options
     *        expand: false laisse le slide actif à sa taille carrousel (à agrandir
     *        ensuite avec expandActive())
     *        keepZoom: true garde l'agrandissement de l'image (la page suivante le
     *        reprend, voir activeZoom) ; sinon il revient à 1
     *        keepWave: true laisse l'image onduler (la page projet ondule aussi) ;
     *        sinon elle s'immobilise
     */
    async prepareLeave({ expand = true, keepZoom = false, keepWave = false } = {}) {
        if (this.destroyed) return;
        this._leaveWave = keepWave ? 1 : 0;
        this.leaving = true;
        this.stopAutoSlide(false);

        if (this._slideTl) await this._slideTl.timeScale(4);
        if (this._toggleTl) await this._toggleTl.timeScale(3);

        // Le zoom revient au cadrage exact, sauf si la page suivante le reprend
        if (this.mode === 'slider' && this.activeItem && !keepZoom) {
            this._zoomTo(this.activeItem, 1, { duration: 0.6, ease: 'power2.inOut' });
        }
        // La vague s'arrête si la page suivante est immobile
        const plane = this.activeItem?.plane;
        if (plane) gsap.to(plane, { wave: this._waveAmount(), duration: 0.6, ease: 'power2.inOut', overwrite: 'auto' });

        if (this.mode === 'carousel' && this.wrapper.classList.contains('carousel-mode')) {
            await this._buildCarouselExit({ expand, expandDuration: 0.6 });
            if (expand) this._finishCarouselExit();
        }
    }

    /** Agrandit le slide actif épinglé jusqu'au plein écran. */
    expandActive(duration = 0.6, ease = 'power2.inOut') {
        if (!this._pinned) return Promise.resolve();
        return gsap
            .to(this.activeSlide, { width: '100%', height: '100%', duration, ease })
            .then(() => this._finishCarouselExit());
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
     * Compteur : le numéro courant devient une suite d'emplacements (un par
     * chiffre, masqués en hauteur) suivie du total, qui ne bouge pas.
     * Rendu identique au texte d'origine ("01 / 12").
     */
    _buildCounter() {
        if (!this.counterEl) return;
        const total = String(this.projects.length || this.items.length).padStart(2, '0');

        const current = document.createElement('span');
        current.className = 'project-counter__current';
        this._counterSlots = Array.from(total, () => {
            const slot = document.createElement('span');
            slot.className = 'project-counter__slot';
            slot.append(this._counterDigit(''));
            current.append(slot);
            return slot;
        });

        this.counterEl.replaceChildren(current, document.createTextNode(` / ${total}`));
        this._counterIndex = -1;
    }

    _counterDigit(char) {
        const digit = document.createElement('span');
        digit.className = 'project-counter__digit';
        digit.textContent = char;
        return digit;
    }

    /**
     * Affiche le numéro d'un slide. Seuls les chiffres qui changent défilent :
     * vers le haut en avançant, vers le bas en reculant (12 → 01 avance).
     */
    _setCounter(index, animate = false) {
        if (!this._counterSlots.length) return;

        const total = this.items.length;
        const previous = this._counterIndex;
        this._counterIndex = index;

        const text = String(index + 1).padStart(this._counterSlots.length, '0');
        const forward = previous === -1 || (index - previous + total) % total <= total / 2;
        const shift = forward ? 100 : -100;
        const roll = animate && previous !== -1 && !prefersReducedMotion();

        this._counterSlots.forEach((slot, i) => {
            const char = text[i];
            // Un défilement déjà en cours se termine net
            Array.from(slot.children)
                .slice(0, -1)
                .forEach((digit) => {
                    gsap.killTweensOf(digit);
                    digit.remove();
                });

            const current = slot.lastElementChild;
            if (current.textContent === char) return;

            if (!roll) {
                gsap.killTweensOf(current);
                gsap.set(current, { clearProps: 'transform' });
                current.textContent = char;
                return;
            }

            const next = this._counterDigit(char);
            current.setAttribute('aria-hidden', 'true');
            slot.append(next);

            const { duration, ease } = TEXT;
            gsap.to(current, { yPercent: -shift, duration, ease, onComplete: () => current.remove() });
            gsap.fromTo(next, { yPercent: shift }, { yPercent: 0, duration, ease });
        });
    }

    // ==========================================
    // Nettoyage
    // ==========================================

    destroy() {
        if (this.destroyed) return;
        this.destroyed = true;

        this._abort.abort();
        this._stopCarousel();
        window.clearTimeout(this._sliderWheelTimeout);
        gsap.ticker.remove(this._tick);

        this.progressTween?.kill();
        this._barExitTl?.kill();
        this._slideTl?.kill();
        this._toggleTl?.kill();
        this._infoTl?.kill();
        this._unsplitTitle();
        this._counterSlots.forEach((slot) => gsap.killTweensOf(slot.children));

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
