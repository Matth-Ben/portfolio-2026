/**
 * Multi-langue du site.
 *
 * - Le français est la langue par défaut, servie à la racine : /, /about, /<projet>
 * - L'anglais est servi sous /en : /en/, /en/about, /en/<projet>
 * - Au premier passage, la langue du navigateur choisit la version (voir le
 *   script en ligne de MainLayout) ; le sélecteur FR / EN mémorise ensuite le choix.
 *
 * Module utilisé à la fois par les pages Astro (au build) et par les scripts
 * du navigateur : aucune dépendance.
 */
import { ui } from './ui.js';

export const LOCALES = ['fr', 'en'];
export const DEFAULT_LOCALE = 'fr';

/** Clé localStorage du choix de langue. */
export const LANG_STORAGE_KEY = 'lang';

/** Langue d'un chemin d'URL. */
export function langFromPath(path = '/') {
    return /^\/en(\/|$)/.test(path) ? 'en' : DEFAULT_LOCALE;
}

/** Chemin sans préfixe de langue : "/en/about" → "/about", "/en" → "/". */
export function stripLocale(path = '/') {
    return path.replace(/^\/en(?=\/|$)/, '') || '/';
}

/** Chemin dans la langue voulue : localizePath('/about', 'en') → "/en/about". */
export function localizePath(path, lang) {
    const base = stripLocale(path);
    if (lang === DEFAULT_LOCALE) return base;
    return base === '/' ? `/${lang}/` : `/${lang}${base}`;
}

/** Textes d'interface d'une langue (repli sur le français). */
export function useTranslations(lang) {
    const dict = ui[lang] || ui[DEFAULT_LOCALE];
    return (key) => dict[key] ?? ui[DEFAULT_LOCALE][key] ?? key;
}

/**
 * Fusion profonde d'une traduction sur le contenu de référence (français).
 * Les objets sont fusionnés clé par clé, les tableaux élément par élément :
 * une traduction ne contient que les textes, dans le même ordre. Un texte
 * vide ou absent garde la version française.
 */
export function mergeTranslation(base, override) {
    // Champ laissé vide dans une traduction : on garde le français
    if (override === undefined || override === null || override === '') return base;
    if (Array.isArray(base) && Array.isArray(override)) {
        return base.map((item, index) => mergeTranslation(item, override[index]));
    }
    if (isObject(base) && isObject(override)) {
        const result = { ...base };
        Object.keys(override).forEach((key) => {
            result[key] = mergeTranslation(base[key], override[key]);
        });
        return result;
    }
    return override;
}

function isObject(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}
