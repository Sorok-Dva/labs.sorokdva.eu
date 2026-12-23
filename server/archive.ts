import { mkdirSync } from "node:fs"
import { dirname } from "node:path"
import { DatabaseSync } from "node:sqlite"

/**
 * One step per version, from an empty file on. Never change a step that has been released: add another one.
 * The register has its own file, which nothing here ever opens.
 */
const STEPS = [
  `
  -- The print of a random number, never the number itself.
  CREATE TABLE visitor (
    id INTEGER PRIMARY KEY AUTOINCREMENT, print BLOB NOT NULL UNIQUE,
    star INTEGER NOT NULL, color INTEGER NOT NULL, rank INTEGER NOT NULL,
    first INTEGER NOT NULL, last INTEGER NOT NULL, visits INTEGER NOT NULL, seconds REAL NOT NULL
  );
  CREATE INDEX visitor_last ON visitor (last);
  CREATE INDEX visitor_name ON visitor (star, color);
  CREATE TABLE stay (
    id INTEGER PRIMARY KEY, visitor INTEGER NOT NULL, place TEXT NOT NULL,
    started INTEGER NOT NULL, seconds REAL NOT NULL, stage INTEGER NOT NULL, finds TEXT NOT NULL
  );
  CREATE INDEX stay_visitor ON stay (visitor);
  CREATE INDEX stay_started ON stay (started);

  -- Totals, about nobody. Hours are counted since 1970.
  CREATE TABLE hourly (place TEXT NOT NULL, hour INTEGER NOT NULL, entries INTEGER NOT NULL, seconds REAL NOT NULL, PRIMARY KEY (place, hour)) WITHOUT ROWID;
  CREATE TABLE ending (place TEXT NOT NULL, hour INTEGER NOT NULL, span INTEGER NOT NULL, stage INTEGER NOT NULL, count INTEGER NOT NULL, PRIMARY KEY (place, hour, span, stage)) WITHOUT ROWID;

  CREATE TABLE opinion (
    id INTEGER PRIMARY KEY AUTOINCREMENT, receipt BLOB NOT NULL UNIQUE, place TEXT NOT NULL,
    liked INTEGER NOT NULL, mark INTEGER, comment TEXT NOT NULL, state TEXT NOT NULL, visitor INTEGER, at INTEGER NOT NULL
  );
  CREATE INDEX opinion_place ON opinion (place);
  CREATE INDEX opinion_visitor ON opinion (visitor);
  CREATE TABLE message (
    id INTEGER PRIMARY KEY AUTOINCREMENT, receipt BLOB NOT NULL UNIQUE,
    text TEXT NOT NULL, signature TEXT NOT NULL, answer TEXT NOT NULL, state TEXT NOT NULL, at INTEGER NOT NULL
  );
  CREATE INDEX message_state ON message (state, id);
  `,
]

/** Opens the file of the visits, the opinions and the guestbook, and brings it up to date. */
export function openArchive(path: string): DatabaseSync {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true })
  const database = new DatabaseSync(path)
  // What is erased is overwritten too, and does not stay readable in the file.
  database.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA secure_delete = ON; PRAGMA busy_timeout = 3000;")
  const version = Number(database.prepare("PRAGMA user_version").get()!.user_version)
  if (version > STEPS.length) {
    database.close()
    throw new Error(`Fichier des visites trop récent (version ${version}) : ${STEPS.length} attendue au plus.`)
  }
  for (let next = version; next < STEPS.length; next++) inOneGo(database, () => database.exec(`${STEPS[next]}; PRAGMA user_version = ${next + 1};`))
  return database
}

/** All of it, or nothing. */
export function inOneGo<T>(database: DatabaseSync, work: () => T): T {
  database.exec("BEGIN IMMEDIATE")
  try {
    const result = work()
    database.exec("COMMIT")
    return result
  } catch (error) {
    database.exec("ROLLBACK")
    throw error
  }
}
