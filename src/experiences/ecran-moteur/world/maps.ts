import * as THREE from "three"
import earthGround from "./maps/earth-ground.webp"
import earthLights from "./maps/earth-lights.webp"
import franceGround from "./maps/france-ground.webp"
import franceHeights from "./maps/france-heights.webp"
import franceLights from "./maps/france-lights.webp"
import earthClouds from "./maps/earth-clouds.webp"
import europeGround from "./maps/europe-ground.webp"
import europeLights from "./maps/europe-lights.webp"
import lateCretaceousLands from "./maps/late-cretaceous-lands.webp"
import yucatanGround from "./maps/yucatan-ground.webp"
import jupiter from "./maps/jupiter.webp"
import mars from "./maps/mars.webp"
import mercury from "./maps/mercury.webp"
import milkyWay from "./maps/milky-way.webp"
import neptune from "./maps/neptune.webp"
import saturn from "./maps/saturn.webp"
import saturnRing from "./maps/saturn-ring.webp"
import venus from "./maps/venus.webp"
import moonGround from "./maps/moon-ground.webp"
import moonHeights from "./maps/moon-heights.webp"

const FILES = { earthGround, earthLights, franceGround, franceHeights, franceLights, moonGround, moonHeights, earthClouds, europeGround, europeLights, lateCretaceousLands, yucatanGround, jupiter, mars, mercury, milkyWay, neptune, saturn, saturnRing, venus }
export type MapName = keyof typeof FILES

/** Seen as they are, when the others are measures. */
const COLORS = new Set<MapName>(["jupiter", "mars", "mercury", "milkyWay", "neptune", "saturn", "saturnRing", "venus"])

const loaded = new Map<MapName, THREE.Texture>()
const waited: Promise<void>[] = []

/** Unpacked on the side, not when the picture is needed: that would take long enough to be felt. */
async function fill(texture: THREE.Texture, file: string): Promise<void> {
  const image = new Image()
  image.src = file
  try {
    await image.decode()
    // Upside down, like everything a graphics card reads.
    texture.image = await createImageBitmap(image, { imageOrientation: "flipY", premultiplyAlpha: "none", colorSpaceConversion: "none" })
    texture.flipY = false
    texture.needsUpdate = true
  } catch {
    // It stays black: the rest of the way can still be seen.
  }
}

/** Pictures of the ground seen from space. Black until they are there, then kept: there are only a few of them. */
export function readMap(name: MapName): THREE.Texture {
  let texture = loaded.get(name)
  if (!texture) {
    texture = new THREE.Texture()
    waited.push(fill(texture, FILES[name]))
    texture.anisotropy = 8
    if (!/^(france|europe|yucatan|saturnRing)/.test(name)) texture.wrapS = THREE.RepeatWrapping
    if (name.endsWith("Ground") || COLORS.has(name)) texture.colorSpace = THREE.SRGBColorSpace
    loaded.set(name, texture)
  }
  return texture
}

/** Once every picture asked for is there, or will never be. */
export const mapsReady = async (): Promise<void> => void (await Promise.all(waited))
