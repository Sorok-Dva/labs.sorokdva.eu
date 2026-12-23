import * as THREE from "three"
import { t } from "../../../shared/i18n.ts"
import { createRandom } from "../../../shared/random.ts"
import { playNoise, playTone } from "../../../shared/sound.ts"
import { ball, box, grain, mould, paint, placeAt, rod, slab, tube, turned, type Vec, World } from "../kit.ts"
import { type Name, name, type PlaceModule } from "../places.ts"

const MEMORY = { isMemory: true }
const names: readonly Name[] = [
  name("bed", t("lit,draps,lit d’hôpital,oreiller", "bed,sheets,hospital bed,pillow"), t("Ici, on ne te demande pas d’aller bien. On te demande d’être là demain.", "Here, they do not ask you to be fine. They ask you to be there tomorrow."), MEMORY),
  name("tree", t("arbre,fenêtre,feuilles", "tree,window,leaves"), t("Le même arbre, tous les matins. Un jour, il a eu des feuilles.", "The same tree, every morning. One day, it had leaves."), MEMORY),
  name("bracelet", t("bracelet,nom,poignet", "wristband,name,bracelet,wrist"), t("Un nom et une date. De quoi se rappeler qui on est, les jours où on l’oublie.", "A name and a date. Enough to remember who you are, on the days you forget."), MEMORY),
  name("chair", t("chaise,visite,visiteur", "chair,visit,visitor"), t("Quelqu’un est venu s’asseoir. Il n’y avait rien à dire. C’était bien quand même.", "Somebody came and sat down. There was nothing to say. It was good all the same."), MEMORY),
  name("clock", t("horloge,pendule,heure,nuit", "clock,time,night"), t("Les nuits y sont plus longues qu’ailleurs. Elles finissent quand même.", "The nights are longer here than anywhere else. They do end, though."), MEMORY),
  name("phone", t("téléphone,combiné,appel,3114,aide", "phone,telephone,call,help,3114"), t("3114. C’est gratuit, le jour et la nuit, et quelqu’un décroche.", "In France, 3114, free, day and night. Elsewhere, findahelpline.com. Somebody picks up.")),
  name("notebook", t("cahier,carnet,page,stylo,page blanche", "notebook,exercise book,page,pen,blank page"), t("Une page blanche, donc rien. Puis un mot. Et à partir de là, il y a quelque chose.", "A blank page, so nothing. Then a word. And from then on, there is something."), MEMORY),
  name("tray", t("plateau,compote,repas,yaourt", "tray,apple sauce,meal,yoghurt"), t("De la compote de pommes. Encore. On finit par reconnaître les jours à la compote.", "Apple sauce. Again. In the end you can tell the days by the apple sauce."), MEMORY),
  name("plant", t("plante,pot,fleur,cactus", "plant,pot,flower,cactus"), t("Il ne lui fallait pas grand-chose. Un peu d’eau, et que quelqu’un repasse demain.", "It did not need much. A little water, and somebody coming back tomorrow."), MEMORY),
  name("exit", t("porte,sortie,couloir", "door,exit,corridor"), t("On ressort par la même porte. Pas avec la même valise.", "You leave by the same door. Not with the same suitcase."), MEMORY),
]

/** Light of what has not been named: as bright as the screen can go. */
const BLANK = 1.45
const TOP = 8
const BACK = -2.7

interface Layout {
  half: number
  front: number
  /** Middle of the window, and half its size. */
  pane: { x: number; y: number; w: number; h: number }
  exit: number
  bed: Vec
  tray: Vec
  chair: Vec
  cabinet: number
  clock: Vec
  table: Vec
}
/** Side by side in a wide window, one behind the other in a tall one. */
const WIDE: Layout = { half: 5.3, front: 4.6, pane: { x: -1.5, y: 3.05, w: 1.12, h: 0.95 }, exit: 4.02, bed: [-3.1, 0, -0.75], tray: [-1.98, 0, -0.62], chair: [-0.12, 0, -1.2], cabinet: 1.75, clock: [1.75, 3.5, BACK], table: [1.82, 0, 1.6] }
const TALL: Layout = { half: 3.15, front: 9, pane: { x: -1.62, y: 3.35, w: 1.1, h: 1 }, exit: 2.2, bed: [-0.5, 0, 1.5], tray: [0.66, 0, 1.62], chair: [-1.35, 0, 3.85], cabinet: 0.62, clock: [0.72, 4.1, BACK], table: [1.15, 0, 4] }

const easeOut = (u: number): number => 1 - (1 - Math.min(1, Math.max(0, u))) ** 3

/** A white room: too much light instead of none. Naming things gives them their colours back. */
function build(): World {
  const isTall = innerWidth < innerHeight
  const layout = isTall ? TALL : WIDE
  const { half, front, pane, exit } = layout
  const world = new World()
  world.isWhite = true
  world.bloom = 0
  world.common.uDark.value.setScalar(BLANK)
  world.scene.background = new THREE.Color(BLANK, BLANK, BLANK)
  Object.assign(world.view, { fov: 33, wide: 1.6, tall: 0.5, near: 0.1, far: 120 })
  world.view.position.set(...((isTall ? [0.05, 12.4, 17.8] : [0.15, 3.6, 10.9]) as Vec))
  world.view.target.set(...((isTall ? [0.02, 3, 0] : [0.02, 1.98, -1]) as Vec))
  world.scene.add(new THREE.HemisphereLight(0xfff4e2, 0xd9b48c, 1.7))
  const day = new THREE.DirectionalLight(0xffe2b4, 2.3)
  day.position.set(-4.5, 9, 7)
  day.castShadow = true
  Object.assign(day.shadow.camera, { left: -7, right: 7, top: 7, bottom: -6, near: 1, far: 28 })
  day.shadow.mapSize.set(2048, 2048)
  day.shadow.bias = -0.0008
  day.shadow.normalBias = 0.02
  day.shadow.radius = 6
  world.scene.add(day)

  const plaster = grain(3, 60, 4)
  const cloth = grain(12, 30, 5, true)
  const steel = { color: 0xbfc6cc, metalness: 0.75, roughness: 0.28 }
  const birch = paint(256, 256, (c) => {
    const r = createRandom(9)
    c.fillStyle = "#e2b98a"
    c.fillRect(0, 0, 256, 256)
    for (let i = 0; i < 160; i++) (c.fillStyle = `rgba(${r() < 0.5 ? "140,88,44" : "255,226,184"},${r() * 0.16})`), c.fillRect(0, r() * 256, 256, 1 + r() * 3)
  })
  const wood = { color: 0xffffff, map: birch, roughness: 0.55 }

  // The set: apricot above, sage below, as soon as something brings them back

  const door = { w: 0.68, h: 2.72 }
  const wall = slab([[-half, 0], [exit - door.w, 0], [exit - door.w, door.h], [exit + door.w, door.h], [exit + door.w, 0], [half, 0], [half, TOP], [-half, TOP]], 0.24, 0, [
    [[pane.x - pane.w, pane.y - pane.h], [pane.x + pane.w, pane.y - pane.h], [pane.x + pane.w, pane.y + pane.h], [pane.x - pane.w, pane.y + pane.h]],
  ])
  const apricot = { color: 0xf3bd86, bump: plaster, bumpScale: 0.4, roughness: 0.95 }
  world.set(wall, apricot, [0, 0, BACK - 0.24])
  for (const side of [-1, 1]) world.set(new THREE.PlaneGeometry(front - BACK, TOP), apricot, [side * half, TOP / 2, (front + BACK) / 2], [0, -side * Math.PI / 2, 0])
  const tiles = paint(512, 512, (c) => {
    const r = createRandom(4)
    for (let i = 0; i < 16; i++) (c.fillStyle = (i + Math.floor(i / 4)) % 2 ? "#8fb39a" : "#a9c6a8"), c.fillRect((i % 4) * 128, Math.floor(i / 4) * 128, 128, 128)
    for (let i = 0; i < 2600; i++) (c.fillStyle = `rgba(${r() < 0.5 ? "255,250,225" : "62,96,82"},${r() * 0.3})`), c.fillRect(r() * 512, r() * 512, 1 + r() * 5, 2)
  })
  tiles.repeat.set(half / 1.5, (front - BACK) / 3)
  world.set(new THREE.PlaneGeometry(half * 2, front - BACK), { color: 0xffffff, map: tiles, roughness: 0.6 }, [0, 0, (front + BACK) / 2], [-Math.PI / 2, 0, 0])
  const skirt = { color: 0x7fa68c, roughness: 0.6 }
  for (const [from, to] of [[-half, exit - door.w - 0.12], [exit + door.w + 0.12, half]]) if (to - from > 0.05) world.set(box(to - from, 0.2, 0.05), skirt, [(from + to) / 2, 0.1, BACK + 0.025])
  const cabinetTop = 1.16
  const cabinet: [THREE.BufferGeometry, Vec][] = [[box(isTall ? 1.42 : 1.86, 0.07, 0.76, 0.03), [0, cabinetTop - 0.035, 0]], [box(isTall ? 1.3 : 1.74, 0.94, 0.66, 0.03), [0, 0.62, 0]]]
  for (const [geometry, [x, y, z]] of cabinet) world.set(geometry, wood, [layout.cabinet + x, y, BACK + 0.42 + z]).castShadow = true
  for (const y of [0.4, 0.84]) {
    world.set(box(isTall ? 1.2 : 1.62, 0.38, 0.03, 0.012), { color: 0xf6e3c2, roughness: 0.6 }, [layout.cabinet, y, BACK + 0.76])
    world.set(rod(0.012, 0.012, 0.3), steel, [layout.cabinet, y + 0.06, BACK + 0.8], [0, 0, Math.PI / 2])
  }

  // The window, and the tree that is always there

  const tree = world.thing("tree", { at: [pane.x, pane.y, BACK], pool: 4.4, reach: 5, anchor: [0, -pane.h - 0.2, 0.3], heart: [0, 0, 0] })
  const landscape = paint(1024, 900, (c) => {
    const heaven = c.createLinearGradient(0, 0, 0, 900)
    for (const [stop, color] of [[0, "#6fb4dc"], [0.45, "#b9dfe6"], [0.62, "#ffe2ae"], [0.7, "#ffc98a"]] as const) heaven.addColorStop(stop, color)
    c.fillStyle = heaven
    c.fillRect(0, 0, 1024, 900)
    const r = createRandom(17)
    for (let i = 0; i < 26; i++) {
      const [x, y] = [r() * 1024, 90 + r() * 330]
      for (let k = 0; k < 9; k++) (c.fillStyle = `rgba(255,248,232,${0.1 + r() * 0.12})`), c.beginPath(), c.ellipse(x + (k - 4) * 26, y + r() * 16, 34 + r() * 30, 13 + r() * 12, 0, 0, 7), c.fill()
    }
    for (const [base, height, color] of [[610, 60, "#8fb7a6"], [665, 44, "#7fa86a"], [735, 30, "#5f8f4a"]] as const) {
      c.fillStyle = color
      c.beginPath()
      c.moveTo(0, 900)
      for (let x = 0; x <= 1024; x += 16) c.lineTo(x, base - Math.sin(x * 0.006 + base) * height - Math.sin(x * 0.017 + base) * height * 0.3)
      c.lineTo(1024, 900)
      c.fill()
    }
  })
  tree.add(new THREE.PlaneGeometry(6.6, 5.8), { color: 0, emissive: 0xffffff, emissiveMap: landscape, glow: 1.1, isInkless: true }, [0, 0.1, -2.6])
  const casing = { color: 0xfffaf0, roughness: 0.45 }
  for (const side of [-1, 1]) {
    tree.add(box(0.11, pane.h * 2 + 0.2, 0.2), casing, [side * (pane.w + 0.01), 0, 0])
    tree.add(box(pane.w * 2 + 0.22, 0.11, 0.2), casing, [0, side * (pane.h + 0.01), 0])
  }
  tree.add(box(0.07, pane.h * 2, 0.08), casing, [0, 0, -0.06])
  tree.add(box(pane.w * 2, 0.05, 0.07), casing, [0, pane.h * 0.36, -0.06])
  const limbs: THREE.Matrix4[] = []
  const buds: { at: THREE.Vector3; turn: THREE.Quaternion; size: number; start: number }[] = []
  const grow = createRandom(29)
  const up = new THREE.Vector3(0, 1, 0)
  const branch = (from: THREE.Vector3, way: THREE.Vector3, length: number, radius: number, level: number): void => {
    const to = from.clone().addScaledVector(way, length)
    const turn = new THREE.Quaternion().setFromUnitVectors(up, way)
    limbs.push(new THREE.Matrix4().compose(from.clone().add(to).multiplyScalar(0.5), turn, new THREE.Vector3(radius, length * 1.04, radius)))
    if (level > 2) for (let i = 0; i < level - 1; i++) {
      const turned = new THREE.Quaternion().setFromEuler(new THREE.Euler(grow() * 1.4 - 0.4, grow() * 6, grow() * 6))
      buds.push({ at: from.clone().lerp(to, 0.3 + grow() * 0.75).add(new THREE.Vector3(grow() - 0.5, grow() - 0.5, grow() - 0.5).multiplyScalar(0.12)), turn: turned, size: 0.08 + grow() * 0.06, start: grow() * 0.55 })
    }
    if (level === 6) return
    const forks = level < 3 ? 3 : 2
    for (let i = 0; i < forks; i++) {
      const spin = (i / forks) * Math.PI * 2 + grow() * 1.3 + level
      const lean = 0.5 + grow() * 0.34
      const side = new THREE.Vector3(Math.cos(spin) * lean, 0, Math.sin(spin) * lean * 0.55)
      branch(to, way.clone().add(side).add(new THREE.Vector3(0, 0.08, 0)).normalize(), length * (0.7 + grow() * 0.14), radius * 0.62, level + 1)
    }
  }
  branch(new THREE.Vector3(-0.08, -1.75, -1.3), new THREE.Vector3(0.06, 1, 0).normalize(), 0.8, 0.095, 0)
  const crown = new THREE.Group()
  // Seen from higher up, the window shows what is lower.
  crown.position.y = isTall ? -0.5 : 0
  tree.group.add(crown)
  const bark = tree.many(rod(0.62, 1, 1, 8), { color: 0x80583c, roughness: 0.95 }, limbs)
  const leafShape = new THREE.Shape()
  leafShape.moveTo(0, 0)
  leafShape.quadraticCurveTo(0.42, 0.45, 0, 1)
  leafShape.quadraticCurveTo(-0.42, 0.45, 0, 0)
  const leaves = tree.many(new THREE.ShapeGeometry(leafShape, 4), { color: 0xffffff, roughness: 0.8, isDoubleSided: true, isInkless: true }, buds.map(() => placeAt([0, 0, 0], [0, 0, 0], 0)))
  leaves.frustumCulled = false
  buds.forEach((_, i) => leaves.setColorAt(i, new THREE.Color().setHSL(0.2 + grow() * 0.12, 0.55 + grow() * 0.2, 0.36 + grow() * 0.2)))
  crown.add(bark, leaves)
  const sunshine = tree.matter({ color: 0xffe0a0, emissive: 0xffd48a, glow: 0.55 })
  sunshine.map = paint(512, 512, (c) => {
    const r = createRandom(6)
    c.filter = "blur(5px)"
    c.fillStyle = "#fff"
    for (const x of [40, 266]) for (const [y, height] of [[40, 150], [204, 260]]) c.fillRect(x, y, 206, height)
    c.globalCompositeOperation = "destination-out"
    for (let i = 0; i < 150; i++) (c.fillStyle = `rgba(0,0,0,${0.2 + r() * 0.3})`), c.beginPath(), c.ellipse(r() * 512, r() * 512, 14 + r() * 12, 7 + r() * 6, r() * 6, 0, 7), c.fill()
  })
  Object.assign(sunshine, { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })
  tree.add(mould(new THREE.PlaneGeometry(2.1, 2), (p) => (p.x += (0.5 - p.y) * 0.35)), sunshine, [isTall ? 1.5 : 0.7, 0.006 - pane.y, isTall ? 5.6 : 1.35], [-Math.PI / 2, 0, 0])
  let season = 0
  const [leafAt, leafSize] = [new THREE.Matrix4(), new THREE.Vector3()]
  tree.update = (dt, time, lit) => {
    crown.rotation.z = Math.sin(time * 0.6) * 0.008
    sunshine.opacity = lit * (0.55 + Math.sin(time * 0.5) * 0.06)
    const goal = lit > 0.55 ? 1 : 0
    if (season === goal) return
    season = goal ? Math.min(1, season + dt / 4.5) : 0
    buds.forEach(({ at, turn, size, start }, i) => leaves.setMatrixAt(i, leafAt.compose(at, turn, leafSize.setScalar(size * 1.35 * easeOut((season - start) / 0.45)))))
    leaves.instanceMatrix.needsUpdate = true
  }

  // The bed

  const bed = world.thing("bed", { at: layout.bed, pool: 4, reach: 2.9, anchor: [-0.35, 0.62, 0.95], heart: [0.1, 1.05, 0.2] })
  const cream = { color: 0xf5ead2, roughness: 0.4 }
  for (const x of [-1.32, 1.32]) for (const z of [-0.5, 0.5]) {
    bed.add(new THREE.TorusGeometry(0.1, 0.035, 12, 28), { color: 0x4b545c, roughness: 0.7 }, [x, 0.135, z])
    bed.add(rod(0.055, 0.055, 0.06, 18), steel, [x, 0.135, z], [Math.PI / 2, 0, 0])
    bed.add(rod(0.032, 0.032, 0.3, 12), steel, [x, 0.4, z])
  }
  bed.add(box(3.05, 0.1, 1.12, 0.03), cream, [0, 0.58, 0])
  for (const lean of [-1, 1]) bed.add(rod(0.026, 0.026, 1.75, 10), steel, [0, 0.42, 0.3], [0, 0, lean * 1.42])
  bed.add(box(0.08, 1.12, 1.26, 0.04), cream, [-1.63, 1.12, 0])
  bed.add(box(0.08, 0.86, 1.26, 0.04), cream, [1.63, 0.98, 0])
  for (const [x, y, height] of [[-1.63, 1.7, 0.05], [1.63, 1.43, 0.05]]) bed.add(box(0.11, height, 1.3, 0.02), wood, [x, y, 0])
  const linen = { color: 0xdcecf2, bump: cloth, bumpScale: 0.5, roughness: 0.95 }
  bed.add(slab([[1.5, 0.7], [1.5, 0.95], [-0.3, 0.95], [-1.3, 1.62], [-1.46, 1.42], [-0.4, 0.7]], 1.12, 0.04), linen, [0, 0, -0.56])
  bed.add(mould(box(0.82, 0.3, 1.02, 0.15), (p) => {
    const [u, v] = [p.x / 0.41, p.z / 0.51]
    // Somebody's head was there a moment ago.
    p.y = p.y * (1 - 0.42 * Math.max(u ** 4, v ** 4)) - (p.y > 0 ? 0.075 * Math.exp(-(u * u + v * v) * 4) : 0)
  }), { color: 0xffffff, bump: cloth, bumpScale: 0.4, roughness: 0.95 }, [-0.86, 1.52, 0], [0, 0, -0.59])
  const knit = paint(512, 512, (c) => {
    for (const [i, color] of ["#d9622f", "#f0a63a", "#f6d58a", "#e2843a", "#b8432f", "#f3b75c", "#7f9a5a", "#f6d58a"].entries()) (c.fillStyle = color), c.fillRect(i * 64, 0, 64, 512)
    for (let y = 0; y < 512; y += 8) for (let x = 0; x < 512; x += 8) (c.fillStyle = (x + y) % 16 ? "rgba(255,255,255,.1)" : "rgba(80,30,10,.12)"), c.fillRect(x, y, 8, 5)
  })
  const cover = (from: number, to: number, lift: number, fall: number, out = 0) => mould(new THREE.PlaneGeometry(1, 1, 70, 54), (p) => {
    const [u, s] = [p.x + 0.5, p.y * 2]
    const x = from + (to - from) * u
    const edge = Math.max(0, Math.abs(s) - 0.64) / 0.36
    const knees = 0.2 * Math.exp(-(((x - 0.62) / 0.34) ** 2)) * (1 - edge * 0.5)
    const top = 0.99 + lift + knees + Math.sin(x * 9 + s * 3) * 0.012 + Math.sin(s * 11 + x * 4) * 0.01
    const folds = Math.sin(x * 21 + Math.sin(x * 6)) * 0.028 * edge
    p.set(x, top - edge ** 1.3 * fall, Math.sign(s) * (Math.min(1, Math.abs(s) / 0.64) * 0.6 + Math.min(1, edge * 6) * (0.045 + out) + folds))
  })
  bed.add(cover(-0.06, 1.57, 0.03, 0.62), { color: 0xffffff, map: knit, bump: cloth, bumpScale: 0.7, roughness: 1, isDoubleSided: true })
  bed.add(cover(-0.3, 0.06, 0.055, 0.44, 0.035), { ...linen, isDoubleSided: true })
  bed.add(tube([[-0.98, 1.06, 0.69], [-0.98, 1.5, 0.69], [-0.86, 1.6, 0.69], [-0.5, 1.6, 0.69], [-0.38, 1.5, 0.69], [-0.38, 0.8, 0.69]], 0.024, 10, 60), steel)
  for (const x of [-0.8, -0.56]) bed.add(rod(0.014, 0.014, 0.62, 8), steel, [x, 1.28, 0.69])
  bed.touch = () => playNoise({ frequency: 700, duration: 0.5, gain: 0.22, q: 0.5 })

  // Over the bed, the tray

  const tray = world.thing("tray", { at: layout.tray, pool: 2.8, reach: 1.9, anchor: [0.05, 1.4, 0.62], heart: [0, 1.7, 0.1] })
  tray.add(box(0.1, 0.09, 1.3, 0.03), cream, [0.62, 0.12, 0])
  for (const z of [-0.56, 0.56]) tray.add(new THREE.TorusGeometry(0.045, 0.022, 10, 20), { color: 0x4b545c, roughness: 0.7 }, [0.62, 0.067, z])
  tray.add(box(0.09, 1.42, 0.12, 0.02), steel, [0.62, 0.84, 0])
  tray.add(box(1.5, 0.06, 0.86, 0.03), wood, [0, 1.58, 0])
  tray.add(mould(box(1.24, 0.06, 0.68, 0.028), (p) => (p.y += Math.max(0, Math.max(Math.abs(p.x) / 0.62 - 0.9, Math.abs(p.z) / 0.34 - 0.86)) * 0.5)), { color: 0x4e9c94, roughness: 0.45 }, [0, 1.645, 0])
  const dish = { color: 0xfff6e4, roughness: 0.25, isDoubleSided: true }
  tray.add(turned([[0, 0], [0.12, 0], [0.13, 0.02], [0.22, 0.1], [0.26, 0.2], [0.245, 0.2], [0.2, 0.1], [0.1, 0.035], [0, 0.03]], 44), dish, [-0.36, 1.68, 0.06], [0, 0, 0])
  tray.add(new THREE.TorusGeometry(0.253, 0.009, 8, 60), { color: 0xd9622f, roughness: 0.4 }, [-0.36, 1.88, 0.06], [Math.PI / 2, 0, 0])
  tray.add(mould(new THREE.CircleGeometry(0.225, 50), (p) => p.set(p.x, 0.022 * Math.sin(Math.hypot(p.x, p.y) * 46 + Math.atan2(p.y, p.x) * 2), -p.y)), { color: 0xefc264, roughness: 0.35, isDoubleSided: true }, [-0.36, 1.858, 0.06])
  tray.add(tube([[-0.42, 1.86, 0.06], [-0.56, 1.99, 0.08], [-0.7, 2.1, 0.1]], 0.017, 8), steel)
  // One pot a day.
  const days = t("LMMJV", "MTWTF")
  for (const [i, letter] of [...days].entries()) {
    const tag = paint(128, 64, (c) => {
      c.fillStyle = ["#f0a63a", "#e2843a", "#d9622f", "#7f9a5a", "#f3b75c"][i]
      c.fillRect(0, 0, 128, 64)
      c.fillStyle = "#fffaf0"
      c.font = "600 50px 'Space Grotesk Variable', sans-serif"
      c.textAlign = "center"
      c.fillText(letter, 64, 50)
    })
    tag.wrapS = THREE.RepeatWrapping
    tag.repeat.set(5, 1)
    const at: Vec = [-0.06 + i * 0.15, 1.755, 0.12 - (i % 2) * 0.05]
    tray.add(rod(0.068, 0.052, 0.16, 26), { color: 0xffffff, map: tag, roughness: 0.5 }, at, [0, -Math.PI / 5 + Math.PI, 0])
    // The lid of the last one is still closed.
    if (i === 4) tray.add(rod(0.076, 0.076, 0.014, 26), steel, [at[0], 1.84, at[2]])
  }
  tray.touch = () => playTone({ frequency: 1480, duration: 0.5, gain: 0.08, type: "triangle" })

  // The chair, and what was left on it

  const chair = world.thing("chair", { at: layout.chair, turn: isTall ? 0.4 : -0.3, pool: 3, reach: 1.9, anchor: [0, 0.4, 0.55], heart: [0, 0.8, 0] })
  for (const side of [-1, 1]) {
    chair.add(tube([[side * 0.5, 0.02, 0.42], [side * 0.5, 0.88, 0.4], [side * 0.5, 0.95, 0.3], [side * 0.5, 0.97, -0.24], [side * 0.5, 0.9, -0.36], [side * 0.5, 0.02, -0.5]], 0.026, 10, 70), steel)
    chair.add(box(0.1, 0.05, 0.62, 0.022), wood, [side * 0.5, 1, 0.02])
  }
  const vinyl = { color: 0xe0762c, roughness: 0.5, bump: plaster, bumpScale: 0.25 }
  const cushion = mould(new RoundedCushion(0.92, 0.17, 0.84), (p) => (p.y *= 1 - 0.25 * Math.max((p.x / 0.46) ** 4, (p.z / 0.42) ** 4)))
  chair.add(cushion, vinyl, [0, 0.6, 0.02])
  chair.add(mould(new RoundedCushion(0.92, 0.86, 0.15), (p) => (p.z -= 0.09 * (1 - (p.x / 0.46) ** 2))), vinyl, [0, 1.12, -0.42], [-0.2, 0, 0])
  const wool = paint(256, 512, (c) => {
    for (let i = 0; i < 16; i++) (c.fillStyle = ["#b8322c", "#fff0d2", "#b8322c", "#2f5f7a"][i % 4]), c.fillRect(0, i * 32, 256, 32)
    for (let y = 0; y < 512; y += 6) for (let x = 0; x < 256; x += 8) (c.fillStyle = "rgba(40,10,10,.14)"), c.fillRect(x + (y % 12 ? 4 : 0), y, 3, 5)
  })
  // A scarf over the back, longer on one side.
  chair.add(mould(new THREE.PlaneGeometry(0.3, 1.5, 12, 60), (p) => {
    const along = p.y + 0.32
    const over = Math.min(1, Math.max(-1, along / 0.09))
    p.set(p.x + Math.sin(along * 5) * 0.025, -Math.abs(along) + (1 - over * over) * 0.07, over * -0.115 - along * 0.18 + Math.sin(p.x * 22 + along * 3) * 0.012)
  }), { color: 0xffffff, map: wool, bump: cloth, bumpScale: 0.8, roughness: 1, isDoubleSided: true }, [0.2, 1.57, -0.51])
  const seat = cushion.attributes.position
  const flat = Float32Array.from(seat.array)
  let weight = 0
  let pressed = -1
  chair.update = (dt, _, lit) => {
    // The cushion takes its time to forget who sat there.
    weight = lit < 0.05 ? 1 : Math.max(0.35, weight - dt * 0.09)
    if (Math.abs(weight - pressed) < 0.004) return
    pressed = weight
    for (let i = 0; i < seat.count; i++) {
      const [x, y, z] = [flat[i * 3], flat[i * 3 + 1], flat[i * 3 + 2]]
      const dent = Math.exp(-(((Math.abs(x) - 0.15) / 0.15) ** 2) - ((z - 0.02) / 0.26) ** 2)
      seat.setY(i, y - (y > 0 ? 0.085 * weight * dent : 0))
    }
    seat.needsUpdate = true
    cushion.computeVertexNormals()
  }
  chair.touch = () => {
    weight = 1
    playNoise({ frequency: 240, duration: 0.35, gain: 0.4, q: 0.7 })
  }

  // On the wall

  const clock = world.thing("clock", { at: layout.clock, pool: 2.9, reach: 0.8, anchor: [0, -0.7, 0.1] })
  const dial = paint(512, 512, (c) => {
    c.translate(256, 256)
    c.fillStyle = "#fff"
    c.fillRect(-256, -256, 512, 512)
    for (let i = 0; i < 60; i++) {
      c.save()
      c.rotate((i / 60) * Math.PI * 2)
      c.fillStyle = "#2c2a33"
      c.fillRect(i % 5 ? -2 : -6, -222, i % 5 ? 4 : 12, i % 5 ? 14 : 40)
      c.restore()
    }
  })
  const face = clock.matter({ color: 0xfff3d8, map: dial, roughness: 0.5 })
  clock.add(new THREE.CircleGeometry(0.49, 60), face, [0, 0, 0.07])
  clock.add(turned([[0.44, 0], [0.56, 0], [0.58, 0.05], [0.55, 0.11], [0.5, 0.1], [0.49, 0.07]], 70), { color: 0xd9622f, roughness: 0.35 }, [0, 0, 0], [Math.PI / 2, 0, 0])
  world.ink(clock.group.children[0] as THREE.Mesh, clock.id)
  const hands = [[0.27, 0.04], [0.4, 0.026]].map(([length, width], i) => {
    const pivot = new THREE.Group()
    pivot.position.z = 0.085 + i * 0.012
    clock.group.add(pivot)
    clock.add(box(width, length, 0.03, 0.012), { color: 0x2c2a33, roughness: 0.4 }, [0, length / 2 - 0.04, 0], [0, 0, 0], pivot)
    return pivot
  })
  clock.add(rod(0.03, 0.03, 0.04, 18), { color: 0xd9622f }, [0, 0, 0.11], [Math.PI / 2, 0, 0])
  const [dusk, dawn, noon] = [new THREE.Color(0x2f4275), new THREE.Color(0xffb27a), new THREE.Color(0xfff3d8)]
  // One whole night goes by, and it ends.
  let night = 1
  clock.touch = () => (night = 0)
  clock.update = (dt) => {
    night = Math.min(1, night + dt / 6)
    const now = new Date()
    const eased = night * night * (3 - 2 * night)
    const hours = now.getHours() + now.getMinutes() / 60 + now.getSeconds() / 3600 - 12 * (1 - eased)
    hands[0].rotation.z = (-hours / 12) * Math.PI * 2
    hands[1].rotation.z = -hours * Math.PI * 2
    const dark = Math.min(1, night * 9) * (1 - THREE.MathUtils.smoothstep(night, 0.62, 0.8))
    const rose = THREE.MathUtils.smoothstep(night, 0.6, 0.78) * (1 - THREE.MathUtils.smoothstep(night, 0.8, 1))
    face.color.copy(noon).lerp(dusk, dark).lerp(dawn, rose)
  }

  // On the cabinet

  const phone = world.thing("phone", { at: [layout.cabinet - (isTall ? 0.36 : 0.46), cabinetTop, BACK + 0.42], turn: 0.12, pool: 2.5, reach: 0.95, anchor: [0, -0.16, 0.36], heart: [0, 0.2, 0] })
  const red = { color: 0xcf3527, roughness: 0.24 }
  phone.add(slab([[0.3, 0.02], [0.3, 0.1], [-0.08, 0.27], [-0.28, 0.29], [-0.3, 0.02]], 0.62, 0.02), red, [0.31, 0, 0], [0, -Math.PI / 2, 0])
  for (const x of [-0.17, 0.17]) phone.add(box(0.09, 0.1, 0.18, 0.02), red, [x, 0.33, -0.17])
  const pad = new THREE.Group()
  pad.position.set(0, 0.215, 0.115)
  pad.rotation.x = 0.42
  phone.group.add(pad)
  const keys = [..."123456789*0#"].map((sign, i) => {
    const print = paint(64, 64, (c) => {
      c.fillStyle = "#fff6e2"
      c.fillRect(0, 0, 64, 64)
      c.fillStyle = "#3a2a22"
      c.font = "600 44px 'Space Grotesk Variable', sans-serif"
      c.textAlign = "center"
      c.fillText(sign, 32, 48)
    })
    const look = phone.matter({ color: 0xffffff, map: print, roughness: 0.4, emissive: 0xffa53a, glow: 0 })
    const key = phone.add(box(0.085, 0.03, 0.065, 0.012), look, [((i % 3) - 1) * 0.115, 0.012, (Math.floor(i / 3) - 1.5) * 0.085], [0, 0, 0], pad)
    return { key, look }
  })
  const handset = new THREE.Group()
  phone.group.add(handset)
  phone.add(tube([[-0.31, 0.02, 0], [-0.2, 0.09, 0], [0, 0.115, 0], [0.2, 0.09, 0], [0.31, 0.02, 0]], 0.05, 14, 40), red, [0, 0, 0], [0, 0, 0], handset)
  for (const side of [-1, 1]) phone.add(turned([[0, -0.062], [0.1, -0.06], [0.108, -0.04], [0.1, 0], [0.07, 0.045], [0, 0.05]], 28), red, [side * 0.33, 0, 0], [0, 0, side * -0.12], handset)
  phone.add(tube(Array.from({ length: 150 }, (_, i): Vec => {
    const u = i / 149
    return [-0.34 - Math.sin(u * Math.PI) * 0.16 + Math.cos(i * 0.9) * 0.026, 0.06 + (1 - u) * 0.02 + Math.sin(i * 0.9) * 0.026, -0.2 + u * 0.42]
  }), 0.0085, 5, 700), { color: 0x9c2318, roughness: 0.5 })
  const number = [2, 0, 0, 3]
  let call = 9
  phone.touch = () => {
    if (call < 5) return
    call = 0
    number.forEach((_, i) => setTimeout(() => playTone({ frequency: [770, 697, 697, 852][i], duration: 0.22, gain: 0.07 }), 500 + i * 420))
  }
  phone.update = (dt, time, lit) => {
    call += dt
    keys.forEach(({ key, look }, i) => {
      // 3, 1, 1, 4.
      const press = number.reduce((sum, digit, k) => sum + (digit === i ? Math.max(0, 1 - Math.abs(call - 0.65 - k * 0.42) * 5) : 0), 0)
      key.position.y = 0.012 - Math.min(1, press) * 0.014
      look.emissiveIntensity = Math.min(1, press) * 1.3 + (lit > 0.9 && number.includes(i) ? 0.12 : 0)
    })
    // Then somebody picks up.
    const answered = lit > 0.5 ? THREE.MathUtils.smoothstep(call, 2.7, 3.5) : 0
    handset.position.set(answered * 0.05, 0.4 + answered * 0.17, -0.17 + answered * 0.05)
    handset.rotation.z = answered * (0.2 + Math.sin(time * 1.3) * 0.02)
  }

  const bracelet = world.thing("bracelet", { at: [layout.cabinet + (isTall ? 0.38 : 0.5), cabinetTop, BACK + 0.5], turn: 0.1, pool: 2.2, reach: 0.8, anchor: [0, -0.16, 0.32], heart: [0, 0.15, 0.1] })
  const loop = new THREE.Group()
  loop.position.y = 0.17
  loop.rotation.set(0.2, 0, -0.07)
  bracelet.group.add(loop)
  const [around, tall] = [0.29, 0.11]
  bracelet.add(turned([[around - 0.012, -tall], [around, -tall], [around, tall], [around - 0.012, tall], [around - 0.012, -tall]], 70), { color: 0x8ec6dc, roughness: 0.25, isDoubleSided: true }, [0, 0, 0], [0, 0, 0], loop)
  const written = paint(512, 168, (c) => {
    const r = createRandom(42)
    c.fillStyle = "#fffdf6"
    c.fillRect(0, 0, 512, 168)
    c.strokeStyle = "#22365e"
    c.lineWidth = 6
    c.lineCap = "round"
    c.beginPath()
    for (let i = 0; i <= 60; i++) c.lineTo(36 + i * 3.6, 58 + Math.sin(i * 0.9) * (i % 21 < 5 ? 26 : 12) + Math.sin(i * 0.37) * 6)
    c.stroke()
    c.fillStyle = "#5c6474"
    for (const [x, width] of [[36, 46], [92, 46], [148, 82]]) c.fillRect(x, 112, width, 12)
    c.fillStyle = "#22262e"
    for (let x = 300; x < 476; ) {
      const width = 3 + Math.floor(r() * 3) * 3
      c.fillRect(x, 30, width, 108)
      x += width + 3 + Math.floor(r() * 3) * 3
    }
  })
  bracelet.add(new THREE.CylinderGeometry(around + 0.006, around + 0.006, tall * 1.7, 40, 1, true, -0.95, 1.9), { color: 0xffffff, map: written, roughness: 0.4 }, [0, 0, 0], [0, 0, 0], loop)
  // The end that sticks out, with its holes and its press stud.
  bracelet.add(mould(new THREE.PlaneGeometry(0.36, tall * 1.5, 18, 2), (p) => {
    const u = p.x / 0.36 + 0.5
    p.set(around * Math.cos(-0.5 * u) + u * u * 0.13, p.y, around * Math.sin(-0.5 * u) + 0.012 + u * 0.05)
  }), { color: 0x8ec6dc, roughness: 0.25, isDoubleSided: true }, [0.012, 0, 0], [0, 0, 0], loop)
  for (let i = 0; i < 3; i++) bracelet.add(rod(0.02, 0.02, 0.014, 14), { color: 0xfffdf6, roughness: 0.4 }, [around - 0.012 + i * 0.045, 0, 0.012 - i * 0.05], [Math.PI / 2, 0, 0.3], loop)
  bracelet.update = (_, time, lit) => (loop.rotation.y = Math.sin(time * 0.5) * 0.12 * lit)

  // On the window sill, somebody waters it

  const sillAt: Vec = [pane.x + pane.w + 0.42, pane.y - pane.h + 0.0, BACK + 0.24]
  world.set(box(0.72, 0.06, 0.46, 0.02), casing, [sillAt[0], sillAt[1] - 0.03, BACK + 0.22])
  const plant = world.thing("plant", { at: sillAt, pool: 2.6, reach: 1.15, anchor: [0.02, -0.2, 0.3], heart: [0, 0.35, 0] })
  plant.add(turned([[0, 0], [0.15, 0], [0.2, 0.26], [0.225, 0.26], [0.225, 0.33], [0.185, 0.33], [0.175, 0.27], [0, 0.27]], 40), { color: 0xc8643a, roughness: 0.85, bump: plaster, bumpScale: 0.3 })
  plant.add(turned([[0, 0], [0.22, 0.005], [0.25, 0.035], [0.235, 0.035], [0.2, 0.015], [0, 0.015]], 40), { color: 0xf0a63a, roughness: 0.6 })
  plant.add(new THREE.CircleGeometry(0.18, 30), { color: 0x4a3222, roughness: 1 }, [0, 0.285, 0], [-Math.PI / 2, 0, 0])
  const sprout = createRandom(13)
  const blades = Array.from({ length: 11 }, (_, i) => {
    const [spin, pivot] = [new THREE.Group(), new THREE.Group()]
    spin.position.y = 0.28
    spin.rotation.y = i * 2.4
    spin.add(pivot)
    plant.group.add(spin)
    const length = 0.5 + sprout() * 0.26
    plant.add(mould(new THREE.PlaneGeometry(1, 1, 8, 16), (p) => {
      const v = p.y + 0.5
      const width = 0.19 * Math.sin(Math.PI * Math.min(1, v * 0.92 + 0.05)) ** 0.8
      p.set(p.x * width, v * length, v * v * 0.24 + Math.abs(p.x) * 0.07)
    }), { color: new THREE.Color().setHSL(0.27 + sprout() * 0.07, 0.5, 0.3 + sprout() * 0.12), roughness: 0.55, isDoubleSided: true }, [0, 0, 0], [0, 0, 0], pivot)
    return { pivot, upright: 0.12 + (i % 4) * 0.15 }
  })
  const flower = new THREE.Group()
  flower.position.set(0.05, 1.06, 0.1)
  flower.rotation.set(0.7, 0, -0.1)
  plant.add(tube([[0, 0.28, 0], [0.02, 0.7, 0.03], [0.05, 1.05, 0.09]], 0.013, 7), { color: 0x5f8f4a })
  plant.group.add(flower)
  for (let i = 0; i < 8; i++) plant.add(mould(ball(0.075, 14), (p) => p.set(p.x * 0.62, p.y * 0.18, p.z * 1.35 + 0.1)), { color: 0xf2b632, roughness: 0.6, isInkless: true }, [0, 0, 0], [-0.3, (i / 8) * Math.PI * 2, 0], flower)
  plant.add(ball(0.05, 16), { color: 0xb8432f, roughness: 0.9 }, [0, 0.015, 0], [0, 0, 0], flower)
  let thirst = 1
  plant.update = (dt, time, lit) => {
    thirst += ((lit > 0.5 ? 0 : 1) - thirst) * (1 - Math.exp(-dt * 0.9))
    for (const [i, { pivot, upright }] of blades.entries()) pivot.rotation.x = upright + thirst * (0.42 - upright * 0.3) + Math.sin(time * 0.9 + i) * 0.012
    flower.scale.setScalar(0.3 + 0.8 * (1 - thirst))
  }
  plant.touch = () => (thirst = Math.min(1, thirst + 0.35))

  // A page, and one word

  const [tableX, , tableZ] = layout.table
  const tableTop = 1.02
  const pine = { ...wood, color: 0xf2d0a4 }
  world.set(rod(0.72, 0.7, 0.07, 50), pine, [tableX, tableTop - 0.035, tableZ]).castShadow = true
  world.set(rod(0.05, 0.06, 0.9, 18), pine, [tableX, 0.5, tableZ]).castShadow = true
  world.set(turned([[0, 0], [0.42, 0], [0.4, 0.03], [0.1, 0.08], [0, 0.09]], 40), pine, [tableX, 0, tableZ])
  const notebook = world.thing("notebook", { at: [tableX, tableTop, tableZ], turn: -0.1, pool: 2.6, reach: 1.1, anchor: [0, -0.16, 0.66], heart: [0.1, 0.2, 0] })
  const open = new THREE.Group()
  open.position.set(0, 0.23, -0.02)
  open.rotation.x = 0.5
  notebook.group.add(open)
  const page = (side: number, lift: number) => mould(new THREE.PlaneGeometry(0.56, 0.78, 24, 4), (p) => {
    const u = p.x / 0.56 + 0.5
    p.set(side * u * 0.56, lift + 0.085 * Math.sin(Math.PI * Math.min(1, u * 1.15 + 0.06)) * (1 - u * 0.45), -p.y * (side > 0 ? 1 : 1))
  })
  const ruled = (draw: (c: CanvasRenderingContext2D) => void) => paint(560, 780, (c) => {
    c.fillStyle = "#fffdf5"
    c.fillRect(0, 0, 560, 780)
    c.fillStyle = "rgba(96,140,190,.35)"
    for (let y = 110; y < 750; y += 48) c.fillRect(0, y, 560, 2)
    c.fillStyle = "rgba(214,92,72,.5)"
    c.fillRect(84, 0, 2, 780)
    draw(c)
  })
  const word = t("demain", "tomorrow")
  const sheet = ruled(() => {})
  const pen2d = (sheet.image as HTMLCanvasElement).getContext("2d")!
  const writeUpTo = (u: number): void => {
    pen2d.save()
    pen2d.beginPath()
    pen2d.rect(90, 200, 460 * u, 230)
    pen2d.clip()
    pen2d.fillStyle = "#1d3a86"
    pen2d.font = "italic 600 138px 'Snell Roundhand', 'Segoe Script', 'Comic Sans MS', cursive"
    pen2d.textAlign = "left"
    pen2d.fillText(word, 104, 342, 430)
    pen2d.restore()
    sheet.needsUpdate = true
  }
  notebook.add(box(1.18, 0.02, 0.84, 0.01), { color: 0x2f5f7a, roughness: 0.7 }, [0, -0.012, 0], [0, 0, 0], open)
  for (const side of [-1, 1]) {
    const surface = side > 0 ? sheet : ruled(() => {})
    for (const lift of [0, 0.014]) notebook.add(flipped(page(side, lift), side), { color: 0xffffff, map: surface, roughness: 0.95, isDoubleSided: true, isInkless: lift > 0 }, [0, 0.004, 0], [0, 0, 0], open)
  }
  notebook.add(tube(Array.from({ length: 170 }, (_, i): Vec => [Math.cos(i * 0.75) * 0.028, 0.03 + Math.sin(i * 0.75) * 0.028, -0.37 + i * 0.00436]), 0.0055, 5, 700), steel, [0, 0, 0], [0, 0, 0], open)
  const pen = new THREE.Group()
  open.add(pen)
  notebook.add(turned([[0, 0], [0.008, 0.02], [0.026, 0.09], [0.03, 0.14], [0.03, 0.58], [0.024, 0.62], [0, 0.625]], 20), { color: 0xd9622f, roughness: 0.3 }, [0, 0, 0], [0.55, 0, -0.55], pen)
  let ink = 0
  notebook.touch = () => {
    for (let i = 0; i < 6; i++) setTimeout(() => playNoise({ frequency: 3200 + i * 160, duration: 0.12, gain: 0.12, q: 2 }), 700 + i * 260)
  }
  notebook.update = (dt, time, lit) => {
    if (lit > 0.8 && ink < 1) {
      ink = Math.min(1, ink + dt / 2.6)
      writeUpTo(ink)
    }
    const isWriting = ink > 0 && ink < 1
    const rest = isWriting ? 0 : 1
    const u = 0.18 + ink * 0.62
    pen.position.x += ((ink < 1 ? u * 0.56 + 0.02 : 0.24) - pen.position.x) * (1 - Math.exp(-dt * 12))
    pen.position.y = 0.09 + (isWriting ? Math.abs(Math.sin(time * 9)) * 0.012 : 0)
    pen.position.z += ((isWriting ? -0.06 + Math.sin(time * 17) * 0.02 : 0.3) - pen.position.z) * (1 - Math.exp(-dt * 12))
    pen.rotation.y = rest * 0.25
  }

  // The way out

  const way = world.thing("exit", { at: [exit, 0, BACK], pool: 4.4, reach: 4.2, anchor: [0, 0.95, 0.35], heart: [0, 1.3, -0.2] })
  const outside = paint(700, 1000, (c) => {
    const heaven = c.createLinearGradient(0, 0, 0, 1000)
    for (const [stop, color] of [[0, "#58a9d8"], [0.4, "#a9dbe6"], [0.56, "#ffe6b4"]] as const) heaven.addColorStop(stop, color)
    c.fillStyle = heaven
    c.fillRect(0, 0, 700, 1000)
    const r = createRandom(21)
    c.fillStyle = "#fff2c4"
    c.beginPath()
    c.arc(420, 380, 64, 0, 7)
    c.fill()
    for (const [base, height, color] of [[560, 46, "#9cc0a4"], [610, 34, "#7fae62"]] as const) {
      c.fillStyle = color
      c.beginPath()
      c.moveTo(0, 1000)
      for (let x = 0; x <= 700; x += 14) c.lineTo(x, base - Math.sin(x * 0.009 + base) * height)
      c.lineTo(700, 1000)
      c.fill()
    }
    const path = c.createLinearGradient(0, 620, 0, 1000)
    path.addColorStop(0, "#f7dba2")
    path.addColorStop(1, "#e9b877")
    c.fillStyle = path
    c.beginPath()
    c.moveTo(372, 600)
    c.bezierCurveTo(300, 690, 470, 760, 210, 1000)
    c.lineTo(560, 1000)
    c.bezierCurveTo(600, 800, 360, 700, 384, 600)
    c.fill()
    for (let i = 0; i < 620; i++) {
      const y = 640 + r() ** 0.7 * 350
      const x = r() * 700
      if (Math.abs(x - 385) < (y - 590) * 0.42) continue
      c.fillStyle = ["#e8503a", "#ffd34e", "#fff6e0", "#f08a3c", "#4f8a3e", "#6aa14a"][i % 6]
      c.beginPath()
      c.arc(x, y, 1.5 + ((y - 620) / 380) * 7, 0, 7)
      c.fill()
    }
    for (const [x, y, size] of [[120, 560, 74], [585, 580, 58]]) {
      c.fillStyle = "#7a5638"
      c.fillRect(x - 5, y, 10, size * 0.9)
      for (let i = 0; i < 40; i++) (c.fillStyle = ["#5f9a48", "#78b052", "#4c8440"][i % 3]), c.beginPath(), c.arc(x + (r() - 0.5) * size * 1.5, y - size * 0.4 + (r() - 0.5) * size * 1.2, size * 0.24, 0, 7), c.fill()
    }
  })
  way.add(new THREE.PlaneGeometry(3, 4.2), { color: 0, emissive: 0xffffff, emissiveMap: outside, glow: 1.15, isInkless: true }, [0.15, 1.45, -1.5])
  way.add(new THREE.PlaneGeometry(3, 1.6), { color: 0xf0c587, roughness: 1, isInkless: true }, [0.15, 0.002, -0.75], [-Math.PI / 2, 0, 0])
  for (const side of [-1, 1]) way.add(box(0.13, door.h + 0.1, 0.34), casing, [side * (door.w + 0.02), door.h / 2, -0.08])
  way.add(box(door.w * 2 + 0.3, 0.14, 0.36), casing, [0, door.h + 0.06, -0.08])
  const hinge = new THREE.Group()
  hinge.position.set(door.w - 0.03, 0, 0.06)
  way.group.add(hinge)
  const leafColor = { color: 0x5b9aa8, roughness: 0.45 }
  way.add(slab([[-1.27, 0.03], [0, 0.03], [0, 2.66], [-1.27, 2.66]], 0.05, 0.006, [[[-0.95, 1.55], [-0.32, 1.55], [-0.32, 2.35], [-0.95, 2.35]]]), leafColor, [0, 0, 0], [0, 0, 0], hinge)
  way.add(box(0.7, 0.88, 0.02, 0.01), { color: 0xd8f0f2, roughness: 0.1, opacity: 0.4 }, [-0.635, 1.95, 0.025], [0, 0, 0], hinge)
  way.add(box(1.1, 0.26, 0.02, 0.008), steel, [-0.635, 0.22, 0.062], [0, 0, 0], hinge)
  way.add(tube([[-1.14, 1.24, 0.05], [-1.14, 1.24, 0.15], [-1.1, 1.24, 0.16], [-0.94, 1.24, 0.16]], 0.022, 10), { color: 0xe3b04e, metalness: 0.8, roughness: 0.25 }, [0, 0, 0], [0, 0, 0], hinge)
  // Another suitcase, lighter, already outside.
  const luggage = new THREE.Group()
  luggage.position.set(-0.28, 0.36, -0.6)
  luggage.rotation.set(0, 0.45, 0)
  way.group.add(luggage)
  way.add(box(0.72, 0.52, 0.24, 0.07), { color: 0xf0b02e, roughness: 0.5 }, [0, -0.06, 0], [0, 0, 0], luggage)
  for (const x of [-0.2, 0.2]) way.add(box(0.05, 0.54, 0.26, 0.015), { color: 0x8a4a2a, roughness: 0.6 }, [x, -0.06, 0], [0, 0, 0], luggage)
  way.add(tube([[-0.12, 0.2, 0], [-0.1, 0.28, 0], [0.1, 0.28, 0], [0.12, 0.2, 0]], 0.02, 10), { color: 0x8a4a2a, roughness: 0.6 }, [0, 0, 0], [0, 0, 0], luggage)
  const spill = way.matter({ color: 0xffd48a, emissive: 0xffc46a, glow: 0.7 })
  spill.map = paint(256, 512, (c) => {
    const fade = c.createLinearGradient(0, 0, 0, 512)
    fade.addColorStop(0, "rgba(255,255,255,1)")
    fade.addColorStop(1, "rgba(255,255,255,0)")
    c.filter = "blur(6px)"
    c.fillStyle = fade
    c.beginPath()
    c.moveTo(20, 0)
    c.lineTo(236, 0)
    c.lineTo(236, 512)
    c.lineTo(20, 512)
    c.fill()
  })
  Object.assign(spill, { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })
  const wedge = way.add(mould(new THREE.PlaneGeometry(1.24, 2.7, 1, 8), (p) => p.set(p.x * (1 + (1.35 - p.y) * 0.12) - (1.35 - p.y) * 0.5, p.y, 0)), spill, [-0.08, 0.005, 1.35], [-Math.PI / 2, 0, 0])
  way.update = (_, time, lit) => {
    // Never closed, even before it is named.
    hinge.rotation.y = 0.5 + lit * 0.62 + Math.sin(time * 0.6) * 0.02
    wedge.scale.x = 0.6 + lit * 0.4
    spill.opacity = lit * 0.75
  }
  way.touch = () => playNoise({ frequency: 480, duration: 0.7, gain: 0.18, q: 2 })
  return world
}

/** A soft block with enough points to be pressed. */
class RoundedCushion extends THREE.BoxGeometry {
  constructor(width: number, height: number, depth: number) {
    super(width, height, depth, 26, 8, 26)
    const radius = Math.min(width, height, depth) * 0.46
    const inner = new THREE.Vector3(width / 2 - radius, height / 2 - radius, depth / 2 - radius)
    const core = new THREE.Vector3()
    mould(this, (p) => {
      core.set(THREE.MathUtils.clamp(p.x, -inner.x, inner.x), THREE.MathUtils.clamp(p.y, -inner.y, inner.y), THREE.MathUtils.clamp(p.z, -inner.z, inner.z))
      p.sub(core).setLength(radius).add(core)
    })
  }
}

/** Both pages read from left to right. */
function flipped(geometry: THREE.BufferGeometry, side: number): THREE.BufferGeometry {
  if (side > 0) return geometry
  const { uv } = geometry.attributes
  for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i))
  return geometry
}

export const place: PlaceModule = { names, line: t("Ici, tout est blanc.\nOn finit par oublier les couleurs.", "Everything is white in here.\nYou end up forgetting the colours."), build }
