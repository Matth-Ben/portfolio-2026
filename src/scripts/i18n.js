/**
 * Multi-langue côté navigateur : chemins dans la langue de la page et
 * sélecteur FR / EN (hors du conteneur Barba).
 */
import { localizePath } from '../i18n/index.js';

/** Langue de la page affichée (attribut lang de <html>). */
export function currentLang() {
    return document.documentElement.lang || 'fr';
}

/** Chemin dans la langue de la page : url('/about') → "/en/about" en anglais. */
export function url(path) {
    return localizePath(path, currentLang());
}

/**
 * Met les sélecteurs FR / EN à jour pour la page courante : lien vers cette
 * page dans chaque langue, langue active (après chaque navigation Barba ou
 * changement de langue).
 */
export function updateLangSwitch() {
    const lang = currentLang();
    document.querySelectorAll('.lang-switch [data-lang], .lang-inline [data-lang]').forEach((link) => {
        link.setAttribute('href', localizePath(location.pathname, link.dataset.lang));
        if (link.dataset.lang === lang) link.setAttribute('aria-current', 'true');
        else link.removeAttribute('aria-current');
    });
}
