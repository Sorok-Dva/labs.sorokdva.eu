import { clamp, smoothstep, TAU } from "../shared/math.ts"

/** What it is like outside right now, for whoever is looking. Only their clock is asked, never where they are. */
export interface Outside {
  /** Height of the sun above the horizon, in degrees. */
  sun: number
  /** 0 when new, 0.5 when full, back to 1. */
  phase: number
  /** Share of its face that is lit. */
  lit: number
  /** Height of the moon, in degrees, and which way it stands: 0 to the south, negative towards the east. */
  moon: number
  moonAzimuth: number
  /** 0 in the middle of the winter, 0.5 in the middle of the summer. */
  season: number
}

const RAD = Math.PI / 180
/** In the middle of the zone where most people live. The page does not know better, and does not ask. */
const LATITUDE = 46
const TILT = 23.44

const turn = (degrees: number): number => ((degrees % 360) + 360) % 360

/** Local hour of the sun, whatever summer time says. */
function solarHour(date: Date): number {
  const year = date.getFullYear()
  const standard = Math.max(new Date(year, 0, 1).getTimezoneOffset(), new Date(year, 6, 1).getTimezoneOffset())
  return (((date.getTime() / 3_600_000 - standard / 60) % 24) + 24) % 24
}

function heightOf(declination: number, hourAngle: number): number {
  return Math.asin(Math.sin(LATITUDE * RAD) * Math.sin(declination) + Math.cos(LATITUDE * RAD) * Math.cos(declination) * Math.cos(hourAngle * RAD)) / RAD
}

/** Low precision formulas of Jean Meeus: the moon is right to about a degree. */
export function outsideAt(date: Date): Outside {
  const days = date.getTime() / 86_400_000 - 10957.5
  const anomaly = turn(357.5291 + 0.98560028 * days) * RAD
  const sunLongitude = turn(280.4665 + 0.98564736 * days + 1.915 * Math.sin(anomaly))
  const elongation = turn(297.8502 + 12.19074912 * days) * RAD
  const moonAnomaly = turn(134.9634 + 13.06499295 * days) * RAD
  const away = turn(
    elongation / RAD + 6.289 * Math.sin(moonAnomaly) - 2.1 * Math.sin(anomaly) + 1.274 * Math.sin(2 * elongation - moonAnomaly) + 0.658 * Math.sin(2 * elongation) + 0.214 * Math.sin(2 * moonAnomaly) + 0.11 * Math.sin(elongation),
  )
  const declinationOf = (longitude: number): number => Math.asin(Math.sin(TILT * RAD) * Math.sin(longitude * RAD))
  const sunHour = (solarHour(date) - 12) * 15
  const moonHour = ((sunHour - away + 540 + 720) % 360) - 180
  return {
    sun: heightOf(declinationOf(sunLongitude), sunHour),
    phase: away / 360,
    lit: (1 - Math.cos(away * RAD)) / 2,
    moon: heightOf(declinationOf(sunLongitude + away), moonHour),
    moonAzimuth: moonHour,
    season: ((days - 10) / 365.2422 % 1 + 1) % 1,
  }
}

type Color = [r: number, g: number, b: number]
const mix = (a: Color, b: Color, amount: number): Color => [0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * amount) as Color

export interface Weather {
  high: Color
  low: Color
  ground: Color
  /** Light that comes in by the door. */
  light: Color
  night: number
  snow: number
}

const NIGHT = { high: [0.005, 0.011, 0.042], low: [0.036, 0.064, 0.15], light: [0.42, 0.56, 1] } as const
const DUSK = { high: [0.13, 0.16, 0.36], low: [1, 0.46, 0.2], light: [1, 0.55, 0.26] } as const
const DAY = { high: [0.16, 0.38, 0.74], low: [0.72, 0.86, 0.95], light: [1, 0.93, 0.8] } as const

/** The colours of the sky and of the ground, at that hour and on that day of the year. */
export function weatherOf({ sun, season, lit, moon }: Outside): Weather {
  const day = smoothstep(2, 16, sun)
  const night = 1 - smoothstep(-13, -3, sun)
  const blend = (key: "high" | "low" | "light"): Color => mix(mix([...DUSK[key]] as Color, [...DAY[key]] as Color, day), [...NIGHT[key]] as Color, night)
  const warmth = 0.5 - 0.5 * Math.cos(season * TAU)
  const snow = clamp(1 - warmth * 9, 0, 1)
  const grass = mix([0.2, 0.24, 0.07], season < 0.5 ? [0.13, 0.27, 0.07] : [0.4, 0.24, 0.07], smoothstep(0.1, 0.8, warmth))
  const bare = mix(grass, [0.78, 0.82, 0.9], snow)
  const moonlight = 0.075 + 0.16 * lit * smoothstep(0, 20, moon)
  const brightness = mix(mix([0.55, 0.42, 0.36], [1, 1, 1], day), [moonlight * 0.42, moonlight * 0.56, moonlight * 1], night)
  return { high: blend("high"), low: blend("low"), light: blend("light"), ground: bare.map((value, i) => value * brightness[i]) as Color, night, snow }
}
