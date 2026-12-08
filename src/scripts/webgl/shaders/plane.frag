precision highp float;

uniform sampler2D uTexA;   // image courante
uniform sampler2D uTexB;   // image suivante (pendant une transition)
uniform vec2 uCoverA;      // échelle UV reproduisant `object-fit: cover`
uniform vec2 uCoverB;
uniform float uProgress;   // 0 → 1 pendant une transition
uniform float uDir;        // +1 = suivant, -1 = précédent
uniform float uTime;       // secondes
uniform float uAlpha;
uniform float uGray;       // 0 = couleur, 1 = niveaux de gris
uniform vec4 uDim;         // voile coloré par-dessus l'image (rgb + opacité)
uniform vec4 uRect;
uniform float uDpr;

varying vec2 vUv;
varying vec2 vPx;

vec4 fromTex(vec2 uv) {
    return texture2D(uTexA, (uv - 0.5) * uCoverA + 0.5);
}

vec4 toTex(vec2 uv) {
    return texture2D(uTexB, (uv - 0.5) * uCoverB + 0.5);
}

// Variantes floues : `bias` décale le niveau de mipmap lu (sans effet en WebGL1,
// où les textures n'ont pas de mipmaps)
vec4 fromTex(vec2 uv, float bias) {
    return texture2D(uTexA, (uv - 0.5) * uCoverA + 0.5, bias);
}

vec4 toTex(vec2 uv, float bias) {
    return texture2D(uTexB, (uv - 0.5) * uCoverB + 0.5, bias);
}

float hash(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
}

float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
        mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
        mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
        u.y
    );
}

// Bruit fractal, valeurs dans [0, ~0.94], moyenne ~0.47
float fbm(vec2 p) {
    float value = 0.0;
    float amplitude = 0.5;
    for (int i = 0; i < 4; i++) {
        value += amplitude * noise(p);
        p *= 2.0;
        amplitude *= 0.5;
    }
    return value;
}

// L'effet de transition est injecté ici (voir shaders/effects/*.glsl).
// Il doit définir : vec4 transition(vec2 uv, float p, float dir)
//#include <effect>

void main() {
    vec2 uv = clamp(vUv, 0.0, 1.0);

    vec4 color;
    if (uProgress <= 0.0) {
        color = fromTex(uv);
    } else if (uProgress >= 1.0) {
        color = toTex(uv);
    } else {
        color = transition(uv, uProgress, uDir);
    }

    // Mêmes coefficients que le filtre CSS grayscale()
    float luma = dot(color.rgb, vec3(0.2126, 0.7152, 0.0722));
    color.rgb = mix(color.rgb, vec3(luma), uGray);
    color.rgb = mix(color.rgb, uDim.rgb, uDim.a);

    // Bords lissés sur un pixel écran (remplace le MSAA)
    vec2 d = min(vPx, uRect.zw - vPx);
    float edge = clamp(min(d.x, d.y) * uDpr + 0.5, 0.0, 1.0);

    float alpha = uAlpha * edge;
    gl_FragColor = vec4(color.rgb * alpha, alpha);
}
