import type { AvatarPreview, AvatarRenderer } from '../engine/AvatarRenderer'
import { text, type Context } from '../engine/grid'
import { clamp } from '../engine/math'
import type { Palette } from '../engine/theme'
import type { Rect } from '../engine/wm'

// A dedicated enlargement of pane 02. These registration marks belong to
// the preview, so the renderer can also be used on a transparent scene layer.
export function previewAvatar(ctx: Context, renderer: AvatarRenderer, options: AvatarPreview,
  rect: Rect, ink: Palette, t: number, energy: number) {
  const { x, y, w, h } = rect
  ctx.save()
  ctx.strokeStyle = ink.line
  ctx.lineWidth = 1
  ctx.globalAlpha = 0.14
  ctx.beginPath()
  for (let i = -19; i <= 19; i++) {
    const u = Math.round(x + w / 2 + i * 48) + 0.5
    ctx.moveTo(u, y)
    ctx.lineTo(u, y + h)
  }
  for (let i = -8; i <= 8; i++) {
    const v = Math.round(y + h / 2 + i * 48) + 0.5
    ctx.moveTo(x, v)
    ctx.lineTo(x + w, v)
  }
  ctx.stroke()
  ctx.globalAlpha = 0.68
  ctx.strokeStyle = ink.mint
  ctx.lineWidth = 1.5
  ctx.beginPath()
  for (const side of [-1, 1]) {
    const u = x + w / 2 + side * (w / 2 - 20)
    for (let i = -16; i <= 16; i++) {
      const v = y + h / 2 + i * 22
      ctx.moveTo(u, v)
      ctx.lineTo(u - side * (i % 4 === 0 ? 14 : 6), v)
    }
    for (const dir of [-1, 1]) {
      const v = y + h / 2 + dir * (h / 2 - 22)
      ctx.moveTo(u - side * 28, v)
      ctx.lineTo(u, v)
      ctx.lineTo(u, v - dir * 28)
    }
  }
  ctx.stroke()
  ctx.restore()

  const k = t % 10
  const assemble = Math.min(clamp((k - 0.5) / 3.5), clamp((10 - k) / 2.5))
  const scan = options.scanProgress ?? clamp(t / 4)
  const progress = options.assembleProgress ?? assemble
  const glitch = options.glitch ?? 0.55
  renderer.draw(ctx, { x: x + 60, y: y + 4, w: w - 120, h: h - 8 }, {
    ...options, t, audioEnergy: energy, glitch, scanProgress: scan, assembleProgress: progress,
  })
  const readout = options.mode === 'blueprint' ? ['SCAN', scan] as const
    : options.mode === 'particles' ? ['ASSEMBLY', progress] as const
    : options.mode === 'glitchRed' ? ['GLITCH', glitch] as const : ['ENERGY', energy] as const
  text(ctx, 'VIEW / ' + options.view.toUpperCase(), x + 62, y + h - 36, 18, ink.dim)
  text(ctx, readout[0] + ' / ' + Math.round(readout[1] * 100) + '%', x + w - 62, y + h - 36,
    18, ink.dim, false, 'right')
}
