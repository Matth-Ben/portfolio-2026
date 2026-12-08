// "wave" — balayage liquide directionnel.
// La nouvelle image entre par le côté vers lequel on navigue, derrière un front
// ondulé ; les deux images glissent en parallaxe et s'étirent au passage du front.
vec4 transition(vec2 uv, float p, float dir) {
    const float SOFT = 0.22;      // largeur du fondu de part et d'autre du front
    const float WOBBLE = 0.3;     // amplitude de l'ondulation du front
    const float ZOOM = 0.12;      // zoom des images (le glissement reste dans cette marge)
    const float REFRACT = 0.06;   // étirement des images au passage du front
    const float SPLIT = 0.005;    // séparation RVB au passage du front

    // x = 0 sur le bord par lequel entre la nouvelle image
    float x = dir > 0.0 ? 1.0 - uv.x : uv.x;
    float n = fbm(vec2(uv.y * 2.2, uTime * 0.12)) - 0.47;

    // Position du front : hors champ à p = 0 et à p = 1
    float edge = mix(-0.5 * WOBBLE - SOFT, 1.0 + 0.5 * WOBBLE + SOFT, p);
    float reveal = 1.0 - smoothstep(edge - SOFT, edge + SOFT, x + n * WOBBLE);
    float band = 4.0 * reveal * (1.0 - reveal); // 1 au cœur du front, 0 ailleurs

    vec2 axis = vec2(dir, 0.0);

    // Image sortante : zoome et glisse dans le sens du balayage
    float zoomA = ZOOM * p;
    vec2 uvA = (uv - 0.5) * (1.0 - zoomA) + 0.5 + axis * (0.5 * zoomA + band * REFRACT);

    // Image entrante : arrive zoomée et décalée, puis se pose
    float zoomB = ZOOM * (1.0 - p);
    vec2 uvB = (uv - 0.5) * (1.0 - zoomB) + 0.5 - axis * (0.5 * zoomB + band * REFRACT);

    vec2 split = axis * band * SPLIT;
    vec3 a = vec3(fromTex(uvA + split).r, fromTex(uvA).g, fromTex(uvA - split).b);
    vec3 b = vec3(toTex(uvB + split).r, toTex(uvB).g, toTex(uvB - split).b);

    return vec4(mix(a, b, reveal), 1.0);
}
