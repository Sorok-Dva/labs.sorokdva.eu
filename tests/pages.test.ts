import assert from "node:assert/strict"
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { test } from "node:test"
import { addressIn } from "../src/shared/address.ts"
import { addressOf, previewName, previewTags, translatePage } from "../tools/pages.ts"

test("the address carries the language, once", () => {
  assert.equal(addressIn("en", "/"), "/en/")
  assert.equal(addressIn("en", "/experiences/microcosm"), "/en/experiences/microcosm")
  assert.equal(addressIn("en", "/en/experiences/microcosm"), "/en/experiences/microcosm")
  assert.equal(addressIn("fr", "/en/registre/"), "/registre/")
  assert.equal(addressIn("fr", "/en/"), "/")
  assert.equal(addressIn("fr", "/en"), "/")
  assert.equal(addressIn("fr", "/entre"), "/entre")
})

test("a page file knows its address and its picture", () => {
  assert.equal(addressOf("/experiences/microcosm.html"), "/experiences/microcosm")
  assert.equal(addressOf("/registre/index.html"), "/registre/")
  assert.equal(addressOf("/index.html"), "/")
  assert.equal(previewName("/"), "labs")
  assert.equal(previewName("/registre/"), "registre")
})

test("each language has its own picture and its own address", () => {
  const directory = mkdtempSync(join(tmpdir(), "labs-"))
  mkdirSync(join(directory, "og"))
  for (const lang of ["fr", "en"]) writeFileSync(join(directory, `og/microcosm-${lang}.jpg`), lang)
  const tags = previewTags("/experiences/microcosm.html", directory)
  const find = (property: string) => tags.find(({ attrs }) => attrs?.property === property)!.attrs!
  assert.match(String(find("og:image").content), /^https:\/\/labs\.sorokdva\.eu\/og\/microcosm-fr\.jpg\?v=[0-9a-f]{8}$/)
  assert.match(String(find("og:image")["data-en"]), /microcosm-en\.jpg/)
  assert.equal(find("og:url")["data-en"], "https://labs.sorokdva.eu/en/experiences/microcosm")
  assert.throws(() => previewTags("/experiences/unknown.html", directory), /manquante/)
})

test("the English page swaps both languages and keeps the French one at hand", () => {
  const page = translatePage(
    '<html lang="fr"><title data-en="Hello">Bonjour</title><meta property="og:title" content="Un \u00ab mot \u00bb" data-en="A word" /><button id="share" data-en="Share" hidden>Partager</button><textarea data-en-label="Write"></textarea>',
  )
  assert.equal(
    page,
    '<html lang="en"><title data-fr="Bonjour">Hello</title><meta property="og:title" content="A word" data-fr="Un \u00ab mot \u00bb" /><button id="share" data-fr="Partager" hidden>Share</button><textarea data-en-label="Write"></textarea>',
  )
})
