// Un plan = un rectangle du DOM reproduit dans le canvas.
attribute vec2 aPos;   // quad unitaire (0..1)

uniform vec4 uRect;    // x, y, largeur, hauteur du rectangle (px CSS, origine en haut à gauche)
uniform vec2 uRes;     // taille du viewport (px CSS)
uniform float uSkew;   // inclinaison horizontale (tangente de l'angle)
uniform float uPad;    // marge autour du rectangle pour lisser les bords (px CSS)

varying vec2 vUv;      // 0..1 sur le rectangle (déborde légèrement dans la marge)
varying vec2 vPx;      // position dans le rectangle, en px CSS

void main() {
    vec2 size = uRect.zw + 2.0 * uPad;
    vec2 p = aPos * size - uPad;

    vUv = p / uRect.zw;
    vPx = p;

    vec2 pos = uRect.xy + p;
    pos.x += (0.5 - vUv.y) * uSkew * uRect.w; // uRect.w = hauteur

    vec2 clip = pos / uRes * 2.0 - 1.0;
    gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
}
