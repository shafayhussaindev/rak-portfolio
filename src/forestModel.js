import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { Reflector } from 'three/examples/jsm/objects/Reflector.js'
import { boat } from './boat.js'
import { screen } from './cinema.js'
import { COVE, cove, coveBank, terrain } from './cove.js'
import { pigeons } from './pigeons.js'
import { pond } from './pond.js'
import { board, signpost, sparks } from './signs.js'
import { den, lot } from './den.js'
import { clearing, treehouse } from './treehouse.js'

// The forest behind the site: a stream winding between mossy banks. Metres, y up, water at y 0, the camera travels down -z.
// Scans and textures: polyhaven.com (CC0), compressed into public/forest. Terrain, trunks and water are built here.
// The world repeats every LOOP metres. It is cut into cells that hop ahead of the camera, so the walk never ends.

export const LOOP = 60
const CELL = 12, CELLS = LOOP / CELL, HALF = 17
const TAU = Math.PI * 2, K = TAU / LOOP

let seed = 11
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
const between = (a, b) => a + (b - a) * rand()
const pick = (list) => list[(rand() * list.length) | 0]
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
const lattice = (n) => { // smooth noise that repeats every n cells
  const g = Float32Array.from({ length: n * n }, rand)
  const at = (x, y) => g[(((y % n) + n) % n) * n + (((x % n) + n) % n)]
  return (x, y) => {
    const X = Math.floor(x), Y = Math.floor(y), u = smooth(0, 1, x - X), v = smooth(0, 1, y - Y)
    return (at(X, Y) * (1 - u) + at(X + 1, Y) * u) * (1 - v) + (at(X, Y + 1) * (1 - u) + at(X + 1, Y + 1) * u) * v - 0.5
  }
}
const n24 = lattice(24), n75 = lattice(75), n12 = lattice(12)

// --- the land ------------------------------------------------------------------------------
export const streamX = (z) => 1.3 * Math.sin(K * z + 0.5) + 0.75 * Math.sin(2 * K * z + 1.3)
const POND = 43 // metres upstream, where the water opens into a pond
const streamW = (z) => 1.95 + 0.4 * Math.sin(3 * K * z) + 3.7 * Math.exp(13.5 * (Math.cos(K * (z + POND)) - 1))
const STREAM = /* glsl */ `
float bank(vec2 p) { // metres from the water's edge, negative over water
  float k = ${K.toFixed(6)} * p.y;
  return abs(p.x - 1.3 * sin(k + 0.5) - 0.75 * sin(2.0 * k + 1.3)) - 1.95 - 0.4 * sin(3.0 * k) - 3.7 * exp(13.5 * (cos(k + ${(K * POND).toFixed(6)}) - 1.0));
}`
const bank = (x, z) => Math.abs(x - streamX(z)) - streamW(z)
function land(x, z) {
  const d = bank(x, z)
  const rough = smooth(-0.6, 1.2, d)
  return -0.6 * smooth(0.1, -1.5, d) + 0.34 * smooth(-0.1, 0.8, d) + 0.02 * Math.max(0, d) ** 2 + 0.05 * Math.max(0, d)
    + n24(x * 0.4, z * 0.4) * 0.5 * rough + n75(x * 1.25, z * 1.25) * (0.05 + 0.13 * rough)
}
const coveLand = terrain(n24, n75), glade = clearing(n24, n75), yard = lot(glade)
const here = { bank, land } // the map that shows: the valley, the cove of the UGC page, or the clearings of the Stories and Work pages

// --- where the signs stand: z along the stream, side of the water, which way they face -----------------
export const STOPS = {
  about: { z: -13.5, side: 1, out: 0.95, face: -0.42, lift: 1.5 },
  cases: { z: -28, side: -1, out: 0.6, face: 0.36, lift: 1.45 },
}
for (const s of Object.values(STOPS)) {
  const x = streamX(s.z) + s.side * (streamW(s.z) + s.out)
  s.at = new THREE.Vector3(x, land(x, s.z) + s.lift, s.z)
  s.dir = new THREE.Vector3(Math.sin(s.face), 0, Math.cos(s.face)) // towards the reader
  s.across = new THREE.Vector3(Math.cos(s.face), 0, -Math.sin(s.face))
}
// the last stop: looking down on the pond (a touch from the south, so north is up on the screen)
const LILIES = { at: new THREE.Vector3(streamX(-POND), 0, -POND), dir: new THREE.Vector3(0, 0.996, 0.09), across: new THREE.Vector3(1, 0, 0), up: new THREE.Vector3(0, 0, -1) }
// the screens of the films page, one per film, hung across the stream (the second at the far end of the pond)
const SCREENS = [-28.5, -47.5].map((z) => {
  const at = new THREE.Vector3(streamX(z), 0, z), face = Math.atan2(streamX(z + 6) - at.x, 6)
  const place = (x, d) => [at.x + x * Math.cos(face) + d * Math.sin(face), z - x * Math.sin(face) + d * Math.cos(face)]
  return { at, face, place, reach: streamW(z) + 1 }
})
// keep the signs, and the view of them, clear of trees and rocks
const blocked = (x, z, little) => Object.values(STOPS).some(({ at, dir }) => [[0, 1.7], [1, 1.35], [2, 1.2], [3, 1.1], [4, 1]].some(([d, r]) => Math.hypot(at.x + dir.x * d - x, at.z + dir.z * d - z) < r * (little ? 0.5 : 1)))

const clear = (x, z, little) => SCREENS.some(({ place, reach }) => [[-reach, 0, 1.1], [reach, 0, 1.1], [-2.85, 3.2, 0.9], [0, 1, 1.4], [0, 3, 1.3], [0, 5, 1.2], [0, 7, 1.1]]
  .some(([a, b, r]) => { const [px, pz] = place(a, b); return Math.hypot(px - x, pz - z) < r * (little ? 0.55 : 1) }))

// --- loading -------------------------------------------------------------------------------
const BASE = '/forest/'
const MODELS = ['rock_moss_set_01', 'rock_moss_set_02', 'dead_tree_trunk', 'dead_tree_trunk_02', 'tree_stump_01', 'fern_02', 'shrub_04', 'weed_plant_02', 'grass_medium_01', 'lantern']
const SETS = { moss: 'forrest_ground_01', leaves: 'brown_mud_leaves_01', bark: 'bark_brown_02', wood: 'wood_planks' }

async function load() {
  const gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  const tl = new THREE.TextureLoader()
  const tex = async (file, srgb) => {
    const t = await tl.loadAsync(BASE + file)
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.anisotropy = 8
    if (srgb) t.colorSpace = THREE.SRGBColorSpace
    return t
  }
  const set = async (id) => {
    const [map, normalMap, hra] = await Promise.all([tex(`${id}_diff.webp`, true), tex(`${id}_nor.webp`), tex(`${id}_hra.webp`)]) // hra: height, roughness, occlusion
    return { map, normalMap, hra }
  }
  const [models, sets, pano, env, person] = await Promise.all([
    Promise.all(MODELS.map(async (m) => [m, parts((await gltf.loadAsync(`${BASE}${m}.glb`)).scene)])),
    Promise.all(Object.entries(SETS).map(async ([k, id]) => [k, await set(id)])),
    tex('misty_pines.webp', true), tex('env.webp', true),
    gltf.loadAsync('/boat/character.glb').then((g) => g.scene),
  ])
  pano.wrapS = THREE.MirroredRepeatWrapping
  pano.wrapT = THREE.ClampToEdgeWrapping
  env.mapping = THREE.EquirectangularReflectionMapping
  return { models: Object.fromEntries(models), sets: Object.fromEntries(sets), pano, env, person }
}

// every mesh of a scan as { geo, mat }, unpacked to floats and centred on its own footprint
function parts(root) {
  const out = []
  root.updateMatrixWorld(true)
  root.traverse((m) => {
    if (!m.isMesh) return
    const geo = new THREE.BufferGeometry().setIndex(m.geometry.index)
    for (const k of ['position', 'normal', 'uv']) {
      const a = m.geometry.attributes[k], f = new Float32Array(a.count * a.itemSize)
      for (let i = 0; i < a.count; i++) for (let j = 0; j < a.itemSize; j++) f[i * a.itemSize + j] = a.getComponent(i, j)
      geo.setAttribute(k, new THREE.BufferAttribute(f, a.itemSize))
    }
    geo.applyMatrix4(m.matrixWorld)
    geo.computeBoundingBox()
    const c = geo.boundingBox.getCenter(new THREE.Vector3())
    out.push({ geo: geo.translate(-c.x, 0, -c.z), mat: m.material })
  })
  return out
}

// --- materials: patches on the standard PBR shader -------------------------------------------
export const wind = { uTime: { value: 0 }, uGust: { value: 0 }, uSunDir: { value: new THREE.Vector3(0, 0.4, -1) }, uSunCol: { value: new THREE.Color() } }

// scanned rock and dead wood: living moss on whatever faces up, dark and shiny at the waterline
function mossy(mat, moss, amount) {
  mat.onBeforeCompile = (s) => {
    s.uniforms.tMoss = { value: moss.map }
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vP; varying vec3 vN;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        mat4 toWorld = modelMatrix * instanceMatrix;
        vP = (toWorld * vec4(transformed, 1.0)).xyz; vN = normalize(mat3(toWorld) * objectNormal);`)
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vP; varying vec3 vN; uniform sampler2D tMoss;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        vec3 mossC = texture2D(tMoss, vP.xz * 0.8).rgb * vec3(0.72, 1.0, 0.5);
        float mossK = smoothstep(0.25, 0.75, normalize(vN).y + (dot(mossC, vec3(1.6)) - 0.45) + (dot(diffuseColor.rgb, vec3(0.6)) - 0.35)) * ${amount.toFixed(2)};
        float wet = 1.0 - smoothstep(0.02, 0.2, vP.y);
        diffuseColor.rgb = mix(diffuseColor.rgb, mossC, mossK * (1.0 - wet)) * (1.0 - 0.55 * wet);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(mix(roughnessFactor, 0.95, mossK), 0.16, wet);')
  }
  return mat
}

// leaves and grass: sway, and glow when the sun is behind them
function leafy(mat, sway) {
  Object.assign(mat, { transparent: false, alphaTest: 0.42, side: THREE.DoubleSide, alphaToCoverage: true, depthWrite: true })
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, wind)
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime, uGust;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec3 at = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        float lift = max(position.y, 0.0) + 0.25 * length(position.xz);
        float gust = 0.35 + uGust + 0.35 * sin(uTime * 0.7 + at.x * 0.35 + at.z * 0.25);
        transformed.x += (sin(uTime * 1.9 + at.x * 1.7 + at.z) * 0.5 + gust) * lift * lift * ${sway.toFixed(2)};
        transformed.z += sin(uTime * 2.3 + at.z * 2.1 + position.x * 6.0) * lift * lift * ${(sway * 0.45).toFixed(2)};`)
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uSunDir, uSunCol;')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        vec3 sunV = normalize((viewMatrix * vec4(uSunDir, 0.0)).xyz);
        reflectedLight.directDiffuse += diffuseColor.rgb * uSunCol * pow(max(dot(-geometryViewDir, sunV), 0.0), 3.0) * 0.35;`)
  }
  return mat
}

// forest floor: leaf litter and moss blended by their height maps, soaked near the water
function floor({ moss, leaves }) {
  const mat = new THREE.MeshStandardMaterial({ map: moss.map, normalMap: moss.normalMap, roughness: 1 })
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { tMossH: { value: moss.hra }, tLeaf: { value: leaves.map }, tLeafN: { value: leaves.normalMap }, tLeafH: { value: leaves.hra } })
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float litter; varying float vLitter; varying float vY;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLitter = litter; vY = position.y;')
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vLitter; varying float vY; uniform sampler2D tMossH, tLeaf, tLeafN, tLeafH;')
      .replace('#include <map_fragment>', `
        vec3 hA = texture2D(tMossH, vMapUv).rgb, hB = texture2D(tLeafH, vMapUv * 1.5).rgb;
        float k = smoothstep(-0.12, 0.12, (vLitter - 0.5) * 1.3 + (hB.r - hA.r) * 0.6);
        float wet = 1.0 - smoothstep(-0.02, 0.2, vY + (mix(hA.r, hB.r, k) - 0.5) * 0.08);
        diffuseColor.rgb *= mix(texture2D(map, vMapUv).rgb * vec3(0.8, 1.0, 0.62), texture2D(tLeaf, vMapUv * 1.5).rgb, k) * mix(hA.b, hB.b, k) * (1.0 - 0.6 * wet) * (1.0 - 0.5 * smoothstep(0.0, -0.3, vY));`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(mix(hA.g, hB.g, k), 0.24, wet * 0.85 * smoothstep(-0.05, 0.03, vY));')
      .replace('#include <normal_fragment_maps>', `
        vec3 mapN = mix(texture2D(normalMap, vNormalMapUv).xyz, texture2D(tLeafN, vNormalMapUv * 1.5).xyz, k) * 2.0 - 1.0;
        mapN.xy *= 1.3 - 0.7 * wet;
        normal = normalize(tbn * mapN);`)
  }
  return mat
}

// --- geometry ------------------------------------------------------------------------------
function ground(z0) {
  const nx = 150, nz = 72
  const geo = new THREE.PlaneGeometry(HALF * 2, CELL, nx, nz).rotateX(-Math.PI / 2).translate(0, 0, z0 + CELL / 2)
  const { position: p, normal: n, uv } = geo.attributes
  const litter = new Float32Array(p.count)
  const v = new THREE.Vector3()
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i)
    const z = p.getZ(i)
    x = Math.sign(x) * HALF * Math.abs(x / HALF) ** 1.5 // more triangles near the water
    const e = 0.06
    p.setXYZ(i, x, land(x, z), z)
    v.set(land(x - e, z) - land(x + e, z), 2 * e, land(x, z - e) - land(x, z + e)).normalize()
    n.setXYZ(i, v.x, v.y, v.z)
    uv.setXY(i, x / 2, -z / 2)
    litter[i] = 0.5 + n12(x * 0.2, z * 0.2) * 1.5 + 0.5 * smooth(0.9, -0.2, bank(x, z))
  }
  geo.setAttribute('litter', new THREE.BufferAttribute(litter, 1))
  geo.computeBoundingSphere()
  return geo
}

// a trunk with root flare, ribs and real bark relief taken from the texture's height map
function trunk(relief, seed) {
  const cols = 56, rows = 64, H = 16
  const geo = new THREE.CylinderGeometry(1, 1, 1, cols, rows, true)
  const { position: p, uv } = geo.attributes
  for (let i = 0; i < p.count; i++) {
    const a = uv.getX(i) * TAU, y = H * uv.getY(i) ** 1.9 - 0.4
    const roots = Math.exp(-Math.max(0, y + 0.2) * 2.4) * (0.55 + 0.45 * Math.sin(a * 5 + seed) + 0.3 * Math.sin(a * 3 + seed * 2.3))
    const r = 0.3 * (1 - y * 0.03) * (1 + 0.05 * Math.sin(a * 3 + seed + y * 0.4)) + 0.34 * Math.max(0, roots) + relief(uv.getX(i) * 2, y / 1.1) * 0.045
    p.setXYZ(i, Math.cos(a) * r + 0.12 * Math.sin(y * 0.35 + seed), y, Math.sin(a) * r)
    uv.setXY(i, uv.getX(i) * 2, y / 1.1)
  }
  geo.computeVertexNormals()
  const n = geo.attributes.normal // close the seam
  for (let j = 0; j <= rows; j++) {
    const a = j * (cols + 1), b = a + cols
    const m = new THREE.Vector3().fromBufferAttribute(n, a).add(new THREE.Vector3().fromBufferAttribute(n, b)).normalize()
    n.setXYZ(a, m.x, m.y, m.z)
    n.setXYZ(b, m.x, m.y, m.z)
  }
  return geo
}
function reliefOf(img) {
  const N = 256, g = Object.assign(document.createElement('canvas'), { width: N, height: N }).getContext('2d', { willReadFrequently: true })
  g.drawImage(img, 0, 0, N, N)
  const d = g.getImageData(0, 0, N, N).data
  const w = (v) => Math.floor((v - Math.floor(v)) * N) % N
  return (u, v) => d[(w(1 - v) * N + w(u)) * 4] / 255 - 0.5
}

// --- water: planar reflection, flowing ripples, rings where the cursor touches --------------------
function water(px) {
  const w = new Reflector(new THREE.PlaneGeometry(15, 80, 1, 1), {
    textureWidth: px, textureHeight: px, clipBias: 0.002, multisample: 0,
    shader: {
      name: 'Stream',
      uniforms: {
        color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null },
        uTime: { value: 0 }, uSunDir: { value: null }, uSunCol: { value: null }, uFog: { value: new THREE.Color() }, uDensity: { value: 0.05 }, uTouch: { value: new THREE.Vector4(0, 0, 0, 0) },
        uBoat: { value: new THREE.Vector4(0, 0, 0, 0) }, uOars: { value: [new THREE.Vector3(0, 0, 9), new THREE.Vector3(0, 0, 9)] }, uCove: { value: 0 },
      },
      vertexShader: /* glsl */ `
        uniform mat4 textureMatrix; varying vec4 vR; varying vec3 vP;
        void main() { vR = textureMatrix * vec4(position, 1.0); vec4 w = modelMatrix * vec4(position, 1.0); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D tDiffuse; uniform float uTime, uDensity; uniform vec3 uSunDir, uSunCol, uFog; uniform vec4 uTouch;
        uniform vec4 uBoat; // x, z, heading, strength of the wake
        uniform vec3 uOars[2]; // x, z where a blade went in, seconds since
        uniform float uCove; // 1: the still pond below the cascade
        varying vec4 vR; varying vec3 vP;
        ${STREAM}
        ${COVE}
        float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
        float noise(vec2 p) { vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y); }
        float swell(vec2 p, float near) { // near: how much fine ripple survives the distance
          float t = uTime;
          float h = noise(p * vec2(1.7, 0.8) - vec2(t * 0.1, t * 0.42)) * 0.55 + noise(p * vec2(4.2, 2.1) - vec2(-t * 0.16, t * 0.8)) * 0.16 * near + noise(p * vec2(9.0, 5.0) - vec2(t * 0.3, t * 1.4)) * 0.035 * near * near;
          float r = length(p - uTouch.xy);
          h += uTouch.z * 0.5 * sin(r * 22.0 - t * 9.0) * exp(-r * 2.6);
          if (uCove > 0.5) { // rings spread from the foot of the cascade
            float f = length((p - vec2(0.15, -10.2)) * vec2(0.8, 1.0));
            h = h * 0.6 + (0.3 * sin(f * 9.0 - t * 4.5) + 0.2 * sin(f * 15.0 - t * 7.0 + p.x * 2.0)) * exp(-f * 0.55) + (noise(p * 6.0 + t) - 0.5) * 1.6 * exp(-f * 1.3);
          }
          if (uBoat.w > 0.0) {
            vec2 q = p - uBoat.xy, aft = vec2(sin(uBoat.z), cos(uBoat.z));
            float back = dot(q, aft) + 1.35, side = abs(q.x * aft.y - q.y * aft.x), arm = side - 0.1 - 0.42 * sqrt(max(back, 0.0));
            h += uBoat.w * smoothstep(0.0, 0.5, back) * exp(-max(back, 0.0) * 0.28) * (0.5 * sin(arm * 17.0 + back * 3.0 - t * 5.0) * exp(-arm * arm * 9.0) + 0.3 * smoothstep(2.4, 3.0, back) * exp(-side * side * 7.0) * (noise(q * 9.0 - aft * t * 3.0) - 0.5));
            for (int i = 0; i < 2; i++) {
              float o = length(p - uOars[i].xy), age = uOars[i].z;
              h += 0.6 * sin(o * 24.0 - age * 11.0) * exp(-abs(o - age * 0.4) * 5.0 - age * 1.7) * smoothstep(0.0, 0.15, age);
            }
          }
          return h;
        }
        void main() {
          float d = -(uCove > 0.5 ? cove(vP.xz) : bank(vP.xz));
          vec3 V = cameraPosition - vP; float dist = length(V); V /= dist;
          float e = 0.03 + dist * 0.008, near = 1.0 / (1.0 + dist * 0.12);
          float h = swell(vP.xz, near);
          vec2 g = vec2(swell(vP.xz + vec2(e, 0.0), near) - h, swell(vP.xz + vec2(0.0, e), near) - h) / e;
          vec3 N = normalize(vec3(-g.x * 0.07, 1.0, -g.y * 0.07));
          float F = 0.08 + 0.92 * pow(1.0 - max(dot(V, N), 0.0), 3.0) + 0.3 * smoothstep(0.8, 1.0, V.y); // seen from above (the pond) the canopy still shows in the water
          vec2 uv = vR.xy / vR.w + N.xz * vec2(0.5, 1.0);
          vec3 mirror = texture2D(tDiffuse, uv).rgb;
          vec3 murk = mix(vec3(0.05, 0.05, 0.03), vec3(0.008, 0.02, 0.018), smoothstep(0.1, 1.2, d)) * (uSunCol * 0.25 + uFog * 3.0);
          vec3 H = normalize(V + uSunDir);
          vec3 col = mix(murk, mirror, F) + uSunCol * pow(max(dot(N, H), 0.0), 260.0) * 0.5;
          if (uCove > 0.5) { // foam where the water lands
            float f = length((vP.xz - vec2(0.15, -10.25)) * vec2(0.75, 1.0)), froth = noise(vP.xz * 7.0 + vec2(0.0, -uTime * 1.3)) * 0.6 + noise(vP.xz * 19.0 - vec2(uTime, uTime * 2.0)) * 0.4;
            col = mix(col, uFog * 1.7 + uSunCol * 0.2, 0.9 * smoothstep(0.0, 0.25, froth - 0.12 - f * 0.34));
          }
          float fog = 1.0 - exp(-uDensity * uDensity * dist * dist);
          float a = mix(smoothstep(-0.05, 0.7, d) * 0.85 + 0.1, 1.0, F) * smoothstep(-0.12, 0.05, d + (h - 0.4) * 0.12);
          gl_FragColor = vec4(mix(col, uFog, fog), a);
        }`,
    },
  })
  Object.assign(w.material.uniforms, { uTime: wind.uTime, uSunDir: wind.uSunDir, uSunCol: wind.uSunCol }) // Reflector clones uniforms: share the live ones again
  const twin = w.getReflectionCamera // it copies the camera, layers too: the undergrowth (layer 1) stays out of the mirror
  w.getReflectionCamera = function (c) { const r = twin.call(this, c); r.layers.set(0); return r }
  const draw = w.onBeforeRender
  w.onBeforeRender = (...a) => w.userData.skip || draw.apply(w, a) // set by Forest.jsx
  w.material.transparent = true
  w.rotation.x = -Math.PI / 2
  return w
}

// --- sky: the misty pine panorama, tinted by the mood, sun burning through the trees ---------------
function sky(pano) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(100, 48, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { tPano: { value: pano }, uFog: { value: new THREE.Color() }, uSunDir: wind.uSunDir, uSunCol: wind.uSunCol },
    vertexShader: 'varying vec3 vD; void main() { vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */ `
      uniform sampler2D tPano; uniform vec3 uFog, uSunDir, uSunCol; varying vec3 vD;
      void main() {
        vec3 d = normalize(vD);
        float el = asin(d.y);
        vec3 c = textureGrad(tPano, vec2(atan(d.x, -d.z) / 3.14159 + 0.5, 1.0 - (1.5708 - el) / 1.88496), vec2(0.0004, 0.0), vec2(0.0, 0.0004)).rgb;
        c *= mix(1.0, 0.14, smoothstep(0.3, 0.75, el)); // the canopy closes overhead
        float open = smoothstep(0.25, 0.95, dot(c, vec3(0.333))); // gaps between the trees
        float s = max(dot(d, uSunDir), 0.0);
        vec3 col = uFog * (0.12 + c * 1.25) + uSunCol * open * (0.05 * pow(s, 4.0) + 0.3 * pow(s, 40.0) + 2.5 * pow(s, 900.0));
        gl_FragColor = vec4(mix(uFog, col, smoothstep(-0.04, 0.16, el)), 1.0);
      }`,
  }))
  m.frustumCulled = false
  m.renderOrder = -1
  return m
}

// --- air: pollen by day, fireflies by night, and falling leaves ------------------------------------
function motes(n) {
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(Float32Array.from({ length: n * 3 }, rand), 3))
  geo.setAttribute('seed', new THREE.BufferAttribute(Float32Array.from({ length: n }, rand), 1))
  const m = new THREE.Points(geo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { ...wind, uCol: { value: new THREE.Color() }, uFly: { value: 0 }, uPx: { value: 800 }, uCam: { value: new THREE.Vector3() }, uRound: { value: 0 } }, // uRound 1: all round the camera and at its height
    vertexShader: /* glsl */ `
      attribute float seed; uniform float uTime, uGust, uFly, uPx, uRound; uniform vec3 uCam; varying float vA;
      void main() {
        vec3 box = vec3(14.0, 3.6, 22.0);
        vec3 p = position * box;
        float t = uTime * (0.12 + 0.1 * seed);
        p += vec3(sin(t * 3.0 + seed * 40.0) * 0.9 + uTime * 0.12 + uGust * 2.0, sin(t * 4.3 + seed * 90.0) * 0.35, cos(t * 2.6 + seed * 70.0) * 0.9);
        vec3 o = mix(vec3(uCam.x - 7.0, 0.1, uCam.z - 21.0), uCam - box * 0.5, uRound);
        p = o + mod(p - o, box);
        vec4 mv = viewMatrix * vec4(p, 1.0);
        float blink = mix(0.35, pow(0.5 + 0.5 * sin(uTime * (0.9 + seed) + seed * 60.0), 6.0) * 1.6, uFly);
        vA = blink * smoothstep(0.4, 1.4, -mv.z) * smoothstep(21.0, 12.0, -mv.z);
        gl_PointSize = uPx * mix(0.006 + 0.01 * seed * seed, 0.034, uFly) / -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: 'uniform vec3 uCol; varying float vA; void main() { float r = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(uCol * vA * (exp(-r * r * 5.0) + 2.0 * exp(-r * r * 40.0)) * smoothstep(1.0, 0.7, r), 1.0); }',
  }))
  m.frustumCulled = false
  return m
}

function leaves(n) {
  const s = new THREE.Shape().moveTo(0, -0.5).bezierCurveTo(0.34, -0.3, 0.3, 0.15, 0, 0.55).bezierCurveTo(-0.3, 0.15, -0.34, -0.3, 0, -0.5)
  const geo = new THREE.ShapeGeometry(s, 10)
  const p = geo.attributes.position
  for (let i = 0; i < p.count; i++) p.setZ(i, Math.abs(p.getX(i)) * 0.5 - p.getY(i) ** 2 * 0.35)
  geo.computeVertexNormals()
  const mesh = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.6 }), n)
  mesh.frustumCulled = false
  mesh.castShadow = true
  const c = new THREE.Color()
  const all = Array.from({ length: n }, (_, i) => {
    mesh.setColorAt(i, c.setHSL(between(0.05, 0.17), between(0.45, 0.8), between(0.12, 0.3)))
    return { p: new THREE.Vector3(between(-6, 6), between(0, 5), between(-16, 1)), s: between(0.05, 0.1), f: between(0.5, 1.4), a: between(0, TAU) }
  })
  const o = new THREE.Object3D()
  mesh.userData.step = (t, dt, cam, gust) => {
    all.forEach((l, i) => {
      const afloat = l.p.y <= 0.012
      if (afloat) l.p.z += dt * 0.35 // drifts downstream, towards the viewer
      else {
        l.p.y -= dt * (0.32 * l.f - Math.min(0.5, gust * 0.35))
        l.p.x += dt * (Math.sin(t * l.f * 1.7 + l.a) * 0.5 + 0.18 + gust * 2.4)
        l.p.z += dt * (Math.cos(t * l.f * 1.3 + l.a) * 0.3 + gust * 0.6)
        const h = here.bank(l.p.x, l.p.z) < 0 ? 0.012 : here.land(l.p.x, l.p.z) - 0.1
        if (l.p.y < h) l.p.y = h > 0.012 ? between(3, 5) : 0.012
      }
      if (l.p.x > cam.x + 7) l.p.x -= 13
      if (l.p.z > cam.z + 1 || l.p.z < cam.z - 18) l.p.set(cam.x + between(-6, 6), between(2, 5), cam.z - between(3, 16))
      if (l.p.y > 6) l.p.y = between(3, 5)
      o.position.copy(l.p)
      if (afloat) o.rotation.set(-Math.PI / 2, 0, l.a + t * 0.12 * l.f)
      else o.rotation.set(t * 1.3 * l.f + l.a, t * 0.9 * l.f, Math.sin(t * l.f + l.a))
      o.scale.setScalar(l.s)
      o.updateMatrix()
      mesh.setMatrixAt(i, o.matrix)
    })
    mesh.instanceMatrix.needsUpdate = true
  }
  return mesh
}

// --- planting ------------------------------------------------------------------------------
export async function buildForest({ lite }) {
  const { models: M, sets, pano, env, person } = await load()
  const root = new THREE.Group()
  const barkMat = new THREE.MeshStandardMaterial({ map: sets.bark.map, normalMap: sets.bark.normalMap, roughnessMap: sets.bark.hra, aoMap: sets.bark.hra, normalScale: new THREE.Vector2(1.6, 1.6) })
  barkMat.onBeforeCompile = (s) => { // packed as height, roughness, occlusion: occlusion is in blue here
    s.fragmentShader = s.fragmentShader.replace('#include <aomap_fragment>', THREE.ShaderChunk.aomap_fragment.replace('vAoMapUv ).r', 'vAoMapUv ).b'))
  }
  const relief = reliefOf(sets.bark.hra.image)
  const wood = [1, 2.7, 4.9].map((s) => ({ geo: trunk(relief, s), mat: barkMat }))
  const rocks = [...M.rock_moss_set_01, ...M.rock_moss_set_02]
  new Set(rocks.map((r) => r.mat)).forEach((m) => mossy(m, sets.moss, 0.95))
  const logs = [...M.dead_tree_trunk, ...M.dead_tree_trunk_02], stumps = M.tree_stump_01
  ;[...logs, ...stumps].forEach((r) => mossy(r.mat, sets.moss, 0.7))
  const plants = [[M.fern_02, 1.1], [M.shrub_04, 1.4], [M.weed_plant_02, 3], [M.grass_medium_01, 2.6]]
  plants.forEach(([list, sway]) => new Set(list.map((p) => p.mat)).forEach((m) => leafy(m, sway)))
  const few = lite ? 0.5 : 1

  const floorMat = floor(sets)
  const o = new THREE.Object3D(), up = new THREE.Vector3(0, 1, 0), nrm = new THREE.Vector3(), tint = new THREE.Color()
  // puts scans down on a map; everything of one kind becomes one instanced mesh
  const planter = (land, taken) => {
    const lots = new Map() // part -> list of matrices
    const put = (part, x, z, { scale = 1, sink = 0, tilt = 0, lean = 0, yaw = rand() * TAU, y = land(x, z), little = false }) => {
      if (taken(x, z, little)) return
      nrm.set(land(x - 0.2, z) - land(x + 0.2, z), 0.4, land(x, z - 0.2) - land(x, z + 0.2)).normalize().lerp(up, 1 - tilt).normalize()
      o.quaternion.setFromUnitVectors(up, nrm)
      o.rotateY(yaw)
      if (lean) o.rotateX(lean)
      o.position.set(x, y - sink, z)
      o.scale.setScalar(scale)
      o.updateMatrix()
      if (!lots.has(part)) lots.set(part, Object.assign([], { little }))
      lots.get(part).push(o.matrix.clone())
    }
    const plant = () => [...lots].map(([{ geo, mat }, list]) => {
      const m = new THREE.InstancedMesh(geo, mat, list.length)
      list.forEach((x, i) => {
        m.setMatrixAt(i, x)
        if (list.little) m.setColorAt(i, tint.setRGB(between(0.75, 1.1), between(0.8, 1.05), between(0.6, 0.9)))
      })
      m.castShadow = m.receiveShadow = true
      m.computeBoundingSphere()
      if (list.little) m.layers.set(1) // left out of the reflection
      return m
    })
    return { put, plant }
  }
  const cells = Array.from({ length: CELLS }, (_, c) => {
    const z0 = -(c + 1) * CELL
    const cell = new THREE.Group(), small = new THREE.Group()
    cell.add(small)
    const ground_ = new THREE.Mesh(ground(z0), floorMat)
    ground_.receiveShadow = true
    cell.add(ground_)

    const { put, plant } = planter(land, (x, z, little) => blocked(x, z, little) || clear(x, z, little))
    const spot = (near, far, bias = 1) => { // a place on either bank, metres from the edge
      const z = z0 + rand() * CELL, side = rand() < 0.5 ? -1 : 1
      return [streamX(z) + side * (streamW(z) + near + (far - near) * rand() ** bias), z]
    }
    const many = (n, f) => { for (let i = 0; i < n; i++) f(i) }

    const trees = []
    for (let tries = 0; trees.length < 19 && tries < 300; tries++) { // keep trunks apart
      const [x, z] = spot(1.3, 13, 1.25)
      if (Math.abs(x) > HALF - 1 || blocked(x, z) || trees.some(([a, b]) => Math.hypot(a - x, b - z) < 1.7)) continue
      trees.push([x, z])
      put(pick(wood), x, z, { scale: between(0.75, 1.5), lean: between(-0.04, 0.04) })
      many(3, () => { // ferns gather round the roots
        const a = rand() * TAU, r = between(0.5, 1.1)
        put(pick(M.fern_02), x + Math.cos(a) * r, z + Math.sin(a) * r, { scale: between(0.9, 1.6), tilt: 0.7, little: true })
      })
    }
    many(9, () => put(pick(rocks), ...spot(-0.35, 0.7), { scale: between(0.28, 0.62), sink: 0.05, tilt: 0.5 }))
    many(6, () => put(pick(rocks), ...spot(1.5, 9), { scale: between(0.5, 1.25), sink: 0.1, tilt: 0.8 }))
    many(16, () => put(pick(M.rock_moss_set_02), ...spot(-0.7, 0.5), { scale: between(0.1, 0.26), tilt: 0.6 }))
    many(2, () => put(pick(logs), ...spot(2.1, 6), // clear of the oars
      { scale: between(1, 1.6), sink: -0.05, tilt: 1 }))
    if (c % 2) put(stumps[0], ...spot(1.2, 3), { scale: 1.2, tilt: 0.6 })
    many(26 * few, () => put(pick(M.fern_02), ...spot(0.25, 7, 1.5), { scale: between(0.8, 1.7), tilt: 0.7, little: true }))
    many(12 * few, () => put(M.shrub_04[0], ...spot(0.4, 5), { scale: between(1.6, 3), tilt: 0.4, little: true }))
    many(60 * few, () => put(pick(M.weed_plant_02), ...spot(0.1, 5, 1.4), { scale: between(1.6, 3), tilt: 0.8, little: true }))
    many(420 * few, () => put(pick(M.grass_medium_01), ...spot(0.05, 7, 1.7), { scale: between(1.3, 2.6), tilt: 0.7, sink: 0.01, little: true }))

    for (const m of plant()) (m.layers.mask === 2 ? small : cell).add(m) // layer 1: undergrowth, left out of the reflection
    root.add(cell)
    return { cell, small, mid: z0 + CELL / 2 }
  })

  // the signs carry the words of the page (App.jsx); one set for wide and one for tall screens
  const kit = { wood: sets.wood, tree: wood[0], stump: stumps[0], lamp: M.lantern, uTime: wind.uTime, uGust: wind.uGust }
  const fire = sparks()
  const signs = {
    fire,
    plant(name, words, tall) {
      if (name === 'pond') {
        const p = Object.assign(pond(words, { tall, bank: (x, z) => bank(x + LILIES.at.x, z + LILIES.at.z) }), LILIES)
        p.root.position.copy(p.at)
        cells[Math.floor(POND / CELL)].cell.add(p.root)
        return p
      }
      if (name.startsWith('film')) {
        const { at, face, place, reach } = SCREENS[name.slice(4)]
        const s = screen(words, { ...kit, tall, reach, ground: (x, d) => land(...place(x, d)) })
        s.root.position.copy(at)
        s.root.rotation.y = face
        cells[Math.floor(-at.z / CELL)].cell.add(s.root)
        return Object.assign(s, {
          at: at.clone().setY(tall ? 1.95 : 2.7), up: new THREE.Vector3(0, 1, 0), across: new THREE.Vector3(Math.cos(face), 0, -Math.sin(face)),
          dir: new THREE.Vector3(Math.sin(face), tall ? 0 : -0.14, Math.cos(face)), // wide screens: looking up a little
        })
      }
      const { at, face, z, lift } = STOPS[name]
      const s = (name === 'about' ? board : signpost)(words, { ...kit, tall, lift })
      s.root.position.copy(at)
      s.root.rotation.y = face
      cells[Math.floor(-z / CELL)].cell.add(s.root)
      return Object.assign(s, STOPS[name])
    },
  }

  const stream = water(lite ? 384 : 768)
  const backdrop = sky(pano)
  const air = motes(lite ? 160 : 380)
  const fall = leaves(lite ? 26 : 60)
  const rower = boat({ wood: sets.wood, lamp: M.lantern }, person)
  rower.root.visible = false // home page only
  root.add(stream, backdrop, air, fall, rower.root)

  // the UGC, Stories and Work pages have maps of their own, planted on the first visit (one for wide and one for tall screens).
  // The Contact page adds a branch over the stream of the valley
  const maps = {}
  const MAPS = {
    ugc: { land: coveLand, bank: coveBank, make: cove },
    stories: { land: glade, bank: () => 9, make: treehouse },
    work: { land: yard, bank: () => 9, make: den },
    contact: { land, bank, make: (list, kit) => pigeons(list, { ...kit, x: streamX(-58), z: -58 }) },
  }
  const visit = (page, things, tall, redraw) => { // things: the ads, stories, shows or contacts to show; redraw: called as the pictures arrive
    Object.values(maps).forEach((m) => ((m.root.visible = false), m.stop?.()))
    const map = MAPS[page]
    Object.assign(here, map ? { bank: map.bank, land: map.land } : { bank, land })
    stream.material.uniforms.uCove.value = page === 'ugc' ? 1 : 0
    const dry = page === 'stories' || page === 'work'
    stream.visible = fall.visible = !dry // no water there, and the camera climbs above the falling leaves, or goes indoors
    air.material.uniforms.uRound.value = dry ? 1 : 0
    if (!map) return null
    const key = page + tall
    if (!maps[key]) {
      seed = 4 // the same place on every visit
      const { uFog, uDensity } = stream.material.uniforms
      maps[key] = map.make(things, {
        tall, lite, redraw, land: map.land, floorMat, wood, rocks, plants: plants.map(([list]) => list), rand, few, ...planter(map.land, () => false),
        uniforms: { uTime: wind.uTime, uSunCol: wind.uSunCol, uFog, uDensity }, uTime: wind.uTime, relief, sets, lamp: M.lantern, leafy,
      })
      root.add(maps[key].root)
    }
    maps[key].root.visible = true
    return maps[key]
  }

  // move cells ahead of the camera, hide undergrowth too far away to see
  const follow = (cam) => {
    for (const { cell, small, mid } of cells) {
      cell.position.z = LOOP * Math.round((cam.z - 22 - mid) / LOOP)
      const away = cam.z - (mid + cell.position.z)
      cell.visible = here.land === land && away > -CELL && away < 52
      small.visible = away > -CELL && away < 26
    }
    stream.position.set(0, 0, cam.z - 32)
    backdrop.position.copy(cam)
    air.material.uniforms.uCam.value.copy(cam)
  }
  return { root, env, stream, backdrop, air, fall, follow, signs, rower, visit }
}
