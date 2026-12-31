import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { BOARD, cover, lookOf, picture } from './books.js'
import { LIGHT } from './cinema.js'
import { burnable, lantern, plank, shade, writing } from './signs.js'
import { squirrel } from './squirrel.js'

// The Stories page: an old tree in a clearing with a house up in it. Scrolling follows a squirrel round the trunk to the deck and
// through its little door; the walk ends in front of a hatch with a shelf, where every story is a book.
// Its own small map, like the cove (visit() in forestModel.js). Metres, y up, the tree stands on 0, 0 and the house looks to +z.
// Directions round the tree are angles from +z towards +x.

const TAU = Math.PI * 2, DECK = 4.9, BACK = 1.1, FRONT = 2.15 // height of the deck; back and front wall of the house
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x))
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t) }
const mix = (a, b, k) => a + (b - a) * k
const V = (x, y, z) => new THREE.Vector3(x, y, z)
const COAST = Math.PI * 1.5 // the climb goes this far round, clockwise from above

export function clearing(n24, n75) {
  return (x, z) => {
    const r = Math.hypot(x, z)
    return 0.42 + 0.45 * Math.exp((-r * r) / 5) + n24(x * 0.4, z * 0.4) * 0.6 * smooth(1.2, 6, r) + n75(x * 1.25, z * 1.25) * 0.13 + 0.012 * Math.max(0, r - 7) ** 2
  }
}

// the trunk: middle and radius at a height
const lean = (y) => 0.1 * Math.sin(y * 0.4)
const girth = (a, y) => Math.max(0.12, 0.76 - 0.034 * y) + 0.7 * Math.exp(-Math.max(0, y - 0.3) * 1.5) * Math.max(0, 0.5 + 0.45 * Math.sin(a * 5 + 1) + 0.25 * Math.sin(a * 3)) + 0.035 * Math.sin(a * 7 + y * 0.5) + 0.02 * Math.sin(a * 13 - y * 0.8)
const bark = (a, y, off = 0) => { const r = girth(a, y) + off; return V(lean(y) + Math.sin(a) * r, y, Math.cos(a) * r) }

const BULB = new THREE.Color(5.5, 2, 0.42)

function oldTree(relief, map, lights) {
  const cols = 120, rows = 220, H = 15, geo = new THREE.CylinderGeometry(1, 1, 1, cols, rows, true), { position: p, uv } = geo.attributes, warm = new Float32Array(p.count), v = V(0, 0, 0)
  for (let i = 0; i < p.count; i++) {
    const a = uv.getX(i) * TAU, y = H * uv.getY(i) ** 1.35 + 0.1
    v.copy(bark(a, y, relief(uv.getX(i) * 5, y / 1.1) * 0.1))
    p.setXYZ(i, v.x, v.y, v.z)
    uv.setXY(i, uv.getX(i) * 5, y / 1.1)
    if (y < DECK + 0.6) for (const l of lights) { const d = v.distanceToSquared(l); if (d < 1) warm[i] += 0.012 / (d + 0.012) * (1 - d) }
  }
  geo.computeVertexNormals()
  const n = geo.attributes.normal
  for (let j = 0; j <= rows; j++) { // close the seam
    const a = j * (cols + 1), b = a + cols
    v.fromBufferAttribute(n, a).add(V(n.getX(b), n.getY(b), n.getZ(b))).normalize()
    n.setXYZ(a, v.x, v.y, v.z)
    n.setXYZ(b, v.x, v.y, v.z)
  }
  geo.setAttribute('warm', new THREE.BufferAttribute(warm, 1))
  const mat = new THREE.MeshStandardMaterial({ map: map.map, normalMap: map.normalMap, roughness: 0.95, normalScale: new THREE.Vector2(1.8, 1.8) })
  mat.onBeforeCompile = (s) => { // the light of the bulbs on the bark
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float warm; varying float vWarm;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWarm = warm;')
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vWarm;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.5, 0.17) * vWarm * 1.5 * (0.55 + 0.75 * max(0.0, normal.y * 0.6 + normal.x * 0.4 + 0.3));')
  }
  return shade(new THREE.Mesh(geo, mat))
}

// round timber along a line, thinner towards the end
export { limb as bough }
function limb(points, r0, r1, seed = 0) {
  const curve = new THREE.CatmullRomCurve3(points), len = curve.getLength(), rows = Math.max(4, Math.ceil(len * 9)), cols = 14
  const geo = new THREE.TubeGeometry(curve, rows, 1, cols, false), { position: p, uv } = geo.attributes, c = V(0, 0, 0)
  for (let i = 0; i <= rows; i++) {
    curve.getPointAt(i / rows, c)
    for (let j = 0; j <= cols; j++) {
      const q = i * (cols + 1) + j, r = mix(r0, r1, (i / rows) ** 0.8) * (1 + 0.09 * Math.sin((j / cols) * TAU * 3 + i * 0.4 + seed) + 0.06 * Math.sin(i * 0.9 + seed))
      p.setXYZ(q, c.x + (p.getX(q) - c.x) * r, c.y + (p.getY(q) - c.y) * r, c.z + (p.getZ(q) - c.z) * r)
      uv.setXY(q, (j / cols) * Math.max(1, Math.round(r0 * 6)), (i / rows) * len)
    }
  }
  geo.computeVertexNormals()
  return geo
}

// a spray of leaves on a card, five cards to a bunch
export function foliage() {
  const N = 512, g = Object.assign(document.createElement('canvas'), { width: N, height: N }).getContext('2d')
  let s = 7
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647)
  g.translate(N / 2, N * 0.98)
  const leaf = (x, y, a, l) => {
    g.save()
    g.translate(x, y)
    g.rotate(a)
    const tone = 30 + r() * 34
    g.fillStyle = `hsl(${78 + r() * 34} ${34 + r() * 22}% ${tone * 0.62}%)`
    g.beginPath()
    g.moveTo(0, 0)
    for (let k = 1; k <= 8; k++) g.quadraticCurveTo(l * (0.13 + 0.2 * Math.sin((k / 8) * Math.PI)) * 1.35, (-l * (k - 0.5)) / 8, l * 0.27 * Math.sin((k / 8) * Math.PI) ** 0.8 * (k < 8), (-l * k) / 8) // lobes, like an oak's
    for (let k = 7; k >= 0; k--) g.quadraticCurveTo(-l * (0.13 + 0.2 * Math.sin((k / 8) * Math.PI)) * 1.35, (-l * (k + 0.5)) / 8, -l * 0.27 * Math.sin((k / 8) * Math.PI) ** 0.8 * (k > 0), (-l * k) / 8)
    g.fill()
    g.strokeStyle = `hsl(75 35% ${tone}%)`
    g.lineWidth = 1.6
    g.beginPath()
    g.moveTo(0, 0)
    g.lineTo(0, -l * 0.92)
    g.stroke()
    g.restore()
  }
  g.strokeStyle = '#3a2a18'
  for (const [bend, len] of [[0, 0.8], [-0.75, 0.6], [0.75, 0.62], [-1.25, 0.42], [1.25, 0.42]]) {
    g.lineWidth = 5
    g.beginPath()
    g.moveTo(0, 0)
    const tip = [Math.sin(bend) * len * N * 0.8, -Math.cos(bend * 0.8) * len * N]
    g.quadraticCurveTo(tip[0] * 0.3, tip[1] * 0.6, ...tip)
    g.stroke()
    for (let k = 0.25; k <= 1; k += 0.125) {
      const q = 2 * (1 - k) * k, x = q * tip[0] * 0.3 + k * k * tip[0], y = q * tip[1] * 0.6 + k * k * tip[1]
      for (const d of [-1, 1]) leaf(x, y, bend * 0.8 + d * (0.55 + r() * 0.6) * (k < 1), N * (0.15 + r() * 0.06))
    }
  }
  const map = new THREE.CanvasTexture(g.canvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 4
  const cards = Array.from({ length: 5 }, (_, i) => new THREE.PlaneGeometry(1, 1).translate(0, 0.42, 0).rotateX(0.5 + 0.5 * r()).rotateY((i / 5) * TAU + r()).rotateZ((r() - 0.5) * 0.7))
  const geo = mergeGeometries(cards), { position: p, normal: n } = geo.attributes, v = V(0, 0, 0)
  for (let i = 0; i < p.count; i++) v.fromBufferAttribute(p, i).add({ x: 0, y: 0.15, z: 0 }).normalize(), n.setXYZ(i, v.x, v.y, v.z) // lit like a ball of leaves
  return { geo, map }
}

// a wall sawn to shape, boards upright
export function sawn(shape, z, d, mat) {
  const g = new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false, curveSegments: 20 }).translate(0, 0, z - d / 2), { position: p, uv } = g.attributes
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getY(i) / 2.1, p.getX(i) / 2.1)
  g.setAttribute('mark', new THREE.BufferAttribute(new Float32Array(p.count * 2).fill(-1), 2))
  return shade(new THREE.Mesh(g, mat))
}

// a gable roof of mossy shingles, its ridge along z. xc, hw: middle and half width of the walls under it
export function shingles({ xc, hw, rise, eave, zs }, { between, rand, wood }) {
  const out = [], slope = Math.hypot(hw, rise), pitch = Math.atan2(rise, hw), OVER = 0.42, tiles = []
  const o = new THREE.Object3D(), tint = new THREE.Color()
  for (const s of [-1, 1]) {
    const under = new THREE.Mesh(new THREE.PlaneGeometry(slope + OVER, zs[1] - zs[0]).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#2b1c10', roughness: 1, side: THREE.DoubleSide }))
    const mid = (slope - OVER) / 2
    under.position.set(xc + s * (hw - Math.cos(pitch) * mid), eave + Math.sin(pitch) * mid + 0.05, (zs[0] + zs[1]) / 2)
    under.rotation.z = -s * pitch
    out.push(shade(under))
    for (let d = -OVER, r = 0; d < slope + 0.05; d += 0.15, r++) for (let z = zs[0] + (r % 2) * 0.1; z < zs[1] + 0.02; z += 0.19) {
      o.position.set(xc + s * (hw - Math.cos(pitch) * d), eave + Math.sin(pitch) * d + 0.085 + between(-0.008, 0.008), z)
      o.rotation.set(between(-0.03, 0.03), between(-0.05, 0.05), -s * (pitch - 0.1 + between(-0.03, 0.03)))
      o.scale.set(1, 1, between(0.88, 1.02))
      o.updateMatrix()
      tiles.push(o.matrix.clone())
    }
  }
  const tile = new THREE.BoxGeometry(0.25, 0.022, 0.185)
  tile.attributes.uv.array.forEach((v, i, a) => (a[i] = v * 0.13))
  const roof = shade(new THREE.InstancedMesh(tile, new THREE.MeshStandardMaterial({ map: wood.map, roughness: 0.95 }), tiles.length))
  tiles.forEach((m, i) => (roof.setMatrixAt(i, m), roof.setColorAt(i, rand() < 0.3 ? tint.setRGB(0.45, between(0.6, 0.8), 0.25) : tint.setRGB(between(0.55, 1), between(0.42, 0.66), between(0.3, 0.45)))))
  return [...out, roof]
}

// one straight run of samples to the next: where, which way is up
function track(pieces) {
  const raw = pieces.flat(), at = [0]
  for (let i = 1; i < raw.length; i++) at.push(at[i - 1] + raw[i].p.distanceTo(raw[i - 1].p))
  const length = at.at(-1), N = Math.ceil(length * 50), p = [], n = [], blur = (list, w, it) => {
    for (let k = 0; k < it; k++) { const old = list.map((v) => v.clone()); for (let i = 0; i < list.length; i++) { list[i].set(0, 0, 0); for (let d = -w; d <= w; d++) list[i].add(old[clamp(i + d, 0, list.length - 1)]); list[i].divideScalar(2 * w + 1) } }
  }
  for (let i = 0, j = 0; i <= N; i++) {
    const s = (i / N) * length
    while (j < at.length - 2 && at[j + 1] < s) j++
    const k = clamp((s - at[j]) / (at[j + 1] - at[j] || 1))
    p.push(raw[j].p.clone().lerp(raw[j + 1].p, k))
    n.push(raw[j].n.clone().lerp(raw[j + 1].n, k))
  }
  blur(p, 3, 2)
  blur(n, 7, 2)
  let turn = 0, prev = 0
  const around = p.map((q, i) => { // angle round the tree, without jumps
    const a = Math.atan2(q.x, q.z)
    if (i) { while (a + turn - prev > Math.PI) turn -= TAU; while (a + turn - prev < -Math.PI) turn += TAU }
    return (prev = a + turn)
  })
  const pick = (list, s, out) => { const x = clamp(s / length) * N, i = Math.min(N - 1, Math.floor(x)); return out.copy(list[i]).lerp(list[i + 1], x - i) }
  return {
    length, marks: pieces.reduce((m, list) => [...m, (m.at(-1) ?? 0) + list.length], []).map((c) => at[Math.min(c, at.length) - 1]),
    pos: (s, out) => pick(p, s, out), up: (s, out) => pick(n, s, out).normalize(),
    ahead: (s, out) => { const x = clamp(s / length) * N, i = clamp(Math.floor(x), 1, N - 2); return out.copy(p[i + 2] ?? p[i + 1]).sub(p[i - 1]).normalize() },
    around(s) { const x = clamp(s / length) * N; let t = 0; for (let d = -40; d <= 40; d += 4) t += around[clamp(Math.round(x + d), 0, N)]; return t / 21 }, // smoothed: for the camera
  }
}

// kit: textures, trunks and plants of the forest; put/plant: how it plants them on this map
export function treehouse(stories, { tall, lite, redraw, land, floorMat, wood: trunks, rocks, plants, put, plant, rand, few, relief, sets, lamp, leafy, uTime }) {
  const root = new THREE.Group(), between = (a, b) => a + (b - a) * rand(), choose = (l) => l[(rand() * l.length) | 0]

  // --- sizes: the hatch fits the shelf, the shelf fits the books and one squirrel
  const spots = stories.length + 1, rows = tall ? Math.ceil(spots / 3) : 2, cols = Math.ceil(spots / rows)
  const BW = 0.5, BH = BW / BOARD, PX = tall ? 0.6 : 0.64, PY = 0.82, THICK = 0.07
  const ow = cols * PX + 0.12, oh = rows * PY + 0.06, sill = DECK + (tall ? 0.42 : 0.62), top = sill + oh, eave = top + 0.2
  const DOOR = 1.0, x0 = -ow / 2 - 0.22, x1 = ow / 2 + 0.16 + DOOR, doorX = ow / 2 + 0.16 + DOOR / 2, xc = (x0 + x1) / 2, hw = (x1 - x0) / 2, rise = hw * (tall ? 0.8 : 0.58)
  const shelfY = (r) => sill + 0.03 + (rows - 1 - r) * PY, slot = (i) => [((i % cols) - (cols - 1) / 2) * PX, shelfY(Math.floor(i / cols))]
  const edge = { l: x0 - 0.75, r: x1 + 0.78, b: -1.35, f: FRONT + 1.05 } // the deck

  // --- the squirrel's way: over the moss, round the trunk, over the deck, in at the door; then along the shelf
  const flat = V(0, 1, 0), line = (pts, n = 24) => new THREE.CatmullRomCurve3(pts).getPoints(n)
  const foot = 0.95, high = DECK + 0.32, walkX = x1 + 0.4
  const climb = Array.from({ length: 160 }, (_, i) => {
    const k = i / 159, a = -COAST * smooth(0, 1, k * 0.94 + 0.03) * 1.0, y = mix(foot, high, k), p = bark(a, y, 0.02)
    return { p, n: V(Math.sin(a), 0.05, Math.cos(a)) }
  })
  const off = climb.at(-1).p
  const way = track([
    line([V(3.3, 0, 4.6), V(2.1, 0, 4.1), V(0.9, 0, 3.4), V(0.1, 0, 2.4), V(0, 0, girth(0, 0.7) + 0.35)], 40).map((p) => ({ p: p.setY(land(p.x, p.z) + 0.02), n: flat })),
    climb,
    line([off.clone(), V(off.x + 0.35, DECK + 0.38, 0.02), V(off.x + 0.8, DECK + 0.03, 0.06)], 12).slice(1).map((p, i) => ({ p, n: V(1 - i / 12, i / 6, 0).normalize() })),
    [...line([V(off.x + 0.8, DECK + 0.03, 0.06), V(walkX - 0.25, DECK + 0.03, 0.15), V(walkX, DECK + 0.03, 0.6), V(walkX, DECK + 0.03, FRONT + 0.1), V(walkX - 0.35, DECK + 0.03, FRONT + 0.62), V(doorX + 0.2, DECK + 0.03, FRONT + 0.55), V(doorX, DECK + 0.03, FRONT + 0.2), V(doorX, DECK + 0.03, FRONT - 0.7)], 60)].map((p) => ({ p, n: flat })),
  ])
  const [nestX, nestY] = slot(spots - 1), nestZ = BACK + 0.26
  const inside = track([line([V(ow / 2 + 0.5, nestY + 0.012, nestZ), V(nestX + 0.2, nestY + 0.012, nestZ), V(nestX, nestY + 0.012, nestZ)], 20).map((p) => ({ p, n: flat }))])
  const [onBark, onDeck] = way.marks

  // --- strings of lights: beside the way up, along the roof and the rail
  const bulbs = [], cables = []
  const string = (pts, gap) => {
    const c = new THREE.CatmullRomCurve3(pts), n = Math.round(c.getLength() / gap)
    cables.push(new THREE.TubeGeometry(c, pts.length * 6, 0.006, 5))
    for (let i = 0; i <= n; i++) bulbs.push(c.getPointAt(i / n).add({ x: 0, y: -0.028, z: 0 }))
  }
  const hung = (a, b, dip) => Array.from({ length: 9 }, (_, i) => a.clone().lerp(b, i / 8).add({ x: 0, y: -dip * Math.sin((i / 8) * Math.PI), z: 0 }))
  string(Array.from({ length: 60 }, (_, i) => { const k = i / 59, a = 0.35 - (COAST + 0.5) * k; return bark(a, mix(foot + 0.35, DECK - 0.25, k), 0.05) }), 0.36)
  const onTree = bulbs.slice()

  root.add(oldTree(relief, sets.bark, onTree))
  const barkMat = trunks[0].mat, timber = []
  const LIMBS = [
    [[V(-0.3, 6.5, 0.1), V(-1.9, 7.9, 0.2), V(-3.4, 8.7, 1.1), V(-4.6, 9.1, 2.5)], 0.3, 0.05], [[V(0.3, 6.8, -0.1), V(2.2, 8.1, -0.2), V(4.1, 8.8, 0.8), V(5.3, 9.0, 2.3)], 0.32, 0.05],
    [[V(0, 6.2, -0.3), V(-0.6, 7.2, -2.2), V(-1.4, 7.8, -4.2)], 0.26, 0.04], [[V(-0.4, 3.9, -0.1), V(-2, 4.35, -0.9), V(-3.5, 5.1, -1.5), V(-4.8, 5.4, -1.4)], 0.2, 0.03],
    [[V(0.2, 9.3, 0.2), V(1.4, 10.6, 1.6), V(1.9, 11.3, 3.6)], 0.24, 0.04], [[V(-0.2, 9.8, 0.2), V(-1.4, 11, 1.4), V(-2.6, 11.6, 3.2)], 0.22, 0.04], [[V(0.2, 8.4, -0.3), V(1.8, 9.4, -2), V(3, 9.9, -3.6)], 0.22, 0.04],
  ]
  LIMBS.forEach(([pts, a, b], i) => timber.push(limb(pts, a, b, i)))
  const log = (a, b, r = 0.07) => timber.push(limb([a, a.clone().lerp(b, 0.5).add({ x: 0.015, y: 0, z: 0.015 }), b], r, r * 0.92, a.x + b.z))
  // braces, beams, posts of the rail
  for (const x of [edge.l + 0.5, xc - 0.4, edge.r - 0.6]) {
    log(V(x, DECK - 0.17, edge.b + 0.1), V(x, DECK - 0.17, edge.f - 0.05), 0.075)
    log(bark(Math.atan2(x, 1.4), DECK - 1.9, -0.15), V(x * 0.93, DECK - 0.24, edge.f - 0.75), 0.085)
  }
  log(V(edge.l + 0.1, DECK - 0.1, edge.b + 0.3), V(edge.r - 0.1, DECK - 0.1, edge.b + 0.3), 0.06)
  log(V(edge.l + 0.1, DECK - 0.1, edge.f - 0.25), V(edge.r - 0.1, DECK - 0.1, edge.f - 0.25), 0.06)
  const RAIL = 0.62, post = (x, z, h = RAIL + 0.06) => log(V(x, DECK - 0.15, z), V(x, DECK + h, z), 0.042)
  for (const x of [edge.l + 0.08, edge.r - 0.08]) {
    for (const k of [0, 0.34, 0.68, 1]) post(x, mix(edge.b + 0.1, edge.f - 0.1, k))
    for (const y of [RAIL, RAIL * 0.5]) log(V(x, DECK + y, edge.b), V(x, DECK + y, edge.f - 0.02), 0.03)
    string(hung(V(x, DECK + RAIL + 0.05, edge.b + 0.1), V(x, DECK + RAIL + 0.05, edge.f - 0.1), 0.12), 0.34)
  }
  log(V(x0 + 0.02, DECK - 0.1, FRONT), V(x0 + 0.02, eave + 0.05, FRONT), 0.06)
  log(V(x1, DECK - 0.1, FRONT), V(x1, eave + 0.05, FRONT), 0.06)
  string(hung(V(x0 - 0.1, eave + 0.02, FRONT + 0.42), V(x1 + 0.1, eave + 0.02, FRONT + 0.42), 0.09), 0.26)
  // rounded frame of the little door
  const dw = 0.27, dh = 0.62
  timber.push(limb(line([V(doorX - dw - 0.02, DECK, FRONT + 0.05), V(doorX - dw - 0.02, DECK + dh, FRONT + 0.05), V(doorX - dw * 0.72, DECK + dh + dw * 0.74, FRONT + 0.05), V(doorX, DECK + dh + dw * 1.05, FRONT + 0.05), V(doorX + dw * 0.72, DECK + dh + dw * 0.74, FRONT + 0.05), V(doorX + dw + 0.02, DECK + dh, FRONT + 0.05), V(doorX + dw + 0.02, DECK, FRONT + 0.05)], 30), 0.034, 0.034))
  root.add(shade(new THREE.Mesh(mergeGeometries(timber), barkMat)))

  // --- carpentry. Planks share one material; the sign over the hatch is burnt into one of them
  const sw = Math.min(1.9, hw * 1.25), sh = 0.36, ink = writing(1024, Math.round((1024 * sh) / sw), (g) => {
    const text = 'STORIES', h = (1024 * sh) / sw
    g.font = `${h * 0.5}px Michroma, sans-serif`
    return [{ text, font: g.font, x: (1024 - g.measureText(text).width) / 2, y: h * 0.53 }]
  })
  const { mat: signMat, uBurn, uHot } = burnable(sets.wood, ink.map, uTime), { mat: wallMat } = burnable(sets.wood, ink.map, uTime)
  uBurn.value = 1
  uHot.value = 0.35
  wallMat.color.setRGB(1.25, 0.98, 0.74)
  const none = [9, 9, 1, 1], boards = [], M = new THREE.Matrix4()
  let count = 0
  const nail = (w, h, m) => boards.push(plank(w, h, 0, count++, none).applyMatrix4(m))
  const place = (x, y, z, rx = 0, ry = 0, rz = 0) => M.makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z)
  const span = (a, b, y0, y1, z, step = 0.2) => { const n = Math.max(1, Math.round((y1 - y0) / step)), h = (y1 - y0) / n; for (let i = 0; i < n; i++) nail(b - a, h - 0.006, place((a + b) / 2, y0 + h * (i + 0.5), z, -0.03 * (z > BACK + 0.1))) } // level planks
  for (let z = edge.b + 0.1, i = 0; z < edge.f; z += 0.19, i++) { // the deck, open round the trunk and where the squirrel comes up
    const hole = Math.abs(z) < 0.86, j = 0.03 * Math.sin(i * 7.3), lay = (a, b) => nail(b - a, 0.182, place((a + b) / 2, DECK - 0.022 + 0.004 * Math.sin(i * 5.1), z, -Math.PI / 2))
    if (hole) lay(edge.l + j, -0.78), lay(Math.abs(z) < 0.62 ? 1.32 : 0.8, edge.r + j)
    else lay(edge.l + j, edge.r + j)
  }
  span(x0, x1, DECK, eave + 0.1, BACK) // back wall
  for (const x of [x0, x1]) for (let y = DECK + 0.1; y < eave + 0.05; y += 0.2) nail(FRONT - BACK, 0.194, place(x, y, (FRONT + BACK) / 2, 0, Math.PI / 2))
  span(x0, ow / 2, DECK, sill, FRONT)
  span(x0, x1, top, eave + 0.04, FRONT)
  for (const x of [-ow / 2 - 0.1, ow / 2 + 0.06]) nail(oh, 0.2, place(x, sill + oh / 2, FRONT, 0, 0, Math.PI / 2))
  nail(ow + 0.3, 0.3, place(0, sill, FRONT + 0.06, -Math.PI / 2)) // the counter
  for (let r = 0; r < rows; r++) {
    nail(ow, 0.34, place(0, shelfY(r) - 0.02, BACK + 0.2, -Math.PI / 2))
    nail(ow, 0.05, place(0, shelfY(r) + 0.004, BACK + 0.38))
  }
  root.add(shade(new THREE.Mesh(mergeGeometries(boards), wallMat)))
  const lath = new THREE.MeshStandardMaterial({ color: '#1a100a', roughness: 1, side: THREE.DoubleSide }) // in the middle of the planks, so no light comes through the gaps
  const panel = (w, x, z, ry) => { const m = shade(new THREE.Mesh(new THREE.PlaneGeometry(w, eave - DECK + 0.1).rotateY(ry), lath)); m.position.set(x, (eave + DECK) / 2, z); root.add(m) }
  panel(x1 - x0, xc, BACK, 0)
  panel(FRONT - BACK, x0, (FRONT + BACK) / 2, Math.PI / 2)
  panel(FRONT - BACK, x1, (FRONT + BACK) / 2, Math.PI / 2)
  const cut = (shape, z, d = 0.05) => { const m = sawn(shape, z, d, wallMat); root.add(m); return m }
  const wall = new THREE.Shape().moveTo(ow / 2 + 0.14, DECK).lineTo(x1, DECK).lineTo(x1, top + 0.02).lineTo(ow / 2 + 0.14, top + 0.02)
  wall.holes.push(new THREE.Path().moveTo(doorX - dw, DECK + 0.001).lineTo(doorX + dw, DECK + 0.001).lineTo(doorX + dw, DECK + dh).absarc(doorX, DECK + dh, dw, 0, Math.PI, false).lineTo(doorX - dw, DECK + 0.001))
  cut(wall, FRONT)
  const gable = (z) => cut(new THREE.Shape().moveTo(x0, eave).lineTo(x1, eave).lineTo(xc, eave + rise), z)
  gable(FRONT)
  gable(BACK)
  const leafDoor = cut(new THREE.Shape().moveTo(0, 0.01).lineTo(dw * 2 - 0.02, 0.01).lineTo(dw * 2 - 0.02, dh).absarc(dw - 0.01, dh, dw - 0.01, 0, Math.PI, false).lineTo(0, 0.01), 0, 0.035)
  leafDoor.position.set(doorX + dw, DECK, FRONT + 0.05)
  leafDoor.rotation.y = -0.55
  const sign = shade(new THREE.Mesh(plank(sw, sh, 0, 4, [-sw / 2, -sh / 2, sw, sh]), signMat))
  sign.position.set(xc, eave + rise * 0.3, FRONT + 0.09)
  sign.rotation.z = -0.015
  root.add(sign)

  const o = new THREE.Object3D(), tint = new THREE.Color()
  root.add(...shingles({ xc, hw, rise, eave, zs: [BACK - 0.22, FRONT + 0.5] }, { between, rand, wood: sets.wood }))

  // lanterns: at the door, and one in the hatch
  const lit = lantern(lamp)
  lit.group.position.set(doorX, DECK + dh + dw + 0.36, FRONT + 0.2)
  root.add(lit.group)

  const dots = new THREE.InstancedMesh(new THREE.SphereGeometry(0.019, 10, 8).scale(1, 1.25, 1), new THREE.MeshBasicMaterial({ color: BULB }), bulbs.length)
  bulbs.forEach((p, i) => dots.setMatrixAt(i, M.makeTranslation(p.x, p.y, p.z)))
  root.add(dots, new THREE.Mesh(mergeGeometries(cables), new THREE.MeshStandardMaterial({ color: '#17120c', roughness: 0.8 })))

  // --- leaves on the limbs
  const { geo: bunch, map: spray } = foliage(), leaves = []
  const tuft = (p, s) => {
    o.position.copy(p)
    o.rotation.set(between(-0.7, 0.7), between(0, TAU), between(-0.7, 0.7))
    o.scale.setScalar(s)
    o.updateMatrix()
    leaves.push(o.matrix.clone())
  }
  const inView = (p) => p.z > FRONT - 0.2 && p.x > x0 - 0.5 && p.x < x1 + 0.5 && p.y < eave + rise * 0.8 // keep the front of the house free
  for (const [pts, , ] of LIMBS) {
    const c = new THREE.CatmullRomCurve3(pts)
    for (let i = 0; i < 46 * (lite ? 0.6 : 1); i++) {
      const k = 0.3 + 0.72 * rand() ** 0.8, p = c.getPoint(Math.min(1, k)).add(V(between(-1, 1), between(-0.55, 0.8), between(-1, 1)).multiplyScalar(0.35 + 0.75 * k))
      if (!inView(p)) tuft(p, between(0.6, 1.15))
    }
  }
  for (let i = 0; i < 26; i++) tuft(V(edge.l + between(-0.25, 0.1), DECK + between(-0.5, 0.05), between(edge.b, edge.f)), between(0.3, 0.55)) // ivy over the edge
  const crown = new THREE.InstancedMesh(bunch, leafy(new THREE.MeshStandardMaterial({ map: spray, roughness: 0.75 }), 0.06), leaves.length)
  leaves.forEach((m, i) => (crown.setMatrixAt(i, m), crown.setColorAt(i, tint.setRGB(between(0.8, 1.3), between(0.85, 1.2), between(0.6, 0.9)))))
  crown.frustumCulled = false
  root.add(shade(crown))

  // --- the clearing
  const R = 21, n = 210, geo = new THREE.PlaneGeometry(2, 2, n, n).rotateX(-Math.PI / 2), { position: p, normal, uv } = geo.attributes, litter = new Float32Array(p.count), e = 0.05, v = V(0, 0, 0)
  for (let i = 0; i < p.count; i++) {
    const bend = (q) => Math.sign(q) * R * Math.abs(q) ** 1.6, x = bend(p.getX(i)), z = bend(p.getZ(i)) // finer near the tree
    p.setXYZ(i, x, land(x, z), z)
    v.set(land(x - e, z) - land(x + e, z), 2 * e, land(x, z - e) - land(x, z + e)).normalize()
    normal.setXYZ(i, v.x, v.y, v.z)
    uv.setXY(i, x / 2, -z / 2)
    litter[i] = 0.3 + 0.5 * smooth(4, 1, Math.hypot(x, z)) + 0.35 * Math.sin(x * 0.7 + 1) * Math.sin(z * 0.6)
  }
  geo.setAttribute('litter', new THREE.BufferAttribute(litter, 1))
  const floor = new THREE.Mesh(geo, floorMat)
  floor.receiveShadow = true
  root.add(floor)
  const trees = [], ring = (a, b, bias = 1) => { const t = rand() * TAU, r = a + (b - a) * rand() ** bias; return [Math.sin(t) * r, Math.cos(t) * r] }
  const lane = (x, z, w) => z > 0 && Math.abs(x - z * 0.16) < w // the view from the first step
  for (let i = 0; trees.length < 95 && i < 1500; i++) {
    const [x, z] = ring(8, 20)
    if (lane(x, z, 2.6) && z < 14 || trees.some(([a, b]) => Math.hypot(a - x, b - z) < 1.6)) continue
    trees.push([x, z])
    put(choose(trunks), x, z, { scale: between(0.75, 1.6), lean: between(-0.04, 0.04) })
  }
  const path = Array.from({ length: 12 }, (_, i) => way.pos((i / 11) * onBark, V(0, 0, 0)))
  const sow = (list, amount, a, b, bias, s0, s1) => { for (let i = 0; i < amount * few; i++) { const [x, z] = ring(a, b, bias); if (!path.some((q) => Math.hypot(q.x - x, q.z - z) < 0.42) && !(lane(x, z, 0.7) && z > 8)) put(choose(list), x, z, { scale: between(s0, s1), tilt: 0.7, little: true }) } }
  for (let i = 0; i < 34; i++) { const [x, z] = ring(1.9, 16); if (!path.some((q) => Math.hypot(q.x - x, q.z - z) < 0.9) && !lane(x, z, 1.2)) put(choose(rocks), x, z, { scale: between(0.3, Math.hypot(x, z) > 7 ? 1.3 : 0.55), sink: 0.08, tilt: 0.7 }) }
  const [ferns, shrubs, weeds, grass] = plants
  sow(ferns, 230, 1.2, 15, 1.3, 0.8, 1.7)
  sow(shrubs, 22, 5, 14, 1, 1.6, 3)
  sow(weeds, 200, 1, 10, 1.2, 1.4, 2.8)
  sow(grass, 1500, 1, 11, 1.2, 1.3, 2.6)
  root.add(...plant())

  // --- the books
  const books = stories.map((story, i) => {
    const g = new THREE.Group(), cloth = new THREE.MeshStandardMaterial({ color: lookOf(i).cloth, roughness: 0.7 }), box = (w, h, d, x, y, z, m) => { const q = shade(new THREE.Mesh(new THREE.BoxGeometry(w, h, d).translate(x, y, z), m)); g.add(q); return q }
    const u = { uGlow: { value: 0 } }, face = new THREE.MeshStandardMaterial({ color: '#fff', roughness: 0.62 })
    face.onBeforeCompile = (s) => { // on its way to the reader the cover takes on the colours it has there
      Object.assign(s.uniforms, u)
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform float uGlow; ${LIGHT}`)
        .replace('#include <map_fragment>', '#include <map_fragment>\nvec3 own_ = diffuseColor.rgb; diffuseColor.rgb *= 1.0 - uGlow;')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += unfilm(own_) * uGlow + own_ * 0.05;')
    }
    const front = new THREE.Mesh(new THREE.PlaneGeometry(BW, BH).translate(0, 0, THICK / 2 + 0.0005), face)
    front.receiveShadow = true
    front.visible = false
    g.add(front)
    box(BW, BH, 0.009, 0, 0, THICK / 2 - 0.0045, cloth)
    box(BW, BH, 0.009, 0, 0, -THICK / 2 + 0.0045, cloth)
    box(0.01, BH, THICK, -BW / 2 + 0.005, 0, 0, cloth)
    box(BW - 0.02, BH - 0.018, THICK - 0.018, 0.002, 0, 0, new THREE.MeshStandardMaterial({ color: '#d9ccb0', roughness: 0.95 }))
    picture(story.cover).then((im) => {
      face.map = new THREE.CanvasTexture(cover(story, i, im, 640))
      face.map.colorSpace = THREE.SRGBColorSpace
      face.map.anisotropy = 8
      face.needsUpdate = front.visible = true
      redraw()
    })
    const [x, y] = slot(i), tiltBack = -0.13
    g.position.set(x, y + (BH / 2) * Math.cos(tiltBack) + 0.012, BACK + 0.2)
    g.rotation.set(tiltBack, 0, 0.012 * Math.sin(i * 7))
    root.add(g)
    return { g, u, home: g.position.clone(), rest: g.quaternion.clone(), out: 0, fly: 0 }
  })

  const pet = squirrel({ lite, uTime }), SIZE = 1.3
  pet.root.scale.setScalar(SIZE)
  root.add(pet.root)

  // --- moving
  const at = V(0, 0, 0), up = V(0, 1, 0), fwd = V(0, 0, 1), side = V(1, 0, 0), tmp = V(0, 0, 0), q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), look = [0, 0]
  let s = 0, was = 0, speed = 0, facing = 1
  const legs = [[0.025, 0], [0.15, onBark], [0.62, onDeck], [0.79, way.length]], IN = 0.8, HOME = 0.92
  const along = (k) => { const i = legs.findIndex(([a]) => k < a); return i < 0 ? way.length : i === 0 ? 0 : mix(legs[i - 1][1], legs[i][1], (k - legs[i - 1][0]) / (legs[i][0] - legs[i - 1][0])) }
  return {
    root, books, BW, BH,
    spot: at, normal: up, lamp: V(0, top - 0.3, FRONT + 0.3), door: lit.group.position, flame: lit.flame,
    corners: (i, out) => out.map((c, j) => c.set((j & 1 ? 0.5 : -0.5) * BW, (j & 2 ? 0.5 : -0.5) * BH, THICK / 2).applyMatrix4(books[i].g.matrixWorld)),
    // k: how far the page is scrolled; frame: { half: tan of half the view angle, aspect, head, foot: pixels taken by the bars, H }; pos and aim are set for the camera
    step(dt, t, k, { half, aspect, head, foot: below, H }, pos, aim) {
      const nested = k >= IN, target = nested ? inside.length * smooth(IN, HOME, k) : along(k), path = nested ? inside : way
      if (Math.abs(target - s) > 3) was = target // changed track
      s = target
      const v_ = dt ? (s - was) / dt : 0
      was = s
      speed += (Math.abs(v_) - speed) * (dt ? 1 - Math.exp(-dt * 9) : 1)
      if (Math.abs(v_) > 0.12) facing += (Math.sign(v_) - facing) * (dt ? 1 - Math.exp(-dt * 9) : 1)
      path.pos(s, at)
      path.up(s, up)
      path.ahead(s, fwd)
      const hug = nested ? 0 : smooth(onBark - 0.1, onBark + 0.25, s) * smooth(onDeck + 0.3, onDeck - 0.1, s), sit = nested && k > HOME - 0.012 ? 1 : 0
      side.crossVectors(up, fwd).normalize()
      fwd.crossVectors(side, up).normalize()
      q.setFromRotationMatrix(M.makeBasis(side, up, fwd))
      if (nested) q.slerp(q2.setFromAxisAngle(flat, 0.05), smooth(HOME - 0.03, HOME, k)) // turns to the reader
      else q.multiply(q2.setFromAxisAngle(flat, ((1 - facing) / 2) * Math.PI))
      pet.root.position.copy(at)
      pet.root.quaternion.slerp(q, dt ? 1 - Math.exp(-dt * 14) : 1)
      const busy = speed > 0.1
      look[0] += ((busy ? 0 : 0.55 * Math.sin(t * 0.55) * (1 - 0.6 * sit)) - look[0]) * 0.06
      look[1] += ((busy ? 0 : 0.12 * Math.sin(t * 0.8 + 1)) - look[1]) * 0.06
      pet.step(dt, t, { run: s / SIZE, speed, hug, sit, look })

      // the camera: the whole tree, then close behind the squirrel, then the shelf
      const c = nested ? way.length : s, round_ = smooth(onDeck - 0.2, mix(onDeck, way.length, 0.8), c) // on the deck it swings out to the front, to see the door
      const a = mix(way.around(c) + 0.42 * smooth(0, onBark, c), Math.atan2(doorX + 0.7, FRONT + 3.2) - TAU, round_), h = smooth(onBark, onDeck, c), onTop = smooth(onDeck - 1.4, onDeck + 0.8, c)
      const r = mix(mix(3.5, 3.9, h), mix(tall ? 5.6 : 6.1, Math.hypot(doorX + 0.7, FRONT + 3.2), round_), onTop), spot_ = nested ? tmp.set(doorX, DECK, FRONT) : tmp.copy(at)
      pos.set(Math.sin(a) * r, Math.max(land(Math.sin(a) * r, Math.cos(a) * r) + 0.55, spot_.y - 0.35 + onTop * 1.55), Math.cos(a) * r)
      aim.copy(spot_).add({ x: 0, y: 0.18 + 0.3 * onTop, z: 0 }).lerp(tmp.set(0, spot_.y, 0), 0.3 * (1 - onTop))
      const near = smooth(0.02, 0.17, k)
      tmp.set(1.75, land(1.75, 11) + (tall ? 1.1 : 0.75), tall ? 14 : 13.5)
      pos.lerpVectors(tmp, pos, near)
      aim.lerpVectors(tmp.set(tall ? 0.2 : 0, tall ? 5 : 5.2, 0), aim, near)
      const back = Math.max((oh + 0.5) / 2 / half / 0.97 / (1 - (head + below) / H), (ow + 0.35) / 2 / half / aspect / 0.95), shift = ((head - below) / H) * half * back, mid = sill + oh / 2 + 0.02, last = smooth(0.78, 0.95, k)
      pos.lerp(tmp.set(0, mid + shift + 0.12, BACK + 0.4 + back), last)
      aim.lerp(tmp.set(0, mid + shift, BACK + 0.4), last)
      lit.flame.scale.setScalar(0.88 + 0.08 * Math.sin(t * 11) * Math.sin(t * 7.3) + 0.04 * Math.sin(t * 23))
      return last
    },
    // hot: the book under the pointer; open: the one being read. It flies to `goal` in front of the camera. Returns how far it is
    shelf(dt, { hot, open, still, gone }, camera, goal, k) {
      books.forEach((b, i) => {
        b.out += ((hot === i && open < 0 ? 1 : 0) - b.out) * (dt ? 1 - Math.exp(-dt * 10) : 1)
        b.fly = clamp(b.fly + (still ? 9 : dt / 0.85) * (open === i ? 1 : -1))
        const f = smooth(0, 1, b.fly)
        b.g.visible = !(gone && open === i)
        b.g.position.copy(b.home).add(tmp.set(0, 0.02, 0.13).multiplyScalar(b.out))
        b.g.quaternion.copy(b.rest).slerp(q2.identity(), b.out)
        if (f) {
          tmp.copy(goal).addScaledVector(fwd.set(0, 0, 1).applyQuaternion(camera.quaternion), -THICK / 2)
          b.g.position.lerp(tmp, f).add({ x: 0, y: 0.1 * Math.sin(f * Math.PI), z: 0.12 * Math.sin(f * Math.PI) })
          b.g.quaternion.slerp(q2.copy(camera.quaternion), f)
          b.g.rotateY(-0.5 * Math.sin(f * Math.PI))
        }
        b.u.uGlow.value = smooth(0.35, 1, f)
        b.g.updateMatrixWorld()
      })
      return open >= 0 ? books[open].fly : Math.max(...books.map((b) => b.fly))
    },
  }
}
