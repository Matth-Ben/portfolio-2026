/**
 * Langue du site : anglais uniquement, servi à la racine (/, /about, /<projet>).
 * Les contenus (src/data, édités dans Keystatic) sont rédigés en anglais. Les
 * anciennes adresses /en/... redirigent vers la racine (vercel.json).
 */
import { ui } from './ui.js';

/** Langue du site (attribut lang, données structurées). */
export const LANG = 'en';

/** Textes d'interface du site. */
export function useTranslations() {
    return (key) => ui[key] ?? key;
}
