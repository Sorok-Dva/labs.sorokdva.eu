/** Days on which the lab behaves differently. The date is the visitor's own, whatever it claims to be. */
export type Occasion = "birthday" | "four-two-forty-two" | "year-forty-two"

export function occasionOn(date: Date): Occasion | null {
  const year = date.getFullYear()
  const month = date.getMonth() + 1
  const day = date.getDate()
  // Sorok-Dva turns forty-two, and "sorok dva" means forty-two.
  if (year === 2040 && month === 7 && day === 10) return "birthday"
  if (year === 2042) return month === 2 && day === 4 ? "four-two-forty-two" : "year-forty-two"
  return null
}
