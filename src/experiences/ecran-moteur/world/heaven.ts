import * as THREE from "three"
import { clamp, lerp, smoothstep } from "../../../shared/math.ts"
import { createRandom, gaussian } from "../../../shared/random.ts"
import { BODIES } from "../atlas.ts"
import { type LandmarkId, sizeOf } from "../thrust.ts"
import { createStars } from "./air.ts"
import { createCompany, Dawn, Flow, Galaxy, Nebula, Web } from "./deep.ts"
import { NOISE } from "./glsl.ts"
import { EARTH_RADIUS, Globe, toward } from "./globe.ts"
import { readMap } from "./maps.ts"
import { createPlanet, createSaturn, createStar, createSwarm, createUranus, createVoyager, sunlight, type Swarm } from "./planets.ts"
import { AMONG_GALAXIES, LOOK_AT_EARTH, OVER_EARTH, SUNLIGHT } from "./shots.ts"
import type { Quality } from "./things/thing.ts"

/** Radii of our galaxy and of the next one, then the size of the cluster in Virgo, in metres. */
const OUR_GALAXY = 4.73e20
const ANDROMEDA = 1.04e21
const VIRGO = 7e22
/** Where the way goes, for the eye: a little to the right, so that things pass on the left. */
const TURN = 0.42
/** Everything can be brought closer and made smaller at once without the eye noticing: this is where each distance ends up. */
const near = (distance: number): number => 12 + 3 * Math.log10(distance + 1)
/** Bodies above or below the way, so that they do not all pass at the same height. */
const ROLLS: Partial<Record<LandmarkId, number>> = { moon: 0.2, venus: -0.12, mercury: 0.22, sun: 0.12, mars: 0.18, jupiter: 0.1, saturn: 0.16, uranus: 0.24, neptune: 0.06, kuiper: 0.14, voyager: 0.12, star: 0.16, asteroids: 0.16 }

/** Where the Sun is when its towns are to be seen: nearly behind the Earth. */
const BY_NIGHT = new THREE.Vector3(0.80, 0.34, -0.50).normalize()

export interface Sky {
  distance: number
  time: number
  /** Moments gone through on the way back to the beginning. */
  rewind: number
  /** Pixels of the picture for one of an ordinary screen. */
  density: number
  /** Height of the picture, in its own pixels. */
  height: number
  isNarrow: boolean
  /** For the end of the film, at night: share of the towns that have their lights on. */
  lit?: number
}

/** What takes long to make, one thing after the other. */
interface Heavy {
  globe: Globe
  swarms: [LandmarkId, Swarm][]
  nebula: Nebula
  galaxies: Galaxy[]
  web: Web
}

interface Traveller {
  object: THREE.Object3D
  update?: (time: number) => void
}

/** Everything above the ground. The eye is at the origin, looking at -z: it is the sky that is moved around it, always at its true size and distance. */
export class Heaven {
  readonly scene = new THREE.Scene()
  readonly camera = new THREE.PerspectiveCamera(46, 1, 0.1, 400)
  private readonly globe: Globe
  private readonly bodies = new Map<LandmarkId, Traveller>()
  private readonly swarms = new Map<LandmarkId, Swarm>()
  private readonly starLight = { density: { value: 1 }, time: { value: 0 }, level: { value: 1 } }
  private readonly band = { map: { value: readMap("milkyWay") }, level: { value: 1 } }
  private readonly dome = new THREE.Group()
  private readonly stars: Flow
  private readonly galaxies: Flow
  private readonly nebula: Nebula
  private readonly company = new THREE.Group()
  private readonly ours: Galaxy
  private readonly andromeda: Galaxy
  private readonly triangulum: Galaxy
  private readonly dwarfs: ReturnType<typeof createCompany>
  private readonly virgo: ReturnType<typeof createCompany>
  private readonly web: Web
  private readonly dawn = new Dawn()
  private readonly sun = new THREE.DirectionalLight("#fff4e6", 3)
  private readonly marks = new Map<LandmarkId, THREE.Vector3>()
  /** The other side of the same things, for the names that have no room below. */
  private readonly tops = new Map<LandmarkId, THREE.Vector3>()
  private readonly nebulaAt = new THREE.Vector3()
  private nebulaLevel = 0
  /** What this scene is lit by, for the device to be lit the same way. */
  readonly light = new THREE.Vector3(1, 0, 0)

  /** Everything above the ground, made a little at a time so that nothing freezes. */
  static async open(quality: Quality, breathe: () => Promise<void>): Promise<Heaven> {
    const { detail } = quality
    const isSmall = detail < 1
    const make = async <T>(maker: () => T): Promise<T> => {
      await breathe()
      return maker()
    }
    const heavy: Heavy = {
      globe: await make(() => new Globe(detail)),
      swarms: [["asteroids", await make(() => createSwarm("asteroids", detail))], ["kuiper", await make(() => createSwarm("kuiper", detail))]],
      nebula: await make(() => new Nebula(detail)),
      galaxies: [
        await make(() => new Galaxy(isSmall ? 9000 : 26000, [7.2, 0.8, 1, 4.2])),
        await make(() => new Galaxy(isSmall ? 7000 : 20000, [9.5, 1.1, 0.25, 31])),
        await make(() => new Galaxy(isSmall ? 1500 : 4000, [5.2, 0.9, 0, 33])),
      ],
      web: await make(() => new Web(detail)),
    }
    await heavy.web.grow(breathe)
    return make(() => new Heaven(quality, heavy))
  }

  private constructor({ detail }: Quality, heavy: Heavy) {
    const { scene, dome } = this
    const isSmall = detail < 1
    const random = createRandom(2042)
    const milky = new THREE.Mesh(new THREE.SphereGeometry(1000, 48, 32), new THREE.ShaderMaterial({ uniforms: this.band, side: THREE.BackSide, depthTest: false, depthWrite: false, vertexShader: "varying vec2 vUv; varying vec3 vWay; void main() { vUv = uv; vWay = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }", fragmentShader: `uniform sampler2D map; uniform float level; varying vec2 vUv; varying vec3 vWay; ${NOISE}
        void main() {
          vec3 way = normalize(vWay); vec3 c = max(vec3(0.0), texture2D(map, vUv).rgb - 0.012);
          // Finer than the picture: clouds of stars, and threads of dust.
          float fine = fbm(way * 16.0); c *= 0.45 + fine * 1.2; c *= 1.0 - 0.55 * smoothstep(0.02, 0.10, c.r) * smoothstep(0.42, 0.62, fbm3(way * 31.0 + 4.0));
          gl_FragColor = vec4(mix(vec3(dot(c, vec3(0.33))), c, 0.75) * vec3(0.92, 0.96, 1.1) * 0.55 * level + vec3(0.0012, 0.0016, 0.003) * level, 1.0);
        }` }))
    milky.renderOrder = -10
    const points = createStars(isSmall ? 1700 : 3600, random, this.starLight)
    ;(points.material as THREE.ShaderMaterial).depthTest = false
    dome.add(milky, points)
    dome.scale.setScalar(0.12)
    this.globe = heavy.globe
    scene.add(dome, this.globe.group, this.sun, this.sun.target, new THREE.HemisphereLight("#33405e", "#0a0a0e", 0.5))

    const add = (id: LandmarkId, object: THREE.Object3D, update?: (time: number) => void) => {
      this.bodies.set(id, { object, update })
      scene.add(object)
    }
    const spin = (planet: THREE.Group, speed: number, from = 0) => (time: number) => void ((planet.userData.ball as THREE.Mesh).rotation.y = from + time * speed)
    const planet = (id: LandmarkId, group: THREE.Group, speed: number, from = 0) => add(id, group, spin(group, speed, from))
    planet("moon", createPlanet({ map: "moonGround", heights: "moonHeights", tint: "#fff6ea", relief: 5, grit: 0.2, level: 3.1 }, detail, 0.1), 0.002, 1.9)
    planet("venus", createPlanet({ map: "venus", tint: "#fff1d8", air: ["#ffe9c0", 0.5], softness: 0.8, level: 2 }, detail, 0.05), 0.004, 1)
    planet("mercury", createPlanet({ map: "mercury", heights: "mercury", tint: "#e6dace", relief: 1.7, grit: 0.2, level: 3 }, detail), 0.003, 2)
    planet("mars", createPlanet({ map: "mars", heights: "mars", tint: "#ffdcc4", air: ["#ffb48a", 0.22], relief: 1.2, grit: 0.12, level: 2.9 }, detail, 0.44), 0.006, 3.6)
    planet("jupiter", createPlanet({ map: "jupiter", air: ["#ffe6cc", 0.1], softness: 0.9, level: 2 }, detail, 0.054), 0.012, 0.6)
    planet("saturn", createSaturn(detail), 0.01)
    planet("uranus", createUranus(detail), 0.01)
    planet("neptune", createPlanet({ map: "neptune", air: ["#9cc4ff", 0.4], softness: 0.9, level: 1.9 }, detail, 0.49), 0.01)
    const sun = createStar("#ffffff", detail)
    add("sun", sun.group, sun.update)
    const red = createStar("#ff6a4a", detail * 0.5)
    add("star", red.group, red.update)
    const probe = createVoyager()
    add("voyager", probe, (time) => void (probe.rotation.y = time * 0.03))
    for (const [id, swarm] of heavy.swarms) {
      this.swarms.set(id, swarm)
      scene.add(swarm.group)
    }

    this.stars = new Flow(isSmall ? 1100 : 2600, false)
    this.galaxies = new Flow(isSmall ? 420 : 1100, true)
    const ahead = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI / 2 - TURN, 0))
    this.nebula = heavy.nebula
    this.web = heavy.web
    for (const { quaternion } of [this.stars.group, this.galaxies.group, this.web.points]) quaternion.copy(ahead)
    for (const group of [this.stars.group, this.galaxies.group, this.web.points]) group.scale.setScalar(20)
    ;[this.ours, this.andromeda, this.triangulum] = heavy.galaxies
    const tilt = (galaxy: Galaxy, x: number, y: number, z: number) => galaxy.group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(x, y, z).normalize())
    tilt(this.ours, 0, 1, 0)
    tilt(this.andromeda, 0.24, 0.62, 0.74)
    tilt(this.triangulum, -0.4, 0.5, 0.77)
    // A few dozen small ones, around the two large ones.
    this.dwarfs = createCompany(64, 54, (r, i) => {
      const around = i % 2 ? 0 : sizeOf("andromeda")
      const far = (i < 40 ? 0.9 + r() * 3 : 5 + r() * 14) * 1e21
      return new THREE.Vector3(around, 0, 0).add(new THREE.Vector3(gaussian(r), gaussian(r), gaussian(r)).normalize().multiplyScalar(far)).divideScalar(1e21)
    }, (r) => 0.05 + r() ** 2 * 0.22, 0.6)
    this.company.add(this.ours.group, this.andromeda.group, this.triangulum.group, this.dwarfs.points)
    this.virgo = createCompany(isSmall ? 420 : 900, 87, (r, i) => (i ? new THREE.Vector3(gaussian(r), gaussian(r), gaussian(r)).normalize().multiplyScalar(0.05 + r() ** 1.5 * 1.5) : new THREE.Vector3()), (r) => 0.018 + r() ** 3 * 0.075, 0.72)
    ;(this.virgo.points.geometry.getAttribute("kind") as THREE.BufferAttribute).setXYZ(0, 0, 0.94, 0.3)
    ;(this.virgo.points.geometry.getAttribute("tint") as THREE.BufferAttribute).setXYZ(0, 1.2, 0.98, 0.72)
    scene.add(this.stars.group, this.galaxies.group, this.nebula.mesh, this.nebula.stars, this.company, this.virgo.points, this.web.points, this.dawn.group)
  }

  setSize(width: number, height: number): void {
    this.nebula.setSize(width, height)
  }

  /** Where something is for the eye, or null when it is not around. */
  markOf(id: LandmarkId): THREE.Vector3 | null {
    return this.marks.get(id) ?? null
  }

  /** The point right above it, when it has one. */
  topOf(id: LandmarkId): THREE.Vector3 | null {
    return this.tops.get(id) ?? null
  }

  update({ distance, time, rewind, density, height, isNarrow, lit }: Sky): void {
    const at = Math.log10(Math.max(1, distance))
    this.marks.clear()
    this.tops.clear()
    const { x, y, z } = SUNLIGHT.read(at)
    this.light.set(x, y, z).normalize()
    if (lit !== undefined) this.light.lerp(BY_NIGHT, smoothstep(5, 6.2, at)).normalize()
    sunlight.value.copy(this.light)
    this.sun.position.copy(this.light).multiplyScalar(10)
    this.camera.near = at < 9.7 ? clamp(OVER_EARTH.read(at).altitude / EARTH_RADIUS, 0.0008, 1.5) * 0.3 : at > 17 ? 0.02 : 0.5

    const night = smoothstep(19.4, 17.4, at)
    this.dome.visible = night > 0
    this.dome.rotation.set(0.5, 0.35 - at * 0.09 + time * 0.0006, 0.5)
    this.starLight.density.value = density
    this.starLight.time.value = time
    this.starLight.level.value = night * lerp(0.6, 2.4, smoothstep(4.5, 7.6, at))
    this.band.level.value = night * lerp(0.3, 0.62, smoothstep(5, 7.8, at))

    this.placeEarth(at, time, isNarrow, lit ?? 1)
    this.placeBodies(distance, time, isNarrow)
    this.placeGalaxies(distance, at, density, height, rewind, isNarrow)

    this.stars.update(distance, smoothstep(15.6, 17, at) * smoothstep(21, 19.9, at) * 0.9, density)
    const late = smoothstep(2.3, 1.1, rewind)
    this.galaxies.update(distance * (1 + rewind * 0.2), smoothstep(20.2, 22.4, at) * (lerp(1, 0.3, smoothstep(24, 24.8, at)) + smoothstep(0, 0.9, rewind) * 1.1) * late, density)
    const growth = Math.exp(-rewind * 0.95) * smoothstep(3, 0.4, rewind * 0.8)
    this.web.update(distance + rewind * 1.5e24, growth, smoothstep(23.5, 24.5, at) * smoothstep(2.9, 1.5, rewind) * lerp(1, 1.5, smoothstep(0, 1, rewind)), smoothstep(0, 1.6, rewind), density)
    this.dawn.update(rewind, time, density, isNarrow)
  }

  /** Has to be called before the scene is rendered. */
  prepare(renderer: THREE.WebGLRenderer, density: number): void {
    this.nebula.draw(renderer, this.camera, this.nebulaAt, this.nebulaLevel, density)
  }

  warm(renderer: THREE.WebGLRenderer): void {
    this.nebula.warm(renderer)
  }

  private placeEarth(at: number, time: number, isNarrow: boolean, lit: number): void {
    const { group } = this.globe
    group.visible = at < 9.4
    if (!group.visible) return
    const { altitude } = OVER_EARTH.read(at)
    const { pitch, latitude, longitude, heading, left, up } = LOOK_AT_EARTH.read(at)
    // What the eye looks at, then the way to it over the ground: the eye is behind, high enough to see it at this angle.
    const target = toward(latitude, longitude)
    const north = new THREE.Vector3(0, 1, 0).addScaledVector(target, -target.y).normalize()
    const east = new THREE.Vector3().crossVectors(north, target)
    const forward = north.multiplyScalar(Math.cos(heading)).addScaledVector(east, Math.sin(heading))
    const far = 1 + altitude / EARTH_RADIUS
    const down = Math.PI / 2 - pitch
    const gone = Math.asin(Math.min(0.985, far * Math.sin(down))) - down
    const under = target.clone().multiplyScalar(Math.cos(gone)).addScaledVector(forward, -Math.sin(gone))
    const onward = forward.clone().multiplyScalar(Math.cos(gone)).addScaledVector(target, Math.sin(gone))
    const back = onward.clone().multiplyScalar(-Math.cos(pitch)).addScaledVector(under, Math.sin(pitch))
    const above = under.clone().multiplyScalar(Math.cos(pitch)).addScaledVector(onward, Math.sin(pitch))
    const right = new THREE.Vector3().crossVectors(above, back)
    const eye = under.clone().multiplyScalar(far)
    const turn = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, above, back)).invert()
    const share = isNarrow ? 0.55 : 1
    turn.premultiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(up, left * share, 0, "XYZ")))
    const scale = far < 20 ? 1 : lerp(20, near(far * EARTH_RADIUS), smoothstep(20, 40, far)) / far
    group.quaternion.copy(turn)
    group.position.copy(eye).applyQuaternion(turn).multiplyScalar(-scale)
    group.scale.setScalar(scale)
    const light = this.light.clone().applyQuaternion(turn.clone().invert())
    this.globe.update(eye, light, time, smoothstep(4.9, 5.4, at) * smoothstep(6.75, 6.2, at), lit)
    this.marks.set("earth", new THREE.Vector3(0, -1.06 * scale, 0).add(group.position))
    this.marks.set("france", toward(43.6, 1.6).applyQuaternion(turn).multiplyScalar(scale).add(group.position))
    this.marks.set("paris", toward(48.8, 2.34).applyQuaternion(turn).multiplyScalar(scale).add(group.position))
  }

  /** Where a point beside the way is, for the eye. */
  private along(ahead: number, up: number, left: number): THREE.Vector3 {
    const [sin, cos] = [Math.sin(TURN), Math.cos(TURN)]
    return new THREE.Vector3(sin * ahead - cos * left, up + 0.03 * ahead, -cos * ahead - sin * left)
  }

  private placeBodies(distance: number, time: number, isNarrow: boolean): void {
    // On a tall page, things are met earlier: there is no room to see them go by.
    const lead = isNarrow ? 2.7 : 1.75
    this.nebulaLevel = 0
    for (const { id, at, radius, aside } of BODIES) {
      const ahead = at + (id === "nebula" && !isNarrow ? 1.25 : lead) * aside - distance
      const roll = ROLLS[id] ?? 0
      const place = this.along(ahead, Math.sin(roll) * aside, Math.cos(roll) * aside)
      const far = place.length()
      const isSeen = ahead > -4 * aside && radius / far > (id === "sun" || id === "star" ? 2e-5 : 2.5e-4)
      if (id === "nebula") {
        this.nebulaLevel = ahead > -3 * aside ? smoothstep(0.012, 0.07, radius / far) * smoothstep(-3, -1, ahead / aside) : 0
        this.nebulaAt.copy(place).divideScalar(radius)
        if (this.nebulaLevel > 0.05) {
          this.marks.set(id, new THREE.Vector3(0, -0.72, 0).add(this.nebulaAt))
          this.tops.set(id, new THREE.Vector3(0, 0.72, 0).add(this.nebulaAt))
        }
        continue
      }
      const swarm = this.swarms.get(id)
      if (swarm) {
        this.placeSwarm(swarm, distance, ahead, aside, radius, roll, time)
      } else {
        const { object, update } = this.bodies.get(id)!
        object.visible = isSeen
        if (!isSeen) continue
        const scale = near(far) / far
        object.position.copy(place).multiplyScalar(scale)
        object.scale.setScalar((id === "voyager" ? 1 : radius) * scale)
        update?.(time)
      }
      if (radius / far <= 0.004) continue
      const reach = radius * (id === "sun" || id === "star" ? 1.25 : 1.12)
      for (const [side, map] of [[-1, this.marks], [1, this.tops]] as const) map.set(id, place.clone().add(new THREE.Vector3(0, side * reach, 0)).multiplyScalar(near(far) / far))
    }
  }

  private placeSwarm({ group, rocks }: Swarm, distance: number, ahead: number, aside: number, radius: number, roll: number, time: number): void {
    group.visible = Math.abs(ahead) < 4000 * aside && distance > 0
    if (!group.visible) return
    rocks.forEach(({ mesh, place, size, spin }, i) => {
      const at = this.along(ahead + place.x * aside, Math.sin(roll) * aside * Number(!i) + place.y * aside, (Number(!i) * Math.cos(roll) + (i ? 1 : 0)) * aside + place.z * aside)
      const far = at.length()
      const wide = i ? size * aside * 0.5 : radius
      mesh.visible = wide / far > 6e-4 && at.z < 0
      if (!mesh.visible) return
      const scale = near(far) / far
      mesh.position.copy(at).multiplyScalar(scale)
      mesh.scale.setScalar(wide * scale)
      mesh.rotation.y += spin * 0.016 * Math.min(1, time)
    })
  }

  private placeGalaxies(distance: number, at: number, density: number, height: number, rewind: number, isNarrow: boolean): void {
    const level = smoothstep(17.9, 19.7, at) * smoothstep(24.1, 23.5, at) * Number(rewind === 0)
    this.company.visible = level > 0
    if (this.company.visible) {
      const { x, y, z, atX, atY, atZ } = AMONG_GALAXIES.read(at)
      const eye = new THREE.Vector3(x, y, z)
      const look = new THREE.Matrix4().lookAt(eye, new THREE.Vector3(atX, atY, atZ), new THREE.Vector3(0.12, 1, 0.1).normalize())
      // Beside the device rather than behind it.
      const turn = new THREE.Quaternion().setFromRotationMatrix(look).invert().premultiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(isNarrow ? 0.12 : 0.05, isNarrow ? 0 : 0.17 * smoothstep(20, 21, at), 0)))
      const andromeda = new THREE.Vector3(sizeOf("andromeda"), 0, 0)
      const closest = Math.min(eye.length() / 2, eye.distanceTo(andromeda))
      const scale = 5 / closest
      this.company.quaternion.copy(turn)
      this.company.scale.setScalar(scale)
      this.company.position.copy(eye).applyQuaternion(turn).multiplyScalar(-scale)
      const seat = (galaxy: Galaxy, id: LandmarkId | null, place: THREE.Vector3, radius: number, share = 1) => {
        galaxy.group.position.copy(place)
        galaxy.group.scale.setScalar(radius)
        const size = (radius * 2) / place.distanceTo(eye)
        galaxy.update(level * share, size, density)
        if (id && size > 0.02) this.marks.set(id, place.clone().sub(eye).applyQuaternion(turn).add(new THREE.Vector3(0, -radius * 0.8, 0)).multiplyScalar(scale))
      }
      seat(this.ours, "galaxy", new THREE.Vector3(), OUR_GALAXY, lerp(0.35, 1, smoothstep(19.6, 20.7, at)))
      seat(this.andromeda, "andromeda", andromeda, ANDROMEDA, smoothstep(20.5, 21.4, at))
      seat(this.triangulum, null, new THREE.Vector3(2.18e22, -4.6e21, -5.4e21), 2.8e20, smoothstep(20.8, 21.6, at))
      this.dwarfs.points.scale.setScalar(1e21)
      this.dwarfs.uniforms.level.value = level * smoothstep(20.9, 21.8, at)
      this.dwarfs.uniforms.density.value = density
      this.dwarfs.uniforms.height.value = height / 2
      if (at > 22.6) this.marks.set("group", new THREE.Vector3(1.2e22, 0, 0).sub(eye).applyQuaternion(turn).add(new THREE.Vector3(0, -1.5e22, 0)).multiplyScalar(scale))
    }
    const ahead = this.along(sizeOf("virgo") * 1.06 - distance, 6e21, 5.6e22)
    const far = ahead.length()
    const present = smoothstep(22.6, 23.3, at) * smoothstep(24.2, 23.85, at)
    this.virgo.points.visible = present > 0
    this.virgo.points.position.copy(ahead).multiplyScalar(60 / far)
    this.virgo.points.scale.setScalar((VIRGO * 60) / far)
    this.virgo.uniforms.level.value = present * 0.9
    this.virgo.uniforms.density.value = density
    this.virgo.uniforms.height.value = height / 2
    if (present > 0.2 && ahead.z < 0) this.marks.set("virgo", ahead.add(new THREE.Vector3(0, -2.6e22, 0)).multiplyScalar(60 / far))
  }
}
