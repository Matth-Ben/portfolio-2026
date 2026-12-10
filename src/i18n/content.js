/**
 * Contenus éditoriaux par langue (au build uniquement : import.meta.glob).
 *
 * Projets :
 *   src/data/projects/<slug>.json     contenu de référence, en français
 *   src/data/projects/en/<slug>.json  traduction anglaise : uniquement les
 *                                     textes, fusionnés sur le français
 */
import { mergeTranslation, DEFAULT_LOCALE } from './index.js';

const baseFiles = import.meta.glob('../data/projects/*.json', { eager: true });
const translationFiles = import.meta.glob('../data/projects/*/*.json', { eager: true });

const fileName = (path) => path.split('/').pop().replace(/\.json$/, '');
const fileLang = (path) => path.split('/').slice(-2, -1)[0];

// L'identifiant d'un projet (son URL) est le nom de son fichier
const baseProjects = Object.entries(baseFiles).map(([path, file]) => ({
    ...file.default,
    slug: fileName(path),
}));

/** Tous les projets dans une langue. */
export function getProjects(lang = DEFAULT_LOCALE) {
    return baseProjects.map((project) => getProject(project.slug, lang));
}

/** Un projet dans une langue (repli sur le français pour les textes absents). */
export function getProject(slug, lang = DEFAULT_LOCALE) {
    const base = baseProjects.find((project) => project.slug === slug);
    if (!base || lang === DEFAULT_LOCALE) return base;
    const entry = Object.entries(translationFiles).find(
        ([path]) => fileLang(path) === lang && fileName(path) === slug,
    );
    if (!entry) return base;
    // "project" : champ technique de Keystatic (nom du fichier), sans effet ici
    const { project, blocks, ...translation } = entry[1].default;
    return {
        ...mergeTranslation(base, translation),
        blocks: mergeBlocks(base.blocks, blocks),
        slug: base.slug,
    };
}

/**
 * Blocs traduits position par position. Une traduction n'est appliquée que si
 * le bloc est du même type que le bloc français au même rang : un bloc ajouté
 * ou déplacé d'un seul côté ne mélange jamais deux contenus.
 */
function mergeBlocks(base = [], translation = []) {
    return base.map((block, index) => {
        const other = translation?.[index];
        return other?.discriminant === block.discriminant
            ? { ...block, value: mergeTranslation(block.value, other.value) }
            : block;
    });
}

/** Contenu d'un fichier de données organisé par langue ({ fr: {...}, en: {...} }). */
export function pick(data, lang = DEFAULT_LOCALE) {
    return { ...data, ...(data[lang] || data[DEFAULT_LOCALE]) };
}
