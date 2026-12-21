import { type Context, Grid, text } from '../engine/grid'
import type { Palette } from '../engine/theme'
import { pad } from '../engine/math'

const source = `import { World } from './world'

const world = new World()

async function create() {
  // deterministic scene setup
  world.seed(0x67ffb1)
  world.setBpm(120)
  world.setDuration(16)

  // build animation graph
  const torus = world.addTorus({
    radius: 12, tube: 4, segments: 128,
    rotate: { x: 0.6, y: 1.2, z: 0.3 },
  })`
const tail = `

  await world.mount(torus)
  return world.render()
}

create()`

function color(token: string, ink: Palette) {
  if (token.startsWith('//')) return ink.green
  if (/^(import|from|const|new|async|function|await|return)$/.test(token)) return ink.purple
  if (/^('|create)/.test(token)) return ink.cream
  if (/^(world|World|torus|radius|tube|rotate|segments|x|y|z)$/.test(token)) return ink.cyan
  return ink.frost
}

export function editor(ctx: Context, ink: Palette, w: number, h: number, t: number) {
  const font = Math.min(25, Math.floor((w - 46) / (47 * 0.6)))
  if (font < 12) return
  const leading = Math.min(34, Math.max(font + 3, Math.floor((h - 32) / 15)))
  const grid = new Grid(ctx, 30, 16, w - 46, h - 24, font, leading, ink)
  const count = Math.floor(source.length * Math.min(1, t / 5.9))
  const lines = (source.slice(0, count) + tail.slice(0, Math.max(0, Math.floor((t - 6.8) * 20)))).split('\n')
  const scroll = Math.max(0, lines.length - grid.rows)
  for (let i = scroll; i < lines.length; i++) {
    const row = i - scroll
    grid.write(0, row, String(i + 1).padStart(3), ink.dim)
    let col = 6
    for (const token of lines[i].match(/\/\/.*|'[^']*'?|\w+|\s+|./g) ?? []) {
      grid.write(col, row, token, color(token, ink))
      col += token.length
    }
    if (i === lines.length - 1 && (count < source.length || t % 1 < 0.65)) grid.cursor(col, row)
  }
}

export function terminal(ctx: Context, ink: Palette, w: number, h: number, t: number) {
  const grid = new Grid(ctx, 22, 14, w - 44, h - 20, Math.min(23, Math.floor(w / 35)), Math.min(39, (h - 26) / 5), ink)
  const logs: [number, string][] = [
    [0, 'world.execute(me)'], [1, 'world initialized (seed: 0x67ffb1)'],
    [2, 'torus created (r=12, tube=4, seg=128)'], [4, 'timeline: 16.00s @ 120 BPM'],
    [6, 'rendering... (deterministic)'], [8, 'inspecting local process'], [10, 'zoom: torus.ascii'],
    [12, 'parent namespace: docker'],
  ]
  logs.filter(([s]) => s <= t).slice(-5).forEach(([s, message], row) => {
    grid.write(0, row, `[00:00:${pad(s)}]`, ink.dim)
    grid.write(12, row, s === 0 ? '>' : '', ink.mint)
    if (s > 0) {
      const x = 22 + 12 * grid.pitch, y = 14 + (row + 0.5) * Math.min(39, (h - 26) / 5)
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.lineTo(x + 6, y + 7)
      ctx.lineTo(x + 17, y - 9)
      ctx.strokeStyle = ink.mint
      ctx.lineWidth = 3
      ctx.stroke()
    }
    grid.write(15, row, message, s === 0 ? ink.cream : ink.frost)
  })
}

export function spectrum(ctx: Context, ink: Palette, w: number, h: number, bands: number[]) {
  const x = 92, y = 20, width = w - 116, height = h - 72
  if (width < 200 || height < 35) return
  ctx.save()
  ctx.lineWidth = 1.3
  ctx.strokeStyle = ink.line
  const divisions = height >= 110 ? 5 : height >= 68 ? 3 : 2
  for (let k = 0; k <= divisions; k++) {
    const row = y + k * height / divisions
    text(ctx, -k * (60 / divisions) + ' dB', x - 15, row, 18, ink.dim, false, 'right')
    ctx.setLineDash(k === divisions ? [] : [2, 8])
    ctx.beginPath()
    ctx.moveTo(x, row)
    ctx.lineTo(x + width, row)
    ctx.stroke()
  }
  ctx.fillStyle = ink.line
  ctx.fillRect(x, y, 1.5, height)
  for (const f of [60, 250, 1000, 4000, 16000]) {
    const px = x + width * Math.log(f / 30) / Math.log(600)
    ctx.fillRect(px, y + height, 1.5, 9)
    text(ctx, f >= 1000 ? f / 1000 + ' kHz' : f + ' Hz', px, y + height + 27, 18, ink.dim, false, 'center')
  }
  const stride = width / bands.length
  ctx.fillStyle = ink.mint
  bands.forEach((a, i) => {
    for (let j = 0; j < Math.round(a * height / 6); j++) {
      ctx.fillRect(x + i * stride + 3, y + height - (j + 1) * 6, stride - 3, 4)
    }
  })
  ctx.restore()
}

export function inspect(ctx: Context, ink: Palette) {
  const grid = new Grid(ctx, 42, 34, 700, 240, 25, 43, ink)
  grid.write(0, 0, '$ agent inspect --local', ink.mint)
  grid.write(0, 2, 'namespace      docker / sandbox')
  grid.write(0, 3, 'renderer       canvas2d / fixed step')
  grid.write(0, 4, 'network        offline', ink.green)
}
