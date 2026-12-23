import { isSoundOn, onSoundChange, setSound } from "../../shared/sound.ts"

/** Everything the page asks for. Each of them really does something, and really stops doing it. */
export const PERMITS = ["light", "colour", "sound", "movement", "closeness", "you"] as const
export type Permit = (typeof PERMITS)[number]

type Listener = (permit: Permit, isGranted: boolean) => void

export class Permits {
  /** Not asked yet, until it is in there. */
  private readonly answers = new Map<Permit, boolean>()
  private readonly listeners = new Set<Listener>()

  constructor() {
    // The button of the bar says the same thing: they never contradict each other.
    onSoundChange((isOn) => {
      if (this.answers.has("sound") && this.answers.get("sound") !== isOn) this.set("sound", isOn)
    })
  }

  isAsked(permit: Permit): boolean {
    return this.answers.has(permit)
  }

  has(permit: Permit): boolean {
    return permit === "sound" ? isSoundOn() : (this.answers.get(permit) ?? false)
  }

  set(permit: Permit, isGranted: boolean): void {
    this.answers.set(permit, isGranted)
    if (permit === "sound" && isSoundOn() !== isGranted) setSound(isGranted)
    for (const listener of this.listeners) listener(permit, isGranted)
  }

  onChange(listener: Listener): void {
    this.listeners.add(listener)
  }

  forget(): void {
    this.answers.clear()
  }
}
