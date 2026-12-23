import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { chromium } from '@playwright/test'
import { preview } from 'vite'

const previewOptions = ['monitor', 'stage', 'ops', 'overflow', 'drm', 'kvHit',
  'mode', 'view', 'theme', 'status', 'scan', 'direction', 'quality', 'assemble', 'glitch', 'tint', 'tilt',
  'crop', 'zoom', 'panX', 'panY', 'tiltDeg', 'overlayBlueprint']
const { values } = parseArgs({
  options: {
    start: { type: 'string', default: '0' },
    count: { type: 'string', default: '1776' },
    scale: { type: 'string', default: '2' },
    out: { type: 'string', default: 'frames' },
    audio: { type: 'string' },
    ...Object.fromEntries(previewOptions.map(name => [name, { type: 'string' }])),
  },
})
const start = Number(values.start), count = Number(values.count), scale = Number(values.scale)
if (!Number.isSafeInteger(start) || start < 0 || !Number.isSafeInteger(count) || count < 1 ||
    !Number.isSafeInteger(start + count) || ![1, 2].includes(scale)) {
  throw RangeError('Use --start 0 --count 1776 --scale 2 (or 1 for HD)')
}

await mkdir(values.out, { recursive: true })
const server = await preview({ preview: { host: '127.0.0.1', port: 0, open: false } })
let browser
try {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
  const page = await browser.newPage()
  const url = new URL(server.resolvedUrls.local[0])
  url.search = new URLSearchParams({ hud: '0', t: '0', scale: String(scale) })
  if (values.audio) url.searchParams.set('bgm', '0')
  for (const key of previewOptions) {
    if (values[key] !== undefined) url.searchParams.set(key, values[key])
  }
  await page.goto(url.href)
  await page.waitForFunction(() => window.__ready || window.__initError)
  const initError = await page.evaluate(() => window.__initError)
  if (initError) throw Error(initError)
  if (values.audio) {
    // Use a separate input so the script can await decoding and catch failures.
    const input = await page.evaluateHandle(() => {
      const input = document.createElement('input')
      input.type = 'file'
      return input
    })
    await input.setInputFiles(values.audio)
    await input.evaluate(el => window.pv.loadAudio(el.files[0]))
  }
  for (let n = start; n < start + count; n++) {
    const png = await page.evaluate(i => {
      const pv = window.pv
      const frame = pv.renderFrame(i, pv.fftAt(i / 60))
      return frame.toDataURL('image/png').split(',')[1]
    }, n)
    const path = join(values.out, String(n).padStart(6, '0') + '.png')
    await writeFile(path, Buffer.from(png, 'base64'), { flag: 'wx' })
    if (n === start || (n + 1) % 60 === 0 || n + 1 === start + count) console.log(path)
  }
} finally {
  await browser?.close()
  await server.close()
}
