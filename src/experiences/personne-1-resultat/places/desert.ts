import * as THREE from "three"
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js"
import { t } from "../../../shared/i18n.ts"
import { clamp, smoothstep } from "../../../shared/math.ts"
import { createRandom, type Random } from "../../../shared/random.ts"
import { playNoise, playTone } from "../../../shared/sound.ts"
import { box, grain, mould, paint, placeAt, rod, tube, turned, type Vec, World } from "../kit.ts"
import { type Context, type Name, name, type PlaceModule } from "../places.ts"
import { createSky, NOISE } from "../sky.ts"

const MEMORY = { isMemory: true }
const names: readonly Name[] = [
  name("nothing", t("rien,néant,vide,cadre vide,cadre", "nothing,nothingness,void,empty frame,frame"), t("Si rien n’a de sens, alors rien n’empêche d’en fabriquer un.", "If nothing has a meaning, then nothing stops you from making one."), MEMORY),
  name("sprout", t("graine,pousse,plante,germe", "seed,sprout,plant,shoot"), t("Écris n’importe quel mot. Même un qui n’existe pas.", "Write any word. Even one that does not exist."), MEMORY),
  name("mountain", t("montagne,sommet,colline", "mountain,peak,hill"), t("De loin, on dirait que quelqu’un pousse quelque chose.", "From far away, it looks as if somebody is pushing something."), { ...MEMORY, door: { to: "sisyphus", kind: "picture", size: [30, 19], at: [2, 11, 23] } }),
  name("well", t("puits,seau,eau", "well,bucket,water"), t("Il a fallu creuser longtemps. Au fond, il y avait encore du ciel.", "It took a lot of digging. At the bottom, there was still some sky."), MEMORY),
  name("tracks", t("traces,pas,empreintes", "tracks,footprints,footsteps"), t("Des pas qui tournent en rond. Et puis, un matin, une ligne.", "Footsteps going round in circles. And then, one morning, a line."), MEMORY),
  name("tree", t("arbre,arbre mort,branche", "tree,dead tree,branch"), t("Il avait l’air fini. Il attendait que quelqu’un l’appelle par son nom.", "It looked finished. It was waiting for somebody to call it by its name."), MEMORY),
  name("fire", t("feu,feu de camp,braises", "fire,campfire,embers"), t("On peut passer une nuit ici. Des centaines, même. Mais pas toute sa vie.", "You can spend a night here. Hundreds, even. But not your whole life."), MEMORY),
  name("door", t("porte,sortie,retour", "door,exit,way back"), t("De ce côté-ci, elle n’a jamais été fermée.", "On this side, it was never locked."), MEMORY),
  name("sand", t("sable,désert,dune,dunes", "sand,desert,dune,dunes"), t("Il y en a assez pour recouvrir toutes les raisons. Avec le même sable, on fait aussi des fenêtres.", "There is enough of it to cover up every reason. The same sand also makes windows."), { ...MEMORY, isVague: true }),
]

/** Height of the sand: nearly flat where one stands, dunes further away. */
function duneAt(x: number, z: number): number {
  const far = smoothstep(9, 46, Math.hypot(x * 0.8, z - 3))
  const wave = Math.sin(x * 0.11 + z * 0.05 + Math.sin(z * 0.07) * 1.6)
  const ridge = 1 - Math.abs(Math.sin(z * 0.09 + Math.sin(x * 0.05) * 1.3))
  return Math.sin(x * 0.5 + z * 0.31) * 0.07 + Math.sin(z * 0.8 - x * 0.2) * 0.04 + far * (wave * 1.5 + ridge ** 2 * 4.2 - 0.9)
}
const onSand = (x: number, z: number, sink = 0): Vec => [x, duneAt(x, z) - sink, z]

/** Where things stand, and how much space they take: words that grow need room. A tall window is narrower and deeper. */
type Spot = [x: number, z: number, room: number]
const LAYOUTS = {
  wide: { frame: [-1.5, 1.4, 1.5], sprout: [1.5, 3.9, 0.8], well: [6, -1.4, 1.5], ring: [-4.7, 1.9, 1.9], tree: [-6.8, -4.2, 1.8], fire: [3.2, 0.6, 1.3], door: [2.9, -9, 1.5], sand: [-2.9, 4.6, 0.8] },
  tall: { frame: [-1.5, -1, 1.5], sprout: [0.1, 5.2, 0.7], well: [1.75, 2.1, 1.5], ring: [-1.75, 4.1, 1.7], tree: [-3.9, -9, 1.6], fire: [0.9, -1.9, 1], door: [3.1, -8.5, 1.4], sand: [1.9, 5.6, 0.6] },
} satisfies Record<string, Record<string, Spot>>

/** A seed for each word: the same word grows the same way for everybody. */
function hash(text: string): number {
  let value = 2166136261
  for (const character of text) value = Math.imul(value ^ character.codePointAt(0)!, 16777619)
  return value >>> 0
}

/** Behind the door, nothing: a desert. Any word sown there grows, and the day comes with them. */
function build({ pictureOf }: Context): World {
  const world = new World()
  world.bloom = 0.36
  Object.assign(world.view, { fov: 40, sway: 1.3, wide: 1.5, tall: 0.86 })
  world.view.position.set(0.3, 2.9, 14.5)
  world.view.target.set(0, 2.7, -8)
  world.view.entry = { position: new THREE.Vector3(0.3, 2.3, 21), target: new THREE.Vector3(0.2, 2.6, 4) }
  const isTall = innerWidth < innerHeight
  const spot = (isTall ? LAYOUTS.tall : LAYOUTS.wide) as Record<keyof typeof LAYOUTS.wide, Spot>
  const standing = (name: keyof typeof spot, sink = 0): Vec => onSand(spot[name][0], spot[name][1], sink)
  if (isTall) {
    Object.assign(world.view, { wide: 0.6, tall: 0.6, sway: 0.8 })
    world.view.position.set(0.1, 5.6, 16)
    world.view.target.set(0, 3.2, -2)
    world.view.entry = { position: new THREE.Vector3(0.1, 5, 22), target: new THREE.Vector3(0, 2.6, 2) }
  }
  world.common.uEverywhere.value = 0.07
  world.scene.fog = new THREE.FogExp2(0x0d1220, 0.011)
  const sheet = grain(17, 60, 1)
  const ripples = paint(512, 512, (c) => {
    const image = c.createImageData(512, 512)
    for (let i = 0; i < 512 * 512; i++) {
      const [x, y] = [(i % 512) / 512, Math.floor(i / 512) / 512]
      const bend = Math.sin(x * Math.PI * 4) * 0.02 + Math.sin(x * Math.PI * 10 + 2) * 0.007
      const ridge = (((y + bend) * 20) % 1 + 1) % 1
      const value = 70 + (ridge < 0.7 ? ridge / 0.7 : (1 - ridge) / 0.3) * 130 + Math.random() * 26
      image.data.set([value, value, value, 255], i * 4)
    }
    c.putImageData(image, 0, 0)
  }, false)
  ripples.repeat.set(26, 26)

  // Light: the night first, and a day that has to be earned

  const skylight = new THREE.HemisphereLight(0x8fa6d8, 0x4a3420, 0.5)
  const moonlight = new THREE.DirectionalLight(0xa9c0ff, 0.9)
  moonlight.position.set(-14, 22, 12)
  moonlight.castShadow = true
  Object.assign(moonlight.shadow.camera, { left: -15, right: 15, top: 15, bottom: -15, near: 1, far: 60 })
  moonlight.shadow.mapSize.set(2048, 2048)
  moonlight.shadow.bias = -0.001
  moonlight.shadow.normalBias = 0.03
  const sunrise = new THREE.DirectionalLight(0xffa25c, 0)
  sunrise.position.set(26, 7, -30)
  world.scene.add(skylight, moonlight, sunrise)

  const heaven = createSky(world, [0.62, 0, -0.8])

  const ground = new THREE.PlaneGeometry(1, 1, 170, 150)
  mould(ground, (p) => {
    const [u, v] = [p.x, p.y + 0.5]
    const depth = 24 - v ** 2.3 * 190 - v * 22
    const x = u * (44 + (24 - depth) * 1.9)
    p.set(x, duneAt(x, depth), depth)
  })
  const flat = ground.attributes.uv
  for (let i = 0; i < flat.count; i++) flat.setXY(i, ground.attributes.position.getX(i) / 60, ground.attributes.position.getZ(i) / 60)
  world.set(ground, { color: 0xd9a066, roughness: 1, bump: ripples, bumpScale: 2.4 })

  // Things

  const pine = { color: 0x8a5f3a, roughness: 0.85, bump: sheet }
  const frame = world.thing("nothing", { at: standing("frame", 0.12), turn: 0.16, pool: 3.4, reach: 2.6, anchor: [0, 0.75, 0.2], heart: [0, 1.5, 0] })
  const gilt = { color: 0xd9a441, metalness: 0.75, roughness: 0.35 }
  for (const y of [0.1, 2.75]) for (const [size, depth, z] of [[0.26, 0.12, 0], [0.1, 0.18, 0.02]]) frame.add(box(2.1 + size, size, depth, 0.04), gilt, [0, y, z])
  for (const x of [-1, 1]) for (const [size, depth, z] of [[0.26, 0.12, 0], [0.1, 0.18, 0.02]]) frame.add(box(size, 2.7, depth, 0.04), gilt, [x * 1.05, 1.42, z])
  for (const [x, y] of [[-1.05, 0.1], [1.05, 0.1], [-1.05, 2.75], [1.05, 2.75]]) frame.add(turned([[0, 0.05], [0.05, 0.045], [0.08, 0.02], [0.115, 0.015], [0.12, 0]], 28), gilt, [x, y, 0.08], [Math.PI / 2, 0, 0])
  // Nothing inside, except that it is a little brighter there.
  const pane = frame.matter({ color: 0, emissive: 0xffe2a6, glow: 0.13 })
  Object.assign(pane, { transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending })
  frame.add(new THREE.PlaneGeometry(1.9, 2.5), pane, [0, 1.42, 0])
  frame.update = (_, time, lit) => ((pane.opacity = lit), (pane.emissiveIntensity = 0.1 + Math.sin(time * 0.7) * 0.03))

  const sprout = world.thing("sprout", { at: standing("sprout"), turn: 0.3, pool: 1.7, reach: 1, anchor: [0, -0.14, 0.4], heart: [0, 0.3, 0] })
  const stalk = new THREE.Group()
  sprout.group.add(stalk)
  const tender = { color: 0x8fd05a, roughness: 0.55, isDoubleSided: true, emissive: 0x3f7a1c, glow: 0.35 }
  sprout.add(tube([[0, -0.05, 0], [0.03, 0.2, 0], [-0.02, 0.42, 0.02], [0.03, 0.62, 0]], 0.022, 10), tender, [0, 0, 0], [0, 0, 0], stalk)
  const leaf = (length: number, width: number) => mould(new THREE.PlaneGeometry(1, 1, 16, 6), (p) => {
    const u = p.x + 0.5
    p.set(u * length, Math.sin(u * Math.PI * 0.8) * length * 0.3 - Math.abs(p.y) * -0.12, p.y * width * Math.sin(Math.PI * u ** 0.7) * 1.25)
  })
  sprout.add(leaf(0.46, 0.26), tender, [0.03, 0.6, 0], [0, 0.4, 0.25], stalk)
  sprout.add(leaf(0.4, 0.23), tender, [0.02, 0.6, 0], [0, 3.3, 0.3], stalk)
  sprout.add(leaf(0.24, 0.13), tender, [0, 0.34, 0], [0, -1, 0.35], stalk)
  sprout.add(mould(new THREE.SphereGeometry(0.32, 30, 14, 0, Math.PI * 2, 0, Math.PI / 2), (p) => (p.y *= 0.3)), { color: 0x7a5232, roughness: 1, bump: sheet })
  sprout.update = (_, time, lit) => {
    stalk.scale.setScalar(0.72 + 0.28 * lit)
    stalk.rotation.z = Math.sin(time * 1.1) * 0.05
  }

  const mountain = world.thing("mountain", { at: [isTall ? -4 : -13, -1, -76], pool: 44, reach: 48, anchor: [3, 4.4, 14], heart: [2, 10, 0] })
  const crest = (u: number): number => 1 - Math.abs(Math.sin(u))
  /** The flank of the mountain, from its top (0) to the sand (1). */
  const flankAt = (angle: number, down: number, out = new THREE.Vector3()): THREE.Vector3 => {
    const ridges = crest(angle * 2.5 + down * 1.3 + 0.7) * 0.34 + crest(angle * 5.5 - down * 3.1) * 0.17 + crest(angle * 12 + down * 8) * 0.08 + crest(angle * 23 - down * 21) * 0.045
    const radius = 25 * down ** 1.14 * (0.72 + ridges * down ** 0.25) + 0.25
    const ledge = Math.sin(down * 31 + Math.sin(angle * 4) * 2) * 0.24 * down
    return out.set(Math.cos(angle) * radius - (1 - down) * 3.4, 26.5 * (1 - down) ** 0.96 + ledge + crest(angle * 9 + down * 17) * 0.8 * down, Math.sin(angle) * radius)
  }
  const peak = mould(new THREE.CylinderGeometry(1, 1, 1, 170, 80, true), (p) => void flankAt(Math.atan2(p.z, p.x), 0.5 - p.y, p))
  const strata = paint(256, 1024, (c) => {
    const shade = createRandom(5)
    for (let y = 0; y < 1024; y += 3) (c.fillStyle = `hsl(${16 + shade() * 14} ${18 + shade() * 14}% ${y < 150 ? 74 + shade() * 14 : 34 + shade() * 20 + Math.sin(y * 0.05) * 7}%)`), c.fillRect(0, y, 256, 4)
  })
  mountain.add(peak, { color: 0xffffff, map: strata, roughness: 1, bump: sheet, bumpScale: 3 })
  // Somebody, and something round.
  const climber = new THREE.Group()
  mountain.group.add(climber)
  const dark = { color: 0x1c1512, emissive: 0xffc98a, glow: 0.5 }
  mountain.add(new THREE.IcosahedronGeometry(1.25, 3), dark, [-1.2, 1.2, 0], [0, 0, 0], climber)
  mountain.add(tube([[0.9, -0.5, 0], [0.55, 0.5, 0], [0.2, 1.2, 0], [-0.3, 1.5, 0]], 0.2, 10), dark, [0, 0, 0], [0, 0, 0], climber)
  mountain.add(tube([[0.55, 0.5, 0], [1.2, 0.2, 0.2], [1.5, -0.7, 0.2]], 0.17, 10), dark, [0, 0, 0], [0, 0, 0], climber)
  mountain.add(new THREE.SphereGeometry(0.34, 16, 12), dark, [0.35, 1.72, 0], [0, 0, 0], climber)
  // Up close, the mountain is another place.
  const mirage = mountain.matter({ color: 0, emissive: 0xffffff, emissiveMap: pictureOf("sisyphus") })
  Object.assign(mirage, { transparent: true, opacity: 0, depthWrite: false, fog: false })
  mountain.add(new THREE.PlaneGeometry(30, 19), mirage, [2, 11, 23])
  mountain.update = (_, time, lit) => {
    mirage.opacity = smoothstep(0.4, 0.85, mountain.opening)
    const walk = 0.62 - ((time * 0.012) % 1) * 0.36 * lit
    flankAt(0.12, walk, climber.position).y += 0.75
  }

  const well = world.thing("well", { at: standing("well", 0.1), turn: -0.35, pool: 3, reach: 2.6, anchor: [0, -0.02, 1.25], heart: [0, 0.8, 0] })
  const stones: THREE.Matrix4[] = []
  const chance = createRandom(12)
  for (let row = 0; row < 4; row++) for (let i = 0; i < 14; i++) {
    const angle = ((i + (row % 2) * 0.5) / 14) * Math.PI * 2
    stones.push(placeAt([Math.cos(angle) * 0.92, 0.13 + row * 0.25, Math.sin(angle) * 0.92], [0, -angle + (chance() - 0.5) * 0.12, 0], [0.9 + chance() * 0.2, 0.9 + chance() * 0.16, 0.9 + chance() * 0.12]))
  }
  well.many(box(0.26, 0.24, 0.4, 0.05), { color: 0xa9937c, roughness: 1, bump: sheet }, stones)
  for (const x of [-0.98, 0.98]) well.add(box(0.13, 2.2, 0.13, 0.03), pine, [x, 1.1, 0])
  well.add(rod(0.07, 0.07, 2.2, 14), pine, [0, 2, 0], [0, 0, Math.PI / 2])
  well.add(new THREE.CylinderGeometry(0.13, 0.13, 0.7, 20), { color: 0xd8c39a, roughness: 1, bump: ripples }, [0, 2, 0], [0, 0, Math.PI / 2])
  for (const side of [-1, 1]) well.add(box(2.5, 0.05, 0.75, 0.02), { ...pine, color: 0x6e4327 }, [0, 2.5, side * 0.29], [side * 0.62, 0, 0])
  const bucket = new THREE.Group()
  well.group.add(bucket)
  well.add(turned([[0, 0], [0.17, 0], [0.23, 0.36], [0.21, 0.36], [0.15, 0.03], [0, 0.03]], 26), { color: 0x9aa3ab, metalness: 0.8, roughness: 0.4, isDoubleSided: true }, [0, 0, 0], [0, 0, 0], bucket)
  well.add(tube([[-0.22, 0.34, 0], [0, 0.62, 0], [0.22, 0.34, 0]], 0.012, 6), { color: 0x55595e, metalness: 0.8 }, [0, 0, 0], [0, 0, 0], bucket)
  well.add(rod(0.016, 0.016, 1, 8), { color: 0xd8c39a, roughness: 1 }, [0, 1.1, 0], [0, 0, 0], bucket)
  const deep = paint(256, 256, (c) => {
    c.fillStyle = "#0b1a3a"
    c.fillRect(0, 0, 256, 256)
    for (let i = 0; i < 70; i++) (c.fillStyle = `rgba(220,232,255,${0.3 + chance() * 0.7})`), c.beginPath(), c.arc(chance() * 256, chance() * 256, 0.6 + chance() * 2.2, 0, 7), c.fill()
  })
  well.add(new THREE.CircleGeometry(0.74, 40), { color: 0, emissive: 0xffffff, emissiveMap: deep, glow: 1.7, isInkless: true }, [0, 0.62, 0], [-Math.PI / 2, 0, 0])
  well.update = (_, time, lit) => ((bucket.position.y = 1.02 - Math.sin(time * 0.35) ** 2 * 0.3 * lit), (bucket.rotation.y = Math.sin(time * 0.5) * 0.5))

  const [ringX, ringZ] = spot.ring
  const tracks = world.thing("tracks", { at: [0, 0.015, 0], pool: 3.2, reach: 4.2, anchor: [ringX, 0.05, ringZ + 1.4], heart: [ringX, 0, ringZ] })
  const step = new THREE.Shape()
  step.absellipse(0, 0.12, 0.085, 0.13, 0, Math.PI * 2)
  const heel = new THREE.Shape()
  heel.absellipse(0, -0.12, 0.066, 0.075, 0, Math.PI * 2)
  const sole = new THREE.ShapeGeometry([step, heel], 14).rotateX(-Math.PI / 2)
  const prints: THREE.Matrix4[] = []
  for (let i = 0; i < 62; i++) {
    const isLeaving = i >= 40
    const angle = (i / 20) * Math.PI * 2 + 0.6
    const radius = 1.3 + Math.sin(i * 1.7) * 0.08
    const end: [number, number] = [ringX + Math.cos(0.6) * 1.3, ringZ + Math.sin(0.6) * 1.3]
    const along = i - 40
    const [x, z] = isLeaving ? [end[0] + along * 0.09, end[1] - 0.2 - along * 0.55] : [ringX + Math.cos(angle) * radius, ringZ + Math.sin(angle) * radius]
    const heading = isLeaving ? -0.16 : -angle + Math.PI
    const side = i % 2 ? 0.1 : -0.1
    prints.push(placeAt([x + Math.cos(heading) * side, duneAt(x, z), z - Math.sin(heading) * side], [0, heading, 0]))
  }
  tracks.many(sole, { color: 0x5a3a20, roughness: 1, isDoubleSided: true }, prints)

  const tree = world.thing("tree", { at: standing("tree", 0.1), pool: 4.6, reach: 5.4, anchor: [0.2, 0.12, 0.9], heart: [0, 2, 0] })
  const limbs: THREE.BufferGeometry[] = []
  const buds: THREE.Matrix4[] = []
  const r = createRandom(77)
  const grow = (from: THREE.Vector3, way: THREE.Vector3, length: number, radius: number, level: number) => {
    const bend = new THREE.Vector3((r() - 0.5) * 0.7, 0.25, (r() - 0.5) * 0.7)
    const middle = from.clone().addScaledVector(way, length * 0.5).addScaledVector(bend, length * 0.18)
    const end = from.clone().addScaledVector(way, length).addScaledVector(bend, length * 0.3)
    const branch = new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(from, middle, end), 8, radius, 8)
    // Thinner and thinner.
    const { position, uv } = branch.attributes
    const [point, axis] = [new THREE.Vector3(), new THREE.Vector3()]
    const curve = new THREE.QuadraticBezierCurve3(from, middle, end)
    for (let i = 0; i < position.count; i++) {
      curve.getPoint(uv.getX(i), axis)
      point.fromBufferAttribute(position, i).sub(axis).multiplyScalar(1 - uv.getX(i) * 0.42).add(axis)
      position.setXYZ(i, point.x, point.y, point.z)
    }
    limbs.push(branch)
    if (level > 2) for (let i = 0; i < 5; i++) buds.push(placeAt(curve.getPoint(0.3 + r() * 0.7).add(new THREE.Vector3((r() - 0.5) * 0.16, (r() - 0.5) * 0.16, (r() - 0.5) * 0.16)).toArray() as Vec, [r() * 6, r() * 6, 0], 0.7 + r() * 0.8))
    if (level > 4) return
    for (let i = 0; i < (level ? 2 + Number(r() < 0.35) : 3); i++) {
      const next = end.clone().sub(middle).normalize().add(new THREE.Vector3((r() - 0.5) * 1.7, r() * 0.5 - 0.05, (r() - 0.5) * 1.3)).normalize()
      grow(end, next, length * (0.62 + r() * 0.2), radius * 0.56, level + 1)
    }
  }
  grow(new THREE.Vector3(0, -0.2, 0), new THREE.Vector3(0.06, 1, 0).normalize(), 1.75, 0.2, 0)
  tree.add(mergeGeometries(limbs), { color: 0x6b4a35, roughness: 1, bump: sheet })
  const petals = mergeGeometries(Array.from({ length: 5 }, (_, i) => new THREE.CircleGeometry(0.036, 7).translate(0.032, 0, 0).rotateZ((i / 5) * Math.PI * 2)))
  const blossom = tree.many(petals, { color: 0xffc4d2, roughness: 0.7, isDoubleSided: true, isInkless: true, emissive: 0xff8fae, glow: 0.35 }, buds)
  let bloom = 0
  const [bud, spin, spread, size] = [new THREE.Matrix4(), new THREE.Quaternion(), new THREE.Vector3(), new THREE.Vector3()]
  tree.update = (dt, _, lit) => {
    const next = clamp(bloom + (lit > 0.6 ? dt : -dt) * 0.34, 0, 1)
    if (next === bloom) return
    bloom = next
    buds.forEach((matrix, i) => {
      matrix.decompose(spread, spin, size)
      blossom.setMatrixAt(i, bud.compose(spread, spin, size.multiplyScalar(Math.max(0.001, smoothstep((i % 40) / 60, (i % 40) / 60 + 0.34, bloom)))))
    })
    blossom.instanceMatrix.needsUpdate = true
  }
  buds.forEach((_, i) => blossom.setMatrixAt(i, placeAt([0, -5, 0], [0, 0, 0], 0.001)))

  const fire = world.thing("fire", { at: standing("fire"), pool: 4.4, reach: 2, anchor: [0, -0.1, 0.8], heart: [0, 0.4, 0] })
  for (let i = 0; i < 5; i++) {
    const angle = (i / 5) * Math.PI * 2 + 0.3
    fire.add(tube([[Math.cos(angle) * 0.62, 0.04, Math.sin(angle) * 0.62], [Math.cos(angle) * 0.3, 0.26, Math.sin(angle) * 0.3], [Math.cos(angle) * -0.05, 0.56, Math.sin(angle) * -0.05]], 0.062, 9), { color: 0x4b2d1a, roughness: 1, bump: sheet })
  }
  fire.many(mould(new THREE.IcosahedronGeometry(0.14, 2), (p) => p.multiplyScalar(1 + Math.sin(p.x * 30 + p.y * 20) * 0.1)), { color: 0x7d746c, roughness: 1 }, Array.from({ length: 11 }, (_, i) => placeAt([Math.cos((i / 11) * 6.283) * 0.78, 0.04, Math.sin((i / 11) * 6.283) * 0.78], [i, i * 2, 0], 0.85 + (i % 3) * 0.16)))
  const flames = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uTime: heaven.uTime, uLit: { value: 0 } },
    vertexShader: "varying vec2 vUv; void main() { vUv = uv; vec4 middle = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); middle.xy += position.xy; gl_Position = projectionMatrix * middle; }",
    fragmentShader: `varying vec2 vUv; uniform float uTime, uLit; ${NOISE}
void main() {
  vec2 p = vec2((vUv.x - 0.5) * 2.0, vUv.y); float lick = fbm(vec2(p.x * 2.4, p.y * 2.2 - uTime * 1.5)); p.x += (lick - 0.5) * p.y * 1.1;
  float body = 1.0 - smoothstep(0.0, 0.62 * (1.0 - p.y) * (0.4 + smoothstep(0.0, 0.22, p.y)), abs(p.x) + (lick - 0.45) * 0.3 * p.y);
  body *= smoothstep(0.0, 0.05, p.y) * smoothstep(1.0, 0.5, p.y + (lick - 0.5) * 0.6);
  vec3 color = mix(vec3(1.3, 0.2, 0.02), vec3(2.6, 1.5, 0.45), smoothstep(0.2, 0.95, body)) * body;
  vec2 ember = vec2(p.x * 7.0 + sin(uTime + p.y * 6.0) * 0.6, p.y * 9.0 - uTime * 2.2); vec2 id = floor(ember);
  color += vec3(2.2, 0.8, 0.2) * step(0.93, hash(id)) * smoothstep(0.16, 0.0, length(fract(ember) - 0.5)) * (1.0 - p.y);
  gl_FragColor = vec4(color * uLit, 1.0);
}`,
  })
  fire.add(new THREE.PlaneGeometry(1.5, 1.9).translate(0, 0.95, 0), flames, [0, 0.12, 0])
  const glow = new THREE.PointLight(0xff8a3c, 0, 12, 1.5)
  glow.position.set(0, 0.8, 0.2)
  fire.group.add(glow)
  fire.touch = () => playNoise({ frequency: 900, duration: 0.5, gain: 0.25, q: 0.7 })
  fire.update = (_, time, lit) => ((flames.uniforms.uLit.value = lit), (glow.intensity = lit * (9 + Math.sin(time * 13) * 0.9 + Math.sin(time * 7.3) * 1.1)))

  const door = world.thing("door", { at: standing("door", 0.1), turn: -0.1, pool: 3.6, reach: 3.4, anchor: [0, -0.06, 0.6], heart: [0, 1.4, 0] })
  const cream = { color: 0xe6dcc0, roughness: 0.6, bump: sheet }
  for (const x of [-0.72, 0.72]) door.add(box(0.16, 3.1, 0.22, 0.02), cream, [x, 1.55, 0])
  door.add(box(1.76, 0.18, 0.24, 0.02), cream, [0, 3.14, 0])
  const wing = new THREE.Group()
  wing.position.set(0.64, 0, 0.06)
  wing.rotation.y = 1.05
  door.group.add(wing)
  const red = { color: 0x9a4a2c, roughness: 0.6, bump: sheet }
  door.add(box(1.26, 3, 0.07, 0.015), red, [-0.63, 1.55, 0], [0, 0, 0], wing)
  for (const [y, height] of [[0.8, 1.1], [2.2, 1.24]]) for (const x of [-0.92, -0.35]) door.add(box(0.42, height, 0.035, 0.014), { ...red, color: 0x7f3a22 }, [x, y, 0.04], [0, 0, 0], wing)
  door.add(new THREE.SphereGeometry(0.06, 20, 14), { color: 0xd8ae5a, metalness: 0.95, roughness: 0.25 }, [-1.13, 1.5, 0.1], [0, 0, 0], wing)
  const home = door.matter({ color: 0, emissive: 0xffc56e, glow: 1.15 })
  door.add(new THREE.PlaneGeometry(1.3, 3), home, [0, 1.52, -0.06])
  const spill = new THREE.SpotLight(0xffc56e, 0, 13, 0.6, 0.7, 1.1)
  spill.position.set(0, 1.8, -0.6)
  spill.target.position.set(0, 0, 4)
  door.group.add(spill, spill.target)
  door.update = (_, time, lit) => ((spill.intensity = lit * 26), (wing.rotation.y = 1.05 + Math.sin(time * 0.6) * 0.04))

  const sand = world.thing("sand", { at: standing("sand", 0.12), turn: 0.4, pool: 0.1, reach: 14, anchor: [0, -0.05, 0.3], heart: [0, 0, 0] })
  const glassy = sand.matter({ color: 0xbfe0e6, roughness: 0.05, opacity: 0.35, isDoubleSided: true })
  glassy.envMapIntensity = 6
  world.ink(sand.add(box(0.7, 0.55, 0.02, 0.004), glassy, [0, 0.2, 0], [-0.3, 0, 0.34]), sand.id)

  // Words that belonged nowhere

  interface Plant {
    group: THREE.Group
    size: number
    age: number
    lean: number
  }
  const plants: Plant[] = []
  // Rows that rise with the distance: bushes in front, trees at the back.
  const luck = createRandom(6)
  const free = ([[1.9, 5, 0.8], [-2.6, 6, 1.05], [-7.5, 7, 1.65], [-15, 8, 2.5], [-26, 11, 3.8], [-40, 14, 5.6], [-58, 16, 8]] as const)
    .flatMap(([z, slots, size]) => Array.from({ length: slots }, (_, i) => {
      const wide = (14.5 - z) * (isTall ? 0.17 : 0.54)
      const x = ((i + 0.5) * 2 / slots - 1) * wide + (luck() - 0.5) * (wide / slots) * 0.5
      // Where its word is on screen.
      return { x, z, size: size * (0.88 + luck() * 0.24), across: x / (14.5 - z), up: (duneAt(x, z) + size * 1.4 - 2.9) / (14.5 - z) }
    }))
    .filter(({ x, z }) => !Object.values(spot).some(([tx, tz, size]) => Math.hypot(x - tx, z - tz) < size + 0.5))
  // Each word takes the emptiest spot, so that none hides another for as long as possible.
  const spots: typeof free = []
  while (free.length) {
    let [best, widest] = [0, -1]
    free.forEach(({ across, up }, i) => {
      const room = Math.min(3, ...spots.map((spot) => Math.hypot((spot.across - across) / 0.19, (spot.up - up) / 0.055))) * (1 - Math.abs(across) * 1.1)
      if (room > widest) [best, widest] = [i, room]
    })
    spots.push(...free.splice(best, 1))
  }

  /** A plant whose flowers are the letters of a word. */
  const createPlant = (word: string, random: Random): THREE.Group => {
    const group = new THREE.Group()
    const text = [...word].slice(0, 26)
    const high = 128
    const ruler = document.createElement("canvas").getContext("2d")!
    ruler.font = "600 104px 'Space Grotesk Variable', sans-serif"
    const widths = text.map((letter) => ruler.measureText(letter).width + 6)
    const total = widths.reduce((sum, width) => sum + width, 0)
    const hue = random() * 360
    const texture = paint(Math.min(2048, Math.ceil(total)), high, (c) => {
      c.scale(Math.min(1, 2048 / total), 1)
      c.font = "600 104px 'Space Grotesk Variable', sans-serif"
      c.textBaseline = "alphabetic"
      let x = 0
      text.forEach((letter, i) => {
        c.fillStyle = "#fffdf2"
        c.fillText(letter, x + 3, 98)
        x += widths[i]
      })
    })
    // Long words are smaller, so that everybody has room.
    const unit = Math.min(0.42 / 104, 2.1 / total)
    const crown = 1 + random() * 0.5
    const arch = 0.08 + random() * 0.22
    const [stems, faces, corners, shades]: [THREE.BufferGeometry[], number[], number[], THREE.Color[]] = [[], [], [], [new THREE.Color().setHSL(0.24 + random() * 0.16, 0.5, 0.36), new THREE.Color().setHSL(hue / 360, 0.72, 0.4), new THREE.Color().setHSL((hue / 360 + 0.07) % 1, 0.8, 0.3)]]
    const tint = (geometry: THREE.BufferGeometry, color: THREE.Color) => {
      const bare = geometry.index ? geometry.toNonIndexed() : geometry
      bare.deleteAttribute("uv")
      bare.setAttribute("color", new THREE.Float32BufferAttribute(Array.from({ length: bare.attributes.position.count }, () => color.toArray()).flat(), 3))
      return bare
    }
    let x = 0
    const count = 5 + Math.floor(random() * 4)
    const petal = 0.6 + random() * 0.5
    text.forEach((letter, i) => {
      const middle = (x + widths[i] / 2 - total / 2) * unit
      const u = total ? middle / (total * unit / 2 || 1) : 0
      const top = new THREE.Vector3(middle, crown + arch * (1 - u * u) + (random() - 0.5) * 0.1, 0)
      const [left, right] = [x / total, (x + widths[i]) / total]
      const [half, height] = [(widths[i] / 2) * unit, high * unit]
      const turn = -u * arch * 0.55
      const corner = (dx: number, dy: number) => faces.push(top.x + dx * Math.cos(turn) - dy * Math.sin(turn), top.y + dx * Math.sin(turn) + dy * Math.cos(turn), 0.05)
      for (const [dx, dy, cu, cv] of [[-half, 0, left, 0], [half, 0, right, 0], [half, height, right, 1], [-half, 0, left, 0], [half, height, right, 1], [-half, height, left, 1]]) (corner(dx, dy), corners.push(cu, cv))
      x += widths[i]
      if (letter === " ") return
      const root = new THREE.Vector3((random() - 0.5) * 0.12, -0.08, (random() - 0.5) * 0.12)
      const elbow = new THREE.Vector3(middle * 0.25 + (random() - 0.5) * 0.12, crown * 0.55, (random() - 0.5) * 0.3)
      const curve = new THREE.QuadraticBezierCurve3(root, elbow, top)
      stems.push(tint(new THREE.TubeGeometry(curve, 10, 0.011 + unit * 0.9, 5), shades[0]))
      const at = curve.getPoint(0.3 + random() * 0.45)
      stems.push(tint(leaf(0.2 + random() * 0.16, 0.1).rotateZ(0.3).rotateY(random() * 6).translate(at.x, at.y, at.z), shades[0]))
      for (let k = 0; k < count; k++) stems.push(tint(new THREE.CircleGeometry(height * 0.24, 9).scale(petal, 1, 1).translate(0, height * 0.28, 0).rotateX(-0.12).rotateZ((k / count) * Math.PI * 2 + i).translate(top.x, top.y + height * 0.42, -0.02 - (k % 2) * 0.012 - (i % 2) * 0.006), shades[1 + (k % 2)]))
    })
    const body = new THREE.Mesh(mergeGeometries(stems), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: THREE.DoubleSide, emissive: 0xffffff, emissiveIntensity: 0.02 }))
    body.castShadow = true
    const face = new THREE.BufferGeometry()
    face.setAttribute("position", new THREE.Float32BufferAttribute(faces, 3))
    face.setAttribute("uv", new THREE.Float32BufferAttribute(corners, 2))
    const letters = new THREE.MeshBasicMaterial({ map: texture, transparent: true, alphaTest: 0.08, side: THREE.DoubleSide, fog: false })
    group.add(body, new THREE.Mesh(face, letters))
    return group
  }

  world.sow = (word) => {
    const random = createRandom(hash(word.toLowerCase()))
    const { x, z, size } = spots[plants.length % spots.length]
    const group = createPlant(word, random)
    group.position.set(...onSand(x, z))
    group.rotation.y = Math.atan2(0.3 - x, 14 - z) * 0.8
    group.scale.setScalar(0.001)
    world.scene.add(group)
    plants.push({ group, size, age: 0, lean: random() * 6 })
    ;[0, 4, 7].forEach((note, i) => setTimeout(() => playTone({ frequency: 262 * 2 ** ((note + (hash(word) % 5)) / 12), duration: 1.6, gain: 0.08, type: "triangle" }), i * 130))
    if (plants.length === 1) return t(`« ${word} » n’existait pas.\nMaintenant, si.`, `“${word}” did not exist.\nNow it does.`)
    if (plants.length === 3) return t("Il n’y avait rien, ici.\nC’est bien pour ça qu’il y avait de la place.", "There was nothing here.\nThat is exactly why there was room.")
    if (plants.length === 6) return t("Le jour se lève un peu.\nLe soleil dit qu’il n’y est pour rien.", "It is getting a little lighter.\nThe sun says it had nothing to do with it.")
    if (plants.length === 12) return t("À partir de rien, on peut créer des choses.\nLa preuve.", "Out of nothing, things can be made.\nHere is the proof.")
    return [
      t(`« ${word} » a pris racine.`, `“${word}” has taken root.`),
      t(`Le sable ne savait pas qu’il savait faire des « ${word} ».`, `The sand did not know it could make “${word}”.`),
      t(`Voilà. « ${word} ».\nÇa n’a pas de sens, et ça pousse quand même.`, `There. “${word}”.\nIt makes no sense, and it grows all the same.`),
      t(`« ${word} » : 1 résultat.`, `“${word}”: 1 result.`),
    ][hash(word) % 4]
  }

  let day = 0
  world.update = (dt, time) => {
    heaven.uTime.value = time
    for (const plant of plants) {
      plant.age += dt
      const u = clamp(plant.age / 2.4, 0, 1)
      const wide = smoothstep(0.1, 0.9, u) * plant.size
      plant.group.scale.set(wide, (1 - (1 - u) ** 3 + Math.sin(u * Math.PI) * 0.08) * plant.size, wide)
      plant.group.rotation.z = Math.sin(time * 0.8 + plant.lean) * 0.022
    }
    let sum = 0
    for (const { lit } of world.things.values()) sum += lit
    const goal = Math.min(1, plants.length / 14) * 0.85 + (sum / world.things.size) * 0.15
    day += (goal - day) * (1 - Math.exp(-dt * 0.9))
    heaven.uDay.value = day
    world.common.uEverywhere.value = 0.07 + sum * 0.012 + day * 0.9 + (sand.lit * 0.16)
    sunrise.intensity = day * 2.6
    skylight.intensity = 0.5 + day * 0.9
    moonlight.intensity = 0.9 * (1 - day * 0.6)
    const { fog } = world.scene
    if (fog) fog.color.setRGB(0.05 + day * 0.55, 0.07 + day * 0.27, 0.125 + day * 0.18)
  }
  return world
}

export const place: PlaceModule = { names, line: t("Il n’y a rien, ici.\nPas de but, pas de raison, pas de carte.", "There is nothing here.\nNo goal, no reason, no map."), build }
