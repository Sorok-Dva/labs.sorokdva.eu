import type { Descent } from "./descent.ts"
import { createPetalField, FIELD, type Flower } from "./flower.ts"
import { invert } from "./similarity.ts"

/** Ancestors drawn around the current flower. The oldest one fades out as the visitor leaves it behind. */
const ANCESTORS = 3

const VERTEX = `#version 300 es
in vec2 position; void main() { gl_Position = vec4(position, 0.0, 1.0); }`

const FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D petal;
uniform vec2 size;
uniform vec4 frame;       // screen to flower: a, b, tx, ty
uniform float pixel;      // size of a pixel in the first frame
uniform float firstFloor;
uniform float firstAlpha;
uniform float count;
uniform vec4 copies;      // heart, tip, bud, reach of the buds
uniform float radius;
uniform float time;
uniform float grown;
out vec4 color;

const float TAU = 6.2831853;
const vec4 BOX = vec4(${FIELD.left.toFixed(3)}, 0.0, ${FIELD.right.toFixed(3)}, ${FIELD.top.toFixed(3)});

vec2 turn(vec2 p, float angle) { float c = cos(angle), s = sin(angle); return vec2(c * p.x - s * p.y, s * p.x + c * p.y); }

vec4 field(vec2 p) {
  vec2 inside = clamp(p, BOX.xy, BOX.zw);
  vec4 data = texture(petal, (inside - BOX.xy) / (BOX.zw - BOX.xy));
  data.x += distance(p, inside);
  return data;
}

vec3 palette(int slot, int floorIndex) {
  int i = floorIndex % 6;
  // Front petals, back petals, edge of the petals. One season per floor.
  if (slot == 0) return i == 0 ? vec3(1.0, 0.36, 0.28) : i == 1 ? vec3(1.0, 0.74, 0.36) : i == 2 ? vec3(0.99, 0.93, 0.82) : i == 3 ? vec3(0.42, 0.72, 1.0) : i == 4 ? vec3(0.17, 0.2, 0.56) : vec3(0.44, 0.06, 0.24);
  if (slot == 1) return i == 0 ? vec3(0.5, 0.05, 0.2) : i == 1 ? vec3(0.9, 0.28, 0.2) : i == 2 ? vec3(1.0, 0.6, 0.26) : i == 3 ? vec3(0.86, 0.9, 0.95) : i == 4 ? vec3(0.25, 0.5, 0.86) : vec3(0.14, 0.03, 0.14);
  return i == 0 ? vec3(1.0, 0.83, 0.55) : i == 1 ? vec3(0.45, 0.05, 0.16) : i == 2 ? vec3(0.93, 0.32, 0.24) : i == 3 ? vec3(0.06, 0.16, 0.38) : i == 4 ? vec3(1.0, 0.8, 0.5) : vec3(1.0, 0.45, 0.36);
}

/** Lays one petal over what is already there, like cut paper: shadow, body, rim. */
void lay(inout vec3 base, vec4 data, vec3 body, vec3 rim, vec2 slope, float px, float alpha, float shade) {
  float d = data.x;
  base *= 1.0 - alpha * 0.5 * exp(-max(d, 0.0) * 13.0) * shade;
  float depth = clamp(-d * 5.0, 0.0, 1.0);
  vec3 tone = body * mix(0.5, 1.08, smoothstep(0.05, 0.95, data.y));
  tone += body * dot(slope, vec2(-0.5, 0.8)) * 0.34 * exp(d * 16.0);
  // Growth rings that follow the stroke.
  float ring = abs(fract(d * 15.0) - 0.5) * 2.0;
  float legible = 1.0 - smoothstep(0.004, 0.022, px);
  tone = mix(tone, tone * 0.8 + rim * 0.12, smoothstep(0.72, 0.95, ring) * 0.55 * legible);
  tone *= 0.9 + 0.16 * depth;
  float cover = smoothstep(px, -px, d) * alpha;
  base = mix(base, tone, cover);
  float width = max(0.0085, px * 0.55);
  base = mix(base, rim, smoothstep(width + px, width - px, abs(d)) * alpha * 0.95);
}

void main() {
  vec2 screen = vec2(gl_FragCoord.x - size.x * 0.5, size.y * 0.5 - gl_FragCoord.y);
  vec2 p = vec2(frame.x * screen.x - frame.y * screen.y + frame.z, frame.y * screen.x + frame.x * screen.y + frame.w);
  float vignette = length(screen / size);
  vec3 base = mix(vec3(0.17, 0.03, 0.12), vec3(0.035, 0.01, 0.05), smoothstep(0.1, 0.75, vignette));
  float sector = TAU / count;
  float px = pixel;
  // Direction of the local axes on the screen, to keep one light for every petal.
  float bearing = -atan(frame.y, frame.x);
  for (int level = 0; level < 11; level++) {
    float floorNumber = firstFloor + float(level);
    int season = int(floorNumber + 0.5);
    // The smallest flowers fade in as they grow, instead of popping up.
    float alpha = (level == 0 ? firstAlpha : 1.0) * (1.0 - smoothstep(0.16, 0.5, px));
    float age = clamp((grown - floorNumber * 0.55) * 1.1, 0.0, 1.0);
    float growth = age * age * (3.0 - 2.0 * age);
    float reach = length(p);
    float angle = atan(p.y, p.x);
    if (growth > 0.01) {
      float breath = 1.0 + 0.022 * sin(time * 0.9 - floorNumber * 1.1);
      float shade = 1.0 - smoothstep(radius * 0.72, radius, reach) * step(0.5, float(level) + firstFloor);
      float turnIndex = floor(angle / sector + 0.5);
      vec2 q = turn(p, -turnIndex * sector);
      float side = q.y < 0.0 ? -1.0 : 1.0;
      vec2 m = vec2(q.x, abs(q.y));
      vec3 rim = palette(2, season);

      float backSize = copies.w * growth * breath;
      vec2 b = turn(m, -sector * 0.5);
      float backSide = b.y < 0.0 ? -1.0 : 1.0;
      b.y = abs(b.y);
      vec4 back = field(b / backSize);
      back.x *= backSize;
      vec2 slope = turn(vec2(back.z, back.w * backSide), sector * 0.5);
      slope = turn(vec2(slope.x, slope.y * side), turnIndex * sector + bearing);
      lay(base, back, palette(1, season), rim, vec2(slope.x, -slope.y), px, alpha, shade);

      float frontSize = growth * (2.0 - breath);
      vec2 n = turn(m, -sector);
      n.y = abs(n.y);
      vec4 neighbour = field(n / frontSize);
      neighbour.x *= frontSize;
      slope = turn(vec2(neighbour.z, -neighbour.w), sector);
      slope = turn(vec2(slope.x, slope.y * side), turnIndex * sector + bearing);
      lay(base, neighbour, palette(0, season), rim, vec2(slope.x, -slope.y), px, alpha, shade);

      vec4 own = field(m / frontSize);
      own.x *= frontSize;
      slope = turn(vec2(own.z, own.w * side), turnIndex * sector + bearing);
      lay(base, own, palette(0, season), rim, vec2(slope.x, -slope.y), px, alpha, shade);
    }
    // Step into the copy under this pixel, if there is one large enough to be seen.
    float heart = copies.x, tip = copies.y, bud = copies.z;
    float tipIndex = floor(angle / sector + 0.5);
    vec2 atTip = turn(p, -tipIndex * sector) - vec2(1.0, 0.0);
    float budIndex = floor(angle / sector) + 0.5;
    vec2 atBud = turn(p, -budIndex * sector) - vec2(copies.w, 0.0);
    float scale;
    if (reach < heart * radius) { p = turn(p, -sector * 0.5) / heart; bearing += sector * 0.5; scale = heart; }
    else if (length(atTip) < tip * radius) { p = atTip / tip; bearing += tipIndex * sector; scale = tip; }
    else if (length(atBud) < bud * radius) { p = atBud / bud; bearing += budIndex * sector; scale = bud; }
    else break;
    px /= scale;
    if (px > 0.55) break;
  }
  color = vec4(pow(base, vec3(0.94)), 1.0);
}`

export class FlowerRenderer {
  private readonly gl: WebGL2RenderingContext
  private readonly program: WebGLProgram
  private readonly locations = new Map<string, WebGLUniformLocation | null>()
  private readonly texture: WebGLTexture
  private flower: Flower | null = null

  constructor(canvas: HTMLCanvasElement) {
    const gl = canvas.getContext("webgl2", { antialias: false, alpha: false })
    if (!gl) throw new Error("WebGL 2 n’est pas disponible.")
    this.gl = gl
    this.program = gl.createProgram()
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
      const shader = gl.createShader(type)!
      gl.shaderSource(shader, source)
      gl.compileShader(shader)
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? "Shader refusé.")
      gl.attachShader(this.program, shader)
    }
    gl.linkProgram(this.program)
    gl.useProgram(this.program)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    const position = gl.getAttribLocation(this.program, "position")
    gl.enableVertexAttribArray(position)
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0)
    this.texture = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, this.texture)
    for (const [name, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) gl.texParameteri(gl.TEXTURE_2D, name, value)
  }

  private at(name: string): WebGLUniformLocation | null {
    if (!this.locations.has(name)) this.locations.set(name, this.gl.getUniformLocation(this.program, name))
    return this.locations.get(name)!
  }

  setFlower(flower: Flower | null): void {
    this.flower = flower
    const { gl } = this
    if (flower) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, FIELD.width, FIELD.height, 0, gl.RGBA, gl.FLOAT, createPetalField(flower.outline))
  }

  /** `arrival` places the flower where it was drawn, before it glides to the centre. */
  draw(descent: Descent | null, width: number, height: number, ratio: number, time: number, grown: number, arrival: { x: number; y: number; zoom: number }): void {
    const { gl, flower } = this
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight)
    gl.uniform2f(this.at("size"), width * ratio, height * ratio)
    gl.uniform1f(this.at("time"), time)
    gl.uniform1f(this.at("grown"), flower ? grown : -1)
    if (flower && descent) {
      const view = descent.view(Math.min(width, height))
      const levels = Math.min(ANCESTORS, descent.path.length)
      const placed = { a: view.a * arrival.zoom, b: view.b * arrival.zoom, tx: view.tx * arrival.zoom + arrival.x, ty: view.ty * arrival.zoom + arrival.y }
      const frame = invert(descent.ancestor(placed, levels))
      gl.uniform4f(this.at("frame"), frame.a / ratio, frame.b / ratio, frame.tx, frame.ty)
      gl.uniform1f(this.at("pixel"), Math.hypot(frame.a, frame.b) / ratio)
      gl.uniform1f(this.at("firstFloor"), descent.path.length - levels)
      gl.uniform1f(this.at("firstAlpha"), levels === ANCESTORS ? 1 - descent.progress : 1)
      gl.uniform1f(this.at("count"), flower.petals)
      gl.uniform4f(this.at("copies"), flower.heart, flower.tip, flower.bud, flower.budReach)
      gl.uniform1f(this.at("radius"), flower.radius)
    } else {
      gl.uniform4f(this.at("frame"), 1, 0, 0, 0)
      gl.uniform1f(this.at("pixel"), 1)
      gl.uniform1f(this.at("firstFloor"), 0)
      gl.uniform1f(this.at("count"), 6)
      gl.uniform4f(this.at("copies"), 0, 0, 0, 1)
      gl.uniform1f(this.at("radius"), 1)
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }
}
