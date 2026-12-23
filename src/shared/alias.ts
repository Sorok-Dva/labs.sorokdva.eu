/**
 * A pretty name for a visitor nobody knows: a star and a colour, taken from their random number.
 * The browser and the server find the same one, and it says nothing about anybody.
 */
export const STARS: readonly [fr: string, en: string][] = [
  ["Véga", "Vega"], ["Altaïr", "Altair"], ["Deneb", "Deneb"], ["Sirius", "Sirius"], ["Rigel", "Rigel"], ["Bételgeuse", "Betelgeuse"], ["Aldébaran", "Aldebaran"], ["Antarès", "Antares"],
  ["Capella", "Capella"], ["Procyon", "Procyon"], ["Pollux", "Pollux"], ["Castor", "Castor"], ["Régulus", "Regulus"], ["Arcturus", "Arcturus"], ["Spica", "Spica"], ["Canopus", "Canopus"],
  ["Achernar", "Achernar"], ["Fomalhaut", "Fomalhaut"], ["Bellatrix", "Bellatrix"], ["Mira", "Mira"], ["Algol", "Algol"], ["Mizar", "Mizar"], ["Alcor", "Alcor"], ["Mérak", "Merak"],
  ["Dubhé", "Dubhe"], ["Alioth", "Alioth"], ["Alkaïd", "Alkaid"], ["Phecda", "Phecda"], ["Mégrez", "Megrez"], ["Polaris", "Polaris"], ["Kochab", "Kochab"], ["Thuban", "Thuban"],
  ["Eltanin", "Eltanin"], ["Rastaban", "Rastaban"], ["Albiréo", "Albireo"], ["Sadr", "Sadr"], ["Gienah", "Gienah"], ["Sulafat", "Sulafat"], ["Sheliak", "Sheliak"], ["Alphecca", "Alphecca"],
  ["Izar", "Izar"], ["Zosma", "Zosma"], ["Dénébola", "Denebola"], ["Algieba", "Algieba"], ["Alphard", "Alphard"], ["Atria", "Atria"], ["Acrux", "Acrux"], ["Gacrux", "Gacrux"],
  ["Mimosa", "Mimosa"], ["Hadar", "Hadar"], ["Shaula", "Shaula"], ["Sargas", "Sargas"], ["Nunki", "Nunki"], ["Kaus", "Kaus"], ["Enif", "Enif"], ["Markab", "Markab"],
  ["Scheat", "Scheat"], ["Alphératz", "Alpheratz"], ["Mirach", "Mirach"], ["Almach", "Almach"], ["Hamal", "Hamal"], ["Alcyone", "Alcyone"], ["Électre", "Electra"], ["Maïa", "Maia"],
]

/** Colours that sound the same for everybody in French, and that can be told on a night sky. */
export const COLORS: readonly { fr: string; en: string; hex: string }[] = [
  { fr: "ambre", en: "amber", hex: "#ffb84d" },
  { fr: "corail", en: "coral", hex: "#ff7f6b" },
  { fr: "azur", en: "azure", hex: "#5aa9ff" },
  { fr: "jade", en: "jade", hex: "#4fc58f" },
  { fr: "lilas", en: "lilac", hex: "#c3a2ff" },
  { fr: "ivoire", en: "ivory", hex: "#f3ecd8" },
  { fr: "cuivre", en: "copper", hex: "#d98855" },
  { fr: "turquoise", en: "turquoise", hex: "#45d3cf" },
  { fr: "indigo", en: "indigo", hex: "#8080ff" },
  { fr: "safran", en: "saffron", hex: "#ffd84a" },
  { fr: "menthe", en: "mint", hex: "#a5f0c5" },
  { fr: "prune", en: "plum", hex: "#c479bf" },
  { fr: "argent", en: "silver", hex: "#b9c3d6" },
  { fr: "rubis", en: "ruby", hex: "#f0587c" },
]

export interface Alias {
  star: number
  color: number
}

/** The number is random already: any part of it is as good as another. */
export function aliasOf(number: string): Alias {
  return { star: Number.parseInt(number.slice(0, 6), 16) % STARS.length, color: Number.parseInt(number.slice(6, 12), 16) % COLORS.length }
}

const ROMAN = ["", "", " II", " III", " IV", " V", " VI", " VII", " VIII", " IX", " X"]

/** "Véga ambre", or "Véga ambre II" for the second one to get the same name. */
export function nameOf({ star, color }: Alias, language: "fr" | "en", rank = 1): string {
  const numeral = ROMAN[rank] ?? ` ${rank}`
  return language === "fr" ? `${STARS[star][0]} ${COLORS[color].fr}${numeral}` : `${COLORS[color].en[0].toUpperCase()}${COLORS[color].en.slice(1)} ${STARS[star][1]}${numeral}`
}
