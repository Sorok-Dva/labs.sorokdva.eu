import * as THREE from "three"
import { t } from "../../shared/i18n.ts"
import { clamp } from "../../shared/math.ts"
import type { Dust } from "./dust.ts"
import type { World } from "./kit.ts"
import type { Name } from "./places.ts"

const canSearch = "onbeforematch" in document.documentElement
/** The browser searches at every letter: a thing is only found once the word stops changing. */
export const PATIENCE = 650

export interface Label {
  name: Name
  isLit: boolean
  node: HTMLElement
}

/** How close to a word that has no clear outline one has to point, in pixels. */
const CLOSE = 70

/** The words of the things of a place, shown when one points at them, and those that only a search can find. */
export class Labels {
  list: Label[] = []
  /** The thing being pointed at: the only one to say its name. */
  pointed: string | null = null
  private readonly box: HTMLElement
  private readonly choose: (label: Label) => void
  private readonly find: (name: Name, word: string) => void
  private readonly spot = new THREE.Vector3()
  /** What the search of the browser is on. */
  private glimpse: { node: HTMLElement; timer: number } | null = null

  constructor(box: HTMLElement, choose: (label: Label) => void, find: (name: Name, word: string) => void) {
    this.box = box
    this.choose = choose
    this.find = find
  }

  /** `felt` holds what is still hidden but can be felt. */
  write(names: readonly Name[], lit: ReadonlySet<string>, felt: ReadonlySet<string>, fledKey: string | null): void {
    const focused = this.list.find(({ node }) => node.contains(document.activeElement))?.name.key
    this.box.replaceChildren()
    this.list = []
    this.pointed = null
    for (const name of names) {
      const isLit = lit.has(name.key)
      if (!isLit && !felt.has(name.key)) continue
      const node = document.createElement("div")
      node.className = "word"
      node.classList.toggle("is-fled", name.key === fledKey)
      const button = isLit ? this.createWord(name) : this.createHint()
      const label = { name, isLit, node }
      if (!isLit) node.classList.add("is-hint")
      button.addEventListener("click", () => this.choose(label))
      node.append(button)
      this.box.append(node)
      this.list.push(label)
      if (focused === name.key) button.focus()
    }
    if (canSearch) this.hide(names.filter(({ key }) => !lit.has(key)))
  }

  /** Shows one name, and only that one. */
  point(key: string | null): void {
    if (key === this.pointed) return
    this.pointed = key
    for (const { name, node } of this.list) node.classList.toggle("is-pointed", name.key === key)
  }

  /** The closest of the things too vague to have an outline. */
  vagueAt(x: number, y: number): Name | null {
    for (const { name, node, isLit } of this.list) {
      if (!isLit || !name.isVague || node.classList.contains("is-behind")) continue
      const { left, top, width, height } = node.getBoundingClientRect()
      if (Math.hypot(left + width / 2 - x, top + height / 2 - y) < CLOSE) return name
    }
    return null
  }

  private createWord({ guess, isMemory, door }: Name): HTMLButtonElement {
    const button = document.createElement("button")
    button.type = "button"
    button.textContent = guess
    button.classList.toggle("is-memory", isMemory)
    if (door) {
      button.classList.add("is-door")
      button.dataset.enter = t("Entrer", "Go in")
      button.ariaLabel = t(`${guess}, entrer`, `${guess}, go in`)
    }
    return button
  }

  /** Something can be felt there. Only the keyboard and screen readers need it: a pointer goes through. */
  private createHint(): HTMLButtonElement {
    const button = document.createElement("button")
    button.type = "button"
    button.ariaLabel = t("Quelque chose, peut-être", "Something, maybe")
    return button
  }

  /** Lets the browser’s own search reach what is still dark. It runs at every letter: only the word it stays on counts. */
  private hide(names: readonly Name[]): void {
    const words = names.flatMap((name) => name.words.map((word) => ({ name, word }))).sort((a, b) => a.word.length - b.word.length)
    for (const { name, word } of words) {
      const node = document.createElement("div")
      node.className = "word is-stray"
      node.textContent = word
      node.setAttribute("hidden", "until-found")
      node.addEventListener("beforematch", () => {
        if (this.glimpse) {
          clearTimeout(this.glimpse.timer)
          this.glimpse.node.setAttribute("hidden", "until-found")
        }
        this.glimpse = {
          node,
          timer: window.setTimeout(() => {
            this.glimpse = null
            this.find(name, word)
          }, PATIENCE),
        }
      })
      this.box.append(node)
    }
  }

  /** Keeps every word next to its thing. */
  place(world: World, camera: THREE.PerspectiveCamera, { width, height }: { width: number; height: number }, dust: Dust): void {
    camera.updateMatrixWorld()
    for (const { name, node, isLit } of this.list) {
      if (!isLit) {
        const spot = dust.where(name.key)
        node.classList.toggle("is-behind", !spot || spot.isOut)
        if (spot) node.style.transform = `translate(${spot.x.toFixed(1)}px, ${spot.y.toFixed(1)}px) translate(-50%, -50%)`
        continue
      }
      const thing = world.things.get(name.key)!
      thing.group.updateWorldMatrix(true, false)
      this.spot.copy(thing.anchor).applyMatrix4(thing.group.matrixWorld).project(camera)
      const x = ((this.spot.x + 1) / 2) * width
      const y = ((1 - this.spot.y) / 2) * height
      const half = node.offsetWidth / 2
      const isOut = this.spot.z > 1 || x < -half || x > width + half || y < 0 || y > height
      node.classList.toggle("is-behind", isOut)
      if (isOut) continue
      const [left, top] = [clamp(x, half + 12, width - half - 12), clamp(y, 90, height - (width < 640 ? 170 : 190))]
      node.style.transform = `translate(${left.toFixed(1)}px, ${top.toFixed(1)}px) translate(-50%, -50%)`
    }
  }
}
