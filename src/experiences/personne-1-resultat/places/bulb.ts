import * as THREE from "three"
import { t } from "../../../shared/i18n.ts"
import { createRandom } from "../../../shared/random.ts"
import { ball, box, mould, paint, tube, turned, type Vec, World } from "../kit.ts"
import { type Context, type Name, name, type PlaceModule } from "../places.ts"
import { bulbProfile } from "./room.ts"

const RADIUS = 5

const HEAT = `
varying vec3 vLocal;
`

const MEMORY = { isMemory: true }
const names: readonly Name[] = [
  name("filament", t("filament,fil,spirale,ressort,résistance", "filament,wire,thread,coil,spring"), t("Selon le côté par lequel tu le prends, c’est une corde de guitare, un câble ou le fil d’une discussion.", "Depending on which end you take it by, it is a guitar string, a cable or the thread of a discussion."), MEMORY),
  name("stem", t("support,tige,pied,métal,crochet", "support,rod,stem,metal,hook"), t("Il tient le fil à bout de bras. Depuis l’usine.", "It has been holding the wire at arm’s length. Ever since the factory.")),
  name("glass", t("verre,vitre,ampoule,lampe,bulle,empreinte,trace", "glass,bulb,lamp,bubble,fingerprint,smudge"), t("Un demi-millimètre entre vous et la pièce. Il y a une empreinte dessus.", "Half a millimetre between you and the room. There is a fingerprint on it."), { isVague: true }),
  name("screw", t("culot,vis,douille,pas de vis", "screw,socket,thread of the screw,cap"), t("Vu d’ici, c’est un puits. Vu de la pièce, c’est le plafond.", "Seen from here, it is a well. Seen from the room, it is the ceiling.")),
  name("moth", t("papillon,papillon de nuit,insecte,mite,aile", "moth,butterfly,insect,wing"), t("Il est venu dès que vous avez éclairé.", "It came as soon as you lit something.")),
  name("string", t("ficelle,corde,cordon,interrupteur", "string,rope,cord,switch"), t("Tu peux encore tirer sur la ficelle. Le seul truc qui s’allume, c’est le mot que tu cherches.", "You can still pull the string. The only thing that lights up is the word you are looking for."), MEMORY),
  name("dust", t("poussière,mouton,poussières", "dust,dust bunny,speck"), t("Un peu de peau, un peu d’étoile.", "A little skin, a little star."), { isVague: true }),
  name("liightman", t("signature,Liightman,lightman,marque,inscription,écriture,texte", "signature,Liightman,lightman,brand,writing,text"), t("Fabriqué à partir de rien. C’est écrit dessus.", "Made out of nothing. It says so on the glass."), MEMORY),
  name("dot", t("point,point du i,point manquant", "dot,dot of the i,missing dot"), t("Le point roule le long de l’inscription. Au-dessus d’un i, une place est libre.", "The dot rolls along the inscription. Above one of the i’s, there is an empty space."), MEMORY),
  name("cursor", t("curseur,barre,reflet,clignotement", "cursor,caret,bar,reflection"), t("À chaque clignement, une fine tranche de la pièce apparaît. En regardant de près, elle a une poignée.", "With each blink, a thin slice of the room appears. Look closely and it has a handle."), MEMORY),
]

/** Inside the bulb: its glass all around, its filament overhead, and the room behind the glass. */
function build({ beyond }: Context): World {
  const world = new World()
  Object.assign(world.view, { fov: 58, sway: 1.8, isInside: true })
  world.view.position.set(0.5, -1.35, 3.95)
  world.view.target.set(0, 0.35, 0)
  world.bloom = 0.4
  world.scene.background = beyond
  world.common.uEverywhere.value = 0.05
  world.scene.add(new THREE.HemisphereLight(0xffd9a0, 0x33415e, 0.35))
  const fire = new THREE.PointLight(0xff9a3c, 10, 24, 1.5)
  fire.position.set(0, 0.45, 0.2)
  world.scene.add(fire)
  const profile = bulbProfile(RADIUS, 90)

  const glass = world.thing("glass", { pool: 0.1, reach: 14, anchor: [-3.4, -1.5, -2.6], heart: [-3.4, -1.5, -2.6] })
  const shell = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    // What is outside, against the glass, is drawn over it.
    depthWrite: false,
    uniforms: { tBeyond: { value: beyond }, uFire: { value: 0 }, uLit: { value: 0 }, uSlice: { value: 0 }, uTime: { value: 0 } },
    vertexShader: "varying vec3 vPlace; varying vec3 vOut; void main() { vPlace = position; vOut = normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `varying vec3 vPlace; varying vec3 vOut; uniform samplerCube tBeyond; uniform float uFire, uLit, uSlice, uTime;
float hash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
float noise(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y), mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z); }
void main() {
  vec3 sight = normalize(vPlace - cameraPosition); vec3 inward = -normalize(vOut);
  float grazing = pow(1.0 - abs(dot(sight, inward)), 2.5);
  // The curve of the glass gathers the whole room.
  vec3 bent = normalize(sight * vec3(1.75, 1.75, 1.0) + vec3(0.0, -0.45, 0.0) + inward * 0.5 * grazing);
  vec3 color = textureCube(tBeyond, bent).rgb * (1.0 - 0.6 * grazing);
  // The filament, mirrored by the glass.
  vec3 back = reflect(sight, inward);
  vec3 near = vec3(clamp(vPlace.x + back.x * 4.0, -1.5, 1.5), 0.45, 0.0) - vPlace;
  float glint = max(0.0, dot(back, normalize(near)));
  color += vec3(1.0, 0.5, 0.17) * (pow(glint, 700.0) * 1.1 + pow(glint, 24.0) * 0.05) * uFire;
  // Film, smears and fingerprints, which only show against the light.
  float smear = noise(vPlace * vec3(0.7, 2.2, 0.7) + noise(vPlace * 1.4) * 2.0);
  vec2 print = vec2(atan(vPlace.x, -vPlace.z), vPlace.y); vec2 finger = print - vec2(-0.75, -1.2);
  float ridge = smoothstep(0.2, 0.8, sin(length(finger * vec2(26.0, 17.0) + noise(vec3(print * 5.0, 1.0)) * 2.0) * 3.4)) * smoothstep(0.2, 0.07, length(finger * vec2(1.0, 0.72)));
  color += vec3(1.0, 0.78, 0.5) * (smear * smear * 0.05 + ridge * 0.2 * uLit) * (0.25 + uFire * 0.5) * (0.35 + uLit);
  color += vec3(1.0, 0.72, 0.42) * grazing * (0.05 + 0.25 * uLit + 0.06 * uFire);
  // A slice of the room, at each blink.
  float turn = atan(vPlace.x, -vPlace.z);
  color += textureCube(tBeyond, bent).rgb * smoothstep(0.17, 0.15, abs(turn + 0.5)) * uSlice * 2.6;
  gl_FragColor = vec4(color, 1.0);
}`,
  })
  world.set(turned(profile, 120), shell).renderOrder = -1
  const front = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: "varying vec3 vView; varying vec3 vN; void main() { vec4 v = modelViewMatrix * vec4(position, 1.0); vView = v.xyz; vN = normalMatrix * normal; gl_Position = projectionMatrix * v; }",
    fragmentShader: "varying vec3 vView; varying vec3 vN; void main() { float f = pow(1.0 - abs(dot(normalize(vView), normalize(vN))), 3.0); gl_FragColor = vec4(vec3(1.0, 0.82, 0.55) * f * 0.5, 1.0); }",
  })
  world.set(turned(profile, 90), front).receiveShadow = false
  glass.update = (_, time, lit) => ((shell.uniforms.uLit.value = lit), (shell.uniforms.uTime.value = time))

  // The wire that burns

  const wire = world.thing("filament", { pool: 4.2, reach: 3.2, anchor: [0, -0.55, 0.4], heart: [0, 0.6, 0] })
  const arch = (u: number): Vec => [(u - 0.5) * 3.34, Math.sin(u * Math.PI) * 0.85 - 0.02, Math.sin(u * Math.PI * 2) * 0.12]
  const turns = 44
  const coil = new THREE.TubeGeometry(
    new (class extends THREE.Curve<THREE.Vector3> {
      override getPoint(u: number, target = new THREE.Vector3()): THREE.Vector3 {
        const [x, y, z] = arch(u)
        const angle = u * turns * Math.PI * 2
        const slope = Math.cos(u * Math.PI) * 0.75
        const radius = 0.17 * Math.min(1, Math.min(u, 1 - u) * 26)
        return target.set(x - Math.sin(angle) * radius * slope, y + Math.sin(angle) * radius, z + Math.cos(angle) * radius)
      }
    })(),
    2200, 0.034, 9,
  )
  const hot = wire.matter({ color: 0x3a2413, roughness: 0.5, metalness: 0.6, emissive: 0xff7a1e, glow: 1 })
  const dressed = hot.onBeforeCompile
  const pulse = { value: 0 }
  hot.onBeforeCompile = (shader, renderer) => {
    dressed(shader, renderer)
    shader.uniforms.uPulse = pulse
    shader.vertexShader = shader.vertexShader.replace("#include <common>", `#include <common>${HEAT}`).replace("#include <begin_vertex>", "#include <begin_vertex>\nvLocal = position;")
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>${HEAT}uniform float uPulse;`)
      // Hotter in the middle, colder where it is held.
      .replace("#include <emissivemap_fragment>", "float heat = pow(max(0.0, 1.0 - abs(vLocal.x) / 1.72), 0.55) * (0.88 + 0.12 * sin(vLocal.x * 5.0 - uPulse * 2.3) * sin(uPulse * 1.7 + vLocal.x)); totalEmissiveRadiance = mix(vec3(0.35, 0.03, 0.0), mix(vec3(1.5, 0.36, 0.04), vec3(2.3, 0.95, 0.24), smoothstep(0.6, 1.0, heat)), smoothstep(0.05, 0.6, heat)) * heat;")
  }
  hot.customProgramCacheKey = () => "filament"
  wire.add(coil, hot)
  world.ink(wire.group.children.at(-1) as THREE.Mesh, wire.id)
  let flare = 0
  wire.update = (dt, time, lit) => {
    pulse.value = time
    flare += (lit - flare) * (1 - Math.exp(-dt * 4))
    fire.intensity = 4 + flare * 17 * (1 + Math.sin(time * 11) * 0.012)
    shell.uniforms.uFire.value = 0.12 + flare
  }

  // What holds it

  const stem = world.thing("stem", { pool: 2.8, reach: 6, anchor: [1.15, 2.1, 0.2], heart: [0, 1.5, 0] })
  const steel = { color: 0xc8c2b6, metalness: 0.95, roughness: 0.25 }
  for (const side of [-1, 1]) {
    stem.add(tube([[side * 0.4, 4.4, 0], [side * 0.46, 3.2, 0], [side * 0.95, 1.4, 0], [side * 1.67, 0.05, 0]], 0.055, 14, 60), steel)
    stem.add(new THREE.TorusGeometry(0.1, 0.045, 12, 30, Math.PI * 1.6), steel, [side * 1.67, -0.03, 0], [0, Math.PI / 2, 0])
    stem.add(tube([[side * 0.1, 2.35, 0], [side * 0.32, 1.7, 0.06], [side * 0.5, 0.95, 0]], 0.022, 8), steel)
    stem.add(new THREE.TorusGeometry(0.21, 0.02, 8, 30), steel, [side * 0.5, 0.75, 0], [0, Math.PI / 2, 0])
  }
  const clear = stem.matter({ color: 0xdfe9e6, roughness: 0.06, opacity: 0.22, isDoubleSided: true })
  clear.envMapIntensity = 5
  world.ink(stem.add(turned([[0, 2.2], [0.16, 2.22], [0.22, 2.4], [0.2, 2.7], [0.28, 3.4], [0.5, 4.3], [0.95, 5.2], [1.4, 5.8]], 60), clear), stem.id)
  stem.add(ball(0.17, 24), { color: 0x9db4c4, roughness: 0.1, metalness: 0.2 }, [0, 2.32, 0])

  const screw = world.thing("screw", { pool: 3, reach: 5, anchor: [-1.5, 3.9, 0.5], heart: [0, 5.2, 0] })
  const brass = { color: 0xd9a44c, metalness: 0.95, roughness: 0.3, isDoubleSided: true }
  screw.add(turned(Array.from({ length: 90 }, (_, i): [number, number] => [1.56 + Math.sin(i * 0.42) * 0.11, 4.6 + i * 0.042]), 90), brass)
  screw.add(turned([[0.3, 8.3], [1, 8.35], [1.5, 8.2]], 60), { color: 0x17110c, roughness: 0.4, isDoubleSided: true })
  screw.add(ball(0.4, 30), { color: 0xcfcabd, metalness: 0.8, roughness: 0.4 }, [0, 8.3, 0])

  // Outside, against the glass

  const moth = world.thing("moth", { at: [-3.05, 1.75, -3.8], pool: 2.6, reach: 2.4, anchor: [0, -1.35, 0.7], heart: [0, 0, 0] })
  moth.group.lookAt(0, 0.4, 0)
  const wing = paint(512, 512, (c) => {
    const r = createRandom(31)
    const [gx, gy] = [20, 250]
    const tone = c.createRadialGradient(gx, gy, 10, gx, gy, 520)
    for (const [stop, color] of [[0, "#7a5a3a"], [0.35, "#c9a877"], [0.55, "#8a6642"], [0.72, "#e0c79a"], [0.88, "#6a4a30"], [1, "#3a281a"]] as const) tone.addColorStop(stop, color)
    c.fillStyle = tone
    c.fillRect(0, 0, 512, 512)
    c.lineWidth = 3
    for (let i = 0; i < 15; i++) {
      const angle = -1.25 + (i / 14) * 2.4
      c.strokeStyle = "rgba(60,38,20,.55)"
      c.beginPath()
      c.moveTo(gx, gy)
      c.quadraticCurveTo(gx + Math.cos(angle) * 260, gy + Math.sin(angle) * 220, gx + Math.cos(angle * 0.94) * 560, gy + Math.sin(angle * 0.94) * 560)
      c.stroke()
    }
    for (const [x, y, size] of [[300, 150, 46], [250, 390, 34]]) {
      for (const [k, color] of [[1.35, "#e9d2a4"], [1, "#2a1a12"], [0.62, "#c4662e"], [0.3, "#0d0806"]] as const) (c.fillStyle = color), c.beginPath(), c.arc(x, y, size * k, 0, 7), c.fill()
      c.fillStyle = "#fff"
      c.beginPath()
      c.arc(x - size * 0.12, y - size * 0.14, size * 0.08, 0, 7)
      c.fill()
    }
    for (let i = 0; i < 9000; i++) (c.fillStyle = `rgba(${r() < 0.5 ? "255,235,200" : "40,24,10"},${r() * 0.16})`), c.fillRect(r() * 512, r() * 512, 2, 7)
  })
  const wings: THREE.Group[] = []
  const shapeOf = (points: [number, number, number, number, number, number][], start: [number, number]) => {
    const shape = new THREE.Shape()
    shape.moveTo(...start)
    for (const point of points) shape.bezierCurveTo(...point)
    const geometry = new THREE.ShapeGeometry(shape, 24)
    const { position, uv } = geometry.attributes
    for (let i = 0; i < position.count; i++) uv.setXY(i, position.getX(i) / 1.75, 0.5 + position.getY(i) / 2.1)
    return geometry
  }
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group()
    pivot.scale.x = side
    moth.group.add(pivot)
    wings.push(pivot)
    moth.add(shapeOf([[0.5, 0.75, 1.1, 1.15, 1.66, 1.02], [1.78, 0.8, 1.5, 0.2, 1.16, -0.05], [0.8, -0.12, 0.3, -0.05, 0.04, 0.02]], [0.04, 0.22]), { color: 0xffffff, map: wing, roughness: 0.95, isDoubleSided: true }, [0, 0, 0.02], [0, 0, 0], pivot)
    moth.add(shapeOf([[0.5, 0.06, 1, 0.06, 1.18, -0.24], [1.24, -0.62, 0.92, -1.02, 0.6, -0.98], [0.3, -0.92, 0.12, -0.5, 0.03, -0.28]], [0.03, 0.05]), { color: 0xffffff, map: wing, roughness: 0.95, isDoubleSided: true }, [0, 0, -0.02], [0, 0, 0], pivot)
    moth.add(tube([[side * 0.05, 0.42, 0.05], [side * 0.22, 0.72, 0.1], [side * 0.46, 0.92, 0.06]], 0.018, 7), { color: 0x9c7a50, roughness: 1 })
    for (let i = 0; i < 9; i++) moth.add(tube([[side * (0.12 + i * 0.038), 0.56 + i * 0.043, 0.08], [side * (0.2 + i * 0.038), 0.5 + i * 0.043, 0.08]], 0.007, 4), { color: 0x9c7a50 })
    for (let i = 0; i < 3; i++) moth.add(tube([[side * 0.08, 0.2 - i * 0.12, 0.12], [side * 0.3, 0.24 - i * 0.22, 0.3], [side * 0.36, 0.1 - i * 0.26, 0.42]], 0.016, 6), { color: 0x6b4d30, roughness: 1 })
    moth.add(ball(0.055, 18), { color: 0x0c0806, roughness: 0.05 }, [side * 0.08, 0.41, 0.12])
  }
  moth.add(mould(ball(0.17, 30), (p) => p.set(p.x, p.y * 1.35, p.z)), { color: 0xb48f60, roughness: 1 }, [0, 0.2, 0.04])
  moth.add(ball(0.105, 24), { color: 0x9c7a50, roughness: 1 }, [0, 0.41, 0.05])
  moth.add(mould(ball(0.13, 30), (p) => p.set(p.x * (1 + Math.sin(p.y * 60) * 0.06), p.y * 3.1, p.z)), { color: 0x8a6642, roughness: 1 }, [0, -0.28, 0.03])
  moth.update = (_, time) => {
    // It beats against the glass, then rests.
    const isBusy = Math.sin(time * 0.6) > -0.35
    const angle = isBusy ? 0.35 + Math.sin(time * 31) * 0.4 : 0.12 + Math.sin(time * 1.4) * 0.07
    wings.forEach((pivot, i) => (pivot.rotation.y = (i ? 1 : -1) * -angle))
    moth.group.position.set(-3.05 + (isBusy ? Math.sin(time * 9) * 0.05 : 0), 1.75 + (isBusy ? Math.sin(time * 7.3) * 0.08 : 0), -3.8)
  }

  const string = world.thing("string", { at: [5.75, 0, 0.6], pool: 2.4, reach: 6, anchor: [-0.7, -0.4, 0], heart: [0, -0.5, 0] })
  for (let strand = 0; strand < 3; strand++) {
    string.add(tube(Array.from({ length: 60 }, (_, i): Vec => [Math.cos(i * 0.55 + strand * 2.09) * 0.1 - 1.4 * Math.max(0, (i - 44) / 15) ** 1.6, -11 + i * 0.3, Math.sin(i * 0.55 + strand * 2.09) * 0.1]), 0.105, 9, 300), { color: 0xd8c39a, roughness: 1 })
  }
  const pull = { swing: 0 }
  string.update = (_, time, lit) => {
    pull.swing += (lit - pull.swing) * 0.02
    string.group.rotation.x = Math.sin(time * 1.1) * 0.02 * pull.swing
  }

  // Written on the glass

  const spread = 1.15
  const mark = world.thing("liightman", { pool: 1.6, reach: 3.4, anchor: [2.45, -1.62, -2.9], heart: [2.7, -0.75, -4] })
  const placeOnGlass = (x: number, y: number, depth = 0.05): THREE.Vector3 => {
    const angle = 0.6 + (x - 0.5) * spread
    const height = -0.55 - (y - 0.5) * 2
    const around = Math.sqrt(RADIUS ** 2 - height ** 2) - depth
    return new THREE.Vector3(Math.sin(angle) * around, height, -Math.cos(angle) * around)
  }
  const patch = mould(new THREE.PlaneGeometry(1, 1, 60, 24), (p) => p.copy(placeOnGlass(p.x + 0.5, 0.5 - p.y, 0.06)))
  const dots: [number, number][] = []
  const etched = paint(1400, 500, (c) => {
    c.fillStyle = "#fff"
    c.textBaseline = "alphabetic"
    c.font = "500 210px 'Space Grotesk Variable', sans-serif"
    const word = "Lııghtman"
    let x = (1400 - c.measureText(word).width) / 2
    for (const letter of word) {
      const { width } = c.measureText(letter)
      c.fillText(letter, x, 210)
      if (letter === "ı") dots.push([(x + width / 2) / 1400, 0.108])
      x += width
    }
    c.font = "400 62px 'Space Grotesk Variable', sans-serif"
    c.textAlign = "center"
    c.fillText("230 V   42 W   E27", 700, 330)
    c.fillText(t("FABRIQUÉ À PARTIR DE RIEN", "MADE OUT OF NOTHING"), 700, 440)
  })
  const frosted = mark.matter({ color: 0xfff0d0, map: etched, roughness: 1, emissive: 0xffd9a0, emissiveMap: etched, glow: 0.4, isDoubleSided: true })
  Object.assign(frosted, { transparent: true, depthWrite: false })
  mark.add(patch, frosted)
  // Its outline is a frame, and two dots.
  const plate = (y: number): Vec[] => Array.from({ length: 14 }, (_, i) => placeOnGlass(0.02 + (i / 13) * 0.96, y).toArray() as Vec)
  for (const y of [-0.02, 1]) mark.add(tube(plate(y), 0.008, 5), { color: 0xfff0d0, emissive: 0xffd9a0, glow: 0.3 })
  const fallen = dots.map(([x, y], i) => {
    const dot = mark.add(ball(0.075, 20), { color: 0xffffff, emissive: 0xffe9c4, glow: 1.6 })
    dot.position.copy(placeOnGlass(x, y))
    return { dot, home: dot.position.clone(), end: new THREE.Vector3(1.1 + i * 0.3, -4.82 + i * 0.03, -0.4), start: 2.6 + i * 0.7 }
  })
  let since = 0
  mark.update = (dt, _, lit) => {
    // Nothing to read before it is named.
    frosted.opacity = lit
    since = lit > 0.9 ? since + dt : 0
    for (const { dot, home, end, start } of fallen) {
      const u = Math.min(1, Math.max(0, since - start) / 1.5)
      if (!u) dot.position.copy(home)
      else {
        // They slide down along the glass, to the lowest point.
        dot.position.lerpVectors(home, end, u * u)
        dot.position.y = home.y + (end.y - home.y) * u * u
        const height = dot.position.y
        const around = Math.sqrt(Math.max(0, RADIUS ** 2 - height ** 2)) - 0.09
        const flat = Math.hypot(dot.position.x, dot.position.z)
        if (u < 1 && flat) (dot.position.x *= around / flat), (dot.position.z *= around / flat)
      }
    }
  }

  const point = world.thing("dot", { pool: 1.2, reach: 0.6, anchor: [0, -0.28, 0.1] })
  point.add(ball(0.06, 20), { color: 0xffffff, emissive: 0xbfd2ff, glow: 2.4 })
  point.update = (_, time) => point.group.position.copy(placeOnGlass(0.5 + Math.sin(time * 0.35) * 0.36, 0.735, 0.13))

  const cursor = world.thing("cursor", { pool: 1.5, reach: 2.4, anchor: [-2.2, -1.95, -3.55], heart: [-2.3, -0.4, -4] })
  const bar: Vec[] = Array.from({ length: 16 }, (_, i) => {
    const height = -1.5 + (i / 15) * 2.6
    const around = Math.sqrt(RADIUS ** 2 - height ** 2) - 0.12
    return [Math.sin(-0.5) * around, height, -Math.cos(-0.5) * around]
  })
  const beam = cursor.matter({ color: 0, emissive: 0xfff1c4, glow: 3 })
  cursor.add(tube(bar, 0.055, 10), beam)
  world.ink(cursor.group.children[0] as THREE.Mesh, cursor.id)
  cursor.update = (_, time, lit) => {
    const isOn = time % 1.06 < 0.53
    cursor.group.children[0].visible = isOn || lit < 0.5
    shell.uniforms.uSlice.value += ((isOn ? lit : 0) - shell.uniforms.uSlice.value) * 0.3
  }

  // Dust, in the light

  const dust = world.thing("dust", { pool: 0.1, reach: 9, anchor: [-1.75, -2.35, 0.6], heart: [-1.75, -1.95, 0.6] })
  const random = createRandom(4)
  const specks = Float32Array.from({ length: 700 * 3 }, (_, i) => (random() - 0.5) * (i % 3 === 1 ? 6 : 8))
  const cloud = new THREE.BufferGeometry()
  cloud.setAttribute("position", new THREE.BufferAttribute(specks, 3))
  const speck = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uLit: { value: 0 }, uFire: shell.uniforms.uFire },
    vertexShader: `uniform float uTime; varying float vNear;
void main() { vec3 p = position + vec3(sin(uTime * 0.11 + position.y * 3.0), sin(uTime * 0.13 + position.x * 2.0), cos(uTime * 0.1 + position.x * 3.0)) * 0.35;
  vec4 v = modelViewMatrix * vec4(p, 1.0); vNear = exp(-dot(p, p) * 0.05); gl_PointSize = clamp(26.0 / -v.z, 1.5, 34.0) * (0.5 + fract(position.x * 91.7)); gl_Position = projectionMatrix * v; if (length(p) > 4.6) gl_Position.w = -1.0; }`,
    fragmentShader: "uniform float uLit, uFire; varying float vNear; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vec3(1.0, 0.7, 0.38) * smoothstep(1.0, 0.1, d) * vNear * (0.1 + uLit * 0.6) * (0.3 + uFire * 0.6), 1.0); }",
  })
  const drift = new THREE.Points(cloud, speck)
  world.scene.add(drift)
  dust.update = (_, time, lit) => ((speck.uniforms.uTime.value = time), (speck.uniforms.uLit.value = lit))
  // Its shadow is a tuft, like the ones under beds.
  const tuft = createRandom(15)
  for (let i = 0; i < 16; i++) {
    const at = (): Vec => [-1.75 + (tuft() - 0.5) * 0.6, -1.95 + (tuft() - 0.5) * 0.42, 0.6 + (tuft() - 0.5) * 0.5]
    dust.add(tube([at(), at(), at(), at()], 0.006, 5, 30), { color: 0xcbb793, roughness: 1 })
  }
  dust.add(box(0.05, 0.02, 0.04, 0.005), { color: 0xffffff }, [-1.7, -1.9, 0.6])
  return world
}

export const place: PlaceModule = { names, line: t("Quelqu’un a laissé la lumière allumée.\nVous êtes dedans.", "Somebody left the light on.\nYou are inside it."), build }
