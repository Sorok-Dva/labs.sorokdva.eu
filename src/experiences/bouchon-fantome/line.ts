import { isCounted, isRobot } from "../../shared/community.ts"
import { type Drive, isPlausible, leadDrive, type Line } from "../../shared/road.ts"

const ENDPOINT = "/api/road"

/** The cars in front, or an empty road behind the machine when the server is out of reach. */
export async function fetchLine(): Promise<Line | null> {
  try {
    const response = await fetch(ENDPOINT)
    if (!response.ok || !response.headers.get("content-type")?.includes("json")) return null
    const { line, drives } = (await response.json()) as Line
    if (!Number.isSafeInteger(line) || !Array.isArray(drives)) return null
    const isSound = drives.every((drive, place) => isPlausible(drive, place, drives[place - 1] ?? leadDrive()))
    return isSound ? { line, drives } : null
  } catch {
    return null
  }
}

/** Those who left the register, and robots, are followed by nobody. */
export const isFollowed = (): boolean => !isRobot && isCounted()

/** Hands the drive to the next visitor. */
export async function handOver(line: number, place: number, drive: Drive): Promise<boolean> {
  if (!isFollowed()) return false
  try {
    const response = await fetch(ENDPOINT, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ line, place, drive }), keepalive: true })
    return response.ok && ((await response.json()) as { isKept?: boolean }).isKept === true
  } catch {
    return false
  }
}
