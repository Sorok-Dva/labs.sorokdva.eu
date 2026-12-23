import { clamp } from "../../../shared/math.ts"

/**
 * Values that change along the way, given at a few orders of magnitude: smooth in between, and never past the values given.
 * With a `unit`, a value can go through several orders of magnitude itself.
 */
export class Track<Name extends string> {
  private readonly names: readonly Name[]
  private readonly at: number[]
  private readonly rows: number[][]
  private readonly slopes: number[][]
  private readonly unit: number

  constructor(names: readonly Name[], rows: readonly (readonly number[])[], unit = 0) {
    this.names = names
    this.unit = unit
    this.at = rows.map(([at]) => at)
    this.rows = rows.map(([, ...values]) => values.map((value) => (unit ? Math.asinh(value / unit) : value)))
    this.slopes = this.rows.map((row, i) =>
      row.map((value, k) => {
        if (!i || i === rows.length - 1) return 0
        const [before, after] = [(value - this.rows[i - 1][k]) / (this.at[i] - this.at[i - 1]), (this.rows[i + 1][k] - value) / (this.at[i + 1] - this.at[i])]
        return before * after <= 0 ? 0 : (2 * before * after) / (before + after)
      }),
    )
  }

  read(at: number): Record<Name, number> {
    const last = this.at.length - 1
    const next = clamp(this.at.findIndex((x) => x > at), at >= this.at[last] ? last : 1, last)
    const span = this.at[next] - this.at[next - 1]
    const u = clamp((at - this.at[next - 1]) / span, 0, 1)
    const [a, b, c, d] = [(1 + 2 * u) * (1 - u) ** 2, u * (1 - u) ** 2 * span, u * u * (3 - 2 * u), u * u * (u - 1) * span]
    const read = {} as Record<Name, number>
    this.names.forEach((name, k) => {
      const value = a * this.rows[next - 1][k] + b * this.slopes[next - 1][k] + c * this.rows[next][k] + d * this.slopes[next][k]
      read[name] = this.unit ? this.unit * Math.sinh(value) : value
    })
    return read
  }
}
