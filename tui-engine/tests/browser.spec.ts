import { expect, test, type Page } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { prng } from '../src/engine/math'
import cues from '../src/data/lyrics.json' with { type: 'json' }

const issues: string[] = []
test.beforeEach(async ({ page }) => {
  issues.length = 0
  page.on('pageerror', e => issues.push(e.message))
  page.on('console', m => { if (['warning', 'error'].includes(m.type())) issues.push(m.text()) })
  await page.goto('/?bgm=0')
  await page.waitForFunction(() => !!window.pv)
  await expect(page).toHaveTitle('world.execute(me) / local-agent')
  await expect(page.locator('vite-error-overlay')).toHaveCount(0)
  await expect(page.locator('#hud')).toBeVisible()
})
test.afterEach(() => { expect(issues).toEqual([]) })

// Hash every RGBA byte, with no screen scaling, screenshot crop or lossy encoding.
async function digest(page: Page, t: number, mode: 'fixed' | 'silent' | 'loaded' | 'preview' | 'current' = 'fixed') {
  return page.evaluate(async ({ t, mode }) => {
    const pv = window.pv
    const data = mode === 'loaded' ? pv.fftAt(t) : Uint8Array.from({ length: 2048 },
      (_, i) => mode === 'silent' ? 0 : (i * 13 + 41) % 256)
    const canvas = mode === 'current' ? pv.canvas : mode === 'preview' ? pv.seek(t) : pv.render(t, data)
    const ctx = canvas.getContext('2d')!
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data
    const bytes = await crypto.subtle.digest('SHA-256', pixels)
    return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('')
  }, { t, mode })
}

for (const scale of [1, 2]) {
  test(`${scale}x raw pixels survive shuffled and backward seeks, HUD toggle and reload`, async ({ page }) => {
    if (scale === 2) await page.getByText('4K', { exact: true }).click()
    const size = await page.evaluate(() => [window.pv.canvas.width, window.pv.canvas.height])
    expect(size).toEqual([1920 * scale, 1080 * scale])
    expect(await page.evaluate(() => document.fonts.check('700 24px "JetBrains Mono"'))).toBeTruthy()
    await page.evaluate(() => window.pv.setEffects({ shake: 4 }))
    const random = prng(0x4471)
    const times = [0.75, 2.083, 3.5, 4.1, 6, 8.12, 10.15, 12.1, 14.06, 15.18]
    const reference = new Map<number, string>()
    for (const t of times) reference.set(t, await digest(page, t))
    expect(new Set(reference.values()).size).toBe(times.length)
    const shuffled = times.map(t => ({ t, rank: random() })).sort((a, b) => a.rank - b.rank).map(e => e.t)
    for (const t of [...shuffled, ...times.slice().reverse()]) expect(await digest(page, t)).toBe(reference.get(t))
    expect(await digest(page, 6, 'silent')).not.toBe(reference.get(6))
    await page.getByRole('button', { name: 'Hide HUD' }).click()
    await expect(page.locator('#hud')).toBeHidden()
    expect(await digest(page, 6)).toBe(reference.get(6))
    await page.keyboard.press('h')
    await expect(page.locator('#hud')).toBeVisible()

    await page.goto('/?bgm=0&hud=0&scale=' + scale + '&t=6')
    await page.waitForFunction(() => !!window.pv)
    await expect(page.locator('#hud')).toBeHidden()
    const png = await page.evaluate(() => {
      const pv = window.pv
      pv.setEffects({ shake: 4 })
      const fft = Uint8Array.from({ length: 2048 }, (_, i) => (i * 13 + 41) % 256)
      return pv.renderFrame(360, fft).toDataURL()
    })
    const bytes = Buffer.from(png.split(',')[1], 'base64')
    expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20)]).toEqual(size)
    expect(await digest(page, 6, 'current')).toBe(reference.get(6))
    console.log({ size, t: 6, sha256: reference.get(6), shuffled, backward: times.length, pngBytes: bytes.length })
  })
}

test('transport, actual timeline drag, panel layout and all FX controls', async ({ page }) => {
  const states = await page.evaluate(() => [1, 3.5, 6, 8.8, 9.99, 11, 13.4, 14.8, 16, 23, 29.6].map(t => {
    const pv = window.pv
    pv.seek(t)
    const { windows, docker, zoom } = pv.layoutAt(t)
    const ids = windows.filter(p => p.active && p.opacity > 0.5).map(p => p.id)
    return [ids, docker, zoom]
  }))
  console.log(JSON.stringify(states))
  expect(states.map(s => (s[0] as string[]).length)).toEqual([1, 1, 2, 3, 3, 3, 3, 4, 4, 4, 1])
  expect(states[7][0]).toEqual(['metrics', 'equalizer', 'terrain', 'portrait'])
  expect(states.every(s => s[1] === 0 && s[2] === null)).toBe(true)
  const box = (await page.locator('#seek').boundingBox())!
  await page.mouse.move(box.x + box.width - 6, box.y + 18)
  await page.mouse.down()
  await page.mouse.move(box.x + 6 + (box.width - 12) * (6 / 29.6), box.y + 18, { steps: 4 })
  await page.mouse.up()
  expect(await page.evaluate(() => window.pv.time)).toBeCloseTo(6, 1)
  await page.evaluate(() => window.pv.seek(6))
  await page.getByLabel('Next frame').click()
  await expect(page.locator('#time')).toContainText('00:06:01')
  await page.getByLabel('Previous frame').click()
  await expect(page.locator('#time')).toContainText('00:06:00')
  const before = await digest(page, 6, 'current')
  await page.locator('#effects').click()
  for (const id of ['glow', 'vignette', 'chromatic', 'shake', 'scanlines', 'invertFlash', 'tilt3D']) {
    await page.locator('#' + id).press('End')
    expect(await digest(page, 6, 'current')).not.toBe(before)
    await page.locator('#reset').click()
    expect(await digest(page, 6, 'current')).toBe(before)
  }
  await page.locator('#effects').click()
  await page.getByLabel('Play', { exact: true }).click()
  await page.waitForFunction(() => window.pv.time > 6.25)
  await page.getByLabel('Pause').click()
  expect(await page.evaluate(() => window.pv.playing)).toBe(false)
})

test('drop an actual MP3, decode, seek across a tone change and play', async ({ page }, testInfo) => {
  const path = testInfo.outputPath('tones.mp3')
  execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=17',
    '-f', 'lavfi', '-i', 'sine=frequency=1000:duration=5', '-filter_complex',
    '[0:a][1:a]concat=n=2:v=0:a=1', '-c:a', 'libmp3lame', path])
  await page.route('**/bgm.mp3', route => route.fulfill({ path, contentType: 'audio/mpeg' }))
  await page.goto('/?t=6')
  await page.waitForFunction(() => !!window.pv)
  await expect(page.locator('#filename')).toHaveText('bgm.mp3')
  const automatic = await digest(page, 6, 'current')
  expect(automatic).toBe(await digest(page, 6, 'loaded'))
  await page.locator('canvas').drop({ files: path })
  await expect(page.locator('#filename')).toHaveText('tones.mp3')
  const result = await page.evaluate(() => {
    const { duration, fftAt } = window.pv
    const peaks = [16, 19].map(t => {
      const bins = fftAt(t)!
      return bins.indexOf(Math.max(...bins)) * 48000 / 4096
    })
    return { duration, peaks }
  })
  console.log(result)
  expect(result.duration).toBeCloseTo(22, 1)
  expect(Math.abs(result.peaks[0] - 440)).toBeLessThan(6)
  expect(Math.abs(result.peaks[1] - 1000)).toBeLessThan(6)
  const a = await digest(page, 6, 'preview')
  expect(a).toBe(automatic)
  const peakBars = await page.evaluate(() => {
    const pv = window.pv
    // Measure the rendered spectrum bars, not just the input array.
    return [16, 19].map(t => {
      const canvas = pv.seek(t)
      const box = pv.layoutAt(t).windows.find(p => p.id === 'equalizer')!.bounds
      const stride = (Math.round(box.w - 8) - 78) / 32
      const heights = Array.from({ length: 32 }, (_, i) => {
        const x = Math.round(box.x) + 59 + Math.round((i + 0.5) * stride)
        const pixels = canvas.getContext('2d')!.getImageData(x - 4, Math.round(box.y + 72), 9,
          Math.floor(box.h - 112)).data
        return pixels.filter((v, j) => j % 4 === 1 && v > 160).length
      })
      return heights.indexOf(Math.max(...heights))
    })
  })
  console.log({ peakBars })
  expect(peakBars).toEqual([13, 17])
  await digest(page, 8, 'preview')
  await digest(page, 4.6, 'preview')
  expect(await digest(page, 6, 'preview')).toBe(a)
  expect(await digest(page, 6, 'loaded')).toBe(a)
  expect(await digest(page, 6, 'silent')).not.toBe(a)
  await page.getByLabel('Play', { exact: true }).click()
  await page.waitForFunction(() => window.pv.time > 6.2)
  await page.getByLabel('Pause').click()
  expect(await page.evaluate(() => window.pv.playing)).toBe(false)
})

test('scale round trip and HUD visibility preserve the exact current frame', async ({ page }) => {
  const reference = await digest(page, 6, 'current')
  await page.locator('#uhd').click()
  await expect(page.locator('canvas')).toHaveAttribute('width', '3840')
  const uhd = await digest(page, 6, 'current')
  await page.locator('#hide').click()
  expect(await digest(page, 6, 'current')).toBe(uhd)
  await page.locator('canvas').click()
  await page.locator('#hd').click()
  await expect(page.locator('canvas')).toHaveAttribute('width', '1920')
  expect(await digest(page, 6, 'current')).toBe(reference)
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 700 })
    expect(await page.evaluate(() => document.body.scrollWidth)).toBe(width)
    await expect(page.locator('#load')).toBeVisible()
    expect(await page.locator('#filename').evaluate(el => el.scrollWidth <= el.clientWidth)).toBeTruthy()
  }
})

test('lyrics follow half-open cues and remain outside nested shells and moving windows', async ({ page }) => {
  const times = cues.flatMap(cue => [cue.time, cue.end, cue.time + 0.01]).reverse()
  const indices = await page.evaluate(times => times.map(t => window.pv.lyricAt(t)?.index ?? -1), times)
  expect(indices).toEqual(times.map(t => cues.findIndex(cue => cue.time <= t && t < cue.end)))
  const strips = await page.evaluate(async () => {
    const pv = window.pv
    pv.setHUD(false)
    pv.render(6)
    const hashes = []
    for (const depth of [0, 1, 2, 3]) {
      pv.setZoomDepth(depth)
      pv.setFloatingWindows(depth === 0 ? [] : [{ id: 'overlay', x: 300, y: 920, w: 970, h: 250 }])
      const y = pv.layoutAt(6).lyricY + 20
      const pixels = pv.canvas.getContext('2d')!.getImageData(0, y, 1920, 1080 - y).data
      hashes.push(Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', pixels))))
    }
    return hashes
  })
  for (const pixels of strips) expect(pixels).toEqual(strips[0])
  await page.evaluate(() => {
    const pv = window.pv
    pv.setZoomDepth(null)
    pv.setFloatingWindows([{ id: 'worker', start: 5, end: 8, x: 200, y: 300, w: 400, h: 200,
      vx: 100, vy: -80, angle: 10, spin: 5, text: 'local process' }])
  })
  const state = await page.evaluate(() => [8, 6.5, 5, 4, 6.5].map(t => window.pv.layoutAt(t).floating))
  expect(state[0]).toEqual([])
  expect(state[3]).toEqual([])
  expect(state[1][0]).toMatchObject({ x: 350, y: 180, angle: 17.5 })
  expect(state[1]).toEqual(state[4])
  const moving = await digest(page, 6.5)
  await digest(page, 11)
  expect(await digest(page, 6.5)).toBe(moving)
  await page.evaluate(() => window.pv.setFloatingWindows([]))
  expect(await digest(page, 6.5)).not.toBe(moving)
})

test('theme and badge controls, zero-effect bypass, inversion and perspective are reversible', async ({ page }) => {
  const base = await digest(page, 6, 'current')
  const colors = [base]
  await page.locator('#effects').click()
  for (const theme of ['holy', 'lonely', 'panic', 'outro']) {
    await page.locator('#theme').selectOption(theme)
    expect(await page.evaluate(() => window.pv.theme)).toBe(theme)
    colors.push(await digest(page, 6, 'current'))
  }
  expect(new Set(colors).size).toBe(5)
  await page.locator('#status').fill('FREE')
  await page.locator('#status').press('Enter')
  expect(await page.evaluate(() => window.pv.statusBadge)).toBe('FREE')
  expect(await digest(page, 6, 'current')).not.toBe(colors[4])
  await page.locator('#depth').selectOption('2')
  expect(await page.evaluate(() => window.pv.layoutAt(6).layers.map(l => l.level))).toEqual([2, 1])
  await page.locator('#reset').click()
  expect(await digest(page, 6, 'current')).toBe(base)
  const flash = await page.evaluate(() => {
    const pv = window.pv
    const pixel = () => Array.from(pv.canvas.getContext('2d')!.getImageData(400, 45, 1, 1).data)
    const normal = pixel()
    pv.setEffects({ invertFlash: 1 })
    return [normal, pixel()]
  })
  for (const i of [0, 1, 2]) expect(flash[0][i] + flash[1][i]).toBe(255)
  for (const scale of [1, 2] as const) {
    await page.evaluate(scale => {
      const pv = window.pv
      pv.setScale(scale)
      pv.setEffects({ shake: 3, chromatic: 2, invertFlash: 0.1, tilt3D: -24 })
    }, scale)
    const first = await digest(page, 13.5)
    await digest(page, 4.08)
    expect(await digest(page, 13.5)).toBe(first)
    await page.evaluate(() => window.pv.setEffects({ tilt3D: 24 }))
    expect(await digest(page, 13.5)).not.toBe(first)
  }
})

test('the production entry uses the repository soundtrack for cues beyond the first act without looping', async ({ page }) => {
  const { existsSync } = await import('node:fs')
  test.skip(!existsSync('public/bgm.mp3'), 'No local soundtrack')
  await page.goto('/?t=149')
  await page.waitForFunction(() => !!window.pv)
  await expect(page.locator('#filename')).toHaveText('bgm.mp3')
  const state = await page.evaluate(() => {
    const p = window.pv
    return { t: p.time, duration: p.duration, scene: p.lyricAt(p.time)?.scene,
      windows: p.layoutAt(p.time).windows.map(w => w.id),
      bins: p.fftAt(p.time)?.length }
  })
  expect(state.bins).toBe(2048)
  if (state.duration > 149) {
    expect(state.t).toBe(149)
    expect(state.scene).toBe(cues.find(c => c.time <= 149 && 149 < c.end)?.scene)
    expect(state.windows).toEqual(['console'])
  }
  const automatic = await digest(page, state.t, 'current')
  await page.locator('canvas').drop({ files: 'public/bgm.mp3' })
  if (state.t > 0) await page.waitForFunction(() => window.pv.time === 0)
  expect(await digest(page, state.t, 'preview')).toBe(automatic)
})
