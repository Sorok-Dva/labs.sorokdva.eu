import { getAudio } from "../../shared/sound.ts"

/** A few breaths of a cat that is very close: low noise, chopped about 25 times a second, a little stronger when it breathes in. */
export function purr(breaths = 3): void {
  const audio = getAudio()
  if (!audio) return
  const { context, output } = audio
  const breath = 1.3
  const duration = breaths * breath
  const buffer = context.createBuffer(1, Math.ceil(context.sampleRate * duration), context.sampleRate)
  const samples = buffer.getChannelData(0)
  let low = 0
  for (let i = 0; i < samples.length; i++) {
    const time = i / context.sampleRate
    const isIn = (time / breath) % 1 < 0.48
    const phase = (time * (isIn ? 27 : 23)) % 1
    low += (Math.random() * 2 - 1 - low) * 0.09
    const swell = Math.abs(Math.sin((time / breath) * Math.PI * 2)) ** 0.6
    const edge = Math.min(1, time * 3, (duration - time) * 2)
    samples[i] = low * Math.exp(-phase * 5) * swell * edge * (isIn ? 1 : 0.7)
  }
  const source = context.createBufferSource()
  source.buffer = buffer
  const gain = context.createGain()
  gain.gain.value = 1.6
  source.connect(gain).connect(output)
  source.start()
}
