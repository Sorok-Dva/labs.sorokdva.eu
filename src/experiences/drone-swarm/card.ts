import type { View } from "../../shared/postcard.ts"

function middleOf(values: Float32Array): number {
  return values.toSorted()[values.length >> 1]
}

/** Paints the water, then the school around the place where most of it swims. */
export function paintSchool(
  context: CanvasRenderingContext2D,
  view: View,
  school: { x: Float32Array; y: Float32Array; height: number },
  drawFish: (context: CanvasRenderingContext2D, glow: number) => void,
): void {
  const { format, width, height, stage } = view
  const depth = context.createRadialGradient(width / 2, -height * 0.1, 0, width / 2, 0, height * 1.2)
  depth.addColorStop(0, "#2a6da6")
  depth.addColorStop(0.45, "#123f6c")
  depth.addColorStop(1, "#061326")
  context.fillStyle = depth
  context.fillRect(0, 0, width, height)
  const scale = format === "link" ? 1.45 : Math.max(1.1, (stage.height * 1.35) / school.height)
  context.setTransform(scale, 0, 0, scale, stage.x + stage.width / 2 - middleOf(school.x) * scale, stage.y + stage.height / 2 - middleOf(school.y) * scale)
  drawFish(context, 22)
  context.shadowBlur = 0
}
