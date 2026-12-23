import { randomBytes, scrypt, timingSafeEqual } from "node:crypto"

/** About a tenth of a second and 32 MB for each try: nothing for one person, a lot for a list of a billion words. */
const COST = { N: 2 ** 15, r: 8, p: 1 }
const MOST_MEMORY = 128 * 1024 * 1024
const LENGTH = 32

/** What the server keeps instead of a passphrase. */
export interface Lock {
  N: number
  r: number
  p: number
  salt: Buffer
  hash: Buffer
}

function derive(passphrase: string, salt: Buffer, { N, r, p }: Pick<Lock, "N" | "r" | "p">): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(passphrase.normalize("NFKC"), salt, LENGTH, { N, r, p, maxmem: MOST_MEMORY }, (error, key) => (error ? reject(error) : resolve(key)))
  })
}

/** One line to give to the server. No dollar sign in it: shells and compose files would eat them. */
export async function hashPassphrase(passphrase: string): Promise<string> {
  const salt = randomBytes(16)
  const hash = await derive(passphrase, salt, COST)
  return ["scrypt", COST.N, COST.r, COST.p, salt.toString("base64url"), hash.toString("base64url")].join(":")
}

/** Reads that line. Null when it is not one: the panel then stays closed. */
export function readLock(line: string | undefined): Lock | null {
  const parts = (line ?? "").trim().split(":")
  if (parts.length !== 6 || parts[0] !== "scrypt") return null
  const [N, r, p] = parts.slice(1, 4).map(Number)
  const [salt, hash] = parts.slice(4).map((part) => Buffer.from(part, "base64url"))
  const isSound = Number.isInteger(Math.log2(N)) && N >= 2 ** 14 && N <= 2 ** 16 && [8, 16].includes(r) && [1, 2, 3, 4].includes(p) && 128 * N * r < MOST_MEMORY
  return isSound && salt.length >= 16 && hash.length === LENGTH ? { N, r, p, salt, hash } : null
}

export async function opens(lock: Lock, passphrase: string): Promise<boolean> {
  return timingSafeEqual(await derive(passphrase, lock.salt, lock), lock.hash)
}
