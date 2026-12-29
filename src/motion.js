import Lenis from 'lenis'
import 'lenis/dist/lenis.css'

// One clock for the whole site: smooth scroll, cursor, magnetic buttons, tilt and marquees all
// step in this single rAF, with the same easing tokens the CSS uses (--ease-out, --t-*).
// The ink background reads `pulse` from its own R3F frame (same browser frame), so it stays in step.

export const still = matchMedia('(prefers-reduced-motion: reduce)').matches
export const fine = matchMedia('(pointer: fine)').matches
export const pulse = { kick: 0, vel: 0 } // kick: a stir the ink background picks up (page changes)

const root = document.documentElement
export const lenis = still ? null : new Lenis({ lerp: 0.1, prevent: (n) => n.closest?.('.story-view, .reader, dialog') })
export const scrollTop = () => (lenis ? lenis.scrollTo(0, { immediate: true, force: true }) : scrollTo(0, 0))

// --- curtain: the intro and every page change are the same move -----------------------------
export const T_CURTAIN = 650 // matches --t-curtain in CSS
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

// the backdrop reports its loading here; the intro waits for it (up to 9 s) so the site opens on a finished world
export const world = { progress: 1, ready: Promise.resolve() }

// intro: counter runs while fonts, first paint and the backdrop settle, then the curtain lifts and everything enters together
export async function intro() {
  const n = document.querySelector('.curtain-count')
  const min = still ? 0 : 1100
  const t0 = performance.now()
  let done = false
  Promise.all([document.fonts?.ready, wait(min).then(() => Promise.race([world.ready, wait(9000)]))]).then(() => (done = true))
  while (!done) {
    if (n) n.textContent = String(Math.round(Math.min(1, (performance.now() - t0) / min, 0.15 + world.progress) * 99))
    await wait(16)
  }
  if (n) n.textContent = '100'
  await wait(still ? 0 : 180)
  lift()
}

function lift() {
  root.classList.remove('covered')
  root.classList.add('ready', 'lifting')
  pulse.kick = 1
  setTimeout(() => root.classList.remove('lifting'), T_CURTAIN)
}

// page change: cover, swap the page under the curtain, lift
export async function wipe(swap) {
  if (still) return swap()
  root.classList.add('covered')
  await wait(T_CURTAIN)
  swap()
  scrollTop()
  await wait(60)
  lift()
}

// --- the shared frame ------------------------------------------------------------------------
const mouse = { x: innerWidth / 2, y: innerHeight / 2 }
const ring = { x: mouse.x, y: mouse.y }
let hot = null // element under the pointer that reacts (magnetic / tilt)
const marquees = new Set()
export const marquee = (el) => {
  if (!el) return
  const m = { el, x: 0, dir: el.dataset.dir === 'right' ? -1 : 1, speed: 1 }
  marquees.add(m)
  return () => marquees.delete(m)
}

function frame(t) {
  lenis?.raf(t)
  const v = Math.max(-1, Math.min(1, (lenis?.velocity ?? 0) / 40))
  pulse.vel += (v - pulse.vel) * 0.12
  root.style.setProperty('--vel', pulse.vel.toFixed(3))

  // cursor ring trails the dot with the same lerp the ink uses for its swirl
  ring.x += (mouse.x - ring.x) * 0.18
  ring.y += (mouse.y - ring.y) * 0.18
  if (cursor) {
    dot.style.transform = `translate3d(${mouse.x}px, ${mouse.y}px, 0)`
    cursor.style.transform = `translate3d(${ring.x}px, ${ring.y}px, 0)`
  }

  // marquees: constant drift, pushed by scroll velocity, eased to a crawl while hovered
  for (const m of marquees) {
    const w = m.el.scrollWidth / 2 // content is repeated an even number of times, so half is one seamless loop
    m.speed += ((m.el.matches(':hover') ? 0.15 : 1) - m.speed) * 0.08
    m.x -= m.dir * (0.6 + Math.abs(pulse.vel) * 9) * m.speed
    if (m.x <= -w) m.x += w
    if (m.x > 0) m.x -= w
    const skew = m.el.dataset.skew === 'off' ? 0 : -pulse.vel * 12
    m.el.style.transform = `translate3d(${m.x}px,0,0) skewX(${skew.toFixed(2)}deg)`
  }
  requestAnimationFrame(frame)
}

// --- cursor, magnetic, tilt (fine pointers only) --------------------------------------------
let cursor, dot
const rest = () => ['--mx', '--my', '--rx', '--ry'].forEach((k) => hot?.style.removeProperty(k))
if (fine && !still) {
  cursor = Object.assign(document.createElement('div'), { className: 'cursor', ariaHidden: 'true' })
  cursor.innerHTML = '<span></span>'
  cursor.dataset.label = ''
  dot = Object.assign(document.createElement('div'), { className: 'cursor-dot', ariaHidden: 'true' })
  document.body.append(cursor, dot)
  root.classList.add('has-cursor')

  addEventListener('pointermove', (e) => {
    mouse.x = e.clientX
    mouse.y = e.clientY
    if (!hot) return
    const r = hot.getBoundingClientRect()
    const x = (e.clientX - r.left) / r.width - 0.5
    const y = (e.clientY - r.top) / r.height - 0.5
    if (hot.matches('[data-tilt]')) {
      if (hot.dataset.tilt !== 'glow') { // 'glow': light follows the pointer, no tilt
        hot.style.setProperty('--rx', `${(-y * 10).toFixed(2)}deg`)
        hot.style.setProperty('--ry', `${(x * 12).toFixed(2)}deg`)
      }
      hot.style.setProperty('--gx', `${(x + 0.5) * 100}%`)
      hot.style.setProperty('--gy', `${(y + 0.5) * 100}%`)
    } else {
      hot.style.setProperty('--mx', `${(x * r.width * 0.3).toFixed(1)}px`)
      hot.style.setProperty('--my', `${(y * r.height * 0.4).toFixed(1)}px`)
    }
  }, { passive: true })

  addEventListener('pointerover', (e) => {
    const el = e.target.closest?.('[data-tilt], .magnetic')
    if (el !== hot) (rest(), (hot = el))
    const label = e.target.closest?.('[data-cursor]')?.dataset.cursor
    cursor.dataset.label = label ?? ''
    cursor.firstChild.textContent = label ?? ''
    cursor.classList.toggle('link', !label && !!e.target.closest?.('a, button, [role=button]'))
  })
  addEventListener('pointerdown', () => (cursor.classList.add('down'), rest())) // flat before shared-layout transitions measure
  addEventListener('pointerup', () => cursor.classList.remove('down'))
  document.documentElement.addEventListener('pointerleave', () => cursor.classList.add('gone'))
  document.documentElement.addEventListener('pointerenter', () => cursor.classList.remove('gone'))
}

if (!still) requestAnimationFrame(frame)
