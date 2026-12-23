import * as THREE from "three"
import { t } from "../../../shared/i18n.ts"
import { createWoodTexture } from "../../../hub/textures.ts"
import { clamp, smoothstep } from "../../../shared/math.ts"
import { createRandom } from "../../../shared/random.ts"
import { ball, box, grain, mould, paint, placeAt, rod, slab, tube, turned, type Vec, World } from "../kit.ts"
import { type Context, type Name, name, type PlaceModule } from "../places.ts"

const [LEFT, RIGHT, BACK, FRONT, TOP] = [-5.3, 5.3, -2.7, 4.6, 4.75]
const isDay = (): boolean => {
  const hour = new Date().getHours()
  return hour >= 8 && hour < 19
}

const isNight = (): boolean => !isDay()
const clockTime = (): string => new Date().toLocaleTimeString(t("fr-FR", "en-GB"), { hour: "2-digit", minute: "2-digit" })
const MEMORY = { isMemory: true }

const names: readonly Name[] = [
  name("door", t("porte,sortie,entrée,seuil,serrure,poignée", "door,exit,entrance,doorstep,lock,handle"), t("Une lumière passe sous la porte. Elle s’interrompt deux fois, comme si deux pattes traversaient le couloir.", "Light comes in under the door. It breaks off twice, as if two paws were crossing the corridor."), { ...MEMORY, door: { to: "desert", kind: "picture", size: [1.06, 2.5], at: [0, 1.29, -0.01], needs: "key" } }),
  name("window", t("fenêtre,rideau,vitre,volet", "window,curtain,shutter"), t("Dehors, il fait toujours nuit. Ça arrange le télescope.", "It is always night out there. The telescope does not mind."), { door: { to: "roofs", kind: "picture", size: [1.6, 2.15], at: [0, 0, -0.3] } }),
  name("clock", t("horloge,montre,heure,pendule", "clock,watch,time"), () => (isNight() ? t(`Elle est à l’heure : ${clockTime()}. Quelqu’un devrait peut-être aller dormir.`, `It is right: ${clockTime()}. Maybe somebody should go to bed.`) : t(`Elle est à l’heure : ${clockTime()}.`, `It is right: ${clockTime()}.`))),
  name("picture", t("tableau,peinture,toile,paysage", "painting,picture,canvas,landscape"), t("Un bateau flotte entre des îles. Le peintre a pris le temps de dessiner le dos du cadre sur une île minuscule.", "A boat floats between islands. The painter took the time to draw the back of the frame on a tiny island."), { ...MEMORY, door: { to: "sea", kind: "picture", size: [1.5, 1] } }),
  name("desk", t("bureau,table,tiroir", "desk,table,drawer"), t("Une touche de clavier, un billet plié en quatre et de la poussière partout, sauf sous les deux pieds de l’écran.", "A keyboard key, a ticket folded in four and dust everywhere, except under the two feet of the screen."), MEMORY),
  name("chair", t("chaise,fauteuil,siège", "chair,seat"), t("Elle est prise.", "It is taken.")),
  name("cup", t("tasse,café,thé,mug", "cup,coffee,tea,mug"), t("Elle a refroidi pendant que quelqu’un cherchait autre chose.", "It went cold while somebody was looking for something else.")),
  name("screen", t("écran,ordinateur,ordi,moniteur,pc", "screen,computer,monitor,laptop,pc"), t("Il est allumé. Il cherche la même chose que vous.", "It is on. It is looking for the same thing as you."), { door: { to: "screen", kind: "picture", size: [1.74, 0.98], at: [0, 0.86, 0.0265] } }),
  name("keyboard", t("clavier,touches", "keyboard,keys"), (word) => t(`On vient d’y écrire « ${word} ».`, `Somebody has just typed “${word}” on it.`)),
  name("mouse", t("souris", "mouse"), t("Encore tiède.", "Still warm.")),
  name("headphones", t("casque,écouteurs,musique", "headphones,earphones,music"), t("Dans l’oreille gauche, un concert. Dans la droite, deux micros se disputent le silence entre les morceaux.", "In the left ear, a concert. In the right, two microphones fight over the silence between songs."), { ...MEMORY, door: { to: "stage", kind: "dark", at: [-0.286, 0.16, 0], away: [-0.8, 0.1, 0.6], near: 0.09 } }),
  name("guitar", t("guitare,ampli,accord,instrument", "guitar,amp,chord,instrument"), t("Une corde a été remplacée par un fil transparent. Quand on la pince, la box se rallume.", "One string has been replaced with a clear thread. Pluck it, and the router comes back on."), { ...MEMORY, door: { to: "guitar", kind: "dark", at: [0, 0.545, 0.075], near: 0.07 } }),
  name("liightman", "Liightman,lightman,liight,signature", t("Le premier i perd son point. Le deuxième aussi. Les deux points descendent du bureau et filent sous la porte.", "The first i loses its dot. So does the second. Both dots climb down from the desk and slip away under the door."), MEMORY),
  name("mirror", t("miroir,glace,reflet,visage", "mirror,reflection,face"), t("Il y a un visage dedans, éclairé par en dessous.", "There is a face in it, lit from below."), { door: { to: "head", kind: "dark", at: [-0.082, 0.023, 0.005], near: 0.05 } }),
  name("coat", t("manteau,veste", "coat,jacket"), t("Il est à votre taille. C’est curieux.", "It is your size. How odd.")),
  name("light", t("lampe,lumière,ampoule,interrupteur", "lamp,light,bulb,switch"), t("L’interrupteur ne répond pas. La lampe, c’est votre recherche.", "The switch does nothing. The lamp is your search."), { ...MEMORY, door: { to: "bulb", kind: "glass" } }),
  name("bed", t("lit,oreiller,couette,matelas", "bed,pillow,blanket,mattress"), t("Il est défait. Dessous, il y a juste la place pour un enfant.", "It is unmade. Underneath, there is just enough room for a child."), { ...MEMORY, door: { to: "bed", kind: "dark", at: [0.35, 0.11, 0.62], away: [0.05, 0.12, 1], near: 0.16 } }),
  name("cat", t("chat,Lyra,chatte,minou", "cat,Lyra,kitty,kitten"), t("Quelque chose de tiède marche sur le clavier. Dans la barre de recherche, il reste quatre lettres. Lyra.", "Something warm is walking on the keyboard. Four letters are left in the search bar. Lyra."), MEMORY),
  name("suitcase", t("valise,bagage,sac", "suitcase,luggage,bag"), t("Elle a connu deux sortes de départs.", "It has known two kinds of departures."), { ...MEMORY, door: { to: "white", kind: "dark", at: [0, 0.52, 0.22], near: 0.1 } }),
  name("lab", t("maquette,lab,labs", "scale model,lab,labs"), t("Sur la table, un modèle réduit de la pièce. Dans le modèle, un écran affiche la table.", "On the table, a scale model of the room. In the model, a screen shows the table."), { ...MEMORY, door: { to: "room", kind: "picture", size: [0.5, 0.29], at: [0, 0.985, 0.17] } }),
  name("floor", t("tapis,sol,parquet,plancher", "rug,floor,carpet"), t("Un câble a été tiré sous le tapis. Des grains blancs craquent sous la semelle.", "A cable has been pulled under the rug. White grains crunch underfoot."), MEMORY),
  name("key", t("clé,clef", "key"), t("La clé est dans la serrure, du côté de la pièce.", "The key is in the lock, on this side of the door.")),
  name("somebody", t("personne,quelqu'un,quelqu’un,toi,moi,vous", "nobody,somebody,someone,anybody,you,me"), t("1 résultat. De l’autre côté du verre, quelqu’un vient de taper exactement la même chose.", "1 result. On the other side of the glass, somebody has just typed exactly the same thing."), { isVague: true }),
  name("wall", t("mur,plafond,guirlande,alphabet", "wall,ceiling,fairy lights,alphabet"), t("La peinture s’écaille autour d’un cadre. Quelqu’un a aussi écrit l’alphabet au crayon.", "The paint is flaking around a frame. Somebody also wrote the alphabet in pencil."), { ...MEMORY, isVague: true }),
]

/** Somebody signed on the desk. The dots of the two i’s are not drawn: they are not that kind of dots. */
const SIGNATURE = "M-49 -18V16H-39M-34 0V16M-27 0V16M-13 2C-21 -2 -21 12 -14 11C-12 11 -12 6 -12 0V18C-12 26 -20 25 -20 21M-7 -18V16M-7 4C-5 -3 2 -2 2 5V16M8 -12V11C8 15 10 16 13 15M4 -1H13M17 16V0M17 4C19 -2 24 -1 24 5V16M24 5C26 -2 31 -1 31 5V16M41 3C35 -2 33 16 40 15C42 14 42 6 42 1V16M46 16V0M46 4C47 -1 51 -1 51 5V16M-49 26C-20 20 20 32 51 22"

/** The dark room, as a set seen from the front. */
function build(context: Context): World {
  const world = new World()
  Object.assign(world.view, { fov: 33, wide: 1.62, tall: 0.86, near: 0.02, far: 80 })
  world.view.position.set(0.35, 2.75, 10.6)
  world.view.target.set(0, 2.15, -1)
  world.view.entry = { position: world.view.position.clone(), target: world.view.target.clone() }
  const wood = createWoodTexture()
  const plaster = grain(3, 70, 5)
  const cloth = grain(8, 30, 6, true)
  const paper = grain(5, 26, 2)
  const repeated = (texture: THREE.Texture, x: number, y: number): THREE.Texture => {
    const copy = texture.clone()
    copy.wrapS = copy.wrapT = THREE.MirroredRepeatWrapping
    copy.repeat.set(x, y)
    copy.needsUpdate = true
    return copy
  }

  // The set

  const wallColor = 0x55685f
  const hole: [number, number][] = [[-4.05, 1.55], [-2.55, 1.55], [-2.55, 3.6], [-4.05, 3.6]]
  world.set(slab([[LEFT, 0], [RIGHT, 0], [RIGHT, TOP], [LEFT, TOP]], 0.25, 0, [hole]), { color: wallColor, bump: plaster, bumpScale: 0.6, roughness: 0.95 }, [0, 0, BACK - 0.25])
  world.set(new THREE.PlaneGeometry(FRONT - BACK, TOP), { color: wallColor, bump: plaster, bumpScale: 0.6, roughness: 0.95 }, [LEFT, TOP / 2, (FRONT + BACK) / 2], [0, Math.PI / 2, 0])
  world.set(new THREE.PlaneGeometry(FRONT - BACK, TOP), { color: wallColor, bump: plaster, bumpScale: 0.6, roughness: 0.95 }, [RIGHT, TOP / 2, (FRONT + BACK) / 2], [0, -Math.PI / 2, 0])
  const boards = 15
  const random = createRandom(7)
  for (let i = 0; i < boards; i++) {
    const width = (RIGHT - LEFT) / boards
    const map = repeated(wood, 1.4, 0.12)
    map.offset.set(random(), random())
    map.rotation = Math.PI / 2
    world.set(box(width - 0.012, 0.06, FRONT - BACK, 0.008), { color: new THREE.Color(0xa87a55).multiplyScalar(0.75 + random() * 0.4), map, roughness: 0.62 }, [LEFT + (i + 0.5) * width, -0.03, (FRONT + BACK) / 2])
  }
  world.set(box(RIGHT - LEFT, 0.2, 0.05), { color: 0xcfc6ae, roughness: 0.6 }, [0, 0.1, BACK + 0.025])
  world.set(box(RIGHT - LEFT, 0.12, 0.14, 0.05), { color: 0xcfc6ae, roughness: 0.6 }, [0, TOP - 0.06, BACK + 0.06])
  for (const side of [LEFT + 0.025, RIGHT - 0.025]) world.set(box(0.05, 0.2, FRONT - BACK), { color: 0xcfc6ae, roughness: 0.6 }, [side, 0.1, (FRONT + BACK) / 2])

  // Light that is always on, and only shows on what has been found

  world.scene.add(new THREE.HemisphereLight(0xffe3b0, 0x2a2018, 0.55))
  const sun = new THREE.SpotLight(0xffd9a0, 105, 18, 0.62, 0.65, 1.7)
  sun.position.set(-1.6, 5.6, 5.2)
  sun.target.position.set(0.3, 1.2, -1.6)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.bias = -0.0006
  sun.shadow.normalBias = 0.02
  sun.shadow.radius = 5
  world.scene.add(sun, sun.target)
  const back = new THREE.DirectionalLight(0x86a4ff, 0.5)
  back.position.set(6, 5, 3)
  world.scene.add(back)

  // Things on the walls

  // Until the window is named, the wall has no hole.
  const blind = world.set(new THREE.BoxGeometry(1.5, 2.05, 0.25), { color: wallColor, bump: plaster, bumpScale: 0.6, roughness: 0.95 }, [-3.3, 2.575, BACK - 0.125])
  const pane = world.thing("window", { at: [-3.3, 2.575, BACK], pool: 2, reach: 1.9, anchor: [0, -1.28, 0.3], heart: [0, 0, 0.1] })
  pane.add(new THREE.PlaneGeometry(1.6, 2.15), { color: 0, emissive: 0xffffff, emissiveMap: context.pictureOf("roofs"), isInkless: true }, [0, 0, -0.3])
  const painted = { color: 0xe9dfc8, roughness: 0.5 }
  for (const x of [-0.72, 0.72]) pane.add(box(0.07, 2.05, 0.1), painted, [x, 0, 0])
  for (const y of [-0.99, 0.99]) pane.add(box(1.5, 0.07, 0.1), painted, [0, y, 0])
  const casements = [-1, 1].map((side) => {
    const casement = new THREE.Group()
    casement.position.set(side * 0.69, 0, 0.03)
    pane.group.add(casement)
    for (const x of [-0.035, -0.66]) pane.add(box(0.06, 1.92, 0.05), painted, [side * x, 0, 0], [0, 0, 0], casement)
    for (const y of [-0.93, 0.1, 0.93]) pane.add(box(0.66, y === 0.1 ? 0.04 : 0.06, 0.05), painted, [side * -0.345, y, 0], [0, 0, 0], casement)
    return { casement, side }
  })
  pane.add(box(1.75, 0.06, 0.3), { color: 0xe9dfc8, roughness: 0.5 }, [0, -1.06, 0.08])
  pane.add(rod(0.022, 0.022, 2.5), { color: 0xc9a45a, metalness: 0.9, roughness: 0.3 }, [0, 1.24, 0.17], [0, 0, Math.PI / 2])
  for (const side of [-1, 1]) {
    pane.add(ball(0.05), { color: 0xc9a45a, metalness: 0.9, roughness: 0.3 }, [side * 1.27, 1.24, 0.17])
    const curtain = mould(new THREE.PlaneGeometry(0.62, 2.5, 60, 30), (p) => {
      const fall = (1.25 - p.y) / 2.5
      const gather = 1 - 0.42 * Math.exp(-(((fall - 0.6) * 4) ** 2))
      p.x = p.x * gather + side * (1 - gather) * 0.45
      p.z = Math.sin(p.x * 46 + fall * 2) * 0.045 * (0.6 + fall * 0.6)
    })
    pane.add(curtain, { color: 0xa8432f, bump: cloth, bumpScale: 0.6, roughness: 1, isDoubleSided: true }, [side * 0.86, -0.02, 0.17])
    pane.add(new THREE.TorusGeometry(0.17, 0.016, 8, 30), { color: 0xc9a45a, metalness: 0.7, roughness: 0.4 }, [side * 1.03, -0.27, 0.17], [Math.PI / 2, 0, 0])
  }
  const moonlight = new THREE.SpotLight(0x8fb0ff, 0, 16, 0.3, 0.3, 1)
  moonlight.position.set(-6.4, 6.4, -7.5)
  moonlight.target.position.set(-1.7, 0, 1)
  moonlight.castShadow = true
  moonlight.shadow.mapSize.set(1024, 1024)
  moonlight.shadow.bias = -0.001
  world.scene.add(moonlight, moonlight.target)
  pane.update = (_, __, lit) => {
    blind.visible = lit < 0.02
    moonlight.intensity = lit * 26
    for (const { casement, side } of casements) casement.rotation.y = side * -1.9 * swing(pane.opening)
  }

  const clock = world.thing("clock", { at: [-1.62, 3.5, BACK], pool: 1.5, reach: 0.7, anchor: [0, -0.52, 0.1] })
  const dial = paint(512, 512, (c) => {
    c.fillStyle = "#f2e9d2"
    c.fillRect(0, 0, 512, 512)
    c.translate(256, 256)
    c.fillStyle = "#241d15"
    for (let i = 0; i < 60; i++) {
      c.save()
      c.rotate((i / 60) * Math.PI * 2)
      c.fillRect(i % 5 ? -1.5 : -5, -226, i % 5 ? 3 : 10, i % 5 ? 14 : 40)
      c.restore()
    }
    c.font = "500 26px 'Space Grotesk Variable', sans-serif"
    c.textAlign = "center"
    c.fillText("42", 0, 96)
  })
  clock.add(rod(0.37, 0.37, 0.05, 64), { color: 0xffffff, map: dial, roughness: 0.7 }, [0, 0, 0.05], [Math.PI / 2, 0, 0])
  clock.add(new THREE.TorusGeometry(0.385, 0.035, 16, 80), { color: 0x2d2622, roughness: 0.35, metalness: 0.4 }, [0, 0, 0.06])
  const hands = [[0.2, 0.026], [0.3, 0.017], [0.32, 0.006]].map(([length, width], i) => {
    const pivot = new THREE.Group()
    pivot.position.z = 0.085 + i * 0.006
    clock.group.add(pivot)
    clock.add(box(width, length + 0.05, 0.005, 0.002), { color: i === 2 ? 0xc23b22 : 0x1c1713 }, [0, length / 2 - 0.025, 0], [0, 0, 0], pivot)
    return pivot
  })
  clock.update = () => {
    const now = new Date()
    const seconds = now.getSeconds()
    const minutes = now.getMinutes() + seconds / 60
    ;[(now.getHours() + minutes / 60) / 12, minutes / 60, seconds / 60].forEach((turn, i) => (hands[i].rotation.z = -turn * Math.PI * 2))
  }

  const canvas = new THREE.Vector3(0.05, 3.62, BACK + 0.05)
  const picture = world.thing("picture", { at: canvas.toArray() as Vec, pool: 1.7, reach: 1.3, anchor: [0, -0.68, 0.1] })
  picture.add(new THREE.PlaneGeometry(1.5, 1), { color: 0, emissive: 0xffffff, emissiveMap: context.pictureOf("sea"), roughness: 0.9 })
  // The beam of the lighthouse also sweeps the room where the painting hangs.
  const beam = new THREE.SpotLight(0xffd48a, 0, 14, 0.42, 0.8, 0.9)
  beam.position.copy(canvas).add(new THREE.Vector3(-0.3, 0, 0.1))
  world.scene.add(beam, beam.target)
  picture.update = (_, time, lit) => {
    beam.intensity = context.isLit("sea", "lighthouse") ? lit * 26 * Math.max(0, Math.cos(time * 0.55)) ** 6 : 0
    beam.target.position.set(Math.sin(time * 0.55) * 9, 0.6, 3)
  }
  const molding: [number, number][] = [[0, 0], [0.13, 0], [0.13, 0.03], [0.1, 0.075], [0.055, 0.05], [0.02, 0.06], [0, 0.035]]
  for (const [x, y, turn, length] of [[0, 0.5, 0, 1.5], [0, -0.5, Math.PI, 1.5], [0.75, 0, -Math.PI / 2, 1], [-0.75, 0, Math.PI / 2, 1]]) {
    const side = mould(slab(molding.map(([a, b]) => [a, b]), length + 0.26, 0), (p) => {
      const along = p.z - (length + 0.26) / 2
      p.set(Math.sign(along) * Math.min(Math.abs(along), length / 2 + p.x), p.x, p.y)
    })
    picture.add(side, { color: 0xb98a3a, metalness: 0.75, roughness: 0.42, isDoubleSided: true, bump: paper, bumpScale: 0.5 }, [x, y, 0], [0, 0, turn])
  }

  const mirror = world.thing("mirror", { at: [1.95, 2.95, BACK + 0.04], pool: 1.7, reach: 1.1, anchor: [0, -0.88, 0.1] })
  const glass = paint(512, 768, (c) => {
    c.fillStyle = "#0b0f12"
    c.fillRect(0, 0, 512, 768)
    const lit = c.createRadialGradient(256, 640, 10, 256, 520, 420)
    lit.addColorStop(0, "rgba(190,215,240,.85)")
    lit.addColorStop(0.5, "rgba(80,105,130,.35)")
    lit.addColorStop(1, "rgba(0,0,0,0)")
    c.save()
    c.beginPath()
    c.ellipse(256, 380, 104, 140, 0, 0, 7)
    c.rect(212, 480, 88, 100)
    c.ellipse(256, 740, 250, 180, 0, 0, 7)
    c.clip()
    c.fillStyle = lit
    c.fillRect(0, 0, 512, 768)
    c.restore()
    c.fillStyle = "rgba(5,8,10,.75)"
    for (const x of [214, 298]) c.beginPath(), c.ellipse(x, 372, 21, 10, 0, 0, 7), c.fill()
    c.fillStyle = "rgba(210,230,250,.9)"
    for (const x of [216, 300]) c.fillRect(x, 373, 4, 4)
  })
  mirror.add(mould(new THREE.CircleGeometry(0.5, 64), (p) => (p.y *= 1.5)), { color: 0x111111, emissive: 0xffffff, emissiveMap: glass, glow: 0.75, roughness: 0.05, metalness: 0.9 })
  mirror.add(mould(new THREE.TorusGeometry(0.53, 0.05, 16, 90), (p) => (p.y *= 1.5)), { color: 0x7a3f22, map: repeated(wood, 3, 0.3), roughness: 0.4 }, [0, 0, 0.01])

  const wall = world.thing("wall", { at: [-1.35, 2.35, BACK + 0.012], pool: 5, reach: 1.6, anchor: [0, -0.36, 0.1] })
  const letters = paint(1024, 320, (c) => {
    c.font = "400 64px 'Space Grotesk Variable', sans-serif"
    c.textAlign = "center"
    const r = createRandom(9)
    "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("").forEach((letter, i) => {
      const row = i < 9 ? 0 : i < 18 ? 1 : 2
      const place = i - [0, 9, 18][row]
      c.save()
      c.translate(64 + place * 112 + r() * 12, 90 + row * 100)
      c.rotate((r() - 0.5) * 0.24)
      c.fillStyle = "rgba(24,20,16,.86)"
      c.fillText(letter, 0, 0)
      c.fillText(letter, 1.6, 1)
      c.restore()
    })
  })
  const writing = wall.matter({ color: 0xffffff, map: letters, roughness: 1 })
  Object.assign(writing, { transparent: true, depthWrite: false })
  wall.add(new THREE.PlaneGeometry(1.5, 0.47), writing)
  for (let row = 0; row < 3; row++) {
    const y = 0.225 - row * 0.146
    const sag = (u: number): Vec => [-0.8 + u * 1.6, y - Math.sin(u * Math.PI) * 0.03, 0.02]
    wall.add(tube([0, 0.25, 0.5, 0.75, 1].map(sag), 0.0035, 6), { color: 0x14100c })
    for (let i = 0; i < 9; i++) wall.add(ball(0.016, 10), { color: 0x221100, emissive: [0xff5b3a, 0xffc13a, 0x5fd06a, 0x4c9dff][(i + row) % 4], glow: 2.2 }, sag((i + 0.55) / 9.2))
  }

  const coat = world.thing("coat", { at: [3.02, 2.78, BACK + 0.2], pool: 1.7, reach: 1.7, anchor: [0, -1.5, 0.2], heart: [0, -0.6, 0] })
  coat.add(box(0.5, 0.09, 0.03), { color: 0x7a5230, map: wood }, [0, 0.18, -0.17])
  coat.add(tube([[0, 0.16, -0.16], [0, 0.12, -0.02], [0, 0.2, 0.02]], 0.014), { color: 0xb08d4a, metalness: 0.9, roughness: 0.3 })
  const drape = (width: number, depth: number) => (p: THREE.Vector3) => {
    const angle = Math.atan2(p.z, p.x)
    const down = Math.max(0, -p.y - 0.25)
    const fold = 1 + Math.sin(angle * 9 + p.y * 1.5) * 0.045 * down * 1.6
    p.set(p.x * width * fold, p.y, p.z * depth * fold)
  }
  coat.add(mould(turned([[0.06, 0.1], [0.12, 0.06], [0.28, -0.02], [0.36, -0.14], [0.345, -0.4], [0.32, -0.66], [0.37, -1.02], [0.43, -1.34], [0.41, -1.35]], 90), drape(1, 0.48)), { color: 0x9a7b4d, bump: cloth, bumpScale: 0.5, roughness: 0.95, isDoubleSided: true })
  for (const side of [-1, 1]) {
    coat.add(tube([[side * 0.3, -0.08, 0], [side * 0.42, -0.34, 0.03], [side * 0.45, -0.66, 0.07], [side * 0.44, -0.94, 0.12]], 0.088, 18, 30), { color: 0x8e7146, bump: cloth, bumpScale: 0.5, roughness: 0.95 })
    coat.add(slab([[0, 0.08], [side * 0.15, 0.02], [side * 0.13, -0.16], [side * 0.03, -0.42]], 0.02, 0.008), { color: 0x7d6239, bump: cloth, bumpScale: 0.5 }, [0, 0, 0.165], [-0.06, side * 0.22, 0])
    for (let i = 0; i < 3; i++) coat.add(rod(0.02, 0.02, 0.012, 20), { color: 0x2a1c10, roughness: 0.3 }, [side * 0.055, -0.5 - i * 0.2, 0.185], [Math.PI / 2, 0, 0])
  }
  coat.add(mould(new THREE.TorusGeometry(0.33, 0.026, 10, 60), (p) => p.set(p.x, p.z, p.y * 0.5)), { color: 0x6b522e }, [0, -0.68, 0])

  // The door, and what goes past behind it

  const door = world.thing("door", { at: [4.25, 0, BACK + 0.02], pool: 2, reach: 2.3, anchor: [0, 1.75, 0.15], heart: [0, 1.2, 0] })
  const doorColor = { color: 0x8c5a3c, map: repeated(wood, 0.5, 0.8), roughness: 0.55 }
  const leaf = new THREE.Group()
  leaf.position.set(0.53, 0, 0)
  door.group.add(leaf)
  door.add(new THREE.PlaneGeometry(1.06, 2.5), { color: 0, emissive: 0xffffff, emissiveMap: context.pictureOf("desert"), isInkless: true }, [0, 1.29, -0.01])
  door.add(box(1.06, 2.5, 0.06), doorColor, [-0.53, 1.29, 0.03], [0, 0, 0], leaf)
  for (const [y, height] of [[0.68, 0.86], [1.88, 1.06]]) for (const x of [-0.25, 0.25]) {
    door.add(box(0.36, height, 0.03, 0.014), { color: 0x6d432b, map: repeated(wood, 0.3, 0.5), roughness: 0.55 }, [x - 0.53, y, 0.058], [0, 0, 0], leaf)
    door.add(box(0.27, height - 0.1, 0.03, 0.014), doorColor, [x - 0.53, y, 0.075], [0, 0, 0], leaf)
  }
  for (const x of [-0.6, 0.6]) door.add(box(0.12, 2.66, 0.1), { color: 0xcfc6ae, roughness: 0.6 }, [x, 1.33, 0.02])
  door.add(box(1.36, 0.14, 0.11), { color: 0xcfc6ae, roughness: 0.6 }, [0, 2.66, 0.02])
  door.add(turned([[0, 0], [0.028, 0], [0.018, 0.03], [0.05, 0.055], [0.055, 0.08], [0.035, 0.105], [0, 0.11]]), { color: 0xd8ae5a, metalness: 0.95, roughness: 0.22 }, [-0.96, 1.22, 0.07], [Math.PI / 2, 0, 0], leaf)
  const under = new THREE.ShaderMaterial({
    transparent: true,
    uniforms: { uTime: { value: 0 }, uLit: { value: 0 } },
    vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    // Something with two paws goes past, then comes back.
    fragmentShader: `varying vec2 vUv; uniform float uTime, uLit;
void main() {
  float walk = sin(uTime * 0.45) * 0.75 + 0.5; float dark = 0.0;
  for (int i = 0; i < 2; i++) dark += smoothstep(0.05, 0.02, abs(vUv.x - walk - float(i) * 0.13 - sin(uTime * 7.0 + float(i) * 3.0) * 0.012));
  gl_FragColor = vec4(vec3(1.0, 0.8, 0.45) * 2.6 * (1.0 - min(1.0, dark)) * uLit * pow(vUv.y, 1.5), uLit * pow(vUv.y, 1.5) * (1.0 - min(1.0, dark) * 0.7));
}`,
  })
  door.add(new THREE.PlaneGeometry(1.02, 0.55), under, [0, 0.008, 0.3], [-Math.PI / 2, 0, 0])
  door.update = (_, time, lit) => ((under.uniforms.uTime.value = time), (under.uniforms.uLit.value = lit * (1 - door.opening)), (leaf.rotation.y = swing(door.opening) * 1.85))

  const key = world.thing("key", { at: [3.82, 1.06, BACK + 0.09], pool: 0.9, reach: 0.4, anchor: [-0.12, -0.2, 0.2] })
  key.add(box(0.07, 0.17, 0.012), { color: 0xb08d4a, metalness: 0.9, roughness: 0.3 })
  key.add(rod(0.011, 0.011, 0.12), { color: 0xe0b860, metalness: 0.95, roughness: 0.25 }, [0, -0.02, 0.07], [Math.PI / 2, 0, 0])
  key.add(new THREE.TorusGeometry(0.04, 0.011, 10, 30), { color: 0xe0b860, metalness: 0.95, roughness: 0.25 }, [0, -0.02, 0.165], [0, 0.7, 0])
  // It stays in the lock when the door turns.
  const hinge = new THREE.Vector3(0.53, 0, 0).add(door.group.position)
  const inLock = key.group.position.clone().sub(hinge)
  key.update = () => {
    key.group.rotation.y = leaf.rotation.y
    key.group.position.copy(inLock).applyAxisAngle(key.group.up, leaf.rotation.y).add(hinge)
  }

  // The desk, and what is on it

  const deskAt: Vec = [0.05, 0, -1.72]
  const desk = world.thing("desk", { at: deskAt, pool: 2.4, reach: 2.2, anchor: [-1.45, 0.72, 0.72], heart: [0, 0.9, 0.2] })
  const oak = { color: 0xb98556, map: repeated(wood, 1, 0.5), roughness: 0.5 }
  desk.add(box(3.5, 0.07, 1.3, 0.02), oak, [0, 1.02, 0])
  desk.add(box(3.3, 0.14, 0.04), oak, [0, 0.92, 0.55])
  for (const x of [-1.62, 1.62]) for (const z of [-0.52, 0.52]) desk.add(rod(0.045, 0.026, 1, 20), oak, [x, 0.5, z], [z * 0.08, 0, -x * 0.04])
  desk.add(box(0.95, 0.44, 1.05), oak, [1.02, 0.78, -0.02])
  desk.add(box(0.86, 0.035, 0.02), { color: 0x80562f, map: wood }, [1.02, 0.63, 0.515])

  const signature = world.thing("liightman", { at: [1.07, 0.79, -1.17], pool: 1, reach: 0.7, anchor: [0, -0.27, 0.06] })
  const signed = paint(1024, 400, (c) => {
    c.fillStyle = "#e9dcb8"
    c.fillRect(0, 0, 1024, 400)
    const r = createRandom(3)
    for (let i = 0; i < 700; i++) (c.fillStyle = `rgba(90,60,20,${r() * 0.07})`), c.fillRect(r() * 1024, r() * 400, r() * 40, 2)
    c.translate(512, 232)
    c.scale(7.4, 7.4)
    c.strokeStyle = "#1c2540"
    c.lineWidth = 2
    c.lineCap = c.lineJoin = "round"
    c.stroke(new Path2D(SIGNATURE))
  })
  signature.add(mould(new THREE.PlaneGeometry(0.76, 0.3, 20, 6), (p) => (p.z = 0.01 + Math.sin(p.x * 5) * 0.004)), { color: 0xffffff, map: signed, roughness: 0.9, isDoubleSided: true, emissive: 0xffffff, emissiveMap: signed, glow: 0.05 })
  for (const x of [-0.36, 0.36]) signature.add(new THREE.PlaneGeometry(0.14, 0.05), { color: 0xd8c48a, opacity: 0.7 }, [x, 0.13, 0.018], [0, 0, x > 0 ? -0.7 : 0.7])
  // Once named, they climb down and slip away under the door.
  let isGone = context.isLit("room", "liightman")
  let since = 0
  const dots = [-0.187, -0.148].map((x) => {
    const matter = signature.matter({ color: 0x1c2540, emissive: 0x9dc4ff, glow: 0, roughness: 0.4 })
    const dot = signature.add(ball(0.0135, 14), matter, [x, 0.026, 0.02])
    return { x, dot, matter }
  })
  signature.update = (dt, _, lit) => {
    since = lit === 1 ? since + dt : 0
    if (!lit) isGone = false
    dots.forEach(({ x, dot, matter }, i) => {
      const age = since - 0.35 - i * 0.45
      const fall = clamp(age / 0.95, 0, 1)
      const roll = smoothstep(0.95, 2.6, age)
      // Three bounces, each one smaller.
      const bounce = fall < 0.45 ? 1 - (fall / 0.45) ** 2 : Math.abs(Math.sin(((fall - 0.45) / 0.55) * Math.PI * 2)) * 0.22 * (1 - fall)
      const height = age < 0 ? 1 : bounce
      dot.position.set(x + (3.02 - x) * roll, 0.026 - (1 - height) * 0.8, 0.02 + Math.min(1, fall * 3) * 0.12 + Math.sin(roll * Math.PI) * 0.55 - roll * 1.58)
      dot.scale.setScalar(1 + clamp(age, 0, 1) * 0.6)
      matter.emissiveIntensity = clamp(age * 1.5, 0, 1) * 2.6
      dot.visible = !isGone && roll < 1
    })
  }

  const screen = world.thing("screen", { at: [0.05, 1.055, -1.98], pool: 2.6, reach: 1.5, anchor: [0, -0.02, 0.2], heart: [0, 0.75, 0.1] })
  const shown = document.createElement("canvas")
  shown.width = 640
  shown.height = 360
  const screenTexture = new THREE.CanvasTexture(shown)
  screenTexture.colorSpace = THREE.SRGBColorSpace
  screen.add(box(1.84, 1.1, 0.05, 0.03), { color: 0x24262b, roughness: 0.8 }, [0, 0.85, 0])
  screen.add(new THREE.PlaneGeometry(1.74, 0.98), { color: 0, emissive: 0xffffff, emissiveMap: context.pictureOf("screen"), glow: 0.7, roughness: 1, isInkless: true }, [0, 0.86, 0.0265])
  const field = screen.matter({ color: 0, emissive: 0xffffff, emissiveMap: screenTexture, roughness: 1 })
  Object.assign(field, { transparent: true, map: screenTexture, depthWrite: false })
  screen.add(new THREE.PlaneGeometry(1.74, 0.98), field, [0, 0.86, 0.03])
  screen.add(box(0.2, 0.42, 0.03), { color: 0x9da2a8, metalness: 0.85, roughness: 0.3 }, [0, 0.22, -0.06], [-0.12, 0, 0])
  screen.add(box(0.62, 0.018, 0.34, 0.008), { color: 0x9da2a8, metalness: 0.85, roughness: 0.3 }, [0, 0.01, 0.02])
  const glare = new THREE.PointLight(0xfff1c4, 0, 5, 1.6)
  glare.position.set(0.05, 1.8, -1.2)
  world.scene.add(glare)
  const c = shown.getContext("2d")!
  let written = "?"
  screen.update = (_, time, lit) => {
    glare.intensity = lit * (2.6 + Math.sin(time * 9) * 0.06)
    field.opacity = lit * (1 - swing(screen.opening * 1.2))
    // It shows what is being searched for.
    const isOn = time % 1.06 < 0.53
    const text = context.typed()
    if (written === text + isOn) return
    written = text + isOn
    c.clearRect(0, 0, 640, 360)
    c.fillStyle = "#fff3c4"
    c.beginPath()
    c.roundRect(70, 142, 500, 72, 36)
    c.fill()
    c.fillStyle = "#17130a"
    c.font = "500 34px 'Space Grotesk Variable', sans-serif"
    c.fillText(text, 104, 190)
    if (isOn) c.fillRect(110 + c.measureText(text).width, 158, 4, 40)
    screenTexture.needsUpdate = true
  }

  const keyboard = world.thing("keyboard", { at: [-0.08, 1.06, -1.36], pool: 1.1, reach: 0.9, anchor: [0, -0.02, 0.3] })
  keyboard.add(box(1.06, 0.03, 0.36, 0.014), { color: 0x2b2d33, roughness: 0.5, metalness: 0.3 }, [0, 0.012, 0], [0.04, 0, 0])
  const caps: THREE.Matrix4[] = []
  for (let row = 0; row < 5; row++) for (let i = 0; i < 14; i++) if (row !== 4 || i < 3 || i > 9) caps.push(placeAt([-0.484 + i * 0.0745, 0.036 + (4 - row) * 0.0025, -0.135 + row * 0.066], [0.04, 0, 0]))
  keyboard.many(box(0.064, 0.02, 0.056, 0.008), { color: 0xd9d4c6, roughness: 0.6 }, caps)
  keyboard.add(box(0.5, 0.02, 0.056, 0.008), { color: 0xd9d4c6, roughness: 0.6 }, [-0.0, 0.036, 0.129], [0.04, 0, 0])
  keyboard.add(box(0.066, 0.022, 0.058, 0.008), { color: 0xffd23a, emissive: 0xffb300, glow: 0.7 }, [-0.484 + 4 * 0.0745, 0.042, -0.003], [0.04, 0, 0])

  const mouse = world.thing("mouse", { at: [0.74, 1.06, -1.34], pool: 0.9, reach: 0.45, anchor: [0.06, -0.02, 0.24] })
  mouse.add(mould(ball(0.1, 40), (p) => p.set(p.x * 0.66, Math.max(0, p.y * 0.62), p.z * 1.1)), { color: 0xdcd6c8, roughness: 0.4 })
  mouse.add(rod(0.013, 0.013, 0.012), { color: 0x33353a }, [0, 0.055, -0.05], [0, 0, Math.PI / 2])
  mouse.add(tube([[0, 0.02, -0.1], [0.02, 0.012, -0.24], [-0.14, 0.012, -0.4], [-0.1, 0.012, -0.56]], 0.006), { color: 0x33353a })

  const cup = world.thing("cup", { at: [-1.1, 1.055, -1.4], pool: 1, reach: 0.6, anchor: [-0.05, 0.42, 0] })
  cup.add(turned([[0, 0], [0.095, 0], [0.115, 0.02], [0.12, 0.24], [0.112, 0.245], [0.106, 0.235], [0.1, 0.03], [0, 0.03]]), { color: 0xd65a3a, roughness: 0.28 })
  cup.add(new THREE.TorusGeometry(0.07, 0.017, 12, 30, Math.PI * 1.15), { color: 0xd65a3a, roughness: 0.28 }, [-0.115, 0.125, 0], [0, 0, Math.PI / 2 - 0.2])
  cup.add(new THREE.CircleGeometry(0.106, 40), { color: 0x2a1408, roughness: 0.08 }, [0, 0.2, 0], [-Math.PI / 2, 0, 0])

  const headphones = world.thing("headphones", { at: [1.42, 1.06, -1.66], turn: -0.5, pool: 1.2, reach: 0.8, anchor: [0.05, 0.66, 0], heart: [0, 0.25, 0] })
  headphones.add(new THREE.TorusGeometry(0.22, 0.02, 14, 60, Math.PI), { color: 0x25262b, roughness: 0.4 }, [0, 0.27, 0])
  headphones.add(new THREE.TorusGeometry(0.205, 0.028, 14, 40, Math.PI * 0.6), { color: 0x4b4440, roughness: 0.9 }, [0, 0.27, 0], [0, 0, Math.PI * 0.2])
  for (const side of [-1, 1]) {
    headphones.add(mould(ball(0.12, 36), (p) => p.set(p.x * 0.42, p.y, p.z * 0.86)), { color: 0x25262b, roughness: 0.35, metalness: 0.3 }, [side * 0.235, 0.16, 0])
    headphones.add(mould(new THREE.TorusGeometry(0.075, 0.035, 14, 36), (p) => p.set(p.z, p.y * 1.15, p.x)), { color: 0x4b4440, roughness: 0.95 }, [side * 0.19, 0.16, 0])
    headphones.add(new THREE.TorusGeometry(0.062, 0.006, 8, 40), { color: 0x9db9ff, emissive: 0x6f95ff, glow: 1.6 }, [side * 0.286, 0.16, 0], [0, Math.PI / 2, 0])
  }

  const chair = world.thing("chair", { at: [-0.62, 0, -0.35], turn: 0.42, pool: 1.7, reach: 1.7, anchor: [0, 1.02, 0.3], heart: [0, 0.7, 0] })
  const beech = { color: 0xc48a4e, map: repeated(wood, 0.6, 0.3), roughness: 0.45 }
  chair.add(mould(box(0.74, 0.07, 0.7, 0.035), (p) => (p.y -= 0.05 * Math.exp(-(p.x ** 2 + p.z ** 2) * 9))), beech, [0, 0.66, 0])
  for (const x of [-0.29, 0.29]) {
    chair.add(tube([[x, 0.64, -0.26], [x * 1.13, 0.3, -0.31], [x * 1.22, 0, -0.35]], 0.03, 14), beech)
    chair.add(tube([[x * 1.2, 0, 0.36], [x * 1.05, 0.62, 0.29], [x * 1.02, 1.05, 0.34], [x, 1.36, 0.42]], 0.029, 14), beech)
  }
  for (const [y, height] of [[1.24, 0.24], [0.94, 0.08]]) chair.add(mould(box(0.66, height, 0.035, 0.016), (p) => (p.z += 0.09 - p.x ** 2 * 0.85)), beech, [0, y, 0.33 + (y - 0.94) * 0.22], [0.2, 0, 0])

  // Who has been typing all along: a hole in the shape of somebody, with the night in it

  const somebody = world.thing("somebody", { at: [-0.62, 0, -0.35], turn: 0.42, pool: 1.6, reach: 2.2, anchor: [0, 2.14, 0], heart: [0, 1.3, 0] })
  const night = { uLit: { value: 0 }, uTime: { value: 0 } }
  const shape = new THREE.ShaderMaterial({
    uniforms: night,
    vertexShader: "varying vec3 vN; varying vec3 vToEye; void main() { vec4 p = modelViewMatrix * vec4(position, 1.0); vN = normalMatrix * normal; vToEye = -p.xyz; gl_Position = projectionMatrix * p; }",
    fragmentShader: `varying vec3 vN; varying vec3 vToEye; uniform float uLit, uTime;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  // Seen through them, the sky does not move when they do.
  vec2 sky = vToEye.xy / vToEye.z * 26.0; vec3 color = vec3(0.004, 0.006, 0.02) + vec3(0.03, 0.035, 0.09) * (0.5 + 0.5 * sin(sky.x * 0.7 + sky.y * 1.3));
  for (int i = 0; i < 3; i++) {
    vec2 p = sky * (1.6 + float(i) * 1.3) + float(i) * 17.0; vec2 id = floor(p); vec2 at = fract(p) - 0.5 - (vec2(hash(id), hash(id + 5.0)) - 0.5) * 0.7;
    color += mix(vec3(0.7, 0.82, 1.0), vec3(1.0, 0.85, 0.6), hash(id + 2.0)) * step(0.45, hash(id + 9.0)) * exp(-dot(at, at) * 260.0) * (0.7 + 0.3 * sin(uTime * 2.0 + hash(id) * 40.0));
  }
  float rim = pow(1.0 - abs(dot(normalize(vN), normalize(vToEye))), 3.0);
  gl_FragColor = vec4((color + vec3(0.62, 0.74, 1.0) * rim * 0.55) * uLit, 1.0);
}`,
  })
  const flesh = (geometry: THREE.BufferGeometry, at: Vec = [0, 0, 0], turn: Vec = [0, 0, 0], parent: THREE.Object3D = somebody.group) => world.ink(somebody.add(geometry, shape, at, turn, parent), somebody.id)
  flesh(mould(new THREE.CapsuleGeometry(0.2, 0.46, 10, 30), (p) => p.set(p.x * (1.02 + smoothstep(0, 0.4, p.y) * 0.42), p.y, p.z * 0.72)), [0, 1.1, 0.06], [-0.1, 0, 0])
  flesh(turned([[0.085, 0], [0.07, 0.1], [0.075, 0.2]], 24), [0, 1.5, 0])
  const face = new THREE.Group()
  face.position.set(0, 1.76, -0.03)
  somebody.group.add(face)
  flesh(mould(ball(0.165, 34), (p) => p.set(p.x * 0.88, p.y * 1.18, p.z * 1.02)), [0, 0.04, 0], [0, 0, 0], face)
  const arms = [-1, 1].map((side) => {
    flesh(tube([[side * 0.1, 0.78, 0.04], [side * 0.17, 0.79, -0.28], [side * 0.2, 0.74, -0.5]], 0.095, 16))
    flesh(tube([[side * 0.2, 0.75, -0.48], [side * 0.21, 0.4, -0.5], [side * 0.22, 0.07, -0.44]], 0.068, 14))
    flesh(mould(ball(0.075, 16), (p) => p.set(p.x * 0.8, p.y * 0.6, p.z * 1.8 - 0.05)), [side * 0.22, 0.05, -0.48])
    const arm = new THREE.Group()
    arm.position.set(side * 0.27, 1.4, 0.02)
    somebody.group.add(arm)
    flesh(tube([[0, 0, 0], [side * 0.1, -0.22, -0.12], [side * 0.06, -0.3, -0.42], [side * -0.08, -0.27, -0.72]], 0.055, 14), [0, 0, 0], [0, 0, 0], arm)
    flesh(mould(ball(0.06, 16), (p) => p.set(p.x, p.y * 0.55, p.z * 1.3)), [side * -0.09, -0.27, -0.76], [0, 0, 0], arm)
    return arm
  })
  chair.update = somebody.update = (_, time) => {
    // The chair turns with whoever sits on it.
    const turn = 0.42 - smoothstep(0, 1, somebody.lit) * 0.86
    chair.group.rotation.y = somebody.group.rotation.y = turn
    night.uLit.value = somebody.lit
    night.uTime.value = time
    arms.forEach((arm, i) => (arm.rotation.x = Math.max(0, Math.sin(time * 9 + i * 2.1)) * 0.03 * smoothstep(-0.2, 0.3, Math.sin(time * 0.9))))
    // From time to time, they look over their shoulder.
    face.rotation.y = smoothstep(0.72, 0.9, Math.sin(time * 0.37 + 2)) * 2.1
  }

  // The guitar, on its stand

  const guitar = world.thing("guitar", { at: [2.36, 0.06, -2.12], turn: -0.16, pool: 1.6, reach: 1.5, anchor: [0.02, 0.02, 0.3], heart: [0, 0.6, 0] })
  const curve = new THREE.CatmullRomCurve3([[0, 0.03], [0.2, 0.05], [0.285, 0.2], [0.24, 0.37], [0.185, 0.47], [0.2, 0.6], [0.19, 0.72], [0.1, 0.785], [0, 0.79], [-0.1, 0.785], [-0.19, 0.72], [-0.2, 0.6], [-0.185, 0.47], [-0.24, 0.37], [-0.285, 0.2], [-0.2, 0.05]].map(([x, y]) => new THREE.Vector3(x, y, 0)), true)
  const outline = curve.getPoints(110).map(({ x, y }): [number, number] => [x, y])
  const rosette: [number, number][] = Array.from({ length: 40 }, (_, i) => [Math.cos((i / 40) * Math.PI * 2) * 0.066, 0.545 + Math.sin((i / 40) * Math.PI * 2) * 0.066])
  const lean = new THREE.Group()
  lean.rotation.x = -0.16
  guitar.group.add(lean)
  guitar.add(slab(outline, 0.13, 0.008), { color: 0x7a3a1c, map: repeated(wood, 0.8, 0.8), roughness: 0.35 }, [0, 0, -0.07], [0, 0, 0], lean)
  guitar.add(slab(outline, 0.004, 0.004, [rosette]), { color: 0xe0a55c, map: repeated(wood, 1.2, 1.6), roughness: 0.28 }, [0, 0, 0.069], [0, 0, 0], lean)
  guitar.add(new THREE.CircleGeometry(0.07, 40), { color: 0x050302, roughness: 1 }, [0, 0.545, 0.0705], [0, 0, 0], lean)
  guitar.add(new THREE.RingGeometry(0.072, 0.09, 50), { color: 0x2a1408, roughness: 0.4 }, [0, 0.545, 0.0785], [0, 0, 0], lean)
  guitar.add(box(0.19, 0.028, 0.016, 0.006), { color: 0x2a1408, roughness: 0.4 }, [0, 0.25, 0.082], [0, 0, 0], lean)
  guitar.add(box(0.058, 0.72, 0.03, 0.008), { color: 0x24130a, roughness: 0.5 }, [0, 1, 0.076], [0, 0, 0], lean)
  guitar.add(slab([[-0.03, 0], [0.03, 0], [0.048, 0.06], [0.04, 0.2], [-0.04, 0.2], [-0.048, 0.06]], 0.018, 0.003), { color: 0x7a3a1c, map: wood, roughness: 0.35 }, [0, 1.355, 0.055], [-0.14, 0, 0], lean)
  for (let i = 0; i < 13; i++) guitar.add(box(0.057, 0.003, 0.004, 0.001), { color: 0xd8ae5a, metalness: 0.9, roughness: 0.3 }, [0, 0.69 + 0.665 * 2 ** (-(12 - i) / 12) * 1.33 - 0.22, 0.092], [0, 0, 0], lean)
  for (let i = 0; i < 6; i++) guitar.add(rod(0.0011 + i * 0.0003, 0.0011 + i * 0.0003, 1.11, 5), { color: i === 4 ? 0xdfeaff : 0xe8d9b0, metalness: 0.9, roughness: 0.25, isInkless: true }, [0.021 - i * 0.0084, 0.805, 0.0955], [0, 0, 0], lean)
  for (const side of [-1, 1]) for (let i = 0; i < 3; i++) guitar.add(ball(0.011, 12), { color: 0xe9dfc8, roughness: 0.3 }, [side * 0.062, 1.42 + i * 0.05, 0.045 - i * 0.006], [0, 0, 0], lean)
  for (const side of [-1, 1]) guitar.add(tube([[side * 0.12, 0.01, 0.13], [side * 0.13, -0.03, 0.02], [side * 0.1, 0.35, -0.16]], 0.011, 8), { color: 0x1b1b1e, roughness: 0.5 })

  // The bulb and its string

  const bulb = new THREE.Vector3(1.32, 2.72, 0.1)
  const light = world.thing("light", { at: bulb.toArray() as Vec, pool: 2.1, reach: 2, anchor: [0, -0.42, 0] })
  light.add(tube([[0, 2.05, 0], [0.012, 1.2, 0], [0, 0.42, 0]], 0.012), { color: 0x2a2320 })
  light.add(turned([[0, 0.46], [0.05, 0.455], [0.075, 0.4], [0.088, 0.25], [0.08, 0.235], [0, 0.235]]), { color: 0x33291f, roughness: 0.35 })
  light.add(turned(Array.from({ length: 28 }, (_, i): [number, number] => [0.066 + Math.sin(i * 1.6) * 0.005, 0.25 - i * 0.0035])), { color: 0xd9ab58, metalness: 0.95, roughness: 0.28 })
  const bulbGlass = light.matter({ color: 0xfff1d0, roughness: 0.04, metalness: 0.1, opacity: 0.12, isDoubleSided: true })
  bulbGlass.envMapIntensity = 4.5
  const glassMesh = light.add(turned(bulbProfile(0.225, 40)), bulbGlass)
  world.ink(glassMesh, light.id)
  light.add(tube([[-0.02, 0.18, 0], [-0.045, 0.06, 0], [-0.075, 0.0, 0]], 0.003, 6), { color: 0x888888, metalness: 0.9, roughness: 0.3 })
  light.add(tube([[0.02, 0.18, 0], [0.045, 0.06, 0], [0.075, 0.0, 0]], 0.003, 6), { color: 0x888888, metalness: 0.9, roughness: 0.3 })
  light.add(tube(Array.from({ length: 80 }, (_, i): Vec => [-0.075 + (i / 79) * 0.15, Math.sin((i / 79) * Math.PI) * 0.035 + Math.sin(i * 1.3) * 0.007, Math.cos(i * 1.3) * 0.007]), 0.0022, 5, 400), { color: 0x553311, emissive: 0xff7a1c, glow: 3 })
  light.add(tube([[0.07, 0.3, 0.02], [0.2, 0.25, 0.03], [0.262, 0.05, 0.03], [0.265, -0.75, 0.03]], 0.0055, 8), { color: 0xd8cba8, roughness: 1 })
  light.add(turned([[0, 0.05], [0.014, 0.045], [0.03, 0], [0.022, -0.035], [0, -0.04]]), { color: 0xb5542e, roughness: 0.4 }, [0.265, -0.78, 0.03])

  // Things on the floor

  const bed = world.thing("bed", { at: [-3.62, 0, 0.35], pool: 2.2, reach: 2.4, anchor: [0.15, 0.32, 0.95], heart: [0, 0.6, 0.2] })
  bed.add(box(0.1, 1.45, 1.6, 0.04), { color: 0x7a4c2c, map: repeated(wood, 0.6, 0.6), roughness: 0.5 }, [-1.52, 0.72, 0])
  bed.add(box(3.02, 0.24, 1.5, 0.04), { color: 0x7a4c2c, map: repeated(wood, 1, 0.2), roughness: 0.5 }, [0, 0.34, 0])
  for (const z of [-0.65, 0.65]) bed.add(rod(0.05, 0.035, 0.26), { color: 0x5a371f }, [1.4, 0.12, z])
  bed.add(box(2.94, 0.3, 1.44, 0.11), { color: 0xe6dcc6, bump: cloth, bumpScale: 0.3, roughness: 1 }, [0, 0.58, 0])
  const quilt = mould(new THREE.BoxGeometry(2.05, 0.16, 1.62, 90, 6, 70), (p) => {
    const edge = Math.max(0, Math.abs(p.z) - 0.7)
    const rolled = Math.exp(-(((p.x + 0.95) * 5) ** 2)) * 0.13
    p.y += 0.07 * Math.sin(p.x * 4.1 + Math.sin(p.z * 3) * 1.3) * Math.cos(p.z * 2.6 + p.x) + rolled + 0.05 * Math.exp(-(((p.x - 0.1) ** 2) * 2 + (p.z + 0.1) ** 2 * 5)) - edge * 3.4
  })
  bed.add(quilt, { color: 0x3f5f80, bump: cloth, bumpScale: 0.6, roughness: 1 }, [0.5, 0.8, 0.02])
  bed.add(mould(ball(0.5, 48), (p) => p.set(Math.sign(p.x) * Math.abs(p.x * 2) ** 0.6 * 0.24, Math.sign(p.y) * Math.abs(p.y * 2) ** 0.85 * 0.12, Math.sign(p.z) * Math.abs(p.z * 2) ** 0.5 * 0.46)), { color: 0xf2ead6, bump: cloth, bumpScale: 0.3, roughness: 1 }, [-1.12, 0.85, 0], [0, 0.1, 0.1])

  const cat = world.thing("cat", { at: [-2.72, 0.95, 0.42], turn: 0.5, pool: 1.3, reach: 0.9, anchor: [0, 0.78, 0], heart: [0, 0.3, 0] })
  const fur = { color: 0x3b3433, roughness: 1, bump: grain(21, 90, 3), bumpScale: 0.7 }
  cat.add(mould(ball(0.2, 40), (p) => p.set(p.x * 0.95 * (1 - p.y * 0.7), p.y * 1.25, p.z * 1.18 * (1 - p.y * 0.8))), fur, [0, 0.21, -0.05])
  cat.add(mould(ball(0.13, 32), (p) => p.set(p.x, p.y * 1.5, p.z)), fur, [0, 0.3, 0.06], [0.2, 0, 0])
  cat.add(mould(ball(0.125, 36), (p) => p.set(p.x * 1.08, p.y * 0.92, p.z)), fur, [0, 0.52, 0.09])
  cat.add(mould(ball(0.05, 24), (p) => p.set(p.x * 1.25, p.y * 0.75, p.z)), { ...fur, color: 0x5a504c }, [0, 0.485, 0.195])
  cat.add(ball(0.012, 12), { color: 0xc97f78, roughness: 0.5 }, [0, 0.505, 0.243])
  for (const side of [-1, 1]) {
    cat.add(mould(new THREE.ConeGeometry(0.056, 0.115, 20), (p) => (p.z *= 0.5)), fur, [side * 0.074, 0.645, 0.07], [0.05, side * -0.25, side * -0.28])
    cat.add(ball(0.0235, 20), { color: 0x111111, emissive: 0xa9d46a, glow: 1.5, roughness: 0.1 }, [side * 0.046, 0.538, 0.19])
    cat.add(mould(ball(0.016, 14), (p) => (p.x *= 0.3)), { color: 0x000000, roughness: 0.05 }, [side * 0.046, 0.538, 0.206])
    cat.add(rod(0.032, 0.036, 0.26, 16), fur, [side * 0.06, 0.12, 0.13])
    cat.add(mould(ball(0.045, 20), (p) => p.set(p.x, p.y * 0.6, p.z * 1.3)), fur, [side * 0.06, 0.02, 0.16])
    for (let i = 0; i < 3; i++) cat.add(tube([[side * 0.03, 0.488, 0.225], [side * 0.11, 0.492 + (i - 1) * 0.02, 0.235], [side * 0.2, 0.48 + (i - 1) * 0.045, 0.21]], 0.0007, 4), { color: 0x9a9088, isInkless: true })
  }
  const tail = cat.add(tube([[0.05, 0.05, -0.2], [0.24, 0.04, -0.16], [0.3, 0.035, 0.04], [0.2, 0.035, 0.22], [0.08, 0.04, 0.25]], 0.032, 14, 40), fur)
  cat.update = (_, time) => ((cat.group.scale.y = 1 + Math.sin(time * 1.7) * 0.008), (tail.rotation.y = Math.sin(time * 0.9) * 0.05))

  const suitcase = world.thing("suitcase", { at: [3.05, 0, 0.35], turn: -0.35, pool: 1.8, reach: 1.4, anchor: [0, 0.02, 0.4], heart: [0, 0.45, 0] })
  const leather = { color: 0x8a4a28, bump: grain(17, 120, 4), bumpScale: 0.8, roughness: 0.5 }
  suitcase.add(box(1.25, 0.84, 0.42, 0.06), leather, [0, 0.44, 0])
  suitcase.add(box(1.262, 0.03, 0.432, 0.012), { color: 0xc9a45a, metalness: 0.9, roughness: 0.35 }, [0, 0.52, 0])
  for (const x of [-0.36, 0.36]) {
    suitcase.add(box(0.075, 0.856, 0.436, 0.02), { color: 0x5b2e17, roughness: 0.6 }, [x, 0.44, 0])
    suitcase.add(box(0.1, 0.07, 0.02), { color: 0xd8ae5a, metalness: 0.95, roughness: 0.25 }, [x, 0.6, 0.222])
  }
  for (const x of [-0.58, 0.58]) for (const y of [0.07, 0.81]) suitcase.add(ball(0.075, 20), { color: 0x5b2e17, roughness: 0.5 }, [x, y, 0.14])
  suitcase.add(tube([[-0.16, 0.86, 0], [-0.12, 0.95, 0], [0.12, 0.95, 0], [0.16, 0.86, 0]], 0.024, 12), { color: 0x5b2e17, roughness: 0.6 })
  const seam = suitcase.matter({ color: 0xffffff, emissive: 0xffffff, glow: 0 })
  suitcase.add(box(1.27, 0.016, 0.44, 0.004), seam, [0, 0.52, 0])
  suitcase.update = () => (seam.emissiveIntensity = 0.12 + swing(suitcase.opening) * 9)
  const sticker = (text: string, ground: string, ink: string) => paint(256, 160, (c) => {
    c.fillStyle = ground
    c.fillRect(0, 0, 256, 160)
    c.strokeStyle = c.fillStyle = ink
    c.lineWidth = 6
    c.strokeRect(14, 14, 228, 132)
    c.font = "600 54px 'Space Grotesk Variable', sans-serif"
    c.textAlign = "center"
    c.textBaseline = "middle"
    c.fillText(text, 128, 84)
  })
  for (const [text, ground, ink, x, y, turn] of [["U*Travel", "#f2e3bd", "#a3341f", -0.04, 0.3, 0.12], ["42", "#1f3a5f", "#ffd45e", 0.12, 0.68, -0.16], ["Мир", "#a3341f", "#f2e3bd", -0.53, 0.3, -0.2]] as const) suitcase.add(new THREE.PlaneGeometry(0.27, 0.17), { color: 0xffffff, map: sticker(text, ground, ink), roughness: 0.7, isInkless: true }, [x, y, 0.2205], [0, 0, turn])

  // The room again, very small

  const lab = world.thing("lab", { at: [-2.1, 0, -2.1], pool: 1.4, reach: 1.2, anchor: [0, 0.68, 0.36], heart: [0, 1.05, 0] })
  lab.add(rod(0.3, 0.3, 0.04, 40), oak, [0, 0.8, 0])
  for (let i = 0; i < 3; i++) lab.add(rod(0.02, 0.026, 0.82, 12), oak, [Math.cos(i * 2.1 + 0.5) * 0.2, 0.4, Math.sin(i * 2.1 + 0.5) * 0.2], [Math.sin(i * 2.1 + 0.5) * 0.16, 0, -Math.cos(i * 2.1 + 0.5) * 0.16])
  const card = { color: 0xb9ae96, roughness: 0.9 }
  lab.add(box(0.52, 0.02, 0.36, 0.004), card, [0, 0.83, 0])
  lab.add(box(0.52, 0.3, 0.015, 0.004), card, [0, 0.98, -0.175])
  for (const x of [-0.255, 0.255]) lab.add(box(0.015, 0.3, 0.36, 0.004), card, [x, 0.98, 0])
  lab.add(new THREE.PlaneGeometry(0.5, 0.29), { color: 0, emissive: 0xffffff, emissiveMap: context.pictureOf("room"), isInkless: true }, [0, 0.985, 0.17])

  const floor = world.thing("floor", { at: [0.75, 0.005, 1.55], turn: 0.05, pool: 3, reach: 2.4, anchor: [0, 0, 0.98] })
  const weave = paint(1024, 640, (c) => {
    const r = createRandom(77)
    const border = (inset: number, color: string) => ((c.fillStyle = color), c.fillRect(inset, inset, 1024 - inset * 2, 640 - inset * 2))
    border(0, "#1d2c44")
    border(26, "#c79a52")
    border(38, "#8f2f24")
    border(104, "#d9b777")
    border(114, "#1d2c44")
    c.save()
    for (let x = 71; x < 1000; x += 66) for (const y of [71, 569]) diamond(c, x, y, 24, "#d9b777", "#1d2c44")
    for (let y = 137; y < 520; y += 66) for (const x of [71, 953]) diamond(c, x, y, 24, "#d9b777", "#1d2c44")
    for (let i = 0; i < 9; i++) for (let k = 0; k < 5; k++) diamond(c, 176 + i * 84, 180 + k * 70, i % 2 === k % 2 ? 27 : 12, "#a63c2b", "#c79a52")
    diamond(c, 512, 320, 190, "#8f2f24", "#d9b777")
    diamond(c, 512, 320, 130, "#1d2c44", "#a63c2b")
    diamond(c, 512, 320, 62, "#d9b777", "#1d2c44")
    c.restore()
    for (let i = 0; i < 26000; i++) (c.fillStyle = r() < 0.5 ? "rgba(0,0,0,.11)" : "rgba(255,240,210,.08)"), c.fillRect(r() * 1024, r() * 640, 5, 1)
  })
  const lifted = mould(new THREE.BoxGeometry(3.5, 0.03, 2.05, 80, 1, 50), (p) => (p.y += Math.sin(p.x * 2.2 + p.z) * 0.012 + 0.34 * Math.max(0, (p.x + p.z * 1.2 - 2.15) * 1.1) ** 1.5))
  floor.add(lifted, { color: 0xffffff, map: weave, bump: cloth, bumpScale: 0.8, roughness: 1 }, [0, 0.03, 0])
  floor.add(tube([[2.3, 0.02, 0.2], [1.9, 0.02, 0.75], [1.5, 0.03, 0.86], [1.28, 0.03, 0.74]], 0.012, 8), { color: 0x20242c })
  floor.add(ball(0.022, 14), { color: 0, emissive: 0x9dc4ff, glow: 3 }, [1.27, 0.035, 0.735])
  const spark = new THREE.PointLight(0x8fb8ff, 0, 1.6, 1.8)
  spark.position.set(1.22, 0.12, 0.72)
  floor.group.add(spark)
  floor.update = (_, time, lit) => (spark.intensity = lit * (0.45 + Math.sin(time * 13) * 0.1 * Math.sin(time * 2.3)))

  return world
}

export const place: PlaceModule = { names, line: "", build }

/** Doors and windows give way at the end. */
function swing(opening: number): number {
  const u = Math.min(1, Math.max(0, (opening - 0.25) / 0.6))
  return u * u * (3 - 2 * u)
}

/** Half of a light bulb, from its neck to its tip. */
export function bulbProfile(radius: number, steps: number): [number, number][] {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const u = i / steps
    const angle = -Math.PI / 2 + u * Math.PI * 0.72
    const round: [number, number] = [Math.cos(angle) * radius, Math.sin(angle) * radius]
    const neck = Math.max(0, (u - 0.72) / 0.28)
    if (!neck) return [round[0], round[1]]
    const start = -Math.PI / 2 + 0.72 * Math.PI * 0.72
    const [x, y] = [Math.cos(start) * radius, Math.sin(start) * radius]
    return [x + (radius * 0.3 - x) * (neck * neck * (3 - 2 * neck)), y + neck * radius * 0.86]
  })
}

function diamond(context: CanvasRenderingContext2D, x: number, y: number, size: number, fill: string, stroke: string): void {
  context.beginPath()
  context.moveTo(x, y - size)
  context.lineTo(x + size, y)
  context.lineTo(x, y + size)
  context.lineTo(x - size, y)
  context.closePath()
  context.fillStyle = fill
  context.strokeStyle = stroke
  context.lineWidth = 6
  context.fill()
  context.stroke()
}
