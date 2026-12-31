import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { NOISE, egg, limb, melt, net } from './frog.js'
import { shade } from './signs.js'
import { bough, foliage } from './treehouse.js'

// The Contact page: messenger pigeons on a branch over the stream, each with a letter tied to its leg that shows one contact.
// Laid into the valley of the walk (visit() in forestModel.js); the camera stands still in front of it.
// Pigeon space: feet on y 0, looks towards +z, about 0.3 tall. In the world everything is BIG times that.

const BIG = 2.2, NECK = [0, 0.205, 0.05] // the head turns about the neck
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x))
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t) }
const mix = (a, b, k) => a + (b - a) * k
const V = (x, y, z) => new THREE.Vector3(x, y, z)

const FLESH = [ // the right half; the left is its mirror image
  [egg(0, 0.148, -0.012, 0.056, 0.056, 0.094, 0.6), 0.03], [egg(0, 0.165, 0.036, 0.05, 0.053, 0.05), 0.04],
  [limb([0, 0.19, 0.045], [0, 0.257, 0.068], 0.038, 0.0215), 0.045], [egg(0, 0.279, 0.081, 0.0205, 0.0205, 0.025), 0.014],
  [limb([0, 0.11, -0.075], [0, 0.075, -0.135], 0.036, 0.013), 0.04], [egg(0.027, 0.088, 0.006, 0.02, 0.036, 0.024), 0.025],
]
const WING = egg(0.046, 0.146, -0.022, 0.019, 0.044, 0.082, 0.62)
const body = (x, y, z) => { x = Math.abs(x); let d = 9; for (const [f, k] of FLESH) d = melt(d, f(x, y, z), k); return melt(d, WING(x, y, z), 0.012) }

// from the bill to the tail: feathers lie along it
const SPINE = [V(0, 0.285, 0.115), V(0, 0.275, 0.07), V(0, 0.2, 0.055), V(0, 0.15, 0.005), V(0, 0.105, -0.075), V(0, 0.06, -0.16)]
const flow = (p, out) => {
  let sum = 0
  out.set(0, 0, 0)
  for (let i = 1; i < SPINE.length; i++) {
    const a = SPINE[i - 1], b = SPINE[i], w = 1 / (p.distanceToSquared(a.clone().add(b).multiplyScalar(0.5)) + 0.0004) ** 2
    out.addScaledVector(b.clone().sub(a).normalize(), w)
    sum += w
  }
  return out.divideScalar(sum).normalize()
}
const nods = (y, z) => smooth(0.19, 0.25, y + (z - 0.05) * 0.25) // how far a spot follows the head

// one feather: a blade with a round tip, arched across and bent down at the end. Quill at the origin, tip along +y, back to +z
function blade(rows, cols) {
  const pos = [], uv = [], index = []
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
    const v = j / rows, s = (i / cols) * 2 - 1, w = 0.5 * Math.min(1, 0.45 + v * 1.6) * Math.sqrt(Math.max(0, 1 - Math.max(0, (v - 0.6) / 0.4) ** 2.4))
    pos.push(s * w, v, 0.16 * w * (1 - s * s) - 0.08 * v * v)
    uv.push(s, v)
    if (i && j) { const q = j * (cols + 1) + i; index.push(q - cols - 2, q - cols - 1, q, q - cols - 2, q, q - 1) }
  }
  return { pos, uv, index, n: pos.length / 3 }
}

// the whole coat once, for every pigeon: the skin and some 1500 feathers in one mesh. zone tells the paint what each feather is
let coat
function plumage(lite) {
  const skin = net(body, 0.0058, [-0.0841, -0.002, -0.17], [30, 54, 52].map((n) => n | 1)), at = skin.attributes.position, nr = skin.attributes.normal
  const P = [...at.array], N = [...nr.array], UV = [], K = [], index = [...skin.index.array], feathers = [], v = V(0, 0, 0), n = V(0, 0, 0), dir = V(0, 0, 0), side = V(0, 0, 0)
  for (let i = 0; i < at.count; i++) UV.push(0, -1), K.push(nods(at.getY(i), at.getZ(i)))
  const small = blade(3, 2), long = blade(8, 4)
  let seed = 11
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  const add = (shape, root, along, out, len, wide, zone, lift = 0.12) => {
    along.addScaledVector(out, -along.dot(out)).normalize()
    side.crossVectors(along, out).normalize()
    const up = out.clone(), y = along.clone().addScaledVector(up, lift).normalize(), z = side.clone().cross(y), base = P.length / 3, k = nods(root.y, root.z)
    for (let i = 0; i < shape.n; i++) {
      const [a, b, c] = shape.pos.slice(i * 3, i * 3 + 3)
      v.copy(root).addScaledVector(side, a * wide).addScaledVector(y, b * len).addScaledVector(z, c * wide)
      P.push(v.x, v.y, v.z)
      v.copy(z).lerp(up, 0.5).addScaledVector(side, a * 0.8).normalize() // the coat is lit as one soft body
      N.push(v.x, v.y, v.z)
      UV.push(shape.uv[i * 2], shape.uv[i * 2 + 1])
      K.push(k)
    }
    index.push(...shape.index.map((q) => q + base))
    feathers.push({ zone, n: shape.n, p: root.clone(), r: rand() })
  }
  // small feathers, scattered evenly over the skin
  const order = Array.from({ length: at.count }, (_, i) => i).sort(() => rand() - 0.5), taken = []
  for (const i of order) {
    v.fromBufferAttribute(at, i)
    const wing = WING(Math.abs(v.x), v.y, v.z) < 0.004 && v.z < 0.045, head = nods(v.y, v.z)
    if (v.z > 0.098 && v.y > 0.26 || v.y < 0.056 && v.z > -0.06) continue
    const len = (wing ? mix(0.024, 0.04, smooth(0.03, -0.06, v.z)) : mix(0.027, 0.0095, smooth(0.1, 1, head))) * (lite ? 1.25 : 1), gap = len * (wing ? 0.36 : 0.4)
    if (taken.some(([p, g]) => p.distanceToSquared(v) < Math.max(g, gap) ** 2 * 0.8)) continue
    taken.push([v.clone(), gap])
    n.fromBufferAttribute(nr, i)
    const root = v.clone().addScaledVector(n, 0.0006)
    flow(root, dir)
    dir.x += (rand() - 0.5) * 0.16
    add(small, root, dir.clone(), n.clone(), len, len * (wing ? 0.74 : 0.8), wing ? 'covert' : head > 0.75 ? 'head' : head > 0.02 || v.z > 0.055 && v.y > 0.17 ? 'neck' : 'body')
  }
  // the long ones of the folded wing, and the tail
  for (const s of [-1, 1]) {
    for (let i = 0; i < 9; i++) { const k = i / 8; add(long, V(s * mix(0.059, 0.05, k), mix(0.122, 0.15, k), mix(0.0, -0.05, k)), V(-s * 0.16, -0.62, -0.8), V(s, 0.32 + 0.4 * k, -0.1).normalize(), 0.072, 0.025, 'second', 0.02) }
    for (let i = 0; i < 7; i++) { const k = i / 6; add(long, V(s * mix(0.05, 0.044, k), mix(0.098, 0.124, k), -0.052), V(-s * mix(0.24, 0.3, k), -0.5 - 0.06 * k, -0.86), V(s, 0.5, -0.12).normalize(), mix(0.085, 0.118, k), 0.0165, 'first', 0.01) }
  }
  for (let i = 0; i < 11; i++) { const s = (i - 5) / 5; add(long, V(s * 0.011, 0.083 - 0.004 * Math.abs(s), -0.118), V(s * 0.2, -0.47, -0.86), V(s * 0.35, 0.86, -0.4).normalize(), 0.112, 0.026, 'tail', 0) }
  const geo = new THREE.BufferGeometry().setIndex(index)
  for (const [name, list, size] of [['position', P, 3], ['normal', N, 3], ['uv', UV, 2], ['nod', K, 1]]) geo.setAttribute(name, new THREE.Float32BufferAttribute(list, size))
  return { geo, feathers, skin: at.count, at }
}

// colours: head, neck, body, wing, bars, tail; shine: how much the neck shimmers
const BIRDS = [
  { head: '#59626f', neck: '#4c5660', body: '#7f8894', wing: '#a9b1bb', bar: '#20242b', first: '#4a505a', tail: '#747d89', shine: 1, bill: '#2b2a2c' }, // blue bar
  { head: '#f0ece4', neck: '#ece7de', body: '#f1ede5', wing: '#f4f1ea', bar: '#e9e4da', first: '#e4dfd5', tail: '#efebe3', shine: 0.12, bill: '#d9a793' }, // white
  { head: '#a87058', neck: '#8a4a38', body: '#c9b09c', wing: '#dccdbb', bar: '#8a3e27', first: '#b99c86', tail: '#cdb8a4', shine: 0.5, bill: '#8d6a5b' }, // red bar
  { head: '#3b414b', neck: '#343a42', body: '#565d69', wing: '#69717d', bar: '#1b1e24', first: '#30353d', tail: '#4b525d', shine: 1, bill: '#232224' }, // checkered
]
function paint(look) { // colour of each feather, and of its end
  const n = coat.geo.attributes.position.count, col = new Float32Array(n * 3), tip = new Float32Array(n * 4), a = new THREE.Color(), b = new THREE.Color(), C = Object.fromEntries(Object.entries(look).filter(([, c]) => c[0] === '#').map(([k, c]) => [k, new THREE.Color(c)]))
  let q = 0
  const put = (from) => { a.toArray(col, q * 3); b.toArray(tip, q * 4); tip[q * 4 + 3] = from; q++ }
  for (let i = 0; i < coat.skin; i++) { const y = coat.at.getY(i), z = coat.at.getZ(i); b.copy(a.copy(C.body).lerp(C.neck, nods(y, z)).lerp(C.head, smooth(0.25, 0.265, y)).multiplyScalar(0.5)); put(1) }
  for (const f of coat.feathers) {
    const wingAt = f.p.z * 0.8 + (f.p.y - 0.146) * 0.55 // along the folded wing
    let from = 1
    if (f.zone === 'covert') { a.copy(C.wing); if (wingAt < -0.03 && wingAt > -0.046) a.copy(C.bar) }
    else if (f.zone === 'second') a.copy(C.wing), (from = 0.66)
    else if (f.zone === 'first') a.copy(C.first)
    else if (f.zone === 'tail') a.copy(C.tail), (from = 0.76)
    else a.copy(C.body).lerp(C.neck, smooth(0.165, 0.215, f.p.y + (f.r - 0.5) * 0.03) * smooth(-0.02, 0.03, f.p.z)).lerp(C.head, f.zone === 'head' ? 1 : 0)
    a.multiplyScalar(0.88 + 0.22 * f.r)
    b.copy(from < 1 ? C.bar : a)
    for (let i = 0; i < f.n; i++) put(from)
  }
  return { color: new THREE.BufferAttribute(col, 3), tip: new THREE.BufferAttribute(tip, 4) }
}

const BEND = /* glsl */ `
attribute float nod; uniform vec3 uTurn; uniform float uPuff;
mat3 turn_(float k) { float a = uTurn.x * k, b = uTurn.y * k, ca = cos(a), sa = sin(a), cb = cos(b), sb = sin(b); return mat3(cb, 0.0, -sb, 0.0, 1.0, 0.0, sb, 0.0, cb) * mat3(1.0, 0.0, 0.0, 0.0, ca, sa, 0.0, -sa, ca); }
vec3 pose(vec3 p) {
  vec3 q = p - vec3(0.0, 0.17, 0.045); p += normalize(q) * uPuff * 0.0075 * exp(-dot(q, q) * 260.0);
  return turn_(nod) * (p - vec3(${NECK.join()})) + vec3(${NECK.join()}) + vec3(0.0, 0.0, uTurn.z * nod);
}`
function feathered(shine, u) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, side: THREE.DoubleSide })
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u, { uShine: { value: shine } })
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute vec4 tip; varying vec4 vTip; varying vec2 vF; varying vec3 vRest; varying float vNod; ${BEND}`)
      .replace('#include <beginnormal_vertex>', 'vTip = tip; vF = uv; vRest = position; vNod = nod;\nvec3 objectNormal = turn_(nod) * normal;')
      .replace('#include <begin_vertex>', 'vec3 transformed = pose(position);')
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec4 vTip; varying vec2 vF; varying vec3 vRest; varying float vNod; uniform float uShine; ${NOISE}`)
      .replace('#include <color_fragment>', `
        vec3 c = mix(vColor.rgb, vTip.rgb, smoothstep(vTip.a - 0.03, vTip.a + 0.03, vF.y) * step(vTip.a, 0.99));
        if (vF.y >= 0.0) {
          float barb = sin((vF.y * 2.2 - abs(vF.x) * 0.55) * 60.0);
          c *= 0.94 + 0.07 * barb;
          c *= mix(0.62, 1.08, smoothstep(0.0, 0.75, vF.y)); // deeper in the coat it is darker
          c *= 1.0 + 0.16 * smoothstep(0.75, 1.0, max(abs(vF.x) * 0.98, vF.y));
          c *= 1.0 - 0.22 * smoothstep(0.09, 0.03, abs(vF.x)) * smoothstep(0.95, 0.7, vF.y);
        }
        diffuseColor.rgb = c * (0.95 + 0.1 * noise3(vRest * 90.0));`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float ring = smoothstep(0.17, 0.225, vRest.y + 0.012 * noise3(vRest * 70.0)) * smoothstep(0.262, 0.238, vRest.y) * uShine; // the shimmering collar
        float tilt = dot(normal, normalize(vViewPosition)) + 0.25 * noise3(vRest * 40.0) + (vRest.y - 0.215) * 6.0;
        vec3 sheen = mix(vec3(0.34, 0.06, 0.32), vec3(0.03, 0.34, 0.2), smoothstep(0.45, 0.95, tilt));
        diffuseColor.rgb = mix(diffuseColor.rgb, sheen, ring * 0.62);
        totalEmissiveRadiance += sheen * ring * 0.1 + diffuseColor.rgb * 0.05;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness, 0.36, smoothstep(0.17, 0.2, vRest.y) * smoothstep(0.262, 0.238, vRest.y) * uShine);')
  }
  return mat
}

const tube = (pts, r0, r1, rows = 14) => { // a tapering tube
  const c = new THREE.CatmullRomCurve3(pts), g = new THREE.TubeGeometry(c, rows, 1, 9), p = g.attributes.position, m = V(0, 0, 0)
  for (let i = 0; i <= rows; i++) {
    c.getPointAt(i / rows, m)
    const r = mix(r0, r1, i / rows) * (1 + 0.07 * Math.sin(i * 2.6)) // scales
    for (let j = 0; j <= 9; j++) { const q = i * 10 + j; p.setXYZ(q, m.x + (p.getX(q) - m.x) * r, m.y + (p.getY(q) - m.y) * r, m.z + (p.getZ(q) - m.z) * r) }
  }
  g.computeVertexNormals()
  return g
}

function pigeon(look, i, girth, lite) { // girth: radius of the branch under its feet
  coat ??= plumage(lite)
  const root = new THREE.Group(), head = new THREE.Group(), u = { uTurn: { value: V(0, 0, 0) }, uPuff: { value: 0 } }
  const geo = new THREE.BufferGeometry().setIndex(coat.geo.index), colours = paint(look)
  for (const k in coat.geo.attributes) geo.setAttribute(k, coat.geo.attributes[k])
  for (const k in colours) geo.setAttribute(k, colours[k])
  const bird = shade(new THREE.Mesh(geo, feathered(look.shine, u)))
  bird.castShadow = true
  head.position.set(...NECK)
  head.rotation.order = 'YXZ'
  root.add(bird, head)

  const up = (x, y, z) => [x - NECK[0], y - NECK[1], z - NECK[2]]
  const horn = new THREE.MeshStandardMaterial({ color: look.bill, roughness: 0.4 }), cere = new THREE.MeshStandardMaterial({ color: '#e9e2d8', roughness: 0.8 })
  const bill = [tube([V(...up(0, 0.279, 0.1)), V(...up(0, 0.2785, 0.115)), V(...up(0, 0.272, 0.127))], 0.0068, 0.0013), tube([V(...up(0, 0.2735, 0.1)), V(...up(0, 0.271, 0.113)), V(...up(0, 0.2695, 0.122))], 0.0056, 0.0013)]
  head.add(shade(new THREE.Mesh(mergeGeometries(bill), horn)))
  const black = new THREE.MeshPhysicalMaterial({ color: '#060404', roughness: 0.06, clearcoat: 1 }), iris = new THREE.MeshPhysicalMaterial({ color: '#d2521a', roughness: 0.2, clearcoat: 1 }), rim = new THREE.MeshStandardMaterial({ color: '#b9aca3', roughness: 0.8 }), glint = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.8, 1.7, 1.5) })
  const lids = []
  for (const s of [-1, 1]) {
    const eye = new THREE.Group(), disc = (m, r, z, flat = 0.5) => { const q = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 14).scale(1, 1, flat), m); q.position.z = z; eye.add(q); return q }
    disc(rim, 0.0066, 0, 0.42)
    disc(iris, 0.0052, 0.0016)
    disc(black, 0.0029, 0.0031, 0.45)
    const spark = disc(glint, 0.00085, 0.0044)
    spark.position.x = 0.0012 * -s
    spark.position.y = 0.0014
    const lid = disc(new THREE.MeshStandardMaterial({ color: look.head, roughness: 0.8 }), 0.0062, 0.0022)
    lids.push(lid)
    eye.position.set(...up(s * 0.0192, 0.2835, 0.0865))
    eye.rotation.y = s * 1.28
    head.add(eye)
    const wax = new THREE.Mesh(new THREE.SphereGeometry(0.0043, 12, 9).scale(0.75, 0.62, 1.3), cere) // the white swelling above the bill
    wax.position.set(...up(s * 0.0028, 0.2835, 0.1065))
    head.add(wax)
  }

  // legs: toes round the branch
  const R = girth + 0.002, wrap = (x, a, dx, k) => V(x + dx * k, -girth + Math.cos(a) * R + 0.003, Math.sin(a) * R + 0.004), legs = [], claws = [], shanks = []
  for (const s of [-1, 1]) {
    const x = s * 0.028, ankle = V(x, 0.008, 0.005)
    shanks.push(ankle)
    legs.push(tube([V(s * 0.026, 0.075, 0.002), V(x, 0.04, -0.001), ankle], 0.0062, 0.0046))
    for (const [a, dx] of [[0.032, -0.013], [0.04, 0.002], [0.032, 0.016], [-0.026, -0.002]]) {
      const end = a / R, toe = [0.02, 0.4, 0.75, 1].map((k) => wrap(x, end * k, dx * s, k))
      legs.push(tube([ankle, ...toe], 0.0043, 0.0028))
      claws.push(tube([toe[3], wrap(x, end * 1.13, dx * s, 1.08), wrap(x, end * 1.24, dx * s, 1.1).multiplyScalar(0.997)], 0.0024, 0.0005, 5))
    }
  }
  root.add(shade(new THREE.Mesh(mergeGeometries(legs), new THREE.MeshStandardMaterial({ color: '#b8433a', roughness: 0.55 }))), shade(new THREE.Mesh(mergeGeometries(claws), new THREE.MeshStandardMaterial({ color: '#2a2220', roughness: 0.5 }))))

  // heads of pigeons do not glide: they snap from one view to the next
  const goal = V(0, 0, 0), v = V(0, 0, 0)
  let next = 0, wink = 1 + i, hot_ = 0
  return {
    root, shanks,
    step(dt, t, hot, eye) {
      const e = (r) => (dt ? 1 - Math.exp(-dt * r) : 1), turn = u.uTurn.value
      hot_ += ((hot ? 1 : 0) - hot_) * e(6)
      root.worldToLocal(v.copy(eye)).sub(head.position)
      const yaw = clamp(Math.atan2(v.x, v.z), -1.25, 1.25)
      if (hot) goal.set(0.1 + 0.16 * Math.sin(t * 5) * Math.exp(-((t * 0.8) % 2)), yaw - Math.sign(yaw || 1) * 0.22, 0.006) // one eye on the visitor, with a nod
      else if (t > next || next > t + 6) {
        const r = (k) => { const q = Math.sin(t * 91.7 + i * 17.3 + k * 5.1) * 43758.5; return q - Math.floor(q) }
        next = t + 0.5 + 2.6 * r(0) ** 2
        goal.set(mix(-0.16, 0.3, r(1)), r(2) < 0.35 ? yaw * 0.8 : mix(-1.05, 1.05, r(3)), mix(-0.004, 0.006, r(4)))
      }
      turn.lerp(goal, e(hot ? 11 : 17))
      head.rotation.set(turn.x, turn.y, 0)
      head.position.z = NECK[2] + turn.z
      u.uPuff.value = 0.35 + 0.3 * Math.sin(t * 2.6 + i * 2) + hot_ * (1 + 0.35 * Math.sin(t * 9))
      if (t > wink + 0.16 || t < wink - 9) wink = t + 1.2 + 3.5 * Math.abs(Math.sin(t * 7.7 + i))
      for (const lid of lids) lid.visible = t > wink && t < wink + 0.12
      root.rotation.x = 0.012 * Math.sin(t * 1.3 + i * 2) + 0.07 * hot_ // bows a little
    },
  }
}

// a letter on thin old paper: rolled up at the leg, its end hanging down in front of the branch with the icon in ink
function letter(icon, girth, size) {
  const w = 0.074 * size, long = 0.098 * size, front = girth + 0.012, group = new THREE.Group(), roll = 0.0092
  // side view of the sheet: out from under the roll, over the branch, down, and a curl at the end
  const line = new THREE.CatmullRomCurve3([V(0, 0.03, 0.02), V(0, 0.021, 0.034), V(0, 0.002, front - 0.002), V(0, -0.03, front + 0.007), V(0, -long * 0.8, front + 0.006), V(0, -long, front + 0.013), V(0, -long + 0.003, front + 0.02)])
  const W = 256, H = Math.round((W * line.getLength()) / w), g = Object.assign(document.createElement('canvas'), { width: W, height: H }).getContext('2d')
  g.fillStyle = '#e9d6a9'
  g.fillRect(0, 0, W, H)
  let s = 5
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647)
  for (let i = 0; i < 90; i++) { // stains and fibres
    const x = r() * W, y = r() * H, q = 8 + r() * 60, stain = g.createRadialGradient(x, y, 0, x, y, q)
    stain.addColorStop(0, `rgba(${r() < 0.5 ? '120,80,30' : '255,244,210'},${0.03 + r() * 0.07})`)
    stain.addColorStop(1, 'rgba(120,80,30,0)')
    g.fillStyle = stain
    g.fillRect(0, 0, W, H)
  }
  const edge = g.createLinearGradient(0, 0, W, 0)
  for (const [k, a] of [[0, 0.55], [0.09, 0.08], [0.91, 0.08], [1, 0.55]]) edge.addColorStop(k, `rgba(96,54,14,${a})`)
  g.fillStyle = edge
  g.fillRect(0, 0, W, H)
  g.translate(W / 2, H * 0.62)
  g.scale(8.8, 8.8)
  g.translate(-12, -12)
  g.lineWidth = 2
  g.lineCap = g.lineJoin = 'round'
  g.strokeStyle = '#2a1408'
  g.stroke(new Path2D(icon))
  const map = new THREE.CanvasTexture(g.canvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 8
  const paper = new THREE.MeshStandardMaterial({ map, roughness: 0.85, side: THREE.DoubleSide, emissive: '#fff', emissiveMap: map, emissiveIntensity: 0.12 })
  const sheet = new THREE.PlaneGeometry(1, 1, 12, 40), { position: p, uv } = sheet.attributes, m = V(0, 0, 0)
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), k = 1 - uv.getY(i)
    line.getPointAt(k, m)
    p.setXYZ(i, x * w * (1 + 0.025 * Math.sin(k * 23 + (x > 0 ? 2 : 0)) * smooth(0.4, 0.5, Math.abs(x))), m.y, m.z + 0.006 * (x * 2) ** 2 * k)
  }
  sheet.computeVertexNormals()
  const curl = new THREE.CylinderGeometry(roll, roll, w * 1.02, 20, 1, true).rotateZ(Math.PI / 2).translate(0, 0.028, 0.0145)
  curl.attributes.uv.array.forEach((q, i, a) => (a[i] = i % 2 ? 0.86 + q * 0.12 : q))
  const inner = curl.clone().translate(0, -0.028, -0.0145).scale(0.96, 0.6, 0.6).translate(0, 0.028, 0.0145)
  group.add(...[sheet, curl, inner].map((q) => shade(new THREE.Mesh(q, paper))))
  // red twine: round the roll and the leg, with two loose ends
  const ties = [-0.004, 0, 0.004].map((x) => new THREE.TorusGeometry(1, 0.1, 6, 22).rotateY(Math.PI / 2).scale(0.0013 / 0.1, 0.0112, 0.0165).translate(x, 0.028, 0.0085))
  for (const d of [-1, 1]) ties.push(new THREE.TorusGeometry(0.0062, 0.0012, 6, 16).scale(1.15, 0.7, 1).rotateZ(d * 0.5).translate(d * 0.0085, 0.031, 0.0262), tube([V(0, 0.029, 0.026), V(d * 0.008, 0.02, 0.034), V(d * 0.013, 0.006, front + 0.004)], 0.0012, 0.0011))
  group.add(shade(new THREE.Mesh(mergeGeometries(ties.map((q) => q.toNonIndexed())), new THREE.MeshStandardMaterial({ color: '#a3231b', roughness: 0.8 }))))
  return { group, paper, long }
}

// contacts: [{ icon }]. x, z: the middle of the stream there. kit: see treehouse()
export function pigeons(contacts, { tall, lite, land, wood, plants, put, plant, rand, leafy, x: X, z: Z }) {
  const root = new THREE.Group(), n = contacts.length, cols = tall ? Math.min(2, n) : n, rows = Math.ceil(n / cols)
  const DX = tall ? 1.15 : 1.12, DY = 1.38, Y = 3.1, THICK = 0.13, size = tall ? 1.35 : 1.1, between = (a, b) => a + (b - a) * rand()
  const W = cols * DX + (tall ? 0.05 : 0.35), HEAD = 0.3 * BIG + 0.17, FOOT = 0.115 * BIG * size + 0.16, H = (rows - 1) * DY + HEAD + FOOT
  const timber = [], leaves = [], o = new THREE.Object3D(), tint = new THREE.Color(), birds = []
  const tuft = (p, s) => {
    o.position.copy(p)
    o.rotation.set(between(-0.8, 0.8), between(0, 6.28), between(-0.8, 0.8))
    o.scale.setScalar(s)
    o.updateMatrix()
    leaves.push(o.matrix.clone())
  }
  for (let r = 0; r < rows; r++) {
    const s = r % 2 ? 1 : -1, y = Y - r * DY, L = 3.9 // the thick end is on the left, then on the right
    const line = [V(s * L, y - 0.55, -0.7), V(s * 2.6, y - 0.2, -0.3), V(s * 1.3, y - 0.02, 0), V(0, y + 0.015, 0), V(-s * 1.3, y - 0.01, 0), V(-s * 2.5, y + 0.16, -0.2), V(-s * 3.7, y + 0.5, -0.8)].map((p) => p.add({ x: X, y: 0, z: Z }))
    const curve = new THREE.CatmullRomCurve3(line)
    timber.push(bough(line, THICK * 1.75, THICK * 0.5, r * 3))
    for (const [k, dx, dy, dz, l] of [[0.24, -s * 0.5, 0.75, -0.5, 1], [0.7, -s * 0.8, 0.5, -0.7, 1.1], [0.82, -s * 0.6, -0.35, 0.1, 0.7], [0.9, -s * 0.5, 0.6, 0.1, 0.8]]) {
      const a = curve.getPointAt(k), b = a.clone().add(V(dx, dy, dz).multiplyScalar(l * 0.55)), c = a.clone().add(V(dx * 1.1, dy * 0.95 + 0.1, dz * 1.2).multiplyScalar(l))
      timber.push(bough([a, b, c], 0.045, 0.01, k * 9))
      for (let i = 0; i < 5; i++) tuft(b.clone().lerp(c, 0.35 + i * 0.17).add(V(between(-0.12, 0.12), between(-0.1, 0.1), between(-0.12, 0.12))), between(0.3, 0.5))
    }
    for (let i = 0; i < 9; i++) tuft(curve.getPointAt(i % 2 ? between(0.02, 0.16) : between(0.9, 1)).add(V(0, between(-0.1, 0.25), between(-0.4, 0.1))), between(0.4, 0.75))
    const here = contacts.slice(r * cols, (r + 1) * cols)
    here.forEach(({ icon }, j) => {
      const i = birds.length, x = (j - (here.length - 1) / 2) * DX, k = curve.points.length && (() => { let a = 0, b = 1; for (let q = 0; q < 24; q++) { const m = (a + b) / 2; ((curve.getPoint(m).x - X - x) * -s < 0 ? (a = m) : (b = m)) } return a })()
      const p = curve.getPoint(k), t = curve.getTangent(k), along = mix(THICK * 1.75, THICK * 0.5, k ** 0.8), seat = new THREE.Group(), yaw = [1.12, 0.95, -1.12, -0.95][i % 4]
      seat.position.copy(p).add({ x: 0, y: along, z: 0 })
      seat.rotation.z = Math.atan2(t.y, t.x) - (t.x < 0 ? Math.PI : 0)
      seat.scale.setScalar(BIG)
      const bird = pigeon(BIRDS[i % BIRDS.length], i, along / BIG, lite), note = letter(icon, along / BIG, size)
      bird.root.rotation.y = yaw
      seat.add(bird.root, note.group)
      const leg = bird.shanks[yaw > 0 ? 0 : 1] // the leg nearer to us
      note.group.position.set(leg.x * Math.cos(yaw) + leg.z * Math.sin(yaw), 0, leg.z * Math.cos(yaw) - leg.x * Math.sin(yaw))
      note.group.position.z = Math.max(0, note.group.position.z)
      root.add(seat)
      birds.push({ ...bird, note, seat, hot: 0 })
    })
    for (let i = 0; i < 7; i++) { // ferns that live on the bark
      const k = [0.14, 0.2, 0.27, 0.72, 0.79, 0.85, 0.94][i], p = curve.getPointAt(k)
      put(plants[0][(rand() * plants[0].length) | 0], p.x, p.z, { y: p.y + mix(THICK * 1.75, THICK * 0.5, k ** 0.8) * 0.8, scale: between(0.3, 0.5), little: true })
    }
  }
  root.add(shade(new THREE.Mesh(mergeGeometries(timber), wood[0].mat)))
  const { geo, map } = foliage(), crown = new THREE.InstancedMesh(geo, leafy(new THREE.MeshStandardMaterial({ map, roughness: 0.75 }), 0.05), leaves.length)
  leaves.forEach((m, i) => (crown.setMatrixAt(i, m), crown.setColorAt(i, tint.setRGB(between(0.8, 1.3), between(0.85, 1.2), between(0.6, 0.9)))))
  crown.frustumCulled = false
  root.add(shade(crown))
  for (const s of rows > 1 ? [-1, 1] : [-1]) put(wood[0], X + s * 4.1, Z - 0.9, { y: land(X + s * 4.1, Z - 0.9), scale: 1.7 }) // the tree it grows from
  root.add(...plant())

  const mid = V(X, Y + HEAD - H / 2, Z)
  return {
    root, birds, W, H, mid,
    // the corners of what can be clicked: the bird and its letter
    corners: (i, out) => out.map((c, j) => c.set(j & 1 ? 0.13 : -0.13, j & 2 ? 0.305 : -birds[i].note.long - 0.012, 0.04).applyMatrix4(birds[i].seat.matrixWorld)),
    step(dt, t, hot, eye) {
      birds.forEach((b, i) => {
        b.hot += ((hot === i ? 1 : 0) - b.hot) * (dt ? 1 - Math.exp(-dt * 8) : 1)
        b.step(dt, t, hot === i, eye)
        b.note.paper.emissiveIntensity = 0.12 + 0.4 * b.hot
        b.note.group.rotation.z = 0.018 * Math.sin(t * 1.1 + i * 2)
      })
    },
  }
}
