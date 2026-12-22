import { type Context, text } from '../engine/grid'
import type { Palette } from '../engine/theme'

function path(ctx: Context, ink: Palette, data: string, x: number, y: number, line = 2.4) {
  ctx.save()
  ctx.translate(x, y)
  ctx.lineWidth = line
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  ctx.strokeStyle = ink.mint
  ctx.stroke(new Path2D(data))
  ctx.restore()
}

export function frame(ctx: Context, ink: Palette, [label, badge, glyph]: [string, string, string],
  w: number, h: number, focus: boolean) {
  ctx.fillStyle = ink.pane
  ctx.fillRect(0, 0, w, h)
  ctx.fillStyle = ink.title
  ctx.fillRect(0, 0, w, 48)
  ctx.fillStyle = ink.divider
  ctx.fillRect(0, 47, w, 1.5)
  ctx.strokeStyle = focus ? ink.mint : ink.line
  ctx.lineWidth = focus ? 4 : 1.5
  ctx.strokeRect(1, 1, w - 2, h - 2)
  ctx.strokeStyle = focus ? ink.mint : ink.corner
  ctx.lineWidth = focus ? 4 : 2
  for (const x of [4, w - 4]) {
    for (const y of [4, h - 4]) {
      ctx.beginPath()
      ctx.moveTo(x + (x === 4 ? 9 : -9), y)
      ctx.lineTo(x, y)
      ctx.lineTo(x, y + (y === 4 ? 9 : -9))
      ctx.stroke()
    }
  }
  path(ctx, ink, glyph, 23, 10)
  text(ctx, label, 82, 25, 25, ink.frost, true)
  const width = badge.length * 13 + 26
  if (w < 110 + 15 * label.length + width) return
  ctx.strokeStyle = ink.mint
  ctx.lineWidth = 1.6
  ctx.beginPath()
  ctx.roundRect(w - width - 22, 10, width, 29, 3)
  ctx.stroke()
  text(ctx, badge, w - 22 - width / 2, 25, 21, ink.mint, false, 'center')
}
