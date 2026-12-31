import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { lantern, plank, shade } from './signs.js'

// The rowing boat of the home page, and the character at the oars (public/boat/character.glb, exported by ../character/export_web.py).
// Boat space: bow towards -z, waterline at y 0. He looks where he is going and pushes the oars, so a camera that follows the boat sees his back.
// Crew space (the person, oars and rowlocks): boat space turned half round, he faces +z.

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion()
const clamp = (x) => Math.min(1, Math.max(0, x))
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t) }
const up = V(0, 1, 0)

// --- hull -----------------------------------------------------------------------------------
const L = 1.45, FLOOR = 0.055, SEAT = 0.3
// t: -1 bow, 1 stern. Half width, height of the rail, depth of the keel
function section(t) {
  const bow = Math.max(0, (0.15 - t) / 1.15), aft = Math.max(0, (t - 0.15) / 0.85)
  return { w: 0.52 * (1 - bow ** 2.4) * (1 - 0.3 * aft ** 2) + 0.004, top: 0.37 + 0.17 * bow ** 2 + 0.05 * aft ** 2, keel: -0.15 + 0.3 * bow ** 5 + 0.05 * aft ** 2 }
}
// s: 0 keel, 1 rail; off: metres outside the skin
function skin(t, s, side, off = 0) {
  const { w, top, keel } = section(t), a = (s * Math.PI) / 2
  return V(side * (w * Math.sin(a) ** 0.75 + off * Math.sin(a)), keel + (top - keel) * (1 - Math.cos(a)) - off * Math.cos(a), t * L)
}
const tint = (geo, c) => { // one material for all the wood: colour per vertex
  const n = geo.attributes.position.count, k = new THREE.Color(c)
  geo.deleteAttribute('mark')
  geo.setAttribute('color', new THREE.BufferAttribute(Float32Array.from({ length: n * 3 }, (_, i) => [k.r, k.g, k.b][i % 3]), 3))
  return geo.index ? geo.toNonIndexed() : geo
}
// a ribbon between two edges, each a function of t; v0..v1: strip of the wood texture
function ribbon(a, b, v0, v1, cols = 40) {
  const geo = new THREE.PlaneGeometry(1, 1, cols, 1), { position: p, uv } = geo.attributes
  for (let i = 0; i < p.count; i++) {
    const k = uv.getX(i), t = k * 2 - 1, low = uv.getY(i) < 0.5
    p.setXYZ(i, ...(low ? a : b)(t).toArray())
    uv.setXY(i, k * 1.2, low ? v0 : v1)
  }
  geo.computeVertexNormals()
  return geo
}
const tube = (pts, r, seg = 48) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), seg, r, 8)
const along = (n, f) => Array.from({ length: n }, (_, i) => f(i / (n - 1)))

function hull() {
  const geos = [], STRAKES = 7
  for (const side of [-1, 1]) {
    for (let k = 0; k < STRAKES; k++) { // clinker planks: each laps over the one below
      const s0 = Math.max(0, k / STRAKES - 0.015), s1 = (k + 1) / STRAKES, v = 0.02 + ((k * 3) % 8) * 0.12
      const edge = (s, off) => (t) => skin(t, s, side, off)
      const paint = k === STRAKES - 1 ? '#e8ecdf' : '#8a8072'
      geos.push(tint(ribbon(edge(s0, 0.02), edge(s1, 0.01), v, v + 0.09), paint), tint(ribbon(edge(s0, 0), edge(s0, 0.02), v, v + 0.01), paint), tint(ribbon(edge(s0, 0), edge(s1, 0), v, v + 0.09), '#a89c8a'))
    }
    geos.push(tint(tube(along(30, (k) => skin(k * 2 - 1, 1, side, 0.006)), 0.021, 60), '#5c4e40')) // rail
    for (const t of [-0.62, -0.36, 0.12, 0.42, 0.72]) geos.push(tint(tube(along(10, (k) => skin(t, 0.12 + k * 0.86, side, -0.012)), 0.013, 14), '#6f6252')) // ribs
  }
  const inside = (t) => { const { w, top, keel } = section(t), f = (FLOOR - keel) / (top - keel); return f <= 0 ? 0 : w * Math.sin(Math.acos(1 - f)) ** 0.75 }
  for (let i = 0; i < 6; i++) { // floor boards, above the water outside
    const at = (k) => (t) => V(inside(t) * (k / 3 - 1), FLOOR, t * L)
    geos.push(tint(ribbon(at(i + 1), at(i + 0.04), 0.02 + i * 0.12, 0.11 + i * 0.12), '#a2937e'))
  }
  geos.push(tint(tube([...along(24, (k) => skin(1 - 2 * k, 0, 1, 0.012)), V(0, section(-1).top + 0.1, -L - 0.035)], 0.024, 60), '#5c4e40')) // keel and stem
  const half = along(14, (k) => skin(1, k, 1, 0.012))
  const board = new THREE.Shape([...half, ...half.slice(1).reverse().map((p) => V(-p.x, p.y))].map((p) => new THREE.Vector2(p.x, p.y)))
  geos.push(tint(new THREE.ExtrudeGeometry(board, { depth: 0.035, bevelEnabled: false }).translate(0, 0, L - 0.02), '#8a8072')) // transom
  for (const [z, d] of [[-0.86, 0.22], [0.1, 0.25], [1.1, 0.3]]) { // seats
    const { w, top, keel } = section(z / L), wide = 2 * w * Math.sin(Math.acos(1 - (SEAT - keel) / (top - keel))) ** 0.75
    geos.push(tint(plank(wide, d, 0, 4, [9, 9, 1, 1]).rotateX(-Math.PI / 2).translate(0, SEAT - 0.022, z), '#c4b498'))
  }
  return mergeGeometries(geos)
}

// --- oars: x runs outwards from the rowlock ----------------------------------------------------
const INNER = 0.44, OUTER = 1.3, GRIP = 0.375
const LOCK = (side) => V(side * (section(-0.2).w + 0.012), section(-0.2).top + 0.075, 0.2 * L) // crew space, so -0.2 along the hull
function oar() {
  const shaft = new THREE.CylinderGeometry(0.015, 0.018, INNER + OUTER - 0.3, 10).rotateZ(-Math.PI / 2).translate((OUTER - 0.3 - INNER) / 2, 0, 0)
  const blade = new THREE.SphereGeometry(1, 20, 12).scale(0.25, 0.07, 0.011).translate(OUTER - 0.2, 0, 0)
  const collar = new THREE.CylinderGeometry(0.023, 0.023, 0.13, 12).rotateZ(Math.PI / 2)
  return mergeGeometries([tint(shaft, '#d2c3a6'), tint(blade, '#e8ecdf'), tint(collar, '#3a2417')])
}

// the stroke, p runs 1..0 as he pushes: sweep towards the stern (-1 catch, 1 finish), depth of the blade (1 in the water), feathering
function stroke(p) {
  const drive = p < 0.42 ? Math.cos((p / 0.42) * Math.PI) : -Math.cos(((p - 0.42) / 0.58) * Math.PI)
  const wet = smooth(-0.05, 0.05, p) * (1 - smooth(0.36, 0.46, p)) + smooth(0.95, 1.05, p)
  return { drive, wet, feather: smooth(0.42, 0.52, p) * (1 - smooth(0.84, 0.95, p)) }
}

// 24 parts are 24 draw calls in each of three passes: join what shares a material, and the small plain-coloured parts into one
function join(person) {
  const lots = new Map()
  person.traverse((o) => {
    if (!o.isSkinnedMesh || o.morphTargetInfluences) return
    const key = o.material.map ? o.material : 'plain'
    lots.set(key, [...(lots.get(key) ?? []), o])
  })
  lots.forEach((list, key) => {
    const plain = key === 'plain', [first] = list
    const geo = mergeGeometries(list.map(({ geometry: g, material: m }) => {
      if (!plain) return g
      for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'skinIndex', 'skinWeight'].includes(k)) g.deleteAttribute(k)
      const n = g.attributes.position.count
      return g.setAttribute('color', new THREE.BufferAttribute(Float32Array.from({ length: n * 3 }, (_, i) => m.color.toArray()[i % 3]), 3))
    }))
    const mesh = new THREE.SkinnedMesh(geo, plain ? new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 }) : first.material)
    mesh.bind(first.skeleton, first.bindMatrix)
    first.parent.add(mesh)
    list.forEach((o) => o.removeFromParent())
    if (plain) mesh.layers.set(1) // too small to see in the water
  })
}

export function boat({ wood, lamp }, person) {
  join(person)
  const root = new THREE.Group(), crew = new THREE.Group()
  crew.rotation.y = Math.PI
  root.add(crew)
  const mat = new THREE.MeshStandardMaterial({ map: wood.map, normalMap: wood.normalMap, roughness: 0.62, vertexColors: true, side: THREE.DoubleSide, color: new THREE.Color(1.9, 1.9, 1.9) })
  const iron = new THREE.MeshStandardMaterial({ color: '#2a2521', metalness: 0.9, roughness: 0.5 })
  root.add(shade(new THREE.Mesh(hull(), mat)))
  const oars = [1, -1].map((side) => {
    const at = LOCK(side), m = shade(new THREE.Mesh(oar(), mat))
    m.position.copy(at)
    crew.add(m)
    return { side, at, mesh: m, tip: V() }
  })
  const locks = new THREE.Mesh(mergeGeometries(oars.flatMap(({ at }) => [new THREE.TorusGeometry(0.03, 0.007, 8, 20).rotateY(Math.PI / 2), new THREE.CylinderGeometry(0.008, 0.008, 0.08, 8).translate(0, -0.065, 0)].map((g) => g.translate(...at.toArray())))), iron)
  locks.layers.set(1)
  crew.add(locks)
  const light = lantern(lamp)
  light.group.position.set(0.3, SEAT + 0.002, 1.12)
  light.group.traverse((o) => { o.castShadow = false; o.layers.set(1) })
  root.add(light.group)

  // --- the rower: bones are posed in crew space, top down (mq, mp: rotation and place there) -----------------
  const bones = {}, blinkers = []
  person.traverse((o) => {
    if (o.isBone) bones[o.name] = Object.assign(o, { mq: Q(), mp: V(), rest: o.quaternion.clone(), home: o.position.clone() })
    if (!o.isMesh) return
    shade(o).frustumCulled = false // the skeleton moves it out of its box
    if (o.morphTargetDictionary?.blink !== undefined) blinkers.push(o)
  })
  crew.add(person)
  const v1 = V(), v2 = V(), v3 = V(), v4 = V(), q1 = Q(), q2 = Q(), e = new THREE.Euler(0, 0, 0, 'YXZ'), m1 = new THREE.Matrix4(), m0 = new THREE.Matrix4()
  const place = (b) => {
    const p = b.parent
    if (!p.mq) return b.mq.copy(b.quaternion), b.mp.copy(b.position), b
    b.mq.multiplyQuaternions(p.mq, b.quaternion)
    b.mp.copy(b.position).applyQuaternion(p.mq).add(p.mp)
    return b
  }
  const settle = (b) => (b.parent.mq ? b.quaternion.copy(q2.copy(b.parent.mq).invert()).multiply(b.mq) : b.quaternion.copy(b.mq), b) // after changing mq
  const turn = (b, x, y = 0, z = 0) => { // rest pose, then a turn round the axes of the boat
    b.quaternion.copy(b.rest)
    place(b).mq.premultiply(q1.setFromEuler(e.set(x, y, z)))
    return settle(b)
  }
  const aim = (b, child, point) => {
    b.quaternion.copy(b.rest)
    place(b)
    v1.copy(child.position).applyQuaternion(b.mq).normalize()
    b.mq.premultiply(q1.setFromUnitVectors(v1, v2.copy(point).sub(b.mp).normalize()))
    settle(b)
  }
  const reach = (a, b, c, target, pole) => { // two bones to a point, the joint towards the pole
    place(a)
    const l1 = b.position.length(), l2 = c.position.length(), dir = v3.copy(target).sub(a.mp), d = Math.min(dir.length(), (l1 + l2) * 0.998)
    dir.normalize()
    const cos = THREE.MathUtils.clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1)
    v4.copy(pole).addScaledVector(dir, -pole.dot(dir)).normalize().multiplyScalar(l1 * Math.sqrt(1 - cos * cos)).addScaledVector(dir, l1 * cos).add(a.mp)
    const end = dir.multiplyScalar(d).add(a.mp).clone()
    aim(a, b, v4)
    aim(b, c, end)
    place(c)
  }
  const B = (side, name) => bones[(side > 0 ? 'Left' : 'Right') + name]
  const basis = (m, f, a) => { // f: along the fingers, a: across the palm, little finger to index
    const x = f.clone().normalize(), y = a.clone().addScaledVector(x, -a.dot(x)).normalize()
    return m.makeBasis(x, y, x.clone().cross(y))
  }
  for (const side of [1, -1]) for (const [finger, bend] of [['Index', 1], ['Middle', 1], ['Ring', 1], ['Little', 1], ['Thumb', 0.35]]) for (const [i, a] of [[1, 1.05], [2, 1.3], [3, 0.8]]) { // hands closed round the handles
    const b = B(side, finger + i), chain = []
    for (let p = b.parent; p.isBone; p = p.parent) chain.unshift(p)
    const parentQ = chain.reduce((q, p) => q.multiply(p.rest), Q())
    b.quaternion.copy(parentQ.clone().invert().multiply(Q().setFromAxisAngle(V(0, 0, -side), a * bend)).multiply(parentQ).multiply(b.rest))
  }

  const state = { phase: 0.72, blink: 3, yaw: 0, pitch: 0, miss: 0 }
  const grip = V(), dir = V(), fwd = V(), across = V(), pole = V(), heel = V()
  function pose(t) {
    const { drive, wet, feather } = stroke(state.phase)
    const lean = 0.075 + 0.32 * stroke((state.phase + 0.04) % 1).drive
    const h = bones.Hips
    h.position.set(0, SEAT + 0.105, -0.09)
    turn(h, -0.12 + lean * 0.35)
    turn(bones.Spine, lean * 0.45)
    turn(bones.Chest, lean * 0.35 + Math.sin(t * 1.3) * 0.008)
    // the head stays level and looks where it is told
    for (const [b, k] of [[bones.Neck, 0.4], [bones.Head, 1]]) {
      b.quaternion.copy(b.rest)
      place(b)
      b.mq.copy(b.level).premultiply(q1.setFromEuler(e.set(state.pitch * k + lean * 0.12, state.yaw * k, 0)))
      settle(b)
    }
    for (const b of [bones.LeftEye, bones.RightEye]) turn(b, state.pitch * 0.35, state.yaw * 0.35)

    for (const o of oars) {
      const { side } = o, sweep = -0.08 + 0.46 * drive, dip = -0.29 - 0.17 * wet
      dir.set(side * Math.cos(sweep) * Math.cos(dip), Math.sin(dip), -Math.sin(sweep) * Math.cos(dip))
      o.mesh.quaternion.setFromUnitVectors(v1.set(1, 0, 0), dir).multiply(q1.setFromAxisAngle(v1, feather * 1.25))
      o.tip.copy(o.at).addScaledVector(dir, OUTER - 0.2).applyQuaternion(crew.quaternion) // boat space
      grip.copy(o.at).addScaledVector(dir, -GRIP)
      across.copy(dir).negate()
      fwd.set(0, -0.35, 1).addScaledVector(across, -across.dot(v1.set(0, -0.35, 1))).normalize()
      const [shoulder, arm, fore, hand] = ['Shoulder', 'UpperArm', 'LowerArm', 'Hand'].map((n) => B(side, n))
      shoulder.quaternion.copy(shoulder.rest)
      place(shoulder)
      const wrist = grip.addScaledVector(fwd, -0.075).add(v1.set(0, 0.018, 0))
      reach(arm, fore, hand, wrist, pole.set(side * 0.75, -0.6, -0.35))
      // palm down: half of the twist in the forearm, the rest in the wrist
      hand.quaternion.copy(hand.rest)
      place(hand)
      const axis = v3.copy(hand.mp).sub(fore.mp).normalize(), now = v1.copy(hand.palm).applyQuaternion(hand.mq), want = v2.copy(across)
      now.addScaledVector(axis, -now.dot(axis)).normalize()
      want.addScaledVector(axis, -want.dot(axis)).normalize()
      const twist = Math.atan2(v4.crossVectors(now, want).dot(axis), now.dot(want))
      fore.mq.premultiply(q1.setFromAxisAngle(axis, twist * 0.5))
      settle(fore)
      state.miss = Math.max(state.miss, hand.mp.distanceTo(wrist)) // metres between hand and handle
      place(hand).mq.setFromRotationMatrix(basis(m1, fwd, across).multiply(hand.unbase))
      settle(hand)

      const [thigh, shin, foot, toes] = ['UpperLeg', 'LowerLeg', 'Foot', 'Toes'].map((n) => B(side, n))
      reach(thigh, shin, foot, heel.set(side * 0.13, FLOOR + 0.15, 0.4), pole.set(side * 0.25, 1, 0.3))
      foot.quaternion.copy(foot.rest)
      place(foot).mq.copy(foot.level).premultiply(q1.setFromEuler(e.set(-0.3, side * 0.16, 0)))
      settle(foot)
      toes.quaternion.copy(toes.rest)
    }
  }
  // what the bones look like standing up
  Object.values(bones).forEach((b) => { b.level = Q(); for (let p = b; p.isBone; p = p.parent) b.level.premultiply(p.rest) })
  for (const side of [1, -1]) {
    const hand = B(side, 'Hand')
    hand.palm = B(side, 'Index1').home.clone().sub(B(side, 'Little1').home)
    hand.unbase = basis(m0, B(side, 'Middle1').home, hand.palm).clone().transpose()
  }
  for (state.phase = 0; state.phase < 1; state.phase += 0.05) pose(0)
  console.assert(state.miss < 0.015, 'The hands leave the oars by', state.miss)

  return {
    root, oars, light, state, stroke, seat: V(0, 1.2, 0), // seat: his face, more or less
    // speed: metres a second upstream; look: a point in the world
    step(dt, t, speed, rest, look) {
      const before = state.phase
      state.phase = (((state.phase - dt * Math.sign(speed || 1) * (0.3 * (1 - rest) + Math.min(0.75, Math.abs(speed) * 0.32))) % 1) + 1) % 1
      v1.copy(look)
      crew.worldToLocal(v1).sub(this.seat)
      const ease = 1 - Math.exp(-dt * 4)
      state.yaw += (THREE.MathUtils.clamp(Math.atan2(v1.x, v1.z), -0.9, 0.9) - state.yaw) * ease
      state.pitch += (THREE.MathUtils.clamp(-Math.atan2(v1.y, Math.hypot(v1.x, v1.z)) , -0.4, 0.3) - state.pitch) * ease
      state.blink -= dt
      if (state.blink < 0) state.blink = 2 + Math.random() * 3.5
      const shut = state.blink < 0.18 ? Math.sin((state.blink / 0.18) * Math.PI) : 0
      blinkers.forEach((m) => (m.morphTargetInfluences[m.morphTargetDictionary.blink] = shut))
      light.flame.scale.setScalar(0.9 + 0.1 * Math.sin(t * 11) * Math.sin(t * 7.3))
      pose(t)
      return { ...stroke(state.phase), caught: stroke(before).wet < 0.5 && stroke(state.phase).wet >= 0.5 }
    },
  }
}
