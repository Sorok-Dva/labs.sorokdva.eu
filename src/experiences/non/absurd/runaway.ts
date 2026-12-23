import { clamp, damping } from "../../../shared/math.ts"
import type { Show } from "../show.ts"
import { play } from "../sound.ts"
import type { Line } from "../words.ts"
import { make, SILENCE } from "./paper.ts"

const SCARE = 190
const TOP_SPEED = 760
/** Seconds it can run before it has to sit down. */
const BREATH = 3.4

const LEGS = `<svg class="legs" viewBox="0 0 100 44" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"><path/><path/></g></svg>`

/** A button with legs. It runs away from whoever runs after it, and comes to see whoever does not. */
export async function catchRunaway(show: Show, desk: HTMLElement, name: Line, onChase: (seconds: number) => void): Promise<void> {
  const { hand } = show
  const button = make("button", "runaway")
  button.type = "button"
  button.append(make("span", "", show.text(name)))
  button.insertAdjacentHTML("beforeend", LEGS)
  const legs = [...button.querySelectorAll("path")]
  desk.append(button)

  const place = { x: innerWidth + 160, y: innerHeight * 0.55, vx: 0, vy: 0 }
  let [breath, stride, since, sound, dodges] = [BREATH, 0, 0, 0, 0]
  let isCaught = false
  const size = () => ({ width: button.offsetWidth, height: button.offsetHeight })

  /** A finger does not approach, it falls from the sky: only a jump can avoid it. */
  const leap = (): void => {
    dodges++
    breath -= 1.2
    const { width } = size()
    const side = place.x > innerWidth / 2 ? -1 : 1
    place.vx = side * TOP_SPEED * 1.2
    place.vy = (Math.random() - 0.5) * 500
    if (show.isStill) {
      place.x = clamp(place.x + side * innerWidth * 0.45, width / 2 + 16, innerWidth - width / 2 - 16)
      place.y = innerHeight * (0.36 + Math.random() * 0.34)
      place.vx = place.vy = 0
    }
    for (let i = 0; i < 3; i++) setTimeout(play.scamper, i * 50)
  }
  button.addEventListener("pointerdown", (event) => {
    if ((event.pointerType === "touch" || show.isStill) && breath > 0 && dodges < 3) {
      event.preventDefault()
      leap()
    }
  })
  button.addEventListener("click", (event) => {
    if (event.detail === 0) {
      // From the keyboard, it gives up at the third try.
      if (dodges < 2) leap()
      else isCaught = true
      return
    }
    if ((hand.isTouch || show.isStill) && Math.hypot(place.vx, place.vy) > 200) return
    if (show.isStill && dodges < 3 && breath > 0) return
    isCaught = true
  })
  if (hand.isKeyboard) button.focus({ preventScroll: true })

  const stop = show.each((dt) => {
    since += dt
    onChase(since)
    // Nobody has to be good at this.
    if (since > SILENCE) breath = Math.min(breath, 0)
    if (since > SILENCE * 1.6) isCaught = true
    const { width, height } = size()
    const [dx, dy] = [place.x - hand.x, place.y - hand.y]
    const distance = Math.hypot(dx, dy) || 1
    const isNear = distance < SCARE && hand.isOut && !hand.isKeyboard
    const isTired = breath <= 0
    let [wantX, wantY] = [0, 0]
    if (isTired) {
      breath = Math.min(0, breath)
    } else if (since < 1.1) {
      wantX = -innerWidth * 0.4
    } else if (isNear && hand.speed > 60) {
      const push = TOP_SPEED * (1.15 - distance / SCARE / 2)
      wantX = (dx / distance) * push
      wantY = (dy / distance) * push * 0.7
      // In a corner, it slips past.
      if (place.x < width || place.x > innerWidth - width) wantX = -Math.sign(place.x - innerWidth / 2) * TOP_SPEED * 1.2
      breath -= dt
    } else if (hand.idle > 1.6 && hand.isOut && !hand.isKeyboard) {
      // Nobody is running any more: it comes to have a look.
      const pace = clamp((distance - 8) * 1.2, 0, 150)
      wantX = (-dx / distance) * pace
      wantY = (-dy / distance) * pace
    } else if (hand.isTouch && !hand.isDown && since > 1.1) {
      wantX = Math.sin(since * 0.9) * 90
    }
    const pull = damping(9, dt)
    place.vx += (wantX - place.vx) * pull
    place.vy += (wantY - place.vy) * pull
    if (show.isStill) {
      if (since > 0.1 && place.x > innerWidth) [place.x, place.y] = [innerWidth * 0.68, innerHeight * 0.5]
      place.vx = place.vy = 0
    }
    place.x = clamp(place.x + place.vx * dt, width / 2 + 12, since < 1.1 ? innerWidth * 2 : innerWidth - width / 2 - 12)
    place.y = clamp(place.y + place.vy * dt, innerHeight * 0.3, innerHeight - height - 70)

    const pace = Math.hypot(place.vx, place.vy)
    stride += pace * dt * 0.028
    const lift = Math.min(1, pace / 160)
    if (pace > 60 && Math.floor(stride / Math.PI) !== sound) {
      sound = Math.floor(stride / Math.PI)
      play.scamper()
    }
    legs.forEach((leg, i) => {
      const hip = 34 + i * 32
      const swing = Math.sin(stride + i * Math.PI) * 17 * lift
      const up = Math.max(0, Math.cos(stride + i * Math.PI)) * 13 * lift
      const way = Math.sign(place.vx) || 1
      // Out of breath, it sits with its legs in front.
      const foot = isTired ? [hip + (i ? 24 : -24), 16] : [hip + swing, 38 - up]
      leg.setAttribute("d", `M${hip} 0 L${(hip + foot[0]) / 2 + (isTired ? 0 : way * 4 * lift)} ${foot[1] / 2 + 2} L${foot[0]} ${foot[1]} l${way * 8} 0`)
    })
    const pant = isTired ? Math.sin(show.now * 11) * 0.03 : 0
    const lean = clamp(place.vx / 60, -11, 11)
    button.style.transform = `translate(${place.x}px, ${place.y + (isTired ? 16 : -Math.abs(Math.sin(stride)) * 7 * lift)}px) translate(-50%, -50%) rotate(${lean}deg) scale(${1 - pant}, ${1 + pant})`
    button.classList.toggle("is-tired", isTired)
  })
  await show.until(() => isCaught)
  stop()
  play.pop()
  button.classList.add("is-caught")
  await show.wait(0.5)
  button.remove()
}
