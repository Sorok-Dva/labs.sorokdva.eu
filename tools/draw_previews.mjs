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
