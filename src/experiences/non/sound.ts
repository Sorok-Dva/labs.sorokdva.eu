import { getAudio, playNoise, playTone } from "../../shared/sound.ts"

type Fill = (samples: Float32Array, rate: number) => void

function bufferOf(context: AudioContext, seconds: number, fill: Fill): AudioBuffer {
  const buffer = context.createBuffer(1, Math.ceil(context.sampleRate * seconds), context.sampleRate)
  fill(buffer.getChannelData(0), context.sampleRate)
  return buffer
}

/** A sound that lasts, louder or softer as things happen. It only exists while the visitor wants sound. */
class Loop {
  level = 0
  private source: AudioBufferSourceNode | null = null
  private gain: GainNode | null = null
  private readonly seconds: number
  private readonly fill: Fill

  constructor(seconds: number, fill: Fill) {
    this.seconds = seconds
    this.fill = fill
  }

  update(): void {
    if (!this.source && this.level < 0.002) return
    const audio = getAudio()
    if (!audio) return
    if (!this.source || !this.gain) {
      this.source = audio.context.createBufferSource()
      this.source.buffer = bufferOf(audio.context, this.seconds, this.fill)
      this.source.loop = true
      this.gain = audio.context.createGain()
      this.gain.gain.value = 0
      this.source.connect(this.gain).connect(audio.output)
      this.source.start(0, Math.random() * this.seconds)
    }
    this.gain.gain.setTargetAtTime(this.level, audio.context.currentTime, 0.25)
  }
}

/** Fades the end of a loop into its beginning. */
function seal(samples: Float32Array, rate: number, seconds: number): void {
  const length = Math.floor(rate * seconds)
  for (let i = 0; i < length; i++) {
    const share = i / length
    const end = samples.length - length + i
    samples[end] = samples[end] * Math.sqrt(1 - share) + samples[i] * Math.sqrt(share)
  }
}

/** Breath in, breath out, never quite the same: a purr heard with a hand on the back. */
const purring = new Loop(12, (samples, rate) => {
  let [low, body, phase] = [0, 0, 0]
  let [start, length, depth] = [0, 1.25, 1]
  for (let i = 0; i < samples.length; i++) {
    const time = i / rate
    if (time - start > length) {
      start = time
      length = 1.12 + Math.random() * 0.36
      depth = 0.8 + Math.random() * 0.25
    }
    const breath = (time - start) / length
    const isIn = breath < 0.46
    const share = isIn ? breath / 0.46 : (breath - 0.46) / 0.54
    phase += (isIn ? 27.5 : 23.5) / rate
    const beat = Math.exp(-(phase % 1) * (isIn ? 5.5 : 4))
    low += (Math.random() * 2 - 1 - low) * 0.075
    body += (low * beat - body) * 0.22
    samples[i] = body * Math.sin(Math.min(1, share * 1.04) * Math.PI) ** 0.55 * depth * (isIn ? 1 : 0.68) * 3.4
  }
  seal(samples, rate, 0.4)
})

/** Air over snow. */
const wind = new Loop(14, (samples, rate) => {
  let [slow, low] = [0, 0]
  for (let i = 0; i < samples.length; i++) {
    const time = i / rate
    const gust = 0.55 + 0.3 * Math.sin((time / 14) * Math.PI * 4) + 0.15 * Math.sin((time / 14) * Math.PI * 10 + 1)
    slow += (Math.random() * 2 - 1 - slow) * (0.012 + gust * 0.03)
    low += (slow - low) * 0.12
    samples[i] = low * gust * 2.6
  }
  seal(samples, rate, 1.2)
})

/** Many people who clear their throats and go through their papers. */
const crowd = new Loop(9, (samples, rate) => {
  const voices = Array.from({ length: 26 }, () => ({ pitch: 95 + Math.random() * 170, phase: Math.random(), pace: 2.4 + Math.random() * 3, start: Math.random() * 9 }))
  let breath = 0
  for (let i = 0; i < samples.length; i++) {
    const time = i / rate
    let sum = 0
    for (const voice of voices) {
      const word = Math.max(0, Math.sin((time + voice.start) * voice.pace) * Math.sin((time + voice.start) * 0.9))
      voice.phase += (voice.pitch * (1 + 0.05 * Math.sin(time * voice.pace * 2))) / rate
      const saw = (voice.phase % 1) * 2 - 1
      sum += saw * saw * saw * word
    }
    breath += (sum - breath) * 0.09
    samples[i] = breath * 0.16
  }
  seal(samples, rate, 0.8)
})

const water = new Loop(8, (samples, rate) => {
  let [low, last] = [0, 0]
  for (let i = 0; i < samples.length; i++) {
    const time = i / rate
    low += (Math.random() * 2 - 1 - low) * (0.05 + 0.03 * Math.sin(time * 5) * Math.sin(time * 1.7))
    samples[i] = (low - last) * 5
    last += (low - last) * 0.02
  }
  seal(samples, rate, 0.6)
})

export const loops = { purring, wind, crowd, water }

export function updateLoops(): void {
  for (const loop of Object.values(loops)) loop.update()
}

export function hushLoops(): void {
  for (const loop of Object.values(loops)) loop.level = 0
}

/** A note that slides, for voices and small machines. */
function slide(points: [seconds: number, frequency: number][], options: { gain: number; type?: OscillatorType; wobble?: number; lowpass?: number }): void {
  const audio = getAudio()
  if (!audio) return
  const { context, output } = audio
  const now = context.currentTime
  const end = points[points.length - 1][0]
  const oscillator = context.createOscillator()
  oscillator.type = options.type ?? "triangle"
  oscillator.frequency.setValueAtTime(points[0][1], now)
  for (const [seconds, frequency] of points.slice(1)) oscillator.frequency.linearRampToValueAtTime(frequency, now + seconds)
  const gain = context.createGain()
  gain.gain.setValueAtTime(0, now)
  gain.gain.linearRampToValueAtTime(options.gain, now + Math.min(0.04, end * 0.2))
  gain.gain.setValueAtTime(options.gain, now + end * 0.6)
  gain.gain.linearRampToValueAtTime(0, now + end)
  const filter = context.createBiquadFilter()
  filter.type = "lowpass"
  filter.frequency.value = options.lowpass ?? 2600
  if (options.wobble) {
    const tremor = context.createOscillator()
    const depth = context.createGain()
    tremor.frequency.value = options.wobble
    depth.gain.value = options.gain * 0.75
    tremor.connect(depth).connect(gain.gain)
    tremor.start(now)
    tremor.stop(now + end)
  }
  oscillator.connect(filter).connect(gain).connect(output)
  oscillator.start(now)
  oscillator.stop(now + end + 0.05)
}

export const play = {
  /** Sound has just been allowed. */
  hello(): void {
    ;[262, 330, 392].forEach((frequency, i) => setTimeout(() => playTone({ frequency, duration: 1.6, gain: 0.07 }), i * 130))
  },
  yes: () => playTone({ frequency: 392, duration: 0.5, gain: 0.05 }),
  no: () => playTone({ frequency: 294, duration: 0.5, gain: 0.05 }),
  lamp: () => playNoise({ frequency: 2400, duration: 0.05, gain: 0.35, q: 2 }),
  step: () => playNoise({ frequency: 140, duration: 0.14, gain: 0.5 }),
  stamp(): void {
    playNoise({ frequency: 120, duration: 0.16, gain: 1 })
    playNoise({ frequency: 900, duration: 0.05, gain: 0.4 })
    playTone({ frequency: 82, duration: 0.2, gain: 0.3 })
  },
  paper: () => playNoise({ frequency: 3600, duration: 0.22, gain: 0.22, q: 0.6 }),
  bell(): void {
    playTone({ frequency: 1568, duration: 1.5, gain: 0.08 })
    playTone({ frequency: 2349, duration: 1.1, gain: 0.04 })
  },
  shutter(): void {
    for (let i = 0; i < 16; i++) setTimeout(() => playNoise({ frequency: 700 + (i % 2) * 240, duration: 0.05, gain: 0.26, q: 3 }), i * 62)
  },
  /** Hundreds of soles, from the first row to the last. */
  shuffle(): void {
    for (let i = 0; i < 18; i++) setTimeout(() => playNoise({ frequency: 260 + Math.random() * 120, duration: 0.05, gain: 0.3 / (1 + i * 0.24) }), i * 46)
  },
  scamper: () => playNoise({ frequency: 1500, duration: 0.03, gain: 0.14, q: 4 }),
  slam(): void {
    playNoise({ frequency: 60, duration: 0.7, gain: 1.6, q: 0.7 })
    playNoise({ frequency: 260, duration: 0.3, gain: 0.7 })
    playTone({ frequency: 46, duration: 0.9, gain: 0.5 })
  },
  pop: () => playTone({ frequency: 660, duration: 0.09, gain: 0.09, type: "triangle" }),
  whine: () => slide([[0, 430], [0.25, 520], [0.8, 300]], { gain: 0.06, type: "sawtooth", lowpass: 900 }),
  sob: () => slide([[0, 520], [0.12, 610], [0.3, 430], [0.42, 520], [0.75, 330]], { gain: 0.05, type: "sawtooth", lowpass: 800 }),
  deflate: () => slide([[0, 260], [0.5, 210], [1.5, 90]], { gain: 0.11, type: "sawtooth", wobble: 31, lowpass: 1100 }),
  bowl(): void {
    playTone({ frequency: 1180, duration: 0.5, gain: 0.06, type: "triangle" })
    setTimeout(() => playTone({ frequency: 1140, duration: 0.3, gain: 0.03, type: "triangle" }), 90)
  },
  star: () => playTone({ frequency: [523, 587, 659, 784, 880][Math.floor(Math.random() * 5)], duration: 1.8, gain: 0.035 }),
  /** One more window in the valley: the same chord, always a little fuller. */
  joy: (index: number) => playTone({ frequency: 196 * [1, 1.25, 1.5, 1.875, 2, 2.25, 2.5, 3, 3.75][index % 9], duration: 3.2, gain: 0.06 }),
  stone: (force: number) => playNoise({ frequency: 90, duration: 0.18, gain: 0.25 + force * 0.5 }),
  /** A small question, with the mouth closed. */
  trill: () => slide([[0, 340], [0.12, 420], [0.34, 610]], { gain: 0.07, type: "triangle", wobble: 26, lowpass: 1500 }),
  land: () => playNoise({ frequency: 180, duration: 0.09, gain: 0.45 }),
  sniff(): void {
    for (let i = 0; i < 4; i++) setTimeout(() => playNoise({ frequency: 3100, duration: 0.06, gain: 0.07, q: 1.6 }), i * 150)
  },
  huff: () => playNoise({ frequency: 1300, duration: 0.28, gain: 0.13, q: 0.8 }),
}
