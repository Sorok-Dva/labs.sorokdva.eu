import { t } from "../shared/i18n.ts"

export type SpecimenKind = "microcosm" | "swarm" | "forest" | "illusions" | "fractals" | "letters" | "cat" | "magnifier" | "phone" | "ant" | "ring" | "braid" | "facade"
export type DrawerKind = "experience" | "fake" | "eyes" | "slam" | "recursive" | "stuck" | "random" | "empty" | "about"

export interface Experience {
  id: string
  path: string
  title: string
  line: string
  color: string
  specimen: SpecimenKind
  /** Said next to its name until everybody has had time to notice. */
  isNew?: boolean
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
  {
    id: "personne-1-resultat",
    path: "/experiences/personne-1-resultat",
    title: t("Personne : 1 résultat", "Nobody: 1 result"),
    line: t("Une pièce noire et sans fond. La lampe, c’est Ctrl+F.", "A dark room with no bottom. The lamp is Ctrl+F."),
    color: "#ffe04a",
    specimen: "magnifier",
    isNew: true,
  },
  {
    id: "le-detour",
    path: "/experiences/le-detour",
    title: t("Le détour", "The detour"),
    line: t("Traversez l’écran. Il y a un chat sur le chemin.", "Cross the screen. There is a cat on the way."),
    color: "#a8cf9b",
    specimen: "cat",
    isNew: true,
  },
  {
    id: "ecran-moteur",
    path: "/experiences/ecran-moteur",
    title: t("Votre écran est un moteur", "Your screen is an engine"),
    line: t("Lâchez-le dans l’espace. Sa lumière le pousse.", "Let go of it in space. Its own light pushes it."),
    color: "#8fe3d6",
    specimen: "phone",
    isNew: true,
  },
  {
    id: "les-echasses",
    path: "/experiences/les-echasses",
    title: t("Les échasses", "The stilts"),
    line: t("Rentrez au nid à l’aveugle. Vous êtes une fourmi.", "Find your nest blind. You are an ant."),
    color: "#e2b67b",
    specimen: "ant",
    isNew: true,
  },
  {
    id: "bouchon-fantome",
    path: "/experiences/bouchon-fantome",
    title: t("Le bouchon fantôme", "The phantom jam"),
    line: t("Suivez le visiteur d’avant. Le prochain vous suivra.", "Follow the visitor before you. The next one will follow you."),
    color: "#b9a0ff",
    specimen: "ring",
    isNew: true,
  },
  {
    id: "un-peu-plus-tot",
    path: "/experiences/un-peu-plus-tot",
    title: t("Un peu plus tôt", "A little earlier"),
    line: t("Quarante-deux secondes. Quelqu’un vient vous voir.", "Forty-two seconds. Somebody comes to see you."),
    color: "#ff8a6b",
    specimen: "braid",
    isNew: true,
  },
  {
    id: "retournez-vous",
    path: "/experiences/retournez-vous",
    title: t("Retournez-vous", "Turn around"),
    line: t("Une place de village. Regardez derrière vous, vite.", "A village square. Look behind you, quickly."),
    color: "#f4a6bb",
    specimen: "facade",
    isNew: true,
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

export const GRID = { columns: 7, rows: 7 }

export const DRAWERS: DrawerSpec[] = [
  experienceDrawer("microcosm", 0, 0, 2, 2),
  { kind: "fake", x: 2, y: 0, w: 1, h: 1, label: t("Vrai", "Real") },
  experienceDrawer("drone-swarm", 3, 0, 3, 1),
  { kind: "slam", x: 6, y: 0, w: 1, h: 1, label: t("Non", "No") },
  { kind: "eyes", x: 2, y: 1, w: 1, h: 1, label: t("Chut", "Shh") },
  experienceDrawer("illusions-visuelles", 3, 1, 2, 2),
  experienceDrawer("personne-1-resultat", 5, 1, 2, 2),
  experienceDrawer("lettres-muettes", 0, 2, 2, 1),
  { kind: "random", x: 2, y: 2, w: 1, h: 1, label: t("Hasard", "Random") },
  experienceDrawer("foret-procedurale", 0, 3, 4, 2),
  experienceDrawer("le-detour", 4, 3, 2, 1),
  { kind: "about", x: 6, y: 3, w: 1, h: 1, label: "42" },
  { kind: "recursive", x: 4, y: 4, w: 1, h: 1, label: "Labs" },
  experienceDrawer("ecran-moteur", 5, 4, 2, 1),
  experienceDrawer("les-echasses", 0, 5, 2, 1),
  experienceDrawer("retournez-vous", 2, 5, 2, 1),
  { kind: "stuck", x: 4, y: 5, w: 1, h: 1, label: t("Coincé", "Stuck") },
  experienceDrawer("fractales-vivantes", 5, 5, 2, 2),
  experienceDrawer("bouchon-fantome", 0, 6, 2, 1),
  experienceDrawer("un-peu-plus-tot", 2, 6, 2, 1),
  { kind: "empty", x: 4, y: 6, w: 1, h: 1, label: t("Vide", "Empty") },
]
