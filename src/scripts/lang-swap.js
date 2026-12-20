/**
 * Changement de langue sans rechargement.
 *
 * Les deux langues d'une page ont exactement le même balisage, seuls les
 * textes et les liens changent. Au clic sur FR / EN, on récupère la page dans
 * l'autre langue et on parcourt les deux arbres en parallèle :
 *  - un texte différent est remplacé sur place (fondu rapide) ;
 *  - un texte découpé par text-animations.js sort et re-rentre, découpé à nouveau ;
 *  - les attributs traduisibles (liens, alt, aria-label…) sont recopiés.
 * Rien d'autre ne bouge : slide courant, mode carrousel, scroll, animations.
 *
 * Si les deux arbres ne se correspondent pas (page modifiée par un script,
 * réponse inattendue), on retombe sur un rechargement classique.
 */
import barba from '@barba/core';
import { LANG_STORAGE_KEY, localizePath } from '../i18n/index.js';
import { currentLang, updateLangSwitch } from './i18n.js';
import { isSplitElement, swapSplitText } from './text-animations.js';
import { getHomeSlider } from './home-slider.js';
import { readSliderState } from './slider-state.js';

/** Attributs qui peuvent dépendre de la langue. */
const ATTRIBUTES = [
    'href',
    'alt',
    'title',
    'aria-label',
    'aria-current',
    'lang',
    'placeholder',
    'content',
    'data-label-open',
    'data-label-close',
];

class StructureMismatch extends Error {
    constructor(message, node) {
        super(message);
        this.node = node;
    }
}

let switching = false;

/** Écoute les clics sur les liens FR / EN (fixe, ou dans la nav d'une page projet). */
export function initLangSwap() {
    document.addEventListener('click', (event) => {
        const link = event.target.closest?.('a[data-lang]');
        if (!link || event.defaultPrevented) return;
        // Nouvel onglet, etc. : comportement normal du lien
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

        const lang = link.dataset.lang;
        try {
            localStorage.setItem(LANG_STORAGE_KEY, lang);
        } catch {
            /* stockage indisponible : le changement fonctionne quand même */
        }

        event.preventDefault();
        if (lang === currentLang() || switching) return;
        // Une transition de page est en cours : on attend qu'elle se termine
        if (barba.transitions?.isRunning) return;

        switchLanguage(lang).catch((error) => {
            if (!(error instanceof StructureMismatch)) console.error('[lang] Changement sur place impossible :', error);
            else if (import.meta.env.DEV) console.warn('[lang] Balisage différent, rechargement :', error.message, error.node);
            window.location.assign(link.href);
        });
    });
}

/**
 * Passe la page affichée dans la langue `lang`.
 * @returns {Promise<void>}
 */
export async function switchLanguage(lang) {
    switching = true;
    try {
        const target = localizePath(window.location.pathname, lang);
        const response = await fetch(target, { headers: { 'x-barba': 'yes' } });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const doc = new DOMParser().parseFromString(await response.text(), 'text/html');

        const container = document.querySelector('[data-barba="container"]');
        const incoming = doc.querySelector('[data-barba="container"]');
        if (!container || !incoming || container.dataset.barbaNamespace !== incoming.dataset.barbaNamespace) {
            throw new StructureMismatch('namespace');
        }

        prepareIncoming(incoming, container, lang);

        // Tout est comparé avant de toucher à la page : en cas d'écart, rien
        // n'a été modifié et le rechargement prend le relais proprement
        const changes = { attributes: [], texts: new Map(), splits: [] };
        compare(container, incoming, changes);
        const fixedSwitch = document.querySelector('.lang-switch');
        const incomingSwitch = doc.querySelector('.lang-switch');
        if (fixedSwitch && incomingSwitch) compare(fixedSwitch, incomingSwitch, changes);

        // Page : langue, titre, URL (l'entrée d'historique est remplacée)
        document.documentElement.lang = lang;
        document.title = doc.title;
        barba.history.add(target + window.location.search + window.location.hash, 'barba', 'replace');
        barba.history.update({ ns: container.dataset.barbaNamespace });

        changes.attributes.forEach((apply) => apply());
        updateLangSwitch();
        getHomeSlider()?.refreshLang();

        await Promise.all([
            ...[...changes.texts].map(([element, updates]) => fadeSwap(element, updates)),
            ...changes.splits.map(([element, html]) => swapSplitText(element, html)),
        ]);
    } finally {
        switching = false;
    }
}

/**
 * Ce que les scripts ont changé sur la page affichée (slide courant, mode du
 * carrousel, lien "Back"…) est reporté sur la page reçue : seuls les écarts de
 * langue restent à appliquer.
 */
function prepareIncoming(incoming, container, lang) {
    const slider = getHomeSlider();
    const label = incoming.querySelector('.all-projects-label');
    const button = label?.closest('[data-label-close]');
    if (slider?.mode === 'carousel' && label && button) label.textContent = button.dataset.labelClose;
    // « Tous les projets » : le grand titre affiche le nom du projet, qui ne se traduit pas
    const heading = container.querySelector('.mainHome h1');
    const incomingHeading = incoming.querySelector('.mainHome h1');
    if (slider?.mode === 'carousel' && heading && incomingHeading) incomingHeading.innerHTML = heading.innerHTML;

    // Pages About / Contact : "Back" ramène au projet d'origine, s'il y en a un
    const state = readSliderState();
    const backLink = incoming.querySelector('.transition-section .transition-link');
    if (backLink && container.querySelector('.transition-section')) {
        backLink.setAttribute('href', localizePath(state.projectUrl || '/', lang));
    }
}

/**
 * Nœuds comparés : éléments et textes (les commentaires sont ignorés, comme le
 * canvas WebGL que les fonds d'image ajoutent à la page affichée).
 */
const childrenOf = (node) =>
    [...node.childNodes].filter(
        (child) =>
            child.nodeType === Node.TEXT_NODE ||
            (child.nodeType === Node.ELEMENT_NODE && !child.classList.contains('gl-stage'))
    );

const normalize = (text) => text.replace(/\s+/g, ' ').trim();

/** Parcourt les deux arbres en parallèle et note les différences. */
function compare(current, incoming, changes) {
    if (current.tagName !== incoming.tagName) throw new StructureMismatch(`balise ${current.tagName} ≠ ${incoming.tagName}`, current);
    if (current.hasAttribute('data-lang-keep')) return;

    // Texte découpé : son contenu (et son aria-label) appartient à SplitText,
    // on le remplace en bloc
    if (isSplitElement(current)) {
        if (normalize(current.textContent) !== normalize(incoming.textContent)) {
            changes.splits.push([current, incoming.innerHTML]);
        }
        return;
    }

    compareAttributes(current, incoming, changes);

    const a = childrenOf(current);
    const b = childrenOf(incoming);
    if (a.length !== b.length) throw new StructureMismatch(`${a.length} enfants ≠ ${b.length}`, current);

    a.forEach((child, index) => {
        const other = b[index];
        if (child.nodeType !== other.nodeType) throw new StructureMismatch('type de nœud', child);

        if (child.nodeType === Node.TEXT_NODE) {
            if (child.data !== other.data) {
                const updates = changes.texts.get(current) || [];
                updates.push([child, other.data]);
                changes.texts.set(current, updates);
            }
            return;
        }
        compare(child, other, changes);
    });
}

function compareAttributes(current, incoming, changes) {
    ATTRIBUTES.forEach((name) => {
        const value = incoming.getAttribute(name);
        if (value === current.getAttribute(name)) return;
        changes.attributes.push(() =>
            value === null ? current.removeAttribute(name) : current.setAttribute(name, value)
        );
    });
}

/**
 * Remplace des textes d'un élément avec un fondu rapide. L'opacité est animée
 * par l'API Web Animations : elle se superpose sans les modifier aux styles
 * posés par GSAP (un lien encore masqué le reste).
 */
function fadeSwap(element, updates) {
    const apply = () => updates.forEach(([node, text]) => (node.data = text));
    const opacity = getComputedStyle(element).opacity;
    if (!element.animate || opacity === '0' || !element.getClientRects().length) {
        apply();
        return Promise.resolve();
    }

    const out = element.animate([{ opacity }, { opacity: 0 }], { duration: 180, easing: 'ease-in', fill: 'forwards' });
    return out.finished.then(() => {
        apply();
        const back = element.animate([{ opacity: 0 }, { opacity }], { duration: 280, easing: 'ease-out' });
        out.cancel();
        return back.finished;
    });
}
