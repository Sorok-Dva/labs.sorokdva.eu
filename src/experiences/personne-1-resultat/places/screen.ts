import * as THREE from "three"
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js"
import { t } from "../../../shared/i18n.ts"
import { createRandom } from "../../../shared/random.ts"
import { playNoise, playTone } from "../../../shared/sound.ts"
import { ball, box, grain, type Matter, mould, paint, placeAt, rod, slab, type Thing, tube, turned, type Vec, World } from "../kit.ts"
import { type Context, type Name, name, type PlaceModule } from "../places.ts"

const MEMORY = { isMemory: true }
const names: readonly Name[] = [
  name("terminal", t("terminal,console,prompt,zsh,fenêtre", "terminal,console,prompt,zsh,window"), t("Un seul processus tourne encore. Son nom est « chercher ». Son processus parent aussi.", "Only one process is still running. Its name is “search”. So is its parent’s."), MEMORY),
  name("code", t("code,programme,fonction,lignes", "code,program,function,lines"), t("Dans la fonction qui dessine la pièce, une ligne demande de dessiner la même pièce en plus petit.", "In the function that draws the room, one line asks to draw the same room, smaller."), MEMORY),
  name("forum", t("bulles,forum,messages,discussion,site du zéro,OpenClassrooms", "bubbles,forum,messages,chat,site du zéro,OpenClassrooms"), t("Un ado demande comment faire apparaître du texte sur une page. Des années plus tard, il a réussi à le faire disparaître.", "A teenager asks how to make text appear on a page. Years later, he managed to make it disappear."), MEMORY),
  name("project42", t("chaises,cercle,Project 42,projet 42,loup-garou,jeu", "chairs,circle,Project 42,werewolf,game"), t("La partie attend un dernier joueur. Le bouton « Rejoindre » est déjà enfoncé de l’autre côté de l’écran.", "The game is waiting for one last player. The “Join” button is already pressed, on the other side of the screen."), MEMORY),
  name("ship", t("fusée,vaisseau,navette,décollage", "rocket,spaceship,shuttle,lift-off"), t("Il est prêt depuis des années. Les sièges portent des noms de métiers écrits au feutre. La case « date de lancement » est vide.", "It has been ready for years. The seats have job names written on them in felt-tip. The “launch date” box is empty."), MEMORY),
  name("pixel", t("pixel,pixel mort,carré", "pixel,dead pixel,square"), t("Un carré manque dans le ciel. De tout près, c’est un volet fermé. Quelqu’un est encore debout derrière.", "A square is missing from the sky. From very close, it is a closed shutter. Somebody is still up behind it."), MEMORY),
  name("bug", t("bug,insecte,scarabée,cafard", "bug,insect,beetle,cockroach"), t("Il ne se montre jamais quand on ouvre la console.", "It never shows up when the console is open.")),
  name("server", t("serveur,tour,Node.js,node,baie", "server,tower,Node.js,node,rack"), t("Un événement traverse le mur. Au même instant, une ampoule s’allume dans le salon d’un jeu.", "An event goes through the wall. At the same moment, a bulb lights up in a game’s lobby."), MEMORY),
  name("cable", t("câble,fibre,internet,fil,connexion", "cable,fibre,internet,wire,connection"), t("Deux minuscules marques de crocs. La connexion s’arrête ici. La lumière, elle, continue sur le tapis.", "Two tiny tooth marks. The connection stops here. The light carries on, across the rug."), MEMORY),
  name("painter", t("peintre,simulation,pinceau,tube", "painter,simulation,brush,tube"), t("Le fond apparaît avec un tout petit retard. Dans un coin, un peintre remet le bouchon sur son tube.", "The background appears with a very slight delay. In a corner, a painter puts the cap back on the tube."), MEMORY),
]

const UP = new THREE.Vector3(0, 1, 0)
const HALF = Math.tan(THREE.MathUtils.degToRad(20))
const [WIDE, TALL] = [1.6, 0.46]

interface Spot {
  /** From -1 to 1, from one edge of the window to the other. */
  x: number
  /** Where it stands: the ground is looked for at this height of the window. */
  y: number
  size: number
  /** For what does not stand on the ground. */
  depth?: number
}
const LAYOUT: Record<string, { wide: Spot; tall: Spot }> = {
  ship: { wide: { x: -0.8, y: -0.31, size: 0.82 }, tall: { x: -0.62, y: -0.17, size: 0.45 } },
  server: { wide: { x: 0.845, y: -0.34, size: 0.9 }, tall: { x: 0.82, y: -0.16, size: 0.5 } },
  code: { wide: { x: -0.44, y: -0.26, size: 1 }, tall: { x: -0.49, y: -0.49, size: 0.52 } },
  terminal: { wide: { x: 0.46, y: -0.25, size: 1 }, tall: { x: 0.5, y: -0.51, size: 0.5 } },
  project42: { wide: { x: 0, y: -0.41, size: 1 }, tall: { x: 0.12, y: -0.18, size: 0.64 } },
  cable: { wide: { x: -0.5, y: -0.55, size: 1 }, tall: { x: -0.23, y: -0.67, size: 0.5 } },
  bug: { wide: { x: 0.45, y: -0.54, size: 1 }, tall: { x: 0.66, y: -0.68, size: 0.6 } },
  forum: { wide: { x: -0.45, y: 0.44, size: 0.95, depth: 27 }, tall: { x: -0.52, y: 0.29, size: 0.46, depth: 27 } },
  pixel: { wide: { x: -0.115, y: 0.47, size: 0.95, depth: 34 }, tall: { x: 0.1, y: 0.33, size: 0.44, depth: 34 } },
}

const NOISE = `
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { float sum = 0.0, size = 0.5; for (int i = 0; i < 5; i++) { sum += noise(p) * size; p = mat2(0.8, 0.6, -0.6, 0.8) * p * 2.04 + 7.1; size *= 0.5; } return sum; }
`
const FLAT = "varying vec2 vAt; void main() { vAt = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }"

/** Letters of the search field, five by seven. */
const LETTERS: Record<string, string> = {
  C: "01110100011000010000100001000101110",
  S: "01111100001000001110000010000111110",
  a: "00000000000111000001011111000101111",
  c: "00000000000111010000100001000001110",
  d: "00001000010111110001100011000101111",
  e: "00000000000111010001111111000001110",
  h: "10000100001011011001100011000110001",
  i: "00100000000110000100001000010001110",
  k: "10000100001001010100110001010010010",
  l: "01100001000010000100001000010001110",
  n: "00000000001011011001100011000110001",
  o: "00000000000111010001100011000101110",
  r: "00000000001011011001100001000010000",
  s: "00000000000111110000011100000111110",
  t: "01000010001110001000010000100100110",
}

/** Flat in front, then a ridge for the sign to stand on. */
const rise = (z: number): number => 2.2 * THREE.MathUtils.smoothstep(-z, 7.5, 15)

const merge = (parts: THREE.BufferGeometry[]): THREE.BufferGeometry => mergeGeometries(parts.map((part) => (part.index ? part.toNonIndexed() : part)))
const plank = (width: number, height: number, depth: number, at: Vec, turn: Vec = [0, 0, 0]): THREE.BufferGeometry => new THREE.BoxGeometry(width, height, depth).applyMatrix4(placeAt(at, turn))
const bar = (from: Vec, to: Vec, radius: number, sides = 6): THREE.BufferGeometry => {
  const [a, b] = [new THREE.Vector3(...from), new THREE.Vector3(...to)]
  const turn = new THREE.Quaternion().setFromUnitVectors(UP, b.clone().sub(a).normalize())
  return new THREE.CylinderGeometry(radius, radius, a.distanceTo(b), sides).applyMatrix4(new THREE.Matrix4().compose(a.add(b).multiplyScalar(0.5), turn, new THREE.Vector3(1, 1, 1)))
}

/** A wire whose points know how far they are from its start. */
function createWire(points: Vec[], radius: number, sides: number, steps: number): { geometry: THREE.BufferGeometry; length: number } {
  const curve = new THREE.CatmullRomCurve3(points.map((point) => new THREE.Vector3(...point)))
  const geometry = new THREE.TubeGeometry(curve, steps, radius, sides)
  const length = curve.getLength()
  const ways = Float32Array.from({ length: geometry.attributes.position.count }, (_, i) => (Math.floor(i / (sides + 1)) / steps) * length)
  geometry.setAttribute("aWay", new THREE.BufferAttribute(ways, 1))
  return { geometry, length }
}

function createBubble(width: number, height: number, side: number): THREE.BufferGeometry {
  const [x, y, r] = [width / 2, height / 2, 0.24]
  const shape = new THREE.Shape()
  shape.moveTo(-x + r, -y)
  if (side < 0) shape.lineTo(-x + 0.5, -y).lineTo(-x + 0.2, -y - 0.55).lineTo(-x + 1.05, -y)
  else shape.lineTo(x - 1.05, -y).lineTo(x - 0.2, -y - 0.55).lineTo(x - 0.5, -y)
  shape.lineTo(x - r, -y).quadraticCurveTo(x, -y, x, -y + r)
  shape.lineTo(x, y - r).quadraticCurveTo(x, y, x - r, y)
  shape.lineTo(-x + r, y).quadraticCurveTo(-x, y, -x, y - r)
  shape.lineTo(-x, -y + r).quadraticCurveTo(-x, -y, -x + r, -y)
  return new THREE.ExtrudeGeometry(shape, { depth: 0.16, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 3, curveSegments: 10 })
}

/** Behind the glass of the screen: what holds a page up, and what a developer left there. */
function build({ typed }: Context): World {
  const world = new World()
  Object.assign(world.view, { fov: 40, sway: 1, wide: WIDE, tall: TALL, near: 0.1, far: 140 })
  world.view.entry = { position: new THREE.Vector3(0, 4.2, 23), target: new THREE.Vector3(0, 3.6, 0) }
  world.bloom = 0.4
  world.scene.add(new THREE.HemisphereLight(0xb4c4ff, 0x2a2030, 0.75))
  const sun = new THREE.DirectionalLight(0xffe2bd, 2.5)
  sun.position.set(-9, 15, 13)
  sun.castShadow = true
  Object.assign(sun.shadow.camera, { left: -17, right: 17, top: 14, bottom: -12, near: 1, far: 50 })
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.bias = -0.0008
  sun.shadow.normalBias = 0.03
  world.scene.add(sun)
  const rim = new THREE.DirectionalLight(0x58b8ff, 1.5)
  rim.position.set(8, 7, -14)
  world.scene.add(rim)
  const cloth = grain(51, 60, 4, true)
  const time0 = { value: 0 }
  const day0 = { value: 0 }

  const invisible = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide })
  const glowing = (uniforms: Record<string, THREE.IUniform>, fragmentShader: string, vertexShader = FLAT): THREE.ShaderMaterial =>
    new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { uTime: time0, ...uniforms }, vertexShader, fragmentShader })
  /** Shines by itself, whatever the light around. */
  const shining = (thing: Thing, color: THREE.ColorRepresentation, power = 1): THREE.MeshBasicMaterial => world.dress(new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power) }), thing.reveal)
  /** Lets light run along a wire. */
  const conduct = (thing: Thing, look: Matter, color: string, tail = 3): { material: THREE.MeshStandardMaterial; head: { value: number } } => {
    const material = thing.matter({ ...look, emissive: 0xffffff })
    const dressed = material.onBeforeCompile
    const head = { value: -1 }
    material.onBeforeCompile = (shader, renderer) => {
      dressed(shader, renderer)
      shader.uniforms.uHead = head
      shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nattribute float aWay; varying float vWay;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvWay = aWay;")
      shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vWay; uniform float uHead;").replace("#include <emissivemap_fragment>", `float tail = uHead - vWay; totalEmissiveRadiance = vec3(${color}) * smoothstep(0.0, 0.1, tail) * exp(-tail * ${tail.toFixed(1)}) * 3.0;`)
    }
    material.customProgramCacheKey = () => `wire ${color} ${tail}`
    return { material, head }
  }
  const crowd = (geometry: THREE.BufferGeometry, look: Matter, places: THREE.Matrix4[], parent: THREE.Object3D = world.scene): THREE.InstancedMesh => {
    const mesh = new THREE.InstancedMesh(geometry, world.matter(look), places.length)
    places.forEach((matrix, i) => mesh.setMatrixAt(i, matrix))
    mesh.receiveShadow = true
    parent.add(mesh)
    if (!look.isInkless) world.ink(mesh, 1)
    return mesh
  }

  // The ground is a circuit

  const traces = (draw: (points: [number, number][], phase: number) => void): void => {
    const random = createRandom(42)
    for (let i = 0; i < 74; i++) {
      let [x, y] = [Math.floor(2 + random() * 60) * 16, Math.floor(2 + random() * 60) * 16]
      let way = Math.floor(random() * 8)
      const points: [number, number][] = [[x, y]]
      for (let step = 0; step < 3 + random() * 6; step++) {
        const far = (1 + Math.floor(random() * 7)) * 16
        const [nextX, nextY] = [x + Math.round(Math.cos((way * Math.PI) / 4)) * far, y + Math.round(Math.sin((way * Math.PI) / 4)) * far]
        if (nextX < 16 || nextY < 16 || nextX > 1008 || nextY > 1008) break
        points.push([(x = nextX), (y = nextY)])
        way += random() < 0.5 ? 1 : -1
      }
      if (points.length > 1) draw(points, random())
    }
  }
  const boardMap = paint(1024, 1024, (c) => {
    c.fillStyle = "#0f2a2c"
    c.fillRect(0, 0, 1024, 1024)
    const random = createRandom(4)
    for (let i = 0; i < 2600; i++) (c.fillStyle = `rgba(${random() < 0.5 ? "90,170,150" : "0,8,12"},${random() * 0.09})`), c.fillRect(random() * 1024, random() * 1024, random() * 34, 2)
    c.lineCap = c.lineJoin = "round"
    traces((points) => {
      for (const [color, width] of [["#0a1b1e", 12], ["#2f7f73", 6]] as const) {
        c.strokeStyle = color
        c.lineWidth = width
        c.beginPath()
        for (const [x, y] of points) c.lineTo(x, y)
        c.stroke()
      }
      for (const [x, y] of [points[0], points.at(-1)!]) {
        c.fillStyle = "#d3a24a"
        c.beginPath()
        c.arc(x, y, 9, 0, 7)
        c.fill()
        c.fillStyle = "#071214"
        c.beginPath()
        c.arc(x, y, 4, 0, 7)
        c.fill()
      }
    })
  })
  // How far along its trace (red), whether there is one (green), and when its light leaves (blue).
  const signalMap = paint(1024, 1024, (c) => {
    c.fillStyle = "#000"
    c.fillRect(0, 0, 1024, 1024)
    c.lineCap = "butt"
    c.lineWidth = 4
    traces((points, phase) => {
      const lengths = points.map(([x, y], i) => (i ? Math.hypot(x - points[i - 1][0], y - points[i - 1][1]) : 0))
      const whole = lengths.reduce((sum, length) => sum + length, 0)
      let done = 0
      for (let i = 1; i < points.length; i++) {
        const fade = c.createLinearGradient(...points[i - 1], ...points[i])
        fade.addColorStop(0, `rgb(${(done / whole) * 255},255,${phase * 255})`)
        done += lengths[i]
        fade.addColorStop(1, `rgb(${(done / whole) * 255},255,${phase * 255})`)
        c.strokeStyle = fade
        c.beginPath()
        c.moveTo(...points[i - 1])
        c.lineTo(...points[i])
        c.stroke()
      }
    })
  }, false)
  const board = world.matter({ color: 0xffffff, map: boardMap, roughness: 0.68, metalness: 0.1, emissive: 0xffffff, emissiveMap: signalMap })
  const dressedBoard = board.onBeforeCompile
  board.onBeforeCompile = (shader, renderer) => {
    dressedBoard(shader, renderer)
    shader.uniforms.uTime = time0
    shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nuniform float uTime;").replace("#include <emissivemap_fragment>", "vec4 signal = texture2D(emissiveMap, vEmissiveMapUv); float along = fract(uTime * 0.16 + signal.b) * 1.7 - 0.2 - signal.r; totalEmissiveRadiance = vec3(0.12, 0.8, 1.0) * smoothstep(0.4, 1.0, signal.g) * (0.12 + 2.4 * smoothstep(0.0, 0.02, along) * exp(-along * 9.0));")
  }
  board.customProgramCacheKey = () => "circuit"
  const ground = new THREE.PlaneGeometry(96, 60, 24, 60).rotateX(-Math.PI / 2)
  mould(ground, (p) => (p.y = rise(p.z - 5)))
  const { uv } = ground.attributes
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 8, uv.getY(i) * 5)
  world.set(ground, board, [0, 0, -5])

  // Lines of code, ploughed
  const sower = createRandom(23)
  const [furrows, hues]: [THREE.Matrix4[], number[]] = [[], []]
  const syntax = [0xff7a90, 0xffc65c, 0x7fd8ff, 0xa7e07a, 0xc79bff, 0xd8dee8]
  let indent = 0
  for (let z = -7.6; z > -14; z -= 0.62) for (const start of [-19, -9.5, 0, 9.5]) {
    indent = Math.max(0, Math.min(4, indent + Math.round((sower() - 0.5) * 2.6)))
    let x = start - 4.4 + indent * 0.7
    for (let i = 0; i < 1 + sower() * 4 && x < start + 4; i++) {
      const long = 0.4 + sower() ** 1.6 * 2.6
      furrows.push(placeAt([x + long / 2, rise(z) + 0.05, z], [0, 0, Math.PI / 2], [1, long, 1]))
      hues.push(syntax[Math.floor(sower() * syntax.length)])
      x += long + 0.3
    }
  }
  const field = crowd(rod(0.15, 0.15, 1, 10), { color: 0xffffff, roughness: 0.5, isInkless: true }, furrows)
  const tone = new THREE.Color()
  hues.forEach((hue, i) => field.setColorAt(i, tone.set(hue)))

  // What the visitors see from the front: the words of the search field
  const sign = new THREE.Group()
  sign.position.set(0, rise(-15.5), -15.5)
  world.scene.add(sign)
  const CELL = 0.2
  const [cells, struts, bags, posts]: THREE.Matrix4[][] = [[], [], [], []]
  const words = t("Chercher dans le noir", "Search in the dark")
  const middle = (words.length * 6 - 1) / 2
  ;[...words].forEach((letter, k) => {
    if (letter === " ") return
    for (let i = 0; i < 35; i++) if (LETTERS[letter][i] === "1") cells.push(placeAt([(middle - k * 6 - (i % 5) - 0.5) * CELL, (7 - Math.floor(i / 5)) * CELL + 0.25, 0]))
    const x = (middle - k * 6 - 2.5) * CELL
    struts.push(new THREE.Matrix4().compose(new THREE.Vector3(x, 0.52, 0.72), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -0.78), new THREE.Vector3(1, 1.75, 1)))
    posts.push(placeAt([x, 0.5, 0.17]))
    bags.push(placeAt([x + 0.05, 0.02, 1.32], [0, k * 1.3, 0], [1, 0.55, 0.75]))
  })
  crowd(new THREE.BoxGeometry(CELL, CELL, 0.24), { color: 0xc79a62, roughness: 0.9, bump: cloth }, cells, sign)
  crowd(new THREE.BoxGeometry(0.07, 1, 0.05), { color: 0x9b7140, roughness: 0.9 }, struts, sign)
  crowd(new THREE.BoxGeometry(0.09, 1.7, 0.05), { color: 0x9b7140, roughness: 0.9, isInkless: true }, posts, sign)
  crowd(ball(0.22, 10), { color: 0x8c8265, roughness: 1, isInkless: true }, bags, sign)
  const footlights = new THREE.Mesh(new THREE.PlaneGeometry(30, 7), glowing({ uDay: day0 }, "varying vec2 vAt; uniform float uDay, uTime; void main() { vec2 p = vAt + vec2(0.0, 1.4); float d = length(vec2(max(0.0, abs(p.x) - 11.5) * 0.7, p.y)); gl_FragColor = vec4(mix(vec3(1.0, 0.86, 0.6), vec3(0.35, 0.6, 1.0), smoothstep(0.3, 2.6, d)) * exp(-d * 1.25) * (0.24 + uDay * 0.3) * smoothstep(4.6, 2.5, abs(p.y)) * smoothstep(15.0, 12.0, abs(p.x)), 1.0); }"))
  footlights.position.set(0, 2.2, -0.5)
  sign.add(footlights)

  // The sky is a painting, up to where the painter got

  const canvas = { uTime: time0, uDay: day0, uEdge: { value: -60 }, uWet: { value: 0 } }
  const backdrop = new THREE.Mesh(
    new THREE.PlaneGeometry(76, 30),
    new THREE.ShaderMaterial({
      uniforms: canvas,
      vertexShader: "varying vec2 vAt; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vAt = w.xy; gl_Position = projectionMatrix * viewMatrix * w; }",
      fragmentShader: `varying vec2 vAt; uniform float uTime, uDay, uEdge, uWet; ${NOISE}
vec3 landscape(vec2 p) {
  float h = (p.y - 3.0) / 10.0;
  vec3 color = mix(vec3(1.0, 0.42, 0.14), vec3(0.5, 0.13, 0.34), smoothstep(0.0, 0.42, h)); color = mix(color, vec3(0.03, 0.05, 0.2), smoothstep(0.25, 0.8, h));
  float far = distance(p, vec2(3.7, 4.6)); color += vec3(0.9, 0.45, 0.14) * exp(-far * 0.4) * 0.8; color = mix(color, vec3(1.0, 0.9, 0.66), smoothstep(1.5, 1.3, far));
  float cloud = smoothstep(0.46, 0.7, fbm(vec2(p.x * 0.13, p.y * 0.42) + 13.0)); color = mix(color, mix(vec3(1.0, 0.5, 0.26), vec3(0.15, 0.1, 0.34), smoothstep(0.1, 0.65, h)), cloud * 0.8);
  color = mix(color, vec3(0.24, 0.1, 0.3), smoothstep(0.1, -0.1, p.y - 3.4 - fbm(vec2(p.x * 0.16, 1.0)) * 4.0));
  return mix(color, vec3(0.06, 0.06, 0.18), smoothstep(0.1, -0.1, p.y - 2.0 - fbm(vec2(p.x * 0.24, 7.0)) * 3.6));
}
vec4 strokes(vec2 p, float angle, vec2 size, float seed) {
  float c = cos(angle), s = sin(angle); mat2 turn = mat2(c, s, -s, c); vec2 q = turn * p / size; float row = floor(q.y); q.x += hash(vec2(row, seed)) * 7.0;
  vec2 cell = vec2(floor(q.x), row), inside = fract(q); float shift = hash(cell + seed);
  vec2 centre = (cell + 0.5); centre.x -= hash(vec2(row, seed)) * 7.0; centre = (centre * size) * turn;
  float bristle = noise(vec2(q.x * 2.0 + shift * 9.0, inside.y * 13.0 + shift * 40.0));
  float edge = uEdge + (hash(cell + seed + 3.0) - 0.5) * 3.4 + sin(centre.y * 0.7) * 0.9;
  float isDone = step(centre.x, edge) * smoothstep(1.02, 0.86, inside.x + bristle * 0.16 * step(edge - 4.0, centre.x));
  vec3 color = landscape(centre + (shift - 0.5) * 0.5) * (0.82 + shift * 0.3) * (0.8 + bristle * 0.35);
  return vec4(color + vec3(1.0, 0.9, 0.75) * smoothstep(2.5, 0.0, edge - centre.x) * bristle * 0.16 * uWet, isDone * step(0.12, bristle + 0.35));
}
void main() {
  vec2 near = abs(fract(vAt) - 0.5), wide = abs(fract(vAt / 5.0) - 0.5); vec2 thin = fwidth(vAt);
  float lines = max(smoothstep(0.5 - thin.x * 1.3, 0.5, near.x), smoothstep(0.5 - thin.y * 1.3, 0.5, near.y)); float bold = max(smoothstep(0.5 - thin.x * 0.45, 0.5, wide.x), smoothstep(0.5 - thin.y * 0.45, 0.5, wide.y));
  float hush = smoothstep(17.0, 6.0, vAt.y);
  vec3 grid = vec3(0.007, 0.014, 0.03) + vec3(0.1, 0.42, 0.62) * (lines * 0.22 + bold * 0.5) * (0.16 + uDay * 0.95) * (0.35 + 0.65 * hush);
  float scan = exp(-abs(vAt.x - 40.0 + mod(uTime * 5.0, 80.0)) * 0.9); grid += vec3(0.1, 0.5, 0.7) * lines * scan * 0.4;
  vec4 broad = strokes(vAt, 0.12 + sin(vAt.y * 0.2) * 0.1, vec2(3.4, 0.74), 1.0), fine = strokes(vAt + 0.37, -0.1, vec2(2.0, 0.42), 9.0);
  vec3 color = mix(grid, broad.rgb * (0.4 + uDay * 0.5), broad.a); color = mix(color, fine.rgb * (0.4 + uDay * 0.5), fine.a * 0.75 * broad.a + fine.a * (1.0 - broad.a) * 0.9);
  gl_FragColor = vec4(color, 1.0);
}`,
    }),
  )
  backdrop.position.set(0, 14, -24)
  world.scene.add(backdrop)

  // Terminal

  const terminal = world.thing("terminal", { pool: 4, reach: 3.2, anchor: [0, -0.15, 0.6], heart: [-0.8, 1.9, 0.2] })
  const windowed = new THREE.Group()
  windowed.position.y = 0.42
  windowed.rotation.set(-0.07, -0.16, 0, "YXZ")
  terminal.group.add(windowed)
  const outline = (width: number, height: number, r: number): [number, number][] => [[1, 1], [-1, 1], [-1, -1], [1, -1]].flatMap(([sx, sy], k) => Array.from({ length: 7 }, (_, i): [number, number] => {
    const angle = (k + i / 6) * (Math.PI / 2)
    return [sx * (width / 2 - r) + Math.cos(angle) * r, sy * (height / 2 - r) + Math.sin(angle) * r]
  }))
  terminal.add(slab(outline(4.3, 3, 0.2), 0.16, 0.03), { color: 0x2b303b, roughness: 0.45, metalness: 0.3 }, [0, 1.5, 0], [0, 0, 0], windowed)
  terminal.add(slab(outline(4.06, 2.36, 0.08), 0.03, 0.01), { color: 0x0a0d13, roughness: 0.25, isInkless: true }, [0, 1.24, 0.19], [0, 0, 0], windowed)
  for (const [i, color] of [0xff5f56, 0xffbd2e, 0x39c94a].entries()) terminal.add(turned([[0, 0], [0.105, 0], [0.105, 0.05], [0.08, 0.08], [0, 0.085]], 24), { color, roughness: 0.35, emissive: color, glow: 0.25 }, [-1.82 + i * 0.32, 2.71, 0.18], [Math.PI / 2, 0, 0], windowed)
  const display = document.createElement("canvas")
  Object.assign(display, { width: 1016, height: 590 })
  const consoleTexture = new THREE.CanvasTexture(display)
  consoleTexture.colorSpace = THREE.SRGBColorSpace
  consoleTexture.anisotropy = 8
  const printTo = (query: string): void => {
    const c = display.getContext("2d")!
    c.fillStyle = "#070a10"
    c.fillRect(0, 0, 1016, 590)
    c.font = "500 50px ui-monospace, Menlo, Consolas, monospace"
    const process = t("chercher", "search")
    const lines: [string, string][] = [["$ ps", "#8df0a8"], ["  PID  PPID  CMD", "#7f8ca3"], [`   42    42  ${process}${query ? ` ${query.slice(0, 11)}` : ""}`, "#f4f1e6"]]
    lines.forEach(([text, color], i) => ((c.fillStyle = color), c.fillText(text, 36, 84 + i * 78)))
    consoleTexture.needsUpdate = true
  }
  printTo("")
  terminal.add(new THREE.PlaneGeometry(4.02, 2.33), { color: 0, emissive: 0xffffff, emissiveMap: consoleTexture, glow: 0.95, isInkless: true }, [0, 1.24, 0.236], [0, 0, 0], windowed)
  const prompt = terminal.matter({ color: 0x5fe38a, emissive: 0x3fe07a, glow: 0.9, roughness: 0.4 })
  for (const side of [-1, 1]) terminal.add(box(0.56, 0.13, 0.14, 0.04), prompt, [-1.5, 0.62 + side * 0.16, 0.3], [0, 0, side * -0.62], windowed)
  const cursor = terminal.matter({ color: 0x5fe38a, emissive: 0x3fe07a, glow: 0.9, roughness: 0.4 })
  terminal.add(box(0.56, 0.12, 0.14, 0.03), cursor, [-0.75, 0.38, 0.3], [0, 0, 0], windowed)
  const pine = { color: 0xb98a52, roughness: 0.8, bump: cloth }
  for (const x of [-1.5, 1.5]) terminal.add(merge([plank(0.13, 0.9, 0.1, [x, 0.4, 0]), plank(0.14, 0.12, 1.7, [x, 0.06, 0]), bar([x, 2.2, -0.4], [x, 0.1, -1], 0.05)]), pine)
  let [shown, consoleTime] = ["", 0]
  terminal.update = (dt, time, lit) => {
    consoleTime = Math.max(0, consoleTime - dt)
    cursor.emissiveIntensity = lit * (time % 1.06 < 0.53 ? 1.5 : 0.05)
    const query = typed().toLowerCase()
    if (lit && query !== shown) printTo((shown = query))
  }
  terminal.touch = () => ((consoleTime = 7), [0, 1, 2, 3, 4].forEach((i) => setTimeout(playNoise, i * 90 + (i % 2) * 40, { frequency: 2400 + i * 160, duration: 0.03, gain: 0.3, q: 4 })))

  // Code: a room, in which a line draws the same room

  const code = world.thing("code", { pool: 4, reach: 3.8, anchor: [0, -0.12, 0.6], heart: [0, 1.6, 0.3] })
  const brace = tube([[0.55, 1.62, 0], [0.18, 1.56, 0], [0.02, 1.25, 0], [0.02, 0.62, 0], [-0.08, 0.18, 0], [-0.42, 0, 0], [-0.08, -0.18, 0], [0.02, -0.62, 0], [0.02, -1.25, 0], [0.18, -1.56, 0], [0.55, -1.62, 0]], 0.125, 12, 60)
  const levels = [0, 1, 2, 3].map((level) => {
    const nest = new THREE.Group()
    const metal = code.matter({ color: [0xffb347, 0x6fd0ff, 0xff7f96, 0xb79bff][level], emissive: [0xff8a1f, 0x2f9fff, 0xff4f70, 0x8a5cff][level], glow: 0.4, roughness: 0.35 })
    for (const side of [-1, 1]) {
      code.add(brace, metal, [side * -2.15, 1.72, 0], [0, side > 0 ? 0 : Math.PI, 0], nest)
      for (const y of [-1.62, 1.62]) code.add(ball(0.125, 12), metal, [side * -1.6, 1.72 + y, 0], [0, 0, 0], nest)
    }
    const wall = { color: level % 2 ? 0x3c6474 : 0x35594d, roughness: 0.9, bump: cloth, emissive: 0xffb060, glow: 0.05 }
    code.add(plank(3, 2, 0.08, [0, 0, 0]), wall, [0, 1.86, -0.62], [0, 0, 0], nest)
    for (const side of [-1, 1]) code.add(plank(0.08, 2, 1.2, [0, 0, 0]), wall, [side * 1.5, 1.86, -0.06], [0, 0, 0], nest)
    code.add(plank(3.08, 0.08, 1.24, [0, 0, 0]), { color: 0x8e6038, roughness: 0.7, bump: cloth }, [0, 0.84, -0.06], [0, 0, 0], nest)
    code.add(plank(3.08, 0.08, 1.24, [0, 0, 0]), { color: 0xd8cdb8, roughness: 0.9 }, [0, 2.9, -0.06], [0, 0, 0], nest)
    if (level < 3) {
      code.add(merge([plank(0.62, 0.7, 0.05, [0, 0, 0]), plank(0.8, 0.06, 0.14, [0, -0.38, 0.05])]), { color: 0xeadfc8, roughness: 0.7 }, [-1.04, 2.08, -0.55], [0, 0, 0], nest)
      code.add(new THREE.PlaneGeometry(0.5, 0.58), { color: 0x101c38, emissive: 0x2a4a90, glow: 0.7, isInkless: true }, [-1.04, 2.08, -0.518], [0, 0, 0], nest)
      for (const side of [-1, 1]) code.add(mould(new THREE.PlaneGeometry(0.2, 0.95, 10, 1), (p) => (p.z = Math.sin(p.x * 60) * 0.025)), { color: 0xc93f2c, roughness: 0.9, isDoubleSided: true }, [-1.04 + side * 0.4, 2.04, -0.46], [0, 0, 0], nest)
      code.add(plank(0.5, 0.36, 0.05, [0, 0, 0]), { color: 0xc99a4a, roughness: 0.4, metalness: 0.5 }, [1.02, 2.3, -0.56], [0, 0, 0], nest)
      code.add(new THREE.PlaneGeometry(0.4, 0.26), { color: 0x4d93b8, emissive: 0x2f6f96, glow: 0.4, isInkless: true }, [1.02, 2.3, -0.53], [0, 0, 0], nest)
      code.add(merge([plank(1.7, 0.07, 0.55, [0, 0, 0]), ...[-0.75, 0.75].map((x) => plank(0.07, 0.3, 0.45, [x, -0.17, 0]))]), { color: 0xa87443, roughness: 0.6 }, [0, 1.2, 0.05], [0, 0, 0], nest)
    }
    const lamp = code.matter({ color: 0xffe2a8, emissive: 0xffc262, glow: 1.6 })
    code.add(ball(0.09, 14), lamp, [0.75, 2.6, 0.1], [0, 0, 0], nest)
    return { nest, metal, lamp }
  })
  levels.forEach(({ nest }, i) => {
    if (i) nest.position.set(0, 1.235, 0.12), nest.scale.setScalar(0.33)
    ;(i ? levels[i - 1].nest : code.group).add(nest)
  })
  code.add(plank(3.08, 0.36, 0.06, [0, 0, 0]), { color: 0x1a2030, roughness: 0.6 }, [0, 3.07, 0.58])
  const source = (text: [string, string][], width: number): THREE.CanvasTexture => paint(width, 64, (c) => {
    c.font = "600 44px ui-monospace, Menlo, Consolas, monospace"
    let x = 8
    for (const [word, color] of text) (c.fillStyle = color), c.fillText(word, x, 46), (x += c.measureText(word).width)
  })
  const written = [[source([["function ", "#ff8aa0"], ["draw", "#7fd8ff"], ["(room)", "#f4f1e6"]], 620), 2.8, 3.07], [source([["draw", "#7fd8ff"], ["(room / 3)", "#ffc65c"]], 400), 2.26, 0.42]] as const
  const inks = written.map(([texture, width, y]) => {
    const material = Object.assign(code.matter({ color: 0, map: texture, emissive: 0xffffff, emissiveMap: texture }), { transparent: true, depthWrite: false })
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, (width * 64) / texture.image.width), material)
    mesh.position.set(0.08, y, 0.63)
    code.group.add(mesh)
    return { mesh, material }
  })
  const reading = new THREE.PointLight(0xffc27a, 0, 4.5, 1.2)
  reading.position.set(0.4, 2.3, 0.9)
  code.group.add(reading)
  let call = 0
  code.update = (dt, _, lit) => {
    call = (call + dt) % 6
    reading.intensity = lit * 5
    levels.forEach(({ metal, lamp }, i) => {
      const near = Math.exp(-(((call - 0.6 - i * 0.7) * 2.6) ** 2))
      metal.emissiveIntensity = lit * (0.35 + near * 1.8)
      lamp.emissiveIntensity = lit * (1.3 + near * 2)
    })
    for (const { mesh } of inks) mesh.visible = lit > 0.3
    inks[1].material.emissiveIntensity = 0.8 + Math.exp(-(((call - 0.3) * 3) ** 2)) * 1.6
  }
  code.touch = () => ((call = 0), [0, 1, 2, 3].forEach((i) => setTimeout(playTone, 500 + i * 700, { frequency: 330 * 2 ** i, duration: 0.7, gain: 0.12 / (i + 1) })))

  // Forum

  const forum = world.thing("forum", { pool: 4, reach: 4, anchor: [0.4, -1.95, 0.3] })
  const paper = { color: 0xf3efe4, roughness: 0.6, emissive: 0xf3efe4, glow: 0.1 }
  const cards = [
    { at: [-0.55, 0.85, 0], width: 4.2, height: 1.55, side: -1, look: paper },
    { at: [0.95, -1.05, 0.5], width: 3.3, height: 1.05, side: 1, look: { ...paper, color: 0x9fd3b2, emissive: 0x9fd3b2 } },
    { at: [-1.95, -1.15, 0.3], width: 1.45, height: 0.72, side: -1, look: { ...paper, color: 0x9fc0ea, emissive: 0x9fc0ea } },
  ].map(({ at, width, height, side, look }, i) => {
    const card = new THREE.Group()
    card.position.set(at[0], at[1], at[2])
    card.rotation.set(0, 0.14 - i * 0.12, 0.02 - i * 0.03)
    forum.group.add(card)
    forum.add(createBubble(width, height, side), look, [0, 0, 0], [0, 0, 0], card)
    return { card, height: at[1] }
  })
  const question = t("Comment on fait;apparaître du texte;sur une page ?", "How do I make;text appear;on a page?")
  const letters = document.createElement("canvas")
  Object.assign(letters, { width: 840, height: 300 })
  const lettersTexture = new THREE.CanvasTexture(letters)
  lettersTexture.colorSpace = THREE.SRGBColorSpace
  let left = -1
  const write = (count: number): void => {
    if (count === left) return
    left = count
    const c = letters.getContext("2d")!
    c.clearRect(0, 0, 840, 300)
    c.fillStyle = "#e8743c"
    c.beginPath()
    c.arc(90, 104, 62, 0, 7)
    c.fill()
    c.fillStyle = "#fff3dc"
    for (const [x, y, wide, high] of [[62, 82, 16, 22], [102, 82, 16, 22], [60, 122, 60, 12]]) c.fillRect(x, y, wide, high)
    c.fillStyle = "#26304a"
    c.font = "600 54px system-ui, sans-serif"
    let rest = count
    question.split(";").forEach((text, i) => (c.fillText(text.slice(0, Math.max(0, rest)), 184, 86 + i * 78), (rest -= text.length)))
    lettersTexture.needsUpdate = true
  }
  write(question.length)
  const answer = paint(660, 200, (c) => {
    c.fillStyle = "#2c6a4a"
    c.fillRect(0, 0, 660, 200)
    c.clearRect(0, 0, 660, 200)
    c.fillStyle = "#143d2a"
    c.font = "600 46px ui-monospace, Menlo, Consolas, monospace"
    c.fillText("text.style", 44, 82)
    c.fillText("  .opacity = 0", 44, 146)
  })
  for (const [i, texture, width, height] of [[0, lettersTexture, 4.1, 1.464], [1, answer, 3.2, 0.97]] as const) {
    const sheet = Object.assign(forum.matter({ color: 0xffffff, map: texture, roughness: 1 }), { transparent: true, depthWrite: false })
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), sheet)
    mesh.position.z = 0.24
    cards[i].card.add(mesh)
  }
  const dots = [-0.36, 0, 0.36].map((x) => forum.add(ball(0.1, 16), { color: 0x23406e, roughness: 0.4 }, [x, 0, 0.24], [0, 0, 0], cards[2].card))
  let story = 0
  forum.update = (dt, time, lit) => {
    cards.forEach(({ card, height }, i) => (card.position.y = height + Math.sin(time * 0.7 + i * 1.9) * 0.06))
    dots.forEach((dot, i) => (dot.position.y = Math.max(0, Math.sin(time * 4 - i * 0.7)) * 0.13))
    if (lit < 0.5) return
    // It appears, stays for a while, then somebody finds how to make it go away.
    story = (story + dt) % 15
    write(Math.round(question.length * Math.min(1, story < 7 ? story / 2.6 : Math.max(0, 1 - (story - 9.5) / 3))))
  }
  forum.touch = () => ((story = 0), [0, 1].forEach((i) => setTimeout(playTone, i * 120, { frequency: 660 + i * 220, duration: 0.16, gain: 0.12 })))

  // The game that waits

  const game = world.thing("project42", { pool: 5, reach: 3.6, anchor: [0, -0.05, 3], heart: [0, 0.6, 0] })
  const chair = merge([
    plank(0.62, 0.07, 0.58, [0, 0.52, 0]),
    ...[-0.26, 0.26].flatMap((x) => [plank(0.07, 0.52, 0.07, [x, 0.26, -0.24]), plank(0.07, 1.3, 0.07, [x, 0.65, 0.27], [0.05, 0, 0])]),
    ...[0.84, 1.06, 1.26].map((y) => plank(0.56, 0.12, 0.04, [0, y, 0.3], [0.05, 0, 0])),
  ])
  const SEATS = 9
  // The first one, the closest to us, is empty.
  const seats = Array.from({ length: SEATS }, (_, i) => (i / SEATS) * Math.PI * 2)
  const ring = 2.25
  game.many(chair, { color: 0xa8713f, roughness: 0.7, bump: cloth }, seats.map((angle) => placeAt([Math.sin(angle) * ring, 0, Math.cos(angle) * ring], [0, angle, 0])))
  const cloak = turned([[0, 0], [0.3, 0], [0.31, 0.06], [0.2, 0.42], [0.13, 0.6], [0, 0.64]], 22)
  const skins = [0xb8433a, 0x3f6fb5, 0xd9a13c, 0x5b8f4e, 0x7d5aa6, 0x4a4f5c, 0xc9703f, 0x4aa3a0]
  const guests = skins.map((color, i) => {
    const angle = seats[i + 1]
    const guest = new THREE.Group()
    guest.position.set(Math.sin(angle) * ring * 0.97, 0.56, Math.cos(angle) * ring * 0.97)
    guest.rotation.y = angle + Math.PI
    game.group.add(guest)
    game.add(cloak, { color, roughness: 0.8, bump: cloth }, [0, 0, 0], [0, 0, 0], guest)
    game.add(ball(0.19, 20), { color: i === 5 ? 0x4a4f5c : 0xe6c9a4, roughness: 0.7 }, [0, 0.76, 0], [0, 0, 0], guest)
    // One of them has ears that nobody mentions.
    if (i === 5) {
      for (const side of [-1, 1]) game.add(rod(0, 0.085, 0.2, 10), { color: 0x4a4f5c, roughness: 0.9 }, [side * 0.12, 0.96, 0], [0, 0, side * -0.25], guest)
      for (const side of [-1, 1]) game.add(ball(0.03, 8), shining(game, 0xffd24a, 1.6), [side * 0.07, 0.8, 0.175], [0, 0, 0], guest)
    } else if (i % 3 === 0) game.add(turned([[0.33, 0], [0.3, 0.03], [0.17, 0.05], [0.14, 0.2], [0, 0.22]], 22), { color: 0x7a5a34, roughness: 0.9, isDoubleSided: true }, [0, 0.86, 0], [0, 0, 0.08], guest)
    else if (i % 3 === 1) game.add(turned([[0.2, 0], [0.18, 0.1], [0.06, 0.3], [0, 0.36]], 18), { color, roughness: 0.9 }, [0, 0.82, 0], [0.12, 0, 0], guest)
    return guest
  })
  game.many(new THREE.IcosahedronGeometry(0.15, 1), { color: 0x7c7f86, roughness: 0.95 }, Array.from({ length: 13 }, (_, i) => placeAt([Math.sin(i * 0.483) * 0.72, 0.07, Math.cos(i * 0.483) * 0.72], [i, i * 2, 0], [1, 0.75, 1.1])))
  game.many(rod(0.075, 0.085, 1.05, 10), { color: 0x5a3a22, roughness: 1, bump: cloth }, [0, 1, 2, 3, 4].map((i) => placeAt([Math.sin(i * 1.257) * 0.17, 0.33, Math.cos(i * 1.257) * 0.17], [Math.cos(i * 1.257) * -0.7, 0, Math.sin(i * 1.257) * 0.7])))
  const hearth = game.add(turned([[0, 0], [0.32, 0.12], [0.44, 0.45], [0.33, 0.95], [0.13, 1.55], [0, 1.95]], 24), invisible, [0, 0.35, 0])
  const flame = { uLit: { value: 0 }, uGust: { value: 0 } }
  const blaze = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 4), glowing(flame, `varying vec2 vAt; uniform float uTime, uLit, uGust; ${NOISE}
void main() { vec2 p = vAt + vec2(0.0, 1.7); float y = p.y / (2.5 + uGust * 0.9); if (y < 0.0) discard;
  float lick = fbm(vec2(p.x * 2.4, p.y * 1.7 - uTime * 2.6)); float x = p.x + (lick - 0.47) * 1.0 * y;
  float wide = 0.56 * pow(max(0.0, 1.0 - y), 0.75) * smoothstep(-0.1, 0.2, y); float body = smoothstep(0.0, 0.3, wide - abs(x) + (lick - 0.45) * 0.25);
  float core = smoothstep(0.1, 0.42, wide - abs(x) + (lick - 0.5) * 0.3);
  vec3 color = (mix(vec3(1.0, 0.24, 0.04), vec3(1.0, 0.66, 0.2), body) * body * 1.5 + vec3(1.0, 0.75, 0.36) * core * 0.45) * smoothstep(1.05, 0.5, y);
  float halo = exp(-length(vec2(p.x, p.y - 0.6)) * 2.6) * 0.5 * smoothstep(1.3, 0.8, abs(p.x));
  gl_FragColor = vec4((color + vec3(1.0, 0.4, 0.12) * halo) * uLit, 1.0); }`))
  blaze.position.y = 1.85
  game.group.add(blaze)
  const embers = new THREE.BufferGeometry()
  embers.setAttribute("position", new THREE.BufferAttribute(Float32Array.from({ length: 90 }, (_, i) => Math.sin(i * 91.7) * 0.5), 3))
  const sparks = new THREE.Points(embers, glowing({ uLit: flame.uLit }, "varying float vHeat; void main() { gl_FragColor = vec4(vec3(1.0, 0.5, 0.15) * vHeat * smoothstep(0.5, 0.1, length(gl_PointCoord - 0.5)) * 2.0, 1.0); }", "varying float vHeat; uniform float uTime, uLit; void main() { float age = fract(uTime * 0.22 + position.z * 7.3); vec3 p = vec3(position.x * (0.4 + age) + sin(age * 9.0 + position.z * 20.0) * 0.14, 0.5 + age * 3.0, position.y * 0.5); vHeat = uLit * (1.0 - age) * smoothstep(0.0, 0.1, age); vec4 v = modelViewMatrix * vec4(p, 1.0); gl_PointSize = 60.0 / -v.z; gl_Position = projectionMatrix * v; }"))
  sparks.frustumCulled = false
  game.group.add(sparks)
  const fire = new THREE.PointLight(0xff8434, 0, 8, 1.1)
  fire.position.y = 1.2
  game.group.add(fire)
  // The button, already pushed in.
  const button = new THREE.Group()
  button.position.set(2.05, 0, 2.35)
  button.rotation.y = -0.14
  game.group.add(button)
  const plate = new THREE.Group()
  plate.position.set(0, 0.72, 0)
  plate.rotation.x = -0.42
  button.add(plate)
  const pill = (width: number, height: number): [number, number][] => outline(width, height, height / 2.02)
  game.add(merge([plank(0.12, 0.7, 0.12, [0, 0.35, -0.05]), plank(0.7, 0.07, 0.5, [0, 0.035, -0.05])]), { color: 0x3a414f, roughness: 0.5, metalness: 0.5 }, [0, 0, 0], [0, 0, 0], button)
  game.add(slab(pill(1.62, 0.66), 0.16, 0.03, [pill(1.36, 0.42)]), { color: 0x3a414f, roughness: 0.4, metalness: 0.5 }, [0, 0, 0], [0, 0, 0], plate)
  const label = paint(420, 128, (c) => {
    c.fillStyle = "#1d6b37"
    c.fillRect(0, 0, 420, 128)
    c.fillStyle = "#f7fff4"
    c.font = "600 66px system-ui, sans-serif"
    c.textAlign = "center"
    c.fillText(t("Rejoindre", "Join"), 210, 86)
  })
  const pressed = game.matter({ color: 0x9a9a9a, map: label, emissive: 0xffffff, emissiveMap: label, glow: 0.6, roughness: 0.4 })
  const press = game.add(new THREE.PlaneGeometry(1.36, 0.42), pressed, [0, 0, 0.05], [0, 0, 0], plate)
  let howl = 9
  game.update = (dt, time, lit) => {
    howl += dt
    flame.uLit.value = lit
    flame.uGust.value = Math.exp(-howl * 0.8)
    hearth.visible = lit < 0.35
    fire.intensity = lit * (11 + Math.sin(time * 9.3) * 1.6 + Math.sin(time * 15.1) * 1.1 + flame.uGust.value * 9)
    guests.forEach((guest, i) => {
      const jump = howl - 0.25 - i * 0.16
      guest.position.y = 0.56 + (jump > 0 && jump < 0.45 ? Math.sin((jump / 0.45) * Math.PI) * 0.26 : 0)
      guest.rotation.z = Math.sin(time * 0.9 + i * 2.1) * 0.04
    })
    press.position.z = 0.05 - Math.exp(-howl * 9) * 0.05
    pressed.emissiveIntensity = lit * (0.4 + 0.14 * Math.sin(time * 2.4))
  }
  game.touch = () => ((howl = 0), [[0, 330], [160, 392], [330, 440], [720, 415], [980, 349]].forEach(([late, frequency]) => setTimeout(playTone, late, { frequency, duration: 0.6, gain: 0.09, type: "triangle" })))

  // The rocket that waits

  const ship = world.thing("ship", { pool: 5, reach: 7.6, anchor: [0.2, -0.2, 3.1], heart: [-0.3, 2.6, 0] })
  const rocket = new THREE.Group()
  rocket.position.set(-0.55, 0.62, 0)
  ship.group.add(rocket)
  const enamel = { color: 0xeeeae0, roughness: 0.38, metalness: 0.1 }
  const [red, steel, dark] = [{ color: 0xc8402f, roughness: 0.4 }, { color: 0x8d949e, metalness: 0.85, roughness: 0.35 }, { color: 0x24272e, roughness: 0.6, metalness: 0.4 }]
  ship.add(turned([[0, 0.5], [0.62, 0.5], [0.7, 0.62], [0.78, 1.3], [0.8, 3.6], [0.74, 4.5], [0.58, 5.35], [0.34, 6.1], [0.12, 6.6], [0.05, 6.75], [0.035, 7.15], [0, 7.2]], 44), enamel, [0, 0, 0], [0, 0, 0], rocket)
  for (const [y, high, r] of [[0.72, 0.3, 0.735], [3.55, 0.16, 0.806]]) ship.add(rod(r, r, high, 44), red, [0, y, 0], [0, 0, 0], rocket)
  ship.add(turned([[0.45, 5.75], [0.34, 6.1], [0.12, 6.6], [0.05, 6.75]].map(([x, y]) => [x + 0.012, y]), 36), red, [0, 0, 0], [0, 0, 0], rocket)
  const bell = turned([[0.34, 0], [0.27, 0.16], [0.16, 0.42], [0.13, 0.55]], 26)
  ship.add(bell, { ...dark, isDoubleSided: true }, [0, 0, 0], [0, 0, 0], rocket)
  for (const side of [-1, 1]) {
    ship.add(turned([[0, 0.38], [0.34, 0.38], [0.36, 0.5], [0.36, 3.1], [0.27, 3.55], [0.1, 3.95], [0, 4]], 28), enamel, [side * 1.14, 0, 0], [0, 0, 0], rocket)
    ship.add(rod(0.366, 0.366, 0.22, 28), red, [side * 1.14, 0.78, 0], [0, 0, 0], rocket)
    ship.add(bell, { ...dark, isDoubleSided: true }, [side * 1.14, 0, 0], [0, 0, 0], rocket)
    ship.add(slab([[0, 0], [0.5, -0.45], [0.5, 0.2], [0, 1.05]], 0.05, 0.015), red, [side * 1.46, 0.62, 0.025], [0, side > 0 ? 0 : Math.PI, 0], rocket)
    ship.add(merge([bar([side * 0.7, 1, 0], [side * 0.9, 1, 0], 0.05), bar([side * 0.7, 2.9, 0], [side * 0.9, 2.9, 0], 0.05)]), steel, [0, 0, 0], [0, 0, 0], rocket)
  }
  for (const y of [4.55, 2.75]) {
    const r = y > 4 ? 0.725 : 0.8
    ship.add(new THREE.TorusGeometry(0.21, 0.045, 10, 30), steel, [0, y, r], [y > 4 ? -0.12 : 0, 0, 0], rocket)
    ship.add(new THREE.CircleGeometry(0.2, 26), { color: 0x1c2a3c, emissive: 0xffc870, glow: 0.75, roughness: 0.1 }, [0, y, r + 0.012], [y > 4 ? -0.12 : 0, 0, 0], rocket)
  }
  // The tower
  const beams: THREE.BufferGeometry[] = []
  const [TX, SIDE, FLOORS] = [1.95, 0.42, 9]
  for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) beams.push(bar([TX + x * SIDE, 0.3, z * SIDE - 0.3], [TX + x * SIDE, 6.7, z * SIDE - 0.3], 0.05))
  for (let k = 0; k < FLOORS; k++) {
    const [low, high] = [0.3 + (k * 6.4) / FLOORS, 0.3 + ((k + 1) * 6.4) / FLOORS]
    const corners: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]]
    corners.forEach(([x, z], i) => {
      const [nextX, nextZ] = corners[(i + 1) % 4]
      const [a, b]: Vec[] = [[TX + x * SIDE, high, z * SIDE - 0.3], [TX + nextX * SIDE, high, nextZ * SIDE - 0.3]]
      beams.push(bar(a, b, 0.032), k % 2 ? bar([a[0], low, a[2]], b, 0.024) : bar(a, [b[0], low, b[2]], 0.024))
    })
  }
  beams.push(bar([TX, 6.7, -0.3], [TX, 7.5, -0.3], 0.03), plank(1.1, 0.06, 0.4, [TX - 0.85, 4.9, -0.2]), bar([TX - 1.4, 5.2, 0], [TX - 0.4, 5.2, 0], 0.02), plank(0.5, 0.05, 0.3, [TX - 0.62, 2.6, -0.2]))
  ship.add(merge(beams), { color: 0xb5523a, roughness: 0.65, metalness: 0.4, bump: cloth })
  const beacon = shining(ship, 0xff3a2a)
  ship.add(ball(0.09, 12), beacon, [TX, 7.52, -0.3])
  ship.add(turned([[0, 0], [2.95, 0], [2.95, 0.16], [2.7, 0.3], [1.5, 0.32], [1.4, 0.2], [0, 0.18]], 10), { color: 0x7c8086, roughness: 0.95, bump: cloth }, [0.2, 0, 0])
  for (const x of [-1.6, 0, 1.6]) ship.add(merge([bar([x - 0.55 + Math.sign(x) * 0.12, 0.25, 0.5], [x * 0.7 - 0.55, 1.15, 0.2], 0.05), bar([x - 0.55 + Math.sign(x) * 0.12, 0.25, -0.5], [x * 0.7 - 0.55, 1.15, -0.2], 0.05)]), dark)
  // It has been there long enough for things to grow.
  const gardener = createRandom(61)
  const blade = mould(new THREE.ConeGeometry(0.035, 0.6, 4, 4), (p) => ((p.y += 0.3), (p.x += p.y * p.y * 0.5)))
  ship.many(blade, { color: 0x6f9a45, roughness: 0.9, isInkless: true }, Array.from({ length: 150 }, () => {
    const angle = gardener() * Math.PI * 2
    const far = 2.85 + gardener() * 0.35
    return placeAt([0.2 + Math.sin(angle) * far, 0, Math.cos(angle) * far], [(gardener() - 0.5) * 0.5, gardener() * 6, 0], 0.5 + gardener() * 0.9)
  }))
  const vine: Vec[] = Array.from({ length: 13 }, (_, i) => [TX - 0.46 + Math.sin(i * 1.5) * 0.12 + (i % 4 > 1 ? 0.75 : 0), 0.3 + i * 0.3, 0.16 + Math.cos(i * 1.5) * 0.05])
  ship.add(tube(vine, 0.03, 6, 60), { color: 0x4f6b34, roughness: 0.9 })
  ship.many(mould(new THREE.CircleGeometry(0.085, 6), (p) => (p.y *= 1.35)), { color: 0x55883a, roughness: 0.85, isDoubleSided: true, isInkless: true }, vine.flatMap(([x, y, z]) => Array.from({ length: 5 }, () => placeAt([x + (gardener() - 0.5) * 0.4, y + (gardener() - 0.5) * 0.3, z + 0.05 + gardener() * 0.1], [gardener() - 0.5, gardener() - 0.5, gardener() * 6], 0.7 + gardener() * 0.6))))
  // Seats that have not been put in yet, with a job on each.
  t("pilote;musicien;médecin", "pilot;musician;doctor").split(";").forEach((job, i) => {
    const seat = new THREE.Group()
    seat.position.set(-0.78 + i * 0.86, 0, 3.05)
    seat.rotation.y = 0.16 - i * 0.1
    ship.group.add(seat)
    const leather = { color: [0x3f6fb5, 0xb5743a, 0x5b8f6a][i], roughness: 0.6, bump: cloth }
    ship.add(box(0.7, 0.2, 0.62, 0.08), leather, [0, 0.36, 0], [0, 0, 0], seat)
    ship.add(box(0.7, 0.95, 0.18, 0.08), leather, [0, 0.86, -0.3], [-0.16, 0, 0], seat)
    ship.add(merge([plank(0.5, 0.26, 0.4, [0, 0.13, 0])]), dark, [0, 0, 0], [0, 0, 0], seat)
    const tape = paint(320, 110, (c) => {
      c.fillStyle = "#f4ecd2"
      c.fillRect(0, 0, 320, 110)
      c.fillStyle = "#1c2440"
      c.font = "700 62px 'Marker Felt', 'Comic Sans MS', cursive"
      c.textAlign = "center"
      c.fillText(job, 160, 76)
    })
    ship.add(new THREE.PlaneGeometry(0.62, 0.21), { color: 0xffffff, map: tape, roughness: 0.9, isInkless: true }, [0, 1.06, -0.23], [-0.16, 0, 0.03], seat)
  })
  const notice = paint(360, 240, (c) => {
    c.fillStyle = "#f2ead6"
    c.fillRect(0, 0, 360, 240)
    c.fillStyle = "#29304a"
    c.font = "600 38px system-ui, sans-serif"
    c.textAlign = "center"
    c.fillText(t("Date de lancement", "Launch date"), 180, 66)
    c.strokeStyle = "#29304a"
    c.lineWidth = 6
    c.strokeRect(50, 104, 260, 96)
  })
  ship.add(merge([plank(0.08, 1.1, 0.08, [0, 0.5, 0]), plank(1.24, 0.86, 0.06, [0, 1.3, 0.02])]), { color: 0x9b7140, roughness: 0.8 }, [2.35, 0, 2.5], [0, -0.12, 0])
  ship.add(new THREE.PlaneGeometry(1.14, 0.76), { color: 0xffffff, map: notice, roughness: 0.9, emissive: 0xffffff, emissiveMap: notice, glow: 0.12, isInkless: true }, [2.345, 1.3, 2.557], [0, -0.12, 0])
  const thrust = { uLit: { value: 0 }, uBlast: { value: 0 } }
  const puffs = new THREE.BufferGeometry()
  puffs.setAttribute("position", new THREE.BufferAttribute(Float32Array.from({ length: 70 * 3 }, () => gardener()), 3))
  const steam = new THREE.Points(puffs, new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uTime: time0, ...thrust },
    vertexShader: "varying float vThick; uniform float uTime, uLit, uBlast; void main() { float age = fract(uTime * (0.1 + uBlast * 0.12) + position.x); float a = position.y * 6.283; float far = 0.3 + age * (0.9 + uBlast * 2.4); vec3 p = vec3(-0.55 + cos(a) * far, 0.45 + age * (0.6 + position.z * 0.8), sin(a) * far * 0.8 + 0.4); vThick = uLit * (0.1 + uBlast * 0.4) * smoothstep(0.0, 0.15, age) * (1.0 - age); vec4 v = modelViewMatrix * vec4(p, 1.0); gl_PointSize = (500.0 + age * 900.0) * (0.5 + uBlast * 0.6) / -v.z; gl_Position = projectionMatrix * v; }",
    fragmentShader: "varying float vThick; uniform float uBlast; void main() { float r = length(gl_PointCoord - 0.5); gl_FragColor = vec4(mix(vec3(0.75, 0.8, 0.9), vec3(1.0, 0.72, 0.45), uBlast * 0.7), vThick * smoothstep(0.5, 0.0, r)); }",
  }))
  steam.frustumCulled = false
  ship.group.add(steam)
  let blast = 9
  ship.update = (dt, time, lit) => {
    blast += dt
    const push = Math.min(1, blast * 2) * THREE.MathUtils.smoothstep(3.6 - blast, 0, 1.8)
    thrust.uLit.value = lit
    thrust.uBlast.value = push
    // It would like to.
    rocket.position.set(-0.55 + Math.sin(time * 61) * 0.012 * push, 0.62 + 0.22 * push * push, 0)
    beacon.color.set(0xff3a2a).multiplyScalar(time % 1.8 < 0.25 ? 4 : 0.35)
  }
  ship.touch = () => ((blast = 0), playNoise({ frequency: 95, duration: 3, gain: 0.9, q: 0.5 }))

  // The pixel that is a shutter

  const pixel = world.thing("pixel", { pool: 0.1, reach: 4.4, anchor: [0, -2.45, 0.4] })
  const [TILE, STEP] = [0.74, 0.82]
  const tiles: THREE.Matrix4[] = []
  for (let i = 0; i < 25; i++) if (i !== 12) tiles.push(placeAt([((i % 5) - 2) * STEP, (Math.floor(i / 5) - 2) * STEP, 0]))
  const mosaic = pixel.many(box(TILE, TILE, 0.16, 0.05), { color: 0xffffff, roughness: 0.4 }, tiles)
  const tints = tiles.map((matrix) => new THREE.Color(0xff9a58).lerp(new THREE.Color(0x4a4aa8), THREE.MathUtils.clamp(matrix.elements[13] / 3.6 + 0.5, 0, 1)))
  tints.forEach((tint, i) => mosaic.setColorAt(i, tint))
  const shutter = { color: 0x5c7f78, roughness: 0.7, bump: cloth }
  pixel.add(merge([-1, 1].flatMap((side) => [plank(0.07, TILE + 0.06, 0.24, [side * TILE * 0.5, 0, 0]), plank(TILE + 0.06, 0.07, 0.24, [0, side * TILE * 0.5, 0])])), { color: 0xe9e0cc, roughness: 0.6 })
  const slats = Array.from({ length: 6 }, (_, i) => pixel.add(new THREE.BoxGeometry(TILE - 0.08, 0.125, 0.025), shutter, [0, (i - 2.5) * 0.111, 0.04]))
  const awake = { uLit: { value: 0 }, uOpen: { value: 0 } }
  const inside = new THREE.Mesh(new THREE.PlaneGeometry(TILE, TILE), glowing(awake, "varying vec2 vAt; uniform float uTime, uLit; void main() { float walk = sin(uTime * 0.45) * 0.34; vec2 p = vAt - vec2(walk, -0.12); float body = max(smoothstep(0.13, 0.11, length(p - vec2(0.0, 0.2))), smoothstep(0.2, 0.18, length(p * vec2(1.0, 0.62) + vec2(0.0, 0.14)))); gl_FragColor = vec4(mix(vec3(1.0, 0.72, 0.36) * 1.7, vec3(0.12, 0.05, 0.02), body) * uLit, 1.0); }"))
  inside.position.z = -0.06
  pixel.group.add(inside)
  const leaking = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 3.4), glowing(awake, "varying vec2 vAt; uniform float uLit, uOpen; void main() { float r = length(vAt); gl_FragColor = vec4(vec3(1.0, 0.68, 0.32) * exp(-r * 2.4) * (0.35 + uOpen * 1.3) * uLit * smoothstep(1.7, 1.1, r), 1.0); }"))
  leaking.position.z = 0.2
  pixel.group.add(leaking)
  let peek = 9
  pixel.update = (dt, time, lit) => {
    peek += dt
    const open = THREE.MathUtils.smoothstep(peek, 0, 0.5) * THREE.MathUtils.smoothstep(4.5 - peek, 0, 0.7)
    awake.uLit.value = lit
    awake.uOpen.value = open
    for (const slat of slats) slat.rotation.x = -0.62 - open * 0.85
    pixel.group.rotation.y = Math.sin(time * 0.3) * 0.05
  }
  pixel.touch = () => ((peek = 0), playNoise({ frequency: 900, duration: 0.25, gain: 0.4, q: 1.5 }))

  // Bug

  const bug = world.thing("bug", { pool: 2.4, reach: 1.8, anchor: [0, -0.2, 0.75], heart: [0, 0.4, 0] })
  const beetle = new THREE.Group()
  bug.group.add(beetle)
  const body = new THREE.Group()
  body.position.y = 0.66
  body.rotation.set(0.42, 0, 0)
  beetle.add(body)
  const shell = { color: 0x1f8a5f, metalness: 0.75, roughness: 0.22, emissive: 0x0b3a52, glow: 0.35 }
  const ridges = paint(256, 256, (c) => {
    c.fillStyle = "#888"
    c.fillRect(0, 0, 256, 256)
    for (let i = 0; i < 16; i++) (c.fillStyle = i % 2 ? "#aaa" : "#555"), c.fillRect(i * 16, 0, 10, 256)
  }, false)
  const elytra = [-1, 1].map((side) => {
    const hinge = new THREE.Group()
    hinge.position.set(side * 0.02, 0.05, 0.12)
    body.add(hinge)
    const half = new THREE.SphereGeometry(1, 26, 16, side > 0 ? Math.PI / 2 : -Math.PI / 2, Math.PI, 0, Math.PI * 0.56)
    bug.add(mould(half, (p) => p.set(p.x * 0.42, p.y * 0.3, p.z * 0.62 + 0.42)), { ...shell, bump: ridges, bumpScale: 2, isDoubleSided: true }, [0, 0, 0], [0, 0, 0], hinge)
    return { hinge, side }
  })
  bug.add(mould(ball(1, 24), (p) => p.set(p.x * 0.38, p.y * 0.16, p.z * 0.62)), { color: 0x14222a, roughness: 0.5, metalness: 0.4 }, [0, 0.02, 0.5], [0, 0, 0], body)
  bug.add(mould(ball(1, 26), (p) => p.set(p.x * (0.4 - p.z * 0.07), p.y * 0.27, p.z * 0.25)), shell, [0, 0.07, -0.16], [0, 0, 0], body)
  bug.add(mould(ball(1, 22), (p) => p.set(p.x * 0.22, p.y * 0.17, p.z * 0.2)), { ...shell, color: 0x17604c }, [0, 0.04, -0.46], [0, 0, 0], body)
  const chitin = { color: 0x1b2f33, roughness: 0.3, metalness: 0.6 }
  for (const side of [-1, 1]) {
    bug.add(tube([[side * 0.1, 0.08, -0.6], [side * 0.24, 0.14, -0.78], [side * 0.14, 0.16, -0.95]], 0.035, 8, 12), chitin, [0, 0, 0], [0, 0, 0], body)
    bug.add(tube([[side * 0.16, 0.1, -0.5], [side * 0.42, 0.3, -0.7], [side * 0.62, 0.26, -0.86]], 0.016, 6, 12), chitin, [0, 0, 0], [0, 0, 0], body)
    bug.add(ball(0.045, 10), chitin, [side * 0.63, 0.26, -0.87], [0, 0, 0], body)
    bug.add(ball(0.05, 12), { color: 0x0a0c10, roughness: 0.08 }, [side * 0.18, 0.09, -0.5], [0, 0, 0], body)
  }
  const legs = [-1, 1].flatMap((side) => [-0.22, 0.2, 0.62].map((z, i) => {
    const leg = new THREE.Group()
    leg.position.set(side * 0.3, 0, z)
    body.add(leg)
    const reach = (i - 1) * 0.3
    bug.add(tube([[0, 0, 0], [side * 0.3, 0.17, reach * 0.6], [side * 0.54, -0.2 + i * 0.07, reach], [side * 0.72, -0.72 + i * 0.17, reach * 1.35]], 0.038, 7, 16), chitin, [0, 0, 0], [0, 0, 0], leg)
    return { leg, side, i }
  }))
  let [hidden, flutter] = [0, 0]
  bug.update = (dt, time, lit) => {
    // Never when the console is open.
    hidden += ((consoleTime > 0 && lit ? 1 : 0) - hidden) * (1 - Math.exp(-dt * 5))
    const stroll = Math.sin(time * 0.35)
    const pace = Math.abs(Math.cos(time * 0.35)) * lit * 0.6 + (hidden > 0.02 && hidden < 0.98 ? 2 : 0)
    beetle.position.set(stroll * 0.18 * lit, 0, -hidden * 0.6)
    beetle.rotation.y = -0.45 + stroll * 0.25 * lit
    beetle.scale.setScalar(Math.max(0.001, 1 - hidden))
    for (const { leg, side, i } of legs) leg.rotation.y = Math.sin(time * 13 + i * 2.1 + (side > 0 ? 0 : Math.PI)) * 0.2 * pace
    flutter = Math.max(0, flutter - dt * 0.9)
    for (const { hinge, side } of elytra) hinge.rotation.set(-flutter * 0.25, side * Math.sin(Math.min(1, flutter) * Math.PI * 0.5) * 0.6, 0)
  }
  bug.touch = () => ((flutter = 1), [0, 1, 2, 3, 4, 5].forEach((i) => setTimeout(playNoise, i * 45, { frequency: 3400 + (i % 2) * 500, duration: 0.03, gain: 0.3, q: 5 })))

  // Server

  const server = world.thing("server", { pool: 4.5, reach: 5.6, anchor: [0, -0.15, 1], heart: [0, 2.6, 0.4] })
  const cabinet = new THREE.Group()
  cabinet.rotation.y = -0.34
  server.group.add(cabinet)
  const [CW, CH, CD] = [2, 5.1, 1.6]
  server.add(merge([
    ...[-1, 1].flatMap((x) => [-1, 1].map((z) => plank(0.14, CH, 0.14, [x * (CW / 2), CH / 2 + 0.12, z * (CD / 2)]))),
    plank(CW + 0.16, 0.16, CD + 0.16, [0, CH + 0.16, 0]), plank(CW + 0.16, 0.16, CD + 0.16, [0, 0.16, 0]),
    ...[-1, 1].flatMap((x) => [-1, 1].map((z) => plank(0.2, 0.1, 0.2, [x * 0.85, 0.05, z * 0.6]))),
  ]), { color: 0x3b414d, roughness: 0.4, metalness: 0.6 }, [0, 0, 0], [0, 0, 0], cabinet)
  for (const x of [-1, 1]) server.add(plank(0.05, CH - 0.1, CD - 0.1, [0, 0, 0]), { color: 0x23272f, roughness: 0.6, metalness: 0.4 }, [x * (CW / 2), CH / 2 + 0.12, 0], [0, 0, 0], cabinet)
  const front = paint(512, 128, (c) => {
    c.fillStyle = "#4b5261"
    c.fillRect(0, 0, 512, 128)
    c.fillStyle = "#20242c"
    for (let x = 0; x < 22; x++) for (let y = 0; y < 6; y++) c.fillRect(176 + x * 14 + (y % 2) * 5, 22 + y * 14, 8, 8)
    for (let i = 0; i < 2; i++) c.fillRect(26, 26 + i * 40, 88, 28)
    c.fillStyle = "#8b94a6"
    for (let i = 0; i < 2; i++) c.fillRect(98, 34 + i * 40, 10, 12)
  })
  const units = Array.from({ length: 10 }, (_, i): Vec => [0, 0.55 + i * 0.475, 0.06])
  cabinet.add(server.many(new THREE.BoxGeometry(CW - 0.16, 0.43, CD - 0.1), { color: 0xffffff, map: front, roughness: 0.45, metalness: 0.45 }, units.map((at) => placeAt(at))))
  const spots = units.flatMap(([, y]) => [-0.42, -0.34, -0.26].map((x): Vec => [x, y - 0.1, CD / 2 + 0.02]))
  const lamps = new THREE.InstancedMesh(ball(0.035, 8), shining(server, 0xffffff), spots.length)
  spots.forEach((at, i) => (lamps.setMatrixAt(i, placeAt(at)), lamps.setColorAt(i, tone.set(0))))
  cabinet.add(lamps)
  // Its wire crosses everything, up to a lamp above the players.
  const line = conduct(server, { color: 0x30343d, roughness: 0.5 }, "0.55, 0.95, 1.0", 1.6)
  const wire = server.add(createWire([[0, 0, 0], [1, 1, 0]], 0.03, 6, 4).geometry, line.material)
  let wireLength = 1
  const lamp = new THREE.Group()
  server.group.add(lamp)
  server.add(turned([[0.13, 0.28], [0.13, 0.05], [0.16, 0]], 20), { color: 0xb88a3c, metalness: 0.9, roughness: 0.3, isDoubleSided: true }, [0, 0, 0], [0, 0, 0], lamp)
  const glass = server.matter({ color: 0xcfe6ea, emissive: 0xffd98c, glow: 0.1, roughness: 0.15 })
  server.add(turned([[0, -0.62], [0.13, -0.6], [0.26, -0.48], [0.31, -0.32], [0.26, -0.15], [0.15, 0], [0.13, 0.05]], 28), glass, [0, 0, 0], [0, 0, 0], lamp)
  const idea = { uLit: { value: 0 } }
  const shineOf = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 3.4), glowing(idea, "varying vec2 vAt; uniform float uLit; void main() { float r = length(vAt); gl_FragColor = vec4(vec3(1.0, 0.82, 0.48) * exp(-r * 2.6) * uLit * smoothstep(1.7, 1.0, r), 1.0); }"))
  shineOf.position.y = -0.3
  lamp.add(shineOf)
  const above = new THREE.PointLight(0xffd996, 0, 7, 1.1)
  above.position.y = -0.7
  lamp.add(above)
  let [sent, bulb] = [0, 0]
  server.update = (dt, time, lit) => {
    sent += dt * lit
    if (sent > 5.5) sent = 0
    // The event leaves, crosses, and the bulb comes on.
    const head = sent * 6.5
    line.head.value = head
    bulb += ((head > wireLength && sent < 4.4 ? 1 : 0) - bulb) * (1 - Math.exp(-dt * 11))
    glass.emissiveIntensity = lit * (0.08 + bulb * 2.4)
    idea.uLit.value = lit * bulb
    above.intensity = lit * bulb * 9
    spots.forEach((_, i) => {
      const isOn = Math.sin(time * (2 + (i * 7.3) % 9) + i * 2.4) > (i % 3 ? 0.1 : -0.5)
      lamps.setColorAt(i, tone.set([0x5cff8a, 0x59c8ff, 0xffb84a][i % 3]).multiplyScalar(isOn ? 2.2 : 0.12))
    })
    lamps.instanceColor!.needsUpdate = true
  }
  server.touch = () => ((sent = 0), playTone({ frequency: 1320, duration: 0.09, gain: 0.12 }), setTimeout(playTone, 1000, { frequency: 1760, duration: 0.5, gain: 0.08 }))

  // Cable

  const cable = world.thing("cable", { pool: 3, reach: 4.6, anchor: [0.2, -0.12, 0.85], heart: [2.1, 0.3, 0] })
  const jacket = conduct(cable, { color: 0xe0672a, roughness: 0.5 }, "1.0, 0.85, 0.5", 1.5)
  const loops: Vec[] = Array.from({ length: 27 }, (_, i) => {
    const angle = i * 0.75 - 1.4
    return [-1.75 + Math.cos(angle) * (0.86 - i * 0.004), 0.12 + i * 0.016, Math.sin(angle) * 0.52]
  })
  const run = createWire([[-3.25, 0.13, 0.62], [-2.75, 0.13, 0.75], ...loops, [-0.55, 0.3, 0.52], [0.1, 0.14, 0.45], [0.8, 0.13, 0.1], [1.45, 0.16, 0.08], [1.95, 0.34, 0.16]], 0.115, 12, 240)
  cable.add(run.geometry, jacket.material)
  const plug = new THREE.Group()
  plug.position.set(-3.42, 0.14, 0.55)
  plug.rotation.y = -0.38
  cable.group.add(plug)
  cable.add(merge([plank(0.42, 0.3, 0.36, [0, 0, 0]), plank(0.2, 0.05, 0.12, [-0.05, 0.19, 0], [0, 0, 0.3])]), { color: 0xcfd8de, roughness: 0.2 }, [0, 0, 0], [0, 0, 0], plug)
  cable.add(merge([-0.12, -0.06, 0, 0.06, 0.12].map((z) => plank(0.14, 0.02, 0.03, [-0.15, 0.158, z]))), { color: 0xe0b04c, metalness: 0.9, roughness: 0.25 }, [0, 0, 0], [0, 0, 0], plug)
  const tip = new THREE.Vector3(1.97, 0.35, 0.165)
  cable.add(new THREE.TorusGeometry(0.085, 0.032, 8, 20), { color: 0x2a2320, roughness: 0.8 }, tip.toArray(), [0, 1.35, 0.35])
  const cores = [0xff6b6b, 0xffc65c, 0x7fe08a, 0x6fd0ff, 0xc79bff, 0xf4f1e6, 0xff9ad0]
  cores.forEach((color, i) => {
    const angle = (i / cores.length) * Math.PI * 2
    const [y, z] = [Math.sin(angle), Math.cos(angle)]
    const end: Vec = [tip.x + 0.62 + Math.sin(i * 2.3) * 0.1, Math.max(0.06, tip.y + 0.12 + y * 0.32), tip.z + z * 0.4]
    cable.add(tube([[tip.x - 0.05, tip.y + y * 0.04, tip.z + z * 0.04], [tip.x + 0.28, tip.y + 0.09 + y * 0.12, tip.z + z * 0.14], end], 0.02, 6, 12), { color, roughness: 0.3, emissive: color, glow: 0.5 })
    cable.add(ball(0.036, 10), shining(cable, color, 2.4), end)
  })
  // Two tiny teeth went through here.
  for (const x of [1.36, 1.54]) {
    cable.add(new THREE.TorusGeometry(0.042, 0.016, 8, 18), { color: 0x3a1a0a, roughness: 0.8 }, [x, 0.21 + (x - 1.36) * 0.25, 0.19], [-0.75, 0, 0])
    cable.add(ball(0.03, 10), shining(cable, 0xffe2a0, 2.6), [x, 0.205 + (x - 1.36) * 0.25, 0.185])
  }
  const weave = paint(512, 300, (c) => {
    c.fillStyle = "#8f3a2e"
    c.fillRect(0, 0, 512, 300)
    for (const [inset, color] of [[14, "#d8a24a"], [30, "#2f4a63"], [54, "#a8483a"]] as const) (c.fillStyle = color), c.fillRect(inset, inset, 512 - inset * 2, 300 - inset * 2)
    c.fillStyle = "#d8a24a"
    for (let i = 0; i < 5; i++) {
      c.save()
      c.translate(106 + i * 75, 150)
      c.rotate(Math.PI / 4)
      c.fillRect(-19, -19, 38, 38)
      c.restore()
    }
  })
  cable.add(new THREE.PlaneGeometry(2.5, 1.35), { color: 0xffffff, map: weave, bump: cloth, bumpScale: 2, roughness: 1, isInkless: true }, [2.35, 0.02, 0.2], [-Math.PI / 2, 0, -0.06])
  const spill = { uLit: { value: 0 } }
  const stream = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.3), glowing(spill, `varying vec2 vAt; uniform float uTime, uLit; ${NOISE}
void main() { vec2 p = vAt + vec2(1.15, 0.0); float x = max(0.0, p.x); float mid = sin(x * 2.4) * 0.1 * x; float flow = fbm(vec2(p.x * 3.0 - uTime * 1.3, p.y * 6.0)); float beam = exp(-pow((p.y - mid) / (0.1 + x * 0.1), 2.0));
  gl_FragColor = vec4(vec3(1.0, 0.82, 0.48) * beam * (0.25 + flow * 1.3) * smoothstep(-0.05, 0.12, p.x) * smoothstep(2.4, 0.7, p.x) * uLit * 1.2, 1.0); }`))
  stream.position.set(3.1, 0.045, 0.2)
  stream.rotation.x = -Math.PI / 2
  cable.group.add(stream)
  let bite = 0
  cable.update = (dt, time, lit) => {
    bite = Math.max(0, bite - dt * 1.4)
    jacket.head.value = ((time * 4.2) % (run.length + 4)) * lit
    spill.uLit.value = lit * (0.85 + bite * 1.2)
  }
  cable.touch = () => ((bite = 1), [0, 130].forEach((late) => setTimeout(playNoise, late, { frequency: 1900, duration: 0.05, gain: 0.5, q: 3 })))

  // Painter

  const painter = world.thing("painter", { pool: 6, reach: 7.4, anchor: [1.55, 4, 0.6], heart: [-0.6, 5.6, 0] })
  const wood = { color: 0xc99a5e, roughness: 0.75, bump: cloth }
  const steps = [0.7, 1.4, 2.1, 2.8, 3.5]
  painter.add(merge([
    ...[-1, 1].flatMap((x) => [bar([x * 0.95, 0, 0.95], [x * 0.5, 4.3, 0.12], 0.075, 8), bar([x * 0.95, 0, -0.95], [x * 0.5, 4.3, -0.12], 0.06, 8)]),
    ...steps.map((y) => plank(1.9 - y * 0.21, 0.08, 0.34, [0, y, 0.95 - y * 0.193])),
    plank(1.35, 0.1, 0.72, [0, 4.32, 0]),
    bar([-0.62, 1.7, 0.6], [-0.62, 1.7, -0.6], 0.03),
  ]), wood)
  const figure = new THREE.Group()
  figure.position.set(0, 4.37, 0)
  figure.rotation.y = -1.95
  figure.scale.setScalar(1.12)
  painter.group.add(figure)
  const [blue, smock, felt] = [{ color: 0x2f4468, roughness: 0.9, bump: cloth }, { color: 0xe7dcc2, roughness: 0.9, bump: cloth, isDoubleSided: true }, { color: 0xb5382c, roughness: 0.9 }]
  for (const side of [-1, 1]) {
    painter.add(tube([[side * 0.17, 1.1, 0], [side * 0.19, 0.6, 0.03], [side * 0.18, 0.1, 0]], 0.125, 12, 14), blue, [0, 0, 0], [0, 0, 0], figure)
    painter.add(mould(ball(1, 18), (p) => p.set(p.x * 0.12, Math.max(-0.4, p.y) * 0.13, p.z * 0.23)), { color: 0x2c2320, roughness: 0.6 }, [side * 0.18, 0.06, 0.07], [0, 0, 0], figure)
  }
  painter.add(mould(turned([[0.44, 0.75], [0.42, 0.95], [0.32, 1.35], [0.34, 1.75], [0.22, 1.98], [0.1, 2.05]], 36), (p) => p.set(p.x * (1 + Math.sin(p.y * 5 + p.x * 8) * 0.03), p.y, p.z * 0.76)), smock, [0, 0, 0], [0, 0, 0], figure)
  painter.add(new THREE.TorusGeometry(0.13, 0.06, 10, 22), felt, [0, 2.06, 0], [Math.PI / 2, 0, 0], figure)
  painter.add(ball(0.24, 26), { color: 0xd9b48e, roughness: 0.75 }, [0, 2.33, 0.01], [0, 0, 0], figure)
  painter.add(mould(ball(0.255, 24), (p) => p.set(p.x, p.y, Math.min(p.z, 0.05) * 1.03)), { color: 0x4a3426, roughness: 1, bump: cloth }, [0, 2.35, -0.02], [0, 0, 0], figure)
  painter.add(turned([[0, 0], [0.24, 0], [0.37, 0.07], [0.34, 0.15], [0.16, 0.2], [0.03, 0.22], [0.02, 0.29], [0, 0.3]], 28), felt, [0.05, 2.44, 0], [0.05, 0, -0.24], figure)
  const arm = (side: number): THREE.Group => {
    const shoulder = new THREE.Group()
    shoulder.position.set(side * 0.3, 1.84, 0)
    figure.add(shoulder)
    painter.add(tube([[0, 0, 0], [side * 0.12, -0.08, 0.3], [0, 0.02, 0.62]], 0.095, 10, 14), smock, [0, 0, 0], [0, 0, 0], shoulder)
    painter.add(ball(0.09, 14), { color: 0xd9b48e, roughness: 0.75 }, [0, 0.03, 0.7], [0, 0, 0], shoulder)
    return shoulder
  }
  const [brushArm, tubeArm] = [arm(1), arm(-1)]
  painter.add(merge([bar([0, 0, 0], [0, 0.12, 0.72], 0.024, 8), bar([0, 0.12, 0.72], [0, 0.145, 0.88], 0.036, 8)]), { color: 0x9b6a3a, roughness: 0.5 }, [0, 0.02, 0.62], [0, 0, 0], brushArm)
  painter.add(mould(ball(1, 14), (p) => p.set(p.x * 0.055, p.y * 0.055, p.z * 0.15)), { color: 0xff8a4a, roughness: 0.4, emissive: 0xff6a2a, glow: 0.35 }, [0, 0.185, 1.62], [-0.16, 0, 0], brushArm)
  const paintTube = new THREE.Group()
  paintTube.position.set(0, 0.12, 0.72)
  paintTube.rotation.x = 0.35
  tubeArm.add(paintTube)
  painter.add(mould(rod(0.09, 0.09, 0.42, 20), (p) => (p.z *= p.y < 0 ? 0.25 : 1)), { color: 0xc8ccd2, metalness: 0.8, roughness: 0.3 }, [0, 0.1, 0], [0, 0, 0], paintTube)
  painter.add(rod(0.092, 0.092, 0.16, 20), { color: 0xff8a4a, roughness: 0.5 }, [0, 0.18, 0], [0, 0, 0], paintTube)
  painter.add(rod(0.04, 0.04, 0.08, 14), { color: 0xc8ccd2, metalness: 0.8, roughness: 0.3 }, [0, 0.34, 0], [0, 0, 0], paintTube)
  const cap = painter.add(rod(0.055, 0.065, 0.11, 14), { color: 0x1f2430, roughness: 0.5 }, [0, 0.4, 0], [0, 0, 0], paintTube)
  painter.add(turned([[0, 0], [0.2, 0], [0.23, 0.36], [0.21, 0.36], [0.19, 0.05], [0, 0.05]], 24), { color: 0x8d949e, metalness: 0.7, roughness: 0.4, isDoubleSided: true }, [0.5, 4.37, 0.1])
  let capping = 0
  let rest = 0
  painter.update = (dt, time, lit) => {
    rest = Math.max(0, rest - dt)
    // Every now and then the tube is closed again, carefully.
    const isResting = rest > 0 || time % 17 > 12.5
    capping += ((isResting ? 1 : 0) - capping) * (1 - Math.exp(-dt * 3))
    const sweep = Math.sin(time * 2.3) * (1 - capping)
    brushArm.rotation.set(-0.5 + sweep * 0.32 + capping * 1.15, 0.1 + Math.sin(time * 1.15) * 0.2 * (1 - capping), 0)
    tubeArm.rotation.set(0.35 - capping * 0.75, -0.25 * capping, 0)
    cap.position.y = 0.4 + (1 - capping) * 0.05
    cap.visible = capping > 0.5
    figure.rotation.z = sweep * 0.025
    canvas.uWet.value = 1 - capping
    // The painting always comes a little late.
    const goal = lit > 0.3 ? edge + Math.sin(time * 0.21) * 0.5 : -60
    canvas.uEdge.value += (goal - canvas.uEdge.value) * (1 - Math.exp(-dt * (goal < -50 ? 2 : 1.1)))
    if (goal > -50 && canvas.uEdge.value < -30) canvas.uEdge.value = -30
  }
  painter.touch = () => ((rest = 3), setTimeout(playNoise, 700, { frequency: 1500, duration: 0.05, gain: 0.5, q: 3 }))

  // Where everything stands, for a wide window or for a tall one

  let edge = 0
  const reaches = new Map([...world.things.values()].map((thing) => [thing.key, thing.reveal.uReach.value]))
  const ray = new THREE.Vector3()
  const place = (thing: Thing, at: THREE.Vector3, size: number): void => {
    thing.group.position.copy(at)
    thing.group.scale.setScalar(size)
    thing.reveal.uReach.value = reaches.get(thing.key)! * size
  }
  let shape = ""
  const arrange = (): void => {
    const next = innerWidth < innerHeight ? "tall" : "wide"
    if (next === shape) return
    shape = next
    const isTall = next === "tall"
    const { position, target } = world.view
    position.set(0, isTall ? 8 : 6.5, isTall ? 20 : 17)
    target.set(0, 3.4, 0)
    const ahead = target.clone().sub(position).normalize()
    const side = ahead.clone().cross(UP).normalize()
    const up = side.clone().cross(ahead)
    const lookAt = (x: number, y: number): THREE.Vector3 => ray.copy(ahead).addScaledVector(side, x * HALF * (isTall ? TALL : WIDE)).addScaledVector(up, y * HALF)
    for (const [key, { [next]: spot }] of Object.entries(LAYOUT)) {
      const way = lookAt(spot.x, spot.y)
      place(world.things.get(key)!, way.multiplyScalar(spot.depth ?? -position.y / way.y).add(position), spot.size)
    }
    const way = lookAt(isTall ? 0.62 : 0.3, 0.1)
    way.multiplyScalar((-20 - position.z) / way.z).add(position).setY(rise(-20))
    place(painter, way, isTall ? 0.5 : 0.84)
    edge = way.x - (isTall ? 1.2 : 1.9)
    sign.scale.setScalar(isTall ? 0.46 : 0.93)
    // From the top of the cabinet to the lamp that hangs above the players.
    const { group: origin } = server
    const size = origin.scale.x
    const over = game.group.position.clone().setY(isTall ? 2.9 : 4.55).sub(origin.position).divideScalar(size)
    lamp.position.copy(over)
    lamp.scale.setScalar(isTall ? 1 : 1.05)
    const hook: Vec = [over.x + 0.05, over.y + 0.9, over.z]
    const built = createWire([[-0.2, CH + 0.2, 0], [-0.35, CH + 0.75, 0], [over.x * 0.28, CH + 0.35, over.z * 0.28], [over.x * 0.66, over.y + 1, over.z * 0.66], hook, [over.x, over.y + 0.5, over.z], [over.x, over.y + 0.24, over.z]], 0.032, 6, 110)
    wire.geometry.dispose()
    wire.geometry = built.geometry
    for (const twin of wire.children) if (twin instanceof THREE.Mesh) twin.geometry = built.geometry
    wireLength = built.length
  }
  arrange()
  // The more that has been named, the more of the set comes on.
  let day = 0
  world.update = (dt, time) => {
    arrange()
    time0.value = time
    let sum = 0
    for (const { lit } of world.things.values()) sum += lit
    day += (sum / world.things.size - day) * (1 - Math.exp(-dt * 1.5))
    day0.value = day
    world.common.uEverywhere.value = 0.04 + day * 0.34
  }
  return world
}

export const place: PlaceModule = { names, line: t("De ce côté-ci, tout est écrit à l’envers.\nEt rien n’est vraiment fini.", "On this side, everything is written backwards.\nAnd nothing is quite finished."), build }
