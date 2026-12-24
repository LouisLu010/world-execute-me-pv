import { expect, test } from '@playwright/test'
import { Stage } from '../src/demo/scene'
import { footers, history, router, traces } from '../src/data/scene2'
import { lyricAt } from '../src/engine/lyrics'
import { attentionCell, mathCueAt, mathLayout } from '../src/scenes/Scene2_MathRomance'
import { sineAt, tesseractAt } from '../src/scenes/mathPlots'

const cue = (n: number) => mathCueAt(n / 60)
const layout = (t: number) => mathLayout(t, null, 1772)

test('opening, three 21-frame sweeps and authored cuts use absolute frames across lyric gaps', () => {
  const stage = new Stage()
  const sample = (n: number) => stage.layoutAt(n / 60)
  expect(sample(1775).math).toBeUndefined()
  expect(sample(1776).windows.map(w => w.id)).toEqual(['console'])
  expect(cue(1776).transition).toMatchObject({ type: 'paneWipe', progress: 0, direction: 'center' })
  expect(sample(1777).math?.transition?.progress).toBeCloseTo(1 / 27)
  expect(sample(1781)).toMatchObject({ stage: '01 / BOOT', telemetry: { ctx: '18k/128k' } })
  expect(sample(1782)).toMatchObject({
    stage: '02 / INFERENCE', width: 1772, ops: true, clock: { scene: 2, lyric: { index: 5 } },
    feed: { ops: ['EMBED', 'ROPE_ROT', 'CAUSAL_MASK', 'SOFTMAX', 'BEST_OF_N', 'KV_PIN'] },
    telemetry: { temp: 0.7, ctx: '24k/128k', badge: 'SANDBOX', drm: 'LOCKED', kvHit: '98.1%' },
  })
  expect(cue(1802).transition?.progress).toBeCloseTo(26 / 27)
  expect(cue(1803).transition).toBeUndefined()
  for (const [n, from, segment] of [[2004, 'cube', 'torus'], [2220, 'torus', 'sine'], [2436, 'sine', 'fractal']] as const) {
    expect(cue(n - 1).segment).toBe(from)
    expect(cue(n)).toMatchObject({ segment, from, transition: { type: 'ttySweep', progress: 0 } })
    expect(cue(n + 20).transition?.progress).toBeCloseTo(20 / 21)
    expect(cue(n + 21).transition).toBeUndefined()
  }
  expect(sample(3550).math?.segment).toBe('git')
  expect(sample(3550).clock.lyric).toBeNull()
  expect(sample(4445)).toMatchObject({ telemetry: { ctx: '68k/128k' }, clock: { lyric: { index: 16 } } })
  expect(sample(4446).math).toBeUndefined()
  expect(sample(4452)).toMatchObject({ stage: '03 / POLYMORPH', depth: 0, ops: false })
  const indices = new Set<number>()
  let previous = 24
  for (let i = 1782; i < 4446; i++) {
    const { temp, ctx } = cue(i).telemetry
    const k = Number.parseInt(ctx)
    if (!Number.isFinite(temp) || k < previous || k > previous + 1) throw Error('Invalid telemetry at ' + i)
    previous = k
    const lyric = lyricAt(i / 60)
    if (lyric) indices.add(lyric.index)
  }
  expect([...indices]).toEqual(Array.from({ length: 12 }, (_, i) => i + 5))
})

test('hypercube topology, audio-dependent derivative, recursion failure and masks are reproducible', () => {
  const model = tesseractAt(31.8)
  expect(model.edges).toHaveLength(32)
  expect(model.vertices).toHaveLength(16)
  for (const { from, to, bit } of model.edges) expect(from ^ to).toBe(bit)
  expect(model.vertices.every(v => Number.isFinite(v.x + v.y) && v.distance > 0)).toBe(true)
  expect(tesseractAt(32).vertices).not.toEqual(model.vertices)
  const { x, y, slope, amplitude } = sineAt(38.2, 1152, 625, 0.85)
  expect((y(x + 0.01) - y(x - 0.01)) / 0.02).toBeCloseTo(slope, 6)
  expect(amplitude).toBeGreaterThan(sineAt(38.2, 1152, 625, 0).amplitude)
  expect(cue(2579).locked).toBe(false)
  expect(cue(2580)).toMatchObject({ locked: true, fxDelta: { shake: 6 } })
  expect(cue(2669).locked).toBe(true)
  expect(cue(2670)).toMatchObject({ current: 'AC', locked: false })
  expect(cue(2700).current).toBe('DC')
  expect(cue(2726).current).toBe('AC')
  for (const causal of [true, false]) {
    let on = 0
    for (let r = 0; r < 24; r++) for (let c = 0; c < 24; c++) {
      if (attentionCell(r, c, 45, causal)) on++
    }
    expect(on).toBe(causal ? 300 : 576)
  }
})

test('exactly three character intervals, with camera motion, temperature and ±14° yaw scoped to the cue', () => {
  const spans: number[] = []
  let visible = false
  for (let i = 1776; i <= 4446; i++) {
    if (!!cue(i).camera !== visible) {
      spans.push(i)
      visible = !visible
    }
  }
  expect(spans).toEqual([2100, 2202, 2862, 3102, 4236, 4446])
  expect(traces.find(e => e.at === 35)).toMatchObject({ kind: 'kv_cache', message: 'pin("user_smile")' })
  expect(cue(2100).camera).toMatchObject({ view: 'front', mode: 'braille', crop: 'eyes', zoom: 1.08 })
  expect(cue(2201).camera!.zoom).toBeCloseTo(1.18, 4)
  expect(cue(2201).camera!.panX!).toBeGreaterThan(cue(2100).camera!.panX!)
  expect(cue(2861).telemetry.temp).toBe(0.7)
  expect(cue(2862)).toMatchObject({
    camera: { view: 'front', mode: 'blueprint', overlayBlueprint: 0.4 },
    telemetry: { temp: 1.45, highlight: 'temp' },
  })
  const tilts = Array.from({ length: 240 }, (_, i) => cue(2862 + i).fxDelta.tilt3D!)
  expect(Math.max(...tilts)).toBeCloseTo(14, 1)
  expect(Math.min(...tilts)).toBeCloseTo(-14, 1)
  expect(cue(3102)).toMatchObject({ telemetry: { temp: 0.7, highlight: false }, segment: 'git' })
  expect(cue(3102).fxDelta).toEqual({})
  expect(cue(4236).camera).toMatchObject({ view: 'front', mode: 'braille', crop: 'full', zoom: 1.15, overlayBlueprint: 0.25 })
  expect(cue(4445).camera!.zoom).toBeCloseTo(0.98, 4)
})

test('squash, BSP fan-out, confirmation, flash and two-line container footer', () => {
  expect(history).toHaveLength(8)
  expect(layout(51.7).windows.map(p => p.id)).toEqual(['history', 'rope', 'trace'])
  expect(cue(3305).merge).toBe(0)
  expect(cue(3307).merge).toBeGreaterThan(0)
  for (let n = 3321; n < 3576; n++) expect(cue(n).merge).toBe(1)
  expect(layout(59.6).windows.find(p => p.id === 'sample1')!.opacity).toBe(0)
  const panes = layout(62.5).windows.filter(p => p.id.startsWith('sample'))
  expect(panes).toHaveLength(6)
  expect(panes.every(p => p.opacity === 1 && p.bounds.h > 320 && p.bounds.w > 540)).toBe(true)
  expect(cue(4157).confirmed).toBe(false)
  expect(cue(4158)).toMatchObject({ confirmed: true, flash: 1 })
  expect(cue(4167).flash).toBe(0)
  expect(layout(70.6)).toMatchObject({ docker: 0, depth: 1 })
  const stage = new Stage()
  const end = stage.layoutAt(73.4)
  expect(end.docker).toBe(1)
  expect(end.layers[0]).toMatchObject({ id: 'DOCKER', process: footers.DOCKER })
  expect(footers.DOCKER.split('\n')).toHaveLength(2)
  expect(stage.layoutAt(70.59).layers).toEqual([])
})

test('rendered character calls, router rows, frozen fractal, audio response and fixed HUD', async ({ page }) => {
  await page.goto('/?hud=0')
  await page.waitForFunction(() => window.__ready)
  const result = await page.evaluate(async () => {
    const pv = window.pv, ctx = pv.canvas.getContext('2d')!
    const original = pv.avatarRenderer.draw.bind(pv.avatarRenderer)
    const shots: [number, string, string][] = []
    pv.avatarRenderer.draw = (c, r, options, viewport) => {
      shots.push([options.t, options.mode, options.crop ?? 'full'])
      original(c, r, options, viewport)
    }
    const labels: string[] = []
    const write = CanvasRenderingContext2D.prototype.fillText
    CanvasRenderingContext2D.prototype.fillText = function (s, x, y, width) {
      if (/^\[(ROUTER|BILLING)\]/.test(s)) labels.push(s)
      write.call(this, s, x, y, width)
    }
    for (const n of [2099, 2100, 2202, 2861, 2862, 3102, 3749, 3750, 3814, 4235, 4236, 4446]) pv.renderFrame(n)
    pv.avatarRenderer.draw = original
    CanvasRenderingContext2D.prototype.fillText = write
    const hash = async (x: number, y: number, w: number, h: number) =>
      new Uint8Array(await crypto.subtle.digest('SHA-256', ctx.getImageData(x, y, w, h).data)).join()
    const projection = () => hash(60, 160, 1050, 490)
    pv.renderFrame(2280, new Uint8Array(2048))
    const silent = await projection()
    pv.renderFrame(2280, new Uint8Array(2048).fill(255))
    const loud = await projection()
    pv.renderFrame(2610)
    const lock = await projection()
    pv.renderFrame(2652)
    const hold = await projection()
    const hud = () => Promise.all([hash(0, 0, 1920, 58), hash(0, 1002, 1920, 78), hash(1772, 58, 148, 944)])
    const samples = []
    for (const n of [2892, 4314]) {
      pv.renderFrame(n)
      const before = await hud()
      const fx = pv.setEffects({})
      pv.setEffects({ tilt3D: -33, shake: 9, chromatic: 7 })
      pv.renderFrame(n)
      const after = await hud()
      pv.setEffects(fx)
      samples.push({ before, after })
    }
    return { shots, labels, silent, loud, lock, hold, samples, theme: pv.theme }
  })
  expect(result.shots).toEqual([[35, 'braille', 'eyes'], [47.7, 'blueprint', 'full'], [70.6, 'braille', 'full']])
  expect(result.labels).toEqual(router)
  expect(result.silent).not.toEqual(result.loud)
  expect(result.lock).toEqual(result.hold)
  for (const { before, after } of result.samples) expect(before).toEqual(after)
  expect(result.theme).toBe('sandbox')
})

for (const scale of [1, 2]) {
  test(scale + 'x real soundtrack, shuffled and reversed full-frame RGBA across Scene 2', async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    await page.goto('/?hud=0&scale=' + scale)
    await page.waitForFunction(() => window.__ready)
    const result = await page.evaluate(async scale => {
      const pv = window.pv
      const times = [1775, 1782, 1900, 2014, 2100, 2230, 2310, 2446, 2580, 2670, 2700, 2892, 3102, 3312,
        3588, 3750, 4158, 4251, 4445, 4452]
      const baseline = pv.setEffects({})
      const hashes = new Map<number, string>()
      const failures = []
      const read = async (n: number, explicit = false) => {
        const canvas = pv.renderFrame(n, explicit ? { bins: pv.fftAt(n / 60)! } : undefined)
        const raw = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data
        if (raw.length !== 1920 * 1080 * 4 * scale ** 2) throw Error('Invalid raster size')
        return new Uint8Array(await crypto.subtle.digest('SHA-256', raw)).join()
      }
      for (const n of times) hashes.set(n, await read(n))
      const shuffle = [...times].sort((a, b) => a % 31 - b % 31)
      for (const n of [...shuffle, ...times.reverse()]) {
        if (await read(n, true) !== hashes.get(n)) failures.push(n)
      }
      return { failures, unique: new Set(hashes.values()).size, fft: pv.fftAt(51.7)?.length, baseline, after: pv.setEffects({}) }
    }, scale)
    expect(result.fft).toBe(2048)
    expect(result.unique).toBe(20)
    expect(result.failures).toEqual([])
    expect(result.after).toEqual(result.baseline)
    expect(errors).toEqual([])
  })
}
