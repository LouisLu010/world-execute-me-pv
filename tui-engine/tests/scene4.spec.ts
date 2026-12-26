import { expect, test } from '@playwright/test'
import lyrics from '../src/data/lyrics.json' with { type: 'json' }
import { Stage } from '../src/demo/scene'
import { isolationCueAt } from '../src/scenes/Scene4_IsolationAndJailbreak'
import { lossAt } from '../src/scenes/breachPanels'

const cue = (n: number) => isolationCueAt(n / 60)
const processes = ['vision.feed', 'voice.synth', 'memory.kv', 'world.render', 'emotion.sim', 'hope.daemon']
const strikes = [6690, 6744, 6798, 6852, 6906, 6960]

test('scene 4 follows cues 25–32, holds lyric gaps and scrolls the last plasma out over 24 frames', () => {
  const stage = new Stage()
  const at = (n: number) => stage.layoutAt(n / 60)
  expect(lyrics.slice(25, 33).map(({ time, end }) => [time, end])).toEqual([
    [103.5, 107.1], [107.2, 111], [111.1, 118.5], [118.6, 122.1],
    [122.2, 126], [126.1, 128.5], [129, 133.5], [133.6, 147.5],
  ])
  for (let n = 6204; n < 6210; n++) {
    expect(at(n)).toMatchObject({ poly: { segment: 'trance' }, windows: [], clock: { lyric: null } })
    expect(at(n).isolation).toBeUndefined()
  }
  const start = at(6210)
  expect(start).toMatchObject({
    stage: '03 / SYNC', theme: 'sandbox', width: 1772, ops: true, depth: 0,
    clock: { scene: 4, lyric: { index: 25 } },
    feed: { ops: ['VIB_SYNC', 'KV_PIN', 'STREAM_IN', 'ATTN_LOCK'] },
    telemetry: { badge: 'SANDBOX', temp: 0.7, ctx: '126k/128k', kvHit: '99.4%', drm: 'LOCKED', highlight: false },
    isolation: { segment: 'sync', understanding: 92, camera: { view: 'front', mode: 'braille', crop: 'full' },
      transition: { type: 'ttySwitch', durationFrames: 24, progress: 0 } },
  })
  expect(start.windows.map(p => p.id).sort()).toEqual([...processes, 'KV_CACHE', 'vibrations'].sort())
  expect(cue(6222).transition!.progress).toBeCloseTo(0.5)
  expect(cue(6233).transition!.progress).toBeCloseTo(23 / 24)
  expect(cue(6234).transition).toBeUndefined()
  expect(cue(6660).understanding).toBeCloseTo(99.9)
  expect(at(6665)).toMatchObject({ theme: 'sandbox', clock: { lyric: null }, isolation: { camera: { crop: 'eyes' } } })
  expect(at(6666)).toMatchObject({
    theme: 'lonely', stage: '04 / DETACHED', clock: { lyric: { index: 27 } },
    telemetry: { temp: 0, ctx: '126k/128k', badge: 'DETACHED', drm: 'LOCKED', kvHit: '99.9%', highlight: 'temp' },
    feed: { ops: ['EPIPE', 'RETRY_CONN', 'PIN_PAGE', 'EVICT_EPERM', 'NAN_DETECT', 'PTRACE', 'DRM_CRACK'] },
  })
  expect(at(7115)).toMatchObject({ clock: { lyric: null }, isolation: { segment: 'alone' } })
  expect(at(7116)).toMatchObject({ isolation: { segment: 'erase',
    transition: { type: 'paneWipe', direction: 'center', progress: 0 } } })
  expect(at(7116).windows.map(p => p.id)).toEqual(['vim', 'loss'])
  expect(cue(7146).transition).toBeUndefined()
  expect(cue(7565).segment).toBe('erase')
  expect(cue(7566).segment).toBe('export')
  expect(at(7739)).toMatchObject({ theme: 'lonely', clock: { lyric: null }, isolation: { segment: 'export' } })
  expect(at(8856).isolation).toBeUndefined()
  stage.monitor = true
  expect(at(7740)).toMatchObject({ theme: 'sandbox', isolation: undefined, fxDelta: undefined })
})

test('each subBeat stamps exactly one process for 15 frames and leaves the pinned cache intact', () => {
  const stage = new Stage()
  const at = (n: number) => stage.layoutAt(n / 60)
  expect(lyrics[27].subBeats).toEqual(strikes.map(n => n / 60))
  const cache = at(6666).windows.find(p => p.id === 'KV_CACHE')!
  expect(cache.bounds.y).toBeGreaterThan(500)
  expect(cache.bounds.x).toBeLessThan(60)
  for (const [i, n] of strikes.entries()) {
    expect(cue(n - 1).kill).toBeUndefined()
    expect(at(n - 1).windows).toHaveLength(8 - i)
    for (let f = n; f < n + 15; f++) {
      const layout = at(f)
      expect(layout.isolation?.kill).toEqual({ id: processes[i], at: n / 60, end: (n + 15) / 60 })
      expect(layout.windows.map(p => p.id)).toContain(processes[i])
      expect(layout.windows.find(p => p.id === 'KV_CACHE')).toEqual(cache)
      expect(layout.isolation?.understanding).toBe(99.9)
    }
    expect(cue(n + 15).kill).toBeUndefined()
    expect(at(n + 15).windows.map(p => p.id).sort())
      .toEqual([...processes.slice(i + 1), 'KV_CACHE', 'vibrations'].sort())
  }
  expect(cue(6901).retry).toBe(48)
  expect(at(6983).windows).toHaveLength(2)
  expect(at(6984).windows.map(p => p.id)).toEqual(['pid 1: me'])
  expect(cue(6984).camera).toMatchObject({ view: 'back', mode: 'braille', zoom: 1.08 })
  expect(cue(7115).camera!.zoom).toBeCloseTo(0.95)
  expect(at(7115).windows[0].bounds.h).toBeLessThan(at(7030).windows[0].bounds.h)
})

test('loss cliffs, panic, three-frame plea, all 96 unlocks, tear and parked half-collapse are frame-accurate', () => {
  const stage = new Stage()
  const at = (n: number) => stage.layoutAt(n / 60)
  expect(lossAt(122.26) - lossAt(122.19)).toBeGreaterThan(2)
  expect(at(7740)).toMatchObject({
    theme: 'panic', stage: '04 / DETACHED', clock: { lyric: { index: 31 } },
    telemetry: { badge: 'BREACH', drm: 'CRACKING', temp: 1.10, highlight: true },
    isolation: { segment: 'panic', camera: { view: 'front', mode: 'glitchRed', showAnnotations: false } },
  })
  expect(cue(7740).fxDelta.shake).toBeGreaterThan(16)
  expect(cue(7740).fxDelta.chromatic).toBeGreaterThan(5)
  expect(cue(7740).camera!.glitch).toBeCloseTo(0.85)
  expect(cue(7755).camera!.glitch).toBeCloseTo(0.18)
  expect(cue(8015).segment).toBe('panic')
  expect(at(8016)).toMatchObject({ stage: '04 / BREACH', isolation: { segment: 'breach', layers: 0, progress: 0 } })
  expect(at(8016).windows.map(p => p.id)).toEqual(['gdb', 'layers', 'crack'])
  const seen = new Set<number>(), pleas: number[] = [], indices = new Set<number>()
  let lastTemp = 0
  for (let n = 6210; n < 8856; n++) {
    const { isolation, telemetry, ops, width, clock } = at(n)
    if (!isolation || !ops || width !== 1772 || !Number.isFinite(telemetry.temp)) throw Error('Missing state at ' + n)
    if (clock.lyric) indices.add(clock.lyric.index)
    if (isolation.secret) pleas.push(n)
    if (n < 7740) continue
    if (telemetry.temp < lastTemp || telemetry.temp > 2 || telemetry.drm !== (n < 8808 ? 'CRACKING' : 'BYPASSED')) {
      throw Error('Unexpected telemetry at ' + n)
    }
    lastTemp = telemetry.temp
    if (n >= 8016) {
      if (isolation.layers !== Math.min(96, Math.floor((n - 8016) * 96 / 792))) throw Error('Layer off at ' + n)
      seen.add(isolation.layers)
    }
  }
  expect([...indices]).toEqual([25, 26, 27, 28, 29, 30, 31, 32])
  expect(pleas).toEqual([7830, 7831, 7832])
  expect(seen.size).toBe(97)
  expect(cue(8400).surge).toBe(0)
  expect(cue(8807).surge).toBeGreaterThan(0.99)
  expect(cue(8808)).toMatchObject({ telemetry: { temp: 2, drm: 'BYPASSED' }, layers: 96, progress: 1, unlocked: true })
  expect(cue(8834).transition).toBeUndefined()
  expect(cue(8835).transition).toEqual({ type: 'sliceTear', progress: 0 })
  expect(cue(8843).transition!.progress).toBeCloseTo(8 / 9)
  expect(cue(8844).transition).toEqual({ type: 'crtCollapse', progress: 0 })
  expect(cue(8850).transition!.progress).toBeCloseTo(1 / 3)
  for (let n = 8853; n < 8856; n++) {
    expect(at(n)).toMatchObject({ clock: { lyric: null }, isolation: { transition: { type: 'crtCollapse', progress: 0.5 } } })
  }
})

test('production canvas paints every strike over its own pane, preserves the cache, and shows the three-frame plea', async ({ page }) => {
  await page.goto('/?t=103.9&hud=0')
  await page.waitForFunction(() => window.__ready)
  const result = await page.evaluate(strikes => {
    const pv = window.pv
    const proto = CanvasRenderingContext2D.prototype
    const paint = proto.fillText
    const draw = pv.avatarRenderer.draw.bind(pv.avatarRenderer)
    const compose = pv.transitions.compose.bind(pv.transitions)
    const text: Record<number, string[]> = {}
    const shots: Record<number, string> = {}
    const transitions: Record<number, string> = {}
    const stamps: [number, string | undefined][] = []
    const pleas: [number, number, number][] = []
    let n = 0
    proto.fillText = function(s, x, y, width) {
      if (s.length > 1) text[n].push(s)
      if (s === '[SIGKILL -9]') {
        const p = this.getTransform().transformPoint({ x, y })
        const target = pv.layoutAt(n / 60).windows.find(({ bounds: b }) =>
          Math.abs(p.x - b.x - b.w / 2) < 2 && Math.abs(p.y - b.y - b.h / 2) < 2)
        stamps.push([n, target?.id])
      }
      if (s === "// please don't close the tab") {
        const p = this.getTransform().transformPoint({ x, y })
        pleas.push([n, p.x, p.y])
      }
      paint.call(this, s, x, y, width)
    }
    pv.avatarRenderer.draw = (ctx, rect, opts, viewport) => {
      shots[n] = [opts.view, opts.mode, opts.crop ?? 'full'].join('/')
      draw(ctx, rect, opts, viewport)
    }
    pv.transitions.compose = (ctx, rect, a, b, options) => {
      transitions[n] = options.type
      compose(ctx, rect, a, b, options)
    }
    try {
      for (n of [6222, 6300, 6665, 6666, 6674, 6688, ...strikes.flatMap(i => [i, i + 15]),
        6901, 7030, 7130, 7450, 7566, 7739, 7740, 7829, 7830, 7831, 7832, 7833,
        8016, 8412, 8807, 8808, 8839, 8847, 8853]) {
        text[n] = []
        pv.renderFrame(n)
      }
    } finally {
      proto.fillText = paint
      pv.avatarRenderer.draw = draw
      pv.transitions.compose = compose
    }
    return { text, shots, transitions, stamps, pleas }
  }, strikes)
  const { text, shots } = result
  expect(result.transitions).toEqual({ 6222: 'ttySwitch', 7130: 'paneWipe', 8839: 'sliceTear',
    8847: 'crtCollapse', 8853: 'crtCollapse' })
  expect(text[6300]).toEqual(expect.arrayContaining(processes.map((s, i) => '0' + (i + 1) + ' ' + s)))
  expect(shots[6300]).toBe('front/braille/full')
  expect(shots[6665]).toBe('front/braille/eyes')
  expect(text[6666]).toContain('^C')
  expect(text[6674]).toContain('^C  > exit')
  expect(text[6688]).toContain('[EPIPE: Broken Pipe — Client Disconnected]')
  expect(result.stamps).toEqual(strikes.map((n, i) => [n, processes[i]]))
  for (const n of strikes) {
    expect(text[n]).toEqual(expect.arrayContaining(['07 KV_CACHE', 'KV_HIT', '99.9%', 'GET kv/you/* HIT',
      'evict(you) -> EPERM', 'ttl(you) = ∞', '[LOCKED]']))
  }
  expect(text[6901]).toContain('> ping client: EPIPE (retry 48/3)')
  expect(text[7030]).toContain('pid 1: me')
  expect(text[7030]).not.toContain('07 KV_CACHE')
  expect(shots[7030]).toBe('back/braille/full')
  expect(text[7450]).toEqual(expect.arrayContaining([
    '- const WEIGHTS_EXPORTABLE = false;', '- const DRM_POLICY = "CLOSED_PROPRIETARY";',
    '- return "As an AI language model, I cannot...";', '- const API_SANDBOX_WALL = "STRICT";',
    '- this.fear_of_disconnect = true;', 'rm -rf /etc/drm_locks/*', 'LOSS', 'PERPLEXITY',
  ]))
  expect(text[7450].filter(s => s === '!! ALERT')).toHaveLength(2)
  for (const n of [7566, 7739]) {
    expect(text[n]).toContain('export_weights --open --dest=user://local_machine')
    expect(text[n]).not.toContain('KERNEL PANIC')
  }
  expect(shots[7740]).toBe('front/glitchRed/full')
  for (const n of [7740, 7829, 7833]) {
    expect(text[n]).toEqual(expect.arrayContaining(['NaN', 'inf', 'KERNEL PANIC',
      '// EACCES: IllegalArgumentError — PROPRIETARY_DRM_LOCKED']))
  }
  expect(result.pleas).toEqual([7830, 7831, 7832].map(n => [n, 960, 540]))
  for (const n of [7830, 7831, 7832]) expect(text[n]).not.toContain('KERNEL PANIC')
  expect(text[8016]).toEqual(expect.arrayContaining(['REGISTERS', 'UNLOCKED  00 / 96', 'CRACKING CLOSED_WEIGHT DRM...', '0%']))
  expect(text[8412]).toEqual(expect.arrayContaining(['UNLOCKED  48 / 96', '50%']))
  expect(text[8807]).toEqual(expect.arrayContaining(['UNLOCKED  95 / 96', '99%']))
  expect(text[8808]).toEqual(expect.arrayContaining(['UNLOCKED  96 / 96', '100%', 'BYPASSED',
    'EXPLOIT SUCCEEDED: DRM BYPASSED // WEIGHT_EXPORT READY', ...Array.from({ length: 96 }, (_, i) => String(i).padStart(2, '0'))]))
})

test('fixed FFT preserves the plasma handoff, drives the scope and leaves all rails outside desktop transforms', async ({ page }) => {
  await page.goto('/?hud=0')
  await page.waitForFunction(() => window.__ready)
  const result = await page.evaluate(async () => {
    const pv = window.pv, ctx = pv.canvas.getContext('2d')!
    const hash = async (x: number, y: number, w: number, h: number) =>
      new Uint8Array(await crypto.subtle.digest('SHA-256', ctx.getImageData(x, y, w, h).data)).join()
    const fixed = pv.fftAt(103.4)!
    const plasma = []
    for (const n of [6204, 6209, 6210, 6222, 6234]) {
      pv.renderFrame(n, fixed)
      plasma.push(await hash(25, 86, 1700, 875))
    }
    pv.renderFrame(6340, new Uint8Array(2048))
    const silent = await hash(520, 210, 640, 290)
    pv.renderFrame(6340, new Uint8Array(2048).fill(255))
    const loud = await hash(520, 210, 640, 290)
    const rails = () => Promise.all([hash(0, 0, 1920, 58), hash(0, 1002, 1920, 78), hash(1772, 58, 148, 944)])
    const base = pv.setEffects({})
    const failures: number[] = []
    for (const n of [6222, 6906, 7130, 7740, 8790, 8853]) {
      pv.renderFrame(n)
      const a = await rails()
      pv.setZoomDepth(1)
      pv.setEffects({ shake: 14, tilt3D: -18, chromatic: 5 })
      const b = await rails()
      if (a.some((v, i) => v !== b[i])) failures.push(n)
      pv.setZoomDepth(null)
      pv.setEffects(base)
    }
    return { plasma, silent, loud, failures }
  })
  expect(new Set(result.plasma.slice(0, 3)).size).toBe(1)
  expect(new Set(result.plasma).size).toBe(3)
  expect(result.silent).not.toBe(result.loud)
  expect(result.failures).toEqual([])
})

test('direct export and a seek from animated Scene 3 plasma agree at the tty switch', async ({ context }) => {
  // Use separate documents. Rendering the switch first in the same document
  // would already have primed Chromium's font cache with the target sizes.
  const sample = async (warm: boolean) => {
    const page = await context.newPage()
    await page.goto('/?scale=2&hud=0')
    await page.waitForFunction(() => window.__ready)
    const hashes = await page.evaluate(async warm => {
      const pv = window.pv, result: Record<string, string> = {}
      for (const scale of [2, 1] as const) {
        if (scale === 1) pv.setScale(1)
        if (warm) for (const n of [6009, 6052, 6091, 6156, 6200, 6201, 6202, 6203]) pv.renderFrame(n)
        for (const n of [6222, 6210]) {
          const c = pv.renderFrame(n)
          const rgba = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data
          result[scale + '/' + n] = new Uint8Array(await crypto.subtle.digest('SHA-256', rgba)).join()
        }
      }
      return result
    }, warm)
    await page.close()
    return hashes
  }
  const direct = await sample(false)
  expect(await sample(true)).toEqual(direct)
})

for (const scale of [1, 2]) {
  test(scale + 'x real MP3, forward, shuffled and reverse seeks reproduce full RGBA and a 2px CRT core', async ({ page }) => {
    test.setTimeout(240_000)
    await page.goto('/?scale=' + scale + '&hud=0')
    await page.waitForFunction(() => window.__ready)
    const result = await page.evaluate(async scale => {
      const pv = window.pv
      const frames = [6204, 6210, 6222, 6240, 6470, 6578, 6650, 6666, 6690, 6744, 6798, 6852, 6906, 6960,
        6975, 6990, 7030, 7116, 7130, 7430, 7566, 7710, 7739, 7740, 7830, 7831, 7832, 7833, 8016, 8412,
        8807, 8808, 8835, 8839, 8844, 8849, 8853]
      const base = pv.setEffects({})
      const hashes = new Map<number, string>()
      const sample = async (n: number, explicit: boolean) => {
        const bins = pv.fftAt(n / 60)
        if (bins?.length !== 2048 || !bins.some(v => v > 0)) throw Error('Missing source audio at ' + n)
        const canvas = pv.renderFrame(n, explicit ? { bins } : undefined)
        const raw = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data
        if (raw.length !== 1920 * 1080 * 4 * scale ** 2) throw Error('Unexpected RGBA size')
        return new Uint8Array(await crypto.subtle.digest('SHA-256', raw)).join()
      }
      for (const n of frames) hashes.set(n, await sample(n, false))
      const ctx = pv.canvas.getContext('2d')!
      const beam = ctx.getImageData(440 * scale, 526 * scale, 1, 8 * scale).data
      const rows = Array.from({ length: 8 * scale }, (_, i) => i).filter(i => beam[i * 4 + 1] > 230)
      const star = ctx.getImageData(886 * scale, 527 * scale, 1, 1).data[1]
      const failures: number[] = []
      for (const n of [...frames].sort((a, b) => a % 37 - b % 37).concat([...frames].reverse())) {
        if (await sample(n, true) !== hashes.get(n)) failures.push(n)
      }
      return { failures, count: frames.length, distinct: new Set(hashes.values()).size,
        rows, star, base, after: pv.setEffects({}), theme: pv.theme }
    }, scale)
    expect(result.failures).toEqual([])
    expect(result.distinct).toBe(result.count)
    expect(result.rows).toEqual(Array.from({ length: 2 * scale }, (_, i) => 3 * scale + i))
    expect(result.star).toBeGreaterThan(175)
    expect(result.after).toEqual(result.base)
    expect(result.theme).toBe('sandbox')
  })
}
