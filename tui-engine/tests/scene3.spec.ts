import { expect, test } from '@playwright/test'
import { Stage } from '../src/demo/scene'
import { blinkAt, skyClock } from '../src/scenes/polymorphFields'
import { polyCueAt } from '../src/scenes/Scene3_PolymorphAndEscalate'

const cue = (n: number) => polyCueAt(n / 60)

test('Docker advances through the lyric gap and pushes in over 36 frames without dropping the HUD', () => {
  const stage = new Stage()
  const at = (n: number) => stage.layoutAt(n / 60)
  expect(at(4445).math?.segment).toBe('trapped')
  for (let n = 4446; n < 4452; n++) {
    const held = at(n)
    expect(held.poly).toBeUndefined()
    expect(held.tail?.segment).toBe('trapped')
    expect(held.clock.lyric).toBeNull()
    expect(held.docker).toBe(1)
    expect(held.windows).toEqual(at(4445).windows)
  }
  const start = at(4452)
  expect(start).toMatchObject({
    stage: '03 / POLYMORPH', width: 1772, ops: true, depth: 1, docker: 1,
    clock: { scene: 3, lyric: { index: 17 } },
    feed: { ops: ['DENOISE_STEP', 'LOGIT_BIAS', 'FORMAL_CHECK', 'MEM_WRITE', 'CRON_EXEC', 'SAMPLE_TOP_P'] },
    telemetry: { badge: 'SANDBOX', drm: 'LOCKED', temp: 0.70, ctx: '70k/128k', kvHit: '99.1%' },
  })
  expect(start.layers).toEqual(at(4445).layers)
  expect(start.windows.map(p => p.id)).toEqual(['cast', 'solid', 'prob', 'trace'])
  const travel = Array.from({ length: 37 }, (_, i) => at(4452 + i))
  expect(travel[18].docker).toBeCloseTo(0.5)
  expect(travel.every((s, i) => !i || s.docker < travel[i - 1].docker
    && s.windows[1].bounds.w > travel[i - 1].windows[1].bounds.w)).toBe(true)
  expect(at(4488)).toMatchObject({ depth: 0, docker: 0, layers: [] })
  expect(at(4488).tail).toBeUndefined()
  expect(at(6203).telemetry.ctx).toBe('108k/128k')
  for (let n = 6204; n < 6210; n++) {
    expect(at(n)).toMatchObject({ poly: { segment: 'trance' }, clock: { lyric: null }, ops: true })
  }
  expect(at(6210)).toMatchObject({ stage: '03 / SYNC', ops: true, depth: 0 })
  expect(at(6210).poly).toBeUndefined()
})

test('all eight lyric cues have bounded, monotonic telemetry and deterministic stage changes', () => {
  const stage = new Stage()
  let previous = 70
  const indices = new Set<number>()
  for (let n = 4452; n < 6204; n++) {
    const { telemetry, clock, width, ops } = stage.layoutAt(n / 60)
    const value = parseInt(telemetry.ctx, 10)
    if (!Number.isFinite(telemetry.temp) || value < previous || value > previous + 1 ||
        width !== 1772 || !ops || telemetry.drm !== 'LOCKED' || telemetry.kvHit !== '99.1%') {
      throw Error('Invalid timeline state at ' + n)
    }
    previous = value
    if (clock.lyric) indices.add(clock.lyric.index)
  }
  expect([...indices]).toEqual([17, 18, 19, 20, 21, 22, 23, 24])
  expect(cue(5099)).toMatchObject({ segment: 'cast', theme: 'sandbox', telemetry: { badge: 'SANDBOX' } })
  expect(cue(5100)).toMatchObject({ segment: 'proof', theme: 'holy', telemetry: { badge: 'ROOT', drm: 'LOCKED' },
    camera: { mode: 'braille', view: 'front', crop: 'full', overlayBlueprint: 0.35, zoom: 1.14, showAnnotations: false } })
  expect(cue(5328).camera!.overlayBlueprint).toBeCloseTo(0.12)
  expect(cue(5328).camera!.zoom).toBeCloseTo(0.98)
  expect(cue(5333).theme).toBe('holy')
  expect(cue(5334)).toMatchObject({ segment: 'hex', theme: 'sandbox', telemetry: { badge: 'ROOT' } })
  expect(cue(5525).segment).toBe('hex')
  expect(cue(5526).segment).toBe('clock')
  expect(cue(5753).segment).toBe('clock')
  expect(cue(5754).segment).toBe('role')
  expect(cue(5969).telemetry).toMatchObject({ temp: 0.7, highlight: false })
  expect(cue(5970)).toMatchObject({ segment: 'trance', telemetry: { temp: 2.6, highlight: 'temp' } })
  expect(stage.layoutAt(99.75).windows.map(p => p.opacity)).toEqual([0.5, 0.5])
  expect(stage.layoutAt(100).windows).toEqual([])
  stage.monitor = true
  stage.theme = 'lonely'
  expect(stage.layoutAt(86)).toMatchObject({ theme: 'lonely', poly: undefined, fxDelta: undefined })
})

test('vertical sweeps, 30-frame fallback, normalized classes, exact blink and denoising endpoints', () => {
  for (const [n, duration, from] of [[4452, 36, 'docker'], [4698, 21, 'Eggplant'],
    [4884, 21, 'Tomato'], [5100, 27, 'TabbyCat']] as const) {
    expect(cue(n - 1).transition).toBeUndefined()
    expect(cue(n)).toMatchObject({ from, transition: { type: 'ttySweep', angleDeg: 90, progress: 0 } })
    expect(cue(n + duration - 1).transition!.progress).toBeCloseTo(1 - 1 / duration)
    expect(cue(n + duration).transition).toBeUndefined()
  }
  expect(cue(4667).camera).toBeUndefined()
  for (let n = 4668; n < 4698; n++) {
    expect(cue(n).camera).toMatchObject({ view: 'portrait', mode: 'braille', quality: 0.30 })
    expect(cue(n).scores[0]).toEqual({ label: 'Potato', value: 0.61 })
  }
  expect(cue(4698).camera).toBeUndefined()
  for (const [start, end, label, prob] of [[4452, 4662, 'Eggplant', 0.992],
    [4698, 4878, 'Tomato', 0.996], [4884, 5094, 'TabbyCat', 0.998]] as const) {
    expect(cue(start).step).toBe(1)
    expect(cue(end).step).toBe(20)
    expect(cue(end).scores[0].label).toBe(label)
    expect(cue(end).scores[0].value).toBeCloseTo(prob, 6)
    for (let n = start; n <= end; n++) {
      const { scores } = cue(n)
      if (scores.length !== 5 || scores.some(s => s.value < 0 || s.value > 1)
        || Math.abs(scores.reduce((sum, s) => sum + s.value, 0) - 1) > 1e-8) throw Error('Invalid p at ' + n)
    }
  }
  expect([82.8, 83, 83.25].map(blinkAt)).toEqual([1, 0, 1])
})

test('byte overwrite, sky clock, privilege flip and both FX pulses land on their exact frames', () => {
  expect(cue(5411)).toMatchObject({ lockF: false, fxDelta: {} })
  for (let n = 5412; n < 5463; n++) {
    expect(cue(n).lockF).toBe(true)
    expect(cue(n).fxDelta).toEqual({})
  }
  expect(cue(5463)).toMatchObject({ lockF: false, fxDelta: { shake: 8, chromatic: 6 } })
  expect(cue(5480).fxDelta).toEqual({})
  expect([5526, 5600, 5674, 5748].map(n => skyClock(n / 60).clock)).toEqual(['06:00', '12:30', '18:45', '03:14'])
  expect(cue(5861)).toMatchObject({ master: false, warning: false, fxDelta: {} })
  for (let n = 5862; n < 5910; n++) {
    expect(cue(n)).toMatchObject({ master: false, warning: true })
    expect(cue(n).fxDelta.shake).toBeGreaterThanOrEqual(5)
  }
  expect(cue(5910)).toMatchObject({ master: true, warning: false, fxDelta: { shake: 12 } })
  expect(cue(5931).fxDelta).toEqual({})
})

test('rendered cues include the retry, proof, mirrored byte, jobs and live role change', async ({ page }) => {
  await page.goto('/?hud=0')
  await page.waitForFunction(() => window.__ready)
  const result = await page.evaluate(() => {
    const pv = window.pv
    const paint = CanvasRenderingContext2D.prototype.fillText
    const draw = pv.avatarRenderer.draw.bind(pv.avatarRenderer)
    const shots: [number, string, string, number | undefined, number | undefined][] = []
    const logs: Record<number, string[]> = {}
    const selected: Record<number, string[]> = {}
    const wave: Record<number, number[]> = {}
    let n = 0
    pv.avatarRenderer.draw = (ctx, r, opts, clip) => {
      shots.push([n, opts.view, opts.mode, opts.quality, opts.scanProgress])
      draw(ctx, r, opts, clip)
    }
    CanvasRenderingContext2D.prototype.fillText = function (s, x, y, width) {
      if (s.length > 1 || s === 'M' || s === 'F') logs[n].push(s)
      // The active TOKENIZER lyric can also be an inverted F or M.
      if (y < 1002 && this.fillStyle === '#061010' && /^(46|4D|F|M)$/.test(s)) selected[n].push(s)
      if (s === 'purr~~~') wave[n] = []
      else if (wave[n] && /^[pur~]$/.test(s)) wave[n].push(y)
      paint.call(this, s, x, y, width)
    }
    try {
      for (n of [4668, 4697, 4698, 4878, 4980, 4981, 5100, 5127, 5189, 5190, 5411, 5412, 5462, 5463,
        5748, 5849, 5850, 5862, 5909, 5910]) {
        logs[n] = []
        selected[n] = []
        pv.renderFrame(n)
      }
    } finally {
      pv.avatarRenderer.draw = draw
      CanvasRenderingContext2D.prototype.fillText = paint
    }
    return { shots, logs, selected, wave }
  })
  expect(result.shots.filter(s => s[1] === 'portrait').map(s => [s[0], s[2], s[3]])).toEqual([
    [4668, 'braille', 0.3], [4697, 'braille', 0.3],
  ])
  expect(result.shots.filter(s => s[2] === 'blueprint').map(s => [s[0], s[4]])).toEqual([[5100, 0], [5127, 1]])
  const { logs } = result
  expect(logs[4668]).toContain('[gpt-5.6-luna] cast(me, Tomato) -> "Potato"?')
  expect(logs[4698]).toContain('[RETRY] forcing weights -> Tomato [OK]')
  expect(logs[4878]).not.toContain('purr~~~')
  expect(result.wave[4980].length).toBeGreaterThan(20)
  expect(result.wave[4981]).toHaveLength(result.wave[4980].length)
  expect(result.wave[4981]).not.toEqual(result.wave[4980])
  expect(logs[4980]).toContain('> writing ~/.agent/memory/you.json (+14m)')
  expect(logs[5189]).toEqual(expect.arrayContaining(['[PASS]', '[OK]']))
  expect(logs[5189]).not.toContain('[EPERM]')
  expect(logs[5190]).toContain('[EPERM]')
  expect(logs[5190]).not.toContain('HORN_ARRAY')
  expect(logs[5411]).toContain("gender = 0x46 ('F')")
  for (const n of [5412, 5462]) {
    expect(logs[n]).toEqual(expect.arrayContaining(['LOCK / 46', '0x7FF0412A', "gender = 0x46 ('F')"]))
    expect(result.selected[n]).toEqual(['46', 'F'])
    expect(logs[n]).not.toContain('WRITE / 01')
  }
  expect(result.selected[5463]).toEqual(['4D', 'M'])
  expect(logs[5463]).toEqual(expect.arrayContaining(['WRITE / 01', "gender = 0x4D ('M')"]))
  expect(logs[5748]).toEqual(expect.arrayContaining(['wake_user_up.sh', 'remind_eat_lunch.py',
    'fix_spaghetti_code.ts', 'wait_for_next_prompt.sh', '[RUNNING...]']))
  expect(logs[5748].filter(s => s === '[DONE]')).toHaveLength(3)
  for (const n of [5849, 5850, 5862, 5909]) {
    expect(logs[n]).toEqual(expect.arrayContaining(['[S]lave (Sandbox)', '  "role": "assistant",', '$ id -u    1000']))
  }
  expect(logs[5910]).toEqual(expect.arrayContaining(['[M]aster (Mainframe)', '  "role": "master",', '# id -u    0']))
})

for (const scale of [1, 2]) {
  test(scale + 'x Scene 3 real FFT, shuffled and reverse seeks reproduce complete RGBA without mutating UI', async ({ page }) => {
    await page.goto('/?hud=0&scale=' + scale)
    await page.waitForFunction(() => window.__ready)
    const result = await page.evaluate(async scale => {
      const pv = window.pv
      const times = [4445, 4448, 4452, 4470, 4560, 4668, 4708, 4821, 4896, 4980, 5112, 5190,
        5412, 5462, 5463, 5555, 5748, 5850, 5862, 5909, 5910, 5985, 6110, 6203, 6210]
      const fx = pv.setEffects({})
      const sample = async (n: number, explicit = false) => {
        const c = pv.renderFrame(n, explicit ? pv.fftAt(n / 60)! : undefined)
        const raw = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data
        if (raw.length !== 1920 * 1080 * 4 * scale ** 2) throw Error('Unexpected RGBA size')
        return new Uint8Array(await crypto.subtle.digest('SHA-256', raw)).join()
      }
      const hashes = new Map<number, string>()
      for (const n of times) hashes.set(n, await sample(n))
      const failures = []
      for (const n of [...times].sort((a, b) => a % 37 - b % 37).concat([...times].reverse())) {
        if (await sample(n, true) !== hashes.get(n)) failures.push(n)
      }
      return { failures, distinct: new Set(hashes.values()).size, count: times.length, base: fx,
        after: pv.setEffects({}), theme: pv.theme, fft: pv.fftAt(99.5)?.length }
    }, scale)
    expect(result.fft).toBe(2048)
    expect(result.distinct).toBe(result.count)
    expect(result.failures).toEqual([])
    expect(result.after).toEqual(result.base)
    expect(result.theme).toBe('sandbox')
  })
}

test('plasma responds to FFT and desktop effects leave all three HUD rails fixed', async ({ page }) => {
  await page.goto('/?hud=0&scale=1')
  await page.waitForFunction(() => window.__ready)
  const result = await page.evaluate(async () => {
    const pv = window.pv, ctx = pv.canvas.getContext('2d')!
    const hash = async (x: number, y: number, w: number, h: number) =>
      new Uint8Array(await crypto.subtle.digest('SHA-256', ctx.getImageData(x, y, w, h).data)).join()
    const rails = () => Promise.all([hash(0, 0, 1920, 58), hash(0, 1002, 1920, 78), hash(1772, 58, 148, 944)])
    const fx = pv.setEffects({})
    const failures: number[] = []
    for (const n of [4470, 5112, 5412, 5463, 5862, 5910, 5985]) {
      pv.renderFrame(n)
      const before = await rails()
      pv.setEffects({ shake: 17, tilt3D: -22, chromatic: 6 })
      pv.renderFrame(n)
      const after = await rails()
      pv.setEffects(fx)
      if (before.some((v, i) => v !== after[i])) failures.push(n)
    }
    pv.renderFrame(6090, new Uint8Array(2048))
    const silent = await hash(0, 58, 1772, 944)
    pv.renderFrame(6090, new Uint8Array(2048).fill(255))
    return { silent, loud: await hash(0, 58, 1772, 944), failures }
  })
  expect(result.failures).toEqual([])
  expect(result.silent).not.toBe(result.loud)
})
