/**
 * Text Split Animations
 *
 * Découpe le texte en caractères, mots ou lignes et les anime avec GSAP.
 *
 * Attributs lus sur chaque élément :
 *   data-text-split      chars | words | lines             (défaut : chars)
 *   data-text-animation  reveal | drop | rise | fade | slideUp | slideDown | scale
 *   data-text-trigger    load | scroll                      (défaut : scroll)
 *   data-text-duration   durée d'un morceau, en secondes
 *   data-text-stagger    décalage entre deux morceaux, en secondes
 *   data-text-delay      délai avant le début, en secondes
 *   data-text-ease       courbe GSAP (expo.out) ou cubic-bezier(x1, y1, x2, y2),
 *                        sinon celle de l'animation
 *   data-text-stagger-from  ordre du décalage : start | center | end | edges | random
 *   data-text-from       effet de départ en plus de l'animation, en JSON
 *                        (ex. {"rotate": 4, "blur": 6}, voir motion-effects.js)
 *   data-text-masked     true | false : texte découpé dans des masques ou non
 *                        (sinon selon l'animation)
 *   data-text-mask       débord des masques au-delà de chaque morceau, en em :
 *                        "haut droite bas gauche" (sinon TEXT_MASK)
 *
 * Chaque élément découpé est conservé dans un registre : l'animation de sortie
 * réutilise le même découpage que l'entrée.
 */
import gsap from 'gsap';
import { SplitText } from 'gsap/SplitText';
import { effectVars, neutralVars, resolveEase } from './motion-effects.js';

gsap.registerPlugin(SplitText);

/**
 * Événement émis (et propagé) par un élément à chaque découpage : premier
 * découpage, redécoupage au redimensionnement.
 */
export const TEXT_SPLIT_EVENT = 'text:split';

/**
 * Animations disponibles.
 * - hidden / visible : état initial et état final de chaque morceau de texte
 * - exit             : état de sortie (transition de page)
 * - mask             : chaque morceau est placé dans un cadre qui le rogne
 * - ease, duration, stagger : valeurs par défaut (surchargées par les attributs)
 *
 * Pour ajouter une animation : une entrée ici, elle apparaît aussi dans
 * l'outil de réglage (debug/animation-debugger.js, `#debug` dans l'adresse).
 */
const ANIMATIONS = {
    // Le texte monte de derrière un masque : il n'est jamais semi-transparent,
    // il apparaît net, morceau après morceau. La course dépasse 100 % pour
    // sortir aussi de la marge du masque (voir `.split-*-mask` dans global.css).
    reveal: {
        mask: true,
        hidden: { yPercent: 140 },
        visible: { yPercent: 0 },
        exit: { yPercent: -140 },
        ease: 'expo.out',
        exitEase: 'power3.in',
        duration: 1.1,
        stagger: 0.08,
    },
    // Inverse de "reveal" (titre d'À propos, maquette V2) : le texte descend
    // dans son masque, et en sort par le bas.
    drop: {
        mask: true,
        hidden: { yPercent: -140 },
        visible: { yPercent: 0 },
        exit: { yPercent: 140 },
        ease: 'expo.out',
        exitEase: 'power3.in',
        duration: 1.2,
        stagger: 0.11,
    },
    // Fondu avec une petite montée (présentation d'À propos, maquette V2)
    rise: {
        hidden: { opacity: 0, y: 20 },
        visible: { opacity: 1, y: 0 },
        exit: { opacity: 0, y: -10 },
        ease: 'expo.out',
        exitEase: 'power2.in',
        duration: 1.1,
        stagger: 0.06,
    },
    fade: {
        hidden: { opacity: 0 },
        visible: { opacity: 1 },
        exit: { opacity: 0 },
    },
    slideUp: {
        hidden: { opacity: 0, y: 50 },
        visible: { opacity: 1, y: 0 },
        exit: { opacity: 0, y: -30 },
    },
    slideDown: {
        hidden: { opacity: 0, y: -50 },
        visible: { opacity: 1, y: 0 },
        exit: { opacity: 0, y: 30 },
    },
    scale: {
        hidden: { opacity: 0, scale: 0 },
        visible: { opacity: 1, scale: 1 },
        exit: { opacity: 0, scale: 0.8 },
    },
};

const DEFAULTS = { ease: 'power2.out', exitEase: 'power2.in', duration: 0.6, stagger: 0.02 };

/**
 * Débord des masques (em) au-delà de chaque morceau de texte : avec
 * l'interligne serré des titres, accents et jambages seraient coupés.
 * Surchargé par `data-text-mask` sur un élément.
 */
export const TEXT_MASK = { top: 0.1, right: 0.1, bottom: 0.1, left: 0.1 };

/** Animations et valeurs par défaut, lues à chaque découpage : l'outil de réglage les modifie en direct. */
export const TEXT_ANIMATIONS = ANIMATIONS;
export const TEXT_ANIMATION_DEFAULTS = DEFAULTS;

/** Nombre lu dans un attribut (0 compris), sinon `fallback`. */
const num = (value, fallback) => {
    const n = parseFloat(value);
    return Number.isFinite(n) ? n : fallback;
};

/** Débord des masques d'un élément : { top, right, bottom, left } en em. */
export function textMaskOf(element) {
    const values = (element.dataset.textMask || '').split(/[\s,]+/).filter(Boolean).map(Number).filter(Number.isFinite);
    if (!values.length) return { ...TEXT_MASK };
    // Comme en CSS : 1, 2, 3 ou 4 valeurs
    const [top, right = top, bottom = top, left = right] = values;
    return { top, right, bottom, left };
}

/** Effet de départ propre à un élément (data-text-from), ou {}. */
export function textEffectOf(element) {
    try {
        const effect = JSON.parse(element.dataset.textFrom || '{}');
        return effect && typeof effect === 'object' ? effect : {};
    } catch {
        return {};
    }
}

const SPLIT_TYPES = { char: 'chars', word: 'words', line: 'lines', chars: 'chars', words: 'words', lines: 'lines' };

const prefersReducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** element → { split, targets, name, preset, ease, stagger, duration, delay, tween, observer, revealed, revealStart } */
const registry = new Map();

// Inits en attente (polices, stabilisation du layout), par conteneur. Un nouvel
// init, une sortie ou un nettoyage du même conteneur annule celui en attente ;
// les autres conteneurs ne sont pas concernés (pendant une transition Barba,
// l'ancienne page est nettoyée alors que la nouvelle attend encore son init).
const pending = new Map(); // conteneur → jeton

/**
 * Initialise les animations de texte.
 * @param {ParentNode} [root=document] - Limite la recherche à ce conteneur
 * @param {{ delay?: number }} [options] - Délai avant les animations `load`
 */
export const initTextAnimations = async (root = document, { delay = 0 } = {}) => {
    const scope = root || document;
    const token = {};
    pending.set(scope, token);

    // Le découpage en lignes dépend des polices et d'un layout stable
    await waitForFonts();
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

    if (pending.get(scope) !== token) return; // annulé ou remplacé entre-temps
    pending.delete(scope);
    if (scope !== document && !scope.isConnected) return; // la page a déjà été quittée

    pruneDetached();

    scope.querySelectorAll('[data-text-split]').forEach((element) => {
        if (registry.has(element)) return;
        const entry = setupElement(element);
        if (!entry) return;

        if ((element.dataset.textTrigger || 'scroll') === 'load') {
            reveal(entry, delay + entry.delay);
        } else {
            observe(element, entry);
        }
    });
};

/**
 * Découpe un élément et l'enregistre, ses morceaux dans leur état initial.
 * @returns l'entrée du registre, ou null si le découpage a échoué
 */
function setupElement(element) {
    const splitType = SPLIT_TYPES[element.dataset.textSplit || 'chars'];
    if (!splitType) {
        console.warn('Invalid split type:', element.dataset.textSplit, 'for element:', element);
        return null;
    }

    // Mouvement réduit demandé par l'utilisateur : un simple fondu
    const asked = prefersReducedMotion() ? 'fade' : element.dataset.textAnimation;
    const name = ANIMATIONS[asked] ? asked : 'fade';
    const preset = { ...DEFAULTS, ...ANIMATIONS[name] };

    // Départ : celui de l'animation, plus l'effet propre à l'élément
    const from = { ...preset.hidden, ...textEffectOf(element) };
    const masked = element.dataset.textMasked ? element.dataset.textMasked === 'true' : !!preset.mask;

    const entry = {
        split: null,
        targets: [],
        name,
        preset,
        // Objets neufs à chaque appel : GSAP ajoute ses clés aux objets qu'on lui passe
        hidden: () => effectVars(from),
        visible: () => ({ ...preset.visible, ...neutralVars(from) }),
        ease: resolveEase(element.dataset.textEase, resolveEase(preset.ease, DEFAULTS.ease)),
        stagger: num(element.dataset.textStagger, preset.stagger),
        staggerFrom: element.dataset.textStaggerFrom || null,
        duration: num(element.dataset.textDuration, preset.duration),
        delay: num(element.dataset.textDelay, 0),
        masked,
        tween: null,
        observer: null,
        revealed: false,
    };

    entry.split = SplitText.create(element, {
        type: splitType,
        mask: masked ? splitType : undefined,
        linesClass: 'split-line',
        wordsClass: 'split-word',
        charsClass: 'split-char',
        // Les lignes sont redécoupées quand la largeur change (resize)
        autoSplit: splitType === 'lines',
        onSplit: (self) => {
            entry.targets = self[splitType] || [];
            applyMasks(element, self.masks);
            // Tant que le texte n'a pas été révélé, il reste dans son état initial
            if (!entry.revealed) gsap.set(entry.targets, entry.hidden());
            // Redécoupé pendant son apparition (police chargée tard, largeur
            // qui change) : les nouveaux morceaux reprennent là où en était
            // l'animation, au lieu d'apparaître d'un coup
            else resumeReveal(entry);
            // Les mises en page qui dépendent des lignes (photo d'À propos) se recalent
            element.dispatchEvent(new CustomEvent(TEXT_SPLIT_EVENT, { bubbles: true }));
        },
    });

    if (!entry.targets.length) {
        console.warn('SplitText failed - no elements found for type:', splitType, element);
        entry.split.revert();
        return null;
    }

    registry.set(element, entry);

    // Les cibles sont masquées : l'élément lui-même peut devenir visible
    element.classList.add('split-ready');
    return entry;
}

/** Décalage GSAP : un nombre, ou { each, from } si l'ordre est choisi. */
const staggerOf = (entry) => (entry.staggerFrom ? { each: entry.stagger, from: entry.staggerFrom } : entry.stagger);

/** Zone de rognage des masques : débord de TEXT_MASK, ou de data-text-mask. */
function applyMasks(element, masks) {
    if (!masks?.length) return;
    const { top, right, bottom, left } = textMaskOf(element);
    const inset = `inset(${-top}em ${-right}em ${-bottom}em ${-left}em)`;
    masks.forEach((mask) => {
        mask.style.clipPath = inset;
    });
}

/**
 * Anime la sortie des textes déjà découpés d'un conteneur.
 * @returns {gsap.core.Timeline} timeline (thenable) de la sortie
 */
export function animateTextOut(container, { duration = 0.4, stagger = 0.02 } = {}) {
    const tl = gsap.timeline();

    // Un texte pas encore découpé est encore masqué : il doit le rester
    pending.delete(container);

    registry.forEach((entry, element) => {
        if (!container.contains(element) || !entry.targets.length) return;

        entry.observer?.disconnect();
        entry.tween?.kill();
        entry.revealed = true; // un redécoupage tardif ne doit plus rien remettre à zéro
        entry.revealStart = undefined; // ni relancer l'apparition

        tl.to(
            entry.targets,
            {
                ...entry.preset.exit,
                duration,
                ease: entry.preset.exitEase,
                overwrite: true,
                // Le décalage total est borné : une longue ligne de caractères
                // ne doit pas rallonger la transition de page
                stagger: { amount: Math.min(0.2, stagger * entry.targets.length) },
            },
            0
        );
    });

    return tl;
}

/**
 * Nettoie les animations de texte.
 * @param {ParentNode} [root] - Si fourni, ne nettoie que ce conteneur
 */
export function cleanupTextAnimations(root) {
    // Annule l'init encore en attente (de ce conteneur, ou de tous)
    if (root) pending.delete(root);
    else pending.clear();

    registry.forEach((entry, element) => {
        if (root && !root.contains(element)) return;
        dispose(entry);
        entry.split?.revert();
        element.classList.remove('split-ready');
        registry.delete(element);
    });
}

/** Oublie les éléments qui ont quitté le DOM (ancien conteneur Barba). */
function pruneDetached() {
    registry.forEach((entry, element) => {
        if (element.isConnected) return;
        dispose(entry);
        entry.split?.kill?.();
        registry.delete(element);
    });
}

function dispose(entry) {
    entry.observer?.disconnect();
    entry.tween?.kill();
    gsap.killTweensOf(entry.targets);
}

/**
 * Attend le chargement des polices (avec un timeout de secours)
 */
async function waitForFonts() {
    if (!('fonts' in document)) return;
    try {
        const timeout = new Promise((resolve) => setTimeout(resolve, 2000));
        await Promise.race([document.fonts.ready, timeout]);
    } catch (error) {
        console.warn('Font loading check failed:', error);
    }
}

function reveal(entry, delay = 0) {
    entry.revealed = true;
    // Début de l'apparition, sur l'horloge de GSAP (voir resumeReveal)
    entry.revealStart = gsap.ticker.time + delay;
    entry.tween = gsap.to(entry.targets, {
        ...entry.visible(),
        duration: entry.duration,
        stagger: staggerOf(entry),
        delay,
        ease: entry.ease,
        overwrite: true,
    });
}

/** Reprend l'apparition en cours sur les morceaux d'un nouveau découpage. */
function resumeReveal(entry) {
    if (entry.revealStart === undefined) return; // sortie de page
    const elapsed = gsap.ticker.time - entry.revealStart;
    const total = entry.duration + entry.stagger * Math.max(0, entry.targets.length - 1);
    if (elapsed >= total) {
        entry.revealStart = undefined; // terminée : les morceaux restent visibles
        return;
    }
    entry.tween?.kill();
    gsap.set(entry.targets, entry.hidden());
    entry.tween = gsap.to(entry.targets, {
        ...entry.visible(),
        duration: entry.duration,
        stagger: staggerOf(entry),
        delay: Math.max(0, -elapsed),
        ease: entry.ease,
        overwrite: true,
    });
    if (elapsed > 0) entry.tween.totalTime(elapsed);
}

function observe(element, entry) {
    entry.observer = new IntersectionObserver(
        (entries) => {
            if (!entries.some((e) => e.isIntersecting)) return;
            entry.observer.disconnect();
            entry.observer = null;
            reveal(entry, entry.delay);
        },
        {
            threshold: 0.2, // déclenche à 20 % de visibilité
            rootMargin: '0px 0px -10% 0px',
        }
    );
    entry.observer.observe(element);
}

/* ==========================================
   Outil de réglage (debug/animation-debugger.js)
   ========================================== */

/**
 * État d'un texte animé.
 * - pending : pas encore découpé (init en attente, ou hors du registre)
 * - waiting : découpé, attend d'entrer dans l'écran
 * - playing / paused : apparition en cours, ou figée par l'outil
 * - done    : apparu
 */
export function getTextAnimationState(element) {
    const entry = registry.get(element);
    if (!entry) return { state: 'pending', progress: 0 };
    const tween = entry.tween;
    if (entry.observer) return { state: 'waiting', progress: 0, entry };
    if (tween && tween.paused()) return { state: 'paused', progress: tween.progress(), entry };
    if (tween && tween.isActive()) return { state: 'playing', progress: tween.progress(), entry };
    if (tween && tween.progress() === 0 && entry.revealed) return { state: 'playing', progress: 0, entry }; // délai en cours
    return { state: entry.revealed ? 'done' : 'waiting', progress: entry.revealed ? 1 : 0, entry };
}

/**
 * Rejoue un texte depuis le début, avec ses attributs actuels (data-text-*)
 * et les animations telles qu'elles sont maintenant (`TEXT_ANIMATIONS`).
 * L'apparition part tout de suite, quel que soit son déclencheur.
 * @returns {boolean} false si le découpage a échoué
 */
export function replayTextAnimation(element, { delay = 0 } = {}) {
    const old = registry.get(element);
    if (old) {
        dispose(old);
        old.split?.revert();
        registry.delete(element);
    }
    const entry = setupElement(element);
    if (!entry) return false;
    reveal(entry, delay);
    return true;
}

/** Fige l'apparition d'un texte à `progress` (0 → 1). */
export function seekTextAnimation(element, progress) {
    let entry = registry.get(element);
    if (!entry?.tween) {
        if (!replayTextAnimation(element)) return;
        entry = registry.get(element);
    }
    entry.observer?.disconnect();
    entry.observer = null;
    entry.revealStart = undefined; // un redécoupage ne doit pas la relancer
    entry.tween.pause();
    entry.tween.progress(progress);
}

/** Reprend une apparition figée par `seekTextAnimation`. */
export function resumeTextAnimation(element) {
    const tween = registry.get(element)?.tween;
    if (!tween) return;
    if (tween.progress() >= 1) tween.restart();
    else tween.resume();
}

/** Réapplique le débord des masques d'un texte (TEXT_MASK ou data-text-mask modifié). */
export function refreshTextMasks(element) {
    applyMasks(element, registry.get(element)?.split?.masks);
}
