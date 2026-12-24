import * as THREE from "three"
import { clamp, lerp, smoothstep, TAU } from "../../shared/math.ts"
import { COLORS, PAGE } from "./colors.ts"
import { EVERYBODY, LAST, type Life, MAX_RINGS, type Page, type Ring, RING_LIFE, RING_SPEED, ringsAt, SECONDS, type Who } from "./life.ts"
import { NUMBERS, Thread } from "./thread.ts"

/** Thickness of one second. */
const SECOND = 0.15
const LENGTH = SECONDS * SECOND
const SIDES = 26
const RADIANS = Math.PI / 180
const AROUND = Array.from({ length: SIDES }, (_, side) => [Math.cos((side / SIDES) * TAU), Math.sin((side / SIDES) * TAU)] as const)
const MAX_DISCS = EVERYBODY.length

/** Depth of a moment inside the block: zero for the last one, and further down for the earlier ones. */
const depthOf = (second: number): number => (second - SECONDS) * SECOND

/** The sheet called "now": who is where, at its own depth. Nothing else ever was the flat page. */
function createSheet(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    side: THREE.DoubleSide,
    uniforms: {
      extent: { value: new THREE.Vector2(1, 1) },
      discs: { value: Array.from({ length: MAX_DISCS }, () => new THREE.Vector3()) },
      colors: { value: EVERYBODY.map((who) => new THREE.Vector3(...hexToRgb(COLORS[who]))) },
      rings: { value: Array.from({ length: 12 }, () => new THREE.Vector4()) },
      inks: { value: Array.from({ length: 12 }, () => new THREE.Vector3()) },
      paper: { value: new THREE.Vector3(...hexToRgb(PAGE)) },
      /** 0: a page nobody can see through. 1: a sheet of light. */
      light: { value: 0 },
    },
    vertexShader: "varying vec2 at; uniform vec2 extent; void main() { at = position.xy * extent; gl_Position = projectionMatrix * modelViewMatrix * vec4(at, position.z, 1.0); }",
    fragmentShader: `
      varying vec2 at;
      uniform vec2 extent;
      uniform vec3 discs[${MAX_DISCS}];
      uniform vec3 colors[${MAX_DISCS}];
      uniform vec4 rings[12];
      uniform vec3 paper;
      uniform vec3 inks[12];
      uniform float light;
      void main() {
        float edge = max(length(fwidth(at)) * 0.7, 1e-5);
        vec3 color = mix(paper, vec3(1.0), light);
        float alpha = mix(1.0, 0.3, light);
        vec2 inside = extent - abs(at);
        float border = 1.0 - smoothstep(0.012, 0.012 + edge * 2.0, min(inside.x, inside.y));
        alpha = max(alpha, border * light * 0.95);
        for (int i = 0; i < 12; i++) {
          if (rings[i].w <= 0.0) continue;
          float gap = abs(length(at - rings[i].xy) - rings[i].z) - 0.0045;
          float drawn = (1.0 - smoothstep(-edge, edge, gap)) * rings[i].w;
          color = mix(color, inks[i], drawn);
          alpha = max(alpha, drawn);
        }
        for (int i = 0; i < ${MAX_DISCS}; i++) {
          if (discs[i].z <= 0.0) continue;
          float drawn = 1.0 - smoothstep(-edge, edge, length(at - discs[i].xy) - discs[i].z);
          color = mix(color, colors[i], drawn);
          alpha = max(alpha, drawn);
        }
        gl_FragColor = vec4(color, alpha);
      }`,
  })
}

const INKS = { you: hexToRgb(COLORS.you), blue: hexToRgb(COLORS.blue) }

function hexToRgb(hex: string): [number, number, number] {
  const value = Number.parseInt(hex.slice(1), 16)
  return [(value >> 16) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255]
}

/** One long shape for a whole life: a circle at every bend, one after the other. */
class Tube {
  readonly mesh: THREE.Mesh
  /** The same shape in glass: what has not been read yet. */
  readonly ghost: THREE.Mesh
  private readonly geometry = new THREE.BufferGeometry()

  constructor(material: THREE.Material, glass: THREE.Material) {
    const count = (LAST + 1) * SIDES
    this.geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array((count + 2 * (SIDES + 1)) * 3), 3))
    this.geometry.setAttribute("normal", new THREE.BufferAttribute(new Float32Array((count + 2 * (SIDES + 1)) * 3), 3))
    const index = new Uint32Array(LAST * SIDES * 6 + 2 * SIDES * 3)
    let place = 0
    for (let slice = 0; slice < LAST; slice++) {
      for (let side = 0; side < SIDES; side++) {
        const next = (side + 1) % SIDES
        const a = slice * SIDES + side
        const b = slice * SIDES + next
        index.set([a, b, a + SIDES, b, b + SIDES, a + SIDES], place)
        place += 6
      }
    }
    // Both ends are cut clean.
    for (const end of [0, 1]) {
      const first = count + end * (SIDES + 1)
      for (let side = 0; side < SIDES; side++) {
        const next = (side + 1) % SIDES
        index.set(end ? [first + SIDES, first + side, first + next] : [first + SIDES, first + next, first + side], place)
        place += 3
      }
    }
    this.geometry.setIndex(new THREE.BufferAttribute(index, 1))
    this.mesh = new THREE.Mesh(this.geometry, material)
    this.mesh.frustumCulled = false
    this.mesh.castShadow = this.mesh.receiveShadow = true
    this.ghost = new THREE.Mesh(this.geometry, glass)
    this.ghost.frustumCulled = this.ghost.visible = false
    this.ghost.renderOrder = 2
  }

  shape(thread: Thread): void {
    const position = this.geometry.attributes.position as THREE.BufferAttribute
    const normal = this.geometry.attributes.normal as THREE.BufferAttribute
    const points = position.array as Float32Array
    const normals = normal.array as Float32Array
    const circles = thread.circles(LAST + 1, SECOND)
    let place = 0
    for (let n = 0; n <= LAST; n++) {
      const [x, y, second, r, wx, wy, wz] = circles.subarray(n * NUMBERS, (n + 1) * NUMBERS)
      const depth = depthOf(second)
      const [a, b] = [Math.max(0, n - 1) * NUMBERS, Math.min(LAST, n + 1) * NUMBERS]
      const swell = (circles[b + 3] - circles[a + 3]) / (Math.hypot(circles[b] - circles[a], circles[b + 1] - circles[a + 1], (circles[b + 2] - circles[a + 2]) * SECOND) || 1)
      const length = Math.hypot(1, swell)
      const isEnd = n === 0 || n === LAST
      for (let side = 0; side < SIDES; side++, place += 3) {
        const [cos, sin] = AROUND[side]
        // The circle of the page, tilted by the shortest way until it is square to the path.
        // The first one and the last one stay flat: they are the page itself.
        const across = isEnd ? 0 : wx * cos + wy * sin
        const lean = across / (1 + wz)
        const [ox, oy, oz] = [cos - wx * lean, sin - wy * lean, -across]
        points[place] = x + ox * r
        points[place + 1] = y + oy * r
        // Nothing sticks out of the block.
        points[place + 2] = clamp(depth + oz * r, -LENGTH, 0)
        normals[place] = (ox - wx * swell) / length
        normals[place + 1] = (oy - wy * swell) / length
        normals[place + 2] = (oz - wz * swell) / length
      }
    }
    for (const end of [0, LAST]) {
      const [from, to] = [end * SIDES * 3, (end * SIDES + SIDES) * 3]
      points.copyWithin(place, from, to)
      points.set([circles[end * NUMBERS], circles[end * NUMBERS + 1], points[from + 2]], place + SIDES * 3)
      for (let side = 0; side <= SIDES; side++, place += 3) normals.set([0, 0, end ? 1 : -1], place)
    }
    position.needsUpdate = normal.needsUpdate = true
  }
}

/** Whoever has not come yet, or has just been taken back: nothing but an outline that shines. */
function createGhost(color: string, limit: { value: number }): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { tint: { value: new THREE.Vector3(...hexToRgb(color)) }, limit },
    vertexShader: "varying vec3 vNormal2; varying vec3 vView; varying float vDepth; void main() { vDepth = position.z; vec4 seen = modelViewMatrix * vec4(position, 1.0); vNormal2 = normalMatrix * normal; vView = -seen.xyz; gl_Position = projectionMatrix * seen; }",
    fragmentShader: `
      varying vec3 vNormal2;
      varying vec3 vView;
      varying float vDepth;
      uniform vec3 tint;
      uniform float limit;
      void main() {
        if (vDepth <= limit) discard;
        float rim = pow(1.0 - abs(dot(normalize(vNormal2), normalize(vView))), 1.6);
        gl_FragColor = vec4(mix(tint, vec3(1.0), 0.25), 0.07 + 0.5 * rim);
      }`,
  })
}

const GLASS_VERTEX = `
  attribute vec3 tint;
  attribute float fade;
  attribute float age;
  varying float vFade;
  varying float vAge;
  varying float vDepth;
  varying vec2 at;
  varying vec3 vTint;
  varying vec3 vNormal2;
  varying vec3 vView;
  void main() {
    vTint = tint;
    vDepth = position.z;
    vFade = fade;
    vAge = age;
    at = position.xy;
    vec4 seen = modelViewMatrix * vec4(position, 1.0);
    vNormal2 = normalMatrix * normal;
    vView = -seen.xyz;
    gl_Position = projectionMatrix * seen;
  }`

/** A click, for good: a cone of glass that stops at the edges of the page. */
function createCones(limit: { value: number }): { mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>; shape: (rings: readonly Ring[], page: Page) => void } {
  const TURN = 72
  const ALONG = 14
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: { extent: { value: new THREE.Vector2(1, 1) }, limit },
    vertexShader: GLASS_VERTEX,
    fragmentShader: `
      varying float vFade;
      varying float vAge;
      varying float vDepth;
      varying vec2 at;
      varying vec3 vTint;
      varying vec3 vNormal2;
      varying vec3 vView;
      uniform vec2 extent;
      uniform float limit;
      void main() {
        if (abs(at.x) > extent.x || abs(at.y) > extent.y) discard;
        float facing = abs(dot(normalize(vNormal2), normalize(vView)));
        float rim = pow(1.0 - facing, 2.0);
        // The ring itself, every third of a second.
        float beat = vAge * 3.0;
        float rib = 1.0 - smoothstep(0.0, 1.0, (0.5 - abs(fract(beat) - 0.5)) / max(fwidth(beat) * 1.3, 1e-4));
        vec3 color = mix(vTint, vec3(1.0), 0.6 * rim * (1.0 - rib));
        float isRead = vDepth <= limit ? 1.0 : 0.16;
        gl_FragColor = vec4(color, (0.07 + 0.4 * rim + 0.6 * rib) * vFade * isRead);
      }`,
  })
  const geometry = new THREE.BufferGeometry()
  const mesh = new THREE.Mesh(geometry, material)
  mesh.frustumCulled = false
  mesh.renderOrder = 3
  return {
    mesh,
    shape(rings, page) {
      material.uniforms.extent.value.set(page.width, page.height)
      const points: number[] = []
      const normals: number[] = []
      const fades: number[] = []
      const ages: number[] = []
      const tints: number[] = []
      const index: number[] = []
      const slope = Math.hypot(SECOND, RING_SPEED)
      for (const { x, y, born, by } of rings.slice(0, MAX_RINGS)) {
        const first = points.length / 3
        const life = Math.min(RING_LIFE, SECONDS - born)
        for (let j = 0; j <= ALONG; j++) {
          const age = (life * j) / ALONG
          const fade = (1 - smoothstep(RING_LIFE * 0.35, RING_LIFE, age)) * smoothstep(0, 0.12, age)
          for (let i = 0; i <= TURN; i++) {
            const angle = (i / TURN) * TAU
            points.push(x + Math.cos(angle) * age * RING_SPEED, y + Math.sin(angle) * age * RING_SPEED, depthOf(born + age))
            normals.push((Math.cos(angle) * SECOND) / slope, (Math.sin(angle) * SECOND) / slope, -RING_SPEED / slope)
            fades.push(fade)
            ages.push(age)
            tints.push(...INKS[by])
            if (i === TURN || j === ALONG) continue
            const a = first + j * (TURN + 1) + i
            index.push(a, a + 1, a + TURN + 1, a + 1, a + TURN + 2, a + TURN + 1)
          }
        }
      }
      geometry.setAttribute("position", new THREE.Float32BufferAttribute(points, 3))
      geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3))
      geometry.setAttribute("fade", new THREE.Float32BufferAttribute(fades, 1))
      geometry.setAttribute("age", new THREE.Float32BufferAttribute(ages, 1))
      geometry.setAttribute("tint", new THREE.Float32BufferAttribute(tints, 3))
      geometry.setIndex(index)
      mesh.visible = rings.length > 0
    },
  }
}

/** Large soft lamps around the block, only to be reflected in the glaze. */
function createReflections(renderer: THREE.WebGLRenderer): THREE.Texture {
  const room = new THREE.Scene()
  room.background = new THREE.Color("#b79d96")
  const lamp = (x: number, y: number, z: number, width: number, height: number, power: number, tint = "#ffffff") => {
    const color = new THREE.Color(tint).multiplyScalar(power)
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }))
    panel.position.set(x, y, z)
    panel.lookAt(0, 0, 0)
    room.add(panel)
  }
  lamp(0, 8, 1, 14, 4, 5, "#fff6ee")
  lamp(-9, 3, 5, 2.4, 7, 5)
  lamp(8, 2, 7, 1.6, 8, 4, "#ffe9dd")
  lamp(2, 1, -9, 10, 3, 1.6, "#ffd9cc")
  lamp(0, -8, 0, 20, 20, 0.7, "#e8cfc7")
  const generator = new THREE.PMREMGenerator(renderer)
  const { texture } = generator.fromScene(room, 0.03)
  generator.dispose()
  room.traverse((object) => {
    if (object instanceof THREE.Mesh) {
      object.geometry.dispose()
      object.material.dispose()
    }
  })
  return texture
}

export interface Pose {
  /** Around the block, then above it, in degrees. */
  turn: number
  rise: number
}

/** Part of the picture that has to stay free, in shares of its height or width. */
export interface Margins {
  top: number
  bottom: number
  left: number
  right: number
}

export class Solid {
  readonly renderer: THREE.WebGLRenderer
  private readonly scene = new THREE.Scene()
  private readonly camera = new THREE.PerspectiveCamera(30, 1, 0.1, 400)
  private readonly block = new THREE.Group()
  private readonly sheet: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>
  private readonly tubes: Record<Who, Tube>
  /** Depth beyond which nothing has been read yet. */
  private readonly limit = { value: 100 }
  private readonly cones = createCones(this.limit)
  /** Everybody as they are at the moment being read: a head at the end of each thread. */
  private readonly heads: Record<Who, THREE.Mesh>
  private readonly glass: THREE.Group
  private readonly floor: THREE.Mesh
  private readonly sun: THREE.DirectionalLight
  private readonly now = { value: 100 }
  /** What everybody leaves behind. Null until it is over. */
  private threads: Record<Who, Thread> | null = null
  private page: Page = { width: 1, height: 1 }
  /** Time goes to the right on a wide screen, and up on a tall one. */
  private isWide = true
  private width = 1
  private height = 1
  pose: Pose = { turn: 0, rise: 0 }
  zoom = 1
  margins: Margins = { top: 0.2, bottom: 0.2, left: 0.06, right: 0.06 }
  /** 0: the whole block, once and for all. 1: only what comes before the sheet is solid, the rest is glass. */
  veil = 0
  /** 0: the eye stays outside, in front of everything. 1: it goes along with the sheet. */
  ride = 0
  /** How close it then comes: the share of the usual distance that is left. */
  closeness = 0.6

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" })
    const { renderer, scene, block } = this
    renderer.toneMapping = THREE.NeutralToneMapping
    renderer.toneMappingExposure = 1.02
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFShadowMap
    renderer.shadowMap.autoUpdate = false
    scene.environment = createReflections(renderer)
    scene.environmentIntensity = 0.62

    this.sun = new THREE.DirectionalLight("#fff1e6", 2.5)
    this.sun.castShadow = true
    this.sun.shadow.mapSize.set(2048, 2048)
    this.sun.shadow.radius = 5
    this.sun.shadow.bias = -0.0006
    this.sun.shadow.normalBias = 0.02
    scene.add(this.sun, this.sun.target)

    this.floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.ShadowMaterial({ color: "#7a3b34", opacity: 0.26 }))
    this.floor.rotation.x = -Math.PI / 2
    this.floor.receiveShadow = true
    scene.add(this.floor, block)

    const glaze = (who: Who): THREE.MeshPhysicalMaterial =>
      new THREE.MeshPhysicalMaterial({ color: COLORS[who], emissive: COLORS[who], emissiveIntensity: who === "you" || who === "blue" ? 0.34 : 0.1, roughness: 0.42, clearcoat: 0.9, clearcoatRoughness: 0.14 })
    const ball = new THREE.SphereGeometry(1, 40, 28)
    this.tubes = Object.fromEntries(
      EVERYBODY.map((who) => {
        const material = glaze(who)
        this.lightUp(material)
        const tube = new Tube(material, createGhost(COLORS[who], this.limit))
        block.add(tube.mesh, tube.ghost)
        return [who, tube]
      }),
    ) as Record<Who, Tube>
    this.heads = Object.fromEntries(
      EVERYBODY.map((who) => {
        const head = new THREE.Mesh(ball, glaze(who))
        head.visible = head.frustumCulled = false
        block.add(head)
        return [who, head]
      }),
    ) as unknown as Record<Who, THREE.Mesh>
    block.add(this.cones.mesh)
    this.glass = new THREE.Group()
    block.add(this.glass)
    this.sheet = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), createSheet())
    this.sheet.frustumCulled = false
    this.sheet.renderOrder = 5
    block.add(this.sheet)
  }

  /** What the sheet goes through glows where they meet. */
  private lightUp(material: THREE.MeshPhysicalMaterial): void {
    material.onBeforeCompile = (shader) => {
      shader.uniforms.now = this.now
      shader.uniforms.limit = this.limit
      shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying float vDepth;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvDepth = position.z;")
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying float vDepth;\nuniform float now;\nuniform float limit;")
        .replace("#include <clipping_planes_fragment>", "#include <clipping_planes_fragment>\nif (vDepth > limit) discard;")
        .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += (diffuseColor.rgb * 1.2 + 0.25) * exp(-pow((vDepth - now) / 0.035, 2.0));")
    }
  }

  /** The page takes the shape of the window, once and for all. */
  open(page: Page): void {
    this.page = page
    this.threads = null
    this.isWide = page.width >= page.height
    this.block.rotation.set(this.isWide ? 0 : -Math.PI / 2, this.isWide ? Math.PI / 2 : 0, 0)
    this.sheet.material.uniforms.extent.value.set(page.width, page.height)
    this.floor.position.y = this.isWide ? -page.height - 0.1 : -LENGTH - 0.1
    const middle = this.middle()
    this.sun.target.position.copy(middle)
    this.sun.position.copy(middle).add(new THREE.Vector3(-3.2, 7, 4.4))
    const { camera } = this.sun.shadow
    const reach = Math.hypot(LENGTH / 2, page.height, page.width) + 0.4
    Object.assign(camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 0.5, far: 20 })
    camera.updateProjectionMatrix()
    this.wrap()
  }

  /** The sides of the block, barely there. */
  private wrap(): void {
    for (const child of [...this.glass.children]) {
      this.glass.remove(child)
      if (child instanceof THREE.Mesh || child instanceof THREE.LineSegments) {
        child.geometry.dispose()
        child.material.dispose()
      }
    }
    const { width, height } = this.page
    const box = new THREE.BoxGeometry(width * 2, height * 2, LENGTH)
    box.translate(0, 0, -LENGTH / 2)
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(box), new THREE.LineBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.75 }))
    const faces = new THREE.Mesh(
      box,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        vertexShader: "varying vec3 vNormal2; varying vec3 vView; void main() { vec4 seen = modelViewMatrix * vec4(position, 1.0); vNormal2 = normalMatrix * normal; vView = -seen.xyz; gl_Position = projectionMatrix * seen; }",
        fragmentShader: "varying vec3 vNormal2; varying vec3 vView; void main() { float rim = pow(1.0 - abs(dot(normalize(vNormal2), normalize(vView))), 2.5); gl_FragColor = vec4(1.0, 0.98, 0.97, 0.02 + 0.2 * rim); }",
      }),
    )
    faces.renderOrder = 4
    this.glass.add(edges, faces)
  }

  private middle(): THREE.Vector3 {
    return this.isWide ? new THREE.Vector3(-LENGTH / 2, 0, 0) : new THREE.Vector3(0, -LENGTH / 2, 0)
  }

  /** Gives its thickness to a life. */
  shape(life: Life): void {
    this.threads = Object.fromEntries(EVERYBODY.map((who) => [who, new Thread(life.tracks[who])])) as Record<Who, Thread>
    for (const who of EVERYBODY) this.tubes[who].shape(this.threads[who])
    this.cones.shape(life.rings, life.page)
    this.renderer.shadowMap.needsUpdate = true
  }

  resize(width: number, height: number, ratio: number): void {
    this.width = width
    this.height = height
    this.renderer.setPixelRatio(ratio)
    this.renderer.setSize(width, height, false)
  }

  /** Where one looks from once the page has turned. */
  get rest(): Pose {
    return this.isWide ? { turn: 34, rise: 19 } : { turn: 30, rise: 17 }
  }

  /** Straight in front of the page. */
  private get front(): Pose {
    return this.isWide ? { turn: 90, rise: 0 } : { turn: 0, rise: 90 }
  }

  /** Distance from which the whole block holds between the margins, and how far its picture then is from the middle. */
  private frame(right: THREE.Vector3, up: THREE.Vector3, back: THREE.Vector3, slope: number, aspect: number): { distance: number; x: number; y: number } {
    const { width, height } = this.page
    const { top, bottom, left, right: beyond } = this.margins
    const middle = this.middle()
    const corners = Array.from({ length: 8 }, (_, i) => new THREE.Vector3(i & 1 ? width : -width, i & 2 ? height : -height, i & 4 ? 0 : -LENGTH).applyEuler(this.block.rotation).sub(middle)).map((corner) => [corner.dot(right), corner.dot(up), corner.dot(back)])
    const room = { x: slope * aspect * (1 - left - beyond), y: slope * (1 - top - bottom) }
    let distance = LENGTH * 4
    let [x, y] = [0, 0]
    // Coming closer changes the perspective, which changes the picture: a few rounds are enough.
    for (let round = 0; round < 7; round++) {
      const across = corners.map(([along, , near]) => along / (distance - near))
      const down = corners.map(([, high, near]) => high / (distance - near))
      const [left, end, low, high] = [Math.min(...across), Math.max(...across), Math.min(...down), Math.max(...down)]
      x = (left + end) / 2 / (slope * aspect)
      y = (low + high) / 2 / slope
      distance = Math.max(distance * Math.max((end - left) / 2 / room.x, (high - low) / 2 / room.y), Math.max(...corners.map(([, , near]) => near)) + 0.5)
    }
    return { distance, x, y }
  }

  /**
   * One picture. `opened` goes from 0, the flat page that fills the window, to 1, the block seen from outside.
   * Between both, the lens gets wider while the eye comes closer: nothing says beforehand that there is a depth.
   */
  render(life: Life, second: number, opened: number, target?: { width: number; height: number }): void {
    const { camera, sheet, block } = this
    const width = target?.width ?? this.width
    const height = target?.height ?? this.height
    const aspect = width / height
    const turned = smoothstep(0, 1, opened)
    const [front, pose] = [this.front, this.pose]
    const turn = lerp(front.turn, pose.turn, turned) * RADIANS
    const rise = lerp(front.rise, pose.rise, turned) * RADIANS
    const right = new THREE.Vector3(Math.cos(turn), 0, -Math.sin(turn))
    const back = new THREE.Vector3(Math.cos(rise) * Math.sin(turn), Math.sin(rise), Math.cos(rise) * Math.cos(turn))
    const up = new THREE.Vector3().crossVectors(back, right)

    const wide = Math.tan((30 * RADIANS) / 2)
    const slope = lerp(Math.tan((2.4 * RADIANS) / 2), wide, turned ** 1.5)
    // Half of what is visible at the distance of the target.
    const flat = Math.min(this.page.height, this.page.width / aspect)
    const framed = opened > 0 ? this.frame(right, up, back, wide, aspect) : { distance: flat / wide, x: 0, y: 0 }
    const ride = this.ride * turned
    const whole = framed.distance * wide * this.zoom * lerp(1, this.closeness, ride)
    const visible = flat * (whole / flat) ** turned
    const along = this.isWide ? new THREE.Vector3(depthOf(second), 0, 0) : new THREE.Vector3(0, depthOf(second), 0)
    const middle = this.middle().lerp(along, ride).multiplyScalar(turned)
    const distance = visible / slope
    camera.matrixAutoUpdate = false
    camera.matrix.makeBasis(right, up, back).setPosition(middle.addScaledVector(back, distance))
    camera.matrix.decompose(camera.position, camera.quaternion, camera.scale)
    camera.matrixWorldNeedsUpdate = true
    camera.fov = (Math.atan(slope) * 2) / RADIANS
    camera.aspect = aspect
    camera.near = Math.max(0.05, distance - LENGTH - 6)
    camera.far = distance + LENGTH + 30
    const close = (turned * (1 - ride)) / this.zoom
    camera.setViewOffset(width, height, ((framed.x * close + (this.margins.right - this.margins.left) * turned) * width) / 2, (((this.margins.bottom - this.margins.top) * turned - framed.y * close) * height) / 2, width, height)
    camera.updateProjectionMatrix()

    // While it is being lived, the last moment always is on top.
    const depth = opened > 0 ? depthOf(second) : 0
    sheet.position.z = depth + 0.001
    this.now.value = opened > 0.98 ? depth : 100
    const { uniforms } = sheet.material
    uniforms.light.value = smoothstep(0.55, 0.95, opened)
    EVERYBODY.forEach((who, i) => {
      const { x, y, r } = opened > 0 && this.threads ? this.threads[who].at(second) : life.at(who, second)
      uniforms.discs.value[i].set(x, y, r)
    })
    const rings = ringsAt(life.rings, second).slice(-12)
    uniforms.rings.value.forEach((ring: THREE.Vector4, i: number) => (rings[i] ? ring.set(rings[i].x, rings[i].y, rings[i].r, rings[i].alpha) : ring.set(0, 0, 0, 0)))
    rings.forEach(({ by }, i) => uniforms.inks.value[i].set(...INKS[by]))
    this.read(second, opened)
    this.floor.visible = this.glass.visible = opened > 0
    ;(this.floor.material as THREE.ShadowMaterial).opacity = 0.26 * turned
    block.updateMatrixWorld()
    this.renderer.render(this.scene, camera)
  }

  /** What has been read is made of clay, what has not is made of glass. The limit comes from the far end down to the sheet. */
  private read(second: number, opened: number): void {
    const veil = opened > 0.98 ? this.veil : 0
    const depth = depthOf(second)
    this.limit.value = veil ? lerp(0.2, depth, veil) : 100
    for (const who of EVERYBODY) {
      this.tubes[who].ghost.visible = veil > 0
      const head = this.heads[who]
      const { x, y, r } = this.threads && veil ? this.threads[who].at(second) : { x: 0, y: 0, r: 0 }
      head.visible = r > 0
      if (!head.visible) continue
      head.position.set(x, y, depth)
      head.scale.setScalar(r * veil * 1.02)
    }
  }

  /** Compiles everything while the page still hides it. */
  warm(life: Life): void {
    for (const who of EVERYBODY) this.tubes[who].ghost.visible = this.heads[who].visible = true
    this.renderer.compile(this.scene, this.camera)
    this.render(life, 0, 0.5)
    this.render(life, 0, 0)
  }

  /** The same scene at the size of a picture to share, drawn at once. */
  photograph(context: CanvasRenderingContext2D, life: Life, second: number, box: { x: number; y: number; width: number; height: number }): void {
    const { renderer, width, height, pose, zoom, margins, veil, ride } = this
    const ratio = renderer.getPixelRatio()
    renderer.setPixelRatio(1)
    renderer.setSize(box.width, box.height, false)
    // A long block fills a tall picture better when it comes towards the eye.
    const isLying = this.isWide && box.width < box.height * 1.3
    Object.assign(this, { pose: isLying ? { turn: 56, rise: 27 } : this.rest, zoom: 1, veil: 0, ride: 0, margins: { top: 0.03, bottom: 0.05, left: 0.06, right: 0.06 } })
    this.render(life, second, 1, box)
    context.drawImage(renderer.domElement, box.x, box.y, box.width, box.height)
    Object.assign(this, { pose, zoom, margins, veil, ride })
    renderer.setPixelRatio(ratio)
    renderer.setSize(width, height, false)
  }
}
