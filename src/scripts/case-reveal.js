import gsap from 'gsap';
import { SplitText } from 'gsap/SplitText';
import { cubicBezier } from './easing.js';
import { acquireRevealStage, releaseRevealStage, warmRevealTexture, REVEAL } from './webgl/reveal.js';
import { splitMaskedLines, lineTravel } from './heading.js';
import { effectVars, neutralVars, resolveEase } from './motion-effects.js';

gsap.registerPlugin(SplitText);

/**
 * Apparition d'une page projet (prototype V4).
 *
 *  - Le grand titre descend ligne par ligne dans ses masques, les petits
 *    textes de l'en-tête (agence, rôle, catégorie, « Défiler ») montent dans
 *    les leurs, en cascade.
 *  - Les images (image principale, puis celles des blocs quand elles entrent
 *    dans l'écran) apparaissent avec la trame de points de la home, du haut vers
 *    le bas, depuis la couleur du fond, pendant qu'elles se dézooment
 *    (webgl/reveal.js). Sans WebGL : elles se découvrent du bas vers le haut
 *    (masque), en se dézoomant.
 *
 * L'aperçu du projet suivant (bas de page) n'est jamais concerné : il doit
 * rester identique au haut de la page suivante.
 */
export const CASE_REVEAL = {
    // Les lignes descendent dans leurs masques. `ease` : courbe propre (sinon
    // CASE_REVEAL.ease) ; `effect` : effet de départ en plus du glissement
    // (motion-effects.js, son y s'ajoute) — réglables avec l'outil `#debug`
    title: { duration: 1.2, stagger: 0.11, ease: null, effect: {} },
    small: { duration: 0.9, delay: 0.25, stagger: 0.07, from: 110, ease: null, effect: {} },
    ease: cubicBezier(0.16, 1, 0.3, 1),
    coverDim: 0.15,
    cover: 0.1, // s après le début du titre : l'image principale commence à apparaître
    enter: 1.05, // une image apparaît dès que son haut arrive en bas de l'écran (un peu avant, même)
    // Sans WebGL : le masque se lève du bas vers le haut pendant le dézoom
    fallback: { clip: 1.4, clipEase: cubicBezier(0.76, 0, 0.24, 1), zoom: 1.45, zoomDuration: 2 },
};

/** s après le début de la descente du panneau : le titre commence à apparaître. */
export const CASE_REVEAL_DELAY = 0.25;

const PENDING = 'is-reveal-pending';

/**
 * Horloge de la trame : celle de l'animation globale de GSAP. À vitesse
 * normale, elle avance exactement comme `gsap.ticker.time` ; avec l'outil de
 * réglage (`#debug`), elle suit le ralenti, la pause et l'avance image par image.
 */
const now = () => gsap.globalTimeline.time();
const instances = new Map(); // conteneur → état
const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** Partie de la page concernée (pas l'aperçu du projet suivant). */
const pageBody = (container) => container.querySelector('.case-body:not(.case-preview)');

/** Couleur de fond derrière un élément (premier parent non transparent), en rgb 0..1. */
function paperBehind(el) {
    for (let node = el.parentElement; node; node = node.parentElement) {
        const match = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)/.exec(getComputedStyle(node).backgroundColor);
        if (match && (match[4] === undefined || parseFloat(match[4]) > 0.5)) {
            return [match[1], match[2], match[3]].map((v) => parseFloat(v) / 255);
        }
    }
    return [234 / 255, 232 / 255, 222 / 255]; // #EAE8DE
}

/**
 * Cadre qui découpe une image (maquettes : fenêtre de navigateur, téléphone) :
 * premier parent qui masque ce qui dépasse, sous la page. La trame est
 * découpée pareil (coins arrondis compris), sinon l'image apparaîtrait entière
 * puis serait coupée d'un coup à la fin.
 */
function clipFrame(el, stop) {
    for (let node = el.parentElement; node && node !== stop; node = node.parentElement) {
        const cs = getComputedStyle(node);
        if (cs.overflowX === 'visible' && cs.overflowY === 'visible') continue;
        const border = ['Top', 'Right', 'Bottom', 'Left'].map((side) => parseFloat(cs[`border${side}Width`]) || 0);
        // Rayon intérieur : celui du cadre moins sa bordure
        const radius = Math.max(0, (parseFloat(cs.borderTopLeftRadius) || 0) - Math.max(border[0], border[3]));
        return { node, border, radius };
    }
    return null;
}

/** Zone visible du cadre (sa boîte sans la bordure), en coordonnées de la page. */
function frameRect({ node, border, radius }) {
    const r = node.getBoundingClientRect();
    return {
        left: r.left + border[3],
        top: r.top + border[0],
        width: r.width - border[1] - border[3],
        height: r.height - border[0] - border[2],
        radius,
    };
}

/**
 * États de départ, avant que la page soit visible.
 * @param {{ head?: boolean }} options - head : l'en-tête jouera son apparition
 *        (false quand la page arrive déjà affichée : passage au projet suivant)
 */
export function prepareCaseReveal(container, { head = true } = {}) {
    destroyCaseReveal(container);
    const body = pageBody(container);
    if (!body || reduced()) return;

    const state = { body, split: null, items: [], started: false, start: 0, stage: null, tick: null, tweens: [] };
    instances.set(container, state);

    if (head) {
        state.title = body.querySelector('.case-head .case-title');
        if (state.title) hideTitle(state);
        state.small = Array.from(body.querySelectorAll('.case-head .case-mk'));
        gsap.set(state.small, smallFrom());
    }

    // Images : l'image principale (le cadre entier est caché), puis celles des blocs
    const cover = body.querySelector('.case-cover');
    const media = Array.from(body.querySelectorAll('img, video')).filter((el) => !cover?.contains(el));
    if (cover && head) {
        const img = cover.querySelector('img');
        // Voile de 15 % (.case-cover::after) : dessiné aussi, pour finir sur l'image exacte
        if (img) state.items.push({ el: img, host: cover, delay: CASE_REVEAL.cover, dim: CASE_REVEAL.coverDim });
    }
    media.forEach((el) => state.items.push({ el, host: el, delay: 0 }));
    state.items.forEach((item) => item.host.classList.add(PENDING));
}

/**
 * Grand titre découpé en lignes, chacune cachée au-dessus de son masque
 * agrandi (les lettres débordent de l'interligne, voir heading.js). Redécoupe
 * si besoin : les lignes sont figées au découpage.
 */
function hideTitle(state) {
    state.split?.revert();
    state.split = splitMaskedLines(state.title, 'case-title-line');
    const { y: dy = 0, ...effect } = CASE_REVEAL.title.effect || {};
    gsap.set(state.split.lines, { ...effectVars(effect), y: (i, line) => -lineTravel(line) + dy });
}

/** Arrivée d'un effet : à sa place, l'effet neutralisé. */
function arrival(effect) {
    const { y, ...rest } = effect || {};
    return neutralVars(rest);
}

/** Départ des petits textes : sous leur masque, plus leur effet (son y s'ajoute). */
function smallFrom() {
    const { y = 0, ...effect } = CASE_REVEAL.small.effect || {};
    return { ...effectVars(effect), yPercent: CASE_REVEAL.small.from, y };
}

/**
 * Lance l'apparition (`delay` s plus tard) : l'en-tête, puis les images au fil
 * du scroll.
 */
export function playCaseReveal(container, { delay = 0 } = {}) {
    const state = instances.get(container);
    if (!state || state.started) return;
    state.started = true;
    state.start = now() + delay;

    const { title, small, ease } = CASE_REVEAL;
    if (state.split) {
        // Redécoupé au départ : à la préparation (premier chargement), la
        // police du titre (Cinderblock) pouvait ne pas être encore là, et des
        // lignes coupées avec une autre police resteraient fausses toute
        // l'animation, puis le titre sauterait à sa vraie mise en page à la
        // fin. Le titre est caché avant comme après : rien ne se voit.
        hideTitle(state);
        const width = window.innerWidth;
        const tween = gsap.to(state.split.lines, {
            ...arrival(title.effect),
            y: 0,
            duration: title.duration,
            stagger: title.stagger,
            ease: resolveEase(title.ease, ease),
            delay,
            onComplete: () => {
                window.removeEventListener('resize', state.onResize);
                state.split?.revert();
                state.split = null;
            },
        });
        // Largeur changée en cours de route (téléphone tourné) : les lignes
        // découpées ne correspondent plus, le titre finit d'apparaître d'un coup
        state.onResize = () => {
            if (window.innerWidth !== width) tween.progress(1);
        };
        window.addEventListener('resize', state.onResize);
        state.tweens.push(tween);
    }
    if (state.small?.length) {
        state.tweens.push(
            gsap.to(state.small, {
                ...arrival(small.effect),
                yPercent: 0,
                y: 0,
                duration: small.duration,
                stagger: small.stagger,
                ease: resolveEase(small.ease, ease),
                delay: delay + small.delay,
            })
        );
    }

    warmNextCover(container, state);
    if (!state.items.length) return;
    run(container, state);
}

/**
 * Image de l'aperçu du projet suivant : sa texture est préparée dès que le
 * navigateur est libre (après l'apparition de la page). Au passage au projet
 * suivant, elle apparaît sans envoi au GPU en plein mouvement.
 */
function warmNextCover(container, state) {
    const img = previewCover(container)?.querySelector('img');
    if (!img) return;
    const idle = window.requestIdleCallback || ((fn) => window.setTimeout(fn, 200));
    window.setTimeout(() => {
        idle(() => {
            if (instances.get(container) !== state) return; // page quittée
            img.loading = 'eager';
            warmRevealTexture(img).catch(() => {});
        });
    }, 2500);
}

/** Démarre (ou relance) la boucle de dessin, avec sa trame WebGL. */
function run(container, state) {
    if (state.tick) return;
    if (!state.stage) {
        const panel = container.querySelector('.progress-project');
        state.stage = panel ? acquireRevealStage(panel, state) : null;
    }
    state.tick = () => update(state);
    gsap.ticker.add(state.tick);
    // Première image tout de suite : une image reprise d'une autre page
    // (passage au projet suivant) ne doit pas disparaître une frame
    state.tick();
}

/** Image principale de l'aperçu du projet suivant (bas de page). */
const previewCover = (container) => container.querySelector('.case-preview .case-cover');

/**
 * Passage au projet suivant : l'image principale de l'aperçu, encore sous
 * l'écran, apparaît avec la trame quand elle y entre (comme celles des blocs),
 * au lieu de surgir d'un coup. La page suivante reprend cette apparition là
 * où elle en est (takeNextCover, continueCoverReveal).
 */
export function revealNextCover(container) {
    const cover = previewCover(container);
    const img = cover?.querySelector('img');
    if (!img) return;
    img.loading = 'eager'; // chargée dès maintenant : elle arrive dans l'écran
    const state = instances.get(container);
    // Images des blocs pas encore apparues : le contenu file jusqu'en bas, trop
    // vite pour voir leur trame. Affichées telles quelles, sans envoi au GPU
    // (chacun bloquerait le mouvement plusieurs dizaines de ms).
    state?.items.forEach((item) => {
        if (!item.done && item.t0 === undefined) finish(item);
    });
    if (!state?.started || state.items.some((item) => item.el === img)) return;
    // Déjà visible : elle reste telle quelle
    if (cover.getBoundingClientRect().top < window.innerHeight) return;
    cover.classList.add(PENDING);
    state.items.push({ el: img, host: cover, delay: 0, dim: CASE_REVEAL.coverDim });
    run(container, state);
}

/**
 * État de l'apparition de l'image de l'aperçu, au moment de changer de page.
 * @returns {{ t0: number | null } | null} null : rien à reprendre (image
 *          affichée telle quelle) ; t0 null : apparition pas encore commencée
 */
export function takeNextCover(container) {
    const img = previewCover(container)?.querySelector('img');
    const item = img && instances.get(container)?.items.find((entry) => entry.el === img);
    if (!item || item.done) return null;
    return { t0: item.t0 ?? null };
}

/**
 * Page suivante : son image principale (identique à celle de l'aperçu)
 * continue l'apparition commencée sur la page précédente.
 * À appeler entre prepareCaseReveal et playCaseReveal.
 */
export function continueCoverReveal(container, carry) {
    const state = instances.get(container);
    const cover = state && carry ? state.body.querySelector('.case-cover') : null;
    const img = cover?.querySelector('img');
    if (!img || state.items.some((item) => item.el === img)) return;
    cover.classList.add(PENDING);
    state.items.unshift({ el: img, host: cover, delay: 0, dim: CASE_REVEAL.coverDim, resume: carry.t0 ?? undefined });
}

/** À chaque frame : démarre les images qui entrent dans l'écran, dessine celles en cours. */
function update(state) {
    const time = now();
    if (time < state.start) return;
    const vh = window.innerHeight;
    const active = [];

    for (const item of state.items) {
        if (item.done) continue;
        if (item.t0 === undefined) {
            if (time < state.start + item.delay) continue;
            const rect = item.host.getBoundingClientRect();
            if (rect.top > vh * CASE_REVEAL.enter) continue;
            if (rect.bottom < 0) {
                // Déjà passée (scroll très rapide) : affichée telle quelle
                finish(item);
                continue;
            }
            const el = item.el;
            const ready = el.tagName === 'VIDEO' ? el.readyState >= 2 : el.complete && el.naturalWidth > 0;
            if (!ready) {
                if (el.tagName === 'IMG' && el.complete && !el.naturalWidth) finish(item); // image cassée
                continue;
            }
            // Reprise d'une apparition commencée sur la page précédente
            item.t0 = item.resume ?? time;
            if (!state.stage || state.stage.lost) {
                fallback(item, state);
                continue;
            }
            if (el.tagName === 'VIDEO') {
                item.texture = state.stage.upload(el);
                item.ownTexture = true;
                item.w = el.videoWidth;
                item.h = el.videoHeight;
            } else {
                // Envoyée une seule fois : déjà prête si l'image était dans l'aperçu
                const entry = state.stage.imageTexture(el);
                item.texture = entry.texture;
                item.w = entry.w;
                item.h = entry.h;
            }
            item.paper = paperBehind(item.host);
            item.frame = clipFrame(item.el, state.body);
        }
        if (item.css) continue;

        const t = time - item.t0;
        const { zoomDuration, fade } = REVEAL;
        if (t >= zoomDuration) item.host.classList.remove(PENDING); // la vraie image, identique, est dessous
        if (t >= zoomDuration + fade) {
            finish(item, state.stage);
            continue;
        }
        if (item.el.tagName === 'VIDEO' && item.el.readyState >= 2) state.stage.upload(item.el, item.texture);
        active.push({ rect: item.el.getBoundingClientRect(), texture: item.texture, w: item.w, h: item.h, t, paper: item.paper, dim: item.dim, clip: item.frame ? frameRect(item.frame) : null });
    }

    // Canvas vidé une fois après la dernière image, puis laissé tel quel.
    // Seule la page qui a pris le canvas en dernier y dessine.
    const owns = state.stage?.owner === state;
    if (owns && (active.length || state.drawn)) state.stage.render(time, active);
    state.drawn = owns && active.length > 0;
    if (state.items.every((item) => item.done)) {
        gsap.ticker.remove(state.tick);
        state.tick = null;
        releaseRevealStage(state);
        state.stage = null;
    }
}

/** Sans WebGL : le masque se lève du bas vers le haut, l'image se dézoome. */
function fallback(item, state) {
    item.css = true;
    const { clip, clipEase, zoom, zoomDuration } = CASE_REVEAL.fallback;
    item.host.classList.remove(PENDING);
    const tl = gsap.timeline({ onComplete: () => finish(item) });
    tl.fromTo(item.host, { clipPath: 'inset(100% 0 0 0)' }, { clipPath: 'inset(0% 0 0 0)', duration: clip, ease: clipEase, clearProps: 'clipPath' }, 0);
    tl.fromTo(item.el, { scale: zoom }, { scale: 1, duration: zoomDuration, ease: CASE_REVEAL.ease, clearProps: 'scale' }, 0);
    state.tweens.push(tl);
}

function finish(item, stage) {
    item.done = true;
    item.host.classList.remove(PENDING);
    // Textures des vidéos : propres à l'élément (celles des images restent en cache)
    if (item.ownTexture) {
        stage?.deleteTexture(item.texture);
        item.ownTexture = false;
    }
}

/** Tout est affiché tel quel (départ de la page, changement de page). */
export function destroyCaseReveal(container) {
    const state = instances.get(container);
    if (!state) return;
    instances.delete(container);
    state.tweens.forEach((tween) => tween.kill());
    if (state.onResize) window.removeEventListener('resize', state.onResize);
    if (state.tick) gsap.ticker.remove(state.tick);
    state.items.forEach((item) => item.ownTexture && state.stage?.deleteTexture(item.texture));
    releaseRevealStage(state);
    state.stage = null;
    state.split?.revert();
    if (state.small) gsap.set(state.small, { clearProps: 'transform' });
    state.items.forEach((item) => {
        item.host.classList.remove(PENDING);
        gsap.set([item.host, item.el], { clearProps: 'clipPath,scale' });
    });
}
