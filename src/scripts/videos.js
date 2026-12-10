/**
 * Vidéos en lecture automatique (`video[data-autoplay]`, voir CaseMedia.astro).
 *
 * Une vidéo ne joue que lorsqu'elle est à l'écran, et se met en pause dès
 * qu'elle en sort : pas de décodage ni de téléchargement inutile hors de la vue.
 * Avec « réduire les animations » activé dans le système, rien ne démarre
 * seul : la vidéo affiche ses contrôles et attend un clic.
 */
const prefersReducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

let observer = null;

function getObserver() {
    observer ??= new IntersectionObserver(
        (entries) => {
            entries.forEach(({ target, isIntersecting }) => {
                if (isIntersecting) {
                    // Lecture refusée (économie d'énergie…) : la vidéo reste sur sa première image
                    target.play?.().catch(() => {});
                } else {
                    target.pause?.();
                }
            });
        },
        { threshold: 0.15 }
    );
    return observer;
}

/** Active les vidéos automatiques d'un conteneur. */
export function initVideos(container = document) {
    const videos = container.querySelectorAll('video[data-autoplay]');
    if (!videos.length) return;

    if (prefersReducedMotion()) {
        videos.forEach((video) => (video.controls = true));
        return;
    }
    videos.forEach((video) => getObserver().observe(video));
}

/** Arrête et oublie les vidéos d'un conteneur (page quittée). */
export function cleanupVideos(container) {
    if (!container) return;
    container.querySelectorAll('video').forEach((video) => {
        video.pause();
        observer?.unobserve(video);
    });
}
