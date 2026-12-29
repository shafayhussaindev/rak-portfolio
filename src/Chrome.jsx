import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import { ShaderMaterial, Vector2 } from 'three'

// Liquid chrome backdrop: molten-silver ribbons flowing along the left and right edges, dark quiet centre.
// One full-screen fragment shader: a procedural height field (12 s seamless loop, every time term is a whole
// multiple of the loop phase), normals from its gradient, reflected into a procedural studio environment map
// (long white softboxes, faint blue-violet bounce). Dims and slows while a story is open (body[data-story]).

const still = matchMedia('(prefers-reduced-motion: reduce)').matches
const fine = matchMedia('(pointer: fine)').matches
const LOOP = 12 // seconds

const frag = /* glsl */ `
precision highp float;
uniform vec2 uRes;
uniform float uT;     // loop phase 0..1
uniform vec2 uPtr;    // pointer, same space as p
uniform float uPull;  // 0..1, eased
uniform float uDim;   // 1 normal, lower while a story is open
#define TAU 6.2831853

// x: surface height, y: how far inside the ribbon (>0 = metal)
vec2 field(vec2 p) {
  float T = uT * TAU;
  float hw = 0.5 * uRes.x / uRes.y;
  vec2 dp = uPtr - p;
  p -= dp * uPull * 0.45 * exp(-dot(dp, dp) * 9.0); // nearby metal leans toward the cursor
  float side = p.x > 0.0 ? 1.0 : 0.0;
  float ph = side * 2.1;
  float d = hw - abs(p.x); // distance from the screen edge
  float narrow = clamp(hw / 0.9, 0.42, 1.0); // portrait: keep ribbons slim so the centre stays readable
  float W = (0.26
    + 0.08 * sin(p.y * 2.1 + T + ph)
    + 0.05 * sin(p.y * 4.3 - 2.0 * T + ph * 1.7)
    + 0.04 * cos(p.y * 1.2 + T + ph * 0.5)
    + 0.03 * sin(p.y * 7.0 + 3.0 * T)) * narrow;
  float g = (W - d) / W;
  // broad folds that travel along the metal
  float F = sin(p.y * 5.0 + d * 10.0 + 1.4 * sin(T + ph) + T)
          + 0.5 * sin(p.y * 9.0 - d * 6.0 - 2.0 * T + ph);
  float h = sqrt(clamp(g, 0.0, 1.0)) * (1.0 + 0.32 * F); // rounded tube, folded
  return vec2(h, g);
}

vec3 env(vec3 r) {
  vec3 c = vec3(0.022, 0.022, 0.028) + vec3(0.14) * smoothstep(-0.3, 1.0, r.y);
  c += vec3(1.0) * smoothstep(0.07, 0.0, abs(r.y - 0.55)) * 1.5;   // long overhead softbox
  c += vec3(0.85) * smoothstep(0.045, 0.0, abs(r.y + 0.32)) * 0.7; // floor strip
  c += vec3(1.0) * smoothstep(0.05, 0.0, abs(r.x - 0.62)) * 0.9;   // vertical strip
  c += vec3(0.9) * smoothstep(0.06, 0.0, abs(r.y - 0.12)) * 0.8;   // second long softbox
  c += vec3(0.8) * smoothstep(0.05, 0.0, abs(r.x + 0.38)) * 0.6;   // left strip
  c += vec3(0.16) * (1.0 - smoothstep(0.0, 0.9, length(r.xy)));   // soft frontal fill
  c += vec3(0.42, 0.36, 0.95) * smoothstep(0.2, 0.95, -r.x) * 0.22; // blue-violet bounce
  c += vec3(0.55, 0.4, 1.0) * smoothstep(0.09, 0.0, abs(r.y + 0.72)) * 0.25;
  return c;
}

void main() {
  vec2 p = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y;
  float hw = 0.5 * uRes.x / uRes.y;
  float e = 1.5 / uRes.y;
  vec2 f = field(p);
  float hx = field(p + vec2(e, 0.0)).x;
  float hy = field(p + vec2(0.0, e)).x;
  vec3 n = normalize(vec3(-(hx - f.x) / e * 0.075, -(hy - f.x) / e * 0.075, 1.0));
  vec3 r = reflect(vec3(0.0, 0.0, -1.0), n);
  vec3 metal = env(r);
  metal *= 0.75 + 0.25 * pow(1.0 - n.z, 0.4); // darker where the metal faces us head-on
  metal = mix(metal, vec3(dot(metal, vec3(0.333))), 0.55); // mostly silver and charcoal

  float edge = abs(p.x) / hw;
  metal *= mix(0.3, 1.0, smoothstep(0.35, 0.75, edge)); // bright reflections stay away from the centre

  float alpha = smoothstep(0.0, 0.07, f.y);
  vec3 bg = vec3(0.018, 0.017, 0.024) * (1.0 - 0.4 * length(p));
  vec3 col = mix(bg, metal, alpha) * uDim;
  gl_FragColor = vec4(col, 1.0);
}`

const vert = /* glsl */ `void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }`

function Liquid() {
  const { size, gl, invalidate, setFrameloop } = useThree()
  const material = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader: vert,
        fragmentShader: frag,
        depthTest: false,
        depthWrite: false,
        uniforms: { uRes: { value: new Vector2(1, 1) }, uT: { value: 0.18 }, uPtr: { value: new Vector2(9, 9) }, uPull: { value: 0 }, uDim: { value: 1 } },
      }),
    [],
  )
  const uniforms = material.uniforms
  const live = useMemo(() => ({ phase: 0.18, speed: 1, ptr: [9, 9], pull: 0, frozen: still, frames: 0, clock: 0 }), [])

  useEffect(() => invalidate(), [size, invalidate])

  useEffect(() => {
    if (!fine || still) return
    const move = (e) => {
      live.ptr = [(e.clientX - size.width / 2) / size.height, (size.height / 2 - e.clientY) / size.height]
      live.target = 1
    }
    const leave = () => (live.target = 0)
    addEventListener('pointermove', move)
    document.addEventListener('pointerleave', leave)
    return () => {
      removeEventListener('pointermove', move)
      document.removeEventListener('pointerleave', leave)
    }
  }, [size, live])

  // Story open: re-render once so the static frame dims too.
  useEffect(() => {
    const mo = new MutationObserver(() => invalidate())
    mo.observe(document.body, { attributes: true, attributeFilter: ['data-story'] })
    return () => mo.disconnect()
  }, [invalidate])

  useFrame((_, dt) => {
    uniforms.uRes.value.set(gl.domElement.width, gl.domElement.height) // drawing-buffer pixels, like gl_FragCoord
    dt = Math.min(dt, 0.1)
    const open = document.body.dataset.story === 'open'
    const dim = open ? 0.4 : 1
    if (live.frozen) return void (uniforms.uDim.value = dim) // static frame: rendered on demand only
    uniforms.uDim.value += (dim - uniforms.uDim.value) * Math.min(1, dt * 3)
    // Devices that can't hold ~30 fps in the first seconds get the static frame instead.
    live.clock += dt
    if (live.clock > 1 && live.clock < 4) live.frames++
    if (live.clock >= 4 && !live.checked) {
      live.checked = true
      if (live.frames < 3 * 28) (live.frozen = true), setFrameloop('demand')
    }

    live.speed += ((open ? 0.3 : 1) - live.speed) * Math.min(1, dt * 2)
    live.phase = (live.phase + (dt * live.speed) / LOOP) % 1
    live.pull += ((live.target ?? 0) - live.pull) * Math.min(1, dt * 2.5)
    uniforms.uT.value = live.phase
    uniforms.uPull.value = live.pull
    uniforms.uPtr.value.set(...live.ptr)
  })

  return (
    <mesh frustumCulled={false}>
      <planeGeometry args={[2, 2]} />
      <primitive object={material} attach="material" />
    </mesh>
  )
}

export default function Chrome() {
  return (
    <div className="scene" aria-hidden="true">
      <Canvas frameloop={still ? 'demand' : 'always'} dpr={[1, 1.5]} gl={{ antialias: false, alpha: false }}>
        <Liquid />
      </Canvas>
    </div>
  )
}
