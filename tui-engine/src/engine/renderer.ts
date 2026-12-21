import { type Context } from './grid'
import { WIDTH, HEIGHT, FPS, clamp, prng } from './math'

export const defaultFX = {
  scanlines: 0.09, glow: 0.24, vignette: 0.20, aberration: 0.28, shake: 0,
}
export type Effects = typeof defaultFX
export type Scale = 1 | 2
type Scene = (ctx: Context, t: number, fftData?: Uint8Array) => void

function surface(canvas = document.createElement('canvas')) {
  // Keep the same raster path before and after repeated readbacks during offline capture.
  const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: true })
  if (!ctx) throw Error('Canvas 2D unavailable')
  return ctx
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

  setEffects(patch: Partial<Effects>) {
    for (const key of Object.keys(defaultFX) as (keyof Effects)[]) {
      const value = patch[key]
      if (value !== undefined && Number.isFinite(value)) {
        this.fx[key] = clamp(value, 0, key === 'shake' ? 40 : key === 'aberration' ? 8 : 1)
      }
    }
    return { ...this.fx }
  }

  render(t: number, fftData?: Uint8Array) {
    if (!Number.isFinite(t) || t < 0) throw RangeError('Expected non-negative seconds')
    const { output: out, source: src, fx, scale, channel, bloom, blur } = this
    const { width: w, height: h } = this.canvas
    src.save()
    src.setTransform(scale, 0, 0, scale, 0, 0)
    src.clearRect(0, 0, WIDTH, HEIGHT)
    this.scene(src, t, fftData)
    src.restore()

    const rand = prng(Math.floor(t * FPS + 1e-8) ^ 0x67ffb1)
    const dx = Math.round((rand() * 2 - 1) * fx.shake * scale)
    const dy = Math.round((rand() * 2 - 1) * fx.shake * scale)
    out.save()
    out.fillStyle = '#020908'
    out.fillRect(0, 0, w, h)
    if (fx.aberration) {
      // Isolate complementary channels at full resolution, then displace them symmetrically.
      for (const side of [-1, 1]) {
        channel.globalCompositeOperation = 'source-over'
        channel.drawImage(src.canvas, 0, 0)
        channel.globalCompositeOperation = 'multiply'
        channel.fillStyle = side === -1 ? '#ff0000' : '#00ffff'
        channel.fillRect(0, 0, w, h)
        out.globalCompositeOperation = side === -1 ? 'source-over' : 'lighter'
        out.drawImage(channel.canvas, dx + side * fx.aberration * scale / 2, dy)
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
    out.globalAlpha = fx.scanlines
    out.fillStyle = this.scanlines
    out.fillRect(0, 0, w, h)
    out.globalAlpha = fx.vignette
    out.fillStyle = this.vignette
    out.fillRect(0, 0, w, h)
    out.restore()
    return this.canvas
  }
}
