/** Draws the lights over a page without hiding it. Written for this only, so that it weighs next to nothing. */
export type Color = readonly [red: number, green: number, blue: number]

/** What a mark looks like. */
export const SHAPE = { star: 0, light: 1, ripple: 2, orbit: 3 } as const

export interface Weather {
  time: number
  /** How dark the edges and the middle get, from 0 to 1. */
  edge: number
  middle: number
  /** Light spread between the stars, from 0 to 1. */
  glow: number
  /** Passes once over the sky, from 0 to 1. */
  wave: number
}

const MARK_SIZE = 9
const MAX_MARKS = 2600
const THREAD_SIZE = 5
const MAX_THREAD = 1200

const NOISE = /* glsl */ `
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
const mat2 TURN = mat2(1.62, 1.18, -1.18, 1.62);
float cloud(vec2 p) {
  float sum = 0.0, part = 0.5;
  for (int i = 0; i < 4; i++) { sum += part * noise(p); p = TURN * p + 7.3; part *= 0.5; }
  return sum;
}`

const PROGRAMS: Record<"weather" | "thread" | "marks", readonly [vertex: string, fragment: string]> = {
  /** The whole page: a little night around the edges, and what the lights spread in it. */
  weather: [
    /* glsl */ `#version 300 es
out vec2 at;
void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); at = p; gl_Position = vec4(p * 2.0 - 1.0, 0, 1); }`,
    /* glsl */ `#version 300 es
precision highp float;
in vec2 at; out vec4 color;
uniform vec2 size; uniform vec3 ground; uniform float day, time, edge, middle, glow, wave;
${NOISE}
void main() {
  vec2 p = (at - 0.5) * 2.0;
  float border = smoothstep(0.35, 1.15, pow(pow(abs(p.x), 3.0) + pow(abs(p.y), 3.0), 1.0 / 3.0));
  float veil = mix(middle, edge, border);
  vec2 q = at * size / 430.0;
  float drift = time * 0.025;
  float n = cloud(q + vec2(drift, -drift * 0.6) + cloud(q * 0.9 - drift) * 1.9);
  // Long filaments rather than round clouds.
  float vein = 1.0 - abs(n * 2.0 - 0.96) * 2.4;
  float mist = (smoothstep(0.1, 1.0, vein) * 0.55 + smoothstep(0.25, 0.8, n) * 0.45) * (0.25 + 0.75 * border);
  vec3 cold = vec3(0.3, 0.5, 0.9), warm = vec3(1.0, 0.68, 0.4), rose = vec3(0.72, 0.38, 0.62);
  float hue = noise(q * 0.55 + n * 1.5 + 20.0 - drift * 0.5);
  vec3 tint = mix(mix(cold, rose, smoothstep(0.2, 0.62, hue)), warm, smoothstep(0.5, 0.9, hue));
  float front = exp(-pow((length(p) - wave * 1.9) * 3.2, 2.0)) * smoothstep(0.0, 0.12, wave) * (1.0 - wave);
  float amount = mist * glow + front * (0.1 + 0.5 * n);
  vec3 light = tint * amount * 0.5;
  // On a bright page the sky is printed, not lit.
  float stain = amount * 0.3;
  vec3 night = ground * veil + light;
  vec3 print = ground * veil * (1.0 - stain) + mix(tint, ground, 0.35) * stain;
  float dither = (hash(gl_FragCoord.xy) - 0.5) / 255.0;
  color = vec4(mix(night, print, day) + dither * step(0.001, veil), mix(veil + (1.0 - veil) * amount * 0.12, veil + (1.0 - veil) * stain, day));
}`,
  ],
  thread: [
    /* glsl */ `#version 300 es
layout(location = 0) in vec2 position; layout(location = 1) in float side; layout(location = 2) in float strength; layout(location = 3) in float gold;
uniform vec2 size; out float across, power, warmth;
void main() { across = side; power = strength; warmth = gold; gl_Position = vec4(position / size * vec2(2, -2) + vec2(-1, 1), 0, 1); }`,
    /* glsl */ `#version 300 es
precision highp float;
in float across, power, warmth; out vec4 color; uniform float day; uniform vec3 ink, own;
void main() {
  float line = exp(-across * across * 60.0) + exp(-across * across * 7.0) * 0.16;
  float a = line * power;
  vec3 tint = mix(ink, own, warmth);
  color = mix(vec4(tint * a, a * 0.3), vec4(tint * a, a), day);
}`,
  ],
  marks: [
    /* glsl */ `#version 300 es
layout(location = 0) in vec3 place; layout(location = 1) in vec4 tint; layout(location = 2) in vec2 kind;
uniform vec2 size; out vec2 at; out vec4 paint; flat out float shape; flat out float extra; flat out float radius;
void main() {
  at = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  paint = tint; shape = kind.x; extra = kind.y; radius = place.z;
  gl_Position = vec4((place.xy + at * place.z) / size * vec2(2, -2) + vec2(-1, 1), 0, 1);
}`,
    /* glsl */ `#version 300 es
precision highp float;
in vec2 at; in vec4 paint; flat in float shape; flat in float extra; flat in float radius; out vec4 color; uniform float day;
void main() {
  float d = length(at);
  if (d > 1.0) discard;
  float fade = 1.0 - smoothstep(0.7, 1.0, d);
  float shine = 0.0, core = 0.0;
  if (shape < 0.5) core = exp(-d * d * 14.0) + exp(-d * d * 3.5) * 0.18;
  else if (shape < 1.5) {
    core = exp(-d * d * 420.0) * 1.3;
    shine = exp(-d * 9.0) * 0.85 + exp(-d * 3.4) * 0.14;
    vec2 a = abs(at);
    float ray = exp(-a.y * 90.0) * exp(-a.x * 6.0) + exp(-a.x * 90.0) * exp(-a.y * 6.0);
    shine += ray * (0.18 + extra * 0.75);
  } else if (shape < 2.5) core = exp(-pow((d - 0.86) * radius * 0.55, 2.0)) + smoothstep(0.3, 0.86, d) * step(d, 0.86) * 0.07;
  else {
    float turn = atan(at.y, at.x) + extra;
    core = exp(-pow((d - 0.8) * radius * 0.8, 2.0)) * (0.25 + 0.75 * smoothstep(-0.2, 0.9, sin(turn)));
  }
  core *= fade; shine *= fade;
  float a = paint.a;
  vec3 lit = paint.rgb * (core + shine) + vec3(1.0, 0.98, 0.94) * core * step(0.5, shape) * step(shape, 1.5) * 0.7;
  // Printed stars: ink in the middle, bare paper around.
  float ink = clamp(shape > 0.5 && shape < 1.5 ? smoothstep(0.115, 0.075, d) + shine * 0.5 : core, 0.0, 1.0);
  color = mix(vec4(lit * a, min(1.0, core + shine) * a * 0.35), vec4(paint.rgb * ink, ink) * a, day);
}`,
  ],
}

type Name = keyof typeof PROGRAMS

export class Sky {
  private readonly gl: WebGL2RenderingContext
  private readonly programs = new Map<Name, { program: WebGLProgram; places: Map<string, WebGLUniformLocation | null> }>()
  private readonly marks = new Float32Array(MAX_MARKS * MARK_SIZE)
  private readonly thread = new Float32Array(MAX_THREAD * THREAD_SIZE)
  private readonly buffers: { array: WebGLVertexArrayObject; buffer: WebGLBuffer }[]
  private markCount = 0
  private threadCount = 0
  private width = 1
  private height = 1
  private readonly isDay: boolean
  private readonly colors: { ground: Color; ink: Color; own: Color }

  constructor(canvas: HTMLCanvasElement, isDay: boolean, colors: { ground: Color; ink: Color; own: Color }) {
    const gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false, depth: false })
    if (!gl) throw new Error("WebGL 2 indisponible")
    this.gl = gl
    this.isDay = isDay
    this.colors = colors
    for (const name of Object.keys(PROGRAMS) as Name[]) this.programs.set(name, { program: this.build(...PROGRAMS[name]), places: new Map() })
    this.buffers = [
      this.lay(MARK_SIZE, [3, 4, 2], this.marks.byteLength, 1),
      this.lay(THREAD_SIZE, [2, 1, 1, 1], this.thread.byteLength, 0),
    ]
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
  }

  private build(vertex: string, fragment: string): WebGLProgram {
    const { gl } = this
    const program = gl.createProgram()
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
      const shader = gl.createShader(type)!
      gl.shaderSource(shader, source)
      gl.compileShader(shader)
      gl.attachShader(program, shader)
    }
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? "Shader refusé")
    return program
  }

  private lay(stride: number, sizes: number[], bytes: number, divisor: number): { array: WebGLVertexArrayObject; buffer: WebGLBuffer } {
    const { gl } = this
    const array = gl.createVertexArray()
    const buffer = gl.createBuffer()
    gl.bindVertexArray(array)
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    gl.bufferData(gl.ARRAY_BUFFER, bytes, gl.DYNAMIC_DRAW)
    let offset = 0
    sizes.forEach((size, i) => {
      gl.enableVertexAttribArray(i)
      gl.vertexAttribPointer(i, size, gl.FLOAT, false, stride * 4, offset * 4)
      gl.vertexAttribDivisor(i, divisor)
      offset += size
    })
    gl.bindVertexArray(null)
    return { array, buffer }
  }

  private use(name: Name, values: Record<string, number | readonly number[]>): void {
    const { gl } = this
    const { program, places } = this.programs.get(name)!
    gl.useProgram(program)
    for (const [key, value] of Object.entries(values)) {
      if (!places.has(key)) places.set(key, gl.getUniformLocation(program, key))
      const place = places.get(key)!
      if (typeof value === "number") gl.uniform1f(place, value)
      else if (value.length === 2) gl.uniform2f(place, value[0], value[1])
      else gl.uniform3f(place, value[0], value[1], value[2])
    }
  }

  resize(width: number, height: number): void {
    this.width = width
    this.height = height
    this.gl.viewport(0, 0, this.gl.drawingBufferWidth, this.gl.drawingBufferHeight)
  }

  mark(shape: number, x: number, y: number, radius: number, [red, green, blue]: Color, alpha: number, extra = 0): void {
    if (this.markCount === MAX_MARKS || alpha <= 0.004) return
    const at = this.markCount++ * MARK_SIZE
    const { marks } = this
    marks[at] = x
    marks[at + 1] = y
    marks[at + 2] = radius
    marks[at + 3] = red
    marks[at + 4] = green
    marks[at + 5] = blue
    marks[at + 6] = alpha
    marks[at + 7] = shape
    marks[at + 8] = extra
  }

  /** One more point of the thread, `halfWidth` wide on both sides of the direction it goes. */
  spin(x: number, y: number, normalX: number, normalY: number, halfWidth: number, strength: number, gold: number): void {
    if (this.threadCount + 2 > MAX_THREAD) return
    for (const side of [-1, 1]) this.thread.set([x + normalX * halfWidth * side, y + normalY * halfWidth * side, side, strength, gold], this.threadCount++ * THREAD_SIZE)
  }

  draw(weather: Weather): void {
    const { gl, buffers, colors } = this
    const size = [this.width, this.height]
    const day = Number(this.isDay)
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT)
    this.use("weather", { size, day, ground: colors.ground, time: weather.time, edge: weather.edge, middle: weather.middle, glow: weather.glow, wave: weather.wave })
    gl.bindVertexArray(null)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    if (this.threadCount) {
      this.use("thread", { size, day, ink: colors.ink, own: colors.own })
      gl.bindVertexArray(buffers[1].array)
      gl.bindBuffer(gl.ARRAY_BUFFER, buffers[1].buffer)
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.thread, 0, this.threadCount * THREAD_SIZE)
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, this.threadCount)
    }
    if (this.markCount) {
      this.use("marks", { size, day })
      gl.bindVertexArray(buffers[0].array)
      gl.bindBuffer(gl.ARRAY_BUFFER, buffers[0].buffer)
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.marks, 0, this.markCount * MARK_SIZE)
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.markCount)
    }
    gl.bindVertexArray(null)
    this.markCount = this.threadCount = 0
  }

  /** Gives the graphics card back to the page. */
  close(): void {
    this.gl.getExtension("WEBGL_lose_context")?.loseContext()
  }
}
