import { type Context } from './grid'
import type { Rect } from './wm'
import { WIDTH, HEIGHT, FPS, clamp, prng } from './math'

export const defaultFX = {
  scanlines: 0.09, glow: 0.24, vignette: 0.20, chromatic: 0.28, shake: 0,
  invertFlash: 0, tilt3D: 0,
}
export type Effects = typeof defaultFX
export type EffectPatch = Partial<Effects> & { aberration?: number }
export const effectRanges: Record<keyof Effects, [number, number]> = {
  scanlines: [0, 1], glow: [0, 1], vignette: [0, 1], chromatic: [0, 8],
  shake: [0, 40], invertFlash: [0, 1], tilt3D: [-45, 45],
}
export type Scale = 1 | 2
export type Overlay = { desktop: Rect; fxDelta?: EffectPatch; draw: (ctx: Context) => void }
type Scene = (ctx: Context, t: number, fftData?: Uint8Array) => Overlay | void

function resolveEffects(base: Effects, patch: EffectPatch, additive: boolean): Effects {
  const next = { ...base }
  for (const key of Object.keys(defaultFX) as (keyof Effects)[]) {
    const value = key === 'chromatic' ? patch.chromatic ?? patch.aberration : patch[key]
    if (value !== undefined && Number.isFinite(value)) {
      next[key] = clamp(additive ? base[key] + value : value, ...effectRanges[key])
    }
  }
  return next
}

function surface(canvas = document.createElement('canvas')) {
  // Keep the same raster path before and after repeated readbacks during offline capture.
  const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: true })
  if (!ctx) throw Error('Canvas 2D unavailable')
  return ctx
}

// Pin-hole camera at 3 half-widths. A yawed plane has constant depth down
// each destination column, so inverse-project its edges without triangle seams.
function project(out: Context, scratch: Context, degrees: number, desktop: Rect, scale: Scale) {
  const { x, y, w, h } = {
    x: desktop.x * scale, y: desktop.y * scale, w: desktop.w * scale, h: desktop.h * scale,
  }
  const theta = degrees * Math.PI / 180
  const c = Math.cos(theta), z = Math.sin(theta) / 3
  const fit = 1 - Math.abs(z)
  scratch.globalCompositeOperation = 'source-over'
  scratch.drawImage(out.canvas, x, y, w, h, 0, 0, w, h)
  out.save()
  out.translate(x, y)
  out.fillStyle = '#020407'
  out.fillRect(0, 0, w, h)
  const sourceX = (u: number) => (1 + u / (fit * c - z * u)) * w / 2
  for (let x = 0; x < w; x++) {
    const u = (2 * x + 1) / w - 1
    const left = sourceX(u - 1 / w), right = sourceX(u + 1 / w)
    if (right <= 0 || left >= w) continue
    const height = h * (fit - u * z / c)
    out.drawImage(scratch.canvas, left, 0, right - left, h, x, (h - height) / 2, 1, height)
  }
  out.restore()
}

export class Renderer {
  private output: Context
  private source = surface()
  private channel = surface()
  private bloom = surface()
  private blur = surface()
  private scanlines!: CanvasPattern
  private vignette!: CanvasGradient
  private scale: Scale = 1
  private fx = { ...defaultFX }

  constructor(readonly canvas: HTMLCanvasElement, private scene: Scene, scale: Scale = 1) {
    this.output = surface(canvas)
    this.setScale(scale)
  }

  setScale(scale: Scale) {
    if (scale !== 1 && scale !== 2) throw RangeError('Scale must be 1 or 2')
    this.scale = scale
    const w = WIDTH * scale, h = HEIGHT * scale
    for (const ctx of [this.output, this.source, this.channel]) {
      ctx.canvas.width = w
      ctx.canvas.height = h
    }
    this.blur.canvas.width = this.bloom.canvas.width = w / 4
    this.blur.canvas.height = this.bloom.canvas.height = h / 4
    const lines = document.createElement('canvas')
    lines.width = 1
    lines.height = scale * 3
    lines.getContext('2d')!.fillRect(0, 0, 1, scale)
    this.scanlines = this.output.createPattern(lines, 'repeat')!
    const v = this.output.createRadialGradient(w / 2, h / 2, h * 0.18, w / 2, h / 2, Math.hypot(w, h) / 2)
    v.addColorStop(0, 'transparent')
    v.addColorStop(0.65, 'rgba(0,0,0,.24)')
    v.addColorStop(1, 'black')
    this.vignette = v
  }

  setEffects(patch: EffectPatch) {
    this.fx = resolveEffects(this.fx, patch, false)
    return { ...this.fx }
  }

  render(t: number, fftData?: Uint8Array) {
    if (!Number.isFinite(t) || t < 0) throw RangeError('Expected non-negative seconds')
    const { output: out, source: src, scale, channel, bloom, blur } = this
    const { width: w, height: h } = this.canvas
    src.save()
    src.setTransform(scale, 0, 0, scale, 0, 0)
    src.clearRect(0, 0, WIDTH, HEIGHT)
    let overlay: Overlay | void
    try {
      overlay = this.scene(src, t, fftData)
    } finally {
      src.restore()
    }

    // Only setEffects writes the UI baseline. A cue lives for this sample alone.
    const fx = overlay?.fxDelta ? resolveEffects(this.fx, overlay.fxDelta, true) : this.fx
    const rand = prng(Math.floor(t * FPS + 1e-8) ^ 0x67ffb1)
    const dx = Math.round((rand() * 2 - 1) * fx.shake * scale)
    const dy = Math.round((rand() * 2 - 1) * fx.shake * scale)
    out.save()
    out.fillStyle = '#020908'
    out.fillRect(0, 0, w, h)
    if (fx.chromatic) {
      // Isolate complementary channels at full resolution, then displace them symmetrically.
      for (const side of [-1, 1]) {
        channel.globalCompositeOperation = 'source-over'
        channel.drawImage(src.canvas, 0, 0)
        channel.globalCompositeOperation = 'multiply'
        channel.fillStyle = side === -1 ? '#ff0000' : '#00ffff'
        channel.fillRect(0, 0, w, h)
        out.globalCompositeOperation = side === -1 ? 'source-over' : 'lighter'
        out.drawImage(channel.canvas, dx + side * fx.chromatic * scale / 2, dy)
      }
    } else out.drawImage(src.canvas, dx, dy)

    if (fx.glow) {
      bloom.drawImage(src.canvas, 0, 0, w / 4, h / 4)
      blur.fillStyle = '#000'
      blur.fillRect(0, 0, w / 4, h / 4)
      blur.filter = `blur(${1.25 * scale}px)`
      blur.drawImage(bloom.canvas, 0, 0)
      blur.filter = 'none'
      out.save()
      out.globalCompositeOperation = 'lighter'
      out.globalAlpha = fx.glow
      out.drawImage(blur.canvas, dx, dy, w, h)
      out.restore()
    }
    out.globalCompositeOperation = 'source-over'
    if (fx.tilt3D) {
      // Projection filtering can sample just outside the desktop copy. Without
      // the full-frame chromatic pass those pixels still belong to a prior frame.
      if (!fx.chromatic) channel.clearRect(0, 0, w, h)
      project(out, channel, fx.tilt3D, overlay?.desktop ?? { x: 0, y: 0, w: WIDTH, h: HEIGHT }, scale)
    }
    // Camera effects end here. Draw instrument text once at native pixel density.
    if (overlay) {
      out.save()
      out.scale(scale, scale)
      overlay.draw(out)
      out.restore()
    }
    out.globalAlpha = fx.scanlines
    out.fillStyle = this.scanlines
    out.fillRect(0, 0, w, h)
    out.globalAlpha = fx.vignette
    out.fillStyle = this.vignette
    out.fillRect(0, 0, w, h)
    out.globalAlpha = 1
    if (fx.invertFlash) {
      out.globalCompositeOperation = 'difference'
      out.globalAlpha = fx.invertFlash
      out.fillStyle = '#fff'
      out.fillRect(0, 0, w, h)
    }
    out.restore()
    return this.canvas
  }
}
