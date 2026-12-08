// "fade" — fondu enchaîné simple (utilisé avec prefers-reduced-motion).
vec4 transition(vec2 uv, float p, float dir) {
    return mix(fromTex(uv), toTex(uv), p);
}
