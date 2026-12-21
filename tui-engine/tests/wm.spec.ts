import { test, expect } from '@playwright/test'
import { TilingWM } from '../src/engine/wm'
import { wm } from '../src/demo/timeline'

test('BSP splits promote sibling subtrees and can reopen closed ids', () => {
  const tree = new TilingWM('A').split(1, 'A', 'B', 'x').split(2, 'B', 'C', 'y', 0.7)
    .close(4, 'A').float(5, 'A', { x: 0, y: 0, w: 400, h: 300 })
  const [b, c, a] = tree.at(7).windows
  expect(b.bounds.w).toBe(1888)
  expect(c.bounds.y).toBeCloseTo(b.bounds.y + b.bounds.h + 18)
  expect(a.floating).toBe(true)
  expect(() => tree.close(3, 'A')).toThrow()
  expect(() => tree.split(8, 'B', 'C', 'x')).toThrow()
})

test('interrupted springs preserve continuity and have no playback history', () => {
  const tree = new TilingWM('A').split(1, 'A', 'B', 'x').split(1.04, 'A', 'C', 'x')
  const width = (s: number) => tree.at(s).windows[0].bounds.w
  const h = 1e-6, w = width(1.04)
  expect(width(1.04 + h) - w).toBeCloseTo(w - width(1.04 - h), 6)
  expect(w).toBeLessThan(width(0))
  expect(w).toBeGreaterThan(width(1.12))
  expect(width(1.04)).toBe(w)
  expect(wm.at(2.32).windows[0].bounds.w).toBeLessThan(wm.at(3.5).windows[0].bounds.w)
})

test('shell bounds reserve separate headers, footers and a global lyric strip', () => {
  const tree = new TilingWM('terminal').zoomOut(1, true).zoomOut(3, 2).zoomOut(5, 3).zoomOut(7, false)
  for (const t of [0, 2.5, 4.5, 6.5, 8.5]) {
    const { windows, layers } = tree.at(t)
    expect(layers.map(layer => layer.level)).toEqual(
      t === 2.5 ? [1] : t === 4.5 ? [2, 1] : t === 6.5 ? [3, 2, 1] : [],
    )
    const boxes = [...layers.map(layer => layer.bounds), windows[0].bounds]
    boxes.forEach((box, index) => {
      expect(box.y + box.h).toBeLessThan(1002)
      if (index) {
        const parent = boxes[index - 1]
        expect(box.y - parent.y).toBeGreaterThanOrEqual(56)
        expect(parent.y + parent.h - (box.y + box.h)).toBeGreaterThanOrEqual(56)
      }
    })
  }
  expect(tree.at(3.08).windows[0].bounds.w).toBeGreaterThan(tree.at(4.5).windows[0].bounds.w)
  expect(() => tree.zoomOut(9, 4)).toThrow()
})
