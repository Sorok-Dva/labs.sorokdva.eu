import { t } from "../../../shared/i18n.ts"
import { clamp } from "../../../shared/math.ts"
import { formatAge, formatSpan } from "../words.ts"
import { YEAR } from "../voyage.ts"
import { CHAPTERS, type Chapter, type Reel } from "./reel.ts"

/** When a sentence comes, in seconds since its chapter began. It stays until the next one, or until the end of the chapter. */
type Line = readonly [from: number, text: string]

export const LINES: Record<Chapter, readonly Line[]> = {
  hush: [],
  birth: [[0.7, t("Tout commence, partout à la fois.", "Everything begins, everywhere at once.")], [3.4, t("Les protons apparaissent. Ceux de votre main sont là.", "Protons appear. The ones in your hand are here.")]],
  nuclei: [[0.3, t("En quelques minutes, les premiers noyaux d’atomes.", "Within minutes, the first atomic nuclei.")]],
  glow: [[0.4, t("Le brouillard se lève. La lumière part dans tous les sens.", "The fog lifts. Light sets off in every direction.")]],
  stars: [[0.8, t("Puis il fait noir. Très longtemps.", "Then it is dark. For a very long time.")], [3.1, t("Les premières étoiles s’allument, sans doute vers ici.", "The first stars light up, probably around here.")]],
  galaxies: [[0.6, t("Des galaxies se rassemblent. La nôtre est là.", "Galaxies come together. Ours is one of them.")]],
  sun: [[0.6, t("Un nuage s’effondre sur lui-même. Au milieu, le Soleil.", "A cloud collapses. In the middle, the Sun.")]],
  moon: [[0.4, t("Un autre monde percute la jeune Terre, sans doute. De ses débris naît la Lune.", "Another world strikes the young Earth, most likely. The debris becomes the Moon.")]],
  sea: [[0.3, t("La croûte refroidit, l’eau retombe. Voilà sans doute les premiers océans.", "The crust cools, the water falls back. These are probably the first oceans.")]],
  cells: [[0.4, t("Quelque chose se divise en deux. C’est vivant, peut-être depuis plus longtemps encore.", "Something splits in two. It is alive, and perhaps has been for longer still.")]],
  oxygen: [[0.3, t("Des bactéries vivent de lumière et rejettent de l’oxygène. Le ciel change de couleur.", "Bacteria live on light and give off oxygen. The sky changes colour.")]],
  ice: [[0.3, t("La glace prend tout, ou presque, d’un pôle à l’autre.", "Ice takes everything, or nearly, from pole to pole.")]],
  cambrian: [[0.5, t("La mer se remplit d’animaux. Certains ont déjà des yeux.", "The sea fills with animals. Some already have eyes.")]],
  land: [[0.4, t("Les premières forêts.", "The first forests.")], [2.5, t("Et quelqu’un sort de l’eau.", "And somebody comes out of the water.")]],
  dinosaurs: [[0.4, t("Les dinosaures vivent ici depuis plus de 160 millions d’années.", "Dinosaurs have been here for over 160 million years.")], [3.9, t("Jusqu’à ce jour-là.", "Until that day.")]],
  flash: [[0.9, t("Un éclair, sans un bruit. Le son est encore loin.", "A flash, without a sound. The sound is still far away.")], [4.4, t("La terre tremble la première.", "The ground shakes first.")]],
  blast: [[0.3, t("Une heure plus tard, le souffle arrive.", "An hour later, the blast arrives.")], [2.9, ""]],
  fire: [[0.5, t("Puis le feu. Il brûle sans doute à plus de mille kilomètres à la ronde.", "Then the fire. It probably burns for more than a thousand kilometres around.")]],
  shroud: [[0.5, t("Les débris retombent sur toute la planète. La nuit tombe en plein midi.", "The debris falls back over the whole planet. Night comes at noon.")]],
  crater: [[0.5, t("Il reste un trou de près de 200 kilomètres. La mer s’y engouffre.", "What is left is a hole nearly 200 kilometres wide. The sea pours in.")]],
  scar: [[0.7, t("Il est toujours là, enfoui sous le Yucatán.", "It is still there, buried under Yucatán.")]],
  mammals: [[1.2, t("Des bêtes minuscules ont survécu. Vous descendez de l’une d’elles.", "A few tiny creatures made it through. You descend from one of them.")]],
  hands: [[0.4, t("On apprend à faire du feu.", "Somebody learns to make fire.")], [2.5, t("Quelqu’un pose sa main sur la pierre, et souffle de la couleur autour.", "Somebody puts a hand on the rock, and blows colour around it.")]],
  cities: [[0.4, t("Puis, en un siècle et demi à peine, la nuit s’allume.", "Then, in barely a century and a half, the night lights up.")]],
  home: [[1.4, t("Une ville parmi d’autres.", "One town among others.")], [5.5, t("Une rue, la nuit.", "A street, at night.")], [8.4, t("Un écran s’allume. Le vôtre.", "A screen lights up. Yours.")], [10.6, ""]],
}

/** Once the screen is on. */
export const LAST_WORDS = {
  headline: t("Il a fallu tout cela pour que quelqu’un lise cette phrase.", "It took all of this for somebody to read this sentence."),
  first: t("13,8 milliards d’années, en deux minutes et demie.", "13.8 billion years, in two and a half minutes."),
}

export interface Caption {
  /** What the clock says, and what it counts from. */
  clock: string
  since: string
  text: string
  /** From 0 to 1, while the sentence comes and goes. */
  presence: number
}

/** On the longest evening of all, time is counted from the light. From which second of the chapter, then what is said. */
const AFTERWARDS: Partial<Record<Chapter, readonly Line[]>> = {
  flash: [[0.2, t("à l’instant de l’impact", "at the moment of impact")], [3.9, t("environ 4 minutes après l’impact", "about 4 minutes after the impact")]],
  blast: [[0, t("environ une heure après l’impact", "about an hour after the impact")]],
  fire: [[0, t("dans les heures qui suivent", "in the hours that follow")]],
  shroud: [[0, t("quelques heures après l’impact", "a few hours after the impact")]],
  crater: [[0, t("le même jour", "the same day")]],
}

export function writeStamp(reel: Reel): Pick<Caption, "clock" | "since"> {
  const { chapter, seconds, stamp: { years, isAgo } } = reel
  if (chapter === "hush") return { clock: "", since: "" }
  if (chapter === "home") return { clock: t("Maintenant", "Now"), since: "" }
  if (chapter === "scar") return { clock: t("Aujourd’hui", "Today"), since: "" }
  if (isAgo) return { clock: t(`Il y a ${formatSpan(years * YEAR)}`, `${formatSpan(years * YEAR)} ago`), since: AFTERWARDS[chapter]?.findLast(([from]) => seconds >= from)?.[1] ?? "" }
  return { clock: formatAge(years * YEAR), since: t("après le commencement", "after the beginning") }
}

/** Seconds a sentence takes to come, and to go. */
const COMES = 0.45
const GOES = 0.35

export function captionOf(reel: Reel): Caption {
  const { chapter, seconds, index } = reel
  const lines = LINES[chapter]
  const i = lines.findLastIndex(([from]) => seconds >= from)
  const stamp = writeStamp(reel)
  if (i < 0) return { ...stamp, text: "", presence: 0 }
  const [from, text] = lines[i]
  const until = lines[i + 1]?.[0] ?? CHAPTERS[index].seconds
  return { ...stamp, text, presence: Math.min(clamp((seconds - from) / COMES, 0, 1), clamp((until - seconds) / GOES, 0, 1)) }
}
