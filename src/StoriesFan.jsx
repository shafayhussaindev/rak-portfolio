import { AnimatePresence, MotionConfig, motion, usePresence, useReducedMotion } from 'motion/react'
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import './StoriesFan.css'

// Not in use: the Stories page before the tree house (Stories.jsx). Illustrated-story gallery: an overlapping stack of covers that fans open around the hovered/focused card,
// and a reader the selected cover morphs into (shared layoutId).
// stories: [{ id, title, cover, parts: [{ src, alt, text }] }]

const SPRING = { type: 'spring', stiffness: 300, damping: 34, mass: 0.9 } // soft, almost no bounce
const TILT = [-6, 4, -3, 5, -5, 3, -4, 6, -2] // resting rotation, like prints spread on a table

const useNarrow = () => {
  const q = '(max-width: 700px)'
  const [narrow, setNarrow] = useState(() => matchMedia(q).matches)
  useEffect(() => {
    const m = matchMedia(q)
    const on = () => setNarrow(m.matches)
    m.addEventListener('change', on)
    return () => m.removeEventListener('change', on)
  }, [])
  return narrow
}

// Card size and overlap step, fitted so the resting stack fits the container (the fan may run past the edges).
function useGeometry(ref, n, off) {
  const [geo, setGeo] = useState({ W: 240, STEP: 56 })
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const fit = () => {
      const avail = el.clientWidth
      // Each card keeps at least a third of itself visible, so every story reads as its own print.
      const W = Math.round(Math.min(240, Math.max(150, (avail - 40) / (1 + (n - 1) * 0.36))))
      const STEP = Math.round(W * 0.36)
      setGeo({ W, STEP })
    }
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(el)
    return () => ro.disconnect()
  }, [ref, n, off])
  return geo
}

// The artwork of part i keeps one layoutId from grid tile to stack card to reader, so Motion can morph it between them.
const artId = (story, i) => (i === 0 ? `cover-${story.id}` : `part-${story.id}-${i}`)
const plural = (n) => `${n} ${n === 1 ? 'part' : 'parts'}`

// Moves focus into an overlay and makes everything outside it inert until it closes.
function useTrap(ref, focusRef) {
  useEffect(() => {
    const off = []
    for (let el = ref.current; el && el !== document.body; el = el.parentElement)
      for (const sib of el.parentElement.children)
        if (sib !== el && !sib.inert && sib.tagName !== 'SCRIPT') (sib.inert = true), off.push(sib)
    const t = setTimeout(() => focusRef.current?.focus(), 50)
    return () => {
      clearTimeout(t)
      off.forEach((s) => (s.inert = false))
    }
  }, [ref, focusRef])
}

// Stories page: one separate card per story, its artwork behind the decaying painted edge.
export default function Stories({ stories }) {
  const [open, setOpen] = useState(null) // story index
  const tiles = useRef([])
  const last = useRef(null)

  // know each image's shape before it is opened, so the reader frame lands at the right size
  useEffect(() => stories.forEach((s) => s.parts.forEach((p) => loadRatio(p.src))), [stories])

  return (
    <MotionConfig reducedMotion="user">
      <ul className="story-grid">
        {stories.map((s, i) => (
          <li key={s.id}>
            <button
              ref={(el) => (tiles.current[i] = el)}
              className="story-tile"
              data-cursor="Read"
              onClick={() => ((last.current = i), setOpen(i))}
              aria-label={`${s.title}, ${plural(s.parts.length)}`}
            >
              <div className="tile-art" data-tilt>
                {open !== i && (
                  <motion.div layoutId={artId(s, 0)} className="tile-paint" transition={SPRING}>
                    <PaintImage src={s.cover} alt="" ratio={0.8} seed={i + 11} delay={i * 90} fit="slice" />
                  </motion.div>
                )}
              </div>
              <span className="tile-title">{s.title}</span>
              <span className="tile-count">{plural(s.parts.length)}</span>
            </button>
          </li>
        ))}
      </ul>

      {createPortal(
        <MotionConfig reducedMotion="user">
          <AnimatePresence onExitComplete={() => tiles.current[last.current]?.focus()}>
            {open !== null && <StoryView key={stories[open].id} story={stories[open]} onClose={() => setOpen(null)} />}
          </AnimatePresence>
        </MotionConfig>,
        document.body,
      )}
    </MotionConfig>
  )
}

// One story opened: its parts as overlapping prints that fan open around the hovered/focused one.
function StoryView({ story, onClose }) {
  const narrow = useNarrow()
  const root = useRef()
  const back = useRef()
  const stage = useRef()
  const cards = useRef([])
  const parts = story.parts
  const n = parts.length
  const { W, STEP } = useGeometry(stage, n, narrow)
  const [hover, setHover] = useState(null)
  const [picked, setPicked] = useState(null) // part open in the reader
  const [active, setActive] = useState(0) // narrow screens: card snapped to centre
  const last = useRef(null)
  const G = W - STEP + 14 // gap opened on each side of the focused card so it shows whole
  useTrap(root, back)
  // the chrome backdrop dims and slows while a story is open
  useEffect(() => {
    document.body.dataset.story = 'open'
    return () => delete document.body.dataset.story
  }, [])

  useEffect(() => {
    const key = (e) => e.key === 'Escape' && picked === null && onClose()
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  })

  const pick = (i) => {
    last.current = i
    setHover(i)
    setPicked(i)
  }
  // Hover is read from the resting layout, not the moving cards, so crossing an overlap never flickers.
  const point = (e) => {
    if (e.pointerType === 'touch') return
    const r = stage.current.getBoundingClientRect()
    setHover(Math.max(0, Math.min(n - 1, Math.round((e.clientX - (r.left + r.width / 2)) / STEP + (n - 1) / 2))))
  }
  const cardMotion = (i) => {
    const base = (i - (n - 1) / 2) * STEP
    const focus = picked ?? hover
    if (focus === null) return { x: base, rotate: TILT[i % TILT.length], opacity: 1, scale: 1, zIndex: i }
    if (i === focus) return { x: base, rotate: 0, opacity: 1, scale: 1, zIndex: n + 1 }
    const side = i < focus ? -1 : 1
    const away = picked !== null ? 260 : 0 // opening: the other prints slide outward and fade
    return { x: base + side * (G + away), rotate: TILT[i % TILT.length] * 0.6, opacity: picked !== null ? 0 : 1, scale: 1, zIndex: side < 0 ? i : n - i }
  }
  const art = (p, i) =>
    picked !== i && (
      <motion.div layoutId={artId(story, i)} className="story-art" transition={SPRING}>
        <img src={p.src} alt="" draggable="false" />
      </motion.div>
    )
  const label = (i) => `Part ${i + 1} of ${n}`

  return (
    <motion.div
      ref={root}
      className="story-view"
      role="dialog"
      aria-modal="true"
      aria-label={story.title}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.3, delay: 0.1 } }}
      transition={{ duration: 0.3 }}
    >
      <div className="reader-bar">
        <button ref={back} className="btn ghost sm" onClick={onClose}>← Back to stories</button>
      </div>
      <motion.header className="story-view-head" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 }}>
        <h2>{story.title}</h2>
        <p>{plural(n)} · pick one to start reading</p>
      </motion.header>

      <div className="story-view-body">
      {narrow ? (
        <div className="story-swipe" onScroll={(e) => setActive(Math.round(e.currentTarget.scrollLeft / (e.currentTarget.firstChild.offsetWidth + 16)))}>
          {parts.map((p, i) => (
            <div key={p.src} className="story-swipe-item">
              <button ref={(el) => (cards.current[i] = el)} className="story-card" onClick={() => pick(i)} aria-label={label(i)}>
                {art(p, i)}
              </button>
              <p className={`story-title ${active === i ? 'on' : ''}`} aria-hidden="true">{label(i)}</p>
            </div>
          ))}
        </div>
      ) : (
        <div>
          <div
            className="story-stage"
            ref={stage}
            style={{ height: W * 1.08 + 40 }}
            onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && picked === null && setHover(null)}
          >
            {parts.map((p, i) => (
              <motion.button
                key={p.src}
                ref={(el) => (cards.current[i] = el)}
                className="story-card"
                style={{ width: W, height: W * 1.08, marginLeft: -W / 2 }}
                initial={i === 0 ? false : { x: 0, rotate: 0, opacity: 0, scale: 0.85 }}
                animate={cardMotion(i)}
                transition={{ ...SPRING, delay: i === 0 ? 0 : 0.12 + i * 0.03 }}
                onFocus={() => setHover(i)}
                onClick={() => pick(i)}
                aria-label={label(i)}
              >
                {art(p, i)}
              </motion.button>
            ))}
            {/* stable hit area over the resting stack: drives hover and forwards clicks */}
            <div
              className="story-hit"
              style={{ width: W + (n - 1) * STEP, height: W * 1.08, marginLeft: -(W + (n - 1) * STEP) / 2 }}
              onPointerMove={point}
              onPointerLeave={() => picked === null && setHover(null)}
              onClick={() => hover !== null && pick(hover)}
              aria-hidden="true"
            />
          </div>
          <p className="story-title on" aria-live="polite">{hover !== null ? label(hover) : '\u00a0'}</p>
        </div>
      )}
      </div>

      {/* portalled: this view's backdrop-filter would otherwise become the reader's containing block */}
      {createPortal(
        <AnimatePresence onExitComplete={() => cards.current[last.current]?.focus()}>
          {picked !== null && <Reader key="reader" story={story} start={picked} onClose={() => setPicked(null)} />}
        </AnimatePresence>,
        document.body,
      )}
    </motion.div>
  )
}

// ---------- Reader ----------

const PART_MS = 520 // part-to-part dissolve (spec: 450-600 ms)

// Natural aspect ratio of each illustration, so portrait and landscape both fit uncropped.
const ratios = {}
const loadRatio = (src) =>
  ratios[src]
    ? Promise.resolve(ratios[src])
    : new Promise((res) => {
        const im = new Image()
        im.onload = () => res((ratios[src] = im.naturalWidth / im.naturalHeight))
        im.onerror = () => res((ratios[src] = 0.8))
        im.src = src
      })

// Small seeded PRNG so each part gets its own, stable set of flecks and gaps.
const rng = (seed) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647)

// One illustration behind an irregular, paint-like alpha mask.
// SVG turbulence + displacement roughens a white rect (the visible area); flecks sit just outside it, small
// dark dots near the edge make gaps. Only the edges are displaced, so the centre stays fully visible.
function PaintImage({ src, alt, ratio, seed, delay = 0, still: stillProp, fit = 'meet' }) {
  const still = useReducedMotion() || stillProp
  const id = useId().replace(/[^a-z0-9]/gi, '')
  const [isPresent, safeToRemove] = usePresence()
  const reveal = useRef()
  const dissolve = useRef()
  const w = 1000
  const h = Math.round(w / ratio)
  const r = rng(seed * 7919 + 1)
  const edge = (inset) => {
    // a point on the rect perimeter, pushed `inset` units outward (+) or inward (-)
    const t = r() * 4
    const side = Math.floor(t)
    const f = t - side
    const m = w * 0.06
    const pts = [[m + f * (w - 2 * m), m], [w - m, m + f * (h - 2 * m)], [m + f * (w - 2 * m), h - m], [m, m + f * (h - 2 * m)]]
    const out = [[0, -1], [1, 0], [0, 1], [-1, 0]][side]
    return [pts[side][0] + out[0] * inset, pts[side][1] + out[1] * inset]
  }
  const flecks = Array.from({ length: 14 }, () => [...edge(16 + r() * 30), 2 + r() * 7])
  const gaps = Array.from({ length: 8 }, () => [...edge(-(4 + r() * 12)), 4 + r() * 9])

  useEffect(() => {
    if (still) return
    if (isPresent) {
      const t = setTimeout(() => reveal.current?.beginElement(), delay)
      return () => clearTimeout(t)
    }
    dissolve.current?.beginElement()
  }, [isPresent, still, delay])
  useEffect(() => {
    if (isPresent) return
    const t = setTimeout(safeToRemove, still ? 160 : PART_MS)
    return () => clearTimeout(t)
  }, [isPresent, safeToRemove, still])

  return (
    <motion.svg
      className="paint-svg"
      viewBox={`0 0 ${w} ${h}`}
      preserveAspectRatio="xMidYMid meet"
      role="img"
      aria-label={alt || undefined}
      aria-hidden={alt ? undefined : true}
      initial={{ opacity: 0 }}
      animate={{ opacity: isPresent ? 1 : 0 }}
      transition={{ duration: still ? 0.15 : PART_MS / 1000, ease: 'easeOut', delay: isPresent && !still ? delay / 1000 : 0 }}
    >
      <defs>
        <filter id={`f${id}`} x="-10%" y="-10%" width="120%" height="120%" colorInterpolationFilters="sRGB">
          <feTurbulence type="fractalNoise" baseFrequency="0.016" numOctaves="3" seed={seed} result="noise">
            {!still && <animate attributeName="baseFrequency" values="0.016;0.019;0.016" dur="10s" repeatCount="indefinite" />}
          </feTurbulence>
          <feDisplacementMap in="SourceGraphic" in2="noise" scale={still ? 80 : 0} xChannelSelector="R" yChannelSelector="G">
            {!still && <animate ref={reveal} attributeName="scale" values="0;190;80" keyTimes="0;0.35;1" dur="1s" begin="indefinite" fill="freeze" />}
            {!still && <animate ref={dissolve} attributeName="scale" to="320" dur={`${PART_MS}ms`} begin="indefinite" fill="freeze" />}
          </feDisplacementMap>
          <feGaussianBlur stdDeviation="1.4" />
        </filter>
        <mask id={`m${id}`} maskUnits="userSpaceOnUse" x="0" y="0" width={w} height={h}>
          <g filter={`url(#f${id})`}>
            <rect x={w * 0.06} y={w * 0.06} width={w * 0.88} height={h - w * 0.12} rx="14" fill="#fff" />
            {flecks.map(([x, y, rad], i) => <circle key={i} cx={x} cy={y} r={rad} fill="#fff" />)}
            {gaps.map(([x, y, rad], i) => <circle key={i} cx={x} cy={y} r={rad} fill="#000" />)}
          </g>
        </mask>
      </defs>
      <image href={src} width={w} height={h} mask={`url(#m${id})`} preserveAspectRatio={`xMidYMid ${fit}`} />
    </motion.svg>
  )
}

function Reader({ story, start, onClose }) {
  const still = useReducedMotion()
  const [part, setPart] = useState(start)
  const root = useRef()
  const [ratio, setRatio] = useState(ratios[story.parts[start].src] ?? null)
  const first = useRef(true) // the first part waits for the cover to land before its edge reveals
  const back = useRef()
  const total = story.parts.length
  const p = story.parts[part]
  const last = part === total - 1

  useEffect(() => {
    loadRatio(p.src).then(setRatio)
  }, [p.src])
  // Preload the next part (pixels + ratio) so it never shows a blank frame.
  useEffect(() => {
    const next = story.parts[part + 1]
    if (next) loadRatio(next.src)
  }, [story, part])

  const go = (d) => {
    const next = part + d
    if (next < 0 || next >= total) return
    first.current = false
    setPart(next)
  }

  useTrap(root, back)
  useEffect(() => {
    const key = (e) => {
      if (e.key === 'Escape') onClose()
      if (e.key === 'ArrowRight') go(1)
      if (e.key === 'ArrowLeft') go(-1)
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  })

  const r = ratio ?? 0.8
  return (
    <motion.div
      ref={root}
      className="reader"
      role="dialog"
      aria-modal="true"
      aria-label={story.title}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.3, delay: 0.1 } }}
      transition={{ duration: 0.3 }}
    >
      <div className="reader-bar">
        <button ref={back} className="btn ghost sm" onClick={onClose}>← All parts</button>
      </div>

      <div className="reader-frame">
        {/* The cover flies in as this box; its white border fades as the painted edge takes over, and returns on close. */}
        <motion.div
          layoutId={artId(story, start)}
          className="paint"
          style={{ '--ar': r }}
          initial={{ borderColor: 'rgba(255,255,255,1)', borderRadius: 16 }}
          animate={{ borderColor: 'rgba(255,255,255,0)', borderRadius: 4 }}
          exit={{ borderColor: 'rgba(255,255,255,1)', borderRadius: 16 }}
          transition={{ ...SPRING, borderColor: { duration: 0.45, delay: 0.25 } }}
        >
          <motion.div
            className="reader-drag"
            drag="x"
            dragConstraints={{ left: 0, right: 0 }}
            dragElastic={0.2}
            dragSnapToOrigin
            onDragEnd={(e, info) => (info.offset.x < -60 ? go(1) : info.offset.x > 60 ? go(-1) : null)}
          >
            {ratio && (
              <AnimatePresence initial={true}>
                <PaintImage
                  key={p.src}
                  src={p.src}
                  alt={p.alt}
                  ratio={ratios[p.src] ?? r}
                  seed={part + 3}
                  delay={first.current ? 320 : 0}
                  still={still}
                />
              </AnimatePresence>
            )}
          </motion.div>
          {/* sharp HTML label, outside the mask */}
          <motion.div className="paint-label" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ delay: 0.45, duration: 0.35 }}>
            <h2>{story.title}</h2>
            <span aria-live="polite">Part {part + 1} of {total}</span>
          </motion.div>
        </motion.div>
      </div>

      <motion.div className="reader-foot" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ delay: 0.3 }}>
        <p className="reader-text">{p.text || '\u00a0'}</p>
        <div className="reader-controls">
          <button className="btn ghost" onClick={() => go(-1)} disabled={part === 0}>← Previous</button>
          {last ? (
            <>
              <button className="btn ghost" onClick={() => go(-part)}>Read again</button>
              <button className="btn primary" onClick={onClose}>All parts</button>
            </>
          ) : (
            <button className="btn primary" onClick={() => go(1)}>Next →</button>
          )}
        </div>
      </motion.div>
    </motion.div>
  )
}
