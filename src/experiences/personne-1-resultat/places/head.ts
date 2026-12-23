import * as THREE from "three"
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js"
import { t } from "../../../shared/i18n.ts"
import { smoothstep } from "../../../shared/math.ts"
import { createRandom } from "../../../shared/random.ts"
import { playNoise, playTone } from "../../../shared/sound.ts"
import { ball, box, grain, mould, paint, placeAt, rod, tube, turned, type Vec, World } from "../kit.ts"
import { type Name, name, type PlaceModule } from "../places.ts"

const MEMORY = { isMemory: true }
const names: readonly Name[] = [
  name("eyes", t("yeux,œil,hublots,fenêtres", "eyes,eye,portholes,windows"), t("De ce côté, ce sont des fenêtres. Quelqu’un regarde dehors. Qui ?", "On this side, they are windows. Somebody is looking out. Who?"), MEMORY),
  name("armchair", t("fauteuil,siège,conscience", "armchair,seat,consciousness"), t("Il est tiède, et il est vide. On cherche encore qui s’assoit là.", "It is warm, and it is empty. The search is still on for whoever sits there."), MEMORY),
  name("neurons", t("neurones,racines,cerveau,neurone", "neurons,roots,brain,neuron"), t("Quatre-vingt-six milliards de cellules. Aucune ne sait qu’elle pense.", "Eighty-six billion cells. Not one of them knows that it is thinking."), MEMORY),
  name("megaphone", t("mégaphone,voix,haut-parleur", "megaphone,voice,loudspeaker"), t("Elle parle fort et elle a l’air sûre d’elle. Ce n’est pas une preuve.", "It speaks loudly and it sounds sure of itself. That proves nothing."), MEMORY),
  name("drawers", t("tiroirs,souvenirs,mémoire,armoire", "drawers,memories,memory,cabinet"), t("Chaque fois qu’on ouvre un souvenir, on le range un peu autrement.", "Every time you open a memory, you put it back a little differently."), MEMORY),
  name("dolls", t("poupées,poupées russes,matriochka,bonhomme", "dolls,russian dolls,matryoshka"), t("Dans la tête de la plus grande, une plus petite regarde par les yeux. Et ainsi de suite.", "Inside the head of the biggest one, a smaller one looks out through the eyes. And so on."), MEMORY),
  name("levers", t("leviers,levier,choix,aiguillage", "levers,lever,choice,switch"), t("Gauche ou droite ? Quelque part, tu as fait les deux.", "Left or right? Somewhere, you did both."), MEMORY),
  name("cloud", t("nuage,pluie,orage", "cloud,rain,storm"), t("Il pleut, dans ce coin. Ce n’est pas toute la maison.", "It is raining in that corner. It is not the whole house."), MEMORY),
  name("turntable", t("tourne-disque,platine,disque,chanson", "record player,turntable,record,song"), t("La même chanson depuis mardi.", "The same song since Tuesday.")),
  name("idea", t("ampoule,idée,lumière", "bulb,idea,light"), t("Elle s’allume sans prévenir. En général, sous la douche.", "It comes on without warning. Usually in the shower.")),
  name("projector", t("projecteur,film,cinéma,rêve", "projector,film,cinema,dream"), t("Toutes les nuits, un film. Le scénariste n’a pas laissé son nom.", "Every night, a film. The screenwriter did not leave a name."), MEMORY),
]

const FLOOR = -2.3
/** The inside of the skull. */
const SKULL: Vec = [6.6, 4.7, 6]

/** In a tall window, things stand in rows and are seen from higher up. */
const TALL: Record<string, { at: Vec; size: number }> = {
  eyes: { at: [0, 1.5, -4.45], size: 0.68 },
  neurons: { at: [0, 3.5, -2.8], size: 0.6 },
  idea: { at: [0, 2.2, -2.6], size: 0.8 },
  megaphone: { at: [-2.5, -0.3, -2.8], size: 0.62 },
  levers: { at: [-0.45, FLOOR, -1.9], size: 0.66 },
  armchair: { at: [1.45, FLOOR, -1.1], size: 0.78 },
  projector: { at: [-1.6, FLOOR, 1.5], size: 0.66 },
  drawers: { at: [1.45, FLOOR, 2.1], size: 0.7 },
  dolls: { at: [1.45, FLOOR + 2.21 * 0.7, 2.1], size: 0.7 },
  turntable: { at: [0.1, FLOOR, 4.1], size: 0.8 },
  cloud: { at: [-1.55, FLOOR + 3.05 * 0.58, 4.1], size: 0.58 },
}

/** Four dreams, side by side on the same film. */
function paintDreams(): THREE.CanvasTexture {
  return paint(1280, 240, (c) => {
    const frame = (i: number, sky: [string, string], draw: () => void) => {
      c.save()
      c.translate(i * 320, 0)
      c.beginPath()
      c.rect(0, 0, 320, 240)
      c.clip()
      const wash = c.createLinearGradient(0, 0, 0, 240)
      wash.addColorStop(0, sky[0])
      wash.addColorStop(1, sky[1])
      c.fillStyle = wash
      c.fillRect(0, 0, 320, 240)
      draw()
      c.restore()
    }
    const disc = (x: number, y: number, r: number, color: string) => ((c.fillStyle = color), c.beginPath(), c.arc(x, y, r, 0, 7), c.fill())
    // A staircase to the moon.
    frame(0, ["#0f1c3c", "#5a6fa6"], () => {
      disc(236, 62, 34, "#fff3cf")
      c.fillStyle = "#0a1024"
      for (let i = 0; i < 10; i++) c.fillRect(24 + i * 20, 212 - i * 14, 24, 9)
    })
    // A fish above the roofs.
    frame(1, ["#d98a5a", "#f4d9a4"], () => {
      c.fillStyle = "#4a2430"
      for (let i = 0; i < 6; i++) c.beginPath(), c.moveTo(i * 60 - 20, 240), c.lineTo(i * 60 - 20, 196), c.lineTo(i * 60 + 12, 170 + (i % 2) * 14), c.lineTo(i * 60 + 44, 196), c.lineTo(i * 60 + 44, 240), c.fill()
      c.fillStyle = "#2f6f7e"
      c.beginPath()
      c.ellipse(150, 88, 74, 34, -0.1, 0, 7)
      c.fill()
      c.beginPath()
      c.moveTo(214, 82)
      c.lineTo(268, 46)
      c.lineTo(262, 114)
      c.fill()
      disc(104, 84, 8, "#f8ecc8")
      disc(103, 84, 4, "#101010")
    })
    // A door, at sea.
    frame(2, ["#7fb3b8", "#dbeadf"], () => {
      c.fillStyle = "#26505c"
      c.fillRect(0, 158, 320, 90)
      c.fillStyle = "#c2422f"
      c.fillRect(134, 58, 56, 108)
      disc(180, 114, 4, "#f2d58a")
      c.strokeStyle = "rgba(255,255,255,.5)"
      for (let i = 0; i < 9; i++) c.beginPath(), c.moveTo((i * 71) % 300, 174 + i * 7), c.lineTo(((i * 71) % 300) + 46, 174 + i * 7), c.stroke()
    })
    // Late for an exam, again.
    frame(3, ["#584a78", "#b9a0c4"], () => {
      c.fillStyle = "#2b2140"
      for (let i = 0; i < 4; i++) c.fillRect(30 + i * 70, 176, 44, 8), c.fillRect(34 + i * 70, 184, 5, 40), c.fillRect(65 + i * 70, 184, 5, 40)
      disc(160, 80, 50, "#f6efe0")
      c.strokeStyle = "#2b2140"
      c.lineWidth = 6
      c.beginPath()
      c.moveTo(188, 60)
      c.lineTo(160, 80)
      c.lineTo(160, 42)
      c.stroke()
    })
  })
}

/** On the other side of the mirror: inside a head, behind the eyes. */
function build(): World {
  const world = new World()
  world.bloom = 0.36
  Object.assign(world.view, { fov: 40, sway: 1.1, wide: 1.6, tall: 0.86 })
  world.view.position.set(0, 0.95, 9.6)
  world.view.target.set(0, 0.05, -2)
  world.view.entry = { position: new THREE.Vector3(0, 0.6, 15), target: new THREE.Vector3(0, 0.5, -5) }
  const isTall = innerWidth < innerHeight
  if (isTall) {
    Object.assign(world.view, { wide: 0.57, tall: 0.57, sway: 0.7, entry: undefined })
    world.view.position.set(0, 8.4, 12.8)
    world.view.target.set(0, 0.35, 0)
  }
  world.common.uEverywhere.value = 0.05
  const random = createRandom(86)
  const fine = grain(17, 50, 2)
  const leather = grain(23, 80, 5)
  const wood = paint(512, 512, (c) => {
    c.fillStyle = "#8a5a3a"
    c.fillRect(0, 0, 512, 512)
    for (let i = 0; i < 900; i++) (c.fillStyle = `rgba(${random() > 0.5 ? "40,20,10" : "205,150,100"},${0.05 + random() * 0.12})`), c.fillRect(random() * 512 - 60, random() * 512, 80 + random() * 300, 1 + random() * 2)
  })

  const dim = new THREE.HemisphereLight(0xffd9cc, 0x3a2430, 0.5)
  const key = new THREE.DirectionalLight(0xffe2c4, 1.25)
  key.position.set(-3, 8, 9)
  key.castShadow = true
  Object.assign(key.shadow.camera, { left: -8, right: 8, top: 7, bottom: -7, near: 1, far: 26 })
  key.shadow.mapSize.set(2048, 2048)
  key.shadow.bias = -0.001
  key.shadow.normalBias = 0.03
  const daylight = new THREE.PointLight(0xa9c4ff, 0, 16, 1.4)
  daylight.position.set(0, 1, -3)
  const spark = new THREE.PointLight(0xffc46a, 0, 9, 1.6)
  world.scene.add(dim, key, daylight, spark)

  // The skull, and a floor that somebody fitted in it

  const bone = paint(2048, 1024, (c) => {
    c.fillStyle = "#b98d7c"
    c.fillRect(0, 0, 2048, 1024)
    for (let i = 0; i < 2600; i++) (c.fillStyle = `rgba(${random() > 0.5 ? "240,205,185" : "96,52,52"},${random() * 0.08})`), c.beginPath(), c.ellipse(random() * 2048, random() * 1024, 8 + random() * 60, 4 + random() * 26, random() * 3, 0, 7), c.fill()
    // The plates of the skull are sewn together.
    c.lineCap = "round"
    for (const [from, to] of [[[0, 260], [2048, 250]], [[512, 0], [512, 1024]], [[1024, 0], [1024, 270]], [[1536, 0], [1536, 1024]], [[1024, 640], [2048, 610]], [[0, 620], [1024, 650]]]) {
      const steps = Math.hypot(to[0] - from[0], to[1] - from[1]) / 8
      for (const [color, wide, shift] of [["rgba(82,40,42,.6)", 3, 0], ["rgba(255,226,205,.3)", 1.5, 3]] as const) {
        const wander = createRandom(from[0] + to[1])
        c.strokeStyle = color
        c.lineWidth = wide
        c.beginPath()
        for (let i = 0; i <= steps; i++) {
          const u = i / steps
          const side = (i % 2 ? 1 : -1) * (2 + wander() * 6) + Math.sin(u * 14) * 14 + Math.sin(u * 47) * 5
          const [x, y] = [from[0] + (to[0] - from[0]) * u, from[1] + (to[1] - from[1]) * u]
          c.lineTo(x + (from[0] === to[0] ? side : 0) + shift, y + (from[0] === to[0] ? 0 : side) + shift)
        }
        c.stroke()
      }
    }
    // Veins.
    c.strokeStyle = "rgba(140,44,58,.28)"
    for (let i = 0; i < 46; i++) {
      let [x, y, angle] = [random() * 2048, random() * 1024, random() * 6]
      c.lineWidth = 1 + random() * 3.5
      c.beginPath()
      c.moveTo(x, y)
      for (let k = 0; k < 26; k++) c.lineTo((x += Math.cos(angle) * 12), (y += Math.sin((angle += (random() - 0.5) * 0.8)) * 12))
      c.stroke()
    }
  })
  const shell = mould(new THREE.SphereGeometry(1, 90, 60), (p) => {
    // Two hollows, where the eyes are.
    const socket = Math.exp(-(((Math.abs(p.x) - 0.3) / 0.17) ** 2 + ((p.y - 0.17) / 0.24) ** 2))
    p.set(p.x * SKULL[0], p.y * SKULL[1], p.z > 0 ? p.z * 17 : p.z * SKULL[2] * (1 + socket * 0.06))
  })
  const vault = world.matter({ color: 0xffffff, map: bone, bump: bone, bumpScale: 2.2, roughness: 0.85 })
  vault.side = THREE.BackSide
  world.set(shell, vault)
  const planks = paint(1024, 1024, (c) => {
    c.drawImage(wood.image as HTMLCanvasElement, 0, 0, 1024, 1024)
    for (let i = 0; i < 12; i++) {
      c.fillStyle = `rgba(${i % 2 ? "30,12,10" : "255,210,170"},${0.04 + random() * 0.12})`
      c.fillRect(0, i * 86, 1024, 86)
      c.fillStyle = "rgba(20,8,8,.85)"
      c.fillRect(0, i * 86, 1024, 4)
      c.fillRect(random() * 1024, i * 86, 4, 86)
    }
  })
  planks.repeat.set(0.16, 0.16)
  const ground = new THREE.CircleGeometry(1, 80).scale(5.72, 9, 1).rotateX(-Math.PI / 2)
  for (let i = 0; i < ground.attributes.position.count; i++) ground.attributes.uv.setXY(i, ground.attributes.position.getX(i), ground.attributes.position.getZ(i))
  world.set(ground, { map: planks, roughness: 0.55, isInkless: true }, [0, FLOOR, 2])

  // The eyes, from behind. What they see is what the mirror sees: the room.

  const eyes = world.thing("eyes", { at: [0, 0.8, -4.45], pool: 6.5, reach: 4.6, anchor: [0, -1.3, 0.8], heart: [0, 0, 0.4] })
  const sight = new THREE.WebGLRenderTarget(768, 512, { type: THREE.HalfFloatType, samples: 2 })
  const camera = new THREE.PerspectiveCamera(64, 1.5, 0.1, 40)
  world.feeds.push({ of: "room", camera, target: sight })
  const seen = { tSight: { value: sight.texture }, uLit: { value: 0 }, uOpen: { value: 0 }, uTime: { value: 0 } }
  for (const side of [-1, 1]) {
    const eye = new THREE.Group()
    eye.position.x = side * 1.95
    eye.rotation.y = -side * 0.14
    eyes.group.add(eye)
    const lens = new THREE.ShaderMaterial({
      uniforms: { ...seen, uSide: { value: side } },
      vertexShader: "varying vec2 vAt; void main() { vAt = position.xy / 1.5; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: `varying vec2 vAt; uniform sampler2D tSight; uniform float uLit, uOpen, uTime, uSide;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
void main() {
  float far = length(vAt);
  vec2 bent = vAt * (0.82 + 0.18 * far * far);
  vec3 view = texture2D(tSight, vec2(0.5 + uSide * 0.085, 0.5) + bent * vec2(0.36, 0.48)).rgb * 1.7;
  view *= 1.0 - 0.75 * smoothstep(0.55, 1.0, far);
  // Specks that flee when one looks at them.
  vec2 drift = vAt * 5.0 + vec2(sin(uTime * 0.21), cos(uTime * 0.17)) * 1.6 + uSide;
  view += vec3(0.5, 0.6, 0.75) * 0.1 * smoothstep(0.035, 0.0, abs(noise(drift) - 0.5)) * smoothstep(0.62, 0.8, noise(drift * 0.45 + 9.0));
  // Eyelids, with the day behind them.
  float vein = smoothstep(0.05, 0.0, abs(noise(vAt * vec2(5.0, 7.0) + 4.0) - 0.5)) + smoothstep(0.04, 0.0, abs(noise(vAt * 11.0) - 0.5)) * 0.5;
  vec3 lid = mix(vec3(0.5, 0.13, 0.08), vec3(0.2, 0.03, 0.04), far) * (0.75 + 0.35 * noise(vAt * 3.0)) - vec3(0.12, 0.05, 0.03) * vein;
  float edge = uOpen * 1.25 * (1.0 - vAt.x * vAt.x * 0.45) - abs(vAt.y + 0.04);
  float lash = smoothstep(0.35, 0.9, sin(vAt.x * 46.0 + vAt.y * 9.0 * sign(vAt.y))) * smoothstep(0.16, 0.0, edge) * step(0.0, edge);
  vec3 color = mix(lid * (1.0 - 0.5 * smoothstep(-0.12, 0.0, edge)), view * (1.0 - 0.7 * lash), smoothstep(-0.008, 0.008, edge));
  gl_FragColor = vec4(color * uLit, 1.0);
}`,
    })
    world.ink(eyes.add(new THREE.CircleGeometry(1.5, 72), lens, [0, 0, 0], [0, 0, 0], eye), eyes.id)
    eyes.add(turned([[1.46, -0.12], [1.5, 0.1], [1.6, 0.18], [1.74, 0.14], [1.8, -0.02], [1.8, -0.4], [1.46, -0.4]], 90), { color: 0xc79a55, metalness: 0.9, roughness: 0.32, bump: fine }, [0, 0, 0], [Math.PI / 2, 0, 0], eye)
    const bolts = Array.from({ length: 16 }, (_, i) => placeAt([Math.cos((i / 16) * Math.PI * 2) * 1.68, Math.sin((i / 16) * Math.PI * 2) * 1.68, 0.17], [0, 0, 0], [1, 1, 0.6]))
    const ring = eyes.many(ball(0.045, 10), { color: 0xf0c878, metalness: 0.9, roughness: 0.3, isInkless: true }, bolts)
    eye.add(ring)
  }
  eyes.touch = () => (blink = 1.4)
  let blink = 0
  eyes.update = (dt, time, lit) => {
    if (blink <= 0 && Math.sin(time * 1.13) * Math.sin(time * 0.47 + 1) > 0.93) blink = 0.32
    blink = Math.max(0, blink - dt)
    const isShut = blink > 0.1 ? 1 : 0
    seen.uOpen.value += ((isShut ? 0 : smoothstep(0.55, 1, lit)) - seen.uOpen.value) * (1 - Math.exp(-dt * (isShut ? 26 : 9)))
    seen.uLit.value = smoothstep(0, 0.5, lit)
    seen.uTime.value = time
    daylight.intensity = 26 * lit * (0.25 + seen.uOpen.value * 0.75)
    // The eyes wander.
    camera.position.set(1.95, 2.86, -2.5)
    camera.lookAt(-0.25 + Math.sin(time * 0.31) * 0.5 + Math.sin(time * 1.7) * 0.03, 1.35 + Math.sin(time * 0.23) * 0.18, 0.9)
  }

  // Whoever sits there

  const armchair = world.thing("armchair", { at: [0.95, FLOOR, -0.5], turn: Math.PI + 0.72, pool: 3.4, reach: 3, anchor: [0.1, 0.35, -1.1], heart: [0, 0.9, 0.3] })
  const hide = { color: 0x8f2f2a, roughness: 0.42, bump: leather, bumpScale: 1.4 }
  armchair.add(box(1.5, 0.46, 1.4, 0.12), hide, [0, 0.5, 0])
  const cushion = armchair.matter({ ...hide, color: 0xa53a30, emissive: 0xff6a3a, glow: 0 })
  world.ink(armchair.add(mould(box(1.02, 0.28, 1.16, 0.12), (p) => {
    // Somebody has been sitting there.
    if (p.y > 0) p.y -= 0.12 * Math.exp(-((p.x / 0.36) ** 2 + ((p.z - 0.06) / 0.4) ** 2)) - 0.03
  }), cushion, [0, 0.8, 0.1]), armchair.id)
  const back = mould(new THREE.BoxGeometry(1.36, 1.56, 0.3, 46, 52, 4), (p) => {
    const top = Math.max(0, p.y - 0.42) / 0.36
    const [column, row] = [(p.x + 0.68) / 0.27, (p.y + 0.78) / 0.31]
    const shift = Math.floor(row) % 2 ? 0.5 : 0
    const dimple = Math.exp(-26 * ((((column + shift) % 1) - 0.5) ** 2 + ((row % 1) - 0.5) ** 2))
    const isEdge = Math.abs(p.x) > 0.6 || Math.abs(p.y) > 0.7
    p.set(p.x * (1 - top ** 2 * 0.16), p.y - (p.x / 0.68) ** 2 * 0.12 * Math.min(1, top + 0.2), p.z + (p.z > 0 && !isEdge ? 0.09 - dimple * 0.13 : 0))
  })
  armchair.add(back, hide, [0, 1.45, -0.56], [-0.16, 0, 0])
  for (const side of [-1, 1]) {
    armchair.add(box(0.3, 0.52, 1.36, 0.08), hide, [side * 0.67, 0.84, 0.02])
    armchair.add(new THREE.CapsuleGeometry(0.19, 1.12, 8, 22).rotateX(Math.PI / 2), hide, [side * 0.69, 1.12, 0.06])
    armchair.add(mould(box(0.16, 0.92, 0.62, 0.075), (p) => (p.z -= Math.max(0, -p.y) * 0.25)), hide, [side * 0.7, 1.68, -0.32], [-0.1, side * 0.24, 0])
    for (const z of [-0.5, 0.52]) armchair.add(turned([[0, 0], [0.045, 0], [0.06, 0.06], [0.035, 0.12], [0.08, 0.28], [0, 0.28]], 18), { color: 0x3a2016, roughness: 0.4 }, [side * 0.58, 0, z])
  }
  // Warmth, rising from the seat.
  const warmth = { uTime: { value: 0 }, uLit: { value: 0 } }
  const haze = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: warmth,
    vertexShader: "varying vec2 vAt; void main() { vAt = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `varying vec2 vAt; uniform float uTime, uLit;
void main() { float bend = sin(vAt.y * 9.0 - uTime * 1.6) * 0.06 * vAt.y; float a = 0.0;
  for (int i = 0; i < 3; i++) { float x = vAt.x - 0.28 - float(i) * 0.22 + bend * (float(i) - 0.6) + sin(vAt.y * 5.0 - uTime + float(i) * 2.0) * 0.045; a += exp(-x * x * 900.0); }
  gl_FragColor = vec4(vec3(1.0, 0.55, 0.32) * a * smoothstep(0.0, 0.2, vAt.y) * smoothstep(1.0, 0.35, vAt.y) * 0.42 * uLit, 1.0); }`,
  })
  const steam = armchair.add(new THREE.PlaneGeometry(0.9, 1.1), haze, [0, 1.5, 0.12], [0, Math.PI - 0.72, 0])
  steam.renderOrder = 3
  armchair.update = (_, time, lit) => {
    cushion.emissiveIntensity = lit * (0.09 + Math.sin(time * 1.1) * 0.03)
    warmth.uTime.value = time
    warmth.uLit.value = lit
  }

  // Eighty-six billion of them, minus a few

  const neurons = world.thing("neurons", { at: [0, 2.7, -1.6], pool: 4.6, reach: 6.4, anchor: [0, 0.28, 1], heart: [0, 0.6, 0] })
  const cells: Vec[] = [[-4, -0.35, -1.2], [-2.5, 0.75, 0.3], [-0.75, 0.5, -1.3], [0.9, 0.95, 0.6], [2.4, 0.5, -0.9], [4.1, -0.1, -0.4], [-0.2, 1.3, 1.6], [3.1, 1.2, 1.5], [-3.6, 1, 1.9]]
  const fibres: THREE.BufferGeometry[] = []
  const branch = (from: THREE.Vector3, way: THREE.Vector3, length: number, thick: number, depth: number) => {
    const middle = from.clone().addScaledVector(way, length * 0.5).add(new THREE.Vector3((random() - 0.5) * 0.2, (random() - 0.5) * 0.2, (random() - 0.5) * 0.2).multiplyScalar(length))
    const to = from.clone().addScaledVector(way, length)
    fibres.push(tube([from.toArray(), middle.toArray(), to.toArray()] as Vec[], thick, 5, 7))
    if (depth) for (let i = 0; i < 2; i++) branch(to, way.clone().add(new THREE.Vector3(random() - 0.5, random() - 0.5, random() - 0.5).multiplyScalar(1.5)).normalize(), length * (0.55 + random() * 0.25), thick * 0.62, depth - 1)
  }
  for (const cell of cells) {
    const at = new THREE.Vector3(...cell)
    fibres.push(mould(ball(0.13, 18), (p) => p.multiplyScalar(1 + Math.sin(p.x * 40) * 0.1 + Math.sin(p.y * 33 + 1) * 0.1)).translate(...cell))
    for (let i = 0; i < 6; i++) branch(at, new THREE.Vector3(Math.cos(i * 1.05 + cell[0]), Math.sin(i * 1.05 + cell[0]) * 0.75, (random() - 0.5) * 1.2).normalize(), 0.34 + random() * 0.24, 0.03, 2)
  }
  const wires = [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [8, 1], [2, 6], [6, 3], [4, 7], [0, 2], [7, 3]].map(([a, b]) => {
    const [from, to] = [new THREE.Vector3(...cells[a]), new THREE.Vector3(...cells[b])]
    return new THREE.CatmullRomCurve3([from, from.clone().lerp(to, 0.33).add(new THREE.Vector3(0, -0.24 - random() * 0.2, 0.15)), from.clone().lerp(to, 0.68).add(new THREE.Vector3(0, 0.1 + random() * 0.15, 0)), to])
  })
  for (const wire of wires) {
    fibres.push(new THREE.TubeGeometry(wire, 40, 0.016, 6))
    // Each one is wrapped, like a cable.
    for (let u = 0.12; u < 0.9; u += 0.11) fibres.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([0, 0.02, 0.04, 0.065].map((shift) => wire.getPointAt(u + shift))), 6, 0.036, 8))
  }
  const flesh = neurons.matter({ color: 0xf0a8a0, roughness: 0.5, emissive: 0xc0406a, glow: 0.3 })
  world.ink(neurons.add(mergeGeometries(fibres), flesh), neurons.id)
  const PULSES = 34
  const pulses = neurons.many(ball(0.05, 10), { color: 0, emissive: 0xbfe0ff, glow: 3, isInkless: true }, Array.from({ length: PULSES }, () => new THREE.Matrix4()))
  const [spot, still, puff] = [new THREE.Vector3(), new THREE.Quaternion(), new THREE.Vector3()]
  const matrix = new THREE.Matrix4()
  neurons.update = (_, time, lit) => {
    for (let i = 0; i < PULSES; i++) {
      const u = (time * (0.16 + (i % 7) * 0.045) + i * 0.37) % 1.6
      const wire = wires[(i * 5 + Math.floor((time * (0.16 + (i % 7) * 0.045) + i * 0.37) / 1.6)) % wires.length]
      wire.getPointAt(Math.min(u, 1), spot)
      pulses.setMatrixAt(i, matrix.compose(spot, still, puff.setScalar(u < 1 ? lit * (0.5 + Math.sin(u * Math.PI) * 0.7) : 0)))
    }
    pulses.instanceMatrix.needsUpdate = true
  }
  neurons.touch = () => [523, 659, 988].forEach((frequency, i) => setTimeout(playTone, i * 70, { frequency, duration: 0.5, gain: 0.05 }))

  // The voice

  const megaphone = world.thing("megaphone", { at: [-4.1, 1.55, -1.5], pool: 3, reach: 2.4, anchor: [0.35, -0.95, 0.6], heart: [0, 0, 0] })
  const horn = new THREE.Group()
  horn.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(4.6, -1.75, 2.3).normalize())
  megaphone.group.add(horn)
  const enamel = { color: 0xd9542f, roughness: 0.35, bump: fine, isDoubleSided: true }
  megaphone.add(turned([[0.1, -0.55], [0.12, -0.3], [0.17, 0], [0.27, 0.3], [0.44, 0.55], [0.7, 0.75], [0.78, 0.78], [0.8, 0.75]], 60), enamel, [0, 0, 0], [0, 0, 0], horn)
  megaphone.add(rod(0.2, 0.2, 0.34, 34), { color: 0x33302e, roughness: 0.5, metalness: 0.4 }, [0, -0.68, 0], [0, 0, 0], horn)
  megaphone.add(new THREE.TorusGeometry(0.79, 0.03, 10, 60), { color: 0xe8b75a, metalness: 0.9, roughness: 0.3 }, [0, 0.77, 0], [Math.PI / 2, 0, 0], horn)
  const cone = megaphone.add(turned([[0, 0.12], [0.09, 0.1], [0.12, 0.04]], 26), { color: 0xf2dfb4, roughness: 0.9 }, [0, 0.02, 0], [0, 0, 0], horn)
  megaphone.add(tube([[0, -0.6, 0], [-0.5, -0.3, -0.35], [-0.95, 0.2, -0.8]], 0.045), { color: 0x33302e, roughness: 0.5, metalness: 0.5 })
  const waves = [0, 1, 2].map(() => {
    const wave = megaphone.add(new THREE.TorusGeometry(0.62, 0.016, 8, 60), { color: 0, emissive: 0xffd7a0, glow: 0.9, opacity: 0.99 }, [0, 0, 0], [Math.PI / 2, 0, 0], horn)
    return { wave, matter: wave.material as THREE.MeshStandardMaterial }
  })
  megaphone.update = (_, time, lit) => {
    // It never stops, except to breathe.
    const isTalking = smoothstep(-0.35, 0, Math.sin(time * 0.6))
    const loud = Math.abs(Math.sin(time * 11) * Math.sin(time * 3.7)) * isTalking
    horn.scale.setScalar(1 + loud * 0.035 * lit)
    cone.position.y = 0.02 + loud * 0.05
    waves.forEach(({ wave, matter }, i) => {
      const u = (time * 0.7 + i / 3) % 1
      wave.position.y = 0.85 + u * 1.5
      wave.scale.setScalar(0.9 + u * 0.8)
      matter.opacity = Math.sin(u * Math.PI) * 0.6 * lit * isTalking
    })
  }
  megaphone.touch = () => Array.from({ length: 9 }, (_, i) => setTimeout(playTone, i * 95 + random() * 40, { frequency: 150 + random() * 130, duration: 0.13, gain: 0.07, type: "sawtooth" }))

  // Memories

  const drawers = world.thing("drawers", { at: [4.15, FLOOR, -2.3], turn: -0.5, pool: 3.4, reach: 3, anchor: [0, 0.75, 0.9], heart: [0, 1, 0.4] })
  const [COLUMNS, ROWS] = [4, 6]
  drawers.add(box(2.08, 0.16, 0.86, 0.03), { map: wood, color: 0x9a6a4a, roughness: 0.5 }, [0, 0.08, 0])
  drawers.add(box(2.08, 0.1, 0.86, 0.03), { map: wood, color: 0x9a6a4a, roughness: 0.5 }, [0, 2.16, 0])
  for (const x of [-1, 1]) drawers.add(box(0.07, 2, 0.8, 0.01), { map: wood, color: 0x9a6a4a, roughness: 0.5 }, [x * 0.985, 1.14, 0])
  drawers.add(box(1.94, 1.98, 0.05, 0.01), { color: 0x1c100b, roughness: 1 }, [0, 1.13, -0.34])
  const label = paint(128, 128, (c) => {
    c.drawImage(wood.image as HTMLCanvasElement, 0, 0, 128, 128)
    c.fillStyle = "#f0e6cc"
    c.fillRect(34, 26, 60, 30)
    c.strokeStyle = "#4a4038"
    c.lineWidth = 2
    c.beginPath()
    for (let x = 40; x < 88; x += 3) c.lineTo(x, 41 + Math.sin(x * 1.3) * 5 * Math.sin(x * 0.4))
    c.stroke()
  })
  const none = Array.from({ length: COLUMNS * ROWS }, () => new THREE.Matrix4())
  const [WIDE, HIGH] = [1.9 / COLUMNS, 1.96 / ROWS]
  const faces = drawers.many(new THREE.BoxGeometry(WIDE - 0.03, HIGH - 0.03, 0.05), { map: label, color: 0xd9a878, roughness: 0.55 }, none)
  const trays = drawers.many(new THREE.BoxGeometry(WIDE - 0.08, HIGH - 0.1, 0.62), { color: 0x6b4630, roughness: 0.9 }, none)
  const insides = drawers.many(new THREE.PlaneGeometry(WIDE - 0.12, 0.56).rotateX(-Math.PI / 2), { color: 0x201008, emissive: 0xffd08a, glow: 1.5, isInkless: true }, none)
  const knobs = drawers.many(ball(0.035, 14), { color: 0xe8b75a, metalness: 0.9, roughness: 0.3 }, none)
  const memories = none.map(() => ({ rate: 0.1 + random() * 0.12, late: random() * 40, tilt: 0, times: 0 }))
  const [tilted, where] = [new THREE.Matrix4(), new THREE.Matrix4()]
  drawers.update = (_, time, lit) => {
    memories.forEach((memory, i) => {
      const beat = time * memory.rate + memory.late
      const wide = smoothstep(0.62, 0.86, Math.sin(beat * Math.PI * 2)) * lit
      const times = Math.floor(beat - 0.25)
      // Put back a little differently, each time.
      if (times !== memory.times) Object.assign(memory, { times, tilt: (random() - 0.5) * 0.09 })
      where.compose(spot.set((i % COLUMNS - (COLUMNS - 1) / 2) * WIDE, 0.17 + (Math.floor(i / COLUMNS) + 0.5) * HIGH, 0.38 + wide * 0.42), still, puff.setScalar(1))
      where.multiply(tilted.makeRotationZ(memory.tilt * lit))
      faces.setMatrixAt(i, where)
      trays.setMatrixAt(i, matrix.copy(where).multiply(tilted.makeTranslation(0, -0.03, -0.34)))
      insides.setMatrixAt(i, matrix.copy(where).multiply(tilted.makeTranslation(0, HIGH / 2 - 0.075, -0.34)))
      knobs.setMatrixAt(i, matrix.copy(where).multiply(tilted.makeTranslation(0, -0.045, 0.055)))
    })
    for (const mesh of [faces, trays, insides, knobs]) mesh.instanceMatrix.needsUpdate = true
  }
  drawers.touch = () => (playNoise({ frequency: 320, duration: 0.35, gain: 0.35 }), memories.forEach((memory) => (memory.tilt = (random() - 0.5) * 0.14)))

  // And whoever looks through their eyes

  const dolls = world.thing("dolls", { at: [4.15, FLOOR + 2.21, -2.3], turn: -0.5, pool: 2.4, reach: 1.7, anchor: [0.1, 1.3, 0.2], heart: [0, 0.4, 0] })
  const dress = (hue: number, isBig: boolean) => paint(1024, 512, (c) => {
    // Unrolled: the front is in the middle, the feet at the bottom.
    c.fillStyle = `hsl(${hue} 68% 42%)`
    c.fillRect(0, 0, 1024, 512)
    c.fillStyle = `hsl(${hue + 38} 85% 58%)`
    c.fillRect(0, 440, 1024, 26)
    for (let i = 0; i < 16; i++) c.beginPath(), c.arc(32 + i * 64, 424, 11, 0, 7), c.fill()
    // An apron and its flowers.
    c.fillStyle = "#f6ead2"
    c.beginPath()
    c.ellipse(512, 372, 128, 92, 0, 0, 7)
    c.fill()
    for (const [x, y, r] of [[512, 360, 30], [446, 384, 18], [578, 384, 18], [480, 416, 12], [546, 416, 12]]) {
      c.fillStyle = `hsl(${hue - 14} 75% 50%)`
      for (let i = 0; i < 6; i++) c.beginPath(), c.ellipse(x + Math.cos(i * 1.05) * r * 0.62, y + Math.sin(i * 1.05) * r * 0.62, r * 0.5, r * 0.32, i * 1.05, 0, 7), c.fill()
      c.fillStyle = "#e8b23c"
      c.beginPath()
      c.arc(x, y, r * 0.3, 0, 7)
      c.fill()
    }
    // A face in its scarf.
    c.fillStyle = `hsl(${hue + 38} 80% 60%)`
    c.beginPath()
    c.ellipse(512, 150, 152, 98, 0, 0, 7)
    c.fill()
    c.fillStyle = "#f5d9b8"
    c.beginPath()
    c.ellipse(512, 154, 126, 78, 0, 0, 7)
    c.fill()
    c.fillStyle = "#3b2015"
    c.beginPath()
    c.ellipse(512, 88, 104, 24, 0, 0, 7)
    c.fill()
    for (const side of [-1, 1]) {
      c.fillStyle = "rgba(226,92,80,.55)"
      c.beginPath()
      c.arc(512 + side * 84, 176, 19, 0, 7)
      c.fill()
      c.fillStyle = isBig ? "#140a08" : "#2a1710"
      c.beginPath()
      c.ellipse(512 + side * 48, 146, isBig ? 30 : 15, isBig ? 23 : 14, 0, 0, 7)
      c.fill()
    }
    c.strokeStyle = "#b03a30"
    c.lineWidth = 7
    c.beginPath()
    c.arc(512, 176, 24, 0.5, Math.PI - 0.5)
    c.stroke()
  })
  const windows = paint(1024, 512, (c) => {
    // A light is on inside, and a smaller one is at the window.
    c.fillStyle = "#000"
    c.fillRect(0, 0, 1024, 512)
    for (const side of [-1, 1]) {
      const x = 512 + side * 48
      c.save()
      c.beginPath()
      c.ellipse(x, 146, 28, 21, 0, 0, 7)
      c.fillStyle = "#ffcf6a"
      c.fill()
      c.clip()
      c.fillStyle = "#8a2a1c"
      c.beginPath()
      c.ellipse(x, 164, 17, 24, 0, 0, 7)
      c.fill()
      c.fillStyle = "#ffe6c4"
      c.beginPath()
      c.ellipse(x, 150, 11, 9, 0, 0, 7)
      c.fill()
      c.fillStyle = "#1a0c08"
      for (const eye of [-4, 4]) c.beginPath(), c.arc(x + eye, 149, 2.2, 0, 7), c.fill()
      c.restore()
    }
  })
  const figure = turned([[0, 0], [0.23, 0], [0.27, 0.04], [0.33, 0.24], [0.33, 0.42], [0.27, 0.58], [0.225, 0.66], [0.25, 0.78], [0.235, 0.92], [0.16, 1.02], [0, 1.06]], 60).rotateY(Math.PI)
  const family = [[-0.55, 0.98, 4], [0.1, 0.72, 215], [0.55, 0.5, 140], [0.85, 0.31, 30]].map(([x, size, hue], i) =>
    dolls.add(figure.clone().scale(size, size, size), { map: dress(hue, !i), roughness: 0.25, ...(i ? {} : { emissive: 0xffffff, emissiveMap: windows, glow: 1.5 }) }, [x, 0, 0.05 + i * 0.05]))
  dolls.update = (_, time, lit) => family.forEach((doll, i) => ((doll.rotation.z = Math.sin(time * 2 - i * 0.7) * 0.05 * lit), (doll.rotation.y = Math.sin(time * 0.5 - i * 0.5) * 0.25 * lit)))
  dolls.touch = () => family.forEach((_, i) => setTimeout(playTone, i * 130, { frequency: 330 * 1.26 ** i, duration: 0.35, gain: 0.09, type: "triangle" }))

  // Left or right

  const levers = world.thing("levers", { at: [-1.35, FLOOR, -2.9], turn: 0.12, pool: 2.8, reach: 2.2, anchor: [0, 0.4, 0.8], heart: [0, 1.1, 0] })
  const steel = { color: 0x5b6f74, roughness: 0.45, metalness: 0.55, bump: fine }
  levers.add(mould(box(2.1, 1.05, 0.9, 0.05), (p) => (p.y > 0 ? (p.y -= Math.max(0, p.z + 0.2) * 0.42) : 0)), steel, [0, 0.53, 0])
  const TOP = 0.87
  const panel = new THREE.Group()
  panel.position.set(0, TOP + 0.02, 0.16)
  panel.rotation.x = 0.4
  levers.group.add(panel)
  const plate = paint(1024, 256, (c) => {
    c.fillStyle = "#20292c"
    c.fillRect(0, 0, 1024, 256)
    c.strokeStyle = "#d9c79a"
    c.lineWidth = 6
    c.strokeRect(14, 14, 996, 228)
    c.beginPath()
    c.arc(512, 330, 210, Math.PI + 0.55, -0.55)
    c.stroke()
    c.fillStyle = "#f0e2ba"
    c.font = "600 92px 'Space Grotesk', sans-serif"
    c.textAlign = "center"
    c.fillText(t("G", "L"), 170, 160)
    c.fillText(t("D", "R"), 854, 160)
  })
  levers.add(new THREE.PlaneGeometry(1.9, 0.48).rotateX(-Math.PI / 2), { map: plate, roughness: 0.5, isInkless: true }, [0, 0.03, 0], [0, 0, 0], panel)
  const createLever = (isGhost: boolean) => {
    const lever = new THREE.Group()
    lever.position.y = 0.03
    panel.add(lever)
    const ghost = { color: 0xbfd6ff, emissive: 0x7fa8ff, glow: 0.7, opacity: 0.34 }
    levers.add(rod(0.032, 0.045, 0.78, 16), isGhost ? ghost : { color: 0xd8dcd8, metalness: 0.9, roughness: 0.25 }, [0, 0.4, 0], [0, 0, 0], lever)
    levers.add(ball(0.115, 26), isGhost ? ghost : { color: 0xd23a28, roughness: 0.25 }, [0, 0.84, 0], [0, 0, 0], lever)
    return lever
  }
  const [chosen, other] = [createLever(false), createLever(true)]
  const lamps = [-1, 1].map((side) => {
    const matter = levers.matter({ color: 0x3a2a14, emissive: side < 0 ? 0xffb23a : 0x6ac8ff, glow: 0 })
    world.ink(levers.add(ball(0.07, 18), matter, [side * 0.8, 0.05, -0.16], [0, 0, 0], panel), levers.id)
    return { side, matter }
  })
  let [choice, leaning] = [-1, -0.62]
  levers.touch = () => ((choice = -choice), playNoise({ frequency: 900, duration: 0.09, gain: 0.6 }))
  levers.update = (dt, time, lit) => {
    if (lit > 0.9 && Math.sin(time * 0.42) * choice < -0.985) choice = -choice
    leaning += (choice * 0.62 - leaning) * (1 - Math.exp(-dt * 7))
    chosen.rotation.z = -leaning
    other.rotation.z = leaning + Math.sin(time * 9) * 0.012
    // Both lamps are on.
    for (const { side, matter } of lamps) matter.emissiveIntensity = lit * (side === choice ? 2.4 : 0.8 + Math.sin(time * 9) * 0.25)
  }

  // The weather

  const cloud = world.thing("cloud", { at: [4.72, 0.75, 0.2], pool: 2.6, reach: 3, anchor: [0, 0.72, 0.4], heart: [0, 0, 0] })
  const puffs = [[0, 0, 0, 0.5], [-0.52, -0.08, 0.05, 0.36], [0.5, -0.06, 0, 0.4], [-0.24, 0.26, -0.08, 0.38], [0.24, 0.28, 0.02, 0.36], [0.82, -0.14, 0.04, 0.23], [-0.84, -0.16, 0, 0.22], [0.1, -0.06, 0.3, 0.32]].map(([x, y, z, size]) => mould(ball(size, 30), (p) => {
    p.multiplyScalar(1 + Math.sin(p.x * 15 + x * 9) * 0.035 + Math.sin(p.y * 17 + p.z * 9) * 0.035)
    p.y = Math.max(p.y, -size * 0.55)
  }).translate(x, y, z).scale(0.82, 0.82, 0.82))
  const wool = cloud.add(mergeGeometries(puffs), { color: 0x7d8ba6, roughness: 1, bump: fine, bumpScale: 2 })
  const drops = cloud.many(rod(0.007, 0.011, 0.16, 5), { color: 0xbfd8ff, emissive: 0x8fb8ff, glow: 0.6, isInkless: true }, Array.from({ length: 80 }, () => new THREE.Matrix4()))
  const falls = Array.from({ length: 80 }, () => ({ x: (random() - 0.5) * 1.35, z: (random() - 0.5) * 0.55, late: random() }))
  const DOWN = FLOOR - 0.75
  const puddle = { uTime: { value: 0 }, uLit: { value: 0 } }
  const water = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: puddle,
    vertexShader: "varying vec2 vAt; void main() { vAt = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `varying vec2 vAt; uniform float uTime, uLit;
float hash(float n) { return fract(sin(n * 78.233) * 43758.5453); }
void main() {
  float edge = length(vAt * vec2(0.92, 1.7)) + sin(atan(vAt.y, vAt.x) * 5.0) * 0.05 + sin(atan(vAt.y, vAt.x) * 3.0 + 1.0) * 0.05; float ring = 0.0;
  for (int i = 0; i < 7; i++) { float beat = uTime * 1.1 + float(i) * 0.143; float u = fract(beat); float seed = floor(beat) * 7.0 + float(i); vec2 at = (vec2(hash(seed), hash(seed + 31.0)) - 0.5) * vec2(1.5, 0.6); ring += exp(-pow((length((vAt - at) * vec2(1.0, 1.4)) - u * 0.3) * 60.0, 2.0)) * (1.0 - u); }
  gl_FragColor = vec4(vec3(0.12, 0.17, 0.27) + vec3(0.6, 0.72, 0.95) * ring, 0.8 * smoothstep(1.0, 0.94, edge) * uLit);
}`,
  })
  cloud.add(new THREE.CircleGeometry(1.25, 60).rotateX(-Math.PI / 2), water, [0, DOWN + 0.015, 0])
  // What the rain is good for.
  cloud.add(turned([[0, 0], [0.17, 0], [0.24, 0.3], [0.27, 0.3], [0.27, 0.37], [0.21, 0.37], [0.2, 0.32], [0, 0.32]], 36), { color: 0xc4683f, roughness: 0.9, bump: fine }, [-0.35, DOWN + 0.01, 0.12])
  const shoot = new THREE.Group()
  shoot.position.set(-0.35, DOWN + 0.32, 0.12)
  cloud.group.add(shoot)
  const green = { color: 0x6fae4e, roughness: 0.6, isDoubleSided: true }
  cloud.add(tube([[0, 0, 0], [0.03, 0.2, 0], [-0.02, 0.4, 0.01], [0.02, 0.56, 0]], 0.014, 8), green, [0, 0, 0], [0, 0, 0], shoot)
  for (const [y, turn, size] of [[0.2, 0.5, 0.2], [0.3, 3.4, 0.19], [0.42, 1.2, 0.15], [0.52, 4.2, 0.12]]) cloud.add(mould(new THREE.PlaneGeometry(1, 1, 12, 4), (p) => {
    const u = p.x + 0.5
    p.set(u * size, Math.sin(u * 2.2) * size * 0.5, p.y * size * 0.55 * Math.sin(Math.PI * u ** 0.75))
  }), green, [0, y, 0], [0, turn, 0], shoot)
  let grown = 0
  cloud.update = (dt, time, lit) => {
    wool.position.x = Math.sin(time * 0.5) * 0.05
    puddle.uTime.value = time
    puddle.uLit.value = lit
    grown = Math.min(1, (grown + dt / 14) * Number(lit > 0))
    shoot.scale.setScalar(0.35 + smoothstep(0, 1, grown) * 0.75)
    falls.forEach(({ x, z, late }, i) => {
      const u = (time * 1.15 + late) % 1
      drops.setMatrixAt(i, matrix.compose(spot.set(x, -0.25 + (DOWN + 0.25) * u, z), still, puff.setScalar(lit)))
    })
    drops.instanceMatrix.needsUpdate = true
  }
  cloud.touch = () => playNoise({ frequency: 90, duration: 2.2, gain: 0.8, q: 0.6 })

  // The song

  const turntable = world.thing("turntable", { at: [2.55, FLOOR, 0.7], turn: -0.3, pool: 2.6, reach: 1.9, anchor: [0, 0.3, 0.6], heart: [0, 1, 0] })
  const walnut = { map: wood, color: 0xb98058, roughness: 0.45 }
  turntable.add(box(1.24, 0.08, 0.86, 0.02), walnut, [0, 0.78, 0])
  for (const x of [-0.52, 0.52]) for (const z of [-0.34, 0.34]) turntable.add(rod(0.032, 0.018, 0.76, 12), walnut, [x, 0.38, z], [z * 0.2, 0, -x * 0.12])
  turntable.add(box(1.04, 0.15, 0.76, 0.03), { color: 0xe9dcc0, roughness: 0.5, bump: fine }, [0, 0.9, 0])
  const groove = paint(512, 512, (c) => {
    c.fillStyle = "#121214"
    c.fillRect(0, 0, 512, 512)
    for (let r = 88; r < 250; r += 3) (c.strokeStyle = `rgba(255,255,255,${0.03 + random() * 0.08})`), c.beginPath(), c.arc(256, 256, r, 0, 7), c.stroke()
    c.fillStyle = "#d9542f"
    c.beginPath()
    c.arc(256, 256, 80, 0, 7)
    c.fill()
    c.fillStyle = "#f6e8c8"
    c.font = "600 44px 'Space Grotesk', sans-serif"
    c.textAlign = "center"
    c.fillText("42", 256, 226)
    c.fillStyle = "rgba(255,255,255,.14)"
    c.beginPath()
    c.moveTo(256, 256)
    c.arc(256, 256, 248, -0.5, -0.2)
    c.arc(256, 256, 84, -0.2, -0.5, true)
    c.fill()
  })
  const record = turntable.add(new THREE.CircleGeometry(0.33, 70).rotateX(-Math.PI / 2), { map: groove, roughness: 0.25 }, [-0.14, 1.012, 0])
  turntable.add(rod(0.34, 0.34, 0.03, 60), { color: 0x1a1a1c, roughness: 0.5 }, [-0.14, 0.993, 0])
  const arm = new THREE.Group()
  arm.position.set(0.38, 1.04, -0.24)
  turntable.group.add(arm)
  turntable.add(rod(0.05, 0.06, 0.12, 20), { color: 0xb8bcc0, metalness: 0.9, roughness: 0.25 }, [0, -0.02, 0], [0, 0, 0], arm)
  turntable.add(tube([[0, 0.05, -0.1], [0, 0.055, 0.12], [0, 0.045, 0.3], [-0.06, 0.02, 0.42]], 0.013, 8), { color: 0xd4d8dc, metalness: 0.9, roughness: 0.2 }, [0, 0, 0], [0, 0, 0], arm)
  turntable.add(box(0.045, 0.03, 0.08, 0.008), { color: 0x222222, roughness: 0.4 }, [-0.07, 0, 0.45], [0, 0.4, 0], arm)
  turntable.update = (dt, time, lit) => {
    record.rotation.y -= dt * 3.5 * lit
    // It always jumps back to the same place.
    arm.rotation.y = -0.42 - ((time * 0.4) % 1) * 0.05 * lit
    arm.rotation.x = Math.sin(time * 3.5) * 0.006
  }
  turntable.touch = () => [392, 466, 440, 349, 392, 466, 440, 349].forEach((frequency, i) => setTimeout(playTone, i * 210, { frequency, duration: 0.4, gain: 0.08, type: "triangle" }))

  // An idea

  const idea = world.thing("idea", { at: [0, 1.75, -1.7], pool: 2.4, reach: 1.6, anchor: [0, -0.62, 0.3], heart: [0, -0.1, 0] })
  const wax = idea.matter({ color: 0xfff2d0, emissive: 0xffc861, glow: 0, roughness: 0.2 })
  world.ink(idea.add(turned([[0, -0.36], [0.1, -0.345], [0.19, -0.27], [0.215, -0.17], [0.19, -0.06], [0.12, 0.05], [0.085, 0.13], [0.085, 0.16], [0, 0.16]], 44), wax), idea.id)
  idea.add(turned([[0, 0.15], [0.09, 0.15], [0.096, 0.18], [0.086, 0.2], [0.096, 0.23], [0.086, 0.25], [0.096, 0.28], [0.05, 0.33], [0, 0.33]], 30), { color: 0xb8a27a, metalness: 0.9, roughness: 0.35 })
  idea.add(tube([[0, 0.3, 0], [0.04, 1, 0], [-0.03, 1.8, 0.1], [0, 2.7, 0.1]], 0.014, 8), { color: 0x2a2320, roughness: 0.8 })
  spark.position.set(0, 1.6, -1.3)
  let glow = 0
  idea.update = (dt, time, lit) => {
    const isOn = Math.sin(time * 0.53) + Math.sin(time * 0.83 + 2) > 0.1
    glow += (Number(isOn) - glow) * (1 - Math.exp(-dt * (isOn ? 22 : 3)))
    wax.emissiveIntensity = lit * (0.06 + glow * 3.2)
    spark.intensity = lit * glow * 9
    idea.group.rotation.z = Math.sin(time * 0.8) * 0.03
  }

  // Tonight's film

  const projector = world.thing("projector", { at: [-2.95, FLOOR, 0.75], pool: 3.4, reach: 4.4, anchor: [0.1, 1, 0.7], heart: [0, 1.5, 0] })
  const machine = new THREE.Group()
  machine.position.y = 1.32
  // The screen hangs under the voice.
  const toScreen = isTall ? new THREE.Vector3(0.1, 0.55, -2.5) : new THREE.Vector3(-1.45, 0.78, -3.3)
  machine.rotation.y = Math.atan2(-toScreen.x, -toScreen.z)
  projector.group.add(machine)
  const black = { color: 0x2f3a40, roughness: 0.5, metalness: 0.4, bump: fine }
  for (let i = 0; i < 3; i++) projector.add(rod(0.022, 0.028, 1.34, 10), { map: wood, roughness: 0.6 }, [Math.sin(i * 2.1) * 0.24, 0.62, Math.cos(i * 2.1) * 0.24], [Math.cos(i * 2.1) * -0.36, 0, Math.sin(i * 2.1) * 0.36])
  projector.add(box(0.36, 0.44, 0.66, 0.05), black, [0, 0.16, 0], [0, 0, 0], machine)
  projector.add(rod(0.09, 0.11, 0.26, 26), { color: 0xc79a55, metalness: 0.9, roughness: 0.3 }, [0, 0.2, -0.44], [Math.PI / 2, 0, 0], machine)
  const reel = mergeGeometries([new THREE.TorusGeometry(0.27, 0.022, 8, 44), new THREE.TorusGeometry(0.09, 0.02, 8, 24), ...[0, 1, 2, 3, 4].map((i) => new THREE.CylinderGeometry(0.02, 0.02, 0.2, 8).translate(0, 0.17, 0).rotateZ((i / 5) * Math.PI * 2))]).rotateY(Math.PI / 2)
  const reels = [[0.6, 0.34], [0.66, -0.26]].map(([y, z]) => projector.add(reel, { color: 0xc9ced2, metalness: 0.85, roughness: 0.3 }, [0.02, y, z], [0, 0, 0], machine))
  const dreams = paintDreams()
  dreams.repeat.set(0.25, 1)
  const film = projector.matter({ color: 0, emissive: 0xffffff, emissiveMap: dreams, glow: 1.1 })
  const hung = new THREE.Group()
  hung.position.set(toScreen.x, 1.32 + toScreen.y, toScreen.z)
  hung.rotation.y = 0.3
  projector.group.add(hung)
  world.ink(projector.add(mould(new THREE.PlaneGeometry(1.9, 1.32, 24, 10), (p) => (p.z = Math.sin(p.x * 5) * 0.02)), film, [0, 0, 0], [0, 0, 0], hung), projector.id)
  projector.add(rod(0.035, 0.035, 2.06, 14), { map: wood, roughness: 0.6 }, [0, 0.69, 0], [0, 0, Math.PI / 2], hung)
  projector.add(rod(0.022, 0.022, 1.96, 14), { map: wood, roughness: 0.6 }, [0, -0.67, 0], [0, 0, Math.PI / 2], hung)
  // The beam: a pyramid from the lens to the four corners of the screen.
  const ray = { uLit: { value: 0 }, uTime: { value: 0 } }
  const lensAt = new THREE.Vector3(0, 0.2, -0.58).applyEuler(machine.rotation).add(machine.position)
  const corners = [[-0.95, -0.66], [0.95, -0.66], [0.95, 0.66], [-0.95, 0.66]].map(([x, y]) => new THREE.Vector3(x, y, 0.03).applyEuler(hung.rotation).add(hung.position))
  const beam = new THREE.BufferGeometry().setFromPoints(corners.flatMap((corner, i) => [lensAt, corner, corners[(i + 1) % 4]]))
  beam.setAttribute("far", new THREE.Float32BufferAttribute(corners.flatMap(() => [0, 1, 1]), 1))
  const smoke = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: ray,
    vertexShader: "attribute float far; varying float vFar; varying vec3 vAt; void main() { vFar = far; vAt = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: "varying float vFar; varying vec3 vAt; uniform float uLit, uTime; void main() { float drift = 0.7 + 0.3 * sin(vAt.x * 5.0 + uTime * 0.5 + sin(vAt.y * 7.0 - uTime * 0.7) * 1.5); gl_FragColor = vec4(vec3(0.75, 0.84, 1.0) * uLit * drift * (0.05 + 0.16 * pow(1.0 - vFar, 1.6)), 1.0); }",
  })
  projector.add(beam, smoke).renderOrder = 2
  projector.update = (dt, time, lit) => {
    for (const each of reels) each.rotation.x -= dt * 2.6 * lit
    dreams.offset.set(Math.floor(time / 2.6) % 4 * 0.25, Math.sin(time * 37) * 0.003)
    const flicker = 0.86 + Math.sin(time * 47) * 0.05 + Math.sin(time * 23) * 0.05
    film.emissiveIntensity = lit * flicker * 1.05
    ray.uLit.value = lit * flicker
    ray.uTime.value = time
  }
  projector.touch = () => Array.from({ length: 12 }, (_, i) => setTimeout(playNoise, i * 60, { frequency: 2400, duration: 0.03, gain: 0.35 }))

  if (isTall) for (const [key, { at, size }] of Object.entries(TALL)) {
    const { group } = world.things.get(key)!
    group.position.set(...at)
    group.scale.setScalar(size)
  }

  let awake = 0
  world.update = (dt) => {
    let sum = 0
    for (const { lit } of world.things.values()) sum += lit
    awake += (sum / world.things.size - awake) * (1 - Math.exp(-dt * 1.2))
    world.common.uEverywhere.value = 0.05 + awake * 0.75
  }
  return world
}

export const place: PlaceModule = { names, line: t("Vous êtes derrière les yeux.\nMais qui est « vous » ?", "You are behind the eyes.\nBut who is “you”?"), build }
