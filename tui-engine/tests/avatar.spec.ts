import { expect, test, type Page } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { foreground, prepareViews, views } from '../src/engine/avatarSource'
import { brailleCode } from '../src/engine/avatarRaster'
import { modes, type AvatarPreview } from '../src/engine/AvatarRenderer'

test('only outside white is removed, including components touching just one edge', () => {
  const candidates = [
    '00100',
    '01010',
    '10101',
    '01010',
    '00100',
  ].join('')
  const mask = foreground(5, 5, Uint8Array.from(candidates, Number))
  expect(mask.join('')).toBe('11011' + '11111' + '01110' + '11111' + '11011')
  for (const [n, bit] of [1, 8, 2, 16, 4, 32, 64, 128].entries()) {
    const dots = new Uint8Array(8)
    dots[n] = 1
    expect(brailleCode(dots)).toBe(0x2800 + bit)
  }
  expect(brailleCode(new Uint8Array(8).fill(1))).toBe(0x28ff)
})

test('the supplied sheet retains white hair, dress, wing and all three silhouettes', () => {
  const file = 'public/gpt.png'
  const bytes = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'],
    { maxBuffer: 8 * 1024 ** 2 })
  const sheet = prepareViews({ data: new Uint8ClampedArray(bytes), width: 1536, height: 1024 } as ImageData)
  const { front, side, back, portrait, all3 } = sheet
  expect(front.crop.w + side.crop.w + back.crop.w).toBe(all3.crop.w)
  expect(front.crop.w).toBeGreaterThan(556)
  expect(back.crop.x).toBeLessThan(1015)
  for (const map of Object.values(sheet)) {
    expect(map.targets).toHaveLength(3000)
    const { x, y, w, h } = map.crop
    const parent = map === portrait ? front : all3
    // Compare the masks row-by-row without treating a portrait cut as a new outside edge.
    for (let row = 0; row < h; row++) {
      const start = x + (y + row) * parent.crop.w
      const expected = parent.mask.subarray(start, start + w)
      const actual = map.mask.subarray(row * w, (row + 1) * w)
      if (Buffer.compare(actual, expected)) throw Error(map.view + ' mask differs at row ' + row)
    }
  }
  for (const [x, y, expected] of [[20, 8, 0], [275, 85, 1], [280, 565, 1]]) {
    const i = x + y * front.crop.w
    expect(front.gray[i]).toBeGreaterThan(240)
    expect(front.mask[i]).toBe(expected)
  }
  const wing = 83 + 323 * front.crop.w
  expect(front.mask[wing]).toBe(1)
  expect(front.edge[wing]).toBeGreaterThan(200)
})

async function open(page: Page, query = '') {
  await page.goto('/?bgm=0&' + query)
  await page.waitForFunction(() => window.__ready || window.__initError)
  expect(await page.evaluate(() => window.__initError)).toBeUndefined()
}

test('readiness blocks on image preprocessing and fails closed on a broken sheet', async ({ page }) => {
  let release!: () => void
  const gate = new Promise<void>(resolve => { release = resolve })
  await page.route('**/gpt.png', async route => {
    await gate
    await route.continue()
  })
  await page.goto('/?mode=blueprint&view=all3&bgm=0', { waitUntil: 'domcontentloaded' })
  expect(await page.evaluate(() => window.__ready)).toBe(false)
  release()
  await page.waitForFunction(() => window.__ready)
  expect(await page.evaluate(() => window.pv.avatarRenderer.ready)).toBe(true)
  await page.route('**/gpt.png', route => route.fulfill({ status: 404 }))
  await page.reload()
  await page.waitForFunction(() => !!window.__initError)
  expect(await page.evaluate(() => window.__ready)).toBe(false)
  await expect(page.locator('#notice')).toContainText('gpt.png')
})

test('4K preview draws 4 modes × 5 views × 2 themes, through the actual HUD', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await open(page, 'scale=2&t=6&mode=blueprint&view=all3')
  await expect(page.locator('#uhd')).toHaveAttribute('aria-pressed', 'true')
  await page.locator('#effects').click()
  const hashes = new Set<string>()
  for (const theme of ['sandbox', 'panic']) {
    await page.getByLabel('Theme', { exact: true }).selectOption(theme)
    for (const mode of modes) {
      await page.getByLabel('Avatar mode').selectOption(mode)
      for (const view of views) {
        await page.getByLabel('Avatar view').selectOption(view)
        const result = await page.evaluate(async () => {
          const { canvas, avatar, theme } = window.pv
          // Exclude the title, pane badge, cursor, measurements and caption.
          const pixels = canvas.getContext('2d')!.getImageData(1440, 360, 960, 1440).data
          const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', pixels))
          let lit = 0
          for (let i = 0; i < pixels.length; i += 4) if (Math.max(pixels[i], pixels[i+1], pixels[i+2]) > 110) lit++
          return { theme, avatar, lit, hash: digest.join(), size: [canvas.width, canvas.height] }
        })
        expect(result).toMatchObject({ theme, avatar: { mode, view }, size: [3840, 2160] })
        expect(result.lit, [theme, mode, view].join('/')).toBeGreaterThan(1000)
        hashes.add(result.hash)
      }
    }
  }
  expect(hashes.size).toBe(40)
  await page.getByLabel('Avatar mode').selectOption('')
  expect(await page.evaluate(() => window.pv.avatar)).toBeNull()
  await expect(page.getByLabel('Avatar view')).toBeDisabled()
  expect(errors).toEqual([])
})

test('4K raw pixels survive reverse seeks, mode changes and cache eviction at fixed FFT', async ({ page }) => {
  await open(page, 'scale=2&theme=panic&hud=0&t=6&mode=glitchRed&view=back&glitch=0.8')
  await expect(page.locator('#hud')).toBeHidden()
  const options: AvatarPreview[] = [
    { mode: 'blueprint', view: 'all3', scanProgress: 0.68, scanDirection: 'right' },
    { mode: 'braille', view: 'portrait' },
    { mode: 'glitchRed', view: 'back', glitch: 0.8 },
    { mode: 'particles', view: 'front', assembleProgress: 0.63 },
  ]
  const hashes = await page.evaluate(async options => {
    const pv = window.pv
    const fft = Uint8Array.from({ length: 2048 }, (_, i) => (i * 17 + 58) % 256)
    const result = []
    for (const index of [0, 1, 2, 3, 1, 3, 0, 2, 3, 2, 1, 0]) {
      pv.setAvatar(options[index])
      const canvas = pv.renderFrame(110 + 73 * index, fft)
      const pixels = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data
      const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', pixels))
      result.push({ index, hash: digest.join() })
    }
    return result
  }, options)
  for (const { index, hash } of hashes) expect(hash).toBe(hashes[index].hash)
  expect(new Set(hashes.map(h => h.hash)).size).toBe(4)
})

test('tilt leaves every RGBA byte in the 78px lyrics strip unchanged, including with shake', async ({ page }) => {
  await open(page, 'theme=panic&t=6')
  for (const scale of [1, 2] as const) {
    const strips = await page.evaluate(async scale => {
      const pv = window.pv
      pv.setScale(scale)
      const y = pv.layoutAt(6).lyricY * scale
      const pixels = pv.canvas.getContext('2d')!
      const hashes = []
      for (const shake of [0, 40]) {
        for (const tilt3D of [0, 45, -45]) {
          pv.setEffects({ tilt3D, shake })
          const bytes = pixels.getImageData(0, y, pv.canvas.width, pv.canvas.height - y).data
          hashes.push(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)).join())
        }
      }
      return hashes
    }, scale)
    expect(new Set(strips).size).toBe(1)
  }
})

test('standalone layer honors progress, direction, audio, zero glitch, tint and clip', async ({ page }) => {
  await open(page)
  const results = await page.evaluate(async () => {
    const { avatarRenderer } = window.pv
    const layer = document.createElement('canvas')
    layer.width = 840
    layer.height = 500
    const ctx = layer.getContext('2d', { willReadFrequently: true })!
    const rect = { x: 20, y: 20, w: 800, h: 460 }
    const digest = async (options: AvatarPreview & { t?: number; audioEnergy?: number }) => {
      ctx.clearRect(0, 0, 840, 500)
      avatarRenderer.draw(ctx, rect, { t: 3, audioEnergy: 0, ...options })
      const pixels = ctx.getImageData(0, 0, 840, 500).data
      for (let i = 0; i < 840 * 500; i++) {
        const x = i % 840, y = Math.floor(i / 840)
        if ((x < 20 || x >= 820 || y < 20 || y >= 480) && pixels[4*i+3]) throw Error('outside rect')
      }
      return new Uint8Array(await crypto.subtle.digest('SHA-256', pixels)).join()
    }
    const bp = { mode: 'blueprint', view: 'all3', scanProgress: 0.5 } as const
    const br = { mode: 'braille', view: 'portrait' } as const
    const gl = { mode: 'glitchRed', view: 'back' } as const
    const pt = { mode: 'particles', view: 'front' } as const
    const eyes = { mode: 'braille', view: 'front', crop: 'eyes' } as const
    const wings = { ...eyes, crop: 'wings', zoom: 1.25, tiltDeg: -4 } as const
    return {
      camera: [await digest(eyes), await digest({ ...eyes, zoom: 1.18 }),
        await digest({ ...eyes, panX: -50 }), await digest({ ...eyes, panY: 65 }),
        await digest({ ...eyes, tiltDeg: 6 }), await digest(wings),
        await digest({ ...wings, overlayBlueprint: 0.35 }), await digest({ ...bp, crop: 'sigil', panY: 92 })],
      defaults: [await digest(br), await digest({ ...br, crop: 'full', zoom: 1,
        panX: 0, panY: 0, tiltDeg: 0, overlayBlueprint: 0 })],
      scan: [await digest(bp), await digest({ ...bp, scanDirection: 'right' }),
        await digest({ ...bp, scanProgress: 1 }), await digest({ ...bp, tintColor: '#ffa01a' })],
      braille: [await digest(br), await digest({ ...br, audioEnergy: 1 })],
      glitch: [await digest(gl), await digest({ ...gl, audioEnergy: 1 })],
      still: [await digest({ ...gl, glitch: 0 }), await digest({ ...gl, glitch: 0, t: 12 })],
      particles: [await digest(pt), await digest({ ...pt, assembleProgress: 0.6 }),
        await digest({ ...pt, assembleProgress: 0 })],
    }
  })
  for (const [key, values] of Object.entries(results)) {
    expect(new Set(values).size, key).toBe(key === 'still' || key === 'defaults' ? 1 : values.length)
  }
})
