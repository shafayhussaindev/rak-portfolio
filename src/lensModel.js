import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'

// The giant cinema lens behind the site, built in code (no model or texture files).
// Axis = z, the viewer looks down -z. Radii are in screen half-heights: 1 = top edge of a landscape screen.
// Iris blades at z 0, housing and rings in front, baffles and the coated glass behind.

const TAU = Math.PI * 2

// --- PBR texture sets: a tiling height function becomes a normal map + roughness map ---------
const rand = (() => { let s = 7; return () => ((s = (s * 16807) % 2147483647) / 2147483647) })()
const lattice = (n) => { // smooth noise that tiles every n cells
  const g = Float32Array.from({ length: n * n }, rand)
  const at = (x, y) => g[(((y % n) + n) % n) * n + (((x % n) + n) % n)]
  return (x, y) => {
    const X = Math.floor(x), Y = Math.floor(y), f = x - X, h = y - Y
    const u = f * f * (3 - 2 * f), v = h * h * (3 - 2 * h)
    return (at(X, Y) * (1 - u) + at(X + 1, Y) * u) * (1 - v) + (at(X, Y + 1) * (1 - u) + at(X + 1, Y + 1) * u) * v
  }
}
function surface(height, bump, rough, spread) {
  const N = 512
  const h = new Float32Array(N * N)
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) h[y * N + x] = height(x / N, y / N)
  const normal = new Uint8Array(N * N * 4), rgh = new Uint8Array(N * N * 4)
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, k = i * 4
    const dx = (h[y * N + ((x + 1) % N)] - h[y * N + ((x + N - 1) % N)]) * bump
    const dy = (h[((y + 1) % N) * N + x] - h[((y + N - 1) % N) * N + x]) * bump
    const l = 127.5 / Math.hypot(dx, dy, 1)
    normal.set([127.5 - dx * l, 127.5 - dy * l, 127.5 + l, 255], k)
    rgh.set([0, 255 * Math.min(1, Math.max(0, rough + (h[i] - 0.5) * spread)), 0, 255], k) // roughness lives in green
  }
  const tex = (data) => {
    const t = new THREE.DataTexture(data, N, N)
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.magFilter = THREE.LinearFilter
    t.minFilter = THREE.LinearMipmapLinearFilter
    t.generateMipmaps = true
    t.anisotropy = 8
    t.needsUpdate = true
    return t
  }
  return { normalMap: tex(normal), roughnessMap: tex(rgh), roughness: 1 }
}
function finishes() {
  const row = Float32Array.from({ length: 512 }, rand)
  const a = lattice(8), b = lattice(48), c = lattice(96), d = lattice(16)
  // turned / brushed metal: fine lines along u, broken up by handling marks
  const brushed = (u, v) => 0.6 * row[(v * 512) | 0] * (0.6 + 0.4 * a(u * 8, v * 8)) + 0.4 * d(u * 16, v * 16)
  // crinkle paint, as on camera bodies: worm-like ridges
  const crinkle = (u, v) => 0.7 * (1 - Math.abs(2 * b(u * 48, v * 48) - 1)) + 0.3 * (1 - Math.abs(2 * c(u * 96, v * 96) - 1))
  return { fine: surface(brushed, 0.35, 0.36, 0.3), crinkle: surface(crinkle, 2.6, 0.62, 0.35) }
}

// --- turned parts: a [radius, z] profile spun round the axis, every corner chamfered -----------
function turned(profile, mat, { bevel = 0.006, density = 2, seg = 256 } = {}) {
  const pts = []
  profile.forEach(([r, z], i) => {
    const p = new THREE.Vector2(r, z)
    for (const [q, order] of [[profile[i - 1], [3, 1]], [profile[i + 1], [1, 3]]]) {
      if (!q) { pts.push(p.clone()); continue }
      const dir = new THREE.Vector2(...q).sub(p)
      const len = dir.length()
      for (const k of order) pts.push(p.clone().addScaledVector(dir, Math.min(0.45, (bevel * k) / len)))
    }
  })
  const geo = new THREE.LatheGeometry(pts, seg)
  const run = pts.map(((s) => (p, i) => (s += i ? p.distanceTo(pts[i - 1]) : 0))(0))
  const around = Math.round(TAU * profile[0][0] * density)
  const uv = geo.attributes.uv
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * around, run[i % pts.length] * density)
  const m = new THREE.Mesh(geo.rotateX(Math.PI / 2), mat)
  m.castShadow = m.receiveShadow = true
  return m
}

// n copies of a part, spaced evenly round a circle
function around(geo, mat, n, r, z) {
  const m = new THREE.InstancedMesh(geo, mat, n)
  const o = new THREE.Object3D()
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU
    o.position.set(Math.cos(a) * r, Math.sin(a) * r, z)
    o.rotation.z = a
    o.updateMatrix()
    m.setMatrixAt(i, o.matrix)
  }
  m.castShadow = m.receiveShadow = true
  return m
}

// engraved, paint-filled scale: distances, ticks and the name, wrapped round a cone
function scale(r0, z0, r1, z1) {
  const W = 8192, H = 192
  const cv = Object.assign(document.createElement('canvas'), { width: W, height: H })
  const g = cv.getContext('2d')
  const map = new THREE.CanvasTexture(cv)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 8
  map.wrapS = THREE.RepeatWrapping
  map.repeat.x = -1 // the lathe runs anticlockwise, text reads clockwise
  const draw = () => {
    g.fillStyle = '#0c0d10'
    g.fillRect(0, 0, W, H)
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    const marks = ['0.3', '0.4', '0.5', '0.7', '1', '1.5', '2', '3', '5', '10', '∞', 'RAY4NIMATES']
    for (let k = 0; k < 2; k++) marks.forEach((t, i) => {
      const x = ((k * marks.length + i + 0.5) / (marks.length * 2)) * W
      g.fillStyle = i % 3 === 2 && t.length < 4 ? '#ffb13d' : '#e9ecf2'
      g.font = `${t.length > 4 ? 34 : 52}px Michroma, sans-serif`
      g.fillText(t, x, H * 0.4)
      for (let j = -5; j <= 5; j++) g.fillRect(x + (j * W) / (marks.length * 22) - 2, H * (j ? 0.84 : 0.76), 4, H)
    })
    map.needsUpdate = true
  }
  draw()
  document.fonts?.load('52px Michroma').then(draw, () => {})
  const geo = new THREE.LatheGeometry([new THREE.Vector2(r0, z0), new THREE.Vector2(r1, z1)], 256).rotateX(Math.PI / 2)
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map, bumpMap: map, bumpScale: -1.5, metalness: 0.55, roughness: 0.42, side: THREE.DoubleSide }))
  m.receiveShadow = true
  return m
}

// --- iris: real mechanism. Each blade is a crescent pivoting on the housing; turning them all closes the hole ---
const BLADES = 13, RI = 1.24, RO = 1.78, RM = 1.52, SPAN = 2.85
function iris(mat) {
  const s = new THREE.Shape()
  s.absarc(0, 0, RO, 0, SPAN, false)
  s.absarc(0, 0, RI, SPAN, 0, true)
  const geo = new THREE.ExtrudeGeometry(s, { depth: 0.012, bevelThickness: 0.003, bevelSize: 0.0025, bevelSegments: 2, curveSegments: 90 })
  const { position: p, uv } = geo.attributes
  for (let i = 0; i < p.count; i++) {
    const a = Math.atan2(p.getY(i), p.getX(i)), r = Math.hypot(p.getX(i), p.getY(i))
    p.setZ(i, p.getZ(i) - a * 0.085) // helical: every blade tucks under the one before it
    uv.setXY(i, a * 0.7, r * 2.5) // brushed along the crescent
  }
  const mesh = new THREE.InstancedMesh(geo, mat, BLADES)
  mesh.castShadow = mesh.receiveShadow = true
  mesh.frustumCulled = false
  const M = new THREE.Matrix4(), R = new THREE.Matrix4()
  const open = (radius) => { // radius of the hole
    const turn = 2 * Math.asin((RI - radius) / (2 * RM))
    for (let i = 0; i < BLADES; i++) {
      M.makeRotationZ((i / BLADES) * TAU).multiply(R.makeTranslation(RM, 0, 0)).multiply(R.makeRotationZ(turn)).multiply(R.makeTranslation(-RM, 0, 0))
      mesh.setMatrixAt(i, M)
    }
    mesh.instanceMatrix.needsUpdate = true
  }
  return { mesh, open }
}

export function buildLens() {
  const { fine, crinkle } = finishes()
  const side = THREE.DoubleSide
  const std = (o) => new THREE.MeshStandardMaterial({ side, ...o })
  const black = std({ color: '#1b1d22', metalness: 0.9, ...fine, normalScale: new THREE.Vector2(0.5, 0.5) })
  const steel = std({ color: '#8b8f99', metalness: 1, ...fine, roughness: 0.75 })
  const paint = std({ color: '#121317', metalness: 0.25, ...crinkle })
  const accent = std({ color: '#ff4fb8', metalness: 1, ...fine, roughness: 0.8 }) // anodised ring, page colour
  const titanium = new THREE.MeshPhysicalMaterial({ side, color: '#34363d', metalness: 1, ...fine, anisotropy: 0.6 })
  const glow = new THREE.MeshBasicMaterial({ color: '#ffffff' })
  // multi-coated glass: black body, all colour comes from the thin-film reflection
  const glass = new THREE.MeshPhysicalMaterial({ color: '#020205', roughness: 0.03, clearcoat: 1, clearcoatRoughness: 0.02, iridescence: 1, iridescenceIOR: 1.9, iridescenceThicknessMinimum: 280, iridescenceThicknessMaximum: 280, ior: 1.8 })

  const root = new THREE.Group()
  const blades = iris(titanium)
  root.add(blades.mesh)

  // housing in front of the blades
  root.add(turned([[1.2, -0.02], [1.2, 0.07], [1.235, 0.07], [1.235, 0.1], [1.3, 0.1], [1.3, 0.085], [1.315, 0.085], [1.315, 0.12]], black))
  root.add(turned([[1.196, 0.03], [1.19, 0.045], [1.196, 0.06]], steel, { bevel: 0.002 }))
  // screws: socket heads sunk in the retaining ring
  const head = new THREE.Shape().absarc(0, 0, 0.017, 0, TAU)
  head.holes.push(new THREE.Path(Array.from({ length: 7 }, (_, i) => new THREE.Vector2(Math.cos((i / 6) * TAU), Math.sin((i / 6) * TAU)).multiplyScalar(0.0085))))
  root.add(around(new THREE.ExtrudeGeometry(head, { depth: 0.01, bevelSize: 0.002, bevelThickness: 0.002, bevelSegments: 2, curveSegments: 20 }), steel, 26, 1.268, 0.098))

  // focus group: scale, accent ring, knurled grip. Turns with the scroll.
  const focus = new THREE.Group()
  focus.add(scale(1.32, 0.12, 1.45, 0.21))
  focus.add(turned([[1.45, 0.2], [1.45, 0.24], [1.475, 0.24], [1.475, 0.22]], accent, { bevel: 0.004 }))
  focus.add(turned([[1.475, 0.2], [1.475, 0.27], [1.495, 0.29], [1.495, 0.27], [1.66, 0.36], [1.66, 0.4], [1.69, 0.4], [1.69, 0.36]], black))
  focus.add(around(new RoundedBoxGeometry(0.15, 0.034, 0.07, 3, 0.009).rotateY(-0.5), black, 150, 1.58, 0.33))
  root.add(focus)

  // outer barrel: steel lip, crinkle-painted body, second fine-knurled band for very wide screens
  root.add(turned([[1.7, 0.3], [1.7, 0.44], [1.73, 0.46], [1.73, 0.42]], steel))
  root.add(turned([[1.73, 0.42], [2.02, 0.5], [2.02, 0.47], [2.05, 0.47], [2.05, 0.52], [2.3, 0.6]], paint, { density: 2.4 }))
  root.add(around(new RoundedBoxGeometry(0.2, 0.05, 0.06, 2, 0.01), black, 130, 2.42, 0.6))
  root.add(turned([[2.3, 0.56], [2.55, 0.56], [2.55, 0.7], [4.5, 1.1]], paint, { density: 2.4 }))

  // behind the iris: stepped light baffles narrowing to the glass, two hidden light rings
  const steps = []
  for (let i = 0; i < 9; i++) steps.push([1.3 - i * 0.055, -0.36 - i * 0.12], [1.3 - i * 0.055, -0.48 - i * 0.12])
  root.add(turned(steps, black))
  const lamps = [[1.02, -0.93], [0.855, -1.33]].map(([r, z], i) => {
    const m = new THREE.Mesh(new THREE.TorusGeometry(r, 0.004, 8, 200), glow.clone())
    m.position.z = z
    m.userData.tint = i
    root.add(m)
    return m
  })
  root.add(turned([[0.86, -1.44], [0.8, -1.44], [0.8, -1.5]], steel))
  const R = 1.7, cap = new THREE.Mesh(new THREE.SphereGeometry(R, 96, 48, 0, TAU, 0, 0.52).rotateX(Math.PI / 2), glass)
  cap.position.z = -1.52 - R * Math.cos(0.5)
  cap.receiveShadow = true
  root.add(cap)

  return { root, focus, open: blades.open, accent, lamps }
}

// softbox studio for reflections, tinted per page
export function studio(a, b) {
  const sc = new THREE.Scene()
  sc.background = new THREE.Color('#07080b')
  const box = (pos, w, h, color, k) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), side: THREE.DoubleSide }))
    m.position.set(...pos)
    m.lookAt(0, 0, 0)
    sc.add(m)
  }
  box([-3, 7, 5], 7, 2.2, '#ffffff', 6) // overhead key
  box([4, 5, 8], 0.8, 5, '#ffffff', 4)
  box([-9, 0, 4], 0.9, 7, a, 3) // page-colour strips either side
  box([9, -1, 4], 0.9, 7, b, 3)
  box([1, -7, 6], 9, 1, '#ffffff', 0.8)
  box([0, 1, 11], 3.5, 0.5, '#ffffff', 2)
  return sc
}
