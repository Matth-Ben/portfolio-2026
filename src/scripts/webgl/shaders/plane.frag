precision highp float;

uniform sampler2D uTexA;   // image courante
uniform sampler2D uTexB;   // image suivante (pendant une transition)
uniform vec2 uCoverA;      // échelle UV reproduisant `object-fit: cover`
uniform vec2 uCoverB;
uniform float uZoomA;      // échelle UV de l'image courante (< 1 = agrandie)
uniform float uZoomB;      // échelle UV de l'image entrante
uniform float uProgress;   // 0 → 1 pendant une transition
uniform float uDir;        // +1 = suivant, -1 = précédent
uniform float uTime;       // secondes
uniform float uAlpha;
uniform float uGray;       // 0 = couleur, 1 = niveaux de gris
uniform vec4 uDim;         // voile coloré par-dessus l'image (rgb + opacité)
uniform vec4 uRect;
uniform float uDpr;
uniform float uWave;       // phase de la vague (avancée par le stage, accélère pendant une transition)
uniform float uWaveAmount; // 0 = image immobile, 1 = ondulation au repos
uniform float uFabric;     // amplitude de vague en plus, en largeur d'image (changement d'échelle, défilement)
uniform float uSplit;      // décalage rouge / bleu en plus, en largeur d'image
uniform float uVert;       // 1 = la trame balaie du bas vers le haut (passage au projet suivant)
uniform vec2 uRes;         // taille du viewport (px CSS)
uniform vec3 uClick;       // onde du clic : x, y (px d'écran), avancement 0 → 1 (< 0 : aucune)
uniform float uClickAmp;   // amplitude de l'onde, en hauteur d'écran
uniform float uShiftA;     // translation horizontale de l'image courante (UV) : changement de slide, glisser
uniform float uShiftB;     // translation horizontale de l'image entrante (UV)

varying vec2 vUv;
varying vec2 vPx;

vec4 fromTex(vec2 uv) {
    return texture2D(uTexA, (uv - 0.5) * uZoomA * uCoverA + 0.5 + vec2(uShiftA, 0.0));
}

vec4 toTex(vec2 uv) {
    return texture2D(uTexB, (uv - 0.5) * uZoomB * uCoverB + 0.5 + vec2(uShiftB, 0.0));
}

// Variantes floues : `bias` décale le niveau de mipmap lu (sans effet en WebGL1,
// où les textures n'ont pas de mipmaps)
vec4 fromTex(vec2 uv, float bias) {
    return texture2D(uTexA, (uv - 0.5) * uZoomA * uCoverA + 0.5 + vec2(uShiftA, 0.0), bias);
}

vec4 toTex(vec2 uv, float bias) {
    return texture2D(uTexB, (uv - 0.5) * uZoomB * uCoverB + 0.5 + vec2(uShiftB, 0.0), bias);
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

// Vague façon tissu : des plis larges, déformés par le bruit, traversent l'image
// dans le sens du dernier balayage. Très légère au repos (l'image continue de
// bouger une fois apparue), plus forte pendant une transition.
const float FABRIC_AMP = 0.008;     // amplitude des plis pendant la transition, en largeur d'image (≈ 12 px à 1440)
const float FABRIC_SHADE = 0.05;    // ombrage des plis pendant la transition (0 = aucun)
const float IDLE_AMP = 0.002;       // ondulation au repos (≈ 3 px à 1440)
const float IDLE_SHADE = 0.01;      // ombrage des plis au repos
const float RGB_SPLIT = 0.004;      // décalage rouge / bleu max pendant la transition (≈ 6 px à 1440)

// L'effet de transition est injecté ici (voir shaders/effects/*.glsl).
// Il doit définir : vec4 transition(vec2 uv, float p, float dir)
// Il peut aussi définir HAS_TRANSITION_FRONT, avec
//   float transitionFront(vec2 uv, float p, float dir) : 1 au passage du front, 0 ailleurs
//   vec4 transitionRGB(vec2 uv, float p, float dir, vec2 shift) : rouge / bleu lus décalés de ±shift
//#include <effect>

void main() {
    vec2 uv = clamp(vUv, 0.0, 1.0);
    vec4 color;

    // Plis du tissu (uWave : phase avancée en JS, pour accélérer sans à-coup)
    float n = fbm(uv * 1.8 + vec2(uTime * 0.15, -uTime * 0.1));
    float ph = (uv.x * 6.0 * uDir + uv.y * 2.5) - uWave + n * 5.0;
    vec2 fold = vec2(sin(ph), cos(ph * 0.7 + uv.y * 3.0) * 0.6);
    float idle = uWaveAmount;

    // Vague en plus (uFabric) : passage plein écran ⇄ carrousel, loader,
    // ouverture d'un projet, défilement du carrousel
    float extraShade = FABRIC_SHADE * uFabric / FABRIC_AMP;

    // Onde du clic : un seul anneau part du point cliqué, comme une goutte sur
    // un tissu tendu ; l'image est poussée le long du rayon, avec un peu d'ombre.
    // Calculée en px d'écran (unité : hauteur d'écran), pour rester continue
    // d'une image à l'autre.
    vec2 clickD = vec2(0.0);
    float clickShade = 0.0;
    if (uClick.z >= 0.0 && uClick.z < 1.0) {
        vec2 dv = (uRect.xy + vPx - uClick.xy) / uRes.y;
        float dist = length(dv);
        float x = dist - uClick.z * 1.6;              // distance au front
        float ring = exp(-x * x * 90.0);
        float fade = (1.0 - uClick.z) * (1.0 - uClick.z);
        vec2 push = (dist > 0.0001 ? dv / dist : vec2(0.0)) * ring * uClickAmp * fade;
        clickD = push * uRes.y / uRect.zw;            // en UV du plan
        clickShade = ring * fade * 0.06;
    }

    if (uProgress <= 0.0 || uProgress >= 1.0) {
        vec2 wuv = clamp(uv + fold * (IDLE_AMP * idle + uFabric) + clickD, 0.0, 1.0);
        color = uProgress <= 0.0 ? fromTex(wuv) : toTex(wuv);

        // Léger décalage rouge / bleu dans le sens du mouvement
        if (uSplit > 0.0) {
            vec2 shift = vec2(uDir * uSplit, 0.0);
            color.r = (uProgress <= 0.0 ? fromTex(wuv + shift) : toTex(wuv + shift)).r;
            color.b = (uProgress <= 0.0 ? fromTex(wuv - shift) : toTex(wuv - shift)).b;
        }

        color.rgb *= 1.0 + (IDLE_SHADE * idle + extraShade) * cos(ph) + clickShade;
    } else {
        float whole = sin(3.14159265 * uProgress); // 1 à mi-transition
#ifdef HAS_TRANSITION_FRONT
        float front = transitionFront(uv, uProgress, uDir);
#else
        float front = 0.0;
#endif
        float fabric = (0.6 * whole + 0.4 * front) * idle;
        vec2 wuv = clamp(uv + fold * (IDLE_AMP * idle + FABRIC_AMP * fabric + uFabric) + clickD, 0.0, 1.0);

#ifdef HAS_TRANSITION_FRONT
        // Léger décalage rouge / bleu dans le sens du balayage, surtout au passage du front
        float split = RGB_SPLIT * (0.4 * front + 0.6 * whole) * idle;
        color = split > 0.0
            ? transitionRGB(wuv, uProgress, uDir, vec2(uDir * split, 0.0))
            : transition(wuv, uProgress, uDir);
#else
        color = transition(wuv, uProgress, uDir);
#endif
        color.rgb *= 1.0 + (IDLE_SHADE * idle + FABRIC_SHADE * fabric + extraShade) * cos(ph) + clickShade;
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
