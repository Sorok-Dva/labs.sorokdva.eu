/** Everything visitors wrote reaches the page through here, as text. Nothing in the panel ever writes HTML. */
type Child = Node | string | null | undefined | false

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = "", ...children: Child[]): HTMLElementTagNameMap[K] {
  const created = document.createElement(tag)
  if (className) created.className = className
  created.append(...children.filter((child): child is Node | string => child !== null && child !== undefined && child !== false && child !== ""))
  return created
}

export function button(className: string, label: string, work: (event: MouseEvent) => void): HTMLButtonElement {
  const created = el("button", className, label)
  created.type = "button"
  created.addEventListener("click", work)
  return created
}

/** A row of choices, one of which is always on. */
export function choices<T extends string>(label: string, options: readonly (readonly [T, string])[], chosen: T, onChoose: (value: T) => void): HTMLElement & { show: (value: T, text: string) => void } {
  const group = el("div", "choices")
  group.role = "group"
  group.ariaLabel = label
  const buttons = new Map<T, HTMLButtonElement>()
  for (const [value, text] of options) {
    const one = button("choice", text, () => {
      for (const [other, node] of buttons) node.ariaPressed = String(other === value)
      onChoose(value)
    })
    one.ariaPressed = String(value === chosen)
    buttons.set(value, one)
    group.append(one)
  }
  return Object.assign(group, { show: (value: T, text: string) => void (buttons.get(value)!.textContent = text) })
}

const tip = el("div", "tip")
tip.role = "tooltip"
tip.hidden = true

/** Tells more about whatever is pointed at or focused: a first line that matters, then the others. */
export function explain(target: HTMLElement, read: () => string[]): void {
  const show = () => {
    const [first, ...others] = read()
    tip.replaceChildren(el("strong", "", first), ...others.map((line) => el("span", "", line)))
    if (!tip.isConnected) document.body.append(tip)
    tip.hidden = false
    const box = target.getBoundingClientRect()
    const { offsetWidth, offsetHeight } = tip
    const above = box.top - offsetHeight - 8
    tip.style.left = `${Math.max(8, Math.min(innerWidth - offsetWidth - 8, box.left + box.width / 2 - offsetWidth / 2))}px`
    tip.style.top = `${above > 8 ? above : box.bottom + 8}px`
  }
  const hide = () => void (tip.hidden = true)
  target.addEventListener("pointerenter", show)
  target.addEventListener("pointerleave", hide)
  target.addEventListener("focus", show)
  target.addEventListener("blur", hide)
}
addEventListener("scroll", () => (tip.hidden = true), { passive: true, capture: true })
