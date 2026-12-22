import { expect, test } from '@playwright/test'
import { sceneAt } from '../src/engine/lyrics'
import { avatarQuality } from '../src/engine/AvatarRenderer'

test('five acts start at zero and at the incoming scene cue, even on backward seeks', () => {
  const times = [0, 29.7, 74.2, 103.5, 147.6]
  for (let i = times.length - 1; i >= 0; i--) {
    expect(sceneAt(times[i])).toMatchObject({ scene: i + 1, localTime: 0 })
    if (i) expect(sceneAt(times[i] - 0.01)).toMatchObject({ scene: i, lyric: null })
  }
  expect(sceneAt(0).lyric).toBeNull()
  expect(sceneAt(0.2).lyric?.index).toBe(0)
  expect(sceneAt(211.9).scene).toBe(5)
})

test('default soundtrack and HUD start at frame zero, scene overrides do not leak across seeks', async ({ page }) => {
  await page.goto('/')
  await page.waitForFunction(() => window.__ready)
  const p = await page.evaluate(() => {
    const pv = window.pv
    return [pv.time, pv.duration, pv.fftAt(0)?.length, pv.playing, pv.lyricAt(0)]
  })
  expect(p[0]).toBe(0)
  expect(p[1]).toBeGreaterThan(211)
  expect(p.slice(2)).toEqual([2048, false, null])
  await expect(page.locator('#seek')).toHaveValue('0')
  await expect(page.locator('#filename')).toHaveText('bgm.mp3')
  const snapshots = await page.evaluate(async () => {
    const pv = window.pv
    pv.setSceneHandler(2, ({ localTime }) => ({
      telemetry: { badge: 'ROOT', temp: localTime / 10, highlight: 'ctx' },
      depth: 2, footers: { HYPERVISOR: 'other guest online' },
    }))
    const results = []
    for (const t of [31.7, 147.6, 29.68, 31.7]) {
      const canvas = pv.seek(t)
      const pixels = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data
      const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', pixels)).join()
      results.push({ hash, telemetry: pv.telemetry, process: pv.layoutAt(t).layers.map(l => l.process) })
    }
    pv.setSceneHandler(2, null)
    pv.setHUD(false)
    return results
  })
  expect(snapshots[0]).toEqual(snapshots[3])
  expect(snapshots[0]).toMatchObject({ telemetry: { badge: 'ROOT', temp: 0.2, highlight: 'ctx' },
    process: ['other guest online', ''] })
  expect(snapshots[2]).toMatchObject({
    telemetry: { badge: 'SANDBOX', temp: 0.7, ctx: '18k/128k', drm: 'LOCKED', kvHit: '94.2%' }, process: [],
  })
  expect(snapshots[1]).toMatchObject({
    telemetry: { badge: 'SANDBOX', temp: 0.7, ctx: '12k/128k', highlight: false }, process: [],
  })
  await expect(page.locator('#hud')).toBeHidden()
})

test('partial telemetry, legacy badge and two independent process captions update their pixels', async ({ page }) => {
  await page.goto('/?bgm=0&t=6')
  await page.waitForFunction(() => window.__ready)
  const result = await page.evaluate(async () => {
    const pv = window.pv
    pv.setZoomDepth(2)
    const ctx = pv.canvas.getContext('2d')!
    const hash = async (x: number, y: number, w: number, h: number) => {
      const pixels = ctx.getImageData(x, y, w, h).data
      return new Uint8Array(await crypto.subtle.digest('SHA-256', pixels)).join()
    }
    const sample = () => Promise.all([hash(680, 2, 890, 50), hash(104, 882, 650, 36),
      hash(36, 940, 650, 36), hash(0, 1002, 1920, 78)])
    const states = [await sample()]
    pv.setTelemetry({ temp: 1.4, ctx: '126k/128k', badge: 'ROOT' })
    states.push(await sample())
    pv.setTelemetry({ highlight: true })
    states.push(await sample())
    pv.setStatusBadge('PANIC')
    pv.setShellFooter('DOCKER', 'worker.01 / running')
    states.push(await sample())
    pv.setShellFooter('HYPERVISOR', 'guest.02 / idle')
    states.push(await sample())
    pv.setShellFooter('DOCKER', null)
    states.push(await sample())
    return { states, telemetry: pv.telemetry }
  })
  expect(result.telemetry).toEqual({ temp: 1.4, ctx: '126k/128k', highlight: true, badge: 'PANIC',
    drm: 'LOCKED', kvHit: '94.2%' })
  const states = result.states
  expect(new Set(states.map(s => s[0])).size).toBe(4)
  expect(states.map(s => s[1] !== states[0][1])).toEqual([false, false, false, true, true, false])
  expect(states.map(s => s[2] !== states[0][2])).toEqual([false, false, false, false, true, true])
  expect(new Set(states.map(s => s[3])).size).toBe(1)
})

test('4K portrait fades into transparency, quality changes sampling and jitter, strong tears pulse', async ({ page }) => {
  expect([avatarQuality(), avatarQuality(-1), avatarQuality(2)]).toEqual([1, 0.2, 1])
  await page.goto('/?bgm=0&t=6&scale=2&mode=braille&view=portrait&quality=0.3')
  await page.waitForFunction(() => window.__ready)
  await page.locator('#effects').click()
  await expect(page.locator('#quality-value')).toHaveText('0.30')
  await page.locator('#quality').press('End')
  expect(await page.evaluate(() => window.pv.avatar?.quality)).toBe(1)
  const results = await page.evaluate(async () => {
    const { avatarRenderer } = window.pv
    const canvas = document.createElement('canvas')
    canvas.width = 2000
    canvas.height = 1600
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!
    ctx.scale(2, 2)
    async function render(mode: 'braille' | 'glitchRed', t: number, quality?: number, glitch?: number, audioEnergy = 1) {
      ctx.clearRect(0, 0, 1000, 800)
      avatarRenderer.draw(ctx, { x: 0, y: 0, w: 1000, h: 800 },
        { view: 'portrait', mode, t, quality, glitch, audioEnergy })
      const data = ctx.getImageData(0, 0, 2000, 1600).data
      return new Uint8Array(await crypto.subtle.digest('SHA-256', data)).join()
    }
    const native = await render('braille', 6)
    const opacity = [1350, 1460, 1550].map(y => {
      const row = ctx.getImageData(800, y, 400, 12).data
      let sum = 0
      for (let i = 3; i < row.length; i += 4) sum += row[i]
      return sum
    })
    return {
      opacity,
      native, explicit: await render('braille', 6, 1), silent: await render('braille', 6, 1, 0, 0),
      reduced: await render('braille', 6, 0.3), jitter: await render('braille', 6 + 1 / 60, 0.3),
      clear: await render('glitchRed', 6, 1, 0.15), between: await render('glitchRed', 6.25, 1, 1),
      burst: await render('glitchRed', 6, 1, 1), reverse: await render('braille', 6, 0.3),
    }
  })
  expect(results.opacity[0]).toBeGreaterThan(results.opacity[1])
  expect(results.opacity[1]).toBeGreaterThan(results.opacity[2] * 5)
  expect(results.native).toBe(results.explicit)
  expect(results.silent).not.toBe(results.native)
  expect(results.native).not.toBe(results.reduced)
  expect(results.reduced).toBe(results.reverse)
  expect(results.reduced).not.toBe(results.jitter)
  expect(results.clear).toBe(results.between)
  expect(results.clear).not.toBe(results.burst)
})
