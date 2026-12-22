import type { View } from "../../shared/postcard.ts"
import type { Trial } from "./trials.ts"

/** The two lines as the visitor left them, feathers included: whoever receives the picture falls for it too. */
export function paintVerdict(context: CanvasRenderingContext2D, { stage }: View, trial: Trial, value: number): void {
  // Ends of the feathers of the top line on the left, of whichever line goes further on the right.
  const left = -255
  const right = Math.max(135, value - 107)
  const scale = Math.min(stage.width / (right - left), (stage.height - 40) / 250)
  context.translate(stage.x + stage.width / 2 - ((left + right) / 2) * scale, stage.y + stage.height / 2)
  context.scale(scale, scale)
  trial.draw(context, value, 0, 0)
}
