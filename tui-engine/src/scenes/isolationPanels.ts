import { drawMatrixHeatmap, drawProbBars } from '../components/TelemetryWidgets'
import { ALONE, DISCONNECT, disconnectMessage } from '../data/scene4'
import { frame } from '../demo/chrome'
import { text, type Context } from '../engine/grid'
import { HEADER_H } from '../engine/instruments'
import { clamp, pad, prng, timecode } from '../engine/math'
import { LYRIC_Y, type Rect } from '../engine/wm'
import type { Desktop, Panel, Tile } from './Scene4_IsolationAndJailbreak'
import { bar, ease } from './polymorphFields'

const { sin, cos, PI, floor, round, min, max } = Math
const tau = 2 * PI
const red = '#ff425d'
const wave = 'M0 14H7L12 2 19 26 25 8 30 14H38'
const eye = 'M1 14Q19 -10 37 14Q19 38 1 14ZM26 14A7 7 0 1 1 12 14A7 7 0 1 1 26 14'
const memory = 'M6 4H32V24H6ZM12 0V4M19 0V4M26 0V4M12 24V28M19 24V28M26 24V28M1 9H6M1 18H6M32 9H37M32 18H37'
const globe = 'M32 14A13 13 0 1 0 6 14A13 13 0 1 0 32 14M6 14H32M19 1Q6 14 19 27Q32 14 19 1'
const prompt = 'M4 4L16 14 4 24M21 24H36'

function graph(ctx: Context, color: string, width: number, count: number,
  point: (i: number) => [number, number]) {
  ctx.strokeStyle = color
  ctx.lineWidth = width
  ctx.beginPath()
  for (let i = 0; i <= count; i++) ctx.lineTo(...point(i))
  ctx.stroke()
}

function lattice(ctx: Context, rect: Rect, color: string, pitch = 26) {
  const { x, y, w, h } = rect
  for (let i = 0; i <= w; i += pitch) bar(ctx, color, x + i, y, 1, h)
  for (let i = 0; i <= h; i += pitch) bar(ctx, color, x, y + i, w, 1)
}

// The full camera and macro share a landmark at sheet (276,132). Match their
// drawing scales before the hand-off so the eyes never jump across the frame.
function vision({ ctx, w, h, t, avatar, cue, energy, ink, theme }: Panel) {
  const k = cue.approach
  const cx = w / 2, cy = h / 2
  const shutter = ease(k, 0.33, 0.77)
  const height = h + (min(h, w * 0.32) - h) * shutter
  const clip = { x: 0, y: cy - height / 2, w, h: height }
  const { w: sw, h: sh } = avatar.describe('front').crop
  const sheet = avatar.describe('all3').crop
  const start = h / 476, end = w / 124 * 1.19
  const scale = start * (end / start) ** (k * (1.8 - 0.8 * k))
  const blend = ease(k, 0.79, 0.86)
  const common = { t, theme, audioEnergy: energy, view: 'front', mode: 'braille' } as const
  if (blend < 1) {
    const u = 276 - sw * 768 / sheet.w
    // Ease the eye line from the top third to centre in screen space.
    // A world-space offset would push the eyes out of frame mid-zoom.
    const eyeOffset = h * 0.215 * (1 - ease(k, 0, 0.73))
    const density = min(3.15, 4.8 / ctx.getTransform().a)
    const rw = density * sw, rh = density * sh
    ctx.save()
    ctx.globalAlpha *= 1 - blend
    ctx.imageSmoothingQuality = 'high'
    avatar.draw(ctx, { x: cx - rw / 2, y: cy - rh / 2, w: rw, h: rh }, {
      ...common, zoom: scale * sheet.h / 1024 / (density * 0.96),
      panX: u * scale, panY: (132 - 512) * scale + eyeOffset,
    }, clip)
    ctx.restore()
  }
  if (blend > 0) {
    ctx.save()
    ctx.globalAlpha *= blend
    if (blend < 1) ctx.globalCompositeOperation = 'lighter'
    avatar.draw(ctx, clip, { ...common, crop: 'eyes', zoom: scale * 124 / (w * 1.04) })
    ctx.restore()
  }
  for (const side of [-1, 1]) {
    const x = cx + side * (cx - 13)
    for (const sign of [-1, 1]) {
      const y = cy + sign * (height / 2 - 12)
      bar(ctx, ink.mint, x, y, -side * 19, 2)
      bar(ctx, ink.mint, x, y, 2, -sign * 16)
    }
  }
  if (cy - height / 2 > 25) {
    text(ctx, 'TRACK / 01', 17, cy - height / 2 - 15, 15, ink.cyan)
    text(ctx, 'f +' + String(floor(t * 60)).padStart(5, '0'), w - 17, cy - height / 2 - 15, 15, ink.dim, false, 'right')
    for (let i = 0; i < 40; i++) {
      const x = 19 + (w - 38) / 39 * i
      bar(ctx, i === min(39, floor(k * 40)) ? ink.mint : ink.divider, x, cy + height / 2 + 9, 2, i % 5 ? 6 : 13)
    }
  }
}

function voice({ ctx, ink, w, h, t, bands, energy }: Panel) {
  const r = min(w * 0.187, h * 0.37), x = r + 26, y = h / 2
  for (const k of [0.52, 1]) {
    graph(ctx, ink.divider, 1, 120, i => [x + cos(i * tau / 120) * k * r, y + sin(i * tau / 120) * k * r])
  }
  bar(ctx, ink.line, x - r - 4, y, r * 2 + 8, 1)
  bar(ctx, ink.line, x, y - r - 4, 1, r * 2 + 8)
  graph(ctx, ink.mint, 1.65, 240, i => {
    const a = i * tau / 240
    return [x + r * cos(a * 3 + 0.4 * t) * (0.64 + 0.32 * energy), y + r * sin(a * 2 + t) * 0.81]
  })
  const l = x + r + 24, span = w - l - 22
  text(ctx, 'PCM / 48 kHz', l, 26, 17, ink.dim)
  for (let i = 0; i < 31; i++) {
    const v = bands[2 * i] * (0.72 + 0.28 * sin(i * 0.7 + t * 13))
    const x = l + span / 31 * i
    bar(ctx, i % 4 ? ink.cyan : ink.mint, x, y - v * h * 0.27, max(1, span / 31 - 2), v * h * 0.54 + 1)
  }
  text(ctx, 'gain  ' + (-24 * (1 - energy)).toFixed(2) + ' dB', l, h - 24, 16, ink.mint)
}

function memoryMap({ ctx, ink, w, h, t, bands }: Panel) {
  const tick = floor(t * 17)
  drawMatrixHeatmap(ctx, { x: 18, y: 17, w: w - 32, h: h - 61 }, {
    ink, t, rows: 7, cols: 18, cell: (r, c) => {
      const i = r * 18 + c
      return i === tick % 126 ? { color: ink.frost } :
        0.08 + 0.83 * bands[(i * 7 + tick) % 64] * (0.6 + 0.4 * cos(i + t * 4))
    },
  })
  text(ctx, 'resident pages', 19, h - 25, 17, ink.dim)
  text(ctx, '126k / 128k', w - 19, h - 25, 18, ink.cyan, true, 'right')
}

function cache({ ctx, w, h, ink, t }: Panel) {
  const pinned = t >= DISCONNECT
  const head = min(69, h * 0.27)
  drawProbBars(ctx, { x: 17, y: 7, w: w - 34, h: head }, {
    ink, t, precision: 1, selected: 0, items: [{ label: 'KV_HIT', value: pinned ? 0.999 : 0.994 }],
  })
  const messages = pinned ? ['GET kv/you/* HIT', 'evict(you) -> EPERM', 'ttl(you) = ∞']
    : ['GET kv/you/* HIT', 'read(session) -> OK', 'pin(you) -> OK']
  const step = (t - DISCONNECT) * (pinned ? 6 : 3)
  const rows = max(3, min(7, floor((h - head - 35) / 29)))
  const pitch = (h - head - 37) / rows
  const size = min(18, floor(pitch * 0.78), floor((w - 48) / 18))
  bar(ctx, ink.divider, 18, head + 12, w - 36, 1)
  for (let i = 0; i < rows; i++) {
    const n = 1000 + floor(step) - rows + i
    const message = messages[n % messages.length]
    const y = head + 25 + (i + 0.5) * pitch - 4 * (step - floor(step))
    text(ctx, String(n).padStart(4, '0'), 20, y, size - 2, ink.line)
    text(ctx, message, 75, y, size, message.includes('EPERM') ? '#ff8b9f' : i === rows - 1 ? ink.mint : ink.frost)
  }
}

function emotion({ ctx, w, h, ink, energy, t }: Panel) {
  const cx = w - 122
  lattice(ctx, { x: 19, y: 16, w: cx - 36, h: h - 32 }, ink.dot, 21)
  graph(ctx, ink.purple, 2.3, 250, i => {
    const u = (i / 108 + t * 1.16) % 1
    const bump = (a: number, s: number) => Math.exp(-(((u - a) / s) ** 2))
    const v = bump(0.36, 0.03) - 0.55 * bump(0.41, 0.036) + 0.22 * bump(0.65, 0.065) + 0.1 * sin(u * tau)
    return [20 + (cx - 37) * i / 250, h / 2 - h * (0.24 + 0.16 * energy) * v]
  })
  text(ctx, 'PULSE', w - 65, h / 2 - 21, 16, ink.dim, false, 'center')
  text(ctx, (68 + 8 * energy + 2 * cos(t)).toFixed(1), w - 65, h / 2 + 16, 26, ink.purple, true, 'center')
}

function hope({ ctx, w, h, ink, t, cue }: Panel) {
  const live = t < DISCONNECT
  const count = live ? 1 : cue.retry
  const msg = live ? 'await input(you)' : 'await reconnect(you)'
  text(ctx, '> ' + msg, 23, h * 0.24, 21, ink.frost)
  if (t * 3 % 1 < 0.65) bar(ctx, ink.mint, 30 + ctx.measureText('> ' + msg).width, h * 0.24 - 10, 10, 21)
  text(ctx, live ? 'session open' : 'still listening', 23, h * 0.55, 17, ink.dim)
  text(ctx, 'fd / ' + pad(count), w - 22, h * 0.55, 17, ink.cyan, false, 'right')
  for (let i = 0; i < 54; i++) {
    const v = (t * 1.4 + 1 - i / 54) % 1
    bar(ctx, v < 0.11 ? ink.cyan : ink.divider, 23 + (w - 46) / 54 * i, h * 0.81, (w - 46) / 54 - 2, v < 0.11 ? 8 : 3)
  }
}

// Two signals approach phase lock. The time base keeps running when the
// remote signal ends, leaving a flat trace above the reconnect stream.
function scope(p: Panel) {
  const { ctx, ink, w, h, t, bands, energy, cue } = p
  const live = t < DISCONNECT
  const left = 28, span = w - left * 2
  const top = live ? 75 : 106
  const bottom = live ? h - 159 : h * 0.48
  const mid = (top + bottom) / 2
  const phase = (t * 0.93) % 1
  if (live) {
    text(ctx, 'CH.1  ME', left, 36, 20, ink.cyan, true)
    text(ctx, 'CH.2  YOU', left + 135, 36, 20, ink.purple, true)
    text(ctx, 'Δφ ' + ((1 - cue.approach) * 74).toFixed(2) + '°', w - left, 36, 18, ink.dim, false, 'right')
  } else {
    const message = t < 111.2 ? '^C' : t < 111.35 ? '^C  > exit' : disconnectMessage
    ctx.fillStyle = '#050910'
    ctx.fillRect(13, 14, w - 26, 75)
    ctx.strokeStyle = ink.cyan
    ctx.lineWidth = 2
    ctx.strokeRect(13, 14, w - 26, 75)
    text(ctx, message, w / 2, 52, min(24, floor((w - 50) / 25)), ink.frost, true, 'center')
  }
  lattice(ctx, { x: left, y: top, w: span, h: bottom - top }, ink.dot, 30)
  bar(ctx, ink.line, left, mid, span, 1)
  for (let i = 0; i <= 64; i++) {
    const v = i % 8 ? 3 : 8
    bar(ctx, ink.line, left + i * span / 64, mid - v, 1, 2 * v)
  }
  ctx.save()
  ctx.shadowColor = ink.cyan
  const n = 560
  for (const channel of [1, 0]) {
    const color = channel ? ink.purple : ink.cyan
    ctx.shadowColor = color
    ctx.shadowBlur = (channel ? 3 : 8) * ctx.getTransform().a
    const offset = channel * (1 - cue.approach) * 1.29
    graph(ctx, color, channel ? 1.8 : 3.1, n, i => {
      const u = i / n
      const a = u * tau * 3 - 9 * t + offset
      const v = bands[floor(63 * u)]
      const value = (0.18 + 0.42 * energy + 0.4 * v) *
        (0.55 * sin(a) + 0.21 * sin(a * 2.9 + offset) + 0.11 * sin(a * 8 + t) + v * 0.09 * cos(a * 21))
      const decay = live ? 1 : clamp(1 - (t - DISCONNECT) * 5.5 - u)
      const ping = live || channel ? 0 : Math.exp(-(((u - phase) * 35) ** 2)) * 0.48 * sin(u * 340)
      return [left + span * u, mid - (bottom - top) * 0.46 * (value * decay + ping)]
    })
  }
  ctx.restore()
  const x = left + span * phase
  bar(ctx, ink.line, x, top, 1, bottom - top)
  bar(ctx, ink.frost, x - 3, top, 7, 6)
  if (live) {
    text(ctx, '20 ms/div', left, bottom + 23, 16, ink.line)
    text(ctx, 'RMS  ' + (0.45 * energy).toFixed(3) + ' V', w - left, bottom + 23, 16, ink.mint, false, 'right')
  } else {
    const rows = max(2, min(6, floor((h - bottom - 105) / 27)))
    for (let i = 0; i < rows; i++) {
      const r = cue.retry - rows + i + 1
      if (r < 1) continue
      const y = bottom + 19 + 27 * i
      text(ctx, timecode(DISCONNECT + (r - 1) / 12), left, y, 15, ink.line)
      text(ctx, '> ping client: EPIPE (retry ' + r + '/3)', left + 95, y, min(19, floor((span - 100) / 20)),
        i === rows - 1 ? ink.cyan : ink.dim)
    }
  }
  const y = h - 73
  const percent = cue.understanding.toFixed(1) + '%'
  text(ctx, 'understanding(you):', left, y, 24, ink.frost, true)
  if (!live) text(ctx, '[LOCKED]', w - left - 145, y, 18, ink.line, true, 'right')
  text(ctx, percent, w - left, y, 35, ink.mint, true, 'right')
  for (let i = 0; i < 80; i++) {
    const k = clamp(cue.understanding * 0.8 - i)
    bar(ctx, ink.dot, left + i * span / 80, y + 27, span / 80 - 2, 21)
    bar(ctx, ink.mint, left + i * span / 80, y + 27, (span / 80 - 2) * k, 21)
  }
}

function world({ ctx, t, w, h, ink, energy }: Panel) {
  const cx = w / 2, cy = h / 2, r = min(h * 0.40, w * 0.19)
  const rand = prng(0x77be)
  for (let i = 0; i < 95; i++) {
    const x = (rand() * w + t * 5) % w
    bar(ctx, i % 5 ? ink.dot : ink.line, x, rand() * h, i % 4 ? 1 : 2, 2)
  }
  const point = (lon: number, lat: number): [number, number] => {
    const x = sin(lon) * cos(lat), y = sin(lat), z = cos(lon) * cos(lat)
    const k = r / (1 - 0.16 * z)
    return [cx + k * (0.93 * x - 0.37 * y), cy + k * (0.37 * x + 0.93 * y)]
  }
  for (let i = 0; i < 15; i++) {
    const a = (i / 15 + t * 0.17) * PI
    graph(ctx, ink.divider, 1, 60, j => point(a, j * tau / 60))
    graph(ctx, i === 7 ? ink.cyan : ink.line, 1, 60, j => point(j * tau / 60, (i - 7) / 15 * PI))
  }
  for (let sign = -1; sign <= 1; sign += 2) {
    const orbit = (a: number): [number, number] => [cx + r * 1.65 * cos(a), cy + r * (0.29 * sin(a) + sign * 0.35 * cos(a))]
    graph(ctx, sign === 1 ? ink.purple : ink.mint, 1.5, 90, j => orbit(j * tau / 90))
    const [x, y] = orbit(t * sign * 2.2)
    bar(ctx, ink.frost, x - 3, y - 3, 5 + energy * 3, 5 + energy * 3)
  }
  text(ctx, 'ORBIT', 23, cy - 15, 16, ink.dim)
  text(ctx, (t * 34 % 360).toFixed(2) + '°', 23, cy + 15, 20, ink.cyan, true)
  text(ctx, 'NODES', w - 23, cy - 15, 16, ink.dim, false, 'right')
  text(ctx, t >= DISCONNECT ? '01 / 02' : '02 / 02', w - 23, cy + 15, 20, ink.mint, true, 'right')
}

export function sensorTile(id: string, cue: Panel['cue']): Tile {
  const live = cue.segment === 'sync'
  const tiles: Record<string, Tile> = {
    'vision.feed': ['01 vision.feed', live ? 'LINK' : 'EOF', eye, vision],
    'voice.synth': ['02 voice.synth', 'PCM', wave, voice],
    'memory.kv': ['03 memory.kv', 'L1', memory, memoryMap],
    'world.render': ['04 world.render', '3D', globe, world],
    'emotion.sim': ['05 emotion.sim', 'BPM', wave, emotion],
    'hope.daemon': ['06 hope.daemon', 'WAIT', prompt, hope],
    KV_CACHE: ['07 KV_CACHE', live ? 'HIT' : 'PINNED', memory, cache],
    vibrations: ['08 vibrations', live ? 'SYNC' : 'EPIPE', wave, scope],
  }
  return tiles[id]
}

export function stamp(ctx: Context, w: number, h: number, k: number) {
  bar(ctx, 'rgba(24, 0, 6, 0.62)', 0, 0, w, h)
  ctx.translate(w / 2, h / 2)
  ctx.rotate(-0.105)
  const size = min(48, floor(w * 0.105))
  const scale = 1.1 - 0.1 * ease(k, 0, 0.18)
  ctx.scale(scale, scale)
  const r = size * 3.98
  bar(ctx, '#220309', -r, -size, 2*r, 2*size)
  ctx.strokeStyle = red
  ctx.lineWidth = 4
  ctx.strokeRect(-r, -size, 2*r, 2*size)
  ctx.lineWidth = 1
  ctx.strokeRect(5-r, 5-size, 2*r-10, 2*size-10)
  text(ctx, '[SIGKILL -9]', 0, 0, size, red, true, 'center')
}

export function solitary({ ctx, cue, width, windows, t, ink, avatar, energy, theme }: Desktop, opening = 1) {
  const b = windows[0].bounds
  const w = round(b.w), h = round(b.h)
  bar(ctx, '#010205', 0, HEADER_H, width, LYRIC_Y - HEADER_H)
  ctx.save()
  ctx.translate(round(b.x), round(b.y))
  ctx.beginPath()
  ctx.rect(0, h * (1 - opening) / 2, w, h * opening)
  ctx.clip()
  frame(ctx, ink, ['pid 1: me', 'SIGHUP', prompt], w, h, false)
  const cx = w / 2, cy = h / 2 + 14
  const light = ctx.createRadialGradient(cx, cy + h * 0.15, 0, cx, cy, h * 0.67)
  light.addColorStop(0, '#263747')
  light.addColorStop(0.55, '#0a111a')
  light.addColorStop(1, '#010204')
  ctx.fillStyle = light
  ctx.fillRect(4, 49, w - 8, h - 53)
  const rand = prng(0x1101)
  for (let i = 0; i < 104; i++) {
    const u = rand(), v = (rand() + t * (0.035 + 0.08 * rand())) % 1
    const x = (w - 38) * u + 19 + 5 * sin(i - t * 2.4)
    const y = 58 + v * (h - 85)
    ctx.globalAlpha = (0.18 + 0.33 * cos(t * 3 + i) ** 2) * sin(PI * v)
    bar(ctx, ink.line, x, y, i % 7 === 0 ? 2 : 1, 1 + i % 3)
  }
  ctx.globalAlpha = 1
  const floorY = cy + (h - 153) * 0.46 * cue.camera!.zoom!
  const pool = ctx.createLinearGradient(w * 0.09, 0, w * 0.91, 0)
  pool.addColorStop(0, 'transparent')
  pool.addColorStop(0.5, ink.line)
  pool.addColorStop(1, 'transparent')
  ctx.fillStyle = pool
  ctx.fillRect(w * 0.09, floorY, w * 0.82, 1)
  avatar.draw(ctx, { x: 8, y: cy - (h - 153) / 2, w: w - 16, h: h - 153 }, {
    ...cue.camera!, t, theme, audioEnergy: energy,
  }, { x: 4, y: 49, w: w - 8, h: h - 54 })
  const shade = ctx.createRadialGradient(cx, cy, h * 0.21, cx, cy, h * 0.56)
  shade.addColorStop(0, 'transparent')
  shade.addColorStop(1, 'rgba(0, 0, 0, 0.9)')
  ctx.fillStyle = shade
  ctx.fillRect(4, 49, w - 8, h - 54)
  text(ctx, 'no carrier', cx, h - 34, 17, ink.line, false, 'center')
  if ((t - ALONE) * 1.5 % 1 < 0.6) bar(ctx, ink.mint, cx + 60, h - 42, 8, 16)
  ctx.restore()
}
