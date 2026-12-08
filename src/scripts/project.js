import gsap from 'gsap';

let teardown = null;

/**
 * Décalage vertical initial de `.mainProject` : la ligne (juste sous la nav)
 * se retrouve au milieu de l'écran, comme sur la home.
 */
export function getProjectOffset(container = document) {
    const nav = container.querySelector('.mainProject nav');
    return window.innerHeight * 0.5 - (nav?.offsetHeight || 52);
}

/**
 * Initialise le scroll en deux phases des pages projet :
 *  - Phase 1 : `.mainProject` remonte de 50vh → 0
 *  - Phase 2 : le contenu du panneau défile vers le haut
 *
 * Le scroll de la page (lissé par Lenis) est appliqué tel quel : 1 px de
 * scroll = 1 px de déplacement, sans second lissage.
 * @param {ParentNode} [container=document]
 */
export function initProjectScroll(container = document) {
    stopProjectScroll();

    const mainProject = container.querySelector('.mainProject');
    const panel = container.querySelector('.progress-project');
    const inner = container.querySelector('.project-content-inner');
    if (!mainProject || !inner) return;

    const setMainY = gsap.quickSetter(mainProject, 'y', 'px');
    const setInnerY = gsap.quickSetter(inner, 'y', 'px');

    let phase1 = 0;
    let phase2 = 0;

    const apply = () => {
        const scroll = window.scrollY;
        setMainY(Math.max(0, phase1 - scroll));
        setInnerY(-Math.min(Math.max(scroll - phase1, 0), phase2));
    };

    const measure = () => {
        phase1 = getProjectOffset(container);
        // Une fois le panneau en haut, sa hauteur est la zone visible du contenu
        phase2 = Math.max(0, inner.offsetHeight - (panel?.offsetHeight || window.innerHeight * 0.5));
        document.body.style.height = `${phase1 + phase2 + window.innerHeight}px`;
        apply();
    };

    // Le contenu change de hauteur quand ses images se chargent
    const resizeObserver = new ResizeObserver(measure);
    resizeObserver.observe(inner);

    window.addEventListener('scroll', apply, { passive: true });
    window.addEventListener('resize', measure);
    measure();

    teardown = () => {
        resizeObserver.disconnect();
        window.removeEventListener('scroll', apply);
        window.removeEventListener('resize', measure);
    };
}

/**
 * Stoppe le scroll projet et libère la hauteur du body SANS toucher aux
 * positions : la transition de sortie les anime elle-même.
 */
export function stopProjectScroll() {
    teardown?.();
    teardown = null;
    document.body.style.height = '';
}
