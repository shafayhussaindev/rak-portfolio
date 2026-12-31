import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useState } from 'react'
import * as THREE from 'three'
import { FONTS } from './books.js'
import { buildForest, streamX, wind } from './forestModel.js'
import { fine, lenis, pulse, still, world } from './motion.js'

// A misty forest stream (forestModel.js). Scrolling walks the camera up the water, on the home page behind a rowing boat (boat.js); every page is another stretch of the
// same valley at another hour. On the home page the walk stops at two wooden signs (signs.js), where the words of the page
// burn into the planks, and ends above a pond with the tech stack on lily pads (pond.js). The films page
// walks from screen to screen of a forest cinema (cinema.js), the UGC page stands still at a pond of its own (cove.js),
// the Stories page climbs a tree behind a squirrel, to a house full of books (treehouse.js),
// the Work page flies into a cottage where a cat is watching the work on television (den.js),
// and the Contact page stands in front of a branch with messenger pigeons (pigeons.js).
// The HTML stays underneath for links, keyboards and screen readers (html.carved in index.css).
// Scroll speed and page changes blow through the trees, the cursor looks around and touches the water.
// The last full-screen pass adds depth of field, ground mist and light shafts.
// Dims while a story is open (body[data-story]).

// at: where the page starts (m). sun: colour, strength, degrees right of straight ahead, degrees up. sky: ambient light.
// fly: 0 pollen, 1 fireflies.
const HOURS = {
  home: { at: 0, fog: '#3d5550', density: 0.042, sun: ['#ffb56b', 5.5, -11, 15], sky: 0.8, air: '#ffd9a0', fly: 0 }, // first sun
  films: { at: 13, fog: '#5a4034', density: 0.045, sun: ['#ff7a33', 6.5, 9, 9], sky: 0.55, air: '#ffb070', fly: 0 }, // sundown
  cloudline: { fog: '#7d6a96', density: 0.034, sun: ['#ff6f86', 6, 9, 9], sky: 0.95, air: '#c4efff', fly: 0, mist: 1 }, // films, second screen: above the clouds
  ugc: { at: 0, fog: '#5a7a68', density: 0.027, sun: ['#fff0c4', 6.5, -34, 42], sky: 1.1, air: '#fff3cf', fly: 0 }, // fresh morning, at the cove
  stories: { at: 0, fog: '#1f3547', density: 0.036, sun: ['#9cc2ee', 3.2, 24, 30], sky: 0.55, air: '#c8ff7a', fly: 1 }, // moonlight
  work: { at: 41, fog: '#33415a', density: 0.036, sun: ['#ffa98a', 2.4, 28, 16], sky: 0.5, air: '#ffd27a', fly: 1 }, // dusk
  den: { fog: '#1c1512', density: 0.006, sun: ['#ffa98a', 1.6, 28, 16], sky: 0.16, air: '#5a4326', fly: 0 }, // the same, indoors
  gallery: { at: 48, fog: '#5b4c33', density: 0.04, sun: ['#ffc061', 6, 14, 17], sky: 0.65, air: '#ffe0a0', fly: 0 }, // late gold
  contact: { at: 55, fog: '#2e3550', density: 0.044, sun: ['#ff9f8a', 3.2, -7, 7], sky: 0.5, air: '#ffd76a', fly: 1 }, // blue hour
}

const frag = /* glsl */ `
precision highp float;
uniform sampler2D tScene;
uniform sampler2D tDepth;
uniform vec2 uRes;
uniform float uTime;
uniform float uDim;
uniform float uSharp;  // 1 while a phone fills the view: things near the lens stay sharp
uniform float uClose;  // 1 while reading a sign: the forest behind it goes soft
uniform mat4 uInv;     // clip to world
uniform vec3 uCam;
uniform vec3 uSunDir;
uniform vec3 uSunCol;
uniform vec3 uFog;
uniform float uMist;   // 1: the mist closes to a sea of clouds
uniform float uShow;   // 1 in front of a cinema screen: nothing washes over the picture
uniform vec3 uGlowPos; // the lit screen, and its light in the mist
uniform vec3 uGlowCol;
uniform vec3 uSunUv;   // sun on screen, z: how much it faces us
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}
vec3 film(vec3 x) { // ACES fit, then sRGB
  x = clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
  return pow(x, vec3(1.0 / 2.2));
}
float far(vec2 uv, out vec3 ray) { // distance to what is at uv
  vec4 w = uInv * vec4(vec3(uv, texture2D(tDepth, uv).r) * 2.0 - 1.0, 1.0);
  ray = w.xyz / w.w - uCam;
  float d = length(ray);
  ray /= d;
  return d;
}
vec3 view(vec2 p) {
  vec2 uv = clamp(p * vec2(uRes.y / uRes.x, 1.0) + 0.5, 0.001, 0.999);
  vec3 ray;
  float dist = far(uv, ray);
  float grain = hash(gl_FragCoord.xy + fract(uTime) * 61.0);

  // depth of field: focus a few steps ahead, what brushes past the lens melts away
  float blur = clamp((1.0 / dist - 0.42) * 26.0, 0.0, 16.0) * (1.0 - uSharp) + smoothstep(mix(14.0, mix(4.5, 9.5, uShow), uClose), mix(45.0, 18.0, uClose), dist) * mix(1.6, 6.0, uClose);
  blur *= uRes.y / 1000.0;
  vec3 c = texture2D(tScene, uv).rgb;
  if (blur > 0.6) {
    float lod = max(0.0, log2(blur * 0.45));
    for (int i = 1; i < 14; i++) {
      float a = float(i) * 2.39996 + grain, r = sqrt(float(i) / 14.0) * blur;
      c += textureLod(tScene, uv + vec2(cos(a), sin(a)) * r / uRes, lod).rgb;
    }
    c /= 14.0;
  }

  // mist lying on the water, drifting; brighter towards the sun
  float toSun = max(dot(ray, uSunDir), 0.0), reach = min(dist, 34.0), keep_ = 1.0;
  float lid = uMist > 0.0 ? 1.8 : 2.4; // no mist above this height, so nothing to look up there
  float cross_ = (lid - uCam.y) / (ray.y < 0.0 ? min(ray.y, -1e-4) : max(ray.y, 1e-4)), from = uCam.y > lid ? (ray.y < 0.0 ? cross_ : reach) : 0.0;
  float seg = max(0.0, (uCam.y < lid && ray.y > 0.0 ? min(reach, cross_) : reach) - from);
  vec3 mistC = uFog * 1.5 + uSunCol * (0.012 + 0.09 * pow(toSun, 5.0)), lit = vec3(0.0);
  float steps = uMist > 0.0 ? 13.0 : 7.0, soft = fract(52.9829 * fract(dot(gl_FragCoord.xy, vec2(0.06711, 0.00584)) + uTime * 3.1)); // clouds are thick: look closer, most of all near the lens
  for (float i = 0.0; i < steps && seg > 0.0 && keep_ > 0.02; i++) {
    float f = (i + (uMist > 0.0 ? soft : grain)) / steps, dt = seg / steps;
    if (uMist > 0.0) (dt *= 2.0 * f), (f *= f);
    vec3 q = uCam + ray * (from + seg * f), g = q - uGlowPos;
    float tau = 0.066 * exp(-max(q.y, 0.0) * 1.7) * smoothstep(0.25, 0.8, noise(q.xz * 0.28 + vec2(uTime * 0.05, uTime * 0.09)) * 0.7 + noise(q.xz * 0.9 - uTime * 0.07) * 0.3);
    vec3 col_ = mistC;
    if (uMist > 0.0) {
      vec2 w = q.xz + vec2(uTime * 0.1, uTime * 0.16);
      float top = uMist * (0.35 + 0.85 * noise(w * 0.55) + 0.4 * noise(w * 1.6 + q.y) + 0.14 * noise(w * 4.5 - q.y * 2.0));
      tau += 0.9 * uMist * smoothstep(0.0, 0.9, top - q.y);
      col_ = mix(mistC, mix(uFog * 0.7, vec3(0.62, 0.4, 0.46), smoothstep(0.1, 1.25, q.y)), uMist);
    }
    float a = 1.0 - exp(-tau * dt);
    lit += keep_ * a * (col_ + uGlowCol * 1.6 / (1.0 + dot(g, g) * 0.3));
    keep_ *= 1.0 - a;
  }
  c = c * keep_ + lit;

  // light shafts: smear the bright gaps away from the sun
  vec2 step_ = (uSunUv.xy - uv) / 22.0, at = uv + step_ * grain;
  float shaft = 0.0, keep = 1.0;
  for (int i = 0; i < 22; i++) {
    shaft += keep * smoothstep(0.12, 1.1, dot(textureLod(tScene, clamp(at, 0.0, 1.0), 2.5).rgb, vec3(0.333)));
    at += step_;
    keep *= 0.95;
  }
  c += uSunCol * shaft * uSunUv.z * 0.011 * (1.0 - 0.9 * uShow);
  c += (textureLod(tScene, uv, 4.0).rgb + textureLod(tScene, uv, 5.0).rgb + textureLod(tScene, uv, 6.0).rgb) * 0.05 * (1.0 - 0.7 * uShow); // glow
  return film(c);
}

void main() {
  vec2 p = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y;
  vec3 col = view(p);
  col = mix(vec3(dot(col, vec3(0.3, 0.6, 0.1))), col, 1.08);
  col *= 1.0 - 0.38 * dot(p, p) * vec3(1.0, 0.96, 0.92);
  col += (hash(gl_FragCoord.xy + fract(uTime) * 91.0) - 0.5) * 0.02;
  gl_FragColor = vec4(max(col, 0.0) * uDim, 1.0);
}`

const vert = /* glsl */ `void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }`
const rad = THREE.MathUtils.degToRad
const clamp = (x) => Math.min(1, Math.max(0, x))
const ease = (x) => { const t = clamp(x); return t * t * (3 - 2 * t) }

// the page's own words, for the planks
const WORDS = {
  about: (el) => ({ title: el.querySelector('h2').ariaLabel, paragraphs: [...el.querySelectorAll('p')].map((p) => p.textContent.trim()) }),
  cases: (el) => ({ title: el.querySelector('h2').textContent, items: [...el.querySelectorAll('a')].map((a) => ({ title: a.children[0].textContent, kind: a.children[1].textContent })) }),
  pond: (el) => [...el.querySelectorAll('li')].map((li) => ({ name: li.textContent, src: li.querySelector('img').src })),
  film: (el) => ({ title: el.querySelector('strong').textContent, meta: el.querySelector('figcaption span').textContent, film: el.querySelector('video').dataset.screen, poster: el.querySelector('video').poster }),
}
const PINS = { // page: name, element, words
  home: () => [['about', '.about-pin'], ['cases', '.cases'], ['pond', '.stack']].map(([name, q]) => [name, document.querySelector(q), WORDS[name]]),
  films: () => [...document.querySelectorAll('.film-pin')].map((el, i) => [`film${i}`, el, WORDS.film]),
}
const CHASE = { gap: 3.7, side: 0.6, up: 0.6, aim: 1.4 } // the camera behind the boat: metres back, to the side, above eye height; height it looks at
const saver = navigator.connection?.saveData // then the cinema shows stills

function Stage({ page, ad, ads, story, stories, show, shows, contacts, forest }) {
  const { gl, scene, camera, size, viewport, invalidate, setFrameloop, setDpr } = useThree()
  const hour = HOURS[page] ?? HOURS.home
  const lights = useMemo(() => {
    const sun = new THREE.DirectionalLight()
    sun.castShadow = true
    sun.shadow.mapSize.setScalar(fine ? 2048 : 1024)
    Object.assign(sun.shadow.camera, { left: -15, right: 15, top: 13, bottom: -13, near: 1, far: 60 })
    sun.shadow.bias = -0.0006
    sun.shadow.normalBias = 0.03
    const ember = new THREE.PointLight('#ff6a1c', 0, 4, 1.8) // where the wood burns
    const lamp = new THREE.PointLight('#ffc48a', 0, 9, 1.7) // the lantern of the nearest sign
    const stern = new THREE.PointLight('#ffd3a1', 0, 6, 1.6) // the lantern in the boat: it lights the rower's back
    return { sun, target: sun.target, ember, lamp, stern }
  }, [])

  const post = useMemo(() => {
    const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedIntType) })
    const material = new THREE.ShaderMaterial({
      vertexShader: vert, fragmentShader: frag, depthTest: false, depthWrite: false,
      uniforms: {
        tScene: { value: target.texture }, tDepth: { value: target.depthTexture }, uRes: { value: new THREE.Vector2(1, 1) }, uTime: wind.uTime,
        uDim: { value: 0 }, uSharp: { value: 0 }, uClose: { value: 0 }, uMist: { value: 0 }, uShow: { value: 0 }, uGlowPos: { value: new THREE.Vector3() }, uGlowCol: { value: new THREE.Color(0) },
        uInv: { value: new THREE.Matrix4() }, uCam: { value: new THREE.Vector3() }, uSunDir: wind.uSunDir, uSunCol: wind.uSunCol,
        uFog: { value: new THREE.Color() }, uSunUv: { value: new THREE.Vector3() },
      },
    })
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material)
    quad.frustumCulled = false
    return { target, u: material.uniforms, scene: new THREE.Scene().add(quad), camera: new THREE.Camera() }
  }, [])
  const live = useMemo(() => ({
    frozen: still, frames: 0, clock: 0, ptr: new THREE.Vector2(), look: new THREE.Vector2(), y: null, stops: [], glide: 0, gust: 0, touch: 0, run: 0, lead: 0, pace: 0, boat: null, chase: null, cove: null, tree: null, den: null, loft: null, zoom: 0, ad: 0, story: -1, corners: Array.from({ length: 4 }, () => new THREE.Vector3()),
    ray: new THREE.Raycaster(), hit: new THREE.Vector3(), flat: new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), v: new THREE.Vector3(), aim: new THREE.Vector3(), m: new THREE.Matrix4(), c: new THREE.Color(), q: new THREE.Quaternion(), out: new THREE.Vector3(),
  }), [])

  // the light of one hour, or part of the way (k) to another
  const setLight = useMemo(() => (a, b = a, k = 0) => {
    const mix = (out, x, y) => out.set(x).lerp(live.c.set(y), k), num = (x, y) => x + (y - x) * k
    const strength = num(a.sun[1], b.sun[1]), fog = mix(post.u.uFog.value, a.fog, b.fog)
    mix(lights.sun.color, a.sun[0], b.sun[0])
    lights.sun.intensity = strength
    wind.uSunCol.value.copy(lights.sun.color).multiplyScalar(strength / 4)
    scene.fog.color.copy(fog)
    scene.fog.density = forest.stream.material.uniforms.uDensity.value = num(a.density, b.density)
    scene.environmentIntensity = num(a.sky, b.sky)
    forest.backdrop.material.uniforms.uFog.value.copy(fog)
    forest.stream.material.uniforms.uFog.value.copy(fog)
    const air = forest.air.material.uniforms
    mix(air.uCol.value, a.air, b.air).multiplyScalar(a.fly ? 1.6 : 0.5)
    air.uFly.value = a.fly
    post.u.uMist.value = num(a.mist ?? 0, b.mist ?? 0)
  }, [scene, lights, forest, post, live])

  // the hour: swapped while the curtain covers the screen
  useEffect(() => {
    const [, , az, el] = hour.sun
    wind.uSunDir.value.set(Math.sin(rad(az)) * Math.cos(rad(el)), Math.sin(rad(el)), -Math.cos(rad(az)) * Math.cos(rad(el)))
    scene.fog ??= new THREE.FogExp2()
    scene.environment = forest.env
    setLight(hour)
    live.y = live.boat = live.chase = null
    live.run = page === 'home' && !still ? 9 : 0 // the boat rows in from this far downstream
    forest.rower.root.visible = page === 'home'
    invalidate()
  }, [hour, page, forest, scene, live, setLight, invalidate])

  // the signs of the home page and the screens of the films page, made once per screen shape from the words in the page
  const tall = size.width < size.height
  useEffect(() => {
    if (still || !PINS[page]) return
    live.stops = PINS[page]().map(([name, el, words]) => {
      const key = name + tall
      const sign = (forest.signs[key] ??= forest.signs.plant(name, words(el), tall))
      sign.root.visible = true
      return { name, el, sign, burnt: 0, links: [...el.querySelectorAll('.c-list a, .film-play')] }
    })
    document.documentElement.classList.add('carved')
    const reveal = (e) => { // tabbing to a link walks to its plank or screen
      const s = live.stops.find(({ el, links }) => links.length && el.contains(e.target))
      if (!s || s.near >= 0.9) return
      const r = s.el.getBoundingClientRect()
      lenis.scrollTo(r.top + scrollY + (r.height - innerHeight) * 0.85)
    }
    document.addEventListener('focusin', reveal)
    invalidate()
    return () => {
      document.removeEventListener('focusin', reveal)
      live.stops.forEach(({ sign }) => { sign.root.visible = false; sign.stop?.() })
      live.stops = []
      document.documentElement.classList.remove('carved')
    }
  }, [page, tall, forest, live, invalidate])

  // the UGC page: its own map, and no scrolling. The buttons of the page are laid over the frogs and their phones
  useEffect(() => {
    if (page !== 'ugc') return
    live.cove = Object.assign(forest.visit('ugc', ads, tall, invalidate), { links: [...document.querySelectorAll('.ugc-open')] })
    live.zoom = 0
    lights.ember.color.set('#ffe9d0') // the glow of the second phone
    document.documentElement.classList.add('carved')
    invalidate()
    return () => {
      forest.visit(null)
      live.cove = null
      lights.ember.color.set('#ff6a1c')
      post.u.uSharp.value = 0
      document.documentElement.classList.remove('carved', 'zoomed')
    }
  }, [page, tall, forest, live, lights, post, ads, invalidate])
  useEffect(() => { // an ad was opened (its phone comes up to the lens) or closed
    if (ad >= 0) (live.ad = ad), live.cove?.phones[ad].restart()
    live.open = ad >= 0
    invalidate()
  }, [ad, live, invalidate])

  // the Stories page: its own map as well. The buttons of the page are laid over the books on the shelf
  useEffect(() => {
    if (page !== 'stories' || still) return
    const el = document.querySelector('.climb')
    live.tree = Object.assign(forest.visit('stories', stories, tall, invalidate), { el, links: [...el.querySelectorAll('.shelf-book')] })
    lights.ember.distance = 5
    document.documentElement.classList.add('carved')
    const reveal = (e) => { // tabbing to a book climbs up to it
      if (live.tree.links.includes(e.target) && live.tree.near < 0.95) lenis.scrollTo(el.offsetTop + el.offsetHeight - innerHeight)
    }
    document.addEventListener('focusin', reveal)
    invalidate()
    return () => {
      document.removeEventListener('focusin', reveal)
      forest.visit(null)
      live.tree = null
      lights.ember.distance = 4
      post.u.uSharp.value = 0
      document.documentElement.classList.remove('carved', 'zoomed')
    }
  }, [page, tall, forest, live, lights, post, stories, invalidate])
  useEffect(() => {
    live.story = story
    invalidate()
  }, [story, live, invalidate])

  useEffect(() => { // what is on television. Before the next effect: that one starts with it
    live.show = show
    live.den?.tune(show)
    invalidate()
  }, [show, live, invalidate])

  // the Work page: its own map too. The buttons of the page are laid over the picture and the thumbnails on the television
  useEffect(() => {
    if (page !== 'work' || still) return
    const el = document.querySelector('.den')
    live.den = Object.assign(forest.visit('work', shows, tall, invalidate), { el, links: [el.querySelector('.den-tv'), ...el.querySelectorAll('.den-thumb')], near: 0 })
    live.den.tune(live.show, true)
    lights.ember.distance = lights.stern.distance = 6
    document.documentElement.classList.add('carved')
    const reveal = (e) => { // tabbing to the television flies up to it
      if (el.contains(e.target) && live.den.near < 0.95) lenis.scrollTo(el.offsetTop + el.offsetHeight - innerHeight)
    }
    document.addEventListener('focusin', reveal)
    invalidate()
    return () => {
      document.removeEventListener('focusin', reveal)
      forest.visit(null)
      live.den = null
      lights.ember.distance = 4
      lights.ember.color.set('#ff6a1c')
      lights.stern.color.set('#ffd3a1')
      post.u.uSharp.value = 0
      document.documentElement.classList.remove('carved')
    }
  }, [page, tall, forest, live, lights, post, shows, invalidate])

  // the Contact page: no scrolling. Its links are laid over the pigeons
  useEffect(() => {
    if (page !== 'contact') return
    live.loft = Object.assign(forest.visit('contact', contacts, tall, invalidate), { links: [...document.querySelectorAll('.post-bird')], head: document.querySelector('.post-head'), foot: document.querySelector('.footer') })
    const redraw = () => invalidate() // a static frame shows the chosen pigeon too
    for (const a of live.loft.links) a.onpointerenter = a.onpointerleave = a.onfocus = a.onblur = redraw
    lights.ember.distance = 7
    document.documentElement.classList.add('carved')
    invalidate()
    return () => {
      forest.visit(null)
      live.loft = null
      lights.ember.distance = 4
      post.u.uSharp.value = 0
      document.documentElement.classList.remove('carved')
    }
  }, [page, tall, forest, live, lights, post, contacts, invalidate])

  if (import.meta.env.DEV) window.__forest = { gl, scene, camera, forest, live, lights, post, wind, CHASE } // for tuning in the console

  useEffect(() => {
    if (still || !fine) return
    const move = (e) => {
      const x = (e.clientX / innerWidth) * 2 - 1, y = 1 - (e.clientY / innerHeight) * 2
      live.touch = Math.min(1, live.touch + Math.hypot(x - live.ptr.x, y - live.ptr.y) * 2.5)
      live.ptr.set(x, y)
    }
    addEventListener('pointermove', move, { passive: true })
    return () => removeEventListener('pointermove', move)
  }, [live])

  // slow devices sit on a static frame: redraw it while scrolling so the walk still happens
  useEffect(() => {
    if (still) return
    const redraw = () => live.frozen && invalidate()
    addEventListener('scroll', redraw, { passive: true })
    return () => removeEventListener('scroll', redraw)
  }, [live, invalidate])

  // static frame: redraw on resize, page change and story open
  useEffect(() => {
    post.target.setSize(Math.round(size.width * viewport.dpr), Math.round(size.height * viewport.dpr))
    camera.near = 0.15
    camera.far = 130
    camera.layers.enable(1)
    camera.userData.fov = size.width < size.height ? 58 : 44
    invalidate()
    const mo = new MutationObserver(() => invalidate())
    mo.observe(document.body, { attributes: true, attributeFilter: ['data-story'] })
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
    return () => mo.disconnect()
  }, [size, viewport.dpr, page, camera, post, invalidate])

  useFrame((_, dt) => {
    if (live.shown === size && document.querySelector('.ladder[open]')) return // blurred behind the menu: the last picture stays
    live.shown = size
    const real = Math.min(dt, 0.5)
    dt = Math.min(dt, 0.1)
    const { u } = post
    const e = (r) => (live.frozen ? 1 : 1 - Math.exp(-dt * r))
    const ready = document.documentElement.classList.contains('ready')
    u.uRes.value.set(gl.domElement.width, gl.domElement.height)
    u.uDim.value += ((document.body.dataset.story === 'open' ? 0.35 : ready ? 1 : 0) - u.uDim.value) * e(2.4)

    if (!live.frozen) {
      wind.uTime.value = (wind.uTime.value + dt) % 3600
      // too slow for full quality: first drop the resolution, then settle for a frame that only moves with the scroll
      // (only judged while the window has focus: browsers slow covered windows down on purpose)
      if (document.hasFocus()) live.clock += dt
      else live.clock = live.frames = 0
      if (live.clock > 1) live.frames++
      if (live.clock >= 3.5) {
        const fps = live.frames / 2.5
        if (fps < 45 && !live.checked) (live.checked = true), (live.clock = live.frames = 0), setDpr(1)
        else if (fps < 24) (live.frozen = true), setFrameloop('demand')
        else live.clock = live.frames = 0
      }
    }
    const t = wind.uTime.value

    // wind: a breath of its own, more with scroll speed, a gust on every page change
    if (pulse.kick) (live.gust = live.frozen ? 0 : 1.5), (live.glide = live.frozen ? 0 : 1), (pulse.kick = 0)
    live.gust += (Math.abs(pulse.vel) * 1.6 - live.gust) * e(1.1)
    wind.uGust.value = live.gust
    live.glide += (0 - live.glide) * e(1.5) // the camera glides in as the curtain lifts

    // the walk: scroll moves us upstream, with the sway of a hand-held camera
    const H = size.height
    live.y = live.y === null ? scrollY : live.y + (scrollY - live.y) * e(4)
    const { y, stops } = live
    let walked = hour.at + (still ? 0 : (y / H) * 2.7) + t * 0.05 // other pages: steady, with a slow drift
    if (stops.length) { // home: from sign to sign, standing still while each one is pinned
      const half = Math.tan(rad(camera.userData.fov / 2))
      let from = [0, hour.at]
      walked = null
      for (const s of stops) {
        const r = s.el.getBoundingClientRect()
        const start = r.top + scrollY, end = start + r.height - H
        const [w, h] = s.sign.span
        s.back = Math.max(h / 2 / half / 0.88, w / 2 / half / camera.aspect / 0.93) // far enough to see all of it
        const last = s === stops.at(-1) // the walk ends here
        if (s.sign.foot !== undefined) { // fill the space between the heading or the menu bar and the bottom, or the footer once it is there
          const foot = Math.max(s.sign.foot, last ? H - document.querySelector('.footer').getBoundingClientRect().top + 14 : 0)
          const title = s.sign.over ? s.el.firstElementChild : document.querySelector('.topbar'), head = parseFloat(getComputedStyle(title).top) + title.offsetHeight
          s.back = Math.max(s.back, h / 2 / half / 0.97 / (1 - (head + foot) / H))
          s.shift = ((head - foot) / H) * half * s.back
        }
        s.near = ease((y - start) / H / 1.15 + 1) * (last ? 1 : 1 - ease((y - end) / H / (s.sign.leave ?? 0.9)))
        s.away = (y - end) / H
        s.burnt = s.name === 'cases' || s.sign.run ? 1 : s.sign.over ? clamp((y - start) / H + 0.45) : clamp((y - start + H * 0.12) / (end - start) / 0.78) // Case studies and films: already written
        const stand = -(s.sign.at.z + s.sign.dir.z * s.back)
        if (walked === null && y < end) {
          const k = clamp((y - from[0]) / (start - from[0]))
          walked = from[1] + (stand - from[1]) * (from[0] ? ease(k) : k * (1.5 - 0.5 * k * k))
        }
        from = [end, stand]
      }
      walked ??= from[1] + (y - from[0]) / H * 4
    }
    const afloat = forest.rower.root.visible
    if (ready) live.run *= live.frozen ? 0 : Math.exp(-dt * 0.42)
    walked -= live.run
    live.look.lerp(live.ptr, e(2))
    const { x: lx, y: ly } = live.look
    const z = -walked + live.glide * 5
    const cinema = !!stops[0]?.sign.run
    let high = 0 // films: on the way to the second screen the clouds rise, and so do we
    if (cinema) {
      const [a, b] = stops
      if (b) high = ease((a.away * H / (b.el.getBoundingClientRect().top + scrollY - (y - a.away * H))) * 1.7 - 0.6)
      setLight(hour, HOURS.cloudline, high)
    }
    camera.position.set(streamX(z) * 0.85 + Math.sin(t * 0.31) * 0.06 + lx * 0.3, 1.02 + live.glide * 1.3 + Math.sin(t * 0.47) * 0.03 + ly * 0.12, z)
    camera.position.y += high * 0.95
    live.aim.set(streamX(z - 8) * 0.8 + lx * 1.1, 1.42 + live.glide * 0.5 + ly * 0.35, z - 8)
    if (afloat) { // behind the boat: it pulls ahead on a stroke or a fast scroll, and the camera catches up
      const near = Math.max(0, ...stops.map((s) => s.near)), pond = stops.at(-1)
      live.lead += (Math.max(-0.5, Math.min(1.1, live.pace * 0.22)) - live.lead) * e(1.4)
      let bz = -walked - CHASE.gap - live.lead - 1.8 * near // at a sign it waits a little further on
      if (pond) bz = Math.max(bz, pond.sign.at.z + Math.tan(rad(camera.userData.fov / 2)) * pond.back + 0.7) // moors below the lily pads
      live.boat ??= bz
      const speed = live.frozen ? 0 : (live.boat - bz) / Math.max(dt, 0.001)
      live.boat = bz
      live.pace += (speed - live.pace) * e(3)
      const { root: hull, light, oars } = forest.rower, bx = streamX(bz) * 0.9
      hull.position.set(bx, 0.012 * Math.sin(t * 1.1) - 0.006, bz)
      hull.rotation.set(0.008 * Math.sin(t * 0.9) - Math.min(0.03, Math.abs(live.pace) * 0.01), Math.atan((streamX(bz + 0.6) - streamX(bz - 0.6)) * 0.75), 0.014 * Math.sin(t * 0.8 + 1))
      hull.updateMatrixWorld()
      const k = ease(y / H) // once the title has gone the boat gets the middle of the picture
      live.v.set(bx, 1.2, bz)
      live.chase ??= live.v.clone()
      live.chase.x += (bx - live.chase.x) * e(1.6)
      camera.position.x = live.chase.x * 0.7 + streamX(z) * 0.3 + CHASE.side + lx * 0.35
      camera.position.y += CHASE.up
      live.aim.set(live.chase.x + lx * 0.25, CHASE.aim - 0.25 * k + live.glide * 0.5 + ly * 0.2, Math.min(bz, z - CHASE.gap)) // past the moored boat: still ahead
      const { caught } = forest.rower.step(live.frozen ? 0 : dt, t, live.pace, near, live.hit.set(streamX(bz - 6) * 0.9 + lx * 3, 1.3 + ly * 1.5, bz - 6))
      const flow = forest.stream.material.uniforms
      flow.uBoat.value.set(bx, bz, hull.rotation.y, 0.5 + Math.min(0.9, Math.abs(live.pace) * 0.35))
      oars.forEach((o, i) => {
        const ring = flow.uOars.value[i]
        ring.z += dt
        if (caught) ring.copy(hull.localToWorld(live.hit.copy(o.tip))).setY(live.hit.z).setZ(0)
      })
      lights.stern.position.copy(hull.localToWorld(live.hit.set(0.5, 1.45, 2)))
      lights.stern.intensity = 3.6 * light.flame.scale.x
    } else (lights.stern.intensity = 0), (forest.stream.material.uniforms.uBoat.value.w = 0)
    if (live.cove) { // far enough back to see all the frogs
      const { seats } = live.cove, half = Math.tan(rad(camera.userData.fov / 2))
      const back = tall ? 0 : Math.max(0, 2.75 / (half * camera.aspect) - 4.5)
      camera.position.set(lx * 0.22 + Math.sin(t * 0.31) * 0.03, (tall ? 3.1 : 1.75) + live.glide * 0.8 + ly * 0.1 + back * 0.12, back)
      live.aim.set(lx * 0.1, tall ? 0.95 : 0.98, tall ? -6 : seats[0][1] - 1.2)
      live.cove.step(live.frozen ? 0 : dt, t, {
        hot: live.zoom ? -1 : live.cove.links.findIndex((a) => a.matches(':hover, :focus-visible')), playing: ready && !live.frozen && !saver && !document.hidden,
        eye: camera.position, px: gl.domElement.height, touch: forest.stream.material.uniforms.uTouch.value,
      })
    }
    if (live.tree) {
      const { el } = live.tree, footer = H - document.querySelector('.footer').getBoundingClientRect().top + 14
      const bar = document.querySelector('.topbar'), end = el.offsetTop + el.offsetHeight - H
      live.tree.near = live.tree.step(live.frozen ? 0 : dt, t, clamp(y / (end - H * 0.3)), { half: Math.tan(rad(camera.userData.fov / 2)), aspect: camera.aspect, head: bar.offsetTop + bar.offsetHeight + 10, foot: Math.max(20, footer), H }, camera.position, live.aim)
      const calm = 1 - 0.6 * live.tree.near
      camera.position.add(live.v.set(lx * 0.3 * calm + Math.sin(t * 0.31) * 0.03, ly * 0.12 + Math.sin(t * 0.47) * 0.02 + live.glide * 0.8, 0))
    }
    if (live.den) {
      const { den } = live, { el } = den, footer = H - document.querySelector('.footer').getBoundingClientRect().top + 14
      const bar = document.querySelector('.topbar'), k = clamp(y / (el.offsetTop + el.offsetHeight - H * 1.3))
      den.near = den.step(live.frozen ? 0 : dt, t, k, { half: Math.tan(rad(camera.userData.fov / 2)), aspect: camera.aspect, head: bar.offsetTop + bar.offsetHeight + 14, foot: Math.max(20, footer), H }, camera.position, live.aim)
      const calm = 1 - 0.75 * den.near
      camera.position.add(live.v.set((lx * 0.2 + Math.sin(t * 0.31) * 0.025) * calm, (ly * 0.1 + Math.sin(t * 0.47) * 0.015) * calm + live.glide * 0.8, 0))
      den.in = ease((k - 0.3) / 0.16)
      setLight(hour, HOURS.den, den.in)
      live.v.copy(den.face).project(camera) // where her head was in the last picture: she looks up when the pointer comes near
      const near = live.touch > 0.02 && Math.hypot((live.v.x - live.ptr.x) * camera.aspect, live.v.y - live.ptr.y) < 0.28
      const meets = k > 0.44 && k < 0.82
      const calls = !document.querySelector('dialog[open]')
      den.on = den.watch(live.frozen ? 0 : dt, t, {
        want: ready && k > 0.12, move: calls && !live.frozen && !saver && !document.hidden, fond: meets || near ? 1 : 0,
        hot: den.links.findIndex((a, i) => i && a.matches(':hover, :focus-visible')) - 1,
      }, camera.position)
      den.links[0].dataset.pic = den.tv.page() // the button opens the picture that is on
    }
    if (live.loft) { // far enough back to see every pigeon between the title and the footer
      const { W, H: high_, mid } = live.loft, half = Math.tan(rad(camera.userData.fov / 2)), foot = H - live.loft.foot.getBoundingClientRect().top + 14, head = live.loft.head.getBoundingClientRect().bottom
      const back = Math.max(high_ / 2 / half / 0.97 / (1 - (head + foot) / H), W / 2 / half / camera.aspect), shift = ((head - foot) / H) * half * back
      camera.position.copy(mid).add({ x: lx * 0.3 + Math.sin(t * 0.31) * 0.02, y: shift + 0.1 + ly * 0.12 + Math.sin(t * 0.47) * 0.012 + live.glide * 0.6, z: back })
      live.aim.copy(mid).add({ x: 0, y: shift, z: 0 })
      live.loft.step(live.frozen ? 0 : dt, t, live.loft.links.findIndex((a) => a.matches(':hover, :focus-visible')), camera.position)
    }
    u.uClose.value = u.uSharp.value = live.loft ? 1 : 0
    let above = 0 // 1 when looking down on the pond
    for (const s of stops) { // step off the path, up to the sign
      if (s.near <= 0) continue
      const { at, dir, across, over } = s.sign, side = lx * 0.28 + Math.sin(t * 0.31) * 0.03
      live.v.copy(at).addScaledVector(dir, s.back).addScaledVector(across, side)
      live.v.y += 0.16 + ly * 0.12 + Math.sin(t * 0.47) * 0.015
      if (s.shift) live.v.addScaledVector(s.sign.up, s.shift)
      camera.position.lerp(live.v, s.near)
      live.v.copy(at)
      live.v.y += 0.17
      if (s.shift) live.v.addScaledVector(s.sign.up, s.shift)
      live.aim.lerp(live.v, s.near)
      if (over) above = s.near
      else u.uClose.value = s.near
    }
    u.uShow.value = cinema ? u.uClose.value : 0
    camera.lookAt(live.aim)
    camera.rotateZ(-lx * 0.012 + Math.sin(t * 0.23) * 0.004)
    camera.fov = camera.userData.fov + live.glide * 14 + Math.min(1, Math.abs(pulse.vel)) * 5
    if (live.cove) {
      live.zoom = clamp(live.zoom + (live.frozen ? 9 : real / 1.1) * (live.open ? 1 : -1))
      const k = ease(live.zoom), video = document.querySelector('.ad video')
      if (video) live.rect = video.getBoundingClientRect()
      if (k > 0 && live.rect) { // up to the phone, until its glass covers the page's own video exactly
        const { at, out, glass } = live.cove.phones[live.ad], r = live.rect
        const m = live.cove.H / r.height // metres per pixel
        glass.getWorldQuaternion(live.q)
        live.v.set(-(r.left + r.width / 2 - size.width / 2) * m, (r.top + r.height / 2 - H / 2) * m, 0).applyQuaternion(live.q)
        live.v.add(at).addScaledVector(out, (H * m) / 2 / Math.tan(rad(camera.userData.fov / 2)))
        camera.position.lerp(live.v, k)
        camera.quaternion.slerp(live.q, k)
        camera.fov += (camera.userData.fov - camera.fov) * k
      }
      u.uClose.value = k
      u.uSharp.value = k
      document.documentElement.classList.toggle('zoomed', live.zoom === 1)
    }
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    if (live.tree) { // the chosen book flies up until it lies exactly where the page's own book is
      const { links, near } = live.tree, spot = document.querySelector('.book-spot')
      if (spot) live.rect = spot.getBoundingClientRect()
      if (live.rect) {
        const r = live.rect, m = live.tree.BH / r.height // metres per pixel
        live.hit.set((r.left + r.width / 2 - size.width / 2) * m, -(r.top + r.height / 2 - H / 2) * m, -(H * m) / 2 / Math.tan(rad(camera.fov / 2))).applyMatrix4(camera.matrixWorld)
      }
      live.zoom = live.tree.shelf(live.frozen ? 1 : real, { hot: links.findIndex((a) => a.matches(':hover, :focus-visible')), open: live.story, still: live.frozen, gone: document.querySelector('.book.here') }, camera, live.hit)
      const k = ease(live.zoom)
      u.uClose.value = Math.max(k, 0.5 * near)
      u.uSharp.value = Math.max(k, near)
      document.documentElement.classList.toggle('zoomed', live.zoom === 1)
    }
    if (live.den) u.uClose.value = u.uSharp.value = u.uShow.value = live.den.in
    forest.follow(camera.position)
    forest.fall.userData.step(t, live.frozen ? 0 : dt, camera.position, live.gust)
    forest.air.material.uniforms.uPx.value = gl.domElement.height

    // sun and its shadow window follow the walk in whole steps, so shadow edges hold still
    const sz = Math.round((z - 11 * (1 - above)) / 3) * 3
    lights.target.position.set(0, live.tree ? 4 : 0, live.tree ? 0 : sz)
    if (live.loft) lights.target.position.copy(live.loft.mid)
    if (live.den) lights.target.position.set(0, 1, 1)
    lights.sun.position.copy(wind.uSunDir.value).multiplyScalar(30).add(lights.target.position)
    // signs: burn, sparks, lantern, sway, and the page's links laid over the planks
    let lit = null
    if (cinema) { // one screen shows at a time: the one ahead of us
      const show = ready && document.body.dataset.story !== 'open', now = stops.find((s) => s.away < 0.25 || s === stops.at(-1))
      let best = -1
      for (const s of stops) {
        const on = s.sign.run(dt, t, ready && s === now, show && !live.frozen && !saver && !document.hidden)
        if (on <= best) continue
        best = on
        lights.lamp.position.set(0, s.sign.middle, 1.3)
        s.sign.root.localToWorld(lights.lamp.position)
        lights.lamp.color.copy(s.sign.colour)
        lights.lamp.intensity = 26 * on
        lights.lamp.distance = 20
        u.uGlowPos.value.copy(lights.lamp.position)
        u.uGlowCol.value.copy(s.sign.colour).multiplyScalar(on)
      }
    } else {
      lights.lamp.color.set('#ffc48a')
      lights.lamp.distance = 9
      u.uGlowCol.value.set(0)
    }
    for (const s of stops) {
      const { sign } = s, { root, lit: lamp } = sign, fire = forest.signs.fire
      if (sign.over) {
        if (Math.abs(sign.at.z - z) < 30) sign.step(t, s.burnt, forest.stream.material.uniforms.uTouch.value)
        continue
      }
      sign.burn(s.burnt)
      if (sign.swing) sign.swing.rotation.set(Math.sin(t * 0.9) * 0.006, 0, Math.sin(t * 0.8) * 0.009 + live.gust * 0.02 * Math.sin(t * 2.1))
      if (lamp) lamp.group.rotation.set(Math.sin(t * 1.1) * 0.03, 0, Math.sin(t * 0.9 + 1) * 0.04 + live.gust * 0.08 * Math.sin(t * 2.6))
      if (!lit || Math.abs(sign.at.z - z) < Math.abs(lit.at.z - z)) {
        lit = sign
        root.updateWorldMatrix(true, true)
        if (lamp) {
          const flick = 0.88 + 0.08 * Math.sin(t * 11) * Math.sin(t * 7.3) + 0.04 * Math.sin(t * 23)
          lamp.flame.scale.setScalar(flick)
          lights.lamp.position.copy(root.localToWorld(live.v.copy(lamp.group.position).add({ x: -0.05, y: 0.15, z: 0.45 })))
          lights.lamp.intensity = 3.6 * flick
        }
        const burning = s.burnt > 0.001 && s.burnt < 0.72
        sign.ember(s.burnt, live.v).z = 0.05
        if (fire.parent !== root) root.add(fire)
        fire.material.uniforms.uPx.value = gl.domElement.height
        fire.userData.step(live.frozen ? 0 : dt, live.v, burning ? 7 + 500 * Math.abs(s.burnt - (s.was ?? 0)) : 0)
        s.was = s.burnt
        live.v.z = 0.22
        lights.ember.position.copy(root.localToWorld(live.v))
        lights.ember.intensity += ((burning ? 0.5 * (0.8 + 0.2 * Math.sin(t * 17)) : 0) - lights.ember.intensity) * e(6)
      }
      if (!s.links.length) continue
      const top = s.el.firstElementChild.getBoundingClientRect().top
      s.links.forEach((a, i) => {
        const { mesh, w, h, uHot } = sign.links[i]
        uHot.value += ((a.matches(':hover, :focus-visible') ? 1 : 0) - uHot.value) * e(9)
        let l = Infinity, r = -Infinity, up = Infinity, low = -Infinity
        for (const sx of [-0.5, 0.5]) for (const sy of [-0.5, 0.5]) {
          const p = mesh.localToWorld(live.v.set(sx * w, sy * h, 0)).project(camera)
          const px = (p.x * 0.5 + 0.5) * size.width, py = (0.5 - p.y * 0.5) * H
          ;(l = Math.min(l, px)), (r = Math.max(r, px)), (up = Math.min(up, py)), (low = Math.max(low, py))
        }
        Object.assign(a.style, { left: `${l}px`, top: `${up - top}px`, width: `${r - l}px`, height: `${low - up}px`, opacity: ease(s.near * 4 - 3), pointerEvents: s.near > 0.7 ? 'auto' : 'none' })
      })
    }
    if (!lit) lights.lamp.intensity = lights.ember.intensity = 0
    if (live.cove) {
      const { phones, links, H: tallness } = live.cove
      ;[lights.lamp, lights.ember, lights.stern].forEach((l, i) => { // the phones light their frogs
        l.position.copy(phones[i].at).addScaledVector(phones[i].out, 0.3)
        l.intensity = 0.9
      })
      lights.lamp.color.set('#ffe9d0')
      lights.lamp.distance = 4
      links.forEach((a, i) => { // over frog and phone; --x: where the phone is
        const { raft, side } = phones[i]
        let l = Infinity, r = -Infinity, up = Infinity, low = -Infinity
        for (const x of [side * 1.02, -side * 0.72]) for (const y of [0, tallness + 0.12]) {
          const p = raft.localToWorld(live.v.set(x, y, 0)).project(camera), px = (p.x * 0.5 + 0.5) * size.width, py = (0.5 - p.y * 0.5) * H
          ;(l = Math.min(l, px)), (r = Math.max(r, px)), (up = Math.min(up, py)), (low = Math.max(low, py))
        }
        const c = (live.v.copy(phones[i].at).project(camera).x * 0.5 + 0.5) * size.width
        Object.assign(a.style, { left: `${l}px`, top: `${up}px`, width: `${r - l}px`, height: `${low - up}px`, opacity: live.zoom ? 0 : 1 })
        a.style.setProperty('--x', `${c - l}px`)
      })
    }
    if (live.tree) {
      const { tree } = live, stage = tree.el.firstElementChild.getBoundingClientRect(), flick = tree.flame.scale.x
      lights.lamp.position.copy(tree.lamp) // over the shelf
      lights.lamp.color.set('#ffc488')
      lights.lamp.distance = 9
      lights.lamp.intensity = 5
      lights.ember.position.copy(tree.door).add({ x: -0.1, y: 0.05, z: 0.3 })
      lights.ember.color.set('#ffb469')
      lights.ember.intensity = 3.2 * flick
      lights.stern.position.copy(tree.spot).addScaledVector(tree.normal, 0.9).add({ x: 0, y: 0.55, z: 0 }) // keeps the squirrel in sight
      lights.stern.intensity = 2.2 * (1 - 0.8 * tree.near)
      tree.links.forEach((a, i) => {
        let l = Infinity, r = -Infinity, up = Infinity, low = -Infinity
        for (const c of live.zoom ? [] : tree.corners(i, live.corners)) {
          const p = c.project(camera), px = (p.x * 0.5 + 0.5) * size.width, py = (0.5 - p.y * 0.5) * H
          ;(l = Math.min(l, px)), (r = Math.max(r, px)), (up = Math.min(up, py)), (low = Math.max(low, py))
        }
        a.style.pointerEvents = tree.near > 0.9 ? 'auto' : 'none'
        if (!live.zoom) Object.assign(a.style, { left: `${l - stage.left}px`, top: `${up - stage.top}px`, width: `${r - l}px`, height: `${low - up}px` })
      })
    }

    if (live.den) {
      const { den } = live, stage = den.el.firstElementChild.getBoundingClientRect(), flick = den.flame.scale.x
      lights.lamp.position.copy(den.glow) // the lamp in the corner
      lights.lamp.color.set('#ffcb96')
      lights.lamp.distance = 9
      lights.lamp.intensity = 14 - 8 * den.in // seen from the dark outside it is brighter
      lights.ember.position.copy(den.light) // the television
      lights.ember.color.copy(den.colour)
      lights.ember.intensity = 9 * den.on
      lights.stern.position.copy(den.door).add({ x: 0.05, y: 0.1, z: 0.35 }) // the lantern at the door; indoors a soft light over the couch
      if (den.in > 0.5) lights.stern.position.copy(den.face).add({ x: 0.5, y: 1.3, z: 0.5 })
      lights.stern.color.set('#ffb469')
      lights.stern.intensity = (den.in > 0.5 ? 1.5 : 3.4 * flick) * Math.abs(den.in * 2 - 1)
      den.links.forEach((a, i) => {
        let l = Infinity, r = -Infinity, up = Infinity, low = -Infinity
        for (const c of den.corners(i, live.corners)) {
          const p = c.project(camera), px = (p.x * 0.5 + 0.5) * size.width, py = (0.5 - p.y * 0.5) * H
          ;(l = Math.min(l, px)), (r = Math.max(r, px)), (up = Math.min(up, py)), (low = Math.max(low, py))
        }
        Object.assign(a.style, { left: `${l - stage.left}px`, top: `${up - stage.top}px`, width: `${r - l}px`, height: `${low - up}px`, opacity: ease(den.near * 3 - 2), pointerEvents: den.near > 0.9 ? 'auto' : 'none' })
      })
    }
    if (live.loft) {
      const { mid, links, corners } = live.loft
      lights.lamp.position.copy(mid).add({ x: -1.6, y: 1.1, z: 2.3 }) // warm from the left, cool from the right
      lights.lamp.color.set('#ffcf9a')
      lights.lamp.distance = 9
      lights.lamp.intensity = 13
      lights.ember.position.copy(mid).add({ x: 2.2, y: 0.4, z: 2 })
      lights.ember.color.set('#a9bdf0')
      lights.ember.intensity = 6
      links.forEach((a, i) => {
        let l = Infinity, r = -Infinity, up = Infinity, low = -Infinity
        for (const c of corners(i, live.corners)) {
          const p = c.project(camera), px = (p.x * 0.5 + 0.5) * size.width, py = (0.5 - p.y * 0.5) * H
          ;(l = Math.min(l, px)), (r = Math.max(r, px)), (up = Math.min(up, py)), (low = Math.max(low, py))
        }
        Object.assign(a.style, { left: `${l}px`, top: `${up}px`, width: `${r - l}px`, height: `${low - up}px` })
      })
    }

    // the cursor touches the water
    live.touch *= Math.exp(-dt * 0.9)
    live.ray.setFromCamera(live.look, camera)
    const touch = forest.stream.material.uniforms.uTouch.value
    if (live.ray.ray.intersectPlane(live.flat, live.hit)) touch.set(live.hit.x, live.hit.z, live.touch, 0)
    else touch.z = 0

    const s = live.v.copy(wind.uSunDir.value).multiplyScalar(90).add(camera.position).project(camera)
    u.uSunUv.value.set(s.x * 0.5 + 0.5, s.y * 0.5 + 0.5, Math.max(0, wind.uSunDir.value.dot(camera.getWorldDirection(live.hit))))
    u.uInv.value.copy(live.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).invert())
    u.uCam.value.copy(camera.position)

    // the shadows and the reflection each draw the forest again: take turns, one of them per frame
    live.turn = !live.turn
    gl.shadowMap.autoUpdate = false
    gl.shadowMap.needsUpdate = live.frozen || live.turn
    forest.stream.userData.skip = !live.frozen && live.turn
    gl.setRenderTarget(post.target)
    gl.render(scene, camera)
    gl.setRenderTarget(null)
    gl.render(post.scene, post.camera)
  }, 1) // priority 1: this component does the rendering

  return (
    <>
      <primitive object={forest.root} />
      {Object.entries(lights).map(([k, l]) => <primitive key={k} object={l} />)}
    </>
  )
}

// start loading as soon as this chunk arrives; the intro counter follows along
THREE.DefaultLoadingManager.onProgress = (_, done, total) => (world.progress = done / total)
world.progress = 0
const fonts = Promise.all(['40px Michroma', '700 40px Manrope', ...FONTS].map((f) => document.fonts.load(f))).catch(() => {}) // to write on the signs
const planted = buildForest({ lite: !fine }).then((f) => fonts.then(() => f))
world.ready = planted.then(() => new Promise((r) => setTimeout(r, 500)), () => {}) // half a second to compile and draw

export default function Forest({ page, ad, ads, story, stories, show, shows, contacts }) {
  const [forest, setForest] = useState(null)
  useEffect(() => void planted.then(setForest, (err) => console.error('Forest did not load', err)), [])
  return (
    <div className="scene" aria-hidden="true">
      <Canvas shadows="percentage" frameloop={still ? 'demand' : 'always'} dpr={[1, 1.5]} gl={{ antialias: false, alpha: false, powerPreference: 'high-performance' }}>
        {forest && <Stage page={page} ad={ad} ads={ads} story={story} stories={stories} show={show} shows={shows} contacts={contacts} forest={forest} />}
      </Canvas>
    </div>
  )
}
