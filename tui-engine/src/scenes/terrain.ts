import { mono, text, type Context } from '../engine/grid'
import { clamp, prng } from '../engine/math'
import type { Palette } from '../engine/theme'

// A fixed world-space lattice. Move the camera through it, not the height field.
const STEP = 0.48
const stars = prng(0x5175)
const sky = Array.from({ length: 125 }, () => [stars(), stars() * 0.42, stars()])
function elevation(x: number, z: number, energy: number) {
  const offset = x - 0.7 * Math.sin(z * 0.36)
  const shoulder = clamp((Math.abs(offset) - 1.7) / 4)
  const ridge = 2.5 + 1.15 * Math.sin(x * 0.87 + z * 0.58) + 0.72 * Math.cos(1.7 * x - 0.85 * z)
    + 0.3 * Math.sin(x * 3.1 + z) + 0.3 * Math.cos(2.8 * z + x)
  return shoulder * shoulder * (3 - 2 * shoulder) * (ridge + energy * 0.65) + 0.1 * Math.sin(z + x * 1.2)
}

export function drawTerrain(ctx: Context, ink: Palette, w: number, h: number, t: number, energy: number) {
  const cx = w / 2, horizon = h * 0.395, focal = h * 0.76
  const travel = t * 6.4, sun = h * (0.165 + energy * 0.012)
  const glow = ctx.createRadialGradient(cx, horizon, sun / 2, cx, horizon, h * 0.78)
  glow.addColorStop(0, '#683464')
  glow.addColorStop(0.48, '#211734')
  glow.addColorStop(1, ink.pane)
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, w, h)
  ctx.fillStyle = ink.frost
  const opacity = ctx.globalAlpha
  for (const [x, y, k] of sky) {
    ctx.globalAlpha = opacity * (0.56 + 0.36 * Math.sin(2 * t + k * 100))
    ctx.fillRect(x * w, y * h, 1 + k, 1 + k)
  }
  ctx.globalAlpha = opacity
  const disc = ctx.createLinearGradient(0, horizon - sun * 1.52, 0, horizon + sun * 0.44)
  disc.addColorStop(0, ink.cream)
  disc.addColorStop(0.45, '#ffab97')
  disc.addColorStop(1, ink.purple)
  ctx.fillStyle = disc
  for (let i = -12; i < 12; i++) {
    const r = Math.sqrt(1 - ((i + 0.5) / 12) ** 2) * sun
    ctx.fillRect(cx - r, horizon - sun * 0.54 + i * sun / 12, r * 2, sun / 12 * (0.78 - i * 0.025))
  }

  // Painter's order and an opaque skirt under each row hide the back faces.
  const first = Math.floor(travel / STEP) + 3
  const count = 49
  const extent = Math.ceil((w / 2 + 12) * (count + 4) / focal)
  const previous = new Float64Array(2 * extent + 1)
  ctx.lineJoin = 'round'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  for (let row = first + count; row >= first; row--) {
    const z = row * STEP, depth = z - travel
    const scale = focal / depth
    const dx = scale * STEP
    const n = Math.ceil(w / 2 / dx) + 1
    const near = clamp(1 - depth / 25)
    const surface = new Path2D(), wires = new Path2D()
    const labels: [number, number, string][] = []
    for (let i = -n; i <= n; i++) {
      const x = cx + i * dx, altitude = elevation(i * STEP, z, energy)
      const y = horizon + scale * (1.75 - altitude)
      if (i === -n) surface.moveTo(x, y)
      else surface.lineTo(x, y)
      if (row < first + count) {
        wires.moveTo(x, y)
        wires.lineTo(cx + i * STEP * focal / (depth + STEP), previous[extent + i])
      }
      previous[extent + i] = y
      if (dx > 10 && (i + row) % (dx > 25 ? 1 : 3) === 0) {
        labels.push([x, y, altitude > 2.7 ? '#' : altitude > 0.65 ? (i < 0 ? '\\' : '/') : i === 0 ? '^' : '+'])
      }
    }
    wires.addPath(surface)
    surface.lineTo(cx + n * dx, h + 2)
    surface.lineTo(cx - n * dx, h + 2)
    ctx.fillStyle = ink.pane
    ctx.fill(surface)
    ctx.lineWidth = 0.65 + 0.7 * near
    ctx.strokeStyle = depth > 13 ? ink.purple : ink.mint
    ctx.globalAlpha = opacity * (0.16 + near * 0.52)
    ctx.stroke(wires)
    ctx.globalAlpha = opacity
    ctx.fillStyle = depth > 13 ? ink.purple : ink.cyan
    ctx.font = '700 ' + Math.round(clamp(dx * 0.65, 9, 19)) + 'px ' + mono
    for (const [x, y, char] of labels) ctx.fillText(char, x, y)
  }
  ctx.fillStyle = ink.pane + 'da'
  ctx.fillRect(12, 9, 170, 29)
  ctx.fillRect(w - 130, 9, 118, 29)
  text(ctx, 'CAM 01   /   FWD', 20, 24, 16, ink.dim, true)
  text(ctx, 'Z +' + travel.toFixed(2).padStart(6, '0'), w - 20, 24, 16, ink.cyan, true, 'right')
}
