import { type GLTF, GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js"

/** Fetches a file squeezed in advance, and lets it breathe again: three times less to download. */
export async function unpack(url: string, format: CompressionFormat = "gzip"): Promise<ArrayBuffer> {
  const response = await fetch(url)
  if (!response.ok || !response.body) throw new Error(`Fichier introuvable : ${url}`)
  return new Response(response.body.pipeThrough(new DecompressionStream(format))).arrayBuffer()
}

/** A squeezed model, whose pictures are next to it. */
export const loadModel = async (url: string): Promise<GLTF> => new GLTFLoader().parseAsync(await unpack(url), url.slice(0, url.lastIndexOf("/") + 1))
