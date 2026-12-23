import * as THREE from "three"
import { getAudio, playNoise, playTone } from "../../../shared/sound.ts"
import { ball, box, grain, paint, rod, type Thing, tube, turned, type Vec, type World } from "../kit.ts"
import { LIMBO } from "./limbo.ts"

/** A radio that plays tapes, and shows what is on them. */
export interface Radio {
  thing: Thing
  /** Where a tape goes, and how big it is in there. */
  bay: THREE.Object3D
  scale: number
  /** From 0 to 1: how open the lid is, how far down the key, how much of the hologram there is. */
  lid: number
  key: number
  hologram: number
  /** How much the eye is open. */
  gaze: number
  isPlaying: boolean
  playKey: THREE.Mesh
}

const RADIUS = 0.36

export function createRadio(world: World, at: Vec, turn: number): Radio {
  const thing = world.thing("radio", { at, turn, pool: 2.1, reach: 2.2, anchor: [0, -0.1, 0.5], heart: [0, 0.6, 0.1] })
  const steel = { color: 0xd4d8dd, metalness: 0.96, roughness: 0.18 }
  const leather = grain(71, 30, 3)
  const shell = { color: 0x35343b, bump: leather, bumpScale: 0.6, roughness: 0.55, metalness: 0.25 }
  const brushed = paint(512, 256, (c) => {
    c.fillStyle = "#c9c4b8"
    c.fillRect(0, 0, 512, 256)
    for (let y = 0; y < 256; y++) (c.fillStyle = `rgba(${y % 3 ? "255,255,255" : "60,50,40"},${0.03 + ((y * 37) % 11) / 160})`), c.fillRect(0, y, 512, 1)
  })
  const plate = { color: 0xffffff, map: brushed, metalness: 0.75, roughness: 0.38 }
  thing.add(box(2.1, 1.08, 0.46, 0.07), shell, [0, 0.6, 0])
  thing.add(box(2, 0.98, 0.03, 0.03), plate, [0, 0.6, 0.232])
  for (const x of [-0.8, 0.8]) thing.add(box(0.2, 0.06, 0.34, 0.02), { color: 0x141416, roughness: 0.9 }, [x, 0.035, 0])
  // Speakers
  const mesh = paint(64, 64, (c) => {
    c.fillStyle = "#26262b"
    c.fillRect(0, 0, 64, 64)
    c.fillStyle = "#050506"
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) c.beginPath(), c.arc(x * 8 + (y % 2) * 4, y * 8 + 4, 2.7, 0, 7), c.fill()
  })
  mesh.repeat.set(4, 4)
  const cones = [-1, 1].map((side) => {
    const x = side * 0.62
    thing.add(new THREE.TorusGeometry(RADIUS, 0.03, 14, 60), steel, [x, 0.5, 0.25])
    thing.add(new THREE.CircleGeometry(RADIUS, 50), { color: 0x08080a, roughness: 1 }, [x, 0.5, 0.25])
    const cone = thing.add(turned([[0, 0.05], [0.08, 0.045], [0.11, 0.01], [0.28, 0.07], [0.31, 0.085], [0.34, 0.07]], 44), { color: 0x4a4850, roughness: 0.5, isDoubleSided: true }, [x, 0.5, 0.25], [Math.PI / 2, 0, 0])
    thing.add(new THREE.TorusGeometry(0.2, 0.008, 6, 44), steel, [x, 0.5, 0.33])
    return cone
  })
  // Tuning
  const dial = paint(1024, 128, (c) => {
    c.fillStyle = "#1a120a"
    c.fillRect(0, 0, 1024, 128)
    c.fillStyle = "#ffcf8a"
    c.font = "600 34px 'Space Grotesk Variable', sans-serif"
    for (let i = 0; i <= 10; i++) c.fillText(String(88 + i * 2), 40 + i * 92, 50)
    for (let i = 0; i <= 50; i++) c.fillRect(52 + i * 18.4, 74, 3, i % 5 ? 18 : 34)
  })
  thing.add(box(1.04, 0.15, 0.02, 0.01), { color: 0, emissive: 0xffffff, emissiveMap: dial, glow: 0.9 }, [-0.42, 0.98, 0.247])
  const needle = thing.add(box(0.012, 0.15, 0.012, 0.003), { color: 0, emissive: 0xff4a2a, glow: 2.4, isInkless: true }, [-0.3, 0.98, 0.262])
  const knobs = [0.36, 0.62, 0.86].map((x, i) => thing.add(rod(0.07 + (i === 2 ? 0.02 : 0), 0.08 + (i === 2 ? 0.02 : 0), 0.07, 26), steel, [x, 0.98, 0.275], [Math.PI / 2, 0, 0]))
  // The bay
  const bay = new THREE.Group()
  bay.position.set(0, 0.6, 0.285)
  thing.group.add(bay)
  thing.add(box(0.5, 0.4, 0.03, 0.02), { color: 0x0b0b0d, roughness: 0.9 }, [0, 0.6, 0.236])
  for (const [w, h, x, y] of [[0.56, 0.04, 0, 0.82], [0.56, 0.04, 0, 0.38], [0.04, 0.46, -0.27, 0.6], [0.04, 0.46, 0.27, 0.6]]) thing.add(box(w, h, 0.09, 0.012), steel, [x, y, 0.275])
  const hinge = new THREE.Group()
  hinge.position.set(0, 0.395, 0.322)
  thing.group.add(hinge)
  thing.add(box(0.5, 0.41, 0.018, 0.012), { color: 0x9aa4b4, roughness: 0.06, metalness: 0.3, opacity: 0.22 }, [0, 0.21, 0], [0, 0, 0], hinge)
  for (const y of [0.02, 0.4]) thing.add(box(0.5, 0.03, 0.024, 0.008), steel, [0, y, 0], [0, 0, 0], hinge)
  // Keys, like those of a piano
  const signs = ["■", "◀◀", "▶", "▶▶", "●"]
  const buttons = signs.map((sign, i) => {
    const face = paint(128, 96, (c) => {
      c.fillStyle = i === 2 ? "#e06a2c" : "#2c2b31"
      c.fillRect(0, 0, 128, 96)
      c.fillStyle = i === 4 ? "#ff4a3a" : "#f4efe4"
      c.textAlign = "center"
      c.font = `700 ${i === 1 || i === 3 ? 34 : 52}px 'Space Grotesk Variable', sans-serif`
      c.fillText(sign, 64, i === 1 || i === 3 ? 60 : 66)
    })
    return thing.add(box(0.1, 0.085, 0.13, 0.012), { color: 0xffffff, map: face, roughness: 0.45 }, [-0.224 + i * 0.112, 0.235, 0.3])
  })
  const playKey = buttons[2]
  // The handle and the aerial
  thing.add(tube([[-0.86, 1.1, 0], [-0.86, 1.34, 0], [-0.76, 1.42, 0], [0.76, 1.42, 0], [0.86, 1.34, 0], [0.86, 1.1, 0]], 0.034, 12, 70), { color: 0x1b1a1e, roughness: 0.5 })
  thing.add(rod(0.008, 0.012, 1.15, 8), steel, [1.2, 1.62, -0.16], [0, 0, -0.52])
  thing.add(ball(0.02, 10), steel, [1.487, 2.12, -0.16])
  const lamps = Array.from({ length: 9 }, (_, i) => thing.add(box(0.036, 0.022, 0.01, 0.004), { color: 0x120604, emissive: i > 6 ? 0xff3a24 : i > 4 ? 0xffb03a : 0x4aff7a, glow: 0.05, isInkless: true }, [-0.18 + i * 0.045, 0.885, 0.25]))
  const slot = new THREE.Mesh(box(0.9, 0.012, 0.05, 0.005), new THREE.MeshBasicMaterial({ color: 0x000000 }))
  slot.position.set(0, 1.142, 0)
  thing.group.add(slot)

  // What comes out of it
  const uniforms = { uTime: { value: 0 }, uShown: { value: 0 }, uGaze: { value: 0 }, uBreath: { value: 0 } }
  const picture = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms,
    vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `varying vec2 vUv; uniform float uTime, uShown, uGaze, uBreath;
${LIMBO}
vec3 cover(vec2 uv) {
  vec2 p = (uv - vec2(0.5, 0.62)) * 3.3;
  vec3 color = limbo(p, uTime * 3.0, uGaze, uBreath, 4.0) * 1.25;
  // The block of flats, at the bottom of the picture.
  float x = uv.x * 15.0; float tall = 0.25 + 0.045 * step(3.0, x) * step(x, 5.0) + 0.02 * step(9.0, x);
  if (uv.y < tall) {
    vec2 cell = vec2(x, uv.y * 34.0); vec2 id = floor(cell), f = fract(cell);
    float isOn = step(0.62, hash21(id + 3.0)) * step(0.22, f.x) * step(f.x, 0.78) * step(0.25, f.y) * step(f.y, 0.8);
    vec3 tint = hash21(id) > 0.75 ? vec3(0.4, 0.7, 1.0) : vec3(1.0, 0.72, 0.32);
    color = vec3(0.035, 0.02, 0.06) + tint * isOn * (0.75 + 0.25 * sin(uTime * 0.7 + id.x * 3.0));
  }
  return color + vec3(0.3, 0.12, 0.42) * exp(-abs(uv.y - tall) * 14.0) * 0.4;
}
void main() {
  float jitter = step(0.985, hash21(vec2(floor(uTime * 9.0), floor(vUv.y * 24.0)))) * 0.025;
  vec2 uv = vUv + vec2(jitter, 0.0);
  float split = 0.004 + jitter * 0.3;
  vec3 middle = cover(uv);
  vec3 color = vec3(cover(uv + vec2(split, 0.0)).r, middle.g, cover(uv - vec2(split, 0.0)).b);
  float scan = 0.72 + 0.28 * sin(vUv.y * 420.0 - uTime * 7.0);
  float sweep = exp(-pow((fract(vUv.y - uTime * 0.13) - 0.5) * 16.0, 2.0)) * 0.22;
  vec2 border = smoothstep(vec2(0.0), vec2(0.02), vUv) * smoothstep(vec2(0.0), vec2(0.02), 1.0 - vUv);
  float frame = 1.0 - border.x * border.y;
  // It is drawn from the bottom up.
  float drawn = smoothstep(vUv.y - 0.02, vUv.y + 0.02, uShown * 1.06 - 0.02); float pen = exp(-abs(vUv.y - uShown * 1.06) * 40.0) * step(0.01, uShown) * step(uShown, 0.99);
  color = color * scan * 1.15 + vec3(0.35, 0.8, 1.0) * (sweep + frame * 0.35 + 0.035);
  gl_FragColor = vec4(color * drawn + vec3(0.6, 0.95, 1.0) * pen, 1.0);
}`,
  }))
  picture.position.set(0, 2.24, 0)
  picture.userData.isShadeless = true
  const rays = new THREE.Mesh((() => {
    // From the slot to the edges of the picture.
    const [w, d, W, y, Y] = [0.42, 0.02, 0.75, 1.145, 2.95]
    const shape = new THREE.BufferGeometry()
    shape.setAttribute("position", new THREE.Float32BufferAttribute([-w, y, d, w, y, d, W, Y, d, -W, Y, d, -w, y, -d, w, y, -d, W, Y, -d, -W, Y, -d], 3))
    shape.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1], 2))
    shape.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7])
    return shape
  })(), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms,
    vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `varying vec2 vUv; uniform float uTime, uShown;
void main() { float fan = 0.6 + 0.4 * sin(vUv.x * 60.0 + sin(uTime * 0.6) * 4.0) * sin(vUv.x * 23.0 - uTime * 0.5);
  gl_FragColor = vec4(vec3(0.24, 0.62, 0.95) * fan * pow(1.0 - vUv.y, 2.2) * uShown * 0.62 * smoothstep(0.0, 0.06, vUv.x) * smoothstep(1.0, 0.94, vUv.x), 1.0); }`,
  }))
  const gleam = new THREE.PointLight(0x7fc4ff, 0, 5, 1.5)
  gleam.position.set(0, 1.9, 0.7)
  thing.group.add(picture, rays, gleam)

  const radio: Radio = { thing, bay, scale: 0.235, lid: 0, key: 0, hologram: 0, gaze: 1, isPlaying: false, playKey }
  let level = 0
  thing.update = (dt, time, lit) => {
    hinge.rotation.x = radio.lid * 0.62
    playKey.position.y = 0.235 - radio.key * 0.03
    playKey.rotation.x = radio.key * 0.16
    const shown = radio.hologram * lit
    picture.visible = rays.visible = shown > 0.001
    uniforms.uTime.value = time
    uniforms.uShown.value = shown
    uniforms.uGaze.value = radio.gaze
    uniforms.uBreath.value = Math.sin(time * 1.25)
    gleam.intensity = shown * 7
    ;(slot.material as THREE.MeshBasicMaterial).color.setRGB(shown * 1.1, shown * 2.2, shown * 3)
    needle.position.x = -0.42 + Math.sin(time * 0.13) * 0.4
    // The player tells nothing of what is heard: the lights only show that it plays.
    const goal = radio.isPlaying ? 0.55 + 0.4 * Math.abs(Math.sin(time * 4.6) * Math.sin(time * 1.7 + 1)) : 0
    level += (goal - level) * (1 - Math.exp(-dt * 9))
    lamps.forEach((lamp, i) => ((lamp.material as THREE.MeshStandardMaterial).emissiveIntensity = lit * (level * 9 > i ? 2.2 : 0.05)))
    for (const cone of cones) cone.position.z = 0.25 + level * 0.014 * Math.sin(time * 37)
    knobs[1].rotation.y = Math.sin(time * 0.13) * 2
  }
  return radio
}

/** The small noises of the mechanics. */
export const clack = (): void => {
  playNoise({ frequency: 1700, duration: 0.05, gain: 0.7, q: 2 })
  setTimeout(playNoise, 45, { frequency: 620, duration: 0.09, gain: 0.8, q: 1.4 })
}
export const clunk = (): void => {
  playNoise({ frequency: 420, duration: 0.12, gain: 1, q: 1 })
  playTone({ frequency: 88, duration: 0.16, gain: 0.45 })
  setTimeout(playNoise, 70, { frequency: 2600, duration: 0.04, gain: 0.5, q: 3 })
}
/** The motor starts, then the breath of the tape. */
export function roll(): void {
  const audio = getAudio()
  if (!audio) return
  const { context, output } = audio
  const motor = context.createOscillator()
  const [hum, now] = [context.createGain(), context.currentTime]
  motor.type = "sawtooth"
  motor.frequency.setValueAtTime(28, now)
  motor.frequency.exponentialRampToValueAtTime(92, now + 0.5)
  const muffle = Object.assign(context.createBiquadFilter(), { type: "lowpass" as const })
  muffle.frequency.value = 340
  hum.gain.setValueAtTime(0, now)
  hum.gain.linearRampToValueAtTime(0.09, now + 0.12)
  hum.gain.linearRampToValueAtTime(0, now + 2.6)
  motor.connect(muffle).connect(hum).connect(output)
  motor.start(now)
  motor.stop(now + 2.7)
  playNoise({ frequency: 5200, duration: 3.2, gain: 0.22, q: 0.4 })
}
