import * as THREE from "three"
import { createRandom } from "../../../../shared/random.ts"
import { clamp, smoothstep } from "../../../../shared/math.ts"
import { enrich } from "../glsl.ts"
import { ball, type Quality, smooth, type Thing } from "./thing.ts"

/** Smooth random values around a cylinder: they close on themselves. */
function createWaves(seed: number, count: number): (angle: number) => number {
  const random = createRandom(seed)
  const waves = Array.from({ length: count }, (_, i) => [i + 1, random() * Math.PI * 2, (0.6 + random() * 0.4) / (i + 1) ** 0.7] as const)
  return (angle) => waves.reduce((sum, [turns, shift, power]) => sum + Math.sin(angle * turns + shift) * power, 0)
}

/** A hair, that the way crosses from one edge to the other: tiles of keratin overlapping like those of a roof. */
export function createHair({ detail }: Quality): Thing {
  const group = new THREE.Group()
  const strand = new THREE.Group()
  strand.position.set(0.5, -0.62, 0)
  strand.rotation.set(0.1, 0.36, 0, "YXZ")
  group.add(strand)
  const [along, around] = detail < 1 ? [460, 120] : [820, 200]
  const long = 15
  const tiles = 35
  const angles = Array.from({ length: around + 1 }, (_, k) => (k / around) * Math.PI * 2)
  const edges = Array.from({ length: tiles + 3 }, (_, i) => angles.map(createWaves(100 + i, 9)))
  const positions = new Float32Array((along + 1) * (around + 1) * 3)
  const depths = new Float32Array((along + 1) * (around + 1) * 2)
  const index: number[] = []
  for (let i = 0; i <= along; i++) {
    const z = (i / along - 0.42) * long
    for (let k = 0; k <= around; k++) {
      const angle = angles[k]
      const at = (i / along) * tiles
      // Free edge of each tile, uneven, then its slope under the next one.
      let row = Math.floor(at) + 1
      const edge = (n: number) => n + edges[clamp(n, 0, tiles + 2)][k] * 0.17
      while (row > 0 && edge(row) > at) row--
      while (edge(row + 1) <= at) row++
      const share = clamp((at - edge(row)) / Math.max(0.05, edge(row + 1) - edge(row)), 0, 1)
      const lip = smoothstep(0, 0.05, share)
      // Cut at one end, worn at the other.
      const tip = Math.sqrt(smoothstep(0, 0.22, i / along)) * (1 - 0.35 * smoothstep(0.7, 1, i / along)) * smoothstep(1, 0.997, i / along)
      const height = (0.5 * (0.955 + 0.045 * (1 - share) * lip) + Math.sin(angle * 2 + z * 0.4) * 0.006) * tip
      const vertex = i * (around + 1) + k
      positions.set([Math.cos(angle) * height, Math.sin(angle) * height * 0.94, z], vertex * 3)
      depths.set([share, row], vertex * 2)
      if (i < along && k < around) index.push(vertex, vertex + 1, vertex + around + 1, vertex + 1, vertex + around + 2, vertex + around + 1)
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3))
  geometry.setAttribute("tile", new THREE.BufferAttribute(depths, 2))
  geometry.setIndex(index)
  geometry.computeVertexNormals()
  const keratin = enrich(new THREE.MeshPhysicalMaterial({ color: "#7a3d14", roughness: 0.38, clearcoat: 0.55, clearcoatRoughness: 0.3 }), {
    common: "varying vec2 vTile;\n#ifdef IS_VERTEX\nattribute vec2 tile;\n#endif\nfloat grit(vec3 p) { return fbm3(p * vec3(38.0, 38.0, 4.0)) * 0.7 + noise(p * 60.0) * 0.3; }",
    vertex: "vTile = tile;",
    fragment: /* glsl */ `
      float e = 0.003; float h = grit(vPlace);
      vec3 slope = vec3(grit(vPlace + vec3(e, 0, 0)) - h, grit(vPlace + vec3(0, e, 0)) - h, grit(vPlace + vec3(0, 0, e)) - h) / e;
      normal = lean(normal, slope * 0.012);
      float shade = hash1(vTile.y * 3.7);
      float edge = 1.0 - max(0.0, dot(normal, normalize(vViewPosition)));
      diffuseColor.rgb = mix(vec3(0.20, 0.075, 0.018), vec3(0.70, 0.34, 0.10), 0.35 + shade * 0.25 + h * 0.4);
      diffuseColor.rgb *= mix(0.25, 1.0, smoothstep(0.0, 0.10, vTile.x)) * mix(1.0, 0.55, vTile.x);
      roughnessFactor = 0.30 + h * 0.22;
      // Thin edges let the light through.
      totalEmissiveRadiance += vec3(1.0, 0.42, 0.10) * (pow(edge, 3.0) * 0.55 + smoothstep(0.16, 0.05, vTile.x) * smoothstep(0.02, 0.05, vTile.x) * 0.16);`,
  })
  const build = keratin.onBeforeCompile
  keratin.onBeforeCompile = (shader, renderer) => {
    build.call(keratin, shader, renderer)
    shader.vertexShader = `#define IS_VERTEX\n${shader.vertexShader}`
  }
  const mesh = new THREE.Mesh(geometry, keratin)
  mesh.castShadow = mesh.receiveShadow = true
  mesh.frustumCulled = false
  strand.add(mesh)
  return { group }
}

/** A grain of quartz: broken faces, worn edges, and the light that wanders inside. */
export function createSand({ detail }: Quality): Thing {
  const group = new THREE.Group()
  const grain = new THREE.Group()
  grain.position.set(0.5, -0.5, -0.18)
  group.add(grain)
  const random = createRandom(31)
  const cuts = Array.from({ length: 26 }, () => ({ way: new THREE.Vector3(random() * 2 - 1, random() * 2 - 1, random() * 2 - 1).normalize(), reach: 0.33 + random() ** 1.5 * 0.13 }))
  const geometry = ball(1, detail < 1 ? 140 : 300)
  const at = geometry.getAttribute("position")
  const point = new THREE.Vector3()
  for (let i = 0; i < at.count; i++) {
    point.fromBufferAttribute(at, i).normalize()
    // Distance to the nearest cut, their meeting lines rounded by thousands of years of rolling.
    let sum = 0
    for (const { way, reach } of cuts) {
      const facing = point.dot(way)
      if (facing > 0.1) sum += (facing / reach) ** 54
    }
    point.multiplyScalar(Math.min(0.49, sum ** (-1 / 54)))
    at.setXYZ(i, point.x * 1.1, point.y * 0.96, point.z)
  }
  smooth(geometry)
  const quartz = enrich(new THREE.MeshPhysicalMaterial({ color: "#5a3414", roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.06, ior: 1.54 }), {
    common: /* glsl */ `
      float chips(vec3 p) {
        // Breaks in the shape of shells, then the frost left by the wind.
        vec3 q = p * 6.0 + fbm3(p * 4.0) * 1.4; float c = cells(q).x;
        return sin(c * 24.0) * 0.045 * smoothstep(0.75, 0.15, c) + fbm3(p * 11.0) * 0.35 + noise(p * 70.0) * 0.05;
      }
      /** A direction of its own for each piece of a broken mirror. */
      vec3 shard(vec3 x) {
        vec3 i = floor(x); vec3 f = fract(x); float a = 8.0; vec3 id = i;
        for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int w = -1; w <= 1; w++) {
          vec3 g = vec3(float(w), float(y), float(z)); vec3 r = g + hash33(i + g) - f; float d = dot(r, r);
          if (d < a) { a = d; id = i + g; }
        }
        return hash33(id + 7.0) - 0.5;
      }`,
    fragment: /* glsl */ `
      float e = 0.002; float h = chips(vPlace);
      vec3 slope = vec3(chips(vPlace + vec3(e, 0, 0)) - h, chips(vPlace + vec3(0, e, 0)) - h, chips(vPlace + vec3(0, 0, e)) - h) / e;
      vec3 eye = normalize(vViewPosition);
      float frost = smoothstep(0.50, 0.68, fbm3(vPlace * 5.0 + 3.0));
      normal = lean(normal, slope * mix(0.06, 0.17, frost));
      roughnessFactor = mix(0.09, 0.55, frost);
      mat3 back = transpose(normalMatrix) / dot(normalMatrix[0], normalMatrix[0]) * length(normalMatrix[0]);
      vec3 ray = normalize(back * refract(-eye, normal, 1.0 / 1.54));
      // How much stone the ray goes through, and what it meets there.
      float along = dot(ray, vPlace); float thick = -along + sqrt(max(0.0, along * along + 0.2 - dot(vPlace, vPlace)));
      vec3 far = vPlace + ray * thick * 0.75;
      vec3 veils = vec3(0.0); vec3 p = vPlace;
      for (int i = 0; i < 6; i++) {
        p += ray * thick * 0.15;
        float veil = smoothstep(0.52, 0.74, fbm3(p * vec3(6.0, 9.0, 6.0) + 11.0));
        veils += vec3(1.0, 0.80, 0.52) * veil * (1.0 - float(i) * 0.13);
      }
      vec3 deep = pow(vec3(0.97, 0.66, 0.30), vec3(0.5 + thick * 3.4));
      vec3 inside = vec3(0.0);
      #ifdef ENVMAP_TYPE_CUBE_UV
        // The far side sends the light back, face by face.
        vec3 bounce = normalize(ray + shard(far * 7.0) * 1.5);
        vec3 world = normalize((vec4(normalMatrix * bounce, 0.0) * viewMatrix).xyz);
        inside = textureCubeUV(envMap, world, 0.12).rgb * 1.1 + textureCubeUV(envMap, normalize(world + shard(far * 15.0)), 0.3).rgb * 0.55;
      #endif
      float edge = 1.0 - max(0.0, dot(normal, eye));
      diffuseColor.rgb = mix(vec3(0.10, 0.045, 0.012), vec3(0.62, 0.42, 0.24), frost * 0.8);
      totalEmissiveRadiance += deep * (inside * 0.8 + veils * 0.10 + 0.035) * mix(1.0, 0.35, frost) + vec3(1.0, 0.66, 0.32) * pow(edge, 4.0) * 0.4;`,
  })
  const mesh = new THREE.Mesh(geometry, quartz)
  mesh.castShadow = mesh.receiveShadow = true
  grain.add(mesh)
  return {
    group,
    update: ({ time }) => {
      grain.rotation.set(0.3, time * 0.05, 0.2)
    },
  }
}
