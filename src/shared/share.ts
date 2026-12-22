import "./share.css"
import type { Census, QuestionId } from "./census.ts"
import { shareText } from "./chrome.ts"
import { readCensus, standing } from "./community.ts"
import { t } from "./i18n.ts"
import { drawPostcard, type Format, loadTypefaces, type Postcard } from "./postcard.ts"
import { describe } from "./standings.ts"

export interface Shareable {
  card: Postcard
  /** Name of the saved file, without its extension. */
  file: string
  /** Sentence sent along with the link. */
  text: string
  path?: string
}

/** What the register knows when the card is made. */
export interface Crowd {
  census: Census | null
  compare(question: QuestionId): string | null
}

/** Nobody should wait for a statistic: without an answer, the card simply does without it. */
async function askCrowd(): Promise<Crowd> {
  const census = await Promise.race([readCensus(), new Promise<null>((resolve) => setTimeout(resolve, 1500, null))])
  return { census, compare: (question) => describe(question, standing(question, census)) }
}

function toFile(canvas: HTMLCanvasElement, name: string): Promise<File> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(new File([blob], `${name}.png`, { type: "image/png" })) : reject(new Error("Image refusée par le navigateur."))), "image/png")
  })
}

function createButton(text: string, className = "button is-quiet"): HTMLButtonElement {
  const button = document.createElement("button")
  button.type = "button"
  button.className = className
  button.textContent = text
  return button
}

/** Tells what happened on the button itself, then gives it its name back. */
function answerOn(button: HTMLButtonElement, feedback: string): void {
  if (!feedback) return
  const name = (button.dataset.name ??= button.textContent)
  button.textContent = feedback
  setTimeout(() => (button.textContent = name), 2600)
}

function save(file: File): void {
  const link = document.createElement("a")
  link.href = URL.createObjectURL(file)
  link.download = file.name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 5000)
}

const FORMATS: { id: Exclude<Format, "link">; name: string }[] = [
  { id: "post", name: t("Publication", "Post") },
  { id: "story", name: t("Story", "Story") },
]

async function openSheet({ card, file, text, path }: Shareable): Promise<void> {
  // Both formats show the same instant, so they are drawn together, before anything moves again.
  const canvases = FORMATS.map(({ id }) => drawPostcard(card, id))
  // The files must be ready before the click: phones refuse to share anything that arrives after it.
  const files = await Promise.all(canvases.map((canvas, i) => toFile(canvas, `${file}-${FORMATS[i].id}`)))
  const addresses = files.map((entry) => URL.createObjectURL(entry))
  let chosen = 0

  const dialog = document.createElement("dialog")
  dialog.className = "notice share-sheet"
  const heading = document.createElement("h2")
  heading.textContent = t("Partager", "Share")
  dialog.setAttribute("aria-label", heading.textContent)

  const picture = document.createElement("img")
  picture.alt = [card.headline, ...card.facts.map((fact) => (typeof fact.value === "string" ? `${fact.value} ${fact.label}` : "")), card.crowd ?? ""].filter(Boolean).join(" ")
  const frame = document.createElement("div")
  frame.className = "share-picture"
  frame.append(picture)

  const formats = document.createElement("fieldset")
  formats.className = "share-formats"
  const legend = document.createElement("legend")
  legend.textContent = t("Format de l’image", "Picture format")
  formats.append(legend)
  const show = (index: number) => {
    chosen = index
    picture.src = addresses[index]
    picture.width = canvases[index].width
    picture.height = canvases[index].height
  }
  FORMATS.forEach(({ name }, i) => {
    const label = document.createElement("label")
    const input = document.createElement("input")
    input.type = "radio"
    input.name = "share-format"
    input.checked = i === 0
    input.addEventListener("change", () => show(i))
    label.append(input, name)
    formats.append(label)
  })
  show(0)

  const actions = document.createElement("div")
  actions.className = "share-actions"
  const isTouch = matchMedia("(pointer: coarse)").matches
  if (isTouch && navigator.canShare?.({ files: [files[0]] })) {
    const send = createButton(t("Partager l’image", "Share the picture"), "button")
    send.addEventListener("click", async () => {
      try {
        await navigator.share({ files: [files[chosen]] })
      } catch (error) {
        if (!(error instanceof DOMException && error.name === "AbortError")) answerOn(send, t("Partage refusé par le navigateur", "The browser refused to share"))
      }
    })
    actions.append(send)
  }
  const keep = createButton(t("Enregistrer l’image", "Save the picture"), actions.childElementCount ? undefined : "button")
  keep.addEventListener("click", () => {
    save(files[chosen])
    answerOn(keep, t("Image enregistrée", "Picture saved"))
  })
  actions.append(keep)
  if (!isTouch && typeof ClipboardItem !== "undefined" && navigator.clipboard) {
    const copy = createButton(t("Copier l’image", "Copy the picture"))
    copy.addEventListener("click", async () => {
      try {
        await navigator.clipboard.write([new ClipboardItem({ "image/png": files[chosen] })])
        answerOn(copy, t("Image copiée", "Picture copied"))
      } catch {
        answerOn(copy, t("Copie refusée par le navigateur", "The browser refused the copy"))
      }
    })
    actions.append(copy)
  }
  const link = createButton(isTouch ? t("Envoyer le lien", "Send the link") : t("Copier le lien", "Copy the link"))
  link.addEventListener("click", async () => answerOn(link, await shareText(text, path)))
  const close = createButton(t("Fermer", "Close"), "text-button")
  close.addEventListener("click", () => dialog.close())
  actions.append(link, close)

  const side = document.createElement("div")
  side.className = "share-side"
  side.append(heading, formats, actions)
  dialog.append(frame, side)
  dialog.addEventListener("click", (event) => event.target === dialog && dialog.close())
  dialog.addEventListener("close", () => {
    dialog.remove()
    for (const address of addresses) URL.revokeObjectURL(address)
  })
  document.body.append(dialog)
  dialog.showModal()
}

/** Opens the sharing sheet from a button. Without anything to show yet, `prepare` answers null and nothing opens. */
export function offerShare(button: HTMLButtonElement, prepare: (crowd: Crowd) => Shareable | null): void {
  let isBusy = false
  button.addEventListener("click", async () => {
    if (isBusy) return
    isBusy = true
    try {
      const [crowd] = await Promise.all([askCrowd(), loadTypefaces()])
      const shareable = prepare(crowd)
      if (shareable) await openSheet(shareable)
    } catch (error) {
      console.warn(error)
      answerOn(button, t("Image impossible à créer", "The picture could not be made"))
    } finally {
      isBusy = false
    }
  })
  // Used by tools/draw_previews.mjs to draw the pictures of the links with the real scenes.
  if (import.meta.env.DEV) {
    const drawPreview = async (headline: string, line: string) => {
      await loadTypefaces()
      const shareable = prepare({ census: null, compare: () => null })
      if (!shareable) throw new Error("Rien à montrer.")
      return drawPostcard({ ...shareable.card, headline: t(headline, headline), facts: [], crowd: t(line, line) }, "link").toDataURL("image/png")
    }
    Object.assign(window, { drawPreview })
  }
}
