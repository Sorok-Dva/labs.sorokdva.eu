import * as THREE from "three"
import { t } from "../../../shared/i18n.ts"
import { smoothstep } from "../../../shared/math.ts"
import { createRandom } from "../../../shared/random.ts"
import { playNoise, playTone } from "../../../shared/sound.ts"
import { ball, box, grain, mould, paint, placeAt, rod, slab, tube, turned, type Vec, World } from "../kit.ts"
import { type Name, name, type PlaceModule } from "../places.ts"
import { createSky } from "../sky.ts"

const MEMORY = { isMemory: true }
const names: readonly Name[] = [
  name("rock", t("rocher,pierre,boulet,caillou", "rock,boulder,stone"), t("Il pèse exactement ce qu’il pesait hier.", "It weighs exactly what it weighed yesterday."), MEMORY),
  name("sisyphus", t("Sisyphe,homme,bonhomme,silhouette", "Sisyphus,man,figure"), t("« Il faut imaginer Sisyphe heureux. » Une phrase de Camus, relue jusqu’à ce qu’elle tienne debout toute seule.", "“One must imagine Sisyphus happy.” A sentence by Camus, read again until it could stand on its own."), MEMORY),
  name("slope", t("pente,montagne,chemin,côte,sentier", "slope,mountain,path,track,hill"), t("D’ici, on ne voit jamais le sommet. On voit le prochain pas, et ça suffit pour le faire.", "From here, you never see the top. You see the next step, and that is enough to take it."), MEMORY),
  name("summit", t("sommet,drapeau,cime,pic", "summit,flag,top,peak"), t("Là-haut, aucune raison n’attendait. Seulement la vue.", "Up there, no reason was waiting. Only the view."), MEMORY),
  name("book", t("livre,Camus,absurde,étranger", "book,Camus,absurd,stranger"), t("L’absurde, c’est de poser la question à un ciel qui ne répond pas. Et de continuer à lui parler.", "The absurd is asking a sky that does not answer. And going on talking to it."), MEMORY),
  name("bust", t("moustache,Nietzsche,Nitzche,statue,buste,philosophe", "moustache,Nietzsche,statue,bust,philosopher"), t("Il a trouvé le ciel vide. Puis il a demandé ce qu’on allait bien pouvoir y mettre.", "He found the sky empty. Then he asked what on earth we were going to put in it."), MEMORY),
  name("star", t("étoile,étoile dansante,chaos,danse", "star,dancing star,chaos,dance"), t("« Il faut encore avoir du chaos en soi pour pouvoir enfanter une étoile dansante. » Du chaos, il y en avait. Il manquait l’étoile.", "“One must still have chaos in oneself to give birth to a dancing star.” There was plenty of chaos. Only the star was missing."), MEMORY),
  name("flower", t("fleur,pousse,coquelicot", "flower,sprout,poppy"), t("Elle a poussé dans la trace du rocher. Il la contourne, maintenant.", "It grew in the track of the rock. The rock goes around it now.")),
  name("sun", t("soleil,jour,lumière", "sun,day,light"), t("Lui aussi, il redescend tous les soirs. On n’a jamais dit que c’était un échec.", "It comes back down every evening too. Nobody ever called that a failure.")),
  name("shoe", t("chaussure,semelle,godasse", "shoe,boot,sole"), t("La vingtième paire. Celle-ci commence à aimer la pente.", "The twentieth pair. This one is starting to like the slope.")),
]

/** The slope goes up to the right, falls in front of the path and behind it. */
function slopeAt(x: number, z: number): number {
  const front = Math.max(0, z - 1.7) ** 1.3 * 0.4
  const behind = Math.max(0, -1.5 - z) ** 1.25 * 0.55
  const top = Math.exp(-(((x - 7.5) / 1.5) ** 2)) * 1.05 - Math.max(0, x - 8.2) ** 1.4 * 0.9
  const rough = Math.sin(x * 1.7 + z * 0.9) * 0.07 + Math.sin(x * 3.9 - z * 2.3) * 0.035 + Math.sin(z * 4.1 + x) * 0.03
  // The track left by the rock.
  const track = Math.exp(-((z / 0.62) ** 2)) * 0.13
  return 2.85 + x * 0.3 + top - front - behind + rough * (1 + front) - track
}
const onSlope = (x: number, z: number, sink = 0): Vec => [x, slopeAt(x, z) - sink, z]
const TILT = Math.atan(0.3)

/** The slope, the rock, and whoever pushes it. */
function build(): World {
  const world = new World()
  world.bloom = 0.34
  Object.assign(world.view, { fov: 40, sway: 1.2, wide: 1.6, tall: 0.9 })
  world.view.position.set(0, 4, 15.4)
  world.view.target.set(0, 3.5, 0)
  world.view.entry = { position: new THREE.Vector3(-1, 4.2, 23), target: new THREE.Vector3(-0.4, 3.8, 6) }
  // A tall window sees less of the slope, and more of what lies in front of it.
  const isTall = innerWidth < innerHeight
  if (isTall) {
    Object.assign(world.view, { wide: 0.58, tall: 0.58, sway: 0.7 })
    world.view.position.set(0, 5.2, 18.5)
    world.view.target.set(0, 3.1, 0)
    world.view.entry = { position: new THREE.Vector3(-0.4, 5, 25), target: new THREE.Vector3(-0.2, 3, 6) }
  }
  world.common.uEverywhere.value = 0.07
  world.scene.fog = new THREE.FogExp2(0x151626, 0.009)
  const sheet = grain(29, 90, 1)
  const coarse = grain(31, 150, 9)

  const skylight = new THREE.HemisphereLight(0x93a7dc, 0x4b3826, 0.55)
  const key = new THREE.DirectionalLight(0xbcccff, 1)
  key.position.set(5, 15, 13)
  key.castShadow = true
  Object.assign(key.shadow.camera, { left: -12, right: 12, top: 11, bottom: -9, near: 1, far: 45 })
  key.shadow.mapSize.set(2048, 2048)
  key.shadow.bias = -0.001
  key.shadow.normalBias = 0.03
  const warm = new THREE.DirectionalLight(0xff9a52, 0)
  warm.position.set(-16, 6, -9)
  world.scene.add(skylight, key, warm)
  const heaven = createSky(world, [-0.44, 0.06, -0.9])

  // Far ridges, one behind the other

  for (const [i, [z, y, tall, color]] of ([[-26, -2.4, 4.4, 0x5b4a5c], [-44, -2, 8, 0x4a4a68], [-70, -2, 13, 0x434a70]] as const).entries()) {
    const outline: [number, number][] = [[-90, -12]]
    for (let x = -90; x <= 90; x += 1.5) outline.push([x, tall * (0.35 + 0.3 * Math.sin(x * 0.07 + i * 2.1) + 0.2 * Math.abs(Math.sin(x * 0.19 + i)) + 0.08 * Math.abs(Math.sin(x * 0.61 + i * 3)))])
    outline.push([90, -12])
    world.set(slab(outline, 0.1, 0), { color, roughness: 1 }, [0, y, z])
  }

  // The slope

  const slope = world.thing("slope", { at: isTall ? onSlope(1.9, 8.4) : onSlope(-7.1, 1.4), pool: 0.1, reach: 20, anchor: [0, -0.35, 0.4], heart: [0, 0, 0] })
  const ground = mould(new THREE.PlaneGeometry(1, 1, 210, 130), (p) => {
    const [x, z] = [p.x * 40, 17.5 - (p.y + 0.5) * 25]
    p.set(x, slopeAt(x, z), z)
  })
  const flat = ground.attributes.uv
  for (let i = 0; i < flat.count; i++) flat.setXY(i, ground.attributes.position.getX(i) / 9, ground.attributes.position.getZ(i) / 9)
  world.ink(world.set(ground, { color: 0xa8744c, roughness: 1, bump: coarse, bumpScale: 3, isInkless: true }), slope.id)
  const chance = createRandom(8)
  const pebbles = Array.from({ length: 170 }, () => {
    const [x, z] = [(chance() - 0.5) * 22, -1.4 + chance() * (isTall ? 13 : 7)]
    const size = 0.03 + chance() ** 3 * 0.17
    return placeAt([x, slopeAt(x, z) + size * 0.2, z], [chance() * 6, chance() * 6, 0], [size * 1.3, size * 0.8, size])
  })
  const stone = (seed: number, detail = 3) => {
    const r = createRandom(seed)
    const [a, b, c] = [r() * 9, r() * 9, r() * 9]
    return mould(new THREE.IcosahedronGeometry(1, detail), (p) => p.multiplyScalar(1 + Math.sin(p.x * 3.4 + a) * 0.055 + Math.sin(p.y * 4.1 + b + p.x) * 0.05 + Math.sin(p.z * 7 + c + p.y * 3) * 0.028))
  }
  const scree = new THREE.InstancedMesh(stone(4, 1), world.matter({ color: 0x8c6a50, roughness: 1 }), pebbles.length)
  pebbles.forEach((matrix, i) => scree.setMatrixAt(i, matrix))
  scree.castShadow = scree.receiveShadow = true
  world.scene.add(scree)

  // The rock, and whoever pushes it

  const [LOW, HIGH] = isTall ? [0.35, 1.5] : [0.6, 3.4]
  const RADIUS = 1.12
  const granite = paint(512, 512, (c) => {
    c.fillStyle = "#9a938b"
    c.fillRect(0, 0, 512, 512)
    for (let i = 0; i < 5200; i++) (c.fillStyle = ["rgba(60,54,52,.35)", "rgba(230,224,214,.4)", "rgba(140,104,84,.35)"][i % 3]), c.beginPath(), c.arc(chance() * 512, chance() * 512, 0.8 + chance() * 3.4, 0, 7), c.fill()
    c.strokeStyle = "rgba(40,34,32,.6)"
    for (let i = 0; i < 9; i++) {
      let [x, y] = [chance() * 512, chance() * 512]
      c.lineWidth = 1 + chance() * 2.4
      c.beginPath()
      c.moveTo(x, y)
      for (let k = 0; k < 9; k++) c.lineTo((x += (chance() - 0.4) * 46), (y += (chance() - 0.4) * 46))
      c.stroke()
    }
  })
  const rock = world.thing("rock", { pool: 3.6, reach: 2.6, anchor: [0.3, 1.5, 0.6] })
  const boulder = new THREE.Group()
  rock.group.add(boulder)
  rock.add(stone(2, 6).scale(RADIUS, RADIUS, RADIUS), { color: 0xffffff, map: granite, bump: granite, bumpScale: 2.4, roughness: 0.95 }, [0, 0, 0], [0, 0, 0], boulder)

  const man = world.thing("sisyphus", { pool: 3, reach: 2.2, anchor: [-0.55, -0.2, 0.7], heart: [0, 0.9, 0] })
  const clay = { color: 0xc4754a, roughness: 0.75, bump: sheet }
  const cloth = { color: 0xefe3c8, roughness: 0.95, bump: sheet, isDoubleSided: true }
  const body = new THREE.Group()
  man.group.add(body)
  // Bent forward, all his weight in his arms.
  man.add(tube([[-0.02, 0, 0], [0.14, 0.24, 0], [0.34, 0.46, 0], [0.5, 0.58, 0]], 0.165, 18), clay, [0, 0, 0], [0, 0, 0], body)
  man.add(mould(ball(0.215, 24), (p) => p.set(p.x * 1.1, p.y * 0.86, p.z * 1.28)), clay, [0.43, 0.53, 0], [0, 0, 0.6], body)
  man.add(tube([[0.52, 0.6, 0], [0.63, 0.7, 0]], 0.075, 12), clay, [0, 0, 0], [0, 0, 0], body)
  const skull = new THREE.Group()
  skull.position.set(0.7, 0.82, 0)
  body.add(skull)
  man.add(mould(ball(0.15, 26), (p) => p.set(p.x * 0.95 + Math.max(0, -p.y) * 0.16, p.y * 1.16, p.z * 0.84)), clay, [0, 0, 0], [0, 0, 0], skull)
  man.add(new THREE.ConeGeometry(0.036, 0.1, 10), clay, [0.155, -0.005, 0], [0, 0, -1.9], skull)
  man.add(mould(ball(0.16, 26), (p) => p.set(p.x * 0.96 - 0.03, p.y * 0.95 + 0.055 + Math.sin(p.x * 40) * Math.sin(p.z * 40) * 0.012, p.z * 0.95)), { color: 0x3a241a, roughness: 1, bump: sheet }, [-0.012, 0.018, 0], [0, 0, 0.25], skull)
  man.add(mould(ball(0.1, 18), (p) => p.set(p.x * 0.8, p.y * 1.05, p.z * 0.95)), { color: 0x3a241a, roughness: 1, bump: sheet }, [0.075, -0.135, 0], [0, 0, 0.3], skull)
  // He is smiling.
  man.add(new THREE.TorusGeometry(0.042, 0.009, 6, 16, Math.PI), { color: 0xf6e8d4, roughness: 0.6 }, [0.147, -0.062, 0], [Math.PI, Math.PI / 2, 0], skull)
  man.add(mould(new THREE.CylinderGeometry(0.2, 0.31, 0.44, 30, 6, true), (p) => p.multiply(new THREE.Vector3(1, 1, 0.95 + Math.sin(Math.atan2(p.z, p.x) * 9) * 0.05))), cloth, [-0.07, -0.1, 0], [0, 0, -0.28], body)
  for (const side of [-1, 1]) {
    man.add(tube([[0.44, 0.56, side * 0.22], [0.72, 0.42, side * 0.28], [0.96, 0.56, side * 0.2]], 0.058, 12), clay, [0, 0, 0], [0, 0, 0], body)
    man.add(mould(ball(0.075, 14), (p) => p.set(p.x * 0.5, p.y * 1.25, p.z)), clay, [1, 0.6, side * 0.19], [0, 0, 0], body)
  }
  const legs = [-1, 1].map((side) => {
    const [thigh, shin] = [new THREE.Group(), new THREE.Group()]
    thigh.position.set(-0.05, -0.06, side * 0.12)
    shin.position.y = -0.43
    body.add(thigh)
    thigh.add(shin)
    man.add(turned([[0, -0.46], [0.062, -0.43], [0.088, -0.2], [0.1, 0], [0, 0.06]], 18), clay, [0, 0, 0], [0, 0, 0], thigh)
    man.add(turned([[0, -0.44], [0.04, -0.42], [0.075, -0.14], [0.062, 0], [0, 0.04]], 18), clay, [0, 0, 0], [0, 0, 0], shin)
    man.add(mould(ball(0.07, 14), (p) => p.set(p.x * 1.8 + 0.055, p.y * 0.62, p.z * 0.85)), clay, [0, -0.44, 0], [0, 0, 0], shin)
    return { side, thigh, shin }
  })
  let [climb, rolled] = [0.25, 0]
  man.touch = () => playTone({ frequency: 147, duration: 1.4, gain: 0.12, type: "triangle" })
  rock.touch = () => playNoise({ frequency: 130, duration: 0.7, gain: 0.7, q: 0.8 })
  const step = (dt: number, time: number) => {
    const isAwake = Math.max(rock.lit, man.lit)
    // Slowly up, then all the way down, then up again.
    climb = (climb + (dt / 34) * isAwake) % 1
    const up = climb < 0.8 ? climb / 0.8 : 1 - smoothstep(0.8, 1, climb)
    const isGoingUp = climb < 0.8
    const x = LOW + (HIGH - LOW) * up
    // It goes around the flower.
    const z = 0.12 - Math.exp(-(((x - 0.9) / 0.5) ** 2)) * 0.1
    rolled += (x - rock.group.position.x) / RADIUS
    rock.group.position.set(x, slopeAt(x, z) + RADIUS * 0.95, z)
    boulder.rotation.z = -rolled
    const behind = x - RADIUS - 0.86
    man.group.position.set(behind, slopeAt(behind, z) + 0.86, z)
    man.group.rotation.z = isGoingUp ? 0.02 : 0.16
    const walk = behind * 5.6
    body.position.y = Math.abs(Math.sin(walk)) * 0.035
    body.rotation.z = Math.sin(time * 1.3) * 0.012
    for (const { side, thigh, shin } of legs) {
      const swing = Math.sin(walk + (side > 0 ? Math.PI : 0))
      thigh.rotation.z = 0.02 + swing * 0.5
      shin.rotation.z = -0.24 - Math.max(0, -Math.cos(walk + (side > 0 ? Math.PI : 0))) * 0.6
    }
  }

  // The top

  const summit = world.thing("summit", { at: isTall ? onSlope(2.75, -1.3, 0.1) : onSlope(7.4, 0, 0.1), pool: 3, reach: 2.6, anchor: [-0.75, 0.1, 0.8], heart: [0, 0.9, 0] })
  summit.add(rod(0.028, 0.036, 2, 12), { color: 0xd8c39a, roughness: 0.8, bump: sheet }, [0, 1, 0])
  summit.add(ball(0.055, 14), { color: 0xd8ae5a, metalness: 0.9, roughness: 0.3 }, [0, 2.02, 0])
  const flag = new THREE.PlaneGeometry(1.15, 0.66, 26, 10)
  const still = flag.attributes.position.clone()
  summit.add(flag, { color: 0xd64b34, roughness: 0.9, bump: sheet, isDoubleSided: true }, [0.6, 1.62, 0])
  summit.many(stone(6, 2), { color: 0x8d8078, roughness: 1, bump: sheet }, [[-0.24, 0.1, 0.16, 0.22], [0.2, 0.08, 0.2, 0.19], [0, 0.09, -0.24, 0.24], [-0.02, 0.28, 0.02, 0.16], [0.3, 0.06, -0.1, 0.15]].map(([x, y, z, size]) => placeAt([x, y, z], [x * 9, z * 9, 0], size)))
  summit.update = (_, time) => {
    for (let i = 0; i < still.count; i++) {
      const u = still.getX(i) / 1.15 + 0.5
      flag.attributes.position.setXYZ(i, still.getX(i) - u * 0.05, still.getY(i) + Math.sin(time * 2.6 - u * 5) * 0.05 * u, Math.sin(time * 4.4 - u * 8) * 0.1 * u)
    }
    flag.attributes.position.needsUpdate = true
  }

  // What was read on the way

  const book = world.thing("book", { at: isTall ? onSlope(1.45, 5.4, -0.12) : onSlope(4.9, 3.5, -0.12), turn: -0.32, pool: 2.4, reach: 2, anchor: [0, -0.42, 0.5], heart: [0, 0.1, 0] })
  const lying = new THREE.Group()
  lying.rotation.set(0.72, 0, 0.12)
  book.group.add(lying)
  const printed = (isRight: boolean) => paint(512, 680, (c) => {
    c.fillStyle = "#f4ecd8"
    c.fillRect(0, 0, 512, 680)
    c.fillStyle = "#2b2622"
    if (isRight) {
      // The answer.
      c.fillStyle = "rgba(43,38,34,.5)"
      c.font = "400 24px serif"
      c.fillText("43", 440, 640)
      return
    }
    c.font = "500 62px serif"
    c.fillText(t("Pourquoi ?", "Why?"), 70, 150)
    for (let y = 210; y < 590; y += 26) c.fillRect(70, y, y === 574 ? 180 : 330 + ((y * 37) % 42), 5)
    c.font = "400 24px serif"
    c.fillText("42", 62, 640)
  })
  book.add(box(2.1, 0.05, 1.42, 0.02), { color: 0x7c2f22, roughness: 0.7, bump: sheet }, [0, -0.03, 0], [0, 0, 0], lying)
  for (const side of [-1, 1]) {
    const page = mould(new THREE.PlaneGeometry(1, 1.32, 30, 2).rotateX(-Math.PI / 2), (p) => {
      const u = side > 0 ? p.x + 0.5 : 0.5 - p.x
      p.set(side * u, 0.2 * Math.sin(Math.PI * Math.min(1, u * 1.12) ** 0.55) * (1 - u * 0.35) + 0.02, p.z)
    })
    book.add(page, { color: 0xffffff, map: printed(side > 0), roughness: 0.95, isDoubleSided: true }, [0, 0, 0], [0, 0, 0], lying)
    for (let i = 1; i < 4; i++) book.add(page.clone().scale(1 - i * 0.006, 1 - i * 0.2, 1), { color: 0xe2d6ba, roughness: 1, isDoubleSided: true, isInkless: true }, [0, 0, 0], [0, 0, 0], lying)
  }
  const turning = mould(new THREE.PlaneGeometry(1, 1.32, 16, 2).rotateX(-Math.PI / 2).translate(0.5, 0, 0), (p) => (p.y = Math.sin(p.x * Math.PI) * 0.16))
  const leaf = book.add(turning, { color: 0xf4ecd8, roughness: 0.95, isDoubleSided: true, isInkless: true }, [0, 0.03, 0], [0, 0, 0], lying)
  book.update = (_, time, lit) => (leaf.rotation.z = 0.12 + smoothstep(0.75, 1, Math.sin(time * 0.42)) * 2.7 * lit)

  const bust = world.thing("bust", { at: isTall ? onSlope(-2.2, 4.6, 0.1) : onSlope(-4.9, 1.3, 0.1), turn: 0.5, pool: 3, reach: 2.8, anchor: [0, 0.6, 0.6], heart: [0, 1.8, 0] })
  const marble = { color: 0xe6e0d6, roughness: 0.55, bump: sheet }
  bust.add(box(0.86, 0.12, 0.76, 0.03), { color: 0xb9ab98, roughness: 0.9, bump: sheet }, [0, 0.05, 0])
  bust.add(turned([[0, 0], [0.36, 0], [0.36, 0.08], [0.27, 0.14], [0.25, 0.75], [0.33, 0.83], [0.33, 0.92], [0, 0.92]], 40), { color: 0xb9ab98, roughness: 0.9, bump: sheet }, [0, 0.1, 0])
  bust.add(turned([[0, 0], [0.2, 0], [0.1, 0.1], [0.12, 0.17], [0, 0.18]], 30), marble, [0, 1.02, 0])
  bust.add(mould(ball(0.45, 44), (p) => p.set(p.x * 1.06, Math.max(-0.13, p.y * 0.56) + Math.max(0, 0.18 - Math.abs(p.x)) * 0.4, p.z * 0.56)), marble, [0, 1.3, 0])
  bust.add(turned([[0.15, 0], [0.13, 0.14], [0.14, 0.32]], 26), marble, [0, 1.46, 0.02])
  bust.add(mould(ball(0.3, 50), (p) => {
    const jaw = Math.max(0, -p.y / 0.3)
    p.set(p.x * (0.82 - jaw * 0.2), p.y * 1.24, p.z * (0.98 - jaw * 0.08) + jaw * 0.03)
    // Deep-set eyes under a heavy brow.
    for (const side of [-1, 1]) p.z -= 0.055 * Math.exp(-(((p.x - side * 0.1) / 0.055) ** 2 + ((p.y - 0.045) / 0.045) ** 2)) * Number(p.z > 0)
    if (p.z > 0) p.z += 0.036 * Math.exp(-(((p.y - 0.115) / 0.035) ** 2)) * Math.max(0, 1 - Math.abs(p.x) * 4)
  }), marble, [0, 1.98, 0.03])
  bust.add(mould(new THREE.ConeGeometry(0.056, 0.2, 14), (p) => (p.z *= 1.1)), marble, [0, 1.985, 0.335], [-0.34, 0, 0])
  for (const side of [-1, 1]) bust.add(mould(ball(0.06, 14), (p) => p.set(p.x * 0.45, p.y * 1.2, p.z * 0.8)), marble, [side * 0.25, 1.97, 0])
  bust.add(mould(ball(0.31, 44), (p) => p.set(p.x * 0.88, p.y * 1.02 + 0.05, p.z * 0.96 - 0.035).multiplyScalar(1 + Math.sin(Math.atan2(p.x, p.z) * 17 + p.y * 12) * 0.022)), { ...marble, color: 0xd3cbbd }, [0, 2.1, -0.045], [-0.3, 0, 0])
  // The moustache has its own plans.
  const moustache = new THREE.Group()
  moustache.position.set(0, 1.845, 0.335)
  bust.group.add(moustache)
  for (const side of [-1, 1]) for (let i = 0; i < 7; i++) {
    const low = i * 0.026
    bust.add(tube([[side * 0.012, 0.03 - low * 0.5, 0.025], [side * 0.12, 0.012 - low, 0.05 - i * 0.004], [side * (0.225 - i * 0.008), -0.065 - low, 0.005], [side * (0.262 - i * 0.012), -0.13 - low * 0.8, -0.05]], 0.032 - i * 0.0015, 8), { color: 0x4a3426, roughness: 0.9, bump: sheet }, [0, 0, 0], [0, 0, 0], moustache)
  }
  bust.update = (_, time, lit) => (moustache.rotation.z = Math.sin(time * 9) * 0.05 * lit * smoothstep(0.86, 1, Math.sin(time * 0.7)))

  const star = world.thing("star", { at: isTall ? [1.4, 8.1, -4] : [-3, 7.35, -4], pool: 0.1, reach: 2.6, anchor: [0, -1.25, 0], heart: [0, 0, 0] })
  const dancer = new THREE.Group()
  star.group.add(dancer)
  const five: [number, number][] = Array.from({ length: 10 }, (_, i) => {
    const [angle, radius] = [(i * Math.PI) / 5, i % 2 ? 0.36 : [0.92, 0.86, 1, 0.94, 0.9][i / 2]]
    return [Math.sin(angle) * radius, Math.cos(angle) * radius]
  })
  const curved = slab(five, 0.1, 0.07)
  const flatStar = curved.attributes.position.clone()
  const gold = star.matter({ color: 0xffe2a0, emissive: 0xffcf6a, glow: 1.2, roughness: 0.4 })
  gold.fog = false
  world.ink(star.add(curved, gold, [0, 0, 0], [0, 0, 0], dancer), star.id)
  const trail = star.matter({ color: 0xffe2a0, emissive: 0x9db9ff, glow: 0.9 })
  trail.fog = false
  for (let i = 0; i < 3; i++) star.add(tube([[-0.9 - i * 0.12, -0.5 + i * 0.3, -0.2], [-1.5 - i * 0.1, -0.2 + i * 0.32, -0.3], [-1.9, 0.3 + i * 0.22, -0.4], [-2.4 + i * 0.15, 0.34 + i * 0.3, -0.5]], 0.022, 6), trail)
  star.update = (_, time, lit) => {
    const beat = time * 2.4
    dancer.rotation.z = Math.sin(beat) * 0.26
    dancer.position.set(Math.sin(beat * 0.5) * 0.24, Math.abs(Math.sin(beat)) * 0.2 * lit, 0)
    // Each arm bends a little late.
    for (let i = 0; i < flatStar.count; i++) {
      const [x, y] = [flatStar.getX(i), flatStar.getY(i)]
      const far = Math.max(0, Math.hypot(x, y) - 0.3)
      const bend = Math.sin(beat - far * 2.4 + Math.sign(x) * 0.5) * far * 0.42
      curved.attributes.position.setXY(i, x * Math.cos(bend) - y * Math.sin(bend), x * Math.sin(bend) + y * Math.cos(bend))
    }
    curved.attributes.position.needsUpdate = true
  }

  const sunX = isTall ? -6.6 : -11.6
  const sun = world.thing("sun", { at: [sunX, 3.7, -24], pool: 0.1, reach: 6, anchor: [2.7, 0.3, 1], heart: [0, 0, 0] })
  const fire = sun.matter({ color: 0, emissive: 0xffa24a, glow: 1.9 })
  fire.fog = false
  world.ink(sun.add(mould(new THREE.CircleGeometry(2.05, 70), (p) => (p.z = 0.3 - p.lengthSq() * 0.06)), fire), sun.id)
  const rays = new THREE.Group()
  sun.group.add(rays)
  for (let i = 0; i < 16; i++) sun.add(slab([[-0.13, 2.45], [0.13, 2.45], [0, i % 2 ? 3 : 3.5]], 0.02, 0), fire, [0, 0, -0.1], [0, 0, (i / 16) * Math.PI * 2], rays)
  sun.update = (_, time, lit) => ((rays.rotation.z = time * 0.03), (warm.intensity = lit * 2.6), (sun.group.position.y = 2.6 + lit * 1.2))

  const flower = world.thing("flower", { at: isTall ? onSlope(-1.15, 1.7, 0.02) : onSlope(-2, 0.75, 0.02), pool: 1.6, reach: 1.2, anchor: [0, -0.16, 0.4], heart: [0, 0.4, 0] })
  const stalk = new THREE.Group()
  flower.group.add(stalk)
  const green = { color: 0x6f9a4a, roughness: 0.8, isDoubleSided: true }
  flower.add(tube([[0, -0.03, 0], [-0.04, 0.25, 0], [0.03, 0.5, 0], [0.02, 0.72, 0.03]], 0.014, 8), green, [0, 0, 0], [0, 0, 0], stalk)
  for (const [y, turn, size] of [[0.1, 0.4, 0.3], [0.16, 3.4, 0.26], [0.3, 1.9, 0.16]]) flower.add(mould(new THREE.PlaneGeometry(1, 1, 12, 4), (p) => {
    const u = p.x + 0.5
    p.set(u * size, Math.sin(u * 2.4) * size * 0.45, p.y * size * 0.34 * Math.sin(Math.PI * u ** 0.8) * (1 + Math.sin(u * 40) * 0.2))
  }), green, [0, y, 0], [0, turn, 0], stalk)
  for (let i = 0; i < 5; i++) flower.add(mould(new THREE.CircleGeometry(0.16, 22), (p) => {
    const far = Math.max(0, p.y + 0.16) / 0.32
    p.set(p.x * (1.15 + Math.sin(far * 9) * 0.05), (p.y + 0.16) * 0.82, far ** 2 * 0.1 + Math.sin(p.x * 34) * 0.01)
  }), { color: 0xe0412c, roughness: 0.75, isDoubleSided: true, emissive: 0x7a1008, glow: 0.3 }, [0.02, 0.72, 0.03], [0, 0, 0], stalk).rotation.set(0.9, (i / 5) * Math.PI * 2, 0, "YXZ")
  flower.add(ball(0.045, 16), { color: 0x1c1714, roughness: 1 }, [0.02, 0.745, 0.03], [0, 0, 0], stalk)
  flower.update = (_, time) => (stalk.rotation.z = Math.sin(time * 1.7) * 0.07)

  const shoe = world.thing("shoe", { at: isTall ? onSlope(-0.3, 6.6, -0.02) : onSlope(1, 3.3, -0.02), turn: -0.45, pool: 1.8, reach: 1.4, anchor: [0, -0.24, 0.4], heart: [0, 0.2, 0] })
  const worn = new THREE.Group()
  worn.rotation.z = TILT * 0.4
  shoe.group.add(worn)
  const leather = { color: 0x7a4a2c, roughness: 0.7, bump: sheet }
  const profile: [number, number][] = [[-0.36, 0.06], [-0.37, 0.3], [-0.33, 0.6], [-0.02, 0.62], [0.02, 0.42], [0.14, 0.32], [0.34, 0.27], [0.47, 0.2], [0.51, 0.1], [0.48, 0.05]]
  shoe.add(mould(slab(new THREE.SplineCurve(profile.map(([x, y]) => new THREE.Vector2(x, y))).getPoints(50).map(({ x, y }) => [x, y]), 0.18, 0.05), (p) => {
    const toe = smoothstep(0.1, 0.5, p.x)
    p.z = (p.z - 0.09) * (1.05 + toe * 0.25 - smoothstep(0.35, 0.62, p.y) * 0.1) * (1 - smoothstep(0.42, 0.58, p.x) * 0.4)
  }), leather, [0, 0, 0], [0, 0, 0], worn)
  shoe.add(mould(ball(0.1, 20), (p) => p.set(p.x * 1.45, p.y * 0.2, p.z * 0.75)), { color: 0x120c08, roughness: 1 }, [-0.175, 0.655, 0], [0, 0, -0.03], worn)
  shoe.add(mould(box(0.94, 0.07, 0.3, 0.03), (p) => (p.y += p.x > 0.25 ? (p.x - 0.25) * 0.3 : 0)), { color: 0x33261c, roughness: 1, bump: sheet }, [0.07, 0.02, 0], [0, 0, 0], worn)
  // The sole is coming off, like a grin.
  shoe.add(box(0.26, 0.03, 0.25, 0.012), { color: 0x33261c, roughness: 1 }, [0.5, -0.02, 0], [0, 0, -0.32], worn)
  for (let i = 0; i < 5; i++) shoe.add(tube([[0.02 + i * 0.055, 0.45 - i * 0.042, -0.08], [0.045 + i * 0.055, 0.475 - i * 0.042, 0], [0.02 + i * 0.055, 0.45 - i * 0.042, 0.1]], 0.012, 6), { color: 0xe0d0ae, roughness: 1 }, [0, 0, 0], [0, 0, 0], worn)
  shoe.add(tube([[0.02, 0.47, 0.1], [-0.02, 0.34, 0.2], [0.09, 0.16, 0.22], [0.02, 0.03, 0.27]], 0.011, 6), { color: 0xe0d0ae, roughness: 1 }, [0, 0, 0], [0, 0, 0], worn)

  let day = 0
  world.update = (dt, time) => {
    heaven.uTime.value = time
    step(dt, time)
    let sum = 0
    for (const { lit } of world.things.values()) sum += lit
    day += (sun.lit * 0.6 + (sum / world.things.size) * 0.25 - day) * (1 - Math.exp(-dt * 0.9))
    heaven.uDay.value = day
    world.common.uEverywhere.value = 0.07 + slope.lit * 0.5 + day * 0.8
    skylight.intensity = 0.55 + day * 0.7
    key.intensity = 1 + day * 0.5
    ;(world.scene.fog as THREE.FogExp2).color.setRGB(0.05 + day * 0.5, 0.055 + day * 0.26, 0.11 + day * 0.22)
  }
  return world
}

export const place: PlaceModule = { names, line: t("Une montagne, et quelqu’un dessus.\nÇa dure depuis longtemps.", "A mountain, and somebody on it.\nThis has been going on for a while."), build }
