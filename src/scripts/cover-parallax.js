import gsap from 'gsap';

/**
 * Parallaxe de l'image principale des fiches projet (prototype V4) : le fond
 * (`.case-cover__media`), plus haut que son cadre, glisse moins vite que la
 * page, de ±7 % de la hauteur du cadre selon sa place dans l'écran.
 *
 * Le décalage ne dépend que de la position du cadre à l'écran : l'aperçu du
 * projet suivant et le haut de la page suivante, au même endroit, ont le même
 * décalage (changement de page sans saut).
 */
export const PARALLAX_CONFIG = {
    amount: 0.07, // part de la hauteur du cadre ; la marge du CSS (8 %) doit rester supérieure
};

const instances = new Map(); // conteneur → images principales (page et aperçu)

function update() {
    const vh = window.innerHeight;
    instances.forEach((covers) => {
        covers.forEach(({ cover, media, last }, i) => {
            const rect = cover.getBoundingClientRect();
            const place = Math.max(-1, Math.min(1, (rect.top + rect.height / 2 - vh / 2) / vh));
            const y = (place * rect.height * PARALLAX_CONFIG.amount).toFixed(2);
            if (y === last) return;
            covers[i].last = y;
            media.style.transform = `translate3d(0, ${y}px, 0)`;
        });
    });
}

export function initCoverParallax(container) {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const covers = Array.from(container.querySelectorAll('.case-cover'))
        .map((cover) => ({ cover, media: cover.querySelector('.case-cover__media') }))
        .filter(({ media }) => media);
    if (!covers.length) return;
    if (!instances.size) gsap.ticker.add(update);
    instances.set(container, covers);
    update();
}

export function destroyCoverParallax(container) {
    if (instances.delete(container) && !instances.size) gsap.ticker.remove(update);
}
