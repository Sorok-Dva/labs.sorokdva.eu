/** Same word whatever the accents, the capitals and the spaces around it. */
export function normalize(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/œ/gi, "oe")
    .replace(/[\s\u00a0]+/g, " ")
    .toLowerCase()
    .trim()
}

/** Too common to mean anything in the middle of a sentence. */
const ALONE = new Set(["qui", "toi", "moi", "vous", "ici", "a", "i", "an", "who", "you", "me", "here", "why", "in"])
const ARTICLE = /^(?:l'|(?:le|la|les|un|une|des|the|a|an) )\s*/

export interface Match<T> {
  thing: T
  /** The name it was called by, as it should be written. */
  word: string
  start: number
  end: number
}

const isLetter = (character: string | undefined): boolean => character !== undefined && /[\p{L}\p{N}]/u.test(character)

/** Where a normalized word stands on its own in a normalized text, or null. A plural counts. */
function locate(text: string, word: string): [number, number] | null {
  for (let start = text.indexOf(word); start >= 0; start = text.indexOf(word, start + 1)) {
    let end = start + word.length
    if (isLetter(text[start - 1]) && isLetter(word[0])) continue
    if ((text[end] === "s" || text[end] === "x") && !isLetter(text[end + 1])) end++
    if (!isLetter(text[end]) || !isLetter(word.at(-1))) return [start, end]
  }
  return null
}

/**
 * Everything a text names, in the order of the text. A word still being typed names nothing.
 * The longest names win: a traffic light is not a light.
 */
export function readText<T extends { words: readonly string[] }>(text: string, things: Iterable<T>): Match<T>[] {
  const wanted = normalize(text)
  if (!wanted) return []
  const bare = wanted.replace(ARTICLE, "")
  const matches: Match<T>[] = []
  for (const thing of things) {
    for (const word of thing.words) {
      const name = normalize(word)
      if (ALONE.has(name) && name !== bare) continue
      const place = locate(wanted, name)
      if (place) matches.push({ thing, word, start: place[0], end: place[1] })
    }
  }
  matches.sort((a, b) => b.end - b.start - (a.end - a.start))
  const kept: Match<T>[] = []
  for (const match of matches) {
    if (!kept.some(({ thing, start, end }) => thing === match.thing || (match.start < end && start < match.end))) kept.push(match)
  }
  return kept.sort((a, b) => a.start - b.start)
}

/** Whether two normalized words are one slip of the finger apart. Short words are too close to each other for that. */
export function isAlmost(a: string, b: string): boolean {
  if (a === b) return true
  if (Math.min(a.length, b.length) < 5 || Math.abs(a.length - b.length) > 1) return false
  let start = 0
  while (start < a.length && a[start] === b[start]) start++
  let [endA, endB] = [a.length, b.length]
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) endA--, endB--
  if (endA - start <= 1 && endB - start <= 1) return true
  // Two letters the wrong way round.
  return endA - start === 2 && endB - start === 2 && a[start] === b[start + 1] && a[start + 1] === b[start]
}
