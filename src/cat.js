import * as THREE from 'three'
import { egg, eyes, limb } from './frog.js'
import { beast } from './squirrel.js'

// The cat of the Work page: a calico, sitting up on her couch, built like the squirrel (soft shapes on bones, in a coat of hair).
// Cat space at rest: sits on y 0, looks towards +z, about 0.56 tall, tail straight back. Her eyes are the frogs', with slit pupils.

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x))
const ease = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t) }

const TAIL = Array.from({ length: 8 }, (_, i) => [0.05 - 0.018 * Math.min(1, i / 2), -0.2 - i * 0.058])
const EYE = [0.0395, 0.448, 0.131]
const JOINTS = [
  ['hips', null, [0, 0.1, -0.1]], ['chest', 'hips', [0, 0.24, 0.02]], ['neck', 'chest', [0, 0.345, 0.045]], ['head', 'neck', [0, 0.4, 0.06]],
  ...TAIL.map(([y, z], i) => [`tail${i}`, i ? `tail${i - 1}` : 'hips', [0, y, z]]),
  ...['R', 'L'].flatMap((side, i) => {
    const s = i ? -1 : 1
    return [[`ear${side}`, 'head', [s * 0.05, 0.49, 0.06]], [`arm${side}`, 'chest', [s * 0.046, 0.235, 0.075]], [`hand${side}`, `arm${side}`, [s * 0.043, 0.04, 0.112]]]
  }),
]
const AT = Object.fromEntries(JOINTS.map(([n, , p]) => [n, p]))
const FLESH = [ // the right half; which bone, shape, how softly it melts in
  ['hips', egg(0, 0.125, -0.1, 0.118, 0.122, 0.135), 0.05], ['hips', egg(0.088, 0.09, -0.035, 0.05, 0.085, 0.1, 0.15), 0.035],
  ['hips', limb([0.1, 0.022, -0.04], [0.104, 0.019, 0.085], 0.024, 0.021), 0.02], ...[-0.012, 0, 0.012].map((x) => ['hips', egg(0.104 + x, 0.014, 0.1, 0.0095, 0.012, 0.017), 0.008]),
  ['chest', limb([0, 0.16, -0.06], [0, 0.29, 0.03], 0.112, 0.082), 0.06], ['chest', egg(0, 0.265, 0.055, 0.076, 0.098, 0.07), 0.05],
  ['neck', limb([0, 0.31, 0.035], [0, 0.4, 0.055], 0.07, 0.062), 0.04],
  ['head', egg(0, 0.442, 0.068, 0.092, 0.078, 0.08), 0.03], ['head', egg(0.04, 0.418, 0.1, 0.045, 0.036, 0.042), 0.03],
  ['head', egg(0.0155, 0.411, 0.143, 0.0215, 0.0165, 0.018), 0.012], ['head', egg(0, 0.394, 0.133, 0.017, 0.012, 0.016), 0.012], ['head', limb([0, 0.455, 0.135], [0, 0.427, 0.153], 0.016, 0.0095), 0.02],
  ['earR', limb([0.048, 0.49, 0.062], [0.066, 0.552, 0.052], 0.031, 0.006), 0.02], ['earR', limb([0.07, 0.485, 0.062], [0.068, 0.552, 0.052], 0.02, 0.005), 0.015],
  ['armR', limb([0.046, 0.25, 0.07], [0.043, 0.045, 0.11], 0.038, 0.0235), 0.03], ['handR', egg(0.043, 0.02, 0.124, 0.027, 0.02, 0.034), 0.015],
  ...[-0.013, 0, 0.013].map((x) => ['handR', egg(0.043 + x, 0.014, 0.152, 0.0095, 0.012, 0.013), 0.007]),
  ...TAIL.map(([y, z], i) => [`tail${i}`, limb([0, y, z], TAIL[i + 1] ? [0, ...TAIL[i + 1]] : [0, 0.032, z - 0.035], 0.027 - i * 0.001, 0.026 - i * 0.001), 0.03]),
]
const LOOK = {
  JOINTS, FLESH, grid: [0.0086, [-0.1634, -0.012, -0.68], [39, 69, 101]], name: 'cat', fine: [300, 250],
  hair(share, x, y, z) {
    const tail = share(/tail/), paw = share(/hand/) + clamp((0.05 - y) / 0.03) * clamp((z - 0.02) / 0.05), arm = share(/arm/), head = share(/head/), face = head * clamp((z - 0.085) / 0.04), ear = share(/ear/)
    const bib = share(/chest|neck/) * clamp((z - 0.05) / 0.05)
    return [(0.017 + 0.011 * tail + 0.009 * bib + 0.004 * head * (1 - face)) * (1 - 0.8 * clamp(paw)) * (1 - 0.5 * arm) * (1 - 0.8 * face) * (1 - 0.72 * ear), tail]
  },
  comb: 'vec3(0.0, -0.9, -0.35 - 0.7 * coat.y)', ruffle: 'vec3(sin(uTime * 1.3 + position.y * 20.0), 0.0, 0.0) * 0.05',
  // white, with ginger and black thrown over her: no two calicos are alike
  paint: /* glsl */ `
        vec3 white = vec3(0.8, 0.74, 0.66) * (0.9 + 0.2 * hash3(cell)), ginger = mix(vec3(0.5, 0.17, 0.035), vec3(0.72, 0.3, 0.08), hash3(cell)), black = vec3(0.035, 0.026, 0.022) * (0.7 + 0.8 * hash3(cell));
        ginger *= 0.78 + 0.3 * smoothstep(-0.4, 0.5, sin(p.y * 95.0 + p.z * 60.0 + blot * 4.0)); // a trace of tabby
        vec3 q = p + 0.012 * vec3(blot);
        float n1 = noise3(q * vec3(9.0, 8.0, 8.0) + 3.7), n2 = noise3(q * vec3(8.0, 7.0, 9.0) + 21.3);
        float upper = smoothstep(0.35, -0.2, vRestN.z) * smoothstep(0.05, 0.1, p.y) * step(p.y, 0.4);
        vec3 c = mix(white, ginger, smoothstep(0.42, 0.46, n1) * upper);
        c = mix(c, black, smoothstep(0.54, 0.58, n2) * upper);
        float mask = smoothstep(0.385, 0.4, p.y) * smoothstep(0.012, 0.022, side - 0.11 * max(0.0, 0.445 - p.y) + 0.012 * (blot - 0.5)) * smoothstep(0.405, 0.43, p.y + 0.35 * (0.13 - p.z) + 0.02 * (blot - 0.5)); // cap over eyes and ears, a white blaze between
        c = mix(c, p.x < 0.0 ? ginger : black, mask);
        c = mix(c, mix(ginger, black, smoothstep(0.45, 0.5, fract(p.z * 6.5 + 0.1 * blot))), vTail);
        c = mix(c, black, vTail * smoothstep(-0.56, -0.59, p.z));
        vec3 eye = vec3(side, p.y, p.z) - vec3(${EYE.map((x) => x.toFixed(4)).join(', ')});
        float ring = length(eye * vec3(1.0, 1.0, 0.8));
        c = mix(c, vec3(0.75, 0.6, 0.45), 0.55 * smoothstep(0.033, 0.027, ring));
        c = mix(c, vec3(0.02, 0.012, 0.01), smoothstep(0.0262, 0.0242, ring)); // the dark rim of the lids
        if (vShell > 0.05 && ring < 0.0255) discard;
        float t = (p.y - 0.497) / 0.05, inner = 0.02 * (1.0 - t) + 0.002; // pink inside the ears
        c = mix(c, vec3(0.62, 0.3, 0.26), 0.85 * smoothstep(0.0, 0.15, t) * step(t, 1.0) * smoothstep(inner, inner - 0.006, abs(side - 0.054 - 0.011 * t)) * smoothstep(0.2, 0.55, vRestN.z));`,
}

export function cat({ lite, uTime }) {
  const { root, J } = beast(LOOK, { lite, uTime })
  const u = { uLid: { value: 0 } }, ball = new THREE.SphereGeometry(0.0238, 32, 24), gazes = []
  for (const s of [-1, 1]) {
    const uGaze = { value: new THREE.Vector3(0, 0, 1) }, eye = new THREE.Mesh(ball, eyes({ back: s < 0 ? '#b5642a' : '#1c1513', iris: '#8fae2c', pupil: [0.4, 0.72] }, { ...u, uGaze }))
    eye.position.set(s * EYE[0] - AT.head[0], EYE[1] - AT.head[1], EYE[2] - AT.head[2])
    J.head.add(eye)
    gazes.push([s, uGaze.value])
  }
  const whisker = new THREE.MeshBasicMaterial({ color: '#b9b2a6' })
  for (const s of [-1, 1]) for (let i = 0; i < 5; i++) {
    const a = new THREE.Vector3(s * 0.024, 0.409 + (i % 3) * 0.004, 0.148).sub({ x: 0, y: AT.head[1], z: AT.head[2] }), b = a.clone().add({ x: s * 0.05, y: 0.006 * (i - 1.5), z: 0.004 }), c = a.clone().add({ x: s * 0.1, y: 0.013 * (i - 2.6), z: -0.02 })
    J.head.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a, b, c), 10, 0.00055, 4), whisker))
  }

  const onFace = (x, y, z) => new THREE.Vector3(x, y - AT.head[1], z - AT.head[2]), pink = new THREE.MeshPhysicalMaterial({ color: '#b8564f', roughness: 0.45, clearcoat: 0.4 })
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.0095, 20, 14), pink), { position: tip } = nose.geometry.attributes
  for (let i = 0; i < tip.count; i++) tip.setX(i, tip.getX(i) * (0.72 + tip.getY(i) * 48)) // wide at the top, to a point below
  nose.scale.set(1, 0.72, 0.62)
  nose.position.copy(onFace(0, 0.4255, 0.1605))
  const lip = new THREE.MeshStandardMaterial({ color: '#2a1210', roughness: 0.8 })
  J.head.add(nose, ...[-1, 1].map((s) => new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([onFace(0, 0.419, 0.163), onFace(s * 0.0015, 0.407, 0.1635), onFace(s * 0.014, 0.401, 0.1635), onFace(s * 0.027, 0.4065, 0.156)]), 20, 0.0011, 6), lip)))

  const v = new THREE.Vector3(), aim = new THREE.Vector3(0, 0, 1)
  let yaw = 0, pitch = 0, tap = 9, wink = 2, slow = 0
  return {
    root,
    press: () => (tap = 0), // her paw comes down on the remote
    // target: what she looks at (world). fond: 1 while it is the visitor: then her blinks are slow, as cats do with friends
    step(dt, t, target, fond) {
      const e = (r) => (dt ? 1 - Math.exp(-dt * r) : 1)
      tap += dt
      root.worldToLocal(v.copy(target)).sub({ x: 0, y: AT.head[1], z: AT.head[2] })
      const wantY = clamp(Math.atan2(v.x, v.z), -1.35, 1.35), wantX = clamp(-Math.atan2(v.y - 0.04, Math.hypot(v.x, v.z)), -0.45, 0.35)
      yaw += (wantY - yaw) * e(3.2)
      pitch += (wantX - pitch) * e(3.2)
      const breath = Math.sin(t * 2.1), hit = ease(0, 0.16, tap) * (1 - ease(0.24, 0.42, tap)), down = ease(0.16, 0.26, tap) * (1 - ease(0.3, 0.5, tap))
      J.chest.scale.setScalar(1 + 0.012 * breath)
      J.neck.scale.setScalar(1 / (1 + 0.012 * breath))
      J.chest.rotation.set(0.012 * breath, yaw * 0.16, 0)
      J.neck.rotation.set(pitch * 0.3, yaw * 0.3, 0)
      J.head.rotation.set(pitch * 0.7 + 0.018 * Math.sin(t * 0.9), yaw * 0.46, 0.05 * Math.sin(t * 0.37) + 0.1 * fond, 'YXZ')
      J.armR.rotation.set(-0.62 * hit + 0.1 * down, 0, 0)
      J.handR.rotation.set(0.5 * hit - 0.2 * down, 0, 0)
      for (const [side, s] of [['R', 1], ['L', -1]]) { // ears never rest
        const flick = Math.max(0, Math.sin(t * 0.83 + s * 1.7) * Math.sin(t * 2.1 + s) - 0.8) * 5
        J[`ear${side}`].rotation.set(0.1 * flick, s * (0.12 * Math.sin(t * 0.5 + s) - 0.5 * flick), -s * 0.25 * flick)
      }
      for (let i = 0; i < TAIL.length; i++) { // round her side; the tip has a life of its own
        const far = i / (TAIL.length - 1), swish = Math.sin(t * 1.25 - i * 0.55) * 0.13 * far + Math.max(0, Math.sin(t * 0.6)) ** 6 * Math.sin(t * 7 - i) * 0.2 * far * far
        J[`tail${i}`].rotation.set(0.05 * far * Math.max(0, Math.sin(t * 1.25 - i * 0.5)), 0.33 + swish, 0)
      }
      root.updateMatrixWorld()
      J.head.worldToLocal(v.copy(target)).sub({ x: 0, y: EYE[1] - AT.head[1], z: EYE[2] - AT.head[2] }).normalize() // the eyes finish the turn
      v.z = Math.max(v.z, 0.75)
      aim.lerp(v.normalize(), e(9)).normalize()
      for (const [s, gaze] of gazes) gaze.copy(aim).add({ x: s * 0.16, y: 0, z: 0 }).normalize()
      if (t > wink + 2 || t < wink - 12) (wink = t + 1.2 + 4.5 * Math.abs(Math.sin(t * 7.3))), (slow = fond)
      const long = slow ? 0.75 : 0.11
      u.uLid.value = Math.max(0.05 + 0.12 * fond, clamp(1.15 - Math.abs(t - wink - long) / long))
    },
  }
}
