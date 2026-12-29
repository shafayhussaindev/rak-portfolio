import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import { ShaderMaterial, Vector2, Vector3 } from 'three'

// Film-strip backdrop: a projector warming up. Warm light leaks breathe in from the edges, tinted per page,
// over grain, lamp flicker, the odd scratch, and sprocket holes down both edges that advance with scroll.
// Dims while a story is open (body[data-story]).

const still = matchMedia('(prefers-reduced-motion: reduce)').matches
const fine = matchMedia('(pointer: fine)').matches

// [main leak, second leak] per page
const TINT = {
  home: [[1.0, 0.45, 0.12], [0.9, 0.15, 0.45]],
  films: [[1.0, 0.5, 0.1], [0.85, 0.12, 0.06]],
  ugc: [[1.0, 0.2, 0.6], [0.55, 0.2, 1.0]],
  stories: [[0.1, 0.75, 0.7], [0.2, 0.35, 1.0]],
  work: [[0.6, 0.25, 1.0], [1.0, 0.2, 0.55]],
  gallery: [[1.0, 0.28, 0.2], [1.0, 0.6, 0.15]],
  contact: [[0.2, 0.8, 1.0], [0.6, 0.25, 1.0]],
}

const frag = /* glsl */ `
precision highp float;
uniform vec2 uRes;
uniform float uTime;
uniform float uScroll; // in viewport heights
uniform vec3 uTint;
uniform vec3 uTint2;
uniform float uDim;
uniform vec2 uPtr;    // cursor, same space as p
uniform float uHover; // cursor present, eased
uniform float uHot;   // cursor over something clickable, eased
uniform float uVel;   // scroll speed, viewport heights per second, eased

float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); } // no diagonal banding
float noise(float x) { float i = floor(x), f = fract(x); return mix(hash(vec2(i, 0.0)), hash(vec2(i + 1.0, 0.0)), f * f * (3.0 - 2.0 * f)); }
float leak(vec2 p, vec2 c, vec2 r) { vec2 d = (p - c) / r; return exp(-dot(d, d)); }

void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  vec2 p = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y;
  float hw = 0.5 * uRes.x / uRes.y;
  float t = uTime, s = uScroll;
  float speed = min(abs(uVel), 3.0);
  float rush = min(speed, 1.0);
  // gate weave: the frame shudders in the projector while film races through
  p += vec2(sin(t * 31.0), cos(t * 23.0)) * 0.0025 * rush;
  vec3 col = vec3(0.024, 0.019, 0.022);

  // light leaks, drifting in from the edges and along the top; they breathe like a lamp catching the film
  float pulse = 0.75 + 0.25 * sin(t * 0.6) * sin(t * 0.37 + 1.3) + 0.35 * rush;
  float l1 = leak(p, vec2(-hw - 0.04 + 0.12 * sin(t * 0.13), 0.35 * sin(t * 0.09 + s * 1.3)), vec2(0.38, 0.65));
  float l2 = leak(p, vec2(hw + 0.06 + 0.1 * sin(t * 0.11 + 1.0), -0.3 + 0.4 * sin(t * 0.07 + 2.0 - s)), vec2(0.4, 0.55));
  float l3 = leak(p, vec2(0.3 * sin(t * 0.05 + s * 0.7), 0.6 + 0.05 * sin(t * 0.2)), vec2(0.75, 0.14));
  col += uTint * l1 * 0.45 * pulse;
  col += uTint2 * l2 * 0.38 * (1.5 - pulse);
  col += mix(uTint, vec3(1.0, 0.75, 0.45), 0.5) * l3 * 0.2;
  col += vec3(1.0, 0.86, 0.62) * (pow(l1, 6.0) * pulse + pow(l2, 6.0) * (1.5 - pulse)) * 0.22; // hot cores

  // cursor: a leak follows it like a hand in the projector beam, with an anamorphic streak;
  // both flare up over anything clickable
  float lc = leak(p, uPtr, vec2(0.3, 0.24)) * uHover;
  col += mix(uTint, vec3(1.0, 0.85, 0.6), 0.35) * lc * (0.16 + 0.26 * uHot);
  float streak = exp(-abs(p.y - uPtr.y) * 140.0) * exp(-abs(p.x - uPtr.x) * 1.6) * uHover;
  col += mix(uTint2, vec3(0.6, 0.75, 1.0), 0.5) * streak * (0.05 + 0.2 * uHot);
  col += vec3(1.0, 0.9, 0.75) * pow(lc, 8.0) * uHot * 0.35;

  // film border with sprocket holes down both edges, advancing as you scroll
  float sw = 0.05 * min(1.0, hw / 0.6);
  float ex = hw - abs(p.x);
  float border = 1.0 - smoothstep(sw * 1.7, sw * 1.7 + 0.004, ex);
  float pitch = 0.095;
  float y = p.y + s * 0.9 + t * 0.015;
  vec2 q = vec2(ex - sw * 0.85, (fract(y / pitch) - 0.5) * pitch);
  vec2 b = abs(q) - vec2(sw * 0.28, pitch * (0.22 + 0.2 * speed)); // holes smear when film races
  float hole = 1.0 - smoothstep(0.0, 0.003, length(max(b, 0.0)) - 0.006);
  col = mix(col, col * 0.35, border * 0.7);
  col += vec3(0.95, 0.85, 0.72) * hole * (0.05 + 0.25 * (l1 + l2) + 0.5 * leak(p, uPtr, vec2(0.25, 0.3)) * uHover) / (1.0 + speed);

  // frame line: the bar between frames slips through the gate while scrolling
  float fl = abs(fract((p.y + s * 1.2) / 1.15) - 0.5) * 1.15;
  float bar = 1.0 - smoothstep(0.012, 0.022, fl);
  col = mix(col, col * 0.15, bar * 0.8 * rush);
  col += vec3(1.0, 0.8, 0.55) * (1.0 - smoothstep(0.0, 0.004, abs(fl - 0.022))) * 0.12 * rush;

  // projector: lamp flicker, a stray scratch now and then, grain at 24 fps
  float fr = floor(t * 24.0);
  float beat = floor(t * 2.5);
  for (int i = 0; i < 2; i++) {
    float fi = float(i);
    float on = step(0.72, hash(vec2(beat, fi + 4.0)));
    float x = hash(vec2(beat + fi * 9.0, 3.0)) + 0.003 * sin(t * 40.0 + fi);
    col += on * (1.0 - smoothstep(0.0, 1.5 / uRes.x, abs(uv.x - x))) * 0.07;
  }
  col *= 1.0 + (noise(t * 18.0) - 0.5) * (0.07 + 0.14 * rush);
  col += (hash(gl_FragCoord.xy * 0.5 + fr * vec2(17.0, 29.0)) - 0.5) * 0.05;

  // vignette keeps the centre calm
  vec2 v = p / vec2(hw, 0.5);
  col *= 1.0 - 0.3 * dot(v, v) * 0.5;
  col *= 0.55 + 0.45 * smoothstep(0.15, 0.75, abs(v.x)); // centre stays darkest
  gl_FragColor = vec4(max(col, 0.0) * uDim, 1.0);
}`

const vert = /* glsl */ `void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }`

function Leaks({ page }) {
  const { gl, size, invalidate, setFrameloop } = useThree()
  const tint = TINT[page] ?? TINT.home
  const material = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader: vert,
        fragmentShader: frag,
        depthTest: false,
        depthWrite: false,
        uniforms: {
          uRes: { value: new Vector2(1, 1) },
          uTime: { value: 7 },
          uScroll: { value: 0 },
          uTint: { value: new Vector3(...tint[0]) },
          uTint2: { value: new Vector3(...tint[1]) },
          uDim: { value: 1 },
          uPtr: { value: new Vector2(0, 0) },
          uHover: { value: 0 },
          uHot: { value: 0 },
          uVel: { value: 0 },
        },
      }),
    [], // eslint-disable-line react-hooks/exhaustive-deps -- tint eases in useFrame
  )
  const u = material.uniforms
  const live = useMemo(() => ({ frozen: still, frames: 0, clock: 0, ptr: [0, 0], hover: 0, hot: 0, lastY: scrollY }), [])

  // static frame: redraw on resize, scroll, page change and story open
  useEffect(() => {
    invalidate()
    const mo = new MutationObserver(() => invalidate())
    mo.observe(document.body, { attributes: true, attributeFilter: ['data-story'] })
    addEventListener('scroll', invalidate, { passive: true })
    return () => (mo.disconnect(), removeEventListener('scroll', invalidate))
  }, [size, page, invalidate])

  // cursor (mouse/pen only; touch just scrolls)
  useEffect(() => {
    if (still || !fine) return
    const move = (e) => {
      live.ptr = [(e.clientX - innerWidth / 2) / innerHeight, (innerHeight / 2 - e.clientY) / innerHeight]
      live.hover = 1
      live.hot = e.target.closest?.('a, button, video, .story-tile, .card, [role="button"]') ? 1 : 0
    }
    const leave = () => (live.hover = 0)
    addEventListener('pointermove', move, { passive: true })
    document.documentElement.addEventListener('pointerleave', leave)
    return () => (removeEventListener('pointermove', move), document.documentElement.removeEventListener('pointerleave', leave))
  }, [live])

  useFrame((_, dt) => {
    dt = Math.min(dt, 0.1)
    u.uRes.value.set(gl.domElement.width, gl.domElement.height)
    u.uScroll.value = scrollY / innerHeight
    const dim = document.body.dataset.story === 'open' ? 0.45 : 1
    const k = live.frozen ? 1 : Math.min(1, dt * 1.5) // colours cross-fade between pages
    u.uTint.value.lerp(new Vector3(...tint[0]), k)
    u.uTint2.value.lerp(new Vector3(...tint[1]), k)
    u.uDim.value += (dim - u.uDim.value) * (live.frozen ? 1 : Math.min(1, dt * 3))
    if (live.frozen) return
    // Devices that can't hold ~30 fps in the first seconds get the static frame instead.
    live.clock += dt
    if (live.clock > 1 && live.clock < 4) live.frames++
    if (live.clock >= 4 && !live.checked) {
      live.checked = true
      if (live.frames < 3 * 28) (live.frozen = true), setFrameloop('demand')
    }
    u.uTime.value = (u.uTime.value + dt) % 1000
    const e = (rate) => Math.min(1, dt * rate)
    const v = (scrollY - live.lastY) / innerHeight / Math.max(dt, 1e-3)
    live.lastY = scrollY
    u.uVel.value += (v - u.uVel.value) * e(6)
    u.uHover.value += (live.hover - u.uHover.value) * e(3)
    u.uHot.value += (live.hot - u.uHot.value) * e(6)
    u.uPtr.value.lerp(new Vector2(...live.ptr), e(5)) // the light trails the cursor slightly
  })

  return (
    <mesh frustumCulled={false}>
      <planeGeometry args={[2, 2]} />
      <primitive object={material} attach="material" />
    </mesh>
  )
}

export default function Film({ page }) {
  return (
    <div className="scene" aria-hidden="true">
      <Canvas frameloop={still ? 'demand' : 'always'} dpr={[1, 1.5]} gl={{ antialias: false, alpha: false }}>
        <Leaks page={page} />
      </Canvas>
    </div>
  )
}
