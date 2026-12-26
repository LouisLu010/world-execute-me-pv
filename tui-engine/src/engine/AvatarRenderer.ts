import { type Context, mono, text } from './grid'
import { clamp, FPS, prng } from './math'
import { type Rect } from './wm'
import { themes, type ThemeName } from './theme'
import { detailMap, loadSheet, type AvatarMap, type AvatarView, views } from './avatarSource'
import { binary, blueprint, braille, rgb, subsample } from './avatarRaster'

export { views, type AvatarView }
export const modes = ['blueprint', 'braille', 'glitchRed', 'particles'] as const
export type AvatarMode = typeof modes[number]
export const crops = ['full', 'eyes', 'sigil', 'wings'] as const
export type AvatarCrop = typeof crops[number]
export type AvatarOptions = {
  view: AvatarView
  mode: AvatarMode
  t: number
  audioEnergy: number
  theme?: ThemeName
  quality?: number
  crop?: AvatarCrop
  zoom?: number
  /** Camera travel in logical pixels. Positive values look right / down. */
  panX?: number
  panY?: number
  tiltDeg?: number
  overlayBlueprint?: number
  showAnnotations?: boolean
  tintColor?: string
  glitch?: number
  /** Replace the default 120 BPM envelope. Use 1 for a pre-timed glitch curve. */
  glitchPulse?: number
  scanProgress?: number
  scanDirection?: 'down' | 'right'
  assembleProgress?: number
}
export function avatarQuality(value = 1) {
  if (!Number.isFinite(value)) throw RangeError('Invalid avatar quality')
  return clamp(value, 0.2, 1)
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

// Detail shots are registered to the front drawing on the original 1536×1024 sheet.
// Keep extra vertical room in the macro for the camera to travel down the horn.
const regions = {
  eyes:  { x: 214, y: 110, w: 124, h: 44 },
  sigil: { x: 185, y: 0, w: 198, h: 152 },
  wings: { x: 5, y: 201, w: 548, h: 376 },
}
function fit(rect: Rect, map: AvatarMap, crop: AvatarCrop): Rect {
  const sx = rect.w / map.crop.w, sy = rect.h / map.crop.h
  const scale = crop === 'sigil' ? sx : crop === 'eyes' ? sx * 1.04
    : crop === 'wings' ? Math.min(sx, sy * 1.1) : Math.min(sx, sy) * 0.96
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
  all3: [horn, wing, [1205, 403, 'OPENAI_SIGIL', 1], [1433, 719, 'TAIL_MESH', 1]],
  front: [horn, wing, sigil, tail],
  portrait: [horn, sigil],
  side: [[733, 56, 'HORN_ARRAY', -1], [864, 317, 'WING_SPAN', 1],
    [842, 921, 'OPENAI_SIGIL', 1], [913, 695, 'TAIL_MESH', 1]],
  back: [[1204, 52, 'HORN_ARRAY', -1], [1423, 311, 'WING_SPAN', 1],
    [1203, 396, 'OPENAI_SIGIL', -1], [1433, 719, 'TAIL_MESH', 1]],
}

function annotate(ctx: Context, map: AvatarMap, sheet: AvatarMap, box: Rect, rect: Rect,
  progress: number, horizontal: boolean, ink: Inks) {
  const room = (rect.w - box.w) / 2
  if (room < 96) return
  const size = Math.min(19, room / 9.2, rect.h < 360 ? rect.h / 19 : rect.h / 23)
  for (const [ax, ay, title, side] of anchors[map.view]) {
    const u = (ax * sheet.crop.w / 1536 - map.crop.x) / map.crop.w
    const v = (ay * sheet.crop.h / 1024 - map.crop.y) / map.crop.h
    const start = horizontal ? u : v
    const k = smooth((progress - start) / Math.min(0.11, 1 - start))
    if (k === 0) continue
    const x = box.x + u * box.w, y = box.y + v * box.h
    const x1 = side === -1 ? box.x - 16 : box.x + box.w + 16
    const x2 = x1 + side * Math.min(room - 26, 8 * size)
    const offset = rect.h < 360 ? (v > 0.5 ? 1 : -1) * box.h * 0.08 : v > 0.5 ? 48 : -42
    const y1 = clamp(y + offset, rect.y + size * 2.4, rect.y + rect.h - 22)
    ctx.save()
    ctx.strokeStyle = ink.accent
    ctx.lineWidth = 1.25
    ctx.globalAlpha *= k
    ctx.beginPath()
    // Keep the leader clear of the knot itself on the waist / hem.
    const knot = title === 'OPENAI_SIGIL' && (map.view === 'side' || map.view === 'all3')
    const ring = knot ? 28 * box.h / sheet.crop.h : 5
    ctx.arc(x, y, ring, 0, Math.PI * 2)
    const angle = Math.atan2(y1 - y, x1 - x)
    const x0 = x + Math.cos(angle) * ring, y0 = y + Math.sin(angle) * ring
    ctx.moveTo(x0, y0)
    ctx.lineTo(x0 + (x1 - x0) * k, y0 + (y1 - y0) * k)
    if (k > 0.8) ctx.lineTo(x1 + (x2 - x1) * (k - 0.8) * 5, y1)
    if (knot) {
      ctx.save()
      ctx.strokeStyle = 'rgba(0, 5, 9, 0.85)'
      ctx.lineWidth = 4
      ctx.stroke()
      ctx.restore()
    }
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

function scan(ctx: Context, layer: HTMLCanvasElement, box: Rect, k: number, horizontal: boolean, ink: Inks, energy: number) {
  const { x, y, w, h } = box
  if (k <= 0) return
  ctx.save()
  ctx.beginPath()
  ctx.rect(x, y, horizontal ? w * k : w, horizontal ? h : h * k)
  ctx.clip()
  ctx.shadowBlur = (5 + 2 * energy) * Math.hypot(ctx.getTransform().a, ctx.getTransform().b)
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

function glitch(ctx: Context, layers: HTMLCanvasElement[], box: Rect, opts: AvatarOptions,
  energy: number, quality: number, sheetFraction: number) {
  const k = clamp(opts.glitch ?? 0.5)
  const { x, y, w, h } = box
  // A short 120 BPM envelope keeps the drawing intact between bursts. The
  // strength control gates which beats tear, while FFT drives displacement.
  const pulse = clamp(opts.glitchPulse ?? (0.5 + 0.5 * Math.cos(opts.t * 4 * Math.PI)) ** 5)
  const burst = smooth((k - 0.24) / 0.72) * pulse
  if (burst < 0.025) {
    ctx.drawImage(layers[0], x, y, w, h)
    return
  }
  const intensity = burst * (0.65 + 1.35 * energy ** 2)
  const random = prng(0xd12a60 ^ Math.floor(opts.t * FPS + 1e-8))
  ctx.save()
  ctx.translate(x + (random() - 0.5) * intensity * 20, y + (random() - 0.5) * intensity * 12)
  const source = layers[0]
  const scale = h / source.height
  // Composite continuous runs of unbroken rows, splitting only the torn slices.
  let start = 0
  function clean(end: number) {
    if (end > start) ctx.drawImage(source, 0, start, source.width, end - start,
      0, start * scale, w, (end - start) * scale)
  }
  for (let row = 0; row < source.height;) {
    const rows = Math.min(source.height - row, Math.ceil(quality * (3 + random() * 23)))
    const top = sheetFraction * row / source.height
    const bottom = sheetFraction * (row + rows) / source.height
    const face = opts.view !== 'back' && top < 0.18 && bottom > 0.085
    if (random() < (0.12 + 0.33 * burst) * (face ? 0.22 : 1)) {
      clean(row)
      const strength = face ? intensity * 0.12 : intensity
      const offset = (random() - 0.5) * strength * 0.32 * w
      const spread = (6 + 16 * random()) * strength
      const alpha = ctx.globalAlpha
      ctx.save()
      for (let c = 0; c < layers.length; c++) {
        if (c) {
          ctx.globalCompositeOperation = 'lighter'
          ctx.globalAlpha = alpha * clamp(strength)
        }
        const dx = c === 0 ? 0 : c === 1 ? -spread : spread
        ctx.drawImage(layers[c], 0, row, source.width, rows, offset + dx, row * scale, w, rows * scale + 0.35)
      }
      ctx.restore()
      if (!face && burst > 0.15 && random() < 0.75) {
        const width = w * (0.08 + random() * 0.26), left = random() * (w - width) + offset
        const size = 15 / Math.sqrt(quality)
        ctx.fillStyle = '#120006'
        ctx.fillRect(left, row * scale, width, size + 2)
        const bytes = Array.from({ length: Math.floor(width / (size * 0.6)) },
          () => Math.floor(random() * 16).toString(16)).join('')
        text(ctx, bytes.toUpperCase(), left, row * scale + size / 2, size, random() > 0.7 ? '#c5fcff' : '#ff364c', true)
      }
      start = row + rows
    }
    row += rows
  }
  clean(source.height)
  ctx.restore()
}

function particles(ctx: Context, map: AvatarMap, box: Rect, rect: Rect, opts: AvatarOptions, ink: Inks, quality: number) {
  const progress = clamp(opts.assembleProgress ?? 1)
  const energy = clamp(opts.audioEnergy)
  const alpha = ctx.globalAlpha
  const { t } = opts
  const columns = Math.round(110 * quality)
  ctx.font = 14 / Math.sqrt(quality) + 'px ' + mono
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  for (let i = 0; i < map.targets.length * quality; i++) {
    const p = map.targets[Math.floor(i / quality)]
    const k = smooth((progress - p.offset * 0.23) / 0.77)
    const depth = p.depth * (1 - k)
    const perspective = 1 / (1 - 0.42 * depth)
    const col = Math.floor(p.column * columns) / columns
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

// Project the same sheet landmark through every camera transform as the glyphs.
function landmark(box: Rect, map: AvatarMap, sheet: Rect, u: number, v: number) {
  return {
    x: box.x + (u * sheet.w / 1536 - map.crop.x) * box.w / map.crop.w,
    y: box.y + (v * sheet.h / 1024 - map.crop.y) * box.h / map.crop.h,
  }
}

function tracker(ctx: Context, x: number, y: number, r: number, color: string) {
  ctx.save()
  ctx.translate(x, y)
  ctx.strokeStyle = color
  ctx.lineWidth = 1
  ctx.beginPath()
  for (let i = 0; i < 4; i++) {
    ctx.moveTo(r - 4, 0)
    ctx.lineTo(r + 10, 0)
    ctx.moveTo(r * Math.cos(0.2), r * Math.sin(0.2))
    ctx.arc(0, 0, r, 0.2, 1.37)
    ctx.rotate(Math.PI / 2)
  }
  ctx.stroke()
  ctx.restore()
}

function irises(ctx: Context, box: Rect, map: AvatarMap, sheet: Rect, beat: number, ink: Inks) {
  const r = box.w * 0.055
  for (const [u, v] of [[256.5, 132.3], [297.8, 128.7]]) {
    const { x, y } = landmark(box, map, sheet, u, v)
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    const halo = ctx.createRadialGradient(x, y, 0, x, y, r * 1.36)
    halo.addColorStop(0, 'transparent')
    halo.addColorStop(0.45, '#9456ff')
    halo.addColorStop(1, 'transparent')
    ctx.fillStyle = halo
    ctx.globalAlpha *= 0.25 + 0.61 * beat
    ctx.fillRect(x - 1.4*r, y - 1.4*r, 2.8*r, 2.8*r)
    ctx.fillStyle = ink.light
    ctx.shadowColor = '#b997ff'
    ctx.shadowBlur = 5
    ctx.fillRect(x - r * 0.49, y - r * 0.34, r * 0.14, r * 0.12)
    ctx.restore()
    tracker(ctx, x, y, r * 1.14, ink.accent)
  }
}

// One spark per ~40 edge samples. The selection is stable across three frames,
// and is independent of the order in which frames or camera views are requested.
function shimmer(ctx: Context, map: AvatarMap, box: Rect, t: number, beat: number,
  progress: number, horizontal: boolean, ink: Inks) {
  if (beat < 0.035 || !progress) return
  const rand = prng(0x45c91 ^ Math.floor(t * FPS / 3 + 1e-8))
  const { w, h } = map.crop
  ctx.save()
  ctx.globalAlpha *= beat
  ctx.fillStyle = ink.light
  ctx.shadowColor = ink.accent
  ctx.shadowBlur = 3
  for (const p of map.targets) {
    if (rand() >= 0.025 || (horizontal ? p.x : p.y) >= progress) continue
    if (map.edge[Math.floor(p.y*h)*w + Math.floor(p.x*w)] < 80) continue
    if (map.view === 'portrait' && p.y > 0.85) continue
    const x = box.x + box.w * p.x, y = box.y + box.h * p.y
    ctx.fillRect(x, y, 2, 2)
    ctx.fillRect(x + p.tx * 3, y + p.ty * 3, 1, 1)
  }
  ctx.restore()
}

function wingDust(ctx: Context, map: AvatarMap, box: Rect, sheet: Rect, t: number, ink: Inks) {
  const rand = prng(0x71a6)
  const alpha = ctx.globalAlpha
  ctx.save()
  for (const side of [-1, 1]) {
    const { x, y } = landmark(box, map, sheet, side < 0 ? 28 : 522, 454)
    for (let i = 0; i < 13; i++) {
      const k = (rand() + t * (0.28 + 0.18 * rand())) % 1
      ctx.globalAlpha = alpha * Math.sin(k * Math.PI) * 0.75
      text(ctx, '01+.:/'[i % 6], x + side * (k * 88 + rand() * 36),
        y - box.h * (k * 0.39 + rand() * 0.18), 10 + rand() * 6, i % 3 ? ink.accent : ink.light)
    }
  }
  ctx.restore()
}

export class AvatarRenderer {
  private readonly details = new Map<AvatarCrop, AvatarMap>()
  private maps?: Record<AvatarView, AvatarMap>
  // Bound the raster cache even when a spring resizes the viewport every frame.
  private cache?: { key: string; layers: HTMLCanvasElement[] }

  constructor(private readonly theme: () => ThemeName = () => 'sandbox') {}

  async load(url: string) {
    this.maps = await loadSheet(url)
    this.details.clear()
    this.cache = undefined
  }

  get ready() { return !!this.maps }

  describe(view: AvatarView) {
    const map = this.maps?.[view]
    if (!map) throw Error('Avatar is not loaded')
    return { crop: { ...map.crop }, particles: map.targets.length, pixels: map.mask.length }
  }

  // A padded camera can fit the drawing inside rect while clipping to the full viewport.
  draw(ctx: Context, rect: Rect, options: AvatarOptions, viewport: Rect = rect) {
    if (!this.maps) throw Error('Await AvatarRenderer.load() before drawing')
    if (rect.w <= 0 || rect.h <= 0) return
    const { view, mode, t, tintColor, crop = 'full', zoom = 1, panX = 0, panY = 0, tiltDeg = 0 } = options
    if (!views.includes(view) || !modes.includes(mode) || !crops.includes(crop)) throw RangeError('Unknown avatar view, mode or crop')
    const overlay = mode === 'braille' ? clamp(options.overlayBlueprint ?? 0) : 0
    if (zoom <= 0 || ![zoom, panX, panY, tiltDeg, overlay].every(Number.isFinite)) throw RangeError('Invalid avatar camera')
    const sheet = this.maps.all3.crop
    let map = this.maps[view]
    if (crop !== 'full') {
      map = this.details.get(crop) ?? detailMap(this.maps.front, regions[crop], sheet)
      this.details.set(crop, map)
    }
    const energy = clamp(options.audioEnergy)
    const quality = avatarQuality(options.quality)
    const box = fit(rect, map, crop)
    const pulse = (0.5 + 0.5 * Math.cos(4 * Math.PI * t)) ** 5
    const beat = energy * (0.16 + 0.52 * energy ** 3 + 0.32 * pulse)
    const ink = inks(options.theme ?? this.theme(), tintColor)
    ctx.save()
    try {
      ctx.beginPath()
      ctx.rect(viewport.x, viewport.y, viewport.w, viewport.h)
      ctx.clip()
      // Measure once before zooming. Keep the dot lattice fixed to the drawing
      // so that a fractional push never requantizes every Braille character.
      const transform = ctx.getTransform()
      const scale = Math.hypot(transform.a, transform.b)
      if (zoom !== 1 || panX || panY || tiltDeg) {
        const cx = rect.x + rect.w / 2, cy = rect.y + rect.h / 2
        const angle = tiltDeg * Math.PI / 180
        ctx.translate(cx - panX, cy - panY)
        ctx.rotate(angle)
        ctx.scale(zoom, zoom * Math.cos(angle))
        ctx.translate(-cx, -cy)
      }
      if (quality < 1) {
        const rand = prng(0x60ac1d ^ Math.floor(t * FPS + 1e-8))
        const jitter = (1 - quality) * Math.min(3, rect.h / 180)
        ctx.translate((rand() * 2 - 1) * jitter, (rand() * 2 - 1) * jitter)
      }
      if (mode === 'particles') {
        particles(ctx, map, box, rect, options, ink, quality)
        return
      }
      const w = Math.round(box.w * scale), h = Math.round(box.h * scale)
      const key = [view, crop, !!overlay, mode, quality, ink.light, ink.shadow, ink.accent, mode === 'braille' ? w + '/' + h : ''].join('|')
      if (this.cache?.key !== key) {
        const layers = mode === 'blueprint' ? [blueprint(map, rgb(ink.light), rgb(ink.accent), crop === 'sigil')]
          : mode === 'braille' ? [braille(map, w, h, rgb(ink.light), rgb(ink.shadow), quality, crop !== 'full')]
          : [binary(map, rgb(tintColor ?? '#ff132e'), false), binary(map, [0, 195, 255], true), binary(map, [74, 0, 255], true)]
        if (overlay) layers.push(subsample(blueprint(map, rgb('#ecffff'), rgb('#7dffee')), quality))
        this.cache = { key, layers: mode === 'braille' ? layers : layers.map(layer => subsample(layer, quality)) }
      }
      const { layers } = this.cache
      if (mode === 'blueprint') {
        const k = clamp(options.scanProgress ?? 1), horizontal = options.scanDirection === 'right'
        if (crop === 'sigil' && k > 0 && k < 1) {
          ctx.save()
          ctx.globalAlpha *= 0.33 * smooth(k * 10) * smooth((1 - k) * 8)
          ctx.drawImage(layers[0], box.x, box.y, box.w, box.h)
          ctx.restore()
        }
        scan(ctx, layers[0], box, k, horizontal, ink, energy)
        shimmer(ctx, map, box, t, beat, k, horizontal, ink)
        if (crop === 'full' && options.showAnnotations !== false) {
          annotate(ctx, map, this.maps.all3, box, rect, k, horizontal, ink)
        }
        if (crop === 'sigil' && k > 0) {
          const { x, y } = landmark(box, map, sheet, sigil[0], sigil[1])
          const pos = horizontal ? (x - box.x) / box.w : (y - box.y) / box.h
          ctx.globalAlpha *= smooth((k - pos + 0.12) / 0.15)
          tracker(ctx, x, y, box.w * 0.102, ink.accent)
        }
      } else if (mode === 'braille') {
        const breath = 0.5 + 0.5 * Math.sin(t * 2.4)
        const lift = (breath - 0.5) * (1.4 + 4.6 * energy)
        ctx.save()
        ctx.imageSmoothingEnabled = quality < 1 || !!tiltDeg || zoom !== 1 || crop !== 'full'
        ctx.globalAlpha *= 0.83 + 0.12 * energy + 0.05 * breath
        ctx.shadowColor = `color-mix(in srgb, ${ink.accent} 55%, transparent)`
        ctx.shadowBlur = scale * (2.3 + energy * 3 + breath * 0.6)
        // Integer backing pixels keep the 2x4 glyphs sharp under both export scales.
        const layer = layers[0]
        const target = crop !== 'full' ? { ...box, y: box.y - lift } : {
          x: Math.round(box.x * scale) / scale, y: Math.round((box.y - lift) * scale) / scale,
          w: quality === 1 ? layer.width / scale : box.w, h: quality === 1 ? layer.height / scale : box.h,
        }
        ctx.drawImage(layer, target.x, target.y, target.w, target.h)
        ctx.restore()
        if (overlay) {
          ctx.save()
          ctx.globalAlpha *= overlay
          ctx.drawImage(layers[1], target.x, target.y, target.w, target.h)
          if (crop !== 'eyes') tracker(ctx, target.x + target.w / 2, target.y + target.h / 2, 21, '#bffffb')
          ctx.restore()
        }
        shimmer(ctx, map, target, t, beat, 1, false, ink)
        if (crop === 'eyes') irises(ctx, target, map, sheet, beat, ink)
        if (crop === 'wings') wingDust(ctx, map, target, sheet, t, ink)
      } else glitch(ctx, layers, box, options, energy, quality, map.crop.h / this.maps.all3.crop.h)
    } finally {
      ctx.restore()
    }
  }
}
