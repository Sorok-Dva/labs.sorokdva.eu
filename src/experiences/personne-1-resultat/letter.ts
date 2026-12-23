import { t } from "../../shared/i18n.ts"

/** The author's own words. Only the spelling was put right: they are not to be rewritten. */
const LETTER = [
  t(
    "J’ai envie de faire changer l’humanité, de faire comprendre à chacun qu’en tant qu’espèce intelligente unique, on ne peut se comporter d’une telle manière, entre les guerres, les conflits géopolitiques ou encore la destruction de notre propre planète. Peut-être sommes-nous seuls dans l’univers, peut-être pas, mais je pense qu’il est de notre devoir de sauvegarder la vie humaine. Tout ce qui se passe quotidiennement nous amène de plus en plus vite vers une destruction massive de l’Homme, est-ce réellement ça que l’Humanité souhaite ? Détruire 200 000 ans d’évolution ?",
    "I want to change humanity, to make everyone understand that, as a unique intelligent species, we cannot behave this way, between the wars, the geopolitical conflicts and even the destruction of our own planet. Maybe we are alone in the universe, maybe not, but I think it is our duty to safeguard human life. Everything that happens day after day is taking us faster and faster towards a massive destruction of humankind. Is that really what Humanity wants? To destroy 200,000 years of evolution?",
  ),
  t(
    "Nous devons arriver à surmonter tous nos problèmes et travailler en tant qu’un seul et même groupe d’individus, qui œuvre pour tout faire afin de protéger son espèce. Ça commence par devenir une civilisation de type I, et nous devons faire ça proprement. Actuellement nous sommes environ à 0,79/1 de ce premier type, mais on le fait mal, on détruit notre planète, enfin plus précisément la vie qu’il y a dessus. Ensuite il faut atteindre la civilisation de type II pour réussir à se servir de notre étoile comme source d’énergie principale. Actuellement ça peut ressembler à de la SF ou de la sorcellerie, mais il faut bien comprendre que le mode de vie tel qu’on le connaît n’a jamais été aussi sophistiqué qu’aujourd’hui, nous sommes chanceux car pendant plus de 99,99 % de l’histoire de l’humanité, la vie était complètement différente.",
    "We have to overcome all our problems and work as one single group of individuals, doing everything it can to protect its species. It starts with becoming a type I civilisation, and we must do that cleanly. Right now we are at about 0.79 out of 1 of that first type, but we are doing it badly, we are destroying our planet, or more precisely the life there is on it. Then we have to reach the type II civilisation and manage to use our star as our main source of energy. Right now it may look like science fiction or sorcery, but we have to understand that the way of life we know has never been as sophisticated as it is today. We are lucky, because for more than 99.99% of the history of humanity, life was completely different.",
  ),
  t(
    "Ce style de vie existe depuis moins de 0,01 % de l’histoire humaine, alors si nous mettons tout en œuvre et qu’on travaille tous ensemble dans un seul et même but, on sera un jour capables de travailler sur une sphère de Dyson. Une fois cela acquis, il sera temps pour nous de coloniser notre galaxie, la Voie lactée, de prendre soin de toute forme de vie en développement et de ne jamais interférer avec elle.",
    "This way of life has existed for less than 0.01% of human history, so if we give it everything and all work together towards one and the same goal, one day we will be able to work on a Dyson sphere. Once that is done, it will be time for us to colonise our galaxy, the Milky Way, to take care of every developing form of life and never to interfere with it.",
  ),
  t(
    "J’espère vraiment, et je pense que c’est le seul souhait que j’ai réellement, pas en tant qu’individu dans une société (où je pourrais souhaiter un truc bénéfique pour moi, comme devenir riche par exemple), mais en tant qu’individu appartenant à la même espèce, la plus intelligente de cette planète : je souhaite que l’Homme définisse sa voie dans les étoiles.",
    "I truly hope, and I think it is the only wish I really have, not as an individual in a society (where I could wish for something good for me, like becoming rich for example), but as an individual belonging to the same species, the most intelligent one on this planet: I wish for humankind to find its path among the stars.",
  ),
  t(
    "Pour moi ce n’est même pas une question, nous DEVONS tout faire pour voyager dans ce vaste univers qui nous paraît si vide et mort, mais qui pourrait répondre à toutes nos questions, et créer une civilisation galactique. Des milliards de planètes habitables nous attendent et nous permettraient, d’une, de définitivement sauvegarder notre espèce jusqu’à la fin de notre univers, s’il y en a une, et de créer des choses magnifiques, d’acquérir des connaissances infinies et de vivre tout ce dont on rêve aujourd’hui.",
    "To me it is not even a question, we MUST do everything to travel through this vast universe, which seems so empty and dead to us but could answer all our questions, and create a galactic civilisation. Billions of habitable planets are waiting for us. They would let us safeguard our species for good, until the end of our universe, if there is one, and create magnificent things, gain infinite knowledge and live everything we dream of today.",
  ),
  t(
    "Cela paraît utopique, et vous pouvez bien vous moquer, mais j’ai l’intime conviction qu’un jour, nous serons tout simplement maîtres de notre univers.",
    "It sounds utopian, and you are welcome to laugh, but I am deeply convinced that one day, we will quite simply be masters of our universe.",
  ),
]
const SIGNATURE = t("Moi, août 2018", "Me, August 2018")

/** What was written on the back, later. */
const BACK = [
  t(
    "Le texte peut être un peu brouillon, rempli de fautes et de mauvaises tournures de phrases, mais c’est ainsi qu’était mon ressenti en tant qu’être humain à ce moment.",
    "The text may be a little messy, full of mistakes and clumsy sentences, but that is how I felt as a human being at that moment.",
  ),
  t(
    "Je pense que cette vision n’a pas évolué depuis 3 ans, j’aspire vraiment à ce que nous, en tant qu’incommensurable précieuse vie (dont on ne prend pas assez conscience), accomplissions de grandes choses dans un futur lointain, au travers des étoiles. C’est une vision pas très terre à terre, très utopique, à la limite de la moquerie avec « c’est pas le monde des bisounours ici », mais au plus profond de moi c’est réellement ce que je nous souhaite, en tant qu’espèce intelligente et douée de conscience, de sentiments mais aussi de défauts qu’il faut savoir assumer, mais je me perds.",
    "I think this vision has not changed in 3 years. I truly long for us, as immeasurably precious life (which we are not aware enough of), to accomplish great things in a distant future, across the stars. It is not a very down-to-earth vision, very utopian, close to being laughed at with “this isn’t Care Bear land”, but deep inside me it is really what I wish for us, as an intelligent species gifted with consciousness, with feelings, but also with flaws that we must learn to own, but I am getting lost.",
  ),
]

/** Unfolds the letter over the page. */
export function showLetter(whenFolded: () => void): void {
  const dialog = document.createElement("dialog")
  dialog.className = "letter"
  dialog.ariaLabel = t("Une lettre d’août 2018", "A letter from August 2018")
  const sheet = document.createElement("article")
  const write = (text: string, className = "", parent: HTMLElement = sheet): void => {
    const paragraph = document.createElement("p")
    paragraph.className = className
    paragraph.textContent = text
    parent.append(paragraph)
  }
  for (const text of LETTER) write(text)
  write(SIGNATURE, "letter-signature")
  const back = document.createElement("footer")
  write(t("Au dos, trois ans plus tard :", "On the back, three years later:"), "letter-later", back)
  for (const text of BACK) write(text, "", back)
  const close = document.createElement("button")
  close.type = "button"
  close.className = "button"
  close.textContent = t("Replier la lettre", "Fold the letter")
  close.addEventListener("click", () => dialog.close())
  sheet.append(back, close)
  dialog.append(sheet)
  dialog.addEventListener("click", (event) => event.target === dialog && dialog.close())
  dialog.addEventListener("close", () => (dialog.remove(), whenFolded()))
  document.body.append(dialog)
  dialog.showModal()
  // Otherwise it opens at its last line, where the button is.
  dialog.tabIndex = -1
  dialog.focus()
  dialog.scrollTop = 0
}
