import * as THREE from "three"
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js"
import { t } from "../../../shared/i18n.ts"
import { createRandom } from "../../../shared/random.ts"
import { playNoise, playTone } from "../../../shared/sound.ts"
import { ball, box, grain, type Matter, mould, paint, placeAt, rod, slab, tube, turned, type Vec, World } from "../kit.ts"
import { type Name, name, type PlaceModule } from "../places.ts"

// The telescope turns its eyepiece to whoever comes in.
const PIVOT = new THREE.Vector3(0, 1.62, 0)
const AIM = new THREE.Vector3(-0.74, 0.3, -0.6).normalize()
const EYEPIECE = PIVOT.clone().addScaledVector(AIM, -1.2).toArray() as Vec
const BACKWARDS = AIM.clone().negate().toArray() as Vec

const MEMORY = { isMemory: true }
const names: readonly Name[] = [
  name("telescope", t("télescope,lunette,longue-vue", "telescope,spyglass"), t("Quelqu’un a fait la mise au point sur une chambre. Une autre lunette y est braquée sur toi.", "Somebody focused it on a bedroom. Another telescope is pointing at you."), { ...MEMORY, door: { to: "cosmos", kind: "dark", at: EYEPIECE, away: BACKWARDS, near: 0.1 } }),
  name("tram", t("tram,tramway,train", "tram,streetcar,train"), t("Le dernier tram glisse le long du mur. À travers chaque vitre, un autre soir de la semaine.", "The last tram slides along the wall. Through each window, another evening of the week."), MEMORY),
  name("neighbour", t("fenêtre,fenêtres,voisin,immeuble", "window,windows,neighbour,building"), t("Quand on croit que c’est la dernière allumée, il y en a toujours une autre.", "Whenever you think it is the last one lit, there is always another."), MEMORY),
  name("antenna", t("antenne,parabole,signal,radio", "antenna,dish,signal,radio"), t("Le premier message venu d’ailleurs contient la description d’une pièce, puis une liste de mots à chercher.", "The first message from elsewhere contains the description of a room, then a list of words to search for."), MEMORY),
  name("saucer", t("soucoupe,ovni,extraterrestre,soucoupe volante", "saucer,ufo,alien,flying saucer"), t("Ils sont venus voir s’ils étaient seuls.", "They came to see whether they were alone."), MEMORY),
  name("moon", t("lune,pleine lune", "moon,full moon"), t("Elle montre toujours la même face. L’autre n’a rien fait de mal.", "It always shows the same side. The other one did nothing wrong.")),
  name("chimney", t("cheminée,fumée,toit", "chimney,smoke,roof"), t("La fumée écrit quelque chose, puis se ravise.", "The smoke writes something, then thinks better of it.")),
  name("deckchair", t("transat,chaise longue,couverture", "deckchair,blanket,lounger"), t("Il faut vingt minutes dans le noir pour que les étoiles arrivent. Après, elles restent.", "It takes twenty minutes in the dark for the stars to come. After that, they stay."), MEMORY),
  name("sign", t("enseigne,néon,lettres", "sign,neon,letters"), t("Une lettre est grillée. Depuis, tout le quartier prononce le mot sans elle.", "One letter has burnt out. Since then, the whole neighbourhood says the word without it.")),
  name("lyra", t("Lyre,constellation,étoiles,Véga,étoile", "Lyra,constellation,stars,Vega,star"), t("Quatre étoiles dessinent un petit parallélogramme. Tout près, un autre point brille assez fort pour lire.", "Four stars draw a small parallelogram. Right beside it, another dot is bright enough to read by."), MEMORY),
]

/** Where things are in a wide window and in a tall one, and how big they are in the tall one. */
const FLOOR = 0.75
const LAYOUT: Record<string, { wide: Vec; tall: Vec; size: number }> = {
  telescope: { wide: [2.75, FLOOR, 2], tall: [0.12, FLOOR, 2], size: 0.74 },
  deckchair: { wide: [-2.35, FLOOR, 2.9], tall: [-1.02, FLOOR, 3], size: 0.55 },
  chimney: { wide: [6.5, FLOOR, -1], tall: [1.62, FLOOR, -1], size: 0.62 },
  antenna: { wide: [-9.5, 1.75, -6], tall: [-2.45, 2.2, -6], size: 0.48 },
  tram: { wide: [-0.9, 1.25, -10], tall: [0.2, 1.42, -10], size: 0.54 },
  sign: { wide: [6, 4.2, -14], tall: [2.05, 4.75, -14], size: 0.5 },
  neighbour: { wide: [-6.7, 7.1, -16], tall: [-1.35, 5.2, -16], size: 0.56 },
  saucer: { wide: [1.4, 11.2, -30], tall: [0.9, 9.1, -30], size: 0.6 },
  lyra: { wide: [39.5, 25.6, -110], tall: [12.4, 21.9, -110], size: 0.66 },
  moon: { wide: [-51.5, 27, -120], tall: [-13, 23.6, -120], size: 0.72 },
}

const NOISE = `
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y); }
float cloud(vec2 p) { float sum = 0.0, size = 0.5; for (int i = 0; i < 5; i++) { sum += noise(p) * size; p = p * 2.03 + 7.1; size *= 0.5; } return sum; }`

/** What there is outside the window: roofs, at night. */
function build(): World {
  const world = new World()
  world.bloom = 0.42
  Object.assign(world.view, { fov: 40, sway: 0.7, wide: 1.5, tall: 0.46, near: 0.02, far: 900 })
  world.view.position.set(0, 3, 14)
  world.view.target.set(0, 3, 0)
  world.view.entry = { position: new THREE.Vector3(0, 3.1, 18), target: new THREE.Vector3(0, 3, 0) }

  const haze = new THREE.FogExp2(0x1a1c38, 0.011)
  world.scene.fog = haze
  const ambient = new THREE.HemisphereLight(0x8fa6e8, 0x3a2620, 0.75)
  world.scene.add(ambient)
  const moonlight = new THREE.DirectionalLight(0xbcd0ff, 1.7)
  moonlight.position.set(-14, 20, 13)
  moonlight.castShadow = true
  Object.assign(moonlight.shadow.camera, { left: -16, right: 14, top: 12, bottom: -14, near: 1, far: 70 })
  moonlight.shadow.mapSize.set(2048, 2048)
  moonlight.shadow.bias = -0.0015
  moonlight.shadow.normalBias = 0.03
  world.scene.add(moonlight, moonlight.target)

  const cloth = grain(31, 70, 6, true)
  const rough = grain(32, 90, 3)

  // The sky

  const sky = { uTime: { value: 0 }, uDay: { value: 0 }, uStars: { value: 0.12 } }
  const dome = new THREE.Mesh(new THREE.SphereGeometry(420, 48, 32), new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: sky,
    vertexShader: "varying vec3 vWay; void main() { vWay = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `varying vec3 vWay; uniform float uTime, uDay, uStars; ${NOISE}
float starsAt(vec2 p, float share) {
  vec2 cell = floor(p); float seed = hash(cell);
  vec2 spot = cell + 0.2 + 0.6 * vec2(hash(cell + 3.7), hash(cell + 9.1));
  float isThere = smoothstep(seed - 0.05, seed + 0.05, share);
  float size = 0.03 + 0.07 * pow(hash(cell + 5.5), 6.0);
  return isThere * smoothstep(size, 0.0, distance(p, spot)) * (0.55 + 0.45 * sin(uTime * (1.0 + seed * 2.0) + seed * 40.0));
}
void main() {
  vec3 way = normalize(vWay); float high = way.y;
  vec2 p = vec2(atan(way.x, -way.z), asin(way.y));
  vec3 color = mix(vec3(0.028, 0.034, 0.085), vec3(0.006, 0.009, 0.03), smoothstep(0.0, 0.5, high));
  color += vec3(0.26, 0.12, 0.09) * exp(-max(high, 0.0) * 9.0) * smoothstep(-0.05, 0.01, high) * (0.7 + 0.5 * cloud(p * 5.0 + uTime * 0.01));
  float band = exp(-pow((p.y - 0.36 - p.x * 0.42) * 5.0, 2.0));
  color += vec3(0.09, 0.08, 0.17) * band * smoothstep(0.3, 0.85, cloud(p * 6.0 + 3.0)) * uStars;
  float share = uStars * (0.3 + band * 0.5);
  color += vec3(0.8, 0.88, 1.0) * (starsAt(p * 34.0, share) + starsAt(p * 61.0 + 17.0, share) * 0.6) * smoothstep(0.02, 0.2, high);
  float veil = smoothstep(0.5, 0.85, cloud(vec2(p.x * 2.4 - uTime * 0.012, p.y * 9.0)));
  color = mix(color, vec3(0.06, 0.055, 0.1) + vec3(0.12, 0.06, 0.05) * exp(-max(high, 0.0) * 6.0), veil * 0.5);
  gl_FragColor = vec4(color * (0.3 + 1.05 * uDay), 1.0);
  #include <colorspace_fragment>
}`,
  }))
  dome.renderOrder = -10
  world.scene.add(dome)

  // The city that sleeps

  const facade = (seed: number, wall: string): { map: THREE.Texture; lights: THREE.Texture } => {
    const columns = 5
    const rows = 12
    const each = (draw: (x: number, y: number, chance: number) => void): void => {
      const random = createRandom(seed)
      for (let row = 0; row < rows; row++) for (let column = 0; column < columns; column++) draw(22 + column * 46, 18 + row * 41, random())
    }
    const map = paint(256, 512, (c) => {
      c.fillStyle = wall
      c.fillRect(0, 0, 256, 512)
      for (let row = 0; row <= rows; row++) {
        c.fillStyle = "rgba(0,0,0,.25)"
        c.fillRect(0, 9 + row * 41, 256, 3)
        c.fillStyle = "rgba(255,255,255,.14)"
        c.fillRect(0, 6 + row * 41, 256, 3)
      }
      each((x, y, chance) => {
        c.fillStyle = "rgba(255,255,255,.2)"
        c.fillRect(x - 3, y - 3, 28, 34)
        c.fillStyle = "#1a2032"
        c.fillRect(x, y, 22, 29)
        c.fillStyle = chance > 0.5 ? "rgba(90,110,140,.55)" : "rgba(0,0,0,0)"
        c.fillRect(x - 11, y - 1, 9, 31)
        c.fillRect(x + 24, y - 1, 9, 31)
        c.strokeStyle = "rgba(210,205,200,.5)"
        c.strokeRect(x + 0.5, y + 0.5, 21, 28)
        c.fillStyle = "rgba(210,205,200,.5)"
        c.fillRect(x + 10, y, 2, 29)
      })
    })
    const lights = paint(256, 512, (c) => {
      c.fillStyle = "#000"
      c.fillRect(0, 0, 256, 512)
      each((x, y, chance) => {
        if (chance > 0.055) return
        c.fillStyle = chance > 0.03 ? "#ffb765" : "#8fc0ff"
        c.fillRect(x + 1, y + 1, 9, 27)
        c.fillRect(x + 12, y + 1, 9, 27)
      })
    })
    return { map, lights }
  }
  /** A slope on each side, windows in it, and a few chimney pots. The top of the wall is at zero. */
  const attic = (width: number, depth: number, height: number): THREE.BufferGeometry => {
    const roof = new THREE.BoxGeometry(width + 0.3, height, depth + 0.3, 1, 3, 1)
    const { position } = roof.attributes
    for (let i = 0; i < position.count; i++) {
      const u = position.getY(i) / height + 0.5
      const inset = [0, 0.2, 0.34, 0.95][Math.round(u * 3)]
      position.setXYZ(i, position.getX(i) - Math.sign(position.getX(i)) * inset, [0, 0.42, 0.78, 1][Math.round(u * 3)] * height, position.getZ(i) - Math.sign(position.getZ(i)) * inset)
    }
    const flat = roof.toNonIndexed()
    flat.computeVertexNormals()
    const pots = [-0.36, 0.38].flatMap((x) => [
      new THREE.BoxGeometry(width * 0.16, height * 1.1, 0.5).toNonIndexed().translate(width * x, height * 0.95, -depth * 0.12),
      ...[-0.05, 0, 0.05].map((dx) => new THREE.CylinderGeometry(0.09, 0.12, 0.42, 8).toNonIndexed().translate(width * (x + dx), height * 1.5 + 0.2, -depth * 0.12)),
    ])
    return mergeGeometries([flat, ...pots])
  }
  const random = createRandom(512)
  const [DEEP, WALL] = [6, 24]
  for (const [kind, wall] of ["#8d8791", "#7d6f72", "#6f7688"].entries()) {
    const { map, lights } = facade(60 + kind, wall)
    const width = [7, 9, 5.5][kind]
    const places = Array.from({ length: 34 }, (_, i) => {
      const z = -25 - ((i + random()) / 34) * 78
      const half = (14 - z) * 0.364
      return placeAt([(random() - 0.5) * half * 4.4, 3 + (-0.2 + random() * 0.2) * half, z], [0, (random() - 0.5) * 0.5, 0], 0.9 + random() * 0.5)
    })
    for (const [geometry, look] of [
      [new THREE.BoxGeometry(width, WALL, DEEP).translate(0, -WALL / 2, 0), { color: 0xffffff, map, emissive: 0xffffff, emissiveMap: lights, glow: 2.2, roughness: 1 }],
      [attic(width, DEEP, 1.7), { color: 0x4d586c, roughness: 0.6, metalness: 0.3 }],
    ] as [THREE.BufferGeometry, Matter][]) {
      const mesh = new THREE.InstancedMesh(geometry, world.matter(look), places.length)
      places.forEach((matrix, i) => mesh.setMatrixAt(i, matrix))
      mesh.computeBoundingSphere()
      world.scene.add(mesh)
    }
  }

  // The terrace

  const zinc = { color: 0x68778e, roughness: 0.45, metalness: 0.55, bump: rough, bumpScale: 0.6 }
  world.set(new THREE.PlaneGeometry(44, 24).rotateX(-Math.PI / 2), zinc, [0, FLOOR, 10.2])
  const ridge = box(0.05, 0.07, 24, 0.02)
  for (let i = -15; i <= 15; i++) world.set(ridge, zinc, [i * 1.32 + 0.5, FLOOR + 0.03, 10.2])
  const stone = { color: 0x9a94a0, roughness: 0.95, bump: rough }
  world.set(box(44, 0.34, 0.34, 0.03), stone, [0, FLOOR + 0.15, -1.75])
  world.set(box(44, 0.07, 0.48, 0.03), stone, [0, FLOOR + 0.35, -1.75])
  world.set(box(44, 9, 0.3, 0.02), stone, [0, FLOOR - 4.6, -1.75])

  /** What a thing stands on follows it. */
  const supports = new Map<string, THREE.Group>()
  const under = (key: string, geometry: THREE.BufferGeometry, look: Matter, at: Vec = [0, 0, 0], turn: Vec = [0, 0, 0]): THREE.Mesh => {
    if (!supports.has(key)) {
      const group = new THREE.Group()
      supports.set(key, group)
      world.scene.add(group)
    }
    const mesh = world.set(geometry, look, at, turn)
    supports.get(key)!.add(mesh)
    return mesh
  }

  const brass = { color: 0xd8a24c, metalness: 0.85, roughness: 0.28 }
  const steel = { color: 0x9aa3b4, metalness: 0.8, roughness: 0.4 }
  const wood = { color: 0x9c6136, roughness: 0.6, bump: rough }
  const black = { color: 0x23222c, roughness: 0.6 }

  // The telescope

  const telescope = world.thing("telescope", { at: LAYOUT.telescope.wide, pool: 4, reach: 2.6, anchor: [0.75, 0.55, 0.5], heart: [0, 1.5, 0] })
  const barrel = new THREE.Group()
  barrel.position.copy(PIVOT)
  barrel.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), AIM)
  telescope.group.add(barrel)
  telescope.add(turned([[0, -0.62], [0.09, -0.62], [0.15, -0.56], [0.15, 0.62], [0.165, 0.64], [0.165, 0.7], [0.19, 0.71], [0.19, 1.12], [0.2, 1.13], [0.2, 1.17], [0.17, 1.17], [0.17, 0.8]], 44), { color: 0xe9e4d8, roughness: 0.35, metalness: 0.1, isDoubleSided: true }, [0, 0, 0], [0, 0, 0], barrel)
  for (const [at, radius, height] of [[-0.55, 0.162, 0.09], [-0.12, 0.162, 0.07], [0.2, 0.162, 0.07], [0.66, 0.178, 0.09], [1.12, 0.208, 0.06]]) telescope.add(rod(radius, radius, height, 40), brass, [0, at, 0], [0, 0, 0], barrel)
  telescope.add(turned([[0.075, -0.62], [0.075, -0.92], [0.09, -0.93], [0.09, -0.98], [0.052, -0.99], [0.052, -1.08], [0.078, -1.1], [0.078, -1.19], [0.05, -1.2], [0.045, -1.14], [0, -1.14]], 36), { ...brass, isDoubleSided: true }, [0, 0, 0], [0, 0, 0], barrel)
  const eye = telescope.matter({ color: 0x0a1030, emissive: 0x6f9bff, glow: 1.4, roughness: 0.1 })
  telescope.add(new THREE.CircleGeometry(0.044, 28).rotateX(Math.PI / 2), eye, [0, -1.145, 0], [0, 0, 0], barrel)
  telescope.add(new THREE.CircleGeometry(0.17, 36).rotateX(-Math.PI / 2), { color: 0x1c2a52, metalness: 0.6, roughness: 0.05 }, [0, 0.95, 0], [0, 0, 0], barrel)
  for (const side of [-1, 1]) telescope.add(rod(0.045, 0.045, 0.05, 20), black, [side * 0.12, -0.78, 0], [0, 0, Math.PI / 2], barrel)
  telescope.add(rod(0.014, 0.014, 0.24, 10), brass, [0, -0.78, 0], [0, 0, Math.PI / 2], barrel)
  // The small one on its back
  telescope.add(turned([[0.02, -0.34], [0.03, -0.34], [0.03, -0.24], [0.022, -0.23], [0.026, 0.16], [0.042, 0.2], [0.042, 0.3], [0.03, 0.3]], 20), { ...black, isDoubleSided: true }, [0, -0.2, 0.235], [0, 0, 0], barrel)
  for (const y of [-0.34, -0.1]) telescope.add(box(0.03, 0.03, 0.09, 0.008), brass, [0, y, 0.18], [0, 0, 0], barrel)
  // What holds it
  telescope.add(turned([[0, 1.3], [0.11, 1.3], [0.12, 1.24], [0.06, 1.2], [0.06, 1.08], [0.15, 1.05], [0.15, 0.98], [0, 0.98]], 32), brass)
  const across = new THREE.Vector3(-AIM.z, 0, AIM.x).normalize()
  for (const side of [-1, 1]) telescope.add(tube([[across.x * side * 0.05, 1.24, across.z * side * 0.05], [across.x * side * 0.19, 1.34, across.z * side * 0.19], [across.x * side * 0.19, 1.63, across.z * side * 0.19]], 0.03, 10), brass)
  telescope.add(rod(0.04, 0.04, 0.46, 16), brass, PIVOT.toArray() as Vec, [0, Math.atan2(across.x, across.z), 0]).rotation.set(Math.PI / 2, 0, -Math.atan2(across.x, across.z), "XYZ")
  for (let i = 0; i < 3; i++) {
    const angle = 0.5 + (i * Math.PI * 2) / 3
    const foot = new THREE.Vector3(Math.sin(angle) * 0.62, 0, Math.cos(angle) * 0.62)
    for (const side of [-1, 1]) {
      const [dx, dz] = [Math.cos(angle) * side, -Math.sin(angle) * side]
      telescope.add(tube([[foot.x * 0.16 + dx * 0.07, 1.03, foot.z * 0.16 + dz * 0.07], [foot.x * 0.7 + dx * 0.035, 0.38, foot.z * 0.7 + dz * 0.035]], 0.022, 8), wood)
    }
    telescope.add(tube([[foot.x * 0.5, 0.62, foot.z * 0.5], [foot.x, 0.02, foot.z]], 0.026, 8), wood)
    telescope.add(rod(0.03, 0.02, 0.07, 12), brass, [foot.x, 0.03, foot.z])
    telescope.add(tube([[0, 0.6, 0], [foot.x * 0.52, 0.6, foot.z * 0.52]], 0.01, 6), steel)
  }
  telescope.add(turned([[0, 0.61], [0.17, 0.61], [0.19, 0.64], [0.19, 0.6], [0, 0.59]], 30), { ...brass, isDoubleSided: true })
  // Across the street, somebody had the same idea
  const rival = new THREE.Group()
  // Too far for the light of this one: it has its own, at the same time.
  const watch = { uLit: telescope.reveal.uLit, uOrigin: { value: new THREE.Vector3() }, uReach: { value: 3 }, uTint: telescope.reveal.uTint }
  telescope.group.add(rival)
  rival.rotation.y = -0.34
  telescope.add(turned([[0.12, -0.7], [0.14, -0.2], [0.2, 0.1], [0.27, 0.12], [0.27, 0.42], [0.24, 0.42], [0.22, 0.2]], 30).rotateX(Math.PI / 2), world.matter({ color: 0xd8d2dc, roughness: 0.4, metalness: 0.3, isDoubleSided: true }, watch), [0, 0.14, 0], [0, 0, 0], rival)
  for (const [x, z] of [[-0.42, 0.1], [0.42, 0.1], [0, -0.4]]) telescope.add(tube([[0, 0.02, -0.05], [x, -0.95, z]], 0.035, 7), world.matter(wood, watch), [0, 0, 0], [0, 0, 0], rival)
  const stare = world.matter({ color: 0x18244a, emissive: 0x7fa6ff, glow: 0.3, roughness: 0.05, metalness: 0.4 }, watch)
  telescope.add(new THREE.CircleGeometry(0.225, 32), stare, [0, 0.14, 0.24], [0, 0, 0], rival)
  let notice = 0
  telescope.touch = () => {
    notice = 1
    playTone({ frequency: 1318, duration: 1.4, gain: 0.07 })
    setTimeout(playTone, 130, { frequency: 1975, duration: 1.8, gain: 0.05 })
  }
  telescope.update = (dt, time) => {
    notice *= Math.exp(-dt * 1.6)
    stare.emissiveIntensity = 0.3 + Math.max(0, Math.sin(time * 0.8)) ** 24 * 7 + notice * 9
    eye.emissiveIntensity = 1.2 + Math.sin(time * 1.1) * 0.4 + telescope.opening * 3
  }

  // The deckchair

  const deckchair = world.thing("deckchair", { at: LAYOUT.deckchair.wide, turn: 0.42, pool: 3.2, reach: 2.4, anchor: [0.1, 0.02, 0.9], heart: [0, 0.5, 0] })
  const sag = new THREE.CatmullRomCurve3([[-0.98, 1.16], [-0.72, 0.8], [-0.4, 0.48], [0, 0.31], [0.4, 0.34], [0.74, 0.52]].map(([x, y]) => new THREE.Vector3(x, y, 0)))
  for (const side of [-1, 1]) {
    const z = side * 0.4
    deckchair.add(tube([[-1, 1.19, z], [0.92, 0.04, z]], 0.032, 8), wood)
    deckchair.add(tube([[-0.82, 0.04, z * 0.88], [0.76, 0.55, z * 0.88]], 0.032, 8), wood)
    deckchair.add(tube([[-0.42, 0.84, z * 1.08], [-0.95, 0.1, z * 1.08]], 0.024, 8), wood)
    deckchair.add(rod(0.03, 0.03, 0.04, 14), brass, [0.02, 0.58, z * 1.1], [Math.PI / 2, 0, 0])
  }
  for (const [x, y, wide] of [[-1, 1.19, 0.92], [0.76, 0.55, 0.8], [0.92, 0.04, 0.88], [-0.82, 0.04, 0.8], [-0.95, 0.1, 0.92]]) deckchair.add(rod(0.026, 0.026, wide, 12), wood, [x, y, 0], [Math.PI / 2, 0, 0])
  const stripes = paint(256, 64, (c) => {
    for (let i = 0; i < 8; i++) {
      c.fillStyle = i % 2 ? "#efe4cc" : "#2f6f8f"
      c.fillRect(i * 32, 0, 32, 64)
    }
  })
  const sling = deckchair.add(mould(new THREE.PlaneGeometry(0.68, 1, 10, 40), (p) => {
    const at = sag.getPointAt(0.5 - p.y)
    p.set(at.x, at.y - (1 - (p.x / 0.34) ** 2) * 0.035, p.x)
  }), { color: 0xffffff, map: stripes, bump: cloth, roughness: 1, isDoubleSided: true })
  // Left as it was when somebody went back in
  const plaid = paint(256, 256, (c) => {
    c.fillStyle = "#8c2f34"
    c.fillRect(0, 0, 256, 256)
    for (const [at, wide, ink] of [[20, 34, "rgba(24,30,58,.62)"], [150, 34, "rgba(24,30,58,.62)"], [84, 8, "rgba(240,205,130,.75)"], [214, 8, "rgba(240,205,130,.75)"]] as const) {
      c.fillStyle = ink
      c.fillRect(at, 0, wide, 256)
      c.fillRect(0, at, 256, wide)
    }
  })
  plaid.repeat.set(2, 2)
  const drape = (across: number, along: number): Vec => {
    // Over the seat, then down the side that faces us
    const at = sag.getPointAt(0.42 + along * 0.56)
    const over = Math.max(0, across - 0.62) / 0.38
    const fold = Math.sin(along * 17 + across * 3) * 0.022 + Math.sin(along * 7 - across * 9) * 0.02
    return [at.x + fold * over * 1.4 + 0.02 * Math.sin(across * 11), at.y + 0.045 + fold * (1 - over) + Math.sin(Math.min(1, across / 0.62) * Math.PI) * 0.03 - over * 0.36, -0.33 + Math.min(across, 0.62) * 1.24 + over * 0.05 + fold * over * 2.2]
  }
  deckchair.add(mould(new THREE.PlaneGeometry(1, 1, 44, 60), (p) => p.set(...drape(p.x + 0.5, p.y + 0.5))), { color: 0xffffff, map: plaid, bump: cloth, bumpScale: 2, roughness: 1, isDoubleSided: true })
  deckchair.many(rod(0.006, 0.004, 0.08, 5), { color: 0xe8c98a, roughness: 1, isInkless: true }, Array.from({ length: 46 }, (_, i) => {
    const [x, y, z] = drape(1, i / 45)
    return placeAt([x, y - 0.035, z], [0.1 * Math.sin(i * 3), 0, 0.15 * Math.sin(i * 5)])
  }))
  // Something hot, and a red light that spares the eyes
  deckchair.add(turned([[0, 0], [0.085, 0], [0.09, 0.02], [0.09, 0.32], [0.07, 0.36], [0.07, 0.38], [0.078, 0.38], [0.078, 0.47], [0.06, 0.49], [0, 0.49]], 30), { color: 0x3f7a5a, roughness: 0.3, metalness: 0.5 }, [0.62, 0, 0.72])
  deckchair.add(turned([[0, 0.01], [0.05, 0.01], [0.062, 0.1], [0.056, 0.1], [0.046, 0.02]], 24), { ...steel, isDoubleSided: true }, [0.84, 0, 0.78])
  const torch = deckchair.matter({ color: 0x3a0508, emissive: 0xff2a1a, glow: 1.4 })
  deckchair.add(rod(0.035, 0.03, 0.2, 16), black, [0.32, 0.035, 0.86], [0, 0.5, Math.PI / 2])
  deckchair.add(rod(0.034, 0.034, 0.012, 16), torch, [0.225, 0.035, 0.912], [0, 0.5, Math.PI / 2])
  const ember = new THREE.PointLight(0xff3a20, 0, 2.2, 1.6)
  ember.position.set(0.1, 0.14, 0.98)
  deckchair.group.add(ember)
  const steam = [0, 1, 2].map(() => {
    const matter = deckchair.matter({ color: 0xcfd6ee, opacity: 0.18, roughness: 1 })
    return { matter, puff: deckchair.add(ball(0.035, 12), matter) }
  })
  let creak = 0
  deckchair.touch = () => {
    creak = 1
    playNoise({ frequency: 420, duration: 0.35, gain: 0.05, q: 9 })
  }
  deckchair.update = (dt, time, lit) => {
    creak *= Math.exp(-dt * 2.4)
    sling.position.y = -Math.abs(Math.sin(creak * 9)) * creak * 0.05
    ember.intensity = lit * 1.5
    steam.forEach(({ puff, matter }, i) => {
      const u = (time * 0.24 + i / 3) % 1
      puff.position.set(0.84 + Math.sin(time * 0.9 + i * 2) * 0.03 * u, 0.12 + u * 0.4, 0.78)
      puff.scale.set(0.5 + u, 1 + u * 1.6, 0.5 + u)
      matter.opacity = 0.07 * Math.sin(u * Math.PI)
    })
  }

  // The chimney

  const chimney = world.thing("chimney", { at: LAYOUT.chimney.wide, turn: -0.35, pool: 4.2, reach: 4.4, anchor: [-0.1, 0.55, 0.6], heart: [0, 1.6, 0] })
  const bricks = paint(256, 256, (c) => {
    const random = createRandom(91)
    c.fillStyle = "#a89b92"
    c.fillRect(0, 0, 256, 256)
    for (let row = 0; row < 16; row++) for (let i = -1; i < 6; i++) {
      c.fillStyle = `hsl(${8 + random() * 14} ${34 + random() * 18}% ${28 + random() * 15}%)`
      c.fillRect(i * 48 + (row % 2) * 24 + 2, row * 16 + 2, 44, 12)
    }
  })
  bricks.repeat.set(1.5, 2)
  const brick = { color: 0xffffff, map: bricks, bump: bricks, bumpScale: 2, roughness: 0.95 }
  chimney.add(new THREE.BoxGeometry(1.5, 1.8, 0.75), brick, [0, 0.9, 0])
  chimney.add(new THREE.BoxGeometry(1.64, 0.13, 0.89), brick, [0, 1.6, 0])
  chimney.add(box(1.76, 0.12, 1, 0.03), stone, [0, 1.84, 0])
  chimney.add(mould(new THREE.BoxGeometry(1.74, 0.34, 1), (p) => p.y > 0 && p.set(p.x * 0.88, p.y, p.z * 0.78)), zinc, [0, 0.16, 0])
  const clay = { color: 0xb8623c, roughness: 0.9, bump: rough, isDoubleSided: true }
  for (const [x, size] of [[-0.5, 0.92], [0, 1.12]]) chimney.add(turned([[0.19, 0], [0.17, 0.08], [0.13, 0.5], [0.13, 0.56], [0.17, 0.58], [0.17, 0.66], [0.12, 0.66], [0.11, 0.3]].map(([r, y]) => [r, y * size]), 30), clay, [x, 1.9, 0])
  // The third one wears a hat that turns with the wind
  chimney.add(rod(0.12, 0.13, 0.4, 24), steel, [0.52, 2.08, 0])
  const cowl = new THREE.Group()
  cowl.position.set(0.52, 2.32, 0)
  chimney.group.add(cowl)
  chimney.add(mould(new THREE.SphereGeometry(0.2, 26, 14, 0, Math.PI * 1.35, 0, Math.PI * 0.62), (p) => (p.y *= 1.25)), { ...steel, isDoubleSided: true }, [0, 0, 0], [0, 0, 0], cowl)
  chimney.add(slab([[0, 0], [0.34, 0.05], [0.36, 0.26], [0, 0.18]], 0.012, 0.003), steel, [0.1, 0.1, 0], [0, 0, 0], cowl)
  const words = paint(512, 256, (c) => {
    c.fillStyle = "#000"
    c.fillRect(0, 0, 512, 256)
    c.fillStyle = "#fff"
    c.textAlign = "center"
    c.font = "italic 600 168px Georgia, 'Times New Roman', serif"
    c.fillText(t("reste", "stay"), 256, 178, 480)
  }, false)
  const breath = { uTime: { value: 0 }, uDoubt: { value: 0 }, uLit: chimney.reveal.uLit, uWords: { value: words } }
  const smoke = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 3.3), new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    fog: false,
    uniforms: breath,
    vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `varying vec2 vUv; uniform float uTime, uDoubt, uLit; uniform sampler2D uWords; ${NOISE}
void main() {
  vec2 p = vUv; float up = p.y;
  vec2 drift = vec2(cloud(p * 5.0 - vec2(0.0, uTime * 0.35)), cloud(p * 5.0 + vec2(8.0, -uTime * 0.35))) - 0.48;
  float middle = 0.36 + sin(up * 7.0 - uTime * 0.9) * 0.05 * up + up * 0.12;
  float thick = 0.03 + up * 0.13;
  float plume = smoothstep(thick, 0.0, abs(p.x - middle + drift.x * 0.16)) * smoothstep(0.62, 0.3, up) * smoothstep(0.0, 0.05, up) * (0.35 + cloud(p * vec2(9.0, 6.0) - vec2(0.0, uTime * 0.8)));
  vec2 spot = (p - vec2(0.02, 0.5)) / vec2(0.96, 0.42) + drift * mix(0.09, 1.5, uDoubt) + vec2(0.0, -uDoubt * 0.35);
  vec2 inside = step(vec2(0.0), spot) * step(spot, vec2(1.0));
  float written = 0.0;
  for (int i = -2; i <= 2; i++) written += texture2D(uWords, spot + vec2(float(i) * 0.006, float(i * i) * 0.004)).r * 0.2;
  written *= inside.x * inside.y * (0.55 + 0.7 * cloud(p * 14.0 - uTime * 0.2)) * (1.0 - uDoubt * uDoubt);
  float haze = smoothstep(0.42, 0.0, distance(p, vec2(0.52, 0.7))) * cloud(p * 6.0 - vec2(0.0, uTime * 0.3)) * (0.2 + uDoubt * 0.35);
  gl_FragColor = vec4(mix(vec3(0.62, 0.66, 0.82), vec3(0.95, 0.93, 0.98), written), clamp(plume * 0.75 + written * 0.95 + haze * 0.6, 0.0, 1.0) * uLit);
}`,
  }))
  smoke.position.set(0.42, 4, 0.1)
  smoke.rotation.y = 0.35
  chimney.group.add(smoke)
  let writing = 4
  chimney.touch = () => {
    writing = 4
    playNoise({ frequency: 260, duration: 1.4, gain: 0.07, q: 0.8 })
  }
  chimney.update = (dt, time, lit) => {
    if (lit > 0) writing += dt
    breath.uTime.value = time
    // It takes its time to write, hardly any to regret.
    const u = (writing % 13) / 13
    breath.uDoubt.value = 1 - THREE.MathUtils.smoothstep(u, 0.22, 0.46) * (1 - THREE.MathUtils.smoothstep(u, 0.74, 0.9))
    cowl.rotation.y = Math.sin(time * 0.35) * 0.9 + Math.sin(time * 1.3) * 0.14
  }

  // The antenna

  const antenna = world.thing("antenna", { at: LAYOUT.antenna.wide, turn: 0.2, pool: 5, reach: 5, anchor: [0.2, -0.45, 0.8], heart: [0.2, 1.6, 0] })
  antenna.add(rod(0.045, 0.055, 3.5, 14), steel, [0, 1.6, 0])
  antenna.add(tube([[-1.15, 3.12, 0], [1.25, 3.12, 0]], 0.03, 8), steel)
  for (let i = 0; i < 10; i++) antenna.add(rod(0.016, 0.016, 1.25 - i * 0.075, 7), steel, [-1.05 + i * 0.245, 3.12, 0], [Math.PI / 2 - 0.5, 0, 0])
  antenna.add(tube([[-0.85, 2.78, 0], [-1.05, 3.12, 0], [-0.85, 3.46, 0]], 0.02, 6), steel)
  for (const [x, z] of [[-1.3, 0.3], [1.4, 0.5], [0.1, -1.2]]) antenna.add(tube([[0, 2.7, 0], [x, 0.02, z]], 0.008, 5), steel)
  const dish = new THREE.Group()
  dish.position.set(0.2, 1.62, 0.12)
  dish.rotation.set(-0.5, 0.75, 0)
  antenna.group.add(dish)
  antenna.add(turned([[0, 0.02], [0.3, 0.05], [0.6, 0.15], [0.86, 0.31], [0.89, 0.31], [0.89, 0.28], [0.6, 0.1], [0, -0.03]], 44).rotateX(Math.PI / 2), { color: 0xdcd8d2, roughness: 0.55, bump: rough, bumpScale: 0.4, isDoubleSided: true }, [0, 0, 0], [0, 0, 0], dish)
  for (const [x, y] of [[0, -0.86], [-0.7, 0.4], [0.7, 0.4]]) antenna.add(tube([[x, y, 0.3], [0, 0, 1.02]], 0.014, 6), steel, [0, 0, 0], [0, 0, 0], dish)
  antenna.add(turned([[0, 0.1], [0.07, 0.1], [0.08, 0.04], [0.06, -0.12], [0, -0.12]], 20).rotateX(Math.PI / 2), black, [0, 0, 1.04], [0, 0, 0], dish)
  const lamp = antenna.matter({ color: 0x40080a, emissive: 0xff3020, glow: 2 })
  antenna.add(ball(0.06, 16), lamp, [0, 3.42, 0])
  // Ones and zeros come in. Nobody has written back yet.
  const bits = antenna.many(box(0.05, 0.05, 0.1, 0.02), { color: 0, emissive: 0x7dffd0, glow: 2.4, isInkless: true }, Array.from({ length: 26 }, () => new THREE.Matrix4()))
  bits.frustumCulled = false
  const message = createRandom(1977)
  const isOne = Array.from({ length: 26 }, () => message() > 0.5)
  dish.add(bits)
  let received = 0
  antenna.touch = () => {
    received = 1
    for (let i = 0; i < 9; i++) setTimeout(playTone, i * 95, { frequency: isOne[i] ? 1244 : 830, duration: 0.09, gain: 0.05, type: "square" })
  }
  antenna.update = (dt, time, lit) => {
    received *= Math.exp(-dt * 0.8)
    lamp.emissiveIntensity = 0.3 + (time % 1.6 < 0.24 ? 4 : 0) + received * 4
    for (let i = 0; i < isOne.length; i++) {
      const u = 1 - ((time * (0.05 + received * 0.02) + i / isOne.length) % 1)
      const size = lit * Math.min(1, u * 8) * Math.min(1, (1 - u) * 4)
      bits.setMatrixAt(i, placeAt([0, 0, 1.15 + u * 2.9], [0, 0, u * 3], [size, size, size * (isOne[i] ? 2.6 : 0.8)]))
    }
    bits.instanceMatrix.needsUpdate = true
  }
  under("antenna", new THREE.BoxGeometry(5.4, 14, 5), { color: 0x8c8088, roughness: 1, bump: rough }, [-0.6, -8.1, -0.6])
  under("antenna", attic(5.4, 5, 1.15), zinc, [-0.6, -1.15, -0.6])

  // The tram

  const tram = world.thing("tram", { at: LAYOUT.tram.wide, pool: 6, reach: 5.2, anchor: [0, -0.5, 1.2], heart: [0, 0.9, 0.6] })
  const [LONG, WINDOWS] = [6.8, 7]
  const nose = (side: number): [number, number][] => [[side * 3.05, 0.24], [side * 3.36, 0.3], [side * 3.4, 0.62], [side * 3.3, 0.95], [side * 3.02, 1.42], [side * 2.8, 1.52]]
  const profile = [...nose(1), ...nose(-1).reverse()]
  const span = (i: number): number => -2.55 + (i * 5.1) / (WINDOWS - 1)
  const frame = (x: number, wide: number, low: number, high: number): [number, number][] => [[x - wide / 2, low], [x + wide / 2, low], [x + wide / 2, high], [x - wide / 2, high]]
  tram.add(slab(profile, 1, 0.06, Array.from({ length: WINDOWS }, (_, i) => frame(span(i), 0.72, 0.66, 1.38))), { color: 0xe8e2d2, roughness: 0.35, metalness: 0.15 }, [0, 0, -0.5])
  tram.add(slab([[-3.42, 0.3], [3.42, 0.3], [3.44, 0.54], [-3.44, 0.54]], 1.03, 0.05), { color: 0xb3342f, roughness: 0.35, metalness: 0.2 }, [0, 0, -0.515])
  tram.add(box(LONG - 1, 0.12, 0.8, 0.04), black, [0, 1.63, 0])
  for (const side of [-1, 1]) {
    tram.add(mould(new THREE.PlaneGeometry(0.8, 0.52, 1, 6), (p) => p.set(side * (3.32 - (p.y + 0.26) * 0.62), 0.92 + p.y + 0.26, p.x)), { color: 0x18203a, roughness: 0.1, metalness: 0.5, isDoubleSided: true })
    tram.add(rod(0.09, 0.09, 0.05, 20), { color: 0xffffff, emissive: side > 0 ? 0xfff0c0 : 0xff3020, glow: 2.2 }, [side * 3.44, 0.5, 0.36], [0, 0, Math.PI / 2])
    for (const x of [-0.45, 0.45]) tram.add(rod(0.2, 0.2, 1, 24), black, [side * 2.1 + x, 0.2, 0], [Math.PI / 2, 0, 0])
  }
  tram.add(tube([[-0.9, 1.7, 0], [-0.2, 2.06, 0], [-0.9, 2.44, 0]], 0.03, 7), steel)
  tram.add(rod(0.022, 0.022, 0.8, 8), steel, [-0.9, 2.45, 0], [Math.PI / 2, 0, 0])
  // Seven windows, seven evenings
  const evenings = paint(896, 128, (c) => {
    const night = (i: number, top: string, low: string, draw: () => void): void => {
      c.save()
      c.translate(i * 128, 0)
      c.beginPath()
      c.rect(0, 0, 128, 128)
      c.clip()
      const wash = c.createLinearGradient(0, 0, 0, 128)
      wash.addColorStop(0, top)
      wash.addColorStop(1, low)
      c.fillStyle = wash
      c.fillRect(0, 0, 128, 128)
      draw()
      c.restore()
    }
    const head = (x: number, y: number, size: number, ink = "#1c1420"): void => {
      c.fillStyle = ink
      c.beginPath()
      c.arc(x, y, size, 0, 7)
      c.fill()
      c.beginPath()
      c.ellipse(x, y + size * 2.9, size * 1.7, size * 1.9, 0, 0, 7)
      c.fill()
    }
    const dot = (x: number, y: number, size: number, ink: string): void => {
      c.fillStyle = ink
      c.beginPath()
      c.arc(x, y, size, 0, 7)
      c.fill()
    }
    // Work that goes on too long
    night(0, "#39507e", "#1d2744", () => (head(48, 62, 15), (c.fillStyle = "#bfe2ff"), c.fillRect(76, 58, 40, 28), c.fillRect(92, 86, 8, 12)))
    // Soup for one
    night(1, "#ffcf7a", "#c9702e", () => (dot(64, 22, 13, "#fff6d0"), head(40, 60, 14), (c.fillStyle = "#5a2a18"), c.fillRect(0, 100, 128, 28), dot(88, 96, 12, "#f6ead2")))
    // Rain
    night(2, "#4a6a74", "#22363f", () => {
      c.strokeStyle = "rgba(210,235,245,.7)"
      c.lineWidth = 3
      for (let i = 0; i < 16; i++) c.beginPath(), c.moveTo((i * 37) % 128, (i * 53) % 110), c.lineTo(((i * 37) % 128) - 7, ((i * 53) % 110) + 20), c.stroke()
      head(64, 74, 12)
      c.fillStyle = "#e4b23c"
      c.beginPath()
      c.arc(64, 60, 36, Math.PI, 0)
      c.fill()
    })
    // Rehearsal
    night(3, "#8b2f6a", "#39123c", () => {
      head(52, 48, 14)
      dot(76, 92, 16, "#f08a3c")
      c.strokeStyle = "#f6cf8a"
      c.lineWidth = 6
      c.beginPath()
      c.moveTo(76, 90)
      c.lineTo(118, 58)
      c.stroke()
    })
    // Everybody is there
    night(4, "#ff8a5a", "#8f2f5a", () => {
      for (let i = 0; i < 7; i++) dot(10 + i * 18, 16 + Math.sin(i * 1.1) * 6, 6, ["#fff2a0", "#9affd0", "#ffb0d8"][i % 3])
      for (const [x, y] of [[24, 62], [54, 54], [84, 60], [112, 56]]) head(x, y, 11)
    })
    // A film
    night(5, "#1b2f66", "#0c1230", () => ((c.fillStyle = "#cfe0ff"), c.fillRect(22, 14, 84, 48), head(48, 88, 11, "#080a18"), head(80, 88, 11, "#080a18")))
    // Nothing planned
    night(6, "#ffe6ae", "#d79a5c", () => ((c.fillStyle = "#7a4a34"), c.fillRect(18, 84, 92, 22), dot(64, 78, 14, "#2a2230"), dot(54, 66, 6, "#2a2230"), dot(74, 66, 6, "#2a2230")))
  })
  const views = Array.from({ length: WINDOWS }, (_, i) => {
    const matter = tram.matter({ color: 0x222222, emissive: 0xffffff, emissiveMap: evenings, glow: 1.1, roughness: 0.2 })
    const flat = new THREE.PlaneGeometry(0.76, 0.76)
    const { uv } = flat.attributes
    for (let k = 0; k < uv.count; k++) uv.setX(k, (i + uv.getX(k)) / WINDOWS)
    tram.add(flat, matter, [span(i), 1.02, 0.47])
    return matter
  })
  const spark = new THREE.PointLight(0x9fd0ff, 0, 8, 1.4)
  spark.position.set(-0.9, 2.5, 0.4)
  tram.group.add(spark)
  let bell = 0
  tram.touch = () => {
    bell = 1
    for (const i of [0, 1]) setTimeout(playTone, i * 210, { frequency: 1568, duration: 0.7, gain: 0.08 })
  }
  let shift = 0
  tram.update = (dt, time, lit) => {
    bell *= Math.exp(-dt * 1.8)
    shift = Math.sin(time * 0.16) * 1.1
    spark.intensity = lit * (bell * 14 * (0.4 + Math.abs(Math.sin(time * 41))) + (Math.sin(time * 0.9) > 0.985 ? 9 : 0))
    views.forEach((matter, i) => (matter.emissiveIntensity = 1 + Math.sin(time * 0.7 + i * 1.7) * 0.18 + bell * 1.2))
  }
  // Its way across the city
  const arches = Array.from({ length: 15 }, (_, i): [number, number][] => {
    const x = (i - 7) * 3.2
    return [[x - 1.15, -9], [x - 1.15, -2.2], ...Array.from({ length: 13 }, (_, k): [number, number] => [x - Math.cos((k / 12) * Math.PI) * 1.15, -2.2 + Math.sin((k / 12) * Math.PI) * 1.15]), [x + 1.15, -9]]
  })
  under("tram", slab([[-24, -9.4], [24, -9.4], [24, -0.1], [-24, -0.1]], 1.8, 0, arches), { color: 0x86808c, roughness: 1, bump: rough }, [0, 0, -0.9])
  under("tram", box(48, 0.12, 2.1, 0.02), stone, [0, -0.08, 0])
  under("tram", box(48, 1.05, 0.2, 0.02), { color: 0x7c7480, roughness: 1, bump: rough }, [0, 0.45, -1])
  for (const z of [-0.36, 0.36]) under("tram", box(48, 0.06, 0.06, 0.01), steel, [0, 0.01, z])
  under("tram", rod(0.012, 0.012, 48, 5), steel, [0, 2.47, 0], [0, 0, Math.PI / 2])
  for (const x of [-12, -5.4, 5.4, 12]) under("tram", tube([[x, 0, -0.9], [x, 2.75, -0.9], [x, 2.85, -0.6], [x, 2.5, 0.05]], 0.045, 7), steel)

  // The neighbours

  const neighbour = world.thing("neighbour", { at: LAYOUT.neighbour.wide, turn: 0.14, pool: 9, reach: 8.5, anchor: [0, -6.1, 1], heart: [0, -2, 1] })
  const [ACROSS, STEP, RISE] = [4, 1.32, 1.5]
  const plaster = { color: 0xc9bba6, roughness: 0.95, bump: rough }
  neighbour.add(new THREE.BoxGeometry(5.9, 15, 3), plaster, [0, -7.5, -1.55])
  neighbour.add(attic(5.9, 3, 1.5), { color: 0x56637a, roughness: 0.5, metalness: 0.4 }, [0, 0.12, -1.55])
  neighbour.add(box(6.15, 0.16, 0.5, 0.03), plaster, [0, 0, 0])
  const [cells, everyWindow] = [[] as Vec[], [] as THREE.Matrix4[]]
  for (let row = 0; row < 4; row++) for (let i = 0; i < ACROSS; i++) cells.push([(i - (ACROSS - 1) / 2) * STEP, -1 - row * RISE, 0])
  for (const [x, y] of cells) everyWindow.push(placeAt([x, y, 0]))
  const outline: [number, number][] = [[-0.36, -0.56], [0.36, -0.56], [0.36, 0.56], [-0.36, 0.56]]
  const pane = (x: number, y: number): [number, number][] => [[x - 0.13, y - 0.21], [x + 0.13, y - 0.21], [x + 0.13, y + 0.21], [x - 0.13, y + 0.21]]
  neighbour.many(slab(outline, 0.05, 0.012, [pane(-0.16, 0.26), pane(0.16, 0.26), pane(-0.16, -0.24), pane(0.16, -0.24)]), { color: 0xf0ebe0, roughness: 0.6 }, everyWindow)
  neighbour.many(box(0.96, 0.08, 0.2, 0.02), plaster, cells.map(([x, y]) => placeAt([x, y - 0.63, 0.06])))
  neighbour.many(box(0.25, 1.16, 0.05, 0.01), { color: 0x4f7480, roughness: 0.8, bump: cloth }, cells.flatMap(([x, y]) => [-1, 1].map((side) => placeAt([x + side * 0.51, y, 0.05], [0, side * -0.25, 0]))))
  neighbour.add(box(5.95, 0.09, 0.16, 0.02), plaster, [0, -0.95 - RISE * 1.5, 0.03])
  // A balcony in the middle, and what grows on it
  neighbour.add(box(2.7, 0.08, 0.55, 0.02), stone, [0, -1.66 - RISE, 0.28])
  neighbour.add(rod(0.025, 0.025, 2.7, 8), black, [0, -1.14 - RISE, 0.53], [0, 0, Math.PI / 2])
  neighbour.many(rod(0.013, 0.013, 0.5, 6), black, Array.from({ length: 19 }, (_, i) => placeAt([-1.3 + i * 0.1444, -1.4 - RISE, 0.53])))
  const dormers = [-1.75, 0, 1.75].map((x) => placeAt([x, 0.82, -0.3]))
  neighbour.many(slab([[-0.42, -0.6], [0.42, -0.6], [0.42, 0.34], [0, 0.66], [-0.42, 0.34]], 0.5, 0.01, [pane(-0.15, -0.14).map(([a, b]): [number, number] => [a, b + 0.02]), pane(0.15, -0.14).map(([a, b]): [number, number] => [a, b + 0.02])]), { color: 0xe4ddd0, roughness: 0.7 }, dormers)
  neighbour.many(slab([[-0.56, 0.26], [0, 0.7], [0.56, 0.26], [0.56, 0.34], [0, 0.8], [-0.56, 0.34]], 0.7, 0.01), { color: 0x56637a, roughness: 0.5, metalness: 0.4 }, dormers)
  neighbour.many(new THREE.PlaneGeometry(0.7, 0.6), { color: 0x182036, roughness: 0.15, metalness: 0.3, isInkless: true }, [-1.75, 0, 1.75].map((x) => placeAt([x, 0.72, 0.05])))
  const inside = paint(256, 256, (c) => {
    const wash = c.createRadialGradient(170, 70, 10, 128, 120, 210)
    wash.addColorStop(0, "#fff3c4")
    wash.addColorStop(0.35, "#ffbf62")
    wash.addColorStop(1, "#a34a1c")
    c.fillStyle = wash
    c.fillRect(0, 0, 256, 256)
    c.fillStyle = "rgba(120,30,24,.8)"
    for (const [x, side] of [[0, 1], [256, -1]]) {
      c.beginPath()
      c.moveTo(x, 0)
      c.lineTo(x + side * 84, 0)
      c.quadraticCurveTo(x + side * 72, 130, x + side * 34, 256)
      c.lineTo(x, 256)
      c.fill()
    }
    c.fillStyle = "#2a1520"
    c.fillRect(164, 92, 8, 90)
    c.beginPath()
    c.moveTo(146, 94)
    c.lineTo(190, 94)
    c.lineTo(180, 60)
    c.lineTo(156, 60)
    c.fill()
  })
  const panes = cells.map((at) => {
    const matter = neighbour.matter({ color: 0x182036, emissive: 0xffffff, emissiveMap: inside, glow: 0, roughness: 0.15, metalness: 0.3 })
    neighbour.add(new THREE.PlaneGeometry(0.68, 1.08), matter, [at[0], at[1], 0.012])
    return matter
  })
  const order = [9, 2, 12, 7, 0, 14, 5, 11, 3, 8, 15, 1, 6, 13, 4, 10]
  let awake = 0
  neighbour.touch = () => {
    awake = Math.floor(awake) + 0.55
    playTone({ frequency: 190, duration: 0.05, gain: 0.12, type: "square" })
  }
  neighbour.update = (dt, _, lit) => {
    if (lit > 0) awake += dt * 0.34
    const [k, u] = [Math.floor(awake), awake % 1]
    // The next one always lights up just before the last one goes out.
    panes.forEach((matter, i) => {
      const goal = i === order[k % order.length] ? (u < 0.88 ? 1 : 0) : i === order[(k + 1) % order.length] && u > 0.62 ? 1 : 0
      matter.emissiveIntensity += (goal * 1.7 - matter.emissiveIntensity) * (1 - Math.exp(-dt * 14))
    })
  }

  // The sign

  const sign = world.thing("sign", { at: LAYOUT.sign.wide, turn: -0.12, pool: 7, reach: 6.5, anchor: [0, -0.62, 1.2], heart: [0, 1.4, 0.4] })
  type Stroke = [number, number][]
  const shapesOf: Record<string, Stroke[]> = {
    H: [[[0, 0], [0, 1.7]], [[1, 0], [1, 1.7]], [[0, 0.85], [1, 0.85]]],
    O: [Array.from({ length: 33 }, (_, i): [number, number] => [0.5 + Math.sin((i / 32) * Math.PI * 2) * 0.55, 0.85 + Math.cos((i / 32) * Math.PI * 2) * 0.85])],
    T: [[[-0.05, 1.7], [1.05, 1.7]], [[0.5, 0], [0.5, 1.7]]],
    E: [[[0, 0], [0, 1.7]], [[0, 1.7], [0.9, 1.7]], [[0, 0.88], [0.76, 0.88]], [[0, 0], [0.9, 0]]],
    L: [[[0, 1.7], [0, 0]], [[0, 0], [0.88, 0]]],
  }
  const neon = sign.matter({ color: 0xffd0d8, emissive: 0xff3560, glow: 2.4 })
  const dead = sign.matter({ color: 0x8a8490, emissive: 0xff3560, glow: 0, roughness: 0.2 })
  const strokeOf = (stroke: Stroke, x: number, z: number, radius: number): THREE.BufferGeometry => tube(stroke.map(([a, b]): Vec => [x + a, b, z]), radius, 8, stroke.length > 2 ? 48 : 2)
  for (const [i, letter] of [..."HOTEL"].entries()) {
    const x = -3.25 + i * 1.36
    for (const stroke of shapesOf[letter]) {
      sign.add(strokeOf(stroke, x, 0.05, 0.15), { color: 0x3c3a4a, roughness: 0.6, metalness: 0.4 })
      sign.add(strokeOf(stroke, x, 0.2, 0.05), letter === "T" ? dead : neon)
    }
    if (letter === "O" && t("Ô", "O") === "Ô") sign.add(tube([[x + 0.18, 1.94, 0.2], [x + 0.5, 2.2, 0.2], [x + 0.82, 1.94, 0.2]], 0.05, 8), neon)
    for (const dx of [0.1, 0.9]) sign.add(rod(0.035, 0.035, 2.7, 8), steel, [x + dx, 0.78, -0.16])
  }
  for (const y of [-0.2, 0.55, 1.35]) sign.add(rod(0.035, 0.035, 6.9, 8), steel, [0, y, -0.2], [0, 0, Math.PI / 2])
  for (const x of [-2.9, 0, 2.9]) sign.add(tube([[x, 1.35, -0.2], [x, -0.55, -1.5]], 0.035, 7), steel)
  const blush = [-1.9, 1.9].map((x) => {
    const light = new THREE.PointLight(0xff3a64, 0, 12, 1.5)
    light.position.set(x, 0.9, 1.5)
    sign.group.add(light)
    return light
  })
  let buzz = 0
  sign.touch = () => {
    buzz = 1
    playNoise({ frequency: 110, duration: 0.7, gain: 0.07, q: 14 })
    playTone({ frequency: 100, duration: 0.6, gain: 0.05, type: "sawtooth" })
  }
  sign.update = (dt, time, lit) => {
    buzz *= Math.exp(-dt * 1.7)
    const hum = 0.94 + Math.sin(time * 47) * 0.03 - (Math.sin(time * 1.7) * Math.sin(time * 5.3) > 0.93 ? 0.5 : 0)
    neon.emissiveIntensity = 2.3 * hum
    // It tries again from time to time.
    const attempt = Math.max(buzz, Math.sin(time * 0.43) > 0.965 ? 0.7 : 0)
    dead.emissiveIntensity = attempt > 0.12 && Math.sin(time * 63) * Math.sin(time * 23) > 0.25 ? attempt * 1.7 : 0
    for (const light of blush) light.intensity = lit * 13 * hum
  }
  const corner = facade(66, "#a08e88")
  corner.map.repeat.set(1.4, 1)
  corner.lights.repeat.set(1.4, 1)
  under("sign", new THREE.BoxGeometry(9.2, 19, 4), { color: 0xffffff, map: corner.map, emissive: 0xffffff, emissiveMap: corner.lights, glow: 1.4, roughness: 1 }, [0.55, -10.3, -1.6])
  under("sign", box(9.5, 0.3, 4.3, 0.04), stone, [0.55, -0.72, -1.6])

  // The visitors

  const saucer = world.thing("saucer", { at: LAYOUT.saucer.wide, pool: 10, reach: 6.5, anchor: [0, -1.9, 1], heart: [0, 0.2, 0] })
  const craft = new THREE.Group()
  saucer.group.add(craft)
  const hull = { color: 0xaab4c8, metalness: 0.9, roughness: 0.24, bump: rough, bumpScale: 0.3 }
  saucer.add(turned([[0, -0.72], [0.7, -0.72], [0.92, -0.56], [1.5, -0.42], [2.7, -0.14], [3.05, 0], [3.06, 0.07], [2.72, 0.2], [1.7, 0.5], [1.32, 0.62], [1.28, 0.72], [1.18, 0.72], [1.16, 0.56], [0, 0.5]], 72), hull, [0, 0, 0], [0, 0, 0], craft)
  saucer.add(new THREE.TorusGeometry(1.24, 0.07, 12, 60).rotateX(Math.PI / 2), { color: 0x4a5264, metalness: 0.8, roughness: 0.3 }, [0, 0.72, 0], [0, 0, 0], craft)
  const glass = saucer.matter({ color: 0xa9ecff, roughness: 0.04, metalness: 0.1, opacity: 0.24, isDoubleSided: true })
  world.ink(saucer.add(new THREE.SphereGeometry(1.2, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2), glass, [0, 0.74, 0], [0, 0, 0], craft), saucer.id)
  const crew = [-1, 1].map((side) => {
    const visitor = new THREE.Group()
    visitor.position.set(side * 0.42, 0.66, 0.15)
    craft.add(visitor)
    const skin = { color: 0x8fd49a, emissive: 0x2f8a52, glow: 0.5, roughness: 0.6 }
    saucer.add(turned([[0.2, 0], [0.13, 0.24], [0.06, 0.36], [0, 0.36]], 18), skin, [0, 0, 0], [0, 0, 0], visitor)
    saucer.add(mould(ball(0.27, 28), (p) => p.set(p.x * (0.78 + p.y * 1.1), p.y * 1.12, p.z * 0.85)), skin, [0, 0.58, 0], [0, 0, 0], visitor)
    for (const x of [-1, 1]) saucer.add(mould(ball(0.085, 16), (p) => (p.y *= 1.5)), { color: 0x05060c, roughness: 0.05 }, [x * 0.115, 0.58, 0.2], [0.1, x * 0.35, x * -0.5], visitor)
    return visitor
  })
  const bulbs = [0, 1, 2].map((phase) => {
    const matter = saucer.matter({ color: 0x222222, emissive: [0xffd060, 0x60ffc8, 0xff6a9a][phase], glow: 2 })
    for (let i = 0; i < 6; i++) {
      const angle = ((i * 3 + phase) / 18) * Math.PI * 2
      saucer.add(ball(0.13, 12), matter, [Math.sin(angle) * 2.62, -0.12, Math.cos(angle) * 2.62], [0, 0, 0], craft)
    }
    return matter
  })
  const search = { uTime: { value: 0 }, uLit: saucer.reveal.uLit }
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 2.5, 9, 48, 1, true).translate(0, -4.5, 0), new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: search,
    vertexShader: "varying vec2 vUv; varying float vEdge; void main() { vUv = uv; vec4 view = modelViewMatrix * vec4(position, 1.0); vEdge = abs(normalize(normalMatrix * normal).z); gl_Position = projectionMatrix * view; }",
    fragmentShader: "varying vec2 vUv; varying float vEdge; uniform float uTime, uLit; void main() { float rings = 0.75 + 0.25 * sin(vUv.y * 46.0 + uTime * 5.0); gl_FragColor = vec4(vec3(0.5, 1.0, 0.82) * pow(clamp(vUv.y, 0.0, 1.0), 1.7) * pow(clamp(vEdge, 0.0, 1.0), 1.4) * rings * uLit * 0.34, 1.0); }",
  }))
  beam.position.y = -0.72
  craft.add(beam)
  let greeting = 0
  saucer.touch = () => {
    greeting = 1
    for (const [i, frequency] of [587, 659, 523, 262, 392].entries()) setTimeout(playTone, i * 330, { frequency, duration: 0.6, gain: 0.08 })
  }
  saucer.update = (dt, time) => {
    greeting *= Math.exp(-dt * 0.7)
    search.uTime.value = time
    craft.position.set(Math.sin(time * 0.31) * 0.5, Math.sin(time * 0.8) * 0.22, 0)
    craft.rotation.set(0.2 + Math.sin(time * 0.6) * 0.05, 0, Math.sin(time * 0.43) * 0.09)
    beam.rotation.z = Math.sin(time * 0.37) * 0.2
    bulbs.forEach((matter, phase) => (matter.emissiveIntensity = 0.4 + (Math.floor(time * (3 + greeting * 6)) % 3 === phase ? 3 : 0)))
    // One looks here, the other one there.
    crew.forEach((visitor, i) => (visitor.rotation.y = Math.sin(time * 0.5 + i * 2.6) * 0.9 * (1 - greeting)))
  }

  // The moon

  const moon = world.thing("moon", { at: LAYOUT.moon.wide, pool: 14, reach: 16, anchor: [0, -6.9, 0], heart: [0, 0, 5] })
  const craters = createRandom(1969)
  const holes = Array.from({ length: 34 }, () => {
    const [angle, away] = [craters() * Math.PI * 2, Math.sqrt(craters()) * 0.94]
    return { at: new THREE.Vector3(Math.cos(angle) * away, Math.sin(angle) * away, Math.sqrt(1 - away * away)), size: 0.05 + craters() ** 3 * 0.24 }
  })
  const seas = [[-0.35, 0.42, 0.36], [0.2, 0.42, 0.24], [0.42, 0.14, 0.27], [-0.5, 0, 0.34], [-0.2, -0.32, 0.26], [0.7, 0.3, 0.13]].map(([x, y, size]) => ({ at: new THREE.Vector3(x, y, Math.sqrt(1 - x * x - y * y)), size }))
  const surface = new THREE.SphereGeometry(5.3, 150, 100)
  const colors = new Float32Array(surface.attributes.position.count * 3)
  mould(surface, (p, i) => {
    const way = p.clone().normalize()
    let [height, tone] = [0, 1]
    for (const { at, size } of holes) {
      const d = way.distanceTo(at) / size
      if (d < 1.5) height += d < 1 ? (d * d - 0.75) * size * 0.32 : (0.25 * (1.5 - d) * 2) * size * 0.32
      if (d < 1) tone -= 0.1 * (1 - d)
    }
    for (const { at, size } of seas) tone -= 0.52 * (1 - THREE.MathUtils.smoothstep(way.distanceTo(at) + Math.sin(way.x * 19 + way.y * 13) * 0.03, size * 0.6, size * 1.05))
    // What nobody sees from here is much the same.
    colors.set([tone, tone * 0.985, tone * 0.95], i * 3)
    p.multiplyScalar(1 + height)
  })
  surface.setAttribute("color", new THREE.BufferAttribute(colors, 3))
  const dust = moon.matter({ color: 0xf3ecd8, roughness: 1, emissive: 0x8d93b0, glow: 0.2 })
  dust.vertexColors = true
  dust.fog = false
  const globe = moon.add(surface, dust)
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(38, 38), new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uLit: moon.reveal.uLit },
    vertexShader: "varying vec2 vUv; void main() { vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: "varying vec2 vUv; uniform float uLit; void main() { float d = length(vUv); gl_FragColor = vec4(vec3(0.62, 0.7, 1.0) * uLit * (0.34 * pow(max(0.0, 1.0 - d), 2.6) + 0.1 * exp(-pow((d - 0.62) * 16.0, 2.0))), 1.0); }",
  }))
  halo.position.z = -8
  moon.group.add(halo)
  const turnOf = { angle: 0, speed: 0 }
  moon.touch = () => {
    turnOf.speed = 1.5
    playTone({ frequency: 196, duration: 3.4, gain: 0.1 })
    playTone({ frequency: 294, duration: 3, gain: 0.05 })
  }
  moon.update = (dt, time) => {
    // Pushed around, it comes back.
    const step = Math.min(dt, 0.05)
    turnOf.speed += (-turnOf.angle * 7 - turnOf.speed * 1.5) * step
    turnOf.angle += turnOf.speed * step
    globe.rotation.set(Math.sin(time * 0.2) * 0.02, turnOf.angle, 0)
  }

  // Lyra

  const lyra = world.thing("lyra", { at: LAYOUT.lyra.wide, pool: 12, reach: 16, anchor: [5.7, -5.6, 0], heart: [4, 5, 0] })
  const at = (x: number, y: number): Vec => [(x + 2.3) * 1.95, (y + 2.65) * 1.95, 0]
  const [vega, epsilon, zeta, delta, gamma, beta] = [at(0, 0), at(-1.44, 0.83), at(-1.53, -1.18), at(-3.5, -1.9), at(-4.6, -6.1), at(-2.7, -5.4)]
  const point = (size: number): THREE.BufferGeometry => slab(Array.from({ length: 8 }, (_, i): [number, number] => [Math.sin((i * Math.PI) / 4) * size * (i % 2 ? 0.3 : 1), Math.cos((i * Math.PI) / 4) * size * (i % 2 ? 0.3 : 1)]), 0.1, 0)
  const twinkles = ([[vega, 1.9, 0xb8d0ff], [epsilon, 0.6, 0xffffff], [zeta, 0.8, 0xfff2dc], [delta, 0.8, 0xffcf9a], [gamma, 0.95, 0xc8dcff], [beta, 0.95, 0xdce8ff]] as [Vec, number, number][]).map(([place, size, color]) => {
    const matter = lyra.matter({ color: 0, emissive: color, glow: 2 })
    matter.fog = false
    return { matter, star: lyra.add(point(size), matter, place) }
  })
  const thread = lyra.matter({ color: 0, emissive: 0x7f9fe8, glow: 0.7 })
  thread.fog = false
  for (const [from, to] of [[vega, epsilon], [vega, zeta], [epsilon, zeta], [zeta, delta], [delta, gamma], [gamma, beta], [beta, zeta]]) lyra.add(tube([from, to], 0.07, 6, 2), thread)
  const blaze = new THREE.Mesh(new THREE.PlaneGeometry(17, 17), new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uLit: lyra.reveal.uLit },
    vertexShader: "varying vec2 vUv; void main() { vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: "varying vec2 vUv; uniform float uLit; void main() { float d = length(vUv); float rays = 0.012 / (abs(vUv.x) + 0.02) + 0.012 / (abs(vUv.y) + 0.02); gl_FragColor = vec4(vec3(0.6, 0.75, 1.0) * uLit * (exp(-d * 7.0) * 0.9 + rays * 0.5 * smoothstep(1.0, 0.0, d) * smoothstep(1.0, 0.0, d)), 1.0); }",
  }))
  blaze.position.set(vega[0], vega[1], 0.3)
  lyra.group.add(blaze)
  let strum = 0
  lyra.touch = () => {
    strum = 1
    for (const [i, frequency] of [392, 494, 587, 740, 988].entries()) setTimeout(playTone, i * 110, { frequency, duration: 2.2, gain: 0.07 })
  }
  lyra.update = (dt, time, lit) => {
    strum *= Math.exp(-dt * 1.2)
    twinkles.forEach(({ matter, star }, i) => {
      matter.emissiveIntensity = (i ? 1.6 : 2.6) + Math.sin(time * (1.7 + i * 0.4) + i * 2) * 0.5 + strum * 2
      star.rotation.z = lit * Math.sin(time * 0.3 + i) * 0.08
    })
    blaze.scale.setScalar(1 + Math.sin(time * 1.3) * 0.05 + strum * 0.3)
  }

  // Everything finds its place again when the window is turned around.

  let isTall: boolean | null = null
  const arrange = (): void => {
    const next = innerWidth < innerHeight
    if (next === isTall) return
    isTall = next
    for (const [key, { wide, tall, size }] of Object.entries(LAYOUT)) {
      const { group } = world.things.get(key)!
      const support = supports.get(key)
      group.position.set(...(next ? tall : wide))
      group.scale.setScalar(next ? size : 1)
      if (support) {
        support.position.copy(group.position)
        support.rotation.copy(group.rotation)
        support.scale.copy(group.scale)
      }
    }
    // The other telescope stays on its own roof.
    const { sign, telescope } = LAYOUT
    const [there, here] = next ? [sign.tall, telescope.tall] : [sign.wide, telescope.wide]
    const [far, close] = next ? [sign.size, telescope.size] : [1, 1]
    rival.position.set(...([3.95, 0.42, -0.5].map((x, i) => (there[i] + x * far - here[i]) / close) as Vec))
    rival.scale.setScalar(far / close)
    rival.updateWorldMatrix(true, false)
    watch.uOrigin.value.setFromMatrixPosition(rival.matrixWorld)
    // A phone has its search field at the top.
    world.view.target.y = next ? 3.5 : 3
    smoke.scale.setScalar(next ? 0.8 : 1)
    smoke.position.set(next ? 0.34 : 0.42, next ? 3.7 : 4, 0.1)
  }
  arrange()

  // The more that has been named, the better the eyes get used to it.
  let [day, patience] = [0, 0]
  world.update = (dt, time) => {
    arrange()
    let sum = 0
    for (const { lit } of world.things.values()) sum += lit
    day += (sum / world.things.size - day) * (1 - Math.exp(-dt * 1.5))
    // Twenty minutes, or nearly
    const isWaiting = world.things.get("deckchair")!.lit > 0.5
    patience = Math.min(1, patience + (isWaiting ? dt / 20 : 0))
    sky.uTime.value = time
    sky.uDay.value = day
    sky.uStars.value = 0.1 + day * 0.15 + patience * 0.75
    world.common.uEverywhere.value = 0.05 + day * 0.5
    ambient.intensity = 0.6 + day * 0.35
    haze.color.setRGB(0.035, 0.03, 0.065).multiplyScalar(0.4 + day * 1.4)
    const { wide, tall } = LAYOUT.tram
    world.things.get("tram")!.group.position.x = isTall ? tall[0] + shift * 0.3 : wide[0] + shift
  }
  return world
}

export const place: PlaceModule = { names, line: t("Toute la ville dort.\nPresque toute.", "The whole city is asleep.\nAlmost all of it."), build }
