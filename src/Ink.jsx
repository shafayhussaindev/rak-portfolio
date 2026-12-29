import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import { ShaderMaterial, Vector2, Vector3, Vector4 } from 'three'
import { fine, pulse, still } from './motion.js'

// Ink in water: neon ink clouds blooming slowly in dark water (domain-warped noise, one full-screen shader).
// Hover: the cursor stirs the ink into a swirl, harder the faster it moves.
// Scroll does not move it. Colours change per page.
// Dims while a story is open (body[data-story]). Blooms out of black as the intro curtain lifts (html.ready),
// and gets stirred each time the curtain lifts on a new page (pulse.kick from motion.js).
// Home: molten glass gathers and sets into the About card as you scroll (--form, from index.css), refracting the ink.


// [ink, second ink] per page
const INK = {
  home: [[1.0, 0.16, 0.62], [0.12, 0.72, 1.0]],
  films: [[1.0, 0.45, 0.08], [0.9, 0.1, 0.12]],
  ugc: [[1.0, 0.2, 0.62], [0.55, 0.22, 1.0]],
  stories: [[0.05, 0.8, 0.72], [0.22, 0.32, 1.0]],
  work: [[0.58, 0.24, 1.0], [1.0, 0.18, 0.5]],
  gallery: [[1.0, 0.25, 0.22], [1.0, 0.65, 0.12]],
  contact: [[0.16, 0.82, 1.0], [0.6, 0.26, 1.0]],
}

const frag = /* glsl */ `
precision highp float;
uniform vec2 uRes;
uniform float uTime;
uniform vec2 uPtr;
uniform float uHover;
uniform float uStir;
uniform vec3 uA;
uniform vec3 uB;
uniform float uDim;
uniform vec4 uBox;   // About card: centre, half size (same space as p)
uniform float uRad;  // its corner radius
uniform float uForm; // 0 nothing yet, 1 set (the CSS card has taken over)

float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p) {
  float s = 0.0, a = 0.5;
  mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
  for (int i = 0; i < 5; i++) { s += a * noise(p); p = m * p; a *= 0.5; }
  return s;
}
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }

float smin(float a, float b, float k) { float h = max(k - abs(a - b), 0.0) / k; return min(a, b) - h * h * k * 0.25; }

// signed distance to the glass: gobs gather, spread into a slab, drip, then square off into the card
float melt(vec2 p) {
  p -= uBox.xy;
  float s = min(uBox.z, uBox.w);
  float loose = 1.0 - smoothstep(0.55, 0.9, uForm);
  p += loose * 0.3 * s * (vec2(noise(p * 1.6 / s + uTime * 0.3), noise(p * 1.6 / s + 7.0 - uTime * 0.25)) - 0.5);
  float k = s * 0.45 * loose * smoothstep(0.0, 0.2, uForm) + 0.0005;

  vec2 h = uBox.zw * vec2(smoothstep(0.15, 0.72, uForm), smoothstep(0.2, 0.86, uForm));
  float r = mix(min(h.x, h.y), min(uRad, min(h.x, h.y)), smoothstep(0.55, 0.9, uForm));
  vec2 b = abs(p) - h + r;
  float d = length(max(b, 0.0)) + min(max(b.x, b.y), 0.0) - r - s * 0.16 * loose * smoothstep(0.1, 0.3, uForm) + 0.1 * (1.0 - smoothstep(0.0, 0.2, uForm));

  float gather = smoothstep(0.05, 0.6, uForm);
  for (int i = 0; i < 5; i++) {
    float fi = float(i);
    vec2 at = vec2(fi * 0.5 - 1.0, sin(fi * 2.4 + 0.8)) * mix(uBox.zw * vec2(0.95, 1.1), uBox.zw * 0.5, gather);
    at.y += loose * 0.08 * s * sin(uTime * 0.6 + fi * 1.9);
    float rad = s * (0.2 + 0.16 * fract(fi * 0.618)) * smoothstep(0.02 * fi, 0.2 + 0.05 * fi, uForm);
    d = smin(d, length(p - at) - rad + 0.1 * (1.0 - smoothstep(0.02 * fi, 0.05 + 0.02 * fi, uForm)), k);
  }

  float drip = smoothstep(0.35, 0.58, uForm) * (1.0 - smoothstep(0.62, 0.88, uForm));
  for (int i = 0; i < 2; i++) {
    float fi = float(i);
    vec2 q = p - vec2(h.x * (fi * 1.05 - 0.62), 0.0);
    float len = h.y + s * drip * (0.42 - 0.2 * fi);
    float tip = smoothstep(h.y, len + 0.001, -q.y); // thin neck, heavy drop at the end
    q.y += clamp(-q.y, 0.0, len);
    d = smin(d, length(q) - s * drip * mix(0.025, 0.065, tip), k * 0.5);
  }
  return d;
}

void main() {
  vec2 p = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y;

  // molten glass: a thick bead that thins into a flat plate; its slope bends the ink behind it
  float gs = min(uBox.z, uBox.w), gd = 1.0, depth = 0.0;
  float fade = 1.0 - smoothstep(0.82, 1.0, uForm);
  vec3 gn = vec3(0.0, 0.0, 1.0);
  bool molten = uForm > 0.0 && uForm < 1.0;
  if (molten) {
    gd = melt(p);
    if (gd < 0.0) {
      vec2 e = vec2(max(gs * 0.09 * fade, 1.5 / uRes.y), 0.0); // wide sample: rounds off the ridge where edges meet
      vec2 g = vec2(melt(p + e.xy) - melt(p - e.xy), melt(p + e.yx) - melt(p - e.yx)) / (2.0 * e.x);
      depth = clamp(-gd / (gs * mix(0.5, 0.1, smoothstep(0.5, 0.95, uForm))), 0.0, 1.0);
      float slope = (1.0 - depth) * (1.0 - depth);
      gn = normalize(vec3(g * slope * 1.8, 1.0 - 0.8 * slope));
      p -= g * slope * gs * 0.7 * fade;
    }
  }
  float hw = 0.5 * uRes.x / uRes.y;
  float t = uTime * 0.05;

  // cursor stirs: a swirl around the pointer, stronger while it moves
  vec2 q = p * 1.7;
  vec2 c = uPtr * 1.7;
  vec2 d = q - c;
  float r2 = dot(d, d);
  q = c + rot(uHover * (0.7 + 2.4 * uStir) * exp(-r2 * 2.2)) * d;

  float churn = 1.0;
  vec2 a = vec2(fbm(q + t), fbm(q + vec2(5.2, 1.3) - t));
  vec2 b = vec2(fbm(q + 3.0 * a + vec2(1.7, 9.2) + 1.6 * t * churn), fbm(q + 3.0 * a + vec2(8.3, 2.8) - 1.2 * t * churn));
  float f = fbm(q + 3.2 * b);

  vec3 water = vec3(0.012, 0.01, 0.02);
  float body = smoothstep(0.42, 0.92, f);          // the ink clouds
  float mixer = smoothstep(0.38, 0.62, b.y);         // which ink dominates: roughly half each
  vec3 ink = mix(uA, uB, mixer);
  vec3 col = mix(water, ink * 1.1, body * body);
  col += mix(uB, uA, mixer) * smoothstep(0.62, 0.9, b.x) * smoothstep(0.4, 0.8, f) * 0.35; // folded filaments
  col += vec3(1.0, 0.92, 0.85) * pow(smoothstep(0.7, 1.0, f), 3.0) * 0.25;                // hot cores
  col += ink * exp(-r2 * 4.0) * uHover * (0.06 + 0.14 * uStir);                         // glow where you stir

  // centre stays calmer so text reads; soft vignette; fine grain against banding
  float edge = abs(p.x) / hw;
  col *= mix(0.55, 1.0, smoothstep(0.1, 0.75, edge));
  col *= 1.0 - 0.35 * dot(p, p);

  if (molten) {
    float heat = 1.0 - smoothstep(0.42, 0.85, uForm);
    vec3 ember = mix(vec3(1.0, 0.22, 0.02), uA, 0.12);
    float veins = smoothstep(0.2, 0.7, f);
    float rim = pow(1.0 - gn.z, 3.0);
    vec3 g = col * mix(1.25, 0.55, heat * depth) + 0.02;                                 // the bent ink shows through
    g += heat * (ember * (0.12 + 0.5 * depth) + vec3(1.0, 0.55, 0.12) * depth * veins * 0.8); // glows where it is thick, dims as it cools
    g += mix(vec3(0.75, 0.9, 1.0) * 0.55, vec3(1.0, 0.42, 0.08), heat) * rim;            // bright rim
    g += pow(max(dot(gn, normalize(vec3(-0.45, 0.65, 0.6))), 0.0), 60.0);                // key highlight
    g += uB * pow(max(dot(gn, normalize(vec3(0.6, -0.55, 0.6))), 0.0), 24.0) * 0.45;     // ink-coloured kick
    col += ember * exp(-max(gd, 0.0) / gs * 5.0) * heat * smoothstep(0.0, 0.2, uForm) * 0.3; // light spilling on the ink
    col = mix(col, g, smoothstep(0.75, -0.75, gd * uRes.y) * fade);
  }
  col += (hash(gl_FragCoord.xy + fract(uTime) * 91.0) - 0.5) * 0.012;
  gl_FragColor = vec4(max(col, 0.0) * uDim, 1.0);
}`

const vert = /* glsl */ `void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }`

function Water({ page }) {
  const { gl, size, invalidate, setFrameloop } = useThree()
  const tint = INK[page] ?? INK.home
  const material = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader: vert,
        fragmentShader: frag,
        depthTest: false,
        depthWrite: false,
        uniforms: {
          uRes: { value: new Vector2(1, 1) },
          uTime: { value: 40 },
          uPtr: { value: new Vector2(0, 0) },
          uHover: { value: 0 },
          uStir: { value: 0 },
          uA: { value: new Vector3(...tint[0]) },
          uB: { value: new Vector3(...tint[1]) },
          uDim: { value: 0 },
          uBox: { value: new Vector4(0, 0, 1, 1) },
          uRad: { value: 0 },
          uForm: { value: 1 },
        },
      }),
    [], // eslint-disable-line react-hooks/exhaustive-deps -- colours ease in useFrame
  )
  const u = material.uniforms
  const live = useMemo(() => ({ frozen: still, frames: 0, clock: 0, ptr: [0, 0], hover: 0, stir: 0 }), [])

  useEffect(() => {
    if (still || !fine) return
    const move = (e) => {
      const next = [(e.clientX - innerWidth / 2) / innerHeight, (innerHeight / 2 - e.clientY) / innerHeight]
      live.stir = Math.min(1, live.stir + Math.hypot(next[0] - live.ptr[0], next[1] - live.ptr[1]) * 6)
      live.ptr = next
      live.hover = 1
    }
    const leave = () => (live.hover = 0)
    addEventListener('pointermove', move, { passive: true })
    document.documentElement.addEventListener('pointerleave', leave)
    return () => (removeEventListener('pointermove', move), document.documentElement.removeEventListener('pointerleave', leave))
  }, [live])

  // slow devices sit on a static frame: redraw it while scrolling so the glass can still form
  useEffect(() => {
    if (still) return
    const redraw = () => live.frozen && document.querySelector('.about') && invalidate()
    addEventListener('scroll', redraw, { passive: true })
    return () => removeEventListener('scroll', redraw)
  }, [live, invalidate])

  // static frame: redraw on resize, page change and story open
  useEffect(() => {
    invalidate()
    const mo = new MutationObserver(() => invalidate())
    mo.observe(document.body, { attributes: true, attributeFilter: ['data-story'] })
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
    return () => mo.disconnect()
  }, [size, page, invalidate])

  useFrame((_, dt) => {
    dt = Math.min(dt, 0.1)
    const e = (r) => (live.frozen ? 1 : Math.min(1, dt * r))
    u.uRes.value.set(gl.domElement.width, gl.domElement.height)
    u.uA.value.lerp(new Vector3(...tint[0]), e(1.2)) // inks cross-fade between pages
    u.uB.value.lerp(new Vector3(...tint[1]), e(1.2))
    const ready = document.documentElement.classList.contains('ready')
    u.uDim.value += ((document.body.dataset.story === 'open' ? 0.4 : ready ? 1 : 0) - u.uDim.value) * e(2.2)

    const about = document.querySelector('.about')
    const r = about?.getBoundingClientRect()
    u.uForm.value = r ? Number(getComputedStyle(about).getPropertyValue('--form')) : 1
    if (r) {
      const h = size.height
      u.uBox.value.set((r.left + r.width / 2 - size.width / 2) / h, (h / 2 - r.top - r.height / 2) / h, r.width / 2 / h, r.height / 2 / h)
      u.uRad.value = 22 / h
    }
    if (live.frozen) return

    // Devices that can't hold ~30 fps in the first seconds get the static frame instead.
    live.clock += dt
    if (live.clock > 1 && live.clock < 4) live.frames++
    if (live.clock >= 4 && !live.checked) {
      live.checked = true
      if (live.frames < 3 * 28) (live.frozen = true), setFrameloop('demand')
    }

    if (pulse.kick) (live.stir = Math.max(live.stir, pulse.kick)), (pulse.kick = 0)
    u.uTime.value = (u.uTime.value + dt) % 2000
    live.stir *= Math.exp(-dt * 1.2) // the swirl relaxes after you stop stirring
    u.uStir.value += (live.stir - u.uStir.value) * e(5)
    u.uHover.value += (live.hover - u.uHover.value) * e(2)
    u.uPtr.value.lerp(new Vector2(...live.ptr), e(4))
  })

  return (
    <mesh frustumCulled={false}>
      <planeGeometry args={[2, 2]} />
      <primitive object={material} attach="material" />
    </mesh>
  )
}

export default function Ink({ page }) {
  return (
    <div className="scene" aria-hidden="true">
      <Canvas frameloop={still ? 'demand' : 'always'} dpr={[1, 1.25]} gl={{ antialias: false, alpha: false }}>
        <Water page={page} />
      </Canvas>
    </div>
  )
}
