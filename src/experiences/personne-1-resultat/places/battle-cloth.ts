/**
 * How the shirt gives way to the arms that move in it. The bones carry it first, as if it were made of wood; then each point
 * is moved by a formula that only depends on where the arms are: the same pose always has the same creases.
 *
 * `uLimbs` holds the shoulder, the elbow and the wrist of the left arm, then of the right one; `uTrunk` the middle of the
 * chest, what is on its left, and what is ahead of it.
 */
export const CLOTH = `uniform vec3 uLimbs[6], uTrunk[3];
// The flesh of an arm and the thickness of the cloth
const float ARM = 0.056, FORE = 0.058;

/** From the outside of the chest to the middle of it. */
vec3 inwardAt(vec3 p) { vec3 from = p - uTrunk[0]; return -normalize(uTrunk[1] * dot(from, uTrunk[1]) / 0.04 + uTrunk[2] * dot(from, uTrunk[2]) / 0.0196 + 1e-5); }

/** The sleeve: it rests on the arm, hangs under it, and gathers in the crook when the elbow bends. */
vec3 sleeve(vec3 p, float held, vec3 shoulder, vec3 elbow, vec3 wrist) {
  float size = distance(shoulder, elbow); vec3 along = (elbow - shoulder) / size, fore = normalize(wrist - elbow);
  float up = dot(elbow - p, along); vec3 out_ = p - elbow + along * up;
  float loose = smoothstep(0.95, 0.5, up / size) * smoothstep(0.5, 1.0, held);
  float round_ = length(out_), slack = max(0.0, round_ - ARM);
  out_ *= 1.0 - 0.5 * loose * slack / max(round_, 1e-4); slack *= 1.0 - 0.5 * loose;
  out_ += (vec3(0.0, -1.0, 0.0) + along * along.y) * slack * loose * 0.8;
  // It is flat on the side of the chest.
  vec3 chest = inwardAt(elbow - along * up); chest = normalize(chest - along * dot(chest, along) + 1e-5); out_ -= chest * loose * 0.85 * max(0.0, dot(out_, chest) - ARM);
  // The crook: nothing goes past the forearm, what is too long is gathered above it.
  float open = -dot(along, fore); vec3 ahead = fore + along * open; float bent = max(length(ahead), 0.3); ahead = normalize(ahead + 1e-5); vec3 across = cross(along, ahead);
  float x = dot(out_, ahead), side = dot(out_, across) / FORE; float front = smoothstep(-0.02, 0.035, x) * loose;
  float tight = front * smoothstep(-0.5, 0.3, open) * 0.6 * max(0.0, x - ARM); out_ -= ahead * tight; x -= tight;
  float rise = max(0.0, (FORE * (1.0 - 0.5 * side * side) + x * open) / bent) * front, top = 0.92 * size;
  if (up < top) up += min(rise, 0.8 * top) * (top - up) / top;
  return elbow - along * up + out_;
}

/** The body of the shirt: an arm that leans on it leaves a hollow. */
vec3 yielding(vec3 p, float free) {
  vec3 inward = inwardAt(p); float push = 0.0;
  for (int i = 0; i < 4; i++) {
    vec3 shoulder = uLimbs[(i / 2) * 3], elbow = uLimbs[(i / 2) * 3 + 1], wrist = uLimbs[(i / 2) * 3 + 2];
    vec3 a = i % 2 == 0 ? mix(shoulder, elbow, 0.22) : elbow, b = i % 2 == 0 ? elbow : wrist + (wrist - elbow) * 0.1;
    vec3 way = b - a, flat_ = way - inward * dot(way, inward); float t = clamp(dot(p - a, flat_) / max(dot(flat_, flat_), 1e-5), 0.0, 1.0);
    vec3 off = p - a - way * t; float deep = dot(off, inward), side = length(off - inward * deep); float girth = i % 2 == 0 ? 0.07 : mix(0.066, 0.045, t);
    float need = girth * (1.0 - 0.5 * side * side / (girth * girth)) - deep; 
    // Only from the side where the arm is
    vec3 there = a + way * t - uTrunk[0]; there -= cross(uTrunk[2], uTrunk[1]) * dot(there, cross(uTrunk[2], uTrunk[1]));
    float faces = smoothstep(0.3, 0.75, -dot(normalize(there), inward)); 
    // The hollow has soft edges
    need = 0.5 * (need + sqrt(need * need + 0.0009)) * smoothstep(-0.07, -0.01, need); push = max(push, need * faces * smoothstep(0.2, 0.13, need));
  }
  return p + inward * push * free;
}

vec3 dress(vec3 p, float held, int arm) {
  vec3 q = held < 0.999 ? yielding(p, 1.0 - held) : p;
  return held > 0.0 ? mix(q, sleeve(p, held, uLimbs[arm], uLimbs[arm + 1], uLimbs[arm + 2]), smoothstep(0.0, 0.6, held)) : q;
}
`
