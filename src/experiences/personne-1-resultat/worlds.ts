import * as THREE from "three"
import type { World } from "./kit.ts"
import type { Journey } from "./journey.ts"
import { type Context, type Name, PLACES, type PlaceId, type PlaceModule } from "./places.ts"
import type { Stage } from "./stage.ts"

/** About how many pixels the picture shown by a door is made of. */
const DETAIL = 1.1e6

export interface Place {
  id: PlaceId
  module: PlaceModule
  world: World
}

/** Builds places when they are needed, and shows in the doors what is behind them. */
export class Worlds {
  /** What was lit, place by place. */
  readonly lit: Record<PlaceId, Set<string>>
  /** The room can be left in the dark for a while, without losing anything of it. */
  isOff = false
  readonly modules = new Map<PlaceId, PlaceModule>()
  /** Everything around the bulb, seen from where it hangs. */
  readonly beyond = new THREE.WebGLCubeRenderTarget(768, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter })
  private readonly stage: Stage
  private readonly ready = new Map<PlaceId, Place>()
  private readonly pending = new Map<PlaceId, Promise<Place>>()
  private readonly pictures = new Map<PlaceId, THREE.WebGLRenderTarget>()
  private readonly seen = new Map<PlaceId, number>()
  private readonly painter = new THREE.PerspectiveCamera(40, 1, 0.1, 1200)
  private readonly context: Context

  /** Called once for each place, before anybody sees it. */
  onBuilt: (id: PlaceId, world: World) => void = () => {}

  constructor(stage: Stage, lit: Record<PlaceId, Set<string>>, tools: Omit<Context, "beyond" | "isLit" | "pictureOf">) {
    this.stage = stage
    this.lit = lit
    this.context = { ...tools, beyond: this.beyond.texture, isLit: this.shines, pictureOf: (id) => this.targetOf(id).texture }
  }

  private shines = (id: PlaceId, key: string): boolean => this.lit[id].has(key) && !(this.isOff && id === "room")
  isReady = (id: PlaceId): boolean => this.ready.has(id)
  worldOf = (id: PlaceId): World | undefined => this.ready.get(id)?.world
  namesOf = (id: PlaceId): readonly Name[] => this.modules.get(id)?.names ?? []

  /** Only what can be named there, without building anything. */
  async read(id: PlaceId): Promise<PlaceModule> {
    let module = this.modules.get(id)
    if (!module) this.modules.set(id, (module = (await PLACES[id]()).place))
    return module
  }

  open(id: PlaceId): Promise<Place> {
    let place = this.pending.get(id)
    if (!place) this.pending.set(id, (place = this.build(id)))
    return place
  }

  private async build(id: PlaceId): Promise<Place> {
    const module = await this.read(id)
    await module.load?.()
    const world = module.build(this.context)
    for (const { key, isGiven } of module.names) if (isGiven) this.lit[id].add(key)
    this.onBuilt(id, world)
    for (const { key, isMemory } of module.names) world.things.get(key)?.mark(isMemory)
    // What was already lit has no reason to light up again.
    world.advance(9, 0, (key) => this.lit[id].has(key))
    await this.stage.prepare(world)
    const place = { id, module, world }
    this.ready.set(id, place)
    return place
  }

  private targetOf(id: PlaceId): THREE.WebGLRenderTarget {
    let target = this.pictures.get(id)
    if (!target) this.pictures.set(id, (target = new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType, samples: 4 })))
    return target
  }

  /** Lets time go by in a place, whether somebody is in it or only sees it through a door. */
  advance(id: PlaceId, time: number): void {
    const world = this.worldOf(id)
    if (!world) return
    const dt = Math.min(0.25, Math.max(0, time - (this.seen.get(id) ?? time)))
    this.seen.set(id, time)
    world.advance(dt, time, (key) => this.shines(id, key))
  }

  /** Renews the picture shown by a door. */
  paint(journey: Journey, outer: PlaceId, door: Name, time: number): void {
    const { to, size } = door.door!
    const world = this.worldOf(to)
    if (!world || !size) return
    if (to !== outer) this.advance(to, time)
    const target = this.targetOf(to)
    const scale = Math.sqrt(DETAIL / (size[0] * size[1]))
    target.setSize(Math.round(size[0] * scale), Math.round(size[1] * scale))
    journey.frame(outer, door, this.painter)
    this.stage.photograph(world, this.painter, target, to === outer)
  }

  /** Renews what a place shows of another one. */
  feed(id: PlaceId, time: number): void {
    for (const { of, camera, target } of this.worldOf(id)?.feeds ?? []) {
      const world = this.worldOf(of)
      if (!world) void this.open(of)
      else {
        this.advance(of, time)
        // From in there, one makes out the walls.
        const { uEverywhere } = world.common
        const before = uEverywhere.value
        uEverywhere.value = Math.max(before, 0.3)
        this.stage.photograph(world, camera, target, false)
        uEverywhere.value = before
      }
    }
  }

  /** The bulb lights the room, but only from where it hangs. */
  lookAround(outer: World, key: string): void {
    const { group } = outer.things.get(key)!
    group.updateWorldMatrix(true, false)
    const { uEverywhere } = outer.common
    const before = uEverywhere.value
    uEverywhere.value = 0.42
    this.stage.lookAround(outer, new THREE.Vector3().setFromMatrixPosition(group.matrixWorld), this.beyond, [group])
    uEverywhere.value = before
  }
}
