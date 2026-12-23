const STORAGE_KEY = "labs:sound"

type Listener = (enabled: boolean) => void

let context: AudioContext | null = null
let master: GainNode | null = null
let enabled = false
const listeners = new Set<Listener>()

try {
  enabled = localStorage.getItem(STORAGE_KEY) === "on"
} catch {
  // Sound simply starts off.
}

export function isSoundOn(): boolean {
  return enabled
}

/** Whether the visitor asked for silence, which is not the same as never having asked for sound. */
export function isSilenced(): boolean {
  try {
    return !enabled && localStorage.getItem(STORAGE_KEY) === "off"
  } catch {
    return false
  }
}

/** Whether a sound played now would be heard at once, or was not wanted anyway. Browsers wait for a first gesture. */
export function canBeHeard(): boolean {
  const audio = getAudio()
  return !audio || audio.context.state === "running"
}

export function onSoundChange(listener: Listener): void {
  listeners.add(listener)
}

export function setSound(next: boolean): void {
  enabled = next
  try {
    localStorage.setItem(STORAGE_KEY, next ? "on" : "off")
  } catch {
    // The preference lasts for this page only.
  }
  if (next) getAudio()
  if (context && master) master.gain.setTargetAtTime(next ? 0.8 : 0, context.currentTime, 0.08)
  for (const listener of listeners) listener(next)
}

/** Returns the shared audio graph, or null while the visitor keeps the sound off. */
export function getAudio(): { context: AudioContext; output: GainNode } | null {
  if (!enabled) return null
  if (!context || !master) {
    context = new AudioContext()
    master = context.createGain()
    master.gain.value = 0.8
    master.connect(context.destination)
    // Asked for without a gesture, it stays asleep until the next one.
    const wake = (): void => {
      if (context?.state === "suspended" && enabled) void context.resume()
    }
    for (const kind of ["pointerdown", "pointerup", "keydown"]) addEventListener(kind, wake, { capture: true, passive: true })
  }
  if (context.state === "suspended") void context.resume()
  return { context, output: master }
}

/** Short filtered noise burst: footsteps, wood, paper, breath. */
export function playNoise(options: { frequency: number; duration: number; gain: number; q?: number; delay?: number }): void {
  const audio = getAudio()
  if (!audio) return
  const { context: ctx, output } = audio
  const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * options.duration), ctx.sampleRate)
  const samples = buffer.getChannelData(0)
  for (let i = 0; i < samples.length; i++) samples[i] = (Math.random() * 2 - 1) * (1 - i / samples.length) ** 2
  const source = ctx.createBufferSource()
  source.buffer = buffer
  const filter = ctx.createBiquadFilter()
  filter.type = "bandpass"
  filter.frequency.value = options.frequency
  filter.Q.value = options.q ?? 1.2
  const gain = ctx.createGain()
  gain.gain.value = options.gain
  source.connect(filter).connect(gain).connect(output)
  source.start(ctx.currentTime + (options.delay ?? 0))
}

/** Soft sine or triangle note with a percussive envelope. */
export function playTone(options: { frequency: number; duration: number; gain: number; type?: OscillatorType; delay?: number }): void {
  const audio = getAudio()
  if (!audio) return
  const { context: ctx, output } = audio
  const oscillator = ctx.createOscillator()
  oscillator.type = options.type ?? "sine"
  oscillator.frequency.value = options.frequency
  const gain = ctx.createGain()
  const now = ctx.currentTime + (options.delay ?? 0)
  gain.gain.setValueAtTime(0, now)
  gain.gain.linearRampToValueAtTime(options.gain, now + 0.012)
  gain.gain.exponentialRampToValueAtTime(0.0001, now + options.duration)
  oscillator.connect(gain).connect(output)
  oscillator.start(now)
  oscillator.stop(now + options.duration + 0.05)
}
