import gsap from 'gsap';
import { SplitText } from 'gsap/SplitText';
import { effectVars, neutralVars, resolveEase } from './motion-effects.js';

gsap.registerPlugin(SplitText);

/**
 * Grand titre de la home (prototype V4) : il ne s'efface jamais en fondu,
 * chaque ligne glisse dans son propre masque.
 *
 * Les lettres de Cinderblock débordent de l'interligne serré (corps 96,
 * interligne 72), surtout vers le bas (~0.12em) : chaque masque est agrandi
 * (LINE_MASK) pour ne jamais couper une lettre pendant l'animation, et la
 * course des lignes est la hauteur du masque agrandi, pour qu'elles en sortent
 * entièrement.
 *
 * Utilisé par le slider (titre ⇄ nom du projet en mode « Tous les projets »)
 * et par la chorégraphie de la home (home-ui.js : intro, départ vers un
 * projet, retour).
 */
export const HEADING = {
    // Changement de texte : sortie vers le haut, entrée par le bas (power2.inOut)
    swap: { duration: 0.6, stagger: 0.08, ease: 'power2.inOut' },
    // Départ (vers une page projet) : les lignes descendent dans leurs masques,
    // la dernière d'abord : une ligne qui descend ne passe jamais sur les
    // lettres encore visibles de la suivante (le masque déborde vers le bas)
    out: { duration: 0.7, stagger: { each: 0.12, from: 'end' }, ease: 'power2.inOut' },
    // Arrivée (intro, retour d'un projet) : elles remontent, fin très douce
    in: { duration: 1.3, stagger: 0.12, ease: 'expo.out' },
    // Effet de départ des lignes, en plus du glissement (motion-effects.js) :
    // vide par défaut, réglable avec l'outil `#debug`
    effect: {},
};

/**
 * Marges des masques de lignes (em), au-delà de la boîte de la ligne : les
 * lettres doivent tenir entières dedans, sinon elles sont coupées pendant
 * l'animation puis réapparaissent d'un coup à la fin. Mesuré sur Cinderblock
 * (interligne 0.75 à 0.8) : le pied des lettres dépasse d'environ 0.1em, la
 * queue du Q et du J de 0.2em ; les accents restent dans la ligne.
 *
 * Rien vers le haut : le masque y empiéterait sur le pied des lettres de la
 * ligne du dessus, et une ligne qui entre par le haut (ou sort par le haut)
 * apparaîtrait un instant par-dessus elle.
 */
export const LINE_MASK = {
    top: 0,
    bottom: 0.25,
    side: 0.2,
    travel: 0.1, // em : la ligne sort franchement du masque
};

/** Découpe un titre en lignes, chacune dans un masque agrandi (LINE_MASK). */
export function splitMaskedLines(el, linesClass) {
    const split = SplitText.create(el, { type: 'lines', mask: 'lines', linesClass });
    applyLineMasks(split.masks);
    return split;
}

/** Zone de rognage des masques de lignes (LINE_MASK). */
export function applyLineMasks(masks) {
    const { top, bottom, side } = LINE_MASK;
    masks?.forEach((mask) => {
        mask.style.overflow = 'visible';
        mask.style.clipPath = `inset(${-top}em ${-side}em ${-bottom}em ${-side}em)`;
    });
}

/** Course d'une ligne pour sortir entièrement de son masque agrandi. */
export function lineTravel(line) {
    return line.offsetHeight + (LINE_MASK.top + LINE_MASK.bottom + LINE_MASK.travel) * parseFloat(getComputedStyle(line).fontSize);
}

/** Départ d'une ligne : décalée de `y` (px), plus l'effet de HEADING (son y s'ajoute). */
function fromVars(effect, y) {
    const { y: dy = 0, ...rest } = effect || {};
    return { ...effectVars(rest), y: (i, line) => y(line) + dy };
}

/** Arrivée : à sa place, l'effet neutralisé. */
function toVars(effect) {
    const { y, ...rest } = effect || {};
    return { ...neutralVars(rest), y: 0 };
}

/** Réglages d'un mouvement (in, out, swap) avec sa courbe résolue. */
const motion = (vars) => ({ ...vars, ease: resolveEase(vars.ease, 'power2.inOut') });

const state = new WeakMap(); // élément → { split, tween }
const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** Course d'une ligne pour sortir de son masque : vers le bas (+) ou le haut (-). */
const below = (line) => lineTravel(line);
const above = (line) => -lineTravel(line);

function entry(el) {
    let current = state.get(el);
    if (!current) {
        current = { split: null, tween: null };
        state.set(el, current);
    }
    return current;
}

function kill(el) {
    const current = entry(el);
    current.tween?.kill();
    current.tween = null;
    return current;
}

/** Découpe le titre en lignes masquées (redécoupe si déjà découpé). */
function split(el) {
    const current = kill(el);
    current.split?.revert();
    current.split = splitMaskedLines(el, 'heading-line');
    return current.split.lines;
}

/** Rend au titre son contenu d'origine (il se recoupe seul au redimensionnement). */
function revert(el) {
    const current = kill(el);
    current.split?.revert();
    current.split = null;
}

const lines = (el) => state.get(el)?.split?.lines || null;

/** Lignes cachées sous leurs masques (avant headingIn). */
export function headingHide(el) {
    if (!el) return;
    if (reduced()) {
        revert(el);
        gsap.set(el, { opacity: 0 });
        return;
    }
    gsap.set(el, { opacity: 1 });
    const targets = split(el);
    gsap.set(targets, fromVars(HEADING.effect, below));
}

/** Les lignes remontent dans leurs masques. @returns {gsap.core.Tween|null} */
export function headingIn(el, { delay = 0, ...vars } = {}) {
    if (!el) return null;
    if (reduced()) return gsap.to(el, { opacity: 1, duration: 0.4, delay });
    const current = kill(el);
    let targets = lines(el);
    if (!targets) {
        targets = split(el);
        gsap.set(targets, fromVars(HEADING.effect, below));
    }
    gsap.set(el, { opacity: 1 });
    current.tween = gsap.to(targets, { ...toVars(HEADING.effect), ...motion(HEADING.in), ...vars, delay, onComplete: () => revert(el) });
    return current.tween;
}

/** Les lignes descendent dans leurs masques (le titre reste découpé, caché). */
export function headingOut(el, vars = {}) {
    if (!el) return null;
    if (reduced()) return gsap.to(el, { opacity: 0, duration: 0.3 });
    const current = kill(el);
    const targets = lines(el) || split(el);
    // Les lignes ne se recoupent plus : vers About / Contact, la section de la
    // home rétrécit en bande pendant la sortie ; une ligne qui passerait sur
    // plusieurs rangs grandirait avec son masque et en ressortirait en partie
    gsap.set(targets, { whiteSpace: 'nowrap' });
    current.tween = gsap.to(targets, { ...fromVars(HEADING.effect, below), ...motion(HEADING.out), ...vars });
    return current.tween;
}

/**
 * Remplace le titre : les lignes sortent vers le haut en cascade, puis les
 * nouvelles entrent par le bas. @returns {Promise<void>}
 */
export function headingSwap(el, html, { animate = true } = {}) {
    if (!el) return Promise.resolve();
    if (!animate || reduced()) {
        revert(el);
        el.innerHTML = html;
        return Promise.resolve();
    }
    const current = kill(el);
    const outgoing = lines(el) || split(el);
    return new Promise((resolve) => {
        current.tween = gsap.to(outgoing, {
            ...fromVars(HEADING.effect, above),
            ...motion(HEADING.swap),
            onComplete: () => {
                revert(el);
                el.innerHTML = html;
                const incoming = split(el);
                gsap.set(incoming, fromVars(HEADING.effect, below));
                entry(el).tween = gsap.to(incoming, {
                    ...toVars(HEADING.effect),
                    ...motion(HEADING.swap),
                    onComplete: () => {
                        revert(el);
                        resolve();
                    },
                });
            },
        });
    });
}

/** Arrête toute animation du titre et lui rend son contenu. */
export function headingReset(el) {
    if (!el) return;
    revert(el);
    gsap.set(el, { clearProps: 'opacity' });
}
