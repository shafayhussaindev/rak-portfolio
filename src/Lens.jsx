import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { buildLens, studio } from './lensModel.js'
import { PARS, readCard, SHADE, SHAPE } from './molten.js'
import { fine, pulse, still } from './motion.js'

// The site sits inside a giant cinema lens (lensModel.js), lit like a product shot.
// The iris opens as the curtain lifts (intro and every page change) and stops down and opens again with the scroll;
// the engraved focus ring turns with it. The cursor moves the camera and the key light, so the shadows travel.
// The scene renders to a texture; a last full-screen pass adds glow, grain, and the molten glass that sets into the
// About card on the home page (--form, from index.css), refracting the lens behind it.
// Dims while a story is open (body[data-story]).

// [left light, right light] per page
const TINT = {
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
uniform sampler2D tScene;
uniform vec2 uRes;
uniform float uTime;
uniform vec3 uA;
uniform vec3 uB;
uniform float uDim;
${PARS}
vec3 film(vec3 x) { // ACES fit, then sRGB
  x = clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
  return pow(x, vec3(1.0 / 2.2));
}
vec3 view(vec2 p) {
  vec2 uv = p * vec2(uRes.y / uRes.x, 1.0) + 0.5;
  vec2 ca = (uv - 0.5) * dot(p, p) * 0.0012; // slight colour fringing towards the corners
  vec3 c = vec3(texture2D(tScene, uv + ca).r, texture2D(tScene, uv).g, texture2D(tScene, uv - ca).b);
  c += (textureLod(tScene, uv, 4.0).rgb + textureLod(tScene, uv, 5.0).rgb + textureLod(tScene, uv, 6.0).rgb) * 0.05; // glow, from the mip chain
  return film(c);
}

void main() {
  vec2 p = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y;

${SHAPE}
  vec3 col = view(p);
  col *= mix(0.62, 1.0, smoothstep(0.25, 0.95, abs(p.x) * uRes.y * 2.0 / uRes.x)); // quieter behind the content column

${SHADE}
  col += (hash(gl_FragCoord.xy + fract(uTime) * 91.0) - 0.5) * 0.012;
  gl_FragColor = vec4(max(col, 0.0) * uDim, 1.0);
}`

const vert = /* glsl */ `void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }`

function Stage({ page }) {
  const { gl, scene, camera, size, viewport, invalidate, setFrameloop } = useThree()
  const tint = useMemo(() => (TINT[page] ?? TINT.home).map((c) => new THREE.Color(...c)), [page])
  const lens = useMemo(() => buildLens(), [])
  const lights = useMemo(() => {
    const key = new THREE.DirectionalLight('#fff4e8', 3.2) // the one that casts shadows
    key.castShadow = true
    key.shadow.mapSize.set(2048, 2048)
    Object.assign(key.shadow.camera, { left: -2.3, right: 2.3, top: 2.3, bottom: -2.3, near: 0.5, far: 9 })
    key.shadow.bias = -0.0006
    key.shadow.normalBias = 0.006
    key.shadow.radius = 3
    const left = new THREE.PointLight('#fff', 3, 0, 2)
    const right = new THREE.PointLight('#fff', 3, 0, 2)
    const deep = new THREE.PointLight('#fff', 1.6, 0, 2) // inside the barrel, behind the iris
    left.position.set(-2.6, -0.5, 1.7)
    right.position.set(2.6, 0.6, 1.7)
    deep.position.set(0, 0.2, -0.7)
    return { key, left, right, deep }
  }, [])

  const post = useMemo(() => {
    const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter })
    const material = new THREE.ShaderMaterial({
      vertexShader: vert, fragmentShader: frag, depthTest: false, depthWrite: false,
      uniforms: {
        tScene: { value: target.texture }, uRes: { value: new THREE.Vector2(1, 1) }, uTime: { value: 0 },
        uA: { value: new THREE.Color() }, uB: { value: new THREE.Color() }, uDim: { value: 0 },
        uBox: { value: new THREE.Vector4(0, 0, 1, 1) }, uRad: { value: 0 }, uForm: { value: 1 },
      },
    })
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material)
    quad.frustumCulled = false
    return { target, quad, u: material.uniforms, scene: new THREE.Scene().add(quad), camera: new THREE.Camera() }
  }, [])
  const live = useMemo(() => ({ frozen: still, frames: 0, clock: 0, ptr: new THREE.Vector2(), eased: new THREE.Vector2(), hole: still ? 0.9 : 0.05, turn: 0 }), [])

  // page colours: swapped while the curtain covers the screen
  useEffect(() => {
    const pm = new THREE.PMREMGenerator(gl)
    const env = pm.fromScene(studio(...tint), 0.015).texture
    scene.environment = env
    scene.environmentIntensity = 0.75
    lights.left.color.copy(tint[0])
    lights.right.color.copy(tint[1])
    lights.deep.color.copy(tint[1])
    lens.accent.color.copy(tint[0])
    lens.lamps.forEach((l) => l.material.color.copy(tint[l.userData.tint]).multiplyScalar(1.3))
    post.u.uA.value.copy(tint[0])
    post.u.uB.value.copy(tint[1])
    invalidate()
    return () => (env.dispose(), pm.dispose())
  }, [gl, scene, tint, lens, lights, post, invalidate])

  useEffect(() => {
    if (still || !fine) return
    const move = (e) => live.ptr.set((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2)
    addEventListener('pointermove', move, { passive: true })
    return () => removeEventListener('pointermove', move)
  }, [live])

  // slow devices sit on a static frame: redraw it while scrolling so the iris and the glass still move
  useEffect(() => {
    if (still) return
    const redraw = () => live.frozen && invalidate()
    addEventListener('scroll', redraw, { passive: true })
    return () => removeEventListener('scroll', redraw)
  }, [live, invalidate])

  // static frame: redraw on resize, page change and story open
  useEffect(() => {
    post.target.setSize(Math.round(size.width * viewport.dpr), Math.round(size.height * viewport.dpr))
    // portrait screens step back so the iris still frames the content
    camera.fov = 24
    camera.userData.z = Math.max(1, 0.8 / (size.width / size.height)) / Math.tan(THREE.MathUtils.degToRad(12))
    camera.updateProjectionMatrix()
    invalidate()
    const mo = new MutationObserver(() => invalidate())
    mo.observe(document.body, { attributes: true, attributeFilter: ['data-story'] })
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
    return () => mo.disconnect()
  }, [size, viewport.dpr, page, camera, post, invalidate])

  useFrame((_, dt) => {
    dt = Math.min(dt, 0.1)
    const { u } = post
    const e = (r) => (live.frozen ? 1 : 1 - Math.exp(-dt * r))
    const ready = document.documentElement.classList.contains('ready')
    u.uRes.value.set(gl.domElement.width, gl.domElement.height)
    u.uDim.value += ((document.body.dataset.story === 'open' ? 0.4 : ready ? 1 : 0) - u.uDim.value) * e(3)

    readCard(u, size)

    if (!live.frozen) {
      u.uTime.value = (u.uTime.value + dt) % 2000
      // Devices that can't hold ~30 fps in the first seconds get the static frame instead.
      live.clock += dt
      if (live.clock > 1 && live.clock < 4) live.frames++
      if (live.clock >= 4 && !live.checked) {
        live.checked = true
        if (live.frames < 3 * 28) (live.frozen = true), setFrameloop('demand')
      }
    }
    if (pulse.kick) (live.hole = live.frozen ? live.hole : 0.05), (pulse.kick = 0) // curtain lifts: iris opens from shut

    const t = u.uTime.value
    const s = still ? 0 : scrollY / size.height
    if (ready) live.hole += (0.9 - 0.16 * Math.sin(s * 1.1) + 0.012 * Math.sin(t * 0.5) - live.hole) * e(1.7)
    live.turn += (s * 0.16 + t * 0.006 - live.turn) * e(4)
    live.eased.lerp(live.ptr, e(2.5))
    lens.open(live.hole)
    lens.focus.rotation.z = live.turn

    const { x, y } = live.eased
    lights.key.position.set(-2.4 + x * 1.6 + 0.5 * Math.sin(t * 0.13), 3 + y * 0.9, 2.6)
    camera.position.set(x * 0.16, y * 0.1, camera.userData.z ?? 4.7)
    camera.lookAt(0, 0, -0.4)

    gl.setRenderTarget(post.target)
    gl.render(scene, camera)
    gl.setRenderTarget(null)
    gl.render(post.scene, post.camera)
  }, 1) // priority 1: this component does the rendering

  return (
    <>
      <color attach="background" args={['#020204']} />
      <primitive object={lens.root} />
      {Object.entries(lights).map(([k, l]) => <primitive key={k} object={l} />)}
    </>
  )
}

export default function Lens({ page }) {
  return (
    <div className="scene" aria-hidden="true">
      <Canvas shadows="percentage" frameloop={still ? 'demand' : 'always'} dpr={[1, 1.5]} gl={{ antialias: false, alpha: false }}>
        <Stage page={page} />
      </Canvas>
    </div>
  )
}
