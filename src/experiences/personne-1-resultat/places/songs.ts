import { t } from "../../../shared/i18n.ts"
import type { Song } from "../deck.ts"

export const UNISON: Song = {
  video: "KYUOIqu7yGw",
  title: "ATL — В унисон",
  file: "/songs/unison.m4a",
  words: "/songs/unison.json",
  color: "#ff6f9f",
  note: t("Cette chanson parle d’idées noires. Si ce sont aussi les vôtres : 3114, jour et nuit.", "This song is about dark thoughts. If they are yours too: 3114 in France, findahelpline.com elsewhere."),
}
export const FLAMES: Song = { video: "XppHOfARnw8", title: "Till Lindemann — Prostitution", note: t("Paroles crues.", "Explicit lyrics.") }
export const ROUND: Song = {
  video: "e7TVpqWBgzs",
  title: "Мастяк vs Ирен — Round 3",
  file: "/songs/round-3.m4a",
  words: "/songs/round-3.json",
  color: "#ff5468",
  note: t("Paroles crues.", "Explicit lyrics."),
}

/** What a value is worth at a given time, going smoothly from one to the next. */
export function follow(time: number, steps: readonly (readonly [at: number, value: number])[]): number {
  const next = steps.findIndex(([at]) => at > time)
  if (next === 0) return steps[0][1]
  if (next < 0) return steps.at(-1)![1]
  const [[from, before], [to, after]] = [steps[next - 1], steps[next]]
  const u = (time - from) / (to - from)
  return before + (after - before) * u * u * (3 - 2 * u)
}
