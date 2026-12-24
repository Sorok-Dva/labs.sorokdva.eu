import type { Who } from "./life.ts"

/** Two colours for two of them, and clay for everybody else. */
export const COLORS: Record<Who, string> = {
  you: "#e23f1c",
  blue: "#2a50e0",
  still: "#cba99f",
  sun: "#d8ae72",
  moon: "#ead9bf",
  passer: "#a3b5a2",
  restless: "#a98a8c",
  late: "#ef9aa4",
}

export const PAGE = "#f7efeb"
export const GROUND = "#dfc9c3"
export const INK = "#33191f"
