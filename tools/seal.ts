/**
 * Closes a text of the hunt with its key, so that it can be kept in the repository without being read there.
 * The text comes from the standard input: neither it nor its key should be written down in a file of the project.
 *
 *   node --no-warnings tools/seal.ts "the key" < text.txt
 */
import { readFileSync } from "node:fs"
import { fingerprint, seal } from "../src/keeper/seal.ts"

const key = process.argv[2]
if (!key) {
  console.error('Usage : node --no-warnings tools/seal.ts "la clé" < texte.txt')
  process.exit(1)
}
console.log(seal(readFileSync(0, "utf8").trim(), key))
console.error(`Empreinte de la clé : ${fingerprint(key)}`)
