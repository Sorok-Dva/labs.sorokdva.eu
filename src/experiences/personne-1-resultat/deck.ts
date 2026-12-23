import { t } from "../../shared/i18n.ts"
import { getAudio, isSoundOn, onSoundChange } from "../../shared/sound.ts"
import type { Karaoke } from "./karaoke.ts"

/** Something to listen to. Without a file of its own, it is played by YouTube, in a small window. */
export interface Song {
  /** The end of its address on YouTube. */
  video: string
  title: string
  file?: string
  /** The address of its words, and their colour. */
  words?: string
  color?: string
  /** Something to know before listening to it. */
  note?: string
}

const HOST = "https://www.youtube-nocookie.com"
const [ENDED, PLAYING] = [0, 1]

/** Plays one song at a time, and tells where it is. Nothing is fetched before that. */
export class Deck {
  song: Song | null = null
  isPlaying = false
  /** How much the low end stands out right now, from 0 to 1. Only known for a file. */
  bass = 0
  /** Called once a song is over, or cannot be played. */
  onEnd: () => void = () => {}
  private readonly box: HTMLElement
  private readonly karaoke: Karaoke
  private sound: HTMLAudioElement | null = null
  private ear: AnalyserNode | null = null
  private readonly heardNow = new Uint8Array(4)
  private usual = 0
  private frame: HTMLIFrameElement | null = null
  private heard = 0
  private heardAt = 0
  private isReady = false
  private isWanted = false
  private greeting = 0

  constructor(box: HTMLElement, karaoke: Karaoke) {
    this.box = box
    this.karaoke = karaoke
    addEventListener("message", (event) => this.hear(event))
    onSoundChange((isOn) => this.tell(isOn ? "unMute" : "mute"))
  }

  /** Seconds since the start of the song. The player only says so from time to time. */
  get time(): number {
    if (this.sound) return this.sound.currentTime
    return this.isPlaying ? this.heard + Math.min(1.5, (performance.now() - this.heardAt) / 1000) : this.heard
  }

  /** Gets a song ready, without starting it. */
  load(song: Song): void {
    this.stop()
    this.song = song
    if (song.words) void this.karaoke.open(song.words, song.note, song.color)
    if (song.file) this.openFile(song)
    else this.openPlayer(song)
  }

  play(): void {
    this.isWanted = true
    this.tell("playVideo")
    const { sound, song } = this
    sound?.play().then(
      () => void (this.isPlaying = this.sound === sound),
      // The file is not there: the song still is where it was published.
      () => this.sound === sound && song && this.openPlayer(song),
    )
  }

  /** Holds a file where it is, until it is asked to play again. */
  pause(): void {
    this.sound?.pause()
    this.isPlaying = false
    this.tell("pauseVideo")
  }

  stop(): void {
    clearInterval(this.greeting)
    this.sound?.pause()
    this.sound?.removeAttribute("src")
    this.sound = this.ear = this.frame = this.song = null
    this.isPlaying = this.isReady = this.isWanted = false
    this.heard = 0
    this.karaoke.close()
    this.box.replaceChildren()
    this.box.hidden = true
  }

  /** To be called at every picture. */
  update(): void {
    this.karaoke.update(this.time)
    let now = 0
    if (this.ear && this.isPlaying) {
      this.ear.getByteFrequencyData(this.heardNow)
      now = Math.max(...this.heardNow) / 255
    }
    // A kick is what is louder than the moment before.
    this.usual += (now - this.usual) * 0.04
    this.bass = Math.min(1, Math.max(0, now * 0.35 + (now - this.usual) * 4))
  }

  private openFile({ file }: Song): void {
    const sound = new Audio(file)
    this.sound = sound
    sound.addEventListener("ended", () => this.sound === sound && this.end())
    // It goes through the same volume as everything else, and can be listened to by the scene.
    const audio = getAudio()
    if (!audio) return void (sound.muted = !isSoundOn())
    const source = audio.context.createMediaElementSource(sound)
    this.ear = audio.context.createAnalyser()
    this.ear.fftSize = 1024
    this.ear.smoothingTimeConstant = 0.4
    this.ear.minDecibels = -48
    this.ear.maxDecibels = -6
    source.connect(this.ear)
    source.connect(audio.output)
  }

  private openPlayer(song: Song): void {
    this.sound = this.ear = null
    const frame = document.createElement("iframe")
    const wishes = new URLSearchParams({ enablejsapi: "1", playsinline: "1", rel: "0", mute: isSoundOn() ? "0" : "1", origin: location.origin, hl: t("fr", "en") })
    frame.src = `${HOST}/embed/${song.video}?${wishes}`
    frame.title = song.title
    frame.allow = "autoplay; encrypted-media; picture-in-picture"
    frame.referrerPolicy = "strict-origin-when-cross-origin"
    this.box.replaceChildren(frame)
    if (song.note && !song.words) {
      const note = document.createElement("p")
      note.dataset.said = song.note
      this.box.append(note)
    }
    this.box.hidden = false
    this.frame = frame
    // The player only talks to whoever has greeted it.
    frame.addEventListener("load", () => {
      if (this.frame !== frame) return
      clearInterval(this.greeting)
      this.greeting = window.setInterval(() => frame.contentWindow?.postMessage(JSON.stringify({ event: "listening", id: 1, channel: "widget" }), HOST), 250)
    })
  }

  private tell(command: string): void {
    if (this.isReady) this.frame?.contentWindow?.postMessage(JSON.stringify({ event: "command", func: command, args: [] }), HOST)
  }

  private hear({ origin, source, data }: MessageEvent): void {
    if (origin !== HOST || !this.frame || source !== this.frame.contentWindow) return
    let said: { event?: string; info?: { currentTime?: number; playerState?: number } | number }
    try {
      said = JSON.parse(String(data))
    } catch {
      return
    }
    if (!this.isReady) {
      this.isReady = true
      clearInterval(this.greeting)
      if (this.isWanted) this.tell("playVideo")
    }
    if (said.event === "onError") return this.end()
    if (typeof said.info !== "object" || !said.info) return
    const { currentTime, playerState } = said.info
    if (currentTime !== undefined) [this.heard, this.heardAt] = [currentTime, performance.now()]
    if (playerState === undefined) return
    this.isPlaying = playerState === PLAYING
    if (playerState === ENDED) this.end()
  }

  private end(): void {
    this.stop()
    this.onEnd()
  }
}
