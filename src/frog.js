import * as THREE from 'three'

// A frog sitting on its pad, sculpted from soft shapes that melt into each other (a distance field, turned into a mesh once).
// Frog space: looks towards +z, sits on y 0, about 0.87 tall. Skin, mouth and eyes are painted in the shaders.

const clamp = (x) => Math.min(1, Math.max(0, x))
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t) }
export const melt = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25 }

// the left half is the mirror image of the right, so x is never negative here
export const egg = (cx, cy, cz, rx, ry, rz, pitch = 0) => {
  const c = Math.cos(pitch), s = Math.sin(pitch)
  return (x, y, z) => {
    const X = x - cx, dy = y - cy, dz = z - cz, Y = dy * c - dz * s, Z = dy * s + dz * c // pitch lifts the front
    const k0 = Math.hypot(X / rx, Y / ry, Z / rz), k1 = Math.hypot(X / (rx * rx), Y / (ry * ry), Z / (rz * rz))
    return k1 < 1e-6 ? -Math.min(rx, ry, rz) : (k0 * (k0 - 1)) / k1
  }
}
export const limb = ([ax, ay, az], [bx, by, bz], r0, r1) => {
  const ux = bx - ax, uy = by - ay, uz = bz - az, l = ux * ux + uy * uy + uz * uz
  return (x, y, z) => {
    const t = clamp(((x - ax) * ux + (y - ay) * uy + (z - az) * uz) / l)
    return Math.hypot(x - ax - ux * t, y - ay - uy * t, z - az - uz * t) - r0 - (r1 - r0) * t
  }
}

const EYE = [0.2, 0.755, 0.27], NECK = [0, 0.52, 0.06] // the head turns about the neck
const TORSO = [ // shape, how softly it melts into the rest
  [egg(0, 0.35, -0.12, 0.29, 0.25, 0.4, 0.62), 0.1],
  [egg(0, 0.17, -0.3, 0.22, 0.17, 0.2), 0.12],
  [egg(0, 0.45, 0.14, 0.235, 0.21, 0.21), 0.12],
  [egg(0, 0.61, 0.24, 0.3, 0.155, 0.27, 0.08), 0.1],
  [egg(0, 0.585, 0.4, 0.215, 0.105, 0.17, 0.05), 0.1],
  [egg(EYE[0] - 0.012, EYE[1] - 0.02, EYE[2] - 0.035, 0.112, 0.11, 0.115), 0.06],
]
const toes = (from, tips, r) => tips.flatMap((t) => [[limb(from, t, r * 1.15, r * 0.8), 0.035], [egg(...t, r * 1.7, r * 1.05, r * 1.7), 0.02]])
const LEGS = [
  [limb([0.17, 0.2, -0.3], [0.4, 0.25, 0.06], 0.135, 0.085), 0.06], // thigh
  [limb([0.4, 0.23, 0.06], [0.37, 0.07, -0.25], 0.075, 0.05), 0.03], // shin
  [limb([0.37, 0.06, -0.25], [0.45, 0.035, 0.1], 0.05, 0.034), 0.04], // long foot
  ...toes([0.45, 0.034, 0.1], [[0.38, 0.026, 0.29], [0.49, 0.026, 0.33], [0.61, 0.026, 0.24]], 0.024),
  [limb([0.19, 0.42, 0.14], [0.32, 0.24, 0.17], 0.08, 0.055), 0.07], // upper arm
  [limb([0.32, 0.24, 0.17], [0.235, 0.05, 0.31], 0.055, 0.036), 0.04],
  ...toes([0.235, 0.04, 0.31], [[0.12, 0.026, 0.41], [0.22, 0.026, 0.47], [0.33, 0.026, 0.42]], 0.022),
]
const field = (list) => (x, y, z) => list.reduce((d, [f, k]) => melt(d, f(x, y, z), k), 9)
const torso = field(TORSO), legs = field(LEGS)
const frog_ = (x, y, z) => { x = Math.abs(x); return melt(torso(x, y, z), legs(x, y, z), 0.035) }

// surface nets: one vertex in every cell the surface passes through, joined up across the edges.
// f: the field, S: size of a cell, lo and n: corner and number of cells. Mirrored in x
export function net(f, S, lo, n) {
  const at = (i, j, k) => i + n[0] * (j + n[1] * k), d = new Float32Array(n[0] * n[1] * n[2])
  for (let k = 0; k < n[2]; k++) for (let j = 0; j < n[1]; j++) for (let i = 0; i <= n[0] >> 1; i++) d[at(i, j, k)] = d[at(n[0] - 1 - i, j, k)] = f(lo[0] + i * S, lo[1] + j * S, lo[2] + k * S)
  const ids = new Int32Array(d.length).fill(-1), pos = [], index = []
  const step = [1, n[0], n[0] * n[1]]
  for (let k = 0; k < n[2] - 1; k++) for (let j = 0; j < n[1] - 1; j++) for (let i = 0; i < n[0] - 1; i++) {
    const c = at(i, j, k), sum = [0, 0, 0]
    let hits = 0
    for (let a = 0; a < 3; a++) for (let q = 0; q < 4; q++) { // the 12 edges
      const b = (a + 1) % 3, e = (a + 2) % 3, off = [0, 0, 0]
      off[b] = q & 1
      off[e] = q >> 1
      const p = c + off[0] * step[0] + off[1] * step[1] + off[2] * step[2], d0 = d[p], d1 = d[p + step[a]]
      if (d0 < 0 === d1 < 0) continue
      off[a] = d0 / (d0 - d1)
      for (let m = 0; m < 3; m++) sum[m] += off[m]
      hits++
    }
    if (!hits) continue
    ids[c] = pos.length / 3
    pos.push(lo[0] + (i + sum[0] / hits) * S, lo[1] + (j + sum[1] / hits) * S, lo[2] + (k + sum[2] / hits) * S)
  }
  for (let k = 1; k < n[2] - 1; k++) for (let j = 1; j < n[1] - 1; j++) for (let i = 1; i < n[0] - 1; i++) {
    const c = at(i, j, k)
    for (let a = 0; a < 3; a++) {
      const inside = d[c] < 0
      if (inside === d[c + step[a]] < 0) continue
      const u = step[(a + 1) % 3], v = step[(a + 2) % 3]
      const [p, q, r, s] = [ids[c - u - v], ids[c - v], ids[c], ids[c - u]]
      index.push(...(inside ? [p, q, r, p, r, s] : [p, r, q, p, s, r]))
    }
  }
  const geo = new THREE.BufferGeometry().setIndex(index), count = pos.length / 3, normal = new Float32Array(count * 3), e = S * 0.2
  for (let i = 0; i < count; i++) {
    const [x, y, z] = pos.slice(i * 3, i * 3 + 3)
    const g = [f(x + e, y, z) - f(x - e, y, z), f(x, y + e, z) - f(x, y - e, z), f(x, y, z + e) - f(x, y, z - e)], l = Math.hypot(...g) || 1
    g.forEach((v, m) => (normal[i * 3 + m] = v / l))
  }
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('normal', new THREE.BufferAttribute(normal, 3))
  return geo
}

function sculpt() {
  const geo = net(frog_, 0.0185, [-0.74, -0.06, -0.62], [81, 54, 66]), pos = geo.attributes.position, part = new Float32Array(pos.count * 2)
  for (let i = 0; i < pos.count; i++) {
    const x = Math.abs(pos.getX(i)), y = pos.getY(i), z = pos.getZ(i)
    const isLeg = smooth(-0.02, 0.03, torso(x, y, z) - legs(x, y, z))
    part[i * 2] = isLeg
    part[i * 2 + 1] = (1 - isLeg) * smooth(0.36, 0.6, y + z * 0.35) * smooth(-0.12, 0.12, z) // how far it follows the head
  }
  geo.setAttribute('part', new THREE.BufferAttribute(part, 2))
  return geo
}

export const NOISE = /* glsl */ `
float hash3(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float noise3(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash3(i), hash3(i + vec3(1,0,0)), f.x), mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x), mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x), f.y), f.z); }`

function skin({ back, dark, belly }, u) {
  const mat = new THREE.MeshPhysicalMaterial({ roughness: 0.42, clearcoat: 0.55, clearcoatRoughness: 0.28 })
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u, { uBack: { value: new THREE.Color(back) }, uDark: { value: new THREE.Color(dark) }, uBelly: { value: new THREE.Color(belly) } })
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
        attribute vec2 part; uniform vec2 uTurn; uniform float uBreath; varying vec3 vRest; varying vec3 vRestN; varying float vLeg;
        vec3 nod(vec3 p, float k) {
          float a = uTurn.x * k, b = uTurn.y * k;
          p.yz = mat2(cos(a), sin(a), -sin(a), cos(a)) * p.yz;
          p.xz = mat2(cos(b), -sin(b), sin(b), cos(b)) * p.xz;
          return p;
        }`)
      .replace('#include <beginnormal_vertex>', 'vRest = position; vRestN = normal; vLeg = part.x;\nvec3 objectNormal = nod(normal, part.y);')
      .replace('#include <begin_vertex>', `
        vec3 sac = position - vec3(0.0, 0.46, 0.34), flank = vec3(abs(position.x), position.yz) - vec3(0.26, 0.33, -0.1);
        vec3 transformed = position + normal * (1.0 - part.x) * uBreath * (0.035 * exp(-dot(sac, sac) * 60.0) + 0.01 * exp(-dot(flank, flank) * 30.0));
        transformed = nod(transformed - vec3(${NECK.join()}), part.y) + vec3(${NECK.join()});`)
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        uniform mat3 normalMatrix; uniform vec3 uBack, uDark, uBelly; varying vec3 vRest; varying vec3 vRestN; varying float vLeg; ${NOISE}`)
      .replace('#include <map_fragment>', `{
        vec3 p = vRest; float side = abs(p.x);
        float lips = 0.553 + 0.55 * side * side - 0.02 * smoothstep(0.1, 0.0, side); // the smile
        float smile = lips - p.y;
        float blot = noise3(p * vec3(9.0, 9.0, 7.0)) * 0.65 + noise3(p * 23.0) * 0.35;
        float pale = smoothstep(-0.015, 0.05, mix(0.2 + (p.z + 0.35) * 0.75 - p.y, smile, smoothstep(0.0, 0.2, p.z)) + (blot - 0.5) * 0.05) * (1.0 - vLeg);
        pale = max(pale, vLeg * smoothstep(-0.35, -0.8, vRestN.y) * 0.8);
        vec3 tone = mix(uBack, uDark, smoothstep(0.53, 0.63, blot) * smoothstep(-0.35, 0.35, vRestN.y) * 0.85);
        tone = mix(tone, uDark, vLeg * smoothstep(0.35, 0.75, sin(p.z * 34.0 + side * 16.0 + blot * 3.0)) * smoothstep(0.05, 0.12, p.y) * 0.75); // banded legs
        tone *= 0.88 + 0.24 * noise3(p * 60.0);
        tone = mix(tone, uBelly * (0.92 + 0.12 * blot), pale);
        vec2 ear = vec2(p.y - 0.6, p.z - 0.06); // the round eardrum behind the eye
        float drum = length(ear) * step(0.18, side) * (1.0 - vLeg) + step(side, 0.18) + vLeg;
        tone = mix(tone, uDark * 0.8, smoothstep(0.052, 0.046, drum) * (0.35 + 0.65 * smoothstep(0.034, 0.042, drum)));
        float front = smoothstep(0.14, 0.2, p.z) * (1.0 - vLeg);
        tone *= 1.0 - 0.88 * front * smoothstep(0.0085, 0.003, abs(smile)); // mouth
        tone *= 1.0 - 0.85 * smoothstep(0.013, 0.007, length(vec2(side - 0.062, p.y - 0.648))) * smoothstep(0.4, 0.45, p.z); // nostrils
        diffuseColor.rgb = tone; }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { // fine warts
          vec3 q = vRest * 55.0; float h = noise3(q);
          vec3 lean = vec3(noise3(q + vec3(0.4, 0.0, 0.0)) - h, noise3(q + vec3(0.0, 0.4, 0.0)) - h, noise3(q + vec3(0.0, 0.0, 0.4)) - h);
          normal = normalize(normal - normalMatrix * lean * 0.22);
        }`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * 0.05; // light soaks through thin wet skin')
  }
  return mat
}

// pupil: half its width and height, 1 is the edge of the iris
export function eyes({ back, iris, pupil = [0.62, 0.46] }, u) {
  const mat = new THREE.MeshPhysicalMaterial({ roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.03 })
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u, { uIris: { value: new THREE.Color(iris) }, uLidC: { value: new THREE.Color(back) }, uPupil: { value: new THREE.Vector2(...pupil) } })
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vD;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvD = position;')
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uGaze, uIris, uLidC; uniform vec2 uPupil; uniform float uLid; varying vec3 vD; float lid_;')
      .replace('#include <map_fragment>', `
        vec3 d = normalize(vD), r = normalize(cross(vec3(0.0, 1.0, 0.0), uGaze)), up = cross(uGaze, r);
        vec2 q = vec2(dot(d, r), dot(d, up)); float R = dot(d, uGaze) > 0.0 ? length(q) : 2.0 - length(q);
        float ray = sin(atan(q.y, q.x) * 23.0) * 0.5 + sin(atan(q.y, q.x) * 41.0 + 2.0) * 0.5;
        vec3 c = uIris * mix(1.3, 0.5, smoothstep(0.4, 0.95, R)) * (1.0 + 0.16 * ray);
        c = mix(c, uIris * 0.12, smoothstep(0.93, 1.02, R));
        float pupil = R > 1.0 ? 9.0 : length(q / uPupil);
        c = mix(uIris * 1.7, c, smoothstep(1.0, 1.16, pupil));
        c = mix(vec3(0.004), c, smoothstep(0.95, 1.02, pupil));
        lid_ = max(smoothstep(-0.02, 0.02, d.y - mix(0.62, -0.75, uLid)), smoothstep(0.02, -0.02, d.y + 0.72));
        diffuseColor.rgb = mix(c, uLidC * 0.8, lid_);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        vec2 spark = q - vec2(-0.2, 0.26);
        totalEmissiveRadiance += (vec3(1.0) * smoothstep(0.15, 0.115, length(spark)) + uIris * 0.12 * smoothstep(0.3, 0.5, R)) * (1.0 - lid_) * step(0.0, dot(d, uGaze));`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness, 0.5, lid_);')
  }
  return mat
}

let body // sculpted when the first frog is needed
export function frog(look, seed = 0) {
  body ??= sculpt()
  const root = new THREE.Group(), head = new THREE.Group()
  const u = { uTurn: { value: new THREE.Vector2() }, uBreath: { value: 0 }, uLid: { value: 0 } }
  const hide = new THREE.Mesh(body, skin(look, u))
  const ball = new THREE.SphereGeometry(0.1, 40, 28), gazes = []
  head.position.set(...NECK)
  head.rotation.order = 'YXZ'
  for (const s of [-1, 1]) {
    const uGaze = { value: new THREE.Vector3(s, 0, 1).normalize() }
    gazes.push([s, uGaze.value])
    const eye = new THREE.Mesh(ball, eyes(look, { ...u, uGaze }))
    eye.position.set(s * (EYE[0] + 0.012) - NECK[0], EYE[1] - NECK[1], EYE[2] - NECK[2])
    head.add(eye)
  }
  root.add(hide, head)
  root.traverse((m) => m.isMesh && (m.castShadow = m.receiveShadow = true))

  const v = new THREE.Vector3(), aim = new THREE.Vector3(0, 0, 1)
  let wink = 1 + seed
  return {
    root,
    // target: what it looks at (world). k: how fast it turns there, 1 is at once
    step(t, target, k) {
      root.worldToLocal(v.copy(target)).sub(head.position)
      const yaw = Math.max(-0.75, Math.min(0.75, Math.atan2(v.x, v.z))), pitch = Math.max(-0.28, Math.min(0.3, -Math.atan2(v.y - 0.2, Math.hypot(v.x, v.z))))
      const turn = u.uTurn.value
      turn.x += (pitch * 0.7 + 0.025 * Math.sin(t * 0.9 + seed) - turn.x) * k
      turn.y += (yaw * 0.75 + 0.05 * Math.sin(t * 0.37 + seed * 2) - turn.y) * k
      head.rotation.set(turn.x, turn.y, 0)
      head.updateMatrixWorld()
      head.worldToLocal(v.copy(target)).add({ x: 0, y: -0.22, z: -0.2 }).normalize() // the eyes finish the turn
      v.z = Math.max(v.z, 0.6)
      aim.lerp(v.normalize(), Math.min(1, k * 2.5)).normalize()
      for (const [s, gaze] of gazes) gaze.copy(aim).add({ x: s * 0.95, y: 0.06, z: 0 }).normalize() // set wide: each eye looks out to its own side as well
      u.uBreath.value = 0.5 + 0.5 * Math.sin(t * 4.2 + seed * 3) * (0.6 + 0.4 * Math.sin(t * 0.6 + seed))
      if (t > wink + 0.26 || t < wink - 9) wink = t + 1.6 + 4 * Math.abs(Math.sin(t * 12.9 + seed))
      u.uLid.value = clamp(1 - Math.abs(t - wink - 0.13) / 0.1)
    },
  }
}
