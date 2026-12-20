import gsap from 'gsap';
import { TEXT_SPLIT_EVENT } from './text-animations.js';

/**
 * Photo de la page À propos (maquette V2).
 *
 * Apparition : la trame de points de la home (halftone) dessine la photo du
 * haut vers le bas, sans fond entre les points, pendant qu'elle se dézoome
 * (×1,3 → 1). Le canvas s'efface ensuite et laisse la vraie <img>, identique,
 * dessous. Sortie : la même trame, à l'envers.
 *
 * Survol : quand le curseur s'approche, la photo glisse un peu vers lui et
 * s'incline ; l'image se bombe sous le curseur, de petites ondes en partent,
 * et une vague tissu légère la traverse.
 *
 * Le canvas est posé dans la figure, inclinée en CSS : il tourne avec elle.
 * Sans WebGL : rideau du haut vers le bas (clip-path) avec le même dézoom,
 * fondu en sortie, pas d'effet au survol. Mouvement réduit : fondus seuls.
 */

export const PHOTO = {
    duration: 1.5, // s : passage de la trame
    zoom: 1.3, // la photo arrive agrandie…
    zoomDuration: 2.2, // …et revient à 1 en douceur
    fade: 0.35, // s : le canvas s'efface, la vraie image prend le relais
    exit: 0.7, // s : trame à l'envers, à la sortie de la page
};

// Portée et glissement en largeur de photo (260 px et 24 px pour une photo de
// 319 px, à 1440 px de large), inclinaison en degrés
const HOVER = { near: 0.815, move: 0.075, tilt: 2.5, fabric: 0.006, rate: 4 };

// Vague tissu : vitesse au repos (rad/s), et multiplicateur au cœur de la trame
const WAVE = { speed: 1.7, boost: 5.2 };

const VERT = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
    vUv = aPos;
    gl_Position = vec4(aPos.x * 2.0 - 1.0, 1.0 - aPos.y * 2.0, 0.0, 1.0);
}`;

const FRAG = `
precision highp float;
uniform sampler2D uTex;
uniform vec2 uSize;       // taille de la photo (px CSS)
uniform vec2 uCover;      // échelle UV reproduisant object-fit: cover
uniform float uZoom;      // échelle UV (< 1 = image agrandie)
uniform float uProgress;  // trame : 0 → 1 (1 : photo pleine)
uniform float uTime;
uniform float uWave;      // phase de la vague tissu (avancée en JS)
uniform float uFabric;    // vague d'ensemble en plus (survol)
uniform vec3 uMouse;      // curseur : x, y (UV de la photo), force (0 : aucun)
uniform float uDpr;
uniform float uAlpha;
varying vec2 vUv;

// Mêmes réglages que la trame de la home (shaders/effects/halftone.glsl)
const float HT_COLUMNS = 84.0;
const float HT_BAND = 0.38;
const float HT_WOBBLE = 0.1;
const float HT_LUMA = 0.35;
const float HT_BIAS = 3.0;
const float FABRIC_AMP = 0.008;
const float FABRIC_SHADE = 0.05;
const float IDLE_AMP = 0.002;
const float IDLE_SHADE = 0.01;
const float RGB_SPLIT = 0.004;

vec3 tex(vec2 uv) { return texture2D(uTex, (uv - 0.5) * uZoom * uCover + 0.5).rgb; }
vec3 tex(vec2 uv, float bias) { return texture2D(uTex, (uv - 0.5) * uZoom * uCover + 0.5, bias).rgb; }

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
    vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) { float v = 0.0; float a = 0.5; for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.0; a *= 0.5; } return v; }

// Du haut vers le bas : 0 sur le bord haut
float htProgress(vec2 uv, float p) {
    vec2 aspect = uSize / max(uSize.x, uSize.y);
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
    vec2 uv = vUv;

    // Plis du tissu, déformés par le bruit
    float n = fbm(uv * 1.8 + vec2(uTime * 0.15, -uTime * 0.1));
    float ph = (uv.x * 6.0 + uv.y * 2.5) - uWave + n * 5.0;
    vec2 fold = vec2(sin(ph), cos(ph * 0.7 + uv.y * 3.0) * 0.6);

    // Curseur : l'image se bombe vers lui (effet loupe), de petites ondes en partent
    vec2 disp = vec2(0.0);
    float shade = 0.0;
    if (uMouse.z > 0.0) {
        vec2 asp = vec2(uSize.x / uSize.y, 1.0);
        vec2 dv = (uv - uMouse.xy) * asp;
        float d = length(dv);
        float f = exp(-d * d * 7.0);
        float ripple = sin(d * 30.0 - uTime * 4.0);
        vec2 dir = d > 0.0001 ? dv / d : vec2(0.0);
        disp = (-dv / asp * 0.09 + fold * 0.02 + dir / asp * ripple * 0.006) * f * uMouse.z;
        shade = ripple * f * uMouse.z * 0.04;
    }

    vec4 color;
    if (uProgress >= 1.0) {
        vec2 wuv = clamp(uv + fold * (IDLE_AMP + uFabric) + disp, 0.0, 1.0);
        color = vec4(tex(wuv), 1.0);
        color.rgb *= 1.0 + (IDLE_SHADE + FABRIC_SHADE * uFabric / FABRIC_AMP) * cos(ph) + shade;
    } else {
        // Trame : seuls les points de la photo sont dessinés (rien entre eux),
        // rouge et bleu lus un peu décalés au passage du front
        float h = htProgress(uv, uProgress);
        float front = 4.0 * h * (1.0 - h);
        float whole = sin(3.14159265 * uProgress);
        vec2 shift = vec2(RGB_SPLIT * (0.4 * front + 0.6 * whole), 0.0);
        float fabric = max(0.6 * whole + 0.4 * front, uFabric / FABRIC_AMP);
        vec2 wuv = clamp(uv + fold * (IDLE_AMP + FABRIC_AMP * fabric) + disp, 0.0, 1.0);

        float cell = max(uSize.x, uSize.y) / HT_COLUMNS;
        vec2 px = wuv * uSize;
        vec2 center = floor(px / cell + 0.5) * cell;
        vec2 uvC = center / uSize;
        float amount = htProgress(uvC, uProgress);
        vec4 dotC = htDot(px, center, cell, amount, tex(uvC, HT_BIAS), tex(wuv));
        float r = htDot(px, center, cell, amount, tex(uvC + shift, HT_BIAS), tex(wuv + shift)).r;
        float b = htDot(px, center, cell, amount, tex(uvC - shift, HT_BIAS), tex(wuv - shift)).b;
        color = vec4(r, dotC.g, b, dotC.a);
        color.rgb *= 1.0 + (IDLE_SHADE + FABRIC_SHADE * fabric) * cos(ph) + shade;
    }

    float alpha = uAlpha * color.a;
    gl_FragColor = vec4(color.rgb * alpha, alpha);
}`;

const UNIFORMS = ['uTex', 'uSize', 'uCover', 'uZoom', 'uProgress', 'uTime', 'uWave', 'uFabric', 'uMouse', 'uDpr', 'uAlpha'];

const prefersReducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const canHover = () => window.matchMedia?.('(hover: hover)').matches;
const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

/**
 * Canvas WebGL de la photo, posé dans `host` (il en prend toute la taille).
 * Renvoie null sans WebGL.
 */
function createStage(host, image) {
    const canvas = document.createElement('canvas');
    canvas.className = 'about-photo__canvas';
    const options = { alpha: true, antialias: false, depth: false, stencil: false, premultipliedAlpha: true };
    const gl = canvas.getContext('webgl2', options) || canvas.getContext('webgl', options);
    if (!gl) return null;
    const isGL2 = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext;

    const compile = (type, source) => {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, source);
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
        console.warn('[about-photo] shader indisponible :', error);
        gl.getExtension('WEBGL_lose_context')?.loseContext();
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
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    // Texture de la photo (mipmaps en WebGL 2 : couleur unie des points)
    const texture = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    if (isGL2) {
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    } else {
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    }
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.uniform1i(U.uTex, 0);

    let lost = false;
    canvas.addEventListener('webglcontextlost', (event) => {
        event.preventDefault();
        lost = true;
    });

    host.appendChild(canvas);

    let width = 0;
    let height = 0;
    let dpr = 1;

    /** Taille du canvas : celle de la figure (sans son inclinaison). */
    function resize() {
        const nextWidth = host.offsetWidth;
        const nextHeight = host.offsetHeight;
        const nextDpr = Math.min(window.devicePixelRatio || 1, 2);
        if (nextWidth === width && nextHeight === height && nextDpr === dpr) return;
        width = nextWidth;
        height = nextHeight;
        dpr = nextDpr;
        canvas.width = Math.max(1, Math.round(width * dpr));
        canvas.height = Math.max(1, Math.round(height * dpr));
    }

    function clear() {
        if (lost) return;
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
    }

    /**
     * @param {{ time: number, wave: number, progress: number, zoom: number, alpha: number, fabric: number, mouse: number[] }} frame
     */
    function render(frame) {
        if (lost) return;
        resize();
        clear();
        if (!width || !height || frame.alpha <= 0) return;
        const ratio = width / height;
        const imageRatio = image.naturalWidth / image.naturalHeight || ratio;
        gl.uniform2f(U.uSize, width, height);
        gl.uniform2f(U.uCover, imageRatio > ratio ? ratio / imageRatio : 1, imageRatio > ratio ? 1 : imageRatio / ratio);
        gl.uniform1f(U.uZoom, 1 / frame.zoom);
        gl.uniform1f(U.uProgress, frame.progress);
        gl.uniform1f(U.uTime, frame.time % 1000);
        gl.uniform1f(U.uWave, frame.wave);
        gl.uniform1f(U.uFabric, frame.fabric);
        gl.uniform3f(U.uMouse, frame.mouse[0], frame.mouse[1], frame.mouse[2]);
        gl.uniform1f(U.uDpr, dpr);
        gl.uniform1f(U.uAlpha, frame.alpha);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    function destroy() {
        canvas.remove();
        gl.getExtension('WEBGL_lose_context')?.loseContext();
    }

    return { render, clear, destroy };
}

class AboutPhoto {
    constructor(figure) {
        this.figure = figure;
        this.image = figure.querySelector('img');
        this.host = figure.querySelector('.about-photo__fx') || figure;
        this.reduced = prefersReducedMotion();
        this.stage = null;
        this.timeline = null;
        this.controller = new AbortController();

        // Ce que dessine le canvas
        this.mode = 'idle'; // 'reveal' | 'exit' | 'idle' (rien, ou le survol)
        this.frame = { progress: 0, zoom: 1, alpha: 0 };
        this.wave = 0;
        this.drawn = false;

        // Survol (lissé), et position du curseur (null : hors de la fenêtre)
        this.hover = { near: 0, x: 0, y: 0, rotate: 0, u: 0.5, v: 0.5 };
        this.hoverOn = false;
        this.pointer = null;

        this.tick = this.tick.bind(this);
    }

    /** Photo masquée avant l'apparition ; canvas créé une fois l'image décodée. */
    async prepare() {
        const { figure, image } = this;
        if (this.reduced) {
            gsap.set(figure, { autoAlpha: 0 });
            return;
        }
        // Masquée tout de suite : le décodage peut finir après l'affichage de la page
        gsap.set(image, { autoAlpha: 0 });
        try {
            await image.decode();
            this.stage = createStage(this.host, image);
        } catch {
            this.stage = null; // image illisible : rideau CSS
        }
        if (this.stage) {
            gsap.ticker.add(this.tick);
            this.bindPointer();
        } else {
            gsap.set(figure, { clipPath: 'inset(0% 0% 100% 0%)' });
            gsap.set(image, { autoAlpha: 1, scale: PHOTO.zoom });
        }
    }

    /** Apparition, après `delay` secondes. */
    play(delay = 0) {
        const { figure, image } = this;
        this.timeline?.kill();
        const tl = gsap.timeline({ delay });
        this.timeline = tl;

        if (this.reduced) {
            tl.to(figure, { autoAlpha: 1, duration: 0.6, ease: 'power1.out' });
            return tl;
        }

        if (!this.stage) {
            tl.to(figure, { clipPath: 'inset(0% 0% 0% 0%)', duration: 1.2, ease: 'power3.inOut' }, 0);
            tl.to(image, { scale: 1, duration: 1.8, ease: 'expo.out' }, 0);
            return tl;
        }

        const frame = this.frame;
        tl.call(() => {
            this.mode = 'reveal';
            Object.assign(frame, { progress: 0, zoom: PHOTO.zoom, alpha: 1 });
        });
        tl.to(frame, { progress: 1, duration: PHOTO.duration, ease: 'power2.inOut' }, 0);
        tl.to(frame, { zoom: 1, duration: PHOTO.zoomDuration, ease: 'power2.out' }, 0);
        // La vraie photo, identique, reprend le relais sous le canvas qui s'efface
        tl.set(image, { autoAlpha: 1 }, PHOTO.zoomDuration);
        tl.to(frame, { alpha: 0, duration: PHOTO.fade, ease: 'none' }, PHOTO.zoomDuration);
        tl.call(() => {
            this.mode = 'idle';
            this.hoverOn = canHover();
        });
        return tl;
    }

    /** Sortie de la page : la trame repart à l'envers. */
    hide() {
        const { figure, image, frame } = this;
        const revealing = this.mode === 'reveal';
        this.timeline?.kill();
        this.hoverOn = false; // la photo revient en place (lissage)
        const tl = gsap.timeline();
        this.timeline = tl;

        if (!this.stage) {
            tl.to(figure, { autoAlpha: 0, duration: 0.4, ease: 'power2.in' });
            return tl;
        }

        // Sortie pendant l'apparition : la trame repart de là où elle en est
        const from = revealing && frame.alpha >= 1 ? frame.progress : 1;
        Object.assign(frame, { progress: from, zoom: revealing ? frame.zoom : 1, alpha: 1 });
        this.mode = 'exit';
        gsap.set(image, { autoAlpha: 0 });
        tl.to(frame, { progress: 0, zoom: 1, duration: PHOTO.exit * Math.max(from, 0.3), ease: 'power2.in' });
        return tl;
    }

    bindPointer() {
        if (!canHover()) return;
        const { signal } = this.controller;
        window.addEventListener(
            'pointermove',
            (event) => {
                this.pointer = event.pointerType === 'touch' ? null : { x: event.clientX, y: event.clientY };
            },
            { signal, passive: true }
        );
        // Curseur sorti de la fenêtre
        document.addEventListener(
            'pointerout',
            (event) => {
                if (!event.relatedTarget) this.pointer = null;
            },
            { signal }
        );
    }

    /** Glissement et inclinaison vers le curseur ; position du curseur sur la photo. */
    updateHover(dt) {
        const { figure, hover, pointer } = this;
        const resting = hover.near < 0.001 && Math.abs(hover.x) < 0.01 && Math.abs(hover.y) < 0.01 && Math.abs(hover.rotate) < 0.001;
        if (resting && !(pointer && this.hoverOn)) return;

        const rect = figure.getBoundingClientRect();
        const width = figure.offsetWidth || 1;
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        let target = 0;
        let tx = 0;
        let ty = 0;
        let tr = 0;

        if (pointer) {
            // Curseur dans le repère de la photo (elle est inclinée) : UV 0 → 1
            const tilt = parseFloat(getComputedStyle(figure).getPropertyValue('--tilt')) || 0;
            const angle = (-(tilt + hover.rotate) * Math.PI) / 180;
            const mx = pointer.x - cx;
            const my = pointer.y - cy;
            const u = (mx * Math.cos(angle) - my * Math.sin(angle)) / width + 0.5;
            const v = (mx * Math.sin(angle) + my * Math.cos(angle)) / (figure.offsetHeight || 1) + 0.5;
            const follow = hover.near > 0.01 ? Math.min(1, dt * 10) : 1;
            hover.u += (u - hover.u) * follow;
            hover.v += (v - hover.v) * follow;

            if (this.hoverOn) {
                const distance = Math.max(0, Math.hypot(mx, my) - Math.max(rect.width, rect.height) / 2);
                target = Math.max(0, 1 - distance / (HOVER.near * width));
                const k = (HOVER.move * width) / Math.max(rect.width, rect.height);
                tx = mx * k * target;
                ty = my * k * target;
                tr = clamp(mx / Math.max(rect.width, 1), -1, 1) * HOVER.tilt * target;
            }
        }

        const ease = 1 - Math.exp(-dt * HOVER.rate);
        hover.near += (target - hover.near) * ease;
        hover.x += (tx - hover.x) * ease;
        hover.y += (ty - hover.y) * ease;
        hover.rotate += (tr - hover.rotate) * ease;
        figure.style.translate = `${hover.x.toFixed(2)}px ${hover.y.toFixed(2)}px`;
        figure.style.rotate = `${hover.rotate.toFixed(3)}deg`;
    }

    tick(time, deltaMs) {
        const dt = Math.min(deltaMs, 100) / 1000;
        this.updateHover(dt);

        const { frame, hover } = this;
        const transition = this.mode === 'reveal' || this.mode === 'exit';
        const boost = transition ? (frame.progress > 0 && frame.progress < 1 ? Math.sin(Math.PI * frame.progress) : 0) : hover.near * 0.6;
        this.wave = (this.wave + dt * WAVE.speed * (1 + (WAVE.boost - 1) * boost)) % 6283.185;

        const hovering = hover.near > 0.01;
        if (!transition && !hovering) {
            if (this.drawn) this.stage.clear();
            this.drawn = false;
            return;
        }

        this.stage.render({
            time,
            wave: this.wave,
            // Au survol, la photo est pleine : le canvas la redessine, déformée
            progress: transition ? frame.progress : 1,
            zoom: transition ? frame.zoom : 1,
            alpha: transition ? frame.alpha : 1,
            fabric: HOVER.fabric * hover.near,
            mouse: [hover.u, hover.v, hover.near],
        });
        this.drawn = true;
    }

    destroy() {
        this.timeline?.kill();
        this.controller.abort();
        gsap.ticker.remove(this.tick);
        this.stage?.destroy();
        this.stage = null;
    }
}

/*
 * Place de la photo d'après le titre (desktop) : dans la maquette, elle
 * commence 72px avant la fin de la 2e ligne, dont le dernier mot passe devant
 * elle (la 1re ligne ne passe que derrière son bord). Les lignes dépendent du
 * texte, de la langue et de la largeur : la photo est recalée à chaque
 * découpage du titre (TEXT_SPLIT_EVENT) et au redimensionnement. Sans titre
 * découpé, elle garde sa place CSS par défaut. Mobile : sous le titre (CSS).
 */
const PLACE = {
    width: 319, // px de la maquette : largeur de la photo, qui donne l'échelle
    overlap: 72, // px : avant la fin de la 2e ligne
    clearance: 40, // px : écart minimal avec la bande (inclinaison comprise)
};

const layouts = new WeakMap(); // conteneur Barba → AbortController

/** Bord droit du texte d'une ligne, sans l'espace qui la termine (px écran). */
function lineTextRight(line) {
    const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
    let last = null;
    let end = 0;
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const index = node.data.search(/\S\s*$/);
        if (index !== -1) {
            last = node;
            end = index + 1;
        }
    }
    if (!last) return null;
    const range = document.createRange();
    range.setStart(line, 0);
    range.setEnd(last, end);
    const rights = [...range.getClientRects()].filter((rect) => rect.width > 0).map((rect) => rect.right);
    return rights.length ? Math.max(...rights) : null;
}

/** Largeur de la bande (--sidebar-width, en rem ou en px). */
function sidebarWidth(element) {
    const value = getComputedStyle(element).getPropertyValue('--sidebar-width').trim();
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    return value.endsWith('rem') ? parseFloat(value) * rem : parseFloat(value) || 0;
}

/** Cale la photo sur la fin de la 2e ligne du titre (variable --photo-x). */
function placePhoto(section, figure) {
    const lines = section.querySelectorAll('.about-title .split-line');
    const right = lines.length > 1 ? lineTextRight(lines[1]) : null;
    if (right === null) {
        figure.style.removeProperty('--photo-x');
        return;
    }
    const unit = figure.offsetWidth / PLACE.width; // offsetWidth : sans l'inclinaison
    const max = section.clientWidth - sidebarWidth(section) - (PLACE.width + PLACE.clearance) * unit;
    const x = Math.max(0, Math.min(right - section.getBoundingClientRect().left - PLACE.overlap * unit, max));
    figure.style.setProperty('--photo-x', `${x.toFixed(1)}px`);
}

/** Suit le titre : la photo se recale à chaque nouveau découpage de ses lignes. */
function initPhotoLayout(container) {
    const section = container.querySelector('.about');
    const figure = section?.querySelector('.about-photo');
    if (!figure || layouts.has(container)) return;

    const abort = new AbortController();
    layouts.set(container, abort);
    let frame = 0;
    const update = () => {
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => {
            if (abort.signal.aborted) return;
            placePhoto(section, figure);
            // Premier calage d'un coup (photo encore cachée), les suivants
            // glissent (changement de langue, redimensionnement)
            if (!figure.classList.contains('is-placed') && figure.style.getPropertyValue('--photo-x')) {
                requestAnimationFrame(() => figure.classList.add('is-placed'));
            }
        });
    };
    abort.signal.addEventListener('abort', () => cancelAnimationFrame(frame));

    section.addEventListener(
        TEXT_SPLIT_EVENT,
        (event) => {
            if (event.target.classList?.contains('about-title')) update();
        },
        { signal: abort.signal }
    );
    window.addEventListener('resize', update, { signal: abort.signal, passive: true });
    update();
}

const instances = new WeakMap(); // conteneur Barba → AboutPhoto

/** Prépare la photo d'une page (sans effet si la page n'en a pas). */
export async function prepareAboutPhoto(container) {
    const figure = container?.querySelector('.about-photo');
    if (!figure || instances.has(container)) return;
    initPhotoLayout(container);
    const photo = new AboutPhoto(figure);
    instances.set(container, photo);
    try {
        await photo.prepare();
    } catch (error) {
        // Sans effet, la photo reste simplement visible
        console.warn('[about-photo]', error);
        photo.destroy();
        instances.delete(container);
        gsap.set([figure, photo.image], { clearProps: 'opacity,visibility,clipPath,scale' });
    }
}

/** Apparition de la photo, après `delay` secondes. */
export function playAboutPhoto(container, { delay = 0 } = {}) {
    return instances.get(container)?.play(delay);
}

/** Sortie de la photo (transition de page). */
export function hideAboutPhoto(container) {
    return instances.get(container)?.hide();
}

/** Libère le canvas et les écouteurs (page quittée). */
export function destroyAboutPhoto(container) {
    instances.get(container)?.destroy();
    instances.delete(container);
    layouts.get(container)?.abort();
    layouts.delete(container);
}
