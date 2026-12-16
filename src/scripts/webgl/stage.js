/**
 * Stage — petite couche WebGL sans dépendance.
 *
 * Principe : le DOM reste la source de vérité pour la mise en page. Chaque
 * "plan" est lié à un élément ; à chaque frame le stage lit son rectangle à
 * l'écran (et son opacité / sa visibilité inline) et dessine l'image au même
 * endroit, recadrée comme `object-fit: cover`. Toutes les animations GSAP qui
 * déplacent ou redimensionnent l'élément sont donc suivies automatiquement.
 *
 * Le contexte et les textures vivent dans un singleton : le canvas est
 * re-monté dans la page qui l'utilise (home, fond des pages projet). Pendant
 * une transition, la page qui arrive le reprend (`mount` avec son `owner`) ;
 * la page qui part retire seulement ses plans (`removePlane`), et `unmount`
 * ne fait rien si elle n'est plus propriétaire.
 */
import vertexSource from './shaders/plane.vert?raw';
import fragmentSource from './shaders/plane.frag?raw';
import wave from './shaders/effects/wave.glsl?raw';
import dissolve from './shaders/effects/dissolve.glsl?raw';
import halftone from './shaders/effects/halftone.glsl?raw';
import fade from './shaders/effects/fade.glsl?raw';

/** Effets de transition disponibles — ajouter un fichier .glsl et l'enregistrer ici. */
export const EFFECTS = { wave, dissolve, halftone, fade };

const MAX_DPR = 2;
const MAX_TEXTURE_SIZE = 2560;
const EDGE_PAD = 1; // px CSS autour de chaque plan, pour lisser les bords
// Chaque plan est une grille (et non un simple quad) : il peut se plier comme
// un tissu quand le carrousel défile (voir `bend` / `ripple` et plane.vert)
const GRID_X = 48;
const GRID_Y = 30;

/**
 * Phase de la vague, partagée par tous les stages (le loader a le sien) :
 * deux canvas qui se superposent pendant un fondu ondulent à l'identique.
 * Elle avance une seule fois par frame, à la vitesse demandée par le stage
 * qui dessine en premier.
 */
const waveClock = { phase: 0, time: null };

/** Grille unitaire (0..1) : sommets et indices de triangles. */
function createGrid(cols, rows) {
    const vertices = [];
    for (let y = 0; y <= rows; y++) {
        for (let x = 0; x <= cols; x++) vertices.push(x / cols, y / rows);
    }
    const indices = [];
    for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
            const a = y * (cols + 1) + x;
            const b = a + cols + 1;
            indices.push(a, a + 1, b, b, a + 1, b + 1);
        }
    }
    return { vertices: new Float32Array(vertices), indices: new Uint16Array(indices) };
}

const UNIFORMS = [
    'uRect', 'uRes', 'uSkew', 'uPad', 'uDpr', 'uTexA', 'uTexB', 'uCoverA', 'uCoverB',
    'uProgress', 'uDir', 'uTime', 'uAlpha', 'uGray', 'uDim', 'uZoomA', 'uZoomB', 'uWave', 'uWaveAmount',
    'uFabric', 'uSplit', 'uVert', 'uBend', 'uRipple', 'uClick', 'uClickAmp', 'uShiftA', 'uShiftB',
];

// Onde au clic sur une image (maquette V2) : un seul anneau part du point
// cliqué, comme une goutte sur un tissu tendu. Calculée en px d'écran, elle
// continue sur l'image qui prend le relais (fond de la page projet).
export const CLICK_WAVE = {
    duration: 1.5, // s
    amp: 0.006,    // amplitude, en hauteur d'écran : discrète
};

class Plane {
    constructor(el) {
        this.el = el;
        this.enabled = false;      // dessiné uniquement si true
        this.texture = null;       // { texture, width, height }
        this.nextTexture = null;   // cible de la transition
        this.progress = 0;         // 0 → 1
        this.direction = 1;        // +1 suivant, -1 précédent
        this.scale = 1;            // agrandissement de l'image (1 = cadrage `cover` exact)
        this.nextScale = 1;        // agrandissement de l'image entrante
        this.shift = 0;            // translation horizontale de l'image (en largeur d'image, signée)
        this.nextShift = 0;        // translation horizontale de l'image entrante
        this.wave = 0;             // vague façon tissu : 0 = image immobile, 1 = ondulation complète
        this.waveBoost = 0;        // 0 → 1 : accélère la vague (comme au milieu d'une transition)
        this.fabric = 0;           // vague en plus, en largeur d'image (changement d'échelle, défilement)
        this.split = 0;            // décalage rouge / bleu en plus, en largeur d'image
        this.bend = 0;             // flexion façon tissu (px, signé), voir plane.vert
        this.ripple = 0;           // plis sur les bords (px)
        this.vertical = false;     // la trame de transition balaie du bas vers le haut
        this.gray = 0;             // 0 couleur → 1 niveaux de gris
        this.dim = { r: 0, g: 0, b: 0, a: 0 }; // voile (rgb 0..1 + opacité)
    }
}

class Stage {
    constructor() {
        this.canvas = document.createElement('canvas');
        this.canvas.className = 'gl-stage';
        this.canvas.setAttribute('aria-hidden', 'true');

        const options = { alpha: true, antialias: false, depth: false, stencil: false, premultipliedAlpha: true };
        const gl = this.canvas.getContext('webgl2', options) || this.canvas.getContext('webgl', options);

        this.gl = gl;
        this.supported = !!gl;
        if (!gl) return;

        this.isWebGL2 = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext;
        this.planes = [];
        this.textures = new Map(); // url → Promise<{ texture, width, height }>
        this.programs = {};
        this.program = null;
        this.effect = null;
        this.skew = 0;
        // Vague (plane.frag) : la phase avance à `waveSpeed` rad/s au repos, et
        // jusqu'à `waveBoost` fois plus vite au milieu d'une transition
        this.waveSpeed = 1.7;
        this.waveBoost = 5.2;
        this.mounted = false;
        this.owner = null; // page qui a monté le canvas (voir mount / unmount)
        this.lost = false;
        this.click = null;         // onde du clic en cours : { x, y (px d'écran), t0 (ms) }
        this.onContextLost = null;
        this.width = 0;
        this.height = 0;
        this.dpr = 1;
        this._needsResize = true;
        this._signature = [];
        this._lastSignature = [];
        this._queue = [];

        gl.disable(gl.DEPTH_TEST);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); // couleurs prémultipliées
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);

        const grid = createGrid(GRID_X, GRID_Y);
        this.buffer = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
        gl.bufferData(gl.ARRAY_BUFFER, grid.vertices, gl.STATIC_DRAW);
        this.indexBuffer = gl.createBuffer();
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.indexBuffer);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, grid.indices, gl.STATIC_DRAW);
        this.indexCount = grid.indices.length;

        this.canvas.addEventListener('webglcontextlost', (event) => {
            event.preventDefault();
            this.lost = true;
            this.onContextLost?.();
        });

        this._resizeObserver = new ResizeObserver(() => {
            this._needsResize = true;
        });

        this.setEffect('wave');
    }

    // ------------------------------------------------------------------
    // Cycle de vie
    // ------------------------------------------------------------------

    /**
     * Insère le canvas (fixe, plein écran) comme premier enfant de `parent`.
     * Si une autre page l'utilisait, elle est prévenue (`releaseStage()`) :
     * elle retire ses plans et réaffiche ses <img>, pour ne jamais laisser un
     * trou à l'écran. Le canvas est vidé : il ne montre pas l'image d'avant.
     * @param {object} [owner] - qui monte le canvas ; seul lui pourra le démonter
     */
    mount(parent, owner = null) {
        if (!this.supported || this.lost) return;
        const previous = this.owner;
        this.owner = owner;
        if (previous && previous !== owner) {
            previous.releaseStage?.();
            // L'inclinaison appartient au carrousel de la page quittée
            this.skew = 0;
        }
        this._clear();
        parent.prepend(this.canvas);
        this._resizeObserver.observe(this.canvas);
        this._needsResize = true;
        this._lastSignature = [];
        this.mounted = true;
    }

    /** Retire le canvas et tous les plans, sauf si une autre page l'a repris. */
    unmount(owner = null) {
        if (!this.supported) return;
        if (owner && this.owner !== owner) return;
        this.owner = null;
        this._resizeObserver.disconnect();
        this.canvas.remove();
        this.planes = [];
        this.skew = 0;
        this.onContextLost = null;
        this.mounted = false;
    }

    /** Lance l'onde du clic depuis un point de l'écran (px CSS). */
    pulseClick(x, y) {
        this.click = { x, y, t0: performance.now() };
    }

    addPlane(el) {
        const plane = new Plane(el);
        this.planes.push(plane);
        return plane;
    }

    /** Vide le canvas (transparent) jusqu'au prochain dessin. */
    _clear() {
        const gl = this.gl;
        gl.viewport(0, 0, this.canvas.width, this.canvas.height);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        this._lastSignature = [];
    }

    removePlane(plane) {
        const index = this.planes.indexOf(plane);
        if (index >= 0) this.planes.splice(index, 1);
    }

    /** Choisit l'effet de transition (clé de EFFECTS). */
    setEffect(name) {
        if (!this.supported || this.effect === name) return;
        const effect = EFFECTS[name] ? name : 'fade';
        try {
            this.programs[effect] ||= this._createProgram(EFFECTS[effect]);
            this.program = this.programs[effect];
            this.effect = effect;
        } catch (error) {
            console.warn(`[stage] effet "${effect}" indisponible :`, error);
            if (effect !== 'fade') this.setEffect('fade');
        }
    }

    // ------------------------------------------------------------------
    // Textures
    // ------------------------------------------------------------------

    /** Charge (une seule fois par URL) une image et l'envoie au GPU. */
    loadTexture(src) {
        const url = new URL(src, window.location.href).href;
        if (!this.textures.has(url)) {
            // Une image à la fois (décodage, réduction, envoi au GPU) : une
            // dizaine en parallèle saturent le GPU et font saccader l'animation
            const promise = this._queueLoad(() => this._loadTexture(url)).catch((error) => {
                this.textures.delete(url);
                throw error;
            });
            this.textures.set(url, promise);
        }
        return this.textures.get(url);
    }

    /** Chargements de textures l'un après l'autre, dans l'ordre des demandes. */
    _queueLoad(load) {
        const run = (this._loads || Promise.resolve()).then(load);
        this._loads = run.catch(() => {});
        return run;
    }

    /** Prochaine frame libre pour un envoi de texture (une par frame, dans l'ordre). */
    _uploadSlot() {
        const slot = (this._uploads || Promise.resolve()).then(() => new Promise((resolve) => requestAnimationFrame(() => resolve())));
        this._uploads = slot;
        return slot;
    }

    async _loadTexture(url) {
        const gl = this.gl;

        const image = new Image();
        if (new URL(url).origin !== window.location.origin) image.crossOrigin = 'anonymous';
        image.decoding = 'async';
        image.src = url;
        await image.decode();

        const limit = Math.min(MAX_TEXTURE_SIZE, gl.getParameter(gl.MAX_TEXTURE_SIZE));
        const scale = Math.min(1, limit / Math.max(image.naturalWidth, image.naturalHeight));
        const width = Math.max(1, Math.round(image.naturalWidth * scale));
        const height = Math.max(1, Math.round(image.naturalHeight * scale));

        // createImageBitmap décode (et réduit si besoin) hors du thread principal
        let source = image;
        if (typeof createImageBitmap === 'function') {
            try {
                source = await createImageBitmap(
                    image,
                    scale < 1 ? { resizeWidth: width, resizeHeight: height, resizeQuality: 'high' } : undefined
                );
            } catch {
                source = image;
            }
        }

        // Envoi au GPU (et mipmaps) : un seul par frame, sinon une dizaine
        // d'images envoyées d'un coup bloquent l'animation en cours
        await this._uploadSlot();
        if (this.lost) throw new Error('WebGL context lost');

        const texture = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

        if (this.isWebGL2) {
            // WebGL2 : mipmaps et répétition miroir possibles quelle que soit la taille
            gl.generateMipmap(gl.TEXTURE_2D);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.MIRRORED_REPEAT);
        } else {
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        }

        source.close?.();

        return { texture, width: source === image ? image.naturalWidth : width, height: source === image ? image.naturalHeight : height };
    }

    // ------------------------------------------------------------------
    // Rendu
    // ------------------------------------------------------------------

    /**
     * Dessine les plans visibles. À appeler à chaque frame, après les
     * animations : rien n'est redessiné si rien n'a changé.
     * @param {number} time - secondes
     * @param {boolean} [force]
     */
    render(time = 0, force = false) {
        if (!this.mounted || this.lost || !this.program) return;

        if (this._needsResize) this._resize();
        if (!this.width || !this.height) return;

        // 1. Lecture du DOM
        const queue = this._queue;
        const signature = this._signature;
        queue.length = 0;
        signature.length = 0;
        signature.push(this.width, this.height, this.dpr, this.skew);

        let animating = false;
        let boost = 0; // 0 → 1 → 0 au fil d'une transition

        for (const plane of this.planes) {
            if (!plane.enabled || !plane.texture) continue;

            const style = plane.el.style;
            if (style.visibility === 'hidden') continue;
            const alpha = style.opacity === '' ? 1 : parseFloat(style.opacity);
            if (!(alpha > 0.002)) continue;

            const rect = plane.el.getBoundingClientRect();
            if (rect.width < 0.5 || rect.height < 0.5) continue;

            const margin = EDGE_PAD + Math.abs(this.skew) * rect.height * 0.5 + Math.abs(plane.bend) + Math.abs(plane.ripple);
            if (rect.right < -margin || rect.left > this.width + margin || rect.bottom < 0 || rect.top > this.height) continue;

            const inTransition = plane.nextTexture && plane.progress > 0 && plane.progress < 1;
            if (inTransition) animating = true;
            // Une image qui ondule change à chaque frame
            if (plane.wave > 0 || plane.fabric > 0 || plane.bend !== 0 || plane.ripple !== 0) {
                animating = true;
                if (inTransition && plane.wave > 0) boost = Math.max(boost, Math.sin(Math.PI * plane.progress));
                boost = Math.max(boost, plane.waveBoost);
            }

            queue.push(plane, rect, alpha);
            signature.push(
                rect.left, rect.top, rect.width, rect.height, alpha,
                plane.progress, plane.direction, plane.gray, plane.scale, plane.nextScale, plane.shift, plane.nextShift, plane.wave, plane.waveBoost,
                plane.dim.r, plane.dim.g, plane.dim.b, plane.dim.a,
                plane.split, plane.vertical ? 1 : 0
            );
        }

        // Phase de la vague, cumulée frame par frame pour accélérer sans à-coup
        // Onde du clic : avancement 0 → 1 (-1 : aucune)
        let click = -1;
        if (this.click) {
            click = (performance.now() - this.click.t0) / 1000 / CLICK_WAVE.duration;
            if (click >= 1) {
                this.click = null;
                click = -1;
            } else {
                animating = true;
            }
        }

        if (waveClock.time !== time) {
            const dt = waveClock.time === null ? 0 : Math.min(Math.max(time - waveClock.time, 0), 0.1);
            waveClock.time = time;
            waveClock.phase = (waveClock.phase + dt * this.waveSpeed * (1 + (this.waveBoost - 1) * boost)) % 6283.185;
        }

        // 2. Rien n'a bougé : on garde l'image précédente
        if (!force && !animating && sameArray(signature, this._lastSignature)) return;
        this._lastSignature = signature.slice();

        // 3. Dessin
        const gl = this.gl;
        const { program, uniforms } = this.program;

        gl.viewport(0, 0, this.canvas.width, this.canvas.height);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);

        gl.useProgram(program);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.indexBuffer);
        gl.enableVertexAttribArray(this.program.aPos);
        gl.vertexAttribPointer(this.program.aPos, 2, gl.FLOAT, false, 0, 0);

        gl.uniform2f(uniforms.uRes, this.width, this.height);
        gl.uniform1f(uniforms.uDpr, this.dpr);
        gl.uniform1f(uniforms.uPad, EDGE_PAD);
        gl.uniform1f(uniforms.uSkew, this.skew);
        gl.uniform1f(uniforms.uTime, time % 1000);
        gl.uniform1i(uniforms.uTexA, 0);
        gl.uniform1i(uniforms.uTexB, 1);
        gl.uniform1f(uniforms.uWave, waveClock.phase);
        gl.uniform3f(uniforms.uClick, this.click?.x ?? 0, this.click?.y ?? 0, click);
        gl.uniform1f(uniforms.uClickAmp, CLICK_WAVE.amp);

        for (let i = 0; i < queue.length; i += 3) {
            const plane = queue[i];
            const rect = queue[i + 1];
            const alpha = queue[i + 2];
            const from = plane.texture;
            const to = plane.nextTexture || from;
            const aspect = rect.width / rect.height;

            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, from.texture);
            gl.activeTexture(gl.TEXTURE1);
            gl.bindTexture(gl.TEXTURE_2D, to.texture);

            gl.uniform4f(uniforms.uRect, rect.left, rect.top, rect.width, rect.height);
            setCover(gl, uniforms.uCoverA, aspect, from);
            setCover(gl, uniforms.uCoverB, aspect, to);
            gl.uniform1f(uniforms.uProgress, plane.nextTexture ? plane.progress : 0);
            gl.uniform1f(uniforms.uDir, plane.direction);
            gl.uniform1f(uniforms.uAlpha, Math.min(1, alpha));
            gl.uniform1f(uniforms.uGray, plane.gray);
            // Échelle UV = 1 / agrandissement de l'image
            gl.uniform1f(uniforms.uWaveAmount, plane.wave);
            gl.uniform1f(uniforms.uZoomA, 1 / plane.scale);
            gl.uniform1f(uniforms.uZoomB, 1 / (plane.nextTexture ? plane.nextScale : plane.scale));
            gl.uniform4f(uniforms.uDim, plane.dim.r, plane.dim.g, plane.dim.b, plane.dim.a);
            gl.uniform1f(uniforms.uFabric, plane.fabric);
            gl.uniform1f(uniforms.uSplit, plane.split);
            gl.uniform1f(uniforms.uVert, plane.vertical ? 1 : 0);
            gl.uniform1f(uniforms.uBend, plane.bend);
            gl.uniform1f(uniforms.uRipple, plane.ripple);
            gl.uniform1f(uniforms.uShiftA, plane.shift);
            gl.uniform1f(uniforms.uShiftB, plane.nextTexture ? plane.nextShift : plane.shift);

            gl.drawElements(gl.TRIANGLES, this.indexCount, gl.UNSIGNED_SHORT, 0);
        }
    }

    /** Libère le contexte WebGL (stage créé par createStage, ex. le loader). */
    destroy() {
        this.unmount();
        this.planes = [];
        this.textures.clear();
        this.gl?.getExtension('WEBGL_lose_context')?.loseContext();
        this.supported = false;
    }

    _resize() {
        this._needsResize = false;
        this.width = this.canvas.clientWidth;
        this.height = this.canvas.clientHeight;
        this.dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);

        const bufferWidth = Math.round(this.width * this.dpr);
        const bufferHeight = Math.round(this.height * this.dpr);
        if (this.canvas.width !== bufferWidth || this.canvas.height !== bufferHeight) {
            this.canvas.width = bufferWidth;
            this.canvas.height = bufferHeight;
            this._lastSignature = []; // le buffer a été vidé : redessiner
        }
    }

    _createProgram(effectSource) {
        const gl = this.gl;
        const fragment = fragmentSource.replace('//#include <effect>', effectSource);

        const compile = (type, source) => {
            const shader = gl.createShader(type);
            gl.shaderSource(shader, source);
            gl.compileShader(shader);
            if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
                const log = gl.getShaderInfoLog(shader);
                gl.deleteShader(shader);
                throw new Error(log);
            }
            return shader;
        };

        const program = gl.createProgram();
        gl.attachShader(program, compile(gl.VERTEX_SHADER, vertexSource));
        gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fragment));
        gl.linkProgram(program);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
            throw new Error(gl.getProgramInfoLog(program));
        }

        const uniforms = {};
        UNIFORMS.forEach((name) => {
            uniforms[name] = gl.getUniformLocation(program, name);
        });

        return { program, uniforms, aPos: gl.getAttribLocation(program, 'aPos') };
    }
}

/** Échelle UV équivalente à `object-fit: cover` (centré). */
function setCover(gl, location, planeAspect, texture) {
    const imageAspect = texture.width / texture.height;
    if (planeAspect > imageAspect) {
        gl.uniform2f(location, 1, imageAspect / planeAspect);
    } else {
        gl.uniform2f(location, planeAspect / imageAspect, 1);
    }
}

function sameArray(a, b) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
        if (a[i] !== b[i]) return false;
    }
    return true;
}

/**
 * Stage indépendant, avec son propre canvas et ses textures (le loader, qui
 * se superpose à la page pendant qu'elle prend le stage partagé).
 * @returns {Stage|null}
 */
export function createStage() {
    try {
        const instance = new Stage();
        return instance.supported ? instance : null;
    } catch (error) {
        console.warn('[stage] WebGL indisponible :', error);
        return null;
    }
}

let stage;

/** Retourne le stage partagé, ou `null` si WebGL n'est pas disponible. */
export function getStage() {
    if (stage === undefined) {
        try {
            const instance = new Stage();
            stage = instance.supported ? instance : null;
        } catch (error) {
            console.warn('[stage] WebGL indisponible :', error);
            stage = null;
        }
    }
    return stage && !stage.lost ? stage : null;
}
