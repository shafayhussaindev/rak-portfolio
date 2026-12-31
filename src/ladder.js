// The mobile menu is a rope ladder that drops in from above the screen. This is its fall, worked out once per opening and
// played by the browser as keyframes (App.jsx), so it stays smooth whatever else the page is doing.
// rest: y of every plank once it hangs still, from the top, in px. Returns [{ y: px away from there, tilt: degrees }] per
// plank, one entry per frame (1/60 s). Planks fall as one bundle; each is caught in turn when the rope to the one above it goes
// taut, which tugs on all those above, while the rest knock against it and fall on.
const G = 2600, K = 6000, C = 50, AIR = 1.4 // px/s², rope stiffness and damping per unit of mass, air drag
const THROW = 450 // px/s: dropped with a push, so the first plank shows at once
const KNOCK = 0.3 // share of its speed the bundle keeps each time a plank is caught
const SWAY = 12, CALM = 3.4 // rad/s and damping of a plank tilting on its ropes
export const SECONDS = 2.4

export function drop(rest, height) {
  const n = rest.length, PILE = 9, STEPS = 10, dt = 1 / 60 / STEPS, end = SECONDS * 60
  const y = rest.map((r, i) => -r - height * 1.3 - (n - 1 - i) * PILE), v = rest.map(() => THROW) // piled up just out of sight
  const tilt = rest.map((_, i) => (i % 2 ? -1 : 1) * (3.5 + ((i * 2.7) % 3))), spin = rest.map(() => 0), caught = rest.map(() => false)
  const film = rest.map(() => [])
  for (let f = 0; f <= end; f++) {
    const fade = Math.min(1, (end - f) / 24) // the last tremble dies out completely
    for (let i = 0; i < n; i++) film[i].push({ y: y[i] * fade, tilt: tilt[i] * fade })
    for (let s = 0; s < STEPS; s++) {
      const pull = y.map((q, i) => { // of the rope above plank i. At rest it carries every plank from i down
        const long = q - (i ? y[i - 1] : 0) + ((n - i) * G) / K
        return long > 0 ? Math.max(0, long * K + (v[i] - (i ? v[i - 1] : 0)) * C) : 0
      })
      for (let i = 0; i < n; i++) {
        if (pull[i] && !caught[i]) {
          caught[i] = true
          for (let j = i + 1; j < n; j++) v[j] *= KNOCK
          for (let j = 0; j < i; j++) spin[j] += ((j % 2 ? -1 : 1) * 16) / (i - j)
        }
        v[i] += (G - pull[i] + (pull[i + 1] ?? 0) - AIR * v[i]) * dt
        if (caught[i]) spin[i] -= (SWAY * SWAY * tilt[i] + CALM * spin[i]) * dt
      }
      for (let i = 0; i < n; i++) (y[i] += v[i] * dt), (tilt[i] += spin[i] * dt)
    }
  }
  return film
}
