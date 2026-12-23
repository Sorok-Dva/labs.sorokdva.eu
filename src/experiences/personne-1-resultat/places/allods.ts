import * as THREE from "three"
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js"
import { t } from "../../../shared/i18n.ts"
import { createRandom } from "../../../shared/random.ts"
import { playNoise, playTone } from "../../../shared/sound.ts"
import { ball, box, grain, type Matter, mould, paint, placeAt, rod, slab, type Thing, tube, turned, type Vec, World } from "../kit.ts"
import { type Name, name, type PlaceModule } from "../places.ts"
import { bringToLife } from "./avatar.ts"
import { loadModel } from "./packs.ts"

const MEMORY = { isMemory: true }
const names: readonly Name[] = [
  name("ship", t("navire,navire astral,vaisseau,bateau,корабль", "ship,astral ship,vessel,boat,корабль"), t("Le sillage du navire tient quelques secondes dans le vide. Assez longtemps pour traverser à pied.", "The wake of the ship hangs in the void for a few seconds. Long enough to cross on foot."), MEMORY),
  name("island", t("île,allod,îlot,аллод,ligue,empire", "island,allod,islet,аллод,league,empire"), t("Sous la terre, des racines s’arrêtent net. Tout en bas, il y a le dossier d’un banc.", "Under the ground, the roots stop short. At the very bottom, there is the back of a bench."), MEMORY),
  name("bench", t("banc,place libre,viens voir", "bench,free seat,come and see"), t("Deux places. Un appareil photo sur la première. Sur la seconde, un mot plié en deux. « Viens voir. »", "Two seats. A camera on the first one. On the second, a note folded in two. “Come and see.”"), MEMORY),
  name("guild", t("bannière,guilde,Distinguished,drapeau", "banner,guild,Distinguished,flag"), t("Les icônes du vocal s’éteignent une par une. La dernière reste allumée parce qu’un chat ronronne dans le micro.", "The voice icons go out one by one. The last one stays lit, because a cat is purring into the microphone."), MEMORY),
  name("raid", t("observatoire,raid,boss,groupe,dôme", "observatory,raid,boss,group,dome"), t("Le groupe attend le départ. La seule case décochée appartient à celui qui a organisé le groupe.", "The group is waiting to leave. The only unticked box belongs to whoever put the group together."), MEMORY),
  name("lorebook", t("livre,lorebook,histoire,grands mages", "book,lorebook,story,great mages"), t("Une annotation court dans la marge. Elle s’arrête devant une porte dessinée à l’échelle de l’écriture.", "A note runs along the margin. It stops at a door drawn to the scale of the handwriting."), MEMORY),
  name("nihaz", t("mages,Nihaz,Нихаз,Sarn,Сарн,Nihaz et Sarn,mage,dieux,dieu", "mages,Nihaz,Нихаз,Sarn,Сарн,Nihaz and Sarn,mage,gods,god"), t("Nihaz et Sarn apparaissent sur la page. L’encre de l’un a traversé et taché l’histoire de l’autre.", "Nihaz and Sarn appear on the page. The ink of one went through and stained the story of the other."), MEMORY),
  name("rockcow", t("vache,rockstar,vache rockstar,meuh", "cow,rockstar,rockstar cow,moo"), t("Elle a des lunettes noires, une guitare et l’air de savoir exactement ce qui a changé dans la boutique.", "Dark glasses, a guitar, and the look of knowing exactly what changed in the shop."), MEMORY),
  name("login", t("décors,écrans de connexion,login,écran de connexion", "sets,login screens,login,login screen"), t("Cinq décors empilés. En les regardant de profil, on voit les heures passées à remettre chaque lumière à sa place.", "Five sets, stacked. From the side, you can see the hours spent putting every light back in its place."), MEMORY),
  name("archivecity", t("ville,cité,Cité des Archives,archives", "city,town,City of Archives,archives"), t("Le plan est posé à l’entrée. Un minuscule point rouge le consulte en même temps que toi.", "The map is laid out at the entrance. A tiny red dot is reading it at the same time as you."), MEMORY),
  name("astral", t("astral,mer astrale,астрал,vide", "astral,astral sea,астрал,void"), t("Entre les îles, il n’y a ni eau ni air. Seulement de la distance, et des gens pour la traverser.", "Between the islands, there is no water and no air. Only distance, and people to cross it."), { ...MEMORY, isVague: true }),
  name("ehdia", t("Ehdia,Эхдиа,druide,druidesse", "Ehdia,Эхдиа,druid"), t("Ehdia. De loin, tu ne vois qu’une plume bleue. Ça suffit pour la reconnaître.", "Ehdia. From afar, all you see is a blue feather. That is enough to know her."), { ...MEMORY, isSecret: true, link: { href: "https://allodex.eu", label: "Allodex" }, door: { to: "haven", kind: "dark", at: [0, 1.55, 0], away: [0, 0.06, 1], near: 1.5 } }),
]

const NOISE = `
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { float sum = 0.0, size = 0.5; for (int i = 0; i < 5; i++) { sum += noise(p) * size; p = p * 2.03 + 7.1; size *= 0.5; } return sum; }
`

/** Where everything floats. A tall window stacks it, and makes it a little smaller. */
const LAYOUT: Record<string, { wide: Vec; tall: Vec; size: number }> = {
  archivecity: { wide: [-20.6, 4.9, -21], tall: [-5.2, 5.9, -21], size: 0.6 },
  login: { wide: [-2.5, 5, -1], tall: [-3.6, 1.1, 0], size: 0.68 },
  raid: { wide: [10.4, 4.5, -2], tall: [3.7, 4.4, 0], size: 0.68 },
  island: { wide: [4, 3.5, -3], tall: [3.6, 0.8, 0], size: 0.6 },
  ship: { wide: [-4.3, -0.15, 0], tall: [-2.7, -2.85, 1], size: 0.58 },
  guild: { wide: [12.7, -1.9, 1], tall: [4.7, -4.9, 1], size: 0.68 },
  lorebook: { wide: [-10.6, -4.9, 2], tall: [-3.9, -7.6, 1], size: 0.62 },
  nihaz: { wide: [-10.6, -4.9, 2], tall: [-3.9, -7.6, 1], size: 0.62 },
  bench: { wide: [0, -4.5, 3], tall: [0.35, -8.3, 2], size: 0.6 },
  rockcow: { wide: [7.4, -4.9, 2], tall: [4.4, -8.6, 1], size: 0.7 },
  astral: { wide: [0, 0, 0], tall: [0, 0, 0], size: 1 },
  ehdia: { wide: [-4.4, -4.7, 4], tall: [1.35, -5.6, 3], size: 0.92 },
}

// What comes from the game itself, prepared once and for all by hand: shapes in one file, their colours in another.

const FILES = "/allods/"
const pictures = new THREE.TextureLoader()
const shapes = new Map<string, { geometry: THREE.BufferGeometry; map: THREE.Texture }>()
const screens = new Map<number, THREE.Texture>()
let avatar: GLTF | null = null

async function loadPicture(file: string): Promise<THREE.Texture> {
  const map = await pictures.loadAsync(`${FILES}${file}.webp`)
  return Object.assign(map, { flipY: false, colorSpace: THREE.SRGBColorSpace, anisotropy: 8 })
}

/** The files are packed in small numbers. The rest of the place works with plain ones. */
function unpack(mesh: THREE.Mesh): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry().setIndex(mesh.geometry.index)
  const read = (attribute: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, size: number): Float32Array => {
    const numbers = new Float32Array(attribute.count * size)
    for (let i = 0; i < attribute.count; i++) for (let k = 0; k < size; k++) numbers[i * size + k] = attribute.getComponent(i, k)
    return numbers
  }
  for (const [key, size] of [["position", 3], ["normal", 3], ["uv", 2], ["color", 3]] as const) {
    if (mesh.geometry.hasAttribute(key)) geometry.setAttribute(key, new THREE.BufferAttribute(read(mesh.geometry.getAttribute(key), size), size))
  }
  mesh.updateMatrix()
  geometry.applyMatrix4(mesh.matrix)
  // Where every point goes when it breathes in
  const breath = mesh.geometry.morphAttributes.position?.[0]
  if (breath) geometry.userData.breath = read(breath, 3).map((x) => x * mesh.scale.x)
  return geometry
}

async function loadShapes(file: string): Promise<void> {
  const [{ scene }, map] = await Promise.all([loadModel(`${FILES}${file}.pack`), loadPicture(file)])
  for (const mesh of scene.children) if (mesh instanceof THREE.Mesh) shapes.set(mesh.name, { geometry: unpack(mesh), map })
}

// Whatever is missing is replaced below: the place opens anyway.
const load = (): Promise<unknown> => Promise.allSettled([
  ...["ship", "stones", "isle", "city", "telescope", "heroes", "gods", "props"].map(loadShapes),
  ...[4, 5, 6, 7, 8].map(async (version) => screens.set(version, await loadPicture(`login-${version}`))),
  loadModel(`${FILES}ehdia.pack`).then((file) => (avatar = file)),
])

/** A plain shape of the right size, for a file that did not come. */
function standIn(key: string): THREE.BufferGeometry {
  if (key === "ship") return slab([[-70, 0], [-40, -30], [40, -30], [75, 12], [20, 0], [40, 50], [0, 66], [-40, 40], [-10, 0]], 24, 2).rotateY(-Math.PI / 2)
  if (key === "banner") return slab([[-1.3, 1.7], [1.3, 1.7], [1.3, 4.2], [0, 5.4], [-1.3, 4.2]], 0.1)
  if (key === "book") return box(1.1, 0.16, 0.8, 0.03)
  if (key.startsWith("telescope")) return key.endsWith("Tube") ? rod(3, 2, 26).rotateX(0.9).translate(0, 26, 0) : key.endsWith("Mount") ? rod(1.6, 2.4, 26).translate(0, 10, 0) : new THREE.TorusGeometry(24, 0.6, 8, 60).rotateX(Number(key.at(-1))).translate(0, 24, 0)
  if (key === "tree") return new THREE.ConeGeometry(11, 46, 9).translate(0, 22, 0)
  if (key === "nihaz") return turned([[3.4, 4.3], [1.6, 13], [1.8, 15], [0, 17.4]], 20)
  if (["paladin", "warrior", "mage", "scout", "gibberling", "sarn"].includes(key)) return turned([[0.42, 0], [0.18, 1.25], [0.2, 1.5], [0, 1.8]], 20)
  return turned([[34, 0], [32, 48], [39, 50], [14, 78], [0, 104]], 8)
}

interface Allod {
  rock: THREE.BufferGeometry
  cap: THREE.BufferGeometry
  /** Height of the grass above a point. */
  top(x: number, z: number): number
}

/** A piece of land torn off from the rest: flat above, sharp below. Only used when the real ones are missing. */
function tear(seed: number, [width, deep, depth]: Vec, hill = 0.14): Allod {
  const random = createRandom(seed)
  const [a, b] = [random() * 9, random() * 9]
  const rough = (angle: number, down = 0): number => 1 + Math.sin(angle * 5 + a + down * 4) * 0.11 + Math.sin(angle * 11 + b - down * 9) * 0.07
  const height = hill * width
  return {
    rock: mould(new THREE.CylinderGeometry(1, 0.03, 1, 60, 24), (p) => {
      const angle = Math.atan2(p.z, p.x)
      const down = 0.5 - p.y
      const flat = Math.hypot(p.x, p.z) / (1 - down * 0.97)
      const taper = (1 - down) ** 0.62 * (1 + Math.sin(down * 17 + a) * 0.06) * rough(angle, down)
      p.set(Math.cos(angle) * flat * taper * width, -down * deep * (1 + Math.sin(angle * 3 + b) * 0.08), Math.sin(angle) * flat * taper * depth)
    }),
    cap: mould(new THREE.SphereGeometry(1, 60, 16, 0, Math.PI * 2, 0, Math.PI / 2), (p) => {
      const wide = rough(Math.atan2(p.z, p.x)) * 1.03
      p.set(p.x * width * wide, p.y * height - 0.03 * width, p.z * depth * wide)
    }),
    top: (x, z) => {
      const wide = rough(Math.atan2(z / depth, x / width)) * 1.03
      return Math.sqrt(Math.max(0, 1 - (x / width / wide) ** 2 - (z / depth / wide) ** 2)) * height - 0.03 * width
    },
  }
}

/** Behind the login screen: islands that float in the astral, and a painted evening of a game played for years. */
function build(): World {
  const world = new World()
  world.isPainted = true
  world.bloom = 0.42
  Object.assign(world.view, { fov: 42, sway: 1.7, wide: 1.5, tall: 0.62, near: 0.5, far: 900 })
  world.view.position.set(0, 4.6, 30)
  world.view.target.set(0, 0.5, 0)
  const haze = new THREE.FogExp2(0, 0.0078)
  const [dusk, dawn] = [new THREE.Color(0x3a1c62), new THREE.Color(0xa07a9c)]
  world.scene.fog = haze
  world.scene.add(new THREE.HemisphereLight(0xb9a6ff, 0x2a1c4a, 0.85))
  const key = new THREE.DirectionalLight(0xffe2b0, 2.1)
  key.position.set(-16, 24, 26)
  key.castShadow = true
  Object.assign(key.shadow.camera, { left: -20, right: 20, top: 18, bottom: -18, near: 1, far: 90 })
  key.shadow.mapSize.set(2048, 2048)
  key.shadow.bias = -0.002
  world.scene.add(key)
  const rim = new THREE.DirectionalLight(0x59e0e0, 1.1)
  rim.position.set(18, 6, -22)
  world.scene.add(rim)
  const canvas = grain(77, 60, 10, true)

  // The astral

  const sky = { uTime: { value: 0 }, uDay: { value: 0 }, uFlow: { value: 0 }, uSunAt: { value: new THREE.Vector3(0.2, 0.05, -1).normalize() } }
  world.set(new THREE.SphereGeometry(500, 48, 32), new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: sky,
    vertexShader: "varying vec3 vWay; void main() { vWay = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `varying vec3 vWay; uniform float uTime, uDay, uFlow; uniform vec3 uSunAt; ${NOISE}
void main() {
  vec3 way = normalize(vWay); vec2 p = vec2(atan(way.x, -way.z) * 2.3, way.y * 3.6);
  vec2 bend = vec2(fbm(p * 1.2 + uTime * 0.012), fbm(p * 1.2 + 4.7 - uTime * 0.009)); vec2 q = p + (bend - 0.5) * 3.6;
  float mass = fbm(q * 0.9 + 2.0), vein = fbm(vec2(q.x * 1.3, q.y * 3.8) + 9.0), dust = fbm(q * 2.7);
  vec3 color = mix(vec3(0.075, 0.022, 0.16), vec3(0.014, 0.018, 0.075), smoothstep(-0.05, 0.6, way.y));
  color = mix(color, vec3(0.36, 0.09, 0.5), smoothstep(0.4, 0.76, mass) * 0.85);
  color = mix(color, vec3(0.03, 0.38, 0.45), smoothstep(0.46, 0.74, vein) * 0.72);
  color = mix(color, vec3(0.85, 0.42, 0.55), smoothstep(0.62, 0.84, dust) * smoothstep(0.45, 0.7, mass) * 0.5);
  float near = distance(way, uSunAt);
  color = mix(color, vec3(1.2, 0.52, 0.1) * (0.3 + dust * 1.35), min(0.92, exp(-near * 3.4) * 1.05)) + vec3(1.0, 0.7, 0.3) * exp(-near * 10.0) * 0.5;
  vec2 cell = vec2(atan(way.x, -way.z) * 26.0, way.y * 26.0); vec2 id = floor(cell); vec2 inside = fract(cell) - 0.5 - (vec2(hash(id), hash(id + 9.0)) - 0.5) * 0.7;
  color += vec3(0.85, 0.9, 1.0) * exp(-length(inside) * 15.0) * step(0.8, hash(id + 3.0)) * (0.35 + 0.5 * sin(uTime * 1.3 + hash(id) * 40.0)) * 1.6;
  color *= 0.13 + 0.42 * uDay + 0.12 * uFlow;
  gl_FragColor = vec4(color, 1.0);
}`,
  })).receiveShadow = false
  const swell = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: sky,
    vertexShader: "varying vec3 vAt; void main() { vec4 at = modelMatrix * vec4(position, 1.0); vAt = at.xyz; gl_Position = projectionMatrix * viewMatrix * at; }",
    fragmentShader: `varying vec3 vAt; uniform float uTime, uDay, uFlow; ${NOISE}
void main() {
  vec2 p = vAt.xz * vec2(0.036, 0.055); float t = uTime * (0.022 + uFlow * 0.03);
  vec2 bend = vec2(fbm(p + t), fbm(p + 5.0 - t)); vec2 q = p + (bend - 0.5) * 4.2;
  float mass = fbm(q * 0.8); float crest = pow(1.0 - abs(2.0 * fbm(q * 1.15 + 3.0) - 1.0), 7.0); float fine = pow(1.0 - abs(2.0 * fbm(q * 2.6 + 8.0) - 1.0), 9.0);
  vec3 color = mix(vec3(0.07, 0.022, 0.17), vec3(0.03, 0.26, 0.36), smoothstep(0.32, 0.68, mass));
  color += vec3(0.62, 0.22, 0.85) * crest * 0.42 + vec3(0.25, 0.85, 0.9) * fine * 0.3;
  float sun = exp(-pow((vAt.x + vAt.z * 0.2) / (9.0 - vAt.z * 0.12), 2.0));
  color = mix(color, vec3(1.3, 0.58, 0.12) * (0.2 + crest * 1.2 + fine * 0.8), sun * 0.72 * smoothstep(20.0, -50.0, vAt.z));
  float away = distance(vAt.xz, vec2(0.0, 30.0));
  gl_FragColor = vec4(color * (0.13 + 0.42 * uDay + 0.14 * uFlow), smoothstep(330.0, 50.0, away));
}`,
  })
  world.set(new THREE.PlaneGeometry(900, 700), swell, [0, -17, -240], [-Math.PI / 2, 0, 0]).receiveShadow = false

  // Land that nobody has visited yet

  const crumbs = createRandom(12)
  const strangers: [number, number, number, number][] = [[-62, -9, -92, 8], [-30, -13, -84, 5], [44, -9, -88, 7], [70, 2, -100, 9], [12, -12, -96, 5], [-10, 30, -120, 7], [27, 34, -118, 8], [-74, 30, -125, 10], [84, 30, -130, 11], [-112, 6, -140, 13], [-38, 4, -170, 10], [58, 12, -165, 9], [128, -6, -180, 16], [-20, 48, -170, 11], [22.5, -9.5, -30, 1.6], [27, 14, -40, 2.2]]
  const scatter = (geometry: THREE.BufferGeometry, look: Matter, places: THREE.Matrix4[]): THREE.InstancedMesh => {
    const material = world.matter(look)
    material.vertexColors = geometry.hasAttribute("color")
    const mesh = new THREE.InstancedMesh(geometry, material, places.length)
    places.forEach((matrix, i) => mesh.setMatrixAt(i, matrix))
    mesh.computeBoundingSphere()
    world.scene.add(mesh)
    return mesh
  }
  const lands = ["stone01", "stone02", "stone03"].map((key, kind) => ({ key, width: [122, 88, 65][kind], places: strangers.filter((_, i) => i % 3 === kind) }))
  for (const [kind, { key, width, places }] of lands.entries()) {
    const shape = shapes.get(key)
    const plain = tear(kind + 3, [width / 2, width * 0.7, width * 0.4])
    const spots = places.map(([x, y, z, size], i) => placeAt([x, y, z], [0, i * 1.7 + kind, 0], [(size * 2) / width, (size * 1.7) / width, (size * 2) / width]))
    if (shape) scatter(shape.geometry, { color: 0xe8d8ff, map: shape.map, roughness: 1, emissive: 0xffffff, emissiveMap: shape.map, glow: 0.5, isDoubleSided: true, isAlphaTested: true }, spots)
    else scatter(plain.rock, { color: 0x5d4270, roughness: 1, bump: canvas }, spots), scatter(plain.cap, { color: 0x4f8f80, roughness: 1, bump: canvas }, spots)
  }
  const pebble = mould(new THREE.IcosahedronGeometry(1, 3), (p) => p.multiplyScalar(1 + Math.sin(p.x * 5) * 0.14 + Math.sin(p.y * 6 + p.z * 4) * 0.14))
  const pebbles = scatter(pebble, { color: 0x7a5f86, roughness: 1, bump: canvas }, Array.from({ length: 70 }, () => {
    const depth = crumbs()
    return placeAt([(crumbs() - 0.5) * (44 + depth * 60), (crumbs() - 0.46) * (22 + depth * 26), 4 - depth * 60], [crumbs() * 6, crumbs() * 6, 0], [0.08, 0.13, 0.22, 0.38][Math.floor(crumbs() * 4)] * (1 + depth * 1.6))
  }))

  // What everything is made of

  const gold = { color: 0xe0a848, metalness: 0.75, roughness: 0.35 }
  const darkWood = { color: 0x6d3f2b, roughness: 0.75, bump: canvas }
  const cream = { color: 0xefe2c2, roughness: 0.9, bump: canvas }
  /** Puts something of the game among the rest. */
  const real = (thing: Thing, key: string, at: Vec, turn: number | Vec, size: number | Vec, look: Matter = {}, parent: THREE.Object3D = thing.group): THREE.Mesh => {
    const shape = shapes.get(key)
    const geometry = shape?.geometry ?? standIn(key)
    const skin: Matter = shape ? { map: shape.map, roughness: 0.85, emissive: 0xffffff, emissiveMap: shape.map, glow: 0.12, isDoubleSided: true, isAlphaTested: true } : { color: 0xb89a7a, roughness: 0.9, bump: canvas }
    const mesh = thing.add(geometry, { ...skin, ...look }, at, typeof turn === "number" ? [0, turn, 0] : turn, parent)
    mesh.scale.set(...(typeof size === "number" ? ([size, size, size] as Vec) : size))
    ;(mesh.material as THREE.MeshStandardMaterial).vertexColors = geometry.hasAttribute("color")
    return mesh
  }
  const realMany = (thing: Thing, key: string, places: THREE.Matrix4[]): void => {
    const shape = shapes.get(key)
    const geometry = shape?.geometry ?? standIn(key)
    const mesh = thing.many(geometry, shape ? { map: shape.map, roughness: 0.85, emissive: 0xffffff, emissiveMap: shape.map, glow: 0.14, isDoubleSided: true, isAlphaTested: true } : { color: 0xb89a7a, roughness: 0.9 }, places)
    ;(mesh.material as THREE.MeshStandardMaterial).vertexColors = geometry.hasAttribute("color")
  }
  /** Between two poses, one point after the other. */
  const breathe = (mesh: THREE.Mesh, amount: number): void => {
    const { position } = mesh.geometry.attributes
    const breath = mesh.geometry.userData.breath as Float32Array | undefined
    if (!breath) return
    const still = (mesh.geometry.userData.still ??= position.array.slice()) as Float32Array
    for (let i = 0; i < still.length; i++) position.array[i] = still[i] + breath[i] * amount
    position.needsUpdate = true
  }
  /** A stone of the astral, with its top at zero in the middle. Returns the height of the grass. */
  const ground = (thing: Thing, key: string, [width, deep]: [number, number], turn: number, seed: number, look: Matter = {}): Allod["top"] => {
    const shape = shapes.get(key)
    if (!shape) {
      const land = tear(seed, [width, deep, width * 0.75], 0.08)
      thing.add(land.rock, { color: 0x7b5a63, roughness: 1, bump: canvas })
      thing.add(land.cap, { color: 0x67a05a, roughness: 1, bump: canvas })
      return land.top
    }
    shape.geometry.computeBoundingBox()
    const native = shape.geometry.boundingBox!.getSize(new THREE.Vector3())
    const scale: Vec = [(width * 2) / Math.max(native.x, native.z), deep / native.y, (width * 2) / Math.max(native.x, native.z)]
    const geometry = shape.geometry.clone().applyMatrix4(placeAt([0, 0, 0], [0, turn, 0], scale))
    const { position } = geometry.attributes
    const corner = (i: number): THREE.Vector3 => new THREE.Vector3().fromBufferAttribute(position, geometry.index ? geometry.index.getX(i) : i)
    const faces = Array.from({ length: (geometry.index?.count ?? position.count) / 3 }, (_, i) => [corner(i * 3), corner(i * 3 + 1), corner(i * 3 + 2)])
    const top = (x: number, z: number): number => {
      let highest = -Infinity
      for (const [a, b, c] of faces) {
        const area = (b.x - a.x) * (c.z - a.z) - (c.x - a.x) * (b.z - a.z)
        if (Math.abs(area) < 1e-6) continue
        const u = ((x - a.x) * (c.z - a.z) - (c.x - a.x) * (z - a.z)) / area
        const v = ((b.x - a.x) * (z - a.z) - (x - a.x) * (b.z - a.z)) / area
        if (u >= 0 && v >= 0 && u + v <= 1) highest = Math.max(highest, a.y + (b.y - a.y) * u + (c.y - a.y) * v)
      }
      return highest
    }
    const middle = top(0, 0)
    geometry.translate(0, -middle, 0)
    thing.add(geometry, { color: 0xf2e6ff, map: shape.map, roughness: 1, emissive: 0xffffff, emissiveMap: shape.map, glow: 0.28, isDoubleSided: true, isAlphaTested: true, ...look })
    return (x, z) => Math.max(-deep * 0.5, top(x, z) - middle)
  }
  const tufts = (thing: Thing, top: Allod["top"], count: number, width: number, depth: number, color: THREE.ColorRepresentation): void => {
    const random = createRandom(count * 7)
    const blade = mould(new THREE.ConeGeometry(0.035, 0.34, 5, 3), (p) => (p.x += (p.y + 0.17) ** 2 * 0.9))
    thing.many(blade, { color, roughness: 1, isInkless: true }, Array.from({ length: count }, () => {
      const [angle, away] = [random() * 6.3, Math.sqrt(random()) * 0.9]
      const [x, z] = [Math.cos(angle) * away * width, Math.sin(angle) * away * depth]
      return placeAt([x, top(x, z) + 0.11, z], [0, random() * 6, (random() - 0.5) * 0.5], 0.7 + random() * 0.8)
    }))
  }

  // The ship

  const ship = world.thing("ship", { at: LAYOUT.ship.wide, pool: 8, reach: 9, anchor: [2.9, -1.5, 1.5], heart: [0, 0.4, 0] })
  real(ship, "ship", [0, 0, 0], 1.02, 0.052, { glow: 0.2 })
  const glint = new THREE.PointLight(0xa58bff, 0, 11, 1.4)
  glint.position.set(-4.1, 0.4, -0.6)
  ship.group.add(glint)
  // Its wake holds long enough for somebody to walk on it
  const wayAt = (u: number): THREE.Vector3 => new THREE.Vector3(-3.7 - u * 7.6, 0.1 - u * 0.2 + Math.sin(u * 5) * 0.5, -2.2 - u * 3.4 - u * u * 3)
  const wake = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uTime: sky.uTime, uLit: ship.reveal.uLit },
    vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `varying vec2 vUv; uniform float uTime, uLit; ${NOISE}
void main() {
  float along = vUv.x; float side = abs(vUv.y - 0.5) * 2.0; float flow = fbm(vec2(along * 16.0 + uTime * 1.4, vUv.y * 5.0));
  float body = smoothstep(1.0, 0.55, side + (flow - 0.5) * 0.9 * along); float edge = smoothstep(0.55, 0.8, side) * body;
  vec3 color = mix(vec3(0.45, 0.32, 1.0), vec3(0.2, 0.85, 0.95), along) * (0.35 + flow * 0.9) + vec3(1.0, 0.8, 0.5) * edge * 0.8;
  gl_FragColor = vec4(color * body * pow(max(0.0, 1.0 - along), 0.7) * uLit * 0.8, 1.0);
}`,
  })
  const trail = new THREE.PlaneGeometry(1, 1, 60, 6)
  {
    const { position, uv } = trail.attributes
    for (let i = 0; i < position.count; i++) {
      const [u, v] = [position.getX(i) + 0.5, position.getY(i)]
      const at = wayAt(u)
      uv.setXY(i, u, v + 0.5)
      position.setXYZ(i, at.x, at.y - v * (0.8 + u * 1.3), at.z + v * (1.1 + u * 1.5))
    }
  }
  ship.group.add(new THREE.Mesh(trail, wake))
  const walker = new THREE.Group()
  ship.group.add(walker)
  const dark = { color: 0x201430, roughness: 1 }
  ship.add(turned([[0, 0.62], [0.09, 0.6], [0.13, 0.42], [0.17, 0.12], [0, 0.12]], 16), dark, [0, 0, 0], [0, 0, 0], walker)
  ship.add(ball(0.1, 14), dark, [0, 0.72, 0], [0, 0, 0], walker)
  const legs = [-1, 1].map((side) => ship.add(mould(rod(0.045, 0.035, 0.3, 8), (p) => (p.y -= 0.15)), dark, [0, 0.2, side * 0.05], [0, 0, 0], walker))
  let push = 0
  ship.touch = () => {
    push = 1
    playTone({ frequency: 73, duration: 2.6, gain: 0.2, type: "triangle" })
    playNoise({ frequency: 260, duration: 1.6, gain: 0.35, q: 0.7 })
  }
  ship.update = (dt, time, lit) => {
    push *= Math.exp(-dt * 0.9)
    glint.intensity = lit * (6 + Math.sin(time * 3.1) * 1.5 + push * 26)
    const step = (time * 0.034) % 1
    walker.position.copy(wayAt(0.72 - step * 0.62)).add(new THREE.Vector3(0, 0.05 + Math.abs(Math.sin(time * 5)) * 0.03, 0))
    walker.scale.setScalar(1.35 * Math.min(1, step * 12, (1 - step) * 12))
    legs.forEach((leg, i) => (leg.rotation.z = Math.sin(time * 5 + i * Math.PI) * 0.5))
  }

  // The island that two sides want

  const island = world.thing("island", { at: LAYOUT.island.wide, pool: 7, reach: 8, anchor: [-1.4, -1.5, 3], heart: [0, 0.4, 0] })
  const top = ground(island, "stone01", [3.7, 4.9], 0.35, 18)
  tufts(island, top, 90, 3, 2.2, 0x9fae3c)
  // The League on one side, the Empire on the other
  const [church, works]: [Vec, Vec] = [[-1.75, top(-1.75, -0.3) - 0.05, -0.3], [1.75, top(1.75, -0.4) - 0.05, -0.4]]
  real(island, "league", church, 0.42, 0.0195, { glow: 0.16 })
  const factory = real(island, "empire", works, -0.45, 0.036, { glow: 0.16 })
  const chimney = new THREE.Vector3()
  {
    const { position } = factory.geometry.attributes
    let highest = 0
    for (let i = 1; i < position.count; i++) if (position.getY(i) > position.getY(highest)) highest = i
    chimney.fromBufferAttribute(position, highest).multiplyScalar(0.036).applyAxisAngle(new THREE.Vector3(0, 1, 0), -0.45).add(new THREE.Vector3(...works))
  }
  for (const [x, z, size, turn] of [[-0.35, 0.5, 0.027, 0], [0.35, 0.95, 0.021, 2], [0.15, -0.9, 0.03, 4], [-2.75, 0.75, 0.02, 1]]) real(island, "tree", [x, top(x, z) + 6 * size, z], turn, size, { color: 0xd8f0a8, isInkless: true })
  const smoke = [0, 1, 2, 3, 4, 5, 6].map(() => {
    const matter = island.matter({ color: 0xbda9c9, roughness: 1, opacity: 0.5 })
    return { matter, puff: island.add(pebble, matter) }
  })
  // The roots stop short
  const roots = createRandom(403)
  for (let i = 0; i < 12; i++) {
    const [angle, away, start, long] = [i * 0.52 + roots(), 0.5 + roots() * 1.1, -2 - roots() * 0.9, 0.7 + roots() * 0.9]
    const [x, z] = [Math.cos(angle) * away, Math.sin(angle) * away * 0.8]
    island.add(tube([[x * 0.8, start, z * 0.8], [x, start - long * 0.4, z], [x * 0.94 + (roots() - 0.5) * 0.2, start - long * 0.75, z * 1.04], [x * 1.1, start - long, z * 1.1]], 0.035, 6), { color: 0x8a6446, roughness: 1 })
  }
  // The very bottom of it is the back of a bench
  const iron = { color: 0x4b4550, metalness: 0.5, roughness: 0.6, bump: canvas }
  for (let i = 0; i < 3; i++) island.add(box(1.2, 0.12, 0.06, 0.02), { color: 0xb27a45, roughness: 0.7, bump: canvas }, [0, -4.42 - i * 0.2, 0.25])
  for (const x of [-0.48, 0.48]) island.add(box(0.08, 0.85, 0.08, 0.02), iron, [x, -4.55, 0.2])
  island.touch = () => playNoise({ frequency: 520, duration: 1.1, gain: 0.25, q: 0.5 })
  island.update = (_, time, lit) => smoke.forEach(({ puff, matter }, i) => {
    const u = (time * 0.09 + i / 7) % 1
    puff.position.set(chimney.x + u * u * 1.2 + Math.sin(u * 9 + i) * 0.08, chimney.y + u * 1.5, chimney.z)
    puff.scale.setScalar(0.1 + u * 0.32)
    matter.opacity = lit * 0.55 * Math.sin(Math.PI * u)
  })

  // Two seats

  const bench = world.thing("bench", { at: LAYOUT.bench.wide, turn: 0.2, pool: 4, reach: 4, anchor: [0, -0.62, 1.5], heart: [0, 0.8, 0] })
  tufts(bench, ground(bench, "stone07", [2.3, 2.3], 0.5, 26), 80, 1.9, 1.3, 0xa8b83e)
  const slat = { color: 0xb9793f, roughness: 0.6, bump: canvas }
  for (let i = 0; i < 4; i++) bench.add(box(2.7, 0.07, 0.17, 0.025), slat, [0, 0.82, 0.32 - i * 0.2])
  for (let i = 0; i < 3; i++) bench.add(box(2.7, 0.19, 0.06, 0.025), slat, [0, 1.12 + i * 0.25, -0.43 - i * 0.06], [-0.2, 0, 0])
  for (const x of [-1.12, 1.12]) {
    bench.add(tube([[x, 0.08, 0.42], [x, 0.45, 0.34], [x, 0.77, 0.36]], 0.05, 9), iron)
    bench.add(tube([[x, 0.08, -0.5], [x, 0.5, -0.36], [x, 0.8, -0.36], [x, 1.25, -0.48], [x, 1.74, -0.6]], 0.05, 9), iron)
    bench.add(tube([[x, 0.8, 0.38], [x, 1.1, 0.46], [x, 1.2, 0.2], [x, 1.18, -0.42]], 0.04, 9), iron)
  }
  const camera = new THREE.Group()
  camera.position.set(-0.62, 0.87, 0.06)
  camera.rotation.y = 0.35
  camera.scale.setScalar(1.35)
  bench.group.add(camera)
  const leather = { color: 0x9a4a30, roughness: 0.7, bump: canvas }
  bench.add(box(0.62, 0.38, 0.2, 0.05), leather, [0, 0.2, 0], [0, 0, 0], camera)
  bench.add(box(0.6, 0.09, 0.2, 0.03), { color: 0xd9d4cc, metalness: 0.7, roughness: 0.35 }, [0, 0.41, 0], [0, 0, 0], camera)
  bench.add(box(0.2, 0.12, 0.16, 0.03), { color: 0xd9d4cc, metalness: 0.7, roughness: 0.35 }, [0, 0.49, 0], [0, 0, 0], camera)
  bench.add(turned([[0, 0], [0.16, 0], [0.16, 0.14], [0.14, 0.16], [0.14, 0.24], [0.11, 0.24], [0.1, 0.18], [0, 0.17]], 30), { color: 0x35303a, metalness: 0.6, roughness: 0.3 }, [0, 0.19, 0.1], [Math.PI / 2, 0, 0], camera)
  bench.add(new THREE.CircleGeometry(0.1, 24), { color: 0x3a5a9a, metalness: 0.4, roughness: 0.05 }, [0, 0.19, 0.3], [0, 0, 0], camera)
  bench.add(tube([[-0.3, 0.36, 0], [-0.5, 0.2, 0.2], [-0.36, 0.02, 0.4], [0.05, 0.02, 0.5], [0.42, 0.03, 0.34], [0.42, 0.24, 0.1], [0.3, 0.36, 0]], 0.022, 6), { color: 0x9b5b33, roughness: 0.8 }, [0, 0, 0], [0, 0, 0], camera)
  const flashMatter = bench.matter({ color: 0xffffff, emissive: 0xffffff, glow: 0.2 })
  bench.add(box(0.1, 0.07, 0.02, 0.01), flashMatter, [0.2, 0.43, 0.105], [0, 0, 0], camera)
  const letter = paint(256, 160, (c) => {
    c.fillStyle = "#f7edd2"
    c.fillRect(0, 0, 256, 160)
    c.fillStyle = "#2a3a7c"
    c.font = "italic 700 66px 'Space Grotesk Variable', sans-serif"
    c.textAlign = "center"
    c.fillText(t("Viens", "Come"), 128, 72, 230)
    c.fillText(t("voir.", "and see."), 128, 134, 230)
  })
  // Folded in two, like a little roof
  bench.add(box(0.86, 0.54, 0.012, 0.004), { color: 0xffffff, map: letter, roughness: 0.9 }, [0.6, 1.09, 0.2], [-0.42, -0.15, 0])
  bench.add(box(0.86, 0.54, 0.012, 0.004), { ...cream, color: 0xe9dcb8 }, [0.63, 1.09, -0.03], [0.42, -0.15, 0])
  const flash = new THREE.PointLight(0xffffff, 0, 9, 1.3)
  flash.position.set(-0.4, 1.4, 1)
  bench.group.add(flash)
  let shot = 0
  bench.touch = () => {
    shot = 1
    playNoise({ frequency: 3200, duration: 0.05, gain: 0.7, q: 4 })
    setTimeout(playNoise, 110, { frequency: 2100, duration: 0.07, gain: 0.5, q: 3 })
  }
  bench.update = (dt, _, lit) => {
    shot *= Math.exp(-dt * 5)
    flash.intensity = shot * lit * 60
    flashMatter.emissiveIntensity = 0.2 + shot * 14
  }

  // The guild

  const guild = world.thing("guild", { at: LAYOUT.guild.wide, turn: -0.2, pool: 4.6, reach: 5.6, anchor: [0.1, -0.35, 1.3], heart: [0, 2.2, 0] })
  tufts(guild, ground(guild, "stone07", [1.85, 2.2], 1.9, 40), 40, 1.5, 1.1, 0xa8b83e)
  const flag = new THREE.Group()
  flag.position.set(0.3, 0.45, -0.25)
  guild.group.add(flag)
  real(guild, "banner", [0, 0, 0], 0, 0.78, { glow: 0.2 }, flag)
  // A top hat, a monocle: distinguished
  const crest = new THREE.Group()
  crest.position.set(0, 2.42, 0.42)
  crest.scale.setScalar(0.92)
  flag.add(crest)
  guild.add(turned([[0, 0.03], [0.6, 0.02], [0.62, -0.03], [0, -0.03]], 44), { color: 0x4f1658, roughness: 0.7, bump: canvas }, [0, 0, 0], [Math.PI / 2, 0, 0], crest)
  guild.add(new THREE.TorusGeometry(0.61, 0.045, 10, 48), gold, [0, 0, 0.02], [0, 0, 0], crest)
  guild.add(slab([[-0.4, 0], [0.4, 0], [0.4, 0.06], [0.25, 0.08], [0.24, 0.4], [-0.24, 0.4], [-0.25, 0.08], [-0.4, 0.06]], 0.05, 0.012), { ...gold, emissive: 0xffc860, glow: 0.25 }, [0, 0.03, 0.04], [0, 0, -0.08], crest)
  guild.add(new THREE.TorusGeometry(0.13, 0.03, 10, 30), { ...gold, emissive: 0xffc860, glow: 0.25 }, [0.12, -0.2, 0.06], [0, 0, 0], crest)
  guild.add(tube([[0.25, -0.2, 0.06], [0.33, -0.34, 0.07], [0.22, -0.44, 0.06]], 0.013, 6), gold, [0, 0, 0], [0, 0, 0], crest)
  // Whoever is still connected
  const icons = Array.from({ length: 6 }, (_, i) => {
    const matter = guild.matter({ color: 0x39305a, emissive: 0x6dffb0, glow: 0, roughness: 0.5 })
    const at: Vec = [-1.45 + (i % 2) * 0.1, 4.2 - i * 0.5, 0.1]
    guild.add(new THREE.TorusGeometry(0.17, 0.035, 10, 28), matter, at)
    guild.add(turned([[0, 0.02], [0.13, 0.01], [0.13, -0.02], [0, -0.02]], 24), { color: [0xe8a35c, 0x7fb8e8, 0xe87f9a, 0xb7d66a, 0xc79af0, 0xf0d070][i], roughness: 0.6 }, at, [Math.PI / 2, 0, 0])
    return matter
  })
  const tabby = paint(256, 256, (c) => {
    c.fillStyle = "#8f7a72"
    c.fillRect(0, 0, 256, 256)
    c.fillStyle = "#43343a"
    for (let i = 0; i < 9; i++) c.fillRect(i * 29, 0, 11, 175)
    c.fillStyle = "#e9dccb"
    c.fillRect(0, 205, 256, 51)
  })
  const fur = { color: 0xffffff, map: tabby, roughness: 1, bump: canvas }
  const cat = new THREE.Group()
  cat.position.set(0.5, 0.44, 0.6)
  cat.rotation.y = -0.25
  cat.scale.setScalar(1.35)
  guild.group.add(cat)
  const belly = guild.add(mould(ball(0.38, 34), (p) => p.set(p.x * 1.3, p.y * 0.72 + (p.x > 0 ? 0.03 : 0), p.z * 0.9)), fur, [0.05, 0, 0], [0, 0, 0], cat)
  guild.add(mould(ball(0.23, 26), (p) => p.set(p.x * 1.08, p.y * 0.9, p.z * 0.95)), fur, [-0.42, 0.16, 0.14], [0, -0.5, 0], cat)
  for (const side of [-1, 1]) guild.add(new THREE.ConeGeometry(0.1, 0.21, 4), { color: 0x6d5a56, roughness: 1 }, [-0.42 + side * 0.13, 0.4, 0.13], [0, 0.78, side * -0.16], cat)
  guild.add(tube([[0.5, -0.1, 0], [0.62, -0.13, 0.24], [0.34, -0.15, 0.42], [-0.05, -0.14, 0.42]], 0.07, 9), { color: 0x43343a, roughness: 1 }, [0, 0, 0], [0, 0, 0], cat)
  guild.add(tube([[-0.5, -0.26, 0.5], [-0.86, -0.1, 0.42], [-0.9, 0.14, 0.32]], 0.03, 7), iron, [0, 0, 0], [0, 0, 0], cat)
  guild.add(mould(ball(0.1, 18), (p) => (p.y *= 1.4)), { color: 0xd9d4e0, metalness: 0.6, roughness: 0.35 }, [-0.84, 0.23, 0.29], [0.2, 0, -0.5], cat)
  let purring = 0
  guild.touch = () => {
    purring = 1
    for (let i = 0; i < 9; i++) setTimeout(playNoise, i * 70, { frequency: 90, duration: 0.06, gain: 0.7, q: 1 })
  }
  guild.update = (dt, time) => {
    purring *= Math.exp(-dt * 0.8)
    flag.rotation.set(Math.sin(time * 1.1) * 0.02, -0.12 + Math.sin(time * 0.5) * 0.1, Math.sin(time * 0.7) * 0.015)
    // One by one they go to bed. The cat does not hang up.
    const evening = time % 15
    icons.forEach((matter, i) => {
      const isOn = i === 5 || evening < 1.5 + i * 1.7 || evening > 14.4
      const goal = isOn ? (i === 5 ? 1.3 + Math.sin(time * 26) * 0.45 : 1.3) : 0
      matter.emissiveIntensity += (goal - matter.emissiveIntensity) * (1 - Math.exp(-dt * 9))
    })
    belly.scale.y = 1 + Math.sin(time * 1.9) * 0.05 + Math.sin(time * 52) * 0.012 * (0.4 + purring)
  }

  // The group in front of the observatory

  const raid = world.thing("raid", { at: LAYOUT.raid.wide, turn: -0.18, pool: 6, reach: 6.5, anchor: [0.4, -0.62, 2.2], heart: [0, 1.2, 0] })
  const plateau = ground(raid, "stone02", [3.3, 3.3], -1.03, 51)
  // The instrument that watches over the boss
  const scope = new THREE.Group()
  scope.position.set(0.55, plateau(0.5, -0.7) + 0.35, -0.8)
  scope.scale.setScalar(0.076)
  raid.group.add(scope)
  const marble = { color: 0xcfc3dd, roughness: 0.7, bump: canvas }
  raid.add(turned([[0, 0.5], [0.72, 0.5], [0.76, 0.42], [0.76, 0.3], [1.08, 0.3], [1.12, 0.22], [1.12, 0], [0, 0]], 44), marble, [0.55, plateau(0.5, -0.7) - 0.1, -0.8])
  for (const part of ["Mount", "Tube"]) real(raid, `telescope${part}`, [0, 0, 0], 0, 1, { color: 0x9a7048, glow: 0.12 }, scope)
  const rings = [1, 2, 3, 4].map((i) => {
    const pivot = new THREE.Group()
    scope.add(pivot)
    const ring = real(raid, `telescopeRing0${i}`, [0, 0, 0], 0, 1, { color: 0x9a7048, glow: 0.12 }, pivot)
    ring.geometry.computeBoundingBox()
    ring.geometry.boundingBox!.getCenter(pivot.position)
    ring.position.copy(pivot.position).negate()
    return pivot
  })
  // Everybody is ready. Almost.
  const heroes: [string, number, number, number, number][] = [["paladin", -2.5, 0.75, 0.68, 0.3], ["mage", -1.6, 1.15, 0.66, 0.2], ["warrior", -0.68, 1.4, 0.6, 0.1], ["scout", 0.2, 1.5, 0.68, 0], ["gibberling", 2.05, 1.05, 0.86, -0.6]]
  const party = heroes.map(([key, x, z, size, turn], i) => {
    const floor = plateau(x, z)
    const hero = real(raid, key, [x, floor, z], turn, size, { glow: 0.45 })
    const isReady = i !== 4
    const card = new THREE.Group()
    card.position.set(x, floor + 1.9, z)
    raid.group.add(card)
    const square = (half: number): [number, number][] => [[-half, -half], [half, -half], [half, half], [-half, half]]
    raid.add(slab(square(0.27), 0.05, 0.015, [square(0.18)]), { color: isReady ? 0x9a86b8 : 0xe07a5a, roughness: 0.7 }, [0, 0, 0], [0, 0, 0], card)
    if (isReady) raid.add(tube([[-0.17, 0.02, 0.06], [-0.03, -0.14, 0.06], [0.28, 0.33, 0.06]], 0.06, 8, 16), { color: 0x1d5a30, emissive: 0x28e868, glow: 0.9 }, [0, 0, 0], [0, 0, 0], card)
    return { hero, card, floor }
  })
  let hop = 0
  raid.touch = () => {
    hop = 1
    for (let i = 0; i < 4; i++) setTimeout(playTone, i * 130, { frequency: 520 + i * 90, duration: 0.25, gain: 0.1, type: "triangle" })
  }
  raid.update = (dt, time) => {
    hop = Math.max(0, hop - dt * 0.7)
    rings.forEach((ring, i) => ring.rotation.set(0, time * [0.21, -0.16, 0.12, -0.09][i], 0))
    party.forEach(({ hero, card, floor }, i) => {
      const jump = i < 4 ? Math.max(0, Math.sin((1 - hop) * 16 - i * 0.7)) * hop * 0.35 : 0
      hero.position.y = floor + jump
      if (raid.lit > 0) breathe(hero, 0.5 - Math.cos(time * 1.5 + i * 1.3) * 0.5)
      card.position.y = floor + (i === 4 ? 1.55 : 1.85) + jump + Math.sin(time * 1.3 + i) * 0.04
    })
  }

  // The book, and who comes out of it

  const TILT = 0.52
  const [PAGE_WIDE, PAGE_TALL, BOOK] = [2.75, 3.7, 5.7]
  const lorebook = world.thing("lorebook", { at: LAYOUT.lorebook.wide, turn: 0.16, pool: 5, reach: 6, anchor: [0.2, -0.75, 2.3], heart: [0, 0.3, 0.6] })
  lorebook.group.rotation.x = TILT
  const book = real(lorebook, "book", [0, 0, 0], 0, BOOK, { glow: 0.06, roughness: 1 })
  /** Height of the page, where a pen would touch it. */
  const paper = (() => {
    const pen = new THREE.Raycaster()
    const mesh = new THREE.Mesh(book.geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }))
    return (x: number, z: number): number => {
      pen.set(new THREE.Vector3(x / BOOK, 1, z / BOOK), new THREE.Vector3(0, -1, 0))
      return (pen.intersectObject(mesh)[0]?.point.y ?? 0.1) * BOOK
    }
  })()
  const margin = paint(256, 1024, (c) => {
    // The note runs down the margin, as far as the door.
    c.strokeStyle = "#1f58c0"
    c.lineWidth = 17
    c.lineCap = "round"
    c.beginPath()
    for (let i = 0; i < 150; i++) {
      const [x, y] = [128 + Math.sin(i * 0.8) * (46 + Math.sin(i * 0.23) * 22), 40 + i * 4.4]
      if (i % 19 === 0) c.moveTo(x, y)
      else c.lineTo(x, y)
    }
    c.stroke()
    const doorway = (): void => {
      c.beginPath()
      c.moveTo(38, 985)
      c.lineTo(38, 815)
      c.arc(128, 815, 90, Math.PI, 0)
      c.lineTo(218, 985)
      c.closePath()
    }
    c.fillStyle = "#ffc24a"
    doorway()
    c.fill()
    doorway()
    c.stroke()
    c.fillStyle = "#1f58c0"
    c.beginPath()
    c.arc(186, 890, 16, 0, 7)
    c.fill()
  })
  lorebook.add(mould(new THREE.PlaneGeometry(0.62, 2.7, 6, 14), (p) => {
    const [x, z] = [p.x + 2.2, 0.05 - p.y]
    p.set(x, paper(x, z) + 0.035, z)
  }), { color: 0xffffff, map: margin, roughness: 1, isDoubleSided: true, isAlphaTested: true, isInkless: true })
  // A page that turns when it is asked to
  const leaf = new THREE.Group()
  leaf.position.set(0, 0.5, 0)
  lorebook.group.add(leaf)
  lorebook.add(mould(new THREE.PlaneGeometry(PAGE_WIDE * 0.96, PAGE_TALL * 0.97, 14, 2), (p) => {
    const s = p.x / (PAGE_WIDE * 0.96) + 0.5
    p.set(s * PAGE_WIDE * 0.96, Math.sin(s * Math.PI) * 0.35, -p.y)
  }), { ...cream, isDoubleSided: true }, [0, 0, 0], [0, 0, 0], leaf)
  let flip = 0
  lorebook.touch = () => {
    flip = 1
    playNoise({ frequency: 1900, duration: 0.55, gain: 0.35, q: 0.7 })
  }
  lorebook.update = (dt) => {
    flip = Math.max(0, flip - dt * 0.55)
    leaf.visible = flip > 0
    leaf.rotation.z = 0.12 + (1 - flip) ** 2 * (3 - 2 * (1 - flip)) * 2.85
  }

  const nihaz = world.thing("nihaz", { at: LAYOUT.nihaz.wide, turn: 0.16, pool: 4, reach: 4.4, anchor: [0, 3.05, -0.9], heart: [0, 1.4, 0] })
  nihaz.group.rotation.x = TILT
  const gods = ([["nihaz", -1.5, -0.55, 0.3, 0.225, 4.3], ["sarn", 1.45, -0.45, -0.35, 1.75, 0]] as const).map(([key, x, z, turn, size, low]) => {
    const figure = new THREE.Group()
    figure.position.set(x, paper(x, z) - 0.05, z)
    figure.rotation.set(-TILT, turn, 0)
    nihaz.group.add(figure)
    return { figure, body: real(nihaz, key, [0, -low * size, 0], 0, size, { glow: 0.45 }, figure) }
  })
  // One pool of ink, from one page to the other
  const puddle = new THREE.SplineCurve([[2.1, 0.1], [2.3, 0.62], [1.7, 1.05], [0.9, 0.86], [0.35, 1.12], [-0.4, 0.95], [-1.1, 1.18], [-2.1, 0.88], [-2.25, 0.34], [-1.7, -0.1], [-0.9, 0.22], [-0.3, 0.42], [0.4, 0.3], [1.1, -0.12], [2.1, 0.1]].map(([x, y]) => new THREE.Vector2(x, y))).getPoints(130)
  const spilt = { color: 0x1a0b33, roughness: 0.08, metalness: 0.3, emissive: 0x4a1f9a, glow: 0.35, isDoubleSided: true }
  const stain = (outline: [number, number][]): THREE.BufferGeometry => mould(new THREE.PlaneGeometry(1, 1, 60, 10), (p) => {
    const x = outline[0][0] + (0.5 - p.x) * (outline[1][0] - outline[0][0])
    const crossing = puddle.flatMap(({ x: px, y }, i) => {
      const next = puddle[(i + 1) % puddle.length]
      return (px - x) * (next.x - x) <= 0 && px !== next.x ? [y + ((x - px) / (next.x - px)) * (next.y - y)] : []
    })
    const [low, high] = crossing.length ? [Math.min(...crossing), Math.max(...crossing)] : [0.5, 0.5]
    const z = low + (p.y + 0.5) * (high - low)
    p.set(x, paper(x, z) + 0.05, z)
  })
  nihaz.add(stain([[2.27, 0], [-2.24, 0]]), spilt)
  for (const [x, z, size] of [[-2.55, 0.9, 0.1], [-1.5, 1.45, 0.13], [-0.6, 1.35, 0.08], [2.6, 0.3, 0.09], [-2.62, 0.2, 0.06], [0.9, 1.35, 0.1]]) nihaz.add(mould(ball(size, 14), (p) => (p.y *= 0.25)), spilt, [x, paper(x, z) + 0.03, z])
  let spell = 0
  nihaz.touch = () => {
    spell = 1
    for (const [i, frequency] of [196, 233, 311].entries()) setTimeout(playTone, i * 160, { frequency, duration: 1.8, gain: 0.1 })
  }
  nihaz.update = (dt, time) => {
    spell *= Math.exp(-dt * 0.9)
    gods.forEach(({ figure, body }, i) => {
      figure.rotation.z = Math.sin(time * 0.8 + i * 2) * 0.02
      if (nihaz.lit > 0) breathe(body, 0.5 - Math.cos(time * 1.25 + i * 2) * 0.5)
      ;(body.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.42 + Math.sin(time * 2.2 + i * 3) * 0.08 + spell * 1.6
    })
  }

  // The rock star

  const rockcow = world.thing("rockcow", { at: LAYOUT.rockcow.wide, turn: -0.22, pool: 4.4, reach: 4.8, anchor: [0.1, -0.42, 1.4], heart: [0, 1.6, 0] })
  tufts(rockcow, ground(rockcow, "stone07", [2.2, 2.3], 2.8, 63), 60, 1.8, 1.3, 0xa8b83e)
  const cow = new THREE.Group()
  cow.position.set(-0.25, 0.12, 0)
  rockcow.group.add(cow)
  const patches = paint(512, 512, (c) => {
    c.fillStyle = "#f4ece0"
    c.fillRect(0, 0, 512, 512)
    c.fillStyle = "#2a2028"
    for (const [x, y, w, h, turn] of [[70, 150, 70, 95, 0.4], [250, 330, 60, 80, -0.5], [400, 140, 85, 70, 0.2], [470, 380, 60, 90, 0.8], [180, 470, 90, 40, 0], [300, 60, 45, 60, 1]]) {
      c.beginPath()
      c.ellipse(x, y, w, h, turn, 0, 7)
      c.ellipse(x + w * 0.5, y + h * 0.4, w * 0.6, h * 0.55, turn, 0, 7)
      c.fill()
    }
  })
  const hide = { color: 0xffffff, map: patches, roughness: 0.95, bump: canvas }
  const pink = { color: 0xeaa39a, roughness: 0.8 }
  const hoof = { color: 0x3a2a2c, roughness: 0.5 }
  for (const side of [-1, 1]) {
    rockcow.add(tube([[side * 0.36, 1, 0], [side * 0.42, 0.55, 0.06], [side * 0.4, 0.2, 0]], 0.19, 14), hide, [0, 0, 0], [0, 0, 0], cow)
    rockcow.add(turned([[0, 0.2], [0.17, 0.2], [0.23, 0], [0, 0]], 18), hoof, [side * 0.4, 0.02, 0.04], [0, 0, 0], cow)
  }
  rockcow.add(mould(ball(1, 44), (p) => p.set(p.x * (0.72 - p.y * 0.12), p.y * 0.95, p.z * 0.56)), hide, [0, 1.55, 0], [0, 0, 0], cow)
  const face = new THREE.Group()
  face.position.set(0, 2.62, 0.12)
  cow.add(face)
  rockcow.add(mould(ball(0.46, 36), (p) => p.set(p.x * (0.98 + p.y * 0.25), p.y * 1.02, p.z * 0.85)), { ...hide, map: patches.clone() }, [0, 0.08, 0], [0, 0.9, 0], face)
  rockcow.add(mould(ball(0.36, 32), (p) => p.set(p.x * 1.18, p.y * 0.78, p.z * 0.95)), pink, [0, -0.24, 0.3], [0, 0, 0], face)
  for (const side of [-1, 1]) {
    rockcow.add(mould(ball(0.06, 12), (p) => (p.y *= 1.4)), { color: 0x8a4450 }, [side * 0.16, -0.17, 0.61], [0, 0, side * 0.3], face)
    rockcow.add(mould(ball(0.24, 20), (p) => p.set(p.x * 1.35, p.y * 0.6, p.z * 0.4)), hide, [side * 0.66, 0.16, -0.02], [0, 0, side * -0.3], face)
    rockcow.add(mould(tube([[side * 0.26, 0.42, 0], [side * 0.5, 0.56, 0], [side * 0.6, 0.86, 0.04]], 0.1, 12, 24), (p) => {
      const thin = Math.max(0.15, 1 - Math.max(0, p.y - 0.4) * 1.75)
      p.z *= thin
    }), cream, [0, 0, 0], [0, 0, 0], face)
    rockcow.add(slab([[-0.21, 0.13], [0.21, 0.13], [0.2, -0.05], [0.09, -0.16], [-0.09, -0.16], [-0.2, -0.05]], 0.04, 0.02), { color: 0x0b0a10, metalness: 0.6, roughness: 0.06 }, [side * 0.235, 0.14, 0.4], [0, side * 0.28, 0], face)
  }
  rockcow.add(box(0.16, 0.05, 0.05, 0.02), { color: 0x0b0a10, metalness: 0.6, roughness: 0.1 }, [0, 0.22, 0.46], [0, 0, 0], face)
  const mane = createRandom(3)
  for (let i = 0; i < 13; i++) rockcow.add(tube([[(i - 6) * 0.045, 0.48, -0.02], [(i - 6) * 0.07, 0.72 + mane() * 0.14, 0.12], [(i - 6) * 0.085 + (mane() - 0.5) * 0.12, 0.52 + mane() * 0.1, 0.4]], 0.045, 6), { color: 0xc4562f, roughness: 1 }, [0, 0, 0], [0, 0, 0], face)
  rockcow.add(new THREE.TorusGeometry(0.36, 0.05, 10, 34), { color: 0x9b2f2f, roughness: 0.7 }, [0, 2.14, 0.06], [1.35, 0, 0], cow)
  rockcow.add(turned([[0, 0.16], [0.07, 0.15], [0.1, 0.02], [0.14, -0.06], [0, -0.05]], 20), gold, [0, 1.98, 0.42], [0, 0, 0], cow)
  const swish = new THREE.Group()
  swish.position.set(-0.52, 1.1, -0.35)
  cow.add(swish)
  rockcow.add(tube([[0, 0, 0], [-0.42, 0.18, 0], [-0.62, 0.55, 0], [-0.86, 0.72, 0]], 0.035, 8), hide, [0, 0, 0], [0, 0, 0], swish)
  rockcow.add(mould(ball(0.12, 14), (p) => (p.x *= 1.6)), hoof, [-0.95, 0.76, 0], [0, 0, -0.4], swish)
  const axe = new THREE.Group()
  axe.position.set(0.02, 1.32, 0.66)
  axe.rotation.set(-0.06, 0, 0.44)
  cow.add(axe)
  rockcow.add(slab([[0.28, 0.17], [-0.34, 0.24], [-0.92, 0.62], [-1, 0.42], [-0.5, 0], [-1, -0.42], [-0.92, -0.62], [-0.34, -0.24], [0.28, -0.17]], 0.1, 0.025), { color: 0xd22a35, roughness: 0.18, metalness: 0.2 }, [0, 0, -0.05], [0, 0, 0], axe)
  rockcow.add(box(1.6, 0.11, 0.07, 0.02), { color: 0xe0b070, roughness: 0.5 }, [1, 0, 0.04], [0, 0, 0], axe)
  rockcow.add(slab([[0, -0.07], [0.4, -0.2], [0.3, 0], [0.4, 0.2], [0, 0.07]], 0.05, 0.01), { color: 0xd22a35, roughness: 0.18 }, [1.78, 0, 0.01], [0, 0, 0], axe)
  for (const x of [-0.24, 0.02]) rockcow.add(box(0.09, 0.28, 0.05, 0.015), { color: 0x16141a, roughness: 0.4 }, [x, 0, 0.08], [0, 0, 0], axe)
  for (let i = 0; i < 4; i++) rockcow.add(rod(0.006, 0.006, 2.2, 5), { color: 0xffffff, metalness: 0.8, roughness: 0.3, isInkless: true }, [0.72, -0.036 + i * 0.024, 0.095], [0, 0, Math.PI / 2], axe)
  // What it costs now, and what it used to cost
  const price = paint(160, 96, (c) => {
    c.fillStyle = "#ffe27a"
    c.fillRect(0, 0, 160, 96)
    c.fillStyle = "#3a1c20"
    c.font = "700 40px 'Space Grotesk Variable', sans-serif"
    c.fillText("42", 16, 62)
    c.fillText("420", 76, 62)
    c.fillRect(10, 46, 58, 6)
  })
  const tag = new THREE.Group()
  tag.position.set(-0.86, -0.5, 0.05)
  axe.add(tag)
  rockcow.add(tube([[0, 0, 0], [0.02, -0.12, 0.02], [0, -0.22, 0.02]], 0.009, 5), cream, [0, 0, 0], [0, 0, 0], tag)
  rockcow.add(box(0.44, 0.27, 0.02, 0.008), { color: 0xffffff, map: price, roughness: 0.8 }, [0, -0.34, 0.03], [0, 0, 0], tag)
  const strum = new THREE.Group()
  cow.add(strum)
  rockcow.add(tube([[-0.5, 2, 0.12], [-0.86, 1.6, 0.36], [-0.4, 1.28, 0.8]], 0.135, 13), hide, [0, 0, 0], [0, 0, 0], strum)
  rockcow.add(mould(ball(0.13, 16), (p) => (p.x *= 1.15)), hoof, [-0.32, 1.25, 0.83], [0, 0, 0], strum)
  rockcow.add(tube([[0.5, 2, 0.12], [0.95, 1.72, 0.42], [1.02, 1.8, 0.78]], 0.13, 13), hide, [0, 0, 0], [0, 0, 0], cow)
  rockcow.add(ball(0.13, 16), hoof, [1.02, 1.84, 0.8], [0, 0, 0], cow)
  rockcow.add(box(0.85, 0.8, 0.42, 0.05), { color: 0x2b2430, roughness: 0.8, bump: canvas }, [1.32, 0.52, -0.4], [0, -0.3, 0])
  rockcow.add(new THREE.CircleGeometry(0.28, 34), { color: 0x6b5a4a, roughness: 1, bump: canvas }, [1.26, 0.44, -0.18], [0, -0.3, 0])
  rockcow.add(new THREE.TorusGeometry(0.29, 0.025, 8, 34), gold, [1.26, 0.44, -0.175], [0, -0.3, 0])
  let riff = 0
  rockcow.touch = () => {
    riff = 1
    for (const [i, frequency] of [82.4, 123.5, 164.8].entries()) playTone({ frequency, duration: 1.7 - i * 0.2, gain: 0.07, type: "sawtooth" })
  }
  rockcow.update = (dt, time) => {
    riff *= Math.exp(-dt * 0.75)
    const beat = Math.sin(time * 6.5)
    face.rotation.x = 0.04 + Math.max(0, beat) * (0.06 + riff * 0.5)
    face.rotation.z = Math.sin(time * 1.1) * 0.05
    strum.rotation.x = Math.sin(time * 13) * (0.012 + riff * 0.1)
    cow.rotation.z = Math.sin(time * 3.25) * (0.012 + riff * 0.03)
    swish.rotation.z = Math.sin(time * 1.6) * 0.25
    tag.rotation.z = -0.44 + Math.sin(time * 2.1) * 0.14
  }

  // Five sets, one behind the other

  const login = world.thing("login", { at: LAYOUT.login.wide, turn: 0, pool: 5.2, reach: 6, anchor: [-0.2, -0.75, 1.8], heart: [0, 1.4, 0] })
  ground(login, "stone02", [3.1, 2.6], -1.03, 72)
  const [SET_WIDE, SET_TALL] = [2.7, 1.95]
  const stages = [4, 5, 6, 7, 8].map((version, i) => {
    const set = new THREE.Group()
    set.position.set(-1.95 + i * 0.95, 0.12 + SET_TALL / 2 + i * 0.05, 0.42 - i * 0.2)
    set.rotation.y = 0.98
    login.group.add(set)
    const rect = (w: number, h: number): [number, number][] => [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]]
    login.add(slab(rect(SET_WIDE + 0.24, SET_TALL + 0.24), 0.1, 0.02, [rect(SET_WIDE - 0.06, SET_TALL - 0.06)]), gold, [0, 0, 0.1], [0, 0, 0], set)
    // The real screen, taken apart: the sky, what stands in the middle, what is close
    const map = screens.get(version)
    const layers = [0, 1, 2].map((layer) => {
      const flat = new THREE.PlaneGeometry(SET_WIDE, SET_TALL)
      const { uv } = flat.attributes
      for (let k = 0; k < uv.count; k++) uv.setY(k, ((layer + 1 - uv.getY(k)) * 341) / 1024)
      const look: Matter = map ? { color: 0x999999, map, emissive: 0xffffff, emissiveMap: map, isAlphaTested: layer > 0 } : { color: [0x5a6ab0, 0x4a8a70, 0x2a4a50][layer], emissive: 0x334466, opacity: layer ? 0.4 : 1 }
      const matter = login.matter({ ...look, roughness: 1, glow: 0.35, isDoubleSided: true })
      const mesh = new THREE.Mesh(flat, matter)
      mesh.position.z = -0.24 + layer * 0.15
      set.add(mesh)
      if (!layer) world.ink(mesh, login.id)
      return matter
    })
    // What holds it up, seen from the side
    login.add(box(0.07, 1.9, 0.07, 0.01), { color: 0xc89b63, roughness: 0.8 }, [0.9, -0.18, -0.52], [0.36, 0, 0], set)
    login.add(tube([[-0.9, SET_TALL / 2 + 0.1, 0.1], [-0.9, SET_TALL / 2 + 0.42, 0.2], [-0.9, SET_TALL / 2 + 0.42, 0.42]], 0.025, 7), iron, [0, 0, 0], [0, 0, 0], set)
    login.add(turned([[0.05, 0.12], [0.07, 0.1], [0.17, -0.12], [0.15, -0.12]], 18), { color: 0x2b2430, roughness: 0.5, isDoubleSided: true }, [-0.9, SET_TALL / 2 + 0.36, 0.48], [0.7, 0, 0], set)
    const lamp = login.matter({ color: 0xffffff, emissive: 0xffe0a0, glow: 0.4 })
    login.add(ball(0.08, 12), lamp, [-0.9, SET_TALL / 2 + 0.3, 0.43], [0, 0, 0], set)
    const plate = paint(128, 64, (c) => {
      c.fillStyle = "#2a1c12"
      c.fillRect(0, 0, 128, 64)
      c.fillStyle = "#ffdf9a"
      c.font = "700 44px 'Space Grotesk Variable', sans-serif"
      c.textAlign = "center"
      c.fillText(`${version}.0`, 64, 48)
    })
    login.add(box(0.5, 0.25, 0.03, 0.01), { color: 0xffffff, map: plate, emissive: 0xffffff, emissiveMap: plate, glow: 0.5 }, [0.98, SET_TALL / 2 + 0.05, 0.21], [0, 0, 0], set)
    return { layers, lamp }
  })
  let rerun = -9
  login.touch = () => {
    rerun = 0
    for (let i = 0; i < 5; i++) setTimeout(playTone, i * 260, { frequency: [262, 294, 349, 392, 523][i], duration: 1.1, gain: 0.1 })
  }
  login.update = (dt, time) => {
    rerun += dt
    stages.forEach(({ layers, lamp }, i) => {
      const turn = rerun < 2.4 ? Math.exp(-(((rerun - 0.15 - i * 0.26) * 3.2) ** 2)) : Math.max(0, Math.sin(time * 0.7 - i * 1.257)) ** 5
      for (const matter of layers) matter.emissiveIntensity = 0.32 + turn * 0.6
      lamp.emissiveIntensity = 0.5 + turn * 5
    })
  }

  // The city

  const city = world.thing("archivecity", { at: LAYOUT.archivecity.wide, turn: 0.12, pool: 11, reach: 13, anchor: [0, -1.4, 4], heart: [0, 2, 0] })
  const land = ground(city, "stone01", [6.7, 6.4], 0.35, 84)
  const stand = (x: number, z: number, turn: number, size: number): THREE.Matrix4 => placeAt([x, land(x, z) - 0.06, z], [0, turn, 0], size)
  realMany(city, "keep", [stand(0, -2.2, 0.4, 0.029)])
  realMany(city, "archives", [stand(-0.1, 0.3, 0, 0.032)])
  realMany(city, "bank", [stand(-3.1, 0.2, 0.5, 0.034), stand(3.2, -1.7, -0.5, 0.032)])
  realMany(city, "hall", [stand(2.8, 0.7, -0.3, 0.027), stand(-2.4, -2.1, 0.8, 0.025)])
  realMany(city, "elven", [stand(-4.6, -0.9, 0.7, 0.042), stand(4.8, -0.4, -0.6, 0.04), stand(1.9, -2.9, 0.2, 0.045)])
  realMany(city, "tower", [stand(-1.9, 2.3, 0, 0.022), stand(1.9, 2.3, 0, 0.022), stand(-4, 1.7, 0, 0.02), stand(4.2, 1.5, 0, 0.02)])
  // The way in: a wall, a gate, and the map everybody reads first
  const chart = paint(512, 384, (c) => {
    c.fillStyle = "#d9c08a"
    c.fillRect(0, 0, 512, 384)
    c.strokeStyle = "#5a3520"
    c.lineWidth = 13
    for (const size of [44, 86, 128, 168]) c.beginPath(), c.ellipse(256, 180, size * 1.3, size, 0, 0, 7), c.stroke()
    for (let i = 0; i < 9; i++) {
      c.beginPath()
      c.moveTo(256 + Math.cos(i * 0.7) * 56, 180 + Math.sin(i * 0.7) * 44)
      c.lineTo(256 + Math.cos(i * 0.7) * 218, 180 + Math.sin(i * 0.7) * 168)
      c.stroke()
    }
    c.fillStyle = "#3f9d96"
    c.beginPath()
    c.arc(256, 180, 30, 0, 7)
    c.fill()
    c.fillStyle = "#8a3f50"
    for (let i = 0; i < 26; i++) c.fillRect(256 + Math.cos(i * 2.4) * (70 + i * 5) - 9, 180 + Math.sin(i * 2.4) * (52 + i * 3.8) - 9, 18, 18)
  })
  const board = new THREE.Group()
  board.position.set(-2.5, land(-2.5, 2.4) + 0.95, 2.9)
  board.scale.setScalar(0.85)
  board.rotation.x = -0.3
  city.group.add(board)
  city.add(box(2.5, 1.85, 0.1, 0.04), darkWood, [0, 0, -0.03], [0, 0, 0], board)
  city.add(new THREE.PlaneGeometry(2.3, 1.66), { color: 0xffffff, map: chart, roughness: 1 }, [0, 0, 0.03], [0, 0, 0], board)
  for (const x of [-3.35, -1.65]) city.add(rod(0.06, 0.08, 1.7, 9), darkWood, [x, land(-2.5, 2.4) + 0.4, 2.75])
  const reader = city.add(ball(0.17, 16), { color: 0x7a0f14, emissive: 0xff1a1a, glow: 2 }, [0, 0, 0.09], [0, 0, 0], board)
  city.touch = () => {
    for (const [i, frequency] of [523, 415, 466, 311].entries()) setTimeout(playTone, i * 420, { frequency, duration: 2.4, gain: 0.09 })
  }
  city.update = (_, time) => {
    // It reads, hesitates, starts again.
    const [walk, stop] = [time * 0.23, Math.sin(time * 0.9) * 0.4]
    reader.position.set(Math.cos(walk * 1.7 + stop) * 0.78, 0.05 + Math.sin(walk * 2.3) * 0.5, 0.09)
    reader.scale.setScalar(1 + Math.max(0, Math.sin(time * 4.2)) * 0.5)
  }

  // The astral itself: slow currents of light between the islands

  const astral = world.thing("astral", { pool: 0.1, reach: 40, anchor: [-13.4, -1.7, 0], heart: [0, 0, 0] })
  const current = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uTime: sky.uTime, uLit: astral.reveal.uLit },
    vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `varying vec2 vUv; uniform float uTime, uLit; ${NOISE}
void main() {
  float thread = fbm(vec2(vUv.x * 9.0 - uTime * 0.35, vUv.y * 7.0)); float side = 1.0 - abs(vUv.y - 0.5) * 2.0;
  float body = smoothstep(0.42, 0.8, thread) * smoothstep(0.0, 0.5, side) * smoothstep(0.0, 0.16, vUv.x) * smoothstep(1.0, 0.8, vUv.x);
  gl_FragColor = vec4(mix(vec3(0.4, 0.2, 0.9), vec3(1.0, 0.68, 0.32), thread * thread * 1.6) * body * uLit * 0.24, 1.0);
}`,
  })
  for (const [lift, away, wide, phase] of [[-4, -14, 5, 0], [3, -26, 7, 2.1], [9, -40, 9, 4], [-9, -30, 8, 5.2]]) {
    const ribbon = new THREE.PlaneGeometry(1, 1, 90, 4)
    const { position } = ribbon.attributes
    for (let i = 0; i < position.count; i++) {
      const [u, v] = [position.getX(i), position.getY(i)]
      const bend = u * 7 + phase
      position.setXYZ(i, u * (70 - away), lift + Math.sin(bend) * 3.4 + v * wide * (0.6 + 0.4 * Math.cos(bend * 1.3)), away + Math.cos(bend) * 6 + v * wide * 0.8)
    }
    astral.group.add(new THREE.Mesh(ribbon, current))
  }
  astral.touch = () => playTone({ frequency: 55, duration: 4, gain: 0.2 })
  astral.update = (_, __, lit) => (sky.uFlow.value = lit)

  // Somebody who never left

  const ehdia = world.thing("ehdia", { at: LAYOUT.ehdia.wide, pool: 4.5, reach: 3.6, anchor: [0, -0.45, 1.1], heart: [0, 1.4, 0.3] })
  ground(ehdia, "stone07", [1.25, 1.7], 0.9, 97, { isInkless: true })
  bringToLife(ehdia, avatar, 1.75)

  // Nothing here is held by anything

  let isTall: boolean | null = null
  const arrange = (): void => {
    const next = innerWidth < innerHeight
    if (next === isTall) return
    isTall = next
    for (const [id, { wide, tall, size }] of Object.entries(LAYOUT)) {
      const { group } = world.things.get(id)!
      group.position.set(...(isTall ? tall : wide))
      group.scale.setScalar(isTall ? size : 1)
    }
  }
  arrange()
  let day = 0
  world.update = (dt, time) => {
    arrange()
    let sum = 0
    for (const { lit } of world.things.values()) sum += lit
    day += (sum / world.things.size - day) * (1 - Math.exp(-dt * 1.5))
    sky.uTime.value = time
    sky.uDay.value = day
    world.common.uEverywhere.value = 0.08 + day * 0.55
    haze.density = isTall ? 0.003 : 0.0056
    haze.color.copy(dusk).multiplyScalar(0.22 + day * 0.4).lerp(dawn, day * 0.8)
    pebbles.rotation.y = Math.sin(time * 0.05) * 0.03
    let i = 0
    for (const [id, { wide, tall }] of Object.entries(LAYOUT)) {
      if (id === "astral") continue
      // The mages stand on the book: they move with it.
      if (id !== "nihaz") i++
      const { group } = world.things.get(id)!
      const isShip = id === "ship"
      group.position.y = (isTall ? tall : wide)[1] + Math.sin(time * (isShip ? 0.6 : 0.34) + i * 1.9) * (isShip ? 0.26 : 0.16)
      group.rotation.z = Math.sin(time * (isShip ? 0.5 : 0.27) + i * 2.3) * (isShip ? 0.045 : 0.014)
    }
  }
  return world
}

export const place: PlaceModule = { names, line: t("Des morceaux de monde flottent dans le noir.\nQuelqu’un a joué ici pendant des années.", "Pieces of a world float in the dark.\nSomebody played here for years."), load, build }
