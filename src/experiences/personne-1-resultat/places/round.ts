import * as THREE from "three"
import { createRandom } from "../../../shared/random.ts"
import { follow } from "./songs.ts"

/** How loud the voice is in the round, ten times a second, from 0 to z. Measured on the video itself. */
const VOICE =
  "998866778875544577654434676644347766559ijreeechijjiikopggfeecedfihgggdcb9bilonegeeggceccaceebbba98aba998889cda999qhgmwrhgoefedeeeceeeddeceadfcddcdcegdfgeeddgfhfbdfiqwxsuzmgpzzqgnli" +
  "kedewuighiivqtthnrssfwpcjzzobilkmrrzfwnsegjjigluhplkkexjihizzymifjpojqscldhrs8ibhdshpngyu8izzcdmsrrmonrnpilhoudk7m8tjqmpvdbczyqenqlrjtjhlpmhqjhdqdikt8m8wrcedzzrhjqrmmzhsoiqkfmvuxil" +
  "mqcqfwscdgzzoloumtpmfprjonjjofyogkrdrdvjedgzm9umu8wjjjjpu7pyjpjqvtunkbdvk8kzxjammhgmltsoorgujhjgqfvxymifbssijbejxoamlkcloiu9txpcdddd8vzlrznujitjcmgohtmmlskunlgqiqwviqopwfavcdqfkmpj" +
  "zprfnpwnfctzqhqtrlklvapyksdjdhckigketkynpgfuqokrvmmjkvfmscep5jf9igavwx4kv6tmcdiwzsbpuq6esufregekzkocvuhezlhvexonfijkqwgehrjyckkmxgkuimzcgtkswwolndvszehkfhsweip8cejiqrxhskiqsghfesul" +
  "sdvusrkbwhgcrsivjihknodsmvcukjue7roredvkmybh9hccajlsroslpyjhhnnmwqubpdeekjfdczmtbnilsgkjmndqglfllqtagsv9qdeqajuoeddjmrzfxamcqhfhppmgrntvlrgbuequwhtfsvwbflflso9xkkigjruwboltzwmimlww" +
  "or9qmfv9gfmsokonolnpsxxplzbeyzeswfzpmdmlpnfnfzopml8iqse7toktfbaaabfnkszmzyqjfgfuutskufxfpqtepfegromkjpjxenooioguchhgtucluakwfoigfirinqyzpmnjjtxmolvuotvxpkcvaumfcmopefxkvdvixsjthtlx" +
  "rzrrylftzzixefspqsffusirmvlsprfsshsihxskrwtgjjxhtqjjouhqntpfdmjnhjmjtiytlwlngjkqsmsjudznvhwpriktpqvcmkuhutheptawxiqjhtbrzqhwzgshfgfelzidzdmftzmzh9cfdruhtipugtltlzocslpujuojmudnidhk" +
  "bzvjdzqkcuttwyslbhmlrvxlxetglgijtcqykqqioketombwkarutpzygrknfhcekertkxivfnvore9xclkygzmnzmvcaadgbuikrlizshdhuifzgnjpm9ovkodpuqu4sogrjjllywadzrhwcpkswcbxypkc8zzstfenivqk9zhofmtkwbos" +
  "gsh9piuuhdurtbkomqzcx9kpllxakauniesektkt9tdwprimuiwkhxovwfmepxpqrspesvqoymfczthfyngfqdyuxqehujq8wminmapzswndxqgdlgunduremzgcsbqeilhqmypdozvefqrigslojoilsbwnlgzizdjhvwgveixsrjzoofiu" +
  "tzqvzpzs8zlzpzggcvwxus9ywoatv9crzzkemvwvxyruwvutsurfyrukzdz8xngfizzrcpkdtytsvjqsprnpnucwgzdzizx9bvzsbgntrwlttvustrewnqsluqzixcxmfdpzycliysypyqqowdorqsczgtnzevdzrcevzwbhknwwtuozjrtu" +
  "auwvxkjwxjsmzlfdwzwgmkdrvwpdxlqusoujvuofmzqxjsl8pyzahjutpmzhussu8xzo9ecwrzzvjtxi8tzzv9aegghghhhhhhggfggfhjihhhiigeefefggggghihifecceeddcbdbdcbbcaaac68bcbgclfffffeeefeff9deiifeknigd" +
  "gdmzbxzuwfyzrcceffgff7cdmif8jfifxvzaqnsfcdddb7ag9988cd748b665aac8589655886547642255311211"
/** Seconds of the whole round. */
export const ROUND_LENGTH = 219
/** When the chorus calls the storm. */
const STORMS = [[15.5, 44], [162, 198]] as const

export function voiceAt(time: number): number {
  const at = time * 10
  const level = (i: number): number => parseInt(VOICE[Math.floor(i)] ?? "0", 36) / 35
  return level(at) + (level(at + 1) - level(at)) * (at % 1)
}

export const stormAt = (time: number): number => Math.max(...STORMS.map(([from, to]) => follow(time, [[from, 0], [from + 1.5, 1], [to - 2, 1], [to + 2, 0]])))

/** Rain and lightning over the ring, when the words ask for them. */
export class Storm {
  readonly group = new THREE.Group()
  private readonly rain: THREE.LineSegments
  private readonly uniforms = { uTime: { value: 0 }, uAmount: { value: 0 }, uFlash: { value: 0 } }
  private readonly bolts: THREE.Mesh[] = []
  /** How much light the lightning gives, from 0 to 1. */
  flash = 0

  constructor() {
    const random = createRandom(218)
    const drops = 900
    const [ends, seeds] = [new Float32Array(drops * 6), new Float32Array(drops * 2)]
    for (let i = 0; i < drops; i++) {
      const [x, z, seed] = [(random() - 0.5) * 7.5, (random() - 0.5) * 6 - 0.4, random()]
      ends.set([x, 0, z, x + 0.02, 0.34, z], i * 6)
      seeds.set([seed, seed], i * 2)
    }
    const shape = new THREE.BufferGeometry()
    shape.setAttribute("position", new THREE.BufferAttribute(ends, 3))
    shape.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 1))
    this.rain = new THREE.LineSegments(shape, new THREE.ShaderMaterial({
      uniforms: this.uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: "attribute float aSeed; uniform float uTime, uAmount; varying float vA; void main() { vec3 p = position; float fall = fract(aSeed * 17.0 + uTime * (1.15 + aSeed * 0.4)); p.y += 7.2 * (1.0 - fall); p.x -= (1.0 - fall) * 0.5; vA = step(aSeed, uAmount) * smoothstep(0.0, 0.1, fall); gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }",
      fragmentShader: "uniform float uFlash; varying float vA; void main() { gl_FragColor = vec4(vec3(0.42, 0.55, 0.85) * vA * (0.3 + uFlash), 1.0); }",
    }))
    this.rain.frustumCulled = false
    const hot = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 2.9, 4), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })
    for (let b = 0; b < 4; b++) {
      const path: THREE.Vector3[] = []
      let x = (random() - 0.5) * 4.5
      for (let i = 0; i <= 13; i++) path.push(new THREE.Vector3((x += (random() - 0.5) * 0.62), 7.4 - i * 0.42, -4.4 + random() * 0.2))
      const curve = new THREE.CurvePath<THREE.Vector3>()
      path.slice(1).forEach((point, i) => curve.add(new THREE.LineCurve3(path[i], point)))
      const bolt = new THREE.Mesh(new THREE.TubeGeometry(curve, 60, 0.02, 5), hot)
      this.bolts.push(bolt)
    }
    this.group.add(this.rain, ...this.bolts)
    this.group.traverse((object) => (object.userData.isShadeless = true))
    this.group.visible = false
  }

  update(clock: number, amount: number, isCalm: boolean): void {
    this.group.visible = amount > 0.01
    this.flash = 0
    if (!this.group.visible) return
    // One bolt every four seconds: a storm, not a strobe.
    const turn = clock / 4.1
    const since = (turn % 1) * 4.1
    const bright = isCalm ? 0 : Math.exp(-since * 3.4) * amount
    this.uniforms.uTime.value = clock
    this.uniforms.uAmount.value = amount
    this.uniforms.uFlash.value = bright
    this.flash = bright
    this.bolts.forEach((bolt, i) => (bolt.visible = i === Math.floor(turn * 7) % 4 && bright > 0.25))
  }
}
