import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { burnable, plank, rope, shade, writing } from './signs.js'

// The forest cinema of the films page: a linen screen roped between two trees over the stream, an old projector on a
// stump, its beam in the mist, and the title burnt into a plank below. The film plays as light on the cloth, silently.
// Screen space: x right, y up from the water, z towards the viewer. Projector and linen: polyhaven.com (CC0).

const W = 3.6, H = (W * 9) / 16, HEM = 0.09 // the picture, and the plain cloth around it
const num = (x) => x.toFixed(4)

// the film as light: what the last pass (film() in Forest.jsx) will turn back into the film's own colours
export const LIGHT = /* glsl */ `
vec3 unfilm(vec3 y) { // y: linear
  y = min(y, 0.93);
  vec3 a = 2.51 - 2.43 * y, b = 0.03 - 0.59 * y, c = -0.14 * y;
  return (-b + sqrt(b * b - 4.0 * a * c)) / (2.0 * a);
}
vec3 frame_(sampler2D t, vec2 q) { return pow(texture2D(t, clamp(q, 0.002, 0.998)).rgb, vec3(2.2)); }`

// how the wind moves the cloth: p is -1 to 1 across it, held at the corners
const BREEZE = /* glsl */ `
float breeze(vec2 p) {
  float loose = (1.0 - 0.75 * p.x * p.x) * (0.55 - 0.45 * p.y) * (1.0 + uGust * 1.6);
  float w = sin(p.x * 4.0 + uTime * 1.2) * 0.5 + sin(p.x * 7.5 - p.y * 3.0 - uTime * 1.9) * 0.22 + sin(p.y * 4.5 + p.x * 2.0 + uTime * 0.9) * 0.28;
  float folds = 0.0;
  for (float k = -1.0; k < 2.0; k += 2.0) { // creases pulled out of the upper corners
    vec2 d = vec2(1.0 - k * p.x, 1.0 - p.y);
    folds += sin(atan(d.y, d.x) * 17.0) * exp(-dot(d, d) * 2.2) * smoothstep(0.0, 0.3, length(d));
  }
  return w * 0.055 * loose + folds * 0.007;
}`

function cloth(linen, uniforms) {
  const w = W + HEM * 2, h = H + HEM * 2
  const geo = new THREE.PlaneGeometry(w, h, 64, 36)
  const mat = new THREE.MeshStandardMaterial({ map: linen.map, normalMap: linen.normalMap, roughness: 0.95, side: THREE.DoubleSide, normalScale: new THREE.Vector2(0.5, 0.5) })
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms)
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nuniform float uTime, uGust; varying vec2 vC; ${BREEZE}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vC = position.xy / vec2(${num(w / 2)}, ${num(h / 2)});
        transformed.z += breeze(vC);
        transformed.xy -= vC * vec2((1.0 - vC.y * vC.y) * 0.035, (1.0 - vC.x * vC.x) * 0.04); // edges drawn in between the ropes`)
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform float uTime, uGust, uOn, uHot; uniform sampler2D tFilm; varying vec2 vC; ${BREEZE} ${LIGHT}`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        vec2 q = vC * vec2(${num(w / W / 2)}, ${num(h / H / 2)}) + 0.5;
        vec2 rim = smoothstep(vec2(0.0), vec2(0.003, 0.005), q) * smoothstep(vec2(0.0), vec2(0.003, 0.005), 1.0 - q);
        float lit = rim.x * rim.y;
        float weave = dot(diffuseColor.rgb, vec3(0.333)) * 1.9;
        diffuseColor.rgb = mix(vec3(0.36, 0.345, 0.31) * weave, vec3(0.004), uOn * lit); // the picture is all light: keep its blacks black`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        const float e = 0.02;
        float b0 = breeze(vC);
        vec2 lean = vec2(breeze(vC + vec2(e, 0.0)) - b0, breeze(vC + vec2(0.0, e)) - b0) / (e * vec2(${num(w / 2)}, ${num(h / 2)}));
        normal = normalize(normal - tbn[0] * lean.x - tbn[1] * lean.y);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float folds_ = clamp(1.0 + lean.x * 0.9 + lean.y * 0.5, 0.6, 1.25); // cloth turned to the projector catches more light
        totalEmissiveRadiance += unfilm(frame_(tFilm, q) * folds_ * mix(1.0, weave, 0.12)) * lit * uOn * (1.0 + 0.12 * uHot);`)
      .replace('#include <fog_fragment>', 'vec3 clear_ = gl_FragColor.rgb;\n#include <fog_fragment>\ngl_FragColor.rgb = mix(gl_FragColor.rgb, clear_, uOn * lit * 0.8); // shines through the haze')
  }
  const m = shade(new THREE.Mesh(geo, mat))
  m.userData.size = [w, h]
  return m
}

// light in the mist between lens and cloth: looks up which part of the picture passes through each spot
function beam(lens, cy, uniforms) {
  const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => [(x * W) / 2, cy + (y * H) / 2, 0.1])
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute([...lens.toArray(), ...c.flat()], 3))
  geo.setIndex([0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 1, 1, 3, 2, 1, 4, 3])
  const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { ...uniforms, uLens: { value: lens } },
    vertexShader: 'varying vec3 vP; varying vec3 vEye; void main() { vP = position; vEye = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */ `
      uniform sampler2D tFilm; uniform float uOn, uTime; uniform vec3 uLens; varying vec3 vP; varying vec3 vEye; ${LIGHT}
      float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      float noise(vec2 p) { vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y); }
      void main() {
        if (uOn < 0.01) discard;
        vec3 ray = vP - vEye;
        float far = length(ray), near = max(0.2, far - 6.0), dt = (far - near) / 14.0;
        ray /= far;
        float t = near + dt * hash(gl_FragCoord.xy + fract(uTime) * 61.0);
        vec3 sum = vec3(0.0);
        for (int i = 0; i < 14; i++, t += dt) {
          vec3 p = vEye + ray * t;
          float k = (uLens.z - p.z) / uLens.z; // 0 at the lens, 1 at the cloth
          if (k < 0.02 || k > 1.0) continue;
          vec2 q = (uLens.xy + (p.xy - uLens.xy) / k - vec2(0.0, ${num(cy)})) / vec2(${num(W)}, ${num(H)}) + 0.5;
          if (min(min(q.x, q.y), min(1.0 - q.x, 1.0 - q.y)) < 0.0) continue;
          float smoke = 0.35 + 0.9 * noise(p.xy * 2.2 + vec2(uTime * 0.12, p.z * 1.4 - uTime * 0.2)) * noise(p.zy * 5.0 - uTime * 0.15);
          sum += (frame_(tFilm, q) + 0.02) * smoke * smoothstep(0.02, 0.08, k) * smoothstep(0.92, 0.3, k) / (0.1 + k * k * 2.2);
        }
        gl_FragColor = vec4(sum * dt * uOn * 0.34, 1.0);
      }`,
  }))
  m.frustumCulled = false
  m.layers.set(1) // left out of the reflection
  return m
}

// the colour of a picture or film as a whole: the light its screen throws around
let probe
export function average(img, out) {
  if (!img?.naturalWidth && !img?.videoWidth) return
  probe ??= Object.assign(document.createElement('canvas'), { width: 4, height: 4 }).getContext('2d', { willReadFrequently: true })
  probe.drawImage(img, 0, 0, 4, 4)
  const d = probe.getImageData(0, 0, 4, 4).data
  let r = 0, g = 0, b = 0
  for (let i = 0; i < 64; i += 4) (r += d[i]), (g += d[i + 1]), (b += d[i + 2])
  out.setRGB(r / 4080, g / 4080, b / 4080, THREE.SRGBColorSpace)
}

let props // projector and linen, fetched when the cinema is first visited
function fetchProps() {
  const tl = new THREE.TextureLoader()
  const tex = (file) => {
    const t = tl.load(`/forest/${file}`)
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.repeat.set(7, 4)
    t.anisotropy = 8
    return t
  }
  const linen = { map: tex('rough_linen_diff.webp'), normalMap: tex('rough_linen_nor.webp') }
  linen.map.colorSpace = THREE.SRGBColorSpace
  return { linen, projector: new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync('/forest/projector.glb').then((g) => g.scene) }
}

// reach: metres from the middle to the trees. ground(x, z): height of the land in screen space.
export function screen({ title, meta, film, poster }, { wood, tree, stump, uTime, uGust, tall, reach, ground }) {
  props ??= fetchProps()
  const root = new THREE.Group(), low = tall ? 2.2 : 1.95, cy = low + H / 2
  const still = new THREE.TextureLoader().load(poster) // colours are decoded in the shader, like the video's
  const u = { uTime, uGust, tFilm: { value: still }, uOn: { value: 0 }, uHot: { value: 0 } }

  const sheet = cloth(props.linen, u), [w, h] = sheet.userData.size
  sheet.position.y = cy
  const hemp = new THREE.MeshStandardMaterial({ color: '#a98c5e', roughness: 1 })
  root.add(sheet)
  for (const s of [-1, 1]) {
    const x = s * reach, girth = 1.25
    const trunk = shade(new THREE.Mesh(tree.geo, tree.mat))
    trunk.scale.set(girth, 1.2, girth)
    trunk.rotation.y = s
    trunk.position.set(x, ground(x, -0.1) + 0.05, -0.1)
    root.add(trunk)
    for (const [y, up] of [[cy + h / 2, 0.42], [cy - h / 2, -0.12]]) {
      root.add(rope(new THREE.Vector3((s * w) / 2 - s * 0.03, y, 0), new THREE.Vector3(x - s * 0.36, y + up, -0.04), hemp))
      for (const dy of [-0.03, 0, 0.03]) { // turns round the trunk
        const ring = shade(new THREE.Mesh(new THREE.TorusGeometry(0.375, 0.016, 6, 40).rotateX(Math.PI / 2 + 0.05 * s), hemp))
        ring.position.set(x + 0.1 * Math.sin((y + up) * 0.42 + 1), y + up + dy, -0.1)
        root.add(ring)
      }
    }
  }

  // the title, hung below the cloth
  const [pw, ph] = tall ? [3.3, 0.6] : [2.3, 0.38], PX = 1536, PY = Math.round((PX * ph) / pw), py = low - HEM - 0.12 - ph / 2
  const ink = writing(PX, PY, (g) => {
    const line = (text, px, face, y) => {
      g.font = `${px}px ${face}`
      const size = px * Math.min(1, (PX * 0.88) / g.measureText(text).width)
      const font = g.font = face.startsWith('700') ? `700 ${size}px ${face.slice(4)}` : `${size}px ${face}`
      return { text, font, y, x: (PX - g.measureText(text).width) / 2 }
    }
    return [line(title.toUpperCase(), PY * 0.36, 'Michroma, sans-serif', PY * 0.37), line(meta, PY * 0.24, '700 Manrope, sans-serif', PY * 0.75)]
  })
  const { mat, uBurn, uHot } = burnable(wood, ink.map, uTime)
  const name = shade(new THREE.Mesh(plank(pw, ph, 0, 4, [-pw / 2, -ph / 2, pw, ph]), mat)), swing = new THREE.Group()
  swing.position.y = low - HEM
  name.position.y = py - swing.position.y
  swing.add(name)
  for (const x of [-pw * 0.42, pw * 0.42]) swing.add(rope(new THREE.Vector3(x, name.position.y + ph / 2 - 0.02, 0), new THREE.Vector3(x, 0.05, 0), hemp))
  root.add(swing)

  // projector on its stump: on the bank, or standing in the water
  const seat = new THREE.Vector3(tall ? -1.15 : -2.85, 0, tall ? 4.4 : 3.2)
  const soil = ground(seat.x, seat.z), base = Math.min(soil, 0) - 0.1
  seat.y = Math.max(soil + 0.35, 0.9)
  const sy = (seat.y - base) / 0.55
  const block = shade(new THREE.InstancedMesh(stump.geo, stump.mat, 1))
  block.setMatrixAt(0, new THREE.Matrix4().compose(new THREE.Vector3(seat.x, base + 0.19 * sy, seat.z), new THREE.Quaternion(), new THREE.Vector3(0.75, sy, 0.75)))
  root.add(block)
  const machine = new THREE.Group(), yaw = Math.atan2(-seat.x, -seat.z)
  machine.position.copy(seat)
  machine.rotation.set(-0.2, yaw, 0, 'YXZ')
  machine.scale.setScalar(1.9)
  root.add(machine)
  const glass = new THREE.Mesh(new THREE.SphereGeometry(0.017, 16, 12), new THREE.MeshBasicMaterial({ color: '#000' }))
  glass.position.set(-0.06, 0.078, 0.133)
  machine.add(glass)
  machine.updateMatrix()
  const lens = glass.position.clone().applyMatrix4(machine.matrix)
  let reels = []
  props.projector.then((model) => {
    const copy = model.clone()
    copy.traverse((m) => m.isMesh && shade(m))
    reels = ['spool_takeup', 'spool_feed', '01_film_side'].map((n) => copy.getObjectByName(`filmstrip_projector_8mm_${n}`)).filter(Boolean)
    machine.add(copy)
  }, () => {}) // the show goes on without the machine
  root.add(beam(lens, cy, u))

  // the film: fetched and played only while its screen is on
  let video, moving, on = 0, look = 0
  const colour = new THREE.Color(), aim = new THREE.Color()
  return {
    root, swing, colour, u, middle: cy, last: false,
    foot: tall ? 20 : 106, leave: 0.5, span: tall ? [3.95, 3.2] : [4.4, 2.85], links: [{ mesh: sheet, w, h, uHot: u.uHot }],
    burn: (t) => (uBurn.value = t),
    ember: (t, v) => { ink.ember(t, v); return v.set((v.x - 0.5) * pw, (v.y - 0.5) * ph + py) },
    // want: this screen should be showing. move: false keeps the still picture (slow devices). Returns how bright it is.
    run(dt, t, want, move) {
      on += ((want ? 1 : 0) - on) * (1 - Math.exp(-dt * (want ? 1.3 : 3)))
      const flutter = 0.965 + 0.035 * Math.sin(t * 61) * Math.sin(t * 23)
      const strike = on < 0.75 && want ? 0.25 + 0.75 * (Math.sin(t * 37) * Math.sin(t * 13.7) > -0.15) : 1 // the lamp catches
      u.uOn.value = on < 0.005 ? 0 : on * flutter * strike
      uHot.value = 0.35 + 1.1 * on // the screen lights its title
      glass.material.color.setRGB(14, 12, 9).multiplyScalar(u.uOn.value)
      for (const r of reels) r.rotation.x += dt * 2.4 * on
      if (want && move && !video) {
        video = Object.assign(document.createElement('video'), { src: film, muted: true, loop: true, playsInline: true, preload: 'auto' })
        moving = new THREE.VideoTexture(video)
      }
      if (video) {
        if (want && move) video.paused && !video.ended && video.play().catch(() => (move = false))
        else if (!video.paused) video.pause()
        if (video.readyState > 2 && video.currentTime > 0) u.tFilm.value = moving
      }
      if (on > 0.01 && (look += dt) > 0.12) { // the colour the screen throws on the forest
        look = 0
        average(u.tFilm.value.image, aim)
      }
      colour.lerp(aim, 1 - Math.exp(-dt * 6))
      return u.uOn.value
    },
    stop() { video?.pause(); on = u.uOn.value = 0 },
  }
}
