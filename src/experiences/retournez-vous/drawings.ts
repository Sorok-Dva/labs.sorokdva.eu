import { TAU } from "../../shared/math.ts"
import { arc, bumps, type Pen, type Point, smooth } from "./pen.ts"

/** Gouache, always with a lot of water. */
export const TINT = {
  sky: "#cfe2ea",
  stone: "#efe6d2",
  cream: "#f6ead0",
  rose: "#f3d5c8",
  brick: "#dd9a7c",
  slate: "#aab4c6",
  leaf: "#bcd09c",
  moss: "#9dbb86",
  wood: "#c99d72",
  sun: "#f6cf5e",
  red: "#d9604a",
  blue: "#7fa6cf",
  green: "#6fa588",
  shade: "#dcdde4",
  water: "#a9d3df",
  dark: "#565a6b",
} as const

/** What a thing throws on the ground, so that it does not float. */
function shadow(pen: Pen, x: number, rx: number, ry = rx * 0.1): void {
  pen.washEllipse(x + rx * 0.15, -ry * 0.1, rx, ry, TINT.shade)
}

interface House {
  width: number
  /** Up to the edge of the roof. */
  height: number
  roof: number
  isGable?: boolean
  wall: string
  tiles: string
  floors: number
  bays: number
  shutters?: string
  sign?: string
  /** Colour of the blind above the shop window. */
  blind?: string
  door?: string
}

function pane(pen: Pen, x: number, y: number, width: number, height: number, shutters?: string): void {
  pen.washRect(x, y, width, height, TINT.sky)
  if (shutters) {
    const leaf = width * 0.46
    for (const left of [x - leaf - 0.06, x + width + 0.06]) {
      pen.washRect(left, y, leaf, height, shutters).rect(left, y, leaf, height, { weight: 0.7 })
      for (let i = 1; i < 5; i++) pen.line(left + leaf * 0.15, y + (height * i) / 5, left + leaf * 0.85, y + (height * i) / 5, { weight: 0.45 })
    }
  }
  pen.rect(x, y, width, height, { weight: 0.85 }).line(x + width / 2, y, x + width / 2, y + height, { weight: 0.6 })
  pen.line(x, y + height * 0.62, x + width, y + height * 0.62, { weight: 0.6 }).line(x - width * 0.12, y - 0.07, x + width * 1.12, y - 0.07, { weight: 0.9 })
}

export function house(pen: Pen, { width: w, height: h, roof, isGable, wall, tiles, floors, bays, shutters, sign, blind, door = TINT.wood }: House): void {
  const [l, r] = [-w / 2, w / 2]
  const over = 0.35
  const top: Point[] = isGable ? [[l - over, h - 0.1], [0, h + roof], [r + over, h - 0.1]] : [[l - over, h], [l + w * 0.13, h + roof], [r - w * 0.13, h + roof], [r + over, h]]
  pen.back([[l, 0], [r, 0], [r, h], ...[...top].reverse(), [l, h]])
  shadow(pen, 0, w * 0.56, 0.35)
  pen.wash([[l, 0], [r, 0], [r, h], [0, h + (isGable ? roof * 0.8 : 0)], [l, h]], wall)
  if (!isGable) pen.wash(top, tiles)
  pen.line(l, 0, l, h).line(r, h, r, 0)
  if (isGable) pen.path(top, { weight: 1.25 })
  else {
    pen.path([...top, top[0]], { weight: 1.1 })
    // A few tiles, and whoever looks fills in the rest.
    for (let i = 0; i < 16; i++) {
      const [x, y] = [pen.between(l + w * 0.1, r - w * 0.1), h + roof * pen.between(0.15, 0.85)]
      pen.curve([[x, y + 0.08], [x + 0.14, y], [x + 0.28, y + 0.08]], { weight: 0.55 })
    }
    const chimney = pen.random() < 0.5 ? l + w * 0.25 : r - w * 0.3
    pen.back([[chimney, h + roof * 0.7], [chimney + 0.7, h + roof * 0.7], [chimney + 0.7, h + roof + 0.9], [chimney, h + roof + 0.9]])
    pen.washRect(chimney, h + roof * 0.8, 0.7, roof * 0.2 + 0.8, TINT.brick).rect(chimney, h + roof * 0.75, 0.7, roof * 0.25 + 0.9, { weight: 0.8 })
  }
  const story = h / floors
  const bay = w / bays
  for (let floor = sign ? 1 : 0; floor < floors; floor++) {
    for (let i = 0; i < bays; i++) {
      if (!floor && i === Math.floor(bays / 2)) continue
      pane(pen, l + bay * (i + 0.5) - bay * 0.17, floor * story + story * 0.24, bay * 0.34, story * 0.52, shutters)
    }
  }
  if (sign) {
    const board = story * 0.86
    pen.backRect(l + 0.35, board - 0.05, w - 0.7, 0.72).rect(l + 0.35, board - 0.05, w - 0.7, 0.72, { weight: 0.8 })
    pen.write(sign, 0, board + 0.12, Math.min(0.4, ((w - 1.2) / sign.length / 5.6) * 6), { weight: 1.5 })
    // The window, the door, and a blind with stripes.
    const [left, wide] = [l + w * 0.09, w * 0.5]
    pen.washRect(left, 0.6, wide, story * 0.5, TINT.sky).rect(left, 0.6, wide, story * 0.52).line(left + wide / 2, 0.6, left + wide / 2, 0.6 + story * 0.5, { weight: 0.6 })
    const [foot, step] = [board - 0.62, (wide + 0.4) / 9]
    if (blind) {
      pen.back([[left - 0.2, foot], [left + wide + 0.2, foot], [left + wide, board - 0.08], [left, board - 0.08]])
      for (let i = 0; i < 9; i += 2) pen.wash([[left - 0.2 + i * step, foot], [left - 0.2 + (i + 1) * step, foot], [left + ((i + 1) * wide) / 9, board - 0.08], [left + (i * wide) / 9, board - 0.08]], blind)
      pen.path([[left, board - 0.08], [left - 0.2, foot], [left + wide + 0.2, foot], [left + wide, board - 0.08]], { weight: 0.8 })
    }
    const at = l + w * 0.7
    pen.washRect(at, 0, w * 0.17, story * 0.7, door).rect(at, 0, w * 0.17, story * 0.7).rect(at + w * 0.03, story * 0.25, w * 0.11, story * 0.36, { weight: 0.6 })
  } else {
    const wide = Math.min(1.3, bay * 0.5)
    const at = l + bay * (Math.floor(bays / 2) + 0.5) - wide / 2
    pen.washRect(at, 0, wide, story * 0.72, door).rect(at, 0, wide, story * 0.72).line(at + wide / 2, 0.1, at + wide / 2, story * 0.7, { weight: 0.5 }).ellipse(at + wide * 0.8, story * 0.33, 0.06, 0.06, { weight: 0.7 })
  }
  pen.line(l - 0.6, 0, r + 0.8, 0, { weight: 1.2 })
}

export function church(pen: Pen): void {
  const [w, h] = [5.4, 6.2]
  const left = -1.2
  pen.back([[left, 0], [left + w, 0], [left + w, h], [left + w / 2, h + 3.2], [left, h]])
  pen.back([[-4.2, 0], [-1.1, 0], [-1.1, 10.5], [-0.9, 10.6], [-2.65, 16.4], [-4.4, 10.6], [-4.2, 10.5]])
  shadow(pen, 0, 5.2, 0.4)
  pen.wash([[left, 0], [left + w, 0], [left + w, h], [left + w / 2, h + 3.2], [left, h]], TINT.stone).washRect(-4.2, 0, 3.1, 10.5, TINT.stone)
  pen.wash([[-4.4, 10.6], [-0.9, 10.6], [-2.65, 16.4]], TINT.slate)
  pen.line(left + w, 0, left + w, h).path([[left - 0.1, h - 0.2], [left + w / 2, h + 3.2], [left + w + 0.3, h - 0.2]], { weight: 1.3 })
  pen.line(-4.2, 0, -4.2, 10.5).line(-1.1, 10.5, -1.1, 0).line(-4.4, 10.55, -0.9, 10.55).path([[-4.4, 10.6], [-2.65, 16.4], [-0.9, 10.6]], { weight: 1.2 })
  pen.line(-2.65, 16.3, -2.65, 17.5, { weight: 0.9 }).line(-3, 17, -2.3, 17, { weight: 0.9 })
  // Eighteen minutes to five, all day long.
  pen.ellipse(-2.65, 8.9, 0.95, 0.95, { weight: 1.1 }).line(-2.65, 8.9, -2.65 + Math.sin(TAU * (4.7 / 12)) * 0.5, 8.9 + Math.cos(TAU * (4.7 / 12)) * 0.5, { weight: 1.3 }).line(-2.65, 8.9, -2.65 + Math.sin(TAU * 0.7) * 0.78, 8.9 + Math.cos(TAU * 0.7) * 0.78)
  for (let i = 0; i < 12; i++) {
    const [sin, cos] = [Math.sin((i / 12) * TAU), Math.cos((i / 12) * TAU)]
    pen.path([[-2.65 + sin * 0.8, 8.9 + cos * 0.8], [-2.65 + sin * 0.9, 8.9 + cos * 0.9]], { weight: 0.6 })
  }
  for (const y of [2.2, 5]) pen.path([[-3, y], [-3, y + 1.2], [-2.65, y + 1.7], [-2.3, y + 1.2], [-2.3, y], [-3, y]], { weight: 0.8 })
  const middle = left + w / 2
  pen.washEllipse(middle, 5.6, 0.8, 0.8, TINT.blue).ellipse(middle, 5.6, 0.85, 0.85).ellipse(middle, 5.6, 0.32, 0.32, { weight: 0.6 })
  for (let i = 0; i < 6; i++) pen.path([[middle + Math.cos((i / 6) * TAU) * 0.34, 5.6 + Math.sin((i / 6) * TAU) * 0.34], [middle + Math.cos((i / 6) * TAU) * 0.82, 5.6 + Math.sin((i / 6) * TAU) * 0.82]], { weight: 0.6 })
  const door: Point[] = [[middle - 0.9, 0], [middle - 0.9, 2.1], [middle - 0.5, 2.95], [middle, 3.2], [middle + 0.5, 2.95], [middle + 0.9, 2.1], [middle + 0.9, 0]]
  pen.wash(door, TINT.wood).path(door, { weight: 1.1 }).line(middle, 0, middle, 3.15, { weight: 0.7 })
  for (let i = 1; i <= 3; i++) pen.line(middle - 1.1 - i * 0.12, -0.02 - i * 0.02, middle + 1.1 + i * 0.12, -0.02 - i * 0.02, { weight: 0.6 })
  pen.line(-5, 0, 5, 0, { weight: 1.2 })
}

export function townHall(pen: Pen): void {
  house(pen, { width: 10.4, height: 6.6, roof: 2, wall: TINT.cream, tiles: TINT.slate, floors: 2, bays: 5, door: TINT.dark })
  pen.back([[-1.3, 6.6], [1.3, 6.6], [1.3, 8.6], [0, 9.5], [-1.3, 8.6]])
  pen.wash([[-1.3, 6.6], [1.3, 6.6], [1.3, 8.6], [0, 9.5], [-1.3, 8.6]], TINT.stone).path([[-1.3, 6.6], [-1.3, 8.6], [0, 9.5], [1.3, 8.6], [1.3, 6.6]], { weight: 1.1 })
  pen.ellipse(0, 7.85, 0.55, 0.55).line(0, 7.85, 0, 8.25).line(0, 7.85, 0.25, 7.75)
  pen.write("MAIRIE", 0, 3.55, 0.42)
  // The flag hangs: there is no wind.
  pen.line(0, 9.5, 0, 12, { weight: 1.1 })
  const cloth = (from: number, color: string) => pen.wash([[from, 11.85], [from + 0.24, 11.75], [from + 0.2, 10.3], [from + 0.02, 10.2]], color)
  cloth(0.05, "#4f74b8")
  cloth(0.52, TINT.red)
  pen.curve([[0, 11.9], [0.4, 11.8], [0.78, 11.7], [0.7, 11], [0.74, 10.2]], { weight: 0.8 }).curve([[0.02, 10.2], [0.3, 10.35], [0.74, 10.2]], { weight: 0.8 })
}

export function wall(pen: Pen): void {
  const top: Point[] = [[-3.6, 2.3], [-1.4, 2.35], [-0.9, 1.9], [0.3, 1.95], [0.7, 1.5], [1.8, 1.45], [2, 0.9], [3.4, 0.85]]
  pen.back([[-3.6, 0], [3.4, 0], ...[...top].reverse()])
  pen.wash([[-3.6, 0], [1.2, 0], [0.3, 1.9], [-3.6, 2.3]], TINT.stone)
  pen.path(top, { weight: 1.2 }).line(-3.6, 0, -3.6, 2.3).line(3.4, 0.85, 3.4, 0)
  for (let row = 0; row < 5; row++) {
    for (let x = -3.5 + (row % 2) * 0.4; x < 2.6 - row * 1.1; x += 0.85) if (pen.random() < 0.72) pen.path([[x, row * 0.42], [x, row * 0.42 + 0.4], [x + 0.8, row * 0.42 + 0.4]], { weight: 0.55 })
  }
  pen.line(-4, 0, 4.2, 0, { weight: 1.2 })
}

export function cinema(pen: Pen): void {
  pen.backRect(-4.4, 0, 8.8, 8)
  shadow(pen, 0, 4.9, 0.35)
  pen.washRect(-4.4, 0, 8.8, 8, TINT.rose)
  pen.line(-4.4, 0, -4.4, 8).line(4.4, 8, 4.4, 0).line(-4.7, 8, 4.7, 8, { weight: 1.3 }).line(-4.4, 7.5, 4.4, 7.5, { weight: 0.7 })
  pen.back([[-4.9, 3.3], [4.9, 3.3], [4.9, 4.6], [-4.9, 4.6]]).washRect(-4.9, 3.3, 9.8, 1.3, TINT.sun).rect(-4.9, 3.3, 9.8, 1.3, { weight: 1.1 })
  for (let x = -4.6; x < 4.8; x += 0.62) pen.ellipse(x, 3.42, 0.07, 0.07, { weight: 0.5 }).ellipse(x, 4.48, 0.07, 0.07, { weight: 0.5 })
  pen.write("CINÉMA", 0, 3.68, 0.55, { weight: 1.2 })
  for (const x of [-3.7, 1.9]) {
    pen.washRect(x, 0.9, 1.8, 2, x < 0 ? TINT.blue : TINT.red).rect(x, 0.9, 1.8, 2).ellipse(x + 0.9, 2.1, 0.35, 0.4, { weight: 0.7 }).curve([[x + 0.3, 1], [x + 0.6, 1.6], [x + 1.2, 1.6], [x + 1.5, 1]], { weight: 0.7 })
  }
  pen.washRect(-1.4, 0, 2.8, 2.7, TINT.dark).rect(-1.4, 0, 1.4, 2.7).rect(0, 0, 1.4, 2.7)
  for (const x of [-2.6, 0, 2.6]) pen.path([[x - 0.45, 5.3], [x - 0.45, 6.8], [x + 0.45, 6.8], [x + 0.45, 5.3], [x - 0.45, 5.3]], { weight: 0.8 })
  pen.line(-5, 0, 5.2, 0, { weight: 1.2 })
}

export function tree(pen: Pen, height: number, spread: number): void {
  const trunk = height * 0.42
  const middle = height * 0.7
  const crown = bumps(pen.random, 0, middle, spread, height * 0.3, 13)
  pen.back([[-0.2, 0], [0.22, 0], [0.16, trunk], [-0.14, trunk]]).back(crown)
  shadow(pen, 0, spread * 0.95, spread * 0.09)
  pen.wash([[-0.2, 0], [0.22, 0], [0.15, trunk], [-0.13, trunk]], TINT.wood)
  pen.wash(crown.slice(0, -1).map(([x, y]): Point => [x * 0.97 + spread * 0.04, middle + (y - middle) * 0.97 - 0.05]), TINT.leaf)
  pen.wash(bumps(pen.random, spread * 0.3, middle - height * 0.1, spread * 0.58, height * 0.16, 8, 0.12), TINT.moss)
  pen.curve([[-0.32, 0], [-0.19, 0.3], [-0.16, trunk * 0.6], [-0.2, trunk + 0.1]]).curve([[0.36, 0], [0.22, 0.3], [0.17, trunk * 0.6], [0.24, trunk + 0.1]])
  pen.path(crown, { weight: 1.05 })
  for (let i = 0; i < 4; i++) {
    const [x, y] = [pen.between(-0.62, 0.62) * spread, middle + pen.between(-0.17, 0.17) * height]
    pen.curve([[x - 0.3, y], [x - 0.18, y + 0.17], [x, y + 0.03], [x + 0.15, y + 0.18], [x + 0.32, y + 0.02]], { weight: 0.7 })
  }
  // Patches of bark.
  for (let i = 0; i < 4; i++) pen.ellipse(pen.between(-0.08, 0.08), pen.between(0.4, trunk * 0.9), 0.05, 0.1, { weight: 0.5 })
  pen.line(-spread * 0.3, 0, spread * 0.35, 0, { weight: 0.8 })
}

export function fountain(pen: Pen): void {
  shadow(pen, 0, 2.3, 0.25)
  pen.back([[-1.9, 0], [1.9, 0], [2.05, 0.62], [0.24, 0.7], [0.18, 1.5], [0.95, 1.75], [0.9, 1.9], [-0.9, 1.9], [-0.95, 1.75], [-0.18, 1.5], [-0.24, 0.7], [-2.05, 0.62]])
  pen.washRect(-1.9, 0, 3.8, 0.6, TINT.stone).washEllipse(0, 0.63, 1.9, 0.13, TINT.water).washEllipse(0, 1.85, 0.85, 0.08, TINT.water).washRect(-0.2, 0.7, 0.4, 0.95, TINT.stone)
  pen.ellipse(0, 0.63, 2.05, 0.17, { weight: 1.1 }).ellipse(0, 0.63, 1.85, 0.12, { weight: 0.6 })
  pen.curve([[-2.05, 0.6], [-1.95, 0.25], [-1.9, 0]]).curve([[2.05, 0.6], [1.95, 0.25], [1.9, 0]]).curve([[-1.95, 0], [0, -0.12], [1.95, 0]], { weight: 1.1 })
  pen.curve([[-0.22, 0.65], [-0.14, 1.1], [-0.2, 1.5]]).curve([[0.22, 0.65], [0.14, 1.1], [0.2, 1.5]]).ellipse(0, 1.85, 0.95, 0.09).curve([[-0.95, 1.84], [-0.5, 1.58], [0, 1.52], [0.5, 1.58], [0.95, 1.84]])
  pen.curve([[-0.06, 1.9], [-0.05, 2.2], [0, 2.4], [0.05, 2.2], [0.06, 1.9]], { weight: 0.8 })
  for (const side of [-1, 1]) {
    for (const reach of [0.5, 0.95, 1.4]) pen.curve([[side * 0.03, 2.4], [side * reach * 0.45, 2.55 - reach * 0.1], [side * reach * 0.85, 1.9], [side * reach, 0.7]], { weight: 0.6, color: "#5d92a8" })
  }
}

export function lamp(pen: Pen): void {
  shadow(pen, 0, 0.5, 0.06)
  pen.back([[-0.3, 3.9], [0.3, 3.9], [0.22, 4.55], [-0.22, 4.55]]).back([[-0.09, 0], [0.09, 0], [0.05, 3.9], [-0.05, 3.9]])
  pen.wash([[-0.28, 3.9], [0.28, 3.9], [0.2, 4.5], [-0.2, 4.5]], TINT.sun)
  pen.line(-0.05, 0.4, -0.04, 3.9, { weight: 1.2 }).line(0.05, 0.4, 0.04, 3.9).path([[-0.2, 0], [-0.12, 0.4], [0.12, 0.4], [0.2, 0], [-0.2, 0]])
  pen.path([[-0.18, 3.9], [-0.3, 4.5], [0.3, 4.5], [0.18, 3.9], [-0.18, 3.9]]).path([[-0.38, 4.5], [0, 4.95], [0.38, 4.5], [-0.38, 4.5]]).line(0, 4.95, 0, 5.15).curve([[-0.45, 3.3], [-0.2, 3.45], [0.2, 3.45], [0.45, 3.3]], { weight: 0.8 })
  for (let i = 0; i < 7; i++) {
    const angle = (i / 7) * TAU
    pen.path([[Math.cos(angle) * 0.55, 4.22 + Math.sin(angle) * 0.55], [Math.cos(angle) * 0.75, 4.22 + Math.sin(angle) * 0.75]], { weight: 0.6, color: "#c79a1f" })
  }
}

export function bandstand(pen: Pen): void {
  shadow(pen, 0, 3, 0.25)
  pen.back([[-2.4, 0], [2.4, 0], [2.4, 0.9], [-2.4, 0.9]]).back([[-3, 3.6], [3, 3.6], [0.4, 5.1], [0, 5.9], [-0.4, 5.1]])
  pen.washRect(-2.4, 0, 4.8, 0.85, TINT.stone).wash([[-3, 3.6], [3, 3.6], [0.4, 5.1], [-0.4, 5.1]], TINT.green)
  pen.rect(-2.4, 0, 4.8, 0.85).line(-2.6, 0.88, 2.6, 0.88, { weight: 1.2 }).curve([[-3, 3.6], [-1.4, 4.15], [-0.4, 5.1]], { weight: 1.2 }).curve([[3, 3.6], [1.4, 4.15], [0.4, 5.1]], { weight: 1.2 }).line(-3.1, 3.6, 3.1, 3.6, { weight: 1.2 })
  pen.path([[-0.4, 5.1], [0, 5.9], [0.4, 5.1], [-0.4, 5.1]]).line(0, 5.9, 0, 6.3)
  for (const x of [-2.2, -1.1, 1.1, 2.2]) pen.line(x, 0.9, x, 3.6)
  for (let x = -2.2; x < 2.2; x += 0.27) if (Math.abs(x) > 0.5) pen.line(x, 0.9, x, 1.6, { weight: 0.5 })
  pen.line(-2.2, 1.62, -0.5, 1.62).line(0.5, 1.62, 2.2, 1.62)
  for (let x = -2.9; x < 2.9; x += 0.42) pen.curve([[x, 3.58], [x + 0.21, 3.36], [x + 0.42, 3.58]], { weight: 0.6 })
}

export function phoneBox(pen: Pen): void {
  shadow(pen, 0, 0.8, 0.08)
  pen.backRect(-0.55, 0, 1.1, 2.4).washRect(-0.55, 0, 1.1, 2.4, TINT.sky).washRect(-0.6, 2.2, 1.2, 0.28, TINT.blue)
  pen.rect(-0.55, 0, 1.1, 2.2).rect(-0.62, 2.2, 1.24, 0.28).line(0.05, 0, 0.05, 2.2, { weight: 0.7 }).line(-0.55, 0.55, 0.55, 0.55, { weight: 0.6 })
  pen.rect(-0.42, 1.15, 0.32, 0.5, { weight: 0.8 }).curve([[-0.42, 1.5], [-0.5, 1.2], [-0.35, 0.85], [-0.2, 1.15]], { weight: 0.6 })
}

export function statue(pen: Pen): void {
  shadow(pen, 0, 1.1, 0.12)
  const body: Point[] = [[-0.42, 1.7], [-0.5, 2.6], [-0.42, 3.15], [-0.16, 3.32], [0.16, 3.32], [0.42, 3.15], [0.5, 2.6], [0.4, 1.7]]
  pen.backRect(-0.8, 0, 1.6, 1.6).back(body).back(arc(0, 3.55, 0.24, 0.28, 0, 1))
  pen.washRect(-0.8, 0, 1.6, 1.6, TINT.stone).wash(body, "#b9cabb").washEllipse(0, 3.55, 0.22, 0.26, "#b9cabb")
  pen.rect(-0.7, 0.15, 1.4, 1.35).line(-0.9, 1.6, 0.9, 1.6, { weight: 1.2 }).line(-0.95, 0, 0.95, 0, { weight: 1.2 }).curve([...body.slice(0, 4)]).curve(body.slice(4)).ellipse(0, 3.55, 0.22, 0.27)
  // One hand forward, to say something that has been forgotten since.
  pen.curve([[0.42, 3.1], [0.8, 3.05], [1.15, 3.4]]).curve([[0.44, 2.85], [0.85, 2.85], [1.2, 3.25]]).curve([[-0.2, 3.2], [0, 2.6], [-0.05, 1.7]], { weight: 0.7 }).curve([[-0.42, 3], [-0.62, 2.4], [-0.35, 2.2]])
  pen.curve([[-0.2, 3.78], [0, 3.9], [0.2, 3.78]], { weight: 1.4 }).write("4242", 0, 0.65, 0.22)
}

export function busStop(pen: Pen): void {
  shadow(pen, 0, 1.9, 0.14)
  // Made of glass.
  pen.washRect(-1.6, 0.2, 2.6, 2, TINT.sky).washRect(-1.8, 2.3, 3, 0.18, TINT.slate)
  pen.rect(-1.8, 2.3, 3, 0.18).line(-1.6, 0, -1.6, 2.3).line(1, 0, 1, 2.3).line(-0.3, 0.1, -0.3, 2.3, { weight: 0.6 }).path([[-1.4, 0.55], [0.7, 0.55]], { weight: 1.3 }).line(-1.2, 0, -1.2, 0.55, { weight: 0.8 }).line(0.5, 0, 0.5, 0.55, { weight: 0.8 })
  pen.line(1.75, 0, 1.75, 2.7, { weight: 1.2 }).back(arc(1.75, 2.75, 0.34, 0.34, 0, 1)).washEllipse(1.75, 2.75, 0.32, 0.32, TINT.sun).ellipse(1.75, 2.75, 0.34, 0.34).write("BUS", 1.75, 2.66, 0.17)
}

export function signpost(pen: Pen): void {
  shadow(pen, 0, 0.4, 0.05)
  pen.line(-0.04, 0, -0.04, 2.2, { weight: 1.2 }).line(0.04, 0, 0.04, 2.2)
  const board: Point[] = [[-0.9, 1.45], [0.75, 1.45], [1.1, 1.72], [0.75, 2], [-0.9, 2]]
  pen.back(board).wash(board, TINT.cream).path([...board, board[0]])
}

export function bicycle(pen: Pen): void {
  shadow(pen, 0, 1.1, 0.07)
  for (const x of [-0.6, 0.62]) {
    pen.ellipse(x, 0.36, 0.36, 0.36, { weight: 1.2 }).ellipse(x, 0.36, 0.05, 0.05)
    for (let i = 0; i < 8; i++) pen.path([[x, 0.36], [x + Math.cos((i / 8) * TAU) * 0.35, 0.36 + Math.sin((i / 8) * TAU) * 0.35]], { weight: 0.35 })
  }
  const frame = { color: "#b8432f", weight: 1.4 }
  pen.path([[-0.6, 0.36], [-0.18, 0.88], [0.42, 0.92], [0, 0.34], [-0.6, 0.36]], frame).line(-0.22, 1, 0.02, 0.34, frame).line(0.62, 0.36, 0.38, 1.1, frame)
  pen.curve([[-0.4, 1.02], [-0.22, 1.05], [-0.05, 1]], { weight: 1.8 }).curve([[0.38, 1.1], [0.55, 1.16], [0.62, 1.05]], { weight: 1.3 }).ellipse(0, 0.34, 0.11, 0.11, { weight: 0.8 })
}

export function car(pen: Pen): void {
  const body: Point[] = smooth([[-1.75, 0.35], [-1.8, 0.75], [-1.5, 0.95], [-1.05, 1], [-0.7, 1.48], [0.15, 1.52], [0.65, 1.02], [1.5, 0.92], [1.75, 0.7], [1.75, 0.35]], 4)
  shadow(pen, 0, 2, 0.12)
  pen.back(body).wash(body, TINT.blue).wash([[-0.95, 1], [-0.64, 1.4], [-0.32, 1.42], [-0.32, 1]], TINT.sky).wash([[-0.22, 1], [-0.22, 1.42], [0.12, 1.42], [0.45, 1]], TINT.sky)
  pen.curve([[-1.75, 0.35], [-1.8, 0.75], [-1.5, 0.95], [-1.05, 1], [-0.7, 1.48], [0.15, 1.52], [0.65, 1.02], [1.5, 0.92], [1.75, 0.7], [1.75, 0.35]], { weight: 1.2 })
  pen.path([[-0.95, 1], [-0.64, 1.4], [-0.3, 1.42], [-0.3, 1], [-0.95, 1]], { weight: 0.7 }).path([[-0.2, 1], [-0.2, 1.42], [0.12, 1.42], [0.45, 1], [-0.2, 1]], { weight: 0.7 }).line(-0.25, 1, -0.25, 0.4, { weight: 0.6 }).line(-1.75, 0.35, 1.75, 0.35)
  for (const x of [-1.1, 1.08]) pen.back(arc(x, 0.32, 0.36, 0.36, 0, 1)).washEllipse(x, 0.32, 0.34, 0.34, TINT.dark).ellipse(x, 0.32, 0.36, 0.36, { weight: 1.3 }).ellipse(x, 0.32, 0.15, 0.15)
  pen.ellipse(1.6, 0.76, 0.09, 0.1, { weight: 0.8 }).line(-0.12, 0.86, 0.05, 0.86, { weight: 0.9 })
}

export function man(pen: Pen): void {
  // On his bench, with his hat, and his hands on his stick.
  shadow(pen, 0, 1, 0.08)
  pen.line(-0.85, 0.45, 0.85, 0.45, { weight: 1.6 }).line(-0.7, 0, -0.7, 0.45).line(0.7, 0, 0.7, 0.45).line(-0.85, 0.8, 0.85, 0.8).line(-0.85, 0.95, 0.85, 0.95)
  const coat: Point[] = smooth([[-0.3, 0.45], [-0.33, 0.8], [-0.22, 1.08], [0, 1.14], [0.22, 1.08], [0.33, 0.8], [0.3, 0.45]], 4)
  pen.back(coat).back(arc(0, 1.27, 0.13, 0.15, 0, 1)).wash(coat, TINT.dark).washEllipse(0, 1.27, 0.12, 0.14, TINT.rose)
  pen.path(coat).ellipse(0, 1.27, 0.12, 0.15).curve([[-0.24, 1.36], [0, 1.33], [0.24, 1.36]], { weight: 1.3 }).curve([[-0.14, 1.37], [-0.12, 1.52], [0.12, 1.52], [0.14, 1.37]]).path([[-0.15, 0.45], [-0.17, 0.05], [-0.3, 0.02]]).path([[0.15, 0.45], [0.17, 0.05], [0.3, 0.02]])
  pen.line(0.02, 0.02, 0, 0.62, { weight: 1.3 }).ellipse(0.02, 0.62, 0.08, 0.05).path([[-0.05, 1.28], [-0.045, 1.28]], { weight: 1.5 }).path([[0.05, 1.28], [0.055, 1.28]], { weight: 1.5 }).curve([[-0.05, 1.2], [0, 1.185], [0.05, 1.2]], { weight: 0.6 })
}

/** Somebody who was going by: a long coat, a scarf, a bag, and eyes that look past you. */
export function passer(pen: Pen): void {
  shadow(pen, 0, 0.5, 0.05)
  const coat: Point[] = smooth([[-0.24, 0.42], [-0.29, 0.8], [-0.2, 1.1], [-0.22, 1.34], [-0.1, 1.45], [0.1, 1.45], [0.22, 1.34], [0.2, 1.1], [0.29, 0.8], [0.24, 0.42]], 4)
  const hair = smooth([[-0.13, 1.5], [-0.15, 1.66], [-0.08, 1.78], [0.03, 1.8], [0.13, 1.72], [0.14, 1.5]], 4)
  for (const side of [-1, 1]) pen.back([[side * 0.04, 0], [side * 0.17, 0], [side * 0.16, 0.45], [side * 0.05, 0.45]]).washRect(side > 0 ? 0.05 : -0.16, 0.05, 0.11, 0.4, TINT.dark)
  pen.back(coat).back(hair).back(arc(0, 1.6, 0.115, 0.14, 0, 1))
  // Only what the face leaves of it: two colours on the same spot would make a third one.
  const fringe: Point[] = [...hair, ...arc(0, 1.59, 0.105, 0.13, -0.02, 0.52)]
  pen.wash(coat, TINT.blue).wash(fringe, TINT.wood).washEllipse(0, 1.59, 0.1, 0.125, TINT.rose)
  pen.path([[-0.05, 0.44], [-0.06, 0.06], [-0.2, 0.02], [-0.2, -0.01], [-0.04, 0]]).path([[-0.15, 0.44], [-0.15, 0.06]]).path([[0.05, 0.44], [0.06, 0.06], [0.2, 0.02], [0.2, -0.01], [0.04, 0]]).path([[0.15, 0.44], [0.15, 0.06]])
  pen.path([...coat, coat[0]], { weight: 1.15 }).line(0, 1.32, 0.01, 0.44, { weight: 0.7 })
  for (const y of [1.15, 0.95, 0.75]) pen.ellipse(0.05, y, 0.014, 0.014, { weight: 0.8 })
  // One hand in a pocket, the other one carries something from the shop.
  pen.curve([[-0.21, 1.33], [-0.31, 1.1], [-0.27, 0.88], [-0.17, 0.84]]).curve([[0.21, 1.33], [0.32, 1.08], [0.34, 0.8]]).curve([[0.19, 1.1], [0.25, 0.95], [0.28, 0.8]], { weight: 0.7 })
  pen.back([[0.22, 0.38], [0.47, 0.38], [0.45, 0.7], [0.25, 0.7]]).washRect(0.23, 0.38, 0.23, 0.31, TINT.cream).path([[0.22, 0.38], [0.47, 0.38], [0.45, 0.7], [0.25, 0.7], [0.22, 0.38]]).curve([[0.3, 0.7], [0.33, 0.8], [0.4, 0.7]], { weight: 0.8 })
  const scarf: Point[] = smooth([[-0.14, 1.47], [0, 1.41], [0.14, 1.47], [0.12, 1.38], [0, 1.33], [-0.12, 1.38], [-0.14, 1.47]], 3)
  pen.back(scarf).wash(scarf, TINT.red).path(scarf).path([[-0.09, 1.38], [-0.13, 1.08], [-0.04, 1.08], [-0.03, 1.35]], { weight: 0.8 })
  pen.path(hair, { weight: 1.2 }).curve([[-0.11, 1.68], [-0.02, 1.71], [0.09, 1.67]], { weight: 0.8 }).curve([[-0.11, 1.62], [-0.09, 1.52], [0, 1.465], [0.09, 1.52], [0.11, 1.62]])
  for (const side of [-1, 1]) pen.path([[side * 0.042, 1.612], [side * 0.042, 1.602]], { weight: 1.9 }).curve([[side * 0.062, 1.638], [side * 0.042, 1.646], [side * 0.024, 1.638]], { weight: 0.6 })
  pen.curve([[0, 1.6], [0.012, 1.57], [0, 1.565]], { weight: 0.5 }).curve([[-0.025, 1.532], [0, 1.526], [0.025, 1.534]], { weight: 0.7 })
}

/** Three toes at a time, from one side of the square to the other. */
export function footprints(pen: Pen, from: Point, to: Point): void {
  const [dx, dy] = [to[0] - from[0], to[1] - from[1]]
  const length = Math.hypot(dx, dy)
  const [ux, uy] = [dx / length, dy / length]
  const steps = Math.floor(length / 0.3)
  for (let i = 0; i < steps; i++) {
    const side = i % 2 ? 0.055 : -0.055
    const [x, y] = [from[0] + ux * i * 0.3 - uy * side, from[1] + uy * i * 0.3 + ux * side]
    for (const turn of [-0.55, 0, 0.55]) {
      const [cos, sin] = [Math.cos(turn), Math.sin(turn)]
      pen.path([[x, y], [x + (ux * cos - uy * sin) * 0.1, y + (ux * sin + uy * cos) * 0.1]], { weight: 0.9, color: "#7d89a8" })
    }
  }
}

/** A round hand mirror and its turned handle. The glass is a hole. */
export function mirrorFrame(pen: Pen, size: number): void {
  const [inside, outside] = [size / 2, size * 0.555]
  for (const from of [0, 0.5]) {
    const ring: Point[] = [...smooth(arc(0, 0, outside, outside, from, from + 0.5), 4), ...smooth(arc(0, 0, inside, inside, from, from + 0.5), 4).reverse()]
    pen.back(ring).wash(ring, TINT.wood)
  }
  const [top, long] = [-outside * 0.985, size * 0.6]
  const side = smooth([[0.034, 0], [0.052, -0.07], [0.03, -0.14], [0.042, -0.4], [0.064, -0.8], [0.058, -0.94], [0.022, -1]], 4).map(([x, y]): Point => [x * size, top + y * long])
  const handle: Point[] = [...side, ...side.map(([x, y]): Point => [-x, y]).reverse()]
  pen.back(handle).wash(handle, TINT.wood).path([...handle, handle[0]], { weight: 1.3 })
  pen.line(-0.03 * size, top - 0.14 * long, 0.03 * size, top - 0.14 * long, { weight: 0.8 })
  pen.path(smooth(arc(0, 0, outside, outside, 0, 1.01), 4), { weight: 1.5 }).path(smooth(arc(0, 0, inside, inside, 0, 1.01), 4), { weight: 1.1 })
}

/** Whoever holds the mirror: a coat, a neck, and a face nobody has described. */
export function yourself(pen: Pen, size: number, coat: string): void {
  const at = (points: readonly Point[]): Point[] => points.map(([x, y]) => [x * size, y * size])
  const body = at(smooth([[-0.62, -1], [-0.56, -0.62], [-0.34, -0.44], [-0.12, -0.38], [0.12, -0.38], [0.34, -0.44], [0.56, -0.62], [0.62, -1]], 5))
  const face = arc(0, 0.02 * size, 0.27 * size, 0.36 * size, 0, 1)
  pen.back(body).back(at([[-0.11, -0.4], [0.11, -0.4], [0.1, -0.2], [-0.1, -0.2]])).back(face)
  pen.wash(body, coat).path(body, { weight: 1.3 }).line(-0.1 * size, -0.4 * size, -0.1 * size, -0.28 * size).line(0.1 * size, -0.4 * size, 0.1 * size, -0.28 * size)
  pen.ellipse(0, 0.02 * size, 0.27 * size, 0.36 * size, { weight: 1.3 })
}

export function pigeon(pen: Pen, isEating: boolean): void {
  const body: Point[] = smooth([[-0.2, 0.12], [-0.05, 0.07], [0.09, 0.1], [0.14, 0.2], [0.04, 0.25], [-0.1, 0.2], [-0.2, 0.12]], 4)
  const [x, y] = isEating ? [0.2, 0.08] : [0.13, 0.31]
  shadow(pen, 0, 0.2, 0.02)
  pen.back(body).wash(body, TINT.slate).washEllipse(x, y, 0.04, 0.04, "#8fa39b").path(body).ellipse(x, y, 0.045, 0.045).path([[x + 0.04, y], [x + 0.09, y - 0.015], [x + 0.04, y - 0.02]])
  pen.curve([[0.09, 0.22], [(x + 0.1) / 2, (y + 0.24) / 2], [x - 0.02, y + 0.03]], { weight: 0.8 }).curve([[-0.13, 0.16], [0, 0.12], [0.08, 0.17]], { weight: 0.7 }).line(0, 0.07, 0.01, 0).line(0.05, 0.08, 0.06, 0)
}

export function table(pen: Pen): void {
  shadow(pen, 0, 0.7, 0.06)
  pen.washEllipse(0, 0.74, 0.44, 0.07, TINT.cream).ellipse(0, 0.74, 0.46, 0.08, { weight: 1.1 }).line(0, 0.66, 0, 0.08, { weight: 1.2 }).curve([[-0.28, 0], [-0.1, 0.06], [0, 0.12], [0.1, 0.06], [0.28, 0]])
  pen.back([[-0.16, 0.76], [0, 0.76], [0.01, 0.87], [-0.17, 0.87]]).path([[-0.17, 0.87], [-0.15, 0.76], [-0.01, 0.76], [0.01, 0.87], [-0.17, 0.87]], { weight: 0.8 }).ellipse(0.04, 0.82, 0.03, 0.03, { weight: 0.6 }).curve([[-0.1, 0.9], [-0.07, 0.96], [-0.11, 1.02], [-0.07, 1.08]], { weight: 0.45 })
}

export function chair(pen: Pen): void {
  shadow(pen, 0, 0.4, 0.04)
  const wood = { color: "#7a4a2a", weight: 1.2 }
  pen.washEllipse(0, 0.46, 0.2, 0.05, TINT.wood).ellipse(0, 0.46, 0.22, 0.055, wood).line(-0.18, 0.44, -0.24, 0, wood).line(0.18, 0.44, 0.24, 0, wood).line(-0.1, 0.42, -0.1, 0.06, { ...wood, weight: 0.8 }).line(0.1, 0.42, 0.1, 0.06, { ...wood, weight: 0.8 })
  pen.curve([[-0.2, 0.48], [-0.2, 0.85], [0, 0.98], [0.2, 0.85], [0.2, 0.48]], wood).curve([[-0.1, 0.5], [-0.1, 0.78], [0, 0.85], [0.1, 0.78], [0.1, 0.5]], { ...wood, weight: 0.8 })
}

export function bin(pen: Pen): void {
  shadow(pen, 0, 0.4, 0.04)
  pen.back([[-0.24, 0], [0.24, 0], [0.29, 0.8], [-0.29, 0.8]]).wash([[-0.24, 0], [0.24, 0], [0.29, 0.8], [-0.29, 0.8]], TINT.green)
  pen.path([[-0.29, 0.8], [-0.24, 0], [0.24, 0], [0.29, 0.8]]).ellipse(0, 0.8, 0.3, 0.06, { weight: 1.1 })
  for (let x = -0.18; x < 0.2; x += 0.09) pen.line(x, 0.05, x * 1.2, 0.74, { weight: 0.5 })
}

export function ball(pen: Pen): void {
  shadow(pen, 0, 0.2, 0.025)
  pen.back(arc(0, 0.15, 0.15, 0.15, 0, 1)).washEllipse(0, 0.15, 0.14, 0.14, TINT.red).ellipse(0, 0.15, 0.15, 0.15, { weight: 1.1 }).curve([[-0.13, 0.22], [0, 0.15], [0.13, 0.2]], { weight: 0.7 }).curve([[-0.02, 0.3], [0.03, 0.15], [0, 0]], { weight: 0.7 })
}

export function pebble(pen: Pen): void {
  const stone: Point[] = smooth([[-0.13, 0], [-0.11, 0.07], [0.01, 0.1], [0.12, 0.05], [0.13, 0], [-0.13, 0]], 4)
  shadow(pen, 0, 0.18, 0.02)
  pen.back(stone).wash(stone, TINT.slate).path(stone, { weight: 1.1 }).curve([[-0.05, 0.05], [0.02, 0.06], [0.06, 0.04]], { weight: 0.5 })
}

export function pump(pen: Pen): void {
  shadow(pen, 0, 0.5, 0.05)
  pen.backRect(-0.16, 0, 0.32, 1.15).washRect(-0.16, 0, 0.32, 1.15, TINT.green).rect(-0.16, 0, 0.32, 1.15).curve([[-0.2, 1.15], [0, 1.38], [0.2, 1.15]]).ellipse(0, 1.42, 0.05, 0.06).curve([[0.16, 0.75], [0.38, 0.75], [0.4, 0.58]], { weight: 1.3 }).curve([[-0.16, 1], [-0.5, 0.85], [-0.56, 0.4]], { weight: 1.3 })
  pen.curve([[0.4, 0.52], [0.41, 0.3], [0.4, 0.1]], { weight: 0.5, color: "#5d92a8" })
}

export function hills(pen: Pen, width: number, height: number): void {
  const count = 9
  const line = Array.from({ length: count }, (_, i): Point => [(i / (count - 1) - 0.5) * width, i % (count - 1) ? height * pen.between(0.35, 1) : 0])
  const crest = smooth(line)
  pen.back([...crest, [width / 2, -0.2], [-width / 2, -0.2]]).wash([...crest, [width / 2, -0.2], [-width / 2, -0.2]], "#dbe6d2")
  pen.path(crest, { weight: 0.8, color: "#6d7a72" })
  for (let i = 0; i < 9; i++) {
    const [x, y] = [pen.between(-0.36, 0.36) * width, height * pen.between(0.05, 0.28)]
    pen.curve([[x, y], [x + 0.35, y + 1], [x + 0.7, y]], { weight: 0.55, color: "#6d7a72" })
  }
}

export function cloud(pen: Pen, width: number): void {
  const outline = bumps(pen.random, 0, 0, width / 2, width * 0.17, 9, 0.3)
  pen.back(outline).wash(bumps(pen.random, 0.3, -width * 0.05, width * 0.42, width * 0.1, 7, 0.2), TINT.sky).path(outline, { weight: 0.8, color: "#7f94a5" })
}

export function sun(pen: Pen): void {
  pen.back(arc(0, 0, 1.7, 1.7, 0, 1)).washEllipse(0, 0, 1.7, 1.7, TINT.sun).ellipse(0, 0, 1.75, 1.75, { color: "#c79a1f" })
  for (let i = 0; i < 14; i++) {
    const [cos, sin] = [Math.cos((i / 14) * TAU), Math.sin((i / 14) * TAU)]
    pen.path([[cos * 2.2, sin * 2.2], [cos * pen.between(2.8, 3.4), sin * pen.between(2.8, 3.4)]], { color: "#c79a1f", weight: 0.9 })
  }
}

export function moon(pen: Pen): void {
  const crescent: Point[] = [...arc(0, 0, 1.1, 1.1, 0.12, 0.88), ...arc(0.62, 0, 0.92, 0.86, 0.8, 0.2)]
  pen.back(crescent).wash(crescent, "#eceef2").path([...crescent, crescent[0]], { weight: 0.8, color: "#7f94a5" })
}

export function balloon(pen: Pen): void {
  const skin = smooth([[-0.45, -2], [-1.9, 0.2], [-1.55, 1.9], [0, 2.6], [1.55, 1.9], [1.9, 0.2], [0.45, -2]], 5)
  pen.back(skin).wash(skin, TINT.cream)
  pen.wash(smooth([[-0.2, -2], [-1, 0.2], [-0.8, 1.9], [0, 2.6], [0.05, 1], [0, -2]], 4), TINT.red).wash(smooth([[0.3, -2], [1.2, 0.2], [1, 1.9], [0.5, 2.5], [1.5, 1.9], [1.8, 0.2], [0.42, -2]], 4), TINT.red)
  pen.path(skin, { weight: 1.1 }).curve([[-0.2, -2], [-1, 0.2], [-0.8, 1.9], [0, 2.6]], { weight: 0.6 }).curve([[0.2, -2], [1, 0.2], [0.8, 1.9], [0, 2.6]], { weight: 0.6 }).line(-0.4, -2, -0.32, -2.9, { weight: 0.5 }).line(0.4, -2, 0.32, -2.9, { weight: 0.5 })
  pen.washRect(-0.35, -3.4, 0.7, 0.5, TINT.wood).rect(-0.35, -3.4, 0.7, 0.5)
}
