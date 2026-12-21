import { type Context, ink, text } from '../engine/grid'
import { clamp } from '../engine/math'

// Orthographic rays, torus major radius 1. The signed distance travels along
// the camera axis until the first surface hit. The gradient gives its normal.
function light(x: number, y: number, sin: number, cos: number, tube: number, spin: number) {
  let z = 1.42
  for (let i = 0; i < 44 && z > -1.42; i++) {
    const v = y * cos - z * sin, u = y * sin + z * cos
    const rho = Math.sqrt(x * x + v * v)
    const d = Math.sqrt((rho - 1) ** 2 + u * u) - tube
    if (d < 0.0015) {
      const k = (rho - 1) / (rho * tube)
      const nx = x * k, ny = v * k * cos + u / tube * sin, nz = u / tube * cos - v * k * sin
      const diffuse = Math.max(0, -0.43 * nx - 0.8 * ny + 0.42 * nz)
      const specular = Math.max(0, -0.32 * nx - 0.56 * ny + 0.765 * nz) ** 16
      const rim = (1 - clamp(nz)) ** 3
      const grain = Math.sin(12 * Math.atan2(v, x) + spin) * 0.04
      return clamp(0.17 + diffuse * 0.75 + specular * 0.44 + rim * 0.22 + grain + 0.045 * z)
    }
    z -= d
  }
  return -1
}

function axes(ctx: Context, x: number, y: number, angle: number) {
  for (const [label, a, length] of [
    ['X', angle, 39], ['Y', -Math.PI / 2, 40], ['Z', angle + 2.51, 29],
  ] as const) {
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(a)
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.lineTo(length, 0)
    ctx.moveTo(length - 6, -4)
    ctx.lineTo(length, 0)
    ctx.lineTo(length - 6, 4)
    ctx.lineWidth = 1.7
    ctx.strokeStyle = ink.mint
    ctx.stroke()
    ctx.restore()
    text(ctx, label, x + (length + 14) * Math.cos(a), y + (length + 14) * Math.sin(a), 19, ink.mint, false, 'center')
  }
}

const ramp = '.,:;!i~+*=x%#$@'
const shades = Array.from({ length: 32 }, (_, i) => {
  const a = i / 31
  return `rgb(${Math.round(a ** 3 * 174)}, ${Math.round(133 + 122 * Math.min(1, a * 1.8))}, ${Math.round(66 + 182 * a)})`
})

export function torus(ctx: Context, w: number, h: number, t: number, bass: number) {
  if (w < 150 || h < 115) return
  ctx.fillStyle = '#345751'
  for (let y = 14; y < h; y += 16)
    for (let x = 14; x < w; x += 16) ctx.fillRect(x, y, 1.5, 1.5)

  const tilt = 0.97 + 0.33 * Math.sin((t - 6) * 1.08)
  const roll = 0.39 + (t - 6) * 0.66
  const sin = Math.sin(tilt), cos = Math.cos(tilt)
  const s = Math.sin(roll), c = Math.cos(roll)
  const tube = 0.36 + bass * 0.035
  const radius = Math.min(w * 0.45 / (Math.hypot(c, s * cos) + tube),
    h * 0.465 / (Math.hypot(s, c * cos) + tube))
  const dx = 10, dy = 13
  const cols = Math.floor(w / (2 * dx)), rows = Math.floor(h / (2 * dy))
  for (let j = -rows; j <= rows; j++) {
    for (let i = -cols; i <= cols; i++) {
      const x = i * dx / radius, y = j * dy / radius
      if (x * x + y * y > (1 + tube) ** 2) continue
      const a = light(x * c - y * s, x * s + y * c, sin, cos, tube, t * 3)
      if (a < 0) continue
      text(ctx, ramp[Math.round(a * (ramp.length - 1))], w / 2 + i * dx, h / 2 + j * dy,
        16, shades[Math.round(a * 31)], a > 0.45, 'center')
    }
  }
  axes(ctx, 66, h - 42, 0.18 + Math.sin(t) * 0.14)
  if (w > 520) text(ctx, `rot: x=${tilt.toFixed(2)}  y=${(t * 0.2).toFixed(2)}  z=${roll.toFixed(2)}`,
    w - 22, h - 27, 18, ink.dim, false, 'right')
}
