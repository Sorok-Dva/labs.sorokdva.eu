export type Legs = "normal" | "stilts" | "stumps"

/** Length of one step, in ordinary steps. These ratios are the page's own, not those of the publication. */
export const STRIDE: Record<Legs, number> = { normal: 1, stilts: 1.45, stumps: 0.6 }

export interface Homecoming {
  /** Steps it took to reach the food. */
  out: number
  /** Steps taken on the way back before stopping. */
  back: number
  legs: Legs
  /** Distance to the nest in ordinary steps: positive beyond it, negative before it. */
  gap: number
}

export function comeHome(out: number, back: number, legs: Legs): Homecoming {
  return { out, back, legs, gap: Math.round((back * STRIDE[legs] - out) * 10) / 10 }
}

/** Whether the visitor took about as many steps back as out, whatever happened to the legs. */
export function hasCounted({ out, back }: Homecoming): boolean {
  return Math.abs(back - out) <= Math.max(2, out * 0.15)
}
