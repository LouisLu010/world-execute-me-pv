import { type Context, Grid, mono, text } from '../engine/grid'
import { HEIGHT, WIDTH } from '../engine/math'
import { bootFeed, bootLayout, bootTelemetry, drawSandboxInit, drawStandby } from '../scenes/Scene1_SandboxInit'
import { mathCueAt, mathFeed, mathInk, mathLayout, MathRomance, MATH_END } from '../scenes/Scene2_MathRomance'
import { polyCueAt, polyFeed, polyLayout, Polymorph, POLY_END, POLY_START } from '../scenes/Scene3_PolymorphAndEscalate'
import { isolationCueAt, isolationLayout, IsolationAndJailbreak } from '../scenes/Scene4_IsolationAndJailbreak'
import { BOOT_END } from '../data/scene1'
import { BPM, bandsAt } from './timeline'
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
import type { EffectPatch, Overlay } from '../engine/renderer'
import { TransitionEngine, type DesktopCanvas, type TransitionOptions } from '../engine/TransitionEngine'

export type SceneHandler = (clock: ReturnType<typeof sceneAt>) => {
  telemetry?: Partial<Telemetry>
  stage?: string
  ops?: OpsFeed
  tokenOverflow?: boolean
  footers?: Partial<Record<ShellId, string>>
  depth?: number
  avatar?: AvatarPreview
  theme?: ThemeName
  fxDelta?: EffectPatch
  transition?: TransitionOptions & { canvasA: DesktopCanvas; canvasB: DesktopCanvas }
}

export class Stage {
  theme: ThemeName = 'sandbox'
  telemetry: Partial<Telemetry> = {}
  showingOps = false
  label = ''
  monitor = false
  feed?: OpsFeed
  opsVisible: boolean | null = null
  tokenOverflow: boolean | null = null
  footers: Partial<Record<ShellId, string>> = {}
  readonly handlers = new Map<number, SceneHandler>()
  depth: number | null = null
  readonly floating = new FloatingLayer()
  readonly romance = new MathRomance()
  readonly polymorph = new Polymorph()
  readonly isolation = new IsolationAndJailbreak()
  readonly transitions = new TransitionEngine()
  readonly avatarRenderer = new AvatarRenderer(() => this.theme)
  avatar: AvatarPreview | null = null

  layoutAt(t: number) {
    const clock = sceneAt(t)
    const cue = this.handlers.get(clock.scene)?.(clock)
    // Keep the boot and the two manual preview modes on the UI settings.
    const visual = clock.scene > 1 && !this.monitor && !this.avatar ? cue : undefined
    const avatar = this.avatar ?? cue?.avatar ?? null
    const boot = clock.scene === 1 && !this.monitor && !this.avatar && !cue?.avatar
    // Only the incoming desktop pre-rolls in the 100 ms lyric gap.
    const math = !this.monitor && !avatar && (clock.scene === 2 || boot && t > BOOT_END) && t < MATH_END
      ? mathCueAt(t) : undefined
    // Bridge the six silent frames after Scene 2 without inserting the standby desktop.
    const hold = !this.monitor && !avatar && t >= MATH_END && t < POLY_START
    // Hold plasma across the silent gap before the incoming tty switch.
    const poly = !this.monitor && !avatar && clock.scene === 3 ? polyCueAt(Math.min(t, POLY_END)) : undefined
    const isolation = !this.monitor && !avatar && clock.scene === 4 ? isolationCueAt(t) : undefined
    const tail = hold || poly?.from === 'docker' ? mathCueAt(MATH_END - 1 / 60) : undefined
    const theme = visual?.theme ?? isolation?.theme ?? poly?.theme ?? math?.theme ?? this.theme
    const feed = cue?.ops ?? this.feed ?? (boot ? bootFeed : math || hold ? mathFeed : poly ? polyFeed : isolation?.feed)
    const ops = this.opsVisible ?? (feed ? feed.ops.length > 0 : this.monitor)
    const width = WIDTH - (ops ? OPS_W : 0)
    const depth = this.depth ?? cue?.depth ?? null
    const layout = isolation ? { ...isolationLayout(t, depth, width), boot: null }
      : poly ? { ...polyLayout(t, depth, width), boot: null }
      : math || hold ? { ...mathLayout(t, depth, width), boot: null } : bootLayout(t, depth, width)
    const base = boot ? bootTelemetry(t) : isolation?.telemetry ?? poly?.telemetry ?? math?.telemetry ?? tail?.telemetry ?? defaults
    const telemetry = patchTelemetry(patchTelemetry(base, this.telemetry), cue?.telemetry ?? {})
    if (this.monitor) {
      telemetry.drm ??= 'LOCKED'
      telemetry.kvHit ??= '98.4%'
    }
    const layers = layout.layers.map(layer => ({
      ...layer, process: cue?.footers?.[layer.id] ?? this.footers[layer.id] ?? (layer.id === 'DOCKER' ? (math ?? tail)?.footers?.DOCKER : undefined) ?? '',
    }))
    return {
      ...layout, layers, clock, floating: this.floating.at(t), lyricY: LYRIC_Y,
      telemetry, width, ops, feed, stage: cue?.stage ?? (this.label || isolation?.stage || stageName(clock.scene)),
      overflow: cue?.tokenOverflow ?? this.tokenOverflow ?? theme === 'panic',
      theme, math, poly, isolation, tail, depthOverride: depth,
      fxDelta: visual?.fxDelta ?? isolation?.fxDelta ?? poly?.fxDelta ?? math?.fxDelta,
      transition: avatar ? undefined : visual?.transition,
      avatar: avatar && visual?.theme ? { ...avatar, theme } : avatar,
    }
  }

  draw = (ctx: Context, t: number, fft?: Uint8Array) => scene(ctx, this, t, fft)
}

function scene(ctx: Context, stage: Stage, t: number, fft?: Uint8Array): Overlay {
  const layout = stage.layoutAt(t)
  const ink = layout.math ? mathInk(layout.theme, layout.math.current) : themes[layout.theme]
  ctx.fillStyle = ink.backdrop
  ctx.fillRect(0, 0, WIDTH, HEIGHT)
  stage.showingOps = layout.ops
  const bands = bandsAt(t, fft)
  const energy = Math.max(...bands.slice(0, 12))
  const { avatar, width } = layout
  const overlay: Overlay = {
    desktop: { x: 0, y: HEADER_H, w: width, h: LYRIC_Y - HEADER_H },
    fxDelta: layout.fxDelta,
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
    frame(ctx, ink, ['02  avatar.renderer', avatar.mode.toUpperCase(), 'M5 6L18 0 31 6 31 21 18 28 5 21ZM5 6L18 14 31 6M18 14V28'], w, h, true)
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
    const prison = (layout.math ?? layout.tail)?.segment === 'trapped' && shell.id === 'DOCKER'
    const accent = prison ? '#e94a60' : shell.level === 1 ? ink.cyan : shell.level === 2 ? ink.purple : ink.cream
    ctx.save()
    ctx.globalAlpha = shell.opacity
    ctx.fillStyle = prison ? '#240810' : shell.level === 1 ? ink.container : ink.title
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
      const lines = shell.process.split('\n')
      lines.forEach((line, i) => ctx.fillText(line, x + 26, y + h - 28 + (i - (lines.length - 1) / 2) * 22, available))
    }
    ctx.restore()
  }
  if (t < BOOT_END && layout.boot) drawSandboxInit(ctx, layout, { t, ink, bands, energy, avatar: stage.avatarRenderer })
  else if (layout.transition) {
    const { canvasA, canvasB, ...options } = layout.transition
    stage.transitions.compose(ctx, overlay.desktop, canvasA, canvasB, { ...options, ink: options.ink ?? ink })
  } else if (layout.isolation) {
    stage.isolation.draw({
      ctx, t, ink, theme: layout.theme, bands, energy, avatar: stage.avatarRenderer,
      width, windows: layout.windows, cue: layout.isolation,
    }, stage.transitions, layout.depthOverride)
  } else if (layout.poly || layout.math || layout.tail) {
    const shot = { t, ink, theme: layout.theme, bands, energy, avatar: stage.avatarRenderer }
    const previous = (g: Context, windows: typeof layout.windows) => {
      stage.romance.draw(g, { width, windows, math: (layout.math ?? layout.tail)! },
        layout.tail ? { ...shot, t: MATH_END - 1 / 60 } : shot, stage.transitions)
    }
    if (layout.poly) stage.polymorph.draw(ctx, { width, windows: layout.windows, poly: layout.poly },
      { ...shot, t: Math.min(t, POLY_END) }, stage.transitions, layout.depthOverride, previous)
    else previous(ctx, layout.windows)
  } else drawStandby(ctx, width, t, ink)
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
    frame(ctx, ink, [p.title ?? p.id, p.badge ?? 'PID', 'M3 6L14 14 3 22M18 22H34'], w, h, true)
    const grid = new Grid(ctx, 20, 61, w - 40, h - 70, 22, 30, ink)
    p.text?.split('\n').forEach((line, row) => grid.write(0, row, line))
    ctx.restore()
  }
  ctx.restore()
  return overlay
}
