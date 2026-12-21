import { type Context, mono, text } from './grid'
import { clamp, FPS, prng } from './math'
import { type Rect } from './wm'
import { themes, type ThemeName } from './theme'
import { loadSheet, type AvatarMap, type AvatarView, views } from './avatarSource'
import { binary, blueprint, braille, rgb } from './avatarRaster'

export { views, type AvatarView }
export const modes = ['blueprint', 'braille', 'glitchRed', 'particles'] as const
export type AvatarMode = typeof modes[number]
export type AvatarOptions = {
  view: AvatarView
  mode: AvatarMode
  t: number
  audioEnergy: number
  tintColor?: string
  glitch?: number
  scanProgress?: number
  scanDirection?: 'down' | 'right'
  assembleProgress?: number
}
export type AvatarPreview = Omit<AvatarOptions, 't' | 'audioEnergy'>

type Inks = { light: string; accent: string; shadow: string }
function inks(name: ThemeName, tint?: string): Inks {
  const theme = themes[name]
  if (tint) return { light: tint, accent: tint, shadow: theme.line }
  switch (name) {
    case 'panic': return { light: '#ff5964', accent: '#ff1534', shadow: '#900921' }
    case 'lonely': return { light: '#d0e2f1', accent: theme.mint, shadow: '#516e8c' }
    case 'outro': return { light: '#ffe3ee', accent: theme.mint, shadow: '#d17fa6' }
    case 'holy': return { light: '#ffffff', accent: theme.purple, shadow: '#9977e2' }
    default: return { light: '#edfbff', accent: theme.mint, shadow: '#9686df' }
  }
}

function fit(rect: Rect, map: AvatarMap): Rect {
  const scale = Math.min(rect.w / map.crop.w, rect.h / map.crop.h) * 0.96
  const w = map.crop.w * scale, h = map.crop.h * scale
  return { x: rect.x + (rect.w - w) / 2, y: rect.y + (rect.h - h) / 2, w, h }
}

function smooth(k: number) {
  const a = clamp(k)
  return a * a * (3 - 2 * a)
}

// Anatomical anchors in normalized sheet coordinates, expressed in the original
// model sheet's 1536×1024 units. Remap through the measured crop, including portrait.
type Anchor = [number, number, string, -1 | 1]
const horn: Anchor = [220, 53, 'HORN_ARRAY', -1]
const wing: Anchor = [87, 313, 'WING_SPAN', -1]
const sigil: Anchor = [333, 105, 'OPENAI_SIGIL', 1]
const tail: Anchor = [477, 701, 'TAIL_MESH', 1]
const anchors: Record<AvatarView, Anchor[]> = {
  all3: [horn, wing, [1203, 396, 'OPENAI_SIGIL', 1], [1433, 719, 'TAIL_MESH', 1]],
  front: [horn, wing, sigil, tail],
  portrait: [horn, sigil],
  side: [[733, 56, 'HORN_ARRAY', -1], [864, 317, 'WING_SPAN', 1],
    [675, 402, 'OPENAI_SIGIL', -1], [913, 695, 'TAIL_MESH', 1]],
  back: [[1204, 52, 'HORN_ARRAY', -1], [1423, 311, 'WING_SPAN', 1],
    [1203, 396, 'OPENAI_SIGIL', -1], [1433, 719, 'TAIL_MESH', 1]],
}

function annotate(ctx: Context, map: AvatarMap, sheet: AvatarMap, box: Rect, rect: Rect,
  progress: number, horizontal: boolean, ink: Inks) {
  const room = (rect.w - box.w) / 2
  if (room < 96) return
  const size = Math.min(19, room / 9.2, rect.h / 23)
  for (const [ax, ay, title, side] of anchors[map.view]) {
    const u = (ax * sheet.crop.w / 1536 - map.crop.x) / map.crop.w
    const v = (ay * sheet.crop.h / 1024 - map.crop.y) / map.crop.h
    const start = horizontal ? u : v
    const k = smooth((progress - start) / Math.min(0.11, 1 - start))
    if (k === 0) continue
    const x = box.x + u * box.w, y = box.y + v * box.h
    const x1 = side === -1 ? box.x - 16 : box.x + box.w + 16
    const x2 = x1 + side * Math.min(room - 26, 8 * size)
    const y1 = clamp(y + (v > 0.5 ? 48 : -42), rect.y + size * 2.4, rect.y + rect.h - 22)
    ctx.save()
    ctx.strokeStyle = ink.accent
    ctx.lineWidth = 1.25
    ctx.globalAlpha *= k
    ctx.beginPath()
    ctx.arc(x, y, 5, 0, Math.PI * 2)
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x + (x1 - x) * k, y + (y1 - y) * k)
    if (k > 0.8) ctx.lineTo(x1 + (x2 - x1) * (k - 0.8) * 5, y1)
    ctx.stroke()
    if (k > 0.8) {
      ctx.globalAlpha *= (k - 0.8) * 5
      text(ctx, title, x2, y1 - size, size, ink.light, false, side === -1 ? 'left' : 'right')
      ctx.fillStyle = ink.accent
      ctx.fillRect(x2 - 2, y1 - 2, 4, 4)
    }
    ctx.restore()
  }
}

function scan(ctx: Context, layer: HTMLCanvasElement, box: Rect, k: number, horizontal: boolean, ink: Inks) {
  const { x, y, w, h } = box
  if (k <= 0) return
  ctx.save()
  ctx.beginPath()
  ctx.rect(x, y, horizontal ? w * k : w, horizontal ? h : h * k)
  ctx.clip()
  ctx.shadowBlur = 6 * ctx.getTransform().a
  ctx.shadowColor = `color-mix(in srgb, ${ink.accent} 35%, transparent)`
  ctx.drawImage(layer, x, y, w, h)
  ctx.restore()
  if (k >= 1) return
  const px = horizontal ? x + k * w : x
  const py = horizontal ? y : y + k * h
  const length = horizontal ? h : w
  ctx.save()
  ctx.translate(px, py)
  if (horizontal) { ctx.rotate(Math.PI / 2); ctx.scale(1, -1) }
  const grad = ctx.createLinearGradient(0, -55, 0, 5)
  grad.addColorStop(0, 'transparent')
  grad.addColorStop(0.95, ink.accent)
  grad.addColorStop(1, 'transparent')
  ctx.fillStyle = grad
  ctx.globalAlpha *= 0.24
  ctx.fillRect(0, -55, length, 60)
  ctx.restore()
  ctx.save()
  ctx.fillStyle = '#dbffff'
  ctx.shadowColor = ink.accent
  ctx.shadowBlur = 10
  ctx.fillRect(px - 1, py - 1, horizontal ? 2 : length, horizontal ? length : 2)
  ctx.restore()
}

function glitch(ctx: Context, layers: HTMLCanvasElement[], box: Rect, opts: AvatarOptions, energy: number) {
  const k = clamp(opts.glitch ?? 0.5)
  const { x, y, w, h } = box
  if (k === 0) {
    ctx.drawImage(layers[0], x, y, w, h)
    return
  }
  const intensity = k * (0.45 + 1.6 * energy ** 2)
  const random = prng(0xd12a60 ^ Math.floor(opts.t * FPS + 1e-8))
  ctx.save()
  ctx.translate(x + (random() - 0.5) * intensity * 28, y + (random() - 0.5) * intensity * 18)
  const scale = h / layers[0].height
  for (let row = 0; row < layers[0].height;) {
    const rows = Math.min(layers[0].height - row, 3 + Math.floor(random() * 27))
    const tear = random() < 0.28 * k
    const offset = (random() - 0.5) * intensity * (tear ? 0.35 * w : 3)
    const spread = (tear ? 6 + 16 * random() : 2) * intensity
    ctx.save()
    for (let c = 0; c < layers.length; c++) {
      if (c) {
        ctx.globalCompositeOperation = 'lighter'
        ctx.globalAlpha = clamp((tear ? 0.92 : 0.12) * intensity)
      }
      const dx = c === 0 ? 0 : c === 1 ? -spread : spread
      ctx.drawImage(layers[c], 0, row, layers[c].width, rows,
        offset + dx, row * scale, w, rows * scale + 0.35)
    }
    ctx.restore()
    if (tear && random() < 0.8) {
      const width = w * (0.08 + random() * 0.26), left = random() * (w - width) + offset
      ctx.fillStyle = '#120006'
      ctx.fillRect(left, row * scale, width, 17)
      const bytes = Array.from({ length: Math.floor(width / 9) }, () => Math.floor(random() * 16).toString(16)).join('')
      text(ctx, bytes.toUpperCase(), left, row * scale + 9, 15, random() > 0.7 ? '#c5fcff' : '#ff364c', true)
    }
    row += rows
  }
  ctx.restore()
}

function particles(ctx: Context, map: AvatarMap, box: Rect, rect: Rect, opts: AvatarOptions, ink: Inks) {
  const progress = clamp(opts.assembleProgress ?? 1)
  const energy = clamp(opts.audioEnergy)
  const alpha = ctx.globalAlpha
  const { t } = opts
  ctx.font = '14px ' + mono
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  for (const p of map.targets) {
    const k = smooth((progress - p.offset * 0.23) / 0.77)
    const depth = p.depth * (1 - k)
    const perspective = 1 / (1 - 0.42 * depth)
    const col = Math.floor(p.column * 110) / 110
    // Fade a wrapping glyph out at both ends of its column. Transfer it to a
    // continuous orbit before convergence so assembled points never teleport.
    const phase = (t * p.speed + p.offset) % 1
    const drift = smooth(k * 2)
    const rainY = (phase * 1.2 - 0.1) * (1 - drift) + (0.45 + 0.34 * Math.sin(p.phase + t * p.speed)) * drift
    const fade = Math.max(smooth((k - 0.5) * 5), smooth(Math.min(phase, 1 - phase) * 24))
    const fromX = rect.x + rect.w * col
    const fromY = rect.y + rect.h * rainY
    const arc = Math.sin(k * Math.PI)
    const x = (fromX - rect.x - rect.w / 2) * (1 - k) + (p.x - 0.5) * box.w * k
      + Math.sin(t * 1.7 + p.phase) * (5 + 95 * arc) * (1 - k)
    const y = (fromY - rect.y - rect.h / 2) * (1 - k) + (p.y - 0.5) * box.h * k
      - arc * rect.h * (0.32 + 0.13 * Math.sin(p.phase))
    const px = rect.x + rect.w / 2 + x * perspective
    const py = rect.y + rect.h / 2 + y * perspective
    ctx.fillStyle = p.weight > 0.7 ? ink.light : p.weight > 0.33 ? ink.accent : ink.shadow
    ctx.globalAlpha = alpha * fade * clamp((0.26 + k * 0.44 + p.weight * 0.4 + energy * 0.15)
      * (0.81 + 0.19 * Math.cos(t * 2 + p.phase)) * perspective)
    if (k < 0.65 && p.offset < 0.61) ctx.fillText(p.glyph, px, py)
    else {
      const size = (1.5 + 1.75 * p.weight + energy * 0.6) * perspective
      ctx.fillRect(px - size / 2, py - size / 2, size, size)
      if (k > 0.7 && p.weight > 0.7) {
        ctx.fillStyle = ink.accent
        ctx.globalAlpha *= 0.64 * smooth((k - 0.7) / 0.3)
        for (const offset of [-4, 4]) ctx.fillRect(px + offset * p.tx - 1, py + offset * p.ty - 1, 2, 2)
      }
    }
  }
}

export class AvatarRenderer {
  private maps?: Record<AvatarView, AvatarMap>
  // Bound the raster cache even when a spring resizes the viewport every frame.
  private cache?: { key: string; layers: HTMLCanvasElement[] }

  constructor(private readonly theme: () => ThemeName = () => 'sandbox') {}

  async load(url: string) {
    this.maps = await loadSheet(url)
    this.cache = undefined
  }

  get ready() { return !!this.maps }

  describe(view: AvatarView) {
    const map = this.maps?.[view]
    if (!map) throw Error('Avatar is not loaded')
    return { crop: { ...map.crop }, particles: map.targets.length, pixels: map.mask.length }
  }

  draw(ctx: Context, rect: Rect, options: AvatarOptions) {
    if (!this.maps) throw Error('Await AvatarRenderer.load() before drawing')
    if (rect.w <= 0 || rect.h <= 0) return
    const { view, mode, t, tintColor } = options
    const map = this.maps[view]
    if (!map || !modes.includes(mode)) throw RangeError('Unknown avatar view or mode')
    const energy = clamp(options.audioEnergy)
    const box = fit(rect, map)
    const ink = inks(this.theme(), tintColor)
    ctx.save()
    try {
      ctx.beginPath()
      ctx.rect(rect.x, rect.y, rect.w, rect.h)
      ctx.clip()
      if (mode === 'particles') {
        particles(ctx, map, box, rect, options, ink)
        return
      }
      const transform = ctx.getTransform()
      const scale = Math.hypot(transform.a, transform.b)
      const w = Math.round(box.w * scale), h = Math.round(box.h * scale)
      const key = [view, mode, ink.light, ink.shadow, ink.accent, mode === 'braille' ? w + '/' + h : ''].join('|')
      if (this.cache?.key !== key) {
        const layers = mode === 'blueprint' ? [blueprint(map, rgb(ink.light), rgb(ink.accent))]
          : mode === 'braille' ? [braille(map, w, h, rgb(ink.light), rgb(ink.shadow))]
          : [binary(map, rgb(tintColor ?? '#ff132e'), false), binary(map, [0, 195, 255], true), binary(map, [74, 0, 255], true)]
        this.cache = { key, layers }
      }
      const { layers } = this.cache
      if (mode === 'blueprint') {
        const k = clamp(options.scanProgress ?? 1), horizontal = options.scanDirection === 'right'
        scan(ctx, layers[0], box, k, horizontal, ink)
        annotate(ctx, map, this.maps.all3, box, rect, k, horizontal, ink)
      } else if (mode === 'braille') {
        const breath = 0.5 + 0.5 * Math.sin(t * 2.4)
        ctx.imageSmoothingEnabled = false
        ctx.globalAlpha *= 0.88 + 0.08 * energy + 0.04 * breath
        ctx.shadowColor = `color-mix(in srgb, ${ink.accent} 55%, transparent)`
        ctx.shadowBlur = scale * (2.5 + energy * 2 + breath * 0.4)
        // Integer backing pixels keep the 2x4 glyphs sharp under both export scales.
        const layer = layers[0]
        ctx.drawImage(layer, Math.round(box.x * scale) / scale, Math.round(box.y * scale) / scale,
          layer.width / scale, layer.height / scale)
      } else glitch(ctx, layers, box, options, energy)
    } finally {
      ctx.restore()
    }
  }
}
