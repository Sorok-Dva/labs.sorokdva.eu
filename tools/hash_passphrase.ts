/**
 * Turns a passphrase into the line that the server needs to open the panel. Nothing is written down or sent.
 *
 *   node --no-warnings tools/hash_passphrase.ts
 *
 * The line goes to LABS_PANEL on the server. The passphrase stays in the head of its author, or in a password manager.
 */
import { createInterface } from "node:readline/promises"
import { Writable } from "node:stream"
import { hashPassphrase, opens, readLock } from "../server/passphrase.ts"

const SHORTEST = 14

async function ask(): Promise<string> {
  // What is typed never shows on the screen, nor in the history of the terminal.
  const silence = new Writable({ write: (_chunk, _encoding, done) => done() })
  const lines = createInterface({ input: process.stdin, output: silence, terminal: process.stdin.isTTY })
  const read = async (question: string) => {
    process.stderr.write(question)
    const answer = await lines.question("")
    process.stderr.write("\n")
    return answer
  }
  try {
    const passphrase = await read(`Phrase secrète (${SHORTEST} caractères au moins, elle ne s’affiche pas) : `)
    if (process.stdin.isTTY && (await read("La même, encore une fois : ")) !== passphrase) throw new Error("Les deux phrases sont différentes. Rien n’a été fait.")
    return passphrase
  } finally {
    lines.close()
  }
}

try {
  const passphrase = await ask()
  if (passphrase.length < SHORTEST) throw new Error(`Trop court : ${SHORTEST} caractères au moins. Quatre ou cinq mots sans rapport entre eux font très bien l’affaire.`)
  const line = await hashPassphrase(passphrase)
  if (!(await opens(readLock(line)!, passphrase))) throw new Error("L’empreinte ne se relit pas.")
  process.stderr.write("\nÀ donner au serveur, dans la variable LABS_PANEL :\n\n")
  process.stdout.write(`${line}\n`)
} catch (error) {
  process.stderr.write(`${(error as Error).message}\n`)
  process.exitCode = 1
}
