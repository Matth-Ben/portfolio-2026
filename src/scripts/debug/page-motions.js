/**
 * Animations réglables avec l'outil `#debug`, page par page.
 *
 * Chaque section décrit un groupe d'animations : les pages où il se voit
 * (namespace Barba, ou `all`), ses champs (liés aux objets de réglage du
 * site, lus en direct par les animations) et ses actions pour le rejouer.
 * Les textes animés (data-text-*) ont leur propre onglet.
 *
 * Champs : num (nombre), time (durée, en secondes ou en images), ease
 * (courbe), effect (état de départ, motion-effects.js), sub (sous-titre),
 * hint (texte d'aide).
 */
import gsap from 'gsap';
import { TEXT_MASK, refreshTextMasks } from '../text-animations.js';
import { HEADING, LINE_MASK, applyLineMasks, headingHide, headingIn, headingOut } from '../heading.js';
import { CASE_REVEAL, destroyCaseReveal, playCaseReveal, prepareCaseReveal } from '../case-reveal.js';
import { REVEAL } from '../webgl/reveal.js';
import { FABRIC } from '../webgl/fabric.js';
import { HOME_UI, animateHomeUIIn, animateHomeUIOut, hideHomeUI } from '../home-ui.js';
import { SLIDER_CONFIG, getHomeSlider } from '../home-slider.js';
import { LOADER_CONFIG } from '../loader.js';
import { PHOTO, destroyAboutPhoto, playAboutPhoto, prepareAboutPhoto } from '../about-photo.js';
import { MAIL, destroyContactMail, initContactMail, prepareContactMail } from '../contact-mail.js';
import { PROJECT_CONFIG } from '../project-background.js';
import { PANEL_CONFIG } from '../transitions/panel.js';
import { scrollToImmediate } from '../lenis.js';
import { getProjectOffset, syncProjectScroll } from '../project.js';

/** Objets de réglage du site : modifiés en direct, enregistrés, exportés. */
export const CONFIGS = {
    textMask: { obj: TEXT_MASK, file: 'text-animations.js', name: 'TEXT_MASK' },
    lineMask: { obj: LINE_MASK, file: 'heading.js', name: 'LINE_MASK' },
    heading: { obj: HEADING, file: 'heading.js', name: 'HEADING' },
    homeUi: { obj: HOME_UI, file: 'home-ui.js', name: 'HOME_UI' },
    slider: { obj: SLIDER_CONFIG, file: 'home-slider.js', name: 'SLIDER_CONFIG' },
    loader: { obj: LOADER_CONFIG, file: 'loader.js', name: 'LOADER_CONFIG' },
    caseReveal: { obj: CASE_REVEAL, file: 'case-reveal.js', name: 'CASE_REVEAL' },
    reveal: { obj: REVEAL, file: 'webgl/reveal.js', name: 'REVEAL' },
    project: { obj: PROJECT_CONFIG, file: 'project-background.js', name: 'PROJECT_CONFIG' },
    panel: { obj: PANEL_CONFIG, file: 'transitions/panel.js', name: 'PANEL_CONFIG' },
    fabric: { obj: FABRIC, file: 'webgl/fabric.js', name: 'FABRIC' },
    photo: { obj: PHOTO, file: 'about-photo.js', name: 'PHOTO' },
    mail: { obj: MAIL, file: 'contact-mail.js', name: 'MAIL' },
};

/* ---------- Champs ---------- */

const num = (key, path, label, opts = {}) => ({ type: 'num', key, path, label, ...opts });
const time = (key, path, label, max = 3, opts = {}) => num(key, path, label, { time: true, min: 0, max, step: 0.01, unit: 's', ...opts });
const stagger = (key, path, label = 'Décalage') => time(key, path, label, 0.5, { step: 0.005 });
const ease = (key, path, label = 'Courbe', opts = {}) => ({ type: 'ease', key, path, label, ...opts });
const effect = (key, path, title, opts = {}) => ({ type: 'effect', key, path, title, ...opts });
const sub = (text) => ({ type: 'sub', text });
const em = (key, path, label, apply) => num(key, path, label, { min: -0.3, max: 1, step: 0.01, unit: 'em', apply });

/* ---------- Rejouer ---------- */

const heading = (c) => c.querySelector('.mainHome h1');

function replayCase(c) {
    // En haut de la fiche : le titre et l'image principale sont à l'écran
    scrollToImmediate(getProjectOffset(c));
    syncProjectScroll();
    destroyCaseReveal(c);
    prepareCaseReveal(c);
    playCaseReveal(c, { delay: 0.05 });
}

/** Entrée de l'interface de la home, depuis l'état caché. */
function replayHomeUI(c) {
    const carousel = getHomeSlider()?.mode === 'carousel';
    const targets = [
        ...c.querySelectorAll('.project-info, .discover-btn, .carousel-btn, .all-projects-btn'),
        ...(carousel ? [] : c.querySelectorAll('.mainHome nav .transition-link')),
    ];
    // Un effet retiré ne doit pas rester appliqué : départ propre
    gsap.set(targets, { clearProps: 'transform,filter,opacity' });
    hideHomeUI(c);
    animateHomeUIIn(c);
}

const applyLines = () => applyLineMasks(document.querySelectorAll('.heading-line-mask, .case-title-line-mask'));
const applyTextMasks = () => document.querySelectorAll('[data-text-split]').forEach((el) => refreshTextMasks(el));

/* ---------- Sections ---------- */

export const PAGE_SECTIONS = [
    /* Accueil */
    {
        id: 'home-ui',
        pages: ['home'],
        title: 'Entrée de l’accueil',
        note: 'Après le loader ou au retour d’une page : grand titre, liens, ligne, infos du projet et boutons. « Départ » : moment où chaque groupe commence, dans la chorégraphie.',
        actions: [
            { label: '▶ Rejouer l’entrée', primary: true, run: replayHomeUI },
            {
                label: '▶ Sortie puis entrée',
                run: (c) => animateHomeUIOut(c, { bar: false }).then(() => window.setTimeout(() => animateHomeUIIn(c), 300)),
            },
        ],
        fields: [
            sub('Grand titre'),
            time('homeUi', 'heading.at', 'Départ', 2),
            sub('Liens About / Contact'),
            time('homeUi', 'nav.at', 'Départ', 2),
            time('homeUi', 'nav.duration', 'Durée'),
            stagger('homeUi', 'nav.stagger'),
            ease('homeUi', 'nav.ease'),
            effect('homeUi', 'nav.from', 'État de départ des liens', { original: true }),
            sub('Ligne horizontale'),
            time('homeUi', 'line.at', 'Départ', 2),
            time('homeUi', 'line.duration', 'Durée'),
            ease('homeUi', 'line.ease'),
            sub('Infos du projet et boutons'),
            time('homeUi', 'content.at', 'Départ', 2),
            time('homeUi', 'content.duration', 'Durée'),
            stagger('homeUi', 'content.stagger'),
            ease('homeUi', 'content.ease'),
            effect('homeUi', 'content.from', 'État de départ des infos', { original: true }),
            sub('Sortie (vers un projet, About, Contact)'),
            time('homeUi', 'out.duration', 'Infos'),
            stagger('homeUi', 'out.stagger'),
            time('homeUi', 'out.lineDuration', 'Ligne'),
            time('homeUi', 'out.navDuration', 'Liens'),
            stagger('homeUi', 'out.navStagger', 'Décal. liens'),
            ease('homeUi', 'out.ease'),
        ],
    },
    {
        id: 'heading',
        pages: ['home'],
        title: 'Grand titre de l’accueil',
        note: 'Les lignes glissent dans leurs masques. Le titre change aussi au changement de projet et en mode « Tous les projets ».',
        actions: [
            {
                label: '▶ Arrivée',
                primary: true,
                run: (c) => {
                    headingHide(heading(c));
                    headingIn(heading(c));
                },
            },
            {
                label: '▶ Sortie puis arrivée',
                run: (c) => headingOut(heading(c))?.then(() => window.setTimeout(() => headingIn(heading(c)), 300)),
            },
        ],
        fields: [
            sub('Arrivée (chargement, retour d’un projet)'),
            time('heading', 'in.duration', 'Durée'),
            stagger('heading', 'in.stagger'),
            ease('heading', 'in.ease'),
            sub('Sortie (départ vers une autre page)'),
            time('heading', 'out.duration', 'Durée'),
            stagger('heading', 'out.stagger.each'),
            ease('heading', 'out.ease'),
            sub('Changement de texte (slider)'),
            time('heading', 'swap.duration', 'Durée'),
            stagger('heading', 'swap.stagger'),
            ease('heading', 'swap.ease'),
            effect('heading', 'effect', 'Effet des lignes', { note: 'En plus du glissement dans le masque (Y s’ajoute à la course).' }),
        ],
    },
    {
        id: 'slider',
        pages: ['home'],
        title: 'Slider : changement de projet',
        actions: [
            { label: '◀ Précédent', run: () => getHomeSlider()?.navigate('prev') },
            { label: 'Suivant ▶', primary: true, run: () => getHomeSlider()?.navigate('next') },
        ],
        fields: [
            sub('Image (trame WebGL)'),
            time('slider', 'transition.duration', 'Passage'),
            ease('slider', 'transition.ease'),
            sub('Zoom et glissement des images'),
            num('slider', 'zoom.rest', 'Repos', { min: 1, max: 1.6, step: 0.01, unit: '×' }),
            num('slider', 'zoom.inFrom', 'Arrivée', { min: 1, max: 2, step: 0.01, unit: '×' }),
            time('slider', 'zoom.inDuration', 'Dézoom', 4),
            ease('slider', 'zoom.inEase', 'Courbe arrivée'),
            num('slider', 'zoom.outTo', 'Départ vers', { min: 1, max: 1.6, step: 0.01, unit: '×' }),
            ease('slider', 'zoom.outEase', 'Courbe départ'),
            num('slider', 'shift.in', 'Glisse entrée', { min: 0, max: 0.3, step: 0.005, unit: '× l.' }),
            num('slider', 'shift.out', 'Glisse sortie', { min: 0, max: 0.3, step: 0.005, unit: '× l.' }),
            sub('Titre, compteur et libellés'),
            time('slider', 'text.duration', 'Durée'),
            stagger('slider', 'text.stagger'),
            ease('slider', 'text.ease'),
            sub('Barre de progression'),
            time('slider', 'autoSlideDelay', 'Défilement', 15, { step: 0.1, title: 'Durée d’un projet avant le suivant' }),
            time('slider', 'progress.complete', 'Fin du rempl.'),
            ease('slider', 'progress.completeEase', 'Courbe rempl.'),
            time('slider', 'progress.retract', 'Repli'),
            ease('slider', 'progress.retractEase', 'Courbe repli'),
            sub('Vague tissu'),
            num('slider', 'wave.speed', 'Vitesse', { min: 0, max: 6, step: 0.05, unit: 'rad/s' }),
            num('slider', 'wave.boost', 'Accélération', { min: 1, max: 12, step: 0.1, unit: '×' }),
            sub('Sans WebGL'),
            time('slider', 'fallbackTransition.duration', 'Balayage'),
            ease('slider', 'fallbackTransition.ease'),
        ],
    },
    {
        id: 'carousel',
        pages: ['home'],
        title: 'Carrousel « Tous les projets »',
        actions: [{ label: '▶ Ouvrir / fermer', primary: true, run: () => getHomeSlider()?.toggleCarousel() }],
        fields: [
            time('slider', 'carousel.toggle.duration', 'Passage', 4),
            ease('slider', 'carousel.toggle.ease'),
            num('slider', 'carousel.toggle.push', 'Arrivée voisines', { min: 0, max: 1.5, step: 0.01, unit: '× écran' }),
            time('slider', 'carousel.toggle.toProject', 'Vers projet', 3),
        ],
    },

    /* Fiche projet */
    {
        id: 'case-head',
        pages: ['project-detail'],
        title: 'Fiche projet : titre et petits textes',
        actions: [{ label: '▶ Rejouer la fiche', primary: true, run: replayCase }],
        fields: [
            sub('Grand titre (les lignes descendent)'),
            time('caseReveal', 'title.duration', 'Durée'),
            stagger('caseReveal', 'title.stagger'),
            ease('caseReveal', 'title.ease', 'Courbe', { def: 'cubic-bezier(0.16, 1, 0.3, 1)' }),
            effect('caseReveal', 'title.effect', 'Effet des lignes du titre', { note: 'En plus de la descente (Y s’ajoute à la course).' }),
            sub('Petits textes (agence, rôle, catégorie…)'),
            time('caseReveal', 'small.duration', 'Durée'),
            time('caseReveal', 'small.delay', 'Délai', 2),
            stagger('caseReveal', 'small.stagger'),
            num('caseReveal', 'small.from', 'Départ', { min: 0, max: 200, step: 1, unit: '%', title: 'Position de départ sous le masque, en % de la hauteur du texte' }),
            ease('caseReveal', 'small.ease', 'Courbe', { def: 'cubic-bezier(0.16, 1, 0.3, 1)' }),
            effect('caseReveal', 'small.effect', 'Effet des petits textes'),
        ],
    },
    {
        id: 'case-images',
        pages: ['project-detail'],
        title: 'Fiche projet : images',
        note: 'Trame de points (WebGL) pendant le dézoom. Les réglages valent pour tous les projets.',
        actions: [{ label: '▶ Rejouer la fiche', primary: true, run: replayCase }],
        fields: [
            sub('Image principale'),
            time('caseReveal', 'cover', 'Départ', 2, { title: 'Après le début du titre' }),
            sub('Capture posée sur l’image principale'),
            time('caseReveal', 'mockup.delay', 'Délai', 3),
            time('caseReveal', 'mockup.duration', 'Montée', 4),
            time('caseReveal', 'mockup.fade', 'Fondu', 3),
            num('caseReveal', 'mockup.y', 'Départ', { min: 0, max: 0.6, step: 0.01, unit: '× cadre' }),
            sub('Images des blocs'),
            num('caseReveal', 'enter', 'Seuil', { min: 0.5, max: 1.5, step: 0.01, unit: '× écran', title: 'Une image apparaît quand son haut arrive à cette hauteur (1 = bas de l’écran)' }),
            sub('Trame WebGL'),
            time('reveal', 'duration', 'Passage', 4),
            num('reveal', 'zoom', 'Zoom départ', { min: 1, max: 2.5, step: 0.01, unit: '×' }),
            time('reveal', 'zoomDuration', 'Dézoom', 5),
            time('reveal', 'fade', 'Fondu final', 1.5),
            sub('Sans WebGL'),
            time('caseReveal', 'fallback.clip', 'Découverte', 4),
            num('caseReveal', 'fallback.zoom', 'Zoom départ', { min: 1, max: 2.5, step: 0.01, unit: '×' }),
            time('caseReveal', 'fallback.zoomDuration', 'Dézoom', 5),
        ],
    },
    {
        id: 'case-next',
        pages: ['project-detail'],
        title: 'Passage au projet suivant',
        note: 'En bas de la fiche (scroll ou clic sur le projet suivant).',
        actions: [{ label: '▶ Projet suivant', primary: true, run: (c) => c.querySelector('.case-next')?.click() }],
        fields: [time('project', 'next', 'Trame', 3)],
    },

    /* Masques des titres */
    {
        id: 'line-mask',
        pages: ['home', 'project-detail'],
        title: 'Masques des lignes de titre',
        note: 'Grand titre de l’accueil et titres des fiches projet. Débord de la zone visible au-delà de chaque ligne, en em du titre. « Course en + » : distance parcourue en plus pour sortir franchement du masque. Les masques s’affichent sur la page pendant l’animation (onglet Réglages).',
        fields: [
            em('lineMask', 'top', 'Haut', applyLines),
            em('lineMask', 'bottom', 'Bas', applyLines),
            em('lineMask', 'side', 'Côtés', applyLines),
            em('lineMask', 'travel', 'Course en +', applyLines),
        ],
    },

    /* À propos */
    {
        id: 'about-photo',
        pages: ['about'],
        title: 'Photo',
        actions: [
            {
                label: '▶ Rejouer la photo',
                primary: true,
                run: async (c) => {
                    destroyAboutPhoto(c);
                    await prepareAboutPhoto(c);
                    playAboutPhoto(c);
                },
            },
        ],
        fields: [
            time('photo', 'duration', 'Trame', 4),
            num('photo', 'zoom', 'Zoom départ', { min: 1, max: 2.5, step: 0.01, unit: '×' }),
            time('photo', 'zoomDuration', 'Dézoom', 5),
            time('photo', 'fade', 'Fondu final', 1.5),
            time('photo', 'exit', 'Sortie', 2),
        ],
    },

    /* Contact */
    {
        id: 'contact-mail',
        pages: ['contact'],
        title: 'Adresse mail (suit le curseur)',
        actions: [
            {
                label: '▶ Rejouer',
                primary: true,
                run: (c) => {
                    destroyContactMail(c);
                    prepareContactMail(c);
                    initContactMail(c);
                },
            },
        ],
        fields: [
            time('mail', 'intro', 'Apparition', 3, { title: 'Après l’arrivée sur la page' }),
            time('mail', 'show', 'Ouverture'),
            time('mail', 'hide', 'Fermeture'),
            time('mail', 'follow', 'Suivi curseur', 2, { title: 'Lissage du suivi (à rejouer pour l’appliquer)' }),
        ],
    },

    /* Textes : masques par défaut */
    {
        id: 'text-mask',
        pages: ['about', 'contact'],
        title: 'Masques des textes (par défaut)',
        note: 'Débord des masques de tous les textes animés, en em. Un texte peut avoir les siens (onglet Textes).',
        fields: [
            em('textMask', 'top', 'Haut', applyTextMasks),
            em('textMask', 'right', 'Droite', applyTextMasks),
            em('textMask', 'bottom', 'Bas', applyTextMasks),
            em('textMask', 'left', 'Gauche', applyTextMasks),
        ],
    },

    /* Transitions */
    {
        id: 'panel',
        pages: ['home', 'project-detail'],
        group: 'transitions',
        title: 'Panneau de la fiche projet',
        note: 'Descente du panneau quand on ouvre un projet, remontée au retour.',
        actions: [
            { label: '▶ Ouvrir le projet', primary: true, pages: ['home'], run: (c) => c.querySelector('.discover-btn')?.click() },
            { label: '▶ Retour à l’accueil', pages: ['project-detail'], run: (c) => c.querySelector('.back-link')?.click() },
        ],
        fields: [
            time('panel', 'delay', 'Attente', 2, { title: 'Entre le clic et le début de la descente' }),
            time('panel', 'open', 'Descente', 4),
            time('panel', 'close', 'Remontée', 3),
            sub('Ondulation du bord'),
            num('panel', 'wave.amount', 'Amplitude', { min: 0, max: 80, step: 1, unit: 'px' }),
            time('panel', 'wave.start', 'Départ', 2),
            time('panel', 'wave.duration', 'Durée', 3),
            num('panel', 'wave.speed', 'Vitesse', { min: 0, max: 10, step: 0.05, unit: 'rad/s' }),
            sub('Ombres'),
            num('panel', 'shade.max', 'Plis', { min: 0, max: 1, step: 0.01 }),
            num('panel', 'shade.drop', 'Portée', { min: 0, max: 1, step: 0.01 }),
        ],
    },
    {
        id: 'project-bg',
        pages: ['home', 'project-detail'],
        group: 'transitions',
        title: 'Image derrière la fiche projet',
        note: 'Zoom avec la vague tissu à l’ouverture et à la fermeture d’un projet.',
        fields: [
            num('project', 'zoom', 'Zoom', { min: 1, max: 2, step: 0.01, unit: '×' }),
            time('project', 'open', 'Ouverture', 4),
            time('project', 'close', 'Fermeture', 3),
            sub('Vague tissu'),
            num('fabric', 'amount', 'Amplitude', { min: 0, max: 0.15, step: 0.001, unit: '× l.' }),
            num('fabric', 'split', 'Décalage RVB', { min: 0, max: 0.03, step: 0.0005, unit: '× l.' }),
            time('fabric', 'settle', 'Retombée', 3),
            num('fabric', 'settleAmount', 'Force finale', { min: 0, max: 1, step: 0.01 }),
        ],
    },

    /* Toutes les pages */
    {
        id: 'loader',
        pages: 'all',
        group: 'all',
        title: 'Loader (premier chargement)',
        note: 'Se rejoue en rechargeant la page : les réglages sont appliqués avant le loader.',
        actions: [{ label: '⟳ Recharger', primary: true, reload: true, run: () => window.location.reload() }],
        fields: [
            sub('Bande d’images'),
            num('loader', 'lead', 'Cartes', { min: 1, max: 8, step: 1, title: 'Nombre de cartes qui défilent avant la carte cible' }),
            time('loader', 'duration', 'Défilement', 5),
            ease('loader', 'ease'),
            num('loader', 'bend', 'Pli tissu', { min: 0, max: 1.5, step: 0.01 }),
            num('loader', 'edgeDim', 'Voile bords', { min: 0, max: 1, step: 0.01 }),
            num('loader', 'baseDim', 'Voile centre', { min: 0, max: 1, step: 0.01 }),
            sub('Carte du centre'),
            time('loader', 'centerLead', 'Avance', 2, { title: 'La carte commence à grandir avant la fin de la bande' }),
            time('loader', 'open', 'Agrandiss.', 4),
            ease('loader', 'openEase'),
            sub('Cartes voisines'),
            time('loader', 'out', 'Sortie', 3),
            ease('loader', 'outEase'),
            num('loader', 'spread', 'Écart', { min: 0, max: 600, step: 1, unit: 'px' }),
        ],
    },
];

/** Sections visibles sur une page (namespace Barba). */
export const sectionsFor = (namespace) => PAGE_SECTIONS.filter(({ pages }) => pages === 'all' || pages.includes(namespace));

/** Nom des pages pour le sélecteur. */
export const PAGE_NAMES = { home: 'Accueil', about: 'À propos', contact: 'Contact', 'project-detail': 'Fiche projet' };

