/**
 * Outil de réglage des animations d'apparition, pour caler chaque animation
 * au pixel et à l'image près.
 *
 * Ouverture : `#debug` à la fin de l'adresse (en production aussi), ou par
 * défaut en développement. Il reste ouvert pendant la visite (changements de
 * page compris) ; `#nodebug` ou le bouton × le ferme.
 *
 * Onglets :
 *  - Page     : toutes les animations de la page affichée (accueil, fiches
 *               projet, À propos, Contact), transitions et loader compris,
 *               avec un sélecteur pour aller sur une autre page (page-motions.js).
 *  - Textes   : chaque texte animé (data-text-*) de la page : animation,
 *               timings, courbe, effet de départ, masques ; chronologie.
 *  - Presets  : les animations de texte elles-mêmes (text-animations.js).
 *  - Réglages : unités (secondes / images), vitesse, affichage, réglages
 *               enregistrés (rapport, export / import).
 *
 * Barre de lecture (toujours visible) : rejouer, figer, avancer ou reculer
 * d'une image ; minutage depuis le dernier « Rejouer ». Clavier : Alt + ← / →
 * (Maj : 10 images), Alt + P (figer), Alt + R (rejouer).
 *
 * Les réglages sont gardés dans ce navigateur (localStorage) et appliqués
 * dès le chargement des pages, loader compris. « Copier le rapport » donne le
 * code à reporter dans le site ; « Exporter » un fichier à transmettre, que
 * « Importer » recharge sur un autre poste.
 *
 * Tout est rendu dans un shadow DOM : les styles du site et de l'outil ne se
 * mélangent pas.
 */
import barba from '@barba/core';
import gsap from 'gsap';
import css from './animation-debugger.css?inline';
import {
    TEXT_ANIMATIONS,
    TEXT_ANIMATION_DEFAULTS,
    TEXT_MASK,
    getTextAnimationState,
    refreshTextMasks,
    replayTextAnimation,
    resumeTextAnimation,
    seekTextAnimation,
    textEffectOf,
    textMaskOf,
} from '../text-animations.js';
import { EFFECT_PROPS, resolveEase } from '../motion-effects.js';
import { CONFIGS as MOTION_CONFIGS, PAGE_NAMES, sectionsFor } from './page-motions.js';

export const DEBUG_STORAGE_KEY = 'animation-debug';
const UI_STORAGE_KEY = 'animation-debug-ui';
const TUNING_STORAGE_KEY = 'animation-debug-tuning';

/* ==========================================
   Données
   ========================================== */

const SPLITS = [
    ['lines', 'Lignes'],
    ['words', 'Mots'],
    ['chars', 'Caractères'],
];

const TRIGGERS = [
    ['scroll', 'Au scroll (entre dans l’écran)'],
    ['load', 'Au chargement de la page'],
];

const STAGGER_FROM = [
    ['', 'Du premier au dernier'],
    ['end', 'Du dernier au premier'],
    ['center', 'Du centre vers les bords'],
    ['edges', 'Des bords vers le centre'],
    ['random', 'Au hasard'],
];

const BEZIERS = ['cubic-bezier(0.16, 1, 0.3, 1)', 'cubic-bezier(0.76, 0, 0.24, 1)', 'cubic-bezier(0.65, 0, 0.35, 1)', 'cubic-bezier(0.5, 0, 0, 1)', 'cubic-bezier(0.25, 0.1, 0.25, 1)'];

const EASES = [
    'none',
    ...['power1', 'power2', 'power3', 'power4', 'sine', 'expo', 'circ', 'back', 'elastic', 'bounce'].flatMap((name) => [
        `${name}.out`,
        `${name}.in`,
        `${name}.inOut`,
    ]),
    ...BEZIERS,
];

const SPEEDS = [0.1, 0.25, 0.5, 1, 1.5, 2];
const FPS_CHOICES = [24, 25, 30, 60, 120];

/** Groupes de propriétés de l'éditeur d'effet. */
const EFFECT_GROUPS = [
    ['Opacité et flou', ['opacity', 'blur']],
    ['Position', ['x', 'y', 'xPercent', 'yPercent']],
    ['Rotation', ['rotate', 'rotateX', 'rotateY']],
    ['Inclinaison', ['skewX', 'skewY']],
    ['Échelle', ['scale', 'scaleX', 'scaleY']],
];

const EFFECT_LABELS = {
    opacity: 'Opacité',
    blur: 'Flou',
    x: 'X',
    y: 'Y',
    xPercent: 'X (%)',
    yPercent: 'Y (%)',
    rotate: 'Rotation',
    rotateX: 'Rotation X',
    rotateY: 'Rotation Y',
    skewX: 'Inclin. X',
    skewY: 'Inclin. Y',
    scale: 'Échelle',
    scaleX: 'Échelle X',
    scaleY: 'Échelle Y',
};

/** Sélecteurs des masques des titres (SplitText ajoute `-mask` à la classe des lignes). */
const MASK_SELECTOR = '.split-line-mask, .split-word-mask, .split-char-mask, .heading-line-mask, .case-title-line-mask';

/* ==========================================
   Réglages : objets du site modifiés en direct
   ========================================== */

/** Objets de réglage du site : modifiés en direct, enregistrés, exportés. */
const CONFIGS = {
    textAnimations: { obj: TEXT_ANIMATIONS, file: 'text-animations.js', name: 'ANIMATIONS' },
    textDefaults: { obj: TEXT_ANIMATION_DEFAULTS, file: 'text-animations.js', name: 'DEFAULTS' },
    ...MOTION_CONFIGS,
};

/**
 * GSAP ajoute ses propres clés aux objets qu'on lui passe (duration,
 * overwrite…) : elles ne font pas partie des réglages.
 */
const GSAP_KEYS = new Set(['repeat', 'overwrite', 'immediateRender', 'lazy', 'runBackwards', 'startAt', 'callbackScope', 'id', 'yoyo', 'data']);
const MOTION_KEYS = new Set(['hidden', 'visible', 'exit']);

const isPlain = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

/** Copie sans fonctions ni clés internes de GSAP. */
function clean(value, parentKey = '') {
    if (Array.isArray(value)) return value.map((v) => clean(v));
    if (!isPlain(value)) return typeof value === 'function' ? undefined : value;
    const out = {};
    Object.entries(value).forEach(([key, v]) => {
        if (typeof v === 'function') return;
        if (GSAP_KEYS.has(key)) return;
        if (MOTION_KEYS.has(parentKey) && key === 'duration') return;
        out[key] = clean(v, key);
    });
    return out;
}

const clone = (value) => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));

/** Valeurs du code, avant tout réglage (prises au chargement de l'outil). */
const ORIGINAL = Object.fromEntries(Object.entries(CONFIGS).map(([key, { obj }]) => [key, clone(clean(obj))]));

/** Différences entre `cur` et `orig` (null : clé supprimée). */
function diff(cur, orig, parentKey = '') {
    const out = {};
    const keys = new Set([...Object.keys(cur || {}), ...Object.keys(orig || {})]);
    keys.forEach((key) => {
        if (GSAP_KEYS.has(key) || (MOTION_KEYS.has(parentKey) && key === 'duration')) return;
        const a = cur?.[key];
        const b = orig?.[key];
        if (typeof a === 'function') return;
        if (isPlain(a) && isPlain(b)) {
            const d = diff(a, b, key);
            if (Object.keys(d).length) out[key] = d;
            return;
        }
        if (JSON.stringify(a ?? null) !== JSON.stringify(b ?? null)) out[key] = a === undefined ? null : clone(clean(a, key));
    });
    return out;
}

/** Applique des différences (voir diff) à un objet du site. */
function merge(target, patch) {
    Object.entries(patch || {}).forEach(([key, value]) => {
        if (value === null) delete target[key];
        else if (isPlain(value) && isPlain(target[key])) merge(target[key], value);
        else target[key] = clone(value);
    });
}

/** Nombre de valeurs modifiées dans des différences. */
const countLeaves = (d) => Object.values(d || {}).reduce((n, v) => n + (isPlain(v) ? countLeaves(v) : 1), 0);

const getPath = (obj, path) => path.split('.').reduce((o, k) => o?.[k], obj);
const setPath = (obj, path, value) => {
    const keys = path.split('.');
    const last = keys.pop();
    const parent = keys.reduce((o, k) => {
        if (!isPlain(o[k])) o[k] = {};
        return o[k];
    }, obj);
    if (value === undefined) delete parent[last];
    else parent[last] = value;
};

const round = (v, digits = 3) => {
    const f = 10 ** digits;
    return Math.round(v * f) / f;
};

/* ==========================================
   Mémoire (sessionStorage : interface ; localStorage : réglages)
   ========================================== */

const memory = (storage, key) => ({
    get() {
        try {
            return JSON.parse(storage().getItem(key)) || {};
        } catch {
            return {};
        }
    },
    set(value) {
        try {
            storage().setItem(key, JSON.stringify(value));
        } catch {
            /* navigation privée : sans mémoire */
        }
    },
    clear() {
        try {
            storage().removeItem(key);
        } catch {
            /* rien */
        }
    },
});
const uiMemory = memory(() => sessionStorage, UI_STORAGE_KEY);
const tuningMemory = memory(() => localStorage, TUNING_STORAGE_KEY);

/* ==========================================
   DOM
   ========================================== */

/** Petit constructeur de DOM : h('button.btn', { onclick }, 'Texte'). */
function h(tag, props = {}, ...children) {
    const [name, ...classes] = tag.split('.');
    const el = document.createElement(name || 'div');
    if (classes.length) el.className = classes.join(' ');
    Object.entries(props || {}).forEach(([key, value]) => {
        if (value === undefined || value === null || value === false) return;
        if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
        else if (key === 'dataset') Object.assign(el.dataset, value);
        else if (key === 'style' && typeof value === 'string') el.style.cssText = value;
        else if (key in el && key !== 'list') el[key] = value;
        else el.setAttribute(key, value === true ? '' : value);
    });
    children.flat(Infinity).forEach((child) => {
        if (child === null || child === undefined || child === false) return;
        el.append(child instanceof Node ? child : document.createTextNode(String(child)));
    });
    return el;
}

const SVG_NS = 'http://www.w3.org/2000/svg';
function svg(tag, attrs = {}) {
    const el = document.createElementNS(SVG_NS, tag);
    Object.entries(attrs).forEach(([key, value]) => el.setAttribute(key, value));
    return el;
}

const container = () => document.querySelector('[data-barba="container"]');
const namespace = () => container()?.dataset.barbaNamespace || '';
const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const textElements = (root = document) => Array.from(root.querySelectorAll('[data-text-split]'));
const attributesOf = (el) => Object.fromEntries(Object.entries(el.dataset).filter(([key]) => key.startsWith('text')));
const kebab = (key) => `data-${key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`;

const STATE_LABELS = {
    pending: 'en attente',
    waiting: 'attend le scroll',
    playing: 'en cours',
    paused: 'figé',
    done: 'apparu',
};

/** Texte court qui décrit un élément : balise.classe « début du texte ». */
function describe(el) {
    const cls = [...el.classList].find((c) => !c.startsWith('split'));
    const text = el.textContent.replace(/\s+/g, ' ').trim();
    return {
        tag: `${el.tagName.toLowerCase()}${cls ? `.${cls}` : ''}`,
        text: text.length > 60 ? `${text.slice(0, 58)}…` : text || '(vide)',
    };
}

/** Courbe utilisable par GSAP, depuis une chaîne ou une fonction. */
function easeFunction(ease, fallback = 'none') {
    const resolved = resolveEase(ease, fallback);
    return typeof resolved === 'function' ? resolved : gsap.parseEase(resolved) || gsap.parseEase('none');
}

const BEZIER_RE = /^cubic-bezier\(\s*([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)\s*\)$/i;

/** Débord d'un `clip-path: inset(...)` au-delà de la boîte, en px (négatif : en deçà). */
function insetOf(el) {
    const value = el.style.clipPath || getComputedStyle(el).clipPath || '';
    const match = /inset\(([^)]*)\)/.exec(value);
    if (!match) return null;
    const size = parseFloat(getComputedStyle(el).fontSize) || 16;
    const parts = match[1]
        .trim()
        .split(/\s+/)
        // inset négatif = la zone visible dépasse la boîte : débord positif
        .map((part) => -(part.endsWith('em') ? parseFloat(part) * size : parseFloat(part) || 0));
    const [top, right = top, bottom = top, left = right] = parts;
    return { top, right, bottom, left };
}

/* ==========================================
   Outil
   ========================================== */

class AnimationDebugger {
    constructor() {
        const ui = uiMemory.get();
        this.ui = {
            tab: ['page', 'texts', 'presets', 'settings'].includes(ui.tab) ? ui.tab : 'page',
            open: ui.open || {}, // sections ouvertes de l'onglet Page
            dock: ui.dock || 'right',
            min: !!ui.min,
            speed: ui.speed || 1,
            outlines: !!ui.outlines,
            masks: ui.masks !== false,
            auto: ui.auto !== false,
            freeze: !!ui.freeze,
            preset: ui.preset || 'reveal',
            units: ui.units || 's',
            fps: ui.fps || 60,
        };
        this.elements = [];
        this.selected = null;
        this.hovered = null;
        this.picking = false;
        this.originals = new WeakMap(); // élément → attributs data-text-* du code
        this.syncers = new Set(); // champs à remettre à jour
        this.origin = null; // temps global du dernier « Rejouer »
        this.lastReplay = null;
    }

    setUi(patch) {
        Object.assign(this.ui, patch);
        uiMemory.set(this.ui);
    }

    /* ---------- Montage ---------- */

    mount() {
        // Réglages enregistrés : appliqués avant les animations de la page
        this.tuning = tuningMemory.get();
        Object.entries(this.tuning.config || {}).forEach(([key, patch]) => CONFIGS[key] && merge(CONFIGS[key].obj, patch));
        const alreadyAnimated = !!document.querySelector('[data-text-split].split-ready');
        const changed = this.applyTexts(container() || document, location.pathname);
        // Outil ouvert après coup (#debug ajouté à l'adresse) : rejoue les textes modifiés
        if (alreadyAnimated) changed.forEach((el) => replayTextAnimation(el));

        this.host = h('div', { id: 'animation-debugger', 'data-lenis-prevent': true });
        this.root = this.host.attachShadow({ mode: 'open' });
        this.root.append(h('style', {}, css));
        this.overlay = h('div.overlay');
        this.toast = h('div.toast.is-hidden');
        this.panel = this.buildPanel();
        this.root.append(this.overlay, this.panel, this.toast, h('datalist', { id: 'dbg-eases' }, EASES.map((ease) => h('option', { value: ease }))));
        document.body.append(this.host);

        this.setSpeed(this.ui.speed, { silent: true });
        this.scan();
        this.showTab(this.ui.tab);

        // Changement de page : réglages appliqués à la page qui arrive, avant ses animations
        this.onBeforeEnter = ({ next }) => {
            const path = next?.url?.href ? new URL(next.url.href, location.href).pathname : location.pathname;
            if (next?.container) this.applyTexts(next.container, path);
        };
        this.onAfter = () => this.refresh();
        barba.hooks.beforeEnter(this.onBeforeEnter);
        barba.hooks.after(this.onAfter);

        this.onKey = (event) => this.handleKey(event);
        window.addEventListener('keydown', this.onKey, true);

        this.loop = () => {
            this.frame = requestAnimationFrame(this.loop);
            this.drawOverlay();
            this.updateTransport();
        };
        this.frame = requestAnimationFrame(this.loop);
        this.interval = window.setInterval(() => this.updateStates(), 200);

        window.gsap = gsap; // pour la console : gsap.globalTimeline.timeScale(0.2)…
    }

    destroy() {
        this.setPicking(false);
        cancelAnimationFrame(this.frame);
        window.clearInterval(this.interval);
        window.removeEventListener('keydown', this.onKey, true);
        gsap.globalTimeline.timeScale(1);
        gsap.globalTimeline.resume();
        this.host?.remove();
        this.dead = true;
    }

    /* ---------- Réglages enregistrés ---------- */

    /** Attributs enregistrés de la page `path`, posés sur ses textes. @returns les éléments modifiés */
    applyTexts(root, path) {
        const saved = this.tuning?.texts?.[path] || {};
        const changed = [];
        textElements(root).forEach((el, index) => {
            if (!this.originals.has(el)) this.originals.set(el, attributesOf(el));
            const entry = saved[index];
            if (!entry || (entry.tag && !describe(el).tag.startsWith(entry.tag.split('.')[0]))) return;
            Object.keys(attributesOf(el)).forEach((key) => delete el.dataset[key]);
            Object.assign(el.dataset, entry.attrs);
            changed.push(el);
        });
        return changed;
    }

    /** Enregistre les réglages (objets du site, textes de la page). */
    save() {
        const config = {};
        Object.entries(CONFIGS).forEach(([key, { obj }]) => {
            const d = diff(clean(obj), ORIGINAL[key]);
            if (Object.keys(d).length) config[key] = d;
        });
        const texts = { ...(this.tuning.texts || {}) };
        const page = {};
        this.elements.forEach((el, index) => {
            if (!this.isModified(el)) return;
            const { tag, text } = describe(el);
            page[index] = { tag, text, attrs: attributesOf(el) };
        });
        if (Object.keys(page).length) texts[location.pathname] = page;
        else delete texts[location.pathname];
        this.tuning = { version: 1, config, texts };
        tuningMemory.set(this.tuning);
        this.updateBadge();
    }

    changeCount() {
        const config = Object.values(this.tuning?.config || {}).reduce((n, d) => n + countLeaves(d), 0);
        const texts = Object.values(this.tuning?.texts || {}).reduce((n, page) => n + Object.keys(page).length, 0);
        return { config, texts, total: config + texts };
    }

    updateBadge() {
        const { total } = this.changeCount();
        this.badge.hidden = !total;
        this.badge.textContent = `${total} réglage${total > 1 ? 's' : ''}`;
        this.badge.title = 'Réglages modifiés, gardés dans ce navigateur (onglet Page : rapport, export, réinitialisation)';
    }

    /** Code à reporter dans le site, pour le développeur. */
    report() {
        const lines = [`Réglages des animations — ${new Date().toLocaleString('fr-FR')}`, ''];
        Object.entries(this.tuning.config || {}).forEach(([key, d]) => {
            const { file, name, obj } = CONFIGS[key];
            const current = clean(obj);
            // Pour les animations de texte : seulement celles qui ont changé
            const value = key === 'textAnimations' ? Object.fromEntries(Object.keys(d).map((k) => [k, current[k]])) : current;
            lines.push(`// ${file} — ${name}`, `${name} = ${JSON.stringify(value, null, 4).replace(/"(\w+)":/g, '$1:')};`, '');
        });
        Object.entries(this.tuning.texts || {}).forEach(([path, page]) => {
            lines.push(`<!-- ${path} -->`);
            Object.entries(page).forEach(([index, { tag, text, attrs }]) => {
                lines.push(`<!-- #${Number(index) + 1} ${tag} « ${text} » -->`);
                Object.entries(attrs).forEach(([k, v]) => lines.push(`${kebab(k)}='${v}'`));
            });
            lines.push('');
        });
        if (lines.length === 2) lines.push('Aucun réglage modifié.');
        return lines.join('\n');
    }

    exportFile() {
        const data = { app: 'portfolio-animations', version: 1, date: new Date().toISOString(), ...this.tuning };
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        const link = h('a', { href: URL.createObjectURL(blob), download: `animations-${new Date().toISOString().slice(0, 10)}.json` });
        this.root.append(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
        this.flash('Fichier exporté');
    }

    importData(text) {
        let data;
        try {
            data = JSON.parse(text);
        } catch {
            return this.flash('Fichier illisible');
        }
        if (!isPlain(data) || (!data.config && !data.texts)) return this.flash('Ce n’est pas un export de l’outil');
        tuningMemory.set({ version: 1, config: data.config || {}, texts: data.texts || {} });
        this.flash('Importé : rechargement…');
        window.setTimeout(() => location.reload(), 500);
    }

    resetAll() {
        tuningMemory.clear();
        this.flash('Réglages effacés : rechargement…');
        window.setTimeout(() => location.reload(), 500);
    }

    /* ---------- Structure du panneau ---------- */

    buildPanel() {
        this.pageLabel = h('span.page', { title: 'Page actuelle (namespace Barba)' });
        this.badge = h('span.badge', { hidden: true, onclick: () => this.showTab('settings') });
        const head = h(
            'div.head',
            {},
            h('span.dot'),
            h('span.title', {}, 'Animations'),
            this.pageLabel,
            this.badge,
            h('span.grow'),
            h('button.icon.dock-btn', { title: 'Changer de côté', onclick: () => this.setDock(this.ui.dock === 'right' ? 'left' : 'right') }, '⇆'),
            (this.minBtn = h('button.icon', { title: 'Réduire', onclick: () => this.setMin(!this.ui.min) }, '–')),
            h('button.icon', { title: 'Fermer l’outil (#debug pour le rouvrir)', onclick: () => closeAnimationDebugger() }, '×')
        );

        this.tabs = {};
        const tabs = h('div.tabs', { role: 'tablist' });
        [
            ['page', 'Page'],
            ['texts', 'Textes'],
            ['presets', 'Presets'],
            ['settings', 'Réglages'],
        ].forEach(([id, label]) => {
            this.tabs[id] = h('button.tab', { role: 'tab', onclick: () => this.showTab(id) }, label);
            tabs.append(this.tabs[id]);
        });

        this.views = {
            page: h('section.view'),
            texts: h('section.view'),
            presets: h('section.view'),
            settings: h('section.view'),
        };
        this.buildTextsView();
        const body = h('div.body', {}, Object.values(this.views));
        this.status = h('div.status');

        const panel = h('div.panel', { dataset: { dock: this.ui.dock, min: String(this.ui.min) } }, head, tabs, this.buildTransport(), body, this.status);
        this.setMin(this.ui.min, panel);
        return panel;
    }

    showTab(id) {
        if (!this.views[id]) id = 'page';
        this.setUi({ tab: id });
        Object.entries(this.views).forEach(([key, view]) => {
            view.hidden = key !== id;
            this.tabs[key].setAttribute('aria-selected', String(key === id));
        });
        this.render(id);
    }

    /** (Re)construit un onglet. */
    render(id = this.ui.tab) {
        this.syncers.clear();
        if (id === 'page') this.renderPageView();
        if (id === 'texts') this.renderEditor();
        if (id === 'presets') this.renderPresets();
        if (id === 'settings') this.renderSettings();
    }

    setDock(dock) {
        this.setUi({ dock });
        this.panel.dataset.dock = dock;
    }

    setMin(min, panel = this.panel) {
        this.setUi({ min });
        panel.dataset.min = String(min);
        this.minBtn.textContent = min ? '+' : '–';
        this.minBtn.title = min ? 'Agrandir' : 'Réduire';
    }


    flash(message) {
        this.toast.textContent = message;
        this.toast.classList.remove('is-hidden');
        window.clearTimeout(this.toastTimer);
        this.toastTimer = window.setTimeout(() => this.toast.classList.add('is-hidden'), 1600);
    }

    async copy(text, message = 'Copié') {
        try {
            await navigator.clipboard.writeText(text);
        } catch {
            const area = h('textarea', { value: text });
            this.root.append(area);
            area.select();
            document.execCommand('copy');
            area.remove();
        }
        this.flash(message);
    }

    /* ---------- Temps : unités, lecture globale ---------- */

    /** Durée affichée dans l'unité choisie (secondes ou images). */
    fmt(seconds) {
        if (seconds === undefined || seconds === null || Number.isNaN(seconds)) return '—';
        return this.ui.units === 'f' ? `${Math.round(seconds * this.ui.fps)} img` : `${round(seconds, 3)} s`;
    }

    /** Lance une animation depuis l'outil : départ du minutage, figée au départ si demandé. */
    run(label, fn) {
        this.lastReplay = { label, fn };
        const timeline = gsap.globalTimeline;
        if (timeline.paused() && !this.ui.freeze) timeline.resume();
        this.origin = timeline.time();
        fn();
        if (this.ui.freeze) timeline.pause();
        this.replayLabel.textContent = label;
        this.updateStates();
    }

    replayLast() {
        if (this.lastReplay) this.run(this.lastReplay.label, this.lastReplay.fn);
        else this.flash('Rien à rejouer : lancer d’abord un « Rejouer »');
    }

    togglePauseAll() {
        const timeline = gsap.globalTimeline;
        if (timeline.paused()) timeline.resume();
        else timeline.pause();
        this.updateStates();
    }

    /** Avance (ou recule) toutes les animations de `frames` images, figées. */
    stepFrames(frames) {
        const timeline = gsap.globalTimeline;
        timeline.pause();
        timeline.time(Math.max(0, timeline.time() + frames / this.ui.fps));
        this.updateStates();
    }

    buildTransport() {
        this.pauseBtn = h('button.btn.small', { title: 'Figer / reprendre toutes les animations (Alt + P)', onclick: () => this.togglePauseAll() }, '⏸');
        this.clock = h('span.clock', { title: 'Temps depuis le dernier « Rejouer »' }, '—');
        this.replayLabel = h('span.replay-label');
        const freeze = h('input', {
            type: 'checkbox',
            checked: this.ui.freeze,
            onchange: () => this.setUi({ freeze: freeze.checked }),
        });
        return h(
            'div.transport',
            {},
            h('button.btn.small', { title: 'Rejouer la dernière animation lancée (Alt + R)', onclick: () => this.replayLast() }, '⟲'),
            h('button.btn.small', { title: 'Reculer de 10 images', onclick: () => this.stepFrames(-10) }, '«'),
            h('button.btn.small', { title: 'Reculer d’une image (Alt + ←)', onclick: () => this.stepFrames(-1) }, '‹'),
            this.pauseBtn,
            h('button.btn.small', { title: 'Avancer d’une image (Alt + →)', onclick: () => this.stepFrames(1) }, '›'),
            h('button.btn.small', { title: 'Avancer de 10 images', onclick: () => this.stepFrames(10) }, '»'),
            this.clock,
            h('label.check.freeze', { title: 'Après « Rejouer », tout est figé à la première image : avancer image par image' }, freeze, 'figer au départ'),
            this.replayLabel
        );
    }

    updateTransport() {
        const timeline = gsap.globalTimeline;
        const paused = timeline.paused();
        if (this.pauseBtn.dataset.paused !== String(paused)) {
            this.pauseBtn.dataset.paused = String(paused);
            this.pauseBtn.textContent = paused ? '▶' : '⏸';
            this.pauseBtn.setAttribute('aria-pressed', String(paused));
        }
        if (this.origin === null) return;
        const t = Math.max(0, timeline.time() - this.origin);
        const frame = Math.round(t * this.ui.fps);
        const text = `${t.toFixed(3)} s · img ${frame}`;
        if (this.clock.textContent !== text) this.clock.textContent = text;
        this.updatePlayhead(t);
    }

    handleKey(event) {
        if (!event.altKey) {
            if (event.key === 'Escape' && this.picking) this.setPicking(false);
            return;
        }
        const map = {
            ArrowRight: () => this.stepFrames(event.shiftKey ? 10 : 1),
            ArrowLeft: () => this.stepFrames(event.shiftKey ? -10 : -1),
            KeyP: () => this.togglePauseAll(),
            KeyR: () => this.replayLast(),
        };
        const action = map[event.code];
        if (!action) return;
        event.preventDefault();
        event.stopPropagation();
        action();
    }

    /* ---------- Champs ---------- */

    /**
     * Champ numérique : libellé, curseur, valeur, unité, effacement.
     * `time` : durée en secondes, affichée en secondes ou en images.
     * Flèches : ± un pas (Maj ×10, Alt ÷10). Valeur vide = `def`.
     */
    field({ label, get, set, def, min = 0, max = 1, step = 0.01, unit = '', time = false, isSet, onChange, title }) {
        const frames = () => time && this.ui.units === 'f';
        const fps = () => this.ui.fps;
        const toShown = (v) => (frames() ? Math.round(v * fps()) : round(v, 4));
        const fromShown = (v) => (frames() ? v / fps() : v);
        const shownStep = frames() ? 1 : step;

        const range = h('input', { type: 'range', min: toShown(min), max: toShown(max), step: shownStep });
        const num = h('input.input.num', { type: 'number', step: shownStep });
        const unitEl = h('span.unit', {}, frames() ? 'img' : unit);
        const reset = h('button.reset', { title: 'Revenir à la valeur par défaut', onclick: (e) => (e.preventDefault(), commit(undefined)) }, '×');
        const wrap = h('label.field', { title }, h('span.label', {}, label), range, h('span.value', {}, num, unitEl), reset);

        const sync = () => {
            const v = get();
            const has = v !== undefined && v !== null && v !== '';
            const shown = has ? v : def;
            if (this.root.activeElement !== range) range.value = shown === undefined || shown === null ? toShown(min) : toShown(shown);
            if (this.root.activeElement !== num) num.value = has ? toShown(v) : '';
            num.placeholder = def === undefined || def === null ? '' : String(toShown(def));
            const set_ = isSet ? isSet() : has;
            wrap.classList.toggle('is-set', set_);
        };
        const commit = (shown) => {
            const value = shown === undefined || shown === '' || Number.isNaN(shown) ? undefined : round(fromShown(shown), 5);
            set(value);
            sync();
            onChange?.(value);
        };
        range.addEventListener('input', () => {
            num.value = range.value;
            commit(parseFloat(range.value));
        });
        num.addEventListener('change', () => commit(num.value === '' ? undefined : parseFloat(num.value)));
        num.addEventListener('keydown', (event) => {
            if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
            event.preventDefault();
            const factor = event.shiftKey ? 10 : event.altKey ? 0.1 : 1;
            const current = num.value === '' ? parseFloat(num.placeholder) || 0 : parseFloat(num.value);
            const next = round(current + (event.key === 'ArrowUp' ? 1 : -1) * shownStep * factor, 4);
            num.value = next;
            commit(next);
        });
        sync();
        this.syncers.add(sync);
        wrap.sync = sync;
        return wrap;
    }

    /** Champ lié à un objet de réglage du site (valeur par défaut : celle du code). */
    configField(key, path, label, opts = {}) {
        const { obj } = CONFIGS[key];
        const original = getPath(ORIGINAL[key], path);
        return this.field({
            label,
            get: () => getPath(obj, path),
            set: (v) => setPath(obj, path, v === undefined ? clone(original) : v),
            def: original,
            isSet: () => JSON.stringify(getPath(obj, path) ?? null) !== JSON.stringify(original ?? null),
            ...opts,
            onChange: (v) => {
                this.save();
                opts.onChange?.(v);
            },
        });
    }

    selectField(label, options, get, set) {
        const select = h(
            'select.select',
            { onchange: () => set(select.value) },
            options.map(([value, text]) => h('option', { value }, text))
        );
        select.value = get() ?? '';
        return h('label.field.wide', {}, h('span.label', {}, label), select);
    }

    /**
     * Courbe : nom GSAP ou cubic-bezier(), avec son graphe. Une courbe
     * cubic-bezier se règle aussi en déplaçant ses deux poignées.
     */
    easeField({ label, get, set, def, onChange }) {
        const input = h('input.input', { value: get() || '', placeholder: def ? `défaut : ${def}` : '' });
        input.setAttribute('list', 'dbg-eases');
        const W = 232;
        const H = 116;
        const P = 12;
        const yMin = -0.3;
        const yMax = 1.3;
        const sx = (x) => P + x * (W - 2 * P);
        const sy = (y) => H - P - ((y - yMin) / (yMax - yMin)) * (H - 2 * P);
        const ix = (px) => Math.min(1, Math.max(0, (px - P) / (W - 2 * P)));
        const iy = (py) => yMin + ((H - P - py) / (H - 2 * P)) * (yMax - yMin);

        const graph = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'graph' });
        const frame = svg('rect', { x: sx(0), y: sy(1), width: sx(1) - sx(0), height: sy(0) - sy(1), class: 'graph-frame' });
        const curve = svg('path', { class: 'graph-curve' });
        const arms = svg('path', { class: 'graph-arm' });
        const handles = [svg('circle', { r: 5, class: 'graph-handle' }), svg('circle', { r: 5, class: 'graph-handle' })];
        graph.append(frame, arms, curve, ...handles);

        const current = () => get() || def || 'none';
        const draw = () => {
            const fn = easeFunction(current());
            let d = '';
            for (let i = 0; i <= 80; i++) {
                const x = i / 80;
                d += `${i ? 'L' : 'M'}${sx(x).toFixed(1)},${sy(fn(x)).toFixed(1)}`;
            }
            curve.setAttribute('d', d);
            const bezier = BEZIER_RE.exec(String(current()));
            graph.classList.toggle('is-bezier', !!bezier);
            if (bezier) {
                const [x1, y1, x2, y2] = bezier.slice(1).map(Number);
                handles[0].setAttribute('cx', sx(x1));
                handles[0].setAttribute('cy', sy(y1));
                handles[1].setAttribute('cx', sx(x2));
                handles[1].setAttribute('cy', sy(y2));
                arms.setAttribute('d', `M${sx(0)},${sy(0)}L${sx(x1)},${sy(y1)}M${sx(1)},${sy(1)}L${sx(x2)},${sy(y2)}`);
            }
        };

        let timer;
        const commit = (value, { quiet = false } = {}) => {
            set(value || undefined);
            if (this.root.activeElement !== input) input.value = value || '';
            draw();
            window.clearTimeout(timer);
            if (quiet) timer = window.setTimeout(() => onChange?.(), 160);
            else onChange?.();
        };
        input.addEventListener('change', () => commit(input.value.trim()));

        handles.forEach((handle, index) => {
            handle.addEventListener('pointerdown', (event) => {
                event.preventDefault();
                handle.setPointerCapture(event.pointerId);
                const move = (e) => {
                    const rect = graph.getBoundingClientRect();
                    const px = ((e.clientX - rect.left) / rect.width) * W;
                    const py = ((e.clientY - rect.top) / rect.height) * H;
                    const values = BEZIER_RE.exec(String(current())).slice(1).map(Number);
                    values[index * 2] = round(ix(px), 2);
                    values[index * 2 + 1] = round(Math.min(2, Math.max(-1, iy(py))), 2);
                    const value = `cubic-bezier(${values.join(', ')})`;
                    input.value = value;
                    commit(value, { quiet: true });
                };
                const up = () => {
                    handle.removeEventListener('pointermove', move);
                    handle.removeEventListener('pointerup', up);
                };
                handle.addEventListener('pointermove', move);
                handle.addEventListener('pointerup', up);
            });
        });

        const toBezier = h(
            'button.btn.small',
            {
                title: 'Passer en courbe cubic-bezier, réglable avec les poignées',
                onclick: (e) => {
                    e.preventDefault();
                    // Courbe par défaut déjà en cubic-bezier : copiée pour être réglée
                    const now = String(current());
                    if (!get() || !BEZIER_RE.test(now)) commit(BEZIER_RE.test(now) ? now : BEZIERS[0]);
                },
            },
            'Bézier'
        );
        const reset = h('button.reset', { title: 'Courbe par défaut', onclick: (e) => (e.preventDefault(), commit('')) }, '×');
        const wrap = h(
            'div.ease',
            {},
            h('label.field.wide.ease-row', {}, h('span.label', {}, label), h('span.row.nowrap', {}, input, toBezier, reset)),
            graph
        );
        const sync = () => {
            wrap.classList.toggle('is-set', !!get());
            if (this.root.activeElement !== input) input.value = get() || '';
            draw();
        };
        sync();
        this.syncers.add(sync);
        return wrap;
    }

    /**
     * Effet de départ : propriétés de motion-effects.js. `own` : l'effet
     * réglé ici ; `base` : ce qui s'applique sans lui (valeurs par défaut).
     */
    effectEditor({ title, own, base = () => ({}), write, exclude = [], note, open = false, original, onChange }) {
        const count = h('span.count');
        const updateCount = () => {
            const n = Object.keys(own()).filter((k) => own()[k] !== undefined).length;
            count.textContent = n ? `${n} réglé${n > 1 ? 's' : ''}` : '';
        };
        const change = (key, value) => {
            const next = { ...own() };
            if (value === undefined || value === '') delete next[key];
            else next[key] = value;
            write(next);
            updateCount();
            onChange?.();
        };
        const groups = EFFECT_GROUPS.map(([group, keys]) => {
            const fields = keys
                .filter((key) => !exclude.includes(key))
                .map((key) => {
                    const prop = EFFECT_PROPS[key];
                    return this.field({
                        label: EFFECT_LABELS[key],
                        get: () => own()[key],
                        set: (v) => change(key, v),
                        def: base()[key] ?? prop.neutral,
                        min: prop.min,
                        max: prop.max,
                        step: prop.step,
                        unit: prop.unit,
                    });
                });
            return fields.length ? [h('div.sub-title', {}, group), fields] : null;
        });
        const origin = h('input.input', {
            value: own().transformOrigin || '',
            placeholder: base().transformOrigin || '50% 50%',
            onchange: () => change('transformOrigin', origin.value.trim()),
        });
        const details = h(
            'details.effect',
            { open },
            h('summary', {}, title, count),
            note ? h('div.hint', {}, note) : null,
            groups,
            h('div.sub-title', {}, 'Origine des transformations'),
            h('label.field.wide', {}, h('span.label', {}, 'Origine'), origin),
            h(
                'div.row',
                {},
                h(
                    'button.btn.small',
                    {
                        onclick: () => {
                            write(original ? clone(original) : {});
                            updateCount();
                            this.syncers.forEach((s) => s());
                            origin.value = own().transformOrigin || '';
                            onChange?.();
                        },
                    },
                    original ? 'Valeurs du code' : 'Effacer l’effet'
                )
            )
        );
        updateCount();
        return details;
    }

    /* ---------- Onglet Textes ---------- */

    buildTextsView() {
        this.pickBtn = h('button.btn', { title: 'Cliquer un texte sur la page pour le régler (Échap pour annuler)', onclick: () => this.setPicking(!this.picking) }, '◎ Choisir sur la page');
        this.search = h('input.input.grow', { type: 'search', placeholder: 'Filtrer…', oninput: () => this.filterList() });
        this.list = h('div.list');
        this.pickHint = h('div.picking-hint', { hidden: true }, 'Cliquez un texte animé sur la page. Échap pour annuler.');
        this.chrono = h('div.chrono');
        this.editor = h('div.card', { hidden: true });
        this.reducedWarn = h('div.warn', { hidden: true }, 'Mouvement réduit activé sur cet appareil : tous les textes font un simple fondu.');

        this.views.texts.append(
            this.reducedWarn,
            h('div.row', {}, this.pickBtn, this.search),
            this.pickHint,
            this.list,
            h(
                'div.row',
                {},
                h('button.btn.primary', { onclick: () => this.run('Tous les textes', () => this.replayAll()), title: 'Rejoue tous les textes de la page avec leurs délais' }, '▶ Rejouer tout'),
                h('button.btn', { onclick: () => this.scan(), title: 'Relire la page' }, '⟳'),
                h('span.grow'),
                h('button.btn', { onclick: () => this.copy(this.report(), 'Rapport copié'), title: 'Code de tous les réglages, à reporter dans le site' }, '⧉ Rapport')
            ),
            h('details.chrono-wrap', { open: true }, h('summary', {}, 'Chronologie'), this.chrono),
            this.editor
        );
    }

    scan() {
        const keep = this.selected;
        this.elements = textElements(container() || document);
        this.elements.forEach((el) => !this.originals.has(el) && this.originals.set(el, attributesOf(el)));
        this.pageLabel.textContent = PAGE_NAMES[namespace()] || namespace() || location.pathname;
        this.tabs.texts.textContent = this.elements.length ? `Textes (${this.elements.length})` : 'Textes';
        this.reducedWarn.hidden = !reducedMotion();

        this.list.replaceChildren();
        this.rows = new Map();
        if (!this.elements.length) {
            this.list.append(
                h(
                    'div.empty',
                    {},
                    'Aucun texte animé (data-text-split) sur cette page.',
                    h('br'),
                    'Ses animations (titres, interface, images…) se règlent dans l’onglet ',
                    h('button.link', { onclick: () => this.showTab('page') }, 'Page'),
                    '.'
                )
            );
        }
        this.elements.forEach((el, index) => {
            const { tag, text } = describe(el);
            const state = h('span.state');
            const meta = h('span.item-meta');
            const row = h(
                'button.item',
                {
                    onclick: () => this.select(el),
                    onmouseenter: () => (this.hovered = el),
                    onmouseleave: () => this.hovered === el && (this.hovered = null),
                },
                h('span.num-badge', {}, index + 1),
                h('span', { style: 'min-width:0' }, h('span.item-text', { style: 'display:block' }, text), meta),
                state
            );
            row.dataset.search = `${tag} ${text}`.toLowerCase();
            this.rows.set(el, { row, state, meta, tag });
            this.list.append(row);
        });
        this.filterList();
        this.selected = keep && this.elements.includes(keep) ? keep : null;
        this.rows.forEach(({ row }, key) => row.setAttribute('aria-selected', String(key === this.selected)));
        this.renderChrono();
        if (this.ui.tab === 'texts') this.renderEditor();
        this.updateStates();
        this.updateBadge();
    }

    refresh() {
        this.selected = null;
        this.hovered = null;
        this.origin = null;
        this.lastReplay = null;
        this.clock.textContent = '—';
        this.replayLabel.textContent = '';
        this.setPicking(false);
        // Le contenu de la nouvelle page est en place après le hook
        window.setTimeout(() => {
            if (this.dead) return;
            this.scan();
            this.render();
        }, 50);
    }

    filterList() {
        const query = this.search.value.trim().toLowerCase();
        this.rows?.forEach(({ row }) => {
            row.hidden = !!query && !row.dataset.search.includes(query);
        });
    }

    updateStates() {
        if (!this.rows) return;
        const counts = { pending: 0, waiting: 0, playing: 0, paused: 0, done: 0 };
        this.rows.forEach(({ state, meta, row, tag }, el) => {
            const { state: s, entry } = getTextAnimationState(el);
            counts[s] += 1;
            if (state.dataset.state !== s) {
                state.dataset.state = s;
                state.textContent = STATE_LABELS[s];
            }
            const d = el.dataset;
            const text = `${tag} · ${d.textSplit || 'chars'} · ${entry?.name || d.textAnimation || 'fade'} · ${d.textTrigger || 'scroll'}`;
            if (meta.textContent !== text) meta.textContent = text;
            row.querySelector('.num-badge').classList.toggle('modified', this.isModified(el));
        });
        const timeline = gsap.globalTimeline;
        this.status.replaceChildren(
            ...[
                h('span', {}, h('b', {}, this.elements.length), ' textes'),
                h('span', {}, h('b', {}, counts.playing), ' en cours'),
                h('span', {}, 'vitesse ', h('b', {}, `×${this.ui.speed}`)),
                h('span', {}, h('b', {}, this.ui.fps), ' img/s'),
                timeline.paused() ? h('span.paused', {}, '● figé') : null,
            ].filter(Boolean)
        );
        this.updateElementTimeline();
    }

    select(el, { scroll = true } = {}) {
        this.selected = el;
        this.rows?.forEach(({ row }, key) => row.setAttribute('aria-selected', String(key === el)));
        this.renderEditor();
        if (el && scroll) {
            this.rows.get(el)?.row.scrollIntoView({ block: 'nearest' });
            const rect = el.getBoundingClientRect();
            if (rect.bottom < 0 || rect.top > window.innerHeight) el.scrollIntoView({ block: 'center' });
        }
    }

    isModified(el) {
        const original = this.originals.get(el);
        if (!original) return false;
        return JSON.stringify(original) !== JSON.stringify(attributesOf(el));
    }

    /** Attributs à coller dans le code (dans l'ordre habituel). */
    snippet(el) {
        const order = ['textSplit', 'textAnimation', 'textTrigger', 'textEase', 'textDuration', 'textStagger', 'textStaggerFrom', 'textDelay', 'textFrom', 'textMasked', 'textMask'];
        const attrs = attributesOf(el);
        return Object.keys(attrs)
            .sort((a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99))
            .map((key) => `${kebab(key)}='${attrs[key]}'`)
            .join('\n');
    }

    /** Animation (preset) utilisée par un texte. */
    presetOf(el) {
        const name = TEXT_ANIMATIONS[el.dataset.textAnimation] ? el.dataset.textAnimation : 'fade';
        return { name, preset: { ...TEXT_ANIMATION_DEFAULTS, ...TEXT_ANIMATIONS[name] } };
    }

    renderEditor() {
        const el = this.selected;
        this.editor.hidden = !el;
        this.editor.replaceChildren();
        if (!el) return;
        this.syncers.clear();

        const index = this.elements.indexOf(el) + 1;
        const { tag, text } = describe(el);
        const preset = () => this.presetOf(el).preset;
        const code = h('pre');
        const fontSize = () => parseFloat(getComputedStyle(el).fontSize) || 16;

        // Après chaque changement : code, enregistrement, rejeu
        const changed = ({ replay = true } = {}) => {
            code.textContent = this.snippet(el);
            this.save();
            this.updateStates();
            this.renderChrono();
            if (replay && this.ui.auto) this.scheduleReplay();
        };
        const setAttr = (attr, value, opts) => {
            if (value === '' || value === undefined || value === null) delete el.dataset[attr];
            else el.dataset[attr] = String(value);
            this.syncers.forEach((s) => s());
            changed(opts);
        };
        const numAttr = (attr) => {
            const v = parseFloat(el.dataset[attr]);
            return Number.isFinite(v) ? v : undefined;
        };

        // --- Base
        const base = h(
            'div.group',
            {},
            this.selectField('Animation', Object.keys(TEXT_ANIMATIONS).map((k) => [k, k]), () => el.dataset.textAnimation || 'fade', (v) => setAttr('textAnimation', v)),
            this.selectField('Découpage', SPLITS, () => el.dataset.textSplit || 'chars', (v) => setAttr('textSplit', v)),
            this.selectField('Déclencheur', TRIGGERS, () => el.dataset.textTrigger || 'scroll', (v) => setAttr('textTrigger', v)),
            this.selectField(
                'Masques',
                [
                    ['', 'Selon l’animation'],
                    ['true', 'Oui : le texte sort d’un masque'],
                    ['false', 'Non'],
                ],
                () => el.dataset.textMasked || '',
                (v) => setAttr('textMasked', v)
            )
        );

        // --- Timings
        const timing = h(
            'div.group',
            {},
            this.field({ label: 'Durée', time: true, min: 0.05, max: 3, step: 0.01, unit: 's', get: () => numAttr('textDuration'), set: (v) => setAttr('textDuration', v), def: preset().duration, title: 'Durée de l’apparition d’un morceau (ligne, mot, lettre)' }),
            this.field({ label: 'Délai', time: true, min: 0, max: 3, step: 0.01, unit: 's', get: () => numAttr('textDelay'), set: (v) => setAttr('textDelay', v), def: 0, title: 'Attente avant le premier morceau' }),
            this.field({ label: 'Décalage', time: true, min: 0, max: 0.5, step: 0.005, unit: 's', get: () => numAttr('textStagger'), set: (v) => setAttr('textStagger', v), def: preset().stagger, title: 'Écart entre deux morceaux' }),
            this.selectField('Ordre', STAGGER_FROM, () => el.dataset.textStaggerFrom || '', (v) => setAttr('textStaggerFrom', v)),
            this.easeField({ label: 'Courbe', get: () => el.dataset.textEase, set: (v) => (v ? (el.dataset.textEase = v) : delete el.dataset.textEase), def: preset().ease, onChange: () => changed() }),
            (this.totalOut = h('div.hint'))
        );

        // --- Effet
        const effect = this.effectEditor({
            title: 'Effet de départ',
            own: () => textEffectOf(el),
            base: () => preset().hidden || {},
            write: (next) => {
                if (Object.keys(next).length) el.dataset.textFrom = JSON.stringify(next);
                else delete el.dataset.textFrom;
            },
            note: 'En plus du départ de l’animation (valeurs en pointillés). L’arrivée est toujours la position normale du texte.',
            onChange: () => changed(),
        });

        // --- Masque
        const maskPx = h('span.hint');
        const maskFields = ['top', 'right', 'bottom', 'left'].map((side) =>
            this.field({
                label: { top: 'Haut', right: 'Droite', bottom: 'Bas', left: 'Gauche' }[side],
                min: -0.5,
                max: 1,
                step: 0.01,
                unit: 'em',
                get: () => (el.dataset.textMask ? textMaskOf(el)[side] : undefined),
                set: (v) => {
                    if (v === undefined && !el.dataset.textMask) return;
                    const mask = textMaskOf(el);
                    mask[side] = v === undefined ? TEXT_MASK[side] : v;
                    const same = ['top', 'right', 'bottom', 'left'].every((k) => mask[k] === TEXT_MASK[k]);
                    if (same) delete el.dataset.textMask;
                    else el.dataset.textMask = `${mask.top} ${mask.right} ${mask.bottom} ${mask.left}`;
                    refreshTextMasks(el);
                    updateMaskPx();
                },
                def: TEXT_MASK[side],
                onChange: () => changed({ replay: false }),
            })
        );
        const updateMaskPx = () => {
            const m = textMaskOf(el);
            const s = fontSize();
            maskPx.textContent = `Débord : haut ${round(m.top * s, 1)} px · droite ${round(m.right * s, 1)} px · bas ${round(m.bottom * s, 1)} px · gauche ${round(m.left * s, 1)} px (corps ${round(s, 1)} px)`;
        };
        updateMaskPx();
        const masks = h(
            'details.effect',
            {},
            h('summary', {}, 'Masques'),
            h('div.hint', {}, 'Zone visible autour de chaque morceau, au-delà de sa boîte (en em du texte). Agrandir vers le bas si les jambages sont coupés, vers le haut pour les accents. Les masques s’affichent sur la page (onglet Page).'),
            maskFields,
            maskPx
        );

        // --- Lecture
        this.elPlay = h('button.btn.small', { onclick: () => this.toggleElement() }, '⏸');
        this.scrub = h('input', { type: 'range', min: 0, max: 1, step: 0.0005, value: 0 });
        this.scrub.addEventListener('input', () => seekTextAnimation(el, parseFloat(this.scrub.value)));
        this.scrubOut = h('output', {}, '');
        const auto = h('input', { type: 'checkbox', checked: this.ui.auto, onchange: () => this.setUi({ auto: auto.checked }) });

        code.textContent = this.snippet(el);

        this.editor.append(
            h(
                'div.row',
                {},
                h('span.card-title.grow', { title: text }, `#${index} `, h('span.mono', {}, tag)),
                h('button.btn.small', { title: 'Revenir aux réglages du code', onclick: () => this.resetElement(el) }, '↺'),
                h('button.btn.small', { title: 'Copier les attributs', onclick: () => this.copy(this.snippet(el), 'Attributs copiés') }, '⧉'),
                h('button.icon', { title: 'Fermer', onclick: () => this.select(null) }, '×')
            ),
            h('div.hint', {}, `« ${text} »`),
            h('div.section-title', {}, 'Lecture'),
            h(
                'div.timeline',
                {},
                h('button.btn.small.primary', { title: 'Rejouer depuis le début', onclick: () => this.run(`#${index}`, () => this.replay(el)) }, '▶'),
                this.elPlay,
                h('button.btn.small', { title: 'Reculer d’une image', onclick: () => this.stepElement(-1) }, '‹'),
                h('button.btn.small', { title: 'Avancer d’une image', onclick: () => this.stepElement(1) }, '›'),
                this.scrub
            ),
            this.scrubOut,
            h('label.check.hint', {}, auto, 'Rejouer à chaque changement'),
            h('div.section-title', {}, 'Animation'),
            base,
            h('div.section-title', {}, 'Timings'),
            timing,
            effect,
            masks,
            h('div.section-title', {}, 'À reporter dans le code'),
            code,
            h('div.hint', {}, 'Valeurs en pointillés : celles de l’animation (onglet Presets). En vert : réglé sur ce texte. Flèches du clavier dans un champ : ± un pas (Maj ×10, Alt ÷10).')
        );
        this.updateElementTimeline();
    }

    scheduleReplay() {
        window.clearTimeout(this.replayTimer);
        this.replayTimer = window.setTimeout(() => {
            const el = this.selected;
            if (el) this.run(`#${this.elements.indexOf(el) + 1}`, () => this.replay(el));
        }, 180);
    }

    replay(el) {
        replayTextAnimation(el, { delay: parseFloat(el.dataset.textDelay) || 0 });
    }

    /** Apparition du texte choisi, pour la lecture image par image. */
    elementTween() {
        const el = this.selected;
        if (!el) return null;
        let tween = getTextAnimationState(el).entry?.tween;
        if (!tween) {
            seekTextAnimation(el, 0);
            tween = getTextAnimationState(el).entry?.tween;
        }
        return tween || null;
    }

    toggleElement() {
        const el = this.selected;
        if (!el) return;
        const { state, progress } = getTextAnimationState(el);
        if (state === 'paused') resumeTextAnimation(el);
        else seekTextAnimation(el, progress);
        this.updateElementTimeline();
    }

    stepElement(frames) {
        const el = this.selected;
        const tween = this.elementTween();
        if (!el || !tween) return;
        const duration = tween.duration() || 1;
        seekTextAnimation(el, Math.min(1, Math.max(0, (tween.time() + frames / this.ui.fps) / duration)));
        this.updateElementTimeline();
    }

    updateElementTimeline() {
        const el = this.selected;
        if (!el || !this.scrub || this.editor.hidden) return;
        const { state, progress, entry } = getTextAnimationState(el);
        if (this.root.activeElement !== this.scrub) this.scrub.value = progress;
        const tween = entry?.tween;
        const duration = tween?.duration() ?? (entry ? entry.duration + entry.stagger * Math.max(0, entry.targets.length - 1) : 0);
        const time = tween ? tween.time() : 0;
        const pieces = entry?.targets.length || 0;
        this.scrubOut.textContent = `${this.fmt(time)} / ${this.fmt(duration)} · ${Math.round(progress * 100)} % · ${pieces} morceau${pieces > 1 ? 'x' : ''} · ${STATE_LABELS[state]}`;
        this.elPlay.textContent = state === 'paused' ? '▶' : '⏸';
        this.elPlay.title = state === 'paused' ? 'Reprendre ce texte' : 'Figer ce texte';
        if (this.totalOut && entry) {
            this.totalOut.textContent = `Total : ${this.fmt(entry.delay)} de délai + ${this.fmt(duration)} d’apparition = fin à ${this.fmt(entry.delay + duration)}`;
        }
    }

    resetElement(el) {
        const original = this.originals.get(el);
        if (!original) return;
        Object.keys(attributesOf(el)).forEach((key) => delete el.dataset[key]);
        Object.assign(el.dataset, original);
        this.save();
        this.renderEditor();
        this.run(`#${this.elements.indexOf(el) + 1}`, () => this.replay(el));
        this.flash('Réglages du code rétablis');
    }

    replayAll() {
        this.elements.forEach((el) => this.replay(el));
    }

    /* ---------- Chronologie ---------- */

    /** Barres de temps des textes de la page : délai, puis apparition (décalages compris). */
    renderChrono() {
        this.chrono.replaceChildren();
        if (!this.elements.length) return;
        const items = this.elements.map((el, i) => {
            const { entry } = getTextAnimationState(el);
            const { preset } = this.presetOf(el);
            const num = (v, d) => (Number.isFinite(parseFloat(v)) ? parseFloat(v) : d);
            const duration = entry?.duration ?? num(el.dataset.textDuration, preset.duration);
            const stagger = entry?.stagger ?? num(el.dataset.textStagger, preset.stagger);
            const delay = entry?.delay ?? num(el.dataset.textDelay, 0);
            const pieces = entry?.targets.length || 1;
            return { el, i, delay, total: duration + stagger * (pieces - 1), scroll: (el.dataset.textTrigger || 'scroll') !== 'load' };
        });
        const end = Math.max(1, ...items.map((it) => it.delay + it.total));
        this.chronoScale = Math.ceil(end * 2) / 2;
        const pct = (t) => `${(t / this.chronoScale) * 100}%`;

        const ticks = h('div.chrono-ticks');
        for (let t = 0; t <= this.chronoScale + 1e-6; t += 0.5) ticks.append(h('span', { style: `left:${pct(t)}` }, this.ui.units === 'f' ? Math.round(t * this.ui.fps) : `${t}s`));
        this.playhead = h('div.chrono-head', { hidden: true });
        const rows = items.map(({ el, i, delay, total, scroll }) =>
            h(
                'button.chrono-row',
                { onclick: () => this.select(el), title: `${describe(el).text}\n${scroll ? 'Au scroll' : 'Au chargement'} · délai ${this.fmt(delay)} · apparition ${this.fmt(total)}` },
                h('span.chrono-num', {}, i + 1),
                h('span.chrono-track', {}, h('span.chrono-bar', { className: `chrono-bar${scroll ? ' is-scroll' : ''}${el === this.selected ? ' is-selected' : ''}`, style: `left:${pct(delay)};width:${pct(total)}` }))
            )
        );
        this.chrono.append(h('div.chrono-grid', {}, ticks, rows, this.playhead), h('div.hint', {}, 'Barres hachurées : textes qui apparaissent au scroll (leur départ dépend du défilement). Le curseur suit le dernier « Rejouer tout ».'));
    }

    updatePlayhead(t) {
        if (!this.playhead || !this.chronoScale) return;
        const show = this.lastReplay?.label === 'Tous les textes' && t <= this.chronoScale;
        this.playhead.hidden = !show;
        if (show) this.playhead.style.left = `calc(22px + (100% - 22px) * ${t / this.chronoScale})`;
    }

    /* ---------- Choisir sur la page ---------- */

    setPicking(on) {
        if (this.picking === on) return;
        this.picking = on;
        this.pickBtn?.setAttribute('aria-pressed', String(on));
        if (this.pickHint) this.pickHint.hidden = !on;
        document.documentElement.style.cursor = on ? 'crosshair' : '';
        const types = ['click', 'pointerdown', 'mousedown', 'pointerup', 'mouseup'];

        if (on) {
            this.onPickMove = (event) => {
                if (event.composedPath().includes(this.host)) return;
                this.hovered = this.textAt(event);
            };
            this.onPickClick = (event) => {
                if (event.composedPath().includes(this.host)) return;
                // Aucun lien ni bouton du site ne réagit tant qu'on choisit
                event.preventDefault();
                event.stopPropagation();
                event.stopImmediatePropagation();
                if (event.type !== 'click') return;
                const el = this.textAt(event);
                if (!el) return this.flash('Pas de texte animé ici');
                this.setPicking(false);
                if (this.ui.min) this.setMin(false);
                this.showTab('texts');
                this.select(el, { scroll: false });
                this.rows.get(el)?.row.scrollIntoView({ block: 'nearest' });
            };
            window.addEventListener('pointermove', this.onPickMove, true);
            types.forEach((type) => window.addEventListener(type, this.onPickClick, true));
        } else {
            this.hovered = null;
            window.removeEventListener('pointermove', this.onPickMove, true);
            types.forEach((type) => window.removeEventListener(type, this.onPickClick, true));
        }
    }

    /** Texte animé sous le pointeur. */
    textAt(event) {
        const direct = document
            .elementsFromPoint(event.clientX, event.clientY)
            .map((node) => node.closest?.('[data-text-split]'))
            .find(Boolean);
        if (direct) return direct;
        return this.elements.find((el) => {
            const r = el.getBoundingClientRect();
            return event.clientX >= r.left && event.clientX <= r.right && event.clientY >= r.top && event.clientY <= r.bottom;
        });
    }

    /* ---------- Repères sur la page ---------- */

    drawOverlay() {
        const boxes = [];
        const vh = window.innerHeight;
        const visible = (r) => (r.width || r.height) && r.bottom >= 0 && r.top <= vh;
        const add = (el, kind) => {
            if (!el?.isConnected) return;
            const r = el.getBoundingClientRect();
            if (!visible(r)) return;
            boxes.push({ r, kind, label: `#${this.elements.indexOf(el) + 1}` });
        };
        if (this.ui.outlines) this.elements.forEach((el) => el !== this.selected && el !== this.hovered && add(el, 'box'));
        if (this.hovered && this.hovered !== this.selected) add(this.hovered, 'box is-hover');
        if (this.selected) add(this.selected, 'box is-selected');

        // Masques : boîte de la ligne (pointillés) et zone visible (trait plein)
        const maskEls = this.ui.masks ? document.querySelectorAll(MASK_SELECTOR) : this.selected ? this.selected.querySelectorAll(MASK_SELECTOR) : [];
        let n = 0;
        for (const mask of maskEls) {
            if (n > 120) break;
            const r = mask.getBoundingClientRect();
            if (!visible(r)) continue;
            const inset = insetOf(mask);
            boxes.push({ r, kind: 'mask-box' });
            if (inset) {
                boxes.push({
                    r: { left: r.left - inset.left, top: r.top - inset.top, width: r.width + inset.left + inset.right, height: r.height + inset.top + inset.bottom },
                    kind: 'mask-clip',
                    raw: true,
                });
            }
            n += 1;
        }

        while (this.overlay.children.length > boxes.length) this.overlay.lastChild.remove();
        boxes.forEach(({ r, kind, label, raw }, i) => {
            let box = this.overlay.children[i];
            if (!box) {
                box = h('div', {}, h('span'));
                this.overlay.append(box);
            }
            if (box.className !== kind) box.className = kind;
            const pad = raw || kind.startsWith('mask') ? 0 : 3;
            box.style.cssText = `left:${r.left - pad}px;top:${r.top - pad}px;width:${r.width + pad * 2}px;height:${r.height + pad * 2}px`;
            const text = label || '';
            if (box.firstChild.textContent !== text) box.firstChild.textContent = text;
        });
    }

    /* ---------- Onglet Page ---------- */

    /** Toutes les animations de la page affichée, puis celles des transitions et du loader. */
    renderPageView() {
        const view = this.views.page;
        const ns = namespace();
        const sections = sectionsFor(ns);
        const groups = [
            ['page', `Animations : ${PAGE_NAMES[ns] || ns || 'cette page'}`],
            ['transitions', 'Transitions'],
            ['all', 'Sur toutes les pages'],
        ];
        view.replaceChildren(this.pagePicker());
        if (this.elements.length) {
            view.append(
                h(
                    'div.card.row',
                    {},
                    h('span.grow', {}, `${this.elements.length} texte${this.elements.length > 1 ? 's' : ''} animé${this.elements.length > 1 ? 's' : ''} sur cette page`),
                    h('button.btn.small.primary', { onclick: () => this.showTab('texts') }, 'Régler les textes →')
                )
            );
        }
        groups.forEach(([group, title]) => {
            const list = sections.filter((section) => (section.group || 'page') === group);
            if (!list.length) return;
            view.append(h('div.section-title', {}, title), ...list.map((section) => this.renderSection(section)));
        });
        view.append(h('div.hint', {}, 'Valeurs en pointillés : celles du code. En vert : modifié (× pour revenir au code). Flèches du clavier dans un champ : ± un pas (Maj ×10, Alt ÷10).'));
    }

    /** Aller sur une autre page du site (liste lue dans le sitemap). */
    pagePicker() {
        const select = h('select.select.grow', {
            onchange: () => {
                if (select.value && select.value !== location.pathname) barba.go(select.value);
            },
        });
        const fill = (paths) => {
            const label = (path) => {
                if (path === '/') return 'Accueil';
                if (path === '/about') return 'À propos';
                if (path === '/contact') return 'Contact';
                const slug = path.slice(1).replace(/-/g, ' ');
                return `Projet : ${slug.charAt(0).toUpperCase()}${slug.slice(1)}`;
            };
            const order = (path) => ['/', '/about', '/contact'].indexOf(path) + 1 || 9;
            const sorted = [...new Set([location.pathname, ...paths])].sort((a, b) => order(a) - order(b) || a.localeCompare(b));
            select.replaceChildren(...sorted.map((path) => h('option', { value: path }, label(path))));
            select.value = location.pathname;
        };
        fill(this.sitePages || []);
        if (!this.sitePages) {
            fetch('/sitemap.xml')
                .then((res) => (res.ok ? res.text() : ''))
                .then((xml) => {
                    const paths = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname.replace(/(.)\/$/, '$1'));
                    this.sitePages = paths.length ? paths : ['/', '/about', '/contact'];
                    fill(this.sitePages);
                })
                .catch(() => {
                    this.sitePages = ['/', '/about', '/contact'];
                    fill(this.sitePages);
                });
        }
        return h('div.row', {}, h('span.label', {}, 'Aller sur'), select);
    }

    /** Une section de page-motions.js : actions pour rejouer, puis ses champs. */
    renderSection(section) {
        const ns = namespace();
        const changed = h('span.count');
        const keyed = section.fields.filter((f) => f.key);
        const updateChanged = () => {
            const n = keyed.filter((f) => JSON.stringify(getPath(CONFIGS[f.key].obj, f.path) ?? null) !== JSON.stringify(getPath(ORIGINAL[f.key], f.path) ?? null)).length;
            changed.textContent = n ? `${n} modifié${n > 1 ? 's' : ''}` : '';
        };
        const after = (field) => {
            field.apply?.();
            updateChanged();
        };
        const fields = section.fields.map((field) => {
            if (field.type === 'sub') return h('div.sub-title', {}, field.text);
            if (field.type === 'hint') return h('div.hint', {}, field.text);
            const { obj } = CONFIGS[field.key];
            const original = getPath(ORIGINAL[field.key], field.path);
            if (field.type === 'num') {
                const { key, path, label, type, apply, ...opts } = field;
                return this.configField(key, path, label, { ...opts, onChange: () => after(field) });
            }
            if (field.type === 'ease') {
                return this.easeField({
                    label: field.label,
                    get: () => (getPath(obj, field.path) !== original ? getPath(obj, field.path) : null),
                    set: (v) => setPath(obj, field.path, v || (original ?? null)),
                    def: field.def || (typeof original === 'string' ? original : 'none'),
                    onChange: () => {
                        this.save();
                        after(field);
                    },
                });
            }
            if (field.type === 'effect') {
                return this.effectEditor({
                    title: field.title,
                    own: () => clean(getPath(obj, field.path) || {}),
                    write: (next) => setPath(obj, field.path, next),
                    note: field.note || (field.original ? 'État de départ ; l’arrivée est la position normale.' : null),
                    original: field.original ? original : undefined,
                    onChange: () => {
                        this.save();
                        after(field);
                    },
                });
            }
            return null;
        });
        const actions = (section.actions || [])
            .filter((action) => !action.pages || action.pages.includes(ns))
            .map((action) =>
                h(
                    `button.btn${action.primary ? '.primary' : ''}`,
                    {
                        onclick: () => {
                            const page = container();
                            if (!page) return;
                            if (action.reload) return action.run(page);
                            this.run(`${section.title} — ${action.label.replace(/^[^\wÀ-ÿ]+/, '')}`, () => action.run(page));
                        },
                    },
                    action.label
                )
            );
        const details = h(
            'details.effect.section',
            {
                open: this.ui.open[section.id] ?? false,
                ontoggle: () => this.setUi({ open: { ...this.ui.open, [section.id]: details.open } }),
            },
            h('summary', {}, section.title, changed),
            section.note ? h('div.hint', {}, section.note) : null,
            actions.length ? h('div.row', {}, actions) : null,
            fields
        );
        updateChanged();
        return details;
    }

    /* ---------- Onglet Presets ---------- */

    renderPresets() {
        const view = this.views.presets;
        let name = this.ui.preset;
        if (!TEXT_ANIMATIONS[name]) name = 'reveal';
        const preset = TEXT_ANIMATIONS[name];
        const select = h(
            'select.select.grow',
            { onchange: () => (this.setUi({ preset: select.value }), this.render('presets')) },
            Object.keys(TEXT_ANIMATIONS).map((key) => h('option', { value: key }, key))
        );
        select.value = name;
        const users = () => this.elements.filter((el) => this.presetOf(el).name === name);
        const code = h('pre');
        const updateCode = () => {
            code.textContent = `${name}: ${JSON.stringify(clean(preset), null, 4).replace(/"(\w+)":/g, '$1:')},`;
        };
        let timer;
        const changed = () => {
            updateCode();
            this.save();
            window.clearTimeout(timer);
            if (this.ui.auto) timer = window.setTimeout(() => this.run(`Preset ${name}`, () => users().forEach((el) => this.replay(el))), 180);
        };
        const field = (key, label, opts) =>
            this.field({
                label,
                get: () => preset[key],
                set: (v) => (v === undefined ? (ORIGINAL.textAnimations[name][key] === undefined ? delete preset[key] : (preset[key] = ORIGINAL.textAnimations[name][key])) : (preset[key] = v)),
                def: ORIGINAL.textAnimations[name][key] ?? TEXT_ANIMATION_DEFAULTS[key],
                isSet: () => preset[key] !== ORIGINAL.textAnimations[name][key],
                onChange: changed,
                ...opts,
            });
        const motion = (key, title, note) =>
            this.effectEditor({
                title,
                own: () => clean(preset[key] || {}, key),
                write: (next) => {
                    preset[key] = next;
                    if (key === 'hidden') updateCode();
                },
                note,
                onChange: changed,
            });
        const count = users().length;
        const masked = h('input', {
            type: 'checkbox',
            checked: !!preset.mask,
            onchange: () => {
                if (masked.checked) preset.mask = true;
                else delete preset.mask;
                changed();
            },
        });
        updateCode();
        view.replaceChildren(
            h('div.hint', {}, 'Réglages d’une animation pour tous les textes qui l’utilisent, pages suivantes comprises. Un réglage posé sur un texte (onglet Textes) reste prioritaire.'),
            h('div.row', {}, h('span.label', {}, 'Animation'), select),
            h(
                'div.card',
                {},
                h(
                    'div.row',
                    {},
                    h('span.card-title.grow', {}, name),
                    h('span.hint', {}, `${count} texte${count > 1 ? 's' : ''} ici`),
                    h('button.btn.small', { title: 'Revenir aux valeurs du code', onclick: () => this.resetPreset(name) }, '↺'),
                    h('button.btn.small', { title: 'Copier pour text-animations.js', onclick: () => this.copy(code.textContent, 'Animation copiée') }, '⧉')
                ),
                h('div.row', {}, h('button.btn.primary', { onclick: () => this.run(`Preset ${name}`, () => users().forEach((el) => this.replay(el))) }, '▶ Rejouer ces textes')),
                field('duration', 'Durée', { time: true, min: 0.05, max: 3, step: 0.01, unit: 's' }),
                field('stagger', 'Décalage', { time: true, min: 0, max: 0.5, step: 0.005, unit: 's' }),
                this.easeField({ label: 'Courbe', get: () => preset.ease, set: (v) => (v ? (preset.ease = v) : ORIGINAL.textAnimations[name].ease ? (preset.ease = ORIGINAL.textAnimations[name].ease) : delete preset.ease), def: TEXT_ANIMATION_DEFAULTS.ease, onChange: changed }),
                this.easeField({ label: 'Courbe sortie', get: () => preset.exitEase, set: (v) => (v ? (preset.exitEase = v) : ORIGINAL.textAnimations[name].exitEase ? (preset.exitEase = ORIGINAL.textAnimations[name].exitEase) : delete preset.exitEase), def: TEXT_ANIMATION_DEFAULTS.exitEase, onChange: changed }),
                h('label.check', {}, masked, 'Texte découpé dans des masques (apparaît net, sans fondu)'),
                motion('hidden', 'Départ', 'État de chaque morceau avant son apparition. L’arrivée est la position normale.'),
                motion('exit', 'Sortie (changement de page)', 'État vers lequel les morceaux partent quand on quitte la page.'),
                h('div.section-title', {}, 'À reporter dans text-animations.js'),
                code
            )
        );
    }

    resetPreset(name) {
        const preset = TEXT_ANIMATIONS[name];
        Object.keys(preset).forEach((key) => delete preset[key]);
        Object.assign(preset, clone(ORIGINAL.textAnimations[name]));
        this.save();
        this.render('presets');
        this.flash('Valeurs du code rétablies');
    }

    /* ---------- Onglet Réglages ---------- */

    renderSettings() {
        const view = this.views.settings;
        this.speedBtns = SPEEDS.map((speed) => h('button.btn.small', { onclick: () => this.setSpeed(speed) }, `×${speed}`));
        this.speedRange = h('input', { type: 'range', min: 0.05, max: 2, step: 0.05, oninput: () => this.setSpeed(parseFloat(this.speedRange.value), { silent: true }) });
        this.setSpeed(this.ui.speed, { silent: true });
        const check = (key, label) => {
            const input = h('input', { type: 'checkbox', checked: this.ui[key], onchange: () => this.setUi({ [key]: input.checked }) });
            return h('label.check', {}, input, label);
        };
        const units = h(
            'select.select',
            {
                onchange: () => {
                    this.setUi({ units: units.value });
                    this.renderChrono();
                    this.flash(units.value === 'f' ? 'Durées en images' : 'Durées en secondes');
                },
            },
            h('option', { value: 's' }, 'Secondes'),
            h('option', { value: 'f' }, 'Images')
        );
        units.value = this.ui.units;
        const fps = h(
            'select.select',
            {
                onchange: () => {
                    this.setUi({ fps: parseInt(fps.value, 10) });
                    this.renderChrono();
                },
            },
            FPS_CHOICES.map((n) => h('option', { value: n }, `${n} img/s`))
        );
        fps.value = String(this.ui.fps);

        const { config, texts } = this.changeCount();
        const file = h('input', {
            type: 'file',
            accept: '.json,application/json',
            hidden: true,
            onchange: async () => {
                const f = file.files?.[0];
                if (f) this.importData(await f.text());
            },
        });
        const paste = h('textarea.input.area', { placeholder: 'Ou coller ici le contenu d’un export, puis « Importer le texte »' });
        let confirmReset = false;
        const resetBtn = h(
            'button.btn.danger',
            {
                onclick: () => {
                    if (!confirmReset) {
                        confirmReset = true;
                        resetBtn.textContent = 'Confirmer : tout effacer ?';
                        window.setTimeout(() => {
                            confirmReset = false;
                            resetBtn.textContent = 'Tout réinitialiser';
                        }, 3000);
                        return;
                    }
                    this.resetAll();
                },
            },
            'Tout réinitialiser'
        );

        this.info = h('pre');
        view.replaceChildren(
            h('div.section-title', {}, 'Unités des durées'),
            h('div.row', {}, units, fps),
            h('div.hint', {}, `En images : les durées se règlent image par image (1 image = ${round(1 / this.ui.fps, 4)} s à ${this.ui.fps} img/s). Les valeurs restent enregistrées en secondes.`),
            h('div.section-title', {}, 'Vitesse de toutes les animations'),
            h('div.speeds', {}, this.speedBtns),
            h('div.row', {}, this.speedRange),
            h('div.hint', {}, 'Textes, titres, images et transitions entre pages (pas la vague du fond). Gardée pendant la visite, rechargement compris.'),
            h('div.section-title', {}, 'Affichage sur la page'),
            check('masks', 'Masques des titres et textes : boîte des lignes (pointillés bleus) et zone visible (trait rose)'),
            check('outlines', 'Contours et numéros de tous les textes animés'),
            h('div.row', {}, h('button.btn', { onclick: () => location.reload(), title: 'Recharge la page : loader et animation d’entrée, avec les réglages' }, '⟳ Recharger (loader + entrée)')),
            h('div.section-title', {}, 'Réglages enregistrés'),
            h('div.hint', {}, config + texts ? `${config} valeur${config > 1 ? 's' : ''} d’animation et ${texts} texte${texts > 1 ? 's' : ''} modifiés, gardés dans ce navigateur et appliqués à chaque chargement.` : 'Aucun réglage modifié. Les changements faits ici sont gardés dans ce navigateur.'),
            h(
                'div.row',
                {},
                h('button.btn.primary', { onclick: () => this.copy(this.report(), 'Rapport copié'), title: 'Code à reporter dans le site, pour le développeur' }, '⧉ Copier le rapport'),
                h('button.btn', { onclick: () => this.exportFile(), title: 'Fichier .json à transmettre (à réimporter avec « Importer »)' }, '⇩ Exporter')
            ),
            h('div.row', {}, file, h('button.btn', { onclick: () => file.click() }, '⇧ Importer un fichier'), h('button.btn', { onclick: () => paste.value.trim() && this.importData(paste.value) }, 'Importer le texte')),
            paste,
            h('div.row', {}, resetBtn),
            h('div.section-title', {}, 'Infos'),
            this.info,
            h('div.hint', {}, 'Ouvrir l’outil : ajouter ', h('code', {}, '#debug'), ' à l’adresse. Le fermer : bouton × ou ', h('code', {}, '#nodebug'), '. Clavier : Alt + ← / → (Maj : 10 images), Alt + P, Alt + R.')
        );
        this.updateInfo();
    }

    setSpeed(speed, { silent = false } = {}) {
        speed = Math.max(0.05, Math.min(2, round(speed, 2)));
        this.setUi({ speed });
        gsap.globalTimeline.timeScale(speed);
        this.speedBtns?.forEach((btn, i) => btn.setAttribute('aria-pressed', String(SPEEDS[i] === speed)));
        if (this.speedRange) this.speedRange.value = speed;
        this.updateInfo();
        if (!silent) this.flash(`Vitesse ×${speed}`);
    }

    updateInfo() {
        if (!this.info) return;
        this.info.textContent = [
            `page        ${namespace() || '—'} (${location.pathname})`,
            `écran       ${window.innerWidth} × ${window.innerHeight} @${window.devicePixelRatio}x`,
            `mvt réduit  ${reducedMotion() ? 'oui' : 'non'}`,
            `vitesse     ×${this.ui.speed} · ${this.ui.fps} img/s`,
        ].join('\n');
    }
}

/* ==========================================
   Ouverture / fermeture
   ========================================== */

let instance = null;

/** Ouvre l'outil (sans effet s'il est déjà ouvert). */
export function initAnimationDebugger() {
    if (instance) return instance;
    try {
        sessionStorage.setItem(DEBUG_STORAGE_KEY, 'on');
    } catch {
        /* sans mémoire */
    }
    instance = new AnimationDebugger();
    instance.mount();
    window.addEventListener('resize', onResize);
    return instance;
}

/** Ferme l'outil pour la visite (rouvrir : #debug). Les réglages enregistrés restent. */
export function closeAnimationDebugger() {
    try {
        sessionStorage.setItem(DEBUG_STORAGE_KEY, 'off');
    } catch {
        /* sans mémoire */
    }
    window.removeEventListener('resize', onResize);
    instance?.destroy();
    instance = null;
    if (location.hash === '#debug') history.replaceState(history.state, '', location.pathname + location.search);
}

function onResize() {
    instance?.updateInfo();
}
