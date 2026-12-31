import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import Stories from './Stories.jsx'
import { intro, wipe, marquee, still } from './motion.js'
import { drop, SECONDS } from './ladder.js'

const Backdrop = lazy(() => import('./Forest.jsx')) // alternatives: ./Lens.jsx, ./Ink.jsx, ./Film.jsx, ./Sculpture.jsx, ./Chrome.jsx, ./Scene.jsx

// Drop images into src/work/<folder>/ — each folder becomes a section + a gallery filter.
// Noir is one level deeper: src/work/noir/<post>/ — one folder per post, plus optional caption.txt and location.txt.
const files = import.meta.glob('./work/**/*.{jpg,jpeg,png,webp,avif}', { eager: true, query: '?url', import: 'default' })
const ART = Object.entries(files)
  .sort(([a], [b]) => a.localeCompare(b))
  .map(([path, src]) => {
    const parts = path.split('/') // . / work / cat / [post /] file
    return { src, cat: parts[2], post: parts.length > 4 ? parts[3] : null }
  })

const texts = import.meta.glob('./work/noir/*/*.txt', { eager: true, query: '?raw', import: 'default' })
const text = (id, name) => texts[`./work/noir/${id}/${name}.txt`]?.trim() ?? ''
const POSTS = [...new Set(ART.filter((a) => a.cat === 'noir').map((a) => a.post ?? a.src))].map((id) => ({
  id,
  images: ART.filter((a) => a.cat === 'noir' && (a.post ?? a.src) === id),
  caption: text(id, 'caption'),
  location: text(id, 'location'),
}))

const STORIES = POSTS.map((p) => {
  const title = text(p.id, 'title') || p.id.replace(/^\d+-/, '').replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase())
  return {
    id: p.id,
    title,
    cover: p.images[0].src,
    place: p.location,
    blurb: p.caption.replace(/\s*#\w+/g, ''),
    parts: p.images.map((a, i) => ({
      src: a.src,
      alt: `${title}, part ${i + 1} of ${p.images.length}`,
      text: text(p.id, String(i + 1).padStart(2, '0')), // caption, printed under the picture
    })),
  }
})

// Optional copy per folder. Folders not listed here still show up, titled from the folder name.
const NICHES = {
  noir: { title: 'Illustrated Stories', blurb: 'Painterly story series told one frame at a time. Riviera casinos, lake garages, stables, barbershops, a flower shop and a night drive. Follow the squirrel up to the tree house and pick a book.' },
  characters: { title: 'Character Design', blurb: 'Turnarounds and character sheets ready for animation, consistent from every angle.' },
  mascot: { title: 'Mascot Worlds', blurb: 'One mascot, hundreds of outfits. A full brand character system across professions and countries.' },
  lifestyle: { title: 'Lifestyle & Models', blurb: 'Consistent AI talent across locations. Editorial lifestyle shots for brands.' },
  worlds: { title: 'Worlds & Environments', blurb: 'Concept environments and establishing shots.' },
}
const order = Object.keys(NICHES)
const rank = (c) => (order.includes(c) ? order.indexOf(c) : order.length)
const cats = [...new Set(ART.map((a) => a.cat))].sort((a, b) => rank(a) - rank(b))
const titleOf = (c) => NICHES[c]?.title ?? c.replace(/[-_]/g, ' ')

// screen: a small silent copy for the forest cinema; #t skips the opening logo. Every film needs a place in SCREENS (forestModel.js).
const FILMS = [
  { src: '/media/polo-field.mp4', screen: '/media/polo-field-screen.mp4#t=4.5', poster: '/media/polo-field.jpg', title: 'The Polo Field', meta: 'Trailer' },
  { src: '/media/cloudline.mp4', screen: '/media/cloudline-screen.mp4', poster: '/media/cloudline.jpg', title: 'Above the Cloudline', meta: 'Animated short video' },
]
const UGC = [ // every ad needs a frog: LOOKS and SEATS in cove.js
  { src: '/media/ugc-1.mp4', poster: '/media/ugc-1.jpg', title: 'Fragrance, by the bath' },
  { src: '/media/ugc-3.mp4', poster: '/media/ugc-3.jpg', title: 'Eyewear, the silver visor' },
  { src: '/media/ugc-4.mp4', poster: '/media/ugc-4.jpg', title: 'Accessories, after the ninth hole' },
]

// What is on the cat's television on the Work page (den.js): the films and ads play, the pictures of every other folder follow each other
const SHOWS = [
  ...FILMS,
  ...UGC.map((u) => ({ ...u, meta: 'UGC ad' })),
  ...cats.filter((c) => c !== 'noir').map((c) => { // noir has its own Stories page
    const pics = ART.filter((a) => a.cat === c).map((a) => a.src)
    return { cat: c, title: titleOf(c), meta: `${pics.length} ${pics.length === 1 ? 'picture' : 'pictures'}`, pics, poster: pics[0] }
  }),
]

const EMAIL = 'hello@ray4nimates.ai' // TODO: real contact details

// The Contact page: every line gets a messenger pigeon with this icon on its letter. icon: an outline on a 24 x 24 grid
const CONTACTS = [
  { kind: 'Email', text: EMAIL, href: `mailto:${EMAIL}`, cursor: 'Write', icon: 'M3 5h18v14H3z M3 6l9 7.5L21 6' },
  { kind: 'Social', text: 'Instagram', href: 'https://www.instagram.com/ray4nimates.ai', cursor: 'Follow', icon: 'M7 3h10a4 4 0 0 1 4 4v10a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V7a4 4 0 0 1 4-4z M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8z M17.2 6.8h.01' },
  { kind: 'Network', text: 'LinkedIn', href: 'https://www.linkedin.com/in/rayyanalikhandev', cursor: 'Connect', icon: 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z M7.5 10.5v6 M7.5 7.2h.01 M11.5 16.5v-6 M11.5 13.2a2.6 2.6 0 0 1 5.2 0v3.3' },
]

// Icons live in public/stack/. Sources: LobeHub icons, Devicon, Simple Icons, and the tools' own sites.
const STACK = {
  'Generative AI': [
    ['Higgsfield', 'higgsfield.png'], ['Kling AI', 'kling.svg'], ['Claude', 'claude.svg'], ['ChatGPT', 'chatgpt.svg'],
    ['Gemini', 'gemini.svg'], ['Google Flow', 'google-flow.svg'], ['AI Studio', 'ai-studio.svg'],
    ['Happy Wan', 'wan.png'], ['Seedance', 'bytedance.svg'], ['Seedream', 'bytedance.svg'],
  ],
  '3D & Code': [
    ['Three.js', 'threedotjs.svg'], ['Remotion', 'remotion.png'], ['HyperFrames', 'hyperframes.png'],
    ['Blender', 'blender.svg'], ['Unreal Engine', 'unrealengine.svg'], ['Unity', 'unity.svg'],
  ],
  'Design & Edit': [
    ['After Effects', 'aftereffects.svg'], ['Premiere Pro', 'premierepro.svg'], ['Photoshop', 'photoshop.svg'], ['Lightroom', 'lightroom.svg'],
    ['Framer', 'framer.svg'], ['Figma', 'figma.svg'], ['Canva', 'canva.svg'], ['CapCut', 'capcut.svg'],
  ],
}

// Adds .in once the element is on screen; CSS staggers the children from there.
const popIn = (el) => {
  if (!el) return
  const io = new IntersectionObserver(([e]) => {
    if (e.isIntersecting) {
      el.classList.add('in')
      io.disconnect()
    }
  }, { threshold: 0.3 })
  io.observe(el)
  return () => io.disconnect()
}

// One page per nav item, routed by hash (#/films) so it works on any static host without rewrites.
const PAGES = ['Films', 'UGC', 'Stories', 'Work', 'Gallery', 'Contact']

// Home content. About and Case studies are burnt into wooden signs in the forest (Forest.jsx reads the words from here).
const CASES = [
  ['The Polo Field', 'Trailer', '#/films'],
  ['Above the Cloudline', 'Animated short video', '#/films'],
  ['Fragrance UGC', 'UGC ads', '#/ugc'],
  ['Illustrated Stories', 'Painterly story series', '#/stories'],
  ['Mascot Worlds', 'Character design', '#/work'],
]
const route = () => location.hash.replace(/^#\/?/, '').toLowerCase() || 'home'

export default function App() {
  const [filter, setFilter] = useState('all')
  const [open, setOpen] = useState(-1)
  const [film, setFilm] = useState(null)
  const [ad, setAd] = useState(-1) // the UGC ad being watched
  const [story, setStory] = useState(-1) // the book being read
  const [show, setShow] = useState(0) // what the cat is watching
  const [page, setPage] = useState(route)
  const ladder = useRef() // the menu on small screens
  useEffect(() => {
    intro()
    const go = () => (ladder.current.close(), wipe(() => (setAd(-1), setStory(-1), setPage(route())))) // curtain covers, page swaps underneath, curtain lifts
    addEventListener('hashchange', go)
    return () => removeEventListener('hashchange', go)
  }, [])
  const shown = filter === 'all' ? ART : ART.filter((a) => a.cat === filter)

  const showAll = (c) => {
    setFilter(c)
    location.hash = '#/gallery'
  }

  return (
    <>
      <Suspense fallback={null}>
        <Backdrop page={page} ad={ad} ads={UGC} story={story} stories={STORIES} show={show} shows={SHOWS} contacts={CONTACTS} />
      </Suspense>

      {/* one curtain for the intro and every page change */}
      <div className="curtain" aria-hidden="true">
        <span className="display curtain-mark">Ray4nimates</span>
        <span className="curtain-count">0</span>
      </div>

      <a className="skip" href="#content">Skip to content</a>
      <header className="topbar wood">
        <a className="brand" href="#/home" aria-label="Ray4nimates, home">
          <span className="avatar">R4</span>
          <span className="brand-name">Ray4nimates</span>
        </a>
        <nav className="nav" aria-label="Main">
          {PAGES.map((n) => (
            <a key={n} className="magnetic" href={`#/${n.toLowerCase()}`} aria-current={page === n.toLowerCase() ? 'page' : undefined}>{n}</a>
          ))}
        </nav>
        <a className="btn magnetic" href={`mailto:${EMAIL}`}>Hire me</a>
        <button className="log" aria-label="Open menu" aria-haspopup="dialog" onClick={() => letDown(ladder.current)} />
      </header>
      <Ladder ref={ladder} page={page} />

      <main id="content">
        {page === 'home' && <>
        <header className="hero">
          <h1 className="hero-title hero-logo">
            <img src="/logo.webp" alt="Ray4nimates.ai, Generative Media" width="1661" height="230" fetchPriority="high" />
          </h1>
          {/* below the logo: the character rows up the stream (boat.js) */}
        </header>

        {/* pinned while the camera stands at the board */}
        <div className="about-pin">
        <div className="about-stage">
        <section className="glass about" aria-labelledby="about-title" data-tilt="glow">
          <h2 id="about-title" ref={popIn} className="display outline section-title-in" aria-label="About me"><Split text="About me" /></h2>
          <Words text="Hey, I'm the filmmaker and animator behind Ray4nimates, working at the edge of AI." />
          <Words text="I direct short films, animated worlds, UGC ads that sell and illustrated story series, from the first frame to the final cut." start={14} />
        </section>
        </div>
        </div>

        <section className="cases" aria-label="Case studies">
          <div className="c-stage">
          <h2 className="glass display outline c-case">Case studies</h2>
          <ul className="glass c-list">
            {CASES.map(([title, kind, href]) => (
              <li key={title}><a href={href} data-cursor="Open"><strong>{title}</strong><small>{kind}</small></a></li>
            ))}
          </ul>
          </div>
        </section>

        <section className="stack" aria-labelledby="stack-title">
          <h2 id="stack-title" className="display sm">Tech stack</h2>
          {/* read from here onto the lily pads of the pond (pond.js) */}
          <ul>
            {Object.values(STACK).flat().map(([name, icon]) => (
              <li key={name} className="glass"><img src={`/stack/${icon}`} alt="" width="24" height="24" loading="lazy" />{name}</li>
            ))}
          </ul>
        </section>
        </>}

        {page === 'films' && <>
        <SectionTitle id="films">Films</SectionTitle>
        <section className="films">
          {/* pinned while the camera stands at the film's screen (cinema.js); without the 3D the card itself plays */}
          {FILMS.map((f) => (
            <div key={f.src} className="film-pin">
              <div className="film-stage">
                <figure className="glass film">
                  <video data-cursor="Play" data-screen={f.screen} src={f.src} poster={f.poster} controls preload="none" playsInline />
                  <figcaption><strong>{f.title}</strong><span>{f.meta}</span></figcaption>
                </figure>
                <button className="film-play" data-cursor="Play" aria-label={`Play ${f.title}, ${f.meta}`} onClick={() => setFilm(f)}><span className="pill">▶ Watch with sound</span></button>
              </div>
            </div>
          ))}
        </section>
        </>}

        {page === 'ugc' && <>
        <h1 className="display sm ugc-title">UGC Ads</h1>
        {/* laid over the frogs watching the ads on their phones (cove.js); without the 3D the posters show */}
        <section className="ugc" aria-label="UGC ads">
          {UGC.map((u, i) => (
            <button key={u.src} className="ugc-open" data-cursor="Watch" aria-label={`Watch ${u.title}, UGC ad with sound`} onClick={() => setAd(i)}>
              <img src={u.poster} alt="" /><span className="pill">▶ Watch with sound</span>
            </button>
          ))}
          <div className="glass ugc-copy">
            <h2>Ads that feel like people, not production.</h2>
            <p>Scroll-stopping vertical spots for TikTok, Reels and Shorts. Product-true, on-brand and fast to iterate.</p>
          </div>
        </section>
        </>}

        {page === 'stories' && <>
        <div className="climb-head">
          <SectionTitle id="stories">Stories</SectionTitle>
          <p className="page-lede">{NICHES.noir.blurb}</p>
        </div>
        <Stories stories={STORIES} open={story} setOpen={setStory} />
        </>}

        {page === 'work' && <>
        <div className="climb-head">
          <SectionTitle id="work">Work</SectionTitle>
          <p className="page-lede">Somebody is already watching. Come in, there is room on the couch.</p>
        </div>
        {/* laid over the television of the cat (den.js); without the 3D the lists below show instead */}
        <section className="den" aria-label="On television">
          <div className="den-stage">
            <div className="den-tv">
              <button className="den-open" data-cursor={SHOWS[show].src ? 'Play' : 'View'} aria-label={SHOWS[show].src ? `Watch ${SHOWS[show].title} with sound` : `Look at ${SHOWS[show].title}, ${SHOWS[show].meta}`}
                onClick={(e) => (SHOWS[show].src ? setFilm(SHOWS[show]) : setOpen(ART.findIndex((a) => a.src === SHOWS[show].pics[e.currentTarget.parentNode.dataset.pic ?? 0])))}>
                <span className="den-name"><strong>{SHOWS[show].title}</strong><small>{SHOWS[show].meta}</small></span>
                <span className="pill">{SHOWS[show].src ? '▶ Watch with sound' : 'View'}</span>
              </button>
              {SHOWS[show].cat && <button className="pill den-all" onClick={() => showAll(SHOWS[show].cat)}>See all →</button>}
            </div>
            {SHOWS.map((s, i) => (
              <button key={s.title} className="den-thumb" aria-label={`Put on ${s.title}, ${s.meta}`} aria-pressed={i === show} onClick={() => setShow(i)}><span className="pill" aria-hidden="true">{s.title}</span></button>
            ))}
          </div>
        </section>
        {cats.map((c) => {
          const items = ART.filter((a) => a.cat === c)
          if (c === 'noir') return null // has its own Stories page
          return (
            <section key={c} className="glass niche reveal">
              <div className="niche-head">
                <div>
                  <h3>{titleOf(c)}</h3>
                  {NICHES[c] && <p>{NICHES[c].blurb}</p>}
                </div>
                <button className="btn primary sm" onClick={() => showAll(c)}>See all {items.length} →</button>
              </div>
              <div className="strip">
                {items.slice(0, 10).map((a) => (
                  <button key={a.src} className="card" data-cursor="View" onClick={() => setOpen(ART.indexOf(a))}>
                    <img src={a.src} alt={titleOf(c)} loading="lazy" />
                  </button>
                ))}
              </div>
            </section>
          )
        })}
        </>}

        {page === 'gallery' && <>
        <SectionTitle id="gallery">Gallery</SectionTitle>
        <div className="filters">
          {['all', ...cats].map((c) => (
            <button key={c} className={`pill ${filter === c ? 'on' : ''}`} onClick={() => setFilter(c)}>
              {c === 'all' ? 'All' : titleOf(c)} <small>{c === 'all' ? ART.length : ART.filter((a) => a.cat === c).length}</small>
            </button>
          ))}
        </div>
        <section className="masonry">
          {shown.map((a) => (
            <button key={a.src} className="tile" data-cursor="View" onClick={() => setOpen(ART.indexOf(a))}>
              <img src={a.src} alt={titleOf(a.cat)} loading="lazy" />
            </button>
          ))}
        </section>
        </>}

        {page === 'contact' && <>
        <div className="post-head">
          <h1 className="display sm">Contact</h1>
          <p>Let's make something</p>
        </div>
        {/* laid over messenger pigeons, each with its letter (pigeons.js); without the 3D it is a row of cards */}
        <ul className="post">
          {CONTACTS.map(({ kind, text, href, icon, cursor }) => {
            const Tag = href ? 'a' : 'div'
            return (
              <li key={kind}>
                <Tag className="post-bird" href={href} data-cursor={cursor} {...(href?.startsWith('http') && { target: '_blank', rel: 'noreferrer' })}>
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d={icon} /></svg>
                  <span className="post-tag wood"><small>{kind}: </small><span>{text}</span></span>
                </Tag>
              </li>
            )
          })}
        </ul>
        </>}
      </main>

      <footer className="footer wood">
        <span>© {new Date().getFullYear()} Ray4nimates</span>
        <nav aria-label="Footer">
          {PAGES.map((n) => <a key={n} href={`#/${n.toLowerCase()}`}>{n}</a>)}
        </nav>
        <a href={`mailto:${EMAIL}`}>{EMAIL}</a>
      </footer>

      {UGC[ad] && <Ad key={ad} {...UGC[ad]} onClose={() => setAd(-1)} />}
      {film && <Player {...film} onClose={() => setFilm(null)} />}
      <Lightbox list={shown.includes(ART[open]) ? shown : ART} art={ART} index={open} setIndex={setOpen} />
    </>
  )
}

const SectionTitle = ({ id, children }) => (
  <h1 id={id} ref={popIn} className="glass section-title display reveal" aria-label={children}><Split text={children} /></h1>
)

// Letters blur in one by one, in a random order (once the curtain is up and the title is on screen).
const Split = ({ text }) => (
  <span className="split" aria-hidden="true">
    {[...text].map((c, i) => <span key={i} className="ch" style={{ '--d': `${Math.round(((i * 7919) % 13) * 28)}ms` }}>{c === ' ' ? '\u00a0' : c}</span>)}
  </span>
)

// Words light up one after another as the card scrolls through the screen (index continues across paragraphs via start).
const Words = ({ text, start = 0 }) => (
  <p className="words">
    {text.split(' ').map((w, i) => <span key={i} style={{ '--w': start + i }}>{w} </span>)}
  </p>
)

// Endless outlined band; drifts on its own and speeds up and leans with scroll velocity (motion.js).
const Marquee = ({ words }) => {
  const run = [0, 1, 2, 3].flatMap((k) => words.map((w) => <span key={`${k}${w}`}>{w}<i>✦</i></span>))
  return (
    <div className="marquee" aria-hidden="true">
      <div className="marquee-track display" ref={marquee}>{run}</div>
    </div>
  )
}

// The menu on small screens: planks on two ropes. Any click closes it: a plank, the log, or beside them.
const Ladder = ({ ref, page }) => (
  <dialog ref={ref} className="ladder" aria-label="Menu" onClick={() => ref.current.close()}>
    <button className="log" aria-label="Close menu" />
    <nav aria-label="Main">
      <ul>
        {PAGES.map((n) => (
          <li key={n}><a className="wood" href={`#/${n.toLowerCase()}`} aria-current={page === n.toLowerCase() ? 'page' : undefined}><span>{n}</span></a></li>
        ))}
        <li><a className="wood pale" href={`mailto:${EMAIL}`}><span>Hire me</span></a></li>
      </ul>
    </nav>
  </dialog>
)
function letDown(dialog) {
  dialog.showModal()
  if (still) return // it fades in (index.css)
  const planks = [...dialog.querySelectorAll('li')]
  drop(planks.map((p) => p.offsetTop), planks[0].offsetHeight).forEach((film, i) => {
    planks[i].getAnimations().forEach((a) => a.cancel())
    planks[i].animate(film.map(({ y, tilt }) => ({ transform: `translateY(${y.toFixed(2)}px) rotate(${tilt.toFixed(3)}deg)` })), SECONDS * 1000)
  })
}

// A UGC ad with sound. The 3D phone flies up to exactly where this video lies (Forest.jsx), then the video takes over (html.zoomed).
function Ad({ src, poster, title, onClose }) {
  const ref = useRef()
  useEffect(() => ref.current.showModal(), [])
  return (
    <dialog ref={ref} className="ad" aria-label={title} onClose={onClose} onClick={(e) => e.target === ref.current && ref.current.close()}>
      <video src={src} poster={poster} controls autoPlay loop playsInline />
      <div className="lb-bar"><span>{title}</span><button className="pill" onClick={() => ref.current.close()} aria-label="Close">✕</button></div>
    </dialog>
  )
}

// A film with sound and full screen, over the dimmed forest cinema.
function Player({ src, poster, title, meta, onClose }) {
  const ref = useRef()
  useEffect(() => {
    ref.current.showModal()
    document.body.dataset.story = 'open'
    return () => void delete document.body.dataset.story
  }, [])
  return (
    <dialog ref={ref} className="lightbox player" aria-label={title} onClose={onClose} onClick={(e) => e.target === ref.current && ref.current.close()}>
      <video src={src} poster={poster} controls autoPlay playsInline />
      <div className="lb-bar"><span>{title} · {meta}</span><button className="pill" onClick={() => ref.current.close()} aria-label="Close">✕</button></div>
    </dialog>
  )
}

// Native <dialog>: Esc, focus trap and backdrop come for free.
function Lightbox({ list, art, index, setIndex }) {
  const ref = useRef()
  const item = art[index]
  const pos = item ? list.indexOf(item) : -1
  const go = (d) => setIndex(art.indexOf(list[(pos + d + list.length) % list.length]))

  useEffect(() => {
    const dlg = ref.current
    if (item && !dlg.open) dlg.showModal()
    if (!item && dlg.open) dlg.close()
  }, [item])

  return (
    <dialog
      ref={ref}
      className="lightbox"
      onClose={() => setIndex(-1)}
      onClick={(e) => e.target === ref.current && ref.current.close()}
      onKeyDown={(e) => (e.key === 'ArrowRight' ? go(1) : e.key === 'ArrowLeft' ? go(-1) : null)}
    >
      {item && (
        <>
          <img src={item.src} alt={titleOf(item.cat)} />
          <div className="lb-bar">
            <button className="pill" onClick={() => go(-1)} aria-label="Previous">←</button>
            <span>{titleOf(item.cat)} · {pos + 1}/{list.length}</span>
            <button className="pill" onClick={() => go(1)} aria-label="Next">→</button>
            <button className="pill" onClick={() => ref.current.close()} aria-label="Close">✕</button>
          </div>
        </>
      )}
    </dialog>
  )
}
