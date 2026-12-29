import { Canvas, useFrame, useLoader, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'

const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
const FOV = 55
const CAM_Z = 8
const OBJ_Z = -3
const DIST = CAM_Z - OBJ_Z
const PAR = 0.55 // models scroll at 55% of page speed: reads as depth behind the content
let boost = 0 // extra spin from scroll speed, eased back to 0 when scrolling stops

// Studio product-shot look: glossy candy plastic, clear glass, mirror chrome.
const FINISH = {
  candy: { roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.05 },
  glass: { transmission: 1, thickness: 0.6, roughness: 0.05, ior: 1.5, clearcoat: 1 },
  chrome: { metalness: 1, roughness: 0.08 },
}

// CC0 models from polyhaven.com, optimized to public/models/*.glb (meshopt + webp).
// Cycled down the page in this order. [file, colour, finish, size in world units]
const MODELS = [
  ['marble_bust_01', '#ffffff', 'chrome', 3.2],
  ['vintage_video_camera', '#ff6a00', 'candy', 3.2],
  ['round_spectacles', '#ff2040', 'glass', 3],
  ['digital_wrist_watch', '#ffc21f', 'candy', 2.6],
  ['boombox', '#8a3dff', 'candy', 3.4],
  ['Megaphone_01', '#ff2bd6', 'candy', 3.2],
  ['Camera_01', '#22e1ff', 'candy', 3],
  ['rubber_duck_toy', '#ffe81f', 'candy', 2.5],
  ['filmstrip_projector_8mm', '#2ee07a', 'candy', 3.4],
  ['gamepad', '#ff2d7a', 'candy', 2.8],
]
const URLS = [...new Set(MODELS.map((m) => `/models/${m[0]}.glb`))]

// Where each model sits, measured from the real viewport and page height.
// First screen: two models in opposite corners, clear of the centred hero title.
// After that: one model per ~0.85 screens, alternating edges, so long and short pages both get an even spread.
function measure() {
  const vh = innerHeight
  const H = document.documentElement.scrollHeight
  const slots = [
    { px: vh * 0.5, side: -1, dy: 0.3 }, // top-left, just under the header
    { px: vh * 0.5, side: 1, dy: -0.36 },
  ]
  for (let px = vh * 1.35; px < H - vh * 0.3 && slots.length < 14; px += vh * 0.85) {
    slots.push({ px, side: slots.length % 2 ? 1 : -1, dy: 0 })
  }
  return { vh, aspect: innerWidth / vh, slots }
}

function useLayout() {
  const [layout, setLayout] = useState(measure)
  useEffect(() => {
    let key = ''
    const update = () => {
      const next = measure()
      const k = `${next.vh}|${next.aspect.toFixed(3)}|${next.slots.length}`
      if (k !== key) {
        key = k
        setLayout(next)
      }
    }
    const ro = new ResizeObserver(update) // fires on resize and when the page height changes (page switch, images loading)
    ro.observe(document.body)
    return () => ro.disconnect()
  }, [])
  return layout
}

// One neon colour per model, keeping its normal map so the surface detail survives.
function useModel(file, color, finish, size) {
  const gltfs = useLoader(GLTFLoader, URLS, (l) => l.setMeshoptDecoder(MeshoptDecoder))
  return useMemo(() => {
    const root = gltfs[URLS.indexOf(`/models/${file}.glb`)].scene.clone()
    root.traverse((m) => {
      if (m.isMesh) m.material = new THREE.MeshPhysicalMaterial({ color, normalMap: m.material.normalMap, ...FINISH[finish] })
    })
    const box = new THREE.Box3().setFromObject(root)
    const dim = box.getSize(new THREE.Vector3())
    root.scale.setScalar(size / Math.max(dim.x, dim.y, dim.z))
    root.position.copy(box.getCenter(new THREE.Vector3()).multiplyScalar(-root.scale.x))
    return root
  }, [gltfs, file, color, finish, size])
}

function Item({ model: [file, color, finish, size], slot, layout, seed }) {
  const ref = useRef()
  const object = useModel(file, color, finish, size)
  const visH = 2 * Math.tan(THREE.MathUtils.degToRad(FOV / 2)) * DIST
  const halfW = (visH / 2) * layout.aspect
  const scale = THREE.MathUtils.clamp(halfW / 7, 0.5, 1) // phones get smaller models
  const s = size * scale
  // Wide screens: fully inside the edge gutter. Narrow screens: half off-screen so they frame the text instead of covering it.
  const x = slot.side * (layout.aspect < 0.9 ? halfW - s * 0.2 : halfW - s * 0.62)
  const y = -(slot.px - layout.vh / 2) * (visH / layout.vh) * PAR + slot.dy * visH
  useFrame(({ clock }, dt) => {
    if (still) return
    const t = clock.elapsedTime + seed * 10
    ref.current.position.y = y + Math.sin(t * 0.6) * 0.2
    ref.current.rotation.x = Math.sin(t * 0.3) * 0.3 // gentle tilt, like a turntable shot
    ref.current.rotation.y += dt * (0.35 + boost * 1.6)
  })
  return (
    <group ref={ref} position={[x, y, OBJ_Z]} scale={scale} rotation={[0, seed * 6, 0]}>
      <primitive object={object} />
    </group>
  )
}

// Real studio reflections: neon_photostudio HDRI (CC0, polyhaven.com).
function Env() {
  const hdr = useLoader(HDRLoader, '/hdri/neon_photostudio_1k.hdr')
  hdr.mapping = THREE.EquirectangularReflectionMapping
  return <primitive attach="environment" object={hdr} />
}

// Camera tracks the page scroll at PAR speed; pointer adds a small lean. Neon rim lights travel with it.
function Rig({ layout }) {
  const lights = useRef()
  const last = useRef(scrollY)
  const { camera } = useThree()
  useFrame(({ pointer }, dt) => {
    const speed = Math.min(Math.abs(scrollY - last.current) / Math.max(dt, 0.001), 6000) // px/s
    last.current = scrollY
    boost += (speed * 0.0012 - boost) * (1 - Math.exp(-dt * 3))
    const visH = 2 * Math.tan(THREE.MathUtils.degToRad(FOV / 2)) * DIST
    const target = -scrollY * (visH / layout.vh) * PAR
    const k = still ? 1 : 1 - Math.exp(-dt * 6)
    camera.position.y += (target - camera.position.y) * k
    camera.position.x += ((still ? 0 : pointer.x * 0.4) - camera.position.x) * k
    camera.lookAt(camera.position.x * 0.5, camera.position.y, OBJ_Z)
    lights.current.position.y = camera.position.y
  })
  return (
    <group ref={lights}>
      <pointLight position={[-7, 2, 1]} intensity={60} color="#ff2bd6" distance={20} />
      <pointLight position={[7, -1, 1]} intensity={60} color="#22e1ff" distance={20} />
      <pointLight position={[0, -5, 3]} intensity={30} color="#7b3dff" distance={18} />
    </group>
  )
}

export default function Scene() {
  const layout = useLayout()
  return (
    <div className="scene" aria-hidden="true">
      <Canvas camera={{ position: [0, 0, CAM_Z], fov: FOV }} dpr={[1, 1.75]} gl={{ alpha: true, antialias: true }}>
        <ambientLight intensity={0.15} />
        <directionalLight position={[4, 6, 6]} intensity={1.6} />
        <Env />
        {layout.slots.map((slot, i) => (
          <Item key={i} model={MODELS[i % MODELS.length]} slot={slot} layout={layout} seed={(i * 0.618) % 1} />
        ))}
        <Rig layout={layout} />
      </Canvas>
    </div>
  )
}
