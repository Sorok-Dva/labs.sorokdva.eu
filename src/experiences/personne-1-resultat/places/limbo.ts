/**
 * An eye inside coloured lines, like those of a map, over a block of flats at night: a drawing after the cover of
 * the album "Лимб". The hologram of the radio and the sky of the song are the same picture.
 */
export const LIMBO = `
float hash21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash21(i), hash21(i + vec2(1, 0)), f.x), mix(hash21(i + vec2(0, 1)), hash21(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { return noise2(p) * 0.55 + noise2(p * 2.1 + 7.3) * 0.29 + noise2(p * 4.3 + 1.7) * 0.16; }
/** How far out of the lids: below 0 inside the eye. The eye is 2 wide and stands in the middle. */
float lids(vec2 p, float open) {
  float x = clamp(abs(p.x), 0.0, 1.0); float arch = pow(1.0 - x * x, 1.25);
  float upper = arch * 0.56 * open, lower = -arch * 0.42 * open;
  float up = p.y - upper, down = lower - p.y; float d = max(up, down);
  return abs(p.x) > 1.0 ? length(vec2(abs(p.x) - 1.0, p.y)) : d;
}
vec3 mapColor(float h) {
  vec3 pink = vec3(0.95, 0.16, 0.5), green = vec3(0.1, 0.78, 0.42), blue = vec3(0.12, 0.3, 0.95), violet = vec3(0.34, 0.1, 0.62);
  float k = fract(h) * 4.0;
  return k < 1.0 ? mix(violet, pink, smoothstep(0.2, 0.8, k)) : k < 2.0 ? mix(pink, blue, smoothstep(0.2, 0.8, k - 1.0)) : k < 3.0 ? mix(blue, green, smoothstep(0.2, 0.8, k - 2.0)) : mix(green, violet, smoothstep(0.2, 0.8, k - 3.0));
}
/** The eye and everything that turns around it. */
vec3 limbo(vec2 p, float time, float open, float breath, float spread) {
  float away = lids(p, max(open, 0.04));
  float far = length(p * vec2(0.8, 1.0));
  vec2 bent = p * 0.9 + vec2(fbm(p * 0.7 + time * 0.021), fbm(p * 0.7 + 9.0 - time * 0.017)) * 1.7;
  float height = max(away, 0.0) * 0.55 + fbm(bent) * 1.5 * smoothstep(0.0, 0.9, away) + breath * 0.05 - time * 0.012;
  float bands = height * 7.0;
  float edge = abs(fract(bands) - 0.5) * 2.0;
  float wide = fwidth(bands) * 2.0;
  float line = smoothstep(1.0 - 0.1 - wide, 1.0, edge);
  vec3 tint = mapColor(floor(bands + 0.5) * 0.137 + 0.1);
  vec3 color = tint * (0.085 + 0.3 * pow(edge, 3.0)) + tint * line * 0.75;
  color *= smoothstep(spread, spread * 0.55, far) * (0.55 + 0.45 * smoothstep(3.4, 0.4, far));
  float inside = smoothstep(0.012, -0.012, away) * step(0.05, open);
  if (inside > 0.0) {
    float r = length(p) / 0.36; float angle = atan(p.y, p.x);
    float fibre = noise2(vec2(angle * 9.0, r * 2.0)) * 0.6 + noise2(vec2(angle * 26.0, r * 5.0)) * 0.4;
    float pupil = 0.36 + breath * 0.12;
    vec3 iris = mix(vec3(0.62, 1.0, 0.35), vec3(0.02, 0.3, 0.16), smoothstep(pupil, 1.0, r)) * (0.35 + fibre * 1.1);
    iris *= smoothstep(pupil - 0.05, pupil + 0.07, r);
    vec3 white = vec3(0.32, 0.36, 0.38) * (1.0 - 0.62 * smoothstep(0.35, 1.0, abs(p.x)));
    white += vec3(0.5, 0.06, 0.12) * smoothstep(0.62, 0.95, noise2(vec2(p.x * 5.0, p.y * 24.0))) * 0.25 * smoothstep(0.4, 0.9, abs(p.x));
    vec3 ball = mix(iris, white, smoothstep(0.96, 1.05, r));
    ball *= 1.0 - 0.75 * smoothstep(-0.16, 0.0, away);
    ball += vec3(1.0) * smoothstep(0.075, 0.045, length(p - vec2(-0.12, 0.13))) + vec3(0.5) * smoothstep(0.04, 0.02, length(p - vec2(0.13, -0.1)));
    color = mix(color, ball, inside);
  }
  return color + vec3(0.95, 0.25, 0.5) * exp(-abs(away) * 26.0) * 0.42 * step(0.05, open);
}
`
