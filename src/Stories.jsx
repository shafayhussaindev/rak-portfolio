import { useEffect, useRef, useState } from 'react'
import { BOARD, picture } from './books.js'
import { still } from './motion.js'
import { book } from './pageTurn.js'

// The Stories page: a climb up the old tree behind a squirrel, to a tree house where every story is a book (treehouse.js).
// These buttons are laid over the books on the shelf (Forest.jsx); without the 3D they are a plain grid of covers.
// stories: [{ id, title, place, blurb, cover, parts: [{ src, alt, text }] }]
export default function Stories({ stories, open, setOpen }) {
  const shelf = useRef(), last = useRef(-1)
  useEffect(() => { // back to the book that was read
    if (open >= 0) last.current = open
    else if (last.current >= 0) shelf.current.children[last.current].firstChild.focus({ preventScroll: true })
  }, [open])
  return (
    <>
      <section className="climb" aria-label="Stories">
        <div className="climb-stage">
          <ul className="shelf" ref={shelf}>
            {stories.map((s, i) => (
              <li key={s.id}>
                <button className="shelf-book" data-cursor="Read" onPointerEnter={() => picture(s.cover)} onClick={() => setOpen(i)} aria-label={`Read ${s.title}, ${s.parts.length} ${s.parts.length === 1 ? 'picture' : 'pictures'}`}>
                  <img src={s.cover} alt="" /><strong>{s.title}</strong>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </section>
      {open >= 0 && <Reader key={open} story={stories[open]} index={open} onClose={() => setOpen(-1)} />}
    </>
  )
}

function Reader({ story, index, onClose }) {
  const dlg = useRef(), canvas = useRef(), spot = useRef(), api = useRef()
  const [at, setAt] = useState({ pages: [], n: 0, last: 1 })
  useEffect(() => {
    dlg.current.showModal()
    const root = document.documentElement
    let raf, leaving = false
    const b = (api.current = book(canvas.current, {
      story, index, still, spot: spot.current,
      onTurn: (pages, n, last) => setAt({ pages, n, last }),
      onRest(why) {
        if (why === 'outside') return leave()
        dlg.current?.close()
      },
    }))
    const leave = () => {
      if (leaving) return
      leaving = true
      dlg.current.classList.add('leaving')
      delete document.body.dataset.story
      b.close()
    }
    api.current.leave = leave
    // the book flies up from the shelf first (html.zoomed, Forest.jsx); then this one takes its place and opens
    const wait = () => {
      if (leaving) return
      if (!b.ready() || (root.matches('.carved') && !root.matches('.zoomed'))) return void (raf = requestAnimationFrame(wait))
      dlg.current.classList.add('here')
      document.body.dataset.story = 'open'
      raf = setTimeout(() => leaving || b.flip(1), still ? 0 : 240)
    }
    wait()
    return () => {
      cancelAnimationFrame(raf)
      clearTimeout(raf)
      delete document.body.dataset.story
      b.stop()
    }
  }, [story, index])

  const flip = (d) => api.current.flip(d), { pages, n, last } = at
  const plates = pages.filter((p) => p.n).map((p) => p.n), total = story.parts.length
  const where = plates.length ? `${plates.join(' and ')} of ${total}` : pages.some((p) => p.kind === 'end') ? 'The end' : story.title
  const spoken = pages.map((p) => (p.kind === 'title' ? `${story.title}. ${story.blurb} ${story.place}` : p.kind === 'end' ? 'The end' : [p.alt, p.text].filter(Boolean).join('. '))).join('. ')
  return (
    <dialog
      ref={dlg} className="book" aria-label={story.title}
      onCancel={(e) => (e.preventDefault(), api.current.leave())} onClose={onClose}
      onKeyDown={(e) => (e.key === 'ArrowRight' ? flip(1) : e.key === 'ArrowLeft' ? flip(-1) : null)}
    >
      <canvas ref={canvas} aria-hidden="true" />
      <div ref={spot} className="book-spot" style={{ aspectRatio: BOARD }} />
      <p className="book-text" aria-live="polite">{spoken}</p>
      <button className="pill book-close" onClick={() => api.current.leave()}>← Back to the shelf</button>
      <div className="book-bar">
        <button className="pill" onClick={() => flip(-1)} disabled={n <= 1} aria-label="Previous page">←</button>
        <span>{where}</span>
        <button className="pill" onClick={() => flip(1)} disabled={n >= last && n > 0} aria-label="Next page">→</button>
      </div>
    </dialog>
  )
}
