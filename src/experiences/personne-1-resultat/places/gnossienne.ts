import { getAudio, playTone } from "../../../shared/sound.ts"

/**
 * Erik Satie, first Gnossienne (1890), as engraved for Mutopia by Knute Snortum after the Salabert edition.
 * It is made of four short themes that come back without ever changing.
 */

export interface Note {
  /** In seconds. */
  at: number
  length: number
  /** How many half tones above the lowest key. */
  key: number
  /** From 0 to 1. */
  force: number
}

interface Theme {
  /** One bar after the other: the bass, then the chord that answers twice. */
  left: string
  /** Beat, how many beats, note. A note that starts with a tilde only brushes past, just before its beat. */
  right: string
  force: number
}

const REST = "F2 Ab3+C4+F4"
const SIGH = "F2 Ab3+C4"
const FADE = (bar: number): string => `${bar} 2 F4, ${bar + 2} 2 F4, ${bar + 4} 2 F4, ${bar + 6} .5 F4`
const THEMES: Record<1 | 2 | 3 | 4, Theme> = {
  1: {
    left: [REST, REST, REST, REST, REST, REST, "C3 Eb3+G3+C4", SIGH, SIGH].join(", "),
    right: `1 .5 C5, 1.5 .5 Eb5, 2 1 D5, 3 1 C5, 4 ~ C5, 4 2 B4, 6 ~ C5, 6 1.75 B4, 9 .5 C5, 9.5 .5 Eb5, 10 1 D5, 11 1 C5, 12 ~ E5, 12 2 F5, 14 ~ E5, 14 1.75 F5,
      17 .5 C5, 17.5 .5 Eb5, 18 1 D5, 19 1 C5, 20 ~ C5, 20 2 B4, 22 ~ Ab4, 22 2 G4, 24 ~ F4, 24 1 G4, 25 ~ F4, 25 2.5 G4, 28 ~ Ab4, 28 1 G4, 29 ~ G4, ${FADE(29)}`,
    force: 0.5,
  },
  2: {
    left: ["Bb1 F3+Bb3+Db4", "Bb1 F3+Bb3+Db4", SIGH, SIGH].join(", "),
    right: `0 ~ Ab4, 0 2 Bb4, 2 ~ Ab4, 2 2 G4, 4 ~ Ab4, 4 2 Bb4, 6 ~ Ab4, 6 2 G4, 8 ~ Ab4, 8 1 G4, 9 ~ G4, ${FADE(9)}`,
    force: 0.72,
  },
  3: {
    left: [REST, REST, REST, REST, SIGH, SIGH].join(", "),
    right: `.5 .5 C5, 1 .5 D5, 1.5 .5 E5, 2 .5 F5, 2.5 .5 G5, 3 .5 B5, 3.5 .5 G5, 4 1 F5, 5 ~ G5, 5 3 F5, 8 ~ G5, 8 2 F5, 10 ~ F5, 10 2 E5, 12 ~ Db5, 12 2 C5, 14 ~ C5, 14 2 B4, 16 ~ Ab4, 16 1 G4, 17 ~ G4, ${FADE(17)}`,
    force: 0.6,
  },
  4: {
    left: [REST, REST, REST, REST].join(", "),
    right: "1 .5 C5, 1.5 .5 Eb5, 2 1 D5, 3 1 C5, 4 ~ C5, 4 3.5 B4, 9 .5 C5, 9.5 .5 Eb5, 10 1 D5, 11 1 C5, 12 ~ E5, 12 3.5 F5",
    force: 0.42,
  },
}
/** The themes in the order they are played, with what Satie wrote above some of them. */
const FORM: [theme: 1 | 2 | 3 | 4, words?: string][] = [
  [1, "Lent"], [1], [2, "Très luisant"], [2], [3, "Questionnez"], [3], [2], [2], [4, "Du bout de la pensée"], [4], [2], [2], [3, "Postulez en vous-même"], [3, "Pas à pas"], [2], [2, "Sur la langue"],
]

/** Seconds for a beat. */
const BEAT = 60 / 96
/** How long a note that brushes past lasts, in beats. */
const GRACE = 0.115
const HALF_TONES: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }

/** Reads the name of a note, such as Eb5. */
export function keyOf(name: string): number {
  const octave = Number(name.at(-1))
  return HALF_TONES[name[0]] - Number(name[1] === "b") + octave * 12 - 9
}

export interface Score {
  notes: Note[]
  words: { at: number; text: string }[]
  length: number
}

/** Writes the whole piece down, in the order it is heard. */
export function createScore(): Score {
  const notes: Note[] = []
  const words: Score["words"] = []
  let start = 0
  FORM.forEach(([number, text], pass) => {
    const { left, right, force } = THEMES[number]
    const bars = left.split(", ")
    const beats = bars.length * 4
    // The last bar of each theme takes its time.
    const timeOf = (beat: number): number => start + (beat + Math.max(0, beat - beats + 3) ** 2 * 0.035) * BEAT
    // The second time is a memory of the first one.
    const softer = FORM[pass - 1]?.[0] === number ? 0.82 : 1
    const add = (beat: number, length: number, name: string, weight: number) => {
      const at = Math.max(0, timeOf(beat))
      notes.push({ at, length: timeOf(beat + length) - at, key: keyOf(name), force: force * softer * weight })
    }
    if (text) words.push({ at: start, text })
    for (const [bar, line] of bars.entries()) {
      const [bass, chord] = line.split(" ")
      add(bar * 4, 3.95, bass, 0.72)
      for (const name of chord.split("+")) {
        add(bar * 4 + 1, 1.8, name, 0.5)
        add(bar * 4 + 3, 0.95, name, 0.42)
      }
    }
    for (const [at, length, name] of right.split(",").map((note) => note.trim().split(" "))) {
      if (length === "~") add(Number(at) - GRACE, GRACE, name, 0.7)
      else add(Number(at), Number(length), name, 1)
    }
    start = timeOf(beats)
  })
  notes.sort((a, b) => a.at - b.at)
  return { notes, words, length: start }
}

/** Seconds between two recorded notes, which are three half tones apart. */
const SLOT = 5.5
const RECORDED = 30

/** The strings of a real piano, all in one file. */
export class Strings {
  private readonly file: string
  private sound: AudioBuffer | null = null
  private loading: Promise<void> | null = null

  constructor(file: string) {
    this.file = file
  }

  /** Only fetched for those who come close to the piano. */
  load(): Promise<void> {
    this.loading ??= fetch(this.file)
      .then((answer) => answer.arrayBuffer())
      .then((data) => new OfflineAudioContext(1, 1, 44100).decodeAudioData(data))
      .then((sound) => void (this.sound = sound))
      .catch(() => void (this.loading = null))
    return this.loading
  }

  /** Strikes a string, now or in `delay` seconds. */
  strike(key: number, force: number, length: number, delay = 0): void {
    const audio = getAudio()
    if (!audio) return
    if (!this.sound) {
      void this.load()
      return playTone({ frequency: 27.5 * 2 ** (key / 12), duration: Math.min(3, length + 0.8), gain: force * 0.3, type: "triangle" })
    }
    const { context, output } = audio
    const nearest = Math.min(RECORDED - 1, Math.round(key / 3))
    const at = context.currentTime + delay
    const source = context.createBufferSource()
    source.buffer = this.sound
    source.playbackRate.value = 2 ** ((key - nearest * 3) / 12)
    // A string that is hardly touched is not only quieter: it is darker.
    const felt = context.createBiquadFilter()
    felt.type = "lowpass"
    felt.frequency.value = 700 + force * 7500
    const gain = context.createGain()
    gain.gain.setValueAtTime(force * 1.5, at)
    gain.gain.setTargetAtTime(0, at + length, 0.16)
    source.connect(felt).connect(gain).connect(output)
    source.start(at, nearest * SLOT + 0.045, SLOT - 0.2)
    source.stop(at + length + 1.2)
  }
}
