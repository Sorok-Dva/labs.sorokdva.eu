export const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches

/** Animation loop with a clamped delta in seconds. Browsers already pause it in hidden tabs. */
export function startLoop(onFrame: (dt: number, time: number) => void): () => void {
  let previous = performance.now()
  let isRunning = true
  let handle = requestAnimationFrame(function frame(now) {
    const dt = Math.min(0.05, (now - previous) / 1000)
    previous = now
    onFrame(dt, now / 1000)
    // A frame can be the last one, and know it.
    if (isRunning) handle = requestAnimationFrame(frame)
  })
  return () => {
    isRunning = false
    cancelAnimationFrame(handle)
  }
}

export interface CanvasSize {
  width: number
  height: number
  ratio: number
}

/** Keeps a canvas at device resolution and reports its size in CSS pixels. */
export function fitCanvas(canvas: HTMLCanvasElement, onResize: (size: CanvasSize) => void, maxRatio = 2): void {
  const update = () => {
    const width = canvas.clientWidth
    const height = canvas.clientHeight
    if (!width || !height) return
    const ratio = Math.min(maxRatio, devicePixelRatio || 1)
    canvas.width = Math.round(width * ratio)
    canvas.height = Math.round(height * ratio)
    onResize({ width, height, ratio })
  }
  new ResizeObserver(update).observe(canvas)
  update()
}
