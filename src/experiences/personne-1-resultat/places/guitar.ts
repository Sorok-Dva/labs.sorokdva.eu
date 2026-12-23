import * as THREE from "three"
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js"
import { t } from "../../../shared/i18n.ts"
import { createRandom } from "../../../shared/random.ts"
import { playNoise, playTone } from "../../../shared/sound.ts"
import { ball, box, grain, mould, paint, placeAt, rod, slab, tube, turned, type Vec, World } from "../kit.ts"
import { type Name, name, type PlaceModule } from "../places.ts"

const MEMORY = { isMemory: true }
const names: readonly Name[] = [
  name("strings", t("cordes,corde,corde de guitare", "strings,string,guitar string"), t("Le son est beaucoup trop grave pour venir d’un instrument aussi petit. Il passe sous la porte et déplace les étoiles.", "The sound is far too low to come from such a small instrument. It slips under the door and moves the stars."), MEMORY),
  name("rosette", t("rosace,trou,ouïe,ouverture,rond", "sound hole,hole,rosette,opening,circle"), t("Vue d’ici, toute la pièce tient dans un rond.", "Seen from here, the whole room fits in a circle.")),
  name("pick", t("médiator,plectre,pick", "pick,plectrum,guitar pick"), t("Un triangle de plastique tombe dans la caisse. Par le trou, on aperçoit des gradins.", "A plastic triangle falls into the sound box. Through the hole, you can make out rows of seats."), MEMORY),
  name("braces", t("poutres,barrage,charpente,baguettes,bois", "beams,braces,bracing,struts,wood"), t("Sans elles, tout s’ouvrirait en deux. De dehors, on ne les voit jamais.", "Without them, everything would split in two. From outside, you never see them."), MEMORY),
  name("label", t("étiquette,marque,luthier", "label,maker,brand"), t("Le luthier a écrit une date. Dessous, au crayon, quelqu’un a ajouté trois accords.", "The maker wrote a date. Below it, in pencil, somebody added three chords."), MEMORY),
  name("score", t("partition,feuille,notes,musique", "sheet music,score,notes,music"), t("La dernière page manque. Depuis, le morceau ne finit jamais de la même façon.", "The last page is missing. Since then, the piece never ends the same way twice."), MEMORY),
  name("spider", t("araignée,toile,toile d’araignée", "spider,web,cobweb"), t("Elle a accordé la sienne en mi.", "She tuned hers to E.")),
  name("dust", t("poussière,sciure,poussières", "dust,sawdust,speck"), t("Elle danse sur les graves.", "It dances to the low notes."), { isVague: true }),
]

/** The six strings, from the lowest to the highest. */
const NOTES = [82.41, 110, 146.83, 196, 246.94, 329.63]
const PICKING = [0, 3, 4, 5, 4, 3, 1, 3, 4, 5, 4, 3, 2, 3, 4, 5]
/** Where the plate faces the inside, and the hole in it. */
const PLATE = -2.9
const [HOLE_Y, HOLE] = [4.3, 1.8]
/** Half of the outline of the guitar, from the ground up. */
const SIDE: [number, number][] = [[0, 0], [2.5, 0.03], [5.2, 0.28], [7.4, 1.05], [8.1, 2.7], [7.4, 4.7], [6.4, 6.6], [6, 8.3], [6.3, 10], [7, 12], [7.5, 16], [7.6, 24]]

const circle = (x: number, y: number, radius: number, steps = 90): [number, number][] => Array.from({ length: steps }, (_, i) => [x + Math.cos((i / steps) * Math.PI * 2) * radius, y + Math.sin((i / steps) * Math.PI * 2) * radius])

/** Inside the sound box of the guitar. */
function build(): World {
  const world = new World()
  Object.assign(world.view, { fov: 50, sway: 1.5, wide: 1.36, tall: 1.56, near: 0.1, far: 120 })
  world.view.position.set(0, 5.5, 9)
  world.view.target.set(0, 3.2, -3)
  world.bloom = 0.3
  const fibre = grain(83, 60, 3)
  /** Planed wood whose fibres run from left to right, or from top to bottom. */
  const timber = (seed: number, light: string, vein: string, isUpright = false): THREE.CanvasTexture => paint(1024, 1024, (c) => {
    const r = createRandom(seed)
    if (isUpright) c.setTransform(0, 1, 1, 0, 0, 0)
    c.fillStyle = light
    c.fillRect(0, 0, 1024, 1024)
    for (let i = 0; i < 16; i++) (c.fillStyle = `rgba(${r() < 0.5 ? "255,226,160" : "120,56,14"},${r() * 0.12})`), c.fillRect(0, r() * 1024, 1024, 20 + r() * 110)
    for (let y = 0; y < 1024; y += 5 + r() * 13) {
      const [phase, sway] = [r() * 6, 1 + r() * 3]
      c.strokeStyle = `rgba(${vein},${0.16 + r() * 0.42})`
      c.lineWidth = 0.7 + r() * 2.2
      c.beginPath()
      for (let x = -8; x <= 1032; x += 32) c.lineTo(x, y + Math.sin(x * 0.006 + phase) * sway)
      c.stroke()
    }
    for (let i = 0; i < 2600; i++) (c.fillStyle = `rgba(${vein},${r() * 0.2})`), c.fillRect(r() * 1024, r() * 1024, 8 + r() * 40, 1)
  })
  const spruceWood = timber(5, "#eab869", "140,74,22")
  const uprightWood = timber(6, "#e6b263", "140,74,22", true)
  const honeyWood = timber(7, "#c97a34", "92,36,10")
  const repeated = (x: number, y: number, turn = 0, wood: THREE.Texture = spruceWood): THREE.Texture => {
    const copy = wood.clone()
    copy.wrapS = copy.wrapT = THREE.MirroredRepeatWrapping
    copy.repeat.set(x, y)
    copy.rotation = turn
    copy.needsUpdate = true
    return copy
  }

  // The box

  const rim = new THREE.CatmullRomCurve3([...SIDE.slice(1).reverse().map(([x, y]) => new THREE.Vector3(-x, y, 0)), ...SIDE.map(([x, y]) => new THREE.Vector3(x, y, 0))])
  const outline = rim.getSpacedPoints(220).map(({ x, y }): [number, number] => [x, y])
  const plate = world.set(slab(outline, 0.2, 0, [circle(0, HOLE_Y, HOLE)]), { color: 0xffffff, map: repeated(0.13, 0.13, 0, uprightWood), bump: fibre, bumpScale: 0.3, roughness: 0.62 }, [0, 0, PLATE - 0.2])
  plate.castShadow = true
  const [along, deep] = [250, 24]
  const ribs = new THREE.PlaneGeometry(1, 1, along, deep)
  const at = new THREE.Vector3()
  mould(ribs, (p) => {
    rim.getPointAt(Math.min(1, Math.max(0, p.x + 0.5)), at)
    p.set(at.x, at.y, PLATE + (0.5 - p.y) * 70)
  })
  world.set(ribs, { color: 0xffffff, map: repeated(8, 8, 0, honeyWood), bump: fibre, bumpScale: 0.4, roughness: 0.42, isDoubleSided: true })
  // The notched lining that glues the plate to the sides, and the strips that keep the sides from cracking.
  const lining: THREE.Matrix4[] = []
  const strips: THREE.Matrix4[] = []
  const tangent = new THREE.Vector3()
  const blocks = Math.round(rim.getLength() / 0.33)
  for (let i = 0; i < blocks; i++) {
    const u = 0.01 + (i / (blocks - 1)) * 0.98
    rim.getPointAt(u, at)
    rim.getTangentAt(u, tangent)
    const angle = Math.atan2(tangent.y, tangent.x)
    const inward = new THREE.Vector3(-tangent.y, tangent.x, 0)
    lining.push(placeAt([at.x + inward.x * 0.13, at.y + inward.y * 0.13, PLATE + 0.17], [0, 0, angle]))
    if (i % 9 === 4) strips.push(placeAt([at.x + inward.x * 0.03, at.y + inward.y * 0.03, PLATE + 14], [0, 0, angle]))
  }
  for (const [geometry, places, color] of [[box(0.24, 0.3, 0.34, 0.03), lining, 0xffe2b4], [box(0.5, 0.09, 27, 0.03), strips, 0xf2c488]] as const) {
    const mesh = new THREE.InstancedMesh(geometry, world.matter({ color, map: repeated(0.4, 0.4), roughness: 0.6 }), places.length)
    places.forEach((matrix, i) => mesh.setMatrixAt(i, matrix))
    mesh.receiveShadow = true
    world.scene.add(mesh)
    world.ink(mesh, 1)
  }

  // Light

  world.scene.add(new THREE.HemisphereLight(0xffd49a, 0x6b3413, 0.62))
  const glow = new THREE.PointLight(0xffb060, 26, 40, 1.4)
  glow.position.set(0, 7.5, 6)
  world.scene.add(glow)
  const ray = new THREE.SpotLight(0xffe9c4, 0, 40, 0.2, 0.3, 0.6)
  ray.position.set(1.4, 16.7, -8.5)
  ray.target.position.set(-0.49, 0, -0.94)
  ray.castShadow = true
  ray.shadow.mapSize.set(2048, 2048)
  ray.shadow.camera.near = 4
  ray.shadow.bias = -0.0006
  ray.shadow.normalBias = 0.02
  world.scene.add(ray, ray.target)

  // The hole, and the room behind it

  const target = new THREE.WebGLRenderTarget(900, 900, { type: THREE.HalfFloatType, samples: 4 })
  const eye = new THREE.PerspectiveCamera(74, 1, 0.02, 80)
  eye.position.set(3.4, 1.7, 3.1)
  eye.lookAt(-0.75, 1.75, -2.2)
  eye.updateMatrixWorld()
  world.feeds.push({ of: "room", camera: eye, target })
  const beyond = { tRoom: { value: target.texture }, uLit: { value: 0 }, uStands: { value: 0 }, uTime: { value: 0 } }
  const view = new THREE.ShaderMaterial({
    uniforms: beyond,
    vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    // Bent a little, as in the bottom of a glass, so that the whole room fits.
    fragmentShader: `varying vec2 vUv; uniform sampler2D tRoom; uniform float uLit, uStands, uTime;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
// Rows of seats in the dark, with a few lights held up.
vec3 stands(vec2 p) { float bowl = p.y + 0.5 - p.x * p.x * 0.45; float row = floor(bowl * 11.0); vec2 seat = vec2(p.x * (15.0 - row * 0.6) + row * 0.5, bowl * 11.0); vec2 f = fract(seat) - 0.5; float who = hash(vec2(floor(seat.x), row));
  float inside = step(0.0, bowl) * step(bowl, 1.05); float head = smoothstep(0.3, 0.2, length((f - vec2(0.0, 0.05)) * vec2(1.0, 1.15))); float light = smoothstep(0.2, 0.0, length(f - vec2(0.2, 0.25))) * step(0.72, who) * (0.6 + 0.4 * sin(uTime * 2.0 + who * 40.0));
  vec3 color = mix(vec3(0.007, 0.006, 0.013), vec3(0.075, 0.042, 0.05), fract(bowl * 11.0)) * (1.1 - bowl * 0.6); color = mix(color, vec3(0.002, 0.002, 0.005), head * step(0.12, who)); return (color + vec3(1.6, 1.25, 0.8) * light) * inside + vec3(0.003, 0.003, 0.012); }
void main() { vec2 p = (vUv - 0.5) * 2.0; float r = length(p); vec2 q = p * (0.98 + 0.42 * r * r) * 0.5 + 0.5; vec3 room = texture2D(tRoom, clamp(q, 0.0, 1.0)).rgb * step(max(abs(q.x - 0.5), abs(q.y - 0.5)), 0.5);
  room = mix(room, stands(p), uStands);
  gl_FragColor = vec4(room * (0.3 + 1.25 * uLit) + vec3(0.07, 0.052, 0.03) * (0.16 + uLit * 0.6) * (1.2 - r), 1.0); }`,
  })
  world.set(new THREE.CircleGeometry(3.2, 60), view, [0, 4, -7]).receiveShadow = false

  const rosette = world.thing("rosette", { at: [0, HOLE_Y, PLATE], pool: 5, reach: 3.4, anchor: [-1.75, -1.75, 0.2], heart: [0, 0, 0.2] })
  const mosaic = paint(2048, 128, (c) => {
    const tones = ["#2a130a", "#e8c98c", "#8c3a1e", "#3d6b62", "#e8c98c", "#5a2412"]
    c.fillStyle = "#2a130a"
    c.fillRect(0, 0, 2048, 128)
    for (let i = 0; i < 64; i++) for (let row = 0; row < 4; row++) {
      c.fillStyle = tones[(i + row * 2) % 6]
      c.beginPath()
      const [x, y] = [i * 32 + 16, 28 + row * 24]
      c.moveTo(x, y - 12)
      c.lineTo(x + 14, y)
      c.lineTo(x, y + 12)
      c.lineTo(x - 14, y)
      c.fill()
    }
    c.fillStyle = "#e8c98c"
    for (const y of [4, 118]) c.fillRect(0, y, 2048, 6)
  })
  const inlay = new THREE.RingGeometry(HOLE + 0.02, HOLE + 0.3, 120, 1)
  const { uv, position } = inlay.attributes
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (i % 121) / 120, Math.hypot(position.getX(i), position.getY(i)) > HOLE + 0.15 ? 1 : 0)
  rosette.add(inlay, { color: 0xffffff, map: mosaic, roughness: 0.4 }, [0, 0, 0.03])
  rosette.add(turned([[HOLE + 0.02, -0.24], [HOLE - 0.02, -0.2], [HOLE - 0.02, 0.03], [HOLE + 0.02, 0.06]], 120), { color: 0xf3cf92, map: repeated(4, 0.2), roughness: 0.5, isDoubleSided: true }, [0, 0, 0], [Math.PI / 2, 0, 0])
  rosette.add(new THREE.TorusGeometry(HOLE + 0.31, 0.035, 8, 120), { color: 0x3a1a0c, roughness: 0.4 }, [0, 0, 0.03])
  // What comes in through the hole.
  const shaft = { uLit: { value: 0 }, uTime: { value: 0 } }
  const lean = new THREE.Vector3().subVectors(ray.target.position, ray.position).normalize()
  const length = 6.6
  const cone = mould(new THREE.CylinderGeometry(1, 1, 1, 64, 1, true), (p) => {
    const down = (0.5 - p.y) * length
    p.set(p.x * HOLE * 0.97 + lean.x * down, p.z * HOLE * 0.97 + lean.y * down, lean.z * down)
  })
  rosette.add(cone, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: shaft,
    vertexShader: "varying vec2 vUv; varying vec3 vN, vV; void main() { vUv = uv; vec4 v = modelViewMatrix * vec4(position, 1.0); vV = v.xyz; vN = normalMatrix * normal; gl_Position = projectionMatrix * v; }",
    fragmentShader: "varying vec2 vUv; varying vec3 vN, vV; uniform float uLit, uTime; void main() { float soft = pow(abs(dot(normalize(vN), normalize(vV))), 1.4); gl_FragColor = vec4(vec3(1.0, 0.8, 0.5) * soft * uLit * 0.085 * smoothstep(0.0, 0.85, vUv.y) * (0.92 + 0.08 * sin(uTime * 0.7)), 1.0); }",
  }), [0, 0, -0.1])
  rosette.update = (_, time, lit) => {
    shaft.uTime.value = beyond.uTime.value = time
    shaft.uLit.value = beyond.uLit.value = lit
    ray.intensity = 1.5 + lit * 30
  }

  const strings = world.thing("strings", { at: [0, HOLE_Y, PLATE - 0.72], pool: 2.4, reach: 3.6, anchor: [0, 0.1, 0.3], heart: [0, 0, 0.3] })
  const [span, steps] = [6.4, 44]
  const threads = NOTES.map((_, i) => {
    const radius = 0.062 - i * 0.0072
    const geometry = new THREE.CylinderGeometry(radius, radius, span, 9, steps)
    const wound = paint(8, 64, (c) => {
      c.fillStyle = "#fff"
      c.fillRect(0, 0, 8, 64)
      c.fillStyle = "#7a6a50"
      for (let y = 0; y < 64; y += 16) c.fillRect(0, y, 8, 6)
    })
    wound.repeat.set(1, 26)
    const mesh = strings.add(geometry, { color: i < 3 ? 0xd9a05a : 0xe8edf2, map: i < 3 ? wound : undefined, metalness: i < 3 ? 0.75 : 0.9, roughness: 0.26 }, [1.02 - i * 0.408, 0, 0])
    const rest = Float32Array.from(geometry.attributes.position.array)
    return { geometry, rest, mesh, swing: 0, isStill: true }
  })
  const pluck = (i: number, strength = 1): void => {
    threads[i].swing = strength
    playTone({ frequency: NOTES[i], duration: 3.2, gain: 0.3 * strength, type: "triangle" })
    playTone({ frequency: NOTES[i] * 2, duration: 1.6, gain: 0.08 * strength })
    playNoise({ frequency: 2600, duration: 0.03, gain: 0.25 * strength, q: 1 })
  }
  let picked = -1
  strings.touch = () => {
    // The first time, all of them.
    if (picked < 0) NOTES.forEach((_, i) => setTimeout(pluck, i * 70, i, 0.8))
    else pluck(PICKING[picked % PICKING.length])
    picked++
  }
  strings.update = (dt, time) => {
    for (const [i, thread] of threads.entries()) {
      thread.swing *= Math.exp(-dt * (1 + i * 0.16))
      if (thread.swing < 0.004 && thread.isStill) continue
      thread.isStill = thread.swing < 0.004
      const { position: points } = thread.geometry.attributes
      const [slow, fast] = [Math.sin(time * (46 + i * 7)), Math.sin(time * (83 + i * 11))]
      for (let k = 0; k < points.count; k++) {
        const u = thread.rest[k * 3 + 1] / span + 0.5
        const bend = thread.isStill ? 0 : thread.swing * (Math.sin(u * Math.PI) * slow * 0.2 + Math.sin(u * Math.PI * 3) * fast * 0.03)
        points.setX(k, thread.rest[k * 3] + bend)
      }
      points.needsUpdate = true
    }
  }

  // What holds the plate

  const braces = world.thing("braces", { at: [0, 0, PLATE], pool: 3.4, reach: 9.5, anchor: [3.05, 3.5, 0.6], heart: [0, 1.4, 0.4] })
  const spruce = { color: 0xfff0cf, map: repeated(1.4, 0.14), roughness: 0.6 }
  const brace = (from: [number, number], to: [number, number], wide: number, tall: number): void => {
    const [dx, dy] = [to[0] - from[0], to[1] - from[1]]
    const size = Math.hypot(dx, dy)
    const bar = mould(new THREE.BoxGeometry(size, wide, tall, 40, 1, 2), (p) => {
      const u = p.x / size + 0.5
      // Scalloped: thinner towards its ends.
      const belly = Math.min(1, Math.sin(Math.min(1, u * 5) * Math.PI * 0.5) * Math.sin(Math.min(1, (1 - u) * 5) * Math.PI * 0.5) + 0.22)
      const height = (p.z / tall + 0.5) * belly
      p.z = height * tall
      p.y *= 1 - height * 0.34
    })
    braces.add(bar, spruce, [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, 0], [0, 0, Math.atan2(dy, dx)])
  }
  for (const side of [-1, 1]) {
    brace([side * -1.35, -0.04], [side * 5.3, 6.42], 0.34, side < 0 ? 0.62 : 0.6)
    brace([side * 2.62, 3.72], [side * 7.5, 2.75], 0.26, 0.42)
    brace([side * 1.12, 2.1], [side * 4.4, 0.32], 0.2, 0.34)
  }
  brace([-5.65, 6.52], [5.65, 6.52], 0.36, 0.6)

  // What has ended up in there

  const label = world.thing("label", { at: [-5.68, 4.42, PLATE + 0.03], pool: 2.4, reach: 2.4, anchor: [0, -1.02, 0.2], heart: [0, 0, 0.1] })
  const paper = paint(1024, 720, (c) => {
    const r = createRandom(19)
    c.fillStyle = "#ead9ae"
    c.fillRect(0, 0, 1024, 720)
    for (let i = 0; i < 900; i++) (c.fillStyle = `rgba(110,70,20,${r() * 0.07})`), c.fillRect(r() * 1024, r() * 720, r() * 90, 2)
    const stain = c.createRadialGradient(850, 640, 40, 850, 640, 330)
    stain.addColorStop(0, "rgba(130,80,25,.3)")
    stain.addColorStop(1, "rgba(130,80,25,0)")
    c.fillStyle = stain
    c.fillRect(0, 0, 1024, 720)
    c.strokeStyle = "#7a2a1a"
    for (const [inset, width] of [[34, 7], [50, 2]]) (c.lineWidth = width), c.strokeRect(inset, inset, 1024 - inset * 2, 720 - inset * 2)
    c.fillStyle = "#3a2010"
    c.textAlign = "center"
    c.font = "italic 500 92px Georgia, serif"
    c.fillText(t("12 juin 1974", "12 June 1974"), 512, 196)
    c.font = "500 40px Georgia, serif"
    c.fillText("No 42", 512, 276)
    c.fillStyle = "rgba(60,60,66,.85)"
    c.font = "italic 500 60px Georgia, serif"
    for (const [i, chord] of ["Am", "F", "E"].entries()) c.fillText(chord, 256 + i * 256, 390)
  })
  const sheet = (width: number, height: number, curl: number): THREE.BufferGeometry => mould(new THREE.PlaneGeometry(width, height, 26, 20), (p) => (p.z += Math.max(0, p.x / width - p.y / height - 0.55) ** 1.6 * curl + Math.sin(p.x * 2.4) * 0.012))
  label.add(sheet(2.35, 1.65, 1.5), { color: 0xffffff, map: paper, roughness: 0.95, isDoubleSided: true }, [0, 0, 0.02])
  // Three chords, in pencil.
  const pencil = { color: 0x4a4a52, roughness: 0.7 }
  for (const [i, dots] of [[[1, 0], [2, 1], [3, 1]], [[0, 0], [1, 0], [3, 1], [2, 2]], [[2, 0], [3, 1], [4, 1]]].entries()) {
    const x = (i - 1) * 0.587
    for (let k = 0; k < 4; k++) label.add(rod(0.0075, 0.0075, 0.42, 5), pencil, [x - 0.165 + k * 0.11, -0.4, 0.045])
    for (let k = 0; k < 4; k++) label.add(rod(k ? 0.0075 : 0.014, k ? 0.0075 : 0.014, 0.35, 5), pencil, [x, -0.19 - k * 0.14, 0.045], [0, 0, Math.PI / 2])
    for (const [string, fret] of dots) label.add(rod(0.036, 0.036, 0.02, 14), pencil, [x - 0.165 + Math.min(3, string) * 0.11, -0.26 - fret * 0.14, 0.05], [Math.PI / 2, 0, 0])
  }

  const pick = world.thing("pick", { at: [-3.75, 0.12, -1.75], turn: 0.24, pool: 2, reach: 2.4, anchor: [0, -0.16, 0.5], heart: [0, 0.8, 0] })
  const tortoise = paint(512, 512, (c) => {
    const r = createRandom(8)
    c.fillStyle = "#d9862a"
    c.fillRect(0, 0, 512, 512)
    for (let i = 0; i < 90; i++) {
      const [x, y, size] = [r() * 512, r() * 512, 20 + r() * 70]
      const blot = c.createRadialGradient(x, y, 2, x, y, size)
      blot.addColorStop(0, `rgba(50,14,4,${0.45 + r() * 0.4})`)
      blot.addColorStop(1, "rgba(60,18,6,0)")
      c.fillStyle = blot
      c.fillRect(x - size, y - size, size * 2, size * 2)
    }
  })
  const drop = new THREE.SplineCurve([[0, 0], [0.16, 0.1], [0.42, 0.58], [0.68, 1.12], [0.72, 1.42], [0.5, 1.6], [0, 1.66], [-0.5, 1.6], [-0.72, 1.42], [-0.68, 1.12], [-0.42, 0.58], [-0.16, 0.1], [0, 0]].map(([x, y]) => new THREE.Vector2(x, y)))
  tortoise.repeat.set(0.6, 0.6)
  const shard = new THREE.Group()
  pick.group.add(shard)
  pick.add(slab(drop.getPoints(90).slice(0, -1).map(({ x, y }): [number, number] => [x, y]), 0.05, 0.035), { color: 0xffffff, map: tortoise, roughness: 0.4 }, [0, 0.03, 0], [0, 0, 0], shard)
  pick.add(new THREE.TorusGeometry(0.27, 0.014, 6, 50), { color: 0xf0c070, roughness: 0.3 }, [0, 1.14, 0.09], [0, 0, 0], shard)
  const emblem = paint(256, 256, (c) => {
    c.fillStyle = "#f0c070"
    c.font = "700 170px 'Space Grotesk Variable', sans-serif"
    c.textAlign = "center"
    c.textBaseline = "middle"
    c.fillText("42", 128, 138)
  })
  const stamped = pick.matter({ color: 0xffffff, map: emblem, roughness: 0.3 })
  Object.assign(stamped, { transparent: true, depthWrite: false })
  pick.add(new THREE.PlaneGeometry(0.4, 0.4), stamped, [0, 1.14, 0.092], [0, 0, 0], shard)
  const fall = { since: 9 }
  pick.touch = () => {
    fall.since = 0
    setTimeout(playNoise, 430, { frequency: 2900, duration: 0.05, gain: 0.7, q: 4 })
    setTimeout(playNoise, 760, { frequency: 2500, duration: 0.04, gain: 0.4, q: 4 })
  }
  pick.update = (dt) => {
    // It falls in through the hole, bounces, then leans against the plate.
    fall.since += dt
    const { since } = fall
    beyond.uStands.value = THREE.MathUtils.smoothstep(since, 0.5, 1.4) * (1 - THREE.MathUtils.smoothstep(since, 6, 8.5))
    const u = Math.min(1, since / 0.43)
    const v = Math.min(1, Math.max(0, since - 0.43) / 0.33)
    shard.position.set((1 - u) * 3.2, (1 - u * u) * 4 + Math.sin(v * Math.PI) * 0.5, (1 - u) * -0.6)
    const rock = since > 0.76 ? Math.exp(-(since - 0.76) * 3) * Math.sin((since - 0.76) * 13) * 0.16 : 0
    shard.rotation.set(-0.34 + (1 - u) * 2.4 + rock * 0.5, (1 - u) * 3, 0.1 + (1 - u) * 5 + Math.sin(v * Math.PI) * 0.7 + rock)
  }

  const score = world.thing("score", { at: [3.85, 0.1, -1.55], turn: -0.26, pool: 2.4, reach: 2.9, anchor: [0, -0.14, 0.8], heart: [0, 1, 0] })
  const vellum = { color: 0xf3e8ca, bump: fibre, bumpScale: 0.3, roughness: 0.95, isDoubleSided: true }
  const pages = [-1, 1].map((side) => {
    const leaf = new THREE.Group()
    leaf.rotation.set(-0.2, side * -0.3, 0)
    score.group.add(leaf)
    score.add(mould(new THREE.PlaneGeometry(1.38, 1.95, 30, 20), (p) => {
      // The last page has been torn off: only a strip of it is left.
      const isTorn = side > 0 && p.x > 0.16
      if (isTorn) p.x = 0.16 + (p.x - 0.16) * 0.06 + Math.sin(p.y * 9) * 0.05 + Math.sin(p.y * 23) * 0.03
      p.x += side * 0.69
      p.z = Math.sin((Math.abs(p.x) / 1.38) * Math.PI) * 0.13
    }), vellum, [0, 0.98, 0], [0, 0, 0], leaf)
    return leaf
  })
  const ink = { color: 0x1d1712, roughness: 0.7 }
  const bulge = (x: number): number => Math.sin((Math.abs(x) / 1.38) * Math.PI) * 0.13 + 0.012
  const notes = createRandom(64)
  for (const [k, side] of [-1, 1].entries()) for (let row = 0; row < 3; row++) {
    const base = 0.4 + row * 0.6
    const end = side < 0 ? 1.28 : 0.72
    for (let line = 0; line < 5; line++) score.add(tube(Array.from({ length: 7 }, (_, i): Vec => {
      const x = side * (0.1 + (i / 6) * (end - 0.1))
      return [x, base + line * 0.068, bulge(x)]
    }), 0.0055, 4, 12), ink, [0, 0, 0], [0, 0, 0], pages[k])
    let last: Vec | null = null
    for (let x = 0.26; x < end - 0.06; x += 0.17) {
      const [px, py] = [side * x, base + Math.round(notes() * 7) * 0.034]
      score.add(mould(ball(0.042, 12), (p) => p.set(p.x * 1.15, p.y * 0.78, p.z * 0.4)), ink, [px, py, bulge(px) + 0.012], [0, 0, 0.35], pages[k])
      score.add(rod(0.008, 0.008, 0.23, 5), ink, [px + 0.04, py + 0.115, bulge(px) + 0.012], [0, 0, 0], pages[k])
      const top: Vec = [px + 0.04, py + 0.23, bulge(px) + 0.012]
      if (last && notes() < 0.55) {
        score.add(tube([last, top], 0.017, 5, 2), ink, [0, 0, 0], [0, 0, 0], pages[k])
        last = null
      } else last = top
    }
  }
  score.update = (_, time) => pages.forEach((leaf, i) => (leaf.rotation.y = (i ? -1 : 1) * (0.3 + Math.sin(time * 0.7 + i) * 0.025)))
  score.touch = () => playNoise({ frequency: 3400, duration: 0.3, gain: 0.3, q: 0.6 })

  const spider = world.thing("spider", { at: [5.72, 4.7, PLATE + 0.55], pool: 2.2, reach: 2.2, anchor: [0, -1.6, 0.2], heart: [0, 0, 0.1] })
  const web = createRandom(91)
  const spokes = Array.from({ length: 13 }, (_, i) => {
    const angle = ((i + (web() - 0.5) * 0.5) / 13) * Math.PI * 2
    return { angle, size: 1.3 + web() * 0.22 }
  })
  const silk: THREE.BufferGeometry[] = spokes.map(({ angle, size }) => tube([[0, 0, 0], [Math.cos(angle) * size, Math.sin(angle) * size, 0]], 0.0085, 4, 1))
  for (let turn = 1; turn < 9; turn++) spokes.forEach((spoke, i) => {
    const next = spokes[(i + 1) % spokes.length]
    const [r, s] = [0.14 * (turn + i / 13), 0.14 * (turn + (i + 1) / 13)]
    const [from, to]: [Vec, Vec] = [[Math.cos(spoke.angle) * r, Math.sin(spoke.angle) * r, 0], [Math.cos(next.angle) * s, Math.sin(next.angle) * s, 0]]
    // Each thread sags a little towards the middle.
    silk.push(tube([from, [(from[0] + to[0]) * 0.475, (from[1] + to[1]) * 0.475 - 0.008, 0], to], 0.006, 4, 4))
  })
  const net = new THREE.Group()
  spider.group.add(net)
  spider.add(mergeGeometries(silk)!, { color: 0xeef3f8, roughness: 0.4, emissive: 0xdfe8f2, glow: 0.22 }, [0, 0, 0], [0, 0, 0], net)
  const animal = new THREE.Group()
  net.add(animal)
  const fur = { color: 0x3a2a22, bump: fibre, roughness: 0.8 }
  spider.add(mould(ball(0.17, 24), (p) => p.set(p.x, p.y * 1.3, p.z * 0.95)), fur, [0, 0.17, 0.11], [0, 0, 0], animal)
  spider.add(mould(ball(0.105, 20), (p) => p.set(p.x, p.y * 1.15, p.z * 0.8)), { ...fur, color: 0x5a3d2c }, [0, -0.09, 0.09], [0, 0, 0], animal)
  spider.add(slab([[0, -0.1], [0.028, -0.03], [0.1, 0], [0.028, 0.03], [0, 0.1], [-0.028, 0.03], [-0.1, 0], [-0.028, -0.03]], 0.01, 0.003), { color: 0xe8c98c, roughness: 0.6 }, [0, 0.18, 0.255], [0, 0, 0], animal)
  for (const side of [-1, 1]) {
    spider.add(ball(0.02, 10), { color: 0x0a0808, roughness: 0.05 }, [side * 0.035, -0.18, 0.145], [0, 0, 0], animal)
    for (const [reach, lift] of [[0.34, -0.42], [0.46, -0.2], [0.45, 0.1], [0.36, 0.42]]) spider.add(tube([[side * 0.07, -0.08 + lift * 0.1, 0.09], [side * reach * 0.55, lift * 0.62 - 0.04, 0.24], [side * reach, lift - 0.04, 0.02]], 0.014, 6), fur, [0, 0, 0], [0, 0, 0], animal)
  }
  let shake = 0
  spider.touch = () => {
    shake = 1
    playTone({ frequency: 659.26, duration: 1.8, gain: 0.16 })
  }
  spider.update = (dt, time) => {
    shake *= Math.exp(-dt * 2.4)
    net.position.z = Math.sin(time * 38) * shake * 0.06
    net.rotation.set(Math.sin(time * 0.8) * 0.03, Math.sin(time * 31) * shake * 0.05, 0)
    animal.position.set(Math.sin(time * 0.23) * 0.24, Math.sin(time * 0.31) * 0.2, 0)
    animal.rotation.z = Math.sin(time * 0.4) * 0.3
  }

  // Dust in the light, and the shavings that were never swept out

  const dust = world.thing("dust", { at: [0.35, 0.02, -1.35], pool: 1.6, reach: 1.8, anchor: [0, -0.05, 0.5], heart: [0, 0.3, 0] })
  const curl = createRandom(37)
  for (let i = 0; i < 9; i++) {
    const [turns, size, wide] = [1.4 + curl(), 0.13 + curl() * 0.09, 0.13 + curl() * 0.1]
    dust.add(mould(new THREE.PlaneGeometry(1, 1, 50, 2), (p) => {
      const u = p.x + 0.5
      const angle = u * turns * Math.PI * 2
      const radius = size * (0.45 + u * 0.75)
      p.set(Math.cos(angle) * radius + u * 0.12, Math.sin(angle) * radius, p.y * wide + u * 0.1)
    }), { color: 0xf2cf8f, map: repeated(1, 0.2), roughness: 0.8, isDoubleSided: true }, [(curl() - 0.5) * 1.7, 0.15 + curl() * 0.05, (curl() - 0.5) * 0.7], [0, curl() * 6, 0])
  }
  const random = createRandom(4)
  const cloud = new THREE.BufferGeometry()
  cloud.setAttribute("position", new THREE.BufferAttribute(Float32Array.from({ length: 520 * 3 }, () => random()), 3))
  const speck = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uLit: { value: 0 }, uHole: { value: new THREE.Vector4(0, HOLE_Y, PLATE, HOLE) }, uLean: { value: lean }, uDance: { value: 0 } },
    vertexShader: `uniform float uTime, uDance; uniform vec4 uHole; uniform vec3 uLean; varying float vGlint;
void main() { float down = fract(position.x + uTime * 0.008) * 6.4; float turn = position.y * 6.283 + uTime * 0.05; float away = sqrt(position.z) * uHole.w * 0.95;
  vec3 p = uHole.xyz + vec3(cos(turn) * away, sin(turn) * away, 0.0) + uLean * down;
  p += vec3(sin(uTime * 0.3 + position.y * 40.0), sin(uTime * 0.37 + position.z * 40.0), cos(uTime * 0.33 + position.x * 40.0)) * 0.14; p.y += sin(uTime * 13.0 + position.x * 50.0) * uDance * 0.12;
  vec4 v = modelViewMatrix * vec4(p, 1.0); vGlint = 0.55 + 0.45 * sin(uTime * 1.3 + position.z * 90.0); gl_PointSize = clamp(34.0 / -v.z, 1.5, 12.0) * (0.5 + fract(position.x * 91.7)); gl_Position = projectionMatrix * v; }`,
    fragmentShader: "uniform float uLit; varying float vGlint; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vec3(1.0, 0.82, 0.52) * smoothstep(1.0, 0.1, d) * vGlint * uLit, 1.0); }",
  })
  const motes = new THREE.Points(cloud, speck)
  motes.frustumCulled = false
  world.scene.add(motes)
  dust.update = (_, time, lit) => {
    speck.uniforms.uTime.value = time
    speck.uniforms.uLit.value = 0.1 + rosette.lit * 0.25 + lit * 0.65
    // It dances to the low notes.
    speck.uniforms.uDance.value = threads[0].swing + threads[1].swing * 0.7 + threads[2].swing * 0.4
  }

  let day = 0
  world.update = (dt) => {
    let sum = 0
    for (const { lit } of world.things.values()) sum += lit
    day += (sum / world.things.size - day) * (1 - Math.exp(-dt * 1.5))
    world.common.uEverywhere.value = 0.05 + day * 0.42
  }
  return world
}

export const place: PlaceModule = { names, line: t("Du bois tout autour.\nLe moindre bruit y devient une note.", "Wood all around.\nThe slightest noise becomes a note in here."), build }
