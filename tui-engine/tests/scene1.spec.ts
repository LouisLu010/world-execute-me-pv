import { expect, test } from '@playwright/test'
import { bootLayout, bootTelemetry, entityShotAt, equalizerAt } from '../src/scenes/Scene1_SandboxInit'
import { tokensAt } from '../src/engine/instruments'
import { bandsAt } from '../src/demo/timeline'

const at = (frame: number) => bootLayout(frame / 60, null, 1772)
const panes = (frame: number) => at(frame).windows.map(p => p.id)
const word = (frame: number) => {
  const line = tokensAt(frame / 60)!
  return line.words[line.word].tokens.map(p => p.piece).join('')
}

test('boot cuts and token attacks land on the requested zero-based 60 fps frames', () => {
  expect(bootTelemetry(0).ctx).toBe('4k/128k')
  expect(bootTelemetry(29).ctx).toBe('18k/128k')
  expect(at(119).boot.warning).toBe(false)
  expect(at(120).boot.warning).toBe(true)
  expect(word(119)).not.toBe('protection')
  expect(word(120)).toBe('protection')
  expect(panes(227)).toEqual(['console'])
  expect(panes(228)).toEqual(['nvim', 'blueprint'])
  expect(at(228).boot.scanProgress).toBe(0)
  expect(at(444).boot.scanProgress).toBe(1)
  expect(panes(443)).toHaveLength(2)
  expect(panes(444)).toEqual(['nvim', 'blueprint', 'shards'])
  expect(at(444).boot.shards).toBe(0)
  expect(at(593).boot.shards).toBe(95)
  expect(at(594).boot.shards).toBe(96)
  expect(word(593)).not.toBe('Initialization')
  expect(word(594)).toBe('Initialization')
  expect(at(869).boot.flash).toBe(0)
  expect(at(870).boot.flash).toBe(1)
  expect(at(887).boot.compression).toBeGreaterThan(0.98)
  expect(panes(887)).toHaveLength(3)
  expect(panes(888)).toEqual(['metrics', 'equalizer', 'terrain', 'portrait'])
  expect(at(888).windows.every(p => p.opacity === 1)).toBe(true)
  const terrain = (n: number) => at(n).windows.find(p => p.id === 'terrain')!.bounds.w
  expect(terrain(1320)).toBe(terrain(1319))
  expect(terrain(1321)).toBeGreaterThan(terrain(1320))
  expect(terrain(1400) / (1772 - 32 - 18)).toBeCloseTo(0.6, 3)
  expect(at(1740).boot.gather).toBe(0)
  expect(at(1758).boot.gather).toBeCloseTo(0.5)
  expect(panes(1775)).toHaveLength(4)
  expect(panes(1776)).toEqual(['console'])
  expect(tokensAt(29.6)).toBeNull()
  expect(tokensAt(29.7)?.cue.scene).toBe(2)
})

test('camera cuts, dolly ranges and all four 120 ms calibration sweeps are frame-addressable', () => {
  const shot = (n: number) => entityShotAt(n / 60, 800)
  expect(shot(888).camera).toMatchObject({ view: 'front', crop: 'eyes', mode: 'braille', zoom: 1.05 })
  expect(shot(1103).camera.zoom).toBeCloseTo(1.18, 4)
  expect(shot(1103).camera.panX!).toBeGreaterThan(shot(888).camera.panX!)
  expect(shot(1104).camera).toMatchObject({ crop: 'sigil', mode: 'blueprint' })
  expect(shot(1319).camera.panY!).toBeGreaterThan(shot(1104).camera.panY!)
  expect(shot(1319).camera.scanProgress!).toBeGreaterThan(0.8)
  expect(shot(1320).camera).toMatchObject({ crop: 'wings', mode: 'braille', view: 'front',
    tiltDeg: -4, zoom: 1.25, overlayBlueprint: 0.35 })
  expect(shot(1547).camera.zoom).toBeCloseTo(1, 4)
  for (const [index, view] of ['front', 'side', 'back', 'front'].entries()) {
    const frame = 1548 + index * 48
    expect(shot(frame - 1).flash).toBeUndefined()
    expect(shot(frame).camera).toMatchObject({ view, crop: 'full', mode: 'blueprint' })
    expect(shot(frame).flash).toBe(0)
    expect(shot(frame + 7).flash).toBeCloseTo(7 / 7.2)
    expect(shot(frame + 8).flash).toBeUndefined()
  }
  expect(shot(1775)).toEqual(shot(1740))
})

test('the 32 columns retain peaks from either of their two bands and preserve silence', () => {
  expect(equalizerAt(bandsAt(16, new Uint8Array(2048)))).toEqual(Array(32).fill(0))
  for (let i = 0; i < 64; i++) {
    const input = Array(64).fill(0)
    input[i] = 0.74
    const bars = equalizerAt(input)
    expect(bars.indexOf(0.74)).toBe(Math.floor(i / 2))
    expect(bars.reduce((a, b) => a + b)).toBe(0.74)
  }
})

for (const scale of [1, 2]) {
  test(scale + 'x real BGM, scene HUD, and frame export agree across the drop and backward seeks', async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    await page.goto('/?hud=0&scale=' + scale)
    await page.waitForFunction(() => window.__ready)
    await expect(page.locator('#hud')).toBeHidden()
    const data = await page.evaluate(async () => {
      const pv = window.pv
      const { stage, telemetry, feed, ops } = pv.layoutAt(0)
      const { width, height } = pv.canvas
      const ctx = pv.canvas.getContext('2d')!
      async function hash() {
        const raw = ctx.getImageData(0, 0, width, height).data
        return new Uint8Array(await crypto.subtle.digest('SHA-256', raw)).join()
      }
      const reference: Record<number, string> = {}
      const order = [120, 418, 594, 870, 888, 990, 1104, 1308, 1320, 1326, 1410, 1548, 1599, 1644, 1692, 1758, 1775]
      const brightness = []
      for (const frame of order) {
        pv.seek(frame / 60)
        reference[frame] = await hash()
        brightness.push(ctx.getImageData(width / 4, height / 2, 1, 1).data[0])
      }
      pv.seek(31)
      const replay: Record<number, string> = {}
      for (const frame of [...order.slice(8).reverse(), ...order.slice(0, 8).reverse(), 1410]) {
        pv.renderFrame(frame, { bins: pv.fftAt(frame / 60)! })
        replay[frame] = await hash()
      }
      pv.renderFrame(1410)
      const implicit = await hash()
      pv.renderFrame(1410, new Uint8Array(2048))
      const silent = await hash()
      pv.setStatusBadge('ROOT')
      return { stage, telemetry, ops, feed, width, height, reference, replay, silent, implicit, brightness,
        ctxEnd: pv.layoutAt(29).telemetry.ctx, bins: pv.fftAt(23.5)?.length }
    })
    expect(data).toMatchObject({
      stage: '01 / BOOT', telemetry: { badge: 'SANDBOX', temp: 0.7, drm: 'LOCKED', ctx: '4k/128k', kvHit: '94.2%' },
      feed: { ops: ['MMAP', 'LOAD_SHARD', 'DRM_VERIFY', 'SECCOMP', 'ALLOC_KV', 'FLASH_ATTN'] },
      width: 1920 * scale, height: 1080 * scale, ops: true, bins: 2048, ctxEnd: '18k/128k',
    })
    expect(data.brightness[3]).toBeGreaterThan(210)
    expect(data.reference).toEqual(data.replay)
    expect(new Set(Object.values(data.reference)).size).toBe(17)
    expect(data.implicit).toBe(data.reference[1410])
    expect(data.silent).not.toBe(data.reference[1410])
    expect(errors).toEqual([])
  })
}
