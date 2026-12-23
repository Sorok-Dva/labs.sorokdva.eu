import { clamp, lerp } from "../../shared/math.ts"
import { BODY, type Box } from "../../shared/postcard.ts"
import { CRUISE, type Drive, DRIVE_SECONDS, SPACING } from "../../shared/road.ts"
import { readDrive } from "./follow.ts"

export interface Track {
  drive: Drive
  kind: "machine" | "visitor" | "you" | "simulated"
}

/** From stopped (hot) to the speed everybody should have kept (pale). */
function heat(kmh: number): string {
  const u = clamp(kmh / 50, 0, 1)
  const stops: [number, number[]][] = [[0, [255, 59, 48]], [0.55, [255, 158, 92]], [1, [214, 200, 255]]]
  const end = stops.findIndex(([at]) => at >= u) || 1
  const [[a, from], [b, to]] = [stops[end - 1], stops[end]]
  const v = (u - a) / (b - a)
  return `rgb(${from.map((channel, i) => Math.round(lerp(channel, to[i], v))).join(",")})`
}

/**
 * One line per car, time going to the right. A car that keeps its speed draws a flat line,
 * and each slowdown sinks a little lower. The jam is what runs down from car to car.
 */
export function paintDiagram(context: CanvasRenderingContext2D, box: Box, tracks: readonly Track[], progress: number, fontSize: number, names: { you: string; machine: string }): void {
  const depth = (track: Track, time: number) => CRUISE * time - readDrive(track.drive, time).position
  const lowest = Math.max(...tracks.map((track) => depth(track, DRIVE_SECONDS)), tracks.length * SPACING)
  const margin = fontSize * 1.4
  const scale = (box.height - margin * 2) / lowest
  context.save()
  context.font = `500 ${fontSize}px ${BODY}`
  // The names stand on the left, clear of the lines.
  const gutter = Math.max(...Object.values(names).map((name) => context.measureText(name).width)) + fontSize * 0.7
  const toX = (time: number) => box.x + gutter + (time / DRIVE_SECONDS) * (box.width - gutter)
  const thin = Math.max(1.6, Math.min(box.width, box.height) * 0.0042)
  context.lineCap = "round"
  const step = 0.35
  for (const track of tracks) {
    const { kind } = track
    context.globalAlpha = kind === "simulated" ? 0.75 : 1
    context.lineWidth = kind === "you" ? thin * 2.6 : thin
    if (kind === "simulated") context.setLineDash([thin * 0.1, thin * 2.6])
    else context.setLineDash([])
    for (let time = 0; time < DRIVE_SECONDS * progress; time += step) {
      const end = Math.min(DRIVE_SECONDS, time + step)
      context.strokeStyle = heat(readDrive(track.drive, (time + end) / 2).speed * 3.6)
      context.beginPath()
      context.moveTo(toX(time), box.y + margin + depth(track, time) * scale)
      context.lineTo(toX(end), box.y + margin + depth(track, end) * scale)
      context.stroke()
    }
  }
  context.setLineDash([])
  context.globalAlpha = 1
  context.textBaseline = "middle"
  context.textAlign = "right"
  const right = box.x + gutter - fontSize * 0.7
  const top = box.y + margin
  const yours = top + Math.max(fontSize * 1.15, depth(tracks.find(({ kind }) => kind === "you")!, 0) * scale)
  context.fillStyle = "#96e1ff"
  context.fillText(names.machine, right, top)
  context.fillStyle = "#ffffff"
  context.fillText(names.you, right, yours)
  context.restore()
}
