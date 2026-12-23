import { getAudio, playNoise, playTone } from "../../../shared/sound.ts"
import { Track } from "../world/track.ts"
import { type Chapter, type Reel, startOf } from "./reel.ts"

/** The lowest note under each chapter, in hertz. */
const ROOTS: Record<Chapter, number> = {
  hush: 55, birth: 55, nuclei: 65.4, glow: 73.4, stars: 49, galaxies: 55, sun: 65.4, moon: 41.2, sea: 49, cells: 55, oxygen: 65.4, ice: 61.7, cambrian: 73.4, land: 55, dinosaurs: 49, mammals: 58.3, hands: 65.4, cities: 73.4, home: 65.4,
}

/** Second of the chapter, then how loud and how bright what is held under the picture is. */
const MOODS: [chapter: Chapter, second: number, level: number, tone: number][] = [
  ["hush", 0, 0, 90], ["birth", 0, 0, 90], ["birth", 2.6, 0.75, 420], ["nuclei", 2, 0.6, 520], ["glow", 2.4, 0.85, 900],
  ["stars", 1.2, 0.12, 160], ["stars", 5, 0.5, 700], ["galaxies", 4, 0.62, 800], ["sun", 5, 0.72, 900], ["moon", 2.2, 0.62, 420], ["moon", 2.7, 1, 900],
  ["sea", 1, 0.36, 380], ["cells", 3, 0.42, 620], ["oxygen", 3.5, 0.6, 1000], ["ice", 3, 0.2, 1500], ["cambrian", 3, 0.62, 900], ["land", 3, 0.55, 800],
  ["dinosaurs", 2.2, 0.55, 600], ["dinosaurs", 4.4, 0.95, 500], ["dinosaurs", 6.8, 0.16, 130], ["mammals", 3, 0.16, 260], ["hands", 4, 0.46, 640], ["cities", 3.6, 0.72, 1200], ["home", 4, 0.55, 800], ["home", 7.6, 0, 200], ["home", 11, 0, 200],
]
const HELD = new Track(["level", "tone"], MOODS.map(([chapter, second, level, tone]) => [startOf(chapter) + second, level, tone]))

const chord = (root: number, steps: readonly number[], gap = 110, gain = 0.07, duration = 2.4) => () => steps.forEach((step, i) => setTimeout(playTone, i * gap, { frequency: root * step, duration, gain: gain * 0.94 ** i }))
/** Heard from very far away. */
const thud = (gain: number) => () => {
  playTone({ frequency: 38, duration: 3.4, gain, type: "triangle" })
  playNoise({ frequency: 90, duration: 3.2, gain: gain * 2, q: 0.5 })
}

/** Something at each threshold. */
const SOUNDS: [chapter: Chapter, second: number, play: () => void][] = [
  ["birth", 0.1, chord(110, [1, 1.5, 2, 3, 4, 6], 90, 0.085, 3.6)],
  ["nuclei", 0.6, chord(523, [1, 1.25, 1.5, 2], 240, 0.03, 1.4)],
  ["glow", 0.4, chord(147, [1, 1.5, 2, 2.5, 3], 70, 0.07, 3.4)],
  ["stars", 3, chord(784, [1, 1.5, 1.33, 2, 1.78, 2.67], 420, 0.028, 2.6)],
  ["galaxies", 0.5, chord(220, [1, 1.5, 2.25, 3], 160, 0.05)],
  ["sun", 3.4, chord(131, [1, 2, 2.5, 3, 4], 90, 0.07, 3)],
  ["moon", 2.4, thud(0.16)],
  ["sea", 0.1, () => playNoise({ frequency: 2400, duration: 4.4, gain: 0.09, q: 0.4 })],
  ["cells", 1.3, chord(440, [1, 1.5], 180, 0.05, 1.2)],
  ["cells", 2.7, chord(494, [1, 1.5, 2], 150, 0.045, 1.2)],
  ["cells", 3.8, chord(587, [1, 1.25, 1.5, 2], 110, 0.04, 1.2)],
  ["oxygen", 1.4, chord(196, [1, 1.25, 1.5, 2, 2.5], 150, 0.055, 3)],
  ["ice", 0.6, chord(988, [1, 1.5, 1.12, 1.68], 330, 0.026, 2.8)],
  ["cambrian", 0.4, chord(147, [1, 1.5, 2, 2.5, 3], 110, 0.06)],
  ["land", 0.4, chord(165, [1, 1.5, 2, 2.67], 130, 0.05)],
  ["land", 2.6, () => playNoise({ frequency: 700, duration: 0.9, gain: 0.14, q: 0.9 })],
  ["dinosaurs", 0.4, chord(98, [1, 1.5, 2, 2.4], 180, 0.07, 3)],
  ["dinosaurs", 2.6, () => playNoise({ frequency: 320, duration: 1.7, gain: 0.12, q: 0.6 })],
  ["dinosaurs", 4.2, thud(0.2)],
  ["mammals", 0.9, chord(698, [1, 1.12], 260, 0.024, 1.4)],
  ["hands", 0.5, () => playNoise({ frequency: 1700, duration: 1.4, gain: 0.07, q: 0.6 })],
  ["hands", 3.1, () => playNoise({ frequency: 520, duration: 1.8, gain: 0.16, q: 0.8 })],
  ["cities", 0.4, chord(294, [1, 1.25, 1.5, 2, 2.5, 3], 320, 0.035, 1.8)],
  // The sound the engine makes at the very start of the journey: it is the same screen.
  ["home", 8.2, () => playNoise({ frequency: 700, duration: 0.5, gain: 0.35, q: 0.7 })],
  ["home", 8.6, chord(131, [1, 1.5, 2, 2.5, 3, 4], 130, 0.075, 4)],
]

/** What is heard during the film, for those who have turned the sound on. */
export class Score {
  private voices: { notes: OscillatorNode[]; filter: BiquadFilterNode; gain: GainNode; context: AudioContext } | null = null
  private root = 0

  private open(): typeof this.voices {
    const audio = getAudio()
    if (!audio || this.voices) return this.voices
    const { context, output } = audio
    const filter = context.createBiquadFilter()
    filter.type = "lowpass"
    filter.Q.value = 0.4
    const gain = context.createGain()
    gain.gain.value = 0
    const notes = [1, 1.5, 2, 3.01, 4.02].map((_, i) => {
      const note = context.createOscillator()
      note.type = i % 2 ? "triangle" : "sawtooth"
      note.detune.value = (i % 2 ? 1 : -1) * (3 + i)
      const share = context.createGain()
      share.gain.value = 0.32 / (1 + i * 0.7)
      note.connect(share).connect(filter)
      note.start()
      return note
    })
    filter.connect(gain).connect(output)
    this.voices = { notes, filter, gain, context }
    this.root = 0
    return this.voices
  }

  /** Plays what lies between two seconds of the film, and holds what is under it. */
  play(reel: Reel, before: number): void {
    for (const [chapter, second, sound] of SOUNDS) {
      const at = startOf(chapter) + second
      if (before < at && reel.at >= at) sound()
    }
    const voices = this.open()
    if (!voices) return
    const { notes, filter, gain, context: { currentTime } } = voices
    const { level, tone } = HELD.read(reel.at)
    gain.gain.setTargetAtTime(level * 0.17, currentTime, 0.25)
    filter.frequency.setTargetAtTime(tone, currentTime, 0.4)
    const root = ROOTS[reel.chapter]
    if (root === this.root) return
    this.root = root
    notes.forEach((note, i) => note.frequency.setTargetAtTime(root * [1, 1.5, 2, 3.01, 4.02][i], currentTime, 0.5))
  }

  /** Silence, for as long as nothing is played. */
  hush(): void {
    if (this.voices) this.voices.gain.gain.setTargetAtTime(0, this.voices.context.currentTime, 0.12)
  }

  close(): void {
    if (!this.voices) return
    this.hush()
    const { notes, gain, context } = this.voices
    for (const note of notes) note.stop(context.currentTime + 1)
    notes[0].addEventListener("ended", () => gain.disconnect())
    this.voices = null
  }
}
