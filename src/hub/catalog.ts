import { t } from "../shared/i18n.ts"

export type SpecimenKind = "microcosm" | "swarm" | "forest" | "illusions" | "fractals" | "letters"
export type DrawerKind = "experience" | "fake" | "eyes" | "slam" | "recursive" | "stuck" | "random" | "empty" | "about"

export interface Experience {
  id: string
  path: string
  title: string
  line: string
  color: string
  specimen: SpecimenKind
}

export const EXPERIENCES: Experience[] = [
  {
    id: "microcosm",
    path: "/experiences/microcosm",
    title: "Microcosm",
    line: t("Une goutte d’eau, un seul ancêtre. Vous êtes le soleil.", "One drop of water, one ancestor. You are the sun."),
    color: "#ffc978",
    specimen: "microcosm",
  },
  {
    id: "drone-swarm",
    path: "/experiences/drone-swarm",
    title: "Swarm Intel",
    line: t("1 500 poissons. Un seul vous écoute.", "1,500 fish. Only one is listening to you."),
    color: "#7cc4ff",
    specimen: "swarm",
  },
  {
    id: "foret-procedurale",
    path: "/experiences/foret-procedurale",
    title: t("Forêt procédurale", "Procedural forest"),
    line: t("Elle ne vit que si vous arrêtez de bouger.", "It only lives while you stay still."),
    color: "#e8973c",
    specimen: "forest",
  },
  {
    id: "illusions-visuelles",
    path: "/experiences/illusions-visuelles",
    title: t("Illusions visuelles", "Visual illusions"),
    line: t("Réglez à l’œil. La machine mesure l’erreur.", "Adjust by eye. The machine measures how wrong you are."),
    color: "#f3f1e9",
    specimen: "illusions",
  },
  {
    id: "fractales-vivantes",
    path: "/experiences/fractales-vivantes",
    title: t("Fractales vivantes", "Living fractals"),
    line: t("Tracez un trait. Il se répète en lui-même.", "Draw one stroke. It repeats inside itself."),
    color: "#ff6b5b",
    specimen: "fractals",
  },
  {
    id: "lettres-muettes",
    path: "/experiences/lettres-muettes",
    title: t("Lettres muettes", "Silent letters"),
    line: t("Écrivez. Ce qui ne se prononce pas tombe.", "Write in French. Whatever is not pronounced falls off."),
    color: "#97a0b5",
    specimen: "letters",
  },
]

export interface DrawerSpec {
  kind: DrawerKind
  /** Position and size in grid cells, from the top left corner. */
  x: number
  y: number
  w: number
  h: number
  label: string
  experience?: Experience
}

function experienceDrawer(id: string, x: number, y: number, w: number, h: number): DrawerSpec {
  const experience = EXPERIENCES.find((entry) => entry.id === id)
  if (!experience) throw new Error(`Tiroir sans expérience : ${id}`)
  return { kind: "experience", x, y, w, h, label: experience.title, experience }
}

export const GRID = { columns: 6, rows: 6 }

export const DRAWERS: DrawerSpec[] = [
  experienceDrawer("microcosm", 0, 0, 2, 2),
  { kind: "fake", x: 2, y: 0, w: 1, h: 1, label: t("Vrai", "Real") },
  experienceDrawer("drone-swarm", 3, 0, 3, 1),
  { kind: "eyes", x: 2, y: 1, w: 1, h: 1, label: t("Chut", "Shh") },
  experienceDrawer("illusions-visuelles", 3, 1, 2, 2),
  { kind: "slam", x: 5, y: 1, w: 1, h: 1, label: t("Non", "No") },
  experienceDrawer("lettres-muettes", 0, 2, 3, 1),
  { kind: "about", x: 5, y: 2, w: 1, h: 1, label: "42" },
  experienceDrawer("foret-procedurale", 0, 3, 4, 2),
  { kind: "recursive", x: 4, y: 3, w: 1, h: 1, label: "Labs" },
  { kind: "stuck", x: 5, y: 3, w: 1, h: 1, label: t("Coincé", "Stuck") },
  experienceDrawer("fractales-vivantes", 4, 4, 2, 2),
  { kind: "random", x: 0, y: 5, w: 2, h: 1, label: t("Au hasard", "At random") },
  { kind: "empty", x: 2, y: 5, w: 2, h: 1, label: t("Vide", "Empty") },
]
