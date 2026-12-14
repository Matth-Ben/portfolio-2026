// Un plan = un rectangle du DOM reproduit dans le canvas.
attribute vec2 aPos;   // quad unitaire (0..1)

uniform vec4 uRect;    // x, y, largeur, hauteur du rectangle (px CSS, origine en haut à gauche)
uniform vec2 uRes;     // taille du viewport (px CSS)
uniform float uSkew;   // inclinaison horizontale (tangente de l'angle)
uniform float uPad;    // marge autour du rectangle pour lisser les bords (px CSS)
uniform float uTime;   // secondes
uniform float uFlow;      // vitesse normalisée du défilement (-1 → 1, positif vers la droite)
uniform float uFlowBend;  // courbure max, en largeur d'image
uniform float uFlowWave;  // amplitude max des vagues, en hauteur d'image

varying vec2 vUv;      // 0..1 sur le rectangle (déborde légèrement dans la marge)
varying vec2 vPx;      // position dans le rectangle, en px CSS
varying float vFlowShade; // pente des vagues (-1 → 1), pour l'ombrage des plis

const float PI = 3.14159265;
const float FLOW_WAVES = 1.25;   // nombre de vagues sur la largeur d'une image
const float FLOW_SPEED = 7.0;    // vitesse de déplacement des vagues (rad/s)

void main() {
    vec2 size = uRect.zw + 2.0 * uPad;
    vec2 p = aPos * size - uPad;

    vUv = p / uRect.zw;
    vPx = p;

    vec2 pos = uRect.xy + p;
    pos.x += (0.5 - vUv.y) * uSkew * uRect.w; // uRect.w = hauteur

    // Défilement du carrousel (molette, glisser) : l'image se courbe, son
    // milieu restant en arrière du mouvement, et des vagues la parcourent
    // dans le sens du défilement, d'autant plus fortes qu'il est rapide
    vFlowShade = 0.0;
    if (uFlow != 0.0) {
        vec2 uv = clamp(vUv, 0.0, 1.0);
        float amount = abs(uFlow);
        pos.x -= uFlow * uFlowBend * uRect.z * sin(PI * uv.y);

        float phase = uv.x * 2.0 * PI * FLOW_WAVES - sign(uFlow) * uTime * FLOW_SPEED + uv.y * 1.5;
        pos.y += amount * uFlowWave * uRect.w * sin(phase);
        pos.x += uFlow * uFlowWave * 0.5 * uRect.w * sin(uv.y * 2.0 * PI + uTime * FLOW_SPEED * 0.6);
        vFlowShade = amount * cos(phase);
    }

    vec2 clip = pos / uRes * 2.0 - 1.0;
    gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
}
