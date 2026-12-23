import { createRandom } from "../shared/random.ts"

/** Not a secret worth the name: only enough for nobody to read the end of the story by accident in the code. */
export function fingerprint(text: string): number {
  let hash = 0x811c9dc5
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193)
  hash = Math.imul(hash ^ (hash >>> 15), 0x85ebca6b)
  return (hash ^ (hash >>> 13)) >>> 0
}

function blend(bytes: Uint8Array, key: string): Uint8Array {
  const random = createRandom(fingerprint(key))
  return bytes.map((byte) => byte ^ Math.floor(random() * 256))
}

/** Closes a text with a key. `tools/seal.ts` does it from a terminal. */
export function seal(text: string, key: string): string {
  return btoa(String.fromCharCode(...blend(new TextEncoder().encode(text), key)))
}

/** Reads it again. With another key, it is only noise. */
export function unseal(sealed: string, key: string): string {
  return new TextDecoder().decode(blend(Uint8Array.from(atob(sealed), (character) => character.charCodeAt(0)), key))
}
