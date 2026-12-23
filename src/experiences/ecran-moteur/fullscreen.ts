/** Full screen, under the two names browsers have given it. Phones from Apple only have it for videos: nothing happens there. */

interface OldPage extends Document {
  webkitFullscreenEnabled?: boolean
  webkitFullscreenElement?: Element | null
  webkitExitFullscreen?: () => Promise<void> | void
}
interface OldElement extends HTMLElement {
  webkitRequestFullscreen?: () => Promise<void> | void
}

const page = document as OldPage

export const canFillScreen = document.fullscreenEnabled || !!page.webkitFullscreenEnabled
export const isScreenFull = (): boolean => !!(document.fullscreenElement ?? page.webkitFullscreenElement)

/** Has to be called from a click. A refusal changes nothing: the page goes on where it is. */
export async function fillScreen(): Promise<void> {
  if (!canFillScreen || isScreenFull()) return
  const root = document.documentElement as OldElement
  try {
    await (root.requestFullscreen ? root.requestFullscreen({ navigationUI: "hide" }) : root.webkitRequestFullscreen?.())
  } catch {
    // Refused by the browser, or by whoever embeds the page.
  }
}

export async function giveScreenBack(): Promise<void> {
  if (!isScreenFull()) return
  try {
    await (document.exitFullscreen ? document.exitFullscreen() : page.webkitExitFullscreen?.())
  } catch {
    // Already given back.
  }
}

export function onScreenChange(listener: () => void): void {
  for (const name of ["fullscreenchange", "webkitfullscreenchange"]) document.addEventListener(name, listener)
}
