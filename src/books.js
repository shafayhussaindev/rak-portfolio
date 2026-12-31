// The books of the Stories page, drawn on canvas: cloth covers for the shelf in the tree house (treehouse.js) and the pages
// for the reader (Stories.jsx). Units: a page is 1 wide and TALL high; the boards stand out RIM around it.

export const TALL = 4 / 3, RIM = 0.016
export const BOARD = (1 + RIM) / (TALL + RIM * 2) // shape of the closed book
const FACE = 'Limelight, "Arial Black", sans-serif', TEXT = '"IM Fell DW Pica", Georgia, serif'
export const FONTS = [`40px ${FACE}`, `40px ${TEXT}`, `italic 40px ${TEXT}`]

// every book its own cloth, foil and window for the picture; more stories start over
const LOOKS = [
  { cloth: '#5b0d1c', foil: '#e9c46f', window: 'arch' },
  { cloth: '#f0e4c8', foil: '#b01e1c', window: 'plate' },
  { cloth: '#7a3d16', foil: '#f3dcae', window: 'round' },
  { cloth: '#b9cfa4', foil: '#1d4a2c', window: 'arch' },
  { cloth: '#1c2c57', foil: '#f0dfb6', window: 'plate' },
  { cloth: '#0c6468', foil: '#ffd9a0', window: 'round' },
  { cloth: '#16161d', foil: '#d9dde6', window: 'wide' },
  { cloth: '#6d2453', foil: '#f7c9cf', window: 'round' },
  { cloth: '#15512f', foil: '#e2b65c', window: 'plate' },
]
export const lookOf = (i) => LOOKS[i % LOOKS.length]

const images = {}
export const picture = (src) => (images[src] ??= new Promise((done) => {
  const im = Object.assign(new Image(), { src })
  im.onload = () => done(im)
  im.onerror = () => done(null)
}))

const sheet = (w, h) => Object.assign(document.createElement('canvas'), { width: Math.round(w), height: Math.round(h) }).getContext('2d')

function fill(g, im, x, y, w, h) { // like object-fit: cover
  if (!im) return
  const k = Math.max(w / im.naturalWidth, h / im.naturalHeight), sw = w / k, sh = h / k
  g.drawImage(im, (im.naturalWidth - sw) / 2, (im.naturalHeight - sh) / 2, sw, sh, x, y, w, h)
}
function lines(g, text, width) {
  const out = ['']
  for (const w of text.split(/\s+/)) {
    const next = `${out.at(-1)} ${w}`.trim()
    if (out.at(-1) && g.measureText(next).width > width) out.push(w)
    else out[out.length - 1] = next
  }
  return out
}
function fit(g, text, face, px, width) { // the largest size up to px at which the text fits
  g.font = `${px}px ${face}`
  g.font = `${px * Math.min(1, width / g.measureText(text).width)}px ${face}`
}

export function cover(story, i, im, w) {
  const h = w / BOARD, g = sheet(w, h), { cloth, foil, window: shape } = lookOf(i), u = w / 100
  g.fillStyle = cloth
  g.fillRect(0, 0, w, h)
  for (let y = 0; y < h; y += 2) { // the weave
    g.fillStyle = `rgba(${y % 4 ? '255,255,255' : '0,0,0'},${0.03 + 0.03 * Math.abs(Math.sin(y * 12.9))})`
    g.fillRect(0, y, w, 1)
  }
  for (let x = 0; x < w; x += 2) {
    g.fillStyle = `rgba(0,0,0,${0.05 * Math.abs(Math.sin(x * 7.7))})`
    g.fillRect(x, 0, 1, h)
  }
  const cx = 53 * u // the hinge takes some room on the left
  const path = { // window: outline grown by d
    arch: (d) => { const r = 35 * u + d; g.moveTo(cx - r, 100 * u + d); g.lineTo(cx - r, 47 * u); g.arc(cx, 47 * u, r, Math.PI, 0); g.lineTo(cx + r, 100 * u + d); g.closePath() },
    plate: (d) => g.rect(cx - 35 * u - d, 32 * u - d, 70 * u + d * 2, 87.5 * u + d * 2),
    round: (d) => g.arc(cx, 54 * u, 36 * u + d, 0, Math.PI * 2),
    wide: (d) => g.rect(11 * u - d, 10 * u - d, w - 15 * u + d * 2, 89 * u + d * 2),
  }[shape]
  const box = { arch: [cx - 35 * u, 12 * u, 70 * u, 88 * u], plate: [cx - 35 * u, 32 * u, 70 * u, 87.5 * u], round: [cx - 36 * u, 12 * u, 72 * u, 84 * u], wide: [11 * u, 10 * u, w - 15 * u, 89 * u] }[shape]
  g.save()
  g.beginPath()
  path(0)
  g.clip()
  fill(g, im, ...box)
  g.shadowColor = 'rgba(0,0,0,0.7)' // set into the cloth
  g.shadowBlur = 3 * u
  g.lineWidth = u
  g.strokeStyle = 'rgba(0,0,0,0.5)'
  g.beginPath()
  path(0.5 * u)
  g.stroke()
  g.restore()

  const shine = g.createLinearGradient(0, 0, w, h)
  shine.addColorStop(0, foil)
  shine.addColorStop(0.45, '#fff')
  shine.addColorStop(0.55, foil)
  shine.addColorStop(1, foil)
  g.strokeStyle = g.fillStyle = foil
  for (const [d, t] of [[1.6, 0.7], [2.9, 0.25]]) {
    g.lineWidth = t * u
    g.beginPath()
    path(d * u)
    g.stroke()
  }
  g.lineWidth = 0.5 * u
  if (shape !== 'wide') g.strokeRect(11 * u, 5 * u, w - 15 * u, h - 10 * u)
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  const mid = shape === 'wide' ? 52.5 * u : cx, ty = { arch: 113, plate: 18.5, round: 106, wide: 114 }[shape] * u
  g.fillStyle = shape === 'plate' ? foil : shine
  fit(g, story.title, FACE, 15 * u, 72 * u)
  g.fillText(story.title, mid, ty)
  g.fillStyle = foil
  if (shape !== 'plate') {
    g.font = `italic ${5.4 * u}px ${TEXT}`
    g.fillText(story.place, mid, ty + 11 * u, 74 * u)
  }
  g.strokeStyle = 'rgba(0,0,0,0.4)' // hinge
  const hinge = g.createLinearGradient(0, 0, 9 * u, 0)
  for (const [at, a] of [[0, 0.35], [0.35, 0], [0.62, 0.05], [0.78, 0.5], [0.9, 0.1], [1, 0]]) hinge.addColorStop(at, `rgba(0,0,0,${a})`)
  g.fillStyle = hinge
  g.fillRect(0, 0, 9 * u, h)
  return g.canvas
}

const PAPER = '#f7f0df', INK = '#2a211a'
function paper(w) {
  const g = sheet(w, w * TALL)
  g.fillStyle = PAPER
  g.fillRect(0, 0, w, w * TALL)
  for (let i = 0; i < 260; i++) { // fibres
    const x = (Math.sin(i * 12.9) * 43758.5 % 1 + 1) % 1, y = (Math.sin(i * 78.2) * 12543.1 % 1 + 1) % 1
    g.fillStyle = `rgba(120,90,50,${0.03 + 0.04 * x})`
    g.fillRect(x * w, y * w * TALL, w * 0.012 * y, 1)
  }
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillStyle = INK
  return g
}

const DRAW = {
  title(g, w, { story, look }) {
    const u = w / 100
    g.strokeStyle = g.fillStyle = /^#[b-f]/.test(look.cloth) ? look.foil : look.cloth // pale cloth is too faint on paper
    g.lineWidth = 0.5 * u
    g.strokeRect(8 * u, 8 * u, 84 * u, w * TALL - 16 * u)
    g.lineWidth = 0.2 * u
    g.strokeRect(9.6 * u, 9.6 * u, 80.8 * u, w * TALL - 19.2 * u)
    fit(g, story.title, FACE, 15 * u, 70 * u)
    g.fillText(story.title, 50 * u, 40 * u)
    g.beginPath()
    g.moveTo(38 * u, 53 * u); g.lineTo(47 * u, 53 * u); g.moveTo(53 * u, 53 * u); g.lineTo(62 * u, 53 * u)
    g.moveTo(50 * u, 51 * u); g.lineTo(52 * u, 53 * u); g.lineTo(50 * u, 55 * u); g.lineTo(48 * u, 53 * u); g.closePath()
    g.lineWidth = 0.4 * u
    g.stroke()
    g.fillStyle = INK
    g.font = `${5.6 * u}px ${TEXT}`
    lines(g, story.blurb, 64 * u).forEach((l, i) => g.fillText(l, 50 * u, (66 + i * 8) * u))
    g.font = `italic ${4.6 * u}px ${TEXT}`
    g.fillText(story.place, 50 * u, w * TALL - 20 * u)
  },
  plate(g, w, { image, text, n }) {
    const u = w / 100
    g.save()
    g.shadowColor = 'rgba(60,35,10,0.35)'
    g.shadowBlur = 1.5 * u
    g.fillStyle = '#ddd2ba'
    g.fillRect(6 * u, 6 * u, 88 * u, 110 * u)
    g.restore()
    fill(g, image, 6 * u, 6 * u, 88 * u, 110 * u)
    g.font = `italic ${4.2 * u}px ${TEXT}`
    if (text) lines(g, text, 82 * u).slice(0, 2).forEach((l, i) => g.fillText(l, 50 * u, (120.5 + i * 5) * u))
    g.font = `${4 * u}px ${TEXT}`
    g.fillText(n, 50 * u, 129.6 * u)
  },
  end(g, w) {
    g.font = `${11 * w / 100}px ${FACE}`
    g.fillText('The end', w / 2, w * TALL / 2)
  },
  lining(g, w, { look }) { // endpaper: rows of leaves in the colour of the cloth
    const h = w * TALL, u = w / 100
    g.fillStyle = look.cloth
    g.fillRect(0, 0, w, h)
    g.fillStyle = look.foil
    g.globalAlpha = 0.28
    for (let r = 0; r < 14; r++) for (let c = 0; c < 10; c++) {
      g.save()
      g.translate((c * 10 + (r % 2 ? 10 : 5)) * u, (r * 10 + 2) * u)
      g.rotate(r % 2 ? 0.7 : -0.7)
      g.beginPath()
      g.moveTo(0, -4 * u)
      g.quadraticCurveTo(3 * u, 0, 0, 4 * u)
      g.quadraticCurveTo(-3 * u, 0, 0, -4 * u)
      g.fill()
      g.restore()
    }
    g.globalAlpha = 1
  },
}

// what is inside a book, page by page
export const contents = (story) => [{ kind: 'title' }, ...story.parts.map((p, i) => ({ kind: 'plate', src: p.src, alt: p.alt, text: p.text, n: i + 1 })), { kind: 'end' }]

export async function draw(page, story, i, w) {
  if (page.kind === 'cover') return cover(story, i, await picture(story.cover), w)
  const image = page.src && (await picture(page.src)), g = paper(w)
  DRAW[page.kind](g, w, { ...page, image, story, look: lookOf(i) })
  return g.canvas
}
