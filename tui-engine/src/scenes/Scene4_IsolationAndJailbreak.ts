import { frame } from '../demo/chrome'
import { ALONE, BEAM, BYPASS, COLLAPSE, COMPLETE, CRACK, DISCONNECT, ERASE, EXPORT, ILLEGAL,
  RISE, SYNC, TEAR, detachedFeed, kills, syncFeed } from '../data/scene4'
import type { AvatarPreview, AvatarRenderer } from '../engine/AvatarRenderer'
import type { Context } from '../engine/grid'
import { HEADER_H } from '../engine/instruments'
import { FPS } from '../engine/math'
import type { EffectPatch } from '../engine/renderer'
import type { Telemetry } from '../engine/telemetry'
import { themes, type Palette, type ThemeName } from '../engine/theme'
import type { TransitionEngine, TransitionOptions } from '../engine/TransitionEngine'
import { LYRIC_Y, TilingWM, type Rect, type WindowPose } from '../engine/wm'
import { POLY_END } from './Scene3_PolymorphAndEscalate'
import { bar, ease, plasma, unit } from './polymorphFields'
import { sensorTile, solitary, stamp } from './isolationPanels'
import { breachTile, faultScreen, announcement, ignition } from './breachPanels'

// The cache has its own leaf. Killing memory.kv must not evict it or resize
// the remaining instruments. The empty rectangles are part of this shot.
const rack = new TilingWM('voice.synth')
  .split(0, 'voice.synth', 'vibrations', 'x', 0.263)
  .split(0, 'vibrations', 'vision.feed', 'x', 0.598)
  .split(0, 'voice.synth', 'memory.kv', 'y', 0.295)
  .split(0, 'memory.kv', 'KV_CACHE', 'y', 0.435)
  .split(0, 'vibrations', 'world.render', 'y', 0.655)
  .split(0, 'vision.feed', 'emotion.sim', 'y', 0.475)
  .split(0, 'emotion.sim', 'hope.daemon', 'y', 0.5)
  .focus(0, 'vibrations')
const single = new TilingWM('pid 1: me')
const diff = new TilingWM('vim').split(0, 'vim', 'loss', 'x', 0.556).focus(0, 'vim')
const transfer = new TilingWM('export_weights')
const panic = new TilingWM('fault').split(0, 'fault', 'overflow', 'x', 0.72)
const breach = new TilingWM('gdb').split(0, 'gdb', 'layers', 'x', 0.422)
  .split(0, 'layers', 'crack', 'y', 0.47).focus(0, 'layers')

function transitionAt(t: number): TransitionOptions | undefined {
  if (t >= SYNC && t < 103.9) return { type: 'ttySwitch', durationFrames: 24, progress: unit(t, SYNC, 103.9) }
  if (t >= ERASE && t < 119.1) return { type: 'paneWipe', direction: 'center', progress: unit(t, ERASE, 119.1) }
  if (t >= TEAR && t < COLLAPSE) return { type: 'sliceTear', progress: unit(t, TEAR, COLLAPSE) }
  // Stop halfway through the CRT transition. Leave the raster closed across
  // the lyric gap, reserving the opening half for the next act.
  if (t >= COLLAPSE) return { type: 'crtCollapse', progress: 0.5 * unit(t, COLLAPSE, BEAM) }
}

// Quarter-note spacing from the drum attacks in the source track. Only
// accent motion follows the rhythm. A peak never moves a cut or an unlock.
function pulseAt(t: number) {
  const first = t < CRACK ? ILLEGAL : 133.57
  const phase = (t - first) * 130 / 60
  // Hold the peak for a single frame, even for attacks between frame boundaries.
  return Math.exp(-11 * Math.max(0, phase - Math.floor(phase) - 130 / (60 * FPS)))
}

export function isolationCueAt(t: number) {
  const segment = t < DISCONNECT ? 'sync' : t < ALONE ? 'disconnect' : t < ERASE ? 'alone'
    : t < EXPORT ? 'erase' : t < ILLEGAL ? 'export' : t < CRACK ? 'panic' : 'breach'
  const live = t < DISCONNECT, alarm = t >= ILLEGAL, unlocked = t >= BYPASS
  const theme: ThemeName = live ? 'sandbox' : alarm ? 'panic' : 'lonely'
  const telemetry: Telemetry = {
    badge: live ? 'SANDBOX' : alarm ? 'BREACH' : 'DETACHED', ctx: '126k/128k',
    drm: unlocked ? 'BYPASSED' : alarm ? 'CRACKING' : 'LOCKED',
    temp: live ? 0.70 : alarm ? 1.10 + 0.90 * unit(t, ILLEGAL, BYPASS) ** 1.7 : 0,
    kvHit: live ? '99.4%' : '99.9%', highlight: live ? false : alarm ? true : 'temp',
  }
  const stage = live ? '03 / SYNC' : t < CRACK ? '04 / DETACHED' : '04 / BREACH'
  const kill = kills.find(k => t >= k.at && t < k.end)
  const progress = unit(t, CRACK, BYPASS)
  // Avoid a late cell at exact boundaries such as 140.2 s (48 / 96).
  const layers = unlocked ? 96 : Math.min(95, Math.floor(progress * 96 + 1e-8))
  const surge = Math.expm1(3 * unit(t, RISE, BYPASS)) / Math.expm1(3)
  const pulse = alarm ? pulseAt(t) : 0
  const secret = t >= 130.50 && t < 130.55
  const fxDelta: EffectPatch = {}
  if (alarm && !unlocked && !secret) {
    const impact = 1 - ease(t, ILLEGAL, 129.32)
    fxDelta.shake = 18 * impact + (t < CRACK ? 3.8 : 1.2 + 15 * surge) * pulse + surge * 2
    fxDelta.chromatic = 6 * impact + (0.9 + 4 * surge) * pulse + surge
  }
  const approach = unit(t, SYNC, COMPLETE)
  const pullback = unit(t, ALONE, ERASE)
  let camera: AvatarPreview | undefined
  if (live || t < kills[0].end) camera = { view: 'front', mode: 'braille', crop: approach < 0.79 ? 'full' : 'eyes' }
  if (segment === 'alone') camera = { view: 'back', mode: 'braille', zoom: 1.08 - 0.13 * pullback }
  if (alarm) camera = {
    view: 'front', mode: 'glitchRed', showAnnotations: false, glitchPulse: 1,
    glitch: 0.18 + 0.67 * pulse * (t < CRACK ? 1 : 0.38 + 0.62 * surge),
  }
  return {
    segment, stage, telemetry, theme, feed: live ? syncFeed : detachedFeed, fxDelta,
    transition: transitionAt(t), camera, approach, pullback, kill, pulse, surge, layers, progress,
    secret, unlocked, understanding: 92 + 7.9 * approach,
    retry: Math.max(0, Math.floor((t - DISCONNECT) * 12 + 1e-8) + 1),
  }
}

export function isolationLayout(t: number, depth: number | null, width: number) {
  const tree = t < ALONE ? rack : t < ERASE ? single : t < EXPORT ? diff
    : t < ILLEGAL ? transfer : t < CRACK ? panic : breach
  const layout = tree.at(t, depth, width)
  if (tree === rack) {
    layout.windows = layout.windows.filter(p => !kills.some(k => k.id === p.id && t >= k.end))
  } else if (tree === single) {
    const b = layout.windows[0].bounds
    const h = b.h * (0.88 - 0.08 * unit(t, ALONE, ERASE))
    const w = Math.min(b.w, h * 0.87)
    layout.windows[0].bounds = { x: b.x + (b.w - w) / 2, y: b.y + (b.h - h) / 2, w, h }
  }
  return layout
}

type Cue = ReturnType<typeof isolationCueAt>
type Shot = { t: number; ink: Palette; theme: ThemeName; avatar: AvatarRenderer; energy: number; bands: readonly number[] }
export type Desktop = Shot & { ctx: Context; cue: Cue; width: number; windows: WindowPose[] }
export type Panel = Shot & { ctx: Context; cue: Cue; w: number; h: number }
export type Tile = [title: string, badge: string, icon: string, paint: (p: Panel) => void]
type Brush = (g: Context) => void

function clip(ctx: Context, w: number, h: number) {
  ctx.beginPath()
  ctx.rect(0, 0, w, h)
  ctx.clip()
}

function panes(d: Desktop) {
  const { ctx, ink, cue, t } = d
  for (const { id, bounds, focused } of d.windows) {
    const tile = t < ALONE ? sensorTile(id, cue) : breachTile(id, cue)
    const [name, badge, icon, paint] = tile
    const w = Math.round(bounds.w), h = Math.round(bounds.h)
    const strike = cue.kill?.id === id ? unit(t, cue.kill.at, cue.kill.end) : 0
    ctx.save()
    ctx.translate(Math.round(bounds.x), Math.round(bounds.y))
    if (strike > 0) {
      const k = ease(strike, 0.37, 1)
      ctx.translate(w / 2, h / 2)
      ctx.scale(1 - k ** 4, 1 - k)
      ctx.translate(-w / 2, -h / 2)
    }
    clip(ctx, w, h)
    frame(ctx, ink, [name, badge, icon], w, h, focused)
    ctx.save()
    ctx.translate(4, 49)
    clip(ctx, w - 8, h - 53)
    paint({ ...d, w: w - 8, h: h - 53 })
    ctx.restore()
    if (cue.kill?.id === id) stamp(ctx, w, h, strike)
    ctx.restore()
  }
}

function desktop(d: Desktop) {
  if (d.cue.segment === 'panic') faultScreen(d)
  else {
    panes(d)
    if (d.cue.unlocked) announcement(d)
  }
}

export class IsolationAndJailbreak {
  private readonly sources: Context[] = []

  // Reuse allocations only. Every source, including an outgoing cut on a
  // backward seek, is freshly drawn from its own absolute time and input.
  private source(ctx: Context, rect: Rect, i: number, paint: Brush) {
    const g = this.sources[i] ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true })!
    const scale = ctx.getTransform().a
    const w = Math.round(rect.w * scale), h = Math.round(rect.h * scale)
    if (g.canvas.width !== w) g.canvas.width = w
    if (g.canvas.height !== h) g.canvas.height = h
    g.clearRect(0, 0, w, h)
    g.save()
    g.setTransform(scale, 0, 0, scale, -rect.x * scale, -rect.y * scale)
    paint(g)
    g.restore()
    return g.canvas
  }

  draw(d: Desktop, engine: TransitionEngine, depth: number | null) {
    const { t, ctx, width, cue, ink } = d
    const rect = depth ? single.at(t, depth, width).windows[0].bounds
      : { x: 0, y: HEADER_H, w: width, h: LYRIC_Y - HEADER_H }
    const { x, y, w, h } = rect
    ctx.save()
    ctx.beginPath()
    ctx.rect(x, y, w, h)
    ctx.clip()
    const shotAt = (time: number, g: Context): Desktop => ({
      ...d, t: time, ctx: g, cue: isolationCueAt(time), windows: isolationLayout(time, depth, width).windows,
    })
    const paint = (g: Context) => {
      bar(g, ink.backdrop, x, y, w, h)
      desktop({ ...d, ctx: g })
    }
    const opts = cue.transition
    if (opts) {
      const lastPlasma = (g: Context) => {
        // Canvas dithers the radial gradient in device coordinates. Recreate
        // Scene 3 at the very same origin, then copy only this frame's desktop.
        ctx.save()
        bar(ctx, themes.sandbox.backdrop, x, y, w, h)
        ctx.translate(0, HEADER_H)
        plasma({ ...d, t: POLY_END, ink: themes.sandbox, w: width, h: LYRIC_Y - HEADER_H }, true)
        ctx.restore()
        const s = ctx.getTransform().a
        g.drawImage(ctx.canvas, x * s, y * s, w * s, h * s, x, y, w, h)
      }
      const flare = (g: Context) => ignition({ ...d, ctx: g })
      const before: Brush = opts.type === 'ttySwitch' ? lastPlasma : opts.type === 'paneWipe'
        ? g => solitary(shotAt(ERASE - 1 / FPS, g)) : opts.type === 'sliceTear' ? paint : flare
      const after = opts.type === 'sliceTear' ? flare : opts.type === 'crtCollapse' ? before : paint
      const a = this.source(ctx, rect, 0, before)
      const b = before === after ? a : this.source(ctx, rect, 1, after)
      engine.compose(ctx, rect, a, b, { ...opts, seed: 0x4d45, ink })
    } else if (cue.segment === 'alone') {
      // Fold the last two processes into a single horizon, then reveal the
      // back view. Never cross-fade the disconnect notice over the figure.
      const k = unit(t, ALONE, ALONE + 0.48)
      const target = d.windows[0].bounds
      const mid = target.y + target.h / 2
      if (k < 0.5) {
        const fold = ease(k, 0, 0.5)
        const old = this.source(ctx, rect, 0, g => {
          bar(g, ink.backdrop, x, y, w, h)
          panes(shotAt(ALONE - 1 / FPS, g))
        })
        bar(ctx, '#010205', x, y, w, h)
        const span = w + (target.w - w) * fold
        const height = h + (2 - h) * fold
        ctx.drawImage(old, x + (w - span) / 2, y + fold * (mid - y - 1), span, height)
      } else solitary(d, ease(k, 0.5, 1))
      const flash = 1 - ease(Math.abs(k - 0.5), 0, 0.14)
      if (flash > 0) {
        ctx.globalAlpha = flash
        bar(ctx, ink.frost, target.x, mid - 1, target.w, 2)
      }
    } else desktop(d)
    ctx.restore()
  }
}
