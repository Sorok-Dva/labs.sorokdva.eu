import { angleDelta, clamp, TAU } from "../../shared/math.ts"
import { createRandom, type Random } from "../../shared/random.ts"
import { ancestorGenome, geneticDistance, type Genome, mutate, nameEpithet, nameGenus } from "./genome.ts"

export const STEP = 1 / 30
const CELL = 20
const HASH_CELL = 80
const MAX_POPULATION = 380
/** Food removed from the water for each unit of energy gained: what keeps the population hungry. */
const BITE_COST = 2.6
const AMBIENT_LIGHT = 0.16
const LAMP_RADIUS = 235
/** A species is announced once this many of its members are alive together. */
export const ESTABLISHED = 6
const NEW_SPECIES_DISTANCE = 0.34
const NEW_GENUS_DISTANCE = 0.62
export const MAX_SEGMENTS = 9
/** Above this, a creature starts chasing others. */
export const HUNTER_DIET = 0.26

export interface Species {
  id: number
  parent: Species | null
  genus: string
  epithet: string
  founder: Genome
  genusFounder: Genome
  bornAt: number
  extinctAt: number | null
  population: number
  peak: number
}

export interface Creature {
  id: number
  species: Species
  genome: Genome
  generation: number
  x: number
  y: number
  heading: number
  velocity: number
  radius: number
  mass: number
  energy: number
  age: number
  lifespan: number
  cooldown: number
  children: number
  prey: number
  /** Swimming phase, used by the renderer to beat the tail. */
  phase: number
  /** Spine positions as x, y pairs, head first. */
  spine: Float32Array
  segments: number
  /** 1 just after a bite, fades to 0. */
  bite: number
  dead: boolean
}

export type WorldEvent = { kind: "species"; species: Species } | { kind: "extinction"; species: Species } | { kind: "firstHunter"; species: Species }

export interface Sample {
  time: number
  counts: Map<number, number>
}

export class World {
  readonly width: number
  readonly height: number
  readonly columns: number
  readonly rows: number
  /** Golden algae, fed by the light. */
  readonly algae: Float32Array
  /** Blue plankton, which only thrives in the shade. */
  readonly plankton: Float32Array
  readonly creatures: Creature[] = []
  readonly species: Species[] = []
  readonly history: Sample[] = []
  readonly lamp = { x: 0, y: 0 }
  time = 0
  births = 0
  events: WorldEvent[] = []

  private readonly random: Random
  private readonly lightX: Float32Array
  private readonly lightY: Float32Array
  private readonly buckets = new Map<number, Creature[]>()
  private nextId = 1
  private nextSample = 0
  private hunterSeen = false

  constructor(width: number, height: number, seed: number) {
    this.width = width
    this.height = height
    this.columns = Math.ceil(width / CELL)
    this.rows = Math.ceil(height / CELL)
    this.random = createRandom(seed)
    this.algae = new Float32Array(this.columns * this.rows)
    this.plankton = new Float32Array(this.columns * this.rows)
    for (let i = 0; i < this.algae.length; i++) {
      this.algae[i] = 0.2 + this.random() * 0.15
      this.plankton[i] = 0.2 + this.random() * 0.15
    }
    this.lightX = new Float32Array(this.columns)
    this.lightY = new Float32Array(this.rows)
    this.lamp.x = width / 2
    this.lamp.y = height / 2
    this.seedAncestor()
  }

  seedAncestor(): void {
    const genome = ancestorGenome()
    const species = this.addSpecies(genome, null)
    this.addCreature(species, genome, this.lamp.x, this.lamp.y, 1, 0.95)
  }

  private addSpecies(genome: Genome, parent: Species | null): Species {
    const sameGenus = parent && geneticDistance(genome, parent.genusFounder) < NEW_GENUS_DISTANCE
    const genus = sameGenus ? parent.genus : nameGenus(this.random)
    const epithet = nameEpithet(genome, this.random, (word) => this.species.some((entry) => entry.genus === genus && entry.epithet === word))
    const species: Species = {
      id: this.species.length,
      parent,
      genus,
      epithet,
      founder: genome,
      genusFounder: sameGenus ? parent.genusFounder : genome,
      bornAt: this.time,
      extinctAt: null,
      population: 0,
      peak: 0,
    }
    this.species.push(species)
    return species
  }

  private addCreature(species: Species, genome: Genome, x: number, y: number, generation: number, energyShare: number): Creature {
    const radius = 5 + genome.size * 17
    const mass = (0.35 + genome.size) ** 2
    const segments = 3 + Math.round(genome.tail * (MAX_SEGMENTS - 3))
    const spine = new Float32Array(MAX_SEGMENTS * 2)
    for (let i = 0; i < MAX_SEGMENTS; i++) spine.set([x, y], i * 2)
    const creature: Creature = {
      id: this.nextId++,
      species,
      genome,
      generation,
      x,
      y,
      heading: this.random() * TAU,
      velocity: 0,
      radius,
      mass,
      energy: mass * energyShare * 2,
      age: 0,
      lifespan: 26 + this.random() * 22 + genome.size * 22,
      cooldown: 0,
      children: 0,
      prey: 0,
      phase: this.random() * TAU,
      spine,
      segments,
      bite: 0,
      dead: false,
    }
    this.creatures.push(creature)
    species.population++
    if (species.population > species.peak) {
      species.peak = species.population
      if (species.peak === ESTABLISHED && species.parent) this.events.push({ kind: "species", species })
    }
    return creature
  }

  lightAt(x: number, y: number): number {
    const dx = x - this.lamp.x
    const dy = y - this.lamp.y
    return AMBIENT_LIGHT + (1 - AMBIENT_LIGHT) * Math.exp(-(dx * dx + dy * dy) / (2 * LAMP_RADIUS * LAMP_RADIUS))
  }

  private cellAt(x: number, y: number): number {
    const column = clamp(Math.floor(x / CELL), 0, this.columns - 1)
    const row = clamp(Math.floor(y / CELL), 0, this.rows - 1)
    return row * this.columns + column
  }

  /** What the water at this point is worth for a given digestion. Specialists do better than generalists. */
  private foodAt(x: number, y: number, warm: number, cold: number): number {
    const cell = this.cellAt(x, y)
    return this.algae[cell] * warm + this.plankton[cell] * cold
  }

  step(): void {
    this.time += STEP
    this.growFood()
    this.fillBuckets()
    for (const creature of [...this.creatures]) if (!creature.dead) this.live(creature)
    this.bury()
    if (this.time >= this.nextSample) this.sample()
  }

  private growFood(): void {
    const { columns, rows, lightX, lightY } = this
    const spread = 2 * LAMP_RADIUS * LAMP_RADIUS
    for (let c = 0; c < columns; c++) lightX[c] = Math.exp(-(((c + 0.5) * CELL - this.lamp.x) ** 2) / spread)
    for (let r = 0; r < rows; r++) lightY[r] = Math.exp(-(((r + 0.5) * CELL - this.lamp.y) ** 2) / spread)
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < columns; c++) {
        const beam = lightX[c] * lightY[r]
        this.growCell(this.algae, r, c, AMBIENT_LIGHT + (1 - AMBIENT_LIGHT) * beam, 0.34)
        this.growCell(this.plankton, r, c, 0.6 * (1 - beam) ** 2 + 0.01, 0.3)
      }
    }
  }

  /** Logistic growth towards what the light allows, plus a little diffusion to the neighbours. */
  private growCell(field: Float32Array, row: number, column: number, capacity: number, rate: number): void {
    const { columns, rows } = this
    const i = row * columns + column
    const value = field[i]
    const right = column + 1 < columns ? field[i + 1] : value
    const below = row + 1 < rows ? field[i + columns] : value
    const growth = value < capacity ? rate * capacity * (value + 0.02) * (1 - value / capacity) : -0.12 * (value - capacity)
    field[i] = value + STEP * (growth + 0.1 * (right + below - 2 * value))
  }

  private fillBuckets(): void {
    this.buckets.clear()
    for (const creature of this.creatures) {
      const key = Math.floor(creature.x / HASH_CELL) * 1000 + Math.floor(creature.y / HASH_CELL)
      const bucket = this.buckets.get(key)
      if (bucket) bucket.push(creature)
      else this.buckets.set(key, [creature])
    }
  }

  private live(creature: Creature): void {
    const { genome } = creature
    const reach = 34 + genome.sense * 120
    let steerX = 0
    let steerY = 0

    // Smell the water on both sides and lean towards the richer one.
    const warm = (1 - genome.hue) ** 1.5
    const cold = genome.hue ** 1.5
    const probe = 18 + genome.sense * 60
    const left = this.foodAt(creature.x + Math.cos(creature.heading - 0.7) * probe, creature.y + Math.sin(creature.heading - 0.7) * probe, warm, cold)
    const right = this.foodAt(creature.x + Math.cos(creature.heading + 0.7) * probe, creature.y + Math.sin(creature.heading + 0.7) * probe, warm, cold)
    const appetite = (1 - genome.diet) * 14
    const lean = clamp((right - left) * appetite, -1.4, 1.4) + (this.random() - 0.5) * 1.5
    steerX += Math.cos(creature.heading + lean)
    steerY += Math.sin(creature.heading + lean)

    let prey: Creature | null = null
    let preyDistance = reach
    let threatened = 0
    const minColumn = Math.floor((creature.x - reach) / HASH_CELL)
    const maxColumn = Math.floor((creature.x + reach) / HASH_CELL)
    const minRow = Math.floor((creature.y - reach) / HASH_CELL)
    const maxRow = Math.floor((creature.y + reach) / HASH_CELL)
    for (let column = minColumn; column <= maxColumn; column++) {
      for (let row = minRow; row <= maxRow; row++) {
        const bucket = this.buckets.get(column * 1000 + row)
        if (!bucket) continue
        for (const other of bucket) {
          if (other === creature || other.dead) continue
          const dx = other.x - creature.x
          const dy = other.y - creature.y
          const distance = Math.hypot(dx, dy)
          if (distance > reach) continue
          const contact = creature.radius + other.radius
          if (distance < contact * 1.15 && distance > 0.01) {
            steerX -= (dx / distance) * 0.7
            steerY -= (dy / distance) * 0.7
          }
          if (other.species === creature.species) continue
          if (genome.diet > HUNTER_DIET && other.mass < creature.mass * 1.25 && distance < preyDistance) {
            prey = other
            preyDistance = distance
          }
          if (other.genome.diet > HUNTER_DIET && creature.mass < other.mass * 1.25 && distance > 0.01) {
            const fear = (1 - distance / reach) * 2.6 * (1 - genome.armor * 0.5)
            steerX -= (dx / distance) * fear
            steerY -= (dy / distance) * fear
            threatened = Math.max(threatened, fear)
          }
        }
      }
    }
    if (prey) {
      const pull = 1 + 2.4 * genome.diet
      steerX += ((prey.x - creature.x) / preyDistance) * pull
      steerY += ((prey.y - creature.y) / preyDistance) * pull
    }

    const margin = 60
    if (creature.x < margin) steerX += (margin - creature.x) / 20
    if (creature.x > this.width - margin) steerX -= (creature.x - this.width + margin) / 20
    if (creature.y < margin) steerY += (margin - creature.y) / 20
    if (creature.y > this.height - margin) steerY -= (creature.y - this.height + margin) / 20

    const agility = 2.2 + genome.tail * 2.4 - genome.size * 0.8
    const turn = angleDelta(creature.heading, Math.atan2(steerY, steerX))
    creature.heading += clamp(turn, -agility * STEP, agility * STEP)

    const food = this.foodAt(creature.x, creature.y, warm, cold)
    const effort = prey || threatened > 0.4 ? 1 : 0.42 + 0.3 * (1 - food)
    const topSpeed = (16 + genome.speed * 92) * (1 - genome.armor * 0.32) * (1 - genome.size * 0.22)
    creature.velocity += (topSpeed * effort - creature.velocity) * 0.12
    creature.x = clamp(creature.x + Math.cos(creature.heading) * creature.velocity * STEP, 4, this.width - 4)
    creature.y = clamp(creature.y + Math.sin(creature.heading) * creature.velocity * STEP, 4, this.height - 4)
    creature.phase += STEP * (3 + creature.velocity * 0.16)
    this.dragSpine(creature)

    this.feed(creature, warm, cold)
    if (prey && preyDistance < creature.radius + prey.radius + 3) this.attack(creature, prey)

    const metabolism = creature.mass ** 0.75
    creature.energy -=
      STEP * metabolism * (0.1 + 0.26 * genome.speed ** 1.5 * effort * effort + 0.05 * genome.sense + 0.06 * genome.armor + 0.025 * genome.tail)
    creature.age += STEP
    creature.cooldown -= STEP
    creature.bite = Math.max(0, creature.bite - STEP * 3)

    if (creature.energy < 0 || creature.age > creature.lifespan) {
      this.kill(creature)
      return
    }
    if (creature.energy > creature.mass * 2.1 && creature.age > 3.5 && this.creatures.length < MAX_POPULATION) this.divide(creature)
  }

  private feed(creature: Creature, warm: number, cold: number): void {
    const appetite = 1.25 * creature.mass ** 0.75 * (1 - creature.genome.diet) ** 1.15 * STEP
    if (appetite < 0.0005) return
    const cell = this.cellAt(creature.x, creature.y)
    const golden = Math.min(appetite * warm * this.algae[cell], this.algae[cell] * 0.25)
    const blue = Math.min(appetite * cold * this.plankton[cell], this.plankton[cell] * 0.25)
    this.algae[cell] -= golden * BITE_COST
    this.plankton[cell] -= blue * BITE_COST
    creature.energy = Math.min(creature.energy + golden + blue, creature.mass * 2.4)
  }

  private attack(hunter: Creature, prey: Creature): void {
    if (hunter.cooldown > 0) return
    hunter.cooldown = 0.7
    hunter.bite = 1
    const force = hunter.mass * (0.3 + hunter.genome.diet) * (0.45 + this.random())
    const defence = prey.mass * (0.34 + prey.genome.armor * 1.6)
    if (force < defence) {
      hunter.energy -= hunter.mass * 0.07 * (1 + prey.genome.armor)
      return
    }
    hunter.prey++
    hunter.energy = Math.min(hunter.energy + (prey.energy * 0.6 + prey.mass * 0.8) * (0.35 + 0.65 * hunter.genome.diet), hunter.mass * 2.4)
    if (!this.hunterSeen) {
      this.hunterSeen = true
      this.events.push({ kind: "firstHunter", species: hunter.species })
    }
    this.kill(prey)
  }

  private divide(parent: Creature): void {
    const genome = mutate(parent.genome, this.random)
    let species = parent.species
    if (geneticDistance(genome, species.founder) > NEW_SPECIES_DISTANCE) {
      // Join a living cousin when one is already close enough, otherwise found a new species.
      const cousin = this.species.find((entry) => entry.extinctAt === null && geneticDistance(genome, entry.founder) < NEW_SPECIES_DISTANCE * 0.8)
      species = cousin ?? this.addSpecies(genome, parent.species)
    }
    parent.energy *= 0.5
    parent.children++
    this.births++
    const child = this.addCreature(species, genome, parent.x, parent.y, parent.generation + 1, 0)
    child.energy = parent.energy
    child.heading = parent.heading + Math.PI * (0.6 + this.random() * 0.8)
  }

  private kill(creature: Creature): void {
    creature.dead = true
    const cell = this.cellAt(creature.x, creature.y)
    this.plankton[cell] = Math.min(1, this.plankton[cell] + creature.mass * 0.25)
  }

  private bury(): void {
    let kept = 0
    for (const creature of this.creatures) {
      if (!creature.dead) {
        this.creatures[kept++] = creature
        continue
      }
      const { species } = creature
      species.population--
      if (species.population === 0) {
        species.extinctAt = this.time
        if (species.peak >= ESTABLISHED) this.events.push({ kind: "extinction", species })
      }
    }
    this.creatures.length = kept
  }

  private dragSpine(creature: Creature): void {
    const { spine } = creature
    spine[0] = creature.x
    spine[1] = creature.y
    const gap = creature.radius * 0.62
    for (let i = 1; i < creature.segments; i++) {
      const dx = spine[i * 2] - spine[i * 2 - 2]
      const dy = spine[i * 2 + 1] - spine[i * 2 - 1]
      const distance = Math.hypot(dx, dy) || 1
      const pull = distance > gap ? gap / distance : 1
      spine[i * 2] = spine[i * 2 - 2] + dx * pull
      spine[i * 2 + 1] = spine[i * 2 - 1] + dy * pull
    }
  }

  private sample(): void {
    this.nextSample += 1
    const counts = new Map<number, number>()
    for (const species of this.species) if (species.population > 0) counts.set(species.id, species.population)
    this.history.push({ time: this.time, counts })
  }
}
