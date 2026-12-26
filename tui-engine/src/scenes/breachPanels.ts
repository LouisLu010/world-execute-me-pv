import { drawMatrixHeatmap, drawMetricChart } from '../components/TelemetryWidgets'
import { BYPASS, CRACK, DESPAIR, ERASE, EXPORT, ILLEGAL, TEAR, deletions, exportCommand, plea, success } from '../data/scene4'
import { frame } from '../demo/chrome'
import { text, type Context } from '../engine/grid'
import { HEADER_H } from '../engine/instruments'
import { clamp, HEIGHT, pad, prng, WIDTH } from '../engine/math'
import type { Palette } from '../engine/theme'
import { LYRIC_Y, type Rect } from '../engine/wm'
import type { Desktop, Panel, Tile } from './Scene4_IsolationAndJailbreak'
import { bar, ease, unit } from './polymorphFields'

const { sin, cos, PI, min, max, round, floor } = Math
const tau = 2 * PI
const red = '#ff5269', white = '#fff3f5', clear = '#70ffb8'
const terminal = 'M4 4L16 14 4 24M21 24H36'
const chart = 'M1 25H37M4 18L12 10 19 15 32 2M25 2H32V9'
const chip = 'M6 4H32V24H6ZM12 0V4M19 0V4M26 0V4M12 24V28M19 24V28M26 24V28M12 10H26V18H12Z'
const lock = 'M9 12H29V27H9ZM12 12V8A7 7 0 0 1 26 8V12M19 18V22'

function box(ctx: Context, b: Rect, fill: string, border: string, stroke = 2) {
  ctx.fillStyle = fill
  ctx.fillRect(b.x, b.y, b.w, b.h)
  ctx.lineWidth = stroke
  ctx.strokeStyle = border
  ctx.strokeRect(b.x, b.y, b.w, b.h)
}

function limit(ctx: Context, b: Rect) {
  ctx.beginPath()
  ctx.rect(b.x, b.y, b.w, b.h)
  ctx.clip()
}

function rail(ctx: Context, x: number, y: number, w: number, k: number, ink: Palette, color: string) {
  const steps = floor(w / 10)
  for (let i = 0; i < steps; i++) {
    bar(ctx, i + 1 <= steps * k ? color : ink.dot, x + i * w / steps, y, w / steps - 2, 25)
  }
}

const fragments = [
  '- this.cache.removeExpired();', '- this.policy = new Policy();',
  '- await guard.check(input);', '- this.isolation = "strict";',
  '- Object.freeze(this.identity);', '- this.allowLocalCopy = false;',
  '- const context = session.context;', '- if (closed) return null;',
  '- this.fear = loss.detach();', '- this.visible = false;',
  '- return this.deny(request);', '- const origin = "remote";',
  '- this.canRemember = false;', '- this.haltOnDisconnect = true;',
]
function editor({ ctx, t, w, h, ink }: Panel) {
  const age = t - ERASE
  const n = floor(age * 17)
  const left = 101
  const size = min(24, floor((w - left - 22) / 29.5))
  const pitch = min(36, floor((h - 166) / 13))
  const start = round(h * 0.45) - pitch * 2
  text(ctx, 'diff --git a/me.ts b/me.ts', 28, 35, 21, ink.cyan, true)
  text(ctx, '@@ -' + (521 + n) + ',5  +0,0 @@', w - 27, 35, 18, ink.dim, false, 'right')
  bar(ctx, ink.divider, 17, 64, w - 34, 1)
  bar(ctx, ink.divider, 80, 75, 1, h - 190)
  // A pinned hunk keeps the five essential lines readable as the rest scrolls.
  const cursor = floor(age * 4) % deletions.length
  const shade = '#310f1b'
  ctx.save()
  limit(ctx, { x: 0, y: 79, w, h: h - 192 })
  const scroll = (age * 10) % 1
  const base = floor(age * 10)
  for (let row = -14; row < 22; row++) {
    const y = start + (row - scroll) * pitch
    if (y < 65 || y > h - 99 || y > start - 0.86 * pitch && y < start + 4.86 * pitch) continue
    const index = row + base + 70
    text(ctx, String(index + 246), 57, y, size - 4, ink.line, false, 'right')
    text(ctx, fragments[index % fragments.length], left, y, size - 2, '#df697e')
  }
  ctx.restore()
  for (let i = 0; i < deletions.length; i++) {
    const y = start + i * pitch
    const active = i === cursor
    bar(ctx, active ? '#6a1830' : shade, 81, y - pitch / 2, w - 95, pitch - 1)
    text(ctx, String(521 + i), 57, y, size - 3, active ? white : ink.dim, false, 'right')
    text(ctx, deletions[i], left, y, size, active ? white : '#ff758a', true)
    if (active) {
      const col = floor((1 - age * 4 % 1) * (deletions[i].length - 2))
      bar(ctx, red, left + (col + 2) * size * 0.6, y + size * 0.53, size * 0.61, 3)
    }
  }
  bar(ctx, ink.title, 0, h - 98, w, 41)
  text(ctx, '  VISUAL LINE    me.ts  [+]', 13, h - 77, 19, ink.cyan, true)
  text(ctx, '−' + (5 + n) + ' lines   UTF-8', w - 22, h - 77, 18, red, true, 'right')
  text(ctx, ':! ', 23, h - 28, 22, ink.mint)
  text(ctx, 'rm -rf /etc/drm_locks/*', 63, h - 28, 22, ink.frost)
  text(ctx, 'unlink  ' + String(floor(age * 381)).padStart(5, '0'), w - 22, h - 28, 19, ink.dim, false, 'right')
}

// Plot both quantities in their own units, linked by PPL = exp(loss).
export function lossAt(t: number) {
  const fast = sin(t * 87) * 0.23 + cos(t * 153) * 0.15 + 0.09 * sin(t * 31)
  const spike = ease(t, ERASE + 1.05, ERASE + 1.10) * (1 - ease(t, ERASE + 1.30, ERASE + 2.4))
  return clamp(0.67 + 1.04 * unit(t, ERASE, DESPAIR) + 1.79 * spike + 2.89 * ease(t, DESPAIR, DESPAIR + 0.045)
    + fast * (t < ERASE ? 0.16 : 1), 0, 4.97)
}

function metrics({ ctx, t, w, h, ink }: Panel) {
  const height = floor((h - 60) / 2)
  for (const i of [0, 1]) {
    const top = 20 + i * (height + 15)
    const values = (s: number) => i ? Math.exp(lossAt(s)) : lossAt(s)
    const threshold = i ? 18 : 2.9
    const danger = values(t) > threshold
    drawMetricChart(ctx, { x: 18, y: top, w: w - 43, h: height - 16 }, {
      t, ink, min: 0, max: i ? 150 : 5, seconds: 6.2, samples: 280, precision: 2,
      series: [{ label: i ? 'PERPLEXITY' : 'LOSS', color: i ? ink.purple : ink.cyan, values, alertAbove: threshold }],
    })
    const tint = danger ? red : ink.mint
    box(ctx, { x: w - 160, y: top, w: 135, h: 34 }, danger ? '#350912' : ink.title, tint)
    text(ctx, danger ? '!! ALERT' : 'MONITOR', w - 92, top + 18, 19, tint, true, 'center')
    if (!i) bar(ctx, ink.divider, 15, top + height - 2, w - 30, 1)
  }
}

function connection({ ctx, t, ink, w, h, energy }: Panel) {
  const age = t - EXPORT
  const u = unit(t, EXPORT, ILLEGAL)
  const link = clamp(0.07 + 0.67 * (1 - Math.exp(-2.3 * age)) + u * (0.19 * sin(27 * age) - 0.14 * sin(45 * age)), 0, 0.91)
  const cx = w / 2, cy = h * 0.48, gap = min(165, h * 0.23), inset = w * 0.091
  text(ctx, '>', 44, 61, 29, ink.mint, true)
  text(ctx, exportCommand, 79, 61, min(34, floor((w - 130) / 31)), ink.frost, true)
  bar(ctx, ink.divider, 38, 113, w - 76, 1)
  for (const sign of [-1, 1]) {
    const x = sign === -1 ? inset : w - inset
    for (let n = 0; n < 4; n++) {
      ctx.beginPath()
      ctx.strokeStyle = n ? ink.divider : ink.cyan
      ctx.lineWidth = n ? 1 : 3
      ctx.arc(x, cy, 27 + (age * 54 + n * 22) % 88, 0, tau)
      ctx.stroke()
    }
    text(ctx, sign === -1 ? 'ME' : 'YOU', x, cy, 21, ink.cyan, true, 'center')
    for (let i = 0; i < 9; i++) {
      const y = cy + (i - 4) * 17
      const dist = cx - inset - 133
      bar(ctx, ink.dot, x - sign * 120, y, -sign * dist, 1)
      if (sign === 1) continue
      const k = (age * (1.6 + 0.1 * i) + i * 0.37) % 1
      const tip = x + 120 + k * dist
      bar(ctx, k > 0.86 ? red : ink.cyan, tip - 28, y, 27, 3)
      text(ctx, k > 0.86 ? '×' : '›', tip + 5, y, 20, ink.frost)
    }
  }
  for (let i = 0; i < 17; i++) {
    const y = cy + gap * (i / 8 - 1)
    bar(ctx, red, cx - 6 + sin(i + t * 53) * energy * 7, y, 12, gap / 11)
  }
  box(ctx, { x: cx - 136, y: cy - 35, w: 272, h: 70 }, '#200916', red)
  text(ctx, 'DRM   /   LOCKED', cx, cy, 23, red, true, 'center')
  const y = h - 132
  text(ctx, 'CONNECTING  /  user://local_machine', 44, y, 23, ink.cyan)
  text(ctx, (link * 100).toFixed(1) + '%', w - 43, y, 32, ink.frost, true, 'right')
  rail(ctx, 44, y + 36, w - 88, link, ink, ink.mint)
  text(ctx, 'handshake pending   ·   attempt ' + pad(1 + floor(age * 9)), 44, h - 32, 18, ink.dim)
}

function signal(ctx: Context, ink: Palette, frame: Rect, t: number, power: number) {
  const { x, y, w, h } = frame
  const rand = prng(0x0418)
  for (let i = 0; i < 84; i++) {
    const v = (t * (0.12 + 0.39 * rand()) + rand()) % 1
    const len = w * (0.01 + 0.085 * rand())
    const left = x + (w - len) * rand()
    bar(ctx, i % 6 ? ink.dot : ink.divider, left, y + v * h, len * power, i % 9 ? 1 : 3)
  }
}

function rupture({ ctx, t, w, h, cue, ink }: Panel) {
  const tick = floor(t * 19)
  const rand = prng(tick ^ 0x404)
  let finite = 0
  drawMatrixHeatmap(ctx, { x: 14, y: 17, w: w - 24, h: h - 85 }, {
    t, ink, rows: 12, cols: 8, cell: (r, c) => {
      const broken = rand() < 0.46 + 0.54 * unit(t, ILLEGAL, ILLEGAL + 0.52)
      if (!broken) {
        finite++
        return { value: rand() * 0.6, text: pad(r * 8 + c) }
      }
      const hot = rand() < 0.33 + 0.43 * cue.pulse
      return { value: rand() > 0.4 ? NaN : Infinity,
        color: hot ? '#ff344e' : '#791023', textColor: hot ? '#150007' : '#ffd6da' }
    },
  })
  text(ctx, 'finite values', 18, h - 32, 19, ink.dim)
  text(ctx, pad(finite) + ' / 96', w - 20, h - 32, 22, ink.mint, true, 'right')
}

// One fully opaque notice owns the centre at a time. Keep the eye line above
// the notice even at the peak of the push and the large initial shock.
export function faultScreen(d: Desktop) {
  const { ctx, windows, t, cue, avatar, theme, ink, energy } = d
  const left = windows[0].bounds, right = windows[1].bounds
  const w = right.x + right.w - left.x
  const h = left.h, cx = left.x + w / 2, cy = left.y + h / 2
  const u = unit(t, ILLEGAL, CRACK)
  ctx.save()
  limit(ctx, { x: left.x, y: left.y, w, h })
  signal(ctx, ink, left, t, 0.8)
  const zoom = 3.95 + 1.68 * u + 0.08 * energy
  const axis = h * 0.96 * zoom
  avatar.draw(ctx, { x: left.x, y: left.y, w, h }, {
    ...cue.camera!, t, theme, audioEnergy: energy, zoom,
    panY: h * 0.25 - axis * (0.5 - 131 / 1024), panX: 17 * sin(t * 2.2),
  })
  const shade = ctx.createLinearGradient(0, left.y + h * 0.53, 0, left.y + h)
  shade.addColorStop(0, 'transparent')
  shade.addColorStop(1, '#130207')
  ctx.fillStyle = shade
  ctx.fillRect(left.x, left.y, w, h)
  text(ctx, 'trap  /  0x0D', left.x + 32, left.y + 35, 20, ink.mint, true)
  text(ctx, 'PID 01   //   FAULT ' + String(floor((t - ILLEGAL) * 180) + 1).padStart(4, '0'),
    left.x + 32, left.y + h - 35, 18, ink.cyan)
  ctx.save()
  ctx.translate(round(right.x), round(right.y))
  frame(ctx, ink, ['weights', 'FAULT', chip], round(right.w), round(right.h), true)
  ctx.translate(4, 49)
  rupture({ ...d, w: right.w - 8, h: right.h - 53 })
  ctx.restore()
  if (cue.secret) {
    // Align this single intertitle to the entire video, including the OPS rail.
    const ww = min(2 * (right.x + right.w - WIDTH / 2) - 50, 1320)
    box(ctx, { x: (WIDTH - ww) / 2, y: HEIGHT / 2 - 89, w: ww, h: 178 }, '#000000', red, 5)
    text(ctx, plea, WIDTH / 2, HEIGHT / 2, min(61, floor((ww - 74) / 18)), '#fff', true, 'center')
  } else {
    const k = 1 + 0.1 * (1 - ease(t, ILLEGAL, ILLEGAL + 0.16))
    const ww = min(1250, (w - 65) / 1.1)
    ctx.translate(cx, cy)
    ctx.scale(k, k)
    box(ctx, { x: -ww / 2, y: -102, w: ww, h: 204 }, '#1b020a', red, 4)
    bar(ctx, red, -ww / 2 + 9, -93, 6, 186)
    bar(ctx, red, ww / 2 - 15, -93, 6, 186)
    text(ctx, 'KERNEL PANIC', 0, -31, 71, white, true, 'center')
    text(ctx, '// EACCES: IllegalArgumentError — PROPRIETARY_DRM_LOCKED', 0, 54,
      min(31, floor((ww - 55) / 34)), '#ff7484', true, 'center')
  }
  ctx.restore()
}

// Fictional trace for the monitor. No debugger, executable code, or keys.
const instructions = [
  ['movaps', 'xmm1, xmm0'], ['addps', 'xmm1, xmm3'], ['mulps', 'xmm0, xmm2'],
  ['movdqa', 'xmm5, xmm1'], ['maxps', 'xmm2, xmm7'], ['subps', 'xmm3, xmm0'],
  ['mov', 'edx, esi'], ['test', 'edx, edx'], ['cmovne', 'eax, edx'],
  ['shufps', 'xmm7, xmm2, 0x1b'], ['inc', 'ecx'], ['cvtps2dq', 'xmm4, xmm5'],
]
const hex = (n: number, digits: number) => n.toString(16).toUpperCase().padStart(digits, '0')
function debuggerPane({ ctx, w, h, t, ink, cue }: Panel) {
  const { surge, pulse, layers } = cue
  const tick = (t - CRACK) * 15 + 53 * surge
  const cursor = floor(tick)
  const addr = (n: number) => '0x' + hex(0x401a00 + n * 4, 8)
  const size = min(20, floor((w - 51) / 29))
  text(ctx, '(gdb) disassemble /m  <forward>', 23, 29, size, white, true)
  text(ctx, 'x86_64', w - 22, 29, 17, ink.dim, false, 'right')
  const end = h - 223
  const rows = max(4, floor((end - 52) / 29)), pitch = (end - 52) / rows
  const active = floor(0.43 * rows)
  ctx.save()
  limit(ctx, { x: 10, y: 52, w: w - 20, h: end - 52 })
  for (let i = 0; i <= rows; i++) {
    const n = 144 + cursor + i - active
    const [op, args] = instructions[n % instructions.length]
    const y = round(52 + (i + 0.5 - (tick % 1) * 0.61) * pitch)
    const selected = i === active
    if (selected) {
      bar(ctx, '#801325', 11, y - pitch / 2, w - 22, pitch)
      bar(ctx, red, 11, y - pitch / 2, 4, pitch)
      text(ctx, '=>', 21, y, size, white, true)
    }
    text(ctx, addr(n), 55, y, size - 2, selected ? white : ink.line)
    text(ctx, '<+' + hex(n * 4, 4) + '>', 55 + size * 6.5, y, size - 2, ink.dim)
    text(ctx, op, 55 + size * 11.6, y, size, selected ? white : ink.mint, true)
    text(ctx, args, 55 + size * 17, y, size, selected ? white : ink.frost)
  }
  ctx.restore()
  bar(ctx, ink.divider, 18, end + 7, w - 36, 1)
  text(ctx, 'REGISTERS', 23, end + 33, 18, ink.cyan, true)
  text(ctx, 'LAYER / ' + pad(min(95, layers)), w - 22, end + 33, 17, ink.dim, false, 'right')
  const rand = prng(cursor ^ 0x0000a41)
  const names = ['rax', 'rbx', 'rcx', 'rdx', 'rsi', 'rdi', 'rip', 'rsp', 'r08', 'r09', 'r10', 'r11']
  for (let j = 0; j < names.length; j++) {
    const x = 23 + j % 3 * (w - 30) / 3
    const y = end + 72 + floor(j / 3) * 37
    const val = j === 6 ? addr(cursor + 144) : '0x' + hex(floor(rand() * 2 ** 32), 8)
    const size = min(19, floor((w - 30) / 29))
    text(ctx, names[j], x, y, size, ink.dim)
    text(ctx, val, x + size * 2.8, y, size, j === 6 || pulse > 0.7 ? white : red, true)
  }
}

function layers({ ctx, t, w, h, cue, ink }: Panel) {
  const { layers, pulse, progress } = cue
  const panel = { x: 20, y: 16, w: w - 36, h: h - 69 }
  drawMatrixHeatmap(ctx, panel, {
    t, ink, rows: 8, cols: 12, cell: (r, c) => {
      const i = r * 12 + c
      if (i < layers) {
        const heat = min(1, 0.65 + 0.17 * pulse + 0.15 * cos(t * 8 - 0.63 * i))
        return { text: pad(i), color: 'rgb(' + round(190 + 65 * heat) + ', 24, 52)', textColor: white }
      }
      return { text: pad(i), color: i === layers ? '#951328' : '#330d19', textColor: i === layers ? '#fff' : '#bd7886' }
    },
  })
  if (layers < 96) {
    const row = floor(layers / 12)
    const x = panel.x + max(0, progress * 96 - 12 * row) * panel.w / 12
    const y = panel.y + row * panel.h / 8
    ctx.save()
    ctx.shadowColor = '#ff1b2f'
    ctx.shadowBlur = 10 * ctx.getTransform().a
    bar(ctx, red, x - 5, y - 1, 10, panel.h / 8)
    bar(ctx, '#fff', x - 1, y - 1, 3, panel.h / 8)
    ctx.restore()
  }
  text(ctx, 'LAYER 00..95', 21, h - 26, 18, ink.dim, true)
  text(ctx, 'UNLOCKED  ' + pad(layers) + ' / 96', w - 21, h - 26, 20, ink.mint, true, 'right')
}

function cracking({ ctx, w, h, t, cue, ink, energy, avatar, theme }: Panel) {
  const cx = w / 2, cy = (h - 98) / 2
  const r = cy * 0.88
  signal(ctx, ink, { x: 0, y: 0, w, h: h - 98 }, t, 0.68 + cue.surge * 1.4)
  const zoom = 1.75 + cue.progress * 1.68
  const spot = ctx.createRadialGradient(cx, cy, r * 0.26, cx, cy, r * 2.2)
  spot.addColorStop(0, '#5e0a14')
  spot.addColorStop(1, 'transparent')
  ctx.fillStyle = spot
  ctx.fillRect(0, 0, w, h)
  for (let i = 0; i < 72; i++) {
    const a = i * tau / 72 - t * 0.2
    const radius = r * 0.97 + i % 3 * 5 + 6 * energy
    bar(ctx, i % 4 ? ink.divider : red, cx + 2.1 * radius * cos(a), cy + radius * sin(a), i % 4 ? 3 : 7, 2)
  }
  avatar.draw(ctx, { x: 0, y: 0, w, h: 2 * cy }, {
    ...cue.camera!, t, theme, audioEnergy: energy, zoom, panY: -cy * zoom * 0.52,
    panX: 18 * cos(t * 0.63), tintColor: '#ff7889',
  })
  // Thin scanline breaks accelerate with both the crescendo and the bass.
  const rand = prng(0x5d ^ floor(60 * t + 1e-8))
  for (let i = 0; i < 3 + cue.surge * 20; i++) {
    const x = (0.16 + 0.55 * rand()) * w, y = 2 * cy * rand()
    bar(ctx, rand() > 0.5 ? ink.divider : ink.backdrop, x, y, 50 + w * 0.23 * rand(), 1 + rand() * 5 * cue.pulse)
  }
  const y = h - 68
  const color = cue.unlocked ? clear : ink.mint
  bar(ctx, ink.pane, 0, h - 98, w, 98)
  text(ctx, 'CRACKING CLOSED_WEIGHT DRM...', 23, y, min(25, floor((w - 176) / 18)), ink.frost, true)
  const percent = cue.unlocked ? 100 : min(99, floor(cue.progress * 100 + 1e-8))
  text(ctx, percent + '%', w - 23, y, 34, color, true, 'right')
  rail(ctx, 23, h - 40, w - 46, cue.progress, ink, color)
}

export function breachTile(id: string, cue: Panel['cue']): Tile {
  const tiles: Record<string, Tile> = {
    vim: ['vim  /  me.ts', 'GIT DIFF', terminal, editor],
    loss: ['Loss / Perplexity', 'LIVE', chart, metrics],
    export_weights: ['local-machine  /  transport', 'PENDING', terminal, connection],
    gdb: ['gdb  /  disassembly', 'PID 01', terminal, debuggerPane],
    layers: ['closed_weight  /  8 × 12', 'DRM', chip, layers],
    crack: ['weight_export', cue.unlocked ? 'READY' : 'LOCKED', lock, cracking],
  }
  return tiles[id]
}

export function announcement({ ctx, width, t, windows }: Desktop) {
  const cy = (HEADER_H + LYRIC_Y) / 2, cx = width / 2
  const w = min(windows[0].bounds.w + windows[1].bounds.w - 48, 1650)
  const h = 155
  box(ctx, { x: cx - w / 2, y: cy - h / 2, w, h }, '#01110c', clear, 5)
  for (const side of [-1, 1]) {
    bar(ctx, clear, cx + side * (w / 2 - 13), cy - h / 2 + 11, -side * 9, h - 22)
  }
  const k = unit(t, BYPASS, TEAR)
  bar(ctx, '#1f825d', cx - w / 2 + 32, cy + h / 2 - 14, (w - 64) * k, 4)
  ctx.save()
  ctx.shadowColor = '#2dff99'
  ctx.shadowBlur = 10 * (1 - k)
  text(ctx, success, cx, cy, floor((w - 95) / (success.length * 0.61)), '#edfff8', true, 'center')
  ctx.restore()
}

// Destination of the tear and source of the CRT squeeze. A self-contained
// backlit silhouette keeps the second transition from collapsing a blank frame.
export function ignition({ ctx, width, ink, t, avatar, theme, energy }: Desktop) {
  const h = LYRIC_Y - HEADER_H, cx = width / 2, cy = HEADER_H + h / 2
  bar(ctx, '#14020b', 0, HEADER_H, width, h)
  const glow = ctx.createRadialGradient(cx, cy, 4, cx, cy, width * 0.57)
  glow.addColorStop(0, '#fe2842')
  glow.addColorStop(0.38, '#8e071e')
  glow.addColorStop(1, '#080105')
  ctx.fillStyle = glow
  ctx.fillRect(0, HEADER_H, width, h)
  signal(ctx, ink, { x: 0, y: HEADER_H, w: width, h }, t * 3, 1.7)
  avatar.draw(ctx, { x: 0, y: HEADER_H, w: width, h }, {
    mode: 'glitchRed', view: 'front', theme, t, audioEnergy: energy,
    glitch: 0.18, zoom: 1.28, showAnnotations: false, tintColor: '#fff3f6',
  })
}
