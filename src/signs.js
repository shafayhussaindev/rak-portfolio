import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

// Wooden signs that carry the home page: a board hung on a tree (About) and a signpost (Case studies).
// The words come from the page's own HTML and are burnt into the planks: uBurn 0 to 1 runs an ember along the lines.
// Sign space: x right, y up, z towards the reader, origin at the middle of the sign.

const SEAMS = [0, 0.135, 0.25, 0.371, 0.473, 0.574, 0.695, 0.797, 0.9, 1] // plank joints in the wood texture, from the top
const COOL = 1.4 // the ember reaches the last word at 1 / COOL of the burn; the rest is cooling down
const wobble = (a, b) => Math.sin(a * 12.9 + b * 4.1) * 0.5 + Math.sin(a * 31.7 - b * 9.3) * 0.5

// one weathered plank; `mark` maps its face onto the writing, (0,0) to (1,1) over area [x, y, w, h]
export function plank(w, h, y0, n, area, arrow = 0) {
  const rows = [-1, -0.965, -0.9, -0.5, 0, 0.5, 0.9, 0.965, 1], cols = 48
  const geo = new THREE.BoxGeometry(w, h, 0.045, cols, rows.length - 1, 1)
  const { position: p, normal, uv } = geo.attributes
  const mark = new Float32Array(p.count * 2).fill(-1)
  const strip = n % (SEAMS.length - 1), top = SEAMS[strip] + 0.008, tall = SEAMS[strip + 1] - SEAMS[strip] - 0.016
  for (let i = 0; i < p.count; i++) {
    const front = normal.getZ(i) > 0.5
    const row = Math.round((p.getY(i) / h + 0.5) * (rows.length - 1))
    const c = (p.getX(i) / w) * 2, edge = Math.min(1 - Math.abs(rows[row] ?? 0), (1 - Math.abs(c)) * 3)
    let x = p.getX(i) + (Math.abs(c) > 0.99 ? wobble(row, n) * 0.014 : 0)
    let y = (rows[row] * h) / 2 + (Math.abs(rows[row]) > 0.95 ? wobble(c * 3, n + rows[row]) * 0.004 : 0)
    const tip = arrow ? Math.max(0, x * arrow - (w / 2 - 0.17)) / 0.17 : 0
    y *= 1 - Math.min(1, tip) * 0.92
    const z = p.getZ(i) + (front ? -0.012 * Math.exp(-edge * 40) : 0) + 0.008 * Math.sin(x * 1.9 + n * 2.1)
    p.setXYZ(i, x, y + y0, z)
    uv.setXY(i, 0.5 + (x / Math.max(w, 2.1)) * 0.96, 1 - (top + (0.5 - y / h) * tall))
    if (front) (mark[i * 2] = (x - area[0]) / area[2]), (mark[i * 2 + 1] = (y + y0 - area[1]) / area[3])
  }
  geo.setAttribute('mark', new THREE.BufferAttribute(mark, 2))
  geo.computeVertexNormals()
  return geo
}

// Writing as data: red = letters, green = when each spot burns, blue = scorch around the letters.
// lines: [{ text, x, y, font }] in pixels, baseline middle. Returns the texture and where the ember is at a given time.
export function writing(W, H, layout) {
  const g = Object.assign(document.createElement('canvas'), { width: W, height: H }).getContext('2d')
  const map = new THREE.CanvasTexture(g.canvas)
  map.anisotropy = 8
  g.globalCompositeOperation = 'source-over'
  g.fillStyle = '#000'
  g.fillRect(0, 0, W, H)
  g.globalCompositeOperation = 'lighter'
  g.textBaseline = 'middle'
  const lines = layout(g)
  const total = lines.reduce((s, l) => s + (l.w = (g.font = l.font, g.measureText(l.text).width)), 0)
  let at = 0
  lines.forEach((l, i) => {
    l.t0 = at / total
    l.t1 = (at += l.w) / total
    const y0 = i ? (lines[i - 1].y + l.y) / 2 : 0, y1 = lines[i + 1] ? (l.y + lines[i + 1].y) / 2 : H
    const ramp = g.createLinearGradient(l.x, 0, l.x + l.w, 0)
    ramp.addColorStop(0, `rgb(0,${Math.round(l.t0 * 255)},0)`)
    ramp.addColorStop(1, `rgb(0,${Math.round(l.t1 * 255)},0)`)
    g.fillStyle = ramp
    if (lines.some((o) => o !== l && o.y === l.y)) g.fillRect(l.x - 20, 0, l.w + 40, H) // two texts side by side
    else g.fillRect(0, y0, W, y1 - y0)
    g.font = l.font
    g.fillStyle = '#f00'
    g.fillText(l.text, l.x, l.y)
    g.shadowColor = '#00f'
    g.shadowOffsetX = W * 2
    for (const blur of [H * 0.012, H * 0.04]) { // only the shadow lands on the canvas
      g.shadowBlur = blur
      g.fillText(l.text, l.x - W * 2, l.y)
    }
    g.shadowColor = 'transparent'
  })
  const ember = (t, out) => { // 0..1 on the writing, y up
    t = Math.min(1, t * COOL)
    const l = lines.find((o) => t <= o.t1) ?? lines.at(-1)
    return out.set((l.x + (l.w * (t - l.t0)) / (l.t1 - l.t0)) / W, 1 - l.y / H)
  }
  return { map, ember }
}

export function burnable(wood, map, uTime) {
  const mat = new THREE.MeshStandardMaterial({ map: wood.map, normalMap: wood.normalMap, roughness: 0.78, color: new THREE.Color(1.95, 1.98, 1.95) })
  const uBurn = { value: 0 }, uHot = { value: 0 }
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { tMark: { value: map }, tWoodH: { value: wood.hra }, uBurn, uHot, uTime })
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 mark; varying vec2 vMark;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMark = mark;')
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vMark; uniform sampler2D tMark, tWoodH; uniform float uBurn, uHot, uTime;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        float face = step(0.0, vMark.x) * step(0.0, vMark.y) * step(vMark.x, 1.0) * step(vMark.y, 1.0);
        vec3 mk = texture2D(tMark, vMark).rgb * face;
        vec3 hra = texture2D(tWoodH, vMapUv).rgb;
        float since = uBurn * ${COOL.toFixed(2)} - mk.g - 0.02;
        float done = smoothstep(0.0, 0.02, since);
        float char_ = clamp(mk.r * (1.5 + (hra.r - 0.5)), 0.0, 1.0) * done;
        diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1))), diffuseColor.rgb, 0.72) * hra.b; // weathered
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.45, 0.32, 0.22), clamp(mk.b * done, 0.0, 1.0) * 0.6);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.006, 0.004, 0.003), char_);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness * (0.75 + 0.5 * hra.g), 0.96, char_);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        vec2 px = 1.0 / vec2(textureSize(tMark, 0));
        vec2 dig = vec2(texture2D(tMark, vMark + vec2(px.x, 0.0)).r - texture2D(tMark, vMark - vec2(px.x, 0.0)).r, texture2D(tMark, vMark + vec2(0.0, px.y)).r - texture2D(tMark, vMark - vec2(0.0, px.y)).r);
        normal = normalize(normal + (tbn[0] * dig.x + tbn[1] * dig.y) * 0.9 * done * face); // letters sit in the wood`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float flick = 0.7 + 0.3 * sin(uTime * 13.0 + vMark.x * 90.0) * sin(uTime * 7.0 + vMark.y * 70.0);
        // only the spot being burnt glows; the letters behind it are black at once, and the fire lingers in the wood around them
        float tip = step(0.001, uBurn) * done * (1.0 - smoothstep(0.012, 0.03, since));
        float around = clamp(mk.b * 1.3, 0.0, 1.0) * (1.0 - smoothstep(0.05, 0.45, mk.r)) * done;
        totalEmissiveRadiance += vec3(9.0, 2.6, 0.4) * mk.r * tip * flick;
        totalEmissiveRadiance += vec3(1.5, 0.42, 0.05) * around * step(0.001, uBurn) * exp(-since * 16.0) * 0.5 * flick;
        totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.85, 0.62) * uHot * 0.45; // hover: the wood lights up, the letters stay black`)
  }
  return { mat, uBurn, uHot }
}

export const shade = (m) => { m.castShadow = m.receiveShadow = true; return m }

// three strands twisted round a line
export function rope(a, b, mat) {
  const dir = b.clone().sub(a), len = dir.length()
  const strands = [0, 1, 2].map((k) => {
    const n = Math.ceil(len * 110)
    const pts = Array.from({ length: n }, (_, i) => {
      const y = (i / (n - 1)) * len, t = y * 95 + (k * Math.PI * 2) / 3
      return new THREE.Vector3(Math.cos(t) * 0.0085, y, Math.sin(t) * 0.0085)
    })
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), pts.length * 2, 0.0095, 6)
  })
  const m = shade(new THREE.Mesh(mergeGeometries(strands), mat))
  m.position.copy(a)
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize())
  return m
}

function nails(spots, mat) {
  const m = new THREE.InstancedMesh(new THREE.SphereGeometry(0.011, 10, 6).scale(1, 1, 0.5), mat, spots.length)
  spots.forEach(([x, y, z], i) => m.setMatrixAt(i, new THREE.Matrix4().makeTranslation(x, y, z)))
  return shade(m)
}

const iron = () => new THREE.MeshStandardMaterial({ color: '#2a2521', metalness: 0.9, roughness: 0.55 })

export function lantern(parts) {
  const g = new THREE.Group()
  parts.forEach(({ geo, mat }) => {
    mat.transmission = 0 // the refraction pass would draw the whole forest again
    if (mat.transparent) (mat.opacity = 0.25), (mat.depthWrite = false)
    const m = shade(new THREE.Mesh(geo, mat))
    if (mat.transparent) m.castShadow = false
    g.add(m)
  })
  g.scale.setScalar(1.5)
  const flame = new THREE.Mesh(new THREE.SphereGeometry(0.009, 12, 10).scale(1, 2.1, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 4.2, 1.1) }))
  flame.position.y = 0.1
  g.add(flame)
  return { group: g, flame } // the light itself is shared and moves to the nearest sign (Forest.jsx)
}

function wrap(g, text, font, width) {
  g.font = font
  const out = ['']
  for (const w of text.split(/\s+/)) {
    const next = out.at(-1) ? `${out.at(-1)} ${w}` : w
    if (g.measureText(next).width > width && out.at(-1)) out.push(w)
    else out[out.length - 1] = next
  }
  return out
}

// About: planks on two battens, roped to a nail in a tree
export function board({ title, paragraphs }, { wood, tree, lamp, uTime, tall, lift }) {
  const root = new THREE.Group(), swing = new THREE.Group()
  const [w, hp, PX] = tall ? [1.36, 0.31, 1536] : [2.4, 0.33, 2560]
  // the title gets a plank, then two lines to a plank, so no line falls on a joint; as many planks as the text needs
  const pad = PX * (tall ? 0.095 : 0.085), font = `700 ${PX * (tall ? 0.064 : 0.038)}px Manrope, sans-serif`
  const scratch = document.createElement('canvas').getContext('2d')
  const rows = [[title.toUpperCase()]]
  for (const p of paragraphs) {
    const lines = wrap(scratch, p, font, PX - pad * 2)
    for (let i = 0; i < lines.length; i += 2) rows.push(lines.slice(i, i + 2))
  }
  const n = rows.length, h = n * hp, PY = Math.round((PX * h) / w)
  const ink = writing(PX, PY, () => rows.flatMap((lines, i) => lines.map((text, j) => ({
    text, x: pad, y: (PY / n) * (i + 0.5 + (lines.length > 1 ? (j - 0.5) * 0.45 : i && rows[i - 1].length > 1 ? -0.2 : 0)),
    font: i ? font : `${PX * (tall ? 0.092 : 0.078)}px Michroma, sans-serif`,
  }))))
  const { mat, uBurn } = burnable(wood, ink.map, uTime)
  const area = [-w / 2, -h / 2, w, h]
  const face = shade(new THREE.Mesh(mergeGeometries(Array.from({ length: n }, (_, i) => plank(w + wobble(i, 2) * 0.03, hp - 0.008, h / 2 - hp * (i + 0.5), i + 1, area))), mat))
  const metal = iron(), hemp = new THREE.MeshStandardMaterial({ color: '#a98c5e', roughness: 1 })
  const bx = w * 0.46
  const battens = [-bx, bx].map((x) => {
    const m = shade(new THREE.Mesh(plank(h + 0.1, 0.1, 0, 3, [9, 9, 1, 1]).rotateZ(Math.PI / 2).translate(x, 0.02, -0.045), mat))
    return m
  })
  const spots = Array.from({ length: n }, (_, i) => [-bx, bx].flatMap((x) => [-0.08, 0.08].map((dy) => [x, h / 2 - hp * (i + 0.5) + dy, 0.026]))).flat()
  const peg = new THREE.Vector3(0, h / 2 + 0.5, 0.0)
  swing.position.copy(peg)
  const hung = new THREE.Group()
  hung.position.copy(peg).negate()
  hung.add(face, ...battens, nails(spots, metal))
  for (const x of [-bx, bx]) hung.add(rope(new THREE.Vector3(x, h / 2 + 0.03, -0.045), peg.clone().add(new THREE.Vector3(Math.sign(x) * 0.012, 0, 0)), hemp))
  swing.add(hung)

  const trunk = shade(new THREE.Mesh(tree.geo, tree.mat))
  trunk.scale.set(1.55, 1.2, 1.55)
  trunk.position.set(0, -lift - 0.05, -0.66)
  const spike = shade(new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.018, 0.4, 10).rotateX(Math.PI / 2 - 0.15), metal))
  spike.position.copy(peg).add(new THREE.Vector3(0, 0.0, -0.1))

  // iron bracket and lantern, up in the corner
  const lx = w / 2 + (tall ? -0.02 : 0.16), ly = h / 2 + (tall ? 0.5 : 0.36)
  const hook = new THREE.CatmullRomCurve3([[0.3, ly + 0.16, -0.42], [lx * 0.6, ly + 0.2, -0.16], [lx, ly + 0.13, 0.06], [lx + 0.02, ly + 0.03, 0.1], [lx - 0.02, ly, 0.1]].map((v) => new THREE.Vector3(...v)))
  const arm = shade(new THREE.Mesh(new THREE.TubeGeometry(hook, 60, 0.011, 8), metal))
  const lit = lantern(lamp)
  lit.group.position.set(lx, ly - 0.44, 0.1)
  root.add(trunk, spike, swing, arm, lit.group)
  return { root, swing, lit, burn: (t) => (uBurn.value = t), ember: (t, v) => { ink.ember(t, v); return v.set((v.x - 0.5) * w, (v.y - 0.5) * h) }, span: [w + (tall ? 0.1 : 0.75), h + (tall ? 0.75 : 0.62)] }
}

// Case studies: arrow planks nailed to a post, one per link
export function signpost({ title, items }, { wood, tree, lamp, uTime, tall, lift }) {
  const root = new THREE.Group(), metal = iron()
  const step = tall ? 0.345 : 0.29, rows = [{ title, kind: '' }, ...items], h = rows.length * step
  const spots = []
  const planks = rows.map(({ title: name, kind }, i) => {
    const head = i === 0, w = (tall ? (head ? 0.98 : 1.36) : head ? 1.5 : 2.14) + wobble(i, 5) * 0.04, dir = i % 2 ? 1 : -1, ph = step - 0.045
    const PX = 1536, PY = Math.round((PX * ph) / w)
    const ink = writing(PX, PY, (g) => {
      const lead = PX * (head ? 0.06 : dir < 0 ? 0.105 : 0.045)
      const fit = (text, px, room) => { // as large as the plank allows
        g.font = `${px}px Michroma, sans-serif`
        return `${px * Math.min(1, room / g.measureText(text).width)}px Michroma, sans-serif`
      }
      const label = name.toUpperCase()
      if (head) return [{ text: label, x: lead, y: PY * 0.53, font: fit(label, PY * 0.44, PX * 0.88) }]
      const small = `700 ${PY * (tall ? 0.22 : 0.25)}px Manrope, sans-serif`
      if (tall) return [{ text: label, x: lead, y: PY * 0.36, font: fit(label, PY * 0.3, PX * 0.84) }, { text: kind, x: lead, y: PY * 0.7, font: small }]
      g.font = small
      const right = PX * (dir < 0 ? 0.965 : 0.91) - g.measureText(kind).width
      return [{ text: name.toUpperCase(), x: lead, y: PY * 0.52, font: fit(label, PY * 0.28, right - lead - PX * 0.05) }, { text: kind, x: right, y: PY * 0.52, font: small }]
    })
    const { mat, uBurn, uHot } = burnable(wood, ink.map, uTime)
    const mesh = shade(new THREE.Mesh(plank(w, ph, 0, i + 2, [-w / 2, -ph / 2, w, ph], head ? 0 : dir), mat))
    mesh.position.set(head ? 0 : dir * 0.05, h / 2 - step * (i + 0.5), 0.02 + (i % 3) * 0.006)
    mesh.rotation.set(0, wobble(i, 1) * 0.05, wobble(i, 3) * 0.016)
    for (const dy of [-0.4, 0.4]) spots.push([0, mesh.position.y + dy * ph, 0.052 + (i % 3) * 0.006])
    root.add(mesh)
    return { mesh, w, h: ph, uBurn, uHot, ember: ink.ember }
  })
  const lx = tall ? 0.6 : 0.97
  const post = shade(new THREE.Mesh(tree.geo, tree.mat)) // a young trunk
  post.scale.set(0.24, 0.28, 0.24)
  post.position.set(0, -lift - 0.1, -0.085)
  const hook = new THREE.CatmullRomCurve3([[0.02, h / 2 + 0.3, -0.06], [lx * 0.5, h / 2 + 0.36, 0], [lx + 0.01, h / 2 + 0.24, 0.05], [lx, h / 2 + 0.17, 0.06]].map((v) => new THREE.Vector3(...v)))
  const lit = lantern(lamp)
  lit.group.position.set(lx, h / 2 - 0.27, 0.06)
  root.add(post, nails(spots, metal), shade(new THREE.Mesh(new THREE.TubeGeometry(hook, 50, 0.01, 8), metal)), lit.group)
  const share = (t, i) => Math.min(1, Math.max(0, t * planks.length - i))
  return {
    root, lit, planks, links: planks.slice(1), span: [tall ? 1.5 : 2.5, h + 0.75],
    burn: (t) => planks.forEach((p, i) => (p.uBurn.value = share(t, i))),
    ember: (t, v) => {
      const i = Math.min(planks.length - 1, Math.floor(t * planks.length)), p = planks[i]
      p.ember(share(t, i), v)
      return v.set((v.x - 0.5) * p.w + p.mesh.position.x, (v.y - 0.5) * p.h + p.mesh.position.y)
    },
  }
}

// sparks thrown off where the wood is burning
export function sparks(n = 60) {
  const pos = new Float32Array(n * 3), life = new Float32Array(n), vel = Array.from({ length: n }, () => new THREE.Vector3())
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  geo.setAttribute('life', new THREE.BufferAttribute(life, 1))
  const m = new THREE.Points(geo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uPx: { value: 800 } },
    vertexShader: 'attribute float life; uniform float uPx; varying float vL; void main() { vL = life; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = life > 0.0 ? uPx * 0.012 * (0.4 + life) / -mv.z : 0.0; gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'varying float vL; void main() { float r = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vec3(6.0, 1.9, 0.3) * vL * exp(-r * r * 6.0) * step(r, 1.0), 1.0); }',
  }))
  m.frustumCulled = false
  let next = 0, owed = 0
  m.userData.step = (dt, from, rate) => { // from: where it burns, in the parent's space
    owed = Math.min(6, owed + dt * rate)
    for (; owed >= 1; owed--, next = (next + 1) % n) {
      from.toArray(pos, next * 3)
      life[next] = 0.5 + Math.random() * 0.5
      vel[next].set((Math.random() - 0.5) * 0.35, 0.1 + Math.random() * 0.45, 0.08 + Math.random() * 0.3)
    }
    for (let i = 0; i < n; i++) {
      if (life[i] <= 0) continue
      life[i] = Math.max(0, life[i] - dt * 0.9)
      vel[i].x += (Math.random() - 0.5) * dt * 3
      vel[i].y += dt * 0.25
      pos[i * 3] += vel[i].x * dt
      pos[i * 3 + 1] += vel[i].y * dt
      pos[i * 3 + 2] += vel[i].z * dt
    }
    geo.attributes.position.needsUpdate = geo.attributes.life.needsUpdate = true
  }
  return m
}
