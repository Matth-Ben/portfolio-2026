/**
 * État partagé du slider de la home (persisté en sessionStorage).
 *
 * Forme : { index, mode: 'slider' | 'carousel', image, projectUrl? }
 * - index / mode : restaurés par HomeSlider et utilisés par le loader
 * - image        : image affichée dans la sidebar des pages About / Contact
 * - projectUrl   : page projet d'origine quand on arrive sur About / Contact
 *                  depuis un projet (le lien "Back" y retourne)
 */
const KEY = 'homeSliderState';

export function readSliderState() {
    try {
        return JSON.parse(sessionStorage.getItem(KEY)) || {};
    } catch {
        return {};
    }
}

/** Fusionne `patch` dans l'état existant (une clé à `undefined` est supprimée). */
export function writeSliderState(patch) {
    const next = { ...readSliderState(), ...patch };
    Object.keys(next).forEach((key) => next[key] === undefined && delete next[key]);
    try {
        sessionStorage.setItem(KEY, JSON.stringify(next));
    } catch {
        /* sessionStorage indisponible (navigation privée stricte) : on ignore */
    }
    return next;
}
