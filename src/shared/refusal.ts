import { t } from "./i18n.ts"

/** Play the whole experience or go straight to its real question. Neither link changes a choice. */
export const EXPERIENCE = "/experiences/non"
export const LAST_QUESTION = EXPERIENCE + "?suivi"
export const LEAVE_REGISTER = LAST_QUESTION + "=registre"

/**
 * Said after a no, once it is saved. Whatever is offered here can be ignored, and changes nothing to the answer.
 * With `onStay`, staying is a choice like the other one: it is called when somebody takes it.
 */
export function thankForNo(onStay?: () => void): HTMLElement {
  const thanks = document.createElement("div")
  thanks.className = "refusal"
  const words = document.createElement("p")
  thanks.append(words)
  // Whoever says no from behind the door has already gone through it.
  if (location.pathname.includes(EXPERIENCE)) {
    words.textContent = t("C’est noté, c’est non.", "Noted: it is a no.")
    return thanks
  }
  words.textContent = t("C’est noté, c’est non. Et ce non vient d’ouvrir une porte.", "Noted: it is a no. And this no has just opened a door.")
  const choices = document.createElement("div")
  choices.className = "refusal-choices"
  const link = document.createElement("a")
  link.href = EXPERIENCE
  link.textContent = t("Voir ce qu’il y a derrière", "See what is behind it")
  choices.append(link)
  if (onStay) {
    const stay = document.createElement("button")
    stay.type = "button"
    stay.textContent = t("Rester ici", "Stay here")
    stay.addEventListener("click", onStay)
    choices.append(stay)
  }
  thanks.append(choices)
  return thanks
}
