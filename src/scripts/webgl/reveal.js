/**
 * Apparition des images d'une page projet (prototype V4) : la trame de points
 * de la home (halftone) passe de la couleur du fond à l'image, du haut vers le
 * bas, pendant que l'image se dézoome. Un canvas WebGL transparent est posé sur
 * le panneau ; chaque image est dessinée à sa place pendant son apparition,
 * puis le canvas s'efface et laisse la vraie image (identique, dessous).
 *
 * Mêmes réglages que le prototype (COVER) ; même trame que
 * shaders/effects/halftone.glsl, avec une couleur unie à la place de l'image
 * sortante.
 */

export const REVEAL = {
    duration: 1.5, // s : passage de la trame (easeInOut)
    zoom: 1.45, // l'image arrive agrandie…
    zoomDuration: 2.2, // …et revient à 1 en douceur (easeOut)
    fade: 0.35, // s : le canvas s'efface, la vraie image prend le relais
};

const VERT = `
attribute vec2 aPos;
uniform vec4 uRect;   // x, y, largeur, hauteur (px CSS, dans le canvas)
uniform vec2 uRes;    // taille du canvas (px CSS)
varying vec2 vUv;
varying vec2 vPx;     // position dans le canvas (px CSS)
void main() {
    vUv = aPos;
    vPx = uRect.xy + aPos * uRect.zw;
    vec2 clip = vPx / uRes * 2.0 - 1.0;
    gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
}`;

const FRAG = `
precision highp float;
uniform sampler2D uTex;
uniform vec2 uCover;      // échelle UV reproduisant object-fit: cover
uniform float uZoom;      // échelle UV (< 1 = image agrandie)
uniform vec3 uPaperA;     // couleur de départ (fond derrière l'image)
uniform float uProgress;  // 0 → 1
uniform float uTime;
uniform float uAlpha;
uniform vec4 uRect;
uniform float uDpr;
uniform vec4 uClip;      // cadre qui découpe l'image (maquettes) : x, y, largeur, hauteur (px CSS)
uniform float uClipR;    // rayon de ses coins (px CSS)
varying vec2 vUv;
varying vec2 vPx;

const float HT_COLUMNS = 84.0;
const float HT_BAND = 0.38;
const float HT_WOBBLE = 0.1;
const float HT_LUMA = 0.35;
const float HT_BIAS = 3.0;
const vec3 HT_PAPER = vec3(0.137); // fond entre les points — #232323

vec3 tex(vec2 uv, float bias) { return texture2D(uTex, (uv - 0.5) * uZoom * uCover + 0.5, bias).rgb; }
vec3 tex(vec2 uv) { return texture2D(uTex, (uv - 0.5) * uZoom * uCover + 0.5).rgb; }

// Distance signée à un rectangle arrondi (négative dedans)
float roundedBox(vec2 p, vec2 halfSize, float r) {
    vec2 q = abs(p) - halfSize + r;
    return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
    vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) { float v = 0.0; float a = 0.5; for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.0; a *= 0.5; } return v; }

// Du haut vers le bas : 0 sur le bord haut
float htProgress(vec2 uv, float p) {
    vec2 aspect = uRect.zw / max(uRect.z, uRect.w);
    float n = clamp((fbm(uv * aspect * 2.6 + vec2(uTime * 0.05, uTime * 0.11)) - 0.2) / 0.55, 0.0, 1.0);
    float front = p * (1.0 + HT_BAND + HT_WOBBLE);
    return clamp((front - uv.y - n * HT_WOBBLE) / HT_BAND, 0.0, 1.0);
}

vec4 htDot(vec2 px, vec2 center, float cell, float amount, vec3 tone, vec3 detail) {
    float luma = dot(tone, vec3(0.2126, 0.7152, 0.0722));
    float size = amount * mix(mix(1.0 - HT_LUMA, 1.0, luma), 1.0, smoothstep(0.5, 1.0, amount));
    float aa = 0.75 / uDpr;
    float radius = size * (cell * 0.7072 + 2.0 * aa) - aa;
    float mask = 1.0 - smoothstep(radius - aa, radius + aa, distance(px, center));
    return vec4(mix(tone, detail, smoothstep(0.3, 0.7, size)), mask);
}

void main() {
    vec2 uv = clamp(vUv, 0.0, 1.0);
    vec3 color;
    if (uProgress >= 1.0) {
        color = tex(uv);
    } else {
        vec2 size = uRect.zw;
        float cell = max(size.x, size.y) / HT_COLUMNS;
        vec2 px = uv * size;
        vec2 centerA = (floor(px / cell) + 0.5) * cell;
        vec2 centerB = floor(px / cell + 0.5) * cell;
        vec2 uvB = centerB / size;
        vec4 dotA = htDot(px, centerA, cell, 1.0 - htProgress(centerA / size, uProgress), uPaperA, uPaperA);
        vec4 dotB = htDot(px, centerB, cell, htProgress(uvB, uProgress), tex(uvB, HT_BIAS), tex(uv));
        color = HT_PAPER;
        color = mix(color, dotA.rgb, dotA.a);
        color = mix(color, dotB.rgb, dotB.a);
    }
    // Même découpe que la vraie image (coins arrondis du cadre), bord lissé
    float inside = clamp(0.5 - roundedBox(vPx - uClip.xy - uClip.zw * 0.5, uClip.zw * 0.5, uClipR) * uDpr, 0.0, 1.0);
    float alpha = uAlpha * inside;
    gl_FragColor = vec4(color * alpha, alpha);
}`;

const UNIFORMS = ['uRect', 'uRes', 'uTex', 'uCover', 'uZoom', 'uPaperA', 'uProgress', 'uTime', 'uAlpha', 'uDpr', 'uClip', 'uClipR'];

const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const easeOutCubic = (t) => 1 - (1 - t) ** 3;
const clamp01 = (v) => Math.min(Math.max(v, 0), 1);

/**
 * Canvas d'apparition, partagé par toutes les pages projet : d'une page à
 * l'autre, il passe d'un panneau à l'autre (il est découpé avec lui) en
 * gardant son contexte WebGL et les images déjà envoyées au GPU. Au passage
 * au projet suivant, l'image principale de la page qui arrive (déjà dessinée
 * dans l'aperçu) n'a ainsi rien à renvoyer : un envoi d'image bloque le
 * thread principal plusieurs dizaines de ms, l'écran se figerait.
 *
 * Une seule page dessine à la fois (`owner`) : celle qui l'a pris en dernier.
 */
let shared = null;
let generation = 0; // +1 à chaque prise du canvas par une page

/**
 * Prend le canvas d'apparition pour `owner` et le pose dans `host`.
 * Renvoie null sans WebGL.
 */
export function acquireRevealStage(host, owner) {
    if (!shared || shared.lost) {
        shared?.destroy();
        shared = createRevealStage();
    }
    if (!shared) return null;
    if (shared.owner !== owner) {
        shared.owner = owner;
        generation += 1;
        shared.purge(generation - 1); // images des deux dernières pages gardées
    }
    if (shared.canvas.parentElement !== host) host.appendChild(shared.canvas);
    return shared;
}

/** Rend le canvas (retiré de la page) si `owner` l'a encore. */
export function releaseRevealStage(owner) {
    if (!shared || shared.owner !== owner) return;
    shared.owner = null;
    shared.clear();
    shared.canvas.remove();
}

/**
 * Prépare la texture d'une image à l'avance (quand le navigateur est libre),
 * sans prendre le canvas : réduite à `maxSize` px hors du thread principal,
 * elle sera prête quand l'image apparaîtra.
 */
export async function warmRevealTexture(img, maxSize = 2048) {
    if (!shared || shared.lost) {
        shared?.destroy();
        shared = createRevealStage();
    }
    if (!shared || !img) return;
    await shared.warm(img, maxSize);
}

/** Canvas et contexte WebGL (créés une seule fois). */
function createRevealStage() {
    const canvas = document.createElement('canvas');
    canvas.className = 'reveal-stage';
    canvas.setAttribute('aria-hidden', 'true');
    const options = { alpha: true, antialias: false, depth: false, stencil: false, premultipliedAlpha: true };
    const gl = canvas.getContext('webgl2', options) || canvas.getContext('webgl', options);
    if (!gl) return null;
    const isGL2 = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext;

    const compile = (type, src) => {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, src);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
        return shader;
    };
    const program = gl.createProgram();
    try {
        gl.attachShader(program, compile(gl.VERTEX_SHADER, VERT));
        gl.attachShader(program, compile(gl.FRAGMENT_SHADER, FRAG));
        gl.linkProgram(program);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    } catch (error) {
        console.warn('[reveal] shader indisponible :', error);
        return null;
    }
    gl.useProgram(program);
    const U = {};
    UNIFORMS.forEach((name) => {
        U[name] = gl.getUniformLocation(program, name);
    });
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    const aPos = gl.getAttribLocation(program, 'aPos');
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
    gl.uniform1i(U.uTex, 0);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    let width = 0;
    let height = 0;
    let dpr = 1;
    let lost = false;
    canvas.addEventListener('webglcontextlost', (event) => {
        event.preventDefault();
        lost = true;
    });

    /** Textures des images, par adresse : { texture, w, h, used } (used : génération). */
    const cache = new Map();
    const keyOf = (img) => img.currentSrc || img.src;

    /** Texture d'une image (ou de l'image courante d'une vidéo). */
    function upload(source, texture = null) {
        const t = texture || gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        if (isGL2 && source.tagName !== 'VIDEO') {
            gl.generateMipmap(gl.TEXTURE_2D);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        } else {
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        }
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        return t;
    }

    /**
     * Dessine les images en cours d'apparition.
     * @param {number} time - secondes
     * @param {Array<{ rect: DOMRect, texture: WebGLTexture, w: number, h: number, t: number, paper: number[], rise?: { alpha: number, offset: number }, clip?: { left: number, top: number, width: number, height: number, radius: number } }>} items
     *        t    : secondes depuis le début de l'apparition
     *        rise : pas de trame, l'image monte en fondu (offset : part de la hauteur du cadre)
     *        clip : cadre qui découpe l'image, en coordonnées de la page (sinon : l'image elle-même)
     */
    function render(time, items) {
        if (lost) return;
        const box = canvas.getBoundingClientRect();
        const nextDpr = Math.min(window.devicePixelRatio || 1, 2);
        if (box.width !== width || box.height !== height || nextDpr !== dpr) {
            width = box.width;
            height = box.height;
            dpr = nextDpr;
            canvas.width = Math.max(1, Math.round(width * dpr));
            canvas.height = Math.max(1, Math.round(height * dpr));
        }
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        if (!items.length) return;

        gl.uniform2f(U.uRes, width, height);
        gl.uniform1f(U.uDpr, dpr);
        gl.uniform1f(U.uTime, time % 1000);
        for (const item of items) {
            const { rect } = item;
            const x = rect.left - box.left;
            const y = rect.top - box.top + (item.rise ? item.rise.offset * (item.clip?.height ?? rect.height) : 0);
            if (y > height || y + rect.height < 0) continue;
            const progress = item.rise ? 1 : easeInOut(clamp01(item.t / REVEAL.duration));
            const zoom = item.rise ? 1 : REVEAL.zoom + (1 - REVEAL.zoom) * easeOutCubic(clamp01(item.t / REVEAL.zoomDuration));
            const alpha = item.rise ? item.rise.alpha : 1 - clamp01((item.t - REVEAL.zoomDuration) / REVEAL.fade);
            gl.uniform4f(U.uRect, x, y, rect.width, rect.height);
            const ra = rect.width / rect.height;
            const ia = item.w / item.h;
            gl.uniform2f(U.uCover, ia > ra ? ra / ia : 1, ia > ra ? 1 : ia / ra);
            gl.uniform1f(U.uZoom, 1 / zoom);
            gl.uniform3f(U.uPaperA, item.paper[0], item.paper[1], item.paper[2]);
            gl.uniform1f(U.uProgress, progress);
            gl.uniform1f(U.uAlpha, alpha);
            const clip = item.clip || { left: rect.left, top: rect.top, width: rect.width, height: rect.height, radius: 0 };
            gl.uniform4f(U.uClip, clip.left - box.left, clip.top - box.top, clip.width, clip.height);
            gl.uniform1f(U.uClipR, Math.min(clip.radius, clip.width / 2, clip.height / 2));
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, item.texture);
            gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        }
    }

    /**
     * Texture d'une image, envoyée une seule fois (cache par adresse).
     * @returns {{ texture: WebGLTexture, w: number, h: number }}
     */
    function imageTexture(img) {
        const key = keyOf(img);
        let entry = cache.get(key);
        if (!entry) {
            entry = { texture: upload(img), w: img.naturalWidth, h: img.naturalHeight };
            cache.set(key, entry);
        }
        entry.used = generation;
        return entry;
    }

    /** Texture préparée à l'avance, depuis une image réduite hors du thread principal. */
    async function warm(img, maxSize) {
        const key = keyOf(img);
        if (!key || cache.has(key)) return;
        if (!img.complete || !img.naturalWidth) await img.decode();
        if (cache.has(keyOf(img)) || lost) return;
        const w = img.naturalWidth;
        const h = img.naturalHeight;
        const scale = Math.min(1, maxSize / Math.max(w, h));
        let source = img;
        if (typeof createImageBitmap === 'function') {
            try {
                source = await createImageBitmap(img, scale < 1 ? { resizeWidth: Math.round(w * scale), resizeHeight: Math.round(h * scale), resizeQuality: 'high' } : undefined);
            } catch {
                source = img;
            }
        }
        if (cache.has(key) || lost) return;
        // Proportions de l'image d'origine (le recadrage « cover » en dépend)
        cache.set(key, { texture: upload(source), w, h, used: generation });
        source.close?.();
    }

    /** Libère les textures que les pages récentes n'utilisent plus. */
    function purge(minUsed) {
        cache.forEach((entry, key) => {
            if (entry.used >= minUsed) return;
            gl.deleteTexture(entry.texture);
            cache.delete(key);
        });
    }

    function deleteTexture(texture) {
        if (texture && !lost) gl.deleteTexture(texture);
    }

    function clear() {
        if (lost) return;
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
    }

    function destroy() {
        canvas.remove();
        cache.clear();
        gl.getExtension('WEBGL_lose_context')?.loseContext();
    }

    return {
        canvas,
        owner: null,
        upload,
        imageTexture,
        warm,
        purge,
        deleteTexture,
        clear,
        render,
        destroy,
        get lost() {
            return lost;
        },
    };
}
