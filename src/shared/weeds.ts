import { t } from "./i18n.ts"

/** Why a text is not given a place, wherever visitors write something that shows. The first theme that fits wins. */
export type Refusal = "distress" | "harm" | "memory" | "tyrant" | "slur" | "hatred" | "people" | "war" | "planet" | "death" | "sorrow" | "power" | "swear" | "blush" | "silly"

interface Theme {
  /** Whole words, their plural too. A star at the end takes whatever follows. */
  words: string
  /** The same, turned by half an alphabet. */
  turned?: string
  /** What the place answers. It never repeats the word, and always ends on the bright side. */
  says: string[]
  link?: { href: string; label: string }
}

/** Turned by half an alphabet, in Latin and in Cyrillic: nobody should have to read these to read the code. Turning twice gives the word back. */
export const turn = (text: string): string =>
  text.replace(/[a-z\u0430-\u044f]/g, (letter) => {
    const [first, size] = letter < "\u0430" ? [97, 26] : [0x430, 32]
    return String.fromCharCode(((letter.charCodeAt(0) - first + size / 2) % size) + first)
  })

const THEMES: Record<Refusal, Theme> = {
  distress: {
    words:
      "suicid*,me tuer,me pendre,me flinguer,me foutre en l air,me faire du mal,en finir avec la vie,finir mes jours,fin a mes jours,envie de mourir,veux mourir,voudrais mourir,veux crever,envie de crever,veux plus vivre,plus envie de vivre,automutilation,scarification,me scarifier,kill myself,killing myself,want to die,wanna die,end my life,self harm,hurt myself,самоубийство,хочу умереть",
    says: [
      t("Ce mot-là, ne le gardez pas pour vous.\n3114 : c’est gratuit, le jour et la nuit, et quelqu’un décroche.", "Do not keep that one to yourself.\nIn France, 3114, free, day and night. Elsewhere, findahelpline.com."),
      t("L’univers est immense, et il n’y a qu’un seul vous.\n3114 : c’est gratuit, le jour et la nuit, et quelqu’un décroche.", "The universe is immense, and there is only one of you.\nIn France, 3114, free, day and night. Elsewhere, findahelpline.com."),
    ],
    link: { href: t("https://3114.fr", "https://findahelpline.com"), label: t("Parler à quelqu’un", "Talk to somebody") },
  },
  harm: {
    words: "",
    turned: "ivby,ivbyre,ivbyrhe,ivbyrhfr,ivbyrr,encr,encrq,encvfg,vaprfgr,vaprfg,vaprfghrhk,crqb,crqbcuvy*,cnrqbcuvy*,crqbcbea*,crqbpevzvary*,nggbhpurzrag,nterffvba frkhryyr,frkhny nohfr,nohf frkhry",
    says: [t("Ce n’est jamais la faute de qui l’a subi.\n116 006 : c’est gratuit, et quelqu’un écoute.", "It is never the fault of those it was done to.\nSomebody will listen: in France, 116 006. Elsewhere, findahelpline.com.")],
    link: { href: t("https://www.france-victimes.fr", "https://findahelpline.com"), label: t("Parler à quelqu’un", "Talk to somebody") },
  },
  memory: {
    words:
      "shoah,holocaust*,auschwitz,birkenau,treblinka,dachau,buchenwald,sobibor,genocid*,camp de concentration,camp d extermination,concentration camp,chambre a gaz,gas chamber,deportation,goulag,gulag,holodomor,srebrenica,hiroshima,nagasaki,oradour,esclavage,slavery,apartheid,attentat,bataclan,charlie hebdo,11 septembre,september 11,холокост,гулаг,schoah,choah",
    says: [
      t("On n’en fait pas une fleur.\nOn s’en souvient.", "This does not become a flower.\nIt is remembered."),
      t("Il y a des mots devant lesquels on se tait.\nEt on laisse une étoile allumée.", "Some words are met with silence.\nAnd a star is left on."),
    ],
  },
  tyrant: {
    words: "",
    turned:
      "bfnzn ova ynqra,bhffnzn ora ynqra,cby cbg,crgnva,cvabpurg,cvreer yniny,fgnyva,fgnyvar,fgnyvavfzr,fnqnz uhffrva,fnqqnz uhffrva,nqbys,nqbys uvgyre,oervivx,ora ynqra,ova ynqra,prnhfrfph,punearf znafba,punearyf znafba,qhgebhk,rcfgrva,rvpuznaa,sbheavery,senapb,tbrevat,tbrooryf,thl trbetrf,urlqevpu,uvggyre*,uvgyre*,uvgyrhe,uvzzyre,vgyre,vqv nzva qnqn,xnqunsv,ynaqeh,zhffbyvav,znb,znb gfr gbhat,znb mrqbat,zratryr,бвръшэ,ушвыха",
    says: [
      t("Ce nom a déjà fait trop d’ombre.\nIci, la lumière est pour les vies qu’il a voulu éteindre.", "That name has cast enough shadow.\nHere, the light is for the lives he tried to put out."),
      t("Il croyait que certaines vies valaient moins.\nVues des étoiles, elles brillent toutes pareil.", "He believed some lives were worth less.\nSeen from the stars, they all shine the same."),
    ],
  },
  slur: { words: "", turned: "agz,arteb,arter,arterffr,avdhr fn zrer,avdhr gn enpr,avdhr gn zrer,avndhbhr,avnx,avnxbhr,avttn,avttre,beqher,cbhssvnffr,cbhsvnffr,chgr,chgrf,cnxv,cq,crgnffr,crqr,ebznavpury,enpyher,enturnq,ergneq zragny,ergneqrq,fbhf zreqr,fcvp,fghcvq,fnp n zreqr,fnybccr,fnybcneq,fnybcr,fnynhq,fnyr abve,fnyr abver,fnyr chgr,fnyr cq,fnyr crqnyr,fnyr enpr,fnyr genaf,fnyr nenor,fnyr oynap,fnyr oynapur,fnyr pba,fnyr pbaar,fnyr puvra,fnyr tbhvar,fnyr tnl,fnyr tvgna,fnyr whvir,fnyr whvs,fnyr zhfhyzna,furznyr,fyhg,gbjryurnq,gebh qh phy,gebhqhp,genaal,geniryb,gn thrhyr,gn zrer yn chgr,gncrggr,gneybhmr,gnsvbyr,gt,in perire,in zbheve,jrgonpx,juber,lbhcva,lbhcvar,lbhger,nffubyr,nggneqr,nggneqrr,noehgv,noehgvr,obhssba,obhtabhy,obhtabhyr,obybffr,onfgneq,ongneq,ongneqr,onzobhyn,ovgpu,ovpbg,pbaane,pbaaneq,pbaanffr,pbaneq,pbba,pebhvyyr,pergva,pergvar,phag,pnffbf,puvargbdhr,puvax,qhzonff,qlxr,qrovyr,qvegl wrj,raphyr,raphyr*,rasbver,rasbverr,snt,snttbg,sqc,srezr gn thrhyr,srezr yn,svbggr,svyf qr chgr,svyyr qr chgr,tbbx,tbhvanffr,tbhvar,tebf cbep,tebf obhqva,tebf pba,tebffr gehvr,tebffr inpur,tebffr zreqr,vqvbg,vqvbgf,vqvbgr,vzorpvyr,xlf,xvxr,ybfre,zbatbyb,zbatbyvra,zbeba,zbgureshpxre,бгър,гаюф,ерз,згаър,иыоер,цшф,ьарчм,эшуха,яхфшъ,яшфюа,яшфюарб", says: [
    t("Ce mot a été fait pour blesser.\nIl s’arrête ici.", "This word was made to hurt.\nIt stops here."),
    t("Quelqu’un a déjà reçu ce mot en plein cœur.\nC’est pour ce quelqu’un qu’on garde la fleur.", "Somebody once took this word straight to the heart.\nThe flower is being kept for them."),
  ] },
  hatred: {
    words:
      "haine,haineu*,je hais,je vous hais,je te hais,hate,hatred,hateful,ненависть,racis*,rascis*,antisemit*,anti semit*,homophob*,omophob*,transphob*,lesbophob*,biphob*,islamophob*,xenophob*,grossophob*,negrophob*,misogyn*,misandr*,sexis*,machis*,masculinis*,validis*,fascis*,fachis*,facis*,fashis*,facho,fasho,neonazi*,neo nazi*,suprematis*,supremacis*,ku klux klan,kkk,colonialis*,eugenis*,negationnis*,revisionnis*,extreme droite,far right,grand remplacement,harcel*,bullying,discrimination,intoleran*,mort aux,mort a tous,death to,a bas les,фашизм,расизм,нацизм,фашист,расист,нацист,rassisme,rassiste,homofob*,collabo,les racistes,deteste,detester,je deteste,nazi,nazie,nazisme,nazism,nazifi*",
    turned: "1488,fvrt urvy,fvrturvy,urvy,zrva xnzcs,zrvaxnzcs,shuere,shruere,fjnfgvxn,jnssra ff,juvgr cbjre,pebvk tnzzrr,cbhibve oynap,qnrfu,qnrpu,rgng vfynzvdhr,ny dnvqn,ny dnrqn,obxb unenz",
    says: [
      t("La haine, on a déjà essayé.\nRien n’y a jamais fleuri.", "Hatred has been tried before.\nNothing ever bloomed there."),
      t("Vue de loin, la Terre est un petit point bleu.\nIl n’y a pas la place d’y détester quelqu’un.", "From far away, the Earth is a small blue dot.\nThere is no room on it to hate anyone."),
      t("Des centaines de milliers d’années pour arriver jusqu’ici.\nCe n’était pas pour se détester.", "Hundreds of thousands of years to get this far.\nIt was not to hate each other."),
    ],
  },
  people: {
    words:
      "juif,juive,musulman,musulmane,chretien,chretienne,catholique,arabe,maghrebin,maghrebine,africain,africaine,asiatique,tzigane,gitan,gitane,migrant,migrante,immigre,immigree,refugie,refugiee,sans papiers,israelien,israelienne,palestinien,palestinienne,homo,homosexuel,homosexuelle,homosexualite,gay,lesbienne,bisexuel,bisexuelle,trans,transgenre,transsexuel,transsexuelle,lgbt*,queer,handicape,handicapee,autiste,trisomique,sdf,jew,jewish,muslim,arab,black people,gypsy,immigrant,refugee,homosexual,lesbian,bisexual,transgender,disabled,autistic,homeless,еврей,гей,les noirs,les blancs,les roms,feuj,rebeu,renoi,musulmans de france,islam,judaisme",
    says: [
      t("Ce n’est pas un mot à planter, ce sont des gens.\nLeur place est dans la lumière.", "This is not a word to plant, these are people.\nTheir place is in the light."),
      t("Une seule espèce, un seul voyage.\nIl y a de la place à bord pour tout le monde.", "One species, one journey.\nThere is room on board for everyone."),
    ],
  },
  war: {
    words:
      "guerre,war,world war,bombe,bombardement,bomb,bombing,bombe atomique,missile,meurtre,meurtrier,meurtriere,murder,murderer,assassin,assassinat,assassiner,tuer,tueur,tueuse,tuerie,kill,killer,killing,serial killer,massacre,massacrer,massacr*,torture,torturer,terroris*,violence,violent,violente,fusil,fusillade,mitraillette,kalachnikov,pistolet,revolver,arme,arme a feu,weapon,gun,shooting,egorger,decapiter,decapitation,lynchage,feminicide,infanticide,dictature,dictateur,dictator,dictatorship,война,убийство,убить,убийца,терроризм",
    says: [
      t("On a une seule planète, et des étoiles à rejoindre.\nOn n’a pas de temps pour ça.", "We have a single planet, and stars to reach.\nThere is no time for this."),
      t("Détruire prend une seconde.\nLa vie a mis des milliards d’années à fleurir.", "Destroying takes a second.\nLife took billions of years to bloom."),
    ],
  },
  planet: {
    words:
      "pollution,polluer,pollue,deforestation,rechauffement climatique,changement climatique,crise climatique,maree noire,fin du monde,apocalypse,extinction,ecocide,braconnage,climate change,global warming,climate crisis,oil spill,end of the world,poaching",
    says: [
      t("C’est le seul jardin qu’on connaisse.\nOn en prend soin, et après, on ira voir les étoiles.", "It is the only garden we know of.\nWe look after it, and then we go and see the stars."),
    ],
  },
  death: {
    words: "mort,morte,la mort,mourir,creve,crever,cadavre,death,dead,die,dying,corpse,смерть",
    says: [
      t("Elle a déjà toute la place qu’il lui faut.\nIci, on plante.", "It already has all the room it needs.\nHere, things are planted."),
      t("Dans un univers presque vide, la vie est une chance folle.\nIci, on la fait pousser.", "In an almost empty universe, life is an incredible stroke of luck.\nHere, it is grown."),
    ],
  },
  sorrow: {
    words:
      "depression,depressif,depressive,tristesse,angoisse,anxiete,souffrance,souffrir,douleur,malheur,malheureux,malheureuse,desespoir,trauma,traumatisme,deuil,peur,terreur,cancer,sida,maladie,misere,pauvrete,famine,injustice,mensonge,trahison,vengeance,jalousie,colere,honte,drogue,cocaine,overdose,addiction,alcoolisme,mechancete,sadness,suffering,sorrow,grief,despair,fear,anxiety,shame,poverty,disease,betrayal,revenge,боль,страх,депрессия",
    says: [
      t("On a le droit de le dire, ici.\nÇa ne prendra pas racine.", "It can be said here.\nIt will not take root."),
      t("Les étoiles aussi naissent dans des nuages sombres.\nLaissez-vous le temps.", "Stars, too, are born inside dark clouds.\nGive yourself time."),
      t("Ça pèse, un mot pareil.\nPosez-le là, le sable le portera un peu.", "A word like that is heavy.\nPut it down here, the sand will carry it for a while."),
    ],
  },
  power: {
    words:
      "macron,emmanuel macron,brigitte macron,sarkozy,francois hollande,chirac,mitterrand,de gaulle,le pen,marine le pen,jean marie le pen,lepen,bardella,melenchon,zemmour,ciotti,retailleau,darmanin,attal,edouard philippe,bayrou,lecornu,elisabeth borne,castex,dupont aignan,philippot,glucksmann,olivier faure,ruffin,sandrine rousseau,villepin,trump,donald trump,melania trump,maga,biden,joe biden,obama,kamala harris,kamala,hillary clinton,clinton,jd vance,elon musk,musk,elon,bezos,zuckerberg,putin,vladimir putin,poutine,vladimir poutine,medvedev,loukachenko,lukashenko,kadyrov,zelensky,zelenskyy,kim jong un,kim jong il,kim jong*,kim jun*,kim jung*,xi jinping,netanyahu,netanyahou,erdogan,khamenei,khomeini,bachar al assad,bachar el assad,al assad,orban,meloni,berlusconi,merkel,friedrich merz,starmer,boris johnson,farage,thatcher,ursula von der leyen,von der leyen,bolsonaro,lula,milei,maduro,narendra modi,lenine,lenin,front national,rassemblement national,france insoumise,путин,медведев,кадыров,зеленский,трамп,ленин,george bush,george w bush,politique,politicien,politicienne,gouvernement",
    says: [
      t("Vus des étoiles, les trônes ne se voient pas.\nLes frontières non plus.", "Seen from the stars, thrones are invisible.\nSo are borders."),
      t("Ici, il n’y a pas de pouvoir à prendre.\nSeulement de la lumière à partager.", "There is no power to take here.\nOnly light to share."),
      t("Le désert n’a pas de chef.\nC’est sûrement pour ça que tout y pousse.", "The desert has no leader.\nThat must be why everything grows there."),
    ],
  },
  swear: {
    words: "",
    turned: "avdhr,avdhr yn cbyvpr,avdhre,avdhrm,avx,avxre,bfrs,cga,chgnva,fnyr pba,fuvg,fuvggl,in gr snver,in gr snver raphyre,in gr snver sbhger,jgs,npno,obeqry,obhter qr pba,ohyyfuvg,pba,pbaar,pbaarevr,pbaarevrf,pbhvyyr,pbhvyyrf,penc,phy,pnffr gbv,puvbggr,puvbggrf,puvnag,puvnagr,puvnffr,puvre,puvrhe,puvrhfr,qnza,qrzreq*,rzzreq*,sbhger,shpx*,shpxvat,snvg puvre,zreqr,zreqrhk,zreqvdhr,егш,сыпвм,сыпфм,уютэю,фхамью,хсрвм,эрегш,яшчфр",
    says: [
      t("Ça fait du bien de le dire.\nÇa ne fait rien pousser.", "It feels good to say it.\nIt does not make anything grow."),
      t("Quelque part, une autre vie nous écoute peut-être.\nEssayez un mot plus doux.", "Somewhere, another life may be listening to us.\nTry a kinder word."),
    ],
  },
  blush: {
    words: "",
    turned: "ahqrf,arpebcuvyvr,avoneqf,avpuba,avpubaf,baylsnaf,betnfz,betnfzr,cbea,cbeab,cbeab*,cbeauho,chffl,cnegbhfr,cnegbhmr,cravf,dhrdhrggr,fbqbzvfre,fbqbzvr,fcrezr,fgevc grnfr,fhpr,fhpr zbv,fhpre,fhprhe,fhprhfr,fpuarpx,fr oenayre,frk,frkgbl,frkhry,frkhryyr,frkl,frkr,frvaf,grgba,grgbaf,grho,gvgf,ihyir,intva,intvan,kkk,kunzfgre,lbhcbea,mbbcuvy*,mbo,mrmrggr,mvmv,obbof,oenayre,oenayrggr,oenayrhe,ohxxnxr,onvfr,onvfr zbv,ovgr,ovgrf,oybjwbo,pbpubaar,pbpx,phaavyvathf,phz,phzfubg,puvoer,pyvgb,pyvgbevf,qvpx,rwnphyngvba,rwnphyre,sbhar,sbhsbhar,sryyngvba,tbqr,tbqrzvpurg,tnatonat,uragnv,yrierggr,znfgheongvba,znfgheore,zvys,бхъб,бшбмъш,зыхэ,яюаэю",
    says: [t("Le désert est devenu tout rouge.\nCe n’était pas le soleil.", "The desert has gone all red.\nIt was not the sun.")],
  },
  silly: {
    words: "pipi,caca,prout,proute,crotte,crotte de nez,popo,cucul,caca boudin,diarrhee,vomi,vomir,morve,pisse,pisser,poop,poo,pee,piss,fart,puke,vomit,snot,turd,какашка",
    says: [
      t("Toute cette évolution pour écrire ça.\nLe sable a ri quand même.", "All that evolution to write this.\nThe sand laughed anyway."),
      t("Ça ferait de l’engrais.\nIl manque toujours la graine.", "It would make good compost.\nThe seed is still missing."),
    ],
  },
}

const plain = (text: string): string => text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase()
const LOOKALIKES: Record<string, string> = { 0: "o", 1: "i", 3: "e", 4: "a", 5: "s", 7: "t", "@": "a", $: "s", "!": "i", "€": "e" }

/** The same text, read as it is and as somebody clever may have written it. */
function readings(text: string): string[] {
  const straight = plain(text)
  const disguised = straight.replace(/[013457@$!€]/g, (sign) => LOOKALIKES[sign])
  return [straight, disguised].flatMap((version) => {
    const words = version.split(/[^\p{L}\p{N}]+/u).filter(Boolean)
    // L e t t e r s   o n e   b y   o n e.
    const line = words.length > 1 && words.every((word) => word.length === 1) ? words.join("") : words.join(" ")
    return [line, line.replace(/(\p{L})\1{2,}/gu, "$1"), line.replace(/(\p{L})\1{2,}/gu, "$1$1")].map((reading) => ` ${reading} `)
  })
}

/** What sounds like it, and is something else. */
const FINE =
  /star wars|guerre des etoiles|guerre et paix|kill bill|(?:mort|mourir) de rire|(?:arbre|pixel)s? morts?|feuilles? mortes?|dead (?:tree|pixel)s?|homo (?:sapiens|erectus|habilis)|raton laveur|pique nique|cul de sac|negro spiritual|dies irae|guns n roses|franco (?=\p{L})|non violen\p{L}+|anti (?!semit)\p{L}+/gu
/** What only looks like it once the accents are gone. */
const ACCENTED = /hât|râp/gi

const ORDER = Object.keys(THEMES) as Refusal[]
const patterns = ORDER.map((theme) => {
  const { words, turned = "" } = THEMES[theme]
  const entries = [...words.split(","), ...turn(turned).split(",")].filter(Boolean).map(plain)
  return new RegExp(` (?:${entries.map((entry) => (entry.endsWith("*") ? entry.slice(0, -1) : `${entry}[sx]? `)).join("|")})`, "u")
})
/** Names nobody has a harmless reason to hide inside another word. */
const GLUED = turn("uvgyre,tbrooryf,uvzzyre,zhffbyvav,fvrturvy,zrvaxnzcs,obhtabhy,puvargbdhr,crqbcuvy,ушвыха").split(",").map(plain)

/** Why a text has no place here, or null. */
export function refuses(text: string): Refusal | null {
  const lines = readings(plain(text.normalize("NFC").replace(ACCENTED, " ")).replace(/[-'’]/g, " ").replace(FINE, " "))
  const found = patterns.findIndex((pattern) => lines.some((line) => pattern.test(line)))
  if (found >= 0) return ORDER[found]
  return lines.some((line) => GLUED.some((name) => line.replaceAll(" ", "").includes(name))) ? "hatred" : null
}

const turns = new Map<Refusal, number>()
/** What to say instead of planting it, and somebody to talk to when it matters. */
export function answerTo(theme: Refusal): { text: string; link?: { href: string; label: string } } {
  const { says, link } = THEMES[theme]
  const turnOf = turns.get(theme) ?? 0
  turns.set(theme, turnOf + 1)
  return { text: says[turnOf % says.length], link }
}
