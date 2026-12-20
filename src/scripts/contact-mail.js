import gsap from 'gsap';

/**
 * Page Contact (maquette V2) : l'adresse e-mail sert de curseur.
 *
 * - Elle suit le curseur (légèrement lissée) et le remplace sur la page.
 * - Un clic n'importe où sur la page ouvre le mail, sauf sur les liens (ils
 *   restent cliquables) et sur la bande (elle ramène en arrière).
 * - Au-dessus d'un lien, de la bande, du sélecteur de langue, ou hors de la
 *   fenêtre, elle se résorbe dans le curseur (elle rapetisse en s'effaçant,
 *   sans cesser de le suivre), puis en ressort dès qu'il revient sur la page.
 *   Elle ne rejoint le curseur d'un coup que lorsqu'elle est entièrement
 *   refermée (retour dans la fenêtre) : jamais de saut visible.
 * - Sans souris (écran tactile), ou en mouvement réduit, elle reste à sa
 *   place par défaut (CSS : --mail-x, --mail-y) : un lien e-mail visible.
 *
 * Elle n'est jamais masquée par `visibility` : elle reste atteignable au
 * clavier, et réapparaît quand elle a le focus.
 */

const MAIL = {
    follow: 0.6, // s : lissage du suivi du curseur
    show: 0.7, // s : ouverture
    hide: 0.45, // s : fermeture
    intro: 1, // s : apparition à l'entrée de la page, après le titre
};

// Ouverture (0 → 1), animée sur un objet : sa valeur reste lisible (l'adresse
// est-elle refermée ?). Elle règle l'opacité (--open, global.css) et l'échelle.
// L'échelle passe par la transformation GSAP, appliquée avant le suivi du
// curseur : l'adresse rapetisse autour du curseur. (La propriété CSS `scale`
// s'appliquerait après : elle glisserait vers sa place par défaut.)
const MIN_SCALE = 0.4;
const CLOSED = 0.001;

/** Applique une ouverture (0 → 1) à l'adresse. */
function render(label, open) {
    label.style.setProperty('--open', open.toFixed(4));
    gsap.set(label, { scale: MIN_SCALE + (1 - MIN_SCALE) * open });
}

const prefersReducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const canHover = () => window.matchMedia?.('(hover: hover)').matches;

const instances = new WeakMap(); // conteneur Barba → état

/** Adresse masquée avant l'entrée de la page. */
export function prepareContactMail(container) {
    const label = container?.querySelector('.contact-mail');
    if (!label) return;
    gsap.set(label, { xPercent: -50, yPercent: -50 });
    render(label, 0);
}

/** Entrée de la page : l'adresse apparaît, puis suit le curseur. */
export function initContactMail(container) {
    const section = container?.querySelector('.contact');
    const label = section?.querySelector('.contact-mail');
    if (!label || instances.has(container)) return;

    const abort = new AbortController();
    const { signal } = abort;
    const follows = canHover() && !prefersReducedMotion();
    const state = {
        section,
        label,
        abort,
        view: { open: 0 }, // ouverture affichée (préparée refermée)
        shown: false,
        active: false,
        inside: undefined,
        tween: null,
        intro: null,
    };
    instances.set(container, state);

    // Clic n'importe où sur la page : le mail (les liens gardent leur clic)
    section.addEventListener(
        'click',
        (event) => {
            if (event.target.closest('a, button')) return;
            event.preventDefault();
            label.click();
        },
        { signal }
    );

    // Au clavier : visible tant qu'elle a le focus
    label.addEventListener('focus', () => state.active && toggle(state, true), { signal });
    label.addEventListener('blur', () => state.active && toggle(state, !follows || state.inside !== false), { signal });

    // Apparition après le titre, à sa place par défaut tant que la souris n'a
    // pas bougé (ou sous le curseur s'il est déjà sur la page)
    state.intro = gsap.delayedCall(MAIL.intro, () => {
        state.active = true;
        toggle(state, !follows || state.inside !== false);
    });

    if (!follows) return;

    section.classList.add('has-mail-cursor');
    const moveX = gsap.quickTo(label, 'x', { duration: MAIL.follow, ease: 'power3.out' });
    const moveY = gsap.quickTo(label, 'y', { duration: MAIL.follow, ease: 'power3.out' });

    window.addEventListener(
        'pointermove',
        (event) => {
            if (event.pointerType === 'touch') return;
            // Sur la page, hors des liens (la bande et le sélecteur de langue
            // sont en dehors de la section)
            state.inside = section.contains(event.target) && !event.target.closest('a, button');
            // Déplacement depuis la place par défaut de l'adresse (left / top)
            const x = event.clientX - label.offsetLeft;
            const y = event.clientY - label.offsetTop;
            if (state.view.open > CLOSED) {
                // Visible, même en train de se refermer : elle suit en douceur
                moveX(x);
                moveY(y);
            } else {
                // Entièrement refermée : elle rejoint le curseur d'un coup, et s'ouvre là
                moveX(x, x);
                moveY(y, y);
            }
            if (state.active) toggle(state, state.inside || document.activeElement === label);
        },
        { signal, passive: true }
    );

    // Curseur sorti de la fenêtre
    document.addEventListener(
        'pointerout',
        (event) => {
            if (event.relatedTarget) return;
            state.inside = false;
            if (state.active) toggle(state, document.activeElement === label);
        },
        { signal }
    );
}

/**
 * Ouvre ou referme l'adresse, depuis là où elle en est (un aller-retour rapide
 * au-dessus d'un lien repart sans à-coup).
 */
function toggle(state, show) {
    if (state.shown === show) return;
    state.shown = show;
    state.tween?.kill();
    state.tween = gsap.to(state.view, {
        open: show ? 1 : 0,
        duration: show ? MAIL.show : MAIL.hide,
        ease: show ? 'expo.out' : 'power3.out',
        onUpdate: () => render(state.label, state.view.open),
    });
}

/** Sortie de la page : l'adresse se referme, plus rien ne réagit. */
export function hideContactMail(container) {
    const state = instances.get(container);
    if (!state) return undefined;
    state.active = false;
    state.intro?.kill();
    state.abort.abort();
    state.section.classList.remove('has-mail-cursor');
    state.shown = true; // la referme même si elle n'était pas encore apparue
    toggle(state, false);
    return state.tween;
}

/** Nettoyage (page quittée). */
export function destroyContactMail(container) {
    const state = instances.get(container);
    if (!state) return;
    instances.delete(container);
    state.intro?.kill();
    state.abort.abort();
    state.tween?.kill();
    gsap.killTweensOf(state.label);
}
