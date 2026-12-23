import * as THREE from "three"
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js"
import { createWoodTexture } from "../../../hub/textures.ts"
import { t } from "../../../shared/i18n.ts"
import { createRandom } from "../../../shared/random.ts"
import { canBeHeard, isSilenced, isSoundOn, playNoise, playTone, setSound } from "../../../shared/sound.ts"
import type { Song } from "../deck.ts"
import { type Action, ball, box, grain, mould, paint, placeAt, rod, slab, type Spot, type Thing, tube, turned, type Vec, World } from "../kit.ts"
import { type Context, type Name, name, type PlaceModule } from "../places.ts"
import { Fire, tongue } from "./fire.ts"
import { createScore, Strings } from "./gnossienne.ts"
import { Pyre } from "./pyre.ts"
import { clack, clunk, createRadio, roll } from "./radio.ts"
import { Battle } from "./battle.ts"
import { ROUND_LENGTH, Storm, stormAt, voiceAt } from "./round.ts"
import { COUNT_IN, createSolo, type Drum, ENOUGH, STEP, Streak } from "./solo.ts"
import { FLAMES, follow, ROUND, UNISON } from "./songs.ts"
import { Unison, walk } from "./unison.ts"

const MEMORY = { isMemory: true }
const names: readonly Name[] = [
  name("drums", t("batterie,tambour,caisse claire,baguettes", "drums,drum,snare,drumsticks"), t("Sur la peau de la caisse claire, chaque coup fait sauter un petit cercle blanc.", "On the skin of the snare, every hit makes a small white circle jump."), MEMORY),
  name("flame", t("flammes,feu,flamme,pyrotechnie", "flames,fire,flame,pyrotechnics"), t("Une petite brûlure ronde traverse le billet. Par le trou, tu vois la scène depuis la fosse.", "A small round burn goes through the ticket. Through the hole, you see the stage from the pit."), MEMORY),
  name("battle", t("micros,micro,battle,rap,rap russe,140 BPM,кубок мц", "microphones,microphone,battle,rap,russian rap,140 BPM,кубок мц"), t("Deux micros se font face. Sous le premier, le sol a gardé l’empreinte de deux chaussures. Sous le second, celle d’un clavier.", "Two microphones face to face. Under the first, the floor has kept the print of two shoes. Under the second, that of a keyboard."), MEMORY),
  name("cassette", t("cassette,mixtape,АТЛ,Скриптонит,10AGE,Макс Корж", "cassette,tape,mixtape,АТЛ,Скриптонит,10AGE,Макс Корж"), t("Les titres alternent entre deux alphabets. La tête de lecture a trouvé un passage entre les deux faces.", "The titles switch between two alphabets. The playhead has found a passage between the two sides."), MEMORY),
  name("ticket", t("billet,ticket,Till Lindemann,20.11.2025,20 novembre 2025,Paris", "ticket,Till Lindemann,20.11.2025,20 november 2025,Paris"), t("Paris, 20.11.2025. Le billet est plié sur le nom de la tournée. À l’intérieur, une liste écrite à la main.", "Paris, 20.11.2025. The ticket is folded over the name of the tour. Inside, a handwritten list."), MEMORY),
  name("setlist", t("liste,setlist,feuille,papier", "list,setlist,sheet,paper"), t("Entre deux titres, un blanc de la largeur exacte d’un mot. Le papier est usé à cet endroit.", "Between two titles, a gap exactly one word wide. The paper is worn at that spot."), MEMORY),
  name("audience", t("public,foule,fosse,mains,concert", "audience,crowd,pit,hands,concert"), t("Les téléphones disparaissent dans les poches. Le refrain continue à faire de la lumière.", "The phones go back into the pockets. The chorus still gives off light."), MEMORY),
  name("poster", t("affiche,Мастяк,mastyak,chrono,poster", "poster,Мастяк,mastyak,clock,timer"), t("Troisième round. Au bord de l’affiche, le chrono est déjà lancé.", "Third round. At the edge of the poster, the clock is already running."), MEMORY),
  name("record", t("disque,vinyle,Горгород,gorgorod,Oxxxymiron,оксимирон,tour", "record,vinyl,Горгород,gorgorod,Oxxxymiron,оксимирон,tower"), t("Une ville tient sur un disque. Du haut de la tour, chaque rue ressemble à une ligne de texte.", "A city fits on a record. From the top of the tower, every street looks like a line of text."), MEMORY),
  name("daisy", t("marguerite,fleur,Лёшка,Поворот не туда,Daisy", "daisy,flower,Лёшка,Поворот не туда"), t("Tu reconnais la voix avant de reconnaître le titre. Dans le virage, une marguerite a poussé entre les pistes.", "You know the voice before you know the title. In the bend, a daisy has grown between the tracks."), MEMORY),
  name("dictionary", t("dictionnaire,traduction,paroles,texte", "dictionary,translation,lyrics,text"), t("Un mot souligné trois fois. En français, il en faut sept pour le dire, et on perd la rime.", "One word, underlined three times. In French, it takes seven to say it, and the rhyme is lost."), MEMORY),
  name("piano", t("piano,touches,clavier", "piano,keys,keyboard"), t("Quatre-vingt-huit touches et le silence. Le silence se joue aussi, c’est la touche la plus difficile.", "Eighty-eight keys and silence. Silence is played too, and it is the hardest key."), MEMORY),
  name("radio", t("radio,poste,poste radio,radiocassette,magnétophone,ghetto-blaster,boombox,antenne", "radio,boombox,ghetto blaster,tape player,tape recorder,stereo,aerial"), t("L’antenne cherche une station qui n’émet plus. Le compartiment, lui, attend quelque chose qui se rembobine au crayon.", "The aerial is looking for a station that has gone silent. The bay is waiting for something that is rewound with a pencil."), MEMORY),
  name("speaker", t("enceinte,ampli,mur de son,haut-parleur", "speaker,amp,wall of sound,loudspeaker"), t("La basse arrive dans la poitrine avant d’arriver aux oreilles.", "The bass gets to your chest before it gets to your ears.")),
]

const BEAT = 140 / 60
/** Many shapes as one, so that they can be repeated. */
function merge(...parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  return mergeGeometries(parts.map((part) => (part.index ? part.toNonIndexed() : part)))!
}
const moved = (geometry: THREE.BufferGeometry, at: Vec, turn: Vec = [0, 0, 0], scale: number | Vec = 1): THREE.BufferGeometry => geometry.applyMatrix4(placeAt(at, turn, scale))
const circle = (x: number, y: number, radius: number, steps = 40): [number, number][] => Array.from({ length: steps }, (_, i) => [x + Math.cos((i / steps) * Math.PI * 2) * radius, y + Math.sin((i / steps) * Math.PI * 2) * radius])

/** Somebody seen from behind, arms in the air. */
function createDancer(left: Vec[], right: Vec[]): THREE.BufferGeometry {
  const parts = [
    moved(turned([[0, 0.72], [0.12, 0.73], [0.175, 0.8], [0.165, 0.98], [0.225, 1.26], [0.205, 1.38], [0.075, 1.45], [0.065, 1.55]], 16), [0, 0, 0], [0, 0, 0], [1, 1, 0.66]),
    ...[-1, 1].flatMap((side) => [
      tube([[side * 0.08, 0.82, 0], [side * 0.105, 0.44, 0.02], [side * 0.12, 0.06, 0.04]], 0.066, 8, 6),
      moved(ball(0.07, 8), [side * 0.125, 0.04, -0.02], [0, 0, 0], [0.85, 0.6, 1.7]),
    ]),
    moved(ball(0.125, 14), [0, 1.67, 0], [0, 0, 0], [0.92, 1.14, 1]),
  ]
  for (const arm of [left, right]) {
    parts.push(tube(arm, 0.048, 7, 10))
    const [x, y, z] = arm.at(-1)!
    parts.push(moved(ball(0.06, 8), [x, y + 0.04, z], [0, 0, 0], [1, 1.2, 0.55]))
    for (let i = 0; i < 4; i++) parts.push(tube([[x - 0.035 + i * 0.024, y + 0.08, z], [x - 0.05 + i * 0.034, y + 0.17 - Math.abs(i - 1.5) * 0.014, z - 0.01]], 0.012, 5, 2))
  }
  return merge(...parts)
}

/** Inside the headphones: a concert on the left, a battle on the right, and the instruments that are played at home. */
function build({ deck, say, stand: goTo, standing, fillScreen, rehearse }: Context): World {
  const world = new World()
  Object.assign(world.view, { fov: 40, sway: 1.1, wide: 1.42, tall: 1.46, near: 0.1, far: 90 })
  world.view.position.set(0, 6.2, 15)
  world.view.target.set(0, 2.6, 0)
  world.bloom = 0.26
  const concrete = grain(61, 80, 7)
  const cloth = grain(62, 40, 5, true)
  const wood = createWoodTexture()
  const shows = { city: new Unison(), pyre: new Pyre(), storm: new Storm(), battle: new Battle() }
  const steel = { color: 0x5b6068, metalness: 0.85, roughness: 0.42 }
  const chrome = { color: 0xd4d8dd, metalness: 0.96, roughness: 0.16 }

  // The hall

  world.set(new THREE.PlaneGeometry(60, 70), { color: 0x4a474c, bump: concrete, bumpScale: 0.5, roughness: 0.46 }, [0, 0, 28], [-Math.PI / 2, 0, 0])
  const wall = paint(1024, 512, (c) => {
    const r = createRandom(12)
    c.fillStyle = "#6a5f5c"
    c.fillRect(0, 0, 1024, 512)
    for (let i = 0; i < 700; i++) (c.fillStyle = `rgba(${r() < 0.5 ? "30,24,26" : "170,140,120"},${r() * 0.09})`), c.fillRect(r() * 1024, r() * 512, 20 + r() * 120, 6 + r() * 60)
    for (let i = 0; i < 60; i++) {
      const x = r() * 1024
      const run = c.createLinearGradient(0, 0, 0, 200 + r() * 300)
      run.addColorStop(0, "rgba(110,52,24,.5)")
      run.addColorStop(1, "rgba(110,52,24,0)")
      c.fillStyle = run
      c.fillRect(x, 0, 3 + r() * 12, 512)
    }
  })
  wall.repeat.set(1.6, 2)
  world.set(new THREE.PlaneGeometry(42, 22), { color: 0xffffff, map: wall, bump: concrete, roughness: 0.95 }, [0, 11, -5.1])
  for (const x of [-10.4, -7.6, -0.75, 2.75, 7.6, 10.4]) {
    world.set(box(0.42, 22, 0.07, 0.01), steel, [x, 11, -4.72])
    world.set(box(0.07, 22, 0.36, 0.01), steel, [x, 11, -4.9])
  }
  const bars: THREE.Matrix4[] = []
  for (let i = 0; i < 26; i++) {
    const x = -10.4 + i * 0.8
    bars.push(placeAt([x + 0.4, 6.92, -2.8], [0, 0, i % 2 ? 0.86 : -0.86], [1, 1.06, 1]), placeAt([x + 0.4, 6.92, -3.4], [0, 0, i % 2 ? -0.86 : 0.86], [1, 1.06, 1]))
  }
  const lattice = new THREE.InstancedMesh(rod(0.022, 0.022, 1, 6), world.matter(steel), bars.length)
  bars.forEach((matrix, i) => lattice.setMatrixAt(i, matrix))
  world.scene.add(lattice)
  for (const [y, z] of [[6.58, -2.8], [7.26, -2.8], [6.58, -3.4], [7.26, -3.4]]) world.set(rod(0.045, 0.045, 24, 10), steel, [0, y, z], [0, 0, Math.PI / 2])

  const hall = [...world.scene.children]

  // Light: warm on the side of the concert, cold on the side of the battle

  world.scene.add(new THREE.HemisphereLight(0xc7b8d8, 0x2a1c16, 0.42))
  const key = new THREE.SpotLight(0xffe2bd, 105, 40, 0.62, 0.7, 1.6)
  key.position.set(1.5, 11, 10)
  key.target.position.set(0, 0.8, -1.5)
  key.castShadow = true
  key.shadow.mapSize.set(2048, 2048)
  key.shadow.bias = -0.0005
  key.shadow.normalBias = 0.03
  key.shadow.radius = 4
  const ember = new THREE.SpotLight(0xff5a24, 74, 26, 0.75, 0.9, 1.7)
  ember.position.set(-9.5, 6, 2)
  ember.target.position.set(-2.5, 1.2, -2)
  const frost = new THREE.SpotLight(0x6f9dff, 84, 26, 0.75, 0.9, 1.7)
  frost.position.set(10, 6.4, 1.5)
  frost.target.position.set(3.2, 1.2, -1.4)
  for (const light of [key, ember, frost]) world.scene.add(light, light.target)
  const haze: { glow: { value: number }; group: THREE.Mesh; lean: number; pace: number; side: number }[] = []
  const beam = (x: number, color: number, lean: number, pace: number): void => {
    const lamp = turned([[0, 0.34], [0.13, 0.34], [0.17, 0.2], [0.2, -0.08], [0.17, -0.08], [0.12, 0.1], [0, 0.12]], 24)
    const head = world.set(lamp, { color: 0x1d1d21, roughness: 0.5, metalness: 0.5, isDoubleSided: true }, [x, 6.32, -2.75], [0, 0, lean])
    const glow = { value: 0 }
    const cone = mould(new THREE.CylinderGeometry(0.15, 1.5, 7.4, 40, 1, true), (p) => (p.y -= 3.8))
    head.add(new THREE.Mesh(cone, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { uGlow: glow, uColor: { value: new THREE.Color(color) } },
      vertexShader: "varying vec3 vP; varying vec3 vN; varying vec3 vV; void main() { vP = position; vec4 v = modelViewMatrix * vec4(position, 1.0); vV = v.xyz; vN = normalMatrix * normal; gl_Position = projectionMatrix * v; }",
      fragmentShader: "varying vec3 vP; varying vec3 vN; varying vec3 vV; uniform float uGlow; uniform vec3 uColor; void main() { float soft = pow(abs(dot(normalize(vN), normalize(vV))), 2.2); float fall = 1.0 + vP.y / 7.5; gl_FragColor = vec4(uColor * soft * uGlow * fall * fall * 0.2, 1.0); }",
    })))
    haze.push({ glow, group: head, lean, pace, side: Math.sign(x + 0.5) })
    hall.push(head)
  }
  beam(-6.2, 0xff6a2a, 0.22, 0.31)
  beam(-3.4, 0xff8a3a, -0.16, 0.42)
  beam(-1.2, 0xffc58a, 0.04, 0.27)
  beam(2.95, 0x9db4ff, 0.05, 0.37)
  beam(5.4, 0x7fa2ff, 0.06, 0.29)

  // The concert

  const before = new Set(world.scene.children)
  const grid = paint(64, 64, (c) => {
    c.fillStyle = "#8a8a90"
    c.fillRect(0, 0, 64, 64)
    c.fillStyle = "#17171a"
    for (const [x, y] of [[4, 4], [36, 4], [4, 36], [36, 36]]) c.fillRect(x, y, 24, 24)
  })
  grid.repeat.set(16, 7)
  world.set(box(3.9, 0.08, 1.7, 0.02), { color: 0xffffff, map: grid, metalness: 0.7, roughness: 0.5 }, [-3.05, 0.92, -4])
  world.set(box(3.9, 0.12, 0.1, 0.02), steel, [-3.05, 0.84, -3.16])
  for (let i = 0; i < 6; i++) {
    world.set(rod(0.04, 0.04, 0.9, 10), steel, [-4.95 + i * 0.76, 0.44, -3.2])
    if (i < 5) world.set(rod(0.022, 0.022, 1.12, 8), steel, [-4.57 + i * 0.76, 0.44, -3.2], [0, 0, i % 2 ? 0.75 : -0.75])
  }

  hall.push(...world.scene.children.filter((object) => !before.has(object)))

  const speaker = world.thing("speaker", { at: [-6.05, 0, -3.5], turn: 0.3, pool: 3.4, reach: 4.4, anchor: [0.1, 3.95, 0.7], heart: [0, 2.2, 0.4] })
  const tolex = { color: 0x24242a, bump: cloth, bumpScale: 1.2, roughness: 0.85 }
  const mesh = paint(64, 64, (c) => {
    c.fillStyle = "#3a3a42"
    c.fillRect(0, 0, 64, 64)
    c.fillStyle = "#0c0c0f"
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) c.beginPath(), c.arc(x * 8 + (y % 2) * 4, y * 8 + 4, 2.7, 0, 7), c.fill()
  })
  mesh.repeat.set(5, 6)
  const membranes: { cone: THREE.Mesh; rest: number; size: number }[] = []
  const membrane = turned([[0, 0.035], [0.12, 0.03], [0.17, 0.0], [0.2, -0.04], [0.43, 0.06], [0.45, 0.085], [0.48, 0.09], [0.5, 0.065]], 44)
  const surround = new THREE.TorusGeometry(0.52, 0.035, 12, 48)
  for (let row = 0; row < 3; row++) for (const side of [-1, 1]) {
    const [x, y] = [side * 0.62, 0.72 + row * 1.44]
    speaker.add(box(1.2, 1.4, 0.95, 0.05), tolex, [x, y, 0])
    speaker.add(box(1.08, 1.28, 0.02, 0.02), { color: 0xffffff, map: mesh, roughness: 0.7, metalness: 0.4, isInkless: true }, [x, y, 0.475])
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) speaker.add(ball(0.055, 10), chrome, [x + sx * 0.56, y + sy * 0.66, 0.44])
    const big = row < 2
    const size = big ? 1 : 0.62
    for (const [cx, cy] of big ? [[0, 0]] : [[-0.27, 0.27], [0.27, 0.27], [-0.27, -0.29], [0.27, -0.29]]) {
      const scale = big ? 1 : 0.47
      const cone = speaker.add(membrane, { color: 0x3b3a40, roughness: 0.55, isDoubleSided: true }, [x + cx, y + cy, 0.5], [Math.PI / 2, 0, 0])
      cone.scale.setScalar(scale)
      const ring = speaker.add(surround, chrome, [x + cx, y + cy, 0.5])
      ring.scale.setScalar(scale)
      membranes.push({ cone, rest: 0.5, size: size * scale })
    }
  }
  let thump = 0
  speaker.touch = () => {
    thump = 1.6
    playTone({ frequency: 44, duration: 1.1, gain: 0.5 })
  }
  speaker.update = (dt, time, lit) => {
    thump *= Math.exp(-dt * 4)
    const beat = Math.exp(-((time * BEAT) % 1) * 5) * 0.55 + thump
    for (const { cone, rest, size } of membranes) cone.position.z = rest + beat * 0.055 * size * lit
  }

  const flame = world.thing("flame", { at: [-3.05, 0.96, -4], pool: 4, reach: 4.6, anchor: [-0.05, 3.5, 0.5], heart: [0, 0.6, 0] })
  const ghost = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false })
  const fire = new Fire()
  /** Flames that are only outlines, until the real ones burn. */
  const ghosts: THREE.Mesh[] = []
  const plumes: { group: THREE.Group; tall: number; seed: number }[] = []
  for (const [i, [x, tall]] of ([[-1.25, 2.5], [0, 3.35], [1.25, 2.75]] as [number, number][]).entries()) {
    flame.add(turned([[0, 0], [0.26, 0], [0.28, 0.06], [0.2, 0.1], [0.17, 0.3], [0.21, 0.34], [0.21, 0.38], [0.13, 0.38], [0.11, 0.2], [0, 0.2]], 28), { ...steel, color: 0x3a3a40 }, [x, 0, 0])
    flame.add(tube([[x + 0.2, 0.08, 0.05], [x + 0.42, 0.03, 0.2], [x + 0.6, 0.03, 0.6]], 0.03, 7), { color: 0x18181b, roughness: 0.6 })
    const group = new THREE.Group()
    group.position.set(x, 0.34, 0)
    flame.group.add(group)
    plumes.push({ group, tall, seed: i })
    const outer = tongue(tall, 0.42, i * 2)
    ghosts.push(flame.add(outer, ghost, [0, 0, 0], [0, 0, 0], group))
    const side = tongue(tall * 0.55, 0.24, i * 2 + 1.7)
    for (const [dx, lean] of [[-0.22, 0.3], [0.24, -0.26]]) ghosts.push(flame.add(side, ghost, [dx, 0.05, 0.1], [0, 0, lean], group))
    group.add(new THREE.Mesh(outer, fire.matter(i + 0.1, tall)), new THREE.Mesh(tongue(tall * 0.72, 0.27, i * 2 + 0.4), fire.matter(i + 0.5, tall * 0.72)))
    for (const [dx, lean] of [[-0.22, 0.3], [0.24, -0.26]]) {
      const lick = new THREE.Mesh(side, fire.matter(i + dx, tall * 0.55))
      lick.position.set(dx, 0.05, 0.1)
      lick.rotation.z = lean
      group.add(lick)
    }
  }
  const blaze = new THREE.PointLight(0xff7a2c, 0, 13, 1.5)
  blaze.position.set(0, 2, 1)
  flame.group.add(blaze)
  let puff = 0
  flame.touch = () => {
    puff = 1
    playNoise({ frequency: 240, duration: 1.1, gain: 0.7, q: 0.5 })
  }
  flame.update = (dt, time, lit) => {
    puff *= Math.exp(-dt * 1.8)
    for (const mesh of ghosts) mesh.visible = lit < 0.5
    fire.common.uTime.value = time
    fire.common.uLit.value = lit
    fire.common.uPuff.value = puff
    for (const { group, seed } of plumes) {
      const breath = 0.78 + 0.22 * Math.sin(time * 1.3 + seed * 2.1) + puff * 0.42
      group.scale.set(1 + puff * 0.12, lit ? breath * lit : 1, 1 + puff * 0.12)
    }
    blaze.intensity = lit * (22 + Math.sin(time * 17) * 2.5 + Math.sin(time * 7.3) * 3 + puff * 34)
  }

  const audience = world.thing("audience", { at: [-5.05, 0, 1.75], pool: 3.2, reach: 3.6, anchor: [-0.2, 0.55, 1.15], heart: [0, 1.4, 0.2] })
  const random = createRandom(77)
  const poses: [Vec[], Vec[]][] = [
    [[[-0.2, 1.34, 0], [-0.36, 1.6, -0.08], [-0.27, 1.98, -0.16]], [[0.2, 1.34, 0], [0.36, 1.62, -0.08], [0.25, 2.02, -0.16]]],
    [[[-0.2, 1.34, 0], [-0.31, 1.05, -0.05], [-0.22, 0.95, -0.2]], [[0.2, 1.34, 0], [0.31, 1.7, -0.04], [0.29, 2.14, -0.1]]],
    [[[-0.2, 1.34, 0], [-0.3, 1.52, -0.2], [-0.07, 1.8, -0.34]], [[0.2, 1.34, 0], [0.3, 1.52, -0.2], [0.07, 1.8, -0.34]]],
  ]
  const seats: Vec[] = []
  for (let row = 0; row < 3; row++) for (let i = 0; i < 6; i++) seats.push([-1.5 + i * 0.58 + (row % 2) * 0.27 + (random() - 0.5) * 0.12, (random() - 0.5) * 0.16, -0.75 + row * 0.62 + (random() - 0.5) * 0.1])
  const groups = poses.map(([left, right], kind) => {
    const places = seats.filter((_, i) => i % 3 === kind).map((at) => placeAt(at, [0, 0.42 + (random() - 0.5) * 0.5, 0], 0.94 + random() * 0.12))
    return audience.many(createDancer(left, right), { color: [0x3a3340, 0x4a3438, 0x33394a][kind], roughness: 0.92 }, places)
  })
  const glass = audience.matter({ color: 0x0a0a0d, emissive: 0xbfd4ff, glow: 1.6 })
  const phones = seats.filter((_, i) => i % 3 === 1).map(([x, y, z]) => audience.add(box(0.13, 0.24, 0.015, 0.012), glass, [x + 0.36, y + 2.28, z - 0.2], [-0.1, 0.42, 0]))
  const chorus = new THREE.PointLight(0xffb36a, 0, 6.5, 1.3)
  chorus.position.set(0.2, 2.9, -1.2)
  audience.group.add(chorus)
  let since = 0
  /** How much they jump. */
  let cheer = 0
  audience.touch = () => playNoise({ frequency: 900, duration: 1.6, gain: 0.35, q: 0.4 })
  audience.update = (dt, time, lit) => {
    since = lit > 0.9 ? since + dt : 0
    for (const [i, group] of groups.entries()) group.position.y = lit * Math.abs(Math.sin(time * BEAT * Math.PI * 0.5 + i * 1.1)) * (0.11 + cheer * 0.2)
    // The phones go back into the pockets, one after the other.
    phones.forEach((phone, i) => {
      const down = THREE.MathUtils.smoothstep(since, 2.2 + i * 0.35, 3 + i * 0.35)
      phone.position.y = seats[i * 3 + 1][1] + 2.28 - down * 1.5 + groups[1].position.y
      phone.scale.setScalar(Math.max(0.001, 1 - down))
    })
    chorus.intensity = lit * (4 + THREE.MathUtils.smoothstep(since, 2, 6) * 8) * (0.85 + 0.15 * Math.sin(time * BEAT * Math.PI))
  }

  const setlist = world.thing("setlist", { at: [-2.85, 0, -0.35], turn: 0.18, pool: 1.5, reach: 1.8, anchor: [0, 0.62, 0.35], heart: [0, 1.5, 0.1] })
  const desk = new THREE.Group()
  desk.position.set(0, 1.5, 0)
  desk.rotation.x = -0.3
  setlist.group.add(desk)
  const black = { color: 0x1c1c20, roughness: 0.5, metalness: 0.4 }
  setlist.add(box(0.92, 0.05, 0.12, 0.015), black, [0, -0.62, 0.05], [0, 0, 0], desk)
  setlist.add(box(0.84, 1.1, 0.018, 0.008), black, [0, -0.06, -0.02], [0, 0, 0], desk)
  setlist.add(rod(0.025, 0.025, 1.3, 12), black, [0, 0.62, -0.1])
  for (let i = 0; i < 3; i++) setlist.add(tube([[0, 0.3, -0.1], [Math.sin(i * 2.09) * 0.2, 0.12, -0.1 + Math.cos(i * 2.09) * 0.2], [Math.sin(i * 2.09) * 0.42, 0.02, -0.1 + Math.cos(i * 2.09) * 0.42]], 0.018, 7), black)
  const sheet = mould(new THREE.PlaneGeometry(0.82, 1.16, 16, 20), (p) => (p.z = 0.02 + Math.max(0, p.x + p.y - 0.62) ** 1.5 * 0.5 + Math.sin(p.x * 5) * 0.006))
  setlist.add(sheet, { color: 0xf3ecd8, roughness: 0.95, isDoubleSided: true }, [0, 0, 0], [0, 0, 0], desk)
  const pen = { color: 0x16181f, roughness: 0.8 }
  const scribble = (x: number, y: number, width: number, seed: number): void => {
    const steps = Math.round(width * 46)
    setlist.add(tube(Array.from({ length: steps }, (_, i): Vec => [x + (i / steps) * width, y + Math.sin(i * 1.9 + seed) * 0.014 + Math.sin(i * 0.83 + seed * 3) * 0.009, 0.034]), 0.0075, 5, steps * 3), pen, [0, 0, 0], [0, 0, 0], desk)
  }
  for (const [i, width] of [0.5, 0.36, 0.58, 0.3, 0, 0.47, 0.4, 0.54].entries()) if (width) scribble(-0.32, 0.43 - i * 0.118, width, i * 2.7)
  // Paper worn where a title should have been.
  const worn = paint(256, 64, (c) => {
    const r = createRandom(9)
    for (let i = 0; i < 900; i++) (c.fillStyle = `rgba(150,120,80,${r() * 0.16})`), c.fillRect(20 + r() * 210, 10 + r() * 42, 2 + r() * 18, 1.5)
  })
  const rubbed = setlist.matter({ color: 0xffffff, map: worn, roughness: 1 })
  Object.assign(rubbed, { transparent: true, depthWrite: false })
  setlist.add(new THREE.PlaneGeometry(0.6, 0.12), rubbed, [-0.02, -0.042, 0.032], [0, 0, 0], desk)
  for (const [x, y, z] of [[-0.36, 0.54, 0.75], [-0.34, -0.5, -0.7]]) setlist.add(box(0.2, 0.06, 0.004, 0.002), { color: 0xc9c4b4, roughness: 0.5 }, [x, y, 0.036], [0, 0, z], desk)

  const ticket = world.thing("ticket", { at: [-1.62, 0, 2.05], turn: 0.1, pool: 1.7, reach: 2, anchor: [0, -0.12, 0.35], heart: [-0.2, 0.55, 0] })
  const stub = (from: number, to: number, holes: [number, number][][]): THREE.BufferGeometry => {
    const outline: [number, number][] = [[from, 0], [to, 0]]
    const teeth = (x: number, way: number) => {
      for (let i = 0; i <= 18; i++) {
        const v = way > 0 ? i / 18 : 1 - i / 18
        outline.push([x + (i % 2 ? 0.035 * way * (x > 0.5 || x < -0.5 ? -1 : 0) : 0), v * 1.02])
      }
    }
    teeth(to, 1)
    outline.push([from, 1.02])
    teeth(from, -1)
    return slab(outline, 0.018, 0.003, holes)
  }
  const face = (draw: (c: CanvasRenderingContext2D) => void): THREE.CanvasTexture => {
    const texture = paint(1024, 1024, (c) => {
      c.fillStyle = "#e9dcc0"
      c.fillRect(0, 0, 1024, 1024)
      const r = createRandom(5)
      for (let i = 0; i < 1200; i++) (c.fillStyle = `rgba(120,80,40,${r() * 0.05})`), c.fillRect(r() * 1024, r() * 1024, r() * 60, 2)
      draw(c)
    })
    texture.repeat.set(1 / 1.05, 1 / 1.05)
    return texture
  }
  const front = face((c) => {
    c.fillStyle = "#8c1d18"
    c.fillRect(0, 0, 1024, 150)
    c.fillStyle = "#f3e7cc"
    c.font = "600 82px 'Space Grotesk Variable', sans-serif"
    c.fillText("PARIS", 70, 105)
    c.fillStyle = "#1c1714"
    c.font = "700 152px 'Space Grotesk Variable', sans-serif"
    c.fillText("20.11.2025", 62, 860)
    c.font = "500 60px 'Space Grotesk Variable', sans-serif"
    c.fillText("Till Lindemann", 66, 950)
    // The burn.
    const burn = c.createRadialGradient(560, 440, 100, 560, 440, 250)
    burn.addColorStop(0, "rgba(20,10,4,1)")
    burn.addColorStop(0.35, "rgba(70,34,10,.85)")
    burn.addColorStop(1, "rgba(150,90,30,0)")
    c.fillStyle = burn
    c.fillRect(250, 150, 640, 600)
  })
  const inner = face((c) => {
    const r = createRandom(15)
    c.strokeStyle = "#23304e"
    c.lineWidth = 9
    c.lineCap = "round"
    for (let line = 0; line < 9; line++) {
      const y = 130 + line * 92
      const end = 420 + r() * 460
      c.beginPath()
      for (let x = 90; x < end; x += 13) c.lineTo(x, y + Math.sin(x * 0.21 + line) * 16 + Math.sin(x * 0.083 + line * 4) * 9)
      c.stroke()
    }
    for (let i = 0; i < 40; i++) (c.fillStyle = "#1c1714"), c.fillRect(940, 90 + i * 21, 64, 5 + (i * 7) % 11)
  })
  const hole = circle(0, 0.57, 0.105, 30).map(([x, y], i): [number, number] => [-0.43 + x * (1 + Math.sin(i * 2.3) * 0.07), y + Math.cos(i * 3.1) * 0.006])
  const [leafLeft, leafRight] = [new THREE.Group(), new THREE.Group()]
  leafLeft.rotation.y = 0.5
  leafRight.rotation.y = -0.62
  ticket.group.add(leafLeft, leafRight)
  const shifted = (geometry: THREE.BufferGeometry, x: number): THREE.BufferGeometry => {
    const { uv } = geometry.attributes
    for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) + x)
    return geometry
  }
  ticket.add(shifted(stub(-1.02, 0, [hole]), 1.02), { color: 0xffffff, map: front, roughness: 0.9 }, [0, 0.02, 0], [-0.05, 0, 0], leafLeft)
  ticket.add(stub(0, 1.02, []), { color: 0xffffff, map: inner, roughness: 0.9 }, [0, 0.02, 0], [-0.05, 0, 0], leafRight)
  ticket.add(new THREE.TorusGeometry(0.112, 0.01, 8, 40), { color: 0x1a0c05, emissive: 0xff5a1a, glow: 1.1 }, [-0.43, 0.59, -0.02], [0, 0, 0], leafLeft)
  const smoke = new THREE.PointLight(0xff7a2c, 0, 1.6, 1.6)
  smoke.position.set(-0.36, 0.6, 0.35)
  ticket.group.add(smoke)
  ticket.update = (_, time, lit) => (smoke.intensity = lit * (0.9 + Math.sin(time * 9) * 0.2))

  // Instruments

  const drums = world.thing("drums", { at: [-0.72, 0, -1.35], turn: 0.12, pool: 2.7, reach: 2.8, anchor: [0, 0.1, 1.15], heart: [0, 0.9, 0.2] })
  drums.add(rod(1.6, 1.62, 0.09, 60), { color: 0x5a1f1c, bump: cloth, roughness: 1 }, [0, 0.045, -0.05])
  const sparkle = paint(256, 256, (c) => {
    c.fillStyle = "#9c1a22"
    c.fillRect(0, 0, 256, 256)
    const r = createRandom(44)
    for (let i = 0; i < 4200; i++) (c.fillStyle = r() < 0.5 ? `rgba(255,170,150,${r() * 0.6})` : `rgba(60,0,10,${r() * 0.5})`), c.fillRect(r() * 256, r() * 256, 1.6, 1.6)
  })
  sparkle.repeat.set(4, 1)
  const shell = { color: 0xffffff, map: sparkle, roughness: 0.22, metalness: 0.35, isDoubleSided: true }
  const skin = { color: 0xf4efe4, roughness: 0.75 }
  const drum = (radius: number, depth: number, at: Vec, turn: Vec, head: THREE.Texture | null = null): THREE.Group => {
    const group = new THREE.Group()
    group.position.set(...at)
    group.rotation.set(...turn)
    drums.group.add(group)
    drums.add(rod(radius, radius, depth, 50), shell, [0, 0, 0], [0, 0, 0], group)
    for (const side of [-1, 1]) {
      drums.add(new THREE.TorusGeometry(radius + 0.008, 0.02, 10, 56), chrome, [0, side * (depth / 2), 0], [Math.PI / 2, 0, 0], group)
      drums.add(rod(radius * 0.985, radius * 0.985, 0.012, 50), side > 0 && head ? { ...skin, map: head } : skin, [0, side * (depth / 2 + 0.004), 0], [0, 0, 0], group)
    }
    const lugs = radius > 0.4 ? 10 : 7
    for (let i = 0; i < lugs; i++) {
      const angle = (i / lugs) * Math.PI * 2
      drums.add(rod(0.012, 0.012, depth * 0.96, 6), chrome, [Math.cos(angle) * (radius + 0.02), 0, Math.sin(angle) * (radius + 0.02)], [0, 0, 0], group)
      drums.add(box(0.03, 0.08, 0.035, 0.01), chrome, [Math.cos(angle) * (radius + 0.018), 0, Math.sin(angle) * (radius + 0.018)], [0, -angle, 0], group)
    }
    return group
  }
  const emblem = paint(512, 512, (c) => {
    c.fillStyle = "#f4efe4"
    c.fillRect(0, 0, 512, 512)
    c.strokeStyle = "#1c1a1c"
    c.lineWidth = 12
    c.beginPath()
    c.arc(256, 256, 196, 0, 7)
    c.stroke()
    c.translate(256, 256)
    c.rotate(-Math.PI / 2)
    c.translate(0, 8)
    c.fillStyle = "#1c1a1c"
    c.font = "700 210px 'Space Grotesk Variable', sans-serif"
    c.textAlign = "center"
    c.textBaseline = "middle"
    c.fillText("42", 0, 0)
  })
  const kick = drum(0.62, 0.52, [0, 0.74, 0.35], [Math.PI / 2, 0, 0], emblem)
  drum(0.29, 0.26, [-0.36, 1.52, 0.18], [0.42, 0, -0.1])
  drum(0.31, 0.28, [0.36, 1.52, 0.18], [0.42, 0, 0.1])
  drum(0.38, 0.5, [1.02, 0.62, -0.05], [0.1, 0, -0.04])
  const beaten = paint(256, 256, (c) => {
    const wear = c.createRadialGradient(128, 128, 10, 128, 128, 128)
    for (const [at, tone] of [[0, "#4b433e"], [0.55, "#6a605a"], [0.85, "#a89d92"], [1, "#d8cfc2"]] as const) wear.addColorStop(at, tone)
    c.fillStyle = wear
    c.fillRect(0, 0, 256, 256)
  })
  const snare = drum(0.32, 0.19, [-0.95, 0.88, 0.1], [0.16, 0, 0.05], beaten)
  const bronze = { color: 0xd9a545, metalness: 0.92, roughness: 0.27, isDoubleSided: true }
  const plate = (radius: number): THREE.BufferGeometry => turned([[0.012, 0.06], [0.05, 0.055], [0.09, 0.03], [0.12, 0.016], [radius * 0.6, 0.004], [radius, -0.022], [radius, -0.028]], 56)
  const stand = (x: number, z: number, height: number): void => {
    drums.add(rod(0.016, 0.02, height, 10), chrome, [x, height / 2, z])
    for (let i = 0; i < 3; i++) drums.add(tube([[x, 0.42, z], [x + Math.sin(i * 2.09 + 0.5) * 0.17, 0.2, z + Math.cos(i * 2.09 + 0.5) * 0.17], [x + Math.sin(i * 2.09 + 0.5) * 0.3, 0.1, z + Math.cos(i * 2.09 + 0.5) * 0.3]], 0.013, 6), chrome)
  }
  const cymbals = ([[-1.02, 2.12, -0.42, 0.46, 0.34], [1.12, 2.24, -0.4, 0.52, -0.3]] as const).map(([x, y, z, radius, lean]) => {
    stand(x, z, y)
    const pivot = new THREE.Group()
    pivot.position.set(x, y, z)
    pivot.rotation.set(0.38, 0, -lean * 0.6)
    drums.group.add(pivot)
    drums.add(plate(radius), bronze, [0, 0, 0], [0, 0, 0], pivot)
    drums.add(rod(0.02, 0.02, 0.05, 8), chrome, [0, 0.08, 0], [0, 0, 0], pivot)
    return { pivot, lean: pivot.rotation.z, swing: 0 }
  })
  stand(-1.42, 0.3, 1.3)
  const hats = new THREE.Group()
  hats.position.set(-1.42, 1.16, 0.3)
  hats.rotation.x = 0.16
  drums.group.add(hats)
  drums.add(plate(0.27), bronze, [0, 0.035, 0], [0, 0, 0], hats)
  drums.add(plate(0.27), bronze, [0, 0, 0], [Math.PI, 0, 0], hats)
  const sticks = [-1, 1].map((side) => {
    const pivot = new THREE.Group()
    pivot.position.set(-0.95 + side * 0.17, 1.03, 0.46)
    pivot.rotation.set(0.16, side * 0.45, 0)
    drums.group.add(pivot)
    drums.add(turned([[0, 0], [0.013, 0.004], [0.014, 0.5], [0.007, 0.62], [0.013, 0.65], [0, 0.68]], 12), { color: 0xdcb57a, map: wood, roughness: 0.6 }, [0, 0, 0], [-Math.PI / 2, 0, 0], pivot)
    return pivot
  })
  const halo = drums.add(new THREE.TorusGeometry(0.1, 0.017, 8, 36), { color: 0xffffff, emissive: 0xffffff, glow: 1.1, isInkless: true }, [0, 0.112, 0], [Math.PI / 2, 0, 0], snare)
  const jump = { height: 0, speed: 0 }
  let hit = 0
  let strike = 0
  const SOUNDS: Record<Drum, (force: number, delay?: number) => void> = {
    kick: (force, delay) => {
      playTone({ frequency: 62, duration: 0.42, gain: 0.7 * force, delay })
      playNoise({ frequency: 130, duration: 0.09, gain: 0.7 * force, q: 0.8, delay })
    },
    snare: (force, delay) => {
      playNoise({ frequency: 1900, duration: 0.16, gain: 0.75 * force, q: 0.5, delay })
      playTone({ frequency: 190, duration: 0.14, gain: 0.3 * force, type: "triangle", delay })
    },
    hat: (force, delay) => playNoise({ frequency: 8600, duration: 0.06, gain: 0.3 * force, q: 0.6, delay }),
    crash: (force, delay) => playNoise({ frequency: 7200, duration: 1.4, gain: 0.35 * force, q: 0.4, delay }),
    ...Object.fromEntries((["high", "low", "floor"] as const).map((drum, i) => [drum, (force: number, delay?: number) => {
      playTone({ frequency: [168, 124, 84][i], duration: 0.36, gain: 0.55 * force, delay })
      playNoise({ frequency: [900, 700, 480][i], duration: 0.07, gain: 0.45 * force, q: 0.7, delay })
    }])) as Record<"high" | "low" | "floor", (force: number, delay?: number) => void>,
  }
  /** Where the sticks land. */
  const HEADS: Record<Drum, Vec> = { kick: [0, 0, 0], snare: [-0.95, 1, 0.1], hat: [-1.42, 1.22, 0.3], high: [-0.36, 1.68, 0.16], low: [0.36, 1.68, 0.16], floor: [1.02, 0.9, -0.05], crash: [-1.02, 2.15, -0.42] }
  const streak = new Streak()
  const solo = createSolo()
  /** What plays by itself: since when, and how far it has got. */
  const encore = { time: -1, next: 0, hand: 0, flash: 0, bar: -1 }
  const hands = sticks.map((pivot) => ({ rest: pivot.position.clone(), turn: pivot.rotation.y, goal: pivot.position.clone(), strike: 0 }))
  let clock = 0
  drums.touch = () => {
    if (encore.time >= 0) return
    const step = strike++ % 4
    const row = streak.hit(clock)
    hit = 1
    wave("snare", row / ENOUGH)
    if (step % 2 === 0) SOUNDS.kick(1)
    SOUNDS.snare(1)
    if (step === 3) {
      SOUNDS.crash(1)
      cymbals[strike % 2].swing = 1
    }
    // The longer it goes on, the higher it jumps.
    jump.speed = 2.5 + (Math.min(row, ENOUGH) / ENOUGH) * 2.3
    if (row < ENOUGH) return
    Object.assign(encore, { time: 0, next: 0, flash: 0 })
    jump.speed = 16
    for (let i = 0; i < 4; i++) playNoise({ frequency: 2700, duration: 0.05, gain: 0.9, q: 5, delay: (i * 4) * STEP })
  }
  const circle42 = drums.add(new THREE.TorusGeometry(0.62, 0.012, 8, 90), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending }), [0, 0.74, 0.64])
  const burst = new THREE.PointLight(0xfff0d8, 0, 14, 1.3)
  burst.position.set(0, 2.2, 2.2)
  drums.group.add(burst)
  /** Every stroke leaves a circle that opens and fades. */
  const waves = Array.from({ length: 16 }, () => {
    const mesh = drums.add(new THREE.TorusGeometry(1, 0.035, 6, 60), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }))
    mesh.visible = false
    return { mesh, size: 0, life: 0 }
  })
  let waved = 0
  const WAVES: Record<Drum, { at: Vec; turn: Vec; size: number; color: number }> = {
    kick: { at: [0, 0.74, 0.66], turn: [0, 0, 0], size: 0.66, color: 0xffffff },
    snare: { at: [-0.95, 1.01, 0.1], turn: [1.41, 0, 0], size: 0.36, color: 0xffd27a },
    hat: { at: [-1.42, 1.24, 0.3], turn: [1.41, 0, 0], size: 0.28, color: 0x9dc4ff },
    high: { at: [-0.36, 1.68, 0.12], turn: [1.15, 0, 0], size: 0.33, color: 0xff7ab8 },
    low: { at: [0.36, 1.68, 0.12], turn: [1.15, 0, 0], size: 0.35, color: 0x7affb0 },
    floor: { at: [1.02, 0.9, -0.05], turn: [1.47, 0, 0], size: 0.42, color: 0x7aa8ff },
    crash: { at: [-1.02, 2.14, -0.42], turn: [1.2, 0, 0], size: 0.6, color: 0xffb03a },
  }
  const wave = (drum: Drum, force: number, at = WAVES[drum].at): void => {
    const { mesh } = Object.assign(waves[waved++ % waves.length], { size: WAVES[drum].size, life: 0.5 + force * 0.5 })
    mesh.position.set(...at)
    mesh.rotation.set(...WAVES[drum].turn)
    ;(mesh.material as THREE.MeshBasicMaterial).color.set(WAVES[drum].color)
  }
  /** Plays what comes next, a little ahead for the ears and right on time for the eyes. */
  const playSolo = (dt: number): void => {
    encore.time += dt
    while (encore.next < solo.hits.length && solo.hits[encore.next].at < encore.time + 0.1) {
      const { at, drum, force } = solo.hits[encore.next++]
      const delay = Math.max(0, at - encore.time)
      SOUNDS[drum](force * 0.8, delay)
      if (drum === "kick") {
        hit = force
        thump = Math.max(thump, force * 1.5)
        wave(drum, force)
        continue
      }
      const side = drum === "crash" ? (encore.next % 2) : drum === "hat" ? 0 : drum === "floor" ? 1 : encore.hand++ % 2
      const [x, y, z] = drum === "crash" && side ? [1.12, 2.27, -0.4] : HEADS[drum]
      wave(drum, force, drum === "crash" ? [x, y, z] : undefined)
      // From behind, where the drummer would be sitting.
      hands[side].goal.set(x * 0.94, y + 0.12, z - 0.6)
      hands[side].strike = force
      if (drum === "crash") {
        cymbals[side].swing = 1.4
        encore.flash = 1
        puff = 1
      }
      if (drum === "snare" && force > 0.6) jump.speed = Math.max(jump.speed, 1.8)
    }
    if (encore.time < solo.length + 2.4) return
    encore.time = -1
    // What went up comes down again.
    Object.assign(jump, { height: 7, speed: 0 })
    say(t("Quarante-deux d’affilée.\nLa batterie a répondu.", "Forty-two in a row.\nThe drums have answered."))
  }
  drums.update = (dt, time, lit) => {
    clock = time
    hit *= Math.exp(-dt * 9)
    // A place that opens lets a lot of time go by at once.
    const step = Math.min(dt, 0.05)
    const isAlone = encore.time >= 0
    if (isAlone) playSolo(step)
    // Out of sight for as long as the solo lasts.
    const isGone = isAlone && encore.time > 0.4
    halo.visible = !isGone
    jump.speed -= step * 9
    jump.height = Math.max(0, jump.height + jump.speed * step)
    if (!jump.height) jump.speed = jump.speed < -0.6 ? jump.speed * -0.42 : 0
    halo.position.y = 0.112 + jump.height
    halo.rotation.y = jump.height * 3
    const row = streak.at(time)
    halo.scale.setScalar(1 + (Math.min(row, ENOUGH) / ENOUGH) * 0.9)
    // It closes in on the bass drum, and everything starts when it touches it.
    const closing = isAlone ? Math.min(1, encore.time / COUNT_IN) : 1
    circle42.visible = isAlone && closing < 1
    circle42.scale.setScalar(1 + (1 - closing) * 4.6)
    ;(circle42.material as THREE.MeshBasicMaterial).opacity = 0.2 + closing * 0.8
    encore.flash *= Math.exp(-step * 3.4)
    for (const ring of waves) {
      ring.life -= step * 2.6
      ring.mesh.visible = ring.life > 0
      ring.mesh.scale.setScalar(ring.size * (1.9 - Math.max(0, ring.life) * 0.9))
      ;(ring.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, ring.life) ** 1.5 * 0.85
    }
    // Four bars from close up, then the whole hall joins in, then back for the last ones.
    if (isAlone) {
      const bar = Math.floor((encore.time / STEP - 16) / 16)
      if (bar !== encore.bar) {
        encore.bar = bar
        if (bar === 4 && standing("stage") === "drums") goTo(null)
        if (bar === 10 && standing("stage") === null) goTo("drums")
      }
    }
    burst.intensity = lit * encore.flash * 13
    sticks.forEach((pivot, i) => {
      const hand = hands[i]
      if (isAlone) {
        pivot.position.lerp(hand.goal, 1 - Math.exp(-step * 26))
        pivot.rotation.y += (Math.PI - pivot.rotation.y) * (1 - Math.exp(-step * 12))
        hand.strike *= Math.exp(-step * 12)
        pivot.rotation.x = -0.2 + Math.sin(hand.strike * Math.PI) * -0.75
      } else {
        pivot.position.lerp(hand.rest, 1 - Math.exp(-step * 5))
        pivot.rotation.y += (hand.turn - pivot.rotation.y) * (1 - Math.exp(-step * 5))
        pivot.rotation.x = 0.16 + lit * 0.25 - hit * (i ? 0.5 : 0.3) + (i ? 0 : 0.05)
      }
    })
    kick.scale.y = 1 + hit * 0.03
    for (const cymbal of cymbals) {
      cymbal.swing *= Math.exp(-dt * 1.2)
      cymbal.pivot.rotation.z = cymbal.lean + Math.sin(time * 9) * cymbal.swing * 0.2 + Math.sin(time * 1.1) * 0.012
    }
  }

  const piano = world.thing("piano", { at: [2.55, 0, -2.3], turn: -0.16, pool: 2.6, reach: 2.6, anchor: [0, 0.42, 1], heart: [0, 1.1, 0.5] })
  const lacquer = { color: 0xb06a42, map: wood, roughness: 0.24 }
  piano.add(box(2.66, 1.95, 0.42, 0.03), lacquer, [0, 1.06, -0.1])
  piano.add(box(2.8, 0.06, 0.56, 0.025), lacquer, [0, 2.06, -0.08])
  piano.add(box(2.7, 0.11, 0.62, 0.02), lacquer, [0, 0.93, 0.36])
  for (const side of [-1, 1]) {
    piano.add(slab([[0, 0], [0.66, 0], [0.66, 0.12], [0.5, 0.2], [0.16, 0.24], [0, 0.42]], 0.09, 0.012), lacquer, [side * 1.31 + 0.045, 0.98, 0.04], [0, -Math.PI / 2, 0])
    piano.add(turned([[0, 0], [0.075, 0], [0.085, 0.05], [0.045, 0.12], [0.07, 0.4], [0.05, 0.72], [0.08, 0.86], [0.08, 0.9]], 24), lacquer, [side * 1.22, 0, 0.56])
    piano.add(box(1.08, 0.62, 0.025, 0.01), { ...lacquer, color: 0xd48a58 }, [side * 0.62, 1.62, 0.115])
    // Candlesticks, folded away against the panel.
    piano.add(tube([[side * 1.14, 1.6, 0.13], [side * 1.14, 1.55, 0.3], [side * 1.02, 1.6, 0.36], [side * 1.02, 1.68, 0.36]], 0.012, 8), { color: 0xd8ae5a, metalness: 0.9, roughness: 0.3 })
    piano.add(turned([[0, 0], [0.06, 0.005], [0.065, 0.02], [0.03, 0.02], [0.028, 0.06], [0.026, 0.19], [0, 0.2]], 20), { color: 0xf0e4c8, roughness: 0.6 }, [side * 1.02, 1.68, 0.36])
  }
  piano.add(box(2.5, 0.72, 0.03, 0.01), { ...lacquer, color: 0x8a4e30 }, [0, 0.46, 0.115])
  for (const x of [-0.14, 0.14]) piano.add(box(0.09, 0.03, 0.24, 0.012), { color: 0xd8ae5a, metalness: 0.95, roughness: 0.25 }, [x, 0.1, 0.2])
  piano.add(box(1.1, 0.04, 0.14, 0.01), lacquer, [0, 1.38, 0.2])
  const music = document.createElement("canvas")
  Object.assign(music, { width: 1024, height: 680 })
  const quiet = new THREE.CanvasTexture(music)
  quiet.colorSpace = THREE.SRGBColorSpace
  quiet.anisotropy = 8
  /** Nothing but rests, or what Satie wrote for whoever plays. */
  const write = (words: string | null): void => {
    const c = music.getContext("2d")!
    c.fillStyle = "#f5eedb"
    c.fillRect(0, 0, 1024, 680)
    c.fillStyle = "#1c1914"
    c.strokeStyle = "#3a352c"
    c.lineWidth = 3
    const tops = words ? [380, 540] : [100, 380]
    const gap = words ? 22 : 38
    for (const top of tops) for (let i = 0; i < 5; i++) c.beginPath(), c.moveTo(48, top + i * gap), c.lineTo(976, top + i * gap), c.stroke()
    if (!words) for (const top of tops) for (const x of [180, 412, 644, 876]) c.fillRect(x - 34, top + 38, 68, 20)
    if (words) {
      const r = createRandom(words.length)
      for (const top of tops) for (let x = 110; x < 960; x += 34 + r() * 44) {
        const y = top + Math.floor(r() * 9) * 11
        c.beginPath()
        c.ellipse(x, y, 12, 9, -0.35, 0, 7)
        c.fill()
        c.fillRect(x + 9, y - 62, 3, 60)
      }
      c.font = "500 30px 'Space Grotesk Variable', serif"
      c.textAlign = "center"
      c.fillText("ERIK SATIE, GNOSSIENNE N° 1", 512, 70)
      c.font = "italic 500 86px Georgia, serif"
      c.fillText(words, 512, 240, 920)
    }
    quiet.needsUpdate = true
  }
  write(null)
  piano.add(mould(new THREE.PlaneGeometry(0.92, 0.6, 24, 4), (p) => (p.z = Math.abs(p.x) ** 0.7 * 0.05)), { color: 0xffffff, map: quiet, roughness: 0.95, isDoubleSided: true }, [0, 1.71, 0.2], [-0.13, 0, 0])
  // Two candles that only burn for the music.
  const wicks = new Fire()
  const candles = [-1, 1].map((side) => {
    const wick = new THREE.Group()
    wick.position.set(side * 1.02, 1.88, 0.36)
    wick.add(new THREE.Mesh(tongue(0.17, 0.028, side), wicks.matter(side + 3, 0.17)))
    piano.group.add(wick)
    return wick
  })
  const shine = new THREE.PointLight(0xffa24a, 0, 5, 1.5)
  shine.position.set(0, 2.05, 0.75)
  piano.group.add(shine)
  const ivory = piano.matter({ color: 0xf5efdf, roughness: 0.28 })
  const ebony = piano.matter({ color: 0x121013, roughness: 0.25 })
  /** One mesh for each kind of key; a key is an instance that can go down. */
  const keys: { mesh: THREE.InstancedMesh; index: number; at: Vec; depth: number }[] = []
  const isBlack = (note: number): boolean => [1, 4, 6, 9, 11].includes(note % 12)
  const [whites, blacks] = [new THREE.InstancedMesh(box(0.0455, 0.045, 0.36, 0.006), ivory, 52), new THREE.InstancedMesh(box(0.024, 0.05, 0.22, 0.006), ebony, 36)]
  piano.group.add(whites, blacks)
  let [white, dark] = [0, 0]
  for (let note = 0; note < 88; note++) {
    const at: Vec = isBlack(note) ? [-1.209 + white * 0.0475 - 0.0237, 1.042, 0.41] : [-1.209 + white * 0.0475, 1.01, 0.48]
    const entry = isBlack(note) ? { mesh: blacks, index: dark++, at, depth: 0.22 } : { mesh: whites, index: white++, at, depth: 0.36 }
    entry.mesh.setMatrixAt(entry.index, placeAt(at))
    keys.push(entry)
  }
  world.ink(whites, piano.id)
  world.ink(blacks, piano.id)
  const strings = new Strings("/songs/piano.m4a")
  const score = createScore()
  /** Seconds each key is still held for, and how far down it is. */
  const [held, down] = [new Float32Array(88), new Float32Array(88)]
  const recital = { isOn: false, time: 0, next: 0, word: -1, glow: 0 }
  const rewind = (isOn: boolean): void => {
    Object.assign(recital, { isOn, time: isOn ? -1.6 : 0, next: 0, word: -1 })
    write(null)
  }
  /** One key, by a finger. */
  const strikeKey = (key: number): void => {
    held[key] = 0.22
    strings.strike(key, 0.62, 1.6)
  }
  let wasNear = false
  const perform = async (): Promise<void> => {
    rest()
    if (!isSilenced()) setSound(true)
    await Promise.race([strings.load(), new Promise((done) => setTimeout(done, 4000))])
    if (standing("stage") === "piano" && !recital.isOn && !deck.song) rewind(true)
  }
  const melody = score.notes.filter(({ key, length }) => key > 43 && length > 0.2)
  let hummed = 0
  piano.touch = () => {
    if (!recital.isOn && standing("stage") !== "piano") strikeKey(melody[hummed++ % melody.length].key)
  }
  let slid = -1
  piano.press = ({ object, instanceId }, isSliding) => {
    if (instanceId === undefined || standing("stage") !== "piano") return false
    const key = keys.findIndex(({ mesh, index }) => mesh === object && index === instanceId)
    if (key < 0) return false
    if (!isSliding || key !== slid) strikeKey(key)
    slid = key
    return true
  }
  piano.update = (dt, time, lit) => {
    const step = Math.min(dt, 0.1)
    // It plays by itself for whoever comes close, and stops when they leave.
    const isNear = lit > 0.95 && standing("stage") === "piano"
    if (isNear !== wasNear) {
      wasNear = isNear
      if (isNear) void perform()
      else if (recital.isOn) rewind(false)
    }
    // Keys never move without their sound: they wait for it.
    if (recital.isOn && canBeHeard()) recital.time += step
    while (recital.isOn && recital.next < score.notes.length && score.notes[recital.next].at < recital.time + 0.1) {
      const { at, length, key, force } = score.notes[recital.next++]
      held[key] = Math.max(0.05, Math.min(length - 0.1, length * 0.92)) + Math.max(0, at - recital.time)
      strings.strike(key, force, length, Math.max(0, at - recital.time))
    }
    if (recital.isOn) {
      const word = score.words.findLastIndex(({ at }) => at <= recital.time)
      if (word !== recital.word) write(score.words[(recital.word = word)]?.text ?? null)
    }
    if (recital.time > score.length + 3) {
      if (recital.isOn) say(t("Satie n’a tracé aucune barre de mesure.\nLe silence commence où il veut.", "Satie drew no bar lines.\nSilence begins wherever it likes."))
      rewind(false)
    }
    recital.glow += (Number(recital.isOn) - recital.glow) * (1 - Math.exp(-step * 1.6))
    wicks.common.uTime.value = time * 0.55
    wicks.common.uLit.value = recital.glow * lit
    for (const wick of candles) wick.visible = recital.glow > 0.02
    shine.intensity = recital.glow * lit * (3 + Math.sin(time * 9) * 0.2 + Math.sin(time * 5.3) * 0.3)
    for (let key = 0; key < 88; key++) {
      const goal = held[key] > 0 ? 1 : 0
      held[key] = Math.max(0, held[key] - step)
      if (down[key] === goal) continue
      down[key] += (goal - down[key]) * (1 - Math.exp(-step * (goal ? 42 : 17)))
      if (Math.abs(down[key] - goal) < 0.004) down[key] = goal
      const { mesh, index, at, depth } = keys[key]
      mesh.setMatrixAt(index, placeAt([at[0], at[1] - down[key] * 0.015, at[2]], [(down[key] * 0.03) / depth, 0, 0]))
      mesh.instanceMatrix.needsUpdate = true
    }
  }
  const velvet = { color: 0x7a2430, bump: cloth, roughness: 1 }
  piano.add(mould(rod(0.3, 0.3, 0.12, 40), (p) => (p.y += p.y > 0 ? 0.03 * Math.cos(Math.min(1, Math.hypot(p.x, p.z) / 0.3) * 1.5) : 0)), velvet, [0.1, 0.62, 1.22])
  piano.add(rod(0.045, 0.045, 0.34, 14), lacquer, [0.1, 0.42, 1.22])
  for (let i = 0; i < 4; i++) piano.add(tube([[0.1, 0.32, 1.22], [0.1 + Math.sin(i * 1.571 + 0.7) * 0.18, 0.2, 1.22 + Math.cos(i * 1.571 + 0.7) * 0.18], [0.1 + Math.sin(i * 1.571 + 0.7) * 0.28, 0.02, 1.22 + Math.cos(i * 1.571 + 0.7) * 0.28]], 0.026, 8), lacquer)

  // A city that fits on a record

  const record = world.thing("record", { at: [0.95, 4.55, -3.3], pool: 3, reach: 2.8, anchor: [0, -1.42, 1], heart: [0, 0, 0.4] })
  const tilt = new THREE.Group()
  tilt.rotation.set(0.72, 0, -0.1)
  record.group.add(tilt)
  const spin = new THREE.Group()
  tilt.add(spin)
  const grooves = paint(1024, 1024, (c) => {
    c.fillStyle = "#08080b"
    c.fillRect(0, 0, 1024, 1024)
    const r = createRandom(140)
    for (let radius = 190; radius < 505; radius += 3) {
      c.strokeStyle = `rgba(${radius % 60 < 6 ? "150,150,170" : "90,88,104"},${0.18 + r() * 0.3})`
      c.lineWidth = 1.3
      c.beginPath()
      c.arc(512, 512, radius, 0, 7)
      c.stroke()
    }
    // The light that slides over the grooves stays where it is while the record turns.
    const sheen = c.createConicGradient(0.35, 512, 512)
    for (const [at, light] of [[0, 0], [0.06, 0.34], [0.12, 0], [0.31, 0], [0.36, 0.2], [0.41, 0], [0.5, 0], [0.56, 0.4], [0.62, 0], [0.8, 0], [0.86, 0.22], [0.92, 0], [1, 0]]) sheen.addColorStop(at, `rgba(170,178,210,${light})`)
    c.fillStyle = sheen
    c.fillRect(0, 0, 1024, 1024)
  })
  const vinyl = { color: 0xffffff, map: grooves, roughness: 0.5 }
  record.add(rod(1.8, 1.8, 0.05, 90), { color: 0x0c0b0e, roughness: 0.25 }, [0, 0, 0], [0, 0, 0], spin)
  record.add(new THREE.CircleGeometry(1.8, 90), vinyl, [0, 0.027, 0], [-Math.PI / 2, 0, 0], tilt)
  for (const radius of [1.77, 1.6, 1.44, 1.28, 1.13]) record.add(new THREE.TorusGeometry(radius, 0.011, 6, 100), { color: 0x1c1b21, roughness: 0.3 }, [0, 0.03, 0], [Math.PI / 2, 0, 0], spin)
  const label = paint(512, 512, (c) => {
    c.fillStyle = "#d8c7a4"
    c.fillRect(0, 0, 512, 512)
    c.translate(256, 256)
    c.fillStyle = "#4a1f1a"
    c.font = "600 42px 'Space Grotesk Variable', sans-serif"
    c.textAlign = "center"
    const text = "ГОРГОРОД ГОРГОРОД "
    for (const [i, letter] of [...text].entries()) {
      c.save()
      c.rotate((i / text.length) * Math.PI * 2)
      c.fillText(letter, 0, -198)
      c.restore()
    }
  })
  record.add(new THREE.CircleGeometry(0.72, 60), { color: 0xffffff, map: label, roughness: 0.8 }, [0, 0.034, 0], [-Math.PI / 2, 0, 0], spin)
  record.add(new THREE.TorusGeometry(0.72, 0.012, 6, 70), { color: 0x4a1f1a, roughness: 0.6 }, [0, 0.036, 0], [Math.PI / 2, 0, 0], spin)
  const windows = paint(64, 128, (c) => {
    c.fillStyle = "#000"
    c.fillRect(0, 0, 64, 128)
    const r = createRandom(42)
    for (let y = 0; y < 16; y++) for (let x = 0; x < 6; x++) if (r() < 0.5) (c.fillStyle = r() < 0.75 ? "#ffc46a" : "#a9c4ff"), c.fillRect(6 + x * 9, 6 + y * 7.6, 4, 4)
  })
  windows.repeat.set(0.45, 0.4)
  const town = createRandom(26)
  const blocks: THREE.Matrix4[] = []
  // Streets follow the grooves: a road goes around the city.
  for (const [ring, count] of [[0.32, 9], [0.52, 15], [0.7, 20], [0.98, 24]] as const) for (let i = 0; i < count; i++) {
    if (town() < (ring > 0.9 ? 0.4 : 0.1)) continue
    const angle = (i / count) * Math.PI * 2 + ring
    const height = (0.1 + town() * 0.42) * (1.45 - ring * 0.62)
    blocks.push(placeAt([Math.cos(angle) * ring, 0.03 + height / 2, Math.sin(angle) * ring], [0, -angle, 0], [0.085 + town() * 0.07, height, 0.09 + town() * 0.08]))
  }
  const houses = record.many(new THREE.BoxGeometry(1, 1, 1), { color: 0x6c6478, roughness: 0.7, emissive: 0xffffff, emissiveMap: windows, glow: 0.85 }, blocks)
  spin.add(houses)
  const marble = { color: 0xf4ead2, roughness: 0.4, emissive: 0xffe6b0, glow: 0.12 }
  record.add(turned([[0, 0], [0.19, 0], [0.19, 0.05], [0.13, 0.09], [0.105, 0.6], [0.095, 1.02], [0.14, 1.06], [0.14, 1.12], [0.1, 1.12], [0.1, 1.24], [0.12, 1.26], [0.06, 1.42], [0.012, 1.62], [0, 1.62]], 28), marble, [0, 0.03, 0], [0, 0, 0], spin)
  for (let i = 0; i < 6; i++) record.add(box(0.026, 0.07, 0.03, 0.008), { color: 0, emissive: 0xffc46a, glow: 2.4, isInkless: true }, [Math.cos(i * 1.047) * 0.1, 1.21, Math.sin(i * 1.047) * 0.1], [0, -i * 1.047, 0], spin)
  for (let i = 0; i < 3; i++) {
    const angle = i * 2.09 + 0.52
    record.add(tube([[Math.cos(angle) * 1.5, -0.5 * Math.sin(angle) * 1.6 + 0.35, Math.sin(angle) * 1.1], [Math.cos(angle) * 0.3, 2.1, 0.35]], 0.008, 5, 2), { ...steel, isInkless: true })
  }
  record.update = (dt, _, lit) => (spin.rotation.y -= dt * 0.24 * lit)
  record.touch = () => playNoise({ frequency: 3200, duration: 0.5, gain: 0.25, q: 2 })

  // The battle

  const battle = world.thing("battle", { at: [5.05, 0, 0.75], pool: 2.5, reach: 2.5, anchor: [0, 0.02, 1.28], heart: [0, 0.8, 0] })
  battle.add(turned([[0, 0.16], [1.38, 0.16], [1.45, 0.12], [1.45, 0]], 80), { color: 0x34343c, bump: concrete, roughness: 0.5 })
  const ringGlow = battle.matter({ color: 0, emissive: 0x8fb4ff, glow: 2.6 })
  battle.add(new THREE.TorusGeometry(1.4, 0.022, 8, 90), ringGlow, [0, 0.165, 0], [Math.PI / 2, 0, 0])
  const net = paint(128, 128, (c) => {
    c.fillStyle = "#8d929b"
    c.fillRect(0, 0, 128, 128)
    c.strokeStyle = "#26282e"
    c.lineWidth = 3
    for (let i = -128; i < 256; i += 11) for (const way of [1, -1]) c.beginPath(), c.moveTo(i, way > 0 ? 0 : 128), c.lineTo(i + 128, way > 0 ? 128 : 0), c.stroke()
  })
  net.repeat.set(3, 2)
  const mics = [-1, 1].map((side) => {
    const x = side * 0.78
    battle.add(turned([[0, 0.16], [0.26, 0.16], [0.26, 0.19], [0.06, 0.215], [0.03, 0.25], [0.017, 0.27], [0.017, 1.52]], 30), chrome, [x, 0, -0.12])
    battle.add(rod(0.03, 0.03, 0.12, 14), { color: 0x1a1a1e, roughness: 0.5 }, [x, 1.05, -0.12])
    const pivot = new THREE.Group()
    pivot.position.set(x, 1.52, -0.12)
    pivot.rotation.z = side * 1.02
    battle.group.add(pivot)
    battle.add(turned([[0, -0.36], [0.034, -0.35], [0.042, -0.1], [0.062, 0.05], [0.07, 0.1]], 28), { color: 0x1b1b20, roughness: 0.42, metalness: 0.4 }, [0, 0.06, 0], [0, 0, 0], pivot)
    battle.add(new THREE.TorusGeometry(0.106, 0.014, 8, 36), chrome, [0, 0.26, 0], [Math.PI / 2, 0, 0], pivot)
    battle.add(mould(ball(0.112, 30), (p) => (p.y *= p.y > 0 ? 1.05 : 1.15)), { color: 0xffffff, map: net, bump: net, bumpScale: 2, metalness: 0.85, roughness: 0.32 }, [0, 0.26, 0], [0, 0, 0], pivot)
    battle.add(tube([[x + side * 0.25, 1.37, -0.12], [x + side * 0.37, 1.24, -0.1], [x + side * 0.36, 0.8, 0], [x + side * 0.24, 0.3, 0.1], [x + side * 0.42, 0.175, 0.3], [x + side * 0.1, 0.175, 0.72]], 0.014, 6), { color: 0x3a3b44, roughness: 0.5 })
    return { pivot, side }
  })
  const chalk = { color: 0xcfe0ff, emissive: 0x9fc0ff, glow: 0.22, roughness: 1 }
  const sole: [number, number][] = [[-0.05, 0], [0.05, 0], [0.058, 0.07], [0.045, 0.14], [0.072, 0.26], [0.05, 0.35], [0, 0.37], [-0.045, 0.34], [-0.06, 0.24], [-0.04, 0.14], [-0.056, 0.07]]
  for (const side of [-1, 1]) battle.add(slab(sole, 0.004, 0.003), chalk, [-0.6 + side * 0.11, 0.166, 0.72], [-Math.PI / 2, 0, side * -0.14 - 0.2])
  const board: THREE.Matrix4[] = []
  for (let row = 0; row < 4; row++) for (let i = 0; i < 11 - row; i++) board.push(placeAt([0.36 + row * 0.022 + i * 0.062, 0.168, 0.42 + row * 0.072], [0, 0, 0], [1, 1, 1]))
  board.push(placeAt([0.68, 0.168, 0.71], [0, 0, 0], [6, 1, 1]))
  battle.many(box(0.05, 0.007, 0.058, 0.003), chalk, board)
  const glare = new THREE.SpotLight(0xdfe9ff, 0, 9, 0.36, 0.6, 1.2)
  glare.position.set(0, 6.2, 0.6)
  battle.group.add(glare, glare.target)
  let round = 0
  battle.touch = () => {
    round++
    playNoise({ frequency: round % 2 ? 1200 : 760, duration: 0.12, gain: 0.5, q: 3 })
    playTone({ frequency: round % 2 ? 98 : 73, duration: 0.5, gain: 0.35 })
  }
  battle.update = (_, time, lit) => {
    const isRound = deck.song === ROUND
    const voice = isRound ? voiceAt(deck.time) : 0
    glare.intensity = lit * (isRound ? 14 + voice * 34 : 26)
    glare.target.position.x += ((isRound ? -0.6 : 0) - glare.target.position.x) * 0.05
    ringGlow.emissiveIntensity = isRound ? 1 + voice * 4.2 : 2.6
    // They take turns, except in the third round: one speaks, and the other one hangs its head a little more each time.
    const turn = Math.sin((time * BEAT * Math.PI) / 8)
    const tired = isRound ? follow(deck.time, [[16, 0], [44, 0.12], [160, 0.5], [198, 0.75], [204, 0.8], [204.7, 1.55]]) : 0
    for (const { pivot, side } of mics) {
      const says = isRound ? (side < 0 ? voice * 1.5 : 0) : Math.max(0, side * turn)
      pivot.rotation.z = side * (1.02 + lit * says * 0.09 * Math.sin(time * BEAT * Math.PI * 2)) + (side > 0 ? tired * 0.9 : 0)
    }
  }

  const poster = world.thing("poster", { at: [4.75, 4.45, -4.62], turn: -0.04, pool: 2.9, reach: 2.7, anchor: [-0.6, -1.3, 0.3], heart: [0, 0, 0.2] })
  const bill = mould(new THREE.PlaneGeometry(3.3, 1.86, 40, 24), (p) => (p.z = 0.03 + Math.max(0, p.x * 0.7 - p.y - 1.72) ** 1.4 * 0.7 + Math.sin(p.x * 4) * 0.004))
  const pasted = poster.add(bill, { color: 0xffffff, map: thumbnail ?? undefined, roughness: 0.85, isDoubleSided: true })
  pasted.position.y = 0.1
  poster.add(box(3.46, 2.02, 0.03, 0.01), { color: 0xe9e2d2, roughness: 0.95 }, [0, 0.1, 0])
  for (const [x, y, z] of [[-1.62, 0.98, 0.7], [1.62, 0.98, -0.7], [-1.62, -0.8, -0.7]]) poster.add(box(0.36, 0.1, 0.006, 0.002), { color: 0xb9b3a2, roughness: 0.5 }, [x, y, 0.05], [0, 0, z])
  const dial = document.createElement("canvas")
  Object.assign(dial, { width: 320, height: 110 })
  const digits = new THREE.CanvasTexture(dial)
  digits.colorSpace = THREE.SRGBColorSpace
  poster.add(box(1.02, 0.4, 0.14, 0.03), { color: 0x141417, roughness: 0.5 }, [1.18, -1.18, 0.12])
  poster.add(new THREE.PlaneGeometry(0.92, 0.316), { color: 0, emissive: 0xffffff, emissiveMap: digits, glow: 1.7, isInkless: true }, [1.18, -1.18, 0.195])
  let shown = ""
  poster.update = (_, time, lit) => {
    // A minute that starts again and again, or what is left of the real round.
    const left = deck.song === ROUND ? Math.max(0, Math.ceil(ROUND_LENGTH - deck.time)) : 60 - (Math.floor(time) % 60)
    const text = `${String(Math.floor(left / 60)).padStart(2, "0")}:${String(left % 60).padStart(2, "0")}`
    if (!lit || text === shown) return
    shown = text
    const c = dial.getContext("2d")!
    c.fillStyle = "#000"
    c.fillRect(0, 0, 320, 110)
    c.fillStyle = left <= 10 ? "#ff3a24" : "#ffb03a"
    c.font = "700 104px 'Space Grotesk Variable', monospace"
    c.textAlign = "center"
    c.fillText(text, 160, 92)
    digits.needsUpdate = true
  }

  const dictionary = world.thing("dictionary", { at: [5.75, 0, -2.45], turn: -0.3, pool: 2, reach: 2.2, anchor: [0, 2.3, 0], heart: [0, 1.6, 0] })
  dictionary.add(turned([[0, 0], [0.42, 0], [0.42, 0.05], [0.2, 0.1], [0.07, 0.18], [0.055, 0.7], [0.09, 0.78], [0.055, 0.86], [0.05, 1.2], [0.12, 1.28]], 32), { color: 0x4a2c1c, map: wood, roughness: 0.4 })
  const lectern = new THREE.Group()
  lectern.position.set(0, 1.5, 0)
  lectern.rotation.x = 0.72
  dictionary.group.add(lectern)
  dictionary.add(box(1.72, 0.05, 1.1, 0.02), { color: 0x4a2c1c, map: wood, roughness: 0.4 }, [0, -0.06, 0], [0, 0, 0], lectern)
  dictionary.add(box(1.72, 0.09, 0.05, 0.015), { color: 0x4a2c1c, map: wood, roughness: 0.4 }, [0, 0, 0.54], [0, 0, 0], lectern)
  dictionary.add(box(1.6, 0.03, 1, 0.012), { color: 0x6d1f24, bump: cloth, roughness: 0.8 }, [0, -0.02, -0.01], [0, 0, 0], lectern)
  const columns = (side: number): THREE.CanvasTexture => paint(640, 820, (c) => {
    const r = createRandom(side > 0 ? 71 : 72)
    c.fillStyle = "#f2e8cf"
    c.fillRect(0, 0, 640, 820)
    for (const x of [50, 340]) for (let y = 70; y < 780; y += 15) {
      if (side < 0 && x === 50 && y > 300 && y < 460) continue
      if (side > 0 && x === 50 && y > 300 && y < 400) continue
      if (r() < 0.12) continue
      const isEntry = r() < 0.16
      c.fillStyle = isEntry ? "#1c1712" : "rgba(40,32,24,.55)"
      for (let at = isEntry ? x : x + 14; at < x + 235; ) {
        const width = 12 + r() * 34
        c.fillRect(at, y, Math.min(width, x + 240 - at), isEntry ? 6 : 4)
        at += width + 7
      }
    }
    c.fillStyle = "#14110d"
    if (side < 0) {
      c.font = "700 92px 'Space Grotesk Variable', serif"
      c.fillText("тоска", 46, 390)
      c.strokeStyle = "#c2261c"
      c.lineWidth = 6
      c.lineCap = "round"
      for (let i = 0; i < 3; i++) c.beginPath(), c.moveTo(48, 414 + i * 14), c.quadraticCurveTo(170, 404 + i * 16, 292 - i * 14, 412 + i * 14), c.stroke()
    } else {
      c.font = "500 34px 'Space Grotesk Variable', serif"
      c.fillText(t("la peine de ce", "an ache for something"), 46, 338, 560)
      c.fillText(t("qui manque encore", "that never was"), 46, 382, 560)
    }
  })
  for (const side of [-1, 1]) {
    const bow = (x: number): number => 0.13 * Math.sin(Math.min(1, x / 0.3) * Math.PI * 0.5) * (1 - 0.72 * Math.max(0, (x - 0.12) / 0.66))
    const page = new THREE.PlaneGeometry(0.76, 0.94, 40, 1)
    mould(page, (p) => {
      const x = side * p.x + 0.38
      p.set(side * x, bow(x), -p.y)
    })
    dictionary.add(page, { color: 0xffffff, map: columns(side), roughness: 0.95, isDoubleSided: true }, [0, 0.005, 0], [0, 0, 0], lectern)
    const edge = Array.from({ length: 22 }, (_, i): [number, number] => [side * (i / 21) * 0.76, bow((i / 21) * 0.76)])
    dictionary.add(slab([...edge, [side * 0.76, 0], [0, 0]], 0.92, 0), { color: 0xd9cba6, roughness: 1 }, [0, -0.004, -0.46], [0, 0, 0], lectern)
  }
  dictionary.add(tube([[0.02, 0.03, 0.45], [0.03, 0.01, 0.58], [0.05, -0.12, 0.63], [0.04, -0.3, 0.6]], 0.016, 5), { color: 0xc2261c, roughness: 0.8 }, [0, 0, 0], [0, 0, 0], lectern)
  const flyer = dictionary.add(mould(new THREE.PlaneGeometry(0.74, 0.92, 24, 1), (p) => p.set(p.x + 0.37, Math.sin((p.x + 0.37) * 3) * 0.08, -p.y)), { color: 0xf2e8cf, roughness: 0.95, isDoubleSided: true, isInkless: true }, [0, 0.03, 0], [0, 0, 0], lectern)
  let leafing = 1
  dictionary.touch = () => {
    leafing = 0
    playNoise({ frequency: 2400, duration: 0.35, gain: 0.3, q: 0.7 })
  }
  dictionary.update = (dt) => {
    leafing = Math.min(1, leafing + dt * 1.3)
    flyer.visible = leafing < 1
    flyer.rotation.z = THREE.MathUtils.smoothstep(leafing, 0, 1) * 2.9 + 0.08
  }

  // A tape, and what has grown in its bend

  const cassette = world.thing("cassette", { at: [0.72, 0.02, 2.2], turn: -0.14, pool: 1.8, reach: 3.4, anchor: [0, -0.14, 0.4], heart: [0, 0.6, 0.1] })
  const body = new THREE.Group()
  body.position.y = 0.62
  body.rotation.x = -0.24
  cassette.group.add(body)
  const [w, h] = [0.96, 0.6]
  const plastic = { color: 0xe06a2c, roughness: 0.38 }
  const window = (x: number): [number, number][] => circle(x, 0.04, 0.165, 32)
  cassette.add(slab([[-w + 0.06, -h], [w - 0.06, -h], [w, -h + 0.06], [w, h - 0.06], [w - 0.06, h], [-w + 0.06, h], [-w, h - 0.06], [-w, -h + 0.06]], 0.2, 0.015, [window(-0.4), window(0.4)]), plastic, [0, 0, -0.1], [0, 0, 0], body)
  cassette.add(slab([[-0.62, -h + 0.01], [0.62, -h + 0.01], [0.55, -0.29], [-0.55, -0.29]], 0.035, 0.01), { ...plastic, color: 0xb84f1c }, [0, 0, 0.12], [0, 0, 0], body)
  for (const x of [-0.42, -0.2, 0.2, 0.42]) cassette.add(rod(0.035, 0.035, 0.05, 18), { color: 0x120e0c }, [x, -0.47, 0.145], [Math.PI / 2, 0, 0], body)
  for (const [x, y] of [[-0.88, 0.52], [0.88, 0.52], [-0.88, -0.52], [0.88, -0.52], [0, -0.4]]) {
    cassette.add(rod(0.034, 0.034, 0.02, 16), chrome, [x, y, y === -0.4 ? 0.17 : 0.118], [Math.PI / 2, 0, 0], body)
  }
  const sticker = paint(1024, 512, (c) => {
    c.fillStyle = "#f1e6cb"
    c.fillRect(0, 0, 1024, 512)
    c.fillStyle = "#2c3f74"
    c.fillRect(0, 0, 1024, 26)
    c.strokeStyle = "rgba(60,60,90,.35)"
    c.lineWidth = 3
    for (const y of [102, 172]) c.beginPath(), c.moveTo(130, y), c.lineTo(990, y), c.stroke()
    c.fillStyle = "#1d2440"
    c.font = "700 100px 'Space Grotesk Variable', sans-serif"
    c.fillText("А", 34, 150)
    c.font = "italic 500 50px 'Space Grotesk Variable', cursive"
    c.fillText("АТЛ, Скриптонит", 142, 92)
    c.fillText("10AGE, Макс Корж", 142, 162)
  })
  cassette.add(slab([[-0.84, -0.24], [0.84, -0.24], [0.84, 0.51], [-0.84, 0.51]], 0.008, 0.003, [window(-0.4), window(0.4)]), (() => {
    sticker.repeat.set(1 / 1.68, 1 / 0.75)
    sticker.offset.set(0.5, 0.32)
    return { color: 0xffffff, map: sticker, roughness: 0.85 }
  })(), [0, 0, 0.115], [0, 0, 0], body)
  cassette.add(slab([[-0.24, -0.09], [0.24, -0.09], [0.24, 0.17], [-0.24, 0.17]], 0.012, 0.004), { color: 0x1c1512, roughness: 0.12, metalness: 0.2 }, [0, 0, 0.122], [0, 0, 0], body)
  const reels = [-1, 1].map((side) => {
    const reel = new THREE.Group()
    reel.position.set(side * 0.4, 0.04, 0.03)
    body.add(reel)
    cassette.add(new THREE.TorusGeometry(0.115, 0.034, 10, 40), { color: 0xf6f1e6, roughness: 0.4 }, [0, 0, 0.04], [0, 0, 0], reel)
    for (let i = 0; i < 6; i++) cassette.add(box(0.026, 0.055, 0.05, 0.008), { color: 0xf6f1e6, roughness: 0.4 }, [Math.sin(i * 1.047) * 0.073, Math.cos(i * 1.047) * 0.073, 0.04], [0, 0, -i * 1.047], reel)
    cassette.add(rod(0.16, 0.16, 0.05, 40), { color: 0x2a1a12, roughness: 0.3 }, [0, 0, -0.03], [Math.PI / 2, 0, 0], reel)
    return reel
  })
  const reader = cassette.add(box(0.03, 0.3, 0.01, 0.004), { color: 0, emissive: 0xffd27a, glow: 3, isInkless: true }, [0, 0.04, 0.14], [0, 0, 0], body)
  let rush = 0
  cassette.touch = () => {
    rush = 1
    playNoise({ frequency: 1500, duration: 0.7, gain: 0.3, q: 4 })
  }
  cassette.update = (dt, time, lit) => {
    rush *= Math.exp(-dt * 1.4)
    for (const reel of reels) reel.rotation.z -= dt * lit * ((tape.amount > 0.99 ? Number(radio.isPlaying) * 2.4 : 0.9) + rush * 16)
    reader.position.x = Math.sin(time * 0.5) * 0.19
  }

  // The radio it goes into

  const radio = createRadio(world, [2.75, 0, 2.05], -0.12)
  const tape = { goal: 0, amount: 0 }
  const [here, there, from] = [{ at: body.position.clone(), turn: body.quaternion.clone() }, new THREE.Matrix4(), new THREE.Vector3()]
  const inside = { at: new THREE.Vector3(), turn: new THREE.Quaternion(), size: new THREE.Vector3() }
  /** Carries the tape between its place on the floor and the bay. */
  const carry = (dt: number): void => {
    if (tape.amount === tape.goal) return
    tape.amount = tape.goal ? Math.min(1, tape.amount + dt / 1.7) : Math.max(0, tape.amount - dt / 1.7)
    const u = THREE.MathUtils.smoothstep(tape.amount, 0, 1)
    cassette.group.updateWorldMatrix(true, false)
    radio.bay.updateWorldMatrix(true, false)
    there.copy(cassette.group.matrixWorld).invert().multiply(radio.bay.matrixWorld).decompose(inside.at, inside.turn, inside.size)
    // Over the top, then in from the front.
    from.set(0, 0.9, 1.2).applyQuaternion(inside.turn)
    body.position.lerpVectors(here.at, inside.at, u).addScaledVector(from, Math.sin(u * Math.PI) * (1 - u * 0.35))
    body.quaternion.slerpQuaternions(here.turn, inside.turn, u)
    body.scale.setScalar(1 + (radio.scale - 1) * THREE.MathUtils.smoothstep(tape.amount, 0.05, 0.75))
  }

  const daisy = world.thing("daisy", { at: [7.15, 0, 2.15], pool: 1.7, reach: 1.9, anchor: [0.02, -0.1, 0.5], heart: [0, 0.9, 0] })
  const ribbon = (inside: number, outside: number): THREE.BufferGeometry => mould(new THREE.RingGeometry(inside, outside, 60, 1, Math.PI * 0.08, Math.PI * 0.84), (p) => p.set(p.x, 0.012 + Math.sin(Math.atan2(p.y, p.x) * 7 + inside * 9) * 0.012, 0.92 - p.y))
  for (const [inside, outside] of [[0.52, 0.8], [0.9, 1.18]]) daisy.add(ribbon(inside, outside), { color: 0x3b2417, roughness: 0.16, metalness: 0.35, isDoubleSided: true })
  const stalk = new THREE.Group()
  stalk.position.set(0, 0, 0.07)
  daisy.group.add(stalk)
  const leafy = { color: 0x4f8a3c, roughness: 0.7, isDoubleSided: true }
  daisy.add(tube([[0, 0, 0], [0.04, 0.4, 0.02], [-0.03, 0.85, 0], [0.02, 1.22, 0.05]], 0.022, 10), leafy, [0, 0, 0], [0, 0, 0], stalk)
  const leaf: [number, number][] = [[0, 0], [0.06, 0.05], [0.05, 0.1], [0.11, 0.14], [0.08, 0.2], [0.12, 0.27], [0.06, 0.34], [0, 0.42], [-0.06, 0.34], [-0.12, 0.27], [-0.08, 0.2], [-0.11, 0.14], [-0.05, 0.1], [-0.06, 0.05]]
  for (const [y, turn, lean] of [[0.12, 0.4, -1], [0.3, 2.6, 0.95], [0.5, -0.5, -0.8]]) daisy.add(mould(slab(leaf, 0.006, 0.004), (p) => (p.z += p.y * p.y * 0.7)), leafy, [0.02, y, 0], [0.2, turn, lean], stalk)
  const bloom = new THREE.Group()
  bloom.position.set(0.02, 1.24, 0.07)
  bloom.rotation.set(1.02, 0, -0.1)
  stalk.add(bloom)
  const petal = mould(slab([[0, 0.06], [0.045, 0.12], [0.07, 0.26], [0.06, 0.38], [0.02, 0.43], [-0.02, 0.425], [-0.06, 0.38], [-0.07, 0.26], [-0.045, 0.12]], 0.006, 0.005), (p) => (p.z += Math.sin(p.y * 6) * 0.03 - p.x * p.x * 3))
  for (const [count, tip, size, up] of [[13, 0.12, 1, 0], [13, 0.3, 0.86, 0.02]]) for (let i = 0; i < count; i++) {
    const holder = new THREE.Group()
    holder.rotation.y = ((i + tip * 1.6) / count) * Math.PI * 2
    holder.position.y = up
    holder.scale.setScalar(size)
    bloom.add(holder)
    daisy.add(petal, { color: 0xfaf7ee, roughness: 0.75 }, [0, 0, 0], [Math.PI / 2 - tip, 0, 0], holder)
  }
  daisy.add(mould(ball(0.125, 26), (p, i) => p.set(p.x, p.y * 0.55 + Math.sin(i * 12.9) * 0.006, p.z)), { color: 0xf2b52c, roughness: 0.95, emissive: 0xf2a51c, glow: 0.12 }, [0, 0.045, 0], [0, 0, 0], bloom)
  daisy.update = (_, time, lit) => {
    stalk.rotation.z = Math.sin(time * 0.9) * 0.05 * lit
    bloom.rotation.y = Math.sin(time * 0.4) * 0.12
  }

  // Where one can stand

  const spot = (thing: Thing, at: Vec, look: Vec, fov: number, wide: number, closest = 0.55): Spot => {
    thing.group.updateWorldMatrix(true, false)
    return { position: new THREE.Vector3(...at).applyMatrix4(thing.group.matrixWorld), target: new THREE.Vector3(...look).applyMatrix4(thing.group.matrixWorld), fov, wide, closest }
  }
  const pit: Spot = { position: new THREE.Vector3(-3.7, 2.3, 6.4), target: new THREE.Vector3(-3.35, 2.75, -4), fov: 46, wide: 1.1 }
  const ringside: Spot = { position: new THREE.Vector3(5.75, 2.5, 6.9), target: new THREE.Vector3(5, 2.15, -2.4), fov: 48, wide: 1.1 }
  const street: Spot = { position: new THREE.Vector3(), target: new THREE.Vector3(), fov: 46, wide: 1.2 }
  walk(street, 0)
  const ring: Spot = { position: new THREE.Vector3(0, 1.7, 5), target: new THREE.Vector3(0, 1.6, 0), fov: 40, wide: 0.01 }
  const atRadio = spot(radio.thing, [0.12, 1.7, 4.75], [0, 1.36, 0], 46, 1.05)
  const { spots } = world.view
  for (const key of ["flame", "ticket", "audience", "speaker"]) spots.set(key, pit)
  for (const key of ["poster", "battle"]) spots.set(key, ringside)
  spots.set("radio", atRadio)
  spots.set("cassette", spot(cassette, [0.5, 1.5, 4.2], [0.6, 0.75, 0], 40, 1.05))
  spots.set("piano", { ...spot(piano, [0.05, 2.25, 3.05], [0, 1.42, 0.3], 42, 1.25, 0.24), detail: spot(piano, [0, 0, 0], [0, 1.03, 0.47], 42, 1).target })
  spots.set("drums", spot(drums, [-0.3, 2.3, 4.6], [0, 1.15, 0], 42, 1.05))
  spots.set("city", street)
  spots.set("ring", ring)

  // What can be played

  const CONCERT = ["flame", "ticket", "audience", "speaker"]
  const BATTLE = ["poster", "battle", "dictionary"]
  type Act = "city" | "fire" | "round" | "piano" | "solo"
  const act = (): Act | null => (encore.time >= 0 ? "solo" : recital.isOn ? "piano" : deck.song === FLAMES ? "fire" : deck.song === ROUND ? "round" : deck.song === UNISON ? "city" : null)
  /** What stays lit meanwhile. */
  const KEPT: Record<Act, readonly string[] | null> = { city: ["radio", "cassette"], fire: CONCERT, round: BATTLE, piano: ["piano"], solo: null }
  const isAt = (...places: string[]): boolean => places.includes(standing("stage") ?? "")
  const rest = (): void => {
    deck.stop()
    if (recital.isOn) rewind(false)
    fillScreen(false)
    encore.time = -1
    radio.isPlaying = false
    hasLeft = false
  }
  world.rest = rest
  /** Whether the hall has been left for the world of the song. It only happens once each time. */
  let hasLeft = false
  let isGathering = false
  /** Has everybody come for the round, as soon as somebody stands in front of the microphones. Without them, it is played here. */
  const gather = async (): Promise<void> => {
    if (isGathering || shows.battle.isReady) return
    isGathering = true
    await shows.battle.load().then(() => rehearse(shows.battle.group), () => {})
    isGathering = false
  }
  const waiting = shows.city.cast
  let paces = 0
  const play = (song: Song): void => {
    rest()
    // Whoever asks for a song wants to hear it.
    if (!isSoundOn()) setSound(true)
    if (song === ROUND) void gather()
    if (song.file) fillScreen(true)
    deck.load(song)
    deck.play()
  }
  deck.onEnd = () => {
    if (isAt("city")) goTo("radio")
    if (radio.isPlaying) say(t("La chanson s’arrête.\nLa respiration, non.", "The song stops.\nThe breathing does not."))
    if (radio.isPlaying) clack()
    rest()
  }
  const useRadio = async (): Promise<string> => {
    if (radio.isPlaying) {
      clack()
      rest()
      if (isAt("city")) goTo("radio")
      return ""
    }
    if (!tape.goal) {
      clack()
      goTo("radio")
      radio.lid = 0.001
      tape.goal = 1
      return ""
    }
    if (tape.amount < 1) return ""
    clunk()
    goTo("radio")
    play(UNISON)
    roll()
    radio.isPlaying = true
    return ""
  }
  radio.thing.press = ({ object }, isSliding) => {
    if (object !== radio.playKey || !isAt("radio") || !tape.goal) return false
    if (!isSliding) void useRadio()
    return true
  }
  const songAction = (song: Song, near: string[], label: string): Action => ({
    near,
    isOn: () => deck.song === song,
    text: () => (deck.song === song ? t("Arrêter", "Stop") : label),
    act: async () => {
      if (deck.song !== song) return play(song), ""
      rest()
      return ""
    },
  })
  world.actions = [
    {
      near: ["radio", "cassette", "city"],
      isOn: () => radio.isPlaying,
      text: () => (radio.thing.lit < 0.9 || cassette.lit < 0.9 ? "" : radio.isPlaying ? t("Arrêter", "Stop") : tape.goal ? t("Lecture", "Play") : t("Mettre la cassette", "Put the tape in")),
      act: useRadio,
    },
    songAction(FLAMES, ["flame", "ticket", "audience", "speaker"], t("Écouter « Prostitution »", "Listen to “Prostitution”")),
    songAction(ROUND, ["poster", "battle", "ring"], t("Lancer le round 3", "Start round 3")),
    {
      near: ["piano"],
      isOn: () => recital.isOn,
      text: () => (recital.isOn ? t("Arrêter", "Stop") : t("Le laisser jouer", "Let it play")),
      act: async () => {
        if (recital.isOn) return rest(), ""
        setSound(true)
        await perform()
        return ""
      },
    },
  ]
  world.lends = (key) => {
    const now = act()
    // Before the solo, everybody holds their breath.
    const kept = now === "solo" && encore.time < COUNT_IN ? ["drums"] : now && KEPT[now]
    return kept && !kept.includes(key) ? false : null
  }

  // The more that has been named, the more of the hall there is to see

  world.scene.add(shows.city.group)
  shows.pyre.group.position.copy(flame.group.position)
  shows.storm.group.position.set(5.05, 0, 0.4)
  world.scene.add(shows.pyre.group, shows.storm.group, shows.battle.group)
  const MOODS: Record<Act | "none" | "dark", { key: number; ember: number; frost: number; haze: number; hall: number }> = {
    none: { key: 1, ember: 1, frost: 1, haze: 1, hall: 1 },
    dark: { key: 0.03, ember: 0, frost: 0, haze: 0, hall: 0.15 },
    city: { key: 0.24, ember: 0, frost: 0.2, haze: 0, hall: 0 },
    fire: { key: 0.14, ember: 1.5, frost: 0, haze: 1.5, hall: 1.2 },
    round: { key: 0.24, ember: 0, frost: 1.25, haze: 1.2, hall: 0.9 },
    piano: { key: 0.3, ember: 0.16, frost: 0.2, haze: 0.1, hall: 0.35 },
    solo: { key: 0.7, ember: 0.7, frost: 1.2, haze: 1.7, hall: 1.1 },
  }
  const mood = { ...MOODS.none }
  const amounts = { city: 0, fire: 0, storm: 0, battle: 0 }
  let show = 0
  let lastSeen = 0
  let lastHeard = 0
  let isWaiting = true
  /** The lights go out before the round, and once more after it. */
  let blackout = 0
  const isCalm = matchMedia("(prefers-reduced-motion: reduce)").matches
  world.update = (dt, time) => {
    const step = Math.min(dt, 0.1)
    const now = act()
    world.isShowing = now !== null
    const isDark = now === "solo" && encore.time < COUNT_IN
    const isStaged = now === "round" && hasLeft
    const goal = MOODS[isDark ? "dark" : isStaged ? "city" : (now ?? "none")]
    for (const part of Object.keys(mood) as (keyof typeof mood)[]) mood[part] += (goal[part] - mood[part]) * (1 - Math.exp(-step * (now === "solo" ? 9 : 1.6)))
    key.intensity = 105 * mood.key
    ember.intensity = 74 * mood.ember
    frost.intensity = 84 * mood.frost
    let sum = 0
    for (const thing of world.things.values()) sum += thing.lit
    show += (sum / world.things.size - show) * (1 - Math.exp(-dt * 1.5))
    world.common.uEverywhere.value = (0.035 + show * 0.34) * mood.hall
    const isLoud = now === "solo" || now === "fire"
    cheer += (Number(isLoud) - cheer) * (1 - Math.exp(-step * 2))
    for (const { glow, group, lean, pace, side } of haze) {
      const isTheirs = now === "fire" ? side < 0 : now === "round" ? side > 0 : true
      glow.value = (0.1 + show * 0.75) * mood.haze * (isTheirs ? 1 : 0.05)
      group.rotation.z = lean + Math.sin(time * pace * (isLoud ? 3 : 1)) * 0.2 * (0.3 + show) * (isLoud ? 1.5 : 1)
    }

    carry(step)
    const isOpen = tape.goal > 0 && tape.amount < 1
    const wasOpen = radio.lid > 0.5
    radio.lid += (Number(isOpen) - radio.lid) * (1 - Math.exp(-step * 9))
    if (wasOpen && radio.lid <= 0.5) clunk()
    radio.key += (Number(radio.isPlaying) - radio.key) * (1 - Math.exp(-step * 30))
    const at = deck.song === UNISON ? deck.time : 0
    // It leaves the radio when the real one opens in the sky.
    const hologram = radio.isPlaying ? follow(at, [[40, 1], [43.5, 0], [129, 0], [133, 1]]) : 0
    radio.hologram += (hologram - radio.hologram) * (1 - Math.exp(-step * 1.7))
    if (now === "city" && at > 4.6 && !hasLeft) {
      hasLeft = true
      goTo("city")
    }
    // Whoever steps back lets go of the song. From the city, the way back goes past the radio.
    if (now === "city" && !isAt("radio", "city")) {
      const wasThere = hasLeft
      clack()
      rest()
      if (wasThere) goTo("radio")
    }
    if (isWaiting && isAt("poster", "battle")) {
      isWaiting = false
      void gather()
    }
    const isStarting = now === "round" && shows.battle.isReady && !hasLeft && deck.time > 0
    blackout = Math.min(1, Math.max(0, blackout + step * (isStarting ? 2.2 : -1.6)))
    if (isStarting && blackout === 1) {
      hasLeft = true
      amounts.battle = 1
      goTo("ring", true)
    } else if (isStaged !== isAt("ring")) {
      if (isStaged) rest()
      blackout = 1
      amounts.battle = 0
      goTo("poster", true)
    }
    world.veil = blackout
    // Once the tape is in, nothing moves here: a good time to get the city ready, piece by piece.
    if (tape.goal && tape.amount >= 1 && waiting.length && ++paces % 3 === 0) rehearse(waiting.shift()!)
    walk(street, at)
    const wanted = { city: now === "city" && at > 3.2, fire: now === "fire" || (now === "solo" && encore.time > COUNT_IN), storm: now === "round" && !hasLeft, battle: now === "round" && hasLeft }
    for (const part of Object.keys(amounts) as (keyof typeof amounts)[]) amounts[part] += (Number(wanted[part]) - amounts[part]) * (1 - Math.exp(-step * (wanted[part] ? 1.3 : 2.6)))
    for (const part of ["city", "battle"] as const) if (amounts[part] < 0.004 && !wanted[part]) amounts[part] = 0
    for (const object of hall) object.visible = Math.max(amounts.city, amounts.battle) < 0.02
    if (amounts.battle >= 0.02) for (const thing of world.things.values()) thing.group.visible = false
    // The one it comes from is forgotten, for as long as its world lasts.
    if (amounts.city > 0.5 && at > 45 && at < 129) radio.thing.group.visible = cassette.group.visible = false
    // Once it is over, the last picture fades away.
    if (at) lastSeen = at
    shows.city.update(lastSeen, time, amounts.city, deck.bass, isCalm)
    shows.pyre.update(now === "solo" ? encore.time : deck.time, time, step, amounts.fire * flame.lit)
    blaze.intensity += shows.pyre.heat * (now === "solo" ? 14 : 46)
    if (deck.song === ROUND && deck.time) lastHeard = deck.time
    shows.battle.update(lastHeard, time, step, amounts.battle)
    if (amounts.battle) shows.battle.walk(ring, lastHeard)
    shows.storm.update(time, amounts.storm * (deck.song === ROUND ? stormAt(deck.time) : 0), isCalm)
    frost.intensity += shows.storm.flash * 260
  }
  // A lamp that comes or goes has every surface compiled again. These all stay, and only fade.
  for (const { group } of world.things.values()) {
    const lamps: THREE.Light[] = []
    group.traverse((object) => void (object instanceof THREE.Light && lamps.push(object)))
    group.updateWorldMatrix(true, true)
    for (const lamp of lamps) world.scene.attach(lamp)
  }
  return world
}

let thumbnail: THREE.Texture | null = null
/** The picture of the round. Without it, the poster stays blank. */
async function load(): Promise<void> {
  thumbnail ??= await new THREE.TextureLoader().loadAsync("/songs/round-3.webp").catch(() => null)
  if (!thumbnail) return
  thumbnail.colorSpace = THREE.SRGBColorSpace
  thumbnail.anisotropy = 8
}

export const place: PlaceModule = { names, line: t("À gauche, un concert. À droite, une battle.\nEntre les deux, vos oreilles.", "On the left, a concert. On the right, a battle.\nIn between, your ears."), load, build }
