import { mono, text, type Context } from '../engine/grid'
import { clamp, pad } from '../engine/math'
import { lyricAt } from '../engine/lyrics'
import type { Palette } from '../engine/theme'

export type Plot = {
  ctx: Context; ink: Palette; t: number; w: number; h: number
  energy: number; bands: readonly number[]
}
const tau = 2 * Math.PI
const { sin, cos } = Math

export function grid({ ctx, ink, w, h }: Plot, step = 32) {
  ctx.fillStyle = ink.dot
  for (let x = Math.round(w / 2) % step; x < w; x += step) {
    for (let y = Math.round(h / 2) % step; y < h; y += step) ctx.fillRect(x, y, 2, 2)
  }
  for (const side of [-1, 1]) {
    for (let i = -9; i <= 9; i++) {
      ctx.fillStyle = i % 3 ? ink.dot : ink.line
      ctx.fillRect(side < 0 ? 14 : w - 14, Math.round(h / 2) + i * 17, -side * (i % 3 ? 6 : 15), 1)
    }
  }
}

function readout(p: Plot, left: string[], right: string[]) {
  const { ctx, ink, w, h } = p
  for (const [i, labels] of [left, right].entries()) {
    labels.forEach((s, j) => text(ctx, s, i ? w - 24 : 24, h - 22 - (labels.length - 1 - j) * 25,
      j ? 16 : 18, j ? ink.dim : ink.cyan, !j, i ? 'right' : 'left'))
  }
}

export function tesseractAt(t: number) {
  const a = t - 29.7
  const vertices = Array.from({ length: 16 }, (_, id) => {
    const v: number[] = [1, 2, 4, 8].map(bit => id & bit ? 1 : -1)
    function rotate(i: number, j: number, angle: number) {
      const u = v[i], w = v[j]
      v[i] = u * cos(angle) - w * sin(angle)
      v[j] = u * sin(angle) + w * cos(angle)
    }
    rotate(0, 3, a * 1.13)
    rotate(1, 3, a * 0.48)
    const k = 3.6 / (3.6 - v[3])
    rotate(0, 2, 0.45 + a * 0.74)
    rotate(1, 2, 0.31 + a * 0.58)
    rotate(0, 1, -0.16 + a * 0.27)
    const distance = 6 - k * v[2]
    return { x: v[0] * k * 6 / distance, y: v[1] * k * 6 / distance, distance }
  })
  const edges = []
  for (let i = 0; i < 16; i++) {
    for (const bit of [1, 2, 4, 8]) {
      if (!(i & bit)) edges.push({ from: i, to: i | bit, bit })
    }
  }
  return { vertices, edges }
}

export function tesseract(p: Plot) {
  const { ctx, w, h, t, ink, energy } = p
  grid(p)
  const dimension = t < 30.5 ? 1 : t < 31.5 ? 2 : t < 32.5 ? 3 : 4
  text(ctx, '[', w / 2 - 168, 29, 22, ink.dim, false, 'center')
  text(ctx, ']', w / 2 + 168, 29, 22, ink.dim, false, 'center')
  for (let i = 1; i <= 4; i++) {
    const x = w / 2 + (i - 2.5) * 86
    if (i === dimension) {
      ctx.fillStyle = ink.mint
      ctx.fillRect(x - 26, 12, 52, 34)
    }
    text(ctx, i + 'D', x, 29, 22, i === dimension ? ink.pane : ink.dim, true, 'center')
    if (i < 4) text(ctx, '->', x + 43, 29, 19, ink.line, false, 'center')
  }
  const { vertices, edges } = tesseractAt(t)
  const xs = vertices.map(v => v.x), ys = vertices.map(v => v.y)
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys)
  const k = Math.min((h - 116) / (y1 - y0), (w - 330) / (x1 - x0))
  const points = vertices.map(({ x, y, distance }) => ({
    x: w / 2 + (x - (x0 + x1) / 2) * k, y: h / 2 + 16 + (y - (y0 + y1) / 2) * k, distance,
  }))
  // A thread of glyphs on each 4D edge, with the active basis illuminated.
  ctx.font = '700 15px ' + mono
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  for (const { from, to, bit } of edges) {
    const a = points[from], b = points[to], dx = b.x - a.x, dy = b.y - a.y
    const active = bit === 1 << (dimension - 1)
    const color = active ? ink.cream : bit === 8 ? ink.purple : from < 8 ? ink.cyan : ink.mint
    const count = Math.ceil(Math.hypot(dx, dy) / 8)
    ctx.save()
    ctx.strokeStyle = ctx.fillStyle = color
    ctx.lineWidth = active ? 2.4 : 1.2
    ctx.globalAlpha *= active ? 0.65 : 0.35
    ctx.beginPath()
    ctx.moveTo(a.x, a.y)
    ctx.lineTo(b.x, b.y)
    ctx.stroke()
    ctx.restore()
    ctx.fillStyle = color
    for (let j = 1; j < count; j++) {
      const u = j / count
      const bright = (u + 1 - (t * 0.98 + from / 9) % 1) % 1
      const glyph = bright < 0.09 ? '#' : active ? '+' : a.distance + (b.distance - a.distance) * u < 6 ? '*' : '.'
      ctx.fillText(glyph, Math.round(a.x + dx * u), Math.round(a.y + dy * u))
    }
  }
  points.forEach(({ x, y }, i) => {
    ctx.save()
    ctx.shadowColor = i < 8 ? ink.cyan : ink.mint
    ctx.shadowBlur = 9 + energy * 10
    ctx.fillStyle = ink.frost
    ctx.fillRect(x - 4, y - 4, 8, 8)
    ctx.restore()
    if (i % 3 === 0) text(ctx, i.toString(2).padStart(4, '0'), x + 11, y - 12, 14, ink.frost)
  })
  text(ctx, 'R(x,w) · R(y,w)', 24, 28, 18, ink.cyan)
  text(ctx, 'Q4  /  16V  32E', w - 24, 28, 17, ink.dim, false, 'right')
  readout(p, ['PROJECT   4 > 3 > 2', 'w = 3.60    z = 6.00'], ['BASIS  ' + 'XYZW'[dimension - 1], 'theta  ' + ((t - 29.7) * 1.13).toFixed(3)])
}

const lyrics = lyricAt(33.4)!.text.toUpperCase() + '  /  '
const circle = (n: number) => Array.from({ length: n }, (_, i) => [cos(i * tau / n), sin(i * tau / n)])
const around = circle(264), tube = circle(104)

export function torus(p: Plot) {
  const { ctx, w, h, ink, t } = p
  grid(p)
  const age = t - 33.4, a = 0.53 + 0.47 * sin(age * 2.1), b = age * 1.43
  const ca = cos(a), sa = sin(a), cb = cos(b), sb = sin(b)
  const cols = Math.floor(h / 7), rows = Math.floor(h / 12)
  const depth = new Float32Array(cols * rows).fill(-Infinity)
  const shade = new Uint8Array(cols * rows)
  // Rotate the analytic normal with the surface. The camera looks down -Z.
  for (const [cu, su] of around) for (const [cv, sv] of tube) {
    const radius = 2 + 0.86 * cv, x = radius * cu
    const y = radius * su * ca - 0.86 * sv * sa, z = radius * su * sa + 0.86 * sv * ca
    const s = h * 1.17 / (8.9 - z)
    const col = Math.floor(cols / 2 + (x * cb - y * sb) * s / 7)
    const row = Math.floor(rows / 2 + (x * sb + y * cb) * s / 12)
    const i = row * cols + col
    if (col < 0 || col >= cols || row < 0 || row >= rows || z < depth[i]) continue
    depth[i] = z
    const nx = cv * cu, ny = cv * su * ca - sv * sa, nz = cv * su * sa + sv * ca
    const light = -0.42 * (nx * cb - ny * sb) - 0.65 * (nx * sb + ny * cb) + 0.63 * nz
    shade[i] = Math.round(31 * clamp(0.25 + 0.76 * light))
  }
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'center'
  ctx.font = '700 12px ' + mono
  const ramp = '.:;~+!*=$#@'
  for (let i = 0; i < depth.length; i++) {
    if (!Number.isFinite(depth[i])) continue
    const v = shade[i]
    ctx.fillStyle = v >= 29 ? ink.frost : v < 4 ? ink.line : ink.shades[v]
    ctx.fillText(ramp[Math.floor(v / 32 * ramp.length)], Math.round(w / 2 + (i % cols - (cols - 1) / 2) * 7),
      Math.round(h / 2 + (Math.floor(i / cols) - (rows - 1) / 2) * 12))
  }
  for (let i = 0; i < lyrics.length; i++) {
    ctx.save()
    ctx.translate(w / 2, h / 2)
    ctx.rotate(i * tau / lyrics.length + age * 0.58 - 0.75)
    text(ctx, lyrics[i], 0, -h * 0.457, 20, i < 15 ? ink.cream : ink.cyan, true, 'center')
    ctx.restore()
  }
  text(ctx, 'S¹ × S¹', 24, 28, 22, ink.cyan, true)
  text(ctx, 'C = 2πr', w - 24, 28, 20, ink.cream, true, 'right')
  readout(p, ['NORMAL  ·  LIGHT', 'Z-BUFFER  ' + cols + 'x' + rows], ['R  2.000   r  0.860', 'yaw  ' + b.toFixed(3)])
}

export function sineAt(t: number, w: number, h: number, energy: number) {
  const age = t - 37
  const amplitude = h * (0.15 + 0.17 * energy), omega = 1.65 * tau / w
  const phase = (x: number) => omega * x - age * 3.5
  const y = (x: number) => h / 2 - amplitude * sin(phase(x))
  const x = w * (0.5 - 0.21 * cos(age * 1.68))
  return { x, y, amplitude, slope: -amplitude * omega * cos(phase(x)) }
}

export function oscilloscope(p: Plot) {
  const { ctx, ink, w, h, t, energy, bands } = p
  const { x, y, amplitude, slope } = sineAt(t, w, h, energy)
  for (let i = 0; i < 33; i++) {
    ctx.fillStyle = i === 16 ? ink.line : i % 4 ? ink.title : ink.dot
    ctx.fillRect(Math.round(i * w / 32), 58, 1, h - 116)
  }
  for (let i = -6; i <= 6; i++) {
    ctx.fillStyle = i ? ink.dot : ink.line
    ctx.fillRect(0, Math.round(h / 2 + i * (h - 116) / 12), w, 1)
  }
  for (const dt of [0.18, 0.09, 0]) {
    const wave = sineAt(t - dt, w, h, energy)
    ctx.beginPath()
    for (let i = 0; i <= w; i += 2) ctx.lineTo(i, wave.y(i))
    ctx.save()
    if (!dt) {
      ctx.shadowBlur = 14
      ctx.shadowColor = ink.mint
    }
    ctx.lineWidth = dt ? 2 : 4
    ctx.strokeStyle = dt ? ink.line : ink.mint
    ctx.globalAlpha *= dt ? 0.4 : 1
    ctx.stroke()
    ctx.restore()
  }
  for (let i = 0; i < 64; i++) {
    const u = (i + 0.5) * w / 64
    ctx.fillStyle = ink.cyan
    ctx.fillRect(u - 2, y(u) - 2, 4, 4)
    ctx.fillStyle = ink.divider
    ctx.fillRect(u, h / 2 - 4, 2, 8)
    ctx.fillRect(u - 2, y(u) + 9, 4, 46 * bands[i])
  }
  ctx.save()
  ctx.translate(x, y(x))
  ctx.rotate(Math.atan(slope))
  ctx.fillStyle = ink.cream
  ctx.shadowColor = ink.cream
  ctx.shadowBlur = 13
  ctx.fillRect(-215, -2, 430, 4)
  ctx.fillRect(-41, -7, 82, 6)
  ctx.fillRect(-16, -17, 5, 10)
  ctx.fillRect(11, -17, 5, 10)
  text(ctx, '@', 0, -45, 64, ink.frost, true, 'center')
  ctx.restore()
  text(ctx, 'y = A sin(kx - ωt)', 24, 28, 21, ink.mint, true)
  text(ctx, 'dy/dx = Ak cos(kx - ωt)', w - 24, 28, 20, ink.cream, true, 'right')
  text(ctx, 'AMP  ' + amplitude.toFixed(2) + ' px     LF  ' + energy.toFixed(3), 24, h - 26, 18, ink.cyan)
  text(ctx, 'SLOPE  ' + slope.toFixed(3) + '     θ  ' + (Math.atan(slope) * 360 / tau).toFixed(1) + '°',
    w - 24, h - 26, 18, ink.cream, true, 'right')
}

export function mandelbrot(p: Plot) {
  const { ctx, w, h, ink, t } = p
  const k = clamp((t - 40.6) / 2.4)
  const zoom = 2 ** (12 * k ** 1.4)
  const cx = -0.743643887, cy = 0.131825904
  const cols = Math.floor(w / 7), rows = Math.floor((h - 74) / 12)
  const glyphs = ' .:;-~=+!*/X%#@'
  ctx.font = '700 12px ' + mono
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'center'
  for (let r = 0; r < rows; r++) {
    const v = cy + (r - rows / 2) * 12 * 4 / (w * zoom)
    for (let c = 0; c < cols; c++) {
      const u = cx + (c - cols / 2) * 7 * 4 / (w * zoom)
      let x = 0, y = 0, n = 0
      while (n < 160 && x * x + y * y < 4) {
        const yy = 2 * x * y + v
        x = x * x - y * y + u
        y = yy
        n++
      }
      if (n === 160) continue
      const level = clamp((1 - Math.exp(-n / 9)) * (0.6 + 0.4 * sin(2.8 * Math.log(n + 1) + n * 0.26)))
      ctx.fillStyle = level > 0.92 ? ink.frost : n > 32 && n % 9 < 3 ? ink.purple : ink.shades[Math.floor(31 * level)]
      ctx.fillText(glyphs[1 + Math.floor(level * (glyphs.length - 2))], 4 + c * 7, 42 + r * 12)
    }
  }
  text(ctx, 'z[n+1] = z[n]² + c', 22, 20, 18, ink.cyan)
  text(ctx, 'ESCAPE  |z| > 2', w - 22, 20, 16, ink.dim, false, 'right')
  text(ctx, 'c = -0.743643887 + 0.131825904i', 22, h - 21, 17, ink.dim)
  text(ctx, 'ZOOM  ' + zoom.toFixed(1) + 'x', w - 22, h - 21, 18, ink.mint, true, 'right')
}

export function ropeClock(p: Plot, merge: number) {
  const { ctx, ink, w, h, t, energy } = p
  grid(p)
  const radius = Math.min(w, h) * 0.395
  const m = (Math.min(t, 55.1) - 51.7) * 12
  const age = t - 55.1
  const joined = -Math.PI / 2 - age * 1.4 + merge * 0.018 * sin(age * 8)
  const reach = 0.91 + merge * 0.025 * sin(age * 4.2)
  ctx.save()
  ctx.translate(w / 2, h / 2)
  for (let i = 1; i <= 5; i++) {
    ctx.strokeStyle = i === 5 ? ink.line : ink.dot
    ctx.beginPath()
    ctx.arc(0, 0, radius * i / 5, 0, tau)
    ctx.stroke()
  }
  if (merge > 0) {
    ctx.save()
    ctx.shadowColor = ink.mint
    ctx.shadowBlur = 6 + 9 * energy
    ctx.lineWidth = 1.5 + 2 * energy
    ctx.strokeStyle = ink.mint
    for (let i = 0; i < 3; i++) {
      const phase = (age * 0.55 + i / 3) % 1
      ctx.globalAlpha = merge * (0.29 + 0.65 * energy) * sin(Math.PI * phase)
      ctx.beginPath()
      ctx.arc(0, 0, radius * phase, 0, tau)
      ctx.stroke()
    }
    ctx.restore()
  }
  for (let i = 0; i < 120; i++) {
    const a = i * tau / 120
    const r = radius - (i % 10 ? 7 : 20)
    ctx.strokeStyle = i % 10 ? ink.line : ink.frost
    ctx.beginPath()
    ctx.moveTo(r * cos(a), r * sin(a))
    ctx.lineTo(radius * cos(a), radius * sin(a))
    ctx.stroke()
    if (!(i % 10)) text(ctx, pad((i / 10 + 3) % 12 || 12), (radius + 24) * cos(a), (radius + 24) * sin(a),
      18, ink.cyan, true, 'center')
  }
  for (let i = 0; i < (merge === 1 ? 1 : 12); i++) {
    // RoPE rotates each coordinate pair by m / base^(2i/d).
    const theta = -m * 10000 ** (-2 * i / 128) + (i % 2 ? Math.PI : 0)
    const delta = Math.atan2(sin(theta + Math.PI / 2), cos(theta + Math.PI / 2))
    const a = t < 55.1 ? theta : joined + (1 - merge) * delta
    const r = radius * (reach - i * 0.047 * (1 - merge))
    const color = i % 2 ? ink.purple : ink.mint
    ctx.save()
    ctx.strokeStyle = color
    ctx.lineWidth = i < 2 ? 4 : 1.5
    ctx.globalAlpha *= i < 2 ? 1 : 0.53
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.lineTo(r * cos(a), r * sin(a))
    ctx.stroke()
    ctx.translate(r * cos(a), r * sin(a))
    ctx.rotate(a)
    ctx.fillStyle = i < 2 ? ink.frost : color
    ctx.fillRect(-6, -4, 11, 8)
    ctx.restore()
    ctx.save()
    ctx.lineWidth = 7
    for (let j = 0; j < 14; j++) {
      ctx.globalAlpha = (1 - j / 14) * 0.46
      ctx.strokeStyle = merge === 1 ? ink.cream : color
      ctx.beginPath()
      ctx.arc(0, 0, r, a + 0.1 * j, a + 0.1 * (j + 1))
      ctx.stroke()
    }
    ctx.restore()
  }
  if (merge) {
    ctx.shadowBlur = 24
    ctx.shadowColor = ink.mint
    ctx.strokeStyle = ink.cream
    ctx.lineWidth = 6
    ctx.globalAlpha *= merge
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.lineTo(radius * reach * cos(joined), radius * reach * sin(joined))
    ctx.stroke()
  }
  ctx.fillStyle = ink.frost
  ctx.beginPath()
  ctx.arc(0, 0, 9, 0, tau)
  ctx.fill()
  ctx.restore()
  readout(p, ['RoPE / d=128', 'base  10000'], [t < 55.1 ? 'REWIND' : 'PHASE LOCK', 'Δφ ' + ((1 - merge) * Math.PI).toFixed(3)])
}
