import { BOARD, RIM, TALL, contents, draw, lookOf } from './books.js'

// A book you leaf through with a finger or the mouse, like the one in Apple's Books: the paper bends round a cylinder that
// follows the pointer, shows its back while it turns, and falls to the side it was thrown to. The cover is stiff and swings.
// Page units: a page is 1 wide and TALL high, the spine at x 0, the right-hand page from 0 to 1, the left-hand one from -1 to 0.
// Wide screens show two pages. Narrow ones show one, and the turned page leaves over the left edge.

const BEND = 0.115 // radius of the cylinder
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x))
const smooth = (x) => { const t = clamp(x); return t * t * (3 - 2 * t) }

// Where the paper folds when the point `a` of its right edge is held at `t`: it can bend but not leave the spine.
// Returns the direction of the fold, how far along it the cylinder begins (c), and its radius (r).
export function fold(a, t) {
  let { x, y } = t
  x = Math.min(x, 1 - 1e-4)
  y = clamp(y, a.y - (1 - x) * 1.2, a.y + (1 - x) * 1.2)
  for (let k = 0; k < 3; k++) for (const s of [0, TALL]) { // no further from either end of the spine than the paper reaches
    const reach = Math.hypot(1, a.y - s), d = Math.hypot(x, y - s)
    if (d > reach) (x *= reach / d), (y = s + ((y - s) * reach) / d)
  }
  const l = Math.max(1e-5, Math.hypot(1 - x, a.y - y)), dx = (1 - x) / l, dy = (a.y - y) / l
  const room = Math.min(dx + dy * a.y, dx + dy * (a.y - TALL)) // paper between the point and the spine
  const back = Math.min((l + Math.PI * Math.min(BEND, l / Math.PI)) / 2, room)
  return { dx, dy, c: dx + dy * a.y - back, r: Math.max((2 * back - l) / Math.PI, 0) }
}

const VERT = '#version 300 es\nin vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }'
const FRAG = `#version 300 es
precision highp float;
const float PI = 3.14159265, T = ${TALL.toFixed(6)}, M = ${RIM.toFixed(4)}, B = 1.0 + M;
uniform vec2 uO; uniform float uS;          // spine and size on screen
uniform vec3 uFold; uniform float uR;       // direction and start of the fold, radius
uniform float uMode;                        // 0 at rest, 1 paper turning, 2 a board swinging
uniform float uA;                           // angle of the board
uniform vec2 uSide;                         // is there a left half, a right half
uniform vec2 uStack;                        // pages lying on either side
uniform float uGhost, uPlain;               // the back shows its front shining through; the board carries a page
uniform vec3 uCloth;
uniform sampler2D tL, tR, tF, tB;
out vec4 col;
float box(vec2 p, vec2 a, vec2 b) { vec2 d = abs(p - (a + b) * 0.5) - (b - a) * 0.5; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0); }
float cover(float d) { return clamp(0.5 - d * uS, 0.0, 1.0); }
void over(vec3 c, float a) { col = vec4(c * a, a) + col * (1.0 - a); }
vec3 tex(sampler2D t, vec2 uv) { return textureGrad(t, uv, vec2(1.0 / uS, 0.0), vec2(0.0, 1.0 / uS / T)).rgb; }
float gutter(float x) { x = abs(x); return 1.0 - 0.42 * exp(-x * 26.0) - 0.16 * exp(-x * 7.0) + 0.035 * exp(-pow((x - 0.3) * 6.0, 2.0)); }
vec3 cloth(vec2 p) { return uCloth * (0.9 + 0.1 * sin(p.x * uS * 1.5) * sin(p.y * uS * 1.5)); }
void main() {
  vec2 p = (gl_FragCoord.xy - uO) / uS + vec2(0.0, T * 0.5);
  col = vec4(0.0);
  vec2 lo = vec2(uSide.x > 0.5 ? -B : 0.0, -M), hi = vec2(uSide.y > 0.5 ? B : 0.0, T + M);
  if (uSide.x + uSide.y > 0.5) over(vec3(0.0), 0.55 * exp(-max(box(p + vec2(0.0, 0.03), lo, hi), 0.0) * 11.0));

  // the open book as it lies
  for (float s = -1.0; s < 2.0; s += 2.0) {
    if ((s < 0.0 ? uSide.x : uSide.y) < 0.5) continue;
    vec2 q = vec2(p.x * s, p.y);
    over(cloth(p) * (0.75 + 0.25 * smoothstep(B, B - 0.02, q.x)), cover(box(q, vec2(0.0, -M), vec2(B, T + M))));
    float pile = 0.012 * (s < 0.0 ? uStack.x : uStack.y);
    over(vec3(0.87, 0.82, 0.71) * (0.72 + 0.28 * step(0.5, fract((q.x - 1.0) * 480.0))), cover(box(q, vec2(0.0), vec2(1.0 + pile, T))));
    vec3 c = s < 0.0 ? tex(tL, vec2(p.x + 1.0, p.y / T)) : tex(tR, vec2(p.x, p.y / T));
    over(c * gutter(p.x), cover(box(q, vec2(0.0), vec2(1.0, T))));
  }

  if (uMode > 1.5) { // a board, seen in perspective
    float sa = sin(uA), ca = cos(uA), D = 3.4;
    if (p.x > 0.0 && uSide.y > 0.5) over(vec3(0.0), 0.5 * (1.0 - uA / PI) * exp(-max(p.x - max(ca, 0.0), 0.0) * 5.0) * cover(box(p, vec2(0.0, -M), vec2(B, T + M))));
    float u = p.x * D / (D * ca + p.x * sa), k = (D - u * sa) / D;
    vec2 q = vec2(u, (p.y - T * 0.5) * k + T * 0.5);
    if (u > -0.001 && u < 1.2) {
      float a = cover(box(q, vec2(0.0, -M), vec2(B, T + M)) * max(abs(ca), 0.05));
      vec3 c;
      if (ca > 0.0) c = tex(tF, vec2(q.x / B, (q.y + M) / (T + 2.0 * M))) * (1.0 - 0.45 * sa) + 0.10 * sa * exp(-pow((q.x - 0.25 - uA * 0.5) * 4.0, 2.0));
      else c = mix(cloth(q), tex(tB, vec2(1.0 - q.x, q.y / T)) * gutter(q.x), cover(box(q, vec2(0.0), vec2(1.0, T)))) * (0.45 + 0.55 * -ca);
      over(c, a);
    }
  } else if (uMode > 0.5) {
    float R = max(uR, 1e-4), s = dot(p, uFold.xy) - uFold.z, high = smoothstep(0.0, 0.05, uR);
    vec2 d = uFold.xy, page = vec2(1.0, T);
    float up = asin(clamp(s / R, 0.0, 1.0)); // how far round the cylinder the paper is here
    vec2 back = p + d * ((s > 0.0 ? (PI - up) * R : PI * R - s) - s);
    float bd = box(back, vec2(0.0), page);
    // shade under the bend, then under the loose flap
    float past = max(box(p + d * (PI * 0.5 * R - s), vec2(0.0), page), 0.0);
    if (s > R) over(vec3(0.0), high * 0.5 * exp(-(s - R) / (0.015 + R * 0.8)) * smoothstep(0.06, 0.0, past));
    // the part still lying flat, and the inside of the bend
    vec2 q = s > 0.0 ? p + d * (up * R - s) : p;
    if (s < R) over(tex(tF, q / page) * gutter(q.x) * (1.0 - 0.45 * smoothstep(0.0, 1.0, up / PI * 2.0)), cover(box(q, vec2(0.0), page)));
    if (s < R) over(vec3(0.0), (0.1 + 0.32 * high) * exp(-max(bd, 0.0) / (0.012 + 0.3 * R)) * step(0.0, bd) * (1.0 - smoothstep(0.0, 0.5, abs(s) * (1.0 - high))));
    // the back
    if (s < R) {
      vec3 c = uGhost > 0.5 ? mix(vec3(0.955, 0.925, 0.86), tex(tF, back / page), 0.13) : tex(tB, vec2(1.0 - back.x, back.y / T));
      float f = clamp(s / R, 0.0, 1.0);
      float lit = 1.0 - 0.5 * f * f * f + 0.09 * exp(-pow((f - 0.42) * 4.5, 2.0)) * high - 0.05 * exp(s / (0.05 + R)) * (s < 0.0 ? 1.0 : 0.0) * high;
      over(c * lit * mix(gutter(p.x < 0.0 ? p.x : 9.0), 1.0, high), cover(bd));
    }
  }
}`

export function book(canvas, { story, index, still, spot, onTurn, onRest }) {
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: false }), flat = !gl && canvas.getContext('2d')
  const look = lookOf(index), inside = contents(story), front = { kind: 'cover' }, lining = { kind: 'lining' }
  const u = {}
  if (gl) {
    const prog = gl.createProgram()
    for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) {
      const s = gl.createShader(type)
      gl.shaderSource(s, src)
      gl.compileShader(s)
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s))
      gl.attachShader(prog, s)
    }
    gl.linkProgram(prog)
    gl.useProgram(prog)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    const at = gl.getAttribLocation(prog, 'p')
    gl.enableVertexAttribArray(at)
    gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0)
    for (let i = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--) { const { name } = gl.getActiveUniform(prog, i); u[name] = gl.getUniformLocation(prog, name) }
    ;['tL', 'tR', 'tF', 'tB'].forEach((n, i) => gl.uniform1i(u[n], i))
    gl.uniform3f(u.uCloth, ...[1, 3, 5].map((i) => parseInt(look.cloth.slice(i, i + 2), 16) / 255))
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true)
  }

  // --- layout
  let S = 1, cx = 0, cy = 0, wide = false, dpr = 1, dirty = true, dead = false
  let n = 0 // leaves turned over
  let turn = null // { i: the leaf, a: the point it is held at, x, y: where that point is, vx, vy, goal, held }
  let shut = false // closing: the whole left half swings over at once
  // the pages in order; one leaf carries two of them, or one on narrow screens
  const pages = () => (wide ? [front, lining, ...inside] : [front, ...inside])
  const last = () => (wide ? Math.floor(pages().length / 2) : pages().length - 1)
  const right = (k) => pages()[wide ? k * 2 : k] ?? lining, left = (k) => pages()[k * 2 - 1] ?? lining
  const shown = () => (n === 0 ? [] : wide ? [left(n), right(n)] : [right(n)]).filter((p) => p.kind !== 'lining')

  function measure() {
    const r = spot.getBoundingClientRect(), was = wide
    dpr = Math.min(2, devicePixelRatio || 1)
    canvas.width = Math.round(canvas.clientWidth * dpr)
    canvas.height = Math.round(canvas.clientHeight * dpr)
    S = r.width / (1 + RIM)
    cx = r.left + r.width / 2
    cy = r.top + r.height / 2
    wide = innerWidth > innerHeight * 1.15 && innerWidth > S * 2.1
    if (was !== wide && n > 0) (turn = null), (n = Math.min(last(), wide ? Math.ceil((n + 1) / 2) : n * 2 - 1)), onTurn(shown(), n, last())
    dirty = true
  }

  // --- pictures of the pages, made when they come near and dropped when they are far
  const kept = new Map()
  function get(page) {
    if (kept.has(page)) return kept.get(page)
    const entry = {}
    kept.set(page, entry)
    if (gl) {
      entry.tex = gl.createTexture()
      gl.bindTexture(gl.TEXTURE_2D, entry.tex)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([247, 240, 223, 255]))
    }
    draw(page, story, index, Math.min(1500, Math.max(500, S * dpr))).then((c) => {
      if (dead || kept.get(page) !== entry) return
      entry.canvas = flat ? c : null
      if (gl) {
        gl.bindTexture(gl.TEXTURE_2D, entry.tex)
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c)
        gl.generateMipmap(gl.TEXTURE_2D)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
      }
      entry.ready = true
      dirty = true
    })
    return entry
  }
  function tidy() {
    const list = pages(), at = wide ? n * 2 : n, near = new Set([lining, front, ...list.slice(Math.max(0, at - 3), at + 4)])
    near.forEach(get)
    for (const [page, e] of kept) if (!near.has(page)) (gl && gl.deleteTexture(e.tex)), kept.delete(page)
  }

  // --- turning
  const begin = (i, x, y) => (turn = { i, a: { x: 1, y }, x, y, vx: 0, vy: 0, goal: x > 0 ? 1 : -1, held: null })
  function rest() { // the leaf has landed
    if (!turn) return
    const now = turn.goal === -1 ? turn.i + 1 : turn.i, moved = now !== n
    n = now
    turn = null
    dirty = true
    if (shut) return onRest()
    tidy()
    if (moved) onTurn(shown(), n, last())
  }
  function flip(dir) { // buttons, keys and taps
    if (shut) return
    if (turn?.goal === 0.88) turn.goal = 1 // only peeking
    rest()
    if (dir > 0 ? n >= last() : n <= 0) return
    const low = TALL * 0.22
    if (dir > 0) begin(n, 1, low).goal = -1
    else begin(n - 1, -1, low).goal = 1
    turn.vx = -dir * 1.6
    if (still) rest()
  }
  function close() {
    if (turn) (turn.goal = turn.x < 0 ? -1 : 1), rest()
    if (n === 0 || still) return onRest()
    shut = true
    begin(0, -1, TALL / 2).goal = 1
    turn.vx = 2.5
  }

  // --- pointer
  const spine = () => cx - (wide ? smooth(n > 0 && !(turn?.i === 0) ? 0 : 1 - angle() / Math.PI) : 1) * ((1 + RIM) / 2) * S
  const angle = () => (turn?.i === 0 ? Math.acos(clamp(turn.x, -1, 1)) : n > 0 ? Math.PI : 0)
  const point = (e) => ({ x: (e.clientX - spine()) / S, y: (cy - e.clientY) / S + TALL / 2 })
  const gone = new AbortController()
  let press = null // pointer that is down
  const down = (e) => {
    if (e.button || press || shut) return
    canvas.setPointerCapture(e.pointerId)
    const p = point(e)
    press = { id: e.pointerId, from: p, was: p, t: e.timeStamp, x: e.clientX, y: e.clientY, vx: 0 }
    if (turn) turn.held = { from: p, x: turn.x, y: turn.y }, (press.peek = turn.goal === 0.88) // caught in mid-air
  }
  const move = (e) => {
    const p = point(e)
    if (!press) return hover(e, p)
    if (e.pointerId !== press.id) return
    const dt = Math.max(1, e.timeStamp - press.t) / 1000
    press.vx += ((p.x - press.was.x) / dt - press.vx) * Math.min(1, dt * 25)
    press.was = p
    press.t = e.timeStamp
    const far = Math.hypot(e.clientX - press.x, e.clientY - press.y)
    if (far > 7) press.moved = true
    if (!press.moved) return
    if (!turn) {
      const dx = p.x - press.from.x, y = clamp(press.from.y, 0.03, TALL - 0.03)
      if (Math.abs(dx) * S < 4) return
      if (dx < 0 ? n > last() : n <= 0) return
      begin(dx < 0 ? n : n - 1, dx < 0 ? 1 : -1, y)
      turn.stuck = turn.i >= last() // no more pages: the paper lifts and falls back
      turn.held = { from: press.from, x: turn.x, y }
    }
    const { held } = turn, k = 1 - smooth(Math.abs(p.x - held.from.x) / 0.4) // the edge catches up with the finger, then stays under it
    turn.x = clamp(p.x + (held.x - held.from.x) * k, -1, 1)
    turn.y = p.y + (held.y - held.from.y) * k
    if (turn.stuck) turn.x = 1 - 0.3 * (1 - Math.exp(-(1 - turn.x) * 1.4))
    dirty = true
  }
  const up = (e) => {
    if (!press || e.pointerId !== press.id) return
    const { moved, vx, from, t, peek } = press, p = point(e)
    press = null
    const fast = e.timeStamp - t < 90 ? vx : 0 // held still before letting go: no throw
    if (turn?.held) {
      turn.held = null
      if (moved) {
        turn.goal = turn.stuck ? 1 : fast < -0.7 ? -1 : fast > 0.7 ? 1 : turn.x < (wide ? 0 : 0.4) ? -1 : 1
        turn.vx = clamp(fast, -7, 7)
        if (still) rest()
        return
      }
      if (!peek) return
    }
    if (moved || e.type === 'pointercancel') return
    const min = wide && n > 0 ? -1.03 : -0.03
    if (from.x < min || from.x > 1.03 || p.y < -0.03 || p.y > TALL + 0.03) return onRest('outside')
    flip(n === 0 || from.x > (wide ? 0 : 0.4) ? 1 : -1)
  }
  const hover = (e, p) => { // near the edge the page lifts to meet the mouse
    if (e.pointerType !== 'mouse' || still || shut) return
    const on = p.x > 0.87 && p.x < 1.03 && p.y > 0 && p.y < TALL && n > 0 && n < last()
    canvas.classList.toggle('hot', on)
    if (on && !turn) begin(n, 1, p.y < TALL / 2 ? 0.04 : TALL - 0.04)
    if (turn && !turn.held && (turn.goal === 1 || turn.goal === 0.88) && turn.i === n && turn.x > 0.8) turn.goal = on ? 0.88 : 1
  }
  const leave = () => { if (turn?.goal === 0.88 && !turn.held) turn.goal = 1 }
  for (const [k, f] of [['pointerdown', down], ['pointermove', move], ['pointerup', up], ['pointercancel', up], ['pointerleave', leave]]) canvas.addEventListener(k, f, { signal: gone.signal })

  // --- frames
  function step(dt) {
    if (!turn || turn.held) return
    const k = shut ? 150 : 95, c = 2 * Math.sqrt(k) * 0.92, peek = turn.goal === 0.88
    const ty = peek ? turn.a.y + (turn.a.y < TALL / 2 ? 0.07 : -0.07) : turn.a.y + (turn.a.y < TALL / 2 ? 0.2 : -0.2) * (1 - turn.x * turn.x) // thrown paper lifts at the corner
    for (let i = 0; i < 4; i++) {
      const h = dt / 4
      turn.vx += (-k * (turn.x - turn.goal) - c * turn.vx) * h
      turn.vy += (-k * (turn.y - ty) - c * turn.vy) * h
      turn.x += turn.vx * h
      turn.y += turn.vy * h
    }
    if (turn.x < -1 || turn.x > 1) (turn.x = clamp(turn.x, -1, 1)), (turn.vx = 0)
    dirty = true
    if (!peek && Math.abs(turn.x - turn.goal) < 0.003 && Math.abs(turn.vx) < 0.06) rest()
  }
  function render() {
    const board = turn?.i === 0 || n === 0, i = turn?.i ?? n
    const L = shut ? null : turn ? (turn.i > 0 ? left(turn.i) : null) : n > 0 ? left(n) : null
    const Rp = shut ? right(n) : turn ? right(turn.i + 1) : n > 0 ? right(n) : null
    if (flat) {
      flat.clearRect(0, 0, canvas.width, canvas.height)
      const put = (page, x) => { const c = get(page).canvas; if (c) flat.drawImage(c, (spine() + x * S) * dpr, (cy - (S * TALL) / 2) * dpr, S * dpr, S * TALL * dpr) }
      if (n === 0) put(front, 0)
      else (wide && put(left(n), -1)), put(right(n), 0)
      return
    }
    const bind = (slot, page) => { gl.activeTexture(gl.TEXTURE0 + slot); gl.bindTexture(gl.TEXTURE_2D, get(page ?? lining).tex) }
    bind(0, wide ? L : null)
    bind(1, Rp)
    bind(2, board ? front : right(i))
    bind(3, shut && wide ? left(n) : board || !wide ? lining : left(i + 1))
    gl.activeTexture(gl.TEXTURE4) // uploads go here
    gl.viewport(0, 0, canvas.width, canvas.height)
    gl.uniform2f(u.uO, spine() * dpr, canvas.height - cy * dpr)
    gl.uniform1f(u.uS, S * dpr)
    gl.uniform1f(u.uMode, board ? 2 : turn ? 1 : 0)
    gl.uniform1f(u.uA, angle())
    gl.uniform2f(u.uSide, wide && L ? 1 : 0, Rp ? 1 : 0)
    gl.uniform2f(u.uStack, n / last(), 1 - n / last())
    gl.uniform1f(u.uGhost, wide ? 0 : 1)
    if (turn && !board) {
      const f = fold(turn.a, turn)
      gl.uniform3f(u.uFold, f.dx, f.dy, f.c)
      gl.uniform1f(u.uR, f.r)
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }
  let raf, then = 0
  function frame(t) {
    raf = requestAnimationFrame(frame)
    step(Math.min(0.033, (t - then) / 1000))
    then = t
    if (dirty) (dirty = false), render()
  }
  measure()
  tidy()
  raf = requestAnimationFrame(frame)
  addEventListener('resize', measure, { signal: gone.signal })
  if (import.meta.env.DEV) window.__book = { get n() { return n }, get turn() { return turn }, last, fold }
  return {
    flip, close,
    ready: () => kept.get(front)?.ready && (wide ? kept.get(inside[0])?.ready : true),
    stop() {
      dead = true
      cancelAnimationFrame(raf)
      gone.abort()
      setTimeout(() => canvas.isConnected || gl?.getExtension('WEBGL_lose_context')?.loseContext(), 100) // still connected: strict mode starts it again
    },
  }
}
