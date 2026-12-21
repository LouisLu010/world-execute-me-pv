import { type Context, ink, text } from '../engine/grid'
import { HEIGHT, WIDTH, timecode } from '../engine/math'
import { editor, inspect, spectrum, terminal } from './panes'
import { BPM, bandsAt, wm } from './timeline'
import { torus } from './torus'

const titles: Record<string, [string, string, string]> = {
  code: ['01  agent.ts', 'EDIT', 'M10 6L1 13 10 20M28 6L37 13 28 20M23 2L15 24'],
  torus: ['02  torus.ascii', 'LIVE', 'M5 6L18 0 31 6 31 21 18 28 5 21ZM5 6L18 14 31 6M18 14V28'],
  terminal: ['03  terminal', 'RUNNING', 'M3 6L14 14 3 22M18 22H34'],
  spectrum: ['04  spectrum', 'FFT', 'M0 14H5L10 24 16 1 24 25 31 8 35 17H40'],
  inspect: ['05  process.info', 'LOCAL', 'M3 6L14 14 3 22M18 22H34'],
}

function path(ctx: Context, data: string, x: number, y: number, line = 2.4) {
  ctx.save()
  ctx.translate(x, y)
  ctx.lineWidth = line
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  ctx.strokeStyle = ink.mint
  ctx.stroke(new Path2D(data))
  ctx.restore()
}

function header(ctx: Context, t: number) {
  ctx.fillStyle = '#071613'
  ctx.fillRect(0, 0, WIDTH, 57)
  ctx.fillStyle = ink.line
  ctx.fillRect(0, 56, WIDTH, 1.5)
  ctx.strokeStyle = ink.mint
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.roundRect(26, 13, 64, 32, 4)
  ctx.stroke()
  path(ctx, 'M0 0L10 7 0 14M16 15H30', 42, 22, 3)
  text(ctx, 'world.execute(me)', 115, 29, 28, ink.frost, true)
  text(ctx, '/ local-agent', 418, 29, 25, ink.dim)
  ctx.beginPath()
  ctx.arc(1444, 29, 7, 0, 2 * Math.PI)
  ctx.fillStyle = ink.mint
  ctx.fill()
  text(ctx, 'SANDBOX', 1466, 29, 24, ink.mint, true)
  text(ctx, `|  ${BPM} BPM  |  ${timecode(t)}`, WIDTH - 24, 29, 23, ink.frost, false, 'right')
}

function frame(ctx: Context, id: string, w: number, h: number, focus: boolean) {
  const [label, badge, glyph] = titles[id]
  ctx.fillStyle = '#061010'
  ctx.fillRect(0, 0, w, h)
  ctx.fillStyle = '#0d1e1c'
  ctx.fillRect(0, 0, w, 48)
  ctx.fillStyle = '#45615b'
  ctx.fillRect(0, 47, w, 1.5)
  ctx.strokeStyle = focus ? ink.mint : ink.line
  ctx.lineWidth = focus ? 4 : 1.5
  ctx.strokeRect(1, 1, w - 2, h - 2)
  ctx.strokeStyle = focus ? ink.mint : '#bdede3'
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
  path(ctx, glyph, 23, 10)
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

export function scene(ctx: Context, t: number, fft?: Uint8Array) {
  ctx.fillStyle = '#030d0c'
  ctx.fillRect(0, 0, WIDTH, HEIGHT)
  header(ctx, t)
  const layout = wm.at(t)
  if (layout.docker > 0) {
    ctx.save()
    ctx.globalAlpha = layout.docker
    ctx.fillStyle = '#101929'
    ctx.fillRect(24, 76, WIDTH - 48, HEIGHT - 98)
    ctx.lineWidth = 3
    ctx.strokeStyle = ink.cyan
    ctx.strokeRect(24, 76, WIDTH - 48, HEIGHT - 98)
    text(ctx, 'DOCKER  /  local-agent:latest', 52, 109, 25, ink.cyan, true)
    text(ctx, 'container  0x67ffb1    |    bridge: none', WIDTH - 52, HEIGHT - 51, 22, ink.cyan, false, 'right')
    ctx.restore()
  }
  const bands = bandsAt(t, fft)
  for (const p of layout.windows) {
    const { x, y, w, h } = p.bounds
    if (w < 10 || h < 10 || p.opacity < 0.001) continue
    ctx.save()
    ctx.globalAlpha = p.opacity
    if (p.floating) {
      ctx.fillStyle = 'rgba(0,6,8,.68)'
      ctx.fillRect(0, 0, WIDTH, HEIGHT)
    }
    ctx.translate(Math.round(x), Math.round(y))
    ctx.beginPath()
    ctx.rect(0, 0, w, h)
    ctx.clip()
    frame(ctx, p.id, w, h, p.focused)
    if (w > 100 && h > 90) {
      ctx.translate(4, 49)
      ctx.beginPath()
      ctx.rect(0, 0, w - 8, h - 53)
      ctx.clip()
      const width = w - 8, height = h - 53
      switch (p.id) {
        case 'code': editor(ctx, width, height, t); break
        case 'torus': torus(ctx, width, height, t, Math.max(...bands.slice(0, 12))); break
        case 'terminal': terminal(ctx, width, height, t); break
        case 'spectrum': spectrum(ctx, width, height, bands); break
        case 'inspect': inspect(ctx); break
      }
    }
    ctx.restore()
  }
}
