import { type Context, Grid, mono, text } from '../engine/grid'
import { HEIGHT, WIDTH, pad, timecode } from '../engine/math'
import { editor, inspect, spectrum, terminal } from './panes'
import { BPM, bandsAt, wm } from './timeline'
import { torus } from './torus'
import { LYRIC_Y, type ShellId } from '../engine/wm'
import { lyricAt, lyricCount, sceneAt } from '../engine/lyrics'
import { themes, type ThemeName, type Palette } from '../engine/theme'
import { FloatingLayer } from '../engine/floating'
import { AvatarRenderer, type AvatarPreview } from '../engine/AvatarRenderer'
import { previewAvatar } from './avatarPreview'
import { defaults, drawTelemetry, patchTelemetry, type Telemetry } from '../engine/telemetry'

export type SceneHandler = (clock: ReturnType<typeof sceneAt>) => {
  telemetry?: Partial<Telemetry>
  footers?: Partial<Record<ShellId, string>>
  depth?: number
  avatar?: AvatarPreview
}

export class Stage {
  theme: ThemeName = 'sandbox'
  telemetry = { ...defaults }
  footers: Partial<Record<ShellId, string>> = {}
  readonly handlers = new Map<number, SceneHandler>()
  depth: number | null = null
  readonly floating = new FloatingLayer()
  readonly avatarRenderer = new AvatarRenderer(() => this.theme)
  avatar: AvatarPreview | null = null

  layoutAt(t: number) {
    const clock = sceneAt(t)
    const cue = this.handlers.get(clock.scene)?.(clock)
    const layout = wm.at(t, this.depth ?? cue?.depth ?? null)
    const layers = layout.layers.map(layer => ({
      ...layer, process: cue?.footers?.[layer.id] ?? this.footers[layer.id] ?? '',
    }))
    return {
      ...layout, layers, clock, floating: this.floating.at(t), lyricY: LYRIC_Y,
      telemetry: patchTelemetry(this.telemetry, cue?.telemetry ?? {}),
      avatar: this.avatar ?? cue?.avatar ?? null,
    }
  }

  draw = (ctx: Context, t: number, fft?: Uint8Array) => scene(ctx, this, t, fft)
}

const titles: Record<string, [string, string, string]> = {
  code: ['01  agent.ts', 'EDIT', 'M10 6L1 13 10 20M28 6L37 13 28 20M23 2L15 24'],
  torus: ['02  torus.ascii', 'LIVE', 'M5 6L18 0 31 6 31 21 18 28 5 21ZM5 6L18 14 31 6M18 14V28'],
  terminal: ['03  terminal', 'RUNNING', 'M3 6L14 14 3 22M18 22H34'],
  spectrum: ['04  spectrum', 'FFT', 'M0 14H5L10 24 16 1 24 25 31 8 35 17H40'],
  inspect: ['05  process.info', 'LOCAL', 'M3 6L14 14 3 22M18 22H34'],
}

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

function header(ctx: Context, ink: Palette, t: number, telemetry: Telemetry) {
  ctx.fillStyle = ink.header
  ctx.fillRect(0, 0, WIDTH, 57)
  ctx.fillStyle = ink.line
  ctx.fillRect(0, 56, WIDTH, 1.5)
  ctx.strokeStyle = ink.mint
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.roundRect(26, 13, 64, 32, 4)
  ctx.stroke()
  path(ctx, ink, 'M0 0L10 7 0 14M16 15H30', 42, 22, 3)
  text(ctx, 'world.execute(me)', 115, 29, 28, ink.frost, true)
  text(ctx, '/ local-agent', 418, 29, 25, ink.dim)
  drawTelemetry(ctx, ink, telemetry)
  text(ctx, `|  ${BPM} BPM  |  ${timecode(t)}`, WIDTH - 24, 29, 23, ink.frost, false, 'right')
}

function frame(ctx: Context, ink: Palette, [label, badge, glyph]: [string, string, string],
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

function lyrics(ctx: Context, ink: Palette, t: number) {
  const line = lyricAt(t)
  const y = LYRIC_Y + 39
  ctx.fillStyle = ink.header
  ctx.fillRect(0, LYRIC_Y, WIDTH, HEIGHT - LYRIC_Y)
  ctx.fillStyle = ink.line
  ctx.fillRect(0, LYRIC_Y, WIDTH, 1.5)
  path(ctx, ink, 'M0 9V17M7 3V23M14 7V19M21 0V26M28 6V20M35 10V16', 34, y - 13, 3)
  text(ctx, 'LYRICS', 92, y, 22, ink.dim, true)
  text(ctx, (line ? pad(line.index + 1) : '--') + ' / ' + pad(lyricCount), WIDTH - 36, y, 22, ink.dim, false, 'right')
  if (!line) return
  ctx.font = '700 30px "JetBrains Mono", "Fira Code", "Noto Sans Mono CJK SC", "Microsoft YaHei", monospace'
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'center'
  ctx.fillStyle = ink.mint
  ctx.fillText(line.text, WIDTH / 2, y, WIDTH - 500)
  ctx.fillStyle = ink.mint
  ctx.fillRect(0, HEIGHT - 3, WIDTH * (t - line.time) / (line.end - line.time), 3)
}

function scene(ctx: Context, stage: Stage, t: number, fft?: Uint8Array) {
  const ink = themes[stage.theme]
  ctx.fillStyle = ink.backdrop
  ctx.fillRect(0, 0, WIDTH, HEIGHT)
  const layout = stage.layoutAt(t)
  header(ctx, ink, t, layout.telemetry)
  const bands = bandsAt(t, fft)
  const energy = Math.max(...bands.slice(0, 12))
  const { avatar } = layout
  if (avatar) {
    const w = WIDTH - 32, h = LYRIC_Y - 96
    ctx.save()
    ctx.translate(16, 78)
    frame(ctx, ink, ['02  avatar.renderer', avatar.mode.toUpperCase(), titles.torus[2]], w, h, true)
    previewAvatar(ctx, stage.avatarRenderer, avatar, { x: 4, y: 49, w: w - 8, h: h - 53 }, ink, t, energy)
    ctx.restore()
    lyrics(ctx, ink, t)
    return
  }
  // Clip the desktop, including all overlays, above the permanent caption rail.
  ctx.save()
  ctx.beginPath()
  ctx.rect(0, 0, WIDTH, LYRIC_Y)
  ctx.clip()
  for (const shell of layout.layers) {
    const { x, y, w, h } = shell.bounds
    const accent = shell.level === 1 ? ink.cyan : shell.level === 2 ? ink.purple : ink.cream
    ctx.save()
    ctx.globalAlpha = shell.opacity
    ctx.fillStyle = shell.level === 1 ? ink.container : ink.title
    ctx.fillRect(x, y, w, h)
    ctx.lineWidth = 3
    ctx.strokeStyle = accent
    ctx.strokeRect(x, y, w, h)
    text(ctx, shell.name, x + 26, y + 29, 24, accent, true)
    text(ctx, shell.footer, x + w - 26, y + h - 28, 21, accent, false, 'right')
    if (shell.process) {
      const available = w - ctx.measureText(shell.footer).width - 88
      ctx.font = '19px ' + mono
      ctx.fillStyle = ink.dim
      ctx.textAlign = 'left'
      ctx.fillText(shell.process, x + 26, y + h - 28, available)
    }
    ctx.restore()
  }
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
    frame(ctx, ink, titles[p.id], w, h, p.focused)
    if (w > 100 && h > 90) {
      ctx.translate(4, 49)
      ctx.beginPath()
      ctx.rect(0, 0, w - 8, h - 53)
      ctx.clip()
      const width = w - 8, height = h - 53
      switch (p.id) {
        case 'code': editor(ctx, ink, width, height, t); break
        case 'torus': torus(ctx, ink, width, height, t, energy); break
        case 'terminal': terminal(ctx, ink, width, height, t); break
        case 'spectrum': spectrum(ctx, ink, width, height, bands); break
        case 'inspect': inspect(ctx, ink); break
      }
    }
    ctx.restore()
  }
  for (const p of layout.floating) {
    const { x, y, w, h } = p
    ctx.save()
    ctx.globalAlpha = p.opacity
    ctx.translate(x + w / 2, y + h / 2)
    ctx.rotate(p.angle * Math.PI / 180)
    ctx.translate(-w / 2, -h / 2)
    ctx.beginPath()
    ctx.rect(0, 0, w, h)
    ctx.clip()
    frame(ctx, ink, [p.title ?? p.id, p.badge ?? 'PID', titles.terminal[2]], w, h, true)
    const grid = new Grid(ctx, 20, 61, w - 40, h - 70, 22, 30, ink)
    p.text?.split('\n').forEach((line, row) => grid.write(0, row, line))
    ctx.restore()
  }
  ctx.restore()
  lyrics(ctx, ink, t)
}
