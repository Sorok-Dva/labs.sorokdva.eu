import type { QuestionId } from "../shared/census.ts"
import { answerTo, isCounted, readCensus, record, standing } from "../shared/community.ts"
import { gatherStars, paintConstellation } from "../shared/constellation.ts"
import { formatDuration, formatNumber, t } from "../shared/i18n.ts"
import { NIGHT } from "../shared/postcard.ts"
import { offerShare } from "../shared/share.ts"
import { playNoise, playTone } from "../shared/sound.ts"
import { deedShare, describe, percent } from "../shared/standings.ts"
import { ENGRAVINGS, NOTEBOOK, SECRET, SHARD_IDS, type ShardId, trail, type Traits } from "../shared/trail.ts"
import { EXPERIENCES } from "./catalog.ts"

/** Where to look for each missing shard. */
const CLUES: Record<ShardId, string> = {
  microcosm: t("Quelqu’un vit loin de la lumière, sans le moindre ancêtre. Laissez-lui le temps d’arriver.", "Someone lives far from the light, without a single ancestor. Give it time to arrive."),
  "drone-swarm": t("Un poisson nage dans l’autre sens.", "One fish swims the other way."),
  "foret-procedurale": t("Quelqu’un habite un arbre. N’arrivez pas en courant.", "Someone lives in a tree. Do not come running."),
  "illusions-visuelles": t("Allez jusqu’au bilan, puis plus loin que le bilan.", "Go as far as the results, then further than the results."),
  "fractales-vivantes": t("Descendez à l’étage de la réponse.", "Go down to the floor of the answer."),
  "lettres-muettes": t("Six lettres, et pas une ne se prononce comme elle devrait.", "Six letters, and not one sounds as it should. It has wings."),
}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className = "", text = ""): HTMLElementTagNameMap[K] {
  const created = document.createElement(tag)
  if (className) created.className = className
  if (text) created.textContent = text
  return created
}

function openDialog(className: string, children: Node[]): HTMLDialogElement {
  const dialog = element("dialog", className)
  dialog.append(...children)
  dialog.addEventListener("close", () => dialog.remove())
  dialog.addEventListener("click", (event) => event.target === dialog && dialog.close())
  document.body.append(dialog)
  dialog.showModal()
  return dialog
}

/** The six shards laid out as a knob. Once complete, they have to be swapped until the engraving makes sense. */
export function openWheel(onMended: () => void): void {
  if (document.querySelector("dialog[open]")) return
  const slots: (ShardId | null)[] = SHARD_IDS.map((id) => (trail.found.includes(id) ? id : null))
  let held: number | null = null
  const wheel = element("div", "wheel")
  const title = element("h2")
  const text = element("p")
  const pages = element("div", "pages")
  const close = element("button", "button is-quiet", t("Refermer", "Close"))
  close.type = "button"
  close.autofocus = true
  const buttons = slots.map((_, i) => {
    const button = element("button", "wedge")
    button.type = "button"
    button.style.setProperty("--turn", `${i * 60}deg`)
    button.append(element("span"))
    button.addEventListener("click", () => pick(i))
    wheel.append(button)
    return button
  })

  const refresh = () => {
    slots.forEach((id, i) => {
      const letter = id ? ENGRAVINGS[id] : ""
      buttons[i].querySelector("span")!.textContent = letter
      buttons[i].disabled = !id || !trail.isComplete || !trail.knobBroken
      buttons[i].classList.toggle("is-missing", !id)
      buttons[i].classList.toggle("is-held", held === i)
      buttons[i].setAttribute("aria-label", id ? t(`Éclat ${i + 1}, lettre ${letter}`, `Shard ${i + 1}, letter ${letter}`) : t(`Éclat ${i + 1} manquant`, `Shard ${i + 1} missing`))
    })
  }

  const pick = (i: number) => {
    playNoise({ frequency: 1500, duration: 0.05, gain: 0.5 })
    if (held === null) held = i
    else {
      ;[slots[held], slots[i]] = [slots[i], slots[held]]
      held = null
    }
    refresh()
    if (slots.map((id) => (id ? ENGRAVINGS[id] : "?")).join("") === SECRET) solve()
  }

  const solve = () => {
    for (const button of buttons) button.disabled = true
    wheel.classList.add("is-whole")
    title.textContent = t("Miroir.", "Mirror.")
    text.textContent = t("Les éclats se soudent. La poignée est entière, et elle est tiède.", "The shards fuse together. The knob is whole, and it is warm.")
    ;[392, 494, 587, 784, 988, 1175].forEach((frequency, i) => setTimeout(() => playTone({ frequency, duration: 1.6, gain: 0.07, type: "triangle" }), i * 110))
    close.textContent = t("La remettre sur « Vrai »", "Put it back on “Real”")
    close.classList.remove("is-quiet")
    dialog.addEventListener("close", onMended, { once: true })
  }

  if (trail.isComplete && trail.knobBroken) {
    title.textContent = t("Les lettres sont dans le désordre", "The letters are out of order")
    text.textContent = t(
      "Touchez deux éclats pour les échanger. Le mot se lit depuis le haut, dans le sens des aiguilles. Il montre tout le monde et ne garde personne.",
      "Touch two shards to swap them. The word reads clockwise from the top. It shows everyone and keeps no one.",
    )
  } else if (trail.isComplete) {
    title.textContent = t("Une poignée en six morceaux", "A knob in six pieces")
    text.textContent = t("Le plus étrange, c’est qu’aucune poignée du cabinet n’est cassée. Pas encore. Essayez « Vrai ».", "The strangest part is that no knob in the cabinet is broken. Not yet. Try “Real”.")
  } else {
    title.textContent = t(`${trail.found.length} éclats sur 6`, `${trail.found.length} shards out of 6`)
    text.textContent = t("Chacun porte une lettre et une page du carnet du gardien.", "Each carries a letter and a page from the keeper’s notebook.")
  }
  for (const id of SHARD_IDS) {
    const experience = EXPERIENCES.find((entry) => entry.id === id)!
    const isFound = trail.found.includes(id)
    const entry = element("p", isFound ? "page" : "clue")
    const link = element("a", "", experience.title)
    link.href = experience.path
    entry.append(link, element("span", "", isFound ? NOTEBOOK[id] : CLUES[id]))
    pages.append(entry)
  }
  close.addEventListener("click", () => dialog.close())
  refresh()
  const dialog = openDialog("shard-note wheel-dialog", [wheel, title, text, pages, close])
}

/** Page torn from the notebook. It points to the drawer "Chut", and to the first letter of the secret. */
export function openTornPage(): void {
  if (document.querySelector("dialog[open]")) return
  const crowd = element("p", "crowd")
  const close = element("button", "button", t("La remettre à sa place", "Put it back"))
  close.type = "button"
  const dialog = openDialog("shard-note", [
    element("h2", "", t("La page arrachée", "The torn page")),
    element("blockquote", "", t(
      "J’ai voulu savoir qui passait ici. J’ai donc installé quelqu’un dans « Chut », avec un registre. Il compte tout, il ne retient aucun nom, et il ne parle que si on regarde ailleurs.",
      "I wanted to know who came through here. So I moved someone into “Shh”, with a register. It counts everything, remembers no name, and only talks when you look away.",
    )),
    element("p", "", t("Au dos : « Le mot gravé commence comme moi. Ce n’est pas un hasard. »", "On the back: “The engraved word starts like me. That is no accident.”")),
    crowd,
    close,
  ])
  close.addEventListener("click", () => dialog.close())
  void readCensus().then((census) => {
    const share = deedShare(census, "convinced-no")
    if (share) crowd.textContent = t(`${percent(share)} des visiteurs ont insisté jusqu’ici.`, `${percent(share)} of visitors insisted this far.`)
  })
}

/** What the cabinet has learnt about its visitor, one line per world. */
export function describeVisitor(traits: Readonly<Traits>): { text: string; question: QuestionId }[] {
  const lines: { text: string; question: QuestionId }[] = []
  const add = (question: QuestionId, text: string) => lines.push({ question, text })
  const { extinctSpecies, fishConvinced, stillness, eyeError, fractalDepth, silentLetters } = traits
  if (extinctSpecies) add("extinct-species", t(`A laissé s’éteindre ${formatNumber(extinctSpecies)} espèce${extinctSpecies > 1 ? "s" : ""} en jouant avec la lumière.`, `Let ${formatNumber(extinctSpecies)} species die out while playing with the light.`))
  if (fishConvinced) add("fish-convinced", t(`A retourné tout un banc avec ${formatNumber(fishConvinced)} complices.`, `Turned a whole school with ${formatNumber(fishConvinced)} accomplices.`))
  if (stillness) {
    const duration = formatDuration(stillness)
    add(
      "stillness",
      stillness < 600
        ? t(`Peut rester immobile ${duration} si des arbres le demandent.`, `Can stay still for ${duration} if trees ask nicely.`)
        : t(`A laissé une forêt tranquille pendant ${duration}.`, `Left a forest alone for ${duration}.`),
    )
  }
  if (eyeError) add("eye-error", t(`Se trompe de ${formatNumber(eyeError, 1)} % dès qu’on ajoute des plumes.`, `Is ${formatNumber(eyeError, 1)}% wrong as soon as feathers are added.`))
  if (fractalDepth) add("fractal-depth", t(`A plongé jusqu’à l’étage ${formatNumber(fractalDepth)} d’un simple trait.`, `Dived to floor ${formatNumber(fractalDepth)} of a single line.`))
  if (silentLetters) add("silent-letters", t(`A fait tomber ${formatNumber(silentLetters)} lettre${silentLetters > 1 ? "s" : ""} sans s’excuser.`, `Dropped ${formatNumber(silentLetters)} letter${silentLetters > 1 ? "s" : ""} without apologising.`))
  return lines
}

/** The label of the last specimen. */
export function openCard(onFinished: () => void, onFirstClose: () => void, furnish: (card: HTMLDialogElement) => void = () => {}): void {
  if (document.querySelector("dialog[open]")) return
  const isFirstTime = !trail.finished
  const today = new Intl.DateTimeFormat(t("fr-FR", "en-GB"), { dateStyle: "long" }).format(new Date())
  const list = element("ul")
  const lines = describeVisitor(trail.traits)
  const items = lines.map(({ text }) => element("li", "", text))
  list.append(...items)
  void readCensus().then((census) => {
    lines.forEach(({ question }, i) => {
      const sentence = describe(question, standing(question, census))
      if (sentence) items[i].append(element("small", "", sentence))
    })
  })
  const actions = element("div", "card-actions")
  const share = element("button", "button", t("Partager", "Share"))
  const close = element("button", "button is-quiet", t("Refermer le tiroir", "Close the drawer"))
  const again = element("button", "text-button", t("Tout oublier et recommencer", "Forget everything and start over"))
  for (const button of [share, close, again]) button.type = "button"
  actions.append(share, close, again)
  const dialog = openDialog("shard-note specimen-card", [
    element("h2", "", t("Vous", "You")),
    element("p", "", t(`Visite à main levée, capturée le ${today}. Seul exemplaire connu.`, `Freehand visitor, captured on ${today}. Only known specimen.`)),
    list,
    element(
      "p",
      "",
      isCounted()
        ? t("Le registre a compté ces gestes, pas leur auteur. Le cabinet ne connaît pas votre nom, seulement votre façon de toucher les choses.", "The register counted these gestures, not whoever made them. The cabinet does not know your name, only how you touch things.")
        : t("Rien de tout cela n’a quitté votre navigateur. Le cabinet ne sait pas qui vous êtes, seulement comment vous touchez les choses.", "None of this has left your browser. The cabinet does not know who you are, only how you touch things."),
    ),
    element("blockquote", "", t("J’ai fini par comprendre à quoi servait ce tiroir. Je suis donc sorti par l’arrière. La place de gardien est libre.", "I finally understood what this drawer was for. So I left through the back. The keeper’s position is open.")),
    actions,
  ])
  close.addEventListener("click", () => dialog.close())
  offerShare(share, ({ census }) => {
    const headline = t("Je fais maintenant partie de la collection.", "I am now part of the collection.")
    const stars = gatherStars(census)
    return { file: "labs", text: headline, path: "/", card: { title: t("Le cabinet", "The cabinet"), headline, facts: [], colors: NIGHT, paint: (surface, view) => paintConstellation(surface, view, stars) } }
  })
  again.addEventListener("click", () => {
    trail.reset()
    location.href = "/"
  })
  furnish(dialog)
  if (answerTo("became-specimen") === undefined) record("became-specimen")
  if (isFirstTime) {
    trail.finish()
    onFinished()
    dialog.addEventListener("close", onFirstClose, { once: true })
  }
}
