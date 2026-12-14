import gsap from 'gsap';
import { getStage } from './webgl/stage.js';
import { SLIDER_CONFIG } from './home-slider.js';

/**
 * Fond des pages projet en WebGL : la même vague façon tissu que le slider
 * de la home (voir plane.frag), sous le voile sombre (resté en DOM).
 *
 * Le canvas partagé est monté dans `.project-bg__mask`, devant l'<img>.
 * L'<img> reste affichée tant que la texture n'est pas prête (classe `is-gl`),
 * et toujours sans WebGL ou avec « réduire les animations ».
 * Le plan suit le rectangle du masque (les transitions le redimensionnent) et
 * l'agrandissement de l'<img> (`scale` posé par GSAP, voir les transitions).
 */

const instances = new Map(); // conteneur de page → fond

/**
 * Vague d'arrivée partagée : lancée pendant la transition sur l'image de la
 * page quittée (home), elle se poursuit sur le fond de la page projet dès
 * qu'il prend le relais, sans repartir de zéro.
 * { values: { wave, waveBoost }, targets: Set<plan>, apply, tl }
 */
let arrival = null;

const prefersReducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

class ProjectBackground {
    constructor(container) {
        this.background = container.querySelector('.project-bg');
        this.mask = this.background?.querySelector('.project-bg__mask');
        this.image = this.mask?.querySelector('img');
        this.stage = null;
        this.plane = null;
        this.ready = false;
        this.pendingArrival = false;
        this.destroyed = false;
        this._tick = this._tick.bind(this);

        if (!this.image || !SLIDER_CONFIG.webgl || prefersReducedMotion()) return;
        const stage = getStage();
        if (!stage) return;

        this.stage = stage;
        stage.mount(this.mask, this);
        stage.setEffect(SLIDER_CONFIG.transition.effect);
        stage.waveSpeed = SLIDER_CONFIG.wave.speed;
        stage.waveBoost = SLIDER_CONFIG.wave.boost;
        stage.onContextLost = () => this._disable();

        this.plane = stage.addPlane(this.mask);
        this.plane.wave = 1;
        // Une vague d'arrivée est déjà en cours (lancée par la transition) : elle continue ici
        if (arrival) {
            arrival.targets.add(this.plane);
            arrival.apply();
            this.arrivalJoined = true;
        }
        this._syncScale();
        gsap.ticker.add(this._tick);

        stage
            .loadTexture(this.image.currentSrc || this.image.src)
            .then((texture) => {
                if (this.destroyed || !this.plane) return;
                this.plane.texture = texture;
                this.plane.enabled = true;
                // Première image dessinée avant de masquer l'<img>, à l'agrandissement
                // posé entre-temps par la transition (sinon elle saute d'une frame)
                this._syncScale();
                if (stage.owner === this) stage.render(gsap.ticker.time, true);
                this.background.classList.add('is-gl');
                this.ready = true;
                if (this.pendingArrival) this.playArrival();
            })
            .catch((error) => console.warn('[project-background] WebGL désactivé :', error));
    }

    /** Agrandissement de l'<img> (animé par les transitions) → plan WebGL. */
    _syncScale() {
        const scale = Number(gsap.getProperty(this.image, 'scale')) || 1;
        this.plane.scale = scale;
    }

    _tick(time) {
        if (!this.plane) return;
        this._syncScale();
        // Pendant une transition, la page qui arrive dessine le canvas (plans de celle-ci compris)
        if (this.stage.owner === this) this.stage.render(time);
    }

    /** Arrivée sur la page : la vague s'amplifie et accélère, puis revient au calme. */
    playArrival() {
        // La vague d'arrivée a déjà été lancée pendant la transition
        if (!this.plane || this.arrivalJoined) return;
        if (!this.ready) {
            this.pendingArrival = true;
            return;
        }
        this.pendingArrival = false;
        startProjectArrival(this.plane);
    }

    /** Immobilise l'image (vers une page sans vague). */
    settle(duration = 0.6) {
        if (!this.plane) return null;
        arrival?.targets.delete(this.plane);
        gsap.killTweensOf(this.plane);
        return gsap.to(this.plane, { wave: 0, waveBoost: 0, duration, ease: 'power2.inOut' });
    }

    _disable() {
        this.background?.classList.remove('is-gl');
        this.ready = false;
    }

    /**
     * Une autre page (home, projet suivant) reprend le canvas pendant la
     * transition : ce fond repasse sur son <img> jusqu'à sa disparition.
     */
    releaseStage() {
        gsap.ticker.remove(this._tick);
        if (this.plane) {
            arrival?.targets.delete(this.plane);
            gsap.killTweensOf(this.plane);
            this.stage?.removePlane(this.plane);
        }
        this.plane = null;
        this._disable();
    }

    destroy() {
        this.destroyed = true;
        gsap.ticker.remove(this._tick);
        if (this.plane) {
            arrival?.targets.delete(this.plane);
            gsap.killTweensOf(this.plane);
            this.stage.removePlane(this.plane);
        }
        this.stage?.unmount(this);
        this.plane = null;
        this.stage = null;
    }
}

/**
 * Lance la vague d'arrivée sur une page projet : elle s'amplifie et accélère,
 * puis revient au calme (réglages : SLIDER_CONFIG.wave.arrival).
 * @param {object} [plane] - plan qui ondule déjà (image de la home pendant la
 *   transition) ; le fond de la page projet le rejoindra à sa création
 */
export function startProjectArrival(plane = null) {
    if (prefersReducedMotion() || !SLIDER_CONFIG.webgl) return;
    arrival?.tl.kill();

    const { peak, rise, settle } = SLIDER_CONFIG.wave.arrival;
    const values = { wave: plane?.wave ?? 1, waveBoost: plane?.waveBoost ?? 0 };
    const targets = new Set(plane ? [plane] : []);
    const apply = () =>
        targets.forEach((target) => {
            target.wave = values.wave;
            target.waveBoost = values.waveBoost;
        });

    targets.forEach((target) => gsap.killTweensOf(target, 'wave,waveBoost'));
    const state = { values, targets, apply };
    state.tl = gsap
        .timeline({
            onUpdate: apply,
            onComplete: () => {
                apply();
                if (arrival === state) arrival = null;
            },
        })
        .to(values, { wave: peak, waveBoost: 1, duration: rise, ease: 'power2.out' })
        .to(values, { wave: 1, waveBoost: 0, duration: settle, ease: 'power2.inOut' });
    arrival = state;
}

/** Met en place le fond WebGL d'une page projet (une seule fois par page). */
export function initProjectBackground(container) {
    if (!container || instances.has(container)) return instances.get(container) || null;
    const instance = new ProjectBackground(container);
    instances.set(container, instance);
    return instance;
}

/** Vague d'arrivée sur la page projet. */
export function playProjectArrival(container) {
    instances.get(container)?.playArrival();
}

/** L'image s'immobilise (avant de rejoindre une page sans vague). */
export function settleProjectBackground(container, duration) {
    return instances.get(container)?.settle(duration) || null;
}

export function destroyProjectBackground(container) {
    instances.get(container)?.destroy();
    instances.delete(container);
}
