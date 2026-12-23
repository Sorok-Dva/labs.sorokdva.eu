import * as THREE from "three"
import earthGround from "./maps/earth-ground.webp"
import earthLights from "./maps/earth-lights.webp"
import franceGround from "./maps/france-ground.webp"
import franceHeights from "./maps/france-heights.webp"
import franceLights from "./maps/france-lights.webp"
import moonGround from "./maps/moon-ground.webp"
import moonHeights from "./maps/moon-heights.webp"

const FILES = { earthGround, earthLights, franceGround, franceHeights, franceLights, moonGround, moonHeights }
export type MapName = keyof typeof FILES

const loader = new THREE.TextureLoader()
const loaded = new Map<MapName, THREE.Texture>()

/** Pictures of the ground seen from space. Black until they are there, then kept: there are only a few of them. */
export function readMap(name: MapName): THREE.Texture {
  let texture = loaded.get(name)
  if (!texture) {
    texture = loader.load(FILES[name])
    texture.anisotropy = 8
    if (name.startsWith("earth") || name.startsWith("moon")) texture.wrapS = THREE.RepeatWrapping
    if (name.endsWith("Ground")) texture.colorSpace = THREE.SRGBColorSpace
    loaded.set(name, texture)
  }
  return texture
}
