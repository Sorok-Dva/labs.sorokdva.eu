import { createInvitation } from "../../shared/invitation.ts"

/** Something of the scene that can be touched, reached with the keyboard and read aloud. It follows what it is made of. */
export class Doorstep {
  private readonly link: HTMLAnchorElement

  /** `name` is for whoever cannot see it, `words` for whoever comes close. */
  constructor(name: string, words: string) {
    this.link = createInvitation("doorstep", name)
    const line = document.createElement("span")
    line.textContent = words
    this.link.append(line)
  }

  /** In pixels, or null when there is nothing to touch. */
  follow(spot: { x: number; y: number } | null): void {
    if (!spot) return this.link.remove()
    if (!this.link.isConnected) document.body.append(this.link)
    this.link.style.transform = `translate(${spot.x}px, ${spot.y}px)`
    this.link.classList.toggle("is-right", spot.x > innerWidth / 2)
  }
}
