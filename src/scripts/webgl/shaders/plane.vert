// Un plan = un rectangle du DOM reproduit dans le canvas.
attribute vec2 aPos;   // grille unitaire (0..1), assez fine pour plier l'image

uniform vec4 uRect;    // x, y, largeur, hauteur du rectangle (px CSS, origine en haut à gauche)
uniform vec2 uRes;     // taille du viewport (px CSS)
uniform float uSkew;   // inclinaison horizontale (tangente de l'angle)
uniform float uPad;    // marge autour du rectangle pour lisser les bords (px CSS)
uniform float uBend;   // flexion de l'image (px, signé) : son milieu traîne derrière le mouvement
uniform float uRipple; // ondulation des bords (px)
uniform float uWave;   // phase de la vague tissu (avancée par le stage)

varying vec2 vUv;      // 0..1 sur le rectangle (déborde légèrement dans la marge)
varying vec2 vPx;      // position dans le rectangle, en px CSS

const float PI = 3.14159265;

void main() {
    vec2 size = uRect.zw + 2.0 * uPad;
    vec2 p = aPos * size - uPad;

    vUv = p / uRect.zw;
    vPx = p;

    vec2 pos = uRect.xy + p;
    pos.x += (0.5 - vUv.y) * uSkew * uRect.w; // uRect.w = hauteur

    // Tissu (défilement du carrousel, bande du loader) : l'image se plie comme
    // une toile tirée sur le côté. Le milieu (en hauteur) traîne derrière les
    // bords haut et bas, et des plis courent le long de l'image.
    if (uBend != 0.0 || uRipple != 0.0) {
        vec2 uv = clamp(vUv, 0.0, 1.0);
        float bow = sin(PI * uv.y);
        pos.x += uBend * bow * (0.75 + 0.25 * sin(PI * uv.x));
        pos.y += uRipple * sin(uv.x * 7.5 - uWave * 1.6) * (0.5 + 0.5 * bow);
        pos.x += uRipple * 0.6 * sin(uv.y * 5.0 + uv.x * 2.0 - uWave * 1.3);
    }

    vec2 clip = pos / uRes * 2.0 - 1.0;
    gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
}
