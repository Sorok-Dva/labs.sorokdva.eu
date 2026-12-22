import { EXCEPTIONS } from "./exceptions.ts"

/** Words whose spelling and sound have so little in common that the aligner gives up. */
const BY_HAND = "moNsieuR messieurS payS paysagE paysageS paysan paysanS poêlE poêleS football Hall blanchE blancheS"

const known = new Map<string, boolean[]>()
for (const entry of `${EXCEPTIONS} ${BY_HAND}`.split(" ")) {
  known.set(
    entry.toLowerCase(),
    [...entry].map((letter) => letter !== letter.toLowerCase()),
  )
}

const VOWEL = /[aeiouyàâäéèêëîïôöùûüœ]/
const SHORT_WORDS_WITH_E = new Set(["le", "me", "te", "se", "ce", "de", "ne", "que", "je", "ze"])

/** Spelling rules alone, right for most words. `tools/align_lexique.py` finds the others. */
export function silentByRule(word: string): boolean[] {
  const silent = Array.from(word, () => false)
  const { length } = word
  if (length < 2) return silent
  for (let i = 0; i < length; i++) {
    if (word[i] === "h" && !/[cps]/.test(word[i - 1] ?? "")) silent[i] = true
  }
  let end = length - 1
  // Plural and conjugation marks, then whatever consonant they were hiding.
  const mark = word[end]
  if (/[sxz]/.test(mark) && length > 2) silent[end--] = true
  if (mark !== "z" && word[end] === "e" && !SHORT_WORDS_WITH_E.has(word) && end > 1) {
    silent[end] = true
  } else if (mark !== "z") {
    const hadStop = /[td]/.test(word[end]) && end > 0
    if (hadStop) silent[end--] = true
    if (/[gcp]/.test(word[end] ?? "") && /[nmr]/.test(word[end - 1] ?? "") && end > 1) silent[end--] = true
    else if (word[end] === "p" && end > 1) silent[end--] = true
    else if (word[end] === "b" && word[end - 1] === "m") silent[end--] = true
    else if (!hadStop && word[end] === "r" && word[end - 1] === "e" && end > 2) silent[end] = true
  }
  if (/(aient|oient|uient|èrent|irent|urent|issent|assent|usent|isent)$/.test(word)) {
    silent[length - 3] = silent[length - 2] = silent[length - 1] = true
  }
  for (let i = 1; i < length - 2; i++) {
    if (word[i] === "p" && word[i - 1] === "m" && word[i + 1] === "t") silent[i] = true
    if (word[i] === "e" && /[iuyé]/.test(word[i - 1]) && /[rm]/.test(word[i + 1]) && VOWEL.test(word[i + 2]) && !/[gq]u/.test(word.slice(i - 2, i))) silent[i] = true
  }
  return silent
}

/** Bare spelling of a word: lower case, typographic variants removed. */
export function normalizeWord(word: string): string {
  return word.toLowerCase().normalize("NFC")
}

/**
 * Which letters of a word make no sound. The previous word settles a few homographs:
 * "les poules du couvent couvent", "ils content un conte content".
 */
export function silentLetters(word: string, previous = ""): boolean[] {
  const bare = normalizeWord(word)
  const before = normalizeWord(previous)
  const ligature = bare.indexOf("œ")
  if (ligature >= 0) {
    const silent = silentLetters(bare.replace("œ", "oe"), previous)
    silent.splice(ligature, 1)
    return silent
  }
  if (/ent$/.test(bare) && bare.length > 4 && (before === "ils" || before === "elles" || before === bare)) {
    const silent = known.get(bare)?.slice() ?? silentByRule(bare)
    silent.fill(true, bare.length - 3)
    return silent
  }
  return known.get(bare)?.slice() ?? silentByRule(bare)
}

const LINKING_WORDS = new Set(
  `les des mes tes ses ces nos vos leurs aux quels quelles plusieurs quelques certains certaines autres toutes
  nous vous ils elles deux trois six dix vingt cent dans sans chez sous très plus moins bien
  est sont ont petit petits petites grand grands grandes gros grosses bons bonnes beaux belles vieux vieilles nouveaux nouvelles
  premier premiers dernier derniers jolis jolies longs mauvais anciens anciennes mêmes quand tout trop beaucoup avant pas mais
  était étaient avait avaient sommes êtes suis fait font vont allez comment`.split(/\s+/),
)

/** Words starting with an h that refuses any liaison, and a few vowels that do the same. */
const ASPIRATED =
  /^(h(ache|achi|aine|aïr|aïss|all$|alls$|alte|amac|amburger|amster|anche|and|angar|anneton|ant|app|arcel|ard|arem|areng|argn|aricot|arnach|arnais|arp|asard|asch|ât|auss|aut|avre|ennir|érisson|erni|éron|éros$|erse|être|eurt|ibou|ideu|iérarch|ippie|ipster|iss|obby|ocher|ochet|ockey|old|olland|omard|ongr|ont|oquet|ord|ors|ouille|oule|oupp|ouss|oux|ublot|uche|ue|uit|ululer|une|upp|url|usky|utte|yène)|onz|oui$|ouistiti|yacht|yaourt|yoga|yaks?$|uhlan|ululer)/

export interface Liaison {
  /** Index of the letter that comes back. */
  index: number
  /** Sound it makes once awake. */
  sound: "z" | "t" | "p" | "r"
}

const SOUNDS: Record<string, Liaison["sound"]> = { s: "z", x: "z", z: "z", t: "t", d: "t", p: "p", r: "r" }

/** The silent letter woken up by the next word, if there is one: "les amis", but "les héros". */
export function findLiaison(word: string, next: string, joinedByHyphen = false): Liaison | null {
  const bare = normalizeWord(word)
  const after = normalizeWord(next)
  if (!/^[aeiouyàâäéèêëîïôöùûüœh]/.test(after) || ASPIRATED.test(after)) return null
  if (/^y/.test(after) && !/^(y|yeux)$/.test(after)) return null
  const isInversion = joinedByHyphen && /^(il|ils|elle|elles|on|en|y)$/.test(after)
  if (!isInversion && !LINKING_WORDS.has(bare)) return null
  const silent = silentLetters(bare)
  const index = bare.length - 1
  const sound = SOUNDS[bare[index]]
  return silent[index] && sound ? { index, sound } : null
}
