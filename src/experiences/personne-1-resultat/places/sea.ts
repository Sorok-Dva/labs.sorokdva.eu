import * as THREE from "three"
import { t } from "../../../shared/i18n.ts"
import { createRandom } from "../../../shared/random.ts"
import { ball, box, grain, mould, paint, placeAt, rod, slab, tube, turned, type Vec, World } from "../kit.ts"
import { type Context, type Name, name, type PlaceModule } from "../places.ts"

const NOISE = `
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { float sum = 0.0, size = 0.5; for (int i = 0; i < 5; i++) { sum += noise(p) * size; p = p * 2.03 + 7.1; size *= 0.5; } return sum; }
`
/** Direction, length, height and speed of each swell. */
const SWELLS: [number, number, number, number, number][] = [[0.9, 0.44, 15, 0.42, 1.5], [0.55, -0.83, 8.3, 0.22, 1.25], [-0.3, 0.95, 5.1, 0.13, 1.7], [1, -0.1, 3.1, 0.07, 1.9], [0.2, 1, 24, 0.5, 1.9]]

/** Height of the sea, and its slope. */
function swellAt(x: number, z: number, time: number): Vec {
  let [height, slopeX, slopeZ] = [0, 0, 0]
  for (const [dx, dz, length, tall, speed] of SWELLS) {
    const k = (Math.PI * 2) / length
    const phase = (x * dx + z * dz) * k + time * speed
    const crest = Math.exp(Math.sin(phase) - 1)
    height += (crest - 0.42) * tall * 1.5
    const slope = crest * Math.cos(phase) * tall * 1.5 * k
    slopeX += slope * dx
    slopeZ += slope * dz
  }
  return [height, slopeX, slopeZ]
}

const MEMORY = { isMemory: true }
const names: readonly Name[] = [
  name("boat", t("bateau,voilier,navire,barque,voile", "boat,ship,sailing boat,sail"), t("Aucune trace d’eau sous la coque. Dans la cabine, une bouteille roule avec le tangage.", "Not a trace of water under the hull. In the cabin, a bottle rolls with the swell."), MEMORY),
  name("lighthouse", t("phare,lanterne,faisceau", "lighthouse,beacon,lantern,beam"), t("Le faisceau balaie la mer. À chaque tour, il éclaire une seconde la pièce où se trouve le tableau.", "The beam sweeps the sea. At every turn, for one second, it lights the room where the painting hangs."), MEMORY),
  name("island", t("île,allods,allod,îlot,аллоды", "island,allods,allod,аллоды"), t("Des morceaux de monde flottent dans le noir. L’un d’eux a encore son écran de connexion.", "Pieces of a world float in the dark. One of them still has its login screen."), { ...MEMORY, door: { to: "allods", kind: "picture", size: [1.8, 1.2], at: [1.916, 1.75, 0.68], away: [0.199, 0, 0.98] } }),
  name("frame", t("cadre,tableau,dos du cadre,toile,châssis", "frame,painting,canvas,back of the frame"), t("Un petit clou, un fil et une photo prise depuis un endroit où l’on ne devrait pas pouvoir se tenir.", "A small nail, a thread, and a photo taken from a place where nobody should be able to stand."), MEMORY),
  name("moon", t("lune,croissant,biscuit", "moon,crescent,biscuit"), t("Le croissant est ébréché. Quelqu’un a laissé les miettes en apesanteur.", "The crescent is chipped. Somebody left the crumbs floating."), MEMORY),
  name("star", t("étoile,étoiles,ciel,astre", "star,stars,sky"), t("Dans la lumière, il y a un pixel mort. C’est une fenêtre vue de très loin.", "There is a dead pixel in the light. It is a window, seen from very far away."), MEMORY),
  name("storm", t("orage,tempête,nuage,nuages,éclair,foudre,tonnerre", "storm,thunderstorm,cloud,clouds,lightning,thunder"), t("Au plus fort de l’orage, le bateau ne bouge plus. C’est la bouteille qui roule sur le bureau.", "At the height of the storm, the boat stops moving. It is the bottle that is rolling on the desk."), MEMORY),
  name("mountain", t("montagne,décor,bord,sommet", "mountain,edge,scenery,peak"), t("De dos, la montagne tient sur deux planches. Dans l’herbe derrière, deux carrés ont été tondus.", "From behind, the mountain is held up by two planks. In the grass at the back, two squares have been mown."), MEMORY),
  name("sea", t("mer,océan,vague,vagues,eau", "sea,ocean,wave,waves,water"), t("Elle continue sous le cadre.", "It goes on under the frame."), { isVague: true }),
  name("gull", t("mouette,oiseau,goéland", "gull,seagull,bird"), t("Il ne tient à rien.", "Nothing is holding it up.")),
  name("mermaid", t("sirène,queue,poisson", "mermaid,siren,tail,fish"), t("Elle chantait. Vous avez coupé le son.", "She was singing. You turned the sound off.")),
  name("bottle", t("bouteille,message,bouteille à la mer", "bottle,message,message in a bottle"), t("Le bateau à l’intérieur porte la même rayure sur la coque. Quelqu’un vient d’ouvrir sa cabine.", "The boat inside has the same scratch on its hull. Somebody has just opened its cabin."), MEMORY),
]

/** Inside the painting: a night at sea, in brush strokes. */
function build({ pictureOf }: Context): World {
  const world = new World()
  world.isPainted = true
  world.bloom = 0.34
  Object.assign(world.view, { fov: 42, sway: 1.6 })
  world.view.position.set(0.8, 3.1, 13.5)
  world.view.target.set(0, 4.1, -10)
  world.view.entry = { position: new THREE.Vector3(0.8, 3.7, 22.5), target: new THREE.Vector3(0.8, 4.1, 12.5) }
  world.common.uEverywhere.value = 0.12
  world.scene.fog = new THREE.FogExp2(0x0b1a2c, 0.0055)
  world.scene.add(new THREE.HemisphereLight(0x9db8e8, 0x14202e, 0.75))
  const moonlight = new THREE.DirectionalLight(0xffe3a8, 1.5)
  moonlight.position.set(30, 34, -36)
  world.scene.add(moonlight)
  const fill = new THREE.DirectionalLight(0x7fa6e0, 1.15)
  fill.position.set(-14, 16, 24)
  fill.castShadow = true
  Object.assign(fill.shadow.camera, { left: -26, right: 26, top: 26, bottom: -26, near: 1, far: 90 })
  fill.shadow.mapSize.set(2048, 2048)
  fill.shadow.bias = -0.002
  world.scene.add(fill)
  const canvas = grain(41, 60, 14, true)
  const at = (x: number, z: number, y = 0): Vec => [x, y, z]

  // Sky

  const heaven = { uTime: { value: 0 }, uStars: { value: 0 }, uMoon: { value: 0 }, uFlash: { value: 0 }, uDay: { value: 0 }, uMoonAt: { value: new THREE.Vector3() } }
  const sky = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: heaven,
    vertexShader: "varying vec3 vWay; void main() { vWay = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `varying vec3 vWay; uniform float uTime, uStars, uMoon, uFlash, uDay; uniform vec3 uMoonAt; ${NOISE}
void main() {
  vec3 way = normalize(vWay); float up = way.y; vec2 p = vec2(atan(way.x, -way.z) * 2.6, up * 5.0);
  // Long strokes that turn on themselves.
  vec2 bend = vec2(fbm(p * 1.1 + uTime * 0.008), fbm(p * 1.1 + 5.2)); vec2 q = p + (bend - 0.5) * 3.2;
  float stroke = fbm(vec2(q.x * 1.2, q.y * 5.5)); float mass = fbm(q * 0.9 + 3.0);
  vec3 color = mix(vec3(0.05, 0.13, 0.2), vec3(0.012, 0.03, 0.085), smoothstep(-0.02, 0.6, up));
  color = mix(color, vec3(0.09, 0.2, 0.3), smoothstep(0.42, 0.75, stroke) * 0.75);
  color = mix(color, vec3(0.27, 0.36, 0.4), smoothstep(0.56, 0.8, mass) * 0.42);
  color *= 0.3 + 0.55 * uDay;
  float near = distance(way, normalize(uMoonAt));
  color += vec3(1.0, 0.75, 0.32) * (exp(-near * 5.0) * 0.4 + exp(-near * 14.0) * 0.55) * (0.18 + uMoon) * (0.6 + stroke * 0.8);
  // Stars as whirls of paint.
  vec2 cell = vec2(atan(way.x, -way.z) * 6.0, up * 7.0); vec2 id = floor(cell); vec2 inside = fract(cell) - 0.5 - (vec2(hash(id), hash(id + 9.0)) - 0.5) * 0.5;
  float has = step(0.62, hash(id + 3.0)) * smoothstep(0.08, 0.3, up); float far = length(inside); float turn = atan(inside.y, inside.x);
  float whirl = exp(-far * 34.0) * 2.4 + (0.5 + 0.5 * sin(turn * 2.0 + far * 60.0 - uTime * 0.5)) * exp(-far * 11.0) * 0.55;
  color += vec3(1.0, 0.86, 0.5) * whirl * has * (0.05 + uStars);
  color += vec3(0.6, 0.72, 1.0) * uFlash * exp(-distance(way, normalize(vec3(-0.52, 0.32, -1.0))) * 2.4) * (0.4 + mass);
  gl_FragColor = vec4(color * 0.9, 1.0);
}`,
  })
  world.set(new THREE.SphereGeometry(500, 48, 32), sky).receiveShadow = false

  // Sea

  const sea = world.thing("sea", { pool: 0.1, reach: 60, anchor: [-3.4, 0.1, 6], heart: [0, 0, 6] })
  const [across, along] = [150, 120]
  const water = new THREE.PlaneGeometry(1, 1, across, along)
  const flat = new Float32Array((across + 1) * (along + 1) * 2)
  for (let i = 0; i < flat.length / 2; i++) {
    // The far end first, so that the surface faces up.
    const v = 1 - Math.floor(i / (across + 1)) / along
    const depth = 15 - v ** 2.6 * 330 - v * 34
    flat[i * 2] = ((i % (across + 1)) / across - 0.5) * (40 + (15 - depth) * 2.1)
    flat[i * 2 + 1] = depth
  }
  const shades = new THREE.BufferAttribute(new Float32Array(water.attributes.position.count * 3), 3)
  water.setAttribute("color", shades)
  const wet = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.24, metalness: 0, bumpMap: canvas, bumpScale: 0.5 })
  const surface = new THREE.Mesh(water, wet)
  surface.frustumCulled = false
  surface.receiveShadow = true
  world.scene.add(surface)
  // Hides the outline of what is under water, without having one.
  world.ink(surface, 0)
  surface.children[0].frustumCulled = false
  const { position, normal } = water.attributes
  const [deep, mid, foam, tone] = [new THREE.Color(0x042434), new THREE.Color(0x14586c), new THREE.Color(0xe6e2c4), new THREE.Color()]
  sea.update = (_, time, lit) => {
    for (let i = 0; i < position.count; i++) {
      const [x, z] = [flat[i * 2], flat[i * 2 + 1]]
      const fade = Math.max(0.15, 1 - Math.max(0, -z - 20) / 150)
      const [height, slopeX, slopeZ] = swellAt(x, z, time)
      position.setXYZ(i, x, height * fade, z)
      const size = Math.hypot(slopeX * fade, 1, slopeZ * fade)
      normal.setXYZ(i, (-slopeX * fade) / size, 1 / size, (-slopeZ * fade) / size)
      const crest = Math.min(1, Math.max(0, height * 1.3 + 0.35))
      tone.lerpColors(deep, mid, crest).lerp(foam, Math.max(0, crest - 0.74) * 2.6 * (0.6 + 0.4 * Math.sin(x * 9.1 + z * 5.3))).multiplyScalar(0.22 + heaven.uDay.value * 0.3 + lit * 0.6)
      shades.setXYZ(i, tone.r, tone.g, tone.b)
    }
    position.needsUpdate = normal.needsUpdate = shades.needsUpdate = true
  }
  const float = (group: THREE.Object3D, x: number, z: number, time: number, sink = 0, tilt = 0.55) => {
    const [height, slopeX, slopeZ] = swellAt(x, z, time)
    group.position.y = height + sink
    group.rotation.z = -slopeX * tilt
    group.rotation.x = slopeZ * tilt
  }

  // Boat

  const wood = { color: 0x9b5b33, roughness: 0.7, bump: canvas }
  const boat = world.thing("boat", { at: at(-1.2, -2), turn: 0.5, pool: 5, reach: 7, anchor: [0, -0.75, 1.6], heart: [0, 1, 0] })
  const hull = mould(new THREE.CylinderGeometry(1, 1, 5.2, 28, 40, true, Math.PI / 2, Math.PI), (p) => {
    const u = p.y / 2.6
    const belly = (1 - Math.abs(u) ** 2.6) ** 0.7
    const drop = Math.max(0, -p.z)
    p.set(u * 2.6 + (1 - drop) * u ** 3 * 0.4, 0.62 - drop * (1.05 * belly + 0.12) + (1 - drop) * u * u * 0.42, p.x * 0.86 * belly * (1 - 0.24 * drop))
  })
  boat.add(hull, { ...wood, isDoubleSided: true })
  boat.add(mould(new THREE.CircleGeometry(1, 40), (p) => p.set(p.x * 2.5, 0.48 + p.x * p.x * 0.36, p.y * 0.78 * (1 - Math.abs(p.x) ** 2.6) ** 0.35)), { color: 0xc89b63, roughness: 0.8, bump: canvas, isDoubleSided: true })
  for (const side of [-1, 1]) boat.add(tube(Array.from({ length: 13 }, (_, i): Vec => {
    const u = i / 6 - 1
    return [u * 2.6 + u ** 3 * 0.4, 0.66 + u * u * 0.42, side * 0.88 * Math.max(0, 1 - Math.abs(u) ** 2.6) ** 0.7]
  }), 0.05, 8), { color: 0xe7d3a0, roughness: 0.6 })
  boat.add(box(1.1, 0.5, 0.8, 0.06), { color: 0xe7d3a0, roughness: 0.7, bump: canvas }, [-1.05, 0.88, 0])
  boat.add(box(1.24, 0.07, 0.94, 0.03), { color: 0x7a2e22 }, [-1.05, 1.16, 0])
  for (const x of [-1.3, -0.8]) boat.add(rod(0.11, 0.11, 0.03), { color: 0, emissive: 0xffc25a, glow: 2.4 }, [x, 0.92, 0.405], [Math.PI / 2, 0, 0])
  boat.add(rod(0.045, 0.075, 5.4), wood, [0.35, 3.1, 0])
  boat.add(rod(0.035, 0.045, 2.6), wood, [-0.85, 1.55, 0.06], [0, 0, Math.PI / 2])
  boat.add(tube([[2.5, 1.05, 0], [3.3, 1.45, 0]], 0.04, 8), wood)
  const sail = (corners: [Vec, Vec, Vec], bulge: number) => {
    const points = 18
    const geometry = new THREE.PlaneGeometry(1, 1, points, points)
    return mould(geometry, (p) => {
      const v = 0.5 - p.y
      const u = (p.x + 0.5) * v
      const [top, tack, clew] = corners
      const swell = Math.sin(Math.PI * Math.min(1, u / Math.max(v, 0.01))) * Math.sin(Math.PI * v ** 0.8) * bulge
      p.set(top[0] * (1 - v) + tack[0] * (v - u) + clew[0] * u, top[1] * (1 - v) + tack[1] * (v - u) + clew[1] * u, swell)
    })
  }
  const cloth = paint(256, 256, (c) => {
    c.fillStyle = "#f0e2bd"
    c.fillRect(0, 0, 256, 256)
    for (let i = 0; i < 6; i++) (c.fillStyle = i % 2 ? "rgba(168,67,47,.92)" : "rgba(0,0,0,0)"), c.fillRect(0, i * 42.7, 256, 42.7)
  })
  boat.add(sail([[0.28, 5.7, 0], [0.24, 1.65, 0], [-2.1, 1.62, 0]], 0.62), { color: 0xffffff, map: cloth, bump: canvas, roughness: 0.95, isDoubleSided: true })
  boat.add(sail([[0.45, 5.3, 0], [0.55, 1.3, 0], [3.2, 1.42, 0]], 0.5), { color: 0xf0e2bd, bump: canvas, roughness: 0.95, isDoubleSided: true })
  boat.add(slab([[0, 0], [-0.62, 0.12], [-0.5, 0.2], [-0.62, 0.32], [0, 0.4]], 0.01, 0), { color: 0xd65a3a, isDoubleSided: true }, [0.33, 5.4, 0])
  const lantern = new THREE.PointLight(0xffb24a, 0, 9, 1.4)
  lantern.position.set(-1.05, 1.5, 0.9)
  boat.group.add(lantern)
  boat.update = (_, time, lit) => (float(boat.group, -1.2, -2, time, -0.05), (lantern.intensity = lit * 9))

  // Lighthouse

  const rock = { color: 0x4c5358, roughness: 0.95, bump: canvas }
  const boulder = (seed: number, size: Vec) => {
    const r = createRandom(seed)
    const [a, b, c] = [r() * 9, r() * 9, r() * 9]
    return mould(new THREE.IcosahedronGeometry(1, 8), (p) => {
      const rough = 1 + Math.sin(p.x * 4 + a) * 0.12 + Math.sin(p.y * 5 + b) * 0.1 + Math.sin(p.z * 6 + c + p.x * 3) * 0.1
      p.multiplyScalar(rough).multiply(new THREE.Vector3(...size))
    })
  }
  const house = world.thing("lighthouse", { at: at(-13.5, -22), pool: 11, reach: 15, anchor: [0, 2.7, 2.6], heart: [0, 6, 0] })
  for (const [seed, x, y, z, size] of [[1, 0, 0, 0, [4.6, 2.6, 3.6]], [2, 3.4, -0.4, 1, [2.6, 1.7, 2]], [3, -3.6, -0.5, 1.2, [2.4, 1.6, 2.2]]] as [number, number, number, number, Vec][]) house.add(boulder(seed, size), rock, [x, y, z])
  const bands = paint(64, 512, (c) => {
    for (let i = 0; i < 5; i++) (c.fillStyle = i % 2 ? "#b23a2a" : "#efe5cb"), c.fillRect(0, i * 102.4, 64, 103)
  })
  house.add(turned([[1.75, 1.8], [1.5, 3.2], [1.22, 6], [1.04, 9.4], [1.02, 10.2]], 40), { color: 0xffffff, map: bands, bump: canvas, roughness: 0.85 })
  house.add(turned([[0, 10.15], [1.65, 10.2], [1.7, 10.38], [0, 10.4]], 40), { color: 0x2b2a2c })
  house.add(new THREE.TorusGeometry(1.6, 0.04, 8, 50), { color: 0x2b2a2c }, [0, 10.95, 0], [Math.PI / 2, 0, 0])
  for (let i = 0; i < 12; i++) house.add(rod(0.03, 0.03, 0.6, 6), { color: 0x2b2a2c }, [Math.cos(i * 0.524) * 1.6, 10.65, Math.sin(i * 0.524) * 1.6])
  house.add(rod(0.8, 0.8, 1.35, 24), { color: 0x221a08, emissive: 0xffd98a, glow: 1.7 }, [0, 11.05, 0])
  house.add(new THREE.ConeGeometry(1.15, 1.1, 30), { color: 0x7a2e22 }, [0, 12.25, 0])
  house.add(ball(0.15, 14), { color: 0xd8ae5a, metalness: 0.9, roughness: 0.3 }, [0, 12.9, 0])
  for (const [y, z] of [[4.2, 1.42], [7.4, 1.13]]) house.add(box(0.42, 0.7, 0.1, 0.04), { color: 0, emissive: 0xffb54a, glow: 1.6 }, [0, y, z])
  const beams = new THREE.Group()
  beams.position.y = 11.05
  house.group.add(beams)
  const beamGlow = { value: 0 }
  const beamMatter = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uLit: beamGlow },
    vertexShader: "varying vec3 vP; varying vec3 vN; varying vec3 vV; void main() { vP = position; vec4 v = modelViewMatrix * vec4(position, 1.0); vV = v.xyz; vN = normalMatrix * normal; gl_Position = projectionMatrix * v; }",
    fragmentShader: "varying vec3 vP; varying vec3 vN; varying vec3 vV; uniform float uLit; void main() { float soft = pow(abs(dot(normalize(vN), normalize(vV))), 1.6); gl_FragColor = vec4(vec3(1.0, 0.82, 0.45) * soft * uLit * 0.26 * pow(max(0.0, 1.0 - vP.x / 46.0), 1.6), 1.0); }",
  })
  for (const turn of [0, Math.PI]) {
    const cone = mould(new THREE.CylinderGeometry(4.2, 0.5, 46, 40, 1, true), (p) => p.set(p.y + 23, p.x, p.z))
    house.add(cone, beamMatter, [0, 0, 0], [0, turn, 0.02], beams)
  }
  const sweep = new THREE.SpotLight(0xffd48a, 0, 70, 0.22, 0.7, 0.7)
  sweep.position.set(0, 0, 0)
  sweep.target.position.set(20, -5.2, 0)
  beams.add(sweep, sweep.target)
  house.update = (_, time, lit) => ((beams.rotation.y = -time * 0.55), (beamGlow.value = lit), (sweep.intensity = lit * 42))

  // An island that no longer touches the sea

  const island = world.thing("island", { at: at(12.5, -20, 9.2), turn: -0.3, pool: 10, reach: 13, anchor: [0, -3.4, 3.5], heart: [0, 0, 0] })
  const lump = createRandom(18)
  const [ha, hb] = [lump() * 9, lump() * 9]
  island.add(mould(new THREE.CylinderGeometry(4.6, 0.15, 6.4, 60, 26), (p) => {
    const angle = Math.atan2(p.z, p.x)
    const down = Math.min(1, Math.max(0, (3.2 - p.y) / 6.4))
    const rough = 1 + Math.sin(angle * 5 + ha + down * 4) * 0.13 + Math.sin(angle * 11 + hb - down * 9) * 0.08
    const taper = (1 - down) ** 0.62 * (1 + Math.sin(down * 17) * 0.05)
    const radius = Math.hypot(p.x, p.z) / (4.6 * (1 - down) + 0.15 * down)
    p.set(Math.cos(angle) * radius * 4.4 * rough * taper, p.y - 3.2, Math.sin(angle) * radius * 3.4 * rough * taper)
  }), { color: 0x7a5a41, roughness: 1, bump: canvas })
  island.add(mould(new THREE.SphereGeometry(1, 60, 24, 0, Math.PI * 2, 0, Math.PI / 2), (p) => {
    const angle = Math.atan2(p.z, p.x)
    const rough = 1 + Math.sin(angle * 5 + ha) * 0.13 + Math.sin(angle * 11 + hb) * 0.08
    p.set(p.x * 4.5 * rough, p.y * 0.75 - 0.12, p.z * 3.5 * rough)
  }), { color: 0x5f8a3e, roughness: 1, bump: canvas })
  const grove = createRandom(5)
  for (let i = 0; i < 9; i++) {
    const [x, z, size] = [-3 + grove() * 3.2, -1.8 + grove() * 2.6, 0.55 + grove() * 0.5]
    island.add(rod(0.05, 0.08, size, 8), { color: 0x5a3b22 }, [x, 0.55 + size / 2, z])
    for (let k = 0; k < 3; k++) island.add(new THREE.ConeGeometry(size * (0.62 - k * 0.14), size * 0.9, 14), { color: 0x2f6a4a, roughness: 1, bump: canvas }, [x, 0.75 + size * (0.8 + k * 0.45), z])
  }
  // Its login screen is still on.
  const login = paint(256, 176, (c) => {
    c.fillStyle = "#0d2036"
    c.fillRect(0, 0, 256, 176)
    c.fillStyle = "#ffd98a"
    c.font = "600 34px serif"
    c.textAlign = "center"
    c.fillText("Аллоды", 128, 50)
    c.fillStyle = "#f3ead2"
    for (const y of [74, 104]) c.fillRect(58, y, 140, 20)
    c.fillStyle = "#b8862f"
    c.fillRect(92, 138, 72, 22)
  })
  island.add(box(2, 1.4, 0.14, 0.05), { color: 0xc79a4a, metalness: 0.6, roughness: 0.4 }, [1.9, 1.75, 0.6], [0, 0.2, 0])
  island.add(new THREE.PlaneGeometry(1.8, 1.2), { color: 0, emissive: 0xffffff, emissiveMap: login, glow: 0.95, isInkless: true }, [1.916, 1.75, 0.675], [0, 0.2, 0])
  for (const x of [1.25, 2.55]) island.add(rod(0.08, 0.1, 0.8), { color: 0x8a6a3a }, [x, 0.75, 0.6])
  for (let i = 0; i < 11; i++) {
    const angle = i * 0.57
    const [x, z] = [Math.cos(angle) * (1 + (i % 3) * 0.6), Math.sin(angle) * (0.8 + (i % 3) * 0.45)]
    island.add(tube([[x, -2.6, z], [x * 0.95, -3.6, z], [x * 1.15, -4.2 - (i % 4) * 0.5, z * 1.1]], 0.05, 7), { color: 0x5a3b22, roughness: 1 })
  }
  // The back of a bench, all the way down.
  for (let i = 0; i < 3; i++) island.add(box(1.1, 0.11, 0.05, 0.02), { color: 0x9b6a3c }, [0, -6.5 - i * 0.19, 0.3])
  for (const x of [-0.45, 0.45]) island.add(box(0.07, 0.8, 0.07, 0.02), { color: 0x2b2a2c }, [x, -6.6, 0.26])
  // Once inside, what has been lit there takes the place of the login screen.
  const beyond = island.matter({ color: 0, emissive: 0xffffff, emissiveMap: pictureOf("allods") })
  Object.assign(beyond, { transparent: true, opacity: 0, depthWrite: false })
  island.add(new THREE.PlaneGeometry(1.8, 1.2), beyond, [1.918, 1.75, 0.68], [0, 0.2, 0])
  island.update = (_, time) => {
    beyond.opacity = THREE.MathUtils.smoothstep(island.opening, 0.45, 0.8)
    island.group.position.y = 9.2 + Math.sin(time * 0.35) * 0.3 * (1 - Math.min(1, island.opening * 3))
  }

  // The smallest of the islands, and what the painter drew on it

  const frame = world.thing("frame", { at: at(5.4, -3), turn: -0.55, pool: 3, reach: 3.2, anchor: [0, -0.35, 1.3], heart: [0, 0.9, 0] })
  frame.add(mould(ball(1, 40), (p) => p.set(p.x * 1.75, p.y * 0.62 + Math.sin(p.x * 5 + p.z * 3) * 0.05, p.z * 1.3)), { color: 0xd9b877, roughness: 1, bump: canvas }, [0, 0.05, 0])
  for (let i = 0; i < 26; i++) frame.add(tube([[-1 + (i % 7) * 0.12, 0.5, -0.3 + (i % 5) * 0.12], [-1.05 + (i % 7) * 0.13, 0.75, -0.3 + (i % 5) * 0.12], [-1.12 + (i % 7) * 0.16, 0.92, -0.25 + (i % 5) * 0.12]], 0.012, 4, 8), { color: 0x6f9a48 })
  const back = new THREE.Group()
  back.position.set(0.25, 1.42, 0)
  back.rotation.set(-0.14, 0, 0.09)
  frame.group.add(back)
  const pine = { color: 0xb98a52, roughness: 0.8, bump: canvas }
  frame.add(new THREE.PlaneGeometry(1.9, 1.3), { color: 0xcdb68c, bump: canvas, roughness: 1, isDoubleSided: true }, [0, 0, 0], [0, 0, 0], back)
  for (const y of [-0.66, 0.66]) frame.add(box(2.12, 0.15, 0.12), pine, [0, y, 0], [0, 0, 0], back)
  for (const x of [-0.98, 0.98]) frame.add(box(0.15, 1.4, 0.12), pine, [x, 0, 0], [0, 0, 0], back)
  frame.add(box(0.1, 1.3, 0.06), pine, [0, 0, 0.05], [0, 0, 0], back)
  frame.add(tube([[-0.85, 0.42, 0.1], [0, 0.2, 0.14], [0.85, 0.42, 0.1]], 0.014, 6), { color: 0xe7d3a0 }, [0, 0, 0], [0, 0, 0], back)
  frame.update = (_, time) => (frame.group.position.y = -0.1 + Math.sin(time * 0.5) * 0.04)

  // Moon and stars

  const moon = world.thing("moon", { at: at(19, -92, 33.5), pool: 0.1, reach: 14, anchor: [0, -8, 0] })
  heaven.uMoonAt.value.set(18.2, 30.4, -105.5)
  const crescent = new THREE.Shape()
  crescent.absarc(0, 0, 6.2, 0.95, Math.PI * 2 - 0.75, false)
  // Where somebody had a bite.
  crescent.absarc(2.1, -5.5, 1.1, 2.2, 0.4, true)
  crescent.absarc(3.1, 0.5, 5.4, -1.9, 1.35, true)
  const biscuit = moon.matter({ color: 0xf5dd9a, roughness: 0.95, bump: canvas, emissive: 0xffcf72, glow: 0.85 })
  biscuit.fog = false
  moon.add(new THREE.ExtrudeGeometry(crescent, { depth: 1, bevelSize: 0.35, bevelThickness: 0.35, bevelSegments: 4, curveSegments: 50 }), biscuit)
  world.ink(moon.group.children[0] as THREE.Mesh, moon.id)
  moon.group.rotation.z = 0.35
  const crumbs = createRandom(8)
  for (let i = 0; i < 9; i++) moon.add(ball(0.16 + crumbs() * 0.3, 8), biscuit, [2.6 + crumbs() * 4, -6 - crumbs() * 3.4, crumbs()])
  moon.update = (_, __, lit) => ((heaven.uMoon.value = lit), (moonlight.intensity = 0.3 + lit * 1.9))
  const stars = world.thing("star", { at: at(-4, -80, 40), pool: 0.1, reach: 6, anchor: [0, -3.6, 0] })
  const point = (i: number, size: number): [number, number] => [Math.sin((i * Math.PI) / 5) * size, Math.cos((i * Math.PI) / 5) * size]
  const gold = stars.matter({ color: 0xffe9b0, emissive: 0xffd98a, glow: 1.5 })
  gold.fog = false
  stars.add(slab(Array.from({ length: 10 }, (_, i) => point(i, i % 2 ? 0.95 : 2.3)), 0.4, 0.2), gold)
  world.ink(stars.group.children[0] as THREE.Mesh, stars.id)
  stars.update = (_, time, lit) => ((heaven.uStars.value = lit), (heaven.uTime.value = time), (stars.group.rotation.z = Math.sin(time * 0.3) * 0.12))

  // Storm

  const storm = world.thing("storm", { at: at(-34, -72, 21), pool: 26, reach: 30, anchor: [4, -5.4, 8] })
  const puff = createRandom(23)
  const puffs = Array.from({ length: 46 }, () => {
    const x = (puff() - 0.5) * 40
    const size = 3.2 + puff() * 4.4 * (1 - Math.abs(x) / 26)
    return placeAt([x, puff() * 6 * (1 - Math.abs(x) / 24), (puff() - 0.5) * 9], [puff() * 6, puff() * 6, 0], [size * 1.25, size * 0.82, size])
  })
  storm.many(boulder(9, [1, 1, 1]), { color: 0x56617a, roughness: 1, bump: canvas }, puffs)
  const flash = storm.matter({ color: 0, emissive: 0xcfe0ff, glow: 0 })
  flash.fog = false
  const bolt = (seed: number, x: number) => {
    const r = createRandom(seed)
    let [px, py] = [x, -2]
    const points: Vec[] = []
    while (py > -20) (points.push([px, py, 5]), (px += (r() - 0.45) * 3.4), (py -= 1.2 + r() * 1.5))
    for (const [i, start] of points.entries()) if (i && i % 3 === 0) storm.add(tube([start, [start[0] + 1.5 + r(), start[1] - 1.8, 5], [start[0] + 2 + r() * 2, start[1] - 4, 5]], 0.06, 5), flash)
    storm.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), false, "catmullrom", 0.05), 90, 0.14, 6), flash)
  }
  bolt(6, -5)
  bolt(14, 7)
  const thunder = new THREE.PointLight(0xbcd0ff, 0, 90, 0.9)
  thunder.position.set(2, 2, 14)
  storm.group.add(thunder)
  storm.update = (_, time, lit) => {
    const beat = time % 5.3
    const strike = beat < 0.5 ? Math.max(0, Math.sin(beat * 31)) * (1 - beat * 2) : 0
    flash.emissiveIntensity = strike * lit * 9
    thunder.intensity = strike * lit * 900
    heaven.uFlash.value = strike * lit
  }

  // The mountain, which is only a mountain from here

  const mountain = world.thing("mountain", { at: at(13, -60), turn: 0.16, pool: 26, reach: 30, anchor: [-2, 1.4, 4], heart: [0, 6, 0] })
  const ridge: [number, number][] = [[-19, -1], [-14, 4.4], [-11.5, 3.9], [-6.5, 10.2], [-4.6, 9.2], [0, 16.4], [2.2, 13.6], [4.4, 14.3], [9.5, 6.8], [12, 7.6], [18, -1]]
  const relief = paint(1024, 512, (c) => {
    const r = createRandom(2)
    c.fillStyle = "#3c5570"
    c.fillRect(0, 0, 1024, 512)
    for (let i = 0; i < 1500; i++) {
      const [x, y] = [r() * 1024, r() * 512]
      c.strokeStyle = y < 190 + Math.sin(x * 0.03) * 34 ? ["#f2ecd9", "#cfd9e2", "#a9bccd"][i % 3] : ["#2c4058", "#557391", "#7d6f8d", "#22324a"][i % 4]
      c.lineWidth = 5 + r() * 8
      c.beginPath()
      c.moveTo(x, y)
      c.lineTo(x + (x % 220 < 110 ? 20 : -20), y + 36)
      c.stroke()
    }
  })
  const card = slab(ridge, 0.3, 0)
  const { position: cardAt, uv: cardUv } = card.attributes
  for (let i = 0; i < cardAt.count; i++) cardUv.setXY(i, cardAt.getX(i) / 38 + 0.5, cardAt.getY(i) / 18)
  mountain.add(card, { color: 0xffffff, map: relief, bump: canvas, roughness: 1 })
  for (const x of [-7, 7]) mountain.add(box(0.7, 9, 0.5), pine, [x, 3, -2.2], [0.42, 0, 0])

  // What moves

  const gull = world.thing("gull", { at: at(1.6, -4, 6.7), pool: 2.6, reach: 2.6, anchor: [0, -0.75, 0] })
  const white = { color: 0xf2efe4, roughness: 0.9, isDoubleSided: true }
  gull.add(mould(ball(0.2, 24), (p) => p.set(p.x * 0.8, p.y * 0.8, p.z * 2.3)), white)
  gull.add(ball(0.13, 18), white, [0, 0.09, 0.44])
  gull.add(new THREE.ConeGeometry(0.05, 0.22, 12), { color: 0xe8a13c }, [0, 0.07, 0.62], [Math.PI / 2, 0, 0])
  gull.add(slab([[-0.05, 0], [0.05, 0], [0.16, -0.4], [-0.16, -0.4]], 0.02, 0), white, [0, 0, -0.35], [Math.PI / 2, 0, 0])
  const flaps = [-1, 1].map((side) => {
    const [inner, outer] = [new THREE.Group(), new THREE.Group()]
    outer.position.x = side * 0.72
    inner.add(outer)
    gull.group.add(inner)
    gull.add(slab([[0, 0.16], [side * 0.72, 0.24], [side * 0.72, -0.12], [0, -0.2]], 0.025, 0), white, [0, 0.05, 0], [Math.PI / 2, 0, 0], inner)
    gull.add(slab([[0, 0.24], [side * 0.85, -0.12], [side * 0.8, -0.2], [0, -0.12]], 0.02, 0), { ...white, color: 0x8b95a0 }, [0, 0.05, 0], [Math.PI / 2, 0, 0], outer)
    return { side, inner, outer }
  })
  gull.update = (_, time) => {
    const beat = Math.sin(time * 4.2) * (0.5 + 0.5 * Math.sin(time * 0.7))
    for (const { side, inner, outer } of flaps) (inner.rotation.z = side * (0.18 + beat * 0.42)), (outer.rotation.z = side * (-0.3 + Math.sin(time * 4.2 - 0.9) * 0.35))
    gull.group.position.set(1.6 + Math.sin(time * 0.31) * 1.1, 6.7 + Math.sin(time * 0.53) * 0.4, -4)
    gull.group.rotation.set(0, 0.9 + Math.sin(time * 0.31) * 0.3, Math.sin(time * 0.31) * 0.16)
  }

  const tail = world.thing("mermaid", { at: at(-6.2, 0.5), turn: 0.35, pool: 3, reach: 3, anchor: [0, -0.3, 1], heart: [0, 1, 0] })
  const scales = paint(256, 256, (c) => {
    c.fillStyle = "#1c7a78"
    c.fillRect(0, 0, 256, 256)
    for (let y = 9; y >= 0; y--) for (let x = -1; x < 9; x++) {
      const px = x * 32 + (y % 2) * 16
      const tint = c.createRadialGradient(px + 16, y * 28, 2, px + 16, y * 28, 24)
      tint.addColorStop(0, "#0e4a55")
      tint.addColorStop(0.75, "#2fb0a0")
      tint.addColorStop(1, "#d8f0b8")
      c.fillStyle = tint
      c.beginPath()
      c.arc(px + 16, y * 28, 22, 0, 7)
      c.fill()
    }
  })
  scales.repeat.set(2, 3)
  const skin = { color: 0xffffff, map: scales, roughness: 0.35, metalness: 0.25 }
  tail.add(mould(new THREE.CylinderGeometry(0.13, 0.55, 2.5, 30, 30), (p) => {
    const u = (p.y + 1.25) / 2.5
    p.set(p.x + Math.sin(u * 2.4) * 0.5 - 0.1, p.y + 0.75, p.z * 0.8)
  }), skin)
  const fluke = (side: number): [number, number][] => {
    const edge = new THREE.SplineCurve([[0, 0], [0.3, 0.2], [0.8, 0.66], [1.32, 0.86], [1.42, 0.7], [1.12, 0.3], [0.62, -0.02], [0.2, -0.14], [0, -0.2]].map(([x, y]) => new THREE.Vector2(x * side, y)))
    return edge.getPoints(48).map(({ x, y }) => [x, y])
  }
  for (const side of [-1, 1]) tail.add(mould(slab(fluke(side), 0.03, 0.03), (p) => (p.z += Math.sin(p.x * 2) * 0.12)), { color: 0x58c9b0, roughness: 0.3, metalness: 0.2, bump: canvas }, [0.24, 1.98, -0.02], [0, 0, 0])
  tail.update = (_, time) => ((tail.group.position.y = swellAt(-6.2, 0.5, time)[0] - 0.35 + Math.sin(time * 0.6) * 0.16), (tail.group.rotation.z = Math.sin(time * 0.8) * 0.13))

  const bottle = world.thing("bottle", { at: at(-3.3, 3.2), turn: 0.7, pool: 2, reach: 1.8, anchor: [0, -0.35, 0.4] })
  const lying = new THREE.Group()
  lying.rotation.z = 1.25
  bottle.group.add(lying)
  const green = bottle.matter({ color: 0x4f8f6a, roughness: 0.06, opacity: 0.5, isDoubleSided: true })
  green.envMapIntensity = 4
  world.ink(bottle.add(turned([[0, -0.62], [0.24, -0.6], [0.27, -0.5], [0.27, 0.12], [0.22, 0.28], [0.1, 0.42], [0.09, 0.68], [0.12, 0.7], [0.12, 0.76], [0.08, 0.77]], 40), green, [0, 0, 0], [0, 0, 0], lying), bottle.id)
  bottle.add(rod(0.075, 0.07, 0.2), { color: 0xc49a66, roughness: 1 }, [0, 0.8, 0], [0, 0, 0], lying)
  bottle.add(rod(0.09, 0.09, 0.7), { color: 0xf0e2bd, roughness: 1, emissive: 0xffd98a, glow: 0.25 }, [0.02, -0.16, 0], [0, 0, 0.08], lying)
  bottle.update = (_, time) => {
    const [height, slopeX, slopeZ] = swellAt(-3.3, 3.2, time)
    bottle.group.position.y = height + 0.2
    lying.rotation.set(slopeZ * 0.7, time * 0.15, 1.25 - slopeX * 0.8)
  }
  // The more that has been named, the more of the night there is to see.
  let day = 0
  world.update = (dt) => {
    let sum = 0
    for (const { lit } of world.things.values()) sum += lit
    day += (sum / world.things.size - day) * (1 - Math.exp(-dt * 1.5))
    heaven.uDay.value = day
    world.common.uEverywhere.value = 0.1 + day * 0.5
  }
  return world
}

export const place: PlaceModule = { names, line: t("Une mer de nuit.\nLa peinture n’est pas tout à fait sèche.", "A sea at night.\nThe paint is not quite dry."), build }
