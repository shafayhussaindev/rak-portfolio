// node src/pageTurn.check.js — the paper follows the finger and never tears off the spine
import assert from 'node:assert'
import { TALL } from './books.js'
import { fold } from './pageTurn.js'

for (let ay = 0; ay <= TALL; ay += TALL / 8) for (let x = -1.2; x <= 1.2; x += 0.05) for (let y = -0.6; y <= TALL + 0.6; y += 0.1) {
  const { dx, dy, c, r } = fold({ x: 1, y: ay }, { x, y }), at = `held ${ay} at ${x}, ${y}`
  assert([dx, dy, c, r].every(Number.isFinite) && r >= 0, at)
  assert(-c <= 1e-6 && dy * TALL - c <= 1e-6, `spine lifted: ${at}`)
  // in easy reach: the held point lands exactly under the finger
  if (Math.abs(y - ay) < (1 - x) * 0.5 && x > -0.5 && x < 0.95 && [0, TALL].every((s) => Math.hypot(x, y - s) < Math.hypot(1, ay - s))) {
    const s = dx + dy * ay - c, k = Math.PI * r - 2 * s
    assert(Math.hypot(1 + dx * k - x, ay + dy * k - y) < 1e-6, `finger lost: ${at}`)
  }
}
console.log('fold ok')
