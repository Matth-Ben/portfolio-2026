import gsap from 'gsap';
import { getStage } from './webgl/stage.js';
import { SLIDER_CONFIG, sliderZoomRest } from './home-slider.js';
import { applyFabric, fabricEnvelope, FABRIC } from './webgl/fabric.js';
import { EASE_PANEL } from './easing.js';

/**
 * Fond des pages projet (et bande des pages À propos / Contact) en WebGL : la
 * même vague façon tissu que le slider de la home (voir plane.frag), sous le
 * voile sombre (resté en DOM).
 *
 * Le canvas partagé est monté dans `.project-bg__mask`, devant l'<img>, dès
 * que la texture est prête : jusque-là, la page quittée continue de dessiner
 * (le fond reste masqué, classe `is-pending`), pour un raccord sans saut.
 * L'<img> reste affichée sans WebGL ou avec « réduire les animations ».
 * Le plan suit le rectangle du masque (les transitions le redimensionnent) et
 * l'agrandissement de l'<img> (`scale` posé par GSAP).
 *
 * Mouvement de l'image (prototype) : à l'ouverture d'un projet, l'image
 * grossit (×`zoom` par rapport à la home) avec la vague tissu du shader de la
 * home ; à la fermeture, elle revient avec la même vague. Le mouvement est
 * partagé : lancé sur l'image de la home, il se poursuit sur le fond de la
 * page projet dès qu'il prend le relais, sans repartir de zéro.
 */
export const PROJECT_CONFIG = {
    zoom: 1.3, // agrandissement de l'image derrière la page projet, par rapport à la home
    open: 2, // durée du zoom à l'ouverture (du clic à la fin du déroulé du panneau), s
    close: 1, // durée du retour à la fermeture, s
    next: 1.3, // durée de la trame (du bas vers le haut) au passage au projet suivant, s
};

const instances = new Map(); // conteneur de page → fond

/**
 * Mouvement en cours : { values: { scale, fabric, split, boost }, targets: Set<fn>, tl }.
 * Chaque cible (image de la home, fond de la page projet) reçoit les valeurs à chaque frame.
 */
let motion = null;

const prefersReducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** Agrandissement de l'image derrière une page projet ouverte. */
export function projectZoom() {
    return prefersReducedMotion() ? 1 : sliderZoomRest() * PROJECT_CONFIG.zoom;
}

/**
 * Anime l'agrandissement de l'image avec la vague tissu.
 * @param {{ from: number, to: number, duration: number, ease?: any, followThrough?: boolean, target?: Function }} options
 *        followThrough: false → la vague est nulle à la fin (avant une page immobile)
 *        target: première cible (reçoit les valeurs à chaque frame)
 */
export function playProjectMotion({ from, to, duration, ease = EASE_PANEL, followThrough = true, split = true, target = null }) {
    motion?.tl.kill();

    const reduce = prefersReducedMotion();
    const values = { scale: from, fabric: 0, split: 0, boost: 0 };
    const targets = new Set(target ? [target] : []);
    instances.forEach((instance) => instance.motionTarget && targets.add(instance.motionTarget));
    const state = { values, targets };
    const apply = () => targets.forEach((fn) => fn(values));

    const total = duration + (followThrough && !reduce ? FABRIC.settle : 0);
    const clock = { t: 0 };
    state.tl = gsap.timeline({
        onUpdate: apply,
        onComplete: () => {
            apply();
            if (motion === state) motion = null;
        },
    });
    state.tl.to(values, { scale: to, duration: reduce ? 0 : duration, ease }, 0);
    if (!reduce) {
        state.tl.to(
            clock,
            {
                t: total,
                duration: total,
                ease: 'none',
                onUpdate: () => {
                    const envelope = fabricEnvelope(clock.t, duration, followThrough);
                    values.fabric = FABRIC.amount * envelope;
                    values.split = split && clock.t < duration ? FABRIC.split * Math.sin((Math.PI * clock.t) / duration) : 0;
                    values.boost = envelope;
                },
                onComplete: () => {
                    values.fabric = values.split = values.boost = 0;
                },
            },
            0
        );
    }

    motion = state;
    apply();
    return state;
}

/** Un mouvement de l'image est-il en cours ? */
export function isProjectMotionRunning() {
    return !!motion;
}

class ProjectBackground {
    constructor(container) {
        // Page projet : `.project-bg` > `.project-bg__mask` ; À propos / Contact : `.sidebar-bg`
        const project = container.querySelector('.project-bg');
        this.background = project || container.querySelector('.sidebar-bg');
        this.mask = project ? project.querySelector('.project-bg__mask') : this.background;
        this.image = this.mask?.querySelector('img');
        this.nextImage = container.querySelector('.project-bg-next img');
        this.stage = null;
        this.plane = null;
        this.nextTexture = null;
        this.ready = false;
        this.destroyed = false;
        this._tick = this._tick.bind(this);
        this._pendingTimer = 0;

        if (!this.image) return;

        // Survol de la bande d'À propos / Contact (voir setBackgroundHover) :
        // il s'ajoute à la vague du mouvement en cours
        this.hover = { fabric: 0, boost: 0, bend: 0, ripple: 0 };
        this._motionValues = null;

        // Cible du mouvement de l'image (ouverture / fermeture du projet)
        this.motionTarget = (values) => {
            gsap.set(this.image, { scale: values.scale });
            this._motionValues = values;
            this._applyWave();
        };
        if (motion) {
            motion.targets.add(this.motionTarget);
            this.motionTarget(motion.values);
        }

        if (!SLIDER_CONFIG.webgl || prefersReducedMotion()) return;
        const stage = getStage();
        if (!stage) return;

        this.stage = stage;
        this.plane = stage.addPlane(this.mask);
        this.plane.wave = 1;
        this.plane.direction = 1;
        this._applyWave();
        this._syncScale();

        // Une autre page dessine encore dans le canvas : elle reste visible
        // (ce fond est masqué) jusqu'à ce que la texture soit prête
        if (stage.mounted && stage.canvas.isConnected && stage.owner && stage.owner !== this) {
            this.background.classList.add('is-pending');
            this._pendingTimer = window.setTimeout(() => this.background?.classList.remove('is-pending'), 800);
        }

        stage
            .loadTexture(this.image.currentSrc || this.image.src)
            .then((texture) => {
                if (this.destroyed || !this.plane) return;
                this.plane.texture = texture;
                this.plane.enabled = true;

                stage.mount(this.mask, this);
                stage.setEffect(SLIDER_CONFIG.transition.effect);
                stage.waveSpeed = SLIDER_CONFIG.wave.speed;
                stage.waveBoost = SLIDER_CONFIG.wave.boost;
                stage.onContextLost = () => this._disable();

                // Première image dessinée avant de masquer l'<img>, à l'agrandissement
                // posé entre-temps par la transition (sinon elle saute d'une frame)
                this._syncScale();
                stage.render(gsap.ticker.time, true);
                this.background.classList.add('is-gl');
                this._clearPending();
                this.ready = true;
                gsap.ticker.add(this._tick);
            })
            .catch((error) => {
                this._clearPending();
                console.warn('[project-background] WebGL désactivé :', error);
            });

        // Image du projet suivant, prête pour la trame de fin de page. Chargée
        // un peu plus tard : à l'arrivée de la page, son envoi au GPU tomberait
        // en plein mouvement (passage depuis le projet précédent)
        if (this.nextImage) {
            this._nextTimer = window.setTimeout(() => {
                if (this.destroyed) return;
                stage
                    .loadTexture(this.nextImage.currentSrc || this.nextImage.getAttribute('src'))
                    .then((texture) => {
                        this.nextTexture = texture;
                    })
                    .catch(() => {});
            }, 1500);
        }
    }

    _clearPending() {
        window.clearTimeout(this._pendingTimer);
        this.background?.classList.remove('is-pending');
    }

    /** Agrandissement de l'<img> (animé par les transitions) → plan WebGL. */
    _syncScale() {
        if (!this.plane) return;
        const scale = Number(gsap.getProperty(this.image, 'scale')) || 1;
        this.plane.scale = scale;
        this.plane.nextScale = scale;
    }

    /**
     * Vague du plan : celle du mouvement de l'image (ouverture, fermeture,
     * changement de taille) et celle du survol de la bande, la plus forte des deux.
     */
    _applyWave() {
        if (!this.plane) return;
        const values = this._motionValues || { fabric: 0, split: 0, boost: 0 };
        const { hover } = this;
        applyFabric(this.plane, {
            fabric: Math.max(values.fabric, hover.fabric),
            split: values.split,
            boost: Math.max(values.boost, hover.boost),
        });
        this.plane.bend = hover.bend;
        this.plane.ripple = hover.ripple;
    }

    /** Survol de la bande : voir setBackgroundHover. */
    setHover(values) {
        Object.assign(this.hover, values);
        this._applyWave();
    }

    _tick(time) {
        if (!this.plane) return;
        this._syncScale();
        // Pendant une transition, la page qui arrive dessine le canvas (plans de celle-ci compris)
        if (this.stage.owner === this) this.stage.render(time);
    }

    /**
     * Passage au projet suivant : la trame de la home remplace l'image par
     * celle du projet suivant, du bas vers le haut.
     * @param {number} progress - 0 → 1
     * @returns {boolean} false si le WebGL ne peut pas s'en charger
     */
    scrubNext(progress) {
        if (!this.ready || !this.plane || !this.nextTexture) return false;
        this.plane.nextTexture = this.nextTexture;
        this.plane.vertical = true;
        this.plane.progress = Math.min(Math.max(progress, 0), 1);
        return true;
    }

    /** Immobilise l'image (vers une page sans vague). */
    settle(duration = 0.6) {
        if (!this.plane) return null;
        gsap.killTweensOf(this.plane, 'wave');
        return gsap.to(this.plane, { wave: 0, duration, ease: 'power2.inOut' });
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
            gsap.killTweensOf(this.plane);
            this.stage?.removePlane(this.plane);
        }
        this.plane = null;
        this._disable();
    }

    destroy() {
        this.destroyed = true;
        window.clearTimeout(this._nextTimer);
        this._clearPending();
        motion?.targets.delete(this.motionTarget);
        gsap.ticker.remove(this._tick);
        if (this.plane) {
            gsap.killTweensOf(this.plane);
            this.stage.removePlane(this.plane);
        }
        this.stage?.unmount(this);
        this.plane = null;
        this.stage = null;
    }
}

/** Met en place le fond WebGL d'une page projet (une seule fois par page). */
export function initProjectBackground(container) {
    if (!container || instances.has(container)) return instances.get(container) || null;
    const instance = new ProjectBackground(container);
    instances.set(container, instance);
    return instance;
}

/**
 * Ouverture d'un projet (arrivée directe, depuis À propos / Contact) : l'image
 * grossit jusqu'à l'agrandissement de la page projet, avec la vague tissu.
 * Sans effet si l'ouverture a déjà été lancée (depuis la home).
 */
export function playProjectOpen(container) {
    if (motion) return;
    const image = instances.get(container)?.image;
    if (!image) return;
    const from = Number(gsap.getProperty(image, 'scale')) || 1;
    playProjectMotion({ from, to: projectZoom(), duration: PROJECT_CONFIG.open });
}

/**
 * Fermeture d'un projet : l'image revient à l'agrandissement `to` avec la
 * vague, qui s'éteint à la fin (la page suivante reprend une image immobile).
 */
export function playProjectClose(container, { to = sliderZoomRest(), duration = PROJECT_CONFIG.close } = {}) {
    const image = instances.get(container)?.image;
    if (!image) return null;
    const from = Number(gsap.getProperty(image, 'scale')) || 1;
    return playProjectMotion({ from, to, duration, followThrough: false }).tl;
}

/** Passage au projet suivant (voir ProjectBackground.scrubNext). */
export function scrubProjectNext(container, progress) {
    return instances.get(container)?.scrubNext(progress) || false;
}

/**
 * Survol de la bande d'À propos / Contact (sidebar-page.js) : vague tissu
 * légère, flexion et ondulation des bords, ajoutées à la vague en cours.
 * @param {{ fabric?: number, boost?: number, bend?: number, ripple?: number }} values
 *        fabric en largeur d'image, boost 0 → 1, bend et ripple en px
 */
export function setBackgroundHover(container, values) {
    instances.get(container)?.setHover(values);
}

/** L'image s'immobilise (avant de rejoindre une page sans vague). */
export function settleProjectBackground(container, duration) {
    return instances.get(container)?.settle(duration) || null;
}

export function destroyProjectBackground(container) {
    instances.get(container)?.destroy();
    instances.delete(container);
}
