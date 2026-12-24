/**
 * Draws the pictures shown when somebody shares a link (public/og), from the real scenes and in both languages.
 * Usage: npm run dev, then node tools/draw_previews.mjs [address of the development server] [names…]
 * Needs Google Chrome and playwright-core (npm install --no-save playwright-core).
 */
import { mkdirSync, writeFileSync } from "node:fs"
import { chromium } from "playwright-core"

const [base = "http://localhost:5173", ...names] = process.argv.slice(2)
const target = new URL("../public/og/", import.meta.url)
const VIEWPORT = { width: 1200, height: 630 }
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/** What to do in each page before its picture is worth taking. `lab` is only there in development. */
const SCENES = {
  labs: { path: "/" },
  registre: {
    path: "/registre/",
    prepare: () => {
      localStorage.setItem("labs:trail", JSON.stringify({ traits: { extinctSpecies: 9, fishConvinced: 32, stillness: 254, eyeError: 12.4, silentLetters: 118 } }))
      localStorage.setItem("labs:census", JSON.stringify({ isOff: true, answers: { "extinct-species": 2, "fish-convinced": 6, stillness: 1, "eye-error": 6, "fractal-petals": 1, "silent-letters": 5 }, counted: {}, tickets: {} }))
    },
  },
  "livre-d-or": { path: "/livre-d-or/", play: (page) => page.waitForFunction(() => typeof drawPreview === "function") },
  microcosm: { path: "/experiences/microcosm", play: (page) => page.evaluate(() => lab.run(90)) },
  // Nothing to play: the school as visitors find it, with the only fish that listens in the middle.
  "drone-swarm": { path: "/experiences/drone-swarm", play: () => wait(400) },
  "foret-procedurale": {
    path: "/experiences/foret-procedurale?graine=42",
    async play(page) {
      await wait(800)
      // The forest only trusts the clock of the visitor: four minutes go by at once.
      await page.evaluate(() => {
        const now = Date.now.bind(Date)
        Date.now = () => now() + 240_000
      })
      await wait(7000)
    },
  },
  "illusions-visuelles": {
    path: "/experiences/illusions-visuelles",
    play: (page) =>
      page.evaluate(async () => {
        while (!document.body.classList.contains("is-final")) {
          lab.setValue(lab.trial.truth * (lab.trial.id === "muller-lyer" ? 1.16 : 1.02))
          lab.answer()
          await new Promise((resolve) => setTimeout(resolve, 60))
          lab.answer()
        }
      }),
  },
  "fractales-vivantes": {
    path: "/experiences/fractales-vivantes",
    async play(page) {
      await wait(400)
      await page.mouse.move(480, 330)
      await page.mouse.down()
      for (let i = 0; i <= 30; i++) await page.mouse.move(480 + i * 7, 330 - Math.sin((i / 30) * Math.PI) * 80 - Math.sin((i / 30) * TAU) * 34)
      await page.mouse.up()
      await wait(2500)
    },
  },
  "lettres-muettes": {
    path: "/experiences/lettres-muettes",
    async play(page) {
      await wait(500)
      await page.evaluate(() => lab.write("Les longs silences des mots."))
      await wait(1500)
    },
  },
  "le-detour": {
    path: "/experiences/le-detour",
    async play(page) {
      await wait(600)
      const order = ["nothing", "crate", "puddle", "cards", "cat", "grave"]
      await page.evaluate((order) => lab.order(order), order)
      for (const [i, detour] of [0, 0, 1.5, 1.8, 2.6, 2.2].entries()) {
        await page.waitForFunction((thing) => lab.thing === thing && ["waiting", "walking"].includes(lab.phase), order[i])
        const { start, finish, radius } = await page.evaluate(() => ({ ...lab.ends(), radius: lab.layout().radius }))
        await page.mouse.move(start.x, start.y)
        await page.waitForFunction(() => lab.phase === "walking")
        for (let k = 1; k <= 30; k++) await page.mouse.move(start.x + ((finish.x - start.x) * k) / 30, start.y - Math.sin((k / 30) * Math.PI) ** 1.5 * detour * radius)
      }
      await page.waitForFunction(() => lab.phase === "over")
      await wait(1600)
    },
  },
  "personne-1-resultat": {
    path: "/experiences/personne-1-resultat",
    async play(page) {
      await page.waitForFunction(() => window.lab)
      await wait(600)
      // The left stays dark, for the title.
      await page.evaluate(() => {
        for (const key of ["desk", "screen", "chair", "keyboard", "mouse", "headphones", "guitar", "light", "mirror", "door", "suitcase", "coat", "key", "liightman"]) lab.lit.room.add(key)
        document.body.classList.remove("is-dark")
      })
      await wait(3500)
    },
  },
  "ecran-moteur": {
    path: "/experiences/ecran-moteur",
    async play(page) {
      await page.waitForFunction(() => window.lab?.isReady)
      await page.selectOption("#device", "phone")
      await page.evaluate(() => lab.skipTo("year"))
      await wait(200)
      await page.waitForFunction(() => lab.isSettled)
      await wait(800)
    },
  },
  "les-echasses": {
    path: "/experiences/les-echasses",
    async play(page) {
      await wait(500)
      // The round on stilts, there and back.
      await page.evaluate(() => {
        lab.openRound(1)
        for (let i = 0; i < lab.out; i++) lab.takeStep()
        lab.stopHere()
      })
      await wait(500)
    },
  },
  "bouchon-fantome": {
    path: "/experiences/bouchon-fantome",
    // A line of its own, so that the picture neither depends on the real one nor adds a car to it.
    prepare: () => {
      const { fetch } = window
      window.fetch = (address, options) => (String(address).includes("/api/road") ? Promise.reject(new Error("not here")) : fetch(address, options))
    },
    async play(page) {
      await page.waitForFunction(() => lab.phase === "ready")
      await page.evaluate(() => lab.autopilot(14, 45, 0.9))
      await wait(3200)
    },
  },
  "un-peu-plus-tot": {
    path: "/experiences/un-peu-plus-tot",
    async play(page) {
      await page.waitForFunction(() => window.lab)
      // A life among others: a walk, two rests, a last tour alone.
      await page.evaluate(() => {
        const rest = (second, from, to) => Math.min(1, Math.max(0, (second - from) / (to - from)))
        lab.rush((second, { width, height }) => {
          const wander = Math.min(second, 9) + Math.max(0, Math.min(second, 24) - 14) + Math.max(0, second - 30)
          return { x: width * (-0.35 + 0.5 * Math.sin(wander * 0.62) * (0.4 + 0.6 * rest(second, 0, 6))), y: height * 0.52 * Math.sin(wander * 0.95 + 0.6) }
        }, [11, 19, 27, 38])
        lab.skip(4)
      })
      await wait(1200)
      await page.evaluate(() => lab.moveNow(24))
    },
  },
  "retournez-vous": {
    path: "/experiences/retournez-vous",
    async play(page) {
      await page.waitForFunction(() => window.lab)
      await page.evaluate(() => {
        lab.hush()
        lab.head.heading = 172
      })
      await wait(3500)
    },
  },
  non: {
    path: "/experiences/non",
    async play(page) {
      await page.waitForFunction(() => window.lab?.room)
      // The room with everything allowed, before anybody has asked for anything.
      await page.evaluate(() => {
        for (const permit of ["light", "colour", "movement", "closeness"]) lab.show.permits.set(permit, true)
        // Everything to the right: the left is for the words.
        lab.room.camera.setViewOffset(1200, 630, -430, 0, 1200, 630)
      })
      await wait(5000)
    },
  },
}
const TAU = Math.PI * 2

/** The cabinet itself: its scene is photographed without the page around it, then signed like the others. */
async function drawCabinet(page, headline, line) {
  await page.addStyleTag({ content: "body > *:not(canvas) { visibility: hidden !important }" })
  await wait(2500)
  const scene = (await page.screenshot({ type: "png" })).toString("base64")
  return page.evaluate(
    async ([headline, line, scene]) => {
      const { drawCover, drawPostcard, loadTypefaces, NIGHT } = await import("/src/shared/postcard.ts")
      await loadTypefaces()
      const image = new Image()
      image.src = `data:image/png;base64,${scene}`
      await image.decode()
      const paint = (context, { width, height }) => drawCover(context, image, { x: 0, y: 0, width, height })
      return drawPostcard({ title: "", headline, facts: [], crowd: line, colors: NIGHT, veil: 0.8, paint }, "link").toDataURL("image/png")
    },
    [headline, line, scene],
  )
}

/** Social networks prefer light files: under 300 kB, every one of them accepts the picture. */
function toJpeg(page, picture) {
  return page.evaluate(async (source) => {
    const image = new Image()
    image.src = source
    await image.decode()
    const canvas = Object.assign(document.createElement("canvas"), { width: image.width, height: image.height })
    canvas.getContext("2d").drawImage(image, 0, 0)
    let result = ""
    for (let quality = 0.92; quality > 0.5; quality -= 0.05) {
      result = canvas.toDataURL("image/jpeg", quality)
      if (result.length * 0.75 < 290_000) break
    }
    return result
  }, picture)
}

const drawn = new Map()
const browser = await chromium.launch({ channel: "chrome", args: ["--enable-gpu", "--ignore-gpu-blocklist"] })
try {
  for (const [name, scene] of Object.entries(SCENES)) {
    if (names.length && !names.includes(name)) continue
    await Promise.all(
      ["fr", "en"].map(async (lang) => {
        const context = await browser.newContext({ viewport: VIEWPORT, locale: lang === "fr" ? "fr-FR" : "en-GB" })
        const page = await context.newPage()
        if (scene.prepare) await page.addInitScript(scene.prepare)
        await page.goto(base + scene.path)
        const read = (property) => page.$eval(`meta[property="${property}"]`, (meta) => meta.content)
        const [headline, line] = [await read("og:title"), await read("og:description")]
        await scene.play?.(page)
        const picture = name === "labs" ? await drawCabinet(page, "Labs", line) : await page.evaluate(([headline, line]) => drawPreview(headline, line), [headline, line])
        const jpeg = await toJpeg(page, picture)
        drawn.set(`${name}-${lang}.jpg`, Buffer.from(jpeg.split(",")[1], "base64"))
        await context.close()
      }),
    )
    console.log(name)
  }
} finally {
  await browser.close()
}
// Only now: Vite reloads every open page as soon as a public file changes.
mkdirSync(target, { recursive: true })
for (const [file, content] of drawn) writeFileSync(new URL(file, target), content)
