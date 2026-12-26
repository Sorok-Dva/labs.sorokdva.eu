import "./privacy.css"
import { aliasOf, COLORS, nameOf } from "./alias.ts"
import { isCounted, setCounted } from "./community.ts"
import { DETAIL_DAYS } from "./consent.ts"
import { type Acquaintance, type Answer, answerFollowing, askAboutMe, canAsk, isDeskAnswering, isFollowed, knownNumber, markAsked, markInformed, needsNotice, onFollowChange } from "./follow.ts"
import { formatDay, formatDuration, formatNumber, lang, t } from "./i18n.ts"
import { EXPERIENCE, LAST_QUESTION, LEAVE_REGISTER, thankForNo } from "./refusal.ts"

const REGISTER = "/registre/#visites"
/** Time to look at the cabinet before it asks anything. */
const ASK_AFTER = 5000
/** Somebody who had it in front of them this long has seen the question. */
const SEEN_AFTER = 8000
const THANKS_LAST = 9000

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className = "", text = ""): HTMLElementTagNameMap[K] {
  const created = document.createElement(tag)
  if (className) created.className = className
  if (text) created.textContent = text
  return created
}

/** The name of this visitor, next to its star. Null for whoever is not followed. */
export function createName(rank = 1): HTMLElement | null {
  const number = knownNumber()
  if (!number) return null
  const alias = aliasOf(number)
  const name = element("strong", "alias", nameOf(alias, lang, rank))
  name.style.setProperty("--alias", COLORS[alias.color].hex)
  return name
}

/** A sentence with something else than text in the middle of it. */
function sentence(before: string, middle: Node | null, after: string): HTMLParagraphElement {
  const paragraph = element("p")
  paragraph.append(before, ...(middle ? [middle] : []), after)
  return paragraph
}

function thankForYes(): HTMLElement {
  return sentence(t("Merci. Ici, vous vous appelez ", "Thank you. In here, your name is "), createName(), ".")
}

function describeAcquaintance({ first, visits, seconds }: Acquaintance): string {
  const since = formatDay(new Date(first).toISOString().slice(0, 10))
  const time = formatDuration(Math.round(seconds))
  return t(`${formatNumber(visits)} visite${visits > 1 ? "s" : ""} depuis le ${since}, ${time} en tout.`, `${formatNumber(visits)} visit${visits > 1 ? "s" : ""} since ${since}, ${time} in all.`)
}

/** The cabinet and register share a single banner. Experiences have their own notes. */
export function askOnce(): void {
  if (!canAsk() && !needsNotice()) return
  setTimeout(() => {
    // Another tab may have asked in the meantime, and without a server there is nobody to recognise anybody.
    if (isDeskAnswering() && (canAsk() || needsNotice())) showQuestion()
  }, ASK_AFTER)
}

function linkTo(path: string, label: string, className = ""): HTMLAnchorElement {
  const link = element("a", className, label)
  link.href = path
  return link
}

function showQuestion(): void {
  const card = element("section", "visit-question")
  card.setAttribute("aria-labelledby", "visit-question-title")
  const inform = needsNotice()
  const title = element("h2", "", inform ? t("Le cabinet vous reconnaît", "The cabinet recognises you") : t("Le cabinet peut-il vous reconnaître ?", "May the cabinet recognise you?"))
  title.id = "visit-question-title"
  const text = inform
    ? sentence(
        t("Ici, vous vous appelez ", "Here, your name is "),
        createName(),
        t(". Grâce à un numéro aléatoire gardé dans votre navigateur, l’auteur voit quels tiroirs vous ouvrez et combien de temps vous restez, d’une visite à l’autre. ", ". A random number saved in your browser lets the author see which drawers you open and how long you stay across visits. "),
      )
    : element("p", "", t(
        "L’auteur aimerait voir quels tiroirs vous ouvrez et combien de temps vous restez, d’une visite à l’autre. Votre navigateur porterait un numéro tiré au hasard, et rien sur vous ni sur votre appareil. Sinon, votre passage est seulement compté. ",
        "The author would like to see which drawers you open and how long you stay, from one visit to the next. Your browser would carry a number drawn at random, and nothing about you or your device. Otherwise, your visit is only counted. ",
      ))
  const more = linkTo(REGISTER, t("Tout ce qu’il garde", "Everything it keeps"))
  text.append(more)
  const words = element("div", "visit-question-words")
  words.append(title, text)
  const choices = element("div", "visit-question-choices")
  const close = () => {
    card.classList.remove("is-visible")
    document.body.classList.remove("has-question")
    setTimeout(() => card.remove(), 500)
  }
  card.append(words, choices)
  document.body.append(card)
  document.body.classList.add("has-question")
  requestAnimationFrame(() => requestAnimationFrame(() => card.classList.add("is-visible")))
  if (inform) {
    const play = linkTo(EXPERIENCE, t("Découvrir « Non »", "Explore “No”"))
    text.append(" · ", play)
    const manage = linkTo(LAST_QUESTION, t("Gérer le suivi", "Manage tracking"), "visit-question-choice")
    const dismiss = element("button", "visit-question-choice", t("Fermer", "Close"))
    dismiss.type = "button"
    choices.append(manage, dismiss)
    const dismissNotice = () => {
      markInformed()
      close()
    }
    for (const action of [manage, more, play, dismiss]) action.addEventListener("click", dismissNotice)
    void askAboutMe().then((known) => {
      if (known && known.rank > 1) text.querySelector(".alias")?.replaceWith(createName(known.rank)!)
    })
    onFollowChange(() => !needsNotice() && close())
    return
  }
  let isAnswering = false
  const give = async (answer: Answer) => {
    isAnswering = true
    const isSaved = answerFollowing(answer)
    isAnswering = false
    const reply = answer === "yes" ? thankForYes() : thankForNo(close)
    reply.role = "status"
    reply.tabIndex = -1
    card.replaceChildren(reply)
    card.classList.add("is-answered")
    reply.focus({ preventScroll: true })
    // A door stays open until somebody goes through it, or says that they are staying.
    if (answer === "yes") setTimeout(close, THANKS_LAST)
    await isSaved
  }
  // Neither answer is easier to give than the other.
  for (const [answer, label] of [["yes", t("D’accord", "All right")], ["no", t("Non merci", "No thanks")]] as const) {
    const button = element("button", "visit-question-choice", label)
    button.type = "button"
    button.addEventListener("click", () => void give(answer))
    choices.append(button)
  }
  // Whoever answers elsewhere, in the notice for instance, has answered.
  onFollowChange(() => !isAnswering && close())
  let seen = 0
  const timer = setInterval(() => {
    if (!document.hidden) seen += 500
    if (seen < SEEN_AFTER && card.isConnected) return
    clearInterval(timer)
    markAsked()
  }, 500)
}

/** What the cabinet notes about the visitor, and how to change it, both ways. The register has its own way out. */
export function createPrivacyNote({ hasWayOut = true } = {}): HTMLElement {
  const note = element("div", "privacy")
  let isBusy = false
  const act = (label: string, work: () => Promise<unknown>, reply: () => HTMLElement | null): HTMLButtonElement => {
    const button = element("button", "text-button", label)
    button.type = "button"
    button.addEventListener("click", async () => {
      if (isBusy) return
      isBusy = true
      await work()
      isBusy = false
      const answer = reply()
      render()
      if (answer) {
        answer.role = "status"
        note.append(answer)
      }
      note.querySelector("button")?.focus({ preventScroll: true })
    })
    return button
  }
  const stopCounting = () => act(t("Ne rien noter du tout", "Do not note anything"), () => setCounted(false), () => element("p", "", t("C’est effacé.", "It is erased.")))
  const recognise = () => act(t("Me reconnaître", "Recognise me"), () => answerFollowing("yes"), () => null)
  const render = () => {
    const actions = element("div", "privacy-actions")
    if (!isCounted()) {
      note.replaceChildren(element("p", "", t("Vous avez quitté le registre : le cabinet ne note rien de votre passage.", "You have left the register: the cabinet notes nothing about your visit.")), actions)
      actions.append(act(t("Revenir dans le registre", "Come back to the register"), () => setCounted(true), () => null))
      return
    }
    if (isFollowed()) {
      note.replaceChildren(
        sentence(
          t("Le cabinet vous reconnaît sous le nom de ", "The cabinet recognises you as "),
          createName(),
          t(
            `, d’après un numéro tiré au hasard. Il note vos visites, et les oublie après ${DETAIL_DAYS} jours.`,
            `, from a number drawn at random. It notes your visits, and forgets them after ${DETAIL_DAYS} days.`,
          ),
        ),
        actions,
      )
      void askAboutMe().then((known) => {
        if (!known || !note.contains(actions)) return
        note.querySelector(".alias")?.replaceWith(createName(known.rank)!)
        if (known.visits < 2 && known.seconds < 60) return
        actions.before(element("p", "", describeAcquaintance(known)))
      })
      actions.append(linkTo(LAST_QUESTION, t("Gérer le suivi", "Manage tracking"), "text-button"))
      if (hasWayOut) actions.append(linkTo(LEAVE_REGISTER, t("Sortir du registre", "Leave the register"), "text-button"))
    } else {
      note.replaceChildren(
        element(
          "p",
          "",
          t(
            "Le cabinet ne vous reconnaît pas d’une visite à l’autre. Il compte seulement les pages ouvertes : laquelle, combien de temps, jusqu’où.",
            "The cabinet does not recognise you from one visit to the next. It only counts open pages: which one, for how long, how far.",
          ),
        ),
        actions,
      )
      actions.append(recognise(), ...(hasWayOut ? [stopCounting()] : []))
    }
  }
  render()
  onFollowChange(() => !isBusy && render())
  return note
}
