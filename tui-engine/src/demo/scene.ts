import { type Context, Grid, mono, text } from '../engine/grid'
import { HEIGHT, WIDTH } from '../engine/math'
import { editor, inspect, spectrum, terminal } from './panes'
import { BPM, bandsAt, wm } from './timeline'
import { torus } from './torus'
import { LYRIC_Y, type ShellId } from '../engine/wm'
import { sceneAt } from '../engine/lyrics'
import { themes, type ThemeName } from '../engine/theme'
import { FloatingLayer } from '../engine/floating'
import { AvatarRenderer, type AvatarPreview } from '../engine/AvatarRenderer'
import { previewAvatar } from './avatarPreview'
import { defaults, patchTelemetry, type Telemetry } from '../engine/telemetry'
import { header, tokenizer, stageName, drawOps, HEADER_H, OPS_W, type OpsFeed } from '../engine/instruments'
import { frame } from './chrome'
import { previewMonitor } from './monitor'
import type { Overlay } from '../engine/renderer'

export type SceneHandler = (clock: ReturnType<typeof sceneAt>) => {
  telemetry?: Partial<Telemetry>
  stage?: string
  ops?: OpsFeed
  tokenOverflow?: boolean
  footers?: Partial<Record<ShellId, string>>
  depth?: number
  avatar?: AvatarPreview
}

export class Stage {
  theme: ThemeName = 'sandbox'
  telemetry = { ...defaults }
  label = ''
  monitor = false
  feed?: OpsFeed
  opsVisible: boolean | null = null
  tokenOverflow: boolean | null = null
  footers: Partial<Record<ShellId, string>> = {}
  readonly handlers = new Map<number, SceneHandler>()
  depth: number | null = null
  readonly floating = new FloatingLayer()
  readonly avatarRenderer = new AvatarRenderer(() => this.theme)
  avatar: AvatarPreview | null = null

  layoutAt(t: number) {
    const clock = sceneAt(t)
    const cue = this.handlers.get(clock.scene)?.(clock)
    const feed = cue?.ops ?? this.feed
    const ops = this.opsVisible ?? (feed ? feed.ops.length > 0 : this.monitor)
    const width = WIDTH - (ops ? OPS_W : 0)
    const layout = wm.at(t, this.depth ?? cue?.depth ?? null, width)
    const telemetry = patchTelemetry(this.telemetry, cue?.telemetry ?? {})
    if (this.monitor) {
      telemetry.drm ??= 'LOCKED'
      telemetry.kvHit ??= '98.4%'
    }
    const layers = layout.layers.map(layer => ({
      ...layer, process: cue?.footers?.[layer.id] ?? this.footers[layer.id] ?? '',
    }))
    return {
      ...layout, layers, clock, floating: this.floating.at(t), lyricY: LYRIC_Y,
      telemetry, width, ops, feed, stage: cue?.stage ?? (this.label || stageName(clock.scene)),
      overflow: cue?.tokenOverflow ?? this.tokenOverflow ?? this.theme === 'panic',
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

function scene(ctx: Context, stage: Stage, t: number, fft?: Uint8Array): Overlay {
  const ink = themes[stage.theme]
  ctx.fillStyle = ink.backdrop
  ctx.fillRect(0, 0, WIDTH, HEIGHT)
  const layout = stage.layoutAt(t)
  const bands = bandsAt(t, fft)
  const energy = Math.max(...bands.slice(0, 12))
  const { avatar, width } = layout
  const overlay: Overlay = {
    desktop: { x: 0, y: HEADER_H, w: width, h: LYRIC_Y - HEADER_H },
    draw(out) {
      header(out, ink, t, BPM, layout.stage, layout.telemetry, bands)
      if (layout.ops) drawOps(out, ink, t, layout.clock.scene, energy, layout.feed)
      tokenizer(out, ink, t, layout.overflow)
    },
  }
  if (stage.monitor) {
    previewMonitor(ctx, { x: 16, y: 76, w: width - 32, h: LYRIC_Y - 92 }, ink, t, energy)
    return overlay
  }
  if (avatar) {
    const w = width - 32, h = LYRIC_Y - 96
    ctx.save()
    ctx.translate(16, 78)
    frame(ctx, ink, ['02  avatar.renderer', avatar.mode.toUpperCase(), titles.torus[2]], w, h, true)
    previewAvatar(ctx, stage.avatarRenderer, avatar, { x: 4, y: 49, w: w - 8, h: h - 53 }, ink, t, energy)
    ctx.restore()
    return overlay
  }
  // Clip the desktop, including all overlays, above the permanent caption rail.
  ctx.save()
  ctx.beginPath()
  ctx.rect(0, HEADER_H, width, LYRIC_Y - HEADER_H)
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
  return overlay
}
