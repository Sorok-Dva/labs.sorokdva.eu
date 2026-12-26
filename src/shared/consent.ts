/**
 * Whether visitors are recognised from one visit to the next.
 * - "ask": only after a yes to the question of the cabinet. Everybody else is counted, and nothing more.
 * - "unless-refused": from the first page, until they refuse.
 * The texts follow this constant. Nothing else has to change.
 */
export const FOLLOWING: "ask" | "unless-refused" = "unless-refused"

/** Details of a visit are kept this long. After that, only totals remain. */
export const DETAIL_DAYS = 90
/** A number is forgotten this long after the last visit. */
export const MEMORY_MONTHS = 13
