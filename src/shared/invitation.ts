import { t } from "./i18n.ts"

/** The author's own Discord server, open to everybody. The only place where this address is written. */
const ADDRESS = "https://discord.gg/5DsgkEPMwW"

/** A door to the outside. Nothing is asked from Discord before somebody goes through it. */
export function createInvitation(className: string, label = ""): HTMLAnchorElement {
  const link = document.createElement("a")
  link.className = className
  link.href = ADDRESS
  link.target = "_blank"
  link.rel = "noopener noreferrer"
  const name = t("le Discord de Sorok-Dva, nouvel onglet", "Sorok-Dva’s Discord, new tab")
  link.ariaLabel = label ? `${label} (${name})` : name
  return link
}
