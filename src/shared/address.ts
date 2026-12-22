export type Lang = "fr" | "en"

/**
 * Link previews are drawn by robots that run no script and tell no language: the address itself has to say it.
 * French pages keep the addresses they always had, English ones live under /en.
 */
export function addressIn(language: Lang, path: string): string {
  const bare = path.replace(/^\/en(?=\/|$)/, "") || "/"
  return language === "en" ? `/en${bare}` : bare
}
