/**
 * Fiches projet (au build uniquement : import.meta.glob).
 *
 *   src/data/projects/<slug>.json  une fiche par projet, en anglais (Keystatic)
 *
 * L'identifiant d'un projet (son URL) est le nom de son fichier.
 */
const files = import.meta.glob('../data/projects/*.json', { eager: true });

const fileName = (path) => path.split('/').pop().replace(/\.json$/, '');

const projects = Object.entries(files).map(([path, file]) => ({
    ...file.default,
    slug: fileName(path),
}));

/** Tous les projets. */
export function getProjects() {
    return projects;
}

/** Un projet, d'après son identifiant. */
export function getProject(slug) {
    return projects.find((project) => project.slug === slug);
}
