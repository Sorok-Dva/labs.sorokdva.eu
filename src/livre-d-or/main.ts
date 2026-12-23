import { mountChrome } from "../shared/chrome.ts"
import "./style.css"
import { formatDay, formatNumber, t } from "../shared/i18n.ts"
import { reducedMotion } from "../shared/loop.ts"
import { byId, setAwayTitle } from "../shared/page.ts"
import { playNoise } from "../shared/sound.ts"
import { LONGEST } from "../shared/writing.ts"
import { isBookOut, type Letter, myLetters, type PublicMessage, readPages, sendLetter, takeBack, waitingLetters } from "./letters.ts"

// There is no book for whoever has not been given one yet.
if (!isBookOut()) {
  document.documentElement.style.visibility = "hidden"
  location.replace("/")
}

mountChrome({
  slug: "livre-d-or",
  title: t("Le livre d’or", "The guestbook"),
  notice: [
    t(
      "Écrivez ce que vous voulez, signez comme vous voulez, ou pas du tout. L’auteur lit chaque message avant qu’il n’apparaisse dans le livre, et répond parfois dans la marge.",
      "Write whatever you like, sign however you like, or not at all. The author reads every message before it appears in the book, and sometimes answers in the margin.",
    ),
    t(
      "Le livre garde votre texte, votre signature et la date, rien d’autre. Rien ne le relie à vos visites. Votre navigateur garde un reçu : c’est lui qui vous permet de reprendre vos mots, ici même, quand vous voulez.",
      "The book keeps your text, your signature and the date, nothing else. Nothing links it to your visits. Your browser keeps a receipt: that is what lets you take your words back, right here, whenever you want.",
    ),
    t("Les adresses de sites sont refusées : les machines n’écrivent que ça.", "Web addresses are refused: they are all machines ever write."),
  ],
  hasSound: true,
})
setAwayTitle("Une page est restée blanche", "A page is still blank")

/** Pens left on the desk. Each message always comes back in the same ink. */
const INKS = ["#1f2f5c", "#4a2a16", "#143f36", "#5a2146", "#26262e"]
const TURN = 720
const DRAFT = "labs:draft"

const book = byId("book")
const [left, right] = [byId("left"), byId("right")]
const [earlier, later] = [byId<HTMLButtonElement>("earlier"), byId<HTMLButtonElement>("later")]
const where = byId("where")
const isNarrow = matchMedia("(max-width: 60rem)")

let messages: PublicMessage[] = []
let total = 0
let hasMore = false
let pen = ""
let sheets: HTMLElement[] = []
/** First visible page. */
let current = 0
let isTurning = false
let isReachable = true

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className = "", text = ""): HTMLElementTagNameMap[K] {
  const created = document.createElement(tag)
  if (className) created.className = className
  if (text) created.textContent = text
  return created
}

const perView = () => (isNarrow.matches ? 1 : 2)

function createSheet(className = ""): { sheet: HTMLElement; body: HTMLElement } {
  const sheet = element("section", `sheet ${className}`.trim())
  const body = element("div", "sheet-body")
  sheet.append(body)
  return { sheet, body }
}

function createEntry(message: PublicMessage, number: number, letter: Letter | undefined): HTMLElement {
  const entry = element("article", "entry")
  entry.style.setProperty("--ink", INKS[message.id % INKS.length])
  // Nobody writes perfectly straight.
  entry.style.setProperty("--slant", `${(((message.id * 37) % 11) - 5) * 0.09}deg`)
  const head = element("p", "entry-head", t(`n° ${number}, le ${formatDay(message.day)}`, `no. ${number}, ${formatDay(message.day)}`))
  const text = element("p", "entry-text", message.text)
  text.dir = "auto"
  const signature = element("p", "entry-signature", message.signature || t("sans signature", "unsigned"))
  signature.classList.toggle("is-missing", !message.signature)
  signature.dir = "auto"
  entry.append(head, text, signature)
  if (message.answer) {
    const answer = element("aside", "margin")
    answer.append(element("span", "visually-hidden", t("Réponse de l’auteur : ", "Answer from the author: ")), message.answer)
    entry.append(answer)
  }
  if (letter) entry.append(createTakeBack(letter))
  return entry
}

function createTakeBack({ ticket }: Letter): HTMLButtonElement {
  const button = element("button", "text-button entry-back", t("Reprendre mes mots", "Take my words back"))
  button.type = "button"
  button.addEventListener("click", async () => {
    button.disabled = true
    if (await takeBack(ticket)) {
      messages = messages.filter(({ id }) => id !== Number(button.dataset.id))
      await open()
    } else button.textContent = t("Le livre ne répond pas. Réessayez.", "The book is not answering. Try again.")
    button.disabled = false
  })
  return button
}

function createTitlePage(): HTMLElement {
  const { sheet, body } = createSheet("is-title")
  const star = element("i", "ornament")
  star.ariaHidden = "true"
  body.append(star, element("h2", "", t("Livre d’or", "Guestbook")))
  body.append(
    element(
      "p",
      "",
      !isReachable
        ? t("Le livre ne s’ouvre pas pour l’instant. Le cabinet, lui, reste ouvert.", "The book will not open right now. The cabinet itself is still open.")
        : total
          ? t(`${formatNumber(total)} personne${total > 1 ? "s ont" : " a"} laissé un mot ici.`, `${formatNumber(total)} ${total > 1 ? "people have" : "person has"} left a word here.`)
          : t("Personne n’a encore rien écrit. La première page est à vous.", "Nobody has written anything yet. The first page is yours."),
    ),
  )
  return sheet
}

/** The page to write on. Built once, so that leafing through the book never loses a word. */
const writing = createWritingPage()

function createWritingPage(): { sheet: HTMLElement; renderWaiting: () => void } {
  const { sheet, body } = createSheet("is-writing")
  const form = element("form", "letter")
  form.noValidate = true
  const heading = element("h2", "", t("À vous.", "Your turn."))
  const text = element("textarea")
  text.id = "text"
  text.maxLength = LONGEST.message
  text.rows = 8
  text.required = true
  const textLabel = element("label", "", t("Quelques mots", "A few words"))
  textLabel.htmlFor = text.id
  const signature = element("input")
  signature.id = "signature"
  signature.maxLength = LONGEST.signature
  signature.autocomplete = "off"
  const signatureLabel = element("label", "", t("Signé, si vous voulez", "Signed, if you like"))
  signatureLabel.htmlFor = signature.id
  // Only machines see this field, and only machines fill it in.
  const bait = element("input", "bait")
  Object.assign(bait, { name: "website", tabIndex: -1, autocomplete: "off", ariaHidden: "true" })
  const submit = element("button", "button", t("Écrire dans le livre", "Write in the book"))
  const note = element("p", "letter-note", t("L’auteur lit chaque message avant tout le monde. Le vôtre apparaîtra ici ensuite.", "The author reads every message before anybody else. Yours will appear here afterwards."))
  const status = element("p", "letter-status")
  status.role = "status"
  const waiting = element("div", "waiting")
  form.append(heading, textLabel, text, signatureLabel, signature, bait, submit, note, status)
  body.append(form, waiting)

  try {
    text.value = sessionStorage.getItem(DRAFT) ?? ""
  } catch {
    // Without storage, the draft lasts as long as the page.
  }
  text.addEventListener("input", () => {
    status.textContent = text.value.length > LONGEST.message * 0.85 ? t(`Encore ${LONGEST.message - text.value.length} caractères.`, `${LONGEST.message - text.value.length} characters left.`) : ""
    try {
      sessionStorage.setItem(DRAFT, text.value)
    } catch {
      // Same as above.
    }
  })

  const renderWaiting = () => {
    const letters = waitingLetters(new Set(messages.map(({ id }) => id)))
    waiting.replaceChildren(
      ...letters.reverse().map((letter) => {
        const slip = element("div", "slip")
        const words = element("p", "slip-text", letter.text)
        words.dir = "auto"
        slip.append(element("p", "slip-head", t("Entre les mains de l’auteur", "In the hands of the author")), words)
        if (letter.signature) slip.append(element("p", "slip-text", letter.signature))
        slip.append(createTakeBack(letter))
        return slip
      }),
    )
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault()
    if (submit.disabled) return
    if (!text.value.trim()) {
      status.textContent = t("La page est encore blanche.", "The page is still blank.")
      text.focus()
      return
    }
    submit.disabled = true
    status.textContent = t("L’encre sèche…", "The ink is drying…")
    const refusal = await sendLetter(text.value, signature.value, bait.value, pen)
    submit.disabled = false
    status.textContent = refusal ? explain(refusal) : t("Merci. L’auteur va le lire, puis il rejoindra le livre.", "Thank you. The author will read it, then it will join the book.")
    if (refusal) return
    text.value = signature.value = ""
    try {
      sessionStorage.removeItem(DRAFT)
    } catch {
      // Same as above.
    }
    playNoise({ frequency: 2600, duration: 0.5, gain: 0.1, q: 0.6 })
    renderWaiting()
    pen = (await readPages())?.pen ?? pen
  })
  return { sheet, renderWaiting }
}

function explain(refusal: string): string {
  if (refusal === "links") return t("Il y a une adresse dans votre message, et le livre les refuse. Enlevez-la, et il passera.", "There is an address in your message, and the book refuses them. Take it out, and it will go through.")
  if (refusal === "empty") return t("La page est encore blanche.", "The page is still blank.")
  if (refusal === "long") return t("C’est un peu long pour une page. Raccourcissez, et il passera.", "That is a bit long for one page. Make it shorter, and it will go through.")
  if (refusal === "often") return t("Un peu vite. Réessayez dans une minute, votre texte ne bouge pas.", "A bit fast. Try again in a minute, your text stays here.")
  if (refusal === "full") return t("Le livre est plein pour aujourd’hui. Revenez demain.", "The book is full for today. Come back tomorrow.")
  return t("Le livre ne répond pas. Votre texte est toujours là, réessayez dans un moment.", "The book is not answering. Your text is still here, try again in a moment.")
}

/** Lays the messages out on pages of the right size, as many as needed. */
function layOut(): void {
  const mine = new Map(myLetters().map((letter) => [letter.id, letter]))
  const ruler = element("div", "slot is-ruler")
  book.append(ruler)
  const pages: HTMLElement[] = []
  let page = createSheet()
  ruler.append(page.sheet)
  for (const [i, message] of messages.entries()) {
    const entry = createEntry(message, total - messages.length + i + 1, mine.get(message.id))
    entry.querySelector<HTMLElement>(".entry-back")?.setAttribute("data-id", String(message.id))
    page.body.append(entry)
    if (page.body.scrollHeight > page.body.clientHeight + 1 && page.body.childElementCount > 1) {
      entry.remove()
      pages.push(page.sheet)
      page = createSheet()
      ruler.replaceChildren(page.sheet)
      page.body.append(entry)
    }
  }
  if (page.body.childElementCount) pages.push(page.sheet)
  ruler.remove()
  if (!hasMore) pages.unshift(createTitlePage())
  // The blank page is always the one on the right.
  if (pages.length % 2 === 0) pages.splice(hasMore ? 0 : 1, 0, createSheet("is-blank").sheet)
  sheets = [...pages, writing.sheet]
  writing.renderWaiting()
}

function describeWhere(): void {
  const last = Math.min(sheets.length, current + perView())
  where.textContent = hasMore ? "" : perView() === 1 || last === current + 1 ? t(`page ${current + 1} sur ${sheets.length}`, `page ${current + 1} of ${sheets.length}`) : t(`pages ${current + 1} et ${last} sur ${sheets.length}`, `pages ${current + 1} and ${last} of ${sheets.length}`)
  earlier.disabled = current === 0 && !hasMore
  later.disabled = current + perView() >= sheets.length
  later.textContent = current + perView() * 2 >= sheets.length && !later.disabled ? t("Écrire un mot", "Write a word") : t("Pages d’après", "Later pages")
}

function place(): void {
  if (perView() === 1) {
    left.replaceChildren()
    right.replaceChildren(sheets[current])
  } else {
    left.replaceChildren(sheets[current])
    right.replaceChildren(sheets[current + 1] ?? createSheet("is-blank").sheet)
  }
  describeWhere()
}

/** Turns one leaf. The pages are moved from the book to the leaf and back, never copied. */
async function turn(step: 1 | -1): Promise<void> {
  if (isTurning) return
  if (step < 0 && current === 0) {
    if (!hasMore || !(await readEarlier())) return
  }
  const next = current + step * perView()
  if (next < 0 || next >= sheets.length) return
  if (reducedMotion) {
    current = next
    place()
    return
  }
  isTurning = true
  playNoise({ frequency: 1500, duration: 0.4, gain: 0.16, q: 0.4 })
  const leaf = element("div", `leaf ${step > 0 ? "is-forward" : "is-backward"}`)
  const [front, back] = [element("div", "leaf-face is-front"), element("div", "leaf-face is-back")]
  leaf.append(front, back)
  if (perView() === 1) {
    front.append(sheets[step > 0 ? current : next])
    if (step > 0) right.replaceChildren(sheets[next])
  } else if (step > 0) {
    front.append(sheets[current + 1])
    back.append(sheets[next])
    right.replaceChildren(sheets[next + 1])
  } else {
    front.append(sheets[next + 1])
    back.append(sheets[current])
    left.replaceChildren(sheets[next])
  }
  book.append(leaf)
  const [from, to] = step > 0 ? [0, -180] : [-180, 0]
  await leaf.animate([{ transform: `rotateY(${from}deg)` }, { transform: `rotateY(${to}deg)` }], { duration: TURN, easing: "cubic-bezier(0.45, 0.05, 0.3, 1)", fill: "forwards" }).finished.catch(() => {})
  current = next
  place()
  leaf.remove()
  isTurning = false
}

async function readEarlier(): Promise<boolean> {
  const pages = await readPages(messages[0]?.id)
  if (!pages) return false
  const before = sheets.length
  messages = [...pages.messages, ...messages]
  hasMore = pages.hasMore
  layOut()
  current = Math.max(0, sheets.length - before)
  if (perView() === 2) current -= current % 2
  place()
  return true
}

async function open(): Promise<void> {
  const pages = await readPages()
  isReachable = pages !== null
  if (pages) ({ messages, total, hasMore, pen } = pages)
  layOut()
  // Open where a real one would be: at the last page written, next to the blank one.
  current = perView() === 2 ? sheets.length - 2 : Math.max(0, sheets.length - (messages.length ? 2 : 1))
  place()
  book.classList.add("is-open")
}

earlier.addEventListener("click", () => void turn(-1))
later.addEventListener("click", () => void turn(1))
addEventListener("keydown", (event) => {
  if (event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLInputElement || document.querySelector("dialog[open]")) return
  if (event.key === "ArrowLeft" || event.key === "PageUp") void turn(-1)
  if (event.key === "ArrowRight" || event.key === "PageDown") void turn(1)
})

let swipeFrom: { x: number; y: number } | null = null
book.addEventListener("pointerdown", (event) => {
  const isOnField = (event.target as Element).closest("textarea, input, button")
  swipeFrom = event.pointerType === "mouse" || isOnField ? null : { x: event.clientX, y: event.clientY }
})
book.addEventListener("pointerup", (event) => {
  if (!swipeFrom) return
  const [dx, dy] = [event.clientX - swipeFrom.x, event.clientY - swipeFrom.y]
  if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.6) void turn(dx < 0 ? 1 : -1)
  swipeFrom = null
})

let resizeTimer = 0
let lastWidth = innerWidth
addEventListener("resize", () => {
  // The keyboard of a phone changes the height only, and must not take the page away.
  if (innerWidth === lastWidth) return
  lastWidth = innerWidth
  clearTimeout(resizeTimer)
  resizeTimer = window.setTimeout(() => {
    const wasAtEnd = current + 2 >= sheets.length
    layOut()
    current = wasAtEnd ? sheets.length - perView() : Math.min(current, sheets.length - perView())
    if (perView() === 2) current -= current % 2
    place()
  }, 150)
})

void document.fonts.ready.then(open)
if (import.meta.env.DEV) void import("./preview.ts")
