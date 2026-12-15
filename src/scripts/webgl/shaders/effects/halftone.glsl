// "halftone" — trame de points.
// Au passage du front, l'image sortante se décompose en points qui rétrécissent
// pendant que ceux de l'image entrante grossissent dans les interstices, jusqu'à
// fusionner. Les deux trames sont décalées d'une demi-cellule : à luminosité
// égale leurs points restent tangents, le fond n'apparaît que dans les creux.

const float HT_COLUMNS = 84.0;      // nombre de points sur le grand côté de l'image
// Zone animée, en largeurs d'image.
// HT_BAND : largeur de la bande où les points se transforment. On en perçoit
// environ 85 % (aux deux extrémités les points sont trop petits pour se voir),
// soit un tiers de l'image avec 0.38 : à mi-parcours on voit la nouvelle image
// d'un côté, l'ancienne de l'autre, et la trame entre les deux.
// HT_WOBBLE : amplitude des ondulations du front.
// Chaque point se transforme pendant HT_BAND / (1 + HT_BAND + HT_WOBBLE) de la durée.
const float HT_BAND = 0.38;
const float HT_WOBBLE = 0.1;
const float HT_LUMA = 0.35;         // poids de la luminosité dans la taille des points (0 = uniformes)
const float HT_ZOOM = 0.0;          // zoom des images pendant le passage (0 = aucun, 0.06 = léger)
const float HT_BIAS = 3.0;          // flou de la couleur unie d'un point (niveaux de mipmap)
const vec3 HT_PAPER = vec3(0.137);  // fond entre les points — #232323, le fond du site

// Avancement local de la transition : 0 = image sortante, 1 = image entrante.
// Évalué au centre des points, pour que chaque point reste un disque net.
float htProgress(vec2 uv, float p, float dir) {
    vec2 aspect = uRect.zw / max(uRect.z, uRect.w);
    // 0 sur le bord par lequel entre la nouvelle image (le bas si uVert = 1)
    float x = uVert > 0.5 ? 1.0 - uv.y : (dir > 0.0 ? 1.0 - uv.x : uv.x);
    // fbm vaut le plus souvent entre 0.2 et 0.75 : ramené sur [0, 1]
    float n = clamp((fbm(uv * aspect * 2.6 + vec2(uTime * 0.05, uTime * 0.11)) - 0.2) / 0.55, 0.0, 1.0);

    // Position du front : il part du bord d'entrée à p = 0 et a dépassé le bord
    // opposé d'une largeur de bande à p = 1, sans temps mort ni au début ni à la fin
    float front = p * (1.0 + HT_BAND + HT_WOBBLE);

    // Le rayon évolue à vitesse constante derrière le front : la surface du
    // point (rayon²) démarre et finit donc déjà en douceur
    return clamp((front - x - n * HT_WOBBLE) / HT_BAND, 0.0, 1.0);
}

// Un point de trame : rgb = couleur, a = couverture du pixel.
// amount : 0 = point absent, 1 = la cellule est entièrement couverte
// tone   : couleur moyenne de l'image au centre du point
// detail : couleur de l'image sur ce pixel
vec4 htDot(vec2 px, vec2 center, float cell, float amount, vec3 tone, vec3 detail) {
    // Comme une trame d'imprimerie : points plus petits dans les zones sombres,
    // tant qu'ils sont isolés
    float luma = dot(tone, vec3(0.2126, 0.7152, 0.0722));
    float size = amount * mix(mix(1.0 - HT_LUMA, 1.0, luma), 1.0, smoothstep(0.5, 1.0, amount));

    // 0.7072 = demi-diagonale de la cellule : à size = 1 le disque la recouvre
    float aa = 0.75 / uDpr; // lissage d'un pixel écran
    float radius = size * (cell * 0.7072 + 2.0 * aa) - aa;
    float mask = 1.0 - smoothstep(radius - aa, radius + aa, distance(px, center));

    // Couleur unie tant que le point est petit, image réelle avant que les
    // points ne se rejoignent
    vec3 color = mix(tone, detail, smoothstep(0.3, 0.7, size));
    return vec4(color, mask);
}

vec4 transition(vec2 uv, float p, float dir) {
    vec2 size = uRect.zw; // px CSS : les points restent ronds quel que soit le format
    float cell = max(size.x, size.y) / HT_COLUMNS;
    vec2 px = uv * size;

    // Deux trames décalées d'une demi-cellule
    vec2 centerA = (floor(px / cell) + 0.5) * cell;
    vec2 centerB = floor(px / cell + 0.5) * cell;
    vec2 uvA = centerA / size;
    vec2 uvB = centerB / size;

    // L'image sortante s'approche, l'image entrante se pose
    float zoomA = 1.0 - HT_ZOOM * p;
    float zoomB = 1.0 - HT_ZOOM * (1.0 - p);

    vec4 dotA = htDot(
        px, centerA, cell, 1.0 - htProgress(uvA, p, dir),
        fromTex((uvA - 0.5) * zoomA + 0.5, HT_BIAS).rgb,
        fromTex((uv - 0.5) * zoomA + 0.5).rgb
    );
    vec4 dotB = htDot(
        px, centerB, cell, htProgress(uvB, p, dir),
        toTex((uvB - 0.5) * zoomB + 0.5, HT_BIAS).rgb,
        toTex((uv - 0.5) * zoomB + 0.5).rgb
    );

    vec3 color = HT_PAPER;
    color = mix(color, dotA.rgb, dotA.a);
    color = mix(color, dotB.rgb, dotB.a);
    return vec4(color, 1.0);
}

// Vague (plane.frag) : position du front, et trame avec décalage rouge / bleu
#define HAS_TRANSITION_FRONT

float transitionFront(vec2 uv, float p, float dir) {
    float h = htProgress(uv, p, dir);
    return 4.0 * h * (1.0 - h); // 1 au cœur du front, 0 ailleurs
}

// Même trame que transition(), mais les canaux rouge et bleu sont lus décalés
// de ±shift. Les masques des points ne sont calculés qu'une fois.
vec4 transitionRGB(vec2 uv, float p, float dir, vec2 shift) {
    vec2 size = uRect.zw;
    float cell = max(size.x, size.y) / HT_COLUMNS;
    vec2 px = uv * size;
    vec2 centerA = (floor(px / cell) + 0.5) * cell;
    vec2 centerB = floor(px / cell + 0.5) * cell;
    vec2 uvA = centerA / size;
    vec2 uvB = centerB / size;
    float amA = 1.0 - htProgress(uvA, p, dir);
    float amB = htProgress(uvB, p, dir);

    vec4 dotA = htDot(px, centerA, cell, amA, fromTex(uvA, HT_BIAS).rgb, fromTex(uv).rgb);
    vec4 dotB = htDot(px, centerB, cell, amB, toTex(uvB, HT_BIAS).rgb, toTex(uv).rgb);
    vec3 rA = htDot(px, centerA, cell, amA, fromTex(uvA + shift, HT_BIAS).rgb, fromTex(uv + shift).rgb).rgb;
    vec3 bA = htDot(px, centerA, cell, amA, fromTex(uvA - shift, HT_BIAS).rgb, fromTex(uv - shift).rgb).rgb;
    vec3 rB = htDot(px, centerB, cell, amB, toTex(uvB + shift, HT_BIAS).rgb, toTex(uv + shift).rgb).rgb;
    vec3 bB = htDot(px, centerB, cell, amB, toTex(uvB - shift, HT_BIAS).rgb, toTex(uv - shift).rgb).rgb;
    dotA.rgb = vec3(rA.r, dotA.g, bA.b);
    dotB.rgb = vec3(rB.r, dotB.g, bB.b);

    vec3 color = HT_PAPER;
    color = mix(color, dotA.rgb, dotA.a);
    color = mix(color, dotB.rgb, dotB.a);
    return vec4(color, 1.0);
}
