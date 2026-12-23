import * as THREE from "three"
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js"
import { playTone } from "../../../shared/sound.ts"
import { ball, mould, type Thing } from "../kit.ts"
import type { Hang } from "./sparks.ts"

const LEAVES = 14
/** Seconds a spell takes. */
const SPELL = 1.13
/** When it is at its brightest: that is when she changes. */
const PEAK = 0.6

/** How fast she goes, and how fast the game thinks she goes when it makes her walk. */
const [STROLL, STRIDE] = [1.5, 1.823]
/** Seconds before the pose she has on the throne starts again. */
const SETTLED = 28
/** How deep it goes, so that even the wings are gone. */
const SUNK = 5
/** How much of the gold is above the ground. */
export const MOUND = 0.28

const GESTURES = { stand: "ChargenDruid", look: "idle", cast: "ChargenDruidStart", walk: "walk", sit: "emotePremiumDragon", stay: "emotePremiumDragon@loop" }
type Gesture = keyof typeof GESTURES
const ALL = Object.keys(GESTURES) as Gesture[]

/** Somebody dressed one way, with everything it takes to move. */
interface Figure {
  body: GLTF | null
  /** Made of light more than of cloth. */
  isStorm: boolean
  mixer: THREE.AnimationMixer | null
  actions: Partial<Record<Gesture, THREE.AnimationAction>>
  /** Layers of light that slide over the clothes. */
  streams: THREE.Texture[]
  glass?: THREE.Object3D
  shine?: ReturnType<Hang>
}

export interface Ehdia {
  /** Brings the other outfit, with the gestures and the effects that came with it. */
  lend: (storm: GLTF, hang: Hang) => void
  wear: (isStorm: boolean, onWorn?: () => void) => void
  walkTo: (place: THREE.Vector3, turn: number, then?: () => void) => void
  /** Sits her down or gets her up, at the brightest moment of a spell. */
  sit: (isSeated: boolean, onDone: () => void) => void
  /** Where her head is, more or less: it does not follow every breath. */
  readonly head: THREE.Vector3
  readonly isBusy: boolean
  readonly isSeated: boolean
  /** How far from her somebody is looking. */
  readonly distance: number
}

/** A soft round light, always turned towards whoever is looking. */
const halo = (colour: number, size: number): THREE.Sprite => {
  const canvas = Object.assign(document.createElement("canvas"), { width: 64, height: 64 })
  const c = canvas.getContext("2d")!
  const light = c.createRadialGradient(32, 32, 0, 32, 32, 32)
  for (const [at, strength] of [[0, 1], [0.18, 0.55], [0.45, 0.14], [1, 0]]) light.addColorStop(at, `rgba(255,255,255,${strength})`)
  c.fillStyle = light
  c.fillRect(0, 0, 64, 64)
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(canvas), color: colour, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 }))
  sprite.scale.setScalar(size)
  return sprite
}

/** Makes the materials of a model of the game obey the dark, like everything else here. Returns the layers that slide. */
export function clothe(thing: Thing, model: THREE.Object3D, glow: number): THREE.Texture[] {
  const streams: THREE.Texture[] = []
  model.traverse((part) => {
    if (!(part instanceof THREE.Mesh)) return
    const source = part.material as THREE.MeshStandardMaterial
    const { map } = source
    if (map) map.anisotropy = 8
    const hasColours = part.geometry.hasAttribute("color")
    part.frustumCulled = false
    if (source.transparent) {
      if (map && (map.offset.x || map.offset.y)) streams.push(map)
      part.material = thing.dress(new THREE.MeshBasicMaterial({ map, vertexColors: hasColours, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: source.userData.blend === "add" ? THREE.AdditiveBlending : THREE.NormalBlending }))
      return
    }
    // The coat is made of two layers, back to back: each of them only shows its own side.
    const matter = thing.matter({ color: source.color.getHex(), map: map ?? undefined, roughness: 0.75, emissive: 0xffffff, emissiveMap: map ?? undefined, glow, isAlphaTested: source.alphaTest > 0, isDoubleSided: glow > 0.2 })
    matter.vertexColors = hasColours
    part.material = matter
    part.castShadow = true
  })
  return streams
}

const turnTowards = (from: number, to: number, most: number): number => from + THREE.MathUtils.clamp(Math.atan2(Math.sin(to - from), Math.cos(to - from)), -most, most)

/** Brings her to life on a thing: she waits, looks around, casts a spell when she is spoken to, and knows how to go for a walk where there is a ground. */
export function bringToLife(ehdia: Thing, avatar: GLTF | null, scale: number, onSpell: () => void = () => {}, floor: ((x: number, z: number) => number) | null = null): Ehdia {
  const { group } = ehdia
  // From very close, the leaves would hide her face.
  let distance = Infinity
  const [face, lift] = [new THREE.Vector3(), new THREE.Vector3(0, 1.5 * scale, 0)]
  /** What lies flat follows the slope. */
  const ground = new THREE.Group()
  const slope = new THREE.Group().add(ground)
  ground.rotation.x = -Math.PI / 2
  slope.scale.setScalar(scale)
  group.add(slope)

  const makeFigure = (body: GLTF | null, isStorm: boolean): Figure => {
    const figure: Figure = { body, isStorm, mixer: body && new THREE.AnimationMixer(body.scene), actions: {}, streams: [] }
    if (!body) return figure
    teach(figure, body.animations)
    body.scene.scale.setScalar(scale)
    figure.streams = clothe(ehdia, body.scene, isStorm ? 0.62 : 0.18)
    body.scene.traverse((part) => {
      if (part instanceof THREE.Mesh) part.onBeforeRender = (_renderer, _scene, camera) => (distance = camera.position.distanceTo(face.setFromMatrixPosition(group.matrixWorld).add(lift)))
    })
    group.add(body.scene)
    // What is new casts a shadow too.
    group.userData.casts = undefined
    return figure
  }
  const teach = ({ mixer, actions }: Figure, clips: THREE.AnimationClip[]): void => {
    for (const gesture of ALL) {
      const clip = clips.find(({ name }) => name === GESTURES[gesture])
      if (!clip || !mixer || actions[gesture]) continue
      const action = mixer.clipAction(clip).setEffectiveWeight(0).play()
      if (gesture === "cast" || gesture === "sit") action.setLoop(THREE.LoopOnce, 1).clampWhenFinished = true
      actions[gesture] = action
    }
  }

  const druid = makeFigure(avatar, false)
  let storm: Figure | null = null
  let worn = druid
  let next: Figure | null = null

  const spark = new THREE.PointLight(0xa8ffb4, 0, 3.4 * scale, 1.5)
  spark.position.set(0, 0.86 * scale, 0.91 * scale)
  const flash = halo(0xffffff, 1)
  flash.position.set(0, 1.05 * scale, 0)
  group.add(spark, flash)
  const leaves = Array.from({ length: LEAVES }, (_, i) => {
    const leaf = new THREE.Group()
    ehdia.add(mould(ball(0.05, 10), (p) => p.set(p.x * 0.55 * (1 - p.y * 7), p.y * 1.5, p.z * 0.1 + p.y * p.y * 3)), { color: 0x1c5a2c, emissive: i % 3 ? 0x5dff7c : 0xd8ff6a, glow: 1.5, isInkless: true }, [0, 0, 0], [0, 0, 0], leaf)
    group.add(leaf)
    return leaf
  })

  let since = Infinity
  /** What happens at the brightest moment of a spell. */
  let peak: (() => void) | null = null
  let isBright = false
  const spell = (notes: number[], colour?: number, onPeak?: () => void): void => {
    since = 0
    isBright = colour !== undefined
    if (colour !== undefined) flash.material.color.set(colour)
    peak = onPeak ?? null
    onSpell()
    for (const { actions } of next ? [worn, next] : [worn]) actions.cast?.reset().play()
    for (const [i, frequency] of notes.entries()) setTimeout(playTone, 180 + i * 110, { frequency, duration: 1.6, gain: 0.09, type: "triangle" })
  }
  ehdia.touch = () => {
    if (!peak && !route && !isSeated) spell(worn.isStorm ? [262, 392, 523, 622, 784, 1047] : [220, 330, 440, 554, 659, 880])
  }

  /** Where she is going, which way she will face there, and what she has in mind. */
  let route: { place: THREE.Vector3; turn: number; then?: () => void } | null = null
  let speed = 0
  const walk = (dt: number): void => {
    if (!route || !floor) return void (speed = Math.max(0, speed - dt * 3))
    const [dx, dz] = [route.place.x - group.position.x, route.place.z - group.position.z]
    const left = Math.hypot(dx, dz)
    const isThere = left < 0.04
    const wish = isThere ? route.turn : Math.atan2(dx, dz)
    const off = Math.abs(Math.atan2(Math.sin(wish - group.rotation.y), Math.cos(wish - group.rotation.y)))
    group.rotation.y = turnTowards(group.rotation.y, wish, dt * (isThere ? 2.6 : 3.4))
    const goal = isThere || off > 0.7 ? 0 : STROLL * Math.min(1, 0.25 + left)
    speed += (goal - speed) * (1 - Math.exp(-dt * 6))
    const step = Math.min(left, speed * dt)
    if (left > 0) group.position.add(new THREE.Vector3((dx / left) * step, 0, (dz / left) * step))
    if (!isThere || off > 0.03) return
    const { then } = route
    route = null
    then?.()
  }
  /** Both feet on the ground, and what is under them. */
  const settle = (dt: number): void => {
    if (!floor) return
    const { x, z } = group.position
    group.position.y += (floor(x, z) + (isSeated ? MOUND : 0) - group.position.y) * (1 - Math.exp(-dt * 14))
    const up = new THREE.Vector3(floor(x - 0.7, z) - floor(x + 0.7, z), 1.4, floor(x, z - 0.7) - floor(x, z + 0.7)).normalize()
    slope.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), up.applyAxisAngle(new THREE.Vector3(0, 1, 0), -group.rotation.y))
  }

  const levels = Object.fromEntries(ALL.map((key) => [key, key === "stand" ? 1 : 0])) as Record<Gesture, number>
  /** Whoever comes close is looked at in return. */
  let attention = 0
  let isSeated = false
  let seated = 0
  const head = new THREE.Vector3(group.position.x, group.position.y + 1.5 * scale, group.position.z)
  const seen = new THREE.Vector3()

  ehdia.update = (dt, time, lit) => {
    since += dt
    if (since >= PEAK && peak) {
      const then = peak
      peak = null
      then()
    }
    walk(dt)
    settle(dt)
    const verve = Math.exp(-Math.max(0, since - PEAK) * 0.5)
    spark.intensity = lit * (0.12 + verve * 1.6) * scale * 0.57
    if (!lit) return
    const burst = isBright ? Math.exp(-(((since - PEAK) / 0.2) ** 2)) : 0
    flash.material.opacity = burst
    flash.scale.setScalar((1.6 + burst * 2.6) * scale)

    seated = isSeated ? seated + dt : 0
    attention += (1 - THREE.MathUtils.smoothstep(distance / scale, 2.4, 4) - attention) * (1 - Math.exp(-dt * 2.5))
    const looking = THREE.MathUtils.smoothstep(Math.sin(time * 0.32), -0.1, 0.4) * (1 - attention)
    const casting = isSeated ? 0 : THREE.MathUtils.smoothstep(since, 0, 0.14) * (1 - THREE.MathUtils.smoothstep(since, SPELL - 0.24, SPELL))
    const going = Math.min(1, speed / (STROLL * 0.6))
    const goals: Record<Gesture, number> = { cast: 0, walk: 0, stand: 0, look: 0, sit: 0, stay: 0 }
    if (isSeated) goals[seated < SETTLED ? "sit" : "stay"] = 1
    else Object.assign(goals, { walk: going, look: looking * (1 - going), stand: (1 - looking) * (1 - going) })
    if (isSeated && seated >= SETTLED && seated - dt < SETTLED) worn.actions.stay?.reset().play()
    for (const key of ALL) levels[key] += (goals[key] - levels[key]) * (1 - Math.exp(-dt * (isSeated ? 16 : 9)))
    // While she changes, both of them make the same gesture.
    for (const { mixer, actions } of next ? [worn, next] : [worn]) {
      for (const key of ALL) actions[key]?.setEffectiveWeight(key === "cast" ? casting : levels[key] * (1 - casting))
      actions.walk?.setEffectiveTimeScale(Math.max(0.3, speed / STRIDE))
      mixer?.update(dt)
    }
    const top = worn.body?.scene.getObjectByName("HadaganFemaleHead")
    if (top) head.lerp(seen.setFromMatrixPosition(top.matrixWorld), 1 - Math.exp(-dt * (speed > 0.1 ? 9 : 2.5)))
    if (worn.glass) worn.glass.visible = isSeated
    for (const map of worn.streams) (map.offset.x ? (map.offset.x = (time * 0.35) % 1 || 0.001) : (map.offset.y = -((time * 0.35) % 1) || -0.001))
    worn.shine?.(time, lit, isSeated ? 0.12 : 0.3 + 0.7 * THREE.MathUtils.smoothstep(distance / scale, 1.8, 5))
    if (worn !== storm) storm?.shine?.(time, 0)

    const away = THREE.MathUtils.smoothstep(distance / scale, 1.6, 3.2) * (worn.isStorm || isSeated ? 0 : 1)
    leaves.forEach((leaf, i) => {
      leaf.visible = away > 0
      if (!away) return
      const u = (time * 0.07 * (1 + (i % 4) * 0.2) + i / LEAVES) % 1
      const turn = i * 2.4 + u * 5 + time * 0.12
      const reach = 0.62 + (i % 3) * 0.16 + verve * 0.5 * Math.min(1, since * 2)
      leaf.position.set(Math.cos(turn) * reach, 0.1 + u * 2.1, Math.sin(turn) * reach).multiplyScalar(scale)
      leaf.rotation.set(time * 0.7 + i, -turn, Math.sin(time * 1.1 + i) * 0.8)
      leaf.scale.setScalar(Math.sin(Math.PI * u) * lit * (0.45 + verve * 0.55) * scale * away)
    })
  }

  return {
    lend(model, hang) {
      if (storm) return
      storm = makeFigure(model, true)
      storm.shine = hang("worn", model.scene, ground)
      model.scene.visible = false
      teach(druid, model.animations)
      // The same glass for both of them.
      let glass = model.scene.getObjectByName("Wineglass_mesh") ?? null
      while (glass?.parent && !/Slot_Hand_R$/.test(glass.parent.name)) glass = glass.parent
      const hand = avatar?.scene.getObjectByName("HadaganFemaleSlot_Hand_R")
      if (!glass) return
      storm.glass = glass
      glass.visible = false
      if (hand) hand.add((druid.glass = glass.clone()))
    },
    wear(isStorm, onWorn) {
      const figure = isStorm ? storm : druid
      if (!figure || figure === worn || peak) return
      next = figure
      for (const key of ALL) if (next.actions[key] && worn.actions[key]) next.actions[key].time = worn.actions[key].time
      spell(isStorm ? [196, 294, 392, 587, 784, 1175] : [220, 330, 440, 554, 659, 880], isStorm ? 0x9fdcff : 0xc8ffce, () => {
        if (worn.body) worn.body.scene.visible = false
        worn = figure
        next = null
        if (worn.body) worn.body.scene.visible = true
        spark.color.set(isStorm ? 0x6fc8ff : 0xa8ffb4)
        onWorn?.()
      })
    },
    walkTo(place, turn, then) {
      route = { place, turn, then }
    },
    sit(isDown, onDone) {
      spell(isDown ? [131, 196, 262, 330, 392, 523] : [523, 392, 330, 262, 196], 0xffd98a, () => {
        isSeated = isDown
        if (isDown) for (const { actions } of storm ? [druid, storm] : [druid]) actions.sit?.reset().play()
        onDone()
      })
    },
    head,
    get isBusy() {
      return Boolean(route || peak || next)
    },
    get isSeated() {
      return isSeated
    },
    get distance() {
      return distance
    },
  }
}

/** Where somebody is, which way they are turned, and whether they are up. */
export type Leader = () => { position: THREE.Vector3; turn: number; isSeated: boolean }

/** The one who follows her: a little girl who does not touch the ground. */
export function follow(elise: Thing, model: GLTF, leader: Leader, floor: (x: number, z: number) => number): (isHere: boolean) => void {
  const { scene, animations } = model
  const mixer = new THREE.AnimationMixer(scene)
  if (animations[0]) mixer.clipAction(animations[0]).play()
  clothe(elise, scene, 0.6)
  // Her place next to somebody is written in the file. Here, she finds it by herself.
  scene.position.set(0.7, 0.1, 0.5)
  const body = new THREE.Group().add(scene)
  const aura = halo(0x2f9dff, 1.5)
  aura.position.set(0, 0.62, -0.1)
  elise.group.add(body, aura)
  elise.group.userData.casts = undefined
  let [goal, here, hop] = [0, 0, Infinity]
  elise.touch = () => {
    hop = 0
    for (const [i, frequency] of [784, 988, 1319].entries()) setTimeout(playTone, i * 120, { frequency, duration: 1.2, gain: 0.06, type: "triangle" })
  }
  const place = (): THREE.Vector3 => {
    const { position, turn, isSeated } = leader()
    const spot = new THREE.Vector3(...(isSeated ? [-2.1, 0, 1.15] : [-0.72, 0, -0.42])).applyAxisAngle(new THREE.Vector3(0, 1, 0), turn).add(position)
    spot.y = floor(spot.x, spot.z)
    return spot
  }
  elise.update = (dt, time, lit) => {
    const spot = place()
    if (here < 0.02) elise.group.position.copy(spot)
    const before = elise.group.position.clone()
    elise.group.position.lerp(spot, 1 - Math.exp(-dt * 1.9))
    const [dx, dz] = [elise.group.position.x - before.x, elise.group.position.z - before.z]
    const isMoving = Math.hypot(dx, dz) > dt * 0.35
    elise.group.rotation.y = turnTowards(elise.group.rotation.y, isMoving ? Math.atan2(dx, dz) : leader().turn, dt * 2.6)
    here += (goal - here) * (1 - Math.exp(-dt * 5))
    hop += dt
    body.visible = here > 0.01
    mixer.update(dt)
    body.scale.setScalar(Math.max(0.001, here * lit))
    body.position.y = Math.sin(time * 1.1) * 0.035 + (hop < 0.9 ? Math.sin((hop / 0.9) * Math.PI) * 0.22 : 0)
    body.rotation.y = hop < 0.9 ? THREE.MathUtils.smootherstep(hop, 0, 0.9) * Math.PI * 2 : 0
    aura.material.opacity = here * lit * (0.2 + Math.sin(time * 1.7) * 0.05)
  }
  return (isHere) => (goal = isHere ? 1 : 0)
}

/** A seat that is only there for whoever sits on it, with its dragon and its gold. */
export function raise(throne: Thing, model: GLTF, hang: Hang, size: number): (isHere: boolean) => void {
  const { scene, animations } = model
  const mixer = new THREE.AnimationMixer(scene)
  const actions = animations.map((clip) => mixer.clipAction(clip).play())
  const streams = clothe(throne, scene, 0.4)
  const body = new THREE.Group().add(scene)
  body.scale.setScalar(size)
  const ground = new THREE.Group()
  body.add(ground)
  const shine = hang("seat", scene, ground)
  const gleam = new THREE.PointLight(0xffb14a, 0, 9, 1.4)
  gleam.position.set(0, 1.3, 1.6)
  throne.group.add(body, gleam)
  throne.group.userData.casts = undefined
  let [goal, here] = [0, 0]
  throne.update = (dt, time, lit) => {
    // It comes out of the ground by itself, but does not know how to leave.
    here = goal ? 1 : Math.max(0, here - dt / 0.9)
    body.visible = here > 0
    gleam.intensity = here * lit * (5 + Math.sin(time * 7) * 0.4 + Math.sin(time * 11.3) * 0.3)
    if (!here) return
    mixer.update(dt)
    body.position.y = -SUNK * (1 - here) ** 2
    for (const map of streams) (map.offset.x ? (map.offset.x = (time * 0.08) % 1 || 0.001) : (map.offset.y = -((time * 0.08) % 1) || -0.001))
    shine(time, here * lit)
  }
  return (isHere) => {
    goal = isHere ? 1 : 0
    if (isHere) for (const action of actions) action.reset().play()
  }
}
