import { clamp, TAU } from "../../shared/math.ts"

/** A letter that has left its word. */
export interface Body {
  char: string
  x: number
  y: number
  vx: number
  vy: number
  angle: number
  spin: number
  radius: number
  fontSize: number
  /** Where the letter is being called, instead of falling. */
  goal: { x: number; y: number; angle: number; fontSize: number } | null
  age: number
  isShard: boolean
}

const GRAVITY = 2400
const BOUNCE = 0.28

/** Round letters falling on one another. Small, but enough for a couple of hundred of them. */
export class Pile {
  readonly bodies: Body[] = []
  width = 1
  floor = 1

  add(body: Pick<Body, "char" | "x" | "y" | "fontSize"> & Partial<Body>): Body {
    const created: Body = {
      vx: (Math.random() - 0.5) * 90,
      vy: -60 - Math.random() * 90,
      angle: 0,
      spin: (Math.random() - 0.5) * 5,
      radius: body.fontSize * 0.3,
      goal: null,
      age: 0,
      isShard: false,
      ...body,
    }
    this.bodies.push(created)
    // The oldest letters are the first to be forgotten.
    if (this.bodies.length > 170) this.bodies.splice(this.bodies.findIndex((other) => !other.goal && !other.isShard), 1)
    return created
  }

  remove(body: Body): void {
    const index = this.bodies.indexOf(body)
    if (index >= 0) this.bodies.splice(index, 1)
  }

  at(x: number, y: number): Body | null {
    let best: Body | null = null
    let bestDistance = 14
    for (const body of this.bodies) {
      const distance = Math.hypot(body.x - x, body.y - y) - body.radius - (body.isShard ? 14 : 0)
      if (distance < bestDistance) {
        bestDistance = distance
        best = body
      }
    }
    return best
  }

  /** Returns the hardest landing of this step, to give it a sound. */
  step(dt: number): number {
    let impact = 0
    const { bodies, floor, width } = this
    for (const body of bodies) {
      body.age += dt
      if (body.goal) {
        const pull = 1 - Math.exp(-7 * dt)
        body.vx = body.vy = 0
        body.x += (body.goal.x - body.x) * pull
        body.y += (body.goal.y - body.y) * pull
        body.fontSize += (body.goal.fontSize - body.fontSize) * pull
        const turn = ((((body.goal.angle - body.angle) % TAU) + TAU * 1.5) % TAU) - TAU / 2
        body.angle += turn * pull
        continue
      }
      body.vy += GRAVITY * dt
      body.x += body.vx * dt
      body.y += body.vy * dt
      body.angle += body.spin * dt
    }
    for (let pass = 0; pass < 3; pass++) {
      for (let i = 0; i < bodies.length; i++) {
        const a = bodies[i]
        if (a.goal) continue
        for (let j = i + 1; j < bodies.length; j++) {
          const b = bodies[j]
          if (b.goal) continue
          const dx = b.x - a.x
          const dy = b.y - a.y
          const reach = a.radius + b.radius
          const square = dx * dx + dy * dy
          if (square >= reach * reach || square === 0) continue
          const distance = Math.sqrt(square)
          const nx = dx / distance
          const ny = dy / distance
          const push = (reach - distance) * 0.5
          a.x -= nx * push
          a.y -= ny * push
          b.x += nx * push
          b.y += ny * push
          const closing = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny
          if (closing < 0) {
            const impulse = -closing * 0.5 * (1 + BOUNCE * 0.5)
            a.vx -= nx * impulse
            a.vy -= ny * impulse
            b.vx += nx * impulse
            b.vy += ny * impulse
          }
        }
        if (a.y > floor - a.radius) {
          if (pass === 0 && a.vy > 260) impact = Math.max(impact, a.vy)
          a.y = floor - a.radius
          a.vy = a.vy > 120 ? -a.vy * BOUNCE : 0
          a.vx *= 0.9
          a.spin = a.vx / a.radius
        }
        if (a.x < a.radius || a.x > width - a.radius) {
          a.x = clamp(a.x, a.radius, width - a.radius)
          a.vx *= -BOUNCE
        }
      }
    }
    for (const body of bodies) {
      body.vx *= 1 - 0.7 * dt
      body.spin *= 1 - 2.2 * dt
      if (Math.abs(body.vx) + Math.abs(body.vy) < 6) body.vx = 0
    }
    return impact
  }
}
