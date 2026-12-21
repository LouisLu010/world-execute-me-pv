import type { AvatarMap } from './avatarSource'
import { clamp } from './math'

export type RGB = readonly [number, number, number]

export function rgb(color: string): RGB {
  if (!CSS.supports('color', color)) throw RangeError('Invalid avatar tint')
  const ctx = document.createElement('canvas').getContext('2d')!
  ctx.fillStyle = color
  ctx.fillRect(0, 0, 1, 1)
  const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data
  return [r, g, b]
}

function raster(w: number, h: number, paint: (pixels: Uint8ClampedArray) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  const image = ctx.createImageData(w, h)
  paint(image.data)
  ctx.putImageData(image, 0, 0)
  return canvas
}

// Map the Sobel response to luminous ink. Preserve faint folds without brightening
// empty regions, and add a small amount of drafting hatching in the shadows.
export function blueprint(map: AvatarMap, light: RGB, accent: RGB) {
  const { crop: { w, h }, mask, edge, gray } = map
  return raster(w, h, pixels => {
    for (let i = 0; i < mask.length; i++) {
      if (!mask[i]) continue
      const e = edge[i] / 255, shade = 1 - gray[i] / 255
      const hatch = (i % w + Math.floor(i / w)) % 6 === 0 ? 0.2 * shade : 0
      const intensity = Math.min(1, 0.025 + hatch + 0.1 * shade + 0.95 * e ** 0.83)
      const shine = Math.min(1, e * 0.85)
      for (let c = 0; c < 3; c++) pixels[4*i+c] = accent[c] + (light[c] - accent[c]) * shine
      pixels[4*i+3] = 255 * intensity
    }
  })
}

// Unicode maps rows to dots 1/4, 2/5, 3/6, 7/8. Rasterize those actual code
// points with a fixed dot font, independent of installed Braille font metrics.
const dots = [1, 8, 2, 16, 4, 32, 64, 128]
export function brailleCode(bits: ArrayLike<number>) {
  let code = 0x2800
  for (let n = 0; n < 8; n++) if (bits[n]) code |= dots[n]
  return code
}
const threshold = [0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5]

export function braille(map: AvatarMap, width: number, height: number, light: RGB, shadow: RGB) {
  const { crop: { w, h }, mask, edge, gray } = map
  const pitch = height > 1000 ? 3 : 2
  const cols = Math.max(1, Math.round(width / (2 * pitch)))
  const rows = Math.max(1, Math.round(height / (4 * pitch)))
  const stride = cols * pitch * 2
  const glyphs = new Uint16Array(cols * rows)
  const levels = new Float32Array(glyphs.length * 8)
  const bits = new Uint8Array(8)
  for (let cell = 0; cell < glyphs.length; cell++) {
    const x = cell % cols * 2, y = Math.floor(cell / cols) * 4
    for (let n = 0; n < 8; n++) {
      const u = x + (n & 1), v = y + (n >> 1)
      const sx = Math.floor((u + 0.5) * w / (cols * 2))
      const sy = Math.floor((v + 0.5) * h / (rows * 4))
      const i = sx + sy * w
      const value = clamp((gray[i] - 76) / 177)
      const e = edge[i] / 255
      // Cut dots along dark ink. Keep the lit side of a crease bright.
      const tone = clamp(value ** 1.65 - 0.32 * e + 0.04)
      bits[n] = Number(mask[i] && tone > (threshold[(v & 3) * 4 + (u & 3)] + 0.5) / 16)
      levels[cell * 8 + n] = clamp(0.06 + value ** 2 - 0.27 * e)
    }
    glyphs[cell] = brailleCode(bits)
  }
  return raster(stride, rows * pitch * 4, pixels => {
    const dot = pitch === 3 ? [0.13,0.83,0.13,0.83,1,0.83,0.13,0.83,0.13] : [1,0.36,0.36,0.06]
    for (let cell = 0; cell < glyphs.length; cell++) {
      const code = glyphs[cell]
      if (code === 0x2800) continue
      for (let n = 0; n < 8; n++) {
        if (!(code & dots[n])) continue
        const value = levels[cell * 8 + n]
        const x = (cell % cols * 2 + (n & 1)) * pitch
        const y = (Math.floor(cell / cols) * 4 + (n >> 1)) * pitch
        for (let k = 0; k < dot.length; k++) {
          const p = 4 * ((y + Math.floor(k / pitch)) * stride + x + k % pitch)
          for (let c = 0; c < 3; c++) pixels[p+c] = shadow[c] + (light[c] - shadow[c]) * value
          pixels[p+3] = dot[k] * 255
        }
      }
    }
  })
}

export function binary(map: AvatarMap, color: RGB, channel: boolean) {
  const { crop: { w, h }, mask, edge, gray } = map
  return raster(w, h, pixels => {
    for (let i = 0; i < mask.length; i++) {
      if (!mask[i]) continue
      const line = edge[i] > 56
      if (channel && !line) continue
      const highlight = gray[i] > 238
      const scan = Math.floor(i / w) % 4 === 0
      const level = line ? 1 : highlight ? (scan ? 0.62 : 0.24) : 0.04
      for (let c = 0; c < 3; c++) pixels[4*i+c] = color[c] * level
      pixels[4*i+3] = 255
    }
  })
}
