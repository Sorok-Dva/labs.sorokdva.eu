/** What visitors can write, and in what form. The page and the server follow the same rules. */
export const LONGEST = { comment: 500, message: 600, signature: 40, answer: 600 } as const
/** A message is a few words, not a column of letters. */
const MOST_LINES = 14

/**
 * Keeps words and nothing else: no invisible characters, no text running backwards, no tower of accents, no page of empty lines.
 * What comes out is still plain text, and must be shown as such.
 */
export function tidy(text: string, isOneLine = false): string {
  const clean = text
    .normalize("NFC")
    .replace(/\r\n?|[\u2028\u2029\u0085]/g, "\n")
    .replace(/\t/g, " ")
    .replace(/(?![\n\u200c\u200d])[\p{Cc}\p{Cf}\p{Cs}\p{Co}]/gu, "")
    .replace(/(\p{M}{4})\p{M}+/gu, "$1")
    .replace(/[^\S\n]{3,}/g, "  ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
  if (isOneLine) return clean.replace(/\s*\n\s*/g, " ")
  const lines = clean.split("\n")
  return lines.length <= MOST_LINES ? clean : [...lines.slice(0, MOST_LINES - 1), lines.slice(MOST_LINES - 1).filter(Boolean).join(" ")].join("\n")
}

const ENDINGS = "com|net|org|fr|eu|io|gg|ru|cn|xyz|top|info|biz|shop|store|online|site|club|link|live|me|tv|co|uk|de|be|ch|ca|app|dev|ly|to|cc|pw|su|tk|ml|ga|cf|win|bet|vip|icu"
const LINKS = [/[a-z][a-z\d+.-]*:\/\//i, /\bwww\s*\./i, /\[(?:url|link)\b/i, /<\s*a\b/i, /\S+@\S+\.\S+/, new RegExp(`[\\p{L}\\d-]\\.(?:${ENDINGS}|${ENDINGS.toUpperCase()})(?![\\p{L}\\d-])`, "u")]

/** Addresses of any kind, except for a sentence that starts right after a full stop. They are what a guestbook gets when nobody looks after it. */
export function hasLink(text: string): boolean {
  return LINKS.some((pattern) => pattern.test(text))
}
