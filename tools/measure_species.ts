/**
 * Lets many drops of water live for six minutes and says which kinds of the bestiary settled in them.
 * Usage: node --no-warnings tools/measure_species.ts [number of drops, 96 by default] [first seed]
 * The first table fills FREQUENCIES in src/experiences/microcosm/kinds.ts, the second one shows what the light changes.
 */
import { availableParallelism } from "node:os"
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads"
import { KINDS, kindOf, SHAPES, WAYS } from "../src/experiences/microcosm/kinds.ts"
import { ESTABLISHED, STEP, World } from "../src/experiences/microcosm/world.ts"

const MINUTES = 6

/** The different ways visitors hold the light. */
const HABITS: { name: string; move(world: World, time: number): void }[] = [
  { name: "still, in the middle", move: () => {} },
  { name: "still, in a corner", move: ({ lamp, width, height }) => Object.assign(lamp, { x: width * 0.15, y: height * 0.15 }) },
  {
    name: "in circles",
    move: ({ lamp, width, height }, time) => Object.assign(lamp, { x: width * (0.5 + 0.35 * Math.cos(time * 0.3)), y: height * (0.5 + 0.35 * Math.sin(time * 0.3)) }),
  },
  {
    name: "here and there",
    move: ({ lamp, width, height }, time) => {
      const stop = Math.floor(time / 20) * 600
      Object.assign(lamp, { x: width * ((stop * 0.618) % 1), y: height * ((stop * 0.414) % 1) })
    },
  },
]

/** Kinds of all the species that settled, one entry per species. */
function observe(seed: number): number[] {
  // Half of the drops are as large as on a phone.
  const area = seed % 2 ? 1_600_000 : 950_000
  const height = Math.sqrt(area / (seed % 2 ? 1.6 : 0.5))
  const world = new World(area / height, height, seed)
  const { move } = HABITS[seed % HABITS.length]
  for (let i = 0; i * STEP < MINUTES * 60 && world.creatures.length; i++) {
    move(world, i * STEP)
    world.step()
  }
  return world.species.filter((species) => species.peak >= ESTABLISHED).map((species) => KINDS.indexOf(kindOf(species.founder)))
}

if (isMainThread) {
  const [drops = 96, first = 1] = process.argv.slice(2).map(Number)
  const threads = Math.max(1, Math.floor(availableParallelism() / 2))
  const results: { seed: number; settled: number[] }[] = []
  await Promise.all(
    Array.from({ length: threads }, (_, thread) => {
      const seeds = Array.from({ length: drops }, (_, i) => first + i).filter((seed) => seed % threads === thread)
      return new Promise<void>((resolve, reject) => {
        const worker = new Worker(new URL(import.meta.url), { workerData: seeds })
        worker.on("message", (result) => results.push(result))
        worker.on("error", reject)
        worker.on("exit", () => resolve())
      })
    }),
  )
  console.log(`${results.length} drops. Percentage of them in which each kind settled:`)
  WAYS.forEach((way, row) => {
    const shares = SHAPES.map((_, column) => (100 * results.filter(({ settled }) => settled.includes(row * SHAPES.length + column)).length) / results.length)
    console.log(`${way.id.padEnd(14)}${shares.map((share) => share.toFixed(1).padStart(7)).join("")}`)
  })
  console.log("\nSpecies settled in each drop, by the way the light was held:")
  HABITS.forEach(({ name }, habit) => {
    const held = results.filter(({ seed }) => seed % HABITS.length === habit)
    const counts = WAYS.map((way, row) => {
      const settled = held.reduce((sum, result) => sum + result.settled.filter((kind) => Math.floor(kind / SHAPES.length) === row).length, 0)
      return `${way.id} ${(settled / held.length).toFixed(1)}`
    })
    console.log(`${name.padEnd(22)}${counts.join(", ")}`)
  })
} else {
  for (const seed of workerData as number[]) parentPort!.postMessage({ seed, settled: observe(seed) })
}
