import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

// The pond at the end of the walk, seen from above: every tool of the tech stack on its own lily pad.
// Names and icons come from the page's own list (App.jsx). Pond space: x right, z towards the bottom of the screen, water at y 0.

const TAU = Math.PI * 2, TILE = 384
const clamp = (x) => Math.min(1, Math.max(0, x))
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t) }
const dice = (s) => () => ((s = (s * 16807) % 2147483647) / 2147483647)
const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h }).getContext('2d')

// a round leaf with a notch at angle 0, wavy, its rim turned up
export function pad() {
  const rings = 10, segs = 72
  const geo = new THREE.PlaneGeometry(1, 1, segs, rings)
  const { position: p, uv } = geo.attributes
  for (let i = 0; i < p.count; i++) {
    const r = 1 - (1 - uv.getY(i)) ** 1.5, gap = 0.19 * smooth(0.56, 1, r) // finer towards the rim
    const a = gap + uv.getX(i) * (TAU - 2 * gap), side = Math.min(a, TAU - a)
    const R = r * (1 - 0.1 * r * Math.exp(-((side / 0.24) ** 2)) + 0.018 * r * Math.sin(a * 7 + 1))
    const y = 0.05 * smooth(0.84, 1, r) + 0.022 * r * r * Math.sin(a * 4 + 0.6) + 0.012 * r * Math.sin(a * 9)
    p.setXYZ(i, Math.cos(a) * R, y, Math.sin(a) * R)
    uv.setXY(i, 0.5 + Math.cos(a) * R * 0.48, 0.5 + Math.sin(a) * R * 0.48)
  }
  geo.computeVertexNormals()
  if (geo.attributes.normal.getY(segs * 4) < 0) { // face up
    geo.setIndex([...geo.index.array].reverse())
    geo.computeVertexNormals()
  }
  return geo
}

// leaf skin: colour and relief, veins forking from the stalk to the rim
export function skin() {
  const N = 1024, c = canvas(N, N), h = canvas(N, N), rnd = dice(5)
  const g = c.createRadialGradient(N / 2, N / 2, 0, N / 2, N / 2, N / 2)
  ;[[0, '#8fa14e'], [0.12, '#5f8437'], [0.55, '#467530'], [0.86, '#386428'], [0.94, '#5c5a2a'], [1, '#6b3a26']].forEach(([k, col]) => g.addColorStop(k, col))
  c.fillStyle = g
  c.fillRect(0, 0, N, N)
  h.fillStyle = '#808080'
  h.fillRect(0, 0, N, N)
  for (let i = 0; i < 2600; i++) { // blotches and pores
    const x = rnd() * N, y = rnd() * N, r = 2 + 34 * rnd() ** 4, dark = rnd() < 0.55
    c.fillStyle = dark ? `rgba(18,40,12,${0.1 * rnd()})` : `rgba(178,190,88,${0.09 * rnd()})`
    h.fillStyle = dark ? 'rgba(60,60,60,0.12)' : 'rgba(200,200,200,0.1)'
    for (const k of [c, h]) k.beginPath(), k.ellipse(x, y, r, r * (0.5 + rnd() * 0.5), rnd() * 3, 0, TAU), k.fill()
  }
  const vein = (x, y, a, len, w, forks) => {
    const x1 = x + Math.cos(a) * len, y1 = y + Math.sin(a) * len, b = a + (rnd() - 0.5) * 0.3
    const mx = x + Math.cos(b) * len * 0.5, my = y + Math.sin(b) * len * 0.5
    for (const [k, col, wide] of [[h, 'rgba(255,255,255,0.18)', 4], [h, 'rgba(255,255,255,0.85)', 1], [c, 'rgba(24,48,14,0.2)', 3.4], [c, 'rgba(172,190,102,0.62)', 1]]) {
      k.strokeStyle = col
      k.lineWidth = w * wide
      k.lineCap = 'round'
      k.beginPath(), k.moveTo(x, y), k.quadraticCurveTo(mx, my, x1, y1), k.stroke()
    }
    if (forks) for (const s of [-1, 1]) vein(x1, y1, a + s * (0.1 + rnd() * 0.12), len * (0.72 + rnd() * 0.2), w * 0.66, forks - 1)
  }
  for (let i = 0; i < 17; i++) vein(N / 2, N / 2, ((i + 0.5) / 17) * TAU + (rnd() - 0.5) * 0.1, N * 0.15, 4.4, 3)
  const [map, bumpMap] = [c, h].map((k) => Object.assign(new THREE.CanvasTexture(k.canvas), { anisotropy: 8 }))
  map.colorSpace = THREE.SRGBColorSpace
  return { map, bumpMap }
}

// all logos with their names, one tile each; pictures appear as they arrive
function labels(tools, cols, rows, tall) {
  const g = canvas(cols * TILE, rows * TILE)
  const map = Object.assign(new THREE.CanvasTexture(g.canvas), { anisotropy: 8, colorSpace: THREE.SRGBColorSpace })
  const icon = TILE * (tall ? 0.36 : 0.4), text = tall ? 54 : 38
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  tools.forEach(({ name, src }, i) => {
    const x = (i % cols + 0.5) * TILE, y = (Math.floor(i / cols) + 0.5) * TILE
    const img = new Image()
    img.onload = () => {
      Object.assign(g, { shadowColor: 'rgba(4,18,8,0.85)', shadowBlur: 16, shadowOffsetY: 5, fillStyle: '#fff' })
      const k = icon / Math.max(img.width, img.height), w = img.width * k, h = img.height * k
      g.drawImage(img, x - w / 2, y - TILE * 0.09 - h / 2, w, h)
      g.font = `700 ${text}px Manrope`
      g.font = `700 ${text * Math.min(1, (TILE * 0.8) / g.measureText(name).width)}px Manrope`
      g.shadowBlur = 10
      g.shadowOffsetY = 2
      for (let n = 0; n < 2; n++) g.fillText(name, x, y + TILE * 0.245) // twice: a firmer shadow
      map.needsUpdate = true
    }
    img.src = src
  })
  return map
}

// a water lily: three rings of cupped petals round a golden heart
export function lily() {
  const petal = (len, lift, turn) => {
    const geo = new THREE.PlaneGeometry(2, 1, 4, 7)
    const { position: p } = geo.attributes, col = new Float32Array(p.count * 3), c = new THREE.Color()
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i), v = p.getY(i) + 0.5, w = 0.21 * Math.sin(Math.PI * Math.min(1, 0.08 + v * 0.92) ** 0.85)
      p.setXYZ(i, u * w * len, (0.1 * u * u + 0.22 * v * v) * len, (0.08 + v) * len)
      c.set('#e88fae').lerp(new THREE.Color('#fff4f2'), smooth(0, 0.75, v)).toArray(col, i * 3)
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3))
    return geo.rotateX(-lift).rotateY(turn)
  }
  const ring = (n, len, lift, off) => Array.from({ length: n }, (_, i) => petal(len, lift, ((i + off) / n) * TAU))
  const heart = new THREE.SphereGeometry(0.17, 14, 8).scale(1, 0.7, 1).translate(0, 0.14, 0)
  heart.setAttribute('color', new THREE.BufferAttribute(Float32Array.from({ length: heart.attributes.position.count * 3 }, (_, i) => [0.95, 0.5, 0.04][i % 3]), 3))
  const geo = mergeGeometries([...ring(9, 1, 0.12, 0), ...ring(8, 0.84, 0.55, 0.5), ...ring(7, 0.62, 0.95, 0.2), heart])
  geo.computeVertexNormals()
  return geo
}

// where the pads lie: loose rows, shifted like bricks
function rows(tools, tall) {
  const cols = tall ? 4 : 8, rnd = dice(23), n = Math.ceil(tools.length / cols)
  const [dx, dz, size] = tall ? [0.9, 0.98, 0.44] : [1.1, 1.2, 0.5]
  return tools.map((_, i) => {
    const row = Math.floor(i / cols)
    return { x: ((i % cols) - (cols - 1) / 2 + (row % 2 ? 0.13 : -0.13)) * dx + (rnd() - 0.5) * 0.08, z: (row - (n - 1) / 2) * dz + (rnd() - 0.5) * 0.16, r: size * (0.92 + rnd() * 0.12), yaw: 0.5 + rnd() * 2.1 }
  })
}

// bank(x, z): metres to the water's edge in pond space, negative over water
export function pond(tools, { tall, bank }) {
  const root = new THREE.Group(), rnd = dice(77)
  const cols = 6, grid = [cols, Math.ceil(tools.length / cols)]
  const pads = rows(tools, tall).map((p, i) => ({ ...p, tile: i, late: Math.hypot(p.x, p.z) }))
  const far = Math.max(...pads.map((p) => p.late))
  const wild = []
  for (let i = 0; i < 1500 && wild.length < 54; i++) { // plain leaves crowd the edges
    const p = { x: (rnd() - 0.5) * 12, z: (rnd() - 0.5) * 9, r: 0.11 + 0.25 * rnd() ** 1.6, yaw: rnd() * TAU, tile: -1 }
    const edge = bank(p.x, p.z)
    if (edge < -0.12 - p.r * 0.7 && edge > -1.7 && ![...pads, ...wild].some((q) => Math.hypot(q.x - p.x, q.z - p.z) < (q.r + p.r) * 0.96)) wild.push(p)
  }
  const all = [...pads, ...wild]

  const leaf = skin()
  const mat = new THREE.MeshPhysicalMaterial({ ...leaf, bumpScale: 2.2, roughness: 0.5, clearcoat: 0.35, clearcoatRoughness: 0.3, side: THREE.DoubleSide })
  const atlas = labels(tools, ...grid, tall)
  mat.onBeforeCompile = (s) => {
    s.uniforms.tLabels = { value: atlas }
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 tile; varying vec2 vTile; varying vec2 vSpot;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTile = tile; vSpot = (mat3(instanceMatrix) * position).xz / length(instanceMatrix[0].xyz);') // upright, however the leaf is turned
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vTile; varying vec2 vSpot; uniform sampler2D tLabels;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        vec4 label = vec4(0.0);
        if (vTile.x >= 0.0) {
          float n = floor(vTile.x + 0.5);
          vec2 g = vec2(${grid.map((x) => x.toFixed(1))}), q = (vec2(mod(n, g.x), floor(n / g.x + 0.01)) + clamp(vSpot * 0.5 + 0.5, 0.01, 0.99)) / g;
          label = texture2D(tLabels, vec2(q.x, 1.0 - q.y)) * vec4(1.0, 1.0, 1.0, vTile.y);
          diffuseColor.rgb = mix(diffuseColor.rgb, label.rgb, label.a);
        }`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += label.rgb * label.a * 0.55;') // logos stay readable in the shade
  }
  const geo = pad(), tile = new THREE.InstancedBufferAttribute(Float32Array.from(all.flatMap((p) => [p.tile, 0])), 2)
  geo.setAttribute('tile', tile)
  const leaves = new THREE.InstancedMesh(geo, mat, all.length)
  const tint = new THREE.Color()
  all.forEach((p, i) => leaves.setColorAt(i, p.tile < 0 && rnd() < 0.25 ? tint.setRGB(1.5, 0.85, 0.5) : tint.setRGB(0.85 + rnd() * 0.4, 0.9 + rnd() * 0.25, 0.75 + rnd() * 0.4)))

  const spots = wild.filter((p) => p.r < 0.26).slice(0, 9)
  const lilies = new THREE.InstancedMesh(lily(), new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.55, emissive: '#ffb9c4', emissiveIntensity: 0.06 }), spots.length)
  for (const m of [leaves, lilies]) {
    m.castShadow = m.receiveShadow = true
    m.frustumCulled = false
    root.add(m)
  }

  leaves.layers.set(1) // left out of the reflection

  const o = new THREE.Object3D()
  return {
    root, over: true, span: tall ? [3.75, 6.1] : [9.2, 3.7], foot: tall ? 24 : 92, // foot: pixels kept free at the bottom of the screen
    // open: 0 to 1, the leaves surface from the middle outwards. touch: x, z, strength (world), where the cursor stirs the water
    step(t, open, touch) {
      const tx = touch.x - root.position.x, tz = touch.y - root.position.z
      all.forEach((p, i) => {
        const q = p.tile < 0 ? 1 : clamp(open * 1.7 - (p.late / far) * 0.7), b = q - 1
        const dx = p.x - tx, dz = p.z - tz, d = Math.hypot(dx, dz) + 0.01, push = touch.z * Math.exp(-d * d * 2.2)
        o.position.set(p.x + (dx / d) * push * 0.1 + 0.02 * Math.sin(t * 0.4 + i), 0.04 + 0.006 * Math.sin(t * 1.1 + i * 1.7) - 0.12 * (1 - Math.min(1, q * 2.5)), p.z + (dz / d) * push * 0.1 + 0.02 * Math.cos(t * 0.33 + i * 2))
        o.rotation.set((dz / d) * push * -0.16 + 0.018 * Math.sin(t * 0.9 + i), p.yaw - b * 1.6, (dx / d) * push * 0.16 + 0.018 * Math.cos(t * 0.8 + i * 1.3), 'XZY')
        o.scale.setScalar(p.r * Math.max(0.001, 1 + 2.2 * b ** 3 + 1.2 * b * b)) // overshoots a little
        o.updateMatrix()
        leaves.setMatrixAt(i, o.matrix)
        tile.setY(i, smooth(0.45, 0.95, q))
      })
      spots.forEach((p, i) => {
        o.position.set(p.x + p.r * 0.9, 0.05 + 0.006 * Math.sin(t * 1.1 + i), p.z - p.r * 0.5)
        o.rotation.set(0.05 * Math.sin(t * 0.7 + i), i * 1.9, 0.05 * Math.cos(t * 0.6 + i))
        o.scale.setScalar(0.17 + 0.09 * ((i * 0.618) % 1))
        o.updateMatrix()
        lilies.setMatrixAt(i, o.matrix)
      })
      leaves.instanceMatrix.needsUpdate = lilies.instanceMatrix.needsUpdate = tile.needsUpdate = true
    },
  }
}
