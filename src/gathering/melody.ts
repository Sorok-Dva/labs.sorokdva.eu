import { ACTS, LIGHTS } from "../shared/gathering.ts"
import { getAudio } from "../shared/sound.ts"
import { secondOf } from "./dance.ts"

/** One note for each light, in midi numbers: fourteen bars of a slow waltz. */
export const MELODY = [
  [69, 74, 78], [76, 73, 69], [71, 74, 78], [78, 76, 73], [74, 71, 79], [78, 76, 74], [76, 79, 83],
  [81, 79, 76], [78, 81, 86], [85, 81, 78], [83, 78, 83], [79, 83, 86], [88, 85, 81], [83, 85, 86],
].flat()

const CHORDS = [
  [38, 57, 62, 66], [37, 57, 61, 64], [35, 54, 59, 62], [33, 54, 57, 61], [43, 55, 59, 62], [42, 54, 57, 62], [40, 55, 59, 64],
  [33, 55, 61, 64], [38, 57, 62, 66], [42, 54, 57, 61], [35, 54, 59, 62], [43, 55, 59, 62], [45, 57, 61, 64], [38, 57, 62, 66],
]
const HOME = CHORDS[0]
const WAITING = [45, 55, 62, 64]

const frequencyOf = (note: number): number => 440 * 2 ** ((note - 69) / 12)

/** The chord that belongs to a moment. */
function chordAt(at: number): readonly number[] {
  if (at >= ACTS.together && at < ACTS.answer) return WAITING
  if (at >= ACTS.question && at < ACTS.farewell) return CHORDS[4]
  const bar = Math.floor((at - ACTS.round) / 3000)
  return CHORDS[bar] ?? HOME
}

/** Whatever a visitor does, their light rings in tune with what is being played. */
export function noteOf(light: number, at: number): number {
  const chord = chordAt(at)
  return chord[1 + (light % 3)] + 12 * (1 + (Math.floor(light / 3) % 2))
}

/** Small bells in a large room, only for whoever has turned the sound on. */
export class Bells {
  isHushed = false
  private room: { input: GainNode; output: GainNode } | null = null

  private open(): { context: AudioContext; input: GainNode } | null {
    const audio = getAudio()
    if (!audio) return null
    const { context, output } = audio
    if (!this.room) {
      const [input, out, wet] = [context.createGain(), context.createGain(), context.createGain()]
      const length = Math.floor(context.sampleRate * 3)
      const echo = context.createBuffer(2, length, context.sampleRate)
      for (let channel = 0; channel < 2; channel++) {
        const samples = echo.getChannelData(channel)
        for (let i = 0; i < length; i++) samples[i] = (Math.random() * 2 - 1) * Math.exp((-5 * i) / length) * Math.min(1, i / 400)
      }
      const reverb = context.createConvolver()
      reverb.buffer = echo
      wet.gain.value = 0.5
      input.connect(out)
      input.connect(reverb).connect(wet).connect(out)
      out.connect(output)
      this.room = { input, output: out }
    }
    return { context, input: this.room.input }
  }

  private partial(frequency: number, gain: number, attack: number, duration: number, delay: number): void {
    if (this.isHushed) return
    const audio = this.open()
    if (!audio) return
    const { context, input } = audio
    const start = context.currentTime + delay
    const oscillator = context.createOscillator()
    oscillator.frequency.value = frequency
    const envelope = context.createGain()
    envelope.gain.setValueAtTime(0, start)
    envelope.gain.linearRampToValueAtTime(gain, start + attack)
    envelope.gain.exponentialRampToValueAtTime(0.0001, start + duration)
    oscillator.connect(envelope).connect(input)
    oscillator.start(start)
    oscillator.stop(start + duration + 0.05)
  }

  strike(note: number, gain: number, delay = 0): void {
    const frequency = frequencyOf(note)
    this.partial(frequency, gain, 0.008, 2.6, delay)
    this.partial(frequency * 2.003, gain * 0.28, 0.005, 1.3, delay)
    this.partial(frequency * 5.41, gain * 0.07, 0.003, 0.4, delay)
  }

  hold(chord: readonly number[], gain: number, duration: number): void {
    chord.forEach((note, i) => {
      for (const detune of [-0.6, 0.6]) this.partial(frequencyOf(note) + detune, (gain * (i ? 0.7 : 1)) / 2, duration * 0.35, duration * 1.5, 0)
    })
  }

  /** Plays whatever falls between two moments. */
  play(from: number, to: number): void {
    const falls = (moment: number) => moment > from && moment <= to
    for (let i = 0; i < LIGHTS; i++) if (falls(secondOf(i))) this.strike(MELODY[i], 0.075)
    for (let i = 0; i < 7; i++) if (falls(ACTS.arrival + 400 + i * 800)) this.strike([62, 69, 74, 78, 81, 86, 90][i], 0.03)
    CHORDS.forEach((chord, bar) => falls(ACTS.round + bar * 3000) && this.hold(chord, 0.03, 3))
    for (let i = 0; i < 4; i++) if (falls(ACTS.together + i * 2000)) this.hold(WAITING, 0.022 + i * 0.008, 2)
    if (falls(ACTS.answer + 300)) for (let i = 0; i < 14; i++) this.strike([38, 45, 50, 54, 57, 62, 66, 69, 74, 78, 81, 86, 90, 93][i], 0.045, i * 0.19)
    if (falls(ACTS.answer + 2900)) this.hold(HOME, 0.05, 4)
    // A question goes up, and does not come back down before the end.
    ;[74, 78, 81, 88].forEach((note, i) => falls(ACTS.question + 500 + i * 420) && this.strike(note, 0.055))
    if (falls(ACTS.question + 500)) this.hold(CHORDS[4], 0.035, 6)
    ;[86, 81, 78, 74, 62].forEach((note, i) => falls(ACTS.farewell + 600 + i * 620) && this.strike(note, 0.05 - i * 0.004))
    if (falls(ACTS.farewell + 600)) this.hold(HOME, 0.035, 5)
  }

  ring(light: number, at: number, gain: number): void {
    this.strike(noteOf(light, at), gain)
  }

  /** Everybody at once. */
  chorus(at: number): void {
    const chord = chordAt(at)
    for (let octave = 0; octave < 3; octave++) chord.forEach((note, i) => this.strike(note + 12 * octave, 0.035, (octave * 4 + i) * 0.045))
  }

  stop(): void {
    if (!this.room) return
    const { gain, context } = this.room.output
    gain.setTargetAtTime(0, context.currentTime, 0.25)
    const { output } = this.room
    this.room = null
    setTimeout(() => output.disconnect(), 1500)
  }
}
