import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { picture } from './books.js'
import { cat } from './cat.js'
import { average, LIGHT } from './cinema.js'
import { burnable, lantern, plank, shade, writing } from './signs.js'
import { bough, sawn, shingles } from './treehouse.js'

// The Work page: a cottage in the woods at dusk. Scrolling flies in at the door, past the cat on her couch, and comes to rest behind her,
// in front of the television. The work is what is on: one picture, and under it a row of thumbnails to choose from.
// Its own small map, like the tree house (visit() in forestModel.js). Metres, y up; the house stands round 0, 0 and its door looks to +z.

const TAU = Math.PI * 2, F = 0.45, BACK = -2.5, FRONT = 3, HW = 2.6, EAVE = F + 2.2, RISE = 1.55 // floor, walls, half the width, roof
const GLASS = -1.95, CAT = -0.2, SEAT = F + 0.5, SIZE = 1.3 // where the screen and the cat are (z), height of the seat, size of the cat
const DOOR = { x: 1.2, w: 0.55, h: 1.62 }
const WIDE = 16 / 9, PAD = 0.045, GAP = 0.03
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x))
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t) }
const V = (x, y, z) => new THREE.Vector3(x, y, z)

export const lot = (glade) => (x, z) => glade(x, z) * smooth(4.2, 9, Math.hypot(x, z - 0.3)) // level round the house

// the glass: the picture at the top, the thumbnails in rows under it. Boxes are [x, y, w, h] from the lower left corner, in metres
export function layout(n, tall) {
  const pw = tall ? 2 : 2.5, cols = tall ? 3 : n, rows = Math.ceil(n / cols), w = (pw - GAP * (cols - 1)) / cols, h = w / WIDE
  const W = pw + PAD * 2, H = PAD * 2 + pw / WIDE + 0.02 + rows * (h + GAP)
  const thumbs = Array.from({ length: n }, (_, i) => [PAD + (i % cols) * (w + GAP), PAD + (rows - 1 - Math.floor(i / cols)) * (h + GAP), w, h])
  return { W, H, boxes: [[PAD, H - PAD - pw / WIDE, pw, pw / WIDE], ...thumbs] }
}

function screen(shows, { W, H, boxes }, tall, uTime, redraw) {
  const g = Object.assign(document.createElement('canvas'), { width: tall ? 1024 : 1600, height: Math.round(((tall ? 1024 : 1600) * H) / W) }).getContext('2d'), px = g.canvas.width / W
  const row = new THREE.CanvasTexture(g.canvas)
  row.anisotropy = 8
  shows.forEach(({ poster }, i) => picture(poster).then((im) => {
    if (!im) return
    const [x, y, w, h] = boxes[i + 1].map((v) => v * px), k = Math.max(w / im.naturalWidth, h / im.naturalHeight), sw = w / k, sh = h / k
    g.save()
    g.beginPath()
    g.roundRect(x, g.canvas.height - y - h, w, h, 0.016 * px)
    g.clip()
    g.drawImage(im, (im.naturalWidth - sw) / 2, (im.naturalHeight - sh) * 0.3, sw, sh, x, g.canvas.height - y - h, w, h)
    g.restore()
    row.needsUpdate = true
    redraw()
  }))
  const black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1)
  black.needsUpdate = true
  const box = (i) => ({ value: new THREE.Vector4(...(boxes[i] ?? [-9, -9, 0, 0])) })
  const u = { uTime, tA: { value: black }, tB: { value: black }, uAsp: { value: new THREE.Vector2(WIDE, WIDE) }, uMix: { value: 0 }, uSnow: { value: 1 }, uOn: { value: 0 }, tRow: { value: row }, uPic: box(0), uNow: box(1), uHot: box(99), uHeat: { value: 0 }, uSize: { value: new THREE.Vector2(W, H) } }
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.ShaderMaterial({
    uniforms: u,
    vertexShader: 'varying vec2 vP; uniform vec2 uSize; void main() { vP = uv * uSize; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */ `
      uniform sampler2D tA, tB, tRow; uniform vec4 uPic, uNow, uHot; uniform vec2 uAsp, uSize; uniform float uTime, uMix, uSnow, uOn, uHeat; varying vec2 vP; ${LIGHT}
      float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      float frame(vec4 b, float r) { vec2 d = abs(vP - b.xy - b.zw * 0.5) - b.zw * 0.5 + r; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - r; } // distance to a rounded box
      vec3 show(sampler2D t, float asp, vec2 q) { // all of the picture, on a soft copy of itself where it does not fill the screen
        const float box = ${WIDE.toFixed(4)};
        vec2 c = q - 0.5, fit = (asp > box ? vec2(c.x, c.y * asp / box) : vec2(c.x * box / asp, c.y)) + 0.5;
        vec2 e = max(-fit, fit - 1.0);
        if (max(e.x, e.y) < 0.0) return frame_(t, fit);
        vec2 fill = (asp > box ? vec2(c.x * box / asp, c.y) : vec2(c.x, c.y * asp / box)) * 0.86 + 0.5;
        vec3 s = vec3(0.0);
        for (float i = 0.0; i < 20.0; i++) s += pow(textureLod(t, fill + vec2(cos(i * 2.4), sin(i * 2.4)) * sqrt(i / 20.0) * 0.09, 4.0).rgb, vec3(2.2));
        return s / 20.0 * 0.3 * (1.0 - 0.6 * exp(-max(e.x, e.y) * 14.0));
      }
      void main() {
        vec3 c = vec3(0.012, 0.014, 0.013);
        float aa = fwidth(vP.x) * 1.2, pic = smoothstep(aa, 0.0, frame(uPic, 0.03));
        if (pic > 0.0) {
          vec2 q = (vP - uPic.xy) / uPic.zw;
          vec2 roll = vec2(q.x + uSnow * 0.03 * sin(q.y * 40.0 + uTime * 50.0), q.y);
          vec3 film_ = show(tA, uAsp.x, roll);
          if (uMix > 0.0) film_ = mix(film_, show(tB, uAsp.y, roll), uMix);
          film_ = mix(film_, vec3(pow(hash(floor(q * vec2(320.0, 180.0)) + floor(uTime * 30.0)), 2.0) * 0.45), uSnow); // between two channels
          film_ *= mix(1.0, 0.07, smoothstep(0.42, 0.06, q.y)); // the title is written here
          c = mix(c, film_, pic);
        }
        vec4 small = texture2D(tRow, vP / uSize);
        float now = frame(uNow, 0.016), hot = frame(uHot, 0.016), chosen = step(now, 0.0);
        c = mix(c, pow(small.rgb, vec3(2.2)) * mix(0.5, 1.0, max(chosen, step(hot, 0.0) * uHeat)), small.a);
        c = mix(c, vec3(0.9, 0.62, 0.25), smoothstep(0.0095 + aa, 0.0095, abs(now - 0.004)));
        c = mix(c, vec3(0.9), smoothstep(0.006 + aa, 0.006, abs(hot - 0.004)) * uHeat * (1.0 - chosen));
        vec2 v = vP / uSize - 0.5;
        gl_FragColor = vec4(unfilm(c) * uOn + vec3(0.02, 0.024, 0.026) * (0.35 + 0.65 * smoothstep(0.5, -0.4, v.x + v.y)) * (1.0 - uOn * 0.7), 1.0);
      }`,
  }))

  // what is on. A film plays; the pictures of a series follow each other
  const tapes = {}, still_ = (src) => picture(src).then((im) => im?.decode().then(() => {
    const t = new THREE.Texture(im)
    t.minFilter = THREE.LinearMipmapLinearFilter
    t.needsUpdate = true
    return t
  }))
  let on = -1, turn = 0, page = 0, rest = 0, next = null
  const put = (slot, t) => { (slot ? u.tB : u.tA).value = t; u.uAsp.value.setComponent(slot, (t.image.videoWidth || t.image.naturalWidth) / (t.image.videoHeight || t.image.naturalHeight)) }
  const drop = (t) => t !== black && !t.isVideoTexture && t.dispose()
  const pause = () => Object.values(tapes).forEach(({ video }) => video.pause())
  return {
    mesh, u, pause,
    page: () => page, // which picture of the series
    tune(i) {
      if (i === on) return
      on = i
      const mine = ++turn, { pics, poster } = shows[i]
      pause()
      page = rest = u.uMix.value = 0
      if (next) (drop(next), (next = null))
      u.uSnow.value = 1
      u.uNow.value.fromArray(boxes[i + 1])
      still_(pics?.[0] ?? poster).then((t) => {
        if (!t || mine !== turn || u.tA.value.isVideoTexture && tapes[i]?.film === u.tA.value) return t?.dispose()
        drop(u.tA.value)
        put(0, t)
        redraw()
      })
    },
    // move: false keeps the still picture (slow devices, dialogs)
    run(dt, move, hot) {
      const { pics, screen: small, src } = shows[on] ?? {}
      u.uSnow.value = move ? Math.max(0, u.uSnow.value - dt / 0.45) : 0
      if (hot >= 0) u.uHot.value.fromArray(boxes[hot + 1])
      u.uHeat.value += ((hot >= 0 ? 1 : 0) - u.uHeat.value) * (dt ? 1 - Math.exp(-dt * 14) : 1)
      if (!move) return pause()
      if (src) {
        const tape = (tapes[on] ??= (() => {
          const video = Object.assign(document.createElement('video'), { src: small ?? src, muted: true, loop: true, playsInline: true, preload: 'auto' })
          return { video, film: new THREE.VideoTexture(video) }
        })())
        if (tape.video.paused && !tape.refused) tape.video.play().catch((e) => (tape.refused = e.name === 'NotAllowedError')) // then the poster stays
        if (tape.video.readyState > 2 && tape.video.currentTime > 0 && u.tA.value !== tape.film) (drop(u.tA.value), put(0, tape.film))
        return
      }
      if (!pics || pics.length < 2) return
      rest += dt
      if (rest > 3.6 && !next) {
        const mine = turn
        next = black // on its way
        still_(pics[(page + 1) % pics.length]).then((t) => {
          if (!t || mine !== turn) return t?.dispose()
          put(1, (next = t))
        })
      }
      if (next && next !== black) {
        u.uMix.value = Math.min(1, u.uMix.value + dt / 0.7)
        if (u.uMix.value < 1) return
        drop(u.tA.value)
        put(0, next)
        next = null
        page = (page + 1) % pics.length
        u.uMix.value = rest = 0
      }
    },
  }
}

// kit: textures, trunks and plants of the forest; put/plant: how it plants them on this map
export function den(shows, { tall, lite, redraw, land, floorMat, wood: trunks, rocks, plants, put, plant, rand, few, sets, lamp, uTime }) {
  const root = new THREE.Group(), between = (a, b) => a + (b - a) * rand(), choose = (l) => l[(rand() * l.length) | 0]
  const add = (geo, mat, x = 0, y = 0, z = 0) => { const m = shade(new THREE.Mesh(geo, mat)); m.position.set(x, y, z); root.add(m); return m }
  const { boxes, W, H } = layout(shows.length, tall), tvX = tall ? 0 : -0.3, tvY = F + (tall ? 0.5 : 0.62) + H / 2, catX = tall ? 0.24 : 0.86

  // --- the walls: sawn boards, a door and three windows
  const paint = (color, roughness = 0.75) => new THREE.MeshStandardMaterial({ map: sets.wood.map, normalMap: sets.wood.normalMap, color, roughness })
  const boards = paint(new THREE.Color(1.15, 1.06, 0.92)), oak = paint(new THREE.Color(0.86, 0.6, 0.4), 0.5), dark = paint(new THREE.Color(0.42, 0.27, 0.17))
  const hole = (x, y, w, h) => new THREE.Path().moveTo(x, y).lineTo(x + w, y).lineTo(x + w, y + h).lineTo(x, y + h).lineTo(x, y)
  const end = () => new THREE.Shape().moveTo(-HW, 0).lineTo(HW, 0).lineTo(HW, EAVE).lineTo(0, EAVE + RISE).lineTo(-HW, EAVE)
  const front = end(), back = end(), side = [0, 1].map(() => new THREE.Shape().moveTo(-FRONT, 0).lineTo(-BACK, 0).lineTo(-BACK, EAVE).lineTo(-FRONT, EAVE))
  const { x: dx, w: dw, h: dh } = DOOR, timber = [], log = (a, b, r = 0.05) => timber.push(bough([a, a.clone().lerp(b, 0.5).add({ x: 0.008, y: 0, z: 0.008 }), b], r, r * 0.95, a.x + b.z))
  front.holes.push(new THREE.Path().moveTo(dx - dw, F).lineTo(dx + dw, F).lineTo(dx + dw, F + dh).absarc(dx, F + dh, dw, 0, Math.PI, false).lineTo(dx - dw, F))
  const pane = (w, h, at) => { // frame and bars of a window; at(x, y) puts a spot of it in the wall
    for (const y of [0, h]) log(at(-0.05, y), at(w + 0.05, y), 0.045)
    for (const x of [0, w]) log(at(x, 0), at(x, h), 0.04)
    log(at(w / 2, 0), at(w / 2, h), 0.02)
    log(at(0, h / 2), at(w, h / 2), 0.02)
  }
  const cut = (shape, [x, y, w, h], at) => { shape.holes.push(hole(x, y, w, h)); pane(w, h, (a, b) => at(x + a, y + b)) }
  cut(front, [-1.75, F + 0.75, 1.35, 0.95], (x, y) => V(x, y, FRONT + 0.06))
  if (!tall) cut(back, [1.35, F + 0.95, 0.75, 0.85], (x, y) => V(x, y, BACK + 0.06))
  side.forEach((s, i) => cut(s, [-0.9, F + 0.8, 1.2, 0.95], (x, y) => V(i ? HW - 0.05 : -HW + 0.05, y, -x)))
  root.add(sawn(front, FRONT, 0.1, boards), sawn(back, BACK, 0.1, boards))
  side.forEach((s, i) => { const m = sawn(s, 0, 0.1, boards); m.rotation.y = Math.PI / 2; m.position.x = i ? HW : -HW; root.add(m) })
  log(V(dx - dw - 0.03, F, FRONT + 0.06), V(dx - dw - 0.03, F + dh, FRONT + 0.06))
  log(V(dx + dw + 0.03, F, FRONT + 0.06), V(dx + dw + 0.03, F + dh, FRONT + 0.06))
  timber.push(bough(Array.from({ length: 13 }, (_, i) => V(dx + Math.cos((i / 12) * Math.PI) * (dw + 0.03), F + dh + Math.sin((i / 12) * Math.PI) * (dw + 0.03), FRONT + 0.06)), 0.05, 0.05))
  for (const x of [-HW, HW]) for (const z of [BACK, FRONT]) log(V(x, -0.2, z), V(x, EAVE + 0.05, z), 0.11)
  for (const z of [BACK + 0.9, 0.4, FRONT - 0.7]) { // beams and rafters
    log(V(-HW * 0.32, EAVE + 1.05, z), V(HW * 0.32, EAVE + 1.05, z), 0.05) // high enough to clear the television
    for (const s of [-1, 1]) log(V(s * HW, EAVE, z), V(0, EAVE + RISE - 0.06, z), 0.05)
  }
  root.add(shade(new THREE.Mesh(mergeGeometries(timber), trunks[0].mat)))
  root.add(...shingles({ xc: 0, hw: HW, rise: RISE, eave: EAVE, zs: [BACK - 0.3, FRONT + 0.6] }, { between, rand, wood: sets.wood }))
  const planks = [], none = [9, 9, 1, 1]
  for (let z = BACK + 0.1, i = 0; z < FRONT; z += 0.2, i++) planks.push(plank(HW * 2, 0.194, 0, i, none).rotateX(-Math.PI / 2).translate(0, F - 0.022, z))
  for (const [z, y] of [[FRONT + 0.2, F - 0.05], [FRONT + 0.45, F - 0.05], [FRONT + 0.75, F - 0.24], [FRONT + 0.98, F - 0.24]]) planks.push(plank(1.7, 0.235, 0, (z * 9) | 0, none).rotateX(-Math.PI / 2).translate(dx, y, z)) // steps
  add(mergeGeometries(planks), oak)
  const leaf = sawn(new THREE.Shape().moveTo(0, 0.01).lineTo(dw * 2, 0.01).lineTo(dw * 2, dh).absarc(dw, dh, dw, 0, Math.PI, false).lineTo(0, 0.01), 0, 0.05, oak)
  leaf.position.set(dx + dw, F, FRONT - 0.03)
  leaf.rotation.y = 1.75 // wide open, against the wall
  root.add(leaf)

  const sw = 1.5, sh = 0.36, ink = writing(1024, Math.round((1024 * sh) / sw), (g) => {
    const h = (1024 * sh) / sw
    g.font = `${h * 0.5}px Michroma, sans-serif`
    return [{ text: 'WORK', font: g.font, x: (1024 - g.measureText('WORK').width) / 2, y: h * 0.53 }]
  })
  const { mat: signMat, uBurn, uHot } = burnable(sets.wood, ink.map, uTime)
  uBurn.value = 1
  uHot.value = 0.35
  add(plank(sw, sh, 0, 4, [-sw / 2, -sh / 2, sw, sh]), signMat, 0, EAVE + 0.42, FRONT + 0.1).rotation.z = 0.015
  const porch = lantern(lamp)
  porch.group.position.set(dx - dw - 0.3, F + 1.55, FRONT + 0.22)
  root.add(porch.group)

  // strings of lights, on the gable and over the television
  const bulbs = [], cables = [], M = new THREE.Matrix4()
  const string = (a, b, dip) => {
    const c = new THREE.CatmullRomCurve3(Array.from({ length: 9 }, (_, i) => a.clone().lerp(b, i / 8).add({ x: 0, y: -dip * Math.sin((i / 8) * Math.PI), z: 0 }))), n = Math.round(c.getLength() / 0.24)
    cables.push(new THREE.TubeGeometry(c, 40, 0.005, 5))
    for (let i = 0; i <= n; i++) bulbs.push(c.getPointAt(i / n).add({ x: 0, y: -0.025, z: 0 }))
  }
  for (const s of [-1, 1]) string(V(s * (HW + 0.25), EAVE - 0.1, FRONT + 0.55), V(0, EAVE + RISE - 0.06, FRONT + 0.55), 0.1)
  for (const s of [-1, 1]) string(V(s * (HW - 0.06), EAVE + 0.02, BACK + 0.12), V(0, EAVE + 0.32, BACK + 0.12), 0.24)
  const dots = new THREE.InstancedMesh(new THREE.SphereGeometry(0.018, 10, 8).scale(1, 1.25, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color(5.5, 2, 0.42) }), bulbs.length)
  bulbs.forEach((p, i) => dots.setMatrixAt(i, M.makeTranslation(p.x, p.y, p.z)))
  root.add(dots, new THREE.Mesh(mergeGeometries(cables), new THREE.MeshStandardMaterial({ color: '#17120c', roughness: 0.8 })))

  // --- the television: an old set, on a low sideboard
  const tv = screen(shows, { W, H, boxes }, tall, uTime, redraw), RIM = 0.1, CHIN = 0.2, tw = W + RIM * 2, th = H + RIM + CHIN
  tv.mesh.position.set(tvX, tvY, GLASS)
  tv.mesh.updateMatrixWorld()
  root.add(tv.mesh)
  const round = (P, x, y, w, h, r) => new P().moveTo(x + r, y).lineTo(x + w - r, y).quadraticCurveTo(x + w, y, x + w, y + r).lineTo(x + w, y + h - r).quadraticCurveTo(x + w, y + h, x + w - r, y + h).lineTo(x + r, y + h).quadraticCurveTo(x, y + h, x, y + h - r).lineTo(x, y + r).quadraticCurveTo(x, y, x + r, y)
  const face = round(THREE.Shape, -tw / 2, -H / 2 - CHIN, tw, th, 0.12), brass = new THREE.MeshStandardMaterial({ color: '#b98a45', metalness: 0.85, roughness: 0.35 })
  face.holes.push(round(THREE.Path, -W / 2, -H / 2, W, H, 0.05))
  const cabinet = sawn(face, 0.02, 0.08, oak)
  cabinet.position.copy(tv.mesh.position)
  root.add(cabinet)
  add(new RoundedBoxGeometry(tw - 0.04, th - 0.04, 0.34, 3, 0.08), dark, tvX, tvY + (RIM - CHIN) / 2, GLASS - 0.2)
  const low = tvY - H / 2 - CHIN
  for (const x of [0.12, 0.3]) add(new THREE.CylinderGeometry(0.045, 0.05, 0.05, 24).rotateX(Math.PI / 2), brass, tvX + W / 2 - x, low + CHIN / 2 - 0.01, GLASS + 0.08)
  const slits = Array.from({ length: 5 }, (_, i) => new THREE.BoxGeometry(W * 0.45, 0.008, 0.01).translate(tvX - W * 0.27, low + 0.05 + i * 0.022, GLASS + 0.06))
  add(mergeGeometries(slits), new THREE.MeshStandardMaterial({ color: '#0d0806', roughness: 1 }))
  for (const s of [-1, 1]) add(new THREE.CylinderGeometry(0.005, 0.008, 0.7, 8).translate(0, 0.35, 0), brass, tvX + s * 0.04, low + th - 0.01, GLASS - 0.2).rotation.z = -s * 0.5 // aerial
  const bench = low - F
  add(new RoundedBoxGeometry(tw + 0.5, bench - 0.14, 0.55, 3, 0.03), oak, tvX, F + 0.14 + (bench - 0.14) / 2, GLASS - 0.22)
  for (const x of [-tw / 2, tw / 2]) for (const z of [-0.4, -0.04]) add(new THREE.CylinderGeometry(0.028, 0.018, 0.16, 12), dark, tvX + x, F + 0.08, GLASS + z)

  // --- the couch, its back to the door
  const tl = new THREE.TextureLoader(), linen = (file) => { const t = tl.load(`/forest/${file}`, redraw); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.setScalar(2.2); return t }
  const weave = linen('rough_linen_diff.webp'), knots = linen('rough_linen_nor.webp')
  weave.colorSpace = THREE.SRGBColorSpace
  const cloth = (color) => new THREE.MeshStandardMaterial({ map: weave, normalMap: knots, color, roughness: 0.95 }), teal = cloth(new THREE.Color(0.1, 0.3, 0.3)), rust = cloth(new THREE.Color(1.1, 0.3, 0.1))
  const cx = tall ? catX - 0.1 : catX - 0.52, cw = tall ? 1.5 : 2, soft = (w, h, d, x, y, z, mat = teal, r = 0.07) => add(new RoundedBoxGeometry(w, h, d, 4, Math.min(r, h * 0.45)), mat, cx + x, F + y, z)
  soft(cw, 0.24, 0.9, 0, 0.24, 0)
  soft(cw, 0.62, 0.22, 0, 0.55, 0.42, teal, 0.1).rotation.x = 0.1
  for (const s of [-1, 1]) {
    soft(cw / 2 - 0.14, 0.17, 0.78, (s * (cw / 2 - 0.13)) / 2, 0.415, -0.06, teal, 0.06)
    soft(cw / 2 - 0.15, 0.34, 0.16, (s * (cw / 2 - 0.13)) / 2, 0.64, 0.26, teal, 0.08).rotation.x = 0.14
    soft(0.2, 0.5, 0.94, s * (cw / 2 + 0.02), 0.41, 0, teal, 0.09)
    for (const z of [-0.36, 0.38]) add(new THREE.CylinderGeometry(0.03, 0.02, 0.14, 12), dark, cx + s * (cw / 2 - 0.05), F + 0.07, z)
  }
  if (!tall) soft(0.36, 0.36, 0.13, -cw / 2 + 0.36, 0.67, 0.12, rust, 0.065).rotation.set(0.32, 0.25, 0.12)

  // --- a braided rug, a lamp, plants
  const rug = Object.assign(document.createElement('canvas'), { width: 512, height: 512 }).getContext('2d')
  for (let r = 256, i = 0; r > 0; r -= 13, i++) {
    rug.fillStyle = ['#7c3b22', '#c9a878', '#c9a878', '#2f5450', '#b98a5a', '#7c3b22', '#d8c3a0'][i % 7]
    rug.beginPath()
    rug.arc(256, 256, r, 0, TAU)
    rug.fill()
    rug.strokeStyle = 'rgba(30, 15, 8, 0.35)'
    for (let a = 0; a < r / 2; a++) { const q = (a / (r / 2)) * TAU, c = Math.cos(q), s = Math.sin(q); rug.beginPath(); rug.moveTo(256 + c * (r - 1), 256 + s * (r - 1)); rug.lineTo(256 + c * (r - 12) - s * 5, 256 + s * (r - 12) + c * 5); rug.stroke() }
  }
  const weft = new THREE.CanvasTexture(rug.canvas)
  weft.colorSpace = THREE.SRGBColorSpace
  weft.anisotropy = 8
  add(new THREE.CircleGeometry(1.35, 64).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: weft, roughness: 1 }), 0.2, F + 0.008, -0.6)
  const glow = V(tall ? 1.75 : 2.05, F + 1.62, tall ? -1.2 : -1.75)
  add(new THREE.CylinderGeometry(0.012, 0.012, 1.5, 10), brass, glow.x, F + 0.76, glow.z)
  add(new THREE.CylinderGeometry(0.15, 0.17, 0.035, 32), brass, glow.x, F + 0.018, glow.z)
  add(new THREE.CylinderGeometry(0.15, 0.27, 0.32, 40, 1, true), new THREE.MeshStandardMaterial({ map: weave, emissiveMap: weave, color: '#d9b98a', emissive: '#ff9a45', emissiveIntensity: 5, side: THREE.DoubleSide, roughness: 1 }), glow.x, glow.y, glow.z).castShadow = false
  const [ferns, shrubs, weeds, grass] = plants, clay = new THREE.MeshStandardMaterial({ color: '#8d4a2c', roughness: 0.85 })
  for (const [x, z, s, kind] of [[-2.1, tall ? -0.9 : -1.75, 1.15, ferns], [2.15, 1.5, 1.5, shrubs]]) {
    add(new THREE.CylinderGeometry(0.19, 0.13, 0.3, 28), clay, x, F + 0.15, z)
    for (let i = 0; i < 3; i++) put(kind[i % kind.length], x, z, { y: F + 0.27, scale: s, little: true })
  }

  const pet = cat({ lite, uTime }), { root: body } = pet
  body.scale.setScalar(SIZE)
  body.position.set(catX, SEAT - 0.012, CAT)
  body.rotation.y = Math.PI + clamp(Math.atan2(catX - tvX, CAT - GLASS), 0, 0.3)
  root.add(body)

  // --- the clearing
  const R = 22, n = 170, geo = new THREE.PlaneGeometry(2, 2, n, n).rotateX(-Math.PI / 2), { position: p, normal, uv } = geo.attributes, litter = new Float32Array(p.count), e = 0.05, v = V(0, 0, 0)
  for (let i = 0; i < p.count; i++) {
    const bend = (q) => Math.sign(q) * R * Math.abs(q) ** 1.4, x = bend(p.getX(i)), z = bend(p.getZ(i))
    p.setXYZ(i, x, land(x, z), z)
    v.set(land(x - e, z) - land(x + e, z), 2 * e, land(x, z - e) - land(x, z + e)).normalize()
    normal.setXYZ(i, v.x, v.y, v.z)
    uv.setXY(i, x / 2, -z / 2)
    litter[i] = 0.4 + 0.35 * Math.sin(x * 0.7 + 1) * Math.sin(z * 0.6) + 0.5 * smooth(1.1, 0.4, Math.abs(x - dx - 0.12 * (z - FRONT))) * smooth(FRONT - 0.5, FRONT + 0.5, z) // the path to the door
  }
  geo.setAttribute('litter', new THREE.BufferAttribute(litter, 1))
  const ground = new THREE.Mesh(geo, floorMat)
  ground.receiveShadow = true
  root.add(ground)
  const inside = (x, z, m) => Math.abs(x) < HW + m && z > BACK - m && z < FRONT + m, lane = (x, z, w) => z > 0 && Math.abs(x - dx - 0.12 * (z - FRONT)) < w
  const ring = (a, b, bias = 1) => { const t = rand() * TAU, r = a + (b - a) * rand() ** bias; return [Math.sin(t) * r, Math.cos(t) * r] }, trees = []
  for (let i = 0; trees.length < 95 && i < 1500; i++) {
    const [x, z] = ring(5.5, 21)
    if (lane(x, z, z < 13 ? 2.6 : 1.4) || (z > 0 && z < 11 && Math.abs(x) < 3.4) || trees.some(([a, b]) => Math.hypot(a - x, b - z) < 1.6)) continue
    trees.push([x, z])
    put(choose(trunks), x, z, { scale: between(0.75, 1.6), lean: between(-0.04, 0.04) })
  }
  const sow = (list, amount, a, b, bias, s0, s1) => { for (let i = 0; i < amount * few; i++) { const [x, z] = ring(a, b, bias); if (!inside(x, z, 0.35) && !lane(x, z, 0.75)) put(choose(list), x, z, { scale: between(s0, s1), tilt: 0.7, little: true }) } }
  for (let i = 0; i < 30; i++) { const [x, z] = ring(3, 16); if (!inside(x, z, 0.5) && !lane(x, z, 1.1)) put(choose(rocks), x, z, { scale: between(0.3, Math.hypot(x, z) > 7 ? 1.2 : 0.5), sink: 0.08, tilt: 0.7 }) }
  sow(ferns, 240, 2.8, 15, 1.3, 0.8, 1.7)
  sow(shrubs, 24, 4, 14, 1, 1.6, 3)
  sow(weeds, 200, 2.7, 10, 1.2, 1.4, 2.8)
  sow(grass, 1400, 2.7, 12, 1.2, 1.3, 2.6)
  root.add(...plant())

  // --- the flight: through the door, past her face, and back up behind the couch. The last stop is worked out for the window
  const face_ = V(catX, SEAT + 0.42 * SIZE, CAT), stop = V(0, 0, 0), view = V(0, 0, 0), right = cx + cw / 2
  const way = new THREE.CatmullRomCurve3([V(dx + 1.7, land(2.9, 11.5) + 1.15, 11.5), V(dx + 0.75, 1.75, 7.8), V(dx + 0.05, F + 1.35, 4.7), V(dx + 0.08, F + 1.3, 2.7), V(Math.min(right + 0.52, 2.15), F + 1.15, 0.75), V(catX + 0.62, F + 1.0, -1.35), V(right + 0.3, F + 1.25, -0.35), stop])
  const eye = new THREE.CatmullRomCurve3([V(0.35, 1.95, FRONT), V(0.7, 1.85, FRONT), V(dx - 0.1, F + 1.2, 0), V(0.75, F + 1.05, -1), face_.clone().add({ x: 0, y: 0, z: 0.1 }), face_.clone(), V((catX + tvX) / 2, F + 1.1, -1.2), view])
  const colour = new THREE.Color(), aim = new THREE.Color(), at = V(0, 0, 0)
  let look = 9, on = 0
  return {
    root, tv, colour, glow, door: porch.group.position, flame: porch.flame, face: face_, light: V(tvX, tvY, GLASS + 0.45),
    tune(i, first) { tv.tune(i); if (!first) pet.press() },
    stop: tv.pause,
    corners: (i, out) => { const [x, y, w, h] = boxes[i]; return out.map((c, j) => c.set(x - W / 2 + (j & 1 ? w : 0), y - H / 2 + (j & 2 ? h : 0), 0).applyMatrix4(tv.mesh.matrixWorld)) },
    // k: how far the page is scrolled; frame: { half: tan of half the view angle, aspect, head, foot: pixels taken by the bars, H }; pos and aim are set for the camera. Returns how near the last stop is
    step(dt, t, k, { half, aspect, head, foot, H: high }, pos, aim_) {
      foot = Math.max(foot, high * (tall ? 0.27 : 0.2)) // room for the cat
      const T = half * aspect, off = CAT - GLASS, l = tvX - tw / 2, r = catX + 0.24
      const d = Math.min(FRONT - 0.35 - GLASS, Math.max((H + 0.1) / 2 / half / (1 - (head + foot) / high), tall ? (W + 0.1) / 2 / T : ((r - l) / T + off) / 2))
      stop.set(tall ? tvX : (Math.max(r - T * (d - off), l) + Math.min(l + T * d, r)) / 2, tvY + ((head - foot) / high) * half * d, GLASS + d)
      const lift = tall ? 0.85 : 0, up = Math.atan2(tvY - stop.y, d) // tall screens look down over her head, or she would sit in front of the thumbnails
      stop.y += lift
      view.set(stop.x, stop.y + d * Math.tan(Math.atan2(tvY - stop.y, d) - up), GLASS)
      way.getPoint(k, pos)
      eye.getPoint(k, aim_)
      porch.flame.scale.setScalar(0.88 + 0.08 * Math.sin(t * 11) * Math.sin(t * 7.3) + 0.04 * Math.sin(t * 23))
      return smooth(0.86, 0.99, k)
    },
    // want: somebody is near enough to watch; move: false keeps still pictures; hot: thumbnail under the pointer; fond: she looks at the visitor. Returns how bright it is
    watch(dt, t, { want, move, hot, fond }, visitor) {
      on += ((want ? 1 : 0) - on) * (dt ? 1 - Math.exp(-dt * 3) : 1)
      tv.u.uOn.value = on < 0.005 ? 0 : on
      tv.run(dt, move && want, hot)
      if ((look += dt) > 0.12 || !dt) (look = 0), average((tv.u.uMix.value > 0.5 ? tv.u.tB : tv.u.tA).value.image, aim) // the colour it throws on the room
      colour.lerp(aim, dt ? 1 - Math.exp(-dt * 6) : 1)
      pet.step(dt, t, fond > 0.5 ? visitor : at.set(tvX + 0.3 * Math.sin(t * 0.4), tvY + 0.2, GLASS), fond)
      return on
    },
  }
}
