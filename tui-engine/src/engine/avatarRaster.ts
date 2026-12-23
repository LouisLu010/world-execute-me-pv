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
export function blueprint(map: AvatarMap, light: RGB, accent: RGB, macro = false) {
  const { crop: { w, h }, mask, edge, gray } = map
  return raster(w, h, pixels => {
    for (let i = 0; i < mask.length; i++) {
      if (!mask[i]) continue
      const e = edge[i] / 255, shade = 1 - gray[i] / 255
      const hatch = (i % w + Math.floor(i / w)) % 6 === 0 ? 0.2 * shade : 0
      const intensity = Math.min(1, 0.025 + hatch + 0.1 * shade + 0.95 * e ** 0.83)
      const shine = Math.min(1, e * 0.85)
      for (let c = 0; c < 3; c++) pixels[4*i+c] = accent[c] + (light[c] - accent[c]) * shine
      // At macro scale Sobel resolves both sides of a stroke. Preserve its
      // dark core, especially where several thin strands form the knot.
      const coverage = macro ? 0.73 * clamp((gray[i] - 68) / 149) ** 1.5 : 1
      pixels[4*i+3] = 255 * intensity * coverage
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

export function braille(map: AvatarMap, width: number, height: number, light: RGB, shadow: RGB, quality: number, detail = false) {
  const { crop: { w, h }, mask, edge, gray } = map
  const pitch = height > 1000 ? 3 : 2
  // Select the dot pitch at native scale before reducing the number of cells.
  const cols = Math.max(1, Math.round(quality * width / (2 * pitch)))
  const rows = Math.max(1, Math.round(quality * height / (4 * pitch)))
  const stride = cols * pitch * 2
  const glyphs = new Uint16Array(cols * rows)
  const levels = new Float32Array(glyphs.length * 8)
  const bits = new Uint8Array(8)
  // Interpolate the source before thresholding magnified eye details. The final
  // dots still use the same discrete Unicode pattern and native backing pitch.
  function channel(data: Uint8Array, u: number, v: number, i: number) {
    if (!detail || cols * 2 <= w) return data[i]
    const x = clamp((u + 0.5) * w / (cols * 2) - 0.5, 0, w - 1)
    const y = clamp((v + 0.5) * h / (rows * 4) - 0.5, 0, h - 1)
    const x0 = Math.floor(x), y0 = Math.floor(y), dx = x - x0, dy = y - y0
    const a = y0 * w + x0, b = Math.ceil(y) * w + x0, step = Math.ceil(x) - x0
    return (data[a] * (1 - dx) + data[a+step] * dx) * (1 - dy)
      + (data[b] * (1 - dx) + data[b+step] * dx) * dy
  }
  for (let cell = 0; cell < glyphs.length; cell++) {
    const x = cell % cols * 2, y = Math.floor(cell / cols) * 4
    for (let n = 0; n < 8; n++) {
      const u = x + (n & 1), v = y + (n >> 1)
      const sx = Math.floor((u + 0.5) * w / (cols * 2))
      const sy = Math.floor((v + 0.5) * h / (rows * 4))
      const i = sx + sy * w
      const value = clamp((channel(gray, u, v, i) - 76) / 177)
      const e = channel(edge, u, v, i) / 255
      // Cut dots along dark ink. Keep the lit side of a crease bright.
      const tone = detail ? clamp(value ** 2.3 - 0.64 * e + 0.04) : clamp(value ** 1.65 - 0.32 * e + 0.04)
      bits[n] = Number(mask[i] && tone > (threshold[(v & 3) * 4 + (u & 3)] + 0.5) / 16)
      levels[cell * 8 + n] = clamp(0.06 + value ** 2 - 0.27 * e)
    }
    glyphs[cell] = brailleCode(bits)
  }
  const layer = raster(stride, rows * pitch * 4, pixels => {
    const dot = pitch === 3 ? [0.13,0.83,0.13,0.83,1,0.83,0.13,0.83,0.13] : [1,0.36,0.36,0.06]
    for (let cell = 0; cell < glyphs.length; cell++) {
      const code = glyphs[cell]
      if (code === 0x2800) continue
      for (let n = 0; n < 8; n++) {
        if (!(code & dots[n])) continue
        const value = levels[cell * 8 + n]
        const x = (cell % cols * 2 + (n & 1)) * pitch
        const y = (Math.floor(cell / cols) * 4 + (n >> 1)) * pitch
        // Fade glyph alpha, never the grid behind the layer. Glow inherits the mask.
        const f = map.view === 'portrait' ? clamp((rows * 4 - 1 - y / pitch) / (rows * 4 * 0.15)) : 1
        const opacity = f * f * (3 - 2 * f)
        for (let k = 0; k < dot.length; k++) {
          const p = 4 * ((y + Math.floor(k / pitch)) * stride + x + k % pitch)
          for (let c = 0; c < 3; c++) pixels[p+c] = shadow[c] + (light[c] - shadow[c]) * value
          pixels[p+3] = dot[k] * 255 * opacity
        }
      }
    }
  })
  if (quality < 1) {
    // Soften only the reduced character grid. Leave the HUD and desktop at native resolution.
    const ctx = layer.getContext('2d')!
    ctx.filter = `blur(${(1 - quality) ** 2 * pitch * 0.58}px)`
    ctx.globalCompositeOperation = 'copy'
    ctx.drawImage(layer, 0, 0)
  }
  return layer
}

export function binary(map: AvatarMap, color: RGB, channel: boolean) {
  const { crop: { w, h }, mask, edge, gray } = map
  return raster(w, h, pixels => {
    for (let i = 0; i < mask.length; i++) {
      if (!mask[i]) continue
      const line = edge[i] > 68
      if (channel && !line) continue
      // Distinguish the dark core of a stroke (especially the lashes and pupils)
      // from its bright Sobel rim. Keep large bright areas dark between scan lines.
      const light = clamp((gray[i] - 60) / 166)
      const scan = Math.floor(i / w) % 4 === 0
      const level = line ? 0.1 + 0.9 * light : 0.018 + (scan ? 0.28 : 0.11) * light ** 2
      for (let c = 0; c < 3; c++) pixels[4*i+c] = color[c] * level
      pixels[4*i+3] = 255
    }
  })
}

export function subsample(layer: HTMLCanvasElement, quality: number) {
  if (quality === 1) return layer
  const reduced = document.createElement('canvas')
  reduced.width = Math.max(1, Math.round(layer.width * quality))
  reduced.height = Math.max(1, Math.round(layer.height * quality))
  const ctx = reduced.getContext('2d', { willReadFrequently: true })!
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(layer, 0, 0, reduced.width, reduced.height)
  return reduced
}
