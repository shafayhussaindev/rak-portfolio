import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { Color, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, PlaneGeometry, PMREMGenerator, Scene, SphereGeometry, Vector2, Vector3 } from 'three'

// Liquid-chrome sculpture: a long blob of molten silver folded into waves, on a black stage.
// The mesh is a high-res sphere stretched along x and re-deformed on the CPU every frame (waves along the
// length, a slow twist, ripples across the surface), mirrored in a neutral studio environment.
// Hover: the metal swells and leans toward the cursor, the whole piece tilts after it.
// Scroll: the piece turns and drifts with page progress; scroll speed twists it harder and speeds the flow.

const still = matchMedia('(prefers-reduced-motion: reduce)').matches
const fine = matchMedia('(pointer: fine)').matches
const LEN = 3.1 // half-length before scaling

// Photo studio with long softboxes and black flags: bright silver with sharp streaks and deep bands.
// [position, size, brightness, tint]
const BOXES = [
  [[0, 6, 1], [16, 4], 5, '#ffffff'], // big overhead softbox
  [[-7, 1, 2], [2.5, 10], 3.5, '#ffffff'], // left strip
  [[7, 0, -1], [2, 9], 3, '#ffffff'], // right strip
  [[2, 2.5, 7], [9, 2.5], 3.2, '#ffffff'], // front key: the bright crests
  [[-4, -2, -6], [7, 3], 1.2, '#8a7dff'], // faint blue-violet fill behind
  [[0, -5, 0], [24, 24], 0, '#000000'], // black floor: deep bands under each fold
  [[-6, -1, 6], [4, 6], 0, '#000000'], // black flags front-left/right for contrast
  [[6, 1, 6], [3, 6], 0, '#000000'],
]
function studio() {
  const sc = new Scene()
  sc.background = new Color('#80838c') // mid-grey studio: the metal reads silver, not black
  for (const [p, [w, h], k, tint] of BOXES) {
    const m = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ color: new Color(tint).multiplyScalar(k || 1), side: 2 }))
    m.position.set(...p)
    m.lookAt(0, 0, 0)
    sc.add(m)
  }
  return sc
}

function Stage() {
  const { gl, scene } = useThree()
  useEffect(() => {
    const pm = new PMREMGenerator(gl)
    const env = pm.fromScene(studio(), 0.02).texture
    scene.environment = env
    return () => (env.dispose(), pm.dispose())
  }, [gl, scene])
  return <color attach="background" args={['#030304']} />
}

function Metal() {
  const { camera, size, gl, invalidate, setFrameloop } = useThree()
  const mesh = useRef()
  const geo = useMemo(() => new SphereGeometry(1, 220, 110), [])
  const base = useMemo(() => geo.attributes.position.array.slice(), [geo])
  const mat = useMemo(() => new MeshPhysicalMaterial({ color: '#ffffff', metalness: 1, roughness: 0.05, envMapIntensity: 1 }), [])
  const live = useMemo(
    () => ({ t: 4.2, ptr: new Vector2(), ptrIn: 0, hover: 0, local: new Vector3(99, 99, 0), vel: 0, lastY: scrollY, tilt: new Vector2(), frozen: still, clock: 0, frames: 0 }),
    [],
  )

  useEffect(() => {
    if (still || !fine) return
    const move = (e) => {
      live.ptr.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1)
      live.ptrIn = 1
    }
    const leave = () => (live.ptrIn = 0)
    addEventListener('pointermove', move, { passive: true })
    document.documentElement.addEventListener('pointerleave', leave)
    return () => (removeEventListener('pointermove', move), document.documentElement.removeEventListener('pointerleave', leave))
  }, [live])

  // static frame: redraw on resize, scroll and story open
  useEffect(() => {
    invalidate()
    const mo = new MutationObserver(() => invalidate())
    mo.observe(document.body, { attributes: true, attributeFilter: ['data-story'] })
    addEventListener('scroll', invalidate, { passive: true })
    return () => (mo.disconnect(), removeEventListener('scroll', invalidate))
  }, [size, invalidate])

  const deform = (t, twistBoost, flow) => {
    const pos = geo.attributes.position.array
    const L = live.local
    const pull = live.hover
    for (let i = 0; i < pos.length; i += 3) {
      const bx = base[i], by = base[i + 1], bz = base[i + 2]
      let x = bx * LEN
      // body tapers toward the rounded ends, flatter than it is tall, like a poured ribbon
      let y = by * 0.72
      let z = bz * 1.05
      // folds across the surface: parallel ridges that travel along the length
      const ridge = Math.sin(bz * 5.5 + x * 1.3 - t * 1.4 * flow) * 0.15 + Math.sin(by * 7 - x * 0.8 + t * flow) * 0.06 + Math.sin(bz * 11 + x * 2.2 + t * 0.8 * flow) * 0.035
      y += by * ridge * 2.2
      z += bz * ridge
      // the big S-wave along the length
      y += Math.sin(x * 1.25 + t * 0.7 * flow) * 0.42 + Math.sin(x * 0.55 - t * 0.45 * flow + 1.2) * 0.28
      z += Math.cos(x * 0.9 + t * 0.5 * flow) * 0.35
      // slow twist about the long axis
      const a = Math.sin(x * 0.75 + t * 0.6 * flow) * (0.35 + twistBoost)
      const c = Math.cos(a), s = Math.sin(a)
      const yy = y * c - z * s
      z = y * s + z * c
      y = yy
      // cursor: nearby metal swells toward the viewer and leans toward the pointer
      if (pull > 0.001) {
        const dx = x - L.x, dy = y - L.y
        const g = Math.exp(-(dx * dx + dy * dy) * 0.9) * pull
        z += g * 0.55
        x += -dx * g * 0.18
        y += -dy * g * 0.18
      }
      pos[i] = x
      pos[i + 1] = y
      pos[i + 2] = z
    }
    geo.attributes.position.needsUpdate = true
    geo.computeVertexNormals()
  }

  useFrame((_, dt) => {
    dt = Math.min(dt, 0.1)
    const m = mesh.current
    const e = (r) => (live.frozen ? 1 : Math.min(1, dt * r))

    // fit the piece to the viewport: wide screens get it across the middle, portrait gets it diagonal
    const visH = 2 * Math.tan((camera.fov * Math.PI) / 360) * camera.position.z
    const visW = visH * camera.aspect
    const portrait = camera.aspect < 0.9
    const scale = portrait ? (visH * 0.62) / (2 * LEN) : Math.min((visW * 0.9) / (2 * LEN), visH / 2.4)

    // scroll: page progress turns and drifts the piece; speed twists it and speeds the flow
    const max = Math.max(1, document.documentElement.scrollHeight - innerHeight)
    const prog = scrollY / max
    const v = (scrollY - live.lastY) / innerHeight / Math.max(dt, 1e-3)
    live.lastY = scrollY
    live.vel += (Math.max(-4, Math.min(4, v)) - live.vel) * e(5)
    const speed = Math.abs(live.vel)

    // dim while a story is open
    const dim = document.body.dataset.story === 'open' ? 0.35 : 1
    gl.toneMappingExposure += (dim - gl.toneMappingExposure) * e(3)

    if (!live.frozen) {
      live.clock += dt
      if (live.clock > 1 && live.clock < 4) live.frames++
      if (live.clock >= 4 && !live.checked) {
        live.checked = true
        if (live.frames < 3 * 28) (live.frozen = true), setFrameloop('demand')
      }
      live.t += dt * (1 + speed * 1.5)
    }

    // pointer, in the sculpture's own space
    live.hover += (live.ptrIn - live.hover) * e(3)
    live.tilt.lerp(live.ptr, e(2.5))
    if (live.ptrIn) {
      const p = new Vector3(live.ptr.x, live.ptr.y, 0.5).unproject(camera).sub(camera.position).normalize()
      const hit = camera.position.clone().add(p.multiplyScalar(-camera.position.z / p.z))
      live.local.lerp(m.worldToLocal(hit), e(6))
    }

    m.scale.setScalar(scale)
    m.rotation.set(
      -0.35 + prog * 0.9 + live.tilt.y * -0.18 * live.hover,
      prog * Math.PI * 1.4 + live.tilt.x * 0.3 * live.hover + live.vel * 0.05,
      portrait ? -0.95 : -0.12 + Math.sin(prog * Math.PI) * 0.25,
    )
    m.position.set(portrait ? 0 : Math.sin(prog * Math.PI * 2) * visW * 0.12, portrait ? -visH * 0.12 : -visH * 0.16 + prog * visH * 0.2, 0)
    deform(live.t, Math.min(speed, 2.5) * 0.5, 1 + speed * 0.6)
  })

  return <mesh ref={mesh} geometry={geo} material={mat} />
}

export default function Sculpture() {
  return (
    <div className="scene" aria-hidden="true">
      <Canvas frameloop={still ? 'demand' : 'always'} dpr={[1, 1.5]} camera={{ position: [0, 0, 9], fov: 35 }} gl={{ antialias: true, alpha: false }}>
        <Stage />
        <Metal />
      </Canvas>
    </div>
  )
}
