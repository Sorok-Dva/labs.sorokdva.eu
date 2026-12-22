import { getAudio, onSoundChange, playNoise, playTone } from "../../shared/sound.ts"

/** Wind that follows the gestures, and night birds that only call when the forest is calm. */
export class Ambience {
  private wind: { gain: GainNode; filter: BiquadFilterNode } | null = null
  private nextCall = 6

  constructor() {
    onSoundChange((enabled) => enabled && this.start())
    addEventListener("pointerdown", () => this.start(), { once: true })
  }

  private start(): void {
    const audio = getAudio()
    if (!audio || this.wind) return
    const { context, output } = audio
    const buffer = context.createBuffer(1, context.sampleRate * 4, context.sampleRate)
    const samples = buffer.getChannelData(0)
    let last = 0
    for (let i = 0; i < samples.length; i++) {
      last = last * 0.97 + (Math.random() * 2 - 1) * 0.03
      samples[i] = last * 9
    }
    const source = context.createBufferSource()
    source.buffer = buffer
    source.loop = true
    const filter = context.createBiquadFilter()
    filter.type = "bandpass"
    filter.frequency.value = 340
    filter.Q.value = 0.6
    const gain = context.createGain()
    gain.gain.value = 0.05
    source.connect(filter).connect(gain).connect(output)
    source.start()
    this.wind = { gain, filter }
  }

  update(dt: number, calm: number, agitation: number, isWalking: boolean): void {
    const audio = getAudio()
    if (!audio) return
    if (this.wind) {
      const now = audio.context.currentTime
      this.wind.gain.gain.setTargetAtTime(0.05 + Math.min(1, agitation) * 0.4, now, 0.25)
      this.wind.filter.frequency.setTargetAtTime(300 + Math.min(1, agitation) * 700, now, 0.3)
    }
    this.nextCall -= dt
    if (this.nextCall > 0) return
    if (isWalking) {
      // Heavy steps of the trees.
      playNoise({ frequency: 65 + Math.random() * 40, duration: 0.34, gain: 0.9, q: 0.9 })
      this.nextCall = 0.35 + Math.random() * 0.5
    } else if (calm > 0.4) {
      const pitch = 390 + Math.random() * 60
      playTone({ frequency: pitch, duration: 0.5, gain: 0.05 })
      setTimeout(() => playTone({ frequency: pitch * 0.84, duration: 0.9, gain: 0.05 }), 620)
      this.nextCall = 7 + Math.random() * 9
    } else this.nextCall = 1
  }
}
