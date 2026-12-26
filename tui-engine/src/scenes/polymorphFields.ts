import { mono, text, type Context } from '../engine/grid'
import { clamp, pad, prng } from '../engine/math'
import type { Palette } from '../engine/theme'

export type Field = {
  ctx: Context; ink: Palette; t: number; energy: number; bands: readonly number[]; w: number; h: number
}
export type Form = 'Eggplant' | 'Tomato' | 'TabbyCat'
const { sin, cos, sqrt, abs, max, min, floor, PI } = Math
const tau = 2 * PI
export const unit = (t: number, a: number, b: number) => clamp((t - a) / (b - a))
export function ease(t: number, a: number, b: number) {
  const u = unit(t, a, b)
  return u * u * (3 - 2 * u)
}

export function bar(ctx: Context, color: string, x: number, y: number, w: number, h: number) {
  ctx.fillStyle = color
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h))
}

type RGB = [number, number, number]
function mix(a: RGB, b: RGB, k: number) {
  return 'rgb(' + a.map((v, i) => Math.round(v + (b[i] - v) * k)).join(',') + ')'
}

function ramp(lo: RGB, mid: RGB, hi: RGB) {
  return Array.from({ length: 65 }, (_, i) => i <= 32 ? mix(lo, mid, i / 32) : mix(mid, hi, (i - 32) / 32))
}

const purple = ramp([79, 28, 158], [188, 87, 255], [255, 241, 255])
const tomato = ramp([155, 14, 34], [255, 55, 45], [255, 230, 157])
const leaf = ramp([12, 111, 54], [100, 232, 76], [241, 255, 163])
const fur = ramp([119, 49, 25], [255, 155, 57], [255, 236, 165])
const ivory = ramp([165, 117, 88], [255, 232, 195], [255, 255, 255])
const stripe = ramp([45, 21, 11], [104, 49, 24], [171, 91, 44])
const pink = ramp([154, 54, 56], [255, 130, 143], [255, 188, 180])
const chars = '.,:;~=+iusxcOX%#@'
// Object space is y-down, with the camera at positive z. The fields are
// conservative distance estimates for orthographic sphere tracing.
function aubergine(x: number, y: number, z: number) {
  const u = y - 0.055
  const ox = x - 0.24 * y * y + 0.12
  const r = max(0.19, 0.448 + u * 0.215)
  const body = (sqrt((ox * ox + z * z) / (r * r) + u * u / 0.68) - 1) * 0.29
  const stem = x - 0.04 + (y + 0.76) * 0.66
  return min(body, sqrt(stem * stem + z * z + (y + 0.856) ** 2 * 0.16) - 0.066)
}

function fruit(x: number, y: number, z: number) {
  const rr = x * x + z * z
  const v = y + 0.17 * Math.exp(-rr * 9)
  const ribs = 0.036 * cos(8 * Math.atan2(z, x)) * (0.68 - y)
  const body = (sqrt(rr * (1 + ribs) + 1.57 * v * v) - 0.865) * 0.69
  return min(body, sqrt((x + 0.24 * (y + 0.6)) ** 2 + z * z + (y + 0.706) ** 2 * 0.081) - 0.062)
}

function cat(x: number, y: number, z: number) {
  const a = abs(x)
  const head = (sqrt(x * x + 1.76 * (y - 0.11) ** 2 + z * z * 1.36) - 0.937) * 0.68
  const ear = max(-1.01 - y, y + 0.16,
    sqrt((a - 0.76 + 0.3 * (y + 1)) ** 2 + z * z * 2.8) - 0.045 - (y + 1) * 0.51) * 0.51
  const cheek = sqrt((a - 0.155) ** 2 + (y - 0.35) ** 2 + (z - 0.658) ** 2) - 0.205
  return min(head, ear, cheek)
}

export const blinkAt = (t: number) => 1 - ease(t, 82.84, 82.98) + ease(t, 83.08, 83.23)

function tabby(x: number, y: number, z: number, blink: number) {
  const a = abs(x)
  if (y < -0.4 && a > 0.32 && z < 0.32) {
    return abs(a - 0.76 + (y + 1) * 0.3) < (y + 0.9) * 0.32 && z > 0 ? pink : fur
  }
  if (z > 0.1) {
    const ex = (a - 0.361) / 0.175
    const ey = (y - 0.044 + 0.05 * ex) / 0.143
    if (abs(ex) < 1.16 && abs(ey) < 0.2 + blink * (1.14 - ex * ex * 0.78)) {
      if (ex * ex + (ey / max(0.01, blink)) ** 2 > 1 || blink < 0.1) return null
      if ((ex + 0.27) ** 2 + (ey + 0.37) ** 2 < 0.077) return ivory
      return abs(ex) < 0.26 * sqrt(1 - ey * ey) ? null : leaf
    }
    if (y > 0.235 && y < 0.36 && a < (0.36 - y) * 0.94) return pink
    if (y > 0.34 && y < 0.51 && a < 0.23 && abs(y - 0.37 - 0.088 * sin(a * 14)) < 0.026) return null
    if ((a - 0.148) ** 2 + (y - 0.36) ** 2 < 0.048 || y > 0.525) return ivory
    if (y < -0.085 - a * 0.21 && a < 0.52 && cos(33 * a + 4 * y + 0.9 * sin(12 * a)) > 0.3 - y * 0.3) return stripe
    if (a > 0.515 && cos(37 * y + 11 * a) > 0.19 + 2.5 * (0.8 - a)) return stripe
  }
  return fur
}

export function objectField(p: Field, form: Form) {
  const { ctx, ink, w, h, t, energy } = p
  const kitty = form === 'TabbyCat', egg = form === 'Eggplant'
  const distance = kitty ? cat : egg ? aubergine : fruit
  const yaw = kitty ? 0.52 * sin((t - 83) * 1.85) : (t - (egg ? 74.2 : 78.3)) * 1.81
  const roll = egg ? 0.47 + 0.17 * sin(2.6 * t) : 0.1 * sin(3 * t)
  const tilt = kitty ? 0.055 * sin(t * 4) : 0.31 + 0.16 * cos(t * 2.5)
  const cy = cos(yaw), sy = sin(yaw), cr = cos(roll), sr = sin(roll), ct = cos(tilt), st = sin(tilt)
  const blink = blinkAt(t)
  const size = min(w * 0.385, h * 0.418) * (1 + 0.035 * sin(2.4 * t))
  const mx = w / 2, my = h * (kitty ? 0.47 : 0.495) + 7 * sin(3 * t)
  const dx = 8, dy = 12
  ctx.save()
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = '700 14px ' + mono
  for (let j = -24; j <= 24; j++) {
    for (let i = -39; i <= 39; i++) {
      if (i % 4 || j % 2) continue
      ctx.fillStyle = ink.dot
      ctx.fillText('+', mx + i * dx, h / 2 + j * dy)
    }
  }
  // A pool of shaded dots under the rotating solid.
  for (let j = -2; j <= 2; j++) for (let i = -29; i <= 29; i++) {
    const r = (i / 30) ** 2 + (j / 2.6) ** 2
    if (r < 1) {
      ctx.fillStyle = (kitty ? fur : egg ? purple : tomato)[14]
      ctx.globalAlpha = (1 - r) * 0.65
      ctx.fillText(r < 0.48 ? '=' : '.', mx + i * dx, h * 0.915 + j * 7)
    }
  }
  ctx.globalAlpha = 1
  // Transform each viewing ray into the model. Stop at the first surface,
  // then transform its finite-difference normal back for diffuse and specular light.
  for (let j = -Math.ceil(h / 2 / dy); j <= h / 2 / dy; j++) {
    for (let i = -Math.ceil(size * 1.24 / dx); i <= size * 1.24 / dx; i++) {
      const u = (i * dx * cr + j * dy * sr) / size
      const v = (j * dy * cr - i * dx * sr) / size
      let z = 1.32, X = 0, Y = 0, Z = 0, d = 1
      for (let step = 0; step < 42 && z > -1.24; step++) {
        const depth = v * st + z * ct
        X = u * cy - depth * sy
        Y = v * ct - z * st
        Z = depth * cy + u * sy
        d = distance(X, Y, Z)
        if (d < 0.003) break
        z -= d
      }
      if (d >= 0.003) continue
      const e = 0.004
      const a = distance(X + e, Y, Z) - distance(X - e, Y, Z)
      const b = distance(X, Y + e, Z) - distance(X, Y - e, Z)
      const c = distance(X, Y, Z + e) - distance(X, Y, Z - e)
      const len = Math.hypot(a, b, c) || 1
      const nx = (a * cy + c * sy) / len
      const ny = (b * ct + (c * cy - a * sy) * st) / len
      const nz = ((c * cy - a * sy) * ct - b * st) / len
      const spec = max(0, -nx * 0.37 - ny * 0.45 + nz * 0.81) ** 39
      const light = clamp(0.17 + 0.52 * max(0, -nx * 0.5 - ny * 0.64 + nz * 0.58)
        + 0.43 * (1 - clamp(nz)) ** 3 + 0.57 * spec + 0.06 * energy)
      const leaves = egg ? Y < -0.57 + 0.104 * cos(6 * Math.atan2(Z, X))
        : Y < -0.586 && X * X + Z * Z < (0.334 + 0.21 * cos(6 * Math.atan2(Z, X))) ** 2
      const material = kitty ? tabby(X, Y, Z, blink) : leaves ? leaf : egg ? purple : tomato
      ctx.fillStyle = material ? material[Math.round(64 * light)] : '#09060d'
      ctx.fillText(!material ? '█' : spec > 0.65 ? '@' : chars[floor(clamp(light + 0.17, 0, 0.999) * chars.length)],
        mx + i * dx, my + j * dy)
    }
  }
  if (kitty) {
    for (const side of [-1, 1]) for (let row = -1; row <= 1; row++) for (let k = 0; k < 19; k++) {
      ctx.fillStyle = ink.cream
      ctx.fillText(k % 3 ? '-' : '·', mx + size * (side * (0.31 + k * 0.05) + sy * 0.55),
        my + size * (0.35 + row * (0.047 + k * 0.009) + side * roll * 0.6) + 2 * sin(k * 0.2 + t * 5))
    }
    for (let i = -34; i <= 34; i++) {
      const wave = sin(i * 0.64 - t * 15) * (4 + 15 * energy) * cos(i * 0.175 + t * 3)
      ctx.fillStyle = ink.cream
      ctx.fillText('purr~~~'[(i + 70 + floor(t * 9)) % 7], mx + i * 10, h - 28 + wave)
    }
  }
  ctx.restore()
  text(ctx, 'ROT.Y ' + (yaw * 180 / PI).toFixed(1) + '°', 20, 24, 16, ink.dim)
  text(ctx, 'NORMAL / XYZ', w - 20, 24, 16, ink.cyan, false, 'right')
  for (const side of [-1, 1]) for (let i = -10; i <= 10; i++) {
    bar(ctx, i % 5 ? ink.divider : ink.line, side < 0 ? 16 : w - 16, h / 2 + i * 20, -side * (i % 5 ? 6 : 16), 1)
  }
}

const hours = [360, 750, 1125, 1634]
export function skyClock(t: number) {
  const phase = 3 * unit(t, 92.1, 95.8)
  const k = min(2, floor(phase))
  const minutes = Math.round(hours[k] + (hours[k + 1] - hours[k]) * (phase - k))
  return { phase, minutes, clock: pad(floor(minutes / 60) % 24) + ':' + pad(minutes % 60) }
}

const zenith: RGB[] = [[66, 53, 130], [13, 99, 191], [82, 34, 128], [8, 6, 31]]
const low: RGB[] = [[255, 122, 63], [104, 207, 249], [253, 74, 105], [44, 37, 98]]
const sunColors = ['#fff6c7', '#fffce3', '#ffd7a6']
const stars = (() => {
  const rand = prng(0xc10c)
  return Array.from({ length: 12500 }, () => rand())
})()

export function sky(p: Field) {
  const { ctx, t, w, h, ink } = p
  const { phase, clock } = skyClock(t)
  const k = min(2, floor(phase)), f = phase - k
  const night = ease(phase, 2.08, 2.78)
  const top = mix(zenith[k], zenith[k + 1], f)
  const horizon = mix(low[k], low[k + 1], f)
  const yh = h * 0.748
  const gradient = ctx.createLinearGradient(0, 0, 0, h)
  gradient.addColorStop(0, top)
  gradient.addColorStop(0.74, horizon)
  gradient.addColorStop(0.78, top)
  gradient.addColorStop(1, '#060d22')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, w, h)
  const sx = w * (0.16 + 0.325 * phase)
  const sy = yh - h * (0.113 + 0.474 * sin(PI * phase / 2))
  const moonX = w * (0.37 + 0.17 * night), moonY = yh - h * 0.48 * night
  ctx.font = '700 14px ' + mono
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  for (let x = 3, i = 0; x < w; x += 8, i++) {
    const ridge = yh - 68 + 44 * sin(x / 115) + 35 * sin(x / 68) + 15 * sin(x / 21) + 6 * sin(x / 6)
    const city = yh - 8 - floor(stars[floor(i / 3)] ** 2 * 108)
    for (let y = 4, j = 0; y < h; y += 12, j++) {
      const n = stars[i * 85 + j]
      const wave = 0.5 + 0.5 * sin(x / 37 + y / 12 + t * 5 + 2 * cos(x / 41 - y / 19))
      const light = night > 0.5 ? moonX : sx
      const d = Math.hypot(x - sx, y - sy)
      const md = Math.hypot(x - moonX, y - moonY)
      let alpha = 1, color = '#ffffff', glyph = ''
      if (y > yh) {
        const gleam = Math.exp(-(((x - light) / (48 + 0.39 * (y - yh))) ** 2))
        color = night > 0.5 ? '#a1d8ff' : '#ffefbd'
        alpha = (0.26 + gleam * 0.74) * (n * 0.55 + wave * 0.45)
        glyph = gleam > 0.5 && wave > 0.36 ? '=' : n > 0.6 ? '~' : '-'
      } else if (y > city) {
        const lit = i % 3 !== 2 && n < 0.08 + 0.55 * night
        color = lit ? '#ffe498' : '#091126'
        glyph = lit ? '▪' : '█'
      } else if (y > ridge) {
        color = '#1b173a'
        glyph = y - ridge < 15 ? '^' : n > 0.47 ? '▓' : '▒'
      } else if (d < 66) {
        color = sunColors[k]
        glyph = d < 58 ? '@' : '*'
      } else if (night && md < 50 && Math.hypot(x - moonX - 19, y - moonY + 13) > 44) {
        glyph = '#'
        alpha = night
      } else {
        const nebula = Math.exp(-(((x + y * 0.8 - w * 0.74 + 25 * sin(y / 68)) / 104) ** 2))
        const cloud = sin(x * 0.015 + 4 * t + y * 0.015) + cos(y * 0.046 + sin(x * 0.013 + t * 3))
          + 0.48 * sin(x * 0.035 + y * 0.068 + t * 6)
        if (n < 0.047 + 0.42 * nebula && night > 0.08) {
          glyph = n < 0.012 ? '*' : n < 0.035 ? '+' : '.'
          alpha = night * (0.66 + 0.34 * sin(n * 826 + t * 7))
          color = n > 0.2 ? '#be9bff' : '#ddfdff'
        } else if (cloud > 1.05 && y > 50) {
          glyph = cloud > 1.75 ? '#' : cloud > 1.41 ? '=' : '~'
          alpha = (1 - night) * clamp((cloud - 1) * 0.66)
          color = '#fff2df'
        } else {
          glyph = n < 0.62 ? '.' : ':'
          alpha = 0.16 + 0.57 * Math.exp(-d / 131) + night * 0.46 * nebula
        }
      }
      ctx.globalAlpha = alpha
      ctx.fillStyle = color
      ctx.fillText(glyph, x, y)
    }
  }
  ctx.globalAlpha = 1
  bar(ctx, '#060e1c', 22, 21, 199, 67)
  ctx.strokeStyle = ink.cyan
  ctx.lineWidth = 1
  ctx.strokeRect(22.5, 21.5, 198, 66)
  text(ctx, clock, 121, 55, 46, ink.frost, true, 'center')
}

// A folded polar field sampled directly at character centres. Quantize the
// colour lookup, not the time or the phase of the incoming audio.
const spectrum: RGB[] = [[74, 80, 255], [48, 255, 237], [155, 92, 255], [255, 77, 184], [74, 80, 255]]
const plasmaColors = Array.from({ length: 128 }, (_, i) => {
  const k = floor(i / 32)
  const tint = spectrum[k].map((v, j) => v + (spectrum[k + 1][j] - v) * (i % 32) / 32) as RGB
  return ramp([7, 7, 32], tint, [255, 250, 255])
})
const tokens = ['you', '▁the', 'ing', '0x', 'me', '<s>', '17', 'τ', 'we', '⊕', 'in', 'tr', 'an', 'ce', '()']
export function plasma(p: Field, held = false) {
  const { ctx, w, h, energy, bands } = p
  // At the handoff the field stops, but FFT still moves the glyphs. Nearby
  // fractional sizes (32.0145 and 32 px) can share a Chromium font cache
  // entry with later telemetry. Use exact subpixels only for the held shot.
  const fontSize = (px: number) => held ? Math.round(px * 16) / 16 : px
  const t = p.t - 99.5
  const base = 0.65 + 0.38 * energy
  const cx = w / 2, cy = h / 2
  ctx.save()
  ctx.font = '700 15px ' + mono
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  for (let y = 5; y < h; y += 14) for (let x = 4; x < w; x += 9) {
    const u = (x - cx) / h, v = (y - cy) / h
    const r = sqrt(u * u + v * v)
    const angle = Math.atan2(v, u) + t * 0.48
    const fold = cos(8 * angle + 2.1 * sin(r * 8 - t * 3))
    const band = bands[floor(clamp(r, 0, 0.999) * 64)]
    const q = sin(30 * r - t * 6.6 + fold * 2.8) + cos(12 * fold * r - t * 2.9)
      + sin(20 * r * base + 3 * cos(4 * angle) - t * 3.7 + 1.6 * band)
    const value = clamp((0.48 + 0.158 * q) ** 1.25 * base * 1.14 + 0.024)
    const hue = (3 + 0.138 * t + r * 0.89 + 0.13 * q + 0.16 * energy + 0.08 * band) % 1
    ctx.fillStyle = plasmaColors[floor(hue * 128)][floor(value * 58)]
    ctx.fillText(chars[floor(value * (chars.length - 1))], x, y)
  }
  // Clear a dark core for legible, outward travelling tokens.
  ctx.translate(cx, cy)
  const fade = ctx.createRadialGradient(0, 0, 0, 0, 0, h * 0.57)
  fade.addColorStop(0, '#070516')
  fade.addColorStop(0.55, 'rgba(8, 4, 27, 0.62)')
  fade.addColorStop(1, 'rgba(8, 4, 27, 0)')
  ctx.fillStyle = fade
  ctx.fillRect(-cx, -cy, w, h)
  for (let arm = 0; arm < 3; arm++) for (let i = 0; i < 39; i++) {
    const f = ((i + 8 * t) % 39) / 39
    const r = h * (0.063 + f ** 1.36 * (0.65 + 0.065 * energy))
    const a = arm * tau / 3 + 8.2 * f - 3.6 * t + 0.045 * sin(f * 17 - t * 4)
    const label = tokens[(i + arm * 11) % tokens.length]
    ctx.save()
    ctx.translate(r * cos(a), r * sin(a))
    ctx.rotate(a + PI / 2 + (sin(a) > 0 ? PI : 0))
    ctx.globalAlpha = ease(f, 0, 0.1) * (1 - ease(f, 0.68, 1))
    const color = ['#93ffff', '#ff94dc', '#ccb1ff'][arm]
    const sz = fontSize(11 + 29 * f + 7 * bands[i])
    ctx.font = '700 ' + sz + 'px ' + mono
    ctx.lineWidth = 5
    ctx.strokeStyle = '#090723'
    ctx.strokeText(label, 0, 0)
    ctx.fillStyle = i % 4 ? color : '#ffffff'
    ctx.fillText(label, 0, 0)
    ctx.restore()
  }
  text(ctx, '2.60', 0, 1, fontSize(29 + energy * 6), '#ffffff', true, 'center')
  ctx.restore()
}
