import * as THREE from "three"
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js"
import { t } from "../../../shared/i18n.ts"
import { createRandom } from "../../../shared/random.ts"
import { playNoise, playTone } from "../../../shared/sound.ts"
import earthGround from "../../ecran-moteur/world/maps/earth-ground.webp"
import earthLights from "../../ecran-moteur/world/maps/earth-lights.webp"
import { ball, box, grain, mould, paint, placeAt, rod, type Thing, tube, turned, type Vec, World } from "../kit.ts"
import { type Context, type Name, name, type PlaceModule } from "../places.ts"

/** The pane of the lit window, which has the proportions of the room. */
const GLASS: [number, number] = [4.2, 2.44]

const MEMORY = { isMemory: true }
const names: readonly Name[] = [
  name("galaxy", t("galaxie,spirale,voie lactée", "galaxy,spiral,milky way"), t("Au moins cent milliards de soleils. Est-ce qu’on est seuls ? La question met cent mille ans à traverser.", "At least a hundred billion suns. Are we alone? The question takes a hundred thousand years to get across."), MEMORY),
  name("blackhole", t("trou noir,trou,horizon,gargantua", "black hole,hole,horizon"), t("Le bord du trou laisse passer un filet de lumière. De l’autre côté du mur, il fait nuit aussi.", "The edge of the hole lets a thread of light through. On the other side of the wall, it is dark too."), MEMORY),
  name("earth", t("terre,planète,point bleu,monde", "earth,planet,blue dot,world"), t("Tous les mots jamais cherchés l’ont été ici.", "Every word ever searched for was searched for here.")),
  name("probe", t("sonde,Voyager,disque d’or,satellite", "probe,Voyager,golden record,satellite"), t("Des bonjours en cinquante-cinq langues et le bruit d’un cœur. Envoyés sans connaître l’adresse.", "Greetings in fifty-five languages and the sound of a heart. Sent without knowing the address."), MEMORY),
  name("wall", t("mur,échelle,infini,bord,limite", "wall,ladder,infinity,edge,limit"), t("Si l’univers s’arrête, qu’est-ce qu’il y a derrière ? S’il ne s’arrête pas, où est-ce que tout ça tient ?", "If the universe ends, what is behind it? If it does not, where does it all fit?"), MEMORY),
  name("tree", t("arbre,branches,Everett,multivers,mondes multiples,univers parallèle", "tree,branches,Everett,multiverse,many worlds,parallel universe"), t("À chaque embranchement, les deux côtés ont eu lieu. Dans l’un d’eux, tu as choisi l’autre.", "At every fork, both sides happened. In one of them, you chose the other."), MEMORY),
  name("branes", t("feuilles,brane,dimension,punaise", "sheets,brane,dimension,pin"), t("Deux feuilles de papier sont posées l’une sur l’autre. Dans chacune, il y a une pièce. Une punaise les traverse toutes les deux.", "Two sheets of paper lie on top of each other. In each one, there is a room. One drawing pin goes through both."), MEMORY),
  name("blackboard", t("tableau noir,ardoise,corde,théorie des cordes,craie", "blackboard,slate,string theory,chalk"), t("Sur le tableau noir, une corde relie deux punaises. Une étiquette manuscrite demande de ne pas confondre le dessin avec la preuve.", "On the blackboard, a string joins two drawing pins. A handwritten label asks you not to mistake the drawing for the proof."), MEMORY),
  name("nebula", t("nébuleuse,nuage,poussière", "nebula,cloud,dust"), t("Des étoiles en train de commencer. À partir de poussière, donc de presque rien.", "Stars, just starting. Out of dust, so out of almost nothing."), MEMORY),
  name(
    "letter",
    t("lettre,enveloppe,courrier,message,avion en papier,avion,humanité,civilisation,utopie,Kardashev,Dyson,sphère de Dyson,bisounours,août 2018,2018", "letter,envelope,mail,message,paper plane,humanity,mankind,civilisation,civilization,utopia,Kardashev,Dyson,Dyson sphere,August 2018,2018"),
    t("Une lettre, pliée en avion. Elle est partie en août 2018, et elle vole encore.", "A letter, folded into a plane. It left in August 2018, and it is still flying."),
    { ...MEMORY, isSecret: true, isLetter: true },
  ),
  name("window", t("fenêtre,pixel,lumière,point", "window,pixel,light,dot"), t("À cette distance, une chambre allumée tient dans un pixel. C’est la vôtre.", "From this far, a room with its light on fits in one pixel. It is yours."), { ...MEMORY, door: { to: "room", kind: "picture", size: GLASS, at: [0, 0, 0.02] } }),
]

const EYE = 20
const HALF = Math.tan(THREE.MathUtils.degToRad(20))
const [WIDE, TALL] = [1.6, 0.46]

/** Where each thing floats: across, up, and size. From -1 to 1, the first two go from one edge of the window to the other. */
const LAYOUT: Record<string, { depth: number; wide: Vec; tall: Vec }> = {
  galaxy: { depth: 25, wide: [-0.29, 0.27, 1], tall: [-0.3, 0.29, 0.52] },
  nebula: { depth: 24, wide: [-0.78, 0.33, 1], tall: [-0.62, 0.02, 0.42] },
  blackhole: { depth: 23, wide: [0.44, 0.3, 1], tall: [0.52, 0.2, 0.46] },
  probe: { depth: 17, wide: [0.115, 0.49, 0.6], tall: [0.2, 0.01, 0.34] },
  window: { depth: 80, wide: [0.155, 0.02, 1], tall: [-0.02, -0.18, 0.8] },
  letter: { depth: 15, wide: [-0.06, -0.1, 0.8], tall: [-0.14, -0.33, 0.4] },
  earth: { depth: 19, wide: [0.228, -0.27, 1], tall: [0.5, -0.17, 0.62] },
  tree: { depth: 20, wide: [-0.68, -0.28, 1], tall: [-0.58, -0.32, 0.54] },
  branes: { depth: 17, wide: [-0.2, -0.4, 1], tall: [-0.5, -0.64, 0.5] },
  blackboard: { depth: 19, wide: [0.485, -0.42, 0.9], tall: [0.16, -0.5, 0.54] },
  wall: { depth: 21, wide: [0.828, 0.01, 0.9], tall: [0.82, -0.42, 0.4] },
}

const NOISE = `
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { float sum = 0.0, size = 0.5; for (int i = 0; i < 6; i++) { sum += noise(p) * size; p = mat2(0.8, 0.6, -0.6, 0.8) * p * 2.04 + 7.1; size *= 0.5; } return sum; }
`
const FLAT = "varying vec2 vAt; void main() { vAt = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }"

/** Rough outlines of the continents, in degrees. */
const LANDS: [number, number][][] = [
  [[-17, 15], [-10, 30], [-6, 35], [10, 37], [20, 32], [33, 31], [43, 12], [51, 12], [40, -5], [40, -18], [33, -27], [20, -35], [13, -18], [9, 4], [-8, 5]],
  [[-10, 37], [-9, 43], [-1, 45], [-4, 48], [3, 51], [9, 54], [6, 60], [14, 68], [28, 71], [60, 69], [80, 73], [110, 76], [140, 72], [178, 68], [162, 58], [142, 58], [135, 44], [122, 39], [121, 29], [108, 20], [106, 9], [99, 8], [94, 17], [80, 12], [76, 9], [71, 21], [58, 25], [56, 18], [44, 12], [35, 30], [36, 36], [27, 37], [22, 37], [18, 40], [12, 45], [16, 39], [9, 44], [0, 39], [-5, 36]],
  [[-6, 50], [1, 51], [-2, 58], [-6, 57]],
  [[-165, 62], [-155, 71], [-125, 70], [-95, 71], [-80, 68], [-94, 58], [-80, 52], [-65, 60], [-56, 52], [-66, 44], [-76, 36], [-81, 26], [-90, 30], [-97, 26], [-95, 17], [-84, 10], [-79, 8], [-105, 21], [-115, 31], [-124, 42], [-135, 58]],
  [[-79, 8], [-62, 10], [-50, 0], [-35, -7], [-40, -21], [-55, -34], [-66, -45], [-68, -54], [-74, -46], [-71, -20], [-81, -5]],
  [[114, -22], [130, -12], [142, -11], [153, -26], [149, -38], [131, -32], [115, -34]],
  [[-54, 60], [-22, 70], [-20, 80], [-50, 82], [-68, 76]],
]

function isLand(longitude: number, latitude: number): boolean {
  return LANDS.some((shore) => {
    let isIn = false
    shore.forEach(([x, y], i) => {
      const [nextX, nextY] = shore[(i + 1) % shore.length]
      if (y > latitude !== nextY > latitude && longitude < ((nextX - x) * (latitude - y)) / (nextY - y) + x) isIn = !isIn
    })
    return isIn
  })
}

function onGlobe(longitude: number, latitude: number, radius: number): Vec {
  const [a, b] = [THREE.MathUtils.degToRad(longitude), THREE.MathUtils.degToRad(latitude)]
  return [Math.cos(a) * Math.cos(b) * radius, Math.sin(b) * radius, -Math.sin(a) * Math.cos(b) * radius]
}

/** A branch that gets thinner, and knows how far it is from the root. */
function createBranch(from: THREE.Vector3, bend: THREE.Vector3, to: THREE.Vector3, thick: number, thin: number, start: number): THREE.BufferGeometry {
  const curve = new THREE.QuadraticBezierCurve3(from, bend, to)
  const [steps, sides] = [7, 7]
  const geometry = new THREE.TubeGeometry(curve, steps, 1, sides)
  const { position, normal } = geometry.attributes
  const ways = new Float32Array(position.count)
  const middle = new THREE.Vector3()
  const length = curve.getLength()
  for (let i = 0; i < position.count; i++) {
    const u = Math.floor(i / (sides + 1)) / steps
    curve.getPointAt(u, middle)
    const radius = thick + (thin - thick) * u
    position.setXYZ(i, middle.x + normal.getX(i) * radius, middle.y + normal.getY(i) * radius, middle.z + normal.getZ(i) * radius)
    ways[i] = start + length * u
  }
  geometry.setAttribute("aWay", new THREE.BufferAttribute(ways, 1))
  return geometry
}

/** At the other end of the telescope: the questions that keep somebody awake. */
function build({ pictureOf }: Context): World {
  const world = new World()
  Object.assign(world.view, { fov: 40, sway: 1.5, wide: WIDE, tall: TALL, near: 0.1, far: 900 })
  world.view.position.set(0, 0, EYE)
  world.view.target.set(0, 0, 0)
  world.bloom = 0.32
  world.common.uEverywhere.value = 0.05
  world.scene.add(new THREE.HemisphereLight(0xa9bcff, 0x2a1626, 0.6))
  const sun = new THREE.DirectionalLight(0xffdfb4, 2.4)
  sun.position.set(-7, 9, 12)
  world.scene.add(sun)
  const rim = new THREE.DirectionalLight(0x6f9bff, 1.4)
  rim.position.set(9, 3, -6)
  world.scene.add(rim)
  const cloth = grain(41, 60, 5, true)
  const time0 = { value: 0 }

  /** Only seen as an outline, by things that are made of light. */
  const invisible = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide })
  const ghosts: { mesh: THREE.Object3D; thing: Thing }[] = []
  const haunt = (thing: Thing, geometry: THREE.BufferGeometry, at: Vec = [0, 0, 0], turn: Vec = [0, 0, 0], parent: THREE.Object3D = thing.group): THREE.Mesh => {
    const mesh = thing.add(geometry, invisible, at, turn, parent)
    ghosts.push({ mesh, thing })
    return mesh
  }
  const glowing = (uniforms: Record<string, THREE.IUniform>, vertexShader: string, fragmentShader: string): THREE.ShaderMaterial =>
    new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { uTime: time0, ...uniforms }, vertexShader, fragmentShader })

  // Sky

  const heaven = { uTime: time0, uDay: { value: 0 } }
  const sky = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: heaven,
    vertexShader: "varying vec3 vWay; void main() { vWay = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `varying vec3 vWay; uniform float uTime, uDay; ${NOISE}
vec3 starsAt(vec2 p, float size, float share) {
  vec2 cell = p * size, id = floor(cell); vec2 inside = fract(cell) - 0.5 - (vec2(hash(id), hash(id + 9.0)) - 0.5) * 0.7;
  float has = step(share, hash(id + 3.0)); float power = pow(hash(id + 5.0), 5.0); float far = length(inside);
  float twinkle = 0.75 + 0.25 * sin(uTime * (0.6 + hash(id + 2.0) * 2.0) + hash(id) * 40.0);
  vec3 tint = mix(vec3(1.0, 0.72, 0.5), vec3(0.6, 0.76, 1.0), hash(id + 7.0));
  return mix(tint, vec3(1.0), 0.35) * has * twinkle * (exp(-far * far * 900.0) * (0.25 + power * 3.0) + exp(-far * 26.0) * power * 0.35);
}
void main() {
  vec3 way = normalize(vWay); vec2 p = way.xy / max(0.2, -way.z);
  vec2 q = mat2(0.86, 0.5, -0.5, 0.86) * p;
  float bend = fbm(p * 2.1 + 3.0);
  float band = exp(-pow((q.y + 0.04 + (bend - 0.5) * 0.22) * 3.6, 2.0));
  float mist = fbm(q * vec2(3.0, 4.6) + bend * 1.6); float lanes = smoothstep(0.42, 0.72, fbm(q * vec2(4.2, 9.0) + 11.0 + bend));
  vec3 color = mix(vec3(0.006, 0.01, 0.03), vec3(0.016, 0.03, 0.07), fbm(p * 1.5));
  color += mix(vec3(0.07, 0.1, 0.24), vec3(0.42, 0.24, 0.2), smoothstep(0.35, 0.75, mist)) * band * band * (0.1 + mist * mist * 1.5) * (1.0 - lanes * 0.85);
  color += vec3(0.42, 0.07, 0.2) * pow(max(0.0, fbm(p * 2.6 + 21.0) - 0.28), 2.0) * 2.0;
  color += vec3(0.02, 0.26, 0.32) * pow(max(0.0, fbm(p * 2.0 + 47.0) - 0.28), 2.0) * 2.1;
  vec3 stars = starsAt(p, 26.0, 0.72) + starsAt(p + 3.7, 58.0, 0.6) * 0.7 + starsAt(p + 8.1, 120.0, 0.45) * (0.25 + band * 0.9);
  color = color * (0.16 + 0.84 * uDay) + stars * (0.35 + 0.65 * uDay);
  // Once in a while, one of them leaves.
  float turn = uTime / 17.0, run = fract(turn) * 17.0; float seed = floor(turn);
  vec2 from = vec2(hash(vec2(seed, 1.0)) - 0.6, 0.18 + hash(vec2(seed, 2.0)) * 0.2), along = normalize(vec2(1.0, -0.35)); vec2 d = p - from; float ahead = dot(d, along) - run * 0.55;
  color += vec3(0.8, 0.9, 1.0) * exp(-pow(dot(d, vec2(-along.y, along.x)) * 900.0, 2.0)) * smoothstep(-0.16, 0.0, ahead) * step(ahead, 0.0) * smoothstep(1.3, 0.2, run) * step(run, 1.3) * 1.4;
  gl_FragColor = vec4(color, 1.0);
}`,
  })
  world.set(new THREE.SphereGeometry(500, 48, 32), sky).receiveShadow = false

  // Galaxy

  const galaxy = world.thing("galaxy", { pool: 0.1, reach: 5, anchor: [0.4, -2.75, 0] })
  const disc = new THREE.Group()
  disc.rotation.set(0.95, 0.1, 0.42, "ZXY")
  const spin = new THREE.Group()
  disc.add(spin)
  galaxy.group.add(disc)
  const [CORE, WIND, EDGE] = [0.42, 0.34, 4.1]
  /** How far an arm has turned at some distance from the middle. */
  const armAt = (radius: number, arm: number): number => Math.log(radius / CORE) / WIND + arm * Math.PI
  for (const arm of [0, 1]) {
    const steps = 90
    const ribbon = mould(new THREE.PlaneGeometry(1, 1, steps, 2), (p) => {
      const u = p.x + 0.5
      const radius = 0.62 * (EDGE / 0.62) ** u
      const angle = armAt(radius, arm)
      const wide = radius + p.y * 0.34 * radius ** 0.7 * (1 - u ** 5)
      p.set(Math.cos(angle) * wide, 0, Math.sin(angle) * wide)
    })
    haunt(galaxy, ribbon, [0, 0, 0], [0, 0, 0], spin)
  }
  haunt(galaxy, mould(ball(0.5, 30), (p) => (p.y *= 0.62)), [0, 0, 0], [0, 0, 0], spin)
  const swirl = { uLit: { value: 0 }, uAsk: { value: 99 } }
  const whirl = new THREE.Mesh(
    new THREE.PlaneGeometry(10.4, 10.4),
    glowing(swirl, FLAT, `varying vec2 vAt; uniform float uTime, uLit, uAsk; ${NOISE}
void main() {
  float r = length(vAt); if (r > 5.1) discard; float a = atan(vAt.y, vAt.x);
  float wind = log(max(r, 0.05) / ${CORE}) / ${WIND};
  float rough = fbm(vAt * 1.7 + 5.0) - 0.5; float fine = fbm(vAt * 5.5);
  float arm = pow(0.5 + 0.5 * cos(2.0 * (a - wind) + rough * 2.6), 2.4); float side = pow(0.5 + 0.5 * cos(2.0 * (a - wind) + 2.2 + rough * 4.0), 5.0) * 0.4;
  float dust = pow(0.5 + 0.5 * cos(2.0 * (a - wind) - 0.95 + rough * 2.0), 6.0);
  float fall = exp(-r * 0.72) * smoothstep(4.9, 2.4, r);
  vec3 arms = mix(vec3(0.3, 0.5, 1.0), vec3(1.0, 0.58, 0.3), exp(-r * 1.05)) * (arm + side) * (0.2 + fine * 1.35) * fall * 2.1;
  float knots = smoothstep(0.66, 0.8, fbm(vAt * 7.0 + 31.0)) * arm; arms += vec3(1.0, 0.16, 0.36) * knots * fall * 5.0;
  arms *= 1.0 - dust * 0.75 * smoothstep(0.4, 1.0, r);
  vec3 heart = vec3(1.0, 0.68, 0.34) * (exp(-r * 3.6) * 2.2 + exp(-r * 1.4) * 0.3);
  // A question, on its way from one side to the other.
  float asked = distance(vAt, vec2(-2.3, 1.1)); float front = uAsk * 0.62;
  float wave = exp(-pow((asked - front) * 6.0, 2.0)) * smoothstep(9.0, 4.0, uAsk) * smoothstep(4.8, 3.4, r);
  vec3 color = arms + heart + vec3(0.65, 0.95, 1.0) * wave * (0.25 + arm * 1.3);
  gl_FragColor = vec4(color * uLit * smoothstep(uLit * 6.5, uLit * 6.5 - 1.6, r), 1.0);
}`),
  )
  whirl.rotation.x = Math.PI / 2
  spin.add(whirl)
  const suns = createRandom(77)
  const [spots, tints] = [new Float32Array(7000 * 3), new Float32Array(7000 * 3)]
  const tone = new THREE.Color()
  for (let i = 0; i < 7000; i++) {
    const isCore = i % 4 === 0
    const radius = isCore ? suns() ** 1.6 * 1.5 : 0.7 + suns() ** 1.3 * 3.6
    const angle = isCore ? suns() * 7 : armAt(radius, i % 2) + (suns() + suns() + suns() - 1.5) * 0.62
    spots.set([Math.cos(angle) * radius, (suns() + suns() - 1) * (isCore ? 0.34 * (1.5 - radius) : 0.07), Math.sin(angle) * radius], i * 3)
    tone.setHSL(isCore ? 0.08 : suns() < 0.13 ? 0.96 : 0.61, 0.95, 0.6 + suns() * 0.2).multiplyScalar(isCore ? 0.1 + suns() ** 4 * 0.6 : 0.18 + suns() ** 5 * 2.2)
    tints.set(tone.toArray(), i * 3)
  }
  const crowd = new THREE.BufferGeometry()
  crowd.setAttribute("position", new THREE.BufferAttribute(spots, 3))
  crowd.setAttribute("aTint", new THREE.BufferAttribute(tints, 3))
  spin.add(new THREE.Points(crowd, glowing({ uLit: swirl.uLit },
    "attribute vec3 aTint; varying vec3 vTint; uniform float uLit, uTime; void main() { vec4 v = modelViewMatrix * vec4(position, 1.0); float r = length(position); vTint = aTint * uLit * smoothstep(uLit * 6.5, uLit * 6.5 - 1.6, r) * (0.8 + 0.2 * sin(uTime * 1.7 + position.x * 90.0)); gl_PointSize = clamp(46.0 / -v.z, 1.0, 5.0) * (0.6 + 0.7 * fract(position.z * 71.3)); gl_Position = projectionMatrix * v; }",
    "varying vec3 vTint; void main() { gl_FragColor = vec4(vTint * smoothstep(0.5, 0.05, length(gl_PointCoord - 0.5)), 1.0); }")))
  galaxy.update = (dt, time, lit) => ((swirl.uLit.value = lit), (swirl.uAsk.value += dt), (spin.rotation.y = -time * 0.02))
  galaxy.touch = () => ((swirl.uAsk.value = 0), playTone({ frequency: 880, duration: 3.4, gain: 0.06 }))

  // Black hole

  const hole = world.thing("blackhole", { pool: 0.1, reach: 4.4, anchor: [0, -2.05, 0] })
  const [UNIT, REACH] = [0.36, 10.5]
  const tilt = new THREE.Group()
  tilt.rotation.set(0.13, 0, -0.32, "ZXY")
  hole.group.add(tilt)
  haunt(hole, new THREE.RingGeometry(3 * UNIT, 8.6 * UNIT, 70), [0, 0, 0], [Math.PI / 2, 0, 0], tilt)
  haunt(hole, ball(2.55 * UNIT, 40))
  haunt(hole, new THREE.RingGeometry(3.2 * UNIT, 3.75 * UNIT, 60), [0, 0, -0.4])
  const gulf = { uLit: { value: 0 }, uTime: time0 }
  const lens = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: gulf,
      // Always faces the eye. Light rays are followed in the space of the disc.
      vertexShader: `varying vec3 vFrom; varying vec3 vAlong; varying vec2 vAt;
void main() { mat3 turn = mat3(modelViewMatrix); float size = length(turn[0]); turn /= size; vAt = position.xy;
  vFrom = vec3(position.xy * ${REACH.toFixed(1)}, 14.0) * turn; vAlong = vec3(0.0, 0.0, -1.0) * turn;
  vec4 v = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); v.xy += position.xy * ${(REACH * UNIT).toFixed(3)} * size; gl_Position = projectionMatrix * v; }`,
      fragmentShader: `varying vec3 vFrom; varying vec3 vAlong; varying vec2 vAt; uniform float uLit, uTime; ${NOISE}
void main() {
  if (length(vAt) > 0.99) discard;
  vec3 p = vFrom, v = vAlong; vec3 turning = cross(p, v); float bend = dot(turning, turning);
  vec3 light = vec3(0.0); float left = 1.0; float isLost = 0.0;
  for (int i = 0; i < 120; i++) {
    float r = length(p);
    if (r < 1.0) { isLost = 1.0; break; }
    if (r > 15.5 && dot(p, v) > 0.0) break;
    float dt = clamp(r * 0.13, 0.05, 1.4);
    v += -1.5 * bend * p / pow(r, 5.0) * dt; vec3 next = p + v * dt;
    if (p.y * next.y < 0.0) {
      vec3 at = mix(p, next, p.y / (p.y - next.y)); float away = length(at.xz);
      if (away > 2.7 && away < 9.0) {
        float turn = atan(at.z, at.x) + uTime * 1.5 / pow(away, 1.5) * 4.0;
        float streak = fbm(vec2(away * 3.4, sin(turn) * 1.6 + 4.0)) * 0.7 + fbm(vec2(away * 9.0, cos(turn * 2.0) * 1.3 + 9.0)) * 0.5;
        float dense = smoothstep(2.7, 3.2, away) * smoothstep(9.0, 5.0, away) * (0.25 + streak * 1.15);
        // What comes towards us is brighter than what goes away.
        float speed = dot(normalize(vec3(-at.z, 0.0, at.x)), -normalize(v)); float boost = pow(max(0.1, 1.0 + speed * 0.75 / sqrt(away * 0.36)), 3.0);
        vec3 heat = mix(vec3(1.0, 0.86, 0.66), vec3(1.0, 0.4, 0.1), smoothstep(2.8, 6.4, away)); heat = mix(heat, vec3(0.6, 0.1, 0.05), smoothstep(6.0, 9.0, away));
        light += heat * dense * boost * left * 1.5 / (0.5 + away * 0.16); left *= 1.0 - min(0.92, dense * 0.95);
      }
    }
    p = next;
  }
  float shown = smoothstep(uLit * 1.3, uLit * 1.3 - 0.3, length(vAt)) * uLit;
  float edge = smoothstep(0.99, 0.72, length(vAt)); light = light / (1.0 + dot(light, vec3(0.3, 0.5, 0.2)) * 0.42) * 0.9;
  gl_FragColor = vec4(light * shown * edge, max(isLost, (1.0 - left) * 0.8) * shown);
}`,
    }),
  )
  lens.frustumCulled = false
  tilt.add(lens)
  const furnace = new THREE.PointLight(0xffa050, 0, 11, 1.2)
  hole.group.add(furnace)
  hole.update = (_, __, lit) => ((gulf.uLit.value = lit), (lens.visible = lit > 0), (furnace.intensity = lit * 26))
  hole.touch = () => playTone({ frequency: 41, duration: 4, gain: 0.3 })

  // Nebula

  const nebula = world.thing("nebula", { pool: 0.1, reach: 4, anchor: [0, -2.55, 0] })
  const puff = createRandom(12)
  for (const [x, y, size] of [[-1.35, -0.35, 0.85], [-0.5, 0.35, 1.15], [0.65, 0.5, 1.2], [1.45, -0.25, 0.8], [0.4, -0.75, 1], [-0.65, -0.95, 0.85], [0, 1.15, 0.75], [-1.3, 0.75, 0.55]]) {
    haunt(nebula, mould(new THREE.IcosahedronGeometry(size, 4), (p) => p.multiplyScalar(1 + Math.sin(p.x * 7) * 0.03)), [x, y, puff() * 0.4])
  }
  const spark = (size: number): THREE.BufferGeometry => {
    const shape = new THREE.Shape()
    for (let i = 0; i < 8; i++) {
      const [angle, far] = [(i * Math.PI) / 4, i % 2 ? size * 0.2 : size]
      if (i) shape.lineTo(Math.sin(angle) * far, Math.cos(angle) * far)
      else shape.moveTo(0, far)
    }
    return new THREE.ShapeGeometry(shape)
  }
  const births: Vec[] = [[-0.62, 1.02, 0.42], [0.72, 0.62, 0.55], [-1.12, -0.1, 0.32], [0.3, -0.42, 0.36], [1.42, 0.05, 0.28], [0.12, 1.5, 0.26]]
  for (const [x, y, size] of births) haunt(nebula, spark(size), [x, y, 2])
  const nursery = { uLit: { value: 0 }, uBorn: { value: 0 } }
  nebula.group.add(new THREE.Mesh(
    new THREE.PlaneGeometry(6.6, 6.2),
    glowing(nursery, FLAT, `varying vec2 vAt; uniform float uTime, uLit, uBorn; ${NOISE}
float pillar(vec2 p, float x, float top, float wide, float seed) {
  float sway = (fbm(vec2(p.y * 1.3 + seed, seed)) - 0.5) * 0.8; float narrow = wide * (0.55 + 0.45 * smoothstep(top, top - 2.4, p.y)) * (0.7 + fbm(p * 3.0 + seed) * 0.7);
  float body = narrow - abs(p.x - x - sway); float cap = top + (fbm(vec2(p.x * 4.0, seed)) - 0.5) * 0.7 - p.y; return min(body * 3.4, cap * 2.2);
}
void main() {
  vec2 p = vAt; vec2 drift = vec2(uTime * 0.012, -uTime * 0.008);
  vec2 q = p * 0.8 + vec2(fbm(p * 0.9 + drift), fbm(p * 0.9 + 4.0 - drift)) * 1.5; float gas = fbm(q * 1.25); float wisps = fbm(q * 3.2 + gas * 2.0);
  float far = length(p * vec2(0.36, 0.4)); float body = smoothstep(1.02, 0.12, far + (gas - 0.5) * 0.85);
  vec3 color = mix(vec3(0.02, 0.26, 0.36), vec3(0.92, 0.26, 0.3), smoothstep(0.32, 0.66, gas + p.x * 0.05)); color = mix(color, vec3(1.0, 0.68, 0.3), smoothstep(0.5, 0.8, wisps) * 0.75);
  color *= body * (0.25 + wisps * 1.35) * 1.15;
  float stone = max(max(pillar(p, -0.75, 0.85, 0.42, 3.0), pillar(p, 0.32, 0.25, 0.34, 8.0)), pillar(p, 1.15, -0.25, 0.27, 14.0));
  float inside = smoothstep(-0.05, 0.28, stone) * smoothstep(1.0, 0.7, far); float lined = exp(-pow((stone - 0.02) * 5.0, 2.0)) * body;
  color = mix(color, vec3(0.05, 0.018, 0.022) * (0.4 + wisps), inside * 0.93); color += vec3(1.0, 0.62, 0.32) * lined * (0.25 + wisps) * 0.95;
  gl_FragColor = vec4(color * uLit * smoothstep(uLit * 5.0, uLit * 5.0 - 1.4, length(p)), 1.0);
}`),
  ))
  const infants = births.map(([x, y, size], i) => {
    const glow = { uLit: { value: 0 } }
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size * 5, size * 5), glowing({ ...glow, uSize: { value: size * 2.5 }, uTint: { value: new THREE.Color(i % 3 === 1 ? 0xffd9a0 : 0xbcd4ff) } }, FLAT,
      "varying vec2 vAt; uniform float uLit, uSize; uniform vec3 uTint; void main() { vec2 p = vAt / uSize; float r = length(p); float cross = exp(-abs(p.x) * 60.0) * exp(-abs(p.y) * 5.0) + exp(-abs(p.y) * 60.0) * exp(-abs(p.x) * 5.0); gl_FragColor = vec4((mix(uTint, vec3(1.0), 0.5) * (exp(-r * 22.0) * 3.4 + cross * 0.9) + uTint * exp(-r * 5.0) * 0.3) * uLit * smoothstep(1.0, 0.6, r), 1.0); }"))
    mesh.position.set(x, y, 0.3)
    nebula.group.add(mesh)
    return { glow, start: 0.7 + i * 0.9, i }
  })
  let age = 0
  nebula.update = (dt, time, lit) => {
    nursery.uLit.value = lit
    age = lit > 0.5 ? age + dt : 0
    for (const { glow, start, i } of infants) glow.uLit.value = Math.min(1, Math.max(0, age - start) / 0.9) * (0.85 + 0.15 * Math.sin(time * (1.1 + i * 0.3) + i))
  }
  nebula.touch = () => ((age = 0.5), infants.forEach((_, i) => setTimeout(playTone, 700 + i * 900, { frequency: 523 * 2 ** ([0, 4, 7, 11, 14, 19][i] / 12), duration: 2.2, gain: 0.05 })))

  // Earth

  const earth = world.thing("earth", { pool: 0.1, reach: 1.3, anchor: [0, -1.12, 0] })
  const loader = new THREE.TextureLoader()
  const [ground, lights] = [earthGround, earthLights].map((url) => {
    const texture = loader.load(url)
    texture.colorSpace = THREE.SRGBColorSpace
    texture.wrapS = THREE.RepeatWrapping
    texture.anisotropy = 8
    return texture
  })
  const axis = new THREE.Group()
  axis.rotation.z = -0.41
  const globe = new THREE.Group()
  axis.add(globe)
  earth.group.add(axis)
  const daylight = new THREE.Vector3(-0.86, 0.4, 0.3).normalize()
  const land = { uTime: time0, uLit: { value: 0 }, uGround: { value: ground }, uLights: { value: lights }, uSun: { value: daylight }, uTyping: { value: 0 } }
  const sphere = new THREE.Mesh(
    new THREE.SphereGeometry(0.86, 72, 48),
    new THREE.ShaderMaterial({
      uniforms: land,
      vertexShader: "varying vec2 vUv; varying vec3 vN; varying vec3 vP; varying vec3 vEye; void main() { vUv = uv; vP = position; vec4 w = modelMatrix * vec4(position, 1.0); vN = normalize(mat3(modelMatrix) * normal); vEye = normalize(cameraPosition - w.xyz); gl_Position = projectionMatrix * viewMatrix * w; }",
      fragmentShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vP; varying vec3 vEye; uniform sampler2D uGround, uLights; uniform vec3 uSun; uniform float uTime, uLit, uTyping; ${NOISE}
void main() {
  vec3 n = normalize(vN); float day = dot(n, uSun); float isDay = smoothstep(-0.12, 0.22, day);
  vec3 floorColor = texture2D(uGround, vUv).rgb; float water = smoothstep(0.02, 0.09, floorColor.b - floorColor.r);
  vec2 way = vUv * vec2(16.0, 8.0) + vec2(uTime * 0.02, 0.0); float cloud = smoothstep(0.56, 0.84, fbm(way + vec2(fbm(way * 1.3), fbm(way + 7.0)) * 2.2)) * smoothstep(0.02, 0.12, vUv.y) * smoothstep(0.98, 0.88, vUv.y);
  float glint = pow(max(0.0, dot(reflect(-uSun, n), vEye)), 26.0) * water * (1.0 - cloud);
  vec3 color = floorColor * 2.3 * max(0.0, day) + vec3(1.0, 0.85, 0.6) * glint * 0.8; color = mix(color, vec3(0.95, 0.97, 1.0) * (0.06 + max(0.0, day) * 1.15), cloud * 0.85 * isDay);
  // Every light that comes on over there is somebody looking for a word.
  vec2 cell = floor(vUv * vec2(360.0, 180.0)); float asks = pow(max(0.0, sin(uTime * (0.7 + hash(cell) * 1.6) + hash(cell + 4.0) * 50.0)), 24.0);
  float town = texture2D(uLights, vUv).r; color += vec3(1.0, 0.72, 0.36) * town * (1.4 + asks * 9.0 + uTyping * step(0.5, hash(cell + floor(uTime * 9.0))) * 9.0) * (1.0 - isDay);
  float edge = pow(1.0 - max(0.0, dot(n, vEye)), 2.6); color += vec3(0.22, 0.5, 1.0) * edge * (0.12 + isDay * 1.5);
  gl_FragColor = vec4(color * uLit, 1.0);
}`,
    }),
  )
  globe.add(sphere)
  // What is behind the seas is hidden, without an outline.
  world.ink(sphere, 0)
  const shores: number[] = []
  for (let latitude = -57; latitude < 84; latitude += 3) for (let longitude = -180; longitude < 180; longitude += 3) {
    if (!isLand(longitude + 1.5, latitude + 1.5)) continue
    const [a, b, c, d] = [onGlobe(longitude, latitude, 0.875), onGlobe(longitude + 3, latitude, 0.875), onGlobe(longitude + 3, latitude + 3, 0.875), onGlobe(longitude, latitude + 3, 0.875)]
    shores.push(...a, ...b, ...c, ...a, ...c, ...d)
  }
  const coasts = new THREE.BufferGeometry()
  coasts.setAttribute("position", new THREE.BufferAttribute(new Float32Array(shores), 3))
  coasts.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(shores), 3))
  haunt(earth, coasts, [0, 0, 0], [0, 0, 0], globe)
  haunt(earth, new THREE.TorusGeometry(0.88, 0.012, 8, 80))
  const air = new THREE.Mesh(new THREE.PlaneGeometry(3, 3), glowing({ uLit: land.uLit }, FLAT, "varying vec2 vAt; uniform float uLit; void main() { float r = length(vAt); float sunny = 0.35 + 0.65 * smoothstep(-0.9, 0.9, dot(vAt / max(r, 0.01), vec2(-0.86, 0.5))); gl_FragColor = vec4(vec3(0.25, 0.55, 1.0) * exp(-(r - 0.86) * 9.0) * step(0.85, r) * smoothstep(1.5, 1.1, r) * 0.75 * sunny * uLit, 1.0); }"))
  earth.group.add(air)
  earth.update = (dt, time, lit) => {
    land.uLit.value = lit
    land.uTyping.value = Math.max(0, land.uTyping.value - dt * 0.4)
    globe.rotation.y = -2.05 + time * 0.02
  }
  earth.touch = () => {
    land.uTyping.value = 1
    for (let i = 0; i < 9; i++) setTimeout(playNoise, i * 130 + (i % 3) * 40, { frequency: 2100 + (i % 4) * 300, duration: 0.03, gain: 0.25, q: 4 })
  }

  // Probe

  const probe = world.thing("probe", { pool: 0.1, reach: 5, anchor: [0.3, -1.75, 0] })
  const craft = new THREE.Group()
  craft.rotation.set(0.3, -0.5, 0.42, "ZXY")
  probe.group.add(craft)
  const white = { color: 0xe9e7df, roughness: 0.55, isDoubleSided: true }
  const [metal, foil, soot] = [{ color: 0xaab0b8, metalness: 0.9, roughness: 0.35 }, { color: 0xd79b3c, metalness: 0.9, roughness: 0.32, bump: cloth, bumpScale: 2 }, { color: 0x26282d, roughness: 0.7, metalness: 0.4 }]
  probe.add(turned([[0.12, 0], [0.4, 0.04], [0.8, 0.16], [1.12, 0.34], [1.3, 0.48], [1.3, 0.5], [1.12, 0.37], [0.8, 0.19], [0.4, 0.07], [0.12, 0.03]], 60), white, [0, 0.42, 0], [0, 0, 0], craft)
  for (let i = 0; i < 3; i++) {
    const angle = (i * Math.PI * 2) / 3 + 0.4
    probe.add(tube([[Math.cos(angle) * 0.82, 0.62, Math.sin(angle) * 0.82], [Math.cos(angle) * 0.12, 1.32, Math.sin(angle) * 0.12]], 0.022, 6, 2), metal, [0, 0, 0], [0, 0, 0], craft)
  }
  probe.add(turned([[0, 0], [0.16, 0.02], [0.22, 0.1], [0, 0.12]], 24), white, [0, 1.3, 0], [0, 0, 0], craft)
  probe.add(rod(0.62, 0.62, 0.34, 10), soot, [0, 0.16, 0], [0, 0, 0], craft)
  probe.add(rod(0.5, 0.42, 0.16, 10), foil, [0, -0.08, 0], [0, 0, 0], craft)
  for (let i = 0; i < 10; i++) probe.add(box(0.3, 0.26, 0.02, 0.01), i % 3 ? soot : foil, [Math.sin((i + 0.5) * 0.628) * 0.6, 0.16, Math.cos((i + 0.5) * 0.628) * 0.6], [0, (i + 0.5) * 0.628, 0], craft)
  /** A light beam made of three rails and what holds them together. */
  const lattice = (length: number, wide: number, steps: number): THREE.BufferGeometry => {
    const rail = (i: number): [number, number] => [Math.cos((i * Math.PI * 2) / 3) * wide, Math.sin((i * Math.PI * 2) / 3) * wide]
    const parts = [0, 1, 2].map((i) => tube([[0, ...rail(i)], [length, ...rail(i)]], 0.013, 5, 1))
    for (let k = 0; k < steps; k++) for (let i = 0; i < 3; i++) parts.push(tube([[(k * length) / steps, ...rail(i)], [((k + 1) * length) / steps, ...rail(i + 1)]], 0.008, 4, 1))
    return mergeGeometries(parts)
  }
  probe.add(lattice(3.1, 0.07, 16), metal, [-0.6, 0.12, 0], [0, 0, Math.PI + 0.1], craft)
  probe.add(rod(0.05, 0.05, 0.2), white, [-3.65, -0.19, 0], [0, 0, 0.1], craft)
  probe.add(tube([[0.55, 0.08, 0], [1.2, -0.14, 0]], 0.03, 7, 2), metal, [0, 0, 0], [0, 0, 0], craft)
  for (let i = 0; i < 3; i++) {
    probe.add(rod(0.13, 0.13, 0.4, 14), soot, [1.38 + i * 0.42, -0.2 - i * 0.14, 0], [0, 0, 1.25], craft)
    for (let k = 0; k < 6; k++) probe.add(box(0.36, 0.32, 0.012, 0.004), soot, [1.38 + i * 0.42, -0.2 - i * 0.14, 0], [(k * Math.PI) / 6, 0, 1.25 + Math.PI / 2], craft)
  }
  probe.add(tube([[0.1, 0.1, -0.5], [0.5, 0.2, -1.5]], 0.028, 7, 2), metal, [0, 0, 0], [0, 0, 0], craft)
  probe.add(box(0.3, 0.24, 0.36, 0.04), white, [0.55, 0.24, -1.66], [0, 0.3, 0], craft)
  for (const side of [-1, 1]) probe.add(tube([[0.1, -0.1, 0.1], [side * 1.5 + 0.2, -1.75, 0.4]], 0.012, 5, 2), metal, [0, 0, 0], [0, 0, 0], craft)
  // The record, on the side that faces us.
  const engraved = paint(512, 512, (c) => {
    c.fillStyle = "#e9b552"
    c.fillRect(0, 0, 512, 512)
    c.strokeStyle = "rgba(120,72,10,.5)"
    c.lineWidth = 1.4
    for (let r = 30; r < 250; r += 5) c.beginPath(), c.arc(256, 256, r, 0, 7), c.stroke()
    c.strokeStyle = "#5a3406"
    c.lineWidth = 5
    const r = createRandom(14)
    for (let i = 0; i < 14; i++) {
      const [angle, far] = [r() * 6.28, 40 + r() * 80]
      c.beginPath()
      c.moveTo(180, 330)
      c.lineTo(180 + Math.cos(angle) * far, 330 + Math.sin(angle) * far)
      c.stroke()
    }
    for (const [x, y] of [[190, 140], [330, 140]]) c.beginPath(), c.arc(x, y, 44, 0, 7), c.stroke()
    c.strokeRect(300, 290, 100, 72)
    c.beginPath()
    for (let x = 0; x < 100; x += 2) c.lineTo(300 + x, 326 + Math.sin(x * 0.5) * 22 * Math.sin(x * 0.031))
    c.stroke()
  })
  const gold = probe.matter({ color: 0xffffff, map: engraved, metalness: 0.75, roughness: 0.28, emissive: 0xffb848, emissiveMap: engraved, glow: 0.1 })
  const record = new THREE.Group()
  record.position.set(0.12, -0.12, 0.72)
  record.rotation.set(-0.25, 0.42, -0.3)
  craft.add(record)
  probe.add(rod(0.44, 0.44, 0.03, 60), { color: 0xd9a040, metalness: 0.9, roughness: 0.3 }, [0, 0, 0], [Math.PI / 2, 0, 0], record)
  probe.add(new THREE.CircleGeometry(0.43, 60), gold, [0, 0, 0.017], [0, 0, 0], record)
  probe.add(rod(0.035, 0.035, 0.06), soot, [0, 0, 0.01], [Math.PI / 2, 0, 0], record)
  let beats = 0
  probe.update = (dt, time, lit) => {
    // The sound of a heart, for whoever finds it.
    const beat = time % 1.15
    const pulse = Math.exp(-beat * 9) + 0.65 * Math.exp(-Math.abs(beat - 0.3) * 13)
    beats = Math.max(0, beats - dt * 0.3)
    gold.emissiveIntensity = lit * (0.08 + pulse * (0.35 + beats * 1.6))
    craft.rotation.y = -0.5 + Math.sin(time * 0.12) * 0.16
  }
  probe.touch = () => {
    beats = 1
    for (let i = 0; i < 3; i++) for (const [late, frequency] of [[0, 62], [300, 52]]) setTimeout(playTone, i * 1150 + late, { frequency, duration: 0.32, gain: 0.5 })
  }

  // The wall at the end

  const wall = world.thing("wall", { pool: 0.1, reach: 6.4, anchor: [-0.2, -4, 0.9], heart: [0, 2.4, 0] })
  const mason = createRandom(9)
  const [bricks, shades]: [THREE.Matrix4[], number[]] = [[], []]
  const [LONG, HIGH] = [0.62, 0.23]
  for (let row = 0; row < 27; row++) for (let i = -3; i < 4; i++) {
    const [x, y] = [(i + (row % 2) * 0.5) * LONG, -3.1 + row * HIGH]
    const ragged = 1.75 + Math.sin(row * 1.7) * 0.18 + Math.sin(row * 0.6) * 0.22
    const top = 2.75 + Math.sin(x * 2.3) * 0.22 + mason() * 0.12
    if (x < -ragged || x > ragged || y > top || (row < 3 && Math.abs(x) > 0.7 + row * 0.4)) continue
    // Somebody has already taken two of them out, to see.
    if ((row === 20 && i === 1) || (row === 13 && i === -2)) continue
    bricks.push(placeAt([x + (mason() - 0.5) * 0.015, y, (mason() - 0.5) * 0.05], [0, (mason() - 0.5) * 0.03, (mason() - 0.5) * 0.02], [0.97, 0.94, 1]))
    shades.push(mason())
  }
  for (const [x, y, z, turn] of [[2.35, -2.3, 0.5, 0.8], [2.3, 0.4, 0.6, 2.1], [1.5, -3.25, 0.7, 1.4], [-1.9, 3.1, 0.2, 0.3]]) bricks.push(placeAt([x, y, z], [turn, turn * 1.7, turn * 0.6])), shades.push(mason())
  const stack = wall.many(box(LONG - 0.03, HIGH - 0.025, 0.34, 0.02), { color: 0xffffff, bump: cloth, bumpScale: 1.4, roughness: 0.95 }, bricks)
  shades.forEach((shade, i) => stack.setColorAt(i, tone.setHSL(0.028 + shade * 0.02, 0.42 + shade * 0.16, 0.25 + shade * 0.13)))
  wall.add(box(3.1, 5.6, 0.12, 0.02), { color: 0x57504a, roughness: 1, isInkless: true }, [0, -0.35, -0.04])
  const ladder = new THREE.Group()
  ladder.position.set(-0.15, -3.45, 1.75)
  ladder.rotation.set(-0.235, 0, 0.03)
  wall.group.add(ladder)
  const pine = { color: 0xd9a865, roughness: 0.7, bump: cloth }
  for (const x of [-0.36, 0.36]) wall.add(box(0.1, 6.9, 0.07, 0.02), pine, [x, 3.45, 0], [0, 0, 0], ladder)
  for (let i = 0; i < 15; i++) wall.add(rod(0.032, 0.032, 0.7, 10), pine, [0, 0.35 + i * 0.44, 0], [0, 0, Math.PI / 2], ladder)
  wall.add(box(1.7, 0.16, 1.1, 0.04), { color: 0x6d675f, roughness: 1, bump: cloth }, [-0.1, -3.53, 1.6], [0, 0.1, 0])
  // There is something behind, and it shines.
  const beyond = { uLit: { value: 0 }, uPeek: { value: 0 } }
  const dawn = new THREE.Mesh(new THREE.PlaneGeometry(9, 9), glowing(beyond, FLAT, `varying vec2 vAt; uniform float uTime, uLit, uPeek; ${NOISE}
void main() { vec2 p = vAt - vec2(0.0, 0.9); float r = length(p * vec2(1.0, 0.82)), a = atan(p.y, p.x);
  float rays = 0.45 + 0.9 * pow(noise(vec2(a * 7.0, uTime * 0.12)) * 0.6 + noise(vec2(a * 17.0 + 4.0, uTime * 0.2)) * 0.5, 2.0);
  gl_FragColor = vec4(mix(vec3(1.0, 0.94, 0.8), vec3(1.0, 0.6, 0.28), smoothstep(0.4, 3.6, r)) * exp(-r * 0.78) * rays * smoothstep(4.4, 1.8, length(vAt)) * uLit * (1.9 + uPeek), 1.0); }`))
  dawn.position.set(0, 0.6, -0.5)
  wall.group.add(dawn)
  const leak = new THREE.PointLight(0xffd59a, 0, 6, 1.1)
  leak.position.set(0.2, 3.5, 0.55)
  wall.group.add(leak)
  wall.update = (dt, time, lit) => {
    beyond.uLit.value = lit
    beyond.uPeek.value = Math.max(0, beyond.uPeek.value - dt * 0.5)
    leak.intensity = lit * (9 + Math.sin(time * 0.8) + beyond.uPeek.value * 10)
  }
  wall.touch = () => ((beyond.uPeek.value = 1.4), [0, 1, 2, 3].forEach((i) => setTimeout(playNoise, i * 260, { frequency: 520 + i * 60, duration: 0.09, gain: 0.5, q: 2 })))

  // The tree that never chooses

  const tree = world.thing("tree", { pool: 0.1, reach: 6, anchor: [0, -2.72, 0.4], heart: [0, -1.8, 0] })
  const grow = createRandom(30)
  const branches: THREE.BufferGeometry[] = []
  const rooms: { at: THREE.Vector3; way: number }[] = []
  const fork = (from: THREE.Vector3, angle: number, lean: number, length: number, thick: number, depth: number, start: number): void => {
    const way = new THREE.Vector3(Math.sin(angle), Math.cos(angle), Math.sin(lean) * 0.6).normalize()
    const to = from.clone().addScaledVector(way, length)
    const bend = from.clone().lerp(to, 0.5).add(new THREE.Vector3(Math.cos(angle) * (grow() - 0.5) * length * 0.35, 0, 0))
    branches.push(createBranch(from, bend, to, thick, thick * 0.68, start))
    if (!depth) return void rooms.push({ at: to, way: start + length })
    const wide = 0.44 - (5 - depth) * 0.012
    for (const side of [-1, 1]) fork(to, angle * 0.96 + side * wide * (0.85 + grow() * 0.3), lean + side * (grow() - 0.3) * 1.2, length * (0.75 + grow() * 0.07), thick * 0.66, depth - 1, start + length)
  }
  fork(new THREE.Vector3(0, -2.05, 0), 0.02, 0, 1.12, 0.15, 5, 0)
  for (let i = 0; i < 7; i++) {
    const angle = i * 0.9 + 0.3
    const [x, z] = [Math.cos(angle), Math.sin(angle)]
    branches.push(createBranch(new THREE.Vector3(x * 0.04, -1.95, z * 0.04), new THREE.Vector3(x * 0.3, -2.08, z * 0.3), new THREE.Vector3(x * 0.62, -2.42 - (i % 3) * 0.08, z * 0.5), 0.075, 0.018, 0))
  }
  const bark = tree.matter({ color: 0x8d6a52, roughness: 0.75, bump: cloth, emissive: 0xffffff })
  const dressed = bark.onBeforeCompile
  const choice = { value: 0 }
  bark.onBeforeCompile = (shader, renderer) => {
    dressed(shader, renderer)
    shader.uniforms.uChoice = choice
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nattribute float aWay; varying float vWay;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvWay = aWay;")
    // At every fork the light goes both ways.
    shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vWay; uniform float uChoice;").replace("#include <emissivemap_fragment>", "float tail = uChoice - vWay; totalEmissiveRadiance = vec3(0.25, 0.55, 1.0) * smoothstep(0.0, 0.22, tail) * exp(-tail * 2.4) * 1.5 * smoothstep(0.0, 0.3, vWay);")
  }
  bark.customProgramCacheKey = () => "everett"
  tree.add(mergeGeometries(branches), bark)
  tree.add(mould(new THREE.SphereGeometry(0.62, 40, 24, 0, Math.PI * 2, Math.PI * 0.42, Math.PI * 0.58), (p) => p.set(p.x * (1 + Math.sin(p.y * 13) * 0.05), p.y * 0.75 + Math.sin(p.x * 9 + p.z * 7) * 0.03, p.z)), { color: 0x4a3626, roughness: 1, bump: cloth, isDoubleSided: true }, [0, -2.12, 0])
  tree.add(mould(new THREE.CircleGeometry(0.6, 40), (p) => (p.z = 0.05 * Math.sin(p.x * 8) * Math.sin(p.y * 7))), { color: 0x47662f, roughness: 1, bump: cloth }, [0, -2.04, 0], [-Math.PI / 2, 0, 0])
  const scene = (isOther: boolean): THREE.CanvasTexture => paint(64, 64, (c) => {
    c.fillStyle = isOther ? "#23406e" : "#a5672c"
    c.fillRect(0, 0, 64, 64)
    c.fillStyle = isOther ? "#142744" : "#6e3d18"
    c.fillRect(0, 48, 64, 16)
    const glow = c.createRadialGradient(isOther ? 18 : 44, 16, 1, isOther ? 18 : 44, 16, 30)
    glow.addColorStop(0, isOther ? "#dcebff" : "#fff3cf")
    glow.addColorStop(1, "rgba(0,0,0,0)")
    c.fillStyle = glow
    c.fillRect(0, 0, 64, 64)
    c.fillStyle = "#1b1009"
    c.fillRect(isOther ? 30 : 8, 38, 26, 3)
    c.fillRect(isOther ? 32 : 10, 38, 2, 14)
    c.fillRect(isOther ? 52 : 30, 38, 2, 14)
    c.beginPath()
    c.arc(isOther ? 25 : 41, 34, 4, 0, 7)
    c.fill()
    c.fillRect(isOther ? 21 : 37, 38, 8, 14)
  })
  const cabins = rooms.map(({ at }) => placeAt([at.x, at.y + 0.06, at.z], [0, Math.sin(at.x * 3) * 0.25, 0]))
  tree.many(box(0.165, 0.165, 0.12, 0.012), { color: 0x3a2a20, roughness: 0.8 }, cabins)
  const other = 21
  const lamps = [false, true].map((isOther) => {
    const texture = scene(isOther)
    const material = tree.matter({ color: 0, emissive: 0xffffff, emissiveMap: texture, glow: 0 })
    const places = cabins.filter((_, i) => (i === other) === isOther).map((matrix) => matrix.clone().multiply(placeAt([0, 0, 0.0615])))
    const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.135, 0.135), material, places.length)
    places.forEach((matrix, i) => mesh.setMatrixAt(i, matrix))
    tree.group.add(mesh)
    return { material, isOther }
  })
  const farthest = Math.max(...rooms.map(({ way }) => way))
  tree.update = (dt, time, lit) => {
    choice.value = choice.value > farthest + 5 ? 0 : choice.value + dt * 1.05 * lit
    const arrived = Math.exp(-Math.max(0, choice.value - farthest + 0.3) * 0.7) * Number(choice.value > farthest - 0.3)
    for (const { material, isOther } of lamps) material.emissiveIntensity = lit * (isOther ? 3.4 + Math.sin(time * 2.1) * 0.9 : 1.7 + arrived * 1.4)
    tree.group.rotation.y = Math.sin(time * 0.14) * 0.14
  }
  tree.touch = () => ((choice.value = 0), [0, 1, 2, 3, 4, 5].forEach((i) => setTimeout(() => [-1, 1].forEach((side) => playTone({ frequency: 392 * 2 ** ((side * i * 2) / 12), duration: 1.1, gain: 0.05 })), 900 + i * 700)))

  // Two sheets, two rooms

  const branes = world.thing("branes", { pool: 0.1, reach: 2.8, anchor: [0.1, -1.18, 0.4] })
  const pile = new THREE.Group()
  pile.rotation.set(-0.92, 0.12, 0.2)
  branes.group.add(pile)
  const sketch = (isOther: boolean): THREE.CanvasTexture => paint(720, 500, (c) => {
    c.fillStyle = isOther ? "#cfe0ea" : "#f3e8cd"
    c.fillRect(0, 0, 720, 500)
    const r = createRandom(isOther ? 5 : 6)
    for (let i = 0; i < 500; i++) (c.fillStyle = `rgba(90,60,20,${r() * 0.05})`), c.fillRect(r() * 720, r() * 500, r() * 26, 2)
    c.strokeStyle = isOther ? "#1f3f73" : "#3a2c22"
    c.lineWidth = 6
    c.lineCap = c.lineJoin = "round"
    if (isOther) c.translate(720, 0), c.scale(-1, 1)
    const line = (...points: number[]): void => {
      c.beginPath()
      for (let i = 0; i < points.length; i += 2) c.lineTo(points[i] + (r() - 0.5) * 3, points[i + 1] + (r() - 0.5) * 3)
      c.stroke()
    }
    line(190, 120, 530, 120, 530, 330, 190, 330, 190, 120)
    line(190, 120, 50, 40)
    line(530, 120, 670, 40)
    line(190, 330, 50, 455)
    line(530, 330, 670, 455)
    line(235, 155, 330, 155, 330, 245, 235, 245, 235, 155)
    line(282, 155, 282, 245)
    line(400, 335, 400, 270, 505, 270, 505, 335)
    line(425, 268, 425, 215, 485, 215, 485, 268)
    line(250, 370, 330, 370, 350, 425, 220, 425, 250, 370)
    line(360, 40, 360, 100)
    c.beginPath()
    c.arc(360, 116, 16, 0, 7)
    if (isOther) c.stroke()
    else (c.fillStyle = "#f0a52c"), c.fill(), c.stroke()
  })
  const sheets = [true, false].map((isOther, i) => {
    const matter = { color: 0xffffff, map: sketch(isOther), roughness: 0.9, isDoubleSided: true, emissive: 0xffffff, glow: 0.05 }
    const shape = new THREE.PlaneGeometry(2.6, 1.8, 24, 16)
    const sheet = branes.add(shape, matter, [isOther ? 0.3 : -0.25, isOther ? -0.34 : 0.22, i * 0.62 - 0.3], [0, 0, isOther ? -0.13 : 0.06], pile)
    return { sheet, rest: Float32Array.from(shape.attributes.position.array), i }
  })
  branes.add(rod(0.016, 0.004, 1.5, 8), { color: 0xd9dde2, metalness: 0.95, roughness: 0.2 }, [0.04, 0.02, 0.1], [Math.PI / 2, 0, 0], pile)
  branes.add(turned([[0, 0], [0.13, 0.01], [0.14, 0.05], [0.07, 0.09], [0.06, 0.2], [0.11, 0.25], [0.1, 0.3], [0, 0.32]], 30), { color: 0xc92f22, roughness: 0.25 }, [0.04, 0.02, 0.36], [Math.PI / 2, 0, 0], pile)
  let shiver = 0
  branes.update = (dt, time) => {
    shiver = Math.max(0, shiver - dt * 0.6)
    for (const { sheet, rest, i } of sheets) {
      const { position } = sheet.geometry.attributes
      for (let k = 0; k < position.count; k++) {
        const [x, y] = [rest[k * 3], rest[k * 3 + 1]]
        // Nothing moves where the pin holds.
        const free = Math.min(1, Math.hypot(x, y) * 0.8)
        position.setZ(k, free * (0.07 * Math.sin(x * 2.1 + time * 0.9 + i * 2) + 0.05 * Math.sin(y * 3 - time * 0.7 + i) + shiver * 0.06 * Math.sin(Math.hypot(x, y) * 14 - time * 16)))
      }
      position.needsUpdate = true
      sheet.geometry.computeVertexNormals()
    }
  }
  branes.touch = () => ((shiver = 1), playNoise({ frequency: 3200, duration: 0.35, gain: 0.25, q: 0.7 }))

  // The blackboard

  const board = world.thing("blackboard", { pool: 0.1, reach: 3.2, anchor: [-0.75, -1.55, 0.5] })
  board.group.rotation.set(-0.04, -0.3, 0.03)
  const chalk = paint(1200, 760, (c) => {
    c.fillStyle = "#16241f"
    c.fillRect(0, 0, 1200, 760)
    const r = createRandom(8)
    for (let i = 0; i < 70; i++) {
      const smear = c.createLinearGradient(0, 0, 340, 0)
      for (const [stop, alpha] of [[0, 0], [0.5, 0.045], [1, 0]]) smear.addColorStop(stop, `rgba(225,235,225,${alpha})`)
      c.save()
      c.translate(r() * 1100, r() * 740)
      c.rotate((r() - 0.5) * 0.7)
      c.fillStyle = smear
      c.fillRect(0, 0, 340, 26 + r() * 30)
      c.restore()
    }
    c.fillStyle = c.strokeStyle = "rgba(238,240,228,.86)"
    c.lineCap = "round"
    c.font = "italic 58px 'Snell Roundhand', 'Segoe Script', cursive"
    c.fillText("S = − T⁄2 ∫ d²σ √−h hᵃᵇ ∂ₐX ∂ᵦX", 70, 100)
    c.lineWidth = 3.5
    // The first ways a string can hum.
    for (let mode = 1; mode < 4; mode++) for (const side of [-1, 1]) {
      c.beginPath()
      for (let x = 0; x <= 220; x += 4) c.lineTo(80 + x, 505 + mode * 58 + side * 21 * Math.sin((x / 220) * Math.PI * mode))
      c.stroke()
    }
    c.font = "36px 'Snell Roundhand', 'Segoe Script', cursive"
    for (let mode = 1; mode < 4; mode++) c.fillText(`n = ${mode}`, 325, 517 + mode * 58)
    for (let i = 0; i < 9; i++) {
      c.beginPath()
      c.ellipse(560, 610, 105, 34, (i * Math.PI) / 9, 0, 7)
      c.stroke()
    }
    c.fillText("10 = 4 + 6", 480, 745)
  })
  board.add(new THREE.PlaneGeometry(3.3, 2.09), { color: 0xffffff, map: chalk, roughness: 0.95, emissive: 0xffffff, emissiveMap: chalk, glow: 0.12 }, [0, 0, 0.02])
  const oak = { color: 0x9a6a3c, roughness: 0.6, bump: cloth }
  board.add(box(3.4, 2.2, 0.06, 0.02), oak, [0, 0, -0.03])
  for (const y of [-1.1, 1.1]) board.add(box(3.6, 0.13, 0.12, 0.03), oak, [0, y, 0.01])
  for (const x of [-1.73, 1.73]) board.add(box(0.13, 2.3, 0.12, 0.03), oak, [x, 0, 0.01])
  board.add(box(3, 0.05, 0.2, 0.015), oak, [0, -1.18, 0.13])
  for (const [x, turn, color] of [[-0.9, 0.2, 0xf4f3ea], [-0.65, -0.3, 0xf4f3ea], [0.7, 0.1, 0xf0c94c]]) board.add(rod(0.026, 0.026, 0.2, 10), { color, roughness: 1 }, [x, -1.13, 0.16], [0, turn, Math.PI / 2])
  board.add(box(0.34, 0.1, 0.13, 0.03), { color: 0x4b3a5a, roughness: 1, bump: cloth }, [1.15, -1.11, 0.16])
  for (const x of [-1.25, 1.25]) {
    board.add(tube([[x * 0.9, 1.15, -0.12], [x * 1.1, -1.72, -0.1]], 0.05, 8, 2), oak)
    board.add(tube([[x, 1.15, -0.1], [x * 1.05, -1.6, -0.9]], 0.04, 8, 2), oak)
  }
  const [left, right]: Vec[] = [[-1.2, 0.22, 0.1], [1.2, 0.3, 0.1]]
  for (const at of [left, right]) {
    board.add(turned([[0, 0], [0.085, 0.004], [0.09, 0.03], [0.05, 0.055], [0, 0.06]], 24), { color: 0xe0b04c, metalness: 0.95, roughness: 0.2 }, [at[0], at[1], 0.07], [Math.PI / 2, 0, 0])
  }
  const cord = board.matter({ color: 0xff7a4a, roughness: 0.6, emissive: 0xff5a2a, glow: 0.7 })
  const string = board.add(tube([left, [0, 0.26, 0.1], right], 0.017, 6, 90), cord)
  const straight = Float32Array.from(string.geometry.attributes.position.array)
  board.add(box(0.86, 0.5, 0.012, 0.004), { color: 0xf5e9c4, roughness: 0.9 }, [1.02, -0.62, 0.05], [0, 0, -0.07])
  const note = paint(512, 300, (c) => {
    c.fillStyle = "#f5e9c4"
    c.fillRect(0, 0, 512, 300)
    c.fillStyle = "#27324f"
    c.font = "54px 'Snell Roundhand', 'Segoe Script', cursive"
    c.textAlign = "center"
    for (const [i, text] of t("Ne pas confondre;le dessin;et la preuve", "Do not mistake;the drawing;for the proof").split(";").entries()) c.fillText(text, 256, 88 + i * 74)
  })
  board.add(new THREE.PlaneGeometry(0.84, 0.49), { color: 0xffffff, map: note, roughness: 0.9, emissive: 0xffffff, emissiveMap: note, glow: 0.1, isInkless: true }, [1.02, -0.62, 0.058], [0, 0, -0.07])
  let pluck = 0.25
  board.update = (dt, time) => {
    pluck += (0.12 - pluck) * (1 - Math.exp(-dt * 0.8))
    const { position } = string.geometry.attributes
    for (let i = 0; i < position.count; i++) {
      const u = (straight[i * 3] - left[0]) / (right[0] - left[0])
      const swing = Math.sin(Math.PI * u) * Math.sin(time * 9) * 0.5 + Math.sin(Math.PI * 2 * u) * Math.sin(time * 14) * 0.6 + Math.sin(Math.PI * 3 * u) * Math.sin(time * 21) * 0.35
      position.setY(i, straight[i * 3 + 1] + swing * pluck)
    }
    position.needsUpdate = true
  }
  board.touch = () => ((pluck = 0.62), playTone({ frequency: 110, duration: 3, gain: 0.22, type: "triangle" }), playTone({ frequency: 220, duration: 2, gain: 0.08, type: "triangle" }))

  // A window, so far away that it could be a star

  const pane = world.thing("window", { pool: 0.1, reach: 5, anchor: [0, -2.3, 0.4] })
  const [glassWide, glassHigh] = GLASS
  pane.add(new THREE.PlaneGeometry(glassWide, glassHigh), { color: 0, emissive: 0xffffff, emissiveMap: pictureOf("room"), glow: 1.15, isInkless: true }, [0, 0, 0.02])
  const homely = { uLit: { value: 0 } }
  const lamp = new THREE.Mesh(new THREE.PlaneGeometry(glassWide, glassHigh), glowing(homely, FLAT, "varying vec2 vAt; uniform float uLit; void main() { gl_FragColor = vec4(mix(vec3(1.0, 0.72, 0.36), vec3(0.9, 0.42, 0.14), length(vAt - vec2(0.5, 0.5)) * 0.5) * uLit * 0.75, 1.0); }"))
  lamp.position.z = 0.03
  pane.group.add(lamp)
  const painted = { color: 0xf1e6cd, roughness: 0.6 }
  for (const x of [-1, 1]) pane.add(box(0.2, glassHigh + 0.4, 0.3, 0.04), painted, [x * (glassWide / 2 + 0.1), 0, 0.05])
  for (const y of [-1, 1]) pane.add(box(glassWide + 0.4, 0.2, 0.3, 0.04), painted, [0, y * (glassHigh / 2 + 0.1), 0.05])
  pane.add(box(glassWide + 0.9, 0.16, 0.6, 0.04), painted, [0, -glassHigh / 2 - 0.26, 0.2])
  const casements = [-1, 1].map((side) => {
    const casement = new THREE.Group()
    casement.position.set((side * glassWide) / 2, 0, 0.12)
    pane.group.add(casement)
    const middle = (-side * glassWide) / 4
    for (const x of [-0.05, -glassWide / 2 + 0.05]) pane.add(box(0.1, glassHigh, 0.08, 0.02), painted, [side * x, 0, 0], [0, 0, 0], casement)
    for (const y of [-glassHigh / 2 + 0.05, 0.1, glassHigh / 2 - 0.05]) pane.add(box(glassWide / 2, 0.09, 0.08, 0.02), painted, [middle, y, 0], [0, 0, 0], casement)
    return { casement, side }
  })
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(26, 26), glowing(homely, FLAT, "varying vec2 vAt; uniform float uLit, uTime; void main() { vec2 p = abs(vAt); float r = length(max(p - vec2(2.1, 1.2), 0.0)); float ray = exp(-p.x * 3.0) * exp(-p.y * 0.42) + exp(-p.y * 3.0) * exp(-p.x * 0.42); gl_FragColor = vec4(vec3(1.0, 0.74, 0.4) * (exp(-r * 0.9) * 0.4 + ray * (0.5 + 0.12 * sin(uTime * 1.9))) * uLit * smoothstep(13.0, 8.0, length(vAt)), 1.0); }"))
  halo.position.z = -0.3
  pane.group.add(halo)
  pane.update = (_, __, lit) => {
    homely.uLit.value = lit * (1 - THREE.MathUtils.smoothstep(pane.opening, 0.1, 0.85))
    const open = THREE.MathUtils.smoothstep(pane.opening, 0.5, 0.92)
    for (const { casement, side } of casements) casement.rotation.y = side * 1.95 * open
  }

  // A star that moves. Stars do not move.

  const letter = world.thing("letter", { pool: 0.1, reach: 2.4, anchor: [0, -1.05, 0] })
  const written = paint(512, 512, (c) => {
    c.fillStyle = "#eef2fa"
    c.fillRect(0, 0, 512, 512)
    c.strokeStyle = "rgba(38,52,92,.62)"
    c.lineWidth = 3
    const r = createRandom(2018)
    for (let y = 26; y < 500; y += 19) {
      for (let x = 22; x < (r() < 0.2 ? 260 : 440); x += 12) {
        const end = x + 14 + r() * 44
        c.beginPath()
        for (; x < end; x += 2) c.lineTo(x, y + Math.sin(x * 0.9 + y) * 3 * r())
        c.stroke()
      }
    }
  })
  const plane = new THREE.Group()
  letter.group.add(plane)
  /** One fold of paper: three corners, and where they are on the sheet. */
  const fold = (corners: Vec[], sheet: [number, number][]): void => {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(corners.flat(), 3))
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute(sheet.flat(), 2))
    geometry.computeVertexNormals()
    letter.add(geometry, { color: 0xffffff, map: written, roughness: 0.85, emissive: 0x9db9ff, glow: 0.08, isDoubleSided: true }, [0, 0, 0], [0, 0, 0], plane)
  }
  const [nose, keel]: Vec[] = [[1.35, 0, 0], [-1, -0.46, 0]]
  for (const side of [-1, 1]) {
    const [inner, tip]: Vec[] = [[-1, 0.02, side * 0.07], [-1.08, 0.2, side * 0.92]]
    fold([nose, inner, tip], [[0.5, 1], [0.5 + side * 0.06, 0], [0.5 + side * 0.48, 0]])
    fold([nose, keel, inner], [[0.5, 1], [0.5 + side * 0.24, 0], [0.5 + side * 0.06, 0]])
  }
  const wandering = { uShine: { value: 0 } }
  const star = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.1), glowing(wandering, FLAT, "varying vec2 vAt; uniform float uShine; void main() { float far = length(vAt) / 0.55; gl_FragColor = vec4(vec3(0.72, 0.83, 1.0) * (exp(-far * far * 420.0) * 1.1 + exp(-far * 18.0) * 0.12) * uShine * smoothstep(1.0, 0.6, far), 1.0); }"))
  world.scene.add(star)
  let roll = 0
  letter.touch = () => {
    roll = 1
    playNoise({ frequency: 2400, duration: 0.4, gain: 0.18, q: 0.6 })
    ;[0, 7, 12].forEach((note, i) => setTimeout(playTone, i * 220, { frequency: 392 * 2 ** (note / 12), duration: 2.2, gain: 0.06 }))
  }
  const fly = (dt: number, time: number): void => {
    const [wide, high] = [Math.sin(time * 0.13), Math.sin(time * 0.21 + 1)]
    plane.position.set(wide * 0.75, high * 0.28, 0)
    roll = Math.max(0, roll - dt * 0.7)
    plane.rotation.set(0.62 + Math.cos(time * 0.21 + 1) * 0.1 + roll * roll * Math.PI * 2, -0.38, 0.2 + Math.cos(time * 0.13) * 0.09)
    letter.group.updateWorldMatrix(true, false)
    star.position.copy(plane.position).applyMatrix4(letter.group.matrixWorld)
    wandering.uShine.value = (0.8 + 0.2 * Math.sin(time * 1.7)) * (1 - letter.lit)
  }

  // Where everything floats, for a wide window or for a tall one

  const reaches = new Map([...world.things.values()].map((thing) => [thing.key, thing.reveal.uReach.value]))
  let shape = ""
  const arrange = (): void => {
    const next = innerWidth < innerHeight ? "tall" : "wide"
    if (next === shape) return
    shape = next
    for (const [key, { depth, [next]: spot }] of Object.entries(LAYOUT)) {
      const thing = world.things.get(key)!
      thing.group.position.set(spot[0] * depth * HALF * (next === "tall" ? TALL : WIDE), spot[1] * depth * HALF, EYE - depth)
      thing.group.scale.setScalar(spot[2])
      thing.reveal.uReach.value = reaches.get(key)! * spot[2]
    }
  }
  arrange()
  // The more that has been named, the more of the night there is to see.
  let day = 0
  world.update = (dt, time) => {
    arrange()
    time0.value = time
    fly(dt, time)
    for (const { mesh, thing } of ghosts) mesh.visible = thing.lit < 0.35
    let sum = 0
    // The night owes nothing to the letter: nobody is told that it is missing.
    for (const thing of world.things.values()) if (thing !== letter) sum += thing.lit
    day += (sum / (world.things.size - 1) - day) * (1 - Math.exp(-dt * 1.5))
    heaven.uDay.value = day
    world.common.uEverywhere.value = 0.05 + day * 0.4
  }
  return world
}

export const place: PlaceModule = { names, line: t("Ça a l’air vide.\nC’est surtout très grand.", "It looks empty.\nMostly, it is very big."), build }
