import { mono, type Context } from './grid'
import { clamp, FPS, prng, spring } from './math'
import { themes, type Palette } from './theme'
import type { Rect } from './wm'

export type DesktopCanvas = HTMLCanvasElement | OffscreenCanvas
export type WipeDirection = 'center' | 'left' | 'right' | 'top' | 'bottom'
export type TransitionOptions = {
  progress: number
  seed?: number
  ink?: Palette
} & (
  | { type: 'paneWipe'; direction?: WipeDirection }
  | { type: 'ttySweep'; angleDeg?: number }
  | { type: 'ttySwitch'; durationFrames?: number }
  | { type: 'sliceTear' }
  | { type: 'crtCollapse' }
)

type Frame = {
  ctx: Context; a: DesktopCanvas; b: DesktopCanvas
  w: number; h: number; p: number; ink: Palette; seed: number
}

function progressAt(value: number) {
  if (!Number.isFinite(value)) throw RangeError('Invalid transition progress')
  return clamp(value)
}

// Reuse storage only. Every sample overwrites all pixels, including on reverse seeks.
function surface(previous: Context | undefined, width: number, height: number) {
  const ctx = previous ?? document.createElement('canvas').getContext('2d', { willReadFrequently: true })!
  if (ctx.canvas.width !== width) ctx.canvas.width = width
  if (ctx.canvas.height !== height) ctx.canvas.height = height
  ctx.clearRect(0, 0, width, height)
  return ctx
}

export class TransitionEngine {
  private buffer?: Context
  private channel?: Context

  /** Sources contain just the two desktops. rect is in logical output coordinates. */
  compose(ctx: Context, rect: Rect, canvasA: DesktopCanvas, canvasB: DesktopCanvas, options: TransitionOptions) {
    const { x, y, w, h } = rect
    const { ink = themes.sandbox, seed = 0 } = options
    const p = progressAt(options.progress)
    if (w <= 0 || h <= 0) return
    if (p === 0 || p === 1) {
      ctx.drawImage(p === 0 ? canvasA : canvasB, x, y, w, h)
      return
    }
    const matrix = ctx.getTransform()
    const width = Math.max(1, Math.round(w * Math.hypot(matrix.a, matrix.b)))
    const height = Math.max(1, Math.round(h * Math.hypot(matrix.c, matrix.d)))
    const out = this.buffer = surface(this.buffer, width, height)
    const frame = { ctx: out, a: canvasA, b: canvasB, w, h, p, ink, seed }
    out.save()
    try {
      out.scale(width / w, height / h)
      switch (options.type) {
        case 'paneWipe': paneWipe(frame, options.direction); break
        case 'ttySweep': ttySweep(frame, options.angleDeg); break
        case 'ttySwitch': ttySwitch(frame, options.durationFrames); break
        case 'sliceTear':
          this.channel = surface(this.channel, width, height)
          sliceTear(frame, this.channel)
          break
        case 'crtCollapse': crtCollapse(frame); break
      }
    } finally {
      out.restore()
    }
    ctx.drawImage(out.canvas, x, y, w, h)
  }
}

function paneWipe({ ctx, a, b, w, h, p, ink }: Frame, direction: WipeDirection = 'center') {
  const vertical = direction === 'top' || direction === 'bottom'
  const length = vertical ? h : w
  const k = clamp(0.7 * spring(p, 4.8, 4.5) + 0.3 * p)
  const center = direction === 'center'
  const fromStart = direction === 'left' || direction === 'top'
  const split = center ? Math.floor(length / 2) : fromStart ? 0 : length
  const lo = split - Math.round(split * k)
  const hi = split + Math.round((length - split) * k)
  // Move the two cut edges of A apart. Only the clips change size, so the
  // source glyphs always land on the same pixel lattice as the stationary B.
  function strip(source: DesktopCanvas, start: number, end: number, shift: number) {
    if (start >= end) return
    const clip = new Path2D()
    if (vertical) clip.rect(0, start, w, end - start)
    else clip.rect(start, 0, end - start, h)
    ctx.save()
    ctx.clip(clip)
    ctx.drawImage(source, vertical ? 0 : shift, vertical ? shift : 0, w, h)
    ctx.restore()
  }
  strip(a, 0, lo, lo - split)
  strip(b, lo, hi, 0)
  strip(a, hi, length, hi - split)
  const edges = center ? [lo, hi] : [fromStart ? hi : lo]
  if (vertical) ctx.transform(0, 1, 1, 0, 0, 0)
  const span = vertical ? w : h
  ctx.globalAlpha = clamp(Math.min(p, 1 - p) * 12)
  for (const x of edges) {
    const glow = ctx.createLinearGradient(x - 16, 0, x + 16, 0)
    glow.addColorStop(0, 'transparent')
    glow.addColorStop(0.5, ink.mint)
    glow.addColorStop(1, 'transparent')
    ctx.fillStyle = glow
    ctx.fillRect(x - 16, 0, 32, span)
    ctx.fillStyle = ink.frost
    ctx.fillRect(x - 1, 0, 2, span)
    for (let y = 8; y < span; y += 32) ctx.fillRect(x - 4, y, 8, 2)
  }
}

function ttySweep({ ctx, a, b, w, h, p, ink, seed }: Frame, angleDeg = 0) {
  if (!Number.isFinite(angleDeg)) throw RangeError('Invalid sweep angle')
  const angle = angleDeg * Math.PI / 180
  const nx = Math.cos(angle), ny = Math.sin(angle)
  const span = Math.abs(w * nx) + Math.abs(h * ny)
  const radius = Math.hypot(w, h) + 64
  const front = (p - 0.5) * (span + 100)
  const wave = (v: number) => front + 6 * Math.sin(v * 0.036 - p * 24)
  // In sweep coordinates u is distance along the motion, v runs along the beam.
  const leading = new Path2D()
  for (let v = -radius; v <= radius + 8; v += 8) leading.lineTo(wave(v) + 40, v)
  const behind = new Path2D(leading)
  behind.lineTo(-radius, radius)
  behind.lineTo(-radius, -radius)
  const belt = new Path2D(leading)
  for (let v = radius; v >= -radius - 8; v -= 8) belt.lineTo(wave(v) - 40, v)
  belt.closePath()
  ctx.drawImage(a, 0, 0, w, h)
  ctx.translate(w / 2, h / 2)
  ctx.rotate(angle)
  ctx.save()
  ctx.clip(behind)
  ctx.rotate(-angle)
  ctx.drawImage(b, -w / 2, -h / 2, w, h)
  ctx.restore()

  // Knock out source text before laying the translucent phosphor on the pane.
  ctx.save()
  ctx.clip(belt)
  ctx.fillStyle = ink.pane
  ctx.fill(belt)
  ctx.globalAlpha = 0.88
  ctx.fillStyle = ink.backdrop
  ctx.fill(belt)
  const glow = ctx.createLinearGradient(front - 46, 0, front + 46, 0)
  glow.addColorStop(0, 'transparent')
  glow.addColorStop(0.74, 'transparent')
  glow.addColorStop(1, ink.mint)
  ctx.globalAlpha = 0.46
  ctx.fillStyle = glow
  ctx.fill(belt)
  ctx.rotate(-angle)
  ctx.translate(-w / 2, -h / 2)

  const rand = prng(seed ^ Math.floor(p * 120))
  const glyphs = '#%@01ABCDEF:>_[]'
  ctx.font = '700 18px ' + mono
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'center'
  for (let y = 11; y < h + 11; y += 22) {
    for (let x = 6; x < w + 6; x += 12) {
      const dx = x - w / 2, dy = y - h / 2
      const u = dx * nx + dy * ny, v = dy * nx - dx * ny
      const dist = u - wave(v)
      if (Math.abs(dist) > 37) continue
      const hex = x + 42 <= w && Math.abs(u + 36 * nx - wave(v - 36 * ny)) < 37 && rand() < 0.33
      const token = hex ? '0x' + Math.floor(rand() * 256).toString(16).padStart(2, '0').toUpperCase()
        : glyphs[Math.floor(rand() * glyphs.length)]
      const depth = dist + (hex ? 18 * nx : 0)
      ctx.globalAlpha = clamp((depth + 44) / 52)
      ctx.fillStyle = depth > 20 ? '#fff' : depth > 6 ? ink.cyan : ink.mint
      ctx.fillText(token, x + (hex ? 18 : 0), y)
      if (hex) x += 36
    }
  }
  ctx.restore()
  ctx.shadowColor = ink.mint
  ctx.shadowBlur = 5 * ctx.canvas.width / w
  ctx.strokeStyle = '#fff'
  ctx.lineWidth = 2
  ctx.stroke(leading)
}

function ttySwitch({ ctx, a, b, w, h, p, ink }: Frame, durationFrames = 24) {
  if (!Number.isSafeInteger(durationFrames) || durationFrames < 1) throw RangeError('Invalid switch duration')
  const frame = Math.floor(p * durationFrames + 1e-8) - Math.floor(durationFrames / 2)
  const sync = p >= 0.35 && p <= 0.65 && (frame === 0 || frame === 1)
  const dx = sync ? (frame ? -16 : 20) : 0
  // A short quintic throw, followed by a two-pixel settling motion on B alone.
  const t = clamp((p - 0.16) / 0.68)
  const cut = h - Math.round(h * t ** 3 * (10 - 15 * t + 6 * t * t))
  const settle = clamp((p - 0.84) / 0.16)
  const bounce = Math.round(4 * Math.sin(Math.PI * settle) * (1 - settle))
  ctx.fillStyle = ink.backdrop
  ctx.fillRect(0, 0, w, h)
  ctx.drawImage(a, dx, cut - h, w, h)
  ctx.drawImage(b, -dx, cut - bounce, w, h)
  if (!sync) return

  ctx.fillStyle = ink.cyan
  ctx.globalAlpha = frame ? 0.06 : 0.1
  for (let y = frame; y < h; y += 3) ctx.fillRect(0, y, w, 1)
  ctx.globalAlpha = 1
  ctx.fillStyle = '#000'
  ctx.fillRect(0, cut - 30, w, 60)
  const scanY = cut + (frame ? 21 : -23)
  ctx.shadowBlur = 8 * ctx.canvas.width / w
  ctx.shadowColor = ink.cyan
  ctx.fillStyle = ink.cyan
  ctx.fillRect(0, scanY - 1, w, 4)
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, scanY, w, 2)
  ctx.shadowBlur = 0
  ctx.fillStyle = ink.cyan
  ctx.font = '700 12px ' + mono
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'right'
  ctx.fillText('tty2', w - 28, cut + (frame ? -2 : 2))
  ctx.fillRect(w - 24, cut - (frame ? 7 : 3), 6, 10)
}

function sliceTear({ ctx, a, b, w, h, p, seed }: Frame, channel: Context) {
  const rand = prng(seed)
  // Jitter shared boundaries, so adjacent offsets cannot produce a thick
  // outlier or leave a remainder. 24–48 logical pixels stay under 100 at 2x.
  const count = Math.max(1, Math.round(h / 36))
  const pitch = h / count
  const jitter = Math.max(0, Math.min(pitch - 24, 48 - pitch))
  let top = 0
  const mask = new Path2D()
  const bands = Array.from({ length: count }, (_, index) => {
    const y = top
    top = index === count - 1 ? h : Math.round((index + 1) * pitch + (rand() - 0.5) * jitter)
    // Start within ~1.5 frames of one another and share the same release.
    const delay = rand() * 0.035
    const k = clamp((p - delay) / (0.9 - delay))
    const sign = index % 2 ? 1 : -1
    const x = sign * Math.round(w * k * (0.75 + 0.25 * k * k))
    mask.rect(x, y, w, top - y)
    return { x, y, height: top - y, sign }
  })
  ctx.drawImage(b, 0, 0, w, h)
  if (bands.every(band => Math.abs(band.x) >= w)) return
  ctx.clip(mask)
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, w, h)
  // Separate channels on the source, then add only within the displaced strips.
  const split = Math.round(3 * Math.sin(Math.PI * p))
  const scale = channel.canvas.height / h
  ctx.globalCompositeOperation = 'lighter'
  for (const [i, color] of ['#f00', '#0f0', '#00f'].entries()) {
    channel.globalCompositeOperation = 'copy'
    channel.drawImage(a, 0, 0, channel.canvas.width, channel.canvas.height)
    channel.globalCompositeOperation = 'multiply'
    channel.fillStyle = color
    channel.fillRect(0, 0, channel.canvas.width, channel.canvas.height)
    for (const { x, y, height, sign } of bands) {
      ctx.drawImage(channel.canvas, 0, y * scale, channel.canvas.width, height * scale,
        x + sign * (i - 1) * split, y, w, height)
    }
  }
  channel.globalCompositeOperation = 'source-over'
}

function crtCollapse({ ctx, a, b, w, h, p, ink }: Frame) {
  const closing = p < 0.45
  const expansion = clamp((p - 0.55) / 0.45)
  const open = closing ? Math.cos(p / 0.45 * Math.PI / 2) ** 2 : 1 - 2 ** (-10 * expansion)
  const height = 2 + 2 * Math.round((h - 2) * open / 2)
  const mid = Math.floor(h / 2)
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, w, h)
  const release = p >= 0.55 && p < 0.72 ? ((0.72 - p) / 0.17) ** 2 : 0
  if (open > 0) {
    ctx.drawImage(closing ? a : b, 0, mid - height / 2, w, height)
    if (release) {
      ctx.globalCompositeOperation = 'lighter'
      ctx.globalAlpha = 0.22 * release
      ctx.drawImage(b, 0, mid - height / 2, w, height)
    }
  }

  // Let the luminous envelope follow the raster as it contracts. Only the
  // two-pixel core reaches full white while the beam is parked.
  const radius = 24 + height / 2
  const glow = ctx.createLinearGradient(0, mid - radius, 0, mid + radius)
  glow.addColorStop(0, 'transparent')
  glow.addColorStop(0.5, ink.cyan)
  glow.addColorStop(1, 'transparent')
  ctx.globalCompositeOperation = 'lighter'
  ctx.globalAlpha = (1 - open) ** 2 * 0.54
  ctx.fillStyle = glow
  ctx.fillRect(0, mid - radius, w, radius * 2)
  ctx.fillStyle = '#fff'
  if (closing) {
    ctx.globalAlpha = (1 - open) ** 3 * 0.82
    ctx.fillRect(0, mid - height / 2, w, height)
  }
  ctx.globalAlpha = (1 - open) ** 3
  ctx.fillRect(0, mid - 1, w, 2)

  if (!closing && p < 0.55) {
    const pulse = clamp(1 - Math.abs(p - 0.5) / 0.05)
    ctx.translate(w / 2, mid)
    ctx.scale(w * (0.42 - pulse * 0.29), 14 + pulse * 40)
    const flare = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
    flare.addColorStop(0, '#fff')
    flare.addColorStop(0.35, ink.cyan)
    flare.addColorStop(1, 'transparent')
    ctx.globalAlpha = 0.42 * pulse
    ctx.fillStyle = flare
    ctx.fillRect(-1, -1, 2, 2)
  }
  // White afterglow decays with the same quadratic envelope as the gain on B.
  if (release) {
    ctx.globalCompositeOperation = 'source-over'
    ctx.globalAlpha = 0.75 * release
    ctx.fillRect(0, 0, w, h)
  }
}

const pageCols = 28, pageRows = 16
const innerRadius = Math.hypot(1 / (pageCols - 1), 1 / (pageRows - 1))
const pageGlyphs = '01.:+/·'

/** Evict rectangular pages towards the centre of a freshly rendered desktop. */
export function drawMunmapFade(ctx: Context, rect: Rect, progress: number, seed: number, ink: Palette) {
  const p = progressAt(progress)
  const { x, y, w, h } = rect
  if (!p || w <= 0 || h <= 0) return
  const tick = Math.floor(p * FPS + 1e-8)
  ctx.save()
  try {
    ctx.translate(x, y)
    const clip = new Path2D()
    clip.rect(0, 0, w, h)
    ctx.clip(clip)
    ctx.fillStyle = '#000'
    if (p === 1) return ctx.fillRect(0, 0, w, h)
    const size = Math.min(10, Math.floor(w / pageCols / 6), Math.floor(h / pageRows / 5))
    ctx.font = size + 'px ' + mono
    ctx.textBaseline = 'middle'
    ctx.textAlign = 'center'
    ctx.lineWidth = 1 / Math.max(1, ctx.getTransform().a)
    ctx.strokeStyle = ink.cyan
    for (let row = 0; row < pageRows; row++) {
      const top = Math.round(row * h / pageRows)
      const ph = Math.round((row + 1) * h / pageRows) - top
      const v = 2 * row / (pageRows - 1) - 1
      for (let col = 0; col < pageCols; col++) {
        // Normalise both axes so a wide desktop closes from all four sides.
        const radius = Math.hypot(2 * col / (pageCols - 1) - 1, v)
        const order = (Math.SQRT2 - radius) / (Math.SQRT2 - innerRadius)
        // Keep eviction fixed per page. Only the transient dot matrix flickers.
        const pageSeed = seed ^ Math.imul(row * pageCols + col + 1, 0x9e3779b1)
        const start = clamp(0.75 * order + (prng(pageSeed)() - 0.5) * 0.12, 0, 0.75)
        const age = (p - start) / 0.25
        if (age < 0) continue
        const left = Math.round(col * w / pageCols)
        const pw = Math.round((col + 1) * w / pageCols) - left
        ctx.globalAlpha = 1
        ctx.fillStyle = '#000'
        ctx.fillRect(left, top, pw, ph)
        if (age >= 1 || size < 1) continue
        if (age < 0.38) {
          ctx.globalAlpha = 0.4 * (1 - age / 0.38) ** 2
          const inset = 1 + ctx.lineWidth / 2
          ctx.strokeRect(left + inset, top + inset, pw - 2 * inset, ph - 2 * inset)
        }
        const rand = prng(pageSeed ^ Math.imul(tick + 1, 0x85ebca6b))
        ctx.fillStyle = ink.mint
        for (let i = 0; i < 30; i++) {
          if (rand() >= 0.2 * (1 - age)) continue
          const glyph = pageGlyphs[Math.floor(rand() * pageGlyphs.length)]
          ctx.globalAlpha = (0.32 + 0.46 * rand()) * (1 - age) ** 2
          ctx.fillText(glyph, left + Math.round((i % 6 + 0.5) * pw / 6),
            top + Math.round((Math.floor(i / 6) + 0.5) * ph / 5))
        }
      }
    }
  } finally {
    ctx.restore()
  }
}
