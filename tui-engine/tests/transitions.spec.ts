import { expect, test, type Page } from '@playwright/test'
import { themes } from '../src/engine/theme'
import type { TransitionOptions, WipeDirection } from '../src/engine/TransitionEngine'

test.beforeEach(async ({ page }) => {
  await page.goto('/?bgm=0&hud=0')
  await page.waitForFunction(() => window.__ready)
})

// Solid, distinct RGB triples make it possible to locate the seam without a golden PNG.
async function desktop(page: Page) {
  return page.evaluateHandle(() => {
    const rect = { x: 9, y: 11, w: 480, h: 264 }
    const { x, y, w, h } = rect
    const make = (width: number, height: number, color: string) => {
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!
      ctx.fillStyle = color
      ctx.fillRect(0, 0, width, height)
      return ctx
    }
    const a = make(w, h, '#bc6842').canvas, b = make(w, h, '#224499').canvas
    const out = make(w + 20, h + 22, '#010203')
    const draw = (options: TransitionOptions) => window.pv.transitions.compose(out, rect, a, b, options)
    const pixel = (u: number, v: number) => [...out.getImageData(x + u, y + v, 1, 1).data].slice(0, 3).join()
    const sample = (u: number, v: number) => {
      const rgb = pixel(u, v)
      return rgb === '188,104,66' ? 'A' : rgb === '34,68,153' ? 'B' : rgb
    }
    return { rect, draw, sample, out, a, b }
  })
}

test('BSP edges reveal B in all five directions, sweep follows the signed angle and seed', async ({ page }) => {
  const fixture = await desktop(page)
  const data = await fixture.evaluate(({ draw, sample, out, rect: { w, h } }) => {
    const directions: WipeDirection[] = ['center', 'left', 'right', 'top', 'bottom']
    const sides = directions.map(direction => {
      draw({ type: 'paneWipe', direction, progress: 0.2 })
      return [sample(10, 10), sample(w - 10, 10), sample(w / 2, h / 2), sample(10, h - 10), sample(w - 10, h - 10)]
    })
    const sweep = (angleDeg: number, seed: number) => {
      draw({ type: 'ttySweep', angleDeg, progress: 0.5, seed })
      return out.canvas.toDataURL()
    }
    const angles = [0, 90, 45, 180, -90].map(angle => {
      sweep(angle, 42)
      return [sample(8, 8), sample(w - 8, 8), sample(8, h - 8), sample(w - 8, h - 8)]
    })
    const reference = sweep(0, 42)
    const width = Array.from({ length: w }, (_, i) => sample(i, 120)).filter(v => v !== 'A' && v !== 'B').length
    return { sides, angles, width, changed: reference !== sweep(0, 43), replay: reference === sweep(0, 42) }
  })
  expect(data.sides.map(row => row.join(''))).toEqual(['AABAA', 'BAABA', 'ABAAB', 'BBAAA', 'AAABB'])
  expect(data.angles.map(row => row.join(''))).toEqual(['BABA', 'BBAA', 'BABA', 'ABAB', 'AABB'])
  expect(data.width).toBeGreaterThanOrEqual(60)
  expect(data.width).toBeLessThanOrEqual(90)
  expect(data.changed && data.replay).toBe(true)
})

test('all wipe directions translate A at native pixel pitch and keep B registered at 1x and 2x', async ({ page }) => {
  const errors = await page.evaluate(() => {
    const errors: string[] = []
    const directions: WipeDirection[] = ['center', 'left', 'right', 'top', 'bottom']
    for (const scale of [1, 2]) {
      const w = 480, h = 264
      const make = () => {
        const c = document.createElement('canvas')
        c.width = w * scale
        c.height = h * scale
        return c.getContext('2d', { willReadFrequently: true })!
      }
      const a = make(), b = make(), out = make()
      out.scale(scale, scale)
      for (const direction of directions) {
        const vertical = direction === 'top' || direction === 'bottom'
        const length = (vertical ? h : w) * scale
        // Encode the exact native source coordinate in two channels.
        for (let i = 0; i < length; i++) {
          for (const ctx of [a, b]) {
            ctx.fillStyle = 'rgb(' + (i >> 8) + ',' + (i & 255) + ',' + (ctx === a ? 0 : 255) + ')'
            if (vertical) ctx.fillRect(0, i, w * scale, 1)
            else ctx.fillRect(i, 0, 1, h * scale)
          }
        }
        window.pv.transitions.compose(out, { x: 0, y: 0, w, h }, a.canvas, b.canvas,
          { type: 'paneWipe', direction, progress: 0.2 })
        const row = vertical ? out.getImageData(0, 0, 1, length).data : out.getImageData(0, 0, length, 1).data
        // Exclude the separator's entire glow. Even a barely visible fringe
        // changes the low byte of a coordinate, particularly at 2x.
        const dividers = []
        for (let i = 0; i < length; i++) {
          if (row[4 * i] > 200) dividers.push(i)
        }
        const offsets = new Set<number>()
        let revealed = 0
        for (let i = 0; i < length; i++) {
          if (dividers.some(edge => Math.abs(i - edge) <= 16 * scale)) continue
          const [hi, lo, source] = row.subarray(i * 4, i * 4 + 3)
          const offset = (hi * 256 + lo) - i
          if (source === 0) offsets.add(offset)
          else if (source === 255 && offset === 0) revealed++
          else errors.push([scale, direction, i, 'resampled'].join('/'))
        }
        if (offsets.has(0) || offsets.size !== (direction === 'center' ? 2 : 1) || revealed < length / 5) {
          errors.push([scale, direction, revealed, ...offsets].join('/'))
        }
      }
    }
    return errors
  })
  expect(errors).toEqual([])
})

test('sweep belt removes both source patterns beneath the glyphs in every orientation', async ({ page }) => {
  const fixture = await desktop(page)
  const results = await fixture.evaluate(({ a, b, out, rect, draw }) => {
    const cx = rect.x + rect.w / 2, cy = rect.y + rect.h / 2
    return [0, 90, -33, 145].map(angleDeg => {
      const belt = (color: string) => {
        for (const source of [a, b]) {
          const brush = source.getContext('2d')!
          brush.fillStyle = color
          brush.fillRect(0, 0, source.width, source.height)
        }
        draw({ type: 'ttySweep', progress: 0.5, angleDeg })
        return out.getImageData(cx - 20, cy - 20, 40, 40).data
      }
      const dark = belt('#000'), light = belt('#fff')
      return dark.every((v, i) => v === light[i])
    })
  })
  expect(results).toEqual([true, true, true, true])
})

test('virtual console shows a black sync band, cyan-white rail and opposite jitter for exactly two frames', async ({ page }) => {
  const fixture = await desktop(page)
  const data = await fixture.evaluate(({ draw, sample, out, rect: { x, y, w, h } }) => {
    const sync = [18, 24, 41].map(durationFrames => {
      const events = []
      for (let i = 0; i <= durationFrames; i++) {
        draw({ type: 'ttySwitch', progress: i / durationFrames, durationFrames })
        const column = out.getImageData(x + 80, y, 1, h).data
        let dark = 0, white = 0
        for (let j = 0; j < column.length; j += 4) {
          if (column[j] + column[j + 1] + column[j + 2] === 0) dark++
          if (column[j] + column[j + 1] + column[j + 2] === 765) white++
        }
        if (dark || white) {
          let left = 0, right = 0
          while (left < w && sample(left, 8) === '3,13,12') left++
          while (right < w && sample(w - 1 - right, 8) === '3,13,12') right++
          events.push({ i, dark, white, left, right })
        }
      }
      return events
    })
    draw({ type: 'ttySwitch', progress: 0.4 })
    return { sync, scroll: [sample(20, 12), sample(20, h - 12)] }
  })
  expect(data.scroll).toEqual(['A', 'B'])
  expect(data.sync.map(events => events.map(e => e.i))).toEqual([[9, 10], [12, 13], [20, 21]])
  for (const events of data.sync) {
    for (const { dark } of events) {
      expect(dark).toBeGreaterThan(28) // exclude the glowing scan line from the 60 px band
      expect(dark).toBeLessThanOrEqual(60)
    }
    expect(events[0]).toMatchObject({ white: 2, left: 20, right: 0 })
    expect(events[1]).toMatchObject({ white: 2, left: 0, right: 16 })
  }
})

test('CRT converges into a 2 px core, expands rapidly and fades the flash through 0.72', async ({ page }) => {
  const fixture = await desktop(page)
  const data = await fixture.evaluate(({ draw, sample, rect: { w, h } }) => {
    const collapse = [0.18, 0.27, 0.45, 0.5, 0.55, 0.6, 0.72].map(progress => {
      draw({ type: 'crtCollapse', progress })
      const rows = Array.from({ length: h }, (_, y) => sample(1, y))
      return { white: rows.filter(c => c === '255,255,255').length, centre: sample(w / 2, h / 2 - 10),
        near: rows[h / 2 - 10], far: rows[h / 2 - 58] }
    })
    // The black area above the expanding raster isolates the flash envelope.
    const light = Array.from({ length: 11 }, (_, i) => {
      draw({ type: 'crtCollapse', progress: 0.55 + 0.17 * i / 10 })
      return Number(sample(0, 0).split(',')[0])
    })
    return { collapse, light }
  })
  const c = data.collapse
  expect(Number(c[1].near.split(',')[1])).toBeGreaterThan(Number(c[0].near.split(',')[1]))
  expect(c.slice(2, 5).map(s => s.white)).toEqual([2, 2, 2])
  expect(c[3].centre).not.toBe(c[3].near)
  expect(Math.abs(data.light[0] - 191)).toBeLessThanOrEqual(1)
  expect(Math.abs(data.light[5] - 48)).toBeLessThanOrEqual(1)
  expect(data.light[10]).toBe(0)
  expect(data.light.slice(1).every((v, i) => v < data.light[i])).toBe(true)
  expect(c[5].far).not.toBe('0,0,0')
  expect(c[6].far).toBe('B')
})

test('seeded tears alternate, split RGB, accelerate and clear all bands before the last frames', async ({ page }) => {
  const fixture = await desktop(page)
  const data = await fixture.evaluate(({ draw, sample, out, rect: { x, y, w, h } }) => {
    draw({ type: 'sliceTear', progress: 0.5, seed: 75 })
    const bands = Array.from({ length: h }, (_, y) => sample(8, y) + sample(w - 8, y))
      .filter((pair, i, rows) => !i || pair !== rows[i - 1])
    const row = new Set(Array.from({ length: w }, (_, x) => sample(x, 0)))
    const travel = [0.35, 0.55, 0.75].map(progress => {
      draw({ type: 'sliceTear', progress, seed: 75 })
      return w - Array.from({ length: w }, (_, i) => sample(i, 0)).indexOf('B')
    })
    draw({ type: 'sliceTear', progress: 0.94, seed: 75 })
    const clear = out.getImageData(x, y, w, h).data.every((v, i) => v === [34, 68, 153, 255][i % 4])
    return { bands, row: [...row], travel, clear }
  })
  expect(data.bands.length).toBeGreaterThan(1)
  expect(data.bands).toEqual(data.bands.map((_, i) => i % 2 ? 'BA' : 'AB'))
  expect(data.row).toEqual(expect.arrayContaining(['A', 'B', '188,104,0']))
  const [start, middle, end] = data.travel
  expect(end - middle).toBeGreaterThan(middle - start)
  expect(data.clear).toBe(true)
})

test('preview frame 240 has bounded strip heights, tightly grouped offsets and a shared exit', async ({ page }) => {
  const fixture = await desktop(page)
  const results = await fixture.evaluate(({ a, b }) => {
    const w = 480, h = 944
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const out = canvas.getContext('2d', { willReadFrequently: true })!
    return [75, 0, 1, 413, 9999].map(seed => {
      const draw = (progress: number) => {
        window.pv.transitions.compose(out, { x: 0, y: 0, w, h }, a, b, { type: 'sliceTear', progress, seed })
        return out.getImageData(0, 0, w, h).data
      }
      const pixels = draw((240 - 220) / 42)
      const heights = [], offsets = []
      let last = -1
      for (let y = 0; y < h; y++) {
        const row = (x: number) => pixels[4 * (y * w + x)]
        const side = row(0)
        if (side !== last) {
          heights.push(0)
          last = side
          let n = 0
          while (n < w && row(side === 34 ? n : w - 1 - n) === 34) n++
          offsets.push(n)
        }
        heights[heights.length - 1]++
      }
      const solidB = draw(0.9).every((v, i) => v === [34, 68, 153, 255][i % 4])
      return { min: Math.min(...heights), max: Math.max(...heights), solidB,
        spread: (Math.max(...offsets) - Math.min(...offsets)) / w }
    })
  })
  for (const { min, max, solidB, spread } of results) {
    expect(min).toBeGreaterThanOrEqual(24)
    expect(max * 2).toBeLessThan(100)
    expect(spread).toBeLessThan(0.035)
    expect(solidB).toBe(true)
  }
})

test('endpoints and bounds are exact, cached buffers survive resize, seek and source repaint', async ({ page }) => {
  const fixture = await desktop(page)
  const checks = await fixture.evaluate(({ draw, sample, rect, a, b, out }) => {
    const { w, h } = rect
    const effects: TransitionOptions['type'][] = ['paneWipe', 'ttySweep', 'ttySwitch', 'sliceTear', 'crtCollapse']
    const pixels = () => out.getImageData(rect.x, rect.y, w, h).data
    const equal = (ref: Uint8ClampedArray) => pixels().every((v, i) => v === ref[i])
    const expected = [a, b].map(source => source.getContext('2d')!.getImageData(0, 0, w, h).data)
    return effects.map(type => {
      draw({ type, progress: 0 })
      const start = equal(expected[0])
      draw({ type, progress: 1 })
      const end = equal(expected[1])
      // Sample before the collapsing raster saturates to white.
      const progress = type === 'crtCollapse' ? 0.28 : 0.42
      draw({ type, progress })
      const reference = pixels()
      const outside = [sample(-1, 0), sample(0, -1), sample(w, 5), sample(5, h)]
      const brush = a.getContext('2d')!
      brush.fillStyle = '#ffffff'
      brush.fillRect(0, 0, w, h)
      draw({ type, progress })
      const changed = !equal(reference)
      brush.fillStyle = '#bc6842'
      brush.fillRect(0, 0, w, h)
      window.pv.transitions.compose(out, { ...rect, w: 90 }, b, a, { type, progress: 0.65 })
      draw({ type, progress })
      return { type, start, end, changed, replay: equal(reference), outside }
    })
  })
  for (const result of checks) expect(result, result.type).toMatchObject({
    start: true, end: true, changed: true, replay: true, outside: Array(4).fill('1,2,3'),
  })
})

test('munmap uses sparse page-local noise, retires the entire rim and leaves clipped pure black', async ({ page }) => {
  const seed = 413
  const result = await page.evaluate(({ seed, ink }) => {
    const canvas = document.createElement('canvas')
    canvas.width = 887
    canvas.height = 481
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!
    const rect = { x: 1, y: 1, w: 883, h: 477 }
    const fill = ctx.fillText.bind(ctx)
    let chars: string[] = []
    ctx.fillText = (text, x, y) => {
      chars.push([text, x, y].join(','))
      fill(text, x, y)
    }
    function fade(p: number, salt = seed) {
      chars = []
      ctx.fillStyle = '#fff'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      window.pv.drawMunmapFade(ctx, rect, p, salt, ink)
    }
    const check = (x: number, y: number, w: number, h: number, color: number) =>
      ctx.getImageData(x, y, w, h).data.every((v, i) => v === (i % 4 === 3 ? 255 : color))
    fade(0.34)
    const retired = check(1, 1, 31, 30, 0)
    const middle = check(370, 180, 120, 110, 255)
    fade(0.6)
    const rim = check(1, 1, 883, 29, 0) && check(1, 449, 883, 29, 0) &&
      check(1, 1, 31, 477, 0) && check(853, 1, 31, 477, 0)
    const centre = check(418, 216, 43, 48, 255)
    fade(0.5)
    const reference = canvas.toDataURL()
    const pattern = chars.join('|')
    const alphabet = [...new Set(chars.map(entry => entry.split(',')[0]))]
    const scattered = alphabet.length >= 4 && alphabet.every(c => c.length === 1)
    fade(0.52)
    const flicker = pattern !== chars.join('|')
    fade(0.5, seed + 1)
    const different = canvas.toDataURL() !== reference
    fade(1)
    const black = check(1, 1, rect.w, rect.h, 0)
    const outside = check(884, 0, 3, 481, 255) && check(0, 478, 887, 3, 255)
    fade(0)
    const untouched = check(0, 0, canvas.width, canvas.height, 255)
    fade(0.5)
    return { scattered, flicker, retired, middle, rim, centre, untouched, outside, black, different,
      replay: canvas.toDataURL() === reference }
  }, { ink: themes.sandbox, seed })
  expect(result).toEqual({ scattered: true, flicker: true, retired: true, middle: true, rim: true, centre: true,
    untouched: true, outside: true, black: true, different: true, replay: true })
})

for (const scale of [1, 2] as const) {
  test(scale + 'x timeline transitions preserve HUD pixels and replay full RGBA in arbitrary order', async ({ page }) => {
    const result = await page.evaluate(async scale => {
      const pv = window.pv
      pv.setScale(scale)
      pv.setOpsVisible(true)
      const ctx = pv.canvas.getContext('2d')!
      const source = (color: string) => {
        const canvas = new OffscreenCanvas(1772 * scale, 944 * scale)
        const brush = canvas.getContext('2d')!
        brush.fillStyle = color
        brush.fillRect(0, 0, canvas.width, canvas.height)
        return canvas
      }
      const canvasA = source('#325a54'), canvasB = source('#46396c')
      const hash = async (x: number, y: number, w: number, h: number) => {
        const bytes = ctx.getImageData(x * scale, y * scale, w * scale, h * scale).data
        return new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)).join()
      }
      const hud = () => Promise.all([hash(0, 0, 1920, 58), hash(0, 1002, 1920, 78), hash(1772, 58, 148, 944)])
      const effects: TransitionOptions[] = [
        { type: 'paneWipe', progress: 0.25 }, { type: 'ttySweep', angleDeg: -23, progress: 0.51 },
        { type: 'ttySwitch', progress: 0.5 }, { type: 'sliceTear', progress: 0.4 }, { type: 'crtCollapse', progress: 0.45 },
      ]
      const frames = effects.map((_, i) => 1782 + i)
      const reference = []
      for (const n of frames) {
        pv.renderFrame(n)
        reference.push(await hud())
      }
      pv.setSceneHandler(2, ({ t }) => ({
        transition: { ...effects[Math.round(t * 60) - 1782], canvasA, canvasB },
        fxDelta: { shake: 7, tilt3D: (t - 29.7) * 420, chromatic: 1.2 },
      }))
      const samples: Record<number, string> = {}
      const captures = []
      for (const n of frames) {
        pv.renderFrame(n)
        captures.push(await hud())
        samples[n] = await hash(0, 0, 1920, 1080)
      }
      const mismatches = []
      for (const n of [1785, 1782, 1784, 1786, 1783, ...frames.reverse()]) {
        pv.renderFrame(n)
        if (await hash(0, 0, 1920, 1080) !== samples[n]) mismatches.push(n)
      }
      return { reference, captures, mismatches }
    }, scale)
    expect(result.captures).toEqual(result.reference)
    expect(result.mismatches).toEqual([])
  })
}

test('time-local theme and clamped FX equal manual composition without writing the controls or previews', async ({ page }) => {
  const data = await page.evaluate(async () => {
    const pv = window.pv
    const hash = async (n: number) => {
      const canvas = pv.renderFrame(n)
      const raw = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data
      return new Uint8Array(await crypto.subtle.digest('SHA-256', raw)).join()
    }
    const base = { shake: 3, chromatic: 1.25, invertFlash: 0.2, tilt3D: 20 }
    const controls = () => ['theme', ...Object.keys(base)].map(id => (document.getElementById(id) as HTMLInputElement).value)
    pv.setTheme('lonely')
    pv.setEffects(base)
    const snapshots = async () => {
      const boot = await hash(1410), gap = await hash(1776), outside = await hash(4452)
      pv.setMonitor(true)
      const monitor = await hash(1800)
      pv.setMonitor(false)
      pv.setAvatar({ mode: 'braille', view: 'portrait' })
      const avatar = await hash(1800)
      pv.setAvatar(null)
      return { boot, gap, outside, monitor, avatar }
    }
    const before = await snapshots()
    const settings = controls()
    const cue = ({ t }: { t: number }) => ({
      theme: t < 30 ? 'holy' as const : 'panic' as const,
      fxDelta: { shake: t - 28, chromatic: -3, invertFlash: 0.25, tilt3D: 32 },
    })
    pv.setSceneHandler(1, cue)
    pv.setSceneHandler(2, cue)
    const at30 = await hash(1800)
    const atStart = await hash(1782)
    const frame = pv.layoutAt(30)
    const manual = { ui: controls(), base: pv.setEffects({}), theme: pv.theme }
    const after = await snapshots()
    const replay = await hash(1800)
    const actor = { mode: 'blueprint', view: 'front' } as const
    pv.setSceneHandler(2, () => ({ theme: 'holy', avatar: actor }))
    const themedActor = await hash(1800)
    pv.setSceneHandler(2, null)
    pv.setTheme('holy')
    pv.setAvatar(actor)
    const manualActor = await hash(1800)
    pv.setAvatar(null)
    pv.setTheme('panic')
    pv.setEffects({ shake: 5, chromatic: 0, invertFlash: 0.45, tilt3D: 45 })
    return { before, after, settings, base, manual, at30, atStart, replay, expected: await hash(1800),
      theme: frame.theme, overflow: frame.overflow, themedActor, manualActor }
  })
  expect(data.manual).toMatchObject({ ui: data.settings, base: data.base, theme: 'lonely' })
  expect(data.before).toEqual(data.after)
  expect(data.theme).toBe('panic')
  expect(data.overflow).toBe(true)
  expect(data.at30).not.toBe(data.atStart)
  expect(data.at30).toBe(data.replay)
  expect(data.at30).toBe(data.expected)
  expect(data.themedActor).toBe(data.manualActor)
})
