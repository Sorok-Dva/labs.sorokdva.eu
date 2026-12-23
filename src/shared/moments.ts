/**
 * Small things that happen in the cabinet and that no histogram counts. The server only knows how to name these
 * and passes them on. It keeps them for ninety days with the visit of whoever agreed to be recognised, and for nobody else.
 */
export const MOMENTS = ["allodex-passage", "ehdia", "letter", "somebody", "chase-over", "desert-seed", "everything-lit", "five-bolts", "two-plates", "new-keeper"] as const

export type Moment = (typeof MOMENTS)[number]

export function isMoment(value: unknown): value is Moment {
  return MOMENTS.includes(value as Moment)
}
