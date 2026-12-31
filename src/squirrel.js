import * as THREE from 'three'
import { NOISE, egg, limb, melt, net } from './frog.js'

// A red squirrel: one soft body (a distance field turned into a mesh, like the frogs) on a small skeleton, in a coat of real
// strands: thin shells around the skin, each showing fewer hairs than the one below.
// Squirrel space at rest: on all fours on y 0, looks towards +z, tail straight back. About 0.35 long without the tail.

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x))
const mix = (a, b, k) => a + (b - a) * k

// joints: name, parent, where
const TAIL = [[0.165, -0.2], [0.17, -0.265], [0.172, -0.335], [0.172, -0.41], [0.17, -0.485], [0.165, -0.555]]
const JOINTS = [
  ['hips', null, [0, 0.155, -0.12]], ['spine', 'hips', [0, 0.165, -0.03]], ['chest', 'spine', [0, 0.165, 0.07]], ['neck', 'chest', [0, 0.185, 0.13]], ['head', 'neck', [0, 0.23, 0.175]],
  ...TAIL.map(([y, z], i) => [`tail${i}`, i ? `tail${i - 1}` : 'hips', [0, y, z]]),
  ...['R', 'L'].flatMap((side, i) => {
    const s = i ? -1 : 1
    return [
      [`thigh${side}`, 'hips', [s * 0.05, 0.145, -0.115]], [`shin${side}`, `thigh${side}`, [s * 0.066, 0.085, -0.075]], [`foot${side}`, `shin${side}`, [s * 0.07, 0.024, -0.155]],
      [`arm${side}`, 'chest', [s * 0.042, 0.145, 0.095]], [`fore${side}`, `arm${side}`, [s * 0.054, 0.08, 0.07]], [`hand${side}`, `fore${side}`, [s * 0.054, 0.02, 0.12]],
    ]
  }),
]
const AT = Object.fromEntries(JOINTS.map(([n, , p]) => [n, p]))
const plume = [0.026, 0.036, 0.043, 0.045, 0.04, 0.026, 0.008]
// soft shapes: which joint moves them, shape, how softly they melt in. Only the right half: the left is its mirror image
const FLESH = [
  ['hips', egg(0, 0.148, -0.125, 0.066, 0.074, 0.09), 0.03], ['spine', egg(0, 0.152, -0.03, 0.058, 0.064, 0.11), 0.04], ['chest', egg(0, 0.152, 0.075, 0.051, 0.058, 0.075), 0.04],
  ['neck', limb([0, 0.17, 0.11], [0, 0.222, 0.17], 0.045, 0.04), 0.03],
  ['head', egg(0, 0.24, 0.19, 0.043, 0.043, 0.05, -0.1), 0.02], ['head', egg(0.017, 0.224, 0.208, 0.026, 0.026, 0.032), 0.015], ['head', egg(0, 0.225, 0.238, 0.0165, 0.0155, 0.026, -0.1), 0.02],
  ['head', limb([0.026, 0.268, 0.172], [0.034, 0.315, 0.158], 0.0135, 0.004), 0.008],
  ['thighR', egg(0.054, 0.112, -0.112, 0.03, 0.058, 0.05, 0.35), 0.025], ['shinR', limb([0.066, 0.085, -0.078], [0.07, 0.028, -0.155], 0.021, 0.011), 0.02],
  ['footR', limb([0.07, 0.017, -0.158], [0.076, 0.011, -0.085], 0.0115, 0.0095), 0.012],
  ...[-0.009, 0, 0.009].map((x) => ['footR', limb([0.076 + x * 0.5, 0.01, -0.09], [0.078 + x * 1.3, 0.006, -0.062], 0.0058, 0.0035), 0.006]),
  ['armR', limb([0.042, 0.142, 0.095], [0.054, 0.08, 0.072], 0.026, 0.015), 0.025], ['foreR', limb([0.054, 0.08, 0.072], [0.054, 0.02, 0.12], 0.0145, 0.0085), 0.012],
  ...[-0.007, 0, 0.007].map((x) => ['handR', limb([0.054 + x * 0.5, 0.015, 0.122], [0.054 + x * 1.4, 0.006, 0.15], 0.0068, 0.0035), 0.007]),
  ...TAIL.map(([y, z], i) => [`tail${i}`, limb([0, y, z], TAIL[i + 1] ? [0, ...TAIL[i + 1]] : [0, 0.158, -0.61], plume[i], plume[i + 1]), 0.03]),
]
const LOOK = {
  JOINTS, FLESH, grid: [0.0062, [-0.105, -0.012, -0.64], [35, 57, 150]],
  hair(share, x, y, z) {
    const tail = share(/tail/), paw = share(/foot|hand/), limb_ = share(/fore|shin/), face = share(/head/) * clamp((z - 0.17) / 0.06), ear = share(/head/) * clamp((y - 0.275) / 0.02)
    return [mix(0.0125, 0.052, tail) * (1 - 0.88 * paw) * (1 - 0.5 * limb_) * (1 - 0.72 * face) * (1 + 0.6 * ear), tail]
  },
  name: 'squirrel', fine: [330, 230],
  comb: 'mix(vec3(0.0, -0.25, -1.0), vec3(0.0, 0.0, -0.9), coat.y)', ruffle: 'vec3(sin(uTime * 2.1 + position.z * 30.0), cos(uTime * 1.7 + position.z * 24.0), 0.0) * 0.12 * coat.y',
  paint: /* glsl */ `
        vec3 red = mix(vec3(0.42, 0.115, 0.022), vec3(0.62, 0.23, 0.055), hash3(cell));
        red = mix(red, vec3(0.16, 0.05, 0.018), 0.55 * smoothstep(0.17, 0.225, p.y) * smoothstep(0.13, 0.02, p.z) * (1.0 - vTail)); // darker along the back
        float belly = smoothstep(-0.15, -0.6, vRestN.y + (blot - 0.5) * 0.3) * smoothstep(0.05, 0.075, p.y) * smoothstep(0.075, 0.05, side);
        belly = max(belly, smoothstep(0.1, 0.8, vRestN.z) * smoothstep(0.215, 0.195, p.y) * smoothstep(0.1, 0.13, p.z)); // bib
        belly = max(belly, smoothstep(0.222, 0.212, p.y) * smoothstep(0.19, 0.2, p.z) * smoothstep(0.0, -0.5, vRestN.y)); // chin
        vec3 c = mix(red, vec3(0.74, 0.62, 0.47), belly * (1.0 - vTail));
        vec3 eye = vec3(side, p.y, p.z) - vec3(0.036, 0.249, 0.207);
        c = mix(c, vec3(0.7, 0.42, 0.2), 0.75 * smoothstep(0.0185, 0.014, length(eye)));
        c = mix(c, vec3(0.8, 0.42, 0.14), vTail * smoothstep(0.45, 1.0, vShell) * 0.75); // light through the tips
        c *= mix(1.0, 0.45, vTail * smoothstep(0.55, 0.35, noise3(vec3(p.z * 40.0, 1.0, 3.0))) * (1.0 - vShell));
        c = mix(c, vec3(0.05, 0.022, 0.015), smoothstep(0.0075, 0.005, length(p - vec3(0.0, 0.2265, 0.2625))) * step(vShell, 0.3)); // nose
        c = mix(c, vec3(0.17, 0.05, 0.02), smoothstep(0.288, 0.306, p.y)); // ear tufts`,
}

function sculpt({ JOINTS, FLESH, grid: [S, lo, n], hair }) {
  const body_ = (x, y, z) => { x = Math.abs(x); let d = 9; for (const [, f, k] of FLESH) d = melt(d, f(x, y, z), k); return d }
  const geo = net(body_, S, lo, n.map((n) => n | 1)), pos = geo.attributes.position
  const index = new Uint16Array(pos.count * 4), weight = new Float32Array(pos.count * 4), coat = new Float32Array(pos.count * 2)
  const id = Object.fromEntries(JOINTS.map(([n], i) => [n, i]))
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), w = {}
    for (const [joint, f] of FLESH) for (const s of [1, -1]) {
      const name = s < 0 && joint.endsWith('R') ? `${joint.slice(0, -1)}L` : joint
      w[name] = Math.max(w[name] ?? 0, 1 / (Math.max(0, f(x * s, y, z)) + 0.005) ** 3)
    }
    const best = Object.entries(w).sort((a, b) => b[1] - a[1]).slice(0, 4), sum = best.reduce((t, b) => t + b[1], 0)
    best.forEach(([n, v], k) => ((index[i * 4 + k] = id[n]), (weight[i * 4 + k] = v / sum)))
    const share = (re) => best.reduce((t, [n, v]) => t + (re.test(n) ? v / sum : 0), 0)
    coat.set(hair(share, x, y, z), i * 2) // how long the hair is, and how much of it is tail
  }
  geo.setAttribute('skinIndex', new THREE.BufferAttribute(index, 4))
  geo.setAttribute('skinWeight', new THREE.BufferAttribute(weight, 4))
  geo.setAttribute('coat', new THREE.BufferAttribute(coat, 2))
  return geo
}

function fur(shells, u, { name, fine, comb, ruffle, paint }) {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.85, side: THREE.FrontSide })
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u)
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
        attribute vec2 coat; ${shells ? 'attribute float shell;' : 'const float shell = 0.0;'} varying vec3 vRest; varying vec3 vRestN; varying float vShell; varying float vTail; uniform float uTime;`)
      .replace('#include <begin_vertex>', `
        vRest = position; vRestN = normal; vShell = shell; vTail = coat.y;
        vec3 lay = ${comb}; // which way the hair is combed
        lay -= normal * dot(lay, normal);
        vec3 ruffle = ${ruffle};
        vec3 transformed = position + coat.x * (normal * shell * (1.0 - 0.3 * shell) + (lay * 0.75 + ruffle) * shell * shell);`)
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vRest; varying vec3 vRestN; varying float vShell; varying float vTail; ${NOISE}`)
      .replace('#include <map_fragment>', `{
        vec3 p = vRest;
        float side = abs(p.x), blot = noise3(p * 60.0);
        float grid = mix(${fine.map((x) => x.toFixed(1)).join(', ')}, vTail);
        vec3 cell = floor(p * grid), f = fract(p * grid) - 0.5;
        float tall = 0.25 + 0.75 * hash3(cell + 7.0), hair = length(f);
        ${shells ? 'if (vShell > tall * (0.82 + 0.3 * blot) || hair > mix(0.75, 0.34, vShell)) discard;' : ''}
        ${paint}
        diffuseColor.rgb = c * ${shells ? 'mix(0.34, 1.15, vShell)' : '0.5'};
      }`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * 0.06;')
  }
  mat.customProgramCacheKey = () => `fur${name}${shells}`
  return mat
}

function acorn() {
  const nut = new THREE.LatheGeometry([[0, -0.021], [0.003, -0.019], [0.009, -0.012], [0.012, 0], [0.0115, 0.008]].map((p) => new THREE.Vector2(...p)), 18)
  const cap = new THREE.LatheGeometry([[0.0135, 0.004], [0.0145, 0.009], [0.011, 0.016], [0.003, 0.02], [0.002, 0.027], [0, 0.028]].map((p) => new THREE.Vector2(...p)), 18)
  const g = new THREE.Group()
  g.add(new THREE.Mesh(nut, new THREE.MeshStandardMaterial({ color: '#a8652a', roughness: 0.35 })), new THREE.Mesh(cap, new THREE.MeshStandardMaterial({ color: '#4d3018', roughness: 0.95 })))
  return g
}

// a soft animal: its bones, its skin and its coat
export function beast(look, { lite, uTime }) {
  const { JOINTS } = look, AT = Object.fromEntries(JOINTS.map(([n, , p]) => [n, p]))
  const root = new THREE.Group(), J = {}
  const bones = JOINTS.map(([name, parent, at]) => {
    const b = (J[name] = new THREE.Bone()), from = parent ? AT[parent] : [0, 0, 0]
    b.position.set(at[0] - from[0], at[1] - from[1], at[2] - from[2])
    b.userData.home = b.position.clone()
    if (parent) J[parent].add(b)
    return b
  })
  root.add(J.hips)
  root.updateMatrixWorld(true)
  const skeleton = new THREE.Skeleton(bones), geo = sculpt(look), u = { uTime }
  const skin = new THREE.SkinnedMesh(geo, fur(0, u, look))
  const n = lite ? 9 : 18, coat = new THREE.InstancedBufferGeometry()
  coat.setIndex(geo.index)
  for (const k in geo.attributes) coat.setAttribute(k, geo.attributes[k])
  coat.setAttribute('shell', new THREE.InstancedBufferAttribute(Float32Array.from({ length: n }, (_, i) => (i + 1) / n), 1))
  coat.instanceCount = n
  const hair = new THREE.SkinnedMesh(coat, fur(n, u, look))
  for (const m of [skin, hair]) {
    m.bind(skeleton, new THREE.Matrix4())
    m.frustumCulled = false
    m.receiveShadow = true
    root.add(m)
  }
  skin.castShadow = true
  return { root, J }
}

export function squirrel({ lite, uTime }) {
  const { root, J } = beast(LOOK, { lite, uTime })
  const black = new THREE.MeshPhysicalMaterial({ color: '#0a0504', roughness: 0.08, clearcoat: 1 }), glint = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.5, 1.3) })
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.0108, 20, 14), black), spark = new THREE.Mesh(new THREE.SphereGeometry(0.0023, 8, 6), glint)
    eye.position.set(s * 0.0365, 0.249 - AT.head[1], 0.207 - AT.head[2])
    spark.position.copy(eye.position).add({ x: s * 0.0088, y: 0.0052, z: 0.0036 })
    J.head.add(eye, spark)
  }
  const whisker = new THREE.MeshBasicMaterial({ color: '#2a1a10' })
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) {
    const a = new THREE.Vector3(s * 0.014, 0.224 - AT.head[1] + i * 0.0022, 0.244 - AT.head[2]), b = a.clone().add({ x: s * 0.028, y: 0.004 * (i - 1), z: 0 }), c = a.clone().add({ x: s * 0.05, y: 0.012 * (i - 1.8), z: -0.014 })
    J.head.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a, b, c), 8, 0.0004, 4), whisker))
  }
  const nut = acorn()
  nut.position.set(0, 0.004, 0.026)
  nut.visible = false
  J.chest.add(nut)

  const rot = (name, x = 0, y = 0, z = 0) => J[name].rotation.set(x, y, z)
  let calm = 1, up = 0
  return {
    root,
    // run: metres covered (the legs follow the ground, forwards and back); speed: m/s; hug: 1 on the trunk, legs round the bark;
    // sit: 1 upright with the acorn; look: [yaw, pitch] of the head
    step(dt, t, { run, speed, hug, sit, look }) {
      const e = (r) => (dt ? 1 - Math.exp(-dt * r) : 1)
      calm += ((speed > 0.06 ? 0 : 1) - calm) * e(speed > 0.06 ? 14 : 5)
      up += (sit - up) * e(5)
      const go = 1 - calm, a = run * 11.5, swing = 0.85 * go, live = 1 - up
      const breath = Math.sin(t * 7) * 0.012, twitch = Math.max(0, Math.sin(t * 1.3) * Math.sin(t * 0.47 + 1) - 0.55) * calm
      const arch = Math.sin(a + 0.6) * 0.3 * go // the back bends and stretches with every bound
      J.hips.position.copy(J.hips.userData.home).add({ x: 0, y: (0.022 * go * Math.max(0, Math.sin(a - 0.5)) - 0.03 * hug * live) - 0.05 * up, z: 0.02 * up })
      rot('hips', mix(arch * 0.55, -1.02, up))
      rot('spine', mix(-arch * 0.8 + breath, 0.22 + breath, up))
      rot('chest', mix(-arch * 0.5, 0.42, up))
      rot('neck', mix(arch * 0.5 + 0.05 * hug, 0.2, up) + look[1] * 0.4, look[0] * 0.4)
      rot('head', mix(arch * 0.25 - 0.12 * hug * live, 0.22, up) + look[1] * 0.6 + twitch * 0.12, look[0] * 0.6, twitch * 0.2)
      for (const [side, s] of [['R', 1], ['L', -1]]) {
        const h = Math.sin(a + s * 0.22), f = Math.sin(a + Math.PI * 0.92 + s * 0.35), lift = Math.max(0, Math.cos(a + s * 0.22)) * go, reach = Math.max(0, Math.cos(a + Math.PI * 0.92 + s * 0.35)) * go
        const nibble = 0.05 * Math.sin(t * 17) * (Math.sin(t * 0.8) > -0.2) * up
        rot(`thigh${side}`, mix(-h * swing - 0.15 * hug, -0.28, up), 0, s * (0.62 * hug * live + 0.16 * up))
        rot(`shin${side}`, mix(h * swing * 0.6 + lift * 0.5, 0.3, up), 0, -s * 0.25 * hug * live)
        rot(`foot${side}`, mix(h * swing * 0.5 + lift * 0.5, 0.98, up), 0, -s * 0.35 * hug * live)
        rot(`arm${side}`, mix(-f * swing - 0.3 * hug, -0.55, up), 0, s * (0.72 * hug * live - 0.14 * up))
        rot(`fore${side}`, mix(-reach * 0.7 - 0.1 * hug, -1.5 + nibble, up), 0, -s * (0.35 * hug * live + 0.42 * up))
        rot(`hand${side}`, mix(reach * 0.9 - 0.2 * hug, 0.5, up), 0, 0)
      }
      // the tail: trails while running, rises in an S when still, up along the back when sitting; it never quite stops
      const flick = Math.max(0, Math.sin(t * 0.9 + 1) * Math.sin(t * 2.3)) ** 3 * calm
      const S = [0.75, 0.55, 0.35, -0.15, -0.55, -0.6], R = [0.15, 0.12, -0.05, -0.1, -0.05, 0.05], U = [1.15, 0.85, 0.35, 0.02, -0.6, -0.85]
      for (let i = 0; i < 6; i++) {
        const wave = 0.17 * go * Math.sin(a - i * 0.75) + 0.045 * Math.sin(t * 1.6 - i * 0.6)
        rot(`tail${i}`, mix(mix(R[i], S[i] * (1 - 0.45 * hug), calm), U[i], up) + wave + flick * 0.35 * (i % 2 ? -1 : 1), 0.07 * Math.sin(t * 1.1 - i * 0.7) * (0.4 + calm) + 0.12 * flick * Math.sin(t * 20 - i))
      }
      nut.visible = up > 0.6
    },
  }
}
