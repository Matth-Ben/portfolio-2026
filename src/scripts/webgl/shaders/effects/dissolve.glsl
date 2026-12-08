// "dissolve" — fondu organique : les images se déforment et se mélangent
// selon un bruit fractal, sans direction marquée.
vec4 transition(vec2 uv, float p, float dir) {
    const float SOFT = 0.18;
    const float STRENGTH = 0.25;

    float n = fbm(uv * 3.0 + vec2(0.0, uTime * 0.05));
    vec2 offset = vec2(n - 0.47) * vec2(dir, 0.35) * STRENGTH;

    float threshold = mix(-SOFT, 1.0 + SOFT, p);
    float reveal = smoothstep(n - SOFT, n + SOFT, threshold);

    vec4 a = fromTex(uv + offset * p);
    vec4 b = toTex(uv - offset * (1.0 - p));

    return mix(a, b, reveal);
}
