import { getAudio, isSoundOn, onSoundChange } from "../../shared/sound.ts"

/** Seconds it takes to come in, and to go away. */
const FADE = 2.6
const LOUDNESS = 0.55

/** The music of the place one is in. Nothing is fetched while the sound is off. */
export class Ambience {
  private wanted: string | null = null
  private playing: { file: string; element: HTMLAudioElement; gain: GainNode } | null = null

  constructor() {
    onSoundChange(() => this.start())
  }

  follow(file: string | null): void {
    if (file === this.wanted) return
    this.wanted = file
    this.start()
  }

  private start(): void {
    const { playing, wanted } = this
    if (playing && (playing.file !== wanted || !isSoundOn())) {
      this.playing = null
      playing.gain.gain.setTargetAtTime(0, playing.gain.context.currentTime, FADE / 4)
      setTimeout(() => playing.element.pause(), FADE * 1000)
    }
    const audio = getAudio()
    if (!wanted || !audio || this.playing) return
    const element = Object.assign(new Audio(wanted), { loop: true })
    const gain = audio.context.createGain()
    gain.gain.value = 0
    audio.context.createMediaElementSource(element).connect(gain).connect(audio.output)
    gain.gain.setTargetAtTime(LOUDNESS, audio.context.currentTime + 0.3, FADE / 2)
    this.playing = { file: wanted, element, gain }
    // A browser may refuse until the page has been touched: the next touch tries again.
    element.play().catch(() => {
      if (this.playing?.element === element) this.playing = null
      addEventListener("pointerdown", () => this.start(), { once: true })
    })
  }
}
