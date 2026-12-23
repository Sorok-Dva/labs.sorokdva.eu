import "./opinion.css"
import { createTicket, isRobot, onCountedChange } from "./community.ts"
import { isDeskAnswering, onStage, visitorNumber } from "./follow.ts"
import { t } from "./i18n.ts"
import { playNoise, playTone } from "./sound.ts"
import { type Experience, isExperience, RIPE } from "./stages.ts"
import { LONGEST } from "./writing.ts"

/**
 * What a visitor thinks of an experience: a drawer pulled as far as they liked it, a marble, a few words.
 * It never shows up by itself before the end, and never comes back once sent away.
 */
const STORAGE_KEY = "labs:opinions"
const ENDPOINT = "/api/opinion"
/** Lets the end of an experience be an end first. */
const BREATH = 2500
/** Long enough to have an opinion, even without having reached the end. */
const ENOUGH = 60
const RECENT = 30 * 60_000

interface Given {
  ticket: string
  liked: boolean
  mark: number | null
  comment: string
}

interface Shelf {
  given: Partial<Record<Experience, Given>>
  /** Experiences for which the visitor does not want to be asked any more. */
  away: Experience[]
  last: { place: Experience; at: number } | null
  /** Opinions taken back that the server has not confirmed yet. */
  toRemove: { place: Experience; ticket: string }[]
}

let fallback: Shelf = { given: {}, away: [], last: null, toRemove: [] }

function read(): Shelf {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") as Partial<Shelf> | null
    if (stored) {
      const isTicket = (value: unknown): value is string => typeof value === "string" && /^[0-9a-f]{32}$/.test(value)
      const given: Shelf["given"] = {}
      for (const [place, value] of Object.entries(stored.given ?? {})) {
        if (!isExperience(place) || !isTicket(value?.ticket)) continue
        const mark = Number.isInteger(value.mark) && value.mark! >= 0 && value.mark! <= 10 ? value.mark : null
        given[place] = { ticket: value.ticket, liked: value.liked === true, mark, comment: String(value.comment ?? "").slice(0, LONGEST.comment) }
      }
      const last = stored.last && isExperience(stored.last.place) ? { place: stored.last.place, at: Number(stored.last.at) || 0 } : null
      return {
        given,
        away: Array.isArray(stored.away) ? stored.away.filter(isExperience) : [],
        last,
        toRemove: Array.isArray(stored.toRemove) ? stored.toRemove.filter((one) => isExperience(one?.place) && isTicket(one?.ticket)) : [],
      }
    }
  } catch {
    // Storage can be blocked: the shelf then lasts as long as the page.
  }
  return fallback
}

function write(changes: Partial<Shelf>): void {
  fallback = { ...read(), ...changes }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(fallback))
  } catch {
    // Same as above.
  }
}

async function send(body: object): Promise<"kept" | "often" | "full" | "lost"> {
  try {
    const response = await fetch(ENDPOINT, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), keepalive: true })
    if (response.ok && response.headers.get("content-type")?.includes("json")) return "kept"
    return response.status === 429 ? "often" : response.status === 503 ? "full" : "lost"
  } catch {
    return "lost"
  }
}

async function takeBack(): Promise<void> {
  for (const { place, ticket } of read().toRemove) {
    if ((await send({ place, ticket })) === "kept") write({ toRemove: read().toRemove.filter((other) => other.ticket !== ticket) })
  }
}

// Whoever leaves the register takes everything back.
onCountedChange((isIn) => {
  if (isIn) return
  const { given, toRemove } = read()
  write({ given: {}, toRemove: [...toRemove, ...Object.entries(given).map(([place, { ticket }]) => ({ place: place as Experience, ticket }))] })
  void takeBack()
})

export function hasOpinion(place: Experience): boolean {
  return read().given[place] !== undefined
}

/** The experience somebody comes back from, if there is still something to say about it. */
export function pendingOpinion(): Experience | null {
  const { last, given, away } = read()
  return last && Date.now() - last.at < RECENT && !given[last.place] && !away.includes(last.place) && !isRobot ? last.place : null
}

export function sendAway(place: Experience): void {
  const { away } = read()
  if (!away.includes(place)) write({ away: [...away, place] })
}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className = "", text = ""): HTMLElementTagNameMap[K] {
  const created = document.createElement(tag)
  if (className) created.className = className
  if (text) created.textContent = text
  return created
}

function createButton(className: string, text: string, work: () => void): HTMLButtonElement {
  const button = element("button", className, text)
  button.type = "button"
  button.addEventListener("click", work)
  return button
}

/** The drawer to pull. Closed, it holds no mark. After that, each notch is worth one point, from 0 to 10. */
function createDrawer(first: number | null, onChange: () => void): { root: HTMLElement; mark: () => number | null; set: (mark: number | null) => void; like: (liked: boolean) => void; close: () => void } {
  const root = element("div", "pull")
  root.tabIndex = 0
  root.role = "slider"
  root.ariaLabel = t("Note sur 10", "Mark out of 10")
  root.ariaValueMin = "0"
  root.ariaValueMax = "10"
  const rail = element("div", "pull-rail")
  const box = element("div", "pull-box")
  box.append(element("i", "pull-marble"))
  const front = element("div", "pull-front")
  const label = element("span", "pull-label")
  front.append(label, element("i", "pull-knob"))
  rail.append(box, front)
  const scale = element("div", "pull-scale")
  scale.ariaHidden = "true"
  for (let i = 0; i <= 10; i++) {
    const tick = element("span", "", String(i))
    tick.style.setProperty("--notch", String(i + 1))
    scale.append(tick)
  }
  root.append(rail, scale)

  let mark: number | null = null
  const render = () => {
    root.style.setProperty("--open", String(mark === null ? 0 : mark + 1))
    root.classList.toggle("is-closed", mark === null)
    label.textContent = mark === null ? "" : String(mark)
    // Without a mark, the slider stands before its first notch.
    root.ariaValueNow = String(mark ?? 0)
    root.ariaValueText = mark === null ? t("Pas de note", "No mark") : t(`${mark} sur 10`, `${mark} out of 10`)
    for (const [i, tick] of [...scale.children].entries()) tick.classList.toggle("is-reached", mark !== null && i === mark)
  }
  const set = (next: number | null) => {
    const wanted = next === null ? null : Math.min(10, Math.max(0, next))
    if (wanted === mark) return
    // Wood on wood, a little higher at each notch.
    playNoise({ frequency: 380 + 60 * (wanted ?? 0), duration: 0.05, gain: 0.14, q: 3 })
    mark = wanted
    render()
    onChange()
  }
  const setFrom = (event: PointerEvent) => {
    const { left, width } = rail.getBoundingClientRect()
    const handle = front.offsetWidth
    const notch = Math.round(((event.clientX - left - handle / 2) / (width - handle)) * 11)
    set(notch <= 0 ? null : notch - 1)
  }
  root.addEventListener("pointerdown", (event) => {
    if (event.button) return
    root.setPointerCapture(event.pointerId)
    root.classList.add("is-held")
    setFrom(event)
  })
  root.addEventListener("pointermove", (event) => root.hasPointerCapture(event.pointerId) && setFrom(event))
  for (const type of ["pointerup", "pointercancel"] as const) root.addEventListener(type, () => root.classList.remove("is-held"))
  root.addEventListener("keydown", (event) => {
    const step = { ArrowRight: 1, ArrowUp: 1, PageUp: 3, ArrowLeft: -1, ArrowDown: -1, PageDown: -3 }[event.key]
    if (step) set(mark === null ? (step > 0 ? step - 1 : null) : mark + step < 0 ? null : mark + step)
    else if (event.key === "Home") set(0)
    else if (event.key === "End") set(10)
    else if (event.key === "Delete" || event.key === "Backspace") set(null)
    else if (/^\d$/.test(event.key) && !event.ctrlKey && !event.metaKey) set(Number(event.key))
    else return
    event.preventDefault()
  })
  mark = first
  render()
  return {
    root,
    mark: () => mark,
    set,
    like: (liked) => void root.classList.toggle("is-liked", liked),
    close: () => {
      root.style.setProperty("--open", "0")
      root.classList.add("is-put-away")
      root.tabIndex = -1
      root.inert = true
    },
  }
}

let isOpen = false

/** Opens the drawer of one experience. Everything in it is optional. */
export function openOpinion(place: Experience, title: string, onDone: () => void = () => {}): void {
  if (isOpen) return
  isOpen = true
  const known = read().given[place]
  let liked = known?.liked ?? false

  const dialog = element("dialog", "opinion")
  dialog.setAttribute("aria-labelledby", "opinion-title")
  const name = title.replace(/^(Les? |L’|Votre |The |Your )/, (article) => article.toLowerCase())
  const heading = element("h2", "", t(`Alors, ${name} ?`, `So, ${name}?`))
  heading.id = "opinion-title"
  const hint = element("p", "opinion-hint", t("Plus vous tirez, plus ça vous a plu.", "The further you pull, the more you liked it."))
  const status = element("p", "opinion-status")
  status.role = "status"
  const drawer = createDrawer(known?.mark ?? null, () => (status.textContent = ""))

  const like = createButton("opinion-like", "", () => {
    liked = !liked
    renderLike()
    status.textContent = ""
    if (liked) playTone({ frequency: 1240, duration: 0.5, gain: 0.05 })
  })
  like.append(element("i", "marble"), element("span", "", t("J’aime", "I like it")))
  const renderLike = () => {
    like.ariaPressed = String(liked)
    drawer.like(liked)
  }
  renderLike()

  const slip = element("label", "opinion-slip")
  const words = element("textarea")
  words.rows = 3
  words.maxLength = LONGEST.comment
  words.value = known?.comment ?? ""
  const count = element("small", "opinion-count")
  const renderCount = () => (count.textContent = words.value.length > LONGEST.comment * 0.8 ? `${words.value.length} / ${LONGEST.comment}` : "")
  words.addEventListener("input", renderCount)
  renderCount()
  slip.append(element("span", "", t("Un mot pour l’auteur, si le cœur vous en dit", "A word for the author, if you feel like it")), words)
  const secret = element("p", "opinion-secret", t("Seul l’auteur le lira.", "Only the author will read it."))
  secret.append(count)

  const submit = createButton("button", known ? t("Changer mon avis", "Change my opinion") : t("Envoyer mon avis", "Send my opinion"), () => void give({ liked, mark: drawer.mark(), comment: words.value.trim() }))
  const actions = element("div", "opinion-actions")
  actions.append(submit)
  if (known) actions.append(createButton("text-button", t("Retirer mon avis", "Take back my opinion"), () => void give({ liked: false, mark: null, comment: "" })))
  actions.append(createButton("text-button", t("Fermer", "Close"), () => dialog.close()))

  const give = async (opinion: Omit<Given, "ticket">) => {
    const isEmpty = !opinion.liked && opinion.mark === null && !opinion.comment
    if (isEmpty && !known) {
      status.textContent = t("Le tiroir est vide. Une note, une bille ou un mot : un seul suffit.", "The drawer is empty. A mark, a marble or a word: any one will do.")
      return
    }
    submit.disabled = true
    const ticket = known?.ticket ?? createTicket()
    // Written first: if the answer gets lost on the way back, sending the same receipt again counts nothing twice.
    const before = read().given
    write({ given: { ...before, [place]: { ...opinion, ticket } } })
    const outcome = await send({ place, ticket, ...opinion, visitor: visitorNumber() })
    submit.disabled = false
    if (outcome !== "kept") {
      write({ given: before })
      status.textContent = {
        often: t("Un peu vite. Réessayez dans une minute.", "A bit fast. Try again in a minute."),
        full: t("Le tiroir de l’auteur est plein. Réessayez demain.", "The author’s drawer is full. Try again tomorrow."),
        lost: t("Le cabinet ne répond pas. Votre avis n’est pas parti.", "The cabinet is not answering. Your opinion was not sent."),
      }[outcome]
      return
    }
    if (isEmpty) {
      const { [place]: _, ...others } = read().given
      write({ given: others })
    }
    drawer.close()
    playNoise({ frequency: 190, duration: 0.16, gain: 0.3, q: 1.2 })
    for (const part of [hint, like, slip, secret]) part.remove()
    status.textContent = isEmpty ? t("C’est retiré.", "It is taken back.") : t("C’est rangé. Merci.", "Safely put away. Thank you.")
    actions.replaceChildren(createButton("button", t("Fermer", "Close"), () => dialog.close()))
    actions.querySelector("button")!.focus()
    onDone()
  }

  dialog.append(heading, hint, drawer.root, like, slip, secret, status, actions)
  // What happens in the drawer stays in the drawer: experiences listen to the keys of the whole page.
  for (const type of ["keydown", "keyup", "keypress", "pointerdown", "pointermove", "pointerup", "touchstart", "wheel", "click"]) dialog.addEventListener(type, (event) => event.stopPropagation())
  dialog.addEventListener("click", (event) => event.target === dialog && dialog.close())
  dialog.addEventListener("close", () => {
    isOpen = false
    dialog.remove()
  })
  document.body.append(dialog)
  dialog.showModal()
  drawer.root.focus({ preventScroll: true })
}

/** Hangs a small label under the bar once there is something to say. It goes away for good when asked to. */
export function mountOpinion(place: Experience, title: string): void {
  void takeBack()
  if (isRobot) return
  let tag: HTMLElement | null = null
  const hang = () => {
    const { given, away } = read()
    if (tag || given[place] || away.includes(place) || !isDeskAnswering()) return
    const label = element("div", "opinion-tag")
    const drop = () => {
      label.classList.remove("is-visible")
      setTimeout(() => label.remove(), 400)
    }
    const dismiss = createButton("opinion-away", "", () => {
      sendAway(place)
      drop()
    })
    dismiss.ariaLabel = t("Ne plus me le proposer", "Do not offer this again")
    label.append(createButton("opinion-open", t("Votre avis ?", "Your opinion?"), () => openOpinion(place, title, drop)), dismiss)
    tag = label
    document.body.append(label)
    requestAnimationFrame(() => requestAnimationFrame(() => label.classList.add("is-visible")))
  }
  const { at, after } = RIPE[place]
  onStage((stage) => {
    if (stage !== at) return
    write({ last: { place, at: Date.now() } })
    setTimeout(hang, BREATH)
  })
  let seconds = 0
  setInterval(() => {
    if (document.hidden) return
    seconds++
    if (seconds >= ENOUGH && seconds % 10 === 0) write({ last: { place, at: Date.now() } })
    if (after !== undefined && seconds >= after) hang()
  }, 1000)
}
