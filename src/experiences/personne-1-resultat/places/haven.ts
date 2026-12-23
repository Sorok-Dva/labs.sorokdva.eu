import * as THREE from "three"
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js"
import { t } from "../../../shared/i18n.ts"
import { type Action, type Vec, World } from "../kit.ts"
import { type Name, name, type PlaceModule } from "../places.ts"
import { bringToLife, follow, MOUND, raise } from "./avatar.ts"
import { loadModel } from "./packs.ts"
import { type Hang, loadSparks } from "./sparks.ts"

const MEMORY = { isMemory: true }
const names: readonly Name[] = [
  name("ehdia", t("Ehdia,Эхдиа,druide,druidesse,personnage,avatar", "Ehdia,Эхдиа,druid,character,avatar"), t("Ehdia, druide. Elle fait pousser l’herbe, et garde un luth dans le dos au cas où l’herbe s’ennuierait.", "Ehdia, a druid. She makes the grass grow, and keeps a lute on her back in case the grass gets bored."), { ...MEMORY, isGiven: true, isSecret: true, link: { href: "https://allodex.eu", label: "Allodex" } }),
  name("base", t("base,Empire,Hadagan,caserne,hôpital,Хадаган,Империя", "base,Empire,Hadagan,barracks,hospital,Хадаган,Империя"), t("L’Empire a construit une base entière au milieu de nulle part. Il y a même des lampadaires.", "The Empire built a whole base in the middle of nowhere. There are even street lamps."), { ...MEMORY, isGiven: true }),
  name("heart", t("pierre,cœur,pierre de cœur,faisceau,rayon,mage", "stone,heart,heart stone,beam,ray,mage"), t("Pour qu’un allod tienne en l’air, il faut un mage qui le retienne. Celui-ci se contente d’une druide.", "For an allod to stay up, it takes a mage to hold it. This one makes do with a druid."), MEMORY),
  name("elise", t("Elise,Élise,familier,fantôme,petite fille,compagne,ombrelle,parapluie,peluche,tenue,costume,garde-robe,Seigneur des tempêtes", "Elise,familiar,ghost,little girl,companion,umbrella,parasol,teddy bear,outfit,costume,wardrobe,Storm Lord"), t("Elise. Elle a une ombrelle, un ours en peluche, et ne touche jamais le sol. Elle ne vient que pour cette tenue-là.", "Elise. She has a parasol and a teddy bear, and never touches the ground. She only comes for that outfit."), { ...MEMORY, isSecret: true }),
  name("throne", t("trône,trone,Premiat,Премиат,dragon,trésor,or,pièces d’or,siège,fauteuil,s’asseoir,assise,verre,verre de vin", "throne,Premiat,Премиат,dragon,treasure,gold,gold coins,seat,chair,sit,sit down,glass,glass of wine"), t("Le trône royal de Premiat. Un dragon, un tas d’or et un verre : tout ce qu’il faut pour ne rien faire.", "Premiat’s royal throne. A dragon, a pile of gold and a glass: everything it takes to do nothing."), { ...MEMORY, isSecret: true }),
  name("grass", t("herbe,herbes,prairie,vent,pelouse", "grass,meadow,wind,lawn"), t("Elle pousse dans le bon sens. Le vent, lui, vient d’un endroit où il n’y a pas d’air.", "It grows the right way up. As for the wind, it comes from a place where there is no air."), { ...MEMORY, isGiven: true }),
  name("crystals", t("cristaux,cristal,racines,dessous", "crystals,crystal,roots,underside"), t("Tout ce qui brille est en dessous. Il faut reculer pour le voir.", "Everything that shines is underneath. You have to step back to see it."), MEMORY),
  name("mist", t("brume,brouillard,nuage,nuages", "mist,fog,cloud,clouds"), t("Elle arrive par le bord, comme les gens qui n’osent pas demander s’il reste une place dans le groupe.", "It comes in from the edge, like people who dare not ask if there is a spot left in the group."), MEMORY),
]

// A real astral island of the game, prepared once and for all by hand. Its colours are written the way the game reads them.

const FILES = "/allods/"
const TILE = 512
let island: GLTF | null = null
let heavens: GLTF | null = null
let avatar: GLTF | null = null
const sheets = new Map<string, THREE.Texture>()
interface Wardrobe {
  storm: GLTF
  elise: GLTF
  throne: GLTF
  hang: Hang
}

/** Everything she can put on, bring or sit on: only fetched once somebody is there to see it. */
let wardrobe: Promise<Wardrobe> | null = null
const openWardrobe = (): Promise<Wardrobe> => (wardrobe ??= (async () => {
  const [storm, elise, throne, hang] = await Promise.all([...["storm", "elise", "throne"].map((file) => loadModel(`${FILES}${file}.pack`)), loadSparks(`${FILES}sparks.bin`, `${FILES}sparks.webp`)] as [Promise<GLTF>, Promise<GLTF>, Promise<GLTF>, Promise<Hang>])
  return { storm, elise, throne, hang }
})().catch((error) => {
  wardrobe = null
  throw error
}))

/** Cuts a sheet of square tiles into layers, so that each of them can repeat. */
function cut(image: HTMLImageElement, size: number): THREE.DataArrayTexture {
  const [wide, tall] = [image.width / size, image.height / size]
  const data = new Uint8Array(size * size * 4 * wide * tall)
  const canvas = Object.assign(document.createElement("canvas"), { width: size, height: size })
  const c = canvas.getContext("2d", { willReadFrequently: true })!
  for (let i = 0; i < wide * tall; i++) {
    c.clearRect(0, 0, size, size)
    c.drawImage(image, -(i % wide) * size, -Math.floor(i / wide) * size)
    data.set(c.getImageData(0, 0, size, size).data, i * size * size * 4)
  }
  return Object.assign(new THREE.DataArrayTexture(data, size, size, wide * tall), { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, anisotropy: 4, generateMipmaps: true, needsUpdate: true })
}

async function load(): Promise<void> {
  const image = (file: string): Promise<HTMLImageElement> => new THREE.ImageLoader().loadAsync(`${FILES}haven-${file}.webp`)
  const flat = async (file: string): Promise<void> => void sheets.set(file, Object.assign(new THREE.Texture(await image(file)), { flipY: false, needsUpdate: true }))
  // Whatever is missing is left out: the place opens anyway.
  await Promise.allSettled([
    loadModel(`${FILES}haven.pack`).then((file) => (island = file)),
    loadModel(`${FILES}haven-sky.pack`).then((file) => (heavens = file)),
    loadModel(`${FILES}ehdia.pack`).then((file) => (avatar = file)),
    ...(["soil", "near"] as const).map(async (file) => sheets.set(file, cut(await image(file), TILE))),
    image("walls").then((sheet) => sheets.set("walls", cut(sheet, TILE / 2))),
    flat("light"),
    flat("grass"),
  ])
}

/** The game mixes its colours as they are shown. Here they have to be light. */
const SHOWN = `
uniform vec3 uShade, uSun, uFar; uniform float uGain;
vec3 shown(vec3 color, vec3 at) {
  float haze = 1.0 - exp(-pow(distance(at, cameraPosition) / 1100.0, 1.5));
  return pow(max(mix(color, uFar, haze), vec3(0.0)), vec3(2.2)) * uGain;
}`

/** Where she stands, next to the stone. */
const SPOT: Vec = [8.2, 0, 3.4]
/** How far she goes to find a flat piece of ground, and how much of it a throne takes. */
const [WALK, SEAT] = [5.4, 2]
/** Seconds before she goes and sits down by herself, the first time and the next ones, and before she gets up. */
const [FIRST, NEXT, REST] = [15, 60, 75]
const SUN = new THREE.Vector3(0.62, 0.5, 0.6).normalize()

/** Height of the land, kept in a grid: asking the triangles each time would take too long. */
function survey(mesh: THREE.Mesh, half: number, step: number): (x: number, z: number) => number {
  const side = Math.ceil((half * 2) / step) + 1
  const heights = new Float32Array(side * side).fill(-400)
  const { position } = mesh.geometry.attributes
  const index = mesh.geometry.index!
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
  const corner = (into: THREE.Vector3, i: number): THREE.Vector3 => into.fromBufferAttribute(position, index.getX(i)).applyMatrix4(mesh.matrixWorld)
  for (let i = 0; i < index.count; i += 3) {
    corner(a, i), corner(b, i + 1), corner(c, i + 2)
    const area = (b.z - c.z) * (a.x - c.x) + (c.x - b.x) * (a.z - c.z)
    if (Math.abs(area) < 1e-6) continue
    const cell = (x: number): number => (x + half) / step
    const [left, right] = [Math.max(0, Math.ceil(cell(Math.min(a.x, b.x, c.x)))), Math.min(side - 1, Math.floor(cell(Math.max(a.x, b.x, c.x))))]
    const [back, front] = [Math.max(0, Math.ceil(cell(Math.min(a.z, b.z, c.z)))), Math.min(side - 1, Math.floor(cell(Math.max(a.z, b.z, c.z))))]
    for (let v = back; v <= front; v++) for (let u = left; u <= right; u++) {
      const [x, z] = [u * step - half, v * step - half]
      const p = ((b.z - c.z) * (x - c.x) + (c.x - b.x) * (z - c.z)) / area
      const q = ((c.z - a.z) * (x - c.x) + (a.x - c.x) * (z - c.z)) / area
      if (p < -1e-4 || q < -1e-4 || p + q > 1.0001) continue
      const y = p * a.y + q * b.y + (1 - p - q) * c.y
      if (y > heights[v * side + u]) heights[v * side + u] = y
    }
  }
  return (x, z) => {
    const [u, v] = [(x + half) / step, (z + half) / step]
    if (u < 0 || v < 0 || u >= side - 1 || v >= side - 1) return -400
    const [i, j, s, r] = [Math.floor(u), Math.floor(v), u % 1, v % 1]
    const at = (k: number, l: number): number => heights[(j + l) * side + i + k]
    return (at(0, 0) * (1 - s) + at(1, 0) * s) * (1 - r) + (at(0, 1) * (1 - s) + at(1, 1) * s) * r
  }
}

interface Kind {
  uv: [number, number, number, number]
  leaves: number
  top: Vec
  bottom: Vec
}

/** Every blade as a little card, planted where the game plants it. */
function plant(roots: THREE.BufferGeometry, kinds: Kind[]): THREE.BufferGeometry {
  const { position, _grass, _light } = roots.attributes
  const [points, uvs, bends, lights, index]: number[][] = [[], [], [], [], []]
  for (let i = 0; i < position.count; i++) {
    const kind = kinds[_grass.getX(i)]
    if (!kind) continue
    const [turn, scale] = [(_grass.getY(i) / 256) * Math.PI * 2, _grass.getZ(i) / 64]
    for (let leaf = 0; leaf < kind.leaves; leaf++) {
      const angle = turn + (leaf / kind.leaves) * Math.PI * 2
      const [dx, dz] = [Math.cos(angle), Math.sin(angle)]
      const first = points.length / 3
      for (const [u, v] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
        const [height, out, wide] = v ? kind.top : kind.bottom
        points.push(position.getX(i) + (dx * out - dz * (u - 0.5) * wide) * scale, position.getY(i) + height * scale, position.getZ(i) + (dz * out + dx * (u - 0.5) * wide) * scale)
        uvs.push(kind.uv[0] + (kind.uv[2] - kind.uv[0]) * u, kind.uv[3] + (kind.uv[1] - kind.uv[3]) * v)
        bends.push(v * scale, position.getX(i) * 0.7 + position.getZ(i) * 0.4, position.getY(i))
        lights.push(_light.getX(i), _light.getY(i))
      }
      index.push(first, first + 1, first + 2, first + 2, first + 1, first + 3)
    }
  }
  const geometry = new THREE.BufferGeometry().setIndex(index)
  for (const [key, list, size] of [["position", points, 3], ["uv", uvs, 2], ["bend", bends, 3], ["lit", lights, 2]] as const) geometry.setAttribute(key, new THREE.Float32BufferAttribute(list, size))
  return geometry
}

function build(): World {
  const world = new World()
  world.bloom = 0.26
  world.music = `${FILES}haven.m4a`
  const { scene } = world
  scene.updateMatrixWorld()
  island?.scene.updateMatrixWorld(true)
  const part = (key: string): THREE.Mesh | undefined => island?.scene.getObjectByName(key) as THREE.Mesh | undefined

  const light = { uShade: { value: new THREE.Color(0.62, 0.58, 0.86) }, uSun: { value: new THREE.Color(1.12, 0.86, 0.58) }, uFar: { value: new THREE.Color(0.36, 0.24, 0.52) }, uGain: { value: 1.5 }, uTime: { value: 0 }, uBeam: { value: 0 }, uSpell: { value: 99 } }
  /** Things in one sheet of tiles, with the light the game has baked on them. */
  const built = (mesh: THREE.Mesh, sheet: string, more: { uLit?: { value: number }; glow?: number; flow?: number; isAdded?: boolean; isMist?: boolean } = {}): THREE.ShaderMaterial => {
    const isClear = Boolean(more.isAdded || more.isMist)
    return new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, side: THREE.DoubleSide, transparent: isClear, depthWrite: !isClear, blending: more.isAdded ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: { ...light, uTiles: { value: sheets.get(sheet) ?? null }, uSpread: { value: mesh.userData.spread ?? 1 }, uLit: more.uLit ?? { value: 1 }, uGlow: { value: more.glow ?? 0 }, uFlow: { value: more.flow ?? 0 } },
      vertexShader: `in vec2 _at; in vec4 _tint; ${isClear ? "in vec4 _layer;" : ""} uniform float uSpread, uTime, uFlow; out vec2 vAt; out vec4 vTint; out vec3 vPlace; flat out float vTile;
void main() {
  vAt = _at * uSpread + vec2(0.0, uTime * uFlow); vTint = _tint; vTile = ${isClear ? "_layer.x" : "floor(_tint.a * 255.0 + 0.5)"};
  vec4 place = modelMatrix * vec4(position, 1.0); vPlace = place.xyz; gl_Position = projectionMatrix * viewMatrix * place;
}`,
      fragmentShader: `precision highp sampler2DArray; uniform sampler2DArray uTiles; uniform float uLit, uGlow, uTime; ${SHOWN}
in vec2 vAt; in vec4 vTint; in vec3 vPlace; flat in float vTile; layout(location = 0) out vec4 color;
void main() {
  vec4 matter = texture(uTiles, vec3(vAt, vTile));
  ${isClear ? "" : "if (matter.a < 0.4) discard;"}
  ${more.isAdded ? "color = vec4(pow(max(matter.rgb * vTint.rgb * vTint.a, vec3(0.0)), vec3(1.6)) * uLit * 1.15, 1.0);"
    : more.isMist ? "color = vec4(shown(vec3(0.66, 0.6, 0.86), vPlace) * 0.8, matter.a * vTint.a * uLit * 0.36);"
    : "vec3 baked = vTint.rgb * 1.9 + 0.16; vec3 lamp = mix(uShade, uShade * 0.55 + uSun, clamp(dot(baked, vec3(0.6)), 0.0, 1.0)); color = vec4(shown(matter.rgb * baked * lamp, vPlace) + pow(matter.rgb, vec3(2.0)) * uGlow, 1.0);"}
}`,
    })
  }

  // The sky it floats in

  const wheels = heavens && new THREE.AnimationMixer(heavens.scene)
  if (heavens) {
    const dome = new THREE.Group()
    dome.rotation.x = -Math.PI / 2
    // Far enough to stay behind the island, wherever one stands.
    dome.scale.set(-2.3, 2.3, 2.3)
    dome.add(heavens.scene)
    heavens.animations.forEach((clip) => wheels!.clipAction(clip).play())
    let order = -20
    heavens.scene.traverse((mesh) => {
      if (!(mesh instanceof THREE.Mesh)) return
      const source = mesh.material as THREE.MeshBasicMaterial
      const isFirst = !source.transparent
      mesh.material = new THREE.MeshBasicMaterial({ map: source.map, color: isFirst ? 0x8a7cff : 0xffffff, vertexColors: source.vertexColors, transparent: !isFirst, depthWrite: false, side: THREE.DoubleSide, blending: source.userData.blend === "add" ? THREE.AdditiveBlending : THREE.NormalBlending })
      mesh.frustumCulled = false
      mesh.renderOrder = order++
    })
    scene.add(dome)
  }

  // The land

  let floor = (_x: number, _z: number): number => 0
  const land = part("ground")
  if (land) {
    const far = survey(land, 336, 2)
    const near = survey(land, 24, 0.25)
    floor = (x, z) => (Math.max(Math.abs(x), Math.abs(z)) < 23 ? near(x, z) : far(x, z))
    const ground = new THREE.Mesh(land.geometry, new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, side: THREE.DoubleSide,
      uniforms: { ...light, uTiles: { value: sheets.get("soil") ?? null }, uLight: { value: sheets.get("light") ?? null }, uSunWay: { value: SUN } },
      vertexShader: `in vec4 _la, _wa, _lb, _wb; in vec2 _light; flat out vec3 vLa, vLb; out vec3 vWa, vWb, vPlace, vUp; out vec2 vBaked;
void main() { vLa = _la.xyz; vLb = _lb.xyz; vWa = _wa.xyz; vWb = _wb.xyz; vBaked = _light; vUp = normalize(mat3(modelMatrix) * normal); vec4 place = modelMatrix * vec4(position, 1.0); vPlace = place.xyz; gl_Position = projectionMatrix * viewMatrix * place; }`,
      fragmentShader: `precision highp sampler2DArray; uniform sampler2DArray uTiles; uniform sampler2D uLight; uniform vec3 uSunWay; uniform float uBeam; ${SHOWN}
flat in vec3 vLa, vLb; in vec3 vWa, vWb, vPlace, vUp; in vec2 vBaked; layout(location = 0) out vec4 color;
vec3 soil(float tile, float weight) { return weight <= 0.002 ? vec3(0.0) : weight * texture(uTiles, vec3(vec2(vPlace.x, vPlace.z) * 0.125, tile)).rgb; }
void main() {
  vec3 matter = soil(vLa.x, vWa.x) + soil(vLa.y, vWa.y) + soil(vLa.z, vWa.z) + soil(vLb.x, vWb.x) + soil(vLb.y, vWb.y) + soil(vLb.z, vWb.z);
  vec3 baked = texture(uLight, vBaked).rgb; vec3 up = normalize(vUp);
  vec3 lamp = uShade * (0.42 + 0.5 * baked.r) + uSun * max(0.0, dot(up, uSunWay)) * baked.g;
  lamp += vec3(0.16, 0.36, 0.95) * uBeam / (1.0 + dot(vPlace, vPlace) * 0.018);
  color = vec4(shown(matter * lamp, vPlace), 1.0);
}`,
    }))
    ground.applyMatrix4(land.matrixWorld)
    scene.add(ground)
  }
  const at = new THREE.Vector3(SPOT[0], floor(SPOT[0], SPOT[2]), SPOT[2])
  const who = new THREE.Vector2(at.x, at.z)
  /** Where the throne crushes the grass, and how much. */
  const trodden = new THREE.Vector3(0, 0, 0)
  const wild = part("wild")
  if (wild) {
    const mesh = new THREE.Mesh(wild.geometry, built(wild, "near"))
    mesh.applyMatrix4(wild.matrixWorld)
    scene.add(mesh)
  }

  // What there is on it

  const settle = (key: string, source: string, sheet: string, options: Parameters<World["thing"]>[1], more: Parameters<typeof built>[2] = {}): void => {
    const thing = world.thing(key, options)
    const mesh = part(source)
    if (!mesh) return
    const placed = new THREE.Mesh(mesh.geometry, built(mesh, sheet, { ...more, uLit: thing.reveal.uLit }))
    placed.applyMatrix4(new THREE.Matrix4().copyPosition(new THREE.Matrix4().makeTranslation(thing.group.position.clone().negate())).multiply(mesh.matrixWorld))
    placed.userData.isShadeless = true
    thing.group.add(placed)
  }
  settle("base", "base", "walls", { at: [-72, -5, -9], anchor: [0, 10, 0], heart: [0, 4, 0], reach: 400, pool: 0.1 }, { glow: 0.12 })
  settle("mist", "mist", "near", { at: [-26, 0, 22], anchor: [0, 3, 0], heart: [0, 0, 0], reach: 400, pool: 0.1 }, { isMist: true, flow: 0.012 })
  settle("crystals", "crystals", "near", { at: [-10, -60, 40], anchor: [0, 0, 0], heart: [0, 0, 0], reach: 400, pool: 0.1 }, { glow: 1.6 })

  const heart = world.thing("heart", { at: [0, floor(0, 0), 0], anchor: [0, 5.4, 0], heart: [0, 2.2, 0], reach: 12, pool: 0.1 })
  const blaze = new THREE.PointLight(0x5a9bff, 0, 40, 1.4)
  blaze.position.set(0, 3.4, 0)
  heart.group.add(blaze)
  for (const child of island?.scene.children ?? []) {
    if (!(child instanceof THREE.Mesh) || !/^(heart|flame)\d/.test(child.name)) continue
    const isFlame = child.name.startsWith("flame")
    const mesh = new THREE.Mesh(child.geometry, built(child, "near", isFlame ? { uLit: heart.reveal.uLit, isAdded: true, flow: 0.16 + (Number(child.name.slice(5)) % 5) * 0.07 } : { uLit: heart.reveal.uLit, glow: 0.35 }))
    mesh.applyMatrix4(child.matrixWorld)
    mesh.frustumCulled = false
    mesh.userData.isShadeless = true
    // Flat flames always show their wide side.
    if (isFlame) mesh.onBeforeRender = (_renderer, _scene, camera) => {
      mesh.rotation.y = Math.atan2(camera.position.x, camera.position.z)
      mesh.updateMatrixWorld()
    }
    heart.group.add(mesh)
  }
  heart.update = (_, time, lit) => {
    light.uBeam.value = lit * (0.85 + Math.sin(time * 1.7) * 0.15)
    blaze.intensity = light.uBeam.value * 14
  }

  const grass = world.thing("grass", { at: [at.x + 2.2, floor(at.x + 2.2, at.z + 1.4), at.z + 1.4], anchor: [0, 0.5, 0], heart: [0, 0.2, 0], reach: 60, pool: 0.1 })
  const roots = part("grass") as unknown as THREE.Points | undefined
  if (roots) {
    const blades = new THREE.Mesh(plant(roots.geometry, (roots.userData.kinds as Kind[]) ?? []), new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: { ...light, uTiles: { value: sheets.get("grass") ?? null }, uLight: { value: sheets.get("light") ?? null }, uLit: grass.reveal.uLit, uWho: { value: who }, uSeat: { value: trodden } },
      vertexShader: `attribute vec3 bend; attribute vec2 lit; uniform vec2 uWho; uniform vec3 uSeat; uniform float uTime, uLit, uSpell; varying vec2 vUv, vBaked; varying vec3 vPlace; varying float vHigh, vSpell;
void main() {
  vUv = uv; vBaked = lit; vHigh = step(0.01, bend.x); vec3 place = position; float grown = smoothstep(0.0, 1.0, uLit * 2.2 - distance(place.xz, vec2(${SPOT[0].toFixed(1)}, ${SPOT[2].toFixed(1)})) * 0.028);
  // Her spell goes through the grass like a ring in water.
  float ring = distance(place.xz, uWho) - (uSpell - 0.6) * 9.0; vSpell = uSpell < 0.6 ? 0.0 : exp(-ring * ring * 0.16) * exp(-uSpell * 0.22);
  grown *= (1.0 + vSpell * 0.9) * (1.0 - uSeat.z * (1.0 - smoothstep(1.7, 2.3, distance(place.xz, uSeat.xy)))); place.y = mix(bend.z, place.y, grown); place.xz += vec2(sin(uTime * 1.3 + bend.y), sin(uTime * 0.9 + bend.y * 1.7)) * 0.07 * bend.x * grown;
  vPlace = place; gl_Position = projectionMatrix * viewMatrix * vec4(place, 1.0);
}`,
      fragmentShader: `uniform sampler2D uTiles, uLight; uniform float uBeam; ${SHOWN} varying vec2 vUv, vBaked; varying vec3 vPlace; varying float vHigh, vSpell;
void main() {
  vec4 matter = texture2D(uTiles, vUv); if (matter.a < 0.3) discard; vec3 baked = texture2D(uLight, vBaked).rgb;
  vec3 lamp = uShade * (0.42 + 0.5 * baked.r) + uSun * 0.8 * baked.g + vec3(0.16, 0.36, 0.95) * uBeam / (1.0 + dot(vPlace, vPlace) * 0.018);
  gl_FragColor = vec4(shown(min(matter.rgb * vec3(2.5, 2.3, 1.7), vec3(1.0)) * lamp * (0.6 + 0.5 * vHigh), vPlace) + vec3(0.12, 0.9, 0.25) * vSpell * vHigh * matter.g, 1.0);
}`,
    }))
    blades.position.copy(grass.group.position).negate()
    // Its cards would throw square shadows.
    blades.userData.isShadeless = true
    blades.frustumCulled = false
    grass.group.add(blades)
  }

  // Whose island it is

  const facing = new THREE.Vector3(0.8, 0, 0.6).normalize()
  const ehdia = world.thing("ehdia", { at: at.toArray(), turn: Math.atan2(facing.x, facing.z), anchor: [0, 2.25, 0], heart: [0, 1.1, 0], reach: 3, pool: 0.1 })
  const home = at.clone()
  const turn = ehdia.group.rotation.y
  const she = bringToLife(ehdia, avatar, 1, () => {
    who.set(ehdia.group.position.x, ehdia.group.position.z)
    light.uSpell.value = 0
  }, floor)

  /** The flattest place around, on one side or the other, so that whoever is looking sees her walk. */
  const seat = ((): THREE.Vector3 => {
    let [best, least] = [home.clone(), Infinity]
    for (let i = 0; i < 16; i++) {
      const way = turn + (i % 2 ? 1 : -1) * (1.1 + i * 0.07)
      const [x, z] = [home.x + Math.sin(way) * WALK, home.z + Math.cos(way) * WALK]
      const heights = Array.from({ length: 13 }, (_, k) => (k ? floor(x + Math.cos(k) * SEAT, z + Math.sin(k) * SEAT) : floor(x, z)))
      const bumps = Math.max(...heights) - Math.min(...heights) + Math.abs(heights[0] - home.y) * 0.2
      if (bumps < least) [best, least] = [new THREE.Vector3(x, heights[0], z), bumps]
    }
    return best
  })()

  const elise = world.thing("elise", { at: at.toArray(), turn, anchor: [0, 1.35, 0], heart: [0, 0.6, 0], reach: 2, pool: 0.1 })
  const throne = world.thing("throne", { at: [seat.x, seat.y + MOUND, seat.z], turn, anchor: [0, 2.6, 0], heart: [0, 0.4, 0], reach: 5, pool: 0.1 })
  let bring: ((isHere: boolean) => void) | null = null
  let show: ((isHere: boolean) => void) | null = null
  let isStorm = false
  let isResting = false
  /** Seconds spent in front of her since something last happened. */
  let boredom = NEXT - FIRST
  const closed = t("La garde-robe ne s’ouvre pas.\nRéessayez dans un instant.", "The wardrobe will not open.\nTry again in a moment.")
  const open = async (prepare: () => Promise<void>): Promise<boolean> => {
    boredom = 0
    try {
      const wardrobe = await openWardrobe()
      if (!bring || !show) {
        she.lend(wardrobe.storm, wardrobe.hang)
        bring = follow(elise, wardrobe.elise, () => ({ position: ehdia.group.position, turn: ehdia.group.rotation.y, isSeated: she.isSeated }), floor)
        show = raise(throne, wardrobe.throne, wardrobe.hang, 0.945)
        await prepare()
      }
      return true
    } catch {
      return false
    }
  }
  const outfit: Action = {
    brings: "elise",
    isOn: () => isStorm,
    text: () => t("Changer de tenue", "Change outfit"),
    async act(prepare) {
      if (!(await open(prepare))) return closed
      if (she.isBusy) return ""
      isStorm = !isStorm
      she.wear(isStorm, () => bring!(isStorm))
      return isStorm ? t("Ça, c’est la tenue des grands jours.\nElise ne vient que pour elle.", "Now that is the outfit for big days.\nElise only comes for it.") : t("Retour aux feuilles.\nC’est plus pratique pour jardiner.", "Back to the leaves.\nHandier for gardening.")
    },
  }
  const rest: Action = {
    brings: "throne",
    isOn: () => isResting,
    text: () => (isResting ? t("Se lever", "Stand up") : t("S’asseoir", "Sit down")),
    async act(prepare) {
      if (!(await open(prepare))) return closed
      if (she.isBusy) return ""
      isResting = !isResting
      if (isResting) {
        she.walkTo(seat, turn, () => she.sit(true, () => {
          trodden.set(seat.x, seat.z, 1)
          show!(true)
        }))
        return t("Quelques pas, puis un trône.\nTout le monde devrait voyager comme ça.", "A few steps, then a throne.\nEverybody should travel like this.")
      }
      she.sit(false, () => {
        trodden.z = 0
        show!(false)
        she.walkTo(home, turn)
      })
      return t("Elle se lève.\nLe dragon avait autre chose à faire.", "She stands up.\nThe dragon had other things to do.")
    },
  }
  world.actions = [outfit, rest]
  const sun = new THREE.DirectionalLight(0xffdcb0, 1.9)
  sun.position.copy(at).addScaledVector(SUN, 12)
  sun.target.position.copy(at)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  Object.assign(sun.shadow.camera, { left: -3.6, right: 3.6, top: 4.4, bottom: -3.2, near: 1, far: 22 })
  Object.assign(sun.shadow, { bias: -0.0006, normalBias: 0.01, radius: 3 })
  scene.add(sun, sun.target, new THREE.HemisphereLight(0xb9a8ff, 0x8a7048, 1.7))
  if (land) {
    // Only her shadow falls on the ground: everything else has its own already.
    const index = land.geometry.index!
    const { position } = land.geometry.attributes
    const corner = new THREE.Vector3()
    const close: number[] = []
    const middle = home.clone().lerp(seat, 0.5)
    for (let i = 0; i < index.count; i += 3) {
      const three = [0, 1, 2].map((k) => index.getX(i + k))
      if (three.some((k) => corner.fromBufferAttribute(position, k).applyMatrix4(land.matrixWorld).distanceTo(middle) < 9)) close.push(...three)
    }
    const patch = new THREE.BufferGeometry().setIndex(close)
    for (const key of ["position", "normal"]) patch.setAttribute(key, land.geometry.getAttribute(key))
    const shade = new THREE.Mesh(patch, new THREE.ShadowMaterial({ opacity: 0.5, color: 0x1a0f2e, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.DoubleSide }))
    shade.applyMatrix4(land.matrixWorld)
    shade.receiveShadow = true
    scene.add(shade)
  }

  // From the whole island to her face

  for (const [key, closeness] of [["crystals", 0], ["base", 0.24], ["mist", 0.24], ["heart", 0.44], ["grass", 0.55], ["ehdia", 1], ["elise", 0.86], ["throne", 0.5]] as const) world.things.get(key)!.seenFrom = closeness

  const from = (target: THREE.Vector3, way: Vec, distance: number, fov: number) => ({ target, position: target.clone().addScaledVector(new THREE.Vector3(...way).normalize(), distance), fov })
  const whole = from(new THREE.Vector3(-92, -76, 22), [0.86, 0.3, 0.62], 610, 42)
  Object.assign(world.view, whole, {
    sway: 0.5, near: 0.12, far: 3600, tall: 0.8, floor,
    entry: from(whole.target, [0.95, 0.5, 0.5], 980, 42),
    closer: [
      // Over the hills, not through them.
      { ...from(new THREE.Vector3(-26, -2, 6), [0.72, 0.5, 0.6], 128, 42), reached: 0.24 },
      { ...from(at.clone().add(new THREE.Vector3(-0.5, 1.25, 0)), [0.8, 0.2, 0.6], 6.4, 40), reached: 0.5 },
      { ...from(at.clone().add(new THREE.Vector3(0, 1.5, 0)), [0.8, -0.3, 0.6], 1.5, 34), reached: 1 },
    ],
  })
  const [, near, face] = world.view.closer!
  const [ways, reach] = [[near, face].map(({ position, target }) => position.clone().sub(target).normalize()), [6.4, 1.5]]
  /** From standing, at 0, to sitting among all that gold, at 1. */
  let seated = 0
  world.update = (dt, time) => {
    light.uTime.value = time
    light.uSpell.value += dt
    wheels?.update(dt)
    // Whoever looks at her goes with her.
    const { position } = ehdia.group
    seated += ((she.isSeated ? 1 : 0) - seated) * (1 - Math.exp(-dt * 1.6))
    near.target.copy(position).add(new THREE.Vector3(-0.5 * (1 - seated), 1.25 + 0.5 * seated, 0))
    near.position.copy(near.target).addScaledVector(ways[0], reach[0] + 2.6 * seated)
    face.target.copy(position).setY(position.y + 1.5).lerp(she.head, 0.25 + 0.75 * seated)
    face.position.copy(face.target).addScaledVector(ways[1], reach[1] + 1.1 * seated).setY(face.target.y + ways[1].y * reach[1] * (1 - seated) + 0.35 * seated)
    sun.position.copy(position).addScaledVector(SUN, 12)
    sun.target.position.copy(position)
    if (she.distance > 12 || she.isBusy) return
    boredom += dt
    if (boredom > 4) void openWardrobe().catch(() => {})
    if (boredom < (isResting ? REST : NEXT)) return
    boredom = 0
    world.wish = "throne"
  }
  return world
}

export const place: PlaceModule = { names, line: t("Un morceau de l’Empire, et rien autour.\nElle vous attendait pour reprendre.", "A piece of the Empire, and nothing around.\nShe was waiting for you to start again."), load, build }
