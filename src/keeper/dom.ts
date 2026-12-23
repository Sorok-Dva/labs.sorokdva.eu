export function element<K extends keyof HTMLElementTagNameMap>(tag: K, className = "", text = ""): HTMLElementTagNameMap[K] {
  const created = document.createElement(tag)
  if (className) created.className = className
  if (text) created.textContent = text
  return created
}

export function createButton(text: string, className = "button"): HTMLButtonElement {
  const button = element("button", className, text)
  button.type = "button"
  return button
}

export function openDialog(className: string, children: Node[]): HTMLDialogElement {
  const dialog = element("dialog", className)
  const title = children.find((child) => child instanceof HTMLHeadingElement)
  if (title) dialog.setAttribute("aria-label", title.textContent)
  dialog.append(...children)
  dialog.addEventListener("close", () => dialog.remove())
  dialog.addEventListener("click", (event) => event.target === dialog && dialog.close())
  document.body.append(dialog)
  dialog.showModal()
  return dialog
}

/** Repeats a drawing for as long as its canvas is in the page. */
export function animate(canvas: HTMLCanvasElement, draw: (dt: number, time: number) => void): void {
  let previous = performance.now()
  const frame = (now: number): void => {
    if (!canvas.isConnected) return
    draw(Math.min(0.05, (now - previous) / 1000), now / 1000)
    previous = now
    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
}

/** A drawing whose units are CSS pixels. */
export function createSurface(width: number, height: number, className = ""): { canvas: HTMLCanvasElement; context: CanvasRenderingContext2D } {
  const canvas = element("canvas", className)
  const ratio = Math.min(2, devicePixelRatio || 1)
  canvas.width = Math.round(width * ratio)
  canvas.height = Math.round(height * ratio)
  const context = canvas.getContext("2d")!
  context.scale(ratio, ratio)
  return { canvas, context }
}
