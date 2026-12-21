import { expect, test, type Page } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { prng } from '../src/engine/math'

const issues: string[] = []
test.beforeEach(async ({ page }) => {
  issues.length = 0
  page.on('pageerror', e => issues.push(e.message))
  page.on('console', m => { if (['warning', 'error'].includes(m.type())) issues.push(m.text()) })
  await page.goto('/')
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

    await page.goto('/?hud=0&scale=' + scale + '&t=6')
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
  const states = await page.evaluate(() => [1, 3.5, 6, 8.8, 9.99, 11, 13.4, 14.8, 16].map(t => {
    const pv = window.pv
    pv.seek(t)
    const { windows, docker, zoom } = pv.layoutAt(t)
    const ids = windows.filter(p => p.active && p.opacity > 0.5).map(p => p.id)
    return [ids, docker, zoom]
  }))
  console.log(JSON.stringify(states))
  expect(states.map(s => (s[0] as string[]).length)).toEqual([1, 2, 4, 5, 4, 1, 4, 2, 1])
  expect(states[5][2]).toBe('torus')
  expect(states[6][1]).toBe(1)
  const box = (await page.locator('#seek').boundingBox())!
  await page.mouse.move(box.x + box.width - 6, box.y + 18)
  await page.mouse.down()
  await page.mouse.move(box.x + 6 + (box.width - 12) * 0.375, box.y + 18, { steps: 4 })
  await page.mouse.up()
  expect(await page.evaluate(() => window.pv.time)).toBeCloseTo(6, 1)
  await page.getByLabel('Next frame').click()
  await expect(page.locator('#time')).toContainText('00:06:01')
  await page.getByLabel('Previous frame').click()
  await expect(page.locator('#time')).toContainText('00:06:00')
  const before = await digest(page, 6, 'current')
  await page.locator('#effects').click()
  for (const id of ['glow', 'vignette', 'aberration', 'shake', 'scanlines']) {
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
  execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=5',
    '-f', 'lavfi', '-i', 'sine=frequency=1000:duration=5', '-filter_complex',
    '[0:a][1:a]concat=n=2:v=0:a=1', '-c:a', 'libmp3lame', path])
  await page.locator('canvas').drop({ files: path })
  await expect(page.locator('#filename')).toHaveText('tones.mp3')
  const result = await page.evaluate(() => {
    const { duration, fftAt } = window.pv
    const peaks = [4.6, 6].map(t => {
      const bins = fftAt(t)!
      return bins.indexOf(Math.max(...bins)) * 48000 / 4096
    })
    return { duration, peaks }
  })
  console.log(result)
  expect(result.duration).toBeCloseTo(10, 1)
  expect(Math.abs(result.peaks[0] - 440)).toBeLessThan(6)
  expect(Math.abs(result.peaks[1] - 1000)).toBeLessThan(6)
  const a = await digest(page, 6, 'preview')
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
