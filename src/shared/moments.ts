/**
 * Small things that happen in the cabinet and that no histogram counts. The server only knows how to name these,
 * passes them on and keeps nothing.
 */
export const MOMENTS = ["allodex-passage", "ehdia", "letter", "somebody", "chase-over", "desert-seed", "everything-lit"] as const

export type Moment = (typeof MOMENTS)[number]

export function isMoment(value: unknown): value is Moment {
  return MOMENTS.includes(value as Moment)
}
