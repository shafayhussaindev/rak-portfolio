import * as THREE from 'three'
import { LIGHT } from './cinema.js'
import { frog } from './frog.js'
import { lily, pad, skin } from './pond.js'
import { shade } from './signs.js'

// The UGC page: a pond closed in by a mossy cliff, a cascade coming down it, and three frogs on lily pads, each watching an ad
// on a phone. Its own small map: the walk through the valley is hidden while it shows (visit() in forestModel.js).
// Metres, y up, water at y 0. The camera stands on the south bank and looks towards -z.

const TAU = Math.PI * 2, FALL = 0.15 // x of the cascade
const clamp = (x) => Math.min(1, Math.max(0, x))
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t) }

// metres from the water's edge, negative over water: once for the land, once for the water shader
export const COVE = /* glsl */ `
float cove(vec2 p) { vec2 q = vec2(p.x / 1.2, p.y + 6.0); float a = atan(q.x, q.y); return length(q) - 5.2 - 0.3 * sin(a * 3.0 + 1.0) - 0.16 * sin(a * 5.0); }`
export function coveBank(x, z) {
  const X = x / 1.2, Z = z + 6, a = Math.atan2(X, Z)
  return Math.hypot(X, Z) - 5.2 - 0.3 * Math.sin(a * 3 + 1) - 0.16 * Math.sin(a * 5)
}

// the bed of the cascade: z, height, half width. Two ledges break the fall
const BED = [[-17, 3.2, 0.42], [-12.7, 3.05, 0.45], [-12.35, 2.88, 0.48], [-12.1, 1.98, 0.6], [-11.6, 1.84, 0.74], [-11.38, 1.66, 0.78], [-11.18, 0.86, 0.9], [-10.7, 0.72, 1.06], [-10.48, 0.52, 1.1], [-10.28, -0.12, 1.18]]
function bed(z) { // height and half width at z
  const i = Math.max(1, BED.findIndex(([b]) => z <= b)), [a, b] = z > BED.at(-1)[0] ? [BED.at(-1), BED.at(-1)] : [BED[i - 1], BED[i]], k = a === b ? 0 : clamp((z - a[0]) / (b[0] - a[0]))
  return [a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]
}
const behind = (x, z) => -11 + 0.05 * x * x - z // metres past the foot of the cliff

export function terrain(n24, n75) {
  return (x, z) => {
    const d = coveBank(x, z), rough = smooth(-0.6, 1.2, d), c = behind(x, z)
    let y = -0.6 * smooth(0.1, -1.5, d) + 0.34 * smooth(-0.1, 0.8, d) + 0.02 * Math.min(6, Math.max(0, d)) ** 2 + n24(x * 0.4, z * 0.4) * 0.5 * rough + n75(x * 1.25, z * 1.25) * (0.05 + 0.13 * rough)
    y += 2.9 * smooth(0, 1.5, c) * (1 - 0.55 * smooth(4, 10, Math.abs(x))) * (0.9 + 0.35 * n24(x * 0.7, 3))
    if (z > -10.2) return y
    const [h, w] = bed(z), k = smooth(w + 0.55, w - 0.05, Math.abs(x - FALL))
    return y + (h - 0.1 - y) * k * smooth(-10.2, -10.5, z)
  }
}

// the falling water: a sheet laid over the bed
function cascade(uniforms) {
  const cols = 14, path = []
  for (let i = 1; i < BED.length; i++) {
    const [a, b] = [BED[i - 1], BED[i]], len = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.ceil(len / 0.09)
    for (let j = i === 1 ? 0 : 1; j <= n; j++) path.push(a.map((v, m) => v + (b[m] - v) * (j / n)))
  }
  for (let pass = 0; pass < 2; pass++) path.forEach((p, i) => { if (i && i < path.length - 1) for (let m = 0; m < 2; m++) p[m] = (path[i - 1][m] + p[m] * 2 + path[i + 1][m]) / 4 }) // water rounds the edges
  const pos = [], uv = [], steep = [], index = []
  let run = 0
  path.forEach(([z, y, w], i) => {
    const [pz, py] = path[Math.max(0, i - 1)], step = Math.hypot(z - pz, y - py), fall = step ? (py - y) / step : 0
    run += step / (1 + fall * 1.2) // faster where it is steep: the pattern stretches
    for (let c = 0; c <= cols; c++) {
      const s = (c / cols) * 2 - 1
      pos.push(FALL + s * w, y + 0.05 * (1 - s * s), z + 0.1 * fall * (1 - s * s))
      uv.push(s * w, run)
      steep.push(fall, s)
      if (i && c) { const q = i * (cols + 1) + c; index.push(q, q - 1, q - cols - 2, q, q - cols - 2, q - cols - 1) }
    }
  })
  const geo = new THREE.BufferGeometry().setIndex(index)
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  geo.setAttribute('steep', new THREE.Float32BufferAttribute(steep, 2))
  const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms,
    vertexShader: 'attribute vec2 steep; varying vec2 vUv; varying vec2 vS; varying float vD; void main() { vUv = uv; vS = steep; vec4 mv = modelViewMatrix * vec4(position, 1.0); vD = length(mv.xyz); gl_Position = projectionMatrix * mv; }',
    fragmentShader: /* glsl */ `
      uniform float uTime, uDensity; uniform vec3 uFog, uSunCol; varying vec2 vUv; varying vec2 vS; varying float vD;
      float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      float noise(vec2 p) { vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y); }
      void main() {
        float t = uTime * 1.5, fall = smoothstep(0.15, 0.8, vS.x);
        vec2 p = vec2(vUv.x + 0.04 * sin(vUv.y * 3.0 - t), vUv.y);
        float veil = noise(vec2(p.x * 7.0, p.y * 1.6 - t)) * 0.5 + noise(vec2(p.x * 17.0 + 4.0, p.y * 3.0 - t * 1.7)) * 0.32 + noise(vec2(p.x * 41.0, p.y * 6.0 - t * 2.6)) * 0.18;
        float white = smoothstep(0.34, 0.72, veil + 0.2 * fall);
        float rim = 1.0 - smoothstep(0.62, 1.0, abs(vS.y) + (veil - 0.5) * 0.5);
        vec3 light = uFog * 1.7 + uSunCol * 0.2;
        vec3 col = mix(uFog * 0.5, light, white);
        float a = rim * mix(0.35 + 0.4 * white, 0.3 + 0.68 * white, fall);
        gl_FragColor = vec4(mix(col, uFog, 1.0 - exp(-uDensity * uDensity * vD * vD)), a);
      }`,
  }))
  m.frustumCulled = false
  return m
}

// spray where the water lands
function spray(uniforms) {
  const n = 130, spots = [[-10.25, 0.02, 1.1, 1], [-10.25, 0.02, 1.1, 1], [-11.15, 0.85, 0.8, 0.6], [-12.05, 1.95, 0.55, 0.5]]
  const at = [], seed = []
  for (let i = 0; i < n; i++) {
    const [z, y, w, s] = spots[i % 4], r = (k) => Math.abs(Math.sin(i * k + k) * 43758.5) % 1
    at.push(FALL + (r(12.9) * 2 - 1) * w, y, z + 0.15 + r(7.7) * 0.3)
    seed.push(r(3.3), r(5.1), s)
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(at, 3))
  geo.setAttribute('seed', new THREE.Float32BufferAttribute(seed, 3))
  const m = new THREE.Points(geo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms,
    vertexShader: /* glsl */ `attribute vec3 seed; uniform float uTime, uPx; varying float vA;
      void main() { float k = fract(uTime * (0.22 + 0.2 * seed.x) + seed.y);
        vec3 p = position + vec3((seed.x - 0.5) * k * 1.3, seed.z * (0.65 * k - 0.45 * k * k), k * 0.9 * seed.z);
        vec4 mv = modelViewMatrix * vec4(p, 1.0); vA = sin(k * 3.14159) * 0.17;
        gl_PointSize = uPx * (0.25 + 0.55 * k) * seed.z / -mv.z; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: 'uniform vec3 uFog, uSunCol; varying float vA; void main() { float r = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(uFog * 1.6 + uSunCol * 0.18, vA * smoothstep(1.0, 0.0, r)); }',
  }))
  m.frustumCulled = false
  m.layers.set(1) // left out of the reflection
  return m
}

// --- phones ----------------------------------------------------------------------------------
const W = 0.52, H = (W * 16) / 9, RIM = 0.024
function slab(w, h, r) {
  const s = new THREE.Shape(), x = w / 2, y = h / 2
  return s.moveTo(-x + r, -y).lineTo(x - r, -y).absarc(x - r, -y + r, r, -Math.PI / 2, 0).lineTo(x, y - r).absarc(x - r, y - r, r, 0, Math.PI / 2)
    .lineTo(-x + r, y).absarc(-x + r, y - r, r, Math.PI / 2, Math.PI).lineTo(-x, -y + r).absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5)
}
function phone({ src, poster }, redraw) {
  const root = new THREE.Group()
  const shell = shade(new THREE.Mesh(new THREE.ExtrudeGeometry(slab(W + RIM * 2 - 0.016, H + RIM * 2 - 0.016, 0.07), { depth: 0.03, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 4, curveSegments: 16 }).translate(0, 0, -0.04),
    new THREE.MeshStandardMaterial({ color: '#15171a', roughness: 0.28, metalness: 0.7 })))
  const face = new THREE.ShapeGeometry(slab(W, H, 0.052), 16), { position: p, uv } = face.attributes
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / W + 0.5, p.getY(i) / H + 0.5)
  const still = new THREE.TextureLoader().load(poster, () => redraw()) // colours are decoded in the shader, like the video's
  const u = { tFilm: { value: still }, uHot: { value: 0 } }
  const glass = new THREE.Mesh(face, new THREE.ShaderMaterial({
    uniforms: u, vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform sampler2D tFilm; uniform float uHot; varying vec2 vUv; ${LIGHT} void main() { gl_FragColor = vec4(unfilm(frame_(tFilm, vUv)) * (0.92 + 0.14 * uHot), 1.0); }`,
  }))
  glass.position.z = 0.0015
  root.add(shell, glass)

  let video, moving
  return {
    root, glass, uHot: u.uHot,
    play(on) { // fetched only when the page is open
      if (on && !video) {
        video = Object.assign(document.createElement('video'), { src, muted: true, loop: true, playsInline: true, preload: 'auto' })
        moving = new THREE.VideoTexture(video)
      }
      if (!video) return
      if (on) video.paused && video.play().catch(() => {})
      else if (!video.paused) video.pause()
      if (video.readyState > 2 && video.currentTime > 0) u.tFilm.value = moving
    },
    restart() { if (video) video.currentTime = 0 }, // the visitor watches from the first frame
  }
}

// --- the cove ----------------------------------------------------------------------------------
const LOOKS = [
  { back: '#3f8f1f', dark: '#17470f', belly: '#e9e6b4', iris: '#d98a16' }, // green tree frog
  { back: '#c2701c', dark: '#5c2408', belly: '#f3dfae', iris: '#c9b23a' }, // its amber cousin
  { back: '#1c5fd0', dark: '#081a4e', belly: '#cfe3ee', iris: '#e39a1c' }, // blue poison dart frog
]
// pads: x, z, which side of the phone the frog sits on
const SEATS = { wide: [[-1.44, -4.75, -1], [1.48, -4.55, 1], [0.01, -7.3, -1]], tall: [[-0.1, -4.1, -1], [0.9, -7.4, 1], [-0.88, -9, 1]] }
const PAD = 1.12

// kit: rocks, trunks, plants and textures of the forest; put/plant: how it plants them on this map
export function cove(ads, { tall, redraw, land, floorMat, wood, rocks, plants, put, plant, rand, few, uniforms }) {
  const root = new THREE.Group(), between = (a, b) => a + (b - a) * rand(), pick = (l) => l[(rand() * l.length) | 0]

  const nx = 200, nz = 270, geo = new THREE.PlaneGeometry(36, 28, nx, nz).rotateX(-Math.PI / 2)
  const { position: p, normal: n, uv } = geo.attributes, litter = new Float32Array(p.count), v = new THREE.Vector3(), e = 0.05
  for (let i = 0; i < p.count; i++) {
    const k = p.getX(i) / 18, x = Math.sign(k) * 18 * Math.abs(k) ** 1.4, z = p.getZ(i) - 10
    p.setXYZ(i, x, land(x, z), z)
    v.set(land(x - e, z) - land(x + e, z), 2 * e, land(x, z - e) - land(x, z + e)).normalize()
    n.setXYZ(i, v.x, v.y, v.z)
    uv.setXY(i, x / 2, -z / 2 + p.getY(i) / 2) // up the cliff too
    litter[i] = 0.35 + 0.5 * smooth(0.9, -0.2, coveBank(x, z)) + 0.5 * (1 - v.y)
  }
  geo.setAttribute('litter', new THREE.BufferAttribute(litter, 1))
  const floor = new THREE.Mesh(geo, floorMat)
  floor.receiveShadow = floor.castShadow = true
  root.add(floor)

  // rocks: the walls of the cascade first, then the cliff, then the shore
  const girth = (r) => { r.geo.computeBoundingBox(); const b = r.geo.boundingBox; return Math.max(b.max.x - b.min.x, b.max.z - b.min.z) }
  const rock = (x, z, size, o) => { const r = pick(rocks); put(r, x, z, { scale: size / girth(r), ...o }) }
  for (const [z] of BED.slice(2)) for (const s of [-1, 1]) {
    const [y, w] = bed(z)
    rock(FALL + s * (w + between(0.4, 0.6)), z - 0.1, between(1, 1.35), { y: y - 0.1, sink: 0.1 })
  }
  for (const [x, z, size, y] of [[-0.42, -11.45, 0.6, 1.62], [0.72, -11.0, 0.62, 0.6], [-0.75, -10.35, 0.7, 0], [1.15, -10.2, 0.75, -0.08]]) rock(FALL + x, z, size, { y, sink: 0.08 }) // in the water's way
  for (let i = 0; i < 170; i++) {
    const x = between(-10, 10), z = -11 + 0.05 * x * x - between(-0.15, 1.7), size = between(0.8, 2.3)
    if (Math.abs(x - FALL) > bed(z)[1] + size * 0.5 + 0.2) rock(x, z, size, { sink: size * 0.14, tilt: 0.55 })
  }
  for (let i = 0; i < 60; i++) {
    const a = between(0, TAU), r = 5.2 + between(-0.35, 0.5), x = Math.sin(a) * r * 1.2, z = Math.cos(a) * r - 6
    if (z > -10.6) rock(x, z, between(0.3, 1.1), { sink: 0.04, tilt: 0.5 })
  }
  const spot = (near, far, bias = 1) => { // on the bank, metres from the edge
    for (;;) { const x = between(-15, 15), z = between(-20, 2.5), d = coveBank(x, z); if (d > near && d < near + (far - near) * rand() ** (bias - 1) && Math.abs(x - FALL) > 1.5 - 0.4 * (z > -10)) return [x, z] }
  }
  const face = (list, count, s0, s1) => { for (let i = 0; i < count * few; i++) { const x = between(-10, 10), z = -11 + 0.05 * x * x - between(0.1, 1.9); if (Math.abs(x - FALL) > 1.5) put(pick(list), x, z, { scale: between(s0, s1), tilt: 0.45, little: true }) } }
  const trees = []
  for (let i = 0; trees.length < 46 && i < 900; i++) {
    const [x, z] = spot(0.9, 11)
    if (Math.hypot(x, z - 0.6) < 2.6 || trees.some(([a, b]) => Math.hypot(a - x, b - z) < 1.5) || (z < -10.8 && behind(x, z) < 1.6)) continue
    trees.push([x, z])
    put(pick(wood), x, z, { scale: between(0.75, 1.5), lean: between(-0.04, 0.04) })
  }
  const [ferns, shrubs, weeds, grass] = plants
  const sow = (list, count, near, far, bias, s0, s1) => { for (let i = 0; i < count * few; i++) { const [x, z] = spot(near, far, bias); if (z < -0.6) put(pick(list), x, z, { scale: between(s0, s1), tilt: 0.7, little: true }) } } // none behind the camera
  face(ferns, 90, 0.9, 1.7) // green between the rocks of the cliff
  face(grass, 260, 1.4, 2.6)
  sow(ferns, 170, 0.15, 8, 1.7, 0.9, 1.9)
  sow(shrubs, 20, 0.3, 6, 1.5, 1.6, 3)
  sow(weeds, 150, 0.05, 4, 1.6, 1.6, 3)
  sow(grass, 800, 0.02, 5, 1.8, 1.3, 2.6)
  root.add(...plant())

  const uPx = { value: 800 }
  root.add(cascade(uniforms), spray({ ...uniforms, uPx }))

  // lily pads
  const leaf = skin(), leafMat = new THREE.MeshPhysicalMaterial({ ...leaf, bumpScale: 2.2, roughness: 0.5, clearcoat: 0.35, clearcoatRoughness: 0.3, side: THREE.DoubleSide }), leafGeo = pad()
  const seats = SEATS[tall ? 'tall' : 'wide'], wild = []
  for (let i = 0; i < 4000 && wild.length < 70; i++) {
    const q = { x: between(-6, 6), z: between(-10.5, -1.2), r: 0.12 + 0.34 * rand() ** 1.7, yaw: between(0, TAU) }, edge = coveBank(q.x, q.z)
    const near = seats.some(([x, z]) => Math.hypot(x - q.x, z - q.z) < PAD + q.r * 1.05), loose = edge < -1.6 && rand() > 0.05 // they crowd the edges
    if (edge < -0.1 - q.r * 0.7 && !loose && !near && Math.hypot(q.x - FALL, q.z + 10.2) > 2 && !wild.some((o) => Math.hypot(o.x - q.x, o.z - q.z) < (o.r + q.r) * 0.96)) wild.push(q)
  }
  const leaves = new THREE.InstancedMesh(leafGeo, leafMat, wild.length), tint = new THREE.Color(), o = new THREE.Object3D()
  wild.forEach((_, i) => leaves.setColorAt(i, rand() < 0.2 ? tint.setRGB(1.5, 0.85, 0.5) : tint.setRGB(between(0.85, 1.2), between(0.9, 1.15), between(0.75, 1.1))))
  const blooms = wild.filter((q) => q.r > 0.16 && q.r < 0.34).slice(0, 9)
  const lilies = new THREE.InstancedMesh(lily(), new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.55, emissive: '#ffb9c4', emissiveIntensity: 0.06 }), blooms.length)
  leaves.layers.set(1) // left out of the reflection
  for (const m of [leaves, lilies]) (m.frustumCulled = false), root.add(shade(m))

  // the audience
  const phones = seats.map(([x, z, side], i) => {
    const raft = new THREE.Group(), set = phone(ads[i], redraw), fan = frog(LOOKS[i], i * 2.3)
    raft.position.set(x, 0, z)
    const plate = shade(new THREE.Mesh(leafGeo, leafMat))
    plate.scale.set(PAD, PAD * 0.45, PAD)
    plate.rotation.y = side > 0 ? 2.2 : 0.9
    set.root.position.set(-side * 0.42, H / 2 + RIM + 0.03, -0.1)
    set.root.rotation.set(-0.17, side * 0.5, 0, 'YXZ') // leans back, turned to the frog and to us
    const stone = rocks.at(-1), prop = shade(new THREE.InstancedMesh(stone.geo, stone.mat, 1)), k = 0.62 / girth(stone)
    prop.setMatrixAt(0, new THREE.Matrix4().compose(new THREE.Vector3(-side * 0.55, 0, -0.42), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), i * 2), new THREE.Vector3(k, k * 1.5, k)))
    fan.root.position.set(side * 0.5, 0.012, 0.02)
    fan.root.rotation.y = -side * 0.95
    fan.root.scale.setScalar(0.98)
    raft.add(plate, prop, set.root, fan.root)
    root.add(raft)
    return Object.assign(set, { raft, fan, side, at: new THREE.Vector3(), out: new THREE.Vector3() })
  })

  return {
    root, phones, W, H, seats,
    // hot: which frog has the visitor's attention (it looks back). playing: phones run. eye: the camera
    step(dt, t, { hot, playing, eye, px, touch }) {
      uPx.value = px
      wild.forEach((q, i) => {
        const dx = q.x - touch.x, dz = q.z - touch.y, d = Math.hypot(dx, dz) + 0.01, push = touch.z * Math.exp(-d * d * 2.2)
        o.position.set(q.x + (dx / d) * push * 0.1 + 0.02 * Math.sin(t * 0.4 + i), 0.035 + 0.006 * Math.sin(t * 1.1 + i * 1.7), q.z + (dz / d) * push * 0.1)
        o.rotation.set((dz / d) * push * -0.16 + 0.018 * Math.sin(t * 0.9 + i), q.yaw, (dx / d) * push * 0.16 + 0.018 * Math.cos(t * 0.8 + i * 1.3), 'XZY')
        o.scale.setScalar(q.r)
        o.updateMatrix()
        leaves.setMatrixAt(i, o.matrix)
        const b = blooms.indexOf(q)
        if (b < 0) return
        o.position.y += 0.012
        o.rotation.y = b * 1.9
        o.scale.setScalar(0.17 + 0.09 * ((b * 0.618) % 1))
        o.updateMatrix()
        lilies.setMatrixAt(b, o.matrix)
      })
      leaves.instanceMatrix.needsUpdate = lilies.instanceMatrix.needsUpdate = true
      phones.forEach((f, i) => {
        f.raft.position.y = 0.04 + 0.008 * Math.sin(t * 0.9 + i * 2)
        f.raft.rotation.set(0.012 * Math.sin(t * 0.7 + i), 0, 0.012 * Math.cos(t * 0.6 + i * 2))
        f.raft.updateMatrixWorld(true)
        f.glass.getWorldPosition(f.at)
        f.glass.getWorldDirection(f.out)
        f.uHot.value += ((hot === i ? 1 : 0) - f.uHot.value) * (1 - Math.exp(-dt * 8))
        f.play(playing)
        f.fan.step(t, hot === i ? eye : f.at, dt ? 1 - Math.exp(-dt * 4) : 1)
      })
    },
    stop() { phones.forEach((f) => f.play(false)) },
  }
}
