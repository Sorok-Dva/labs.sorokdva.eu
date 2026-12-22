import { formatNumber, t } from "../../shared/i18n.ts"
import { lerp, TAU } from "../../shared/math.ts"

export const INK = "#0d1220"
const EXCESS = "#ff4f3d"
const TRUE_SIZE = "#1f7fd6"

/** What the visitor adjusts, drawn around the origin in a box of about 800 by 460. */
export interface Trial {
  id: string
  name: [string, string]
  question: [string, string]
  truth: number
  /** Distance covered by the slider. */
  span: number
  /** Signed error, in the unit used by `verdict`. */
  error(value: number): number
  verdict(error: number): string
  /** `reveal` goes from 0 to 1 once the visitor has answered: the scenery fades and the measure appears. */
  draw(context: CanvasRenderingContext2D, value: number, reveal: number, time: number): void
}

function line(context: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, color = INK, width = 6): void {
  context.strokeStyle = color
  context.lineWidth = width
  context.lineCap = "butt"
  context.beginPath()
  context.moveTo(x1, y1)
  context.lineTo(x2, y2)
  context.stroke()
}

function disc(context: CanvasRenderingContext2D, x: number, y: number, radius: number, color = INK): void {
  context.fillStyle = color
  context.beginPath()
  context.arc(x, y, Math.max(0, radius), 0, TAU)
  context.fill()
}

function fins(context: CanvasRenderingContext2D, x: number, y: number, direction: number): void {
  line(context, x, y, x + direction * 42, y - 38)
  line(context, x, y, x + direction * 42, y + 38)
}

function percent(value: number, truth: number): number {
  return (value / truth - 1) * 100
}

/** Shows by how much a horizontal segment is too long or too short. */
function measureSegment(context: CanvasRenderingContext2D, x: number, y: number, value: number, truth: number, reveal: number): void {
  if (!reveal) return
  context.globalAlpha = reveal
  line(context, x, y + 30, x + truth * reveal, y + 30, TRUE_SIZE, 6)
  line(context, x + truth, y + 22, x + truth, y - 14, TRUE_SIZE, 2)
  if (Math.abs(value - truth) > 1) line(context, x + Math.min(value, truth), y, x + Math.max(value, truth), y, EXCESS, 10)
  context.globalAlpha = 1
}

function lengthVerdict(error: number): string {
  if (Math.abs(error) < 0.8) return t("Parfait, à un cheveu près.", "Perfect, within a hair.")
  const amount = formatNumber(Math.abs(error), 1)
  return error > 0 ? t(`Trop long de ${amount} %.`, `${amount}% too long.`) : t(`Trop court de ${amount} %.`, `${amount}% too short.`)
}

const SEGMENT = 300

export const TRIALS: Trial[] = [
  {
    id: "control",
    name: ["Deux traits nus", "Two bare lines"],
    question: ["Donnez au trait du bas la longueur de celui du haut.", "Make the bottom line as long as the top one."],
    truth: SEGMENT,
    span: 260,
    error: (value) => percent(value, SEGMENT),
    verdict: (error) => `${lengthVerdict(error)} ${t("Votre œil est un bon instrument, retenez-le.", "Your eye is a good instrument, remember that.")}`,
    draw(context, value, reveal) {
      line(context, -210, -70, -210 + SEGMENT, -70)
      line(context, -110, 70, -110 + value, 70)
      measureSegment(context, -110, 70, value, SEGMENT, reveal)
    },
  },
  {
    id: "muller-lyer",
    name: ["Les mêmes, avec des plumes", "The same ones, with feathers"],
    question: ["Même exercice, mêmes traits. J’ai seulement ajouté des plumes.", "Same exercise, same lines. I only added feathers."],
    truth: SEGMENT,
    span: 260,
    error: (value) => percent(value, SEGMENT),
    verdict: lengthVerdict,
    draw(context, value, reveal) {
      line(context, -210, -80, -210 + SEGMENT, -80)
      line(context, -110, 80, -110 + value, 80)
      context.globalAlpha = 1 - reveal
      fins(context, -210, -80, -1)
      fins(context, -210 + SEGMENT, -80, 1)
      fins(context, -110, 80, 1)
      fins(context, -110 + value, 80, -1)
      context.globalAlpha = 1
      measureSegment(context, -110, 80, value, SEGMENT, reveal)
    },
  },
  {
    id: "ebbinghaus",
    name: ["Le rond bien entouré", "The disc in good company"],
    question: ["Donnez au rond de droite la taille du rond au centre des gros.", "Make the right disc the same size as the one among the big ones."],
    truth: 46,
    span: 48,
    error: (value) => percent(value, 46),
    verdict(error) {
      if (Math.abs(error) < 0.8) return t("Parfait, à un cheveu près.", "Perfect, within a hair.")
      const amount = formatNumber(Math.abs(error), 1)
      return error > 0 ? t(`Trop grand de ${amount} %.`, `${amount}% too large.`) : t(`Trop petit de ${amount} %.`, `${amount}% too small.`)
    },
    draw(context, value, reveal) {
      context.globalAlpha = 1 - reveal
      for (let i = 0; i < 6; i++) disc(context, -190 + Math.cos((i * TAU) / 6) * 138, Math.sin((i * TAU) / 6) * 138, 60, "#7cc4ff")
      for (let i = 0; i < 9; i++) disc(context, 210 + Math.cos((i * TAU) / 9) * 86, Math.sin((i * TAU) / 9) * 86, 13, "#7cc4ff")
      context.globalAlpha = 1
      disc(context, -190, 0, 46)
      disc(context, 210, 0, value)
      if (!reveal) return
      context.globalAlpha = reveal
      context.lineWidth = 5
      context.strokeStyle = Math.abs(value - 46) < 0.4 ? TRUE_SIZE : EXCESS
      context.beginPath()
      // The model travels to its copy so that both can be compared directly.
      context.arc(lerp(-190, 210, reveal), 0, 46, 0, TAU)
      context.stroke()
      context.globalAlpha = 1
    },
  },
  {
    id: "vertical",
    name: ["Le poteau et le sol", "The post and the ground"],
    question: ["Faites le poteau aussi haut que le sol est large.", "Make the post as tall as the ground is wide."],
    truth: SEGMENT,
    span: 230,
    error: (value) => percent(value, SEGMENT),
    verdict(error) {
      if (Math.abs(error) < 0.8) return t("Parfait, à un cheveu près.", "Perfect, within a hair.")
      const amount = formatNumber(Math.abs(error), 1)
      return error > 0
        ? t(`Trop haut de ${amount} %.`, `${amount}% too tall.`)
        : t(`Trop bas de ${amount} %. Un trait debout paraît plus long qu’un trait couché.`, `${amount}% too short. A standing line looks longer than a lying one.`)
    },
    draw(context, value, reveal) {
      line(context, -SEGMENT / 2, 170, SEGMENT / 2, 170)
      line(context, 0, 170, 0, 170 - value)
      if (!reveal) return
      // The ground stands up next to the post.
      context.save()
      context.globalAlpha = reveal
      context.translate(SEGMENT / 2, 170)
      context.rotate((reveal * TAU) / 4)
      line(context, 0, 0, -SEGMENT, 0, TRUE_SIZE, 6)
      context.restore()
      if (Math.abs(value - SEGMENT) > 1) line(context, 0, 170 - Math.min(value, SEGMENT), 0, 170 - Math.max(value, SEGMENT), EXCESS, 10)
      context.globalAlpha = 1
    },
  },
  {
    id: "contrast",
    name: ["Deux gris", "Two greys"],
    question: ["Donnez au carré de droite le même gris que celui de gauche.", "Give the right square the same grey as the left one."],
    truth: 128,
    span: 150,
    error: (value) => percent(value, 128),
    verdict(error) {
      if (Math.abs(error) < 1) return t("Parfait, le même gris.", "Perfect, the same grey.")
      const amount = formatNumber(Math.abs(error), 1)
      return error > 0 ? t(`Trop clair de ${amount} %.`, `${amount}% too light.`) : t(`Trop sombre de ${amount} %.`, `${amount}% too dark.`)
    },
    draw(context, value, reveal) {
      context.globalAlpha = 1 - reveal * 0.93
      context.fillStyle = "rgb(22,22,22)"
      context.fillRect(-370, -170, 370, 340)
      context.fillStyle = "rgb(238,238,238)"
      context.fillRect(0, -170, 370, 340)
      context.globalAlpha = 1
      context.fillStyle = "rgb(128,128,128)"
      context.fillRect(-245, -60, 120, 120)
      // A bridge of the true grey crosses over to the answer.
      if (reveal) context.fillRect(-125, -22, 250 * reveal + 60 * reveal, 44)
      const grey = Math.round(value)
      context.fillStyle = `rgb(${grey},${grey},${grey})`
      context.fillRect(125, -60, 120, 120)
      if (reveal) {
        context.fillStyle = "rgb(128,128,128)"
        context.fillRect(125, -22, 60 * reveal, 44)
      }
    },
  },
  {
    id: "poggendorff",
    name: ["Le trait derrière la tour", "The line behind the tower"],
    question: ["Un seul trait droit passe derrière la tour. Remettez sa sortie en face.", "One straight line passes behind the tower. Line up its exit."],
    truth: 0,
    span: 170,
    error: (value) => (value / 130) * 100,
    verdict(error) {
      if (Math.abs(error) < 2) return t("Parfait, il ressort au bon endroit.", "Perfect, it comes out in the right place.")
      const amount = formatNumber(Math.abs(error))
      return t(`À côté de ${amount} % de la largeur de la tour.`, `Off by ${amount}% of the tower’s width.`)
    },
    draw(context, value, reveal) {
      const slope = -0.95
      line(context, -225, -225 * slope, -65, -65 * slope)
      line(context, 65, 65 * slope + value, 225, 225 * slope + value)
      context.globalAlpha = 1 - reveal * 0.86
      context.fillStyle = "#ffc978"
      context.fillRect(-65, -205, 130, 410)
      context.globalAlpha = 1
      if (!reveal) return
      context.globalAlpha = reveal
      context.setLineDash([14, 10])
      line(context, -65, -65 * slope, -65 + 290 * reveal, (-65 + 290 * reveal) * slope, TRUE_SIZE, 4)
      context.setLineDash([])
      context.globalAlpha = 1
    },
  },
  {
    id: "zollner",
    name: ["Les rails chevelus", "The hairy rails"],
    question: ["Redressez ces rails jusqu’à ce qu’ils soient parallèles.", "Straighten these rails until they are parallel."],
    truth: 0,
    span: 13,
    error: (value) => value * 2,
    verdict(error) {
      if (Math.abs(error) < 0.3) return t("Parfait, parallèles.", "Perfect, parallel.")
      const amount = formatNumber(Math.abs(error), 1)
      return t(`Deux rails voisins s’écartent encore de ${amount}°.`, `Two neighbouring rails still diverge by ${amount}°.`)
    },
    draw(context, value, reveal) {
      for (let i = 0; i < 5; i++) {
        const sign = i % 2 ? 1 : -1
        context.save()
        context.translate(0, (i - 2) * 82)
        context.rotate((sign * value * TAU) / 360)
        line(context, -340, 0, 340, 0, INK, 5)
        context.globalAlpha = 1 - reveal
        for (let x = -320; x <= 320; x += 32) line(context, x - sign * 17, -22, x + sign * 17, 22, INK, 4)
        context.restore()
      }
      if (!reveal) return
      context.globalAlpha = reveal
      for (let i = 0; i < 5; i++) line(context, -340, (i - 2) * 82, -340 + 680 * reveal, (i - 2) * 82, TRUE_SIZE, 2)
      context.globalAlpha = 1
    },
  },
  {
    id: "flash-lag",
    name: ["L’éclair en retard", "The late flash"],
    question: ["Le point bleu tourne. Réglez l’éclair pour qu’il apparaisse juste en face de lui.", "The blue dot goes round. Set the flash so that it appears right next to it."],
    truth: 0,
    span: 80,
    error: (value) => value,
    verdict(error) {
      if (Math.abs(error) < 2) return t("Parfait, en face.", "Perfect, side by side.")
      const amount = formatNumber(Math.abs(error))
      return error > 0
        ? t(`Placé ${amount}° trop loin devant : vous voyez l’éclair en retard sur le point.`, `Placed ${amount}° too far ahead: you see the flash lagging behind the dot.`)
        : t(`Placé ${amount}° trop loin derrière.`, `Placed ${amount}° too far behind.`)
    },
    draw(context, value, reveal, time) {
      const period = 1.7
      const speed = TAU * 0.42
      const beat = Math.floor(time / period)
      const since = time - beat * period
      const flashAngle = beat * period * speed
      const angle = reveal ? flashAngle : time * speed
      context.lineWidth = 2
      context.strokeStyle = "rgba(13,18,32,0.18)"
      context.beginPath()
      context.arc(0, 0, 150, 0, TAU)
      context.stroke()
      disc(context, 0, 0, 5)
      disc(context, Math.cos(angle) * 150, Math.sin(angle) * 150, 17, TRUE_SIZE)
      if (since < 0.05 || reveal) {
        const at = flashAngle + (value * TAU) / 360
        disc(context, Math.cos(at) * 198, Math.sin(at) * 198, 17, EXCESS)
      }
      if (!reveal) return
      context.globalAlpha = reveal
      line(context, 0, 0, Math.cos(flashAngle) * 225, Math.sin(flashAngle) * 225, TRUE_SIZE, 2)
      context.globalAlpha = 1
    },
  },
]

/** Trials whose errors are percentages of a length, and can be compared with the bare lines. */
export const LENGTH_TRIALS = ["muller-lyer", "ebbinghaus", "vertical"]
