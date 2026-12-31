// node src/den.check.js: the boxes on the television stay on the glass and do not overlap, however many shows there are
import assert from 'node:assert'
import { layout } from './den.js'

for (const tall of [false, true]) for (let n = 1; n <= 12; n++) {
  const { W, H, boxes } = layout(n, tall)
  assert.equal(boxes.length, n + 1)
  boxes.forEach(([x, y, w, h], i) => {
    assert(x > 0 && y > 0 && x + w < W && y + h < H, `box ${i} of ${n} leaves the glass`)
    for (const [a, b, c, d] of boxes.slice(i + 1)) assert(x + w <= a || a + c <= x || y + h <= b || b + d <= y, `box ${i} of ${n} overlaps`)
  })
}
console.log('television ok')
