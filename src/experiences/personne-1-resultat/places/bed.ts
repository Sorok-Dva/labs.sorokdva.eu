import * as THREE from "three"
import { createWoodTexture } from "../../../hub/textures.ts"
import { t } from "../../../shared/i18n.ts"
import { createRandom } from "../../../shared/random.ts"
import { playNoise, playTone } from "../../../shared/sound.ts"
import { ball, box, grain, mould, paint, placeAt, rod, slab, tube, turned, type Vec, World } from "../kit.ts"
import { type Name, name, type PlaceModule } from "../places.ts"

const MEMORY = { isMemory: true }
const names: readonly Name[] = [
  name("slats", t("lattes,sommier,planches,plafond", "slats,bed base,boards,ceiling"), t("Un plafond à trente centimètres. Trop bas pour les grands.", "A ceiling thirty centimetres up. Too low for grown-ups."), MEMORY),
  name("torch", t("lampe torche,torche,lampe,pile", "torch,flashlight,lamp,battery"), t("Quelqu’un gardait toujours des piles, au cas où.", "Somebody always kept spare batteries, just in case."), MEMORY),
  name("monster", t("monstre,ombre,griffes", "monster,shadow,claws"), t("On dit qu’il habite sous le lit. Non. Sous le lit, c’est là qu’on était tranquille.", "They say it lives under the bed. No. Under the bed was the quiet place."), MEMORY),
  name("teddy", t("ours,peluche,nounours,doudou", "teddy,teddy bear,stuffed toy,bear"), t("Il a tout entendu. Il n’a jamais rien répété.", "He heard everything. He never told a soul."), MEMORY),
  name("box", t("boîte,boîte à chaussures,carton,trésor", "box,shoebox,treasure"), t("Ce qu’on range dans une boîte ne disparaît pas. Ça attend qu’on ait les mains assez grandes pour l’ouvrir.", "What you put away in a box does not go away. It waits until your hands are big enough to open it."), MEMORY),
  name("bowl", t("bol,tasse,fêlure,kintsugi", "bowl,cup,crack,kintsugi"), t("Il a été cassé, puis recollé. On voit où. C’est devenu le dessin.", "It was broken, then glued back together. You can see where. It has become the pattern."), MEMORY),
  name("stars", t("étoiles,étoile,autocollants,ciel", "stars,star,stickers,sky"), t("Collées une par une sous les lattes. Le premier ciel, fait à la main.", "Stuck one by one under the slats. The first sky, made by hand."), MEMORY),
  name("gamepad", t("manette,console,cartouche,jeu", "gamepad,controller,console,cartridge,game"), t("Un endroit où l’on pouvait recommencer.", "A place where you could start again."), MEMORY),
  name("sheep", t("moutons,mouton,poussière", "dust bunnies,dust bunny,dust"), t("Un troupeau entier. Rien ne les a dérangés depuis des années.", "A whole herd. Nothing has disturbed them for years.")),
  name("daylight", t("lumière,sortie,jour,rai", "light,way out,day,ray"), t("La chambre est toujours là, de l’autre côté. Mais maintenant, la clé est à l’intérieur.", "The bedroom is still there, on the other side. But now, the key is on the inside."), MEMORY),
  name("child", t("enfant,gamin,petit", "child,kid,little one"), t("Un enfant n’a pas à être courageux. Celui-là l’a été quand même.", "A child should not have to be brave. This one was, all the same."), { ...MEMORY, isVague: true }),
]

interface Layout {
  /** Height of the slats, and where the open side is. */
  top: number
  edge: number
  right: number
  back: number
  child: Vec
  torch: Vec
  monster: Vec
  /** Where its shadow is on the wall, and how big. */
  shadow: [number, number]
  teddy: Vec
  box: Vec
  bowl: Vec
  gamepad: Vec
  sheep: Vec
  sky: Vec
  key: Vec
}
const WIDE: Layout = { top: 3.7, edge: -5.8, right: 7.8, back: -9, child: [-2.05, 0, -3.3], torch: [-0.55, 0, -2.1], monster: [3.35, 0, -5.7], shadow: [3.9, 1.1], teddy: [4.35, 0, -0.7], box: [-4.2, 0, -5.5], bowl: [1.15, 0, 0.75], gamepad: [-2.2, 0, 0.9], sheep: [0.3, 0, -6.6], sky: [0, 0, -1.4], key: [-4.85, 0, -1.9] }
const TALL: Layout = { top: 5.6, edge: -3.3, right: 5.2, back: -9, child: [-1.5, 0, -1.6], torch: [-0.25, 0, 0.5], monster: [0.6, 0, -4.6], shadow: [1.3, 1.3], teddy: [2, 0, 0.7], box: [2.75, 0, -6.6], bowl: [1.25, 0, 3.7], gamepad: [-0.85, 0, 3.9], sheep: [-1.75, 0, -7], sky: [0.7, 0, -4.4], key: [-2.4, 0, 0.5] }

/** A soft limb from one point to another. */
function bone(from: Vec, to: Vec, start: number, end = start): THREE.BufferGeometry {
  const [a, b] = [new THREE.Vector3(...from), new THREE.Vector3(...to)]
  const length = a.distanceTo(b)
  const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize())
  const middle = a.add(b).multiplyScalar(0.5)
  return mould(new THREE.CapsuleGeometry(start, length, 10, 26, 8), (p) => {
    const u = THREE.MathUtils.clamp(p.y / length + 0.5, 0, 1)
    const width = THREE.MathUtils.lerp(1, end / start, u)
    p.set(p.x * width, p.y, p.z * width).applyQuaternion(turn).add(middle)
  })
}

/** Under the bed, where a child used to hide. Everything that was big is still big from here. */
function build(): World {
  const isTall = innerWidth < innerHeight
  const layout = isTall ? TALL : WIDE
  const { top, edge, right, back } = layout
  const front = 7
  const world = new World()
  world.bloom = 0.32
  Object.assign(world.view, { fov: isTall ? 60 : 44, wide: 1.6, tall: 0.46, near: 0.05, far: 80, sway: 1.1 })
  world.view.position.set(...((isTall ? [0, 3.7, 12] : [0.1, 2.15, 9.1]) as Vec))
  world.view.target.set(...((isTall ? [0, 2.26, -3] : [0.1, 1.62, -2]) as Vec))
  world.scene.add(new THREE.HemisphereLight(0xb9c6ff, 0x9a7048, 1.05))
  const dawn = new THREE.DirectionalLight(0xffc98a, 0.5)
  dawn.position.set(-8, 3, 3)
  world.scene.add(dawn)
  const moon = new THREE.DirectionalLight(0x8fa8ff, 0.55)
  moon.position.set(3, 5, 9)
  world.scene.add(moon)

  const wood = createWoodTexture()
  const planks = (x: number, y: number, offset = 0): THREE.Texture => {
    const copy = wood.clone()
    copy.wrapS = copy.wrapT = THREE.MirroredRepeatWrapping
    copy.repeat.set(x, y)
    copy.offset.set(offset, offset * 0.7)
    copy.needsUpdate = true
    return copy
  }
  const pine = paint(512, 128, (c) => {
    const r = createRandom(15)
    c.fillStyle = "#e6bd86"
    c.fillRect(0, 0, 512, 128)
    for (let i = 0; i < 90; i++) (c.fillStyle = `rgba(${r() < 0.55 ? "150,92,44" : "255,228,184"},${r() * 0.2})`), c.fillRect(0, r() * 128, 512, 1 + r() * 3)
    for (let i = 0; i < 3; i++) (c.fillStyle = "rgba(112,62,26,.55)"), c.beginPath(), c.ellipse(70 + i * 170 + r() * 60, 30 + r() * 70, 11, 5, 0, 0, 7), c.fill()
  })
  pine.repeat.set(2, 1)
  const cloth = grain(8, 30, 6, true)
  const fluff = grain(21, 120, 3)
  const random = createRandom(7)

  // The floor, as wide as a street

  const count = 13
  const width = (right - edge) / count
  for (let i = 0; i < count; i++) {
    const map = planks(1.6, 0.14, random())
    map.rotation = Math.PI / 2
    world.set(box(width - 0.03, 0.12, front - back, 0.02), { color: new THREE.Color(0xb07d52).multiplyScalar(0.72 + random() * 0.45), map, roughness: 0.6 }, [edge + (i + 0.5) * width, -0.06, (front + back) / 2])
  }
  const paper = paint(512, 512, (c) => {
    c.fillStyle = "#6f86a0"
    c.fillRect(0, 0, 512, 512)
    c.strokeStyle = "rgba(240,226,190,.75)"
    c.lineWidth = 5
    c.lineJoin = "round"
    for (let i = 0; i < 8; i++) {
      c.save()
      c.translate((i % 2) * 256 + (Math.floor(i / 2) % 2) * 128 + 64, Math.floor(i / 2) * 128 + 64)
      c.scale(0.8, 0.8)
      c.stroke(new Path2D(i % 3 ? "M-34 8 L34 -22 L6 24 L-4 10 Z M-4 10 L34 -22" : "M-30 6 L30 6 L18 24 L-18 24 Z M0 6 L0 -34 L24 -4 L0 -4"))
      c.restore()
    }
  })
  paper.repeat.set(4, 1.4)
  world.set(new THREE.PlaneGeometry(right - edge + 8, top + 3), { color: 0xffffff, map: paper, roughness: 0.95 }, [(right + edge) / 2 - 2, (top + 3) / 2, back])
  world.set(box(right - edge + 8, 0.78, 0.16, 0.04), { color: 0xd8cbb0, roughness: 0.6 }, [(right + edge) / 2 - 2, 0.39, back + 0.08])
  world.set(new THREE.PlaneGeometry(front - back, top + 3), { color: 0x54606e, roughness: 0.95 }, [right, (top + 3) / 2, (front + back) / 2], [0, -Math.PI / 2, 0])
  const ticking = paint(256, 256, (c) => {
    c.fillStyle = "#c9c2ae"
    c.fillRect(0, 0, 256, 256)
    for (let i = 0; i < 8; i++) (c.fillStyle = "#6f7d94"), c.fillRect(i * 32, 0, i % 2 ? 10 : 3, 256)
  })
  ticking.repeat.set(3, 1)
  world.set(new THREE.PlaneGeometry(right - edge, front - back), { color: 0x8f8f8f, map: ticking, bump: cloth, roughness: 1 }, [(right + edge) / 2, top + 0.36, (front + back) / 2], [Math.PI / 2, 0, 0])

  // The ceiling

  const slats = world.thing("slats", { at: [0, top, 0], pool: 6.5, reach: 11, anchor: [right * (isTall ? 0.5 : 0.44), -0.12, isTall ? -7 : -3.4], heart: [right * 0.3, 0, -2] })
  const steps = 7
  const bent = mould(new THREE.BoxGeometry(right - edge - 0.4, 0.13, 1.14, 40, 1, 1), (p) => (p.y -= 0.12 * (1 - (p.x / ((right - edge) / 2)) ** 2)))
  slats.many(bent, { color: 0xffffff, map: pine, roughness: 0.55 }, Array.from({ length: steps }, (_, i) => placeAt([(right + edge) / 2, 0.1, back + 0.9 + i * 2.05])))
  slats.add(box(0.24, 0.62, front - back, 0.04), { color: 0x7a4c2c, map: planks(3, 0.3), roughness: 0.5 }, [edge + 0.12, 0.1, (front + back) / 2])
  for (let i = 0; i < steps; i++) slats.add(box(0.5, 0.2, 1.28, 0.05), { color: 0x2b2a2c, roughness: 0.7, isInkless: true }, [edge + 0.4, 0.1, back + 0.9 + i * 2.05])
  slats.touch = () => playNoise({ frequency: 190, duration: 0.5, gain: 0.3, q: 4 })

  const stars = world.thing("stars", { at: [layout.sky[0], top, layout.sky[2]], pool: 2.6, reach: 5.5, anchor: [isTall ? -0.9 : -1.3, -0.62, isTall ? -0.4 : -0.6], heart: [0, -0.1, 0] })
  const point = (i: number, size: number): [number, number] => [Math.sin((i * Math.PI) / 5) * size, Math.cos((i * Math.PI) / 5) * size]
  const sticker = slab(Array.from({ length: 10 }, (_, i) => point(i, i % 2 ? 0.46 : 1)), 0.05, 0.05)
  const glowing = stars.matter({ color: 0xd8f5c0, emissive: 0xa8ff9a, glow: 1.1, roughness: 0.7 })
  // Vega, the four others, and those that were left in the packet.
  const spots: [number, number, number][] = isTall
    ? [[-0.5, -2.2, 0.36], [0.35, -1.4, 0.22], [1.05, -1.7, 0.2], [1.35, 0.1, 0.22], [0.6, 0.4, 0.2], [-1.6, -0.6, 0.16], [-1.3, 1.1, 0.24], [2, -2.4, 0.16], [0, 1.7, 0.18], [1.7, 1.6, 0.16]]
    : [[-2.2, -1.6, 0.36], [-1.1, -0.9, 0.22], [-0.1, -1.4, 0.2], [0.6, 0.35, 0.22], [-0.45, 0.8, 0.2], [2, -1.2, 0.2], [2.9, 0.3, 0.26], [-3.2, 0.4, 0.18], [1.7, 1.2, 0.17], [-2.1, 1.2, 0.2], [3.7, -1.5, 0.16]]
  const stuck = spots.map(([x, z, size], i) => {
    const mesh = stars.add(sticker, glowing, [x, -0.3, z], [0.75, 0, i * 1.3])
    mesh.scale.setScalar(size)
    return mesh
  })
  for (const mesh of stuck) world.ink(mesh, stars.id)
  const starlight = new THREE.PointLight(0xa8ffb4, 0, 8, 1.2)
  starlight.position.set(0, -1.7, -0.4)
  stars.group.add(starlight)
  stars.update = (_, time, lit) => {
    glowing.emissiveIntensity = 0.25 + lit * (0.6 + Math.sin(time * 0.8) * 0.15)
    starlight.intensity = lit * 2.6
  }
  stars.touch = () => [0, 4, 7, 12].forEach((step, i) => setTimeout(() => playTone({ frequency: 523 * 2 ** (step / 12), duration: 1.6, gain: 0.05 }), i * 140))

  // The bedroom, still there

  const day = world.thing("daylight", { at: [edge, 0, 0], pool: 4.6, reach: 13, anchor: [0.9, isTall ? 0.15 : 0.75, isTall ? 1.2 : -1.7], heart: [0.4, 0.4, -4] })
  const hem = (u: number): number => top * 0.52 + Math.sin(u * 1.9) * 0.16 + Math.sin(u * 4.3 + 1) * 0.07
  const drape = mould(new THREE.PlaneGeometry(1, 1, 150, 16), (p) => {
    const z = back + 0.1 + (p.x + 0.5) * (front - back)
    const v = 0.5 - p.y
    p.set(-0.12 + Math.sin(z * 5.2) * 0.13 * v + Math.sin(z * 2.1) * 0.1 * v, top + 0.3 - v * (top + 0.3 - hem(z)), z)
  })
  const quilt = paint(512, 256, (c) => {
    for (let x = 0; x < 8; x++) for (let y = 0; y < 4; y++) (c.fillStyle = ["#c8502f", "#e2a23a", "#3f7a8c", "#efe0bd"][(x * 3 + y * 5) % 4]), c.fillRect(x * 64, y * 64, 64, 64)
    c.strokeStyle = "rgba(255,250,230,.55)"
    c.setLineDash([9, 7])
    c.lineWidth = 3
    for (let x = 0; x < 8; x++) for (let y = 0; y < 4; y++) c.strokeRect(x * 64 + 6, y * 64 + 6, 52, 52)
  })
  quilt.repeat.set(2, 1)
  day.add(drape, { color: 0xffffff, map: quilt, bump: cloth, roughness: 1, isDoubleSided: true, emissive: 0xffffff, emissiveMap: quilt, glow: 0.12 })
  const bedroom = paint(1024, 256, (c) => {
    const glow = c.createLinearGradient(0, 0, 0, 256)
    glow.addColorStop(0, "#fff0cf")
    glow.addColorStop(1, "#ffd79a")
    c.fillStyle = glow
    c.fillRect(0, 0, 1024, 256)
    c.fillStyle = "#fff6e2"
    c.fillRect(0, 214, 1024, 42)
    // The door was left open.
    c.fillStyle = "#b9713c"
    c.fillRect(616, 0, 60, 256)
    c.fillStyle = "#fffdf4"
    c.fillRect(626, 0, 40, 256)
    c.fillStyle = "#d08a4e"
    c.fillRect(676, 0, 70, 236)
  })
  const bright = day.matter({ color: 0, emissive: 0xffffff, emissiveMap: bedroom, glow: 1.5 })
  day.add(new THREE.PlaneGeometry(front - back + 14, 4.4), Object.assign(bright, { transparent: true }), [-4.4, 2.2, (front + back) / 2 - 3], [0, Math.PI / 2, 0])
  day.add(new THREE.PlaneGeometry(4.6, front - back + 14), { color: 0xf2c48c, emissive: 0xffb866, glow: 0.55, map: planks(1, 5), roughness: 0.7, isInkless: true }, [-2.2, -0.005, (front + back) / 2 - 3], [-Math.PI / 2, 0, 0])
  // Even before anybody names it, some of it comes in.
  const ray = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uLit: { value: 0 }, uTime: { value: 0 } },
    vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `varying vec2 vUv; uniform float uLit, uTime;
void main() {
  float bars = 0.62 + 0.38 * sin(vUv.x * 41.0 + sin(vUv.x * 17.0) * 2.0 + uTime * 0.12);
  float fade = pow(1.0 - vUv.y, 2.4) * smoothstep(0.0, 0.05, vUv.x) * smoothstep(1.0, 0.8, vUv.x);
  float line = exp(-vUv.y * 60.0);
  gl_FragColor = vec4(vec3(1.0, 0.72, 0.4) * (fade * bars * (0.05 + uLit * 0.4) + line * (0.35 + uLit * 0.9)), 1.0);
}`,
  })
  const spread = new THREE.Mesh(mould(new THREE.PlaneGeometry(1, 1, 60, 1), (p) => p.set((p.y + 0.5) * 5.4, 0.012, back + (p.x + 0.5) * (front - back))), ray)
  spread.position.x = edge
  spread.frustumCulled = false
  world.scene.add(spread)
  const brass = { color: 0xe2b04a, metalness: 0.92, roughness: 0.22, emissive: 0x6a3f08, glow: 0.35 }
  const key = new THREE.Group()
  key.position.set(layout.key[0] - edge, 0.2, layout.key[2])
  key.rotation.set(-0.95, 0, 0.35)
  day.group.add(key)
  day.add(new THREE.TorusGeometry(0.24, 0.062, 14, 40), brass, [-0.62, 0, 0], [0, 0, 0], key)
  day.add(rod(0.05, 0.05, 1.1, 16), brass, [0.15, 0, 0], [0, 0, Math.PI / 2], key)
  for (const [x, height] of [[0.4, 0.24], [0.56, 0.18], [0.66, 0.26]]) day.add(box(0.09, height, 0.07, 0.015), brass, [x, -height / 2, 0], [0, 0, 0], key)
  for (const x of [-0.34, -0.26]) day.add(new THREE.TorusGeometry(0.055, 0.022, 10, 24), brass, [x, 0, 0], [0, Math.PI / 2, 0], key)
  day.update = (_, time, lit) => {
    ray.uniforms.uLit.value = lit
    ray.uniforms.uTime.value = time
    dawn.intensity = 0.4 + lit * 1.9
  }

  // The torch

  const torch = world.thing("torch", { at: layout.torch, pool: 4.4, reach: 3.6, anchor: [0.1, -0.22, 0.5], heart: [1.1, 0.3, 0] })
  const aim = new THREE.Vector3(layout.monster[0] - layout.torch[0], 0, layout.monster[2] - layout.torch[2])
  torch.group.rotation.y = Math.atan2(-aim.z, aim.x) - (isTall ? 0.1 : 0)
  const lying = new THREE.Group()
  lying.position.set(0, 0.27, 0)
  lying.rotation.z = 0.05
  torch.group.add(lying)
  const enamel = { color: 0xc93a28, roughness: 0.3 }
  const chrome = { color: 0xd5d9dd, metalness: 0.95, roughness: 0.18 }
  const across: Vec = [0, 0, -Math.PI / 2]
  torch.add(turned([[0, -0.82], [0.15, -0.8], [0.17, -0.74], [0.17, 0.34], [0.2, 0.42], [0.29, 0.6], [0.29, 0.82], [0.25, 0.82], [0.24, 0.7], [0, 0.6]], 48), enamel, [0, 0, 0], across, lying)
  for (const y of [-0.66, -0.56, -0.46]) torch.add(new THREE.TorusGeometry(0.172, 0.016, 8, 40), chrome, [y, 0, 0], [0, Math.PI / 2, 0], lying)
  torch.add(new THREE.TorusGeometry(0.29, 0.03, 12, 50), chrome, [0.8, 0, 0], [0, Math.PI / 2, 0], lying)
  torch.add(box(0.3, 0.05, 0.12, 0.02), { color: 0x1c1c20, roughness: 0.5 }, [-0.08, 0.175, 0], [0, 0, 0], lying)
  torch.add(box(0.1, 0.05, 0.08, 0.02), { color: 0xf0e2bd, roughness: 0.4 }, [-0.02, 0.21, 0], [0, 0, 0], lying)
  const lens = torch.matter({ color: 0x3a2c12, emissive: 0xffe2a0, glow: 0 })
  torch.add(new THREE.CircleGeometry(0.26, 40), lens, [0.79, 0, 0], [0, Math.PI / 2, 0], lying)
  // The spare ones, just in case.
  for (const [x, z, turn] of [[-0.85, 0.75, 0.5], [-0.45, 0.95, 0.15]]) {
    const cell = new THREE.Group()
    cell.position.set(x, 0.12, z)
    cell.rotation.y = turn
    torch.group.add(cell)
    torch.add(rod(0.115, 0.115, 0.36, 24), { color: 0x1f2a3a, roughness: 0.4 }, [0.09, 0, 0], across, cell)
    torch.add(rod(0.116, 0.116, 0.16, 24), { color: 0xd8a13c, metalness: 0.7, roughness: 0.3 }, [-0.17, 0, 0], across, cell)
    torch.add(rod(0.035, 0.035, 0.05, 14), chrome, [0.295, 0, 0], across, cell)
  }
  const lamp = new THREE.SpotLight(0xffdc9c, 0, 16, 0.42, 0.55, 0.9)
  lamp.position.set(0.85, 0.02, 0)
  lamp.target.position.set(6, 0.55, 0)
  lamp.castShadow = true
  lamp.shadow.mapSize.set(2048, 2048)
  lamp.shadow.camera.near = 0.2
  lamp.shadow.bias = -0.002
  lamp.shadow.radius = 5
  lying.add(lamp, lamp.target)
  const beamMatter = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uLit: { value: 0 } },
    vertexShader: "varying vec3 vP; varying vec3 vN; varying vec3 vV; void main() { vP = position; vec4 v = modelViewMatrix * vec4(position, 1.0); vV = v.xyz; vN = normalMatrix * normal; gl_Position = projectionMatrix * v; }",
    fragmentShader: "varying vec3 vP; varying vec3 vN; varying vec3 vV; uniform float uLit; void main() { float soft = pow(abs(dot(normalize(vN), normalize(vV))), 1.8); gl_FragColor = vec4(vec3(1.0, 0.8, 0.48) * soft * uLit * 0.5 * pow(max(0.0, 1.0 - vP.x / 6.6), 1.5), 1.0); }",
  })
  const cone = new THREE.Mesh(mould(new THREE.CylinderGeometry(2.3, 0.25, 6.6, 48, 1, true), (p) => p.set(p.y + 3.3, p.x * (p.x < 0 ? 0.3 : 1), p.z)), beamMatter)
  cone.position.set(0.82, 0, 0)
  lying.add(cone)
  let warm = 0
  torch.update = (dt, time, lit) => {
    warm = lit < 0.3 ? 0 : warm + dt
    // It hesitates before it stays on.
    const steady = warm < 0.12 || (warm > 0.3 && warm < 0.42) || (warm > 0.55 && warm < 0.62) ? 0.1 : 1
    const power = (lit < 0.3 ? 0 : steady) * (0.96 + Math.sin(time * 13) * 0.02)
    lens.emissiveIntensity = power * 4
    lamp.intensity = power * 11
    beamMatter.uniforms.uLit.value = power
  }
  torch.touch = () => {
    warm = 0
    playNoise({ frequency: 2100, duration: 0.05, gain: 0.5, q: 2 })
  }

  // Whoever is hiding

  const child = world.thing("child", { at: layout.child, turn: 1.12, pool: 2.6, reach: 2.7, anchor: [0, 2.4, 0.1], heart: [0, 0.9, 0.2] })
  const nightwear = paint(256, 256, (c) => {
    c.fillStyle = "#3c5378"
    c.fillRect(0, 0, 256, 256)
    c.fillStyle = "#cdd8ef"
    for (let i = 0; i < 16; i++) c.beginPath(), c.arc((i % 4) * 64 + (Math.floor(i / 4) % 2) * 32 + 10, Math.floor(i / 4) * 64 + 20, 5, 0, 7), c.fill()
  })
  nightwear.repeat.set(3, 2)
  const pyjama = { color: 0xffffff, map: nightwear, bump: cloth, roughness: 1 }
  const shade = { color: 0x2a3144, roughness: 1 }
  const torso = new THREE.Group()
  child.group.add(torso)
  child.add(mould(ball(0.5, 40), (p) => {
    const u = p.y / 0.5
    p.set(p.x * (1.02 - u * 0.12), p.y * 1.32 + 0.66, p.z * 0.78 + u * u * 0.1 + u * 0.12)
  }), pyjama, [0, 0, -0.1], [0, 0, 0], torso)
  for (const side of [-1, 1]) {
    child.add(bone([side * 0.26, 0.24, 0], [side * 0.34, 1.02, 0.62], 0.2, 0.15), pyjama)
    child.add(bone([side * 0.34, 1.02, 0.62], [side * 0.27, 0.16, 0.84], 0.15, 0.11), pyjama)
    child.add(bone([side * 0.27, 0.09, 0.86], [side * 0.28, 0.08, 1.14], 0.1, 0.085), shade)
    child.add(bone([side * 0.44, 1.1, -0.02], [side * 0.52, 0.76, 0.42], 0.14, 0.11), pyjama, [0, 0, 0], [0, 0, 0], torso)
    child.add(bone([side * 0.52, 0.76, 0.42], [side * 0.12, 0.72, 0.92], 0.11, 0.08), pyjama, [0, 0, 0], [0, 0, 0], torso)
    child.add(ball(0.095, 18), shade, [side * 0.06, 0.71, 0.96], [0, 0, 0], torso)
  }
  const headOf = new THREE.Group()
  headOf.position.set(0, 1.36, 0.16)
  child.group.add(headOf)
  child.add(mould(ball(0.36, 36), (p) => p.set(p.x * 0.94, p.y * 1.04 + 0.28, p.z)), { color: 0x1c1a22, roughness: 0.95 }, [0, 0, 0], [0, 0, 0], headOf)
  child.add(mould(ball(0.39, 40), (p) => {
    const lock = Math.sin(Math.atan2(p.x, p.z) * 9) * 0.02 + Math.sin(p.x * 23) * 0.012
    p.set(p.x * (1 + lock), Math.max(p.y, -0.1 - p.z * 0.35) + 0.33 + lock, p.z - 0.03)
  }), { color: 0x1c1a22, bump: fluff, roughness: 0.95 }, [0, 0, 0], [0, 0, 0], headOf)
  for (const [x, turn] of [[0.02, 0.25], [-0.07, -0.35]]) child.add(bone([x, 0.68, -0.02], [x + turn * 0.4, 0.84, -0.06], 0.035, 0.008), { color: 0x1c1a22, roughness: 0.95 }, [0, 0, 0], [0, 0, 0], headOf)
  let calm = 0
  child.update = (dt, time, lit) => {
    calm += ((lit > 0.6 ? 1 : 0) - calm) * (1 - Math.exp(-dt * 0.5))
    const breath = Math.sin(time * 1.25)
    torso.scale.set(1, 1 + breath * 0.012, 1)
    // The chin comes off the knees, towards the light.
    headOf.rotation.set(0.42 - calm * 0.5, -calm * 0.75, 0)
    headOf.position.y = 1.36 + breath * 0.012
  }

  // What everybody was afraid of

  const monster = world.thing("monster", { at: layout.monster, pool: 4, reach: 6, anchor: [0.1, isTall ? 2 : 2.75, 0.2], heart: [0, 0.6, 0] })
  const [shadowX, shadowSize] = layout.shadow
  const dark = monster.matter({ color: 0x05060a, roughness: 1 })
  Object.assign(dark, { transparent: true, depthWrite: false })
  const cast = new THREE.Group()
  monster.group.add(cast)
  const shape = (points: [number, number][]) => new THREE.ShapeGeometry(new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y))), 1)
  const shaggy = Array.from({ length: 74 }, (_, i): [number, number] => {
    const angle = (i / 74) * Math.PI * 2
    const spike = i % 2 ? 1 : 1.13 + Math.sin(i * 2.3) * 0.05
    return [Math.cos(angle) * 1.02 * spike, Math.max(0, 0.98 + Math.sin(angle) * 0.98 * spike)]
  })
  const horn = (side: number): [number, number][] => [[side * 0.2, 1.6], [side * 0.42, 2.25], [side * 0.86, 2.82], [side * 0.88, 2.2], [side * 0.74, 1.5]]
  const claw = (side: number): [number, number][] => {
    const hand: [number, number][] = [[1.2, 0], [1.3, 0.75], [1.05, 1.05], [0.92, 1.4], [1.24, 1.16], [1.36, 1.2], [1.3, 1.95], [1.5, 1.32], [1.62, 1.33], [1.74, 2.08], [1.79, 1.32], [1.9, 1.28], [2.16, 1.92], [2.05, 1.18], [2.1, 1.05], [2.46, 1.45], [2.2, 0.72], [1.98, 0.45], [1.86, 0]]
    return hand.map(([x, y]) => [x * side, y])
  }
  const parts = [shaggy, horn(-1), horn(1), claw(-1), claw(1)].map((points) => monster.add(shape(points), dark, [0, 0, 0], [0, 0, 0], cast))
  parts.forEach((mesh, i) => {
    mesh.renderOrder = 1 + i * 0.01
    world.ink(mesh, monster.id)
  })
  // Two gloves and a slipper.
  const lost = new THREE.Group()
  lost.rotation.y = isTall ? -0.15 : -0.3
  monster.group.add(lost)
  const plush = { color: 0xf0a9a4, bump: fluff, bumpScale: 2, roughness: 1 }
  monster.add(mould(ball(0.62, 44), (p) => p.set(p.x * 0.95, Math.max(-0.38, p.y * 0.86) + 0.4, p.z * 1.6 - 0.35)), plush, [0, 0, 0], [0, 0, 0], lost)
  monster.add(mould(new THREE.TorusGeometry(0.4, 0.13, 16, 44), (p) => p.set(p.x, p.y * 1.25, p.z)), { color: 0xfff0e2, bump: fluff, bumpScale: 2, roughness: 1 }, [0, 0.72, -0.92], [-Math.PI / 2 + 0.25, 0, 0], lost)
  for (const side of [-1, 1]) {
    monster.add(mould(ball(0.2, 26), (p) => p.set(p.x * 0.85 + side * (p.y + 0.2) * 0.32, p.y * 2.7 + 0.42, p.z * 0.4)), plush, [side * 0.24, 0.92, 0.0], [-0.12, 0, 0], lost)
    monster.add(mould(ball(0.12, 20), (p) => p.set(p.x * 0.8 + side * (p.y + 0.1) * 0.34, p.y * 3.2 + 0.4, p.z * 0.3)), { color: 0xfff0e2, roughness: 1 }, [side * 0.26, 0.96, 0.07], [-0.12, 0, 0], lost)
    // Asleep.
    monster.add(tube([[side * 0.13, 0.62, 0.565], [side * 0.2, 0.585, 0.56], [side * 0.29, 0.62, 0.52]], 0.014, 6), { color: 0x4a2a28 }, [0, 0, 0], [0, 0, 0], lost)
    for (const lift of [-0.05, 0.03]) monster.add(tube([[side * 0.12, 0.44, 0.6], [side * 0.42, 0.44 + lift * 1.5, 0.6]], 0.006, 4), { color: 0xfff0e2 }, [0, 0, 0], [0, 0, 0], lost)
  }
  monster.add(mould(ball(0.06, 18), (p) => p.set(p.x * 1.2, p.y * 0.8, p.z)), { color: 0xb8544c, roughness: 0.5 }, [0, 0.47, 0.64], [0, 0, 0], lost)
  const stripes = paint(64, 256, (c) => {
    for (let i = 0; i < 16; i++) (c.fillStyle = i % 4 === 3 ? "#f3d27a" : i % 2 ? "#3f7a8c" : "#356a7b"), c.fillRect(0, i * 16, 64, 16)
  })
  const wool = { color: 0xffffff, map: stripes, bump: cloth, bumpScale: 1.2, roughness: 1 }
  for (const side of [-1, 1]) {
    const glove = new THREE.Group()
    glove.position.set(side * 1.15, 0.05, -0.05)
    glove.rotation.set(-0.22, side * -0.25, side * -0.14)
    lost.add(glove)
    monster.add(mould(ball(0.28, 28), (p) => p.set(p.x, p.y * 1.15 + 0.55, p.z * 0.5)), wool, [0, 0, 0], [0, 0, 0], glove)
    monster.add(turned([[0.2, 0], [0.23, 0.02], [0.23, 0.3], [0.19, 0.34]], 28), { color: 0xf3d27a, bump: cloth, roughness: 1, isDoubleSided: true }, [0, 0, 0], [0, 0, 0], glove).scale.z = 0.6
    for (const [x, lean, length] of [[-0.19, -0.2, 0.36], [-0.07, -0.06, 0.45], [0.06, 0.06, 0.44], [0.18, 0.2, 0.34]]) monster.add(bone([x, 0.74, 0], [x + lean * 0.8, 0.74 + length, 0.03], 0.075, 0.066), wool, [0, 0, 0], [0, 0, 0], glove)
    monster.add(bone([-side * 0.2, 0.5, 0.02], [-side * 0.42, 0.78, 0.06], 0.085, 0.07), wool, [0, 0, 0], [0, 0, 0], glove)
  }
  const [onWall, behind] = [new THREE.Vector3(shadowX - layout.monster[0], 0, back - layout.monster[2] + 0.12), new THREE.Vector3(0.1, 0.02, -0.75)]
  monster.update = (_, time, lit) => {
    // The closer the light, the smaller it is.
    const near = THREE.MathUtils.smoothstep(lit, 0.05, 0.85)
    cast.position.lerpVectors(onWall, behind, near)
    const size = THREE.MathUtils.lerp(shadowSize, 0.52, near)
    cast.scale.set(size, size * (1 + Math.sin(time * 0.9) * 0.018 * (1 - near)), 1)
    dark.opacity = 1 - near * 0.7
    lost.visible = lit > 0.02
    lost.scale.setScalar(0.7 + near * 0.3)
  }
  monster.touch = () => playTone({ frequency: 290, duration: 0.6, gain: 0.08, type: "triangle" })

  // Those who stayed

  const teddy = world.thing("teddy", { at: layout.teddy, turn: isTall ? -0.35 : -0.5, pool: 2.7, reach: 2.6, anchor: [0, -0.24, 1], heart: [0, 0.9, 0.3] })
  if (isTall) teddy.group.scale.setScalar(0.82)
  const fur = { color: 0xc98a4a, bump: fluff, bumpScale: 2.4, roughness: 1 }
  const pale = { color: 0xecc58e, bump: fluff, bumpScale: 1.6, roughness: 1 }
  const button = { color: 0x1a1210, roughness: 0.15 }
  teddy.add(mould(ball(0.6, 44), (p) => p.set(p.x * (1 - p.y * 0.22), p.y * 1.08 + 0.62, p.z * 0.88)), fur)
  teddy.add(mould(ball(0.4, 34), (p) => p.set(p.x, p.y * 1.15 + 0.6, p.z * 0.5 + 0.4)), pale)
  for (const side of [-1, 1]) {
    teddy.add(bone([side * 0.34, 0.26, 0.2], [side * 0.56, 0.25, 0.92], 0.25, 0.22), fur)
    teddy.add(mould(ball(0.19, 26), (p) => p.set(p.x, p.y * 1.1, p.z * 0.35)), pale, [side * 0.61, 0.27, 1.1], [0, side * 0.3, 0])
  }
  const noddle = new THREE.Group()
  noddle.position.set(0, 1.24, 0.05)
  teddy.group.add(noddle)
  teddy.add(mould(ball(0.5, 44), (p) => p.set(p.x * 1.05, p.y * 0.95 + 0.38, p.z * 0.95)), fur, [0, 0, 0], [0, 0, 0], noddle)
  for (const side of [-1, 1]) {
    teddy.add(mould(ball(0.2, 26), (p) => p.set(p.x, p.y, p.z * 0.5)), fur, [side * 0.42, 0.78, 0], [0, side * 0.2, 0], noddle)
    teddy.add(mould(ball(0.13, 22), (p) => p.set(p.x, p.y, p.z * 0.35)), pale, [side * 0.42, 0.77, 0.085], [0, side * 0.2, 0], noddle)
    teddy.add(rod(0.062, 0.062, 0.03, 26), button, [side * 0.19, 0.5, 0.46], [Math.PI / 2 - 0.1, 0, side * -0.25], noddle)
    teddy.add(ball(0.013, 8), { color: 0xffffff, emissive: 0xffffff, glow: 0.8, isInkless: true }, [side * 0.19 - 0.02, 0.525, 0.482], [0, 0, 0], noddle)
  }
  teddy.add(mould(ball(0.21, 32), (p) => p.set(p.x * 1.1, p.y * 0.82, p.z * 0.9)), pale, [0, 0.29, 0.41], [0, 0, 0], noddle)
  teddy.add(mould(ball(0.07, 20), (p) => p.set(p.x * 1.3, p.y * 0.8, p.z * 0.7)), button, [0, 0.38, 0.59], [0, 0, 0], noddle)
  teddy.add(tube([[-0.09, 0.22, 0.575], [0, 0.18, 0.6], [0.09, 0.22, 0.575]], 0.012, 6), button, [0, 0, 0], [0, 0, 0], noddle)
  // Somebody has already mended it once.
  teddy.add(mould(new THREE.PlaneGeometry(0.24, 0.22, 6, 6), (p) => (p.z -= (p.x * p.x + p.y * p.y) * 0.9)), { color: 0x3f7a8c, bump: cloth, roughness: 1, isDoubleSided: true }, [-0.24, 0.72, 0.6], [-0.05, -0.35, 0.2])
  const arms = [-1, 1].map((side) => {
    const arm = new THREE.Group()
    arm.position.set(side * 0.48, 1.02, 0.1)
    teddy.group.add(arm)
    teddy.add(bone([0, 0, 0], [side * 0.1, -0.55, 0.3], 0.18, 0.16), fur, [0, 0, 0], [0, 0, 0], arm)
    return arm
  })
  let secret = 0
  teddy.update = (dt, time, lit) => {
    secret += ((lit > 0.8 ? 1 : 0) - secret) * (1 - Math.exp(-dt * 1.6))
    // A paw over its mouth.
    arms[1].rotation.set(-1.55 * secret, 0, -1 * secret)
    arms[1].position.set(0.48, 1.02 + secret * 0.08, 0.1 + secret * 0.28)
    noddle.rotation.set(0.04 + secret * 0.06, Math.sin(time * 0.5) * 0.07, 0.12 * secret)
  }

  const treasure = world.thing("box", { at: layout.box, turn: isTall ? 0.25 : 0.32, pool: 2.7, reach: 2.6, anchor: [0, 0.4, 0.95], heart: [0, 0.8, 0] })
  const card = grain(5, 26, 2)
  const cardboard = { color: 0xb98a56, bump: card, roughness: 0.9 }
  const [long, high, deep] = [2, 0.84, 1.2]
  treasure.add(box(long, 0.05, deep, 0.01), cardboard, [0, 0.03, 0])
  for (const side of [-1, 1]) {
    treasure.add(box(long, high, 0.05, 0.01), cardboard, [0, high / 2, side * (deep / 2 - 0.025)])
    treasure.add(box(0.05, high, deep, 0.01), cardboard, [side * (long / 2 - 0.025), high / 2, 0])
  }
  const sticky = paint(256, 160, (c) => {
    c.fillStyle = "#fff8e6"
    c.fillRect(0, 0, 256, 160)
    c.strokeStyle = "#c8502f"
    c.lineWidth = 7
    c.lineJoin = "round"
    c.stroke(new Path2D("M128 26 L143 66 L186 68 L152 94 L164 136 L128 111 L92 136 L104 94 L70 68 L113 66 Z"))
  })
  treasure.add(new THREE.PlaneGeometry(0.62, 0.39), { color: 0xffffff, map: sticky, roughness: 0.9 }, [0.45, 0.42, deep / 2 + 0.003], [0, 0, -0.06])
  const lid = new THREE.Group()
  lid.position.set(0, high, -deep / 2)
  treasure.group.add(lid)
  const red = { color: 0xa8452f, bump: card, roughness: 0.85 }
  treasure.add(box(long + 0.1, 0.05, deep + 0.1, 0.012), red, [0, 0.03, deep / 2], [0, 0, 0], lid)
  for (const z of [-0.03, deep + 0.03]) treasure.add(box(long + 0.1, 0.24, 0.04, 0.01), red, [0, -0.08, z], [0, 0, 0], lid)
  for (const side of [-1, 1]) treasure.add(box(0.04, 0.24, deep + 0.1, 0.01), red, [side * (long / 2 + 0.03), -0.08, deep / 2], [0, 0, 0], lid)
  const inside = treasure.matter({ color: 0x3a2412, emissive: 0xffb45a, glow: 0 })
  treasure.add(new THREE.PlaneGeometry(long - 0.1, deep - 0.1), inside, [0, 0.5, 0], [-Math.PI / 2, 0, 0])
  const kept = new THREE.Group()
  treasure.group.add(kept)
  treasure.add(slab([[-0.42, 0], [0.42, 0.18], [-0.3, 0.3], [-0.24, 0.16]], 0.012, 0), { color: 0xfff6e0, roughness: 0.9, isDoubleSided: true }, [-0.4, 0.62, 0.1], [0, 0.3, 0.25], kept)
  treasure.add(ball(0.17, 30), { color: 0x4fa3c8, roughness: 0.04, metalness: 0.2, emissive: 0x1b5a7a, glow: 0.5 }, [0.22, 0.72, 0.3], [0, 0, 0], kept)
  treasure.add(ball(0.12, 26), { color: 0xe8a13c, roughness: 0.04, metalness: 0.2, emissive: 0x7a4a10, glow: 0.5 }, [0.52, 0.66, 0.35], [0, 0, 0], kept)
  treasure.add(mould(new THREE.PlaneGeometry(0.2, 0.9, 6, 20), (p) => p.set(p.x * Math.sin(Math.PI * Math.min(1, p.y / 0.9 + 0.55)) + p.y * p.y * 0.3, p.y, p.x * p.x * 2)), { color: 0x8fd0b0, roughness: 0.7, isDoubleSided: true }, [0.72, 0.9, -0.1], [-0.2, 0.2, -0.45], kept)
  const inward = new THREE.PointLight(0xffb45a, 0, 5, 1.5)
  inward.position.set(0, 1.1, 0.3)
  treasure.group.add(inward)
  let ajar = 0
  treasure.update = (dt, time, lit) => {
    ajar += ((lit > 0.7 ? 1 : 0) - ajar) * (1 - Math.exp(-dt * 1.3))
    lid.rotation.x = -0.1 - ajar * 1.05 + Math.sin(time * 1.1) * 0.012
    inside.emissiveIntensity = ajar * 1.4
    inward.intensity = ajar * 4
    kept.visible = ajar > 0.05
    kept.position.y = (ajar - 1) * 0.3
  }
  treasure.touch = () => playNoise({ frequency: 520, duration: 0.3, gain: 0.3, q: 0.8 })

  const bowl = world.thing("bowl", { at: layout.bowl, pool: 2.1, reach: 1.7, anchor: [0, -0.2, 0.72], heart: [0, 0.35, 0.2] })
  const glaze = paint(512, 256, (c) => {
    const r = createRandom(11)
    c.fillStyle = "#5f93a8"
    c.fillRect(0, 0, 512, 256)
    c.fillStyle = "#e8efe6"
    c.fillRect(0, 128, 512, 26)
    for (let i = 0; i < 1500; i++) (c.fillStyle = `rgba(${r() < 0.6 ? "235,245,240" : "24,52,70"},${r() * 0.2})`), c.fillRect(r() * 512, r() * 256, 2 + r() * 3, 2)
  })
  const profile: [number, number][] = [[0.26, 0], [0.28, 0.05], [0.24, 0.07], [0.46, 0.2], [0.66, 0.44], [0.73, 0.7], [0.7, 0.72], [0.62, 0.46], [0.42, 0.24], [0, 0.13]]
  const cuts = [0, 0.95, 2.05, 3.3, 4.7, Math.PI * 2]
  const gold = bowl.matter({ color: 0xffc64a, metalness: 0.95, roughness: 0.22, emissive: 0xff9a1e, glow: 0 })
  const shards = cuts.slice(1).map((to, i) => {
    const from = cuts[i]
    const shard = new THREE.Group()
    bowl.group.add(shard)
    bowl.add(new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), 14, from + 0.012, to - from - 0.024), { color: 0xffffff, map: glaze, roughness: 0.22, isDoubleSided: true }, [0, 0, 0], [0, 0, 0], shard)
    const middle = (from + to) / 2
    return { shard, way: new THREE.Vector3(Math.sin(middle), 0, Math.cos(middle)), spin: (i % 2 ? 1 : -1) * 0.16 }
  })
  const onBowl = (angle: number, u: number): Vec => {
    const place = u * 3
    const i = Math.min(2, Math.floor(place))
    const [[ax, ay], [bx, by]] = [profile[i + 2], profile[i + 3]]
    const k = place - i
    const radius = ax + (bx - ax) * k + 0.006
    return [Math.sin(angle) * radius, ay + (by - ay) * k, Math.cos(angle) * radius]
  }
  for (const angle of cuts.slice(0, -1)) bowl.add(tube(Array.from({ length: 11 }, (_, i) => onBowl(angle, i / 10)), 0.017, 7, 40), gold)
  for (const [from, to, u, v] of [[-0.02, 0.5, 0.45, 0.62], [0.5, 0.95, 0.62, 0.4], [5.35, 6.28, 0.75, 0.45], [4.7, 5.35, 0.5, 0.75], [5.35, 5.7, 0.75, 1]] as const) bowl.add(tube(Array.from({ length: 7 }, (_, i) => onBowl(from + ((to - from) * i) / 6, u + ((v - u) * i) / 6 + (i % 2) * 0.03)), 0.013, 6, 30), gold)
  let mended = 0
  bowl.update = (dt, time, lit) => {
    mended = lit > 0.5 ? Math.min(1, mended + dt / 1.8) : 0
    const eased = mended * mended * (3 - 2 * mended)
    for (const { shard, way, spin } of shards) {
      shard.position.copy(way).multiplyScalar(0.07 * (1 - eased))
      shard.rotation.z = spin * 0.35 * (1 - eased)
    }
    gold.emissiveIntensity = eased * (0.35 + Math.max(0, Math.sin(time * 0.9)) * 0.25)
  }
  bowl.touch = () => playTone({ frequency: 880, duration: 2.6, gain: 0.09 })

  const gamepad = world.thing("gamepad", { at: layout.gamepad, turn: isTall ? 0.12 : 0.28, pool: 2.3, reach: 1.9, anchor: [isTall ? -0.6 : 0, -0.2, 0.72], heart: [0, 0.45, 0.2] })
  const leaning = new THREE.Group()
  leaning.position.set(0, 0.42, 0.1)
  leaning.rotation.x = -0.62
  gamepad.group.add(leaning)
  const half: [number, number][] = [[0, 0.4], [0.35, 0.42], [0.72, 0.43], [0.98, 0.3], [1.1, 0], [1.13, -0.32], [0.98, -0.52], [0.78, -0.42], [0.56, -0.14], [0.3, -0.08], [0, -0.08]]
  const curve = new THREE.CatmullRomCurve3([...half, ...half.slice(1, -1).reverse().map(([x, y]): [number, number] => [-x, y])].map(([x, y]) => new THREE.Vector3(x, y, 0)), true)
  const outline = curve.getPoints(120).map(({ x, y }): [number, number] => [x, y])
  gamepad.add(slab(outline, 0.17, 0.05), { color: 0xd8d3c8, roughness: 0.5 }, [0, 0, -0.1], [0, 0, 0], leaning)
  const ebony = { color: 0x33343c, roughness: 0.5 }
  for (const [across2, up] of [[0.36, 0.12], [0.12, 0.36]]) gamepad.add(box(across2, up, 0.09, 0.025), ebony, [-0.66, 0.14, 0.15], [0, 0, 0], leaning)
  const pads = [[0, 0.14, 0xe8b63a], [0.14, 0, 0xc93a28], [0, -0.14, 0x3f8f5a], [-0.14, 0, 0x3f6fa8]].map(([x, y, color]) => {
    const look = gamepad.matter({ color, roughness: 0.3, emissive: color, glow: 0.15 })
    const mesh = gamepad.add(rod(0.075, 0.08, 0.09, 26), look, [0.66 + x, 0.14 + y, 0.15], [Math.PI / 2, 0, 0], leaning)
    return { look, mesh }
  })
  for (const side of [-1, 1]) gamepad.add(turned([[0, 0], [0.07, 0], [0.08, 0.06], [0.13, 0.09], [0.125, 0.12], [0.1, 0.13], [0, 0.11]], 30), ebony, [side * 0.27, 0.07, 0.11], [Math.PI / 2, 0, 0], leaning)
  for (const x of [-0.09, 0.09]) gamepad.add(box(0.12, 0.045, 0.05, 0.02), ebony, [x, 0.27, 0.13], [0, 0, -0.35], leaning)
  gamepad.add(tube([[0, 0.42, 0], [0.05, 0.66, -0.1], [0.5, 0.2, -0.75], [1.3, -0.3, -0.5], [1.25, -0.5, -1.3], [2, -0.55, -1.75]], 0.035, 9, 90), ebony, [0, 0, 0], [0.62, 0, 0], leaning)
  const cartridge = paint(256, 200, (c) => {
    c.fillStyle = "#23304a"
    c.fillRect(0, 0, 256, 200)
    c.fillStyle = "#ffd98a"
    c.font = "700 110px 'Space Grotesk Variable', sans-serif"
    c.textAlign = "center"
    c.fillText("42", 128, 138)
  })
  const cart = new THREE.Group()
  cart.position.set(isTall ? 0.05 : -1.05, 0.12, isTall ? 0.95 : 0.72)
  cart.rotation.set(-1.1, 0, 0.35)
  gamepad.group.add(cart)
  gamepad.add(slab([[-0.33, -0.3], [0.33, -0.3], [0.33, 0.25], [0.26, 0.31], [-0.26, 0.31], [-0.33, 0.25]], 0.09, 0.012), { color: 0x8d8f96, roughness: 0.6 }, [0, 0.12, 0], [0, 0, 0], cart)
  gamepad.add(new THREE.PlaneGeometry(0.48, 0.36), { color: 0xffffff, map: cartridge, roughness: 0.6 }, [0, 0.14, 0.106], [0, 0, 0], cart)
  let tune = 9
  gamepad.touch = () => {
    tune = 0
    ;[0, 4, 7, 12].forEach((step, i) => setTimeout(() => playTone({ frequency: 392 * 2 ** (step / 12), duration: 0.16, gain: 0.05, type: "square" }), 250 + i * 130))
  }
  gamepad.update = (dt) => {
    tune += dt
    pads.forEach(({ look, mesh }, i) => {
      const press = Math.max(0, 1 - Math.abs(tune - 0.3 - i * 0.13) * 9)
      look.emissiveIntensity = 0.15 + press * 2.2
      mesh.position.z = 0.15 - press * 0.035
    })
  }

  const herd = world.thing("sheep", { at: layout.sheep, pool: 3, reach: 4.2, anchor: isTall ? [-1.5, -0.55, 0.3] : [-0.2, 1.75, 0.3], heart: [0, 0.4, 0] })
  if (isTall) herd.group.scale.setScalar(0.85)
  const strand = new THREE.TorusGeometry(0.13, 0.007, 3, 9, 4.4)
  const wisps = createRandom(33)
  const flock = ([[-1.75, 0.5, 0.42, 0.4], [-0.55, 1.15, 0.52, -0.5], [0.75, 0.75, 0.46, 0.7], [1.85, 1.3, 0.36, -0.2], [0.1, -0.35, 0.36, 2.6], [-1.2, -0.7, 0.32, 0.2]] as [number, number, number, number][]).map(([x, z, size, turn], i) => {
    const one = new THREE.Group()
    one.position.set(x, 0, z)
    one.rotation.y = turn
    one.scale.setScalar(size * 1.75)
    herd.group.add(one)
    const [a, b] = [wisps() * 9, wisps() * 9]
    const body = herd.add(mould(new THREE.IcosahedronGeometry(0.5, 12), (p) => {
      const curl = 1 + Math.abs(Math.sin(p.x * 9 + a) * Math.sin(p.y * 9 + b) * Math.sin(p.z * 9 + a)) * 0.34
      p.multiplyScalar(curl).multiply(new THREE.Vector3(1.25, 0.86, 0.95))
    }), { color: 0xcfc8bc, bump: fluff, bumpScale: 3, roughness: 1 }, [0, 0.66, 0], [0, 0, 0], one)
    const hair = herd.many(strand, { color: 0xd8d2c6, roughness: 1, isInkless: true }, Array.from({ length: 110 }, () => {
      const [u, v] = [wisps() * Math.PI * 2, Math.acos(wisps() * 2 - 1)]
      return placeAt([Math.sin(v) * Math.cos(u) * 0.64, 0.66 + Math.cos(v) * 0.45, Math.sin(v) * Math.sin(u) * 0.5], [wisps() * 6, wisps() * 6, wisps() * 6], 0.6 + wisps() * 0.8)
    }))
    one.add(hair)
    const ink = { color: 0x35322f, roughness: 0.95 }
    const face = new THREE.Group()
    face.position.set(0.68, 0.72, 0)
    one.add(face)
    herd.add(mould(ball(0.17, 22), (p) => p.set(p.x * 1.35 + 0.06, p.y - p.x * 0.35, p.z * 0.85)), ink, [0, 0, 0], [0, 0, 0], face)
    for (const side of [-1, 1]) {
      herd.add(mould(ball(0.09, 14), (p) => p.set(p.x * 0.6, p.y * 0.5 - Math.abs(p.z) * 0.3, p.z * 1.6)), ink, [-0.05, 0.08, side * 0.2], [0, 0, 0], face)
      for (const x of [-0.28, 0.3]) herd.add(bone([x, 0.4, side * 0.2], [x * 1.1, 0.04, side * 0.23], 0.05, 0.045), ink, [0, 0, 0], [0, 0, 0], one)
    }
    return { one, body, face, start: i * 0.14 }
  })
  let hop = 9
  herd.touch = () => (hop = 0)
  herd.update = (dt, time) => {
    hop += dt
    for (const [i, { one, face, start }] of flock.entries()) {
      const jump = Math.max(0, Math.sin(Math.min(1, Math.max(0, (hop - start) / 0.6)) * Math.PI))
      one.position.y = jump * 0.45
      // A draught under the door goes through them.
      one.rotation.z = Math.sin(time * 0.8 + i * 1.7) * 0.03
      face.rotation.z = Math.sin(time * 0.45 + i * 2.3) * 0.22 - 0.1
    }
  }

  // Dust in the light

  const motes = createRandom(4)
  const specks = Float32Array.from({ length: 420 * 3 }, (_, i) => (i % 3 === 0 ? edge + motes() * (right - edge) : i % 3 === 1 ? motes() * top : back + motes() * 13))
  const cloud = new THREE.BufferGeometry()
  cloud.setAttribute("position", new THREE.BufferAttribute(specks, 3))
  const drift = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uDay: { value: 0 }, uEdge: { value: edge } },
    vertexShader: `uniform float uTime, uEdge; varying float vNear;
void main() { vec3 p = position + vec3(sin(uTime * 0.13 + position.y * 3.0), sin(uTime * 0.17 + position.x * 2.0), cos(uTime * 0.11 + position.x)) * 0.3;
  vec4 v = modelViewMatrix * vec4(p, 1.0); vNear = exp(-(p.x - uEdge) * 0.42); gl_PointSize = clamp(34.0 / -v.z, 1.5, 9.0) * (0.5 + fract(position.x * 91.7)); gl_Position = projectionMatrix * v; }`,
    fragmentShader: "uniform float uDay; varying float vNear; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vec3(1.0, 0.8, 0.52) * smoothstep(1.0, 0.2, d) * (vNear * 0.7 + 0.05) * (0.15 + uDay), 1.0); }",
  })
  const floating = new THREE.Points(cloud, drift)
  floating.frustumCulled = false
  world.scene.add(floating)

  let known = 0
  world.update = (dt, time) => {
    let sum = 0
    for (const { lit } of world.things.values()) sum += lit
    known += (sum / world.things.size - known) * (1 - Math.exp(-dt * 1.5))
    world.common.uEverywhere.value = 0.035 + known * 0.1
    drift.uniforms.uTime.value = time
    drift.uniforms.uDay.value = day.lit
  }
  return world
}

export const place: PlaceModule = { names, line: t("Il y a juste la place pour un enfant.\nVous tenez encore.", "There is just enough room for a child.\nYou still fit."), build }
