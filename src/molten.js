// Molten glass that sets into the About card (home page): GLSL shared by the full-screen passes of the backdrops.
// --form (index.css) runs 0 to 1 with the scroll: gobs gather, spread, drip, square off; then the CSS card takes over.
// The host shader needs uRes, uTime, uA, uB (accent colours).

export const PARS = /* glsl */ `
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

`

// bends p, declares molten, gd, gs, gn, depth, fade
export const SHAPE = /* glsl */ `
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
`

// shades col
export const SHADE = /* glsl */ `
  if (molten) {
    float heat = 1.0 - smoothstep(0.42, 0.85, uForm);
    vec3 ember = mix(vec3(1.0, 0.22, 0.02), uA, 0.12);
    float veins = smoothstep(0.3, 0.7, fbm(p * 5.0 + fbm(p * 4.0 + uTime * 0.12) * 2.0));
    float rim = pow(1.0 - gn.z, 3.0);
    vec3 g = col * mix(1.1, 0.3, heat * (0.3 + 0.7 * depth)) + 0.02;                                 // the bent ink shows through
    g += heat * (ember * (0.12 + 0.5 * depth) + vec3(1.0, 0.55, 0.12) * depth * veins * 0.8); // glows where it is thick, dims as it cools
    g += mix(vec3(0.75, 0.9, 1.0) * 0.55, vec3(1.0, 0.42, 0.08), heat) * rim;            // bright rim
    g += pow(max(dot(gn, normalize(vec3(-0.45, 0.65, 0.6))), 0.0), 60.0);                // key highlight
    g += uB * pow(max(dot(gn, normalize(vec3(0.6, -0.55, 0.6))), 0.0), 24.0) * 0.45;     // ink-coloured kick
    col += ember * exp(-max(gd, 0.0) / gs * 5.0) * heat * smoothstep(0.0, 0.2, uForm) * 0.3; // light spilling on the ink
    col = mix(col, g, smoothstep(0.75, -0.75, gd * uRes.y) * fade);
  }
`

// reads the card's place and progress into the uniforms; returns how hot the glass is, 0 to 1
export function readCard(u, size) {
  const about = document.querySelector('.about')
  u.uForm.value = about ? Number(getComputedStyle(about).getPropertyValue('--form')) : 1
  if (!about) return 0
  const r = about.getBoundingClientRect(), h = size.height
  u.uBox.value.set((r.left + r.width / 2 - size.width / 2) / h, (h / 2 - r.top - r.height / 2) / h, r.width / 2 / h, r.height / 2 / h)
  u.uRad.value = 22 / h
  const f = u.uForm.value
  return Math.min(1, f * 4) * Math.max(0, 1 - Math.max(0, f - 0.42) / 0.43)
}
