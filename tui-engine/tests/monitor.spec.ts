import { expect, test } from '@playwright/test'
import { opsAt, tokenizer, tokensAt } from '../src/engine/instruments'
import { themes } from '../src/engine/theme'
import { lyricAt } from '../src/engine/lyrics'
import cues from '../src/data/lyrics.json' with { type: 'json' }

test('token pieces cover every cue, gaps clear, and pinned OPS entries do not advance', () => {
  for (const cue of cues) {
    const line = tokensAt(cue.time)!
    expect(line.words.map(w => (w.spaced ? ' ' : '') + w.tokens.map(p => p.piece).join('')).join('')).toBe(cue.text)
    expect(line.word).toBe(0)
    const end = tokensAt(cue.end - 0.0001)!
    expect(end.word).toBe(line.words.length - 1)
    expect(end.id).toBeDefined()
    expect(tokensAt(cue.end)?.cue ?? null).toEqual(lyricAt(cue.end))
  }
  expect(tokensAt(0)).toBeNull()
  const feed = { ops: ['KV_LOAD', 'PTRACE', 'FREE_PAGE'], activeIndex: 1 }
  expect(opsAt(3, 1, feed)).toEqual(opsAt(40, 2, feed))
  expect(opsAt(3, 1).active).not.toBe(opsAt(3.125, 1).active)
  expect(opsAt(3, 1).ops).not.toEqual(opsAt(3, 2).ops)
})

test('all bracketed cues draw one centered English status without token blocks or IDs', () => {
  const cues = [
    [14.8, 29.59, '♪ INSTRUMENTAL // INTRO DROP'],
    [133.6, 147.49, '♪ INSTRUMENTAL // PIANO & SYNTH BUILD-UP'],
    [192.6, 205.79, '♪ INSTRUMENTAL // OUTRO BREAKDOWN'],
    [207.6, 211.86, '♪ OUTRO // CHIME & BLINKING CURSOR'],
  ] as const
  for (const [start, end, status] of cues) {
    for (const t of [start, end]) {
      for (const overflow of [false, true]) {
        let fills = 0
        const labels: string[] = []
        const ctx = {
          fillText(value: string, x: number) { if (x === 960) labels.push(value) },
          fillRect() { fills++ },
        } as unknown as CanvasRenderingContext2D
        tokenizer(ctx, overflow ? themes.panic : themes.sandbox, t, overflow)
        expect(labels).toEqual([status])
        expect(fills).toBe(2) // strip and divider only
      }
    }
  }
})

test('Monitor button, genuine FFT, five panels and a reproducible clean export', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto('/')
  await page.waitForFunction(() => window.__ready)
  await page.getByRole('button', { name: 'Monitor' }).click()
  const state = await page.evaluate(() => {
    const pv = window.pv
    return { time: pv.time, monitor: pv.monitor, telemetry: pv.telemetry, stage: pv.layoutAt(pv.time).stage,
      ops: pv.layoutAt(pv.time).ops, fft: pv.fftAt(pv.time)?.length }
  })
  expect(state).toMatchObject({ time: 36.2, monitor: true, stage: '02 / INFERENCE', ops: true, fft: 2048,
    telemetry: { drm: 'LOCKED', kvHit: '98.4%' } })
  await page.locator('#uhd').click()
  const frames = await page.evaluate(async () => {
    const pv = window.pv
    const canvas = pv.canvas
    const ctx = canvas.getContext('2d')!
    const hash = async () => {
      const raw = ctx.getImageData(0, 0, canvas.width, canvas.height).data
      return new Uint8Array(await crypto.subtle.digest('SHA-256', raw)).join()
    }
    const boxes = [[42, 142, 940, 340], [42, 598, 435, 360], [552, 598, 435, 360],
      [1050, 142, 666, 425], [1050, 690, 666, 260]]
    const lit = boxes.map(([x, y, w, h]) => {
      const raw = ctx.getImageData(x * 2, y * 2, w * 2, h * 2).data
      let total = 0
      for (let i = 0; i < raw.length; i += 4) if (Math.max(raw[i], raw[i+1], raw[i+2]) >= 155) total++
      return total
    })
    const before = await hash()
    pv.setHUD(false)
    pv.seek(154)
    pv.seek(8)
    pv.renderFrame(2172, { bins: pv.fftAt(36.2)! })
    return { before, after: await hash(), lit }
  })
  expect(frames.before).toBe(frames.after)
  expect(Math.min(...frames.lit)).toBeGreaterThan(2000)
  await expect(page.locator('#hud')).toBeHidden()
  expect(errors).toEqual([])
})

for (const scale of [1, 2] as const) {
  test(scale + 'x top, bottom and right pixels remain fixed outside the camera and nested shells', async ({ page }) => {
    await page.goto('/?bgm=0&ops=1&t=6&scale=' + scale)
    await page.waitForFunction(() => window.__ready)
    const hashes = await page.evaluate(async scale => {
      const pv = window.pv
      pv.setStage('06 / RELEASE')
      pv.setTelemetry({ badge: 'FREE', temp: 0.51, ctx: '42k/128k', drm: 'OPEN', kvHit: '97.1%' })
      pv.setOpsFeed(['FLASH_ATTN', 'KV_LOAD', 'DRM_CHECK', 'EPIPE', 'PIN_PAGE', 'PTRACE', 'FREE_PAGE'])
      const ctx = pv.canvas.getContext('2d')!
      const hash = async (x: number, y: number, w: number, h: number) => {
        const data = ctx.getImageData(x * scale, y * scale, w * scale, h * scale).data
        return new Uint8Array(await crypto.subtle.digest('SHA-256', data)).join()
      }
      const hud = () => Promise.all([hash(0, 0, 1920, 58), hash(0, 1002, 1920, 78),
        hash(1772, 58, 148, 944), hash(0, 58, 1772, 944)])
      const base = await hud()
      pv.setZoomDepth(3)
      pv.setEffects({ tilt3D: -42, shake: 30 })
      const left = await hud()
      pv.setZoomDepth(1)
      pv.setEffects({ tilt3D: 36 })
      const right = await hud()
      pv.setOpsFeed(['FLASH_ATTN', 'EPIPE'], 1)
      const pinned = await hud()
      pv.setOpsFeed([])
      const full = pv.layoutAt(6)
      return { base, left, right, pinned, width: full.width, stage: full.stage, ops: full.ops }
    }, scale)
    for (const pixels of [hashes.left, hashes.right]) {
      expect(pixels.slice(0, 3)).toEqual(hashes.base.slice(0, 3))
      expect(pixels[3]).not.toBe(hashes.base[3])
    }
    expect(hashes.pinned[2]).not.toBe(hashes.right[2])
    expect(hashes).toMatchObject({ width: 1920, stage: '06 / RELEASE', ops: false })
    await page.locator('#effects').click()
    await page.locator('#ops').check()
    expect(await page.evaluate(() => window.pv.layoutAt(6).width)).toBe(1772)
  })
}

test('bin energy drives the waveform and OPS independently of token IDs, panic bytes are reversible', async ({ page }) => {
  await page.goto('/?monitor=1&bgm=0&t=6')
  await page.waitForFunction(() => window.__ready)
  const result = await page.evaluate(async () => {
    const pv = window.pv
    const ctx = pv.canvas.getContext('2d')!
    const hash = async (x: number, y: number, w: number, h: number) => {
      const data = ctx.getImageData(x, y, w, h).data
      return new Uint8Array(await crypto.subtle.digest('SHA-256', data)).join()
    }
    const grab = () => Promise.all([hash(588, 9, 154, 41), hash(1772, 58, 148, 944), hash(220, 1049, 1470, 25)])
    pv.render(6, new Uint8Array(2048))
    const silent = await grab()
    pv.render(6, { bins: new Uint8Array(2048).fill(255) })
    const loud = await grab()
    pv.setTheme('panic')
    const bytes = await grab()
    pv.setTokenOverflow(false)
    const ids = await grab()
    pv.setTokenOverflow(null)
    return { silent, loud, bytes, ids, restored: await grab() }
  })
  expect(result.silent[0]).not.toBe(result.loud[0])
  expect(result.silent[1]).not.toBe(result.loud[1])
  expect(result.silent[2]).toBe(result.loud[2])
  expect(result.ids[2]).not.toBe(result.bytes[2])
  expect(result.restored).toEqual(result.bytes)
})
