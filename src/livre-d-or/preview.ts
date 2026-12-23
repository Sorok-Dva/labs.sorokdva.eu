import { t } from "../shared/i18n.ts"
import { BODY, DISPLAY, drawPostcard, loadTypefaces, NIGHT, type View } from "../shared/postcard.ts"

/** The picture of the links towards the guestbook, for tools/draw_previews.mjs. Development only. */
const GOLD = "#e3b765"

function paint(context: CanvasRenderingContext2D, { width, height, stage }: View): void {
  const [x, y] = [stage.x + stage.width / 2 + 10, stage.y + stage.height / 2]
  const lamp = context.createRadialGradient(x, y - 40, 40, x, y, 560)
  lamp.addColorStop(0, "#4a2c12")
  lamp.addColorStop(0.45, "#1a100a")
  lamp.addColorStop(1, "rgb(4 6 13 / 0)")
  context.fillStyle = lamp
  context.fillRect(0, 0, width, height)

  context.translate(x, y)
  context.rotate(0.055)
  const [w, h] = [352, 478]
  context.shadowColor = "rgb(0 0 0 / 0.75)"
  context.shadowBlur = 70
  context.shadowOffsetY = 34
  // The back cover, then the leaves, then the front.
  context.fillStyle = "#0a2c21"
  context.fillRect(-w / 2 + 16, -h / 2 + 12, w, h)
  context.shadowColor = "transparent"
  for (let i = 0; i < 7; i++) {
    context.fillStyle = i % 2 ? "#cfc3a4" : "#efe6d0"
    context.fillRect(-w / 2 + 13 - i, -h / 2 + 18 - i * 1.2, w - 6, h - 12)
  }
  const leather = context.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2)
  leather.addColorStop(0, "#1f7a5b")
  leather.addColorStop(0.4, "#165843")
  leather.addColorStop(1, "#0d3a2b")
  context.fillStyle = leather
  context.beginPath()
  context.roundRect(-w / 2 - 2, -h / 2, w, h, [5, 12, 12, 5])
  context.fill()
  const spine = context.createLinearGradient(-w / 2, 0, -w / 2 + 46, 0)
  spine.addColorStop(0, "rgb(0 0 0 / 0.4)")
  spine.addColorStop(0.55, "rgb(255 255 255 / 0.07)")
  spine.addColorStop(0.8, "rgb(0 0 0 / 0.3)")
  spine.addColorStop(1, "rgb(0 0 0 / 0)")
  context.fillStyle = spine
  context.fillRect(-w / 2 - 2, -h / 2, 48, h)

  context.strokeStyle = GOLD
  context.lineWidth = 3
  context.strokeRect(-w / 2 + 62, -h / 2 + 30, w - 96, h - 60)
  context.lineWidth = 1
  context.strokeRect(-w / 2 + 71, -h / 2 + 39, w - 114, h - 78)

  const centre = 14
  context.fillStyle = GOLD
  context.beginPath()
  for (let i = 0; i < 16; i++) {
    const angle = (i / 16) * Math.PI * 2 - Math.PI / 2
    const reach = i % 2 ? 9 : i % 4 ? 26 : 62
    context.lineTo(centre + Math.cos(angle) * reach, -70 + Math.sin(angle) * reach)
  }
  context.fill()
  context.textAlign = "center"
  context.font = `400 ${t("42", "36")}px ${DISPLAY}`
  context.fillText(t("Livre d’or", "Guestbook"), centre, 66)
  context.font = `italic 400 21px ${BODY}`
  context.fillText(t("une page est blanche", "one page is blank"), centre, 104)
}

Object.assign(window, {
  drawPreview: async (headline: string, line: string) => {
    await loadTypefaces()
    return drawPostcard({ title: "", headline: t(headline, headline), facts: [], crowd: t(line, line), colors: NIGHT, paint }, "link").toDataURL("image/png")
  },
})
