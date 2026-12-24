export const PAPER = "#fcfbf7"
/** The table under the paper, once one is high enough to see it. */
export const TABLE = "#dcd9d0"
/** The same two once everybody sleeps. */
export const NIGHT = { paper: "#aab3cd", table: "#262b3e" }
/** The morning after a snowy night: with a white sky, nobody would see it. */
export const SNOWY = { sky: "#d3dbe8", ground: "#ffffff" }
/** The only red of the picture that matters: whoever is looking. */
export const YOU = "#d9452e"
/** What typewriters write with. */
export const TYPED = "#3a3c46"

/** Screen colours, as three numbers from 0 to 1. */
export function toRgb(hex: string): [number, number, number] {
  const value = Number.parseInt(hex.slice(1), 16)
  return [(value >> 16) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255]
}
