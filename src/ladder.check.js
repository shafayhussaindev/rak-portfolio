// node src/ladder.check.js — the planks land one by one, from the top, and hang still at the end
import assert from 'node:assert'
import { drop } from './ladder.js'

for (const [h, gap] of [[44, 12], [52, 24], [58, 30]]) {
  const rest = Array.from({ length: 7 }, (_, i) => 90 + i * (h + gap)), film = drop(rest, h)
  const lands = film.map((f) => f.findIndex(({ y }) => y >= -12) / 60)
  film.forEach((f, i) => {
    assert(f.every(({ y, tilt }) => Number.isFinite(y) && Math.abs(tilt) < 10), `plank ${i} flies off`)
    assert(f[0].y + rest[i] + h < 0, `plank ${i} starts in sight`)
    assert(Math.max(...f.map(({ y }) => y)) < 24, `plank ${i} overshoots its rope`)
    assert(Math.abs(f.at(-1).y) + Math.abs(f.at(-1).tilt) === 0, `plank ${i} does not end at rest`)
    if (i) assert(lands[i] - lands[i - 1] >= 0.05, `plank ${i} lands together with the one above`)
  })
  console.log(`${h}px planks land at`, lands.map((t) => t.toFixed(2)).join(' '), 's, furthest', Math.max(...film.flat().map(({ y }) => y)).toFixed(1), 'px')
}
