import { t } from "../../shared/i18n.ts"

/**
 * Every sentence of the visit. Whoever refuses to be called "vous" (or "you") is never called so again:
 * each sentence that needs the word has a second version that does without.
 */
export interface Line {
  fr: string
  en: string
  /** Same sentence, for those who would rather not be addressed. */
  apart?: { fr: string; en: string }
}

const line = (fr: string, en: string, apartFr?: string, apartEn?: string): Line => (apartFr ? { fr, en, apart: { fr: apartFr, en: apartEn ?? en } } : { fr, en })

export function speak({ fr, en, apart }: Line, isAddressed: boolean): string {
  // « Puis-je » is one word for the eye: a line never ends on its hyphen.
  return (!isAddressed && apart ? t(apart.fr, apart.en) : t(fr, en)).replace(/-(?=\p{L})/gu, "-\u2060")
}

export const YES = line("Oui", "Yes")
export const NO = line("Non", "No")

export const LEDGER = {
  title: line("Ce qui est permis", "What is allowed"),
  light: line("lumière", "light"),
  colour: line("couleur", "colour"),
  sound: line("son", "sound"),
  movement: line("mouvement", "movement"),
  closeness: line("proximité", "closeness"),
  you: line("« vous »", "“you”", "le mot à éviter", "the word to avoid"),
  changed: line("On peut changer d’avis.", "Minds can be changed."),
}

export const SILENCE = [
  line("Un silence n’est pas un oui.", "Silence is not a yes."),
  line("Toujours pas un oui.", "Still not a yes."),
  line("Rien ne presse. Rien n’est pris.", "No hurry. Nothing taken."),
]

/** One question in its three forms: asked, stated for those who want no more questions, and what is said after each answer. */
export interface Question {
  ask: Line
  state: Line
  /** The two answers to the statement. */
  take: Line
  leave: Line
  yes: Line
  no: Line
}

export const QUESTIONS = {
  ask: {
    ask: line("Puis-je vous poser une question ?", "May I ask you a question?"),
    state: line("", ""),
    take: YES,
    leave: NO,
    yes: line("Merci. C’en était une.", "Thank you. That was one."),
    no: line("C’en était déjà une. Je n’en poserai plus.", "That was already one. I won’t ask any more."),
  },
  light: {
    ask: line("Puis-je allumer la lumière ?", "May I turn on the light?"),
    state: line("Il y a une lampe.", "There is a lamp."),
    take: line("L’allumer", "Turn it on"),
    leave: line("La laisser", "Leave it"),
    yes: line("Voilà.", "There."),
    no: line("On y voit assez comme ça.", "It’s bright enough like this."),
  },
  colour: {
    ask: line("Et un peu de couleur ?", "And a little colour?"),
    state: line("Il y a de la couleur, quelque part.", "There is colour, somewhere."),
    take: line("En mettre", "Some, then"),
    leave: line("Sans façon", "None for me"),
    yes: line("Elle attendait dehors.", "It was waiting outside."),
    no: line("Le gris a ses fidèles.", "Grey has its regulars."),
  },
  sound: {
    ask: line("Puis-je faire un peu de bruit ?", "May I make a little noise?"),
    state: line("Il y a du son, aussi.", "There is sound, too."),
    take: line("L’entendre", "Hear it"),
    leave: line("S’en passer", "Do without"),
    yes: line("Pas trop fort. Promis.", "Not too loud. Promise."),
    no: line("D’accord. On n’entendra rien.", "All right. Not a sound."),
  },
  movement: {
    ask: line("Puis-je bouger ?", "May I move?"),
    state: line("Tout se tient très tranquille.", "Everything is keeping very still."),
    take: line("Que ça bouge", "Let it move"),
    leave: line("C’est bien ainsi", "It’s fine like this"),
    yes: line("Ça fait du bien.", "That feels good."),
    no: line("Je ne bouge pas.", "I’m not moving."),
  },
  closeness: {
    ask: line("Puis-je m’approcher ?", "May I come closer?"),
    state: line("Je suis un peu loin.", "I’m a little far away."),
    take: line("Approche", "Come here"),
    leave: line("Reste là", "Stay there"),
    yes: line("Un pas.", "One step."),
    no: line("Je reste là-bas. On s’entend très bien d’ici.", "I’ll stay over there. We can hear each other fine."),
  },
  closer: {
    ask: line("Encore un ?", "One more?"),
    state: line("Il reste un pas.", "There is one step left."),
    take: line("Le faire", "Take it"),
    leave: line("Le garder", "Keep it"),
    yes: line("C’est bien, ici.", "It’s nice here."),
    no: line("Je m’arrête là.", "I’ll stop here."),
  },
  you: {
    ask: line("Je dis « vous » depuis le début. Je peux continuer ?", "I’ve been saying “you” since the beginning. May I go on?"),
    state: line("Il y a le mot « vous ».", "There is the word “you”."),
    take: line("Le garder", "Keep it"),
    leave: line("S’en passer", "Do without"),
    yes: line("Merci. J’aime bien ce mot. Il est pluriel, au cas où.", "Thank you. I like that word. There is room in it for several people."),
    no: line("On fera sans.", "We’ll do without."),
  },
  stay: {
    ask: line("Vous restez encore un peu ?", "Will you stay a little longer?", "On reste encore un peu ?", "Shall we stay a little longer?"),
    state: line("Il y a une suite.", "There is more."),
    take: line("La voir", "See it"),
    leave: line("Partir", "Leave"),
    yes: line("Bien.", "Good."),
    no: line("La sortie est en haut à gauche. Elle est ouverte depuis le début.", "The way out is at the top left. It has been open since the beginning."),
  },
} satisfies Record<string, Question>
export type QuestionName = keyof typeof QUESTIONS

/** Said while things begin to lean, without explaining why. */
export const LEANING = {
  absurd: {
    closeness: line("Un pas. J’ai apporté un formulaire, au cas où.", "One step. I brought a form, just in case."),
    closer: line("C’est bien, ici. On peut lire les petits caractères.", "It’s nice here. The small print is almost legible."),
    apart: line("Je reste là-bas. J’enverrai un courrier.", "I’ll stay over there. I’ll send a letter."),
    aside: line("Ce papier par terre n’est pas à moi.", "That paper on the floor isn’t mine."),
    stay: line("Bien. Un dernier détail administratif.", "Good. One last bit of paperwork."),
  },
  dark: {
    closeness: line("Un pas. Le sol est froid.", "One step. The floor is cold."),
    closer: line("C’est bien, ici. On fait moins de bruit à deux.", "It’s nice here. Two make less noise than one."),
    apart: line("Je reste là-bas. C’est grand, quand même, entre les gens.", "I’ll stay over there. It’s wide, though, the space between people."),
    aside: line("Il y a une étoile au plafond. Elle n’a pas demandé.", "There is a star on the ceiling. It didn’t ask."),
    stay: line("Bien.", "Good."),
  },
}

export const REDUCED = line("Cet appareil m’a déjà demandé de ne pas bouger. Je ne repose pas la question.", "This device has already asked me not to move. I won’t ask again.")
export const SOUND_KEPT = line("Le son était déjà allumé. Je peux le garder ?", "The sound was already on. May I keep it?")

export const DOOR = {
  leave: line("Partir", "Leave"),
  stay: line("Rester quand même", "Stay after all"),
  back: line("Tant mieux.", "Good."),
}

export const GATE = {
  ask: line("La suite est plus sombre. Puis-je éteindre ?", "The next part is darker. May I turn off the light?"),
  askUnlit: line("La suite est plus sombre encore. On y va ?", "The next part is darker still. Shall we?"),
  state: line("La suite est plus sombre.", "The next part is darker."),
  take: line("Y aller", "Go there"),
  leave: line("Rester au clair", "Stay in the light"),
  no: line("Alors on laisse allumé.", "Then the light stays on."),
}

export const ABSURD = {
  counter: line("Guichet du consentement", "Consent counter"),
  hours: line("Ouvert quand on n’a pas le temps. Fermé le reste du temps.", "Open whenever people are busy. Closed the rest of the time."),
  stampHint: line("Un tampon. Il ne sait dire que non. Il est parfait.", "A stamp. All it can say is no. It is perfect."),
  mark: line("NON", "NO"),
  forms: [
    {
      code: "12-B",
      title: line("Demande d’autorisation de demander", "Request for permission to request"),
      body: line("Le guichet souhaite l’autorisation de demander une autorisation. Cocher la case qui n’existe pas.", "The counter would like permission to ask for permission. Please tick the box that isn’t there."),
    },
    {
      code: "12-C",
      title: line("Demande de refus de la demande", "Request to refuse the request"),
      body: line("Pour refuser le 12-B, il faut accepter le 12-C. Pour refuser le 12-C, voir le 12-B.", "To refuse form 12-B, please accept form 12-C. To refuse form 12-C, see form 12-B."),
    },
    {
      code: "12-C bis",
      title: line("Accusé de réception du non", "Acknowledgement of the no"),
      body: line("Le non a bien été reçu. Le guichet demande l’autorisation de l’avoir entendu.", "The no has been received. The counter requests permission to have heard it."),
    },
  ],
  filed: line("Refusé en trois exemplaires. Le rose est pour l’archive, le jaune pour l’archive de l’archive.", "Refused in triplicate. Pink goes to the archive, yellow to the archive of the archive."),
  crowd: line("1 342 partenaires aimeraient dire un mot.", "1,342 partners would like a word."),
  partners: [
    line("Bonjour. Je travaille pour un grille-pain. Il voudrait connaître votre date de naissance.", "Hello. I work for a toaster. It would like to know your date of birth.", "Bonjour. Je travaille pour un grille-pain. Il voudrait connaître des dates de naissance.", "Hello. I work for a toaster. It would like to know some dates of birth."),
    line("Puis-je déposer un petit cookie ici ? Il est déjà déposé. C’est une formalité.", "May I leave a small cookie here? It’s already there. This is a formality."),
    line("On aimerait mesurer votre intérêt pour les mesures d’intérêt.", "We would like to measure your interest in interest measurement.", "On aimerait mesurer l’intérêt pour les mesures d’intérêt.", "We would like to measure the general interest in interest measurement."),
    line("Moi, je ne veux rien. J’ai vu une file, je me suis mis derrière.", "I don’t want anything. I saw a queue and joined it."),
  ],
  thanks: [
    line("Le grille-pain sera déçu.", "The toaster will be disappointed."),
    line("C’est noté. Je laisse les miettes.", "Noted. I’ll leave the crumbs."),
    line("Votre désintérêt est excellent.", "Your lack of interest is excellent.", "Ce désintérêt est excellent.", "This lack of interest is excellent."),
    line("Merci. On me dit rarement les choses en face.", "Thank you. People rarely tell me things to my face.", "Merci. On me dit rarement les choses en face.", "Thanks. People rarely tell me things to my face."),
  ],
  tally: line("Refus : {n} sur 1 342", "Refusals: {n} of 1,342"),
  pace: line("À ce rythme, on ferme jeudi.", "At this rate, we close on Thursday."),
  runaway: line("Il existe un bouton « Tout refuser ». Il est un peu timide.", "There is a “Refuse all” button. It’s a little shy."),
  refuseAll: line("Tout refuser", "Refuse all"),
  tame: line("Il s’approche quand on ne lui court pas après.", "It comes closer when nobody chases it."),
  caught: line("Il est essoufflé. Il a juste une question.", "It’s out of breath. It only has one question."),
  double: line("Refusez-vous de ne pas accepter ?", "Do you refuse not to accept?", "Refuser de ne pas accepter ?", "Refuse not to accept?"),
  quadruple: line("Refusez-vous de ne pas refuser de ne pas refuser ?", "Do you refuse not to refuse not to refuse?", "Refuser de ne pas refuser de ne pas refuser ?", "Refuse not to refuse not to refuse?"),
  puzzled: line("Je n’ai rien compris", "I’m completely lost"),
  article: line("Article 1. Ne pas comprendre, c’est déjà non.", "Article 1. Not understanding is already a no."),
  trapped: line("Merci d’avoir accepté ! 58 cousins arrivent.", "Thank you for accepting! 58 cousins are on their way.", "Merci d’avoir accepté ! 58 cousins arrivent.", "Thanks for accepting! 58 cousins are on their way."),
  untrapped: line("Un oui qu’on arrache n’est pas un oui. On reprend.", "A yes that is pulled out of someone is not a yes. Again."),
  right: line("C’est la bonne réponse. Personne ici ne sait pourquoi.", "That is the right answer. Nobody here knows why."),
  hold: line("Le grand tampon. Appuyer longtemps pour le lever, puis lâcher.", "The big stamp. Press and hold to lift it, then let go."),
  higher: line("Plus haut.", "Higher."),
  emptied: line("Ils se sont tous souvenus d’un rendez-vous.", "They all remembered an appointment.", "Ils se sont tous souvenus d’un rendez… d’une réunion.", "They all remembered an appointment."),
  banner: {
    name: line("Bannière", "Banner"),
    title: line("Nous respectons votre vie privée !", "We value your privacy!", "Nous respectons la vie privée !", "We value privacy!"),
    accept: line("TOUT ACCEPTER", "ACCEPT ALL"),
    print: line(
      "En fermant cette fenêtre, en l’ouvrant, en la regardant ou en pensant à autre chose, on accepte. Le mot qui sert à dire l’inverse se trouve quelque part ici : refuser. Il n’est pas mis en valeur, par pudeur.",
      "By closing this window, opening it, looking at it or thinking about something else, one accepts. The word for the opposite is somewhere in here: refuse. We don’t like to draw attention to it.",
    ),
    refuse: line("refuser", "refuse"),
    bargains: [line("Et contre un cookie ?", "What about a cookie?"), line("Un demi ?", "Half a cookie?"), line("Une miette ?", "A crumb?"), line("L’odeur ?", "The smell?")],
    sulk: line("Je ne boude pas.", "I’m not sulking."),
    sulkPoked: line("Non, laissez.", "No, leave it.", "Non, ça va.", "No, it’s fine."),
    cry: line("Personne ne me lit jamais jusqu’au bout.", "Nobody ever reads me to the end."),
    float: line("Le mot remonte à la surface.", "The word floats back up."),
    gerard: line("Vous allez faire de la peine à Gérard.", "You are going to make Gérard sad.", "Ça va faire de la peine à Gérard.", "This is going to make Gérard sad."),
  },
  gerard: [line("Moi ? Ça va.", "Me? I’m fine."), line("On ne m’a rien demandé, à moi.", "Nobody asked me."), line("Je la rentre. Elle ressort tous les matins.", "I’ll take it in. It gets out every morning.")],
  closing: line("On ferme.", "Closing time."),
  bowl: line("C’est pour le chat. Il n’a signé aucun papier.", "This is for the cat. It hasn’t signed anything."),
  lights: line("L’éclairage a un détecteur de mouvement. Il croit qu’il n’y a plus personne.", "The lights have a motion sensor. It thinks everybody has left."),
  lightsAsk: line("On reste dans le noir ?", "Shall we stay in the dark?"),
  lightsState: line("On peut aussi rester dans le noir.", "Staying in the dark is also possible."),
  lightsTake: line("Rester", "Stay"),
  lightsLeave: line("Rallumer", "Lights on"),
  notMine: line("Les questions qui suivent ne sont pas de moi.", "The questions that follow are not mine."),
  lightsBack: line("Ah, il y a quelqu’un.", "Ah, somebody is there."),
}

export const DARK = {
  already: line("C’était déjà commencé.", "It had already begun."),
  eyes: line("Appuyer, longtemps, pour ouvrir les yeux.", "Press and hold, to open the eyes."),
  born: line("Personne ne demande avant.", "Nobody asks beforehand."),
  name: line("Ensuite, on reçoit un nom.", "Then a name is given."),
  nameless: line("Je ne sais pas ce qu’il y a écrit dessus. Je ne demande pas.", "I don’t know what is written on it. I’m not asking."),
  nameKept: line("On peut le garder. On peut en changer.", "It can be kept. It can be changed."),
  read: line("Ne lisez pas cette phrase.", "Do not read this sentence.", "Ne pas lire cette phrase.", "Not to be read."),
  late: line("Trop tard. La langue non plus n’attend pas de réponse.", "Too late. Language doesn’t wait for an answer either."),
  snow: line("Ne pensez pas à la neige.", "Do not think of snow.", "Ne pas penser à la neige.", "No thinking of snow."),
  time: line("Le temps passe sans demander.", "Time goes by without asking."),
  timeHold: line("On peut le retenir. Appuyer.", "It can be held back. Press."),
  timeSlips: line("Pas longtemps.", "Not for long."),
  stone: line("Et puis il y a tous les oui qu’on a dits par fatigue.", "And then there is every yes that was only tiredness."),
  push: line("Ça se pousse.", "It can be pushed."),
  slipped: line("Tout le monde connaît la suite.", "Everybody knows what comes next."),
  takeBack: line("Ceux-là, on peut les reprendre. Même longtemps après.", "Those can be taken back. Even long after."),
  noPush: line("On peut aussi ne pas pousser.", "It is also possible not to push."),
  happy: line("On dit qu’il faut l’imaginer heureux. On peut aussi l’imaginer assis.", "They say one must imagine him happy. One may also imagine him sitting down."),
  silence: line("Un silence n’est pas un oui. Il ne l’a jamais été.", "Silence is not a yes. It never was."),
  hatch: line("Oui, oui, voilà. On ouvre.", "Yes, yes, all right. We’re opening."),
  branches: line("À chaque réponse, le monde est peut-être parti des deux côtés.", "At every answer, the world may have gone both ways."),
  branchYes: line("Là-bas, c’était non. Il y fait beau aussi.", "Over there, it was no. The weather is fine there too."),
  branchNo: line("Là-bas, c’était oui. Il y fait beau aussi.", "Over there, it was yes. The weather is fine there too."),
  branchSilence: line("Là-bas, il y a eu une réponse.", "Over there, there was an answer."),
  end: line("La fin ne demandera pas non plus.", "The end won’t ask either."),
  nobody: line("Plus personne ne demande rien.", "Nobody is asking for anything any more."),
  left: line("Alors, à quoi dire oui ?", "So what is there to say yes to?"),
  leftStated: line("Il reste de quoi dire oui.", "There are still things to say yes to."),
  search: line("Il y a des choses, dans le noir.", "There are things, in the dark."),
  joys: [
    line("le côté froid de l’oreiller", "the cold side of the pillow"),
    line("une chanson remise au début", "a song started over"),
    line("la pluie, vue de l’intérieur", "rain, seen from inside"),
    line("quelqu’un qui a gardé une place", "somebody who saved a seat"),
    line("l’odeur du pain, dehors, tôt", "the smell of bread, outside, early"),
    line("un fou rire au mauvais moment", "a laugh at the wrong moment"),
    line("la dernière page, relue", "the last page, read twice"),
    line("une fenêtre allumée tard, en face", "a window lit late, across the street"),
    line("rentrer, et poser ses clés", "coming home, and putting down the keys"),
  ],
  free: line("Ceux-là, personne ne les a demandés.", "Nobody asked for these."),
  dawn: line("Le jour se lève. Lui, il ne demande jamais.", "The sun is rising. It never asks."),
}

/** What was written on the stone: each of them was said by somebody who wanted to go home. */
export const TIRED_YES = {
  fr: ["oui, oui", "pas de souci", "comme tu veux", "ça ira", "non non, vas-y", "bon, d’accord", "si ça t’arrange", "ce n’est rien", "je m’en occupe", "ça ne me dérange pas", "une prochaine fois", "tout va bien", "oui, enfin", "avec plaisir"],
  en: ["yes, yes", "no problem", "whatever suits", "it’ll be fine", "no no, go ahead", "all right then", "if it helps", "it’s nothing", "I’ll do it", "I don’t mind", "some other time", "everything’s fine", "yes, well", "with pleasure"],
}

export const CAT = {
  turn: line("Cette fois, c’est un chat qui dit oui ou non.", "This time, a cat says yes or no."),
  help: line("Un chat est là. La main est le pointeur, le doigt, ou la touche Espace. Les flèches la déplacent. Le chat décide.", "A cat is here. The hand is the pointer, a finger, or the space bar. The arrow keys move it. The cat decides."),
  offer: {
    mouse: line("Tendez-lui la main, et ne bougez plus.", "Hold out your hand, and keep still.", "Une main tendue, qui ne bouge plus.", "A hand held out, and kept still."),
    touch: line("Touchez l’écran : une main se tend. Puis ne bougez plus.", "Touch the screen: a hand reaches out. Then keep still.", "Un doigt sur l’écran : une main se tend. Puis plus rien.", "A finger on the screen: a hand reaches out. Then nothing more."),
    keys: line("Espace tend la main. Les flèches la déplacent.", "Space holds out the hand. The arrow keys move it."),
  },
  /** What the visitor reads while the cat makes up its mind. */
  signs: {
    watching: line("Il a vu la main.", "It has seen the hand."),
    descending: line("Il descend voir.", "It is coming down to see."),
    coming: line("Il vient. Laissez-le faire.", "It is coming. Let it.", "Il vient, tout seul.", "It is coming, all by itself."),
    doubting: line("Il hésite.", "It hesitates."),
    sniffing: line("Il sent les doigts.", "It is smelling the fingers."),
    rubbing: line("C’est oui.", "It’s a yes."),
    settled: line("C’est oui. Vous pouvez le caresser.", "It’s a yes. You can stroke it.", "C’est oui. Une caresse est permise.", "It’s a yes. A caress is allowed."),
    refusing: line("C’est non. Il reste quand même.", "It’s a no. It’s staying anyway."),
    fleeing: line("Trop près, trop vite. Il se met à l’abri.", "Too close, too fast. It is taking shelter."),
    apart: line("Il préfère rester un peu plus loin.", "It would rather stay a little further away."),
  },
  tooFast: line("Trop vite. Il attend que la main se calme.", "Too fast. It is waiting for the hand to calm down."),
  poked: line("Appuyer ne l’appelle pas. Attendre, peut-être.", "Tapping does not call it. Waiting might."),
  leave: line("Le laisser tranquille", "Leave it alone"),
  goOn: line("Continuer", "Go on"),
  moods: {
    perched: line("Le chat est assis en hauteur. Il regarde ailleurs.", "The cat is sitting up high. It is looking elsewhere."),
    watching: line("Le chat regarde la main.", "The cat is looking at the hand."),
    descending: line("Le chat descend.", "The cat is coming down."),
    coming: line("Le chat s’approche, sans se presser.", "The cat is coming closer, in no hurry."),
    doubting: line("Le chat s’arrête. Il réfléchit.", "The cat has stopped. It is thinking."),
    sniffing: line("Le chat sent la main.", "The cat is smelling the hand."),
    rubbing: line("Le chat frotte sa joue contre la main.", "The cat is rubbing its cheek against the hand."),
    settled: line("Le chat s’est installé. Il ronronne.", "The cat has settled down. It is purring."),
    refusing: line("Le chat a tourné le dos. Il écoute quand même.", "The cat has turned its back. It is listening all the same."),
    fleeing: line("Le chat s’est sauvé.", "The cat has run off."),
    apart: line("Le chat s’est couché un peu plus loin.", "The cat has lain down a little further away."),
    leaving: line("Le chat s’en va.", "The cat is leaving."),
  },
}

/** The real question names the action so that a yes cannot be mistaken for permission to track. */
const followed = line("Sous un nom d’étoile, je vois quels tiroirs s’ouvrent, le temps passé dans chacun et les retours au cabinet.", "Under a star name, I can see which drawers open, how long each stays open and when a visitor comes back.")
const off = line("Sans réponse, le suivi reste désactivé.", "Without an answer, tracking stays off.")
const start = {
  ask: line("Activer le suivi de cette visite et des prochaines ?", "Turn on tracking for this visit and future visits?"),
  state: line("Le choix d’activer le suivi pour cette visite et les prochaines.", "The choice to turn on tracking for this visit and future visits."),
  yes: line("Oui, activer", "Yes, turn it on"),
  no: line("Non, sans suivi", "No, keep it off"),
  kept: off,
}

export const REAL = {
  intro: line("Une dernière question. Celle-ci change vraiment quelque chose au cabinet.", "One last question. This one really changes something in the cabinet."),
  stop: {
    why: [
      line("Le cabinet reconnaît déjà ce navigateur grâce à un numéro tiré au hasard.", "The cabinet already recognises this browser by a random number."),
      followed,
      line("Si j’arrête, le numéro et l’historique des visites sont effacés. Les visites restent comptées, sans lien entre elles.", "If I stop, the number and visit history are erased. Visits are still counted, with no link between them."),
    ],
    ask: line("Faut-il arrêter le suivi de cette visite et des prochaines ?", "Should I stop tracking this visit and future visits?"),
    state: line("Le choix d’arrêter le suivi pour cette visite et les prochaines.", "The choice to stop tracking this visit and future visits."),
    yes: line("Oui, arrêter", "Yes, stop"),
    no: line("Non, continuer", "No, continue"),
    kept: line("Sans réponse, le suivi reste actif.", "Without an answer, tracking stays on."),
  },
  start: {
    ...start,
    why: [
      line("Le suivi est désactivé. La visite est seulement comptée.", "Tracking is off. This visit is only counted."),
      line("Avec le suivi, le navigateur garde un numéro tiré au hasard.", "With tracking on, the browser keeps a random number."),
      followed,
    ],
  },
  join: {
    ...start,
    why: [
      line("Ce navigateur a quitté le registre. La visite n’est même pas comptée.", "This browser has left the register. This visit is not even counted."),
      line("Activer le suivi fait aussi revenir dans le registre. Le navigateur garde alors un numéro tiré au hasard.", "Turning on tracking also rejoins the register. The browser then keeps a random number."),
      followed,
    ],
    ask: line("Revenir dans le registre et activer le suivi ?", "Rejoin the register and turn on tracking?"),
    state: line("Le choix de revenir dans le registre et d’activer le suivi.", "The choice to rejoin the register and turn on tracking."),
  },
  leave: {
    why: [
      line("Sortir du registre arrête le suivi et le comptage. Le numéro, l’historique des visites, les réponses et les avis sont effacés.", "Leaving the register stops tracking and counting. The number, visit history, answers and opinions are erased."),
      line("Les tiroirs restent ouverts.", "All the drawers stay open."),
    ],
    ask: line("Sortir du registre ?", "Leave the register?"),
    state: line("Le choix de sortir du registre.", "The choice to leave the register."),
    yes: line("Oui, sortir", "Yes, leave"),
    no: line("Non, rester", "No, stay"),
    kept: line("Sans réponse, rien ne change.", "Without an answer, nothing changes."),
  },
  skip: line("Ne pas répondre", "Leave it unanswered"),
}

export const END = {
  no: line("Le suivi est désactivé.", "Tracking is off."),
  yes: line("Le suivi est actif.", "Tracking is on."),
  left: line("Le cabinet ne compte plus rien. Le suivi est désactivé.", "The cabinet no longer counts anything. Tracking is off."),
  silence: line("Rien ne change.", "Nothing changes."),
  noLast: line("Le chat va quelque part. Je ne regarde pas où.", "The cat is going somewhere. I’m not looking where."),
  yesLast: line("Le chat va quelque part. On fait quelques pas ensemble.", "The cat is going somewhere. We’ll walk along for a while."),
  silenceLast: line("Le chat reste là. Lui non plus n’a pas répondu.", "The cat is staying. It didn’t answer either."),
  share: line("Partager", "Share"),
  other: { absurd: line("L’autre chemin, plus sombre", "The other way, darker"), dark: line("L’autre chemin, plus bête", "The other way, sillier") },
  again: line("Tout recommencer", "Start all over"),
  back: line("Revenir au cabinet", "Back to the cabinet"),
  headline: {
    came: line("Le chat est venu.", "The cat came."),
    declined: line("Le chat a dit non.", "The cat said no."),
    apart: line("Le chat est resté plus loin.", "The cat kept its distance."),
  },
  invite: line("Personne ne l’a forcé.", "Nobody made it."),
}

export const BLIND = line("Ce navigateur ne sait pas dessiner la suite. Il y avait un chat, surtout.", "This browser cannot draw what comes next. There was a cat, mostly.")
