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
 *
 * Chaque élément découpé est conservé dans un registre : l'animation de sortie
 * réutilise le même découpage que l'entrée.
 */
import gsap from 'gsap';
import { SplitText } from 'gsap/SplitText';

gsap.registerPlugin(SplitText);

/**
 * Événement émis (et propagé) par un élément à chaque découpage : premier
 * découpage, redécoupage au redimensionnement, nouveau texte (langue).
 */
export const TEXT_SPLIT_EVENT = 'text:split';

/**
 * Animations disponibles.
 * - hidden / visible : état initial et état final de chaque morceau de texte
 * - exit             : état de sortie (transition de page)
 * - mask             : chaque morceau est placé dans un cadre qui le rogne
 * - ease, duration, stagger : valeurs par défaut (surchargées par les attributs)
 *
 * Pour ajouter une animation : une entrée ici, et une option dans le
 * débogueur (text-animation-debugger.js).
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

const SPLIT_TYPES = { char: 'chars', word: 'words', line: 'lines', chars: 'chars', words: 'words', lines: 'lines' };

const prefersReducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** element → { split, targets, preset, stagger, duration, delay, tween, observer, revealed, revealStart } */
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
    const name = prefersReducedMotion() ? 'fade' : element.dataset.textAnimation;
    const preset = { ...DEFAULTS, ...(ANIMATIONS[name] || ANIMATIONS.fade) };

    const entry = {
        split: null,
        targets: [],
        preset,
        stagger: parseFloat(element.dataset.textStagger) || preset.stagger,
        duration: parseFloat(element.dataset.textDuration) || preset.duration,
        delay: parseFloat(element.dataset.textDelay) || 0,
        tween: null,
        observer: null,
        revealed: false,
    };

    entry.split = SplitText.create(element, {
        type: splitType,
        mask: preset.mask ? splitType : undefined,
        linesClass: 'split-line',
        wordsClass: 'split-word',
        charsClass: 'split-char',
        // Les lignes sont redécoupées quand la largeur change (resize)
        autoSplit: splitType === 'lines',
        onSplit: (self) => {
            entry.targets = self[splitType] || [];
            // Tant que le texte n'a pas été révélé, il reste dans son état initial
            if (!entry.revealed) gsap.set(entry.targets, preset.hidden);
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

/** L'élément est-il découpé par ce module ? (son contenu ne doit pas être modifié directement) */
export function isSplitElement(element) {
    return registry.has(element);
}

/**
 * Remplace le texte d'un élément découpé (changement de langue) : les morceaux
 * actuels sortent, le nouveau texte est découpé à son tour et entre.
 * Un texte pas encore révélé (plus bas dans la page) est remplacé sans animation
 * et attend toujours son tour.
 * @param {HTMLElement} element
 * @param {string} html - nouveau contenu
 * @returns {Promise<void>} résolue une fois le nouveau texte en place
 */
export async function swapSplitText(element, html) {
    const entry = registry.get(element);
    if (!entry) {
        element.innerHTML = html;
        return;
    }

    const wasRevealed = entry.revealed;
    entry.revealStart = undefined;
    if (wasRevealed && entry.targets.length) {
        await gsap.to(entry.targets, {
            ...entry.preset.exit,
            duration: 0.35,
            ease: entry.preset.exitEase,
            overwrite: true,
            stagger: { amount: Math.min(0.15, 0.02 * entry.targets.length) },
        });
    }

    dispose(entry);
    entry.split?.revert();
    registry.delete(element);
    element.innerHTML = html;

    const next = setupElement(element);
    if (!next) return;

    if (wasRevealed) {
        next.revealed = true;
        next.tween = gsap.to(next.targets, {
            ...next.preset.visible,
            duration: Math.min(next.duration, 0.8),
            stagger: { amount: Math.min(0.3, next.stagger * next.targets.length) },
            ease: next.preset.ease,
            overwrite: true,
        });
    } else {
        observe(element, next);
    }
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
        ...entry.preset.visible,
        duration: entry.duration,
        stagger: entry.stagger,
        delay,
        ease: entry.preset.ease,
        overwrite: true,
    });
}

/** Reprend l'apparition en cours sur les morceaux d'un nouveau découpage. */
function resumeReveal(entry) {
    if (entry.revealStart === undefined) return; // sortie ou changement de langue
    const elapsed = gsap.ticker.time - entry.revealStart;
    const total = entry.duration + entry.stagger * Math.max(0, entry.targets.length - 1);
    if (elapsed >= total) {
        entry.revealStart = undefined; // terminée : les morceaux restent visibles
        return;
    }
    entry.tween?.kill();
    gsap.set(entry.targets, entry.preset.hidden);
    entry.tween = gsap.to(entry.targets, {
        ...entry.preset.visible,
        duration: entry.duration,
        stagger: entry.stagger,
        delay: Math.max(0, -elapsed),
        ease: entry.preset.ease,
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
