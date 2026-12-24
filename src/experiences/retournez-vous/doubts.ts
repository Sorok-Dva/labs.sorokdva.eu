import type { Attendance } from "../../shared/census.ts"
import { reach } from "../../shared/follow.ts"
import { formatNumber, lang, t } from "../../shared/i18n.ts"
import { clamp, damping, lerp } from "../../shared/math.ts"
import { byId } from "../../shared/page.ts"
import { backwards, facts, ledgerOf, SHADES } from "./facts.ts"
import { type Gaze, type Head, turnBetween, type Workshop } from "./gaze.ts"
import { playDoor, playKey, playPage } from "./sounds.ts"
import { indexOf, noteOf, SQUARE, thingAt } from "./square.ts"
import { GLASS, SWEEP, type View } from "./view.ts"

/** Three ways to check without turning around, and what each of them is worth. */
export type Doubt = "witness" | "mirror" | "night"

export interface Choice {
  label: string
  run: () => void
  isQuiet?: boolean
}

/** What the page lends for the time of a doubt. */
export interface Stage {
  readonly head: Head
  readonly shop: Workshop
  readonly view: View
  readonly isFinger: boolean
  readonly isStill: boolean
  /** Seconds the eye takes to go up. */
  readonly rising: number
  say(title: string, text?: string): void
  tell(text: string): void
  /** Whether there has been enough time to read the last sentence. */
  isRead(): boolean
  later(seconds: number, run: () => void): void
  /** Waits for the visitor, with a button, before going on. */
  goOn(run: () => void, label?: string, delay?: number): void
  offer(...choices: Choice[]): void
  /** The visitor sits and can look around. */
  sit(): void
  goUp(): void
  goDown(run: () => void): void
  /** Straight up, behind closed eyelids. */
  sleep(isAsleep: boolean): void
  /** Everything has been said. */
  conclude(): void
}

const own = lang === "en" ? 1 : 0
const quote = (text: string): string => t(`« ${text} »`, `“${text}”`)
const strokesOf = (count: number): string => t(`${formatNumber(count)} trait${count > 1 ? "s" : ""}`, `${formatNumber(count)} stroke${count === 1 ? "" : "s"}`)
const capital = (text: string): string => text[0].toUpperCase() + text.slice(1)
const BAKERY = SQUARE.find(({ id }) => id === "bakery")!
const FRONT = 0
const BEHIND = 180

/** What somebody says is behind you: word for word what is written there. */
export const readAloud = (ids: readonly string[]): string =>
  ids
    .map((id) => {
      const thing = SQUARE.find((other) => other.id === id)!
      const note = noteOf(thing)
      return `${capital(thing.word[own])}${note ? `, ${note[own]}` : ""}.`
    })
    .join(" ")

export function createDoubts(stage: Stage): { settled: ReadonlySet<Doubt>; gazes: () => Gaze[]; propose: () => void; update: (dt: number, push: number) => void; point: (at: number) => boolean } {
  const { head, shop, view, say, later, goOn, offer } = stage
  const settled = new Set<Doubt>()
  const notes = byId<HTMLOListElement>("notes")
  const journal = byId("journal")
  const lids = byId("lids")
  /** Looked at every image, until it is satisfied. */
  let watch: ((dt: number) => void) | null = null
  let gazes: Gaze[] = []
  /** Where the hand wants the mirror. */
  let wanted = 0.34

  const labels: Record<Doubt, string> = {
    witness: t("Et si je demande à quelqu’un ?", "What if I ask somebody?"),
    mirror: t("Et avec un miroir ?", "What about a mirror?"),
    night: t("Et quand je dors ?", "And when I sleep?"),
  }
  const fromAbove = t("Voir d’en haut", "See it from above")
  const backDown = t("Redescendre", "Go back down")
  let isOver = false
  const starts: Record<Doubt, () => void> = { witness: askSomebody, mirror: takeMirror, night: fallAsleep }

  /** Those who have been through all of them may still take one again. */
  function propose(): void {
    if (isOver) offer({ label: t("Reprendre une objection", "Take an objection again"), run: choose, isQuiet: true })
    else choose()
  }

  function choose(): void {
    say(isOver ? t("Laquelle ?", "Which one?") : settled.size ? t("Autre chose ?", "Anything else?") : t("Pas d’accord ?\nTrouvez mieux.", "Not convinced?\nFind something better."))
    offer(...(Object.keys(labels) as Doubt[]).map((doubt) => ({ label: labels[doubt], run: () => begin(doubt), isQuiet: settled.has(doubt) })))
  }

  function begin(doubt: Doubt): void {
    stage.sit()
    offer()
    say("")
    watch = null
    shop.zeal = 1.3
    starts[doubt]()
  }

  function settle(doubt: Doubt): void {
    settled.add(doubt)
    watch = null
    gazes = []
    view.beam = null
    reach(doubt)
    if (settled.size === 3 && !isOver) return showLedger()
    stage.conclude()
    choose()
  }

  // Somebody else looks.

  const passer = thingAt(indexOf("passer"))!

  function askSomebody(): void {
    const [bakery, somebody] = [indexOf("bakery"), indexOf("passer")]
    head.turnTo(FRONT, stage.isStill ? 0 : 0.9)
    later(0.7, () => {
      facts.hasPasser = true
      stage.tell(t("Une personne s’arrête devant vous.", "Somebody stops in front of you."))
    })
    later(2.6, () => {
      say(quote(t("Oui ?", "Yes?")))
      offer({
        label: t("Qu’y a-t-il derrière moi ?", "What is behind me?"),
        run: () => {
          offer()
          say(quote("…"))
          // Whatever is typed over there, in the same words.
          later(1.1, () => say(quote(readAloud(["bakery", "bicycle", "pebble"]))))
          later(2.6, () => offer({ label: t("De quelle couleur est la porte ?", "What colour is the door?"), run: askColour }))
        },
      })
    })

    function askColour(): void {
      offer()
      say(quote(t("Attendez…", "Hang on…")))
      later(1.5, () => {
        // Nobody had thought of it. Now it is written down, and it has to stay that way.
        if (!facts.door) {
          facts.door = SHADES[Math.floor(Math.random() * SHADES.length)]
          shop.redo(bakery)
          view.retype()
        }
        playKey()
        say(quote(`${capital(facts.door.name[own])}.`), t("Vérifiez : la boulangerie est derrière vous.", "Go and check: the bakery is behind you."))
        watch = () => {
          if (!stage.isRead() || Math.abs(turnBetween(head.heading, BAKERY.at)) > 27 || shop.works[bakery].progress < 1 || !head.isResting) return
          watch = null
          say(t(`${capital(facts.door!.name[0])}, en effet.`, `${capital(facts.door!.name[1])} indeed.`))
          goOn(explain, fromAbove)
        }
      })
    }

    function explain(): void {
      head.turnTo(FRONT, stage.isStill ? 0 : 1.6)
      stage.goUp()
      later(stage.rising + 0.6, () => {
        reach("witness")
        say(t("Personne n’a regardé.\nQuelqu’un a lu.", "Nobody looked.\nSomebody read."), t(`« porte : ${facts.door!.name[0]} » s’est écrit quand vous avez posé la question.`, `“door: ${facts.door!.name[1]}” was typed when you asked the question.`))
      })
      later(stage.rising + 1.8, offerEyes)
    }

    const leave = { label: backDown, run: answer, isQuiet: true }
    function offerEyes(): void {
      offer({ label: t("Et s’il y a de vrais yeux ?", "What if those eyes are real?"), run: open }, leave)
    }

    /** The other half of the question: the same sentence, for twice the price. */
    function open(): void {
      offer()
      say("")
      view.beam = { at: passer.at, far: passer.far, heading: BEHIND + passer.at, half: 40 }
      gazes = [{ heading: BEHIND, half: 34, margin: 6 }]
      shop.zeal = 0.9
      let waited = 0
      watch = (dt) => {
        waited += dt
        if (waited < 0.8 || !shop.isDone) return
        watch = null
        const [mine, theirs] = [shop.strokesIn(FRONT, view.half), shop.strokesIn(BEHIND, 34)]
        say(t("Alors il faut dessiner\npour deux.", "Then it has to be drawn\nfor two."), t(`${strokesOf(mine)} de votre côté, ${formatNumber(theirs)} de l’autre.`, `${strokesOf(mine)} on your side, ${formatNumber(theirs)} on the other.`))
        later(1.2, () =>
          offer(
            {
              label: t("Et s’il n’y a personne ?", "What if nobody is in there?"),
              run: () => {
                gazes = []
                view.beam = null
                say(t("Alors quelques mots\nsuffisent.", "Then a few words\nwill do."), t(`« ${facts.door!.name[0]} », par exemple.`, `“${facts.door!.name[1]}”, for instance.`))
                offerEyes()
              },
            },
            leave,
          ),
        )
      }
    }

    function answer(): void {
      watch = null
      stage.goDown(() => {
        gazes = []
        view.beam = null
        stage.sit()
        say(quote(t(`La porte est ${facts.door!.name[0]}.`, `The door is ${facts.door!.name[1]}.`)))
        goOn(() => {
          say(t("Dans les deux cas,\nvous entendez la même phrase.", "Either way,\nyou hear the same sentence."), t("D’ici, impossible de savoir s’il y a quelqu’un derrière ces yeux.", "From here, there is no way to know whether anybody is behind those eyes."))
          goOn(() => {
            facts.hasPasser = false
            shop.redo(somebody)
            settle("witness")
          })
        })
      })
    }
  }

  // A mirror.

  function takeMirror(): void {
    head.turnTo(FRONT, stage.isStill ? 0 : 0.9)
    const mirror = { at: 0.34, heading: BEHIND, shown: 0 }
    wanted = 0.34
    view.mirror = mirror
    let [turned, before, waited, read, tries] = [0, mirror.heading, 0, 0, 0]
    let goal = 1
    aimMirror(0)
    gazes = [{ heading: mirror.heading, half: GLASS.half, margin: 5 }]
    later(2, () =>
      say(t("Pas un mot.\nTout est dessiné.", "Not a word.\nEverything is drawn."), stage.isFinger ? t("Promenez le miroir du bout du doigt.", "Move the mirror with a finger.") : t("Promenez le miroir.", "Move the mirror around.")),
    )
    watch = (dt) => {
      mirror.shown = lerp(mirror.shown, goal, damping(3.4, dt))
      aimMirror(dt)
      const step = Math.abs(turnBetween(before, mirror.heading))
      before = mirror.heading
      turned += step
      waited += dt
      if (waited < 3.5) return
      const word = wordInMirror(mirror.heading)
      if (word) read += dt
      if (word && read > 0.3) {
        read = -1e9
        // The hands stop for a while: everything the mirror meets from now on can be read.
        shop.zeal = 0.02
        facts.reflected = word
        reach("mirror")
        const name = word[own]
        say(t("Il y en avait aussi.", "There were some in there too."), t(`À l’envers, forcément : « ${backwards(name)} ».`, `Backwards, of course: “${backwards(name)}”.`))
        goOn(explain, fromAbove, 1.6)
        return
      }
      // Whoever moves it about ends up faster than the hands. So does whoever does not.
      if (read < 0 || !stage.isRead() || (turned < 130 && waited < 12)) return
      turned = 0
      waited = 3.5
      tries++
      shop.zeal = Math.max(0.09, 0.8 * 0.5 ** tries)
      say(tries > 1 ? t("Encore plus vite.", "Faster still.") : t("Plus vite.", "Faster."))
    }

    function explain(): void {
      shop.zeal = 1.3
      stage.goUp()
      const follow = watch
      watch = (dt) => {
        follow?.(dt)
        view.beam = { at: FRONT, far: 0, heading: mirror.heading, half: GLASS.half + 3 }
      }
      later(stage.rising + 0.6, () => {
        const count = shop.strokesIn(mirror.heading, GLASS.half)
        say(t("Il n’a fait dessiner\nque ce qui tient dedans.", "It only had drawn\nwhat fits inside."), t(`${strokesOf(count)} pour le miroir. Tout autour, des mots.`, `${strokesOf(count)} for the mirror. All around, words.`))
      })
      goOn(land, backDown, stage.rising + 1.8)
    }

    function land(): void {
      stage.goDown(() => {
        stage.sit()
        view.beam = null
        say(t("Un miroir ne montre pas\nce qu’il y a derrière.", "A mirror does not show\nwhat is behind."), t("Il oblige à le dessiner. Sauf vous, au milieu : la page ne sait pas à quoi vous ressemblez.", "It forces somebody to draw it. Except you, in the middle: the page does not know what you look like."))
        wanted = 0
        goOn(() => {
          goal = 0
          say("")
          later(1.1, () => {
            view.mirror = null
            settle("mirror")
          })
        })
      })
    }
  }

  function aimMirror(dt: number): void {
    const { mirror } = view
    if (!mirror) return
    mirror.at = dt ? lerp(mirror.at, wanted, damping(16, dt)) : wanted
    mirror.heading = head.heading + BEHIND - mirror.at * SWEEP
    if (gazes[0]) gazes[0].heading = mirror.heading
  }

  /** Something in the middle of the glass that is still nothing but a word. */
  function wordInMirror(heading: number): [string, string] | null {
    const index = SQUARE.findIndex(({ at }, i) => Math.abs(turnBetween(heading, at)) < GLASS.half * 0.7 && shop.works[i].progress < 0.06)
    return index < 0 ? null : SQUARE[index].word
  }

  // A night.

  function fallAsleep(): void {
    head.turnTo(FRONT, stage.isStill ? 0 : 1)
    say(t("Il est tard.", "It is late."))
    goOn(closeEyes, t("Fermer les yeux", "Close your eyes"))
  }

  function closeEyes(): void {
    lids.classList.add("is-closed")
    say("")
    later(2.2, () => {
      stage.sleep(true)
      say(t("Vous dormez.\n0 trait.", "You are asleep.\n0 strokes."))
      later(0.4, () => lids.classList.remove("is-closed"))
      const from = 3.4
      const lines = [
        t("23 h 40. Il neige, quatre centimètres.", "11.40 pm. Snow, four centimetres."),
        t("02 h 12. Un gant rouge, à Wellington.", "02.12 am. A red glove, in Wellington."),
        t("04 h 30. Le pigeon traverse la place.", "04.30 am. The pigeon crosses the square."),
        t("06 h 00. Le boulanger dort : c’est lundi.", "06.00 am. The baker sleeps: it is Monday."),
      ]
      lines.reduce((at, line) => at + typeLine(line, at) + 0.45, from)
      goOn(wake, t("Ouvrir les yeux", "Open your eyes"), from + lines.reduce((sum, line) => sum + lengthOf(line) + 0.45, 0) + 0.4)
    })
  }

  const lengthOf = (line: string): number => (stage.isStill ? 0.8 : line.length * 0.042)

  /** One line of the typewriter, letter after letter. Returns how long it takes. */
  function typeLine(line: string, at: number, sound = true): number {
    const item = document.createElement("li")
    later(at, () => {
      notes.hidden = false
      notes.append(item)
      if (stage.isStill) item.textContent = line
    })
    if (!stage.isStill) {
      ;[...line].forEach((letter, i) =>
        later(at + i * 0.042, () => {
          item.textContent += letter
          if (sound && letter !== " " && i % 2 === 0) playKey()
        }),
      )
    }
    return lengthOf(line)
  }

  function clearNotes(): void {
    notes.hidden = true
    notes.replaceChildren()
  }

  function wake(): void {
    lids.classList.add("is-closed")
    say("")
    later(2.2, () => {
      clearNotes()
      facts.hasSnow = true
      document.body.classList.add("is-snowy")
      stage.sleep(false)
      stage.sit()
      shop.zeal = 6
      later(0.7, () => lids.classList.remove("is-closed"))
      later(2.2, () => {
        reach("night")
        openJournal()
      })
    })
  }

  function openJournal(): void {
    playPage()
    journal.hidden = false
    void addTruth()
    offer({
      label: t("Replier le journal", "Fold the paper"),
      run: () => {
        playPage()
        journal.hidden = true
        offer()
        shop.zeal = 1.3
        say(t("Regardez autour de vous.\nTout concorde.", "Look around you.\nIt all adds up."))
        let [turned, before, waited] = [0, head.heading, 0]
        watch = (dt) => {
          turned += Math.abs(head.heading - before)
          before = head.heading
          waited += dt
          if (!stage.isRead() || ((turned < 200 || !head.isResting || !shop.isDone) && waited < 14)) return
          watch = null
          say(t("Vous savez tout de cette nuit.\nVous n’en avez rien vu.", "You know all about last night.\nYou saw none of it."))
          goOn(explain, fromAbove)
        }
      },
    })
  }

  /** One of the articles is not made up, and nothing tells it apart from the others. */
  async function addTruth(): Promise<void> {
    try {
      const response = await fetch("/api/presence")
      if (!response.ok || !response.headers.get("content-type")?.includes("json")) return
      const { visitors } = (await response.json()) as Attendance
      if (!(visitors > 1)) return
      byId("journal-truth").textContent = t(
        `${formatNumber(visitors)} personnes sont déjà passées par ce cabinet. Des trois nouvelles du jour, c’est la seule vraie. Vous n’avez aucun moyen de le voir d’ici.`,
        `${formatNumber(visitors)} people have already been through this cabinet. Of today’s three stories, it is the only true one. There is no way to tell from here.`,
      )
      byId("journal-cabinet").hidden = false
    } catch {
      // No news from outside: the paper is only shorter.
    }
  }

  function explain(): void {
    stage.goUp()
    later(stage.rising + 0.6, () => say(t("La nuit n’a pas été dessinée.\nSeulement le matin.", "The night was never drawn.\nOnly the morning was."), t("Un peu de neige, des traces, un journal. Tout ce que vous savez du monde vous arrive ici, maintenant.", "Some snow, some footprints, a newspaper. All you know about the world reaches you here, now.")))
    goOn(
      () => {
        say(t("Ou alors,\nelle a eu lieu.", "Or else,\nit did happen."), t("Des millions de gens racontent la même, sans s’être mis d’accord. Ce serait l’explication la plus simple.", "Millions of people tell the same one, without having agreed on it. That would be the simplest explanation."))
        goOn(() => stage.goDown(() => settle("night")), backDown)
      },
      undefined,
      stage.rising + 1.8,
    )
  }

  // What it all costs.

  function showLedger(): void {
    head.turnTo(FRONT, stage.isStill ? 0 : 1)
    stage.goUp()
    offer()
    const lines = ledgerOf(facts).map((line) => line[own])
    const at = stage.rising + 0.8
    later(at, () => {
      reach("price")
      say(t(`Pour vous répondre,\nil a fallu retenir ${lines.length} choses.`, `To answer you,\n${lines.length} things had to be remembered.`))
    })
    const end = lines.reduce((from, line) => from + typeLine(line, from) + 0.2, at + 1.4)
    goOn(
      () => {
        clearNotes()
        say(t("Et pour huit milliards de personnes,\ntoutes les nuits ?", "And for eight billion people,\nevery night?"))
        goOn(() => {
          say(t("À ce prix-là,\nautant faire un vrai monde.", "At that price,\none might as well make a real world."))
          goOn(() => stage.goDown(conclude), backDown)
        })
      },
      undefined,
      end + 0.4,
    )
  }

  function conclude(): void {
    isOver = true
    say(t("Ça ne prouve rien.\nC’est juste plus simple.", "It proves nothing.\nIt is just simpler."))
    playDoor()
    stage.conclude()
    propose()
  }

  return {
    settled,
    gazes: () => gazes,
    propose,
    update(dt, push) {
      if (view.mirror && push) wanted = clamp(wanted + push * 1.5 * dt, -1, 1)
      watch?.(dt)
    },
    /** Returns whether the hand was holding something. */
    point(at) {
      if (!view.mirror) return false
      wanted = clamp(at, -1, 1)
      return true
    },
  }
}
