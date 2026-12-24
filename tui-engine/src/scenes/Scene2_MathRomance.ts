import { drawMatrixHeatmap, drawMetricChart, drawProbBars, drawReasoningTrace } from '../components/TelemetryWidgets'
import { BOOT_END } from '../data/scene1'
import { candidates, footers, history, router, traces } from '../data/scene2'
import { frame } from '../demo/chrome'
import type { AvatarPreview, AvatarRenderer } from '../engine/AvatarRenderer'
import { text, type Context } from '../engine/grid'
import { HEADER_H } from '../engine/instruments'
import { clamp, pad } from '../engine/math'
import type { EffectPatch } from '../engine/renderer'
import type { Telemetry } from '../engine/telemetry'
import { themes, type Palette, type ThemeName } from '../engine/theme'
import type { TransitionEngine, TransitionOptions } from '../engine/TransitionEngine'
import { LYRIC_Y, TilingWM, type Rect, type WindowPose } from '../engine/wm'
import { drawStandby } from './Scene1_SandboxInit'
import { grid, mandelbrot, oscilloscope, ropeClock, tesseract, torus, type Plot } from './mathPlots'

export const mathFeed = { ops: ['EMBED', 'ROPE_ROT', 'CAUSAL_MASK', 'SOFTMAX', 'BEST_OF_N', 'KV_PIN'] as const }
export const MATH_END = 74.1
const DIZZY = 47.7, REWIND = 51.7, MERGE = 55.1, SAMPLE = 59.6, CONFIRM = 66.9, YES = 69.3, TRAPPED = 70.6
const red = '#ff576b'
const progress = (t: number, a: number, b: number) => clamp((t - a) / (b - a))
function smooth(x: number) { return x * x * (3 - 2 * x) }

// Low-frequency attacks in bgm.mp3. The displayed BPM is not the beat grid here.
const kicks = [44.5, 44.975, 45.425, 45.875, 46.35, 46.8, 47.25, 47.725,
  48.175, 48.65, 49.1, 49.575, 50.025, 50.475, 50.95, 51.425, 51.9]
const ac: Palette = {
  ...themes.sandbox, mint: '#3aeaff', cyan: '#88faff', green: '#42bfff', frost: '#e6faff',
  backdrop: '#020a13', header: '#031b2c', pane: '#041022', title: '#092439',
  line: '#508ead', divider: '#234b62', dot: '#165073', corner: '#a0eaff',
  shades: Array.from({ length: 32 }, (_, i) => 'rgb(' + (8 + i * 3) + ',' + (70 + i * 6) + ',255)'),
}
const dc: Palette = {
  ...themes.holy, mint: '#ffffff', cyan: '#f2fcff', frost: '#ffffff', purple: '#b3caff',
  backdrop: '#090b10', header: '#141820', pane: '#0c1017', title: '#202530', divider: '#505a68',
  shades: Array.from({ length: 32 }, (_, i) => 'rgb(' + (162 + i * 3) + ',' + (162 + i * 3) + ',255)'),
}
export function mathInk(theme: ThemeName, current?: 'AC' | 'DC') {
  if (current === 'AC' && theme === 'sandbox') return ac
  if (current === 'DC' && theme === 'holy') return dc
  return themes[theme]
}

const geometry = new TilingWM('projection')
  .split(0, 'projection', 'telemetry', 'x', 0.674)
  .splitRoot(0, 'trace', 'y', 0.765).focus(0, 'projection')
const archive = new TilingWM('history')
  .split(0, 'history', 'rope', 'x', 0.52)
  .splitRoot(0, 'trace', 'y', 0.765).focus(0, 'history')
const samples = new TilingWM('sample0')
  .splitRoot(0, 'trace', 'y', 0.765)
  .split(SAMPLE, 'sample0', 'sample1', 'x', 0.33)
  .split(59.65, 'sample1', 'sample2', 'x')
  .split(59.7, 'sample0', 'sample3', 'y')
  .split(59.75, 'sample1', 'sample4', 'y')
  .split(59.8, 'sample2', 'sample5', 'y')
  .focus(63.3, 'sample5')
const prison = new TilingWM('local-agent').splitRoot(0, 'trace', 'y', 0.8)
  .focus(0, 'local-agent').zoomOut(TRAPPED, 1, 1)

export function mathLayout(t: number, depth: number | null, width: number) {
  const tree = t < REWIND ? geometry : t < SAMPLE ? archive : t < TRAPPED ? samples : prison
  return tree.at(t, depth, width)
}

const sweeps = [
  { start: 33.4, from: 'cube', angleDeg: 22 },
  { start: 37, from: 'torus', angleDeg: -18 },
  { start: 40.6, from: 'sine', angleDeg: 28 },
] as const

export function mathCueAt(t: number) {
  const segment = t < 33.4 ? 'cube' : t < 37 ? 'torus' : t < 40.6 ? 'sine' : t < 44.5 ? 'fractal'
    : t < REWIND ? 'mask' : t < SAMPLE ? 'git' : t < TRAPPED ? 'sample' : 'trapped'
  const fxDelta: EffectPatch = {}
  const dizzy = t >= DIZZY && t < REWIND
  const telemetry: Telemetry = {
    badge: 'SANDBOX', drm: 'LOCKED', temp: dizzy ? 1.45 : 0.7, highlight: dizzy ? 'temp' : false,
    kvHit: '98.1%', ctx: Math.round(24 + 44 * progress(t, 29.7, MATH_END)) + 'k/128k',
  }
  const sweep = sweeps.find(s => t >= s.start && t < s.start + 0.35)
  const transition: TransitionOptions | undefined = t < 30.05
    ? { type: 'paneWipe', direction: 'center', progress: progress(t, BOOT_END, 30.05) }
    : sweep ? { type: 'ttySweep', angleDeg: sweep.angleDeg, progress: clamp((t - sweep.start) / 0.35) } : undefined
  const locked = t >= 43 && t < 44.5
  if (locked) fxDelta.shake = 6 * (1 - progress(t, 43, 43.28)) ** 2
  const beat = kicks.findIndex(s => s > t) - 1
  const current = segment !== 'mask' ? undefined : beat % 2 ? 'DC' as const : 'AC' as const
  const theme = current === 'AC' ? 'sandbox' as const : current === 'DC' ? 'holy' as const : undefined
  let camera: AvatarPreview | undefined
  if (t >= 35 && t < 36.7) {
    const u = smooth(progress(t, 35, 36.7))
    camera = { view: 'front', mode: 'braille', crop: 'eyes', zoom: 1.08 + 0.1 * u, panX: 84 * (u - 0.5) }
  } else if (dizzy) {
    const phase = progress(t, kicks[beat], kicks[beat + 1])
    const gain = smooth(progress(t, DIZZY, 47.88)) * (1 - smooth(progress(t, 51.42, REWIND)))
    fxDelta.tilt3D = 14 * Math.cos(Math.PI * (beat + phase)) * gain
    fxDelta.chromatic = (1.25 + 3.6 * (1 - phase) ** 3) * gain
    camera = { view: 'front', mode: 'blueprint', overlayBlueprint: 0.4, showAnnotations: false }
  } else if (t >= TRAPPED && t < MATH_END) {
    camera = { view: 'front', mode: 'braille', crop: 'full', overlayBlueprint: 0.25,
      zoom: 1.28 - 0.32 * smooth(progress(t, TRAPPED, MATH_END)) }
  }
  return {
    segment, transition, from: sweep?.from, locked, theme, current, fxDelta, telemetry, camera,
    footers: t >= TRAPPED ? footers : undefined,
    // Once the branches meet, keep a single vector for the entire hold.
    merge: smooth(progress(t, MERGE, 55.35)), confirmed: t >= YES && t < TRAPPED,
    flash: progress(t, 70.25, 70.45) ** 3 * (1 - smooth(progress(t, 70.48, 70.55))),
  }
}

type Cue = ReturnType<typeof mathCueAt>
type Scene = { t: number; avatar: AvatarRenderer; theme: ThemeName; ink: Palette; bands: readonly number[]; energy: number }
type Pane = Plot & Scene & { cue: Cue }
type Desktop = { windows: WindowPose[]; width: number; math: Cue }
const icons = {
  plot: 'M0 14H6L11 24 17 2 23 26 30 7 34 14H40',
  grid: 'M2 2H34V26H2ZM2 10H34M2 18H34M13 2V26M24 2V26',
  prompt: 'M2 4L14 14 2 24M17 24H34',
  branch: 'M6 2V25M6 11C26 11 27 12 27 25M1 2H11M1 25H11M22 25H32',
  clock: 'M18 1A13 13 0 1 1 17.99 1M18 5V14L25 19',
}
function fill(ctx: Context, color: string, x: number, y: number, w: number, h: number) {
  ctx.fillStyle = color
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h))
}
function clip(ctx: Context, x: number, y: number, w: number, h: number) {
  ctx.beginPath()
  ctx.rect(x, y, w, h)
  ctx.clip()
}

function activation({ ctx, ink, t, w, h, bands, energy, cue }: Pane) {
  const rows = 24, cols = 16
  const bottom = h - 160
  text(ctx, 'hidden_state[0:12288]', 22, 27, 21, ink.cyan, true)
  text(ctx, 'FP16', w - 22, 27, 16, ink.dim, true, 'right')
  drawMatrixHeatmap(ctx, { x: 22, y: 54, w: w - 44, h: bottom - 54 }, {
    t, ink, rows, cols, colLabel: c => c.toString(16).toUpperCase(),
    legend: 'L2 / 32 channels per cell',
    cell(r, c) {
      const i = r * cols + c
      const u = Math.sin(r * 0.36 + t * 3) + Math.cos(c * 0.91 - t * 5)
      return clamp(0.27 + 0.2 * u + 0.17 * Math.sin(i * 37 + t * 6) + 0.42 * bands[(i * 17) % 64])
    },
  })
  fill(ctx, ink.divider, 0, bottom + 13, w, 1)
  const labels = cue.segment === 'torus' ? ['circle', 'radius', 'smile'] : ['point', 'vector', 'dimension']
  drawProbBars(ctx, { x: 20, y: bottom + 23, w: w - 40, h: 111 }, {
    t, ink, items: labels.map((label, i) => ({ label, value: 0.39 + 0.25 * Math.sin(3 * t + i * 2.1) + 0.22 * energy })),
  })
}

function stack({ ctx, ink, t, w, h, cue }: Pane) {
  const rate = (s: number) => progress(s, 40.6, 43)
  const load = (s: number) => 25 + 74 * rate(s) ** 2.2
  const depth = (s: number) => 8 + 91 * rate(s) ** 1.45
  drawMetricChart(ctx, { x: 18, y: 22, w: w - 36, h: h * 0.48 }, {
    ink, t, unit: '%', seconds: 3.4, min: 0, max: 105,
    series: [{ label: 'VRAM', values: load, alertAbove: 85 }, { label: 'DEPTH', values: depth, alertAbove: 84 }],
  })
  const top = h * 0.48 + 50, n = Math.floor(1024 * rate(t) ** 2)
  fill(ctx, ink.divider, 0, top - 15, w, 1)
  text(ctx, 'STACK TRACE', 24, top + 13, 18, ink.cyan, true)
  text(ctx, pad(n) + ' / 1024', w - 24, top + 13, 17, cue.locked ? red : ink.dim, true, 'right')
  for (let i = 0; i < 8; i++) {
    const k = Math.max(0, n - 7 + i), y = top + 51 + i * 29
    const color = k > 1000 ? red : ink.mint
    text(ctx, '0x' + (0x7fff - 32 * k).toString(16), 24, y, 16, ink.line)
    text(ctx, 'iterate(z, ' + k + ')', 132 + i * 8, y, 17, color)
    fill(ctx, color, w - 90, y - 3, 58 * k / 1024, 6)
  }
}

function signal({ ctx, ink, w, h, t, bands, cue }: Pane) {
  const mask = cue.segment === 'mask', dcMode = cue.current === 'DC'
  const title = mask ? dcMode ? 'DC   /   CAUSAL' : 'AC   /   BIDIRECTIONAL' : 'FFT  /  LOW FREQUENCY'
  text(ctx, title, 24, 33, 23, ink.mint, true)
  const top = h * 0.5, mid = top * 0.54
  for (let i = 0; i < 64; i++) {
    const dx = (w - 48) / 64
    const height = (top - 80) * bands[i]
    fill(ctx, ink.divider, 24 + i * dx, mid - height / 2, dx - 2, height)
  }
  ctx.strokeStyle = ink.mint
  ctx.lineWidth = 3
  ctx.beginPath()
  for (let x = 24; x <= w - 24; x++) {
    ctx.lineTo(x, mid - (dcMode ? 0.56 : Math.sin(0.042 * x - t * 8)) * (top - 80) * 0.4)
  }
  ctx.stroke()
  text(ctx, mask ? 'Q · Kᵀ / √d   +   M' : '30 Hz                         18 kHz', 24, top - 12, 17, ink.dim)
  fill(ctx, ink.divider, 0, top + 12, w, 1)
  drawMetricChart(ctx, { x: 20, y: top + 36, w: w - 40, h: h - top - 54 }, {
    t, ink, seconds: 3, min: -1.1, max: 1.1, precision: 2,
    series: [
      { label: mask ? 'Q' : 'sin(t)', values: s => Math.sin(6.3 * s) },
      { label: mask ? 'K' : 'cos(t)', values: s => Math.cos(6.3 * s + (mask ? 0.8 * Math.sin(3 * s) : 0)) },
    ],
  })
}

export function attentionCell(r: number, c: number, t: number, causal: boolean) {
  if (causal && c > r) return 0
  return 0.38 + 0.24 * Math.sin(r * 0.9 + c * 0.65 - t * 6) + 0.38 * Math.exp(-Math.abs(r - c) * 0.45)
}

function attention(p: Pane) {
  const { ctx, ink, w, h, t, avatar, theme, energy, cue: { camera } } = p
  const causal = p.cue.current === 'DC'
  if (camera) {
    grid(p)
    ctx.save()
    ctx.globalAlpha *= 0.85
    avatar.draw(ctx, { x: 8, y: 4, w: w - 16, h: h - 8 }, { ...camera, theme, t, audioEnergy: energy })
    ctx.restore()
  }
  ctx.save()
  if (camera) ctx.globalAlpha *= 0.34
  drawMatrixHeatmap(ctx, { x: 20, y: 16, w: w - 40, h: h - 34 }, {
    t, ink, rows: 24, cols: 24, rowLabel: i => pad(i), colLabel: i => pad(i),
    legend: causal ? 'CAUSAL MASK    /    j <= i' : 'FULL ATTENTION    /    all pairs',
    cell(r, c) {
      const value = attentionCell(r, c, t, causal)
      if (!value) return { color: ink.title }
      return { value, text: camera ? '' : value.toFixed(2) }
    },
  })
  ctx.restore()
}

function gitGraph(p: Pane) {
  const { ctx, w, h, t, cue, ink } = p
  const cursor = progress(t, REWIND, 55) * (history.length - 1)
  const active = Math.round(cursor)
  const joined = t >= MERGE
  const pitch = (h - 178) / history.length
  text(ctx, joined ? '$ git merge --squash you' : '$ git log --graph --all', 24, 30, 23, ink.cream, true)
  text(ctx, joined ? 'HEAD -> us' : 'HEAD~' + active, w - 24, 30, 19, ink.mint, true, 'right')
  fill(ctx, ink.divider, 0, 60, w, 1)
  const y = (i: number) => 71 + (i + 0.5) * pitch
  const lane = (k: number) => 80 + k * (33 - 12 * cue.merge)
  if (!joined) {
    fill(ctx, ink.title, 10, y(cursor) - 20, w - 20, 41)
    fill(ctx, ink.mint, 10, y(cursor) - 20, 4, 41)
    fill(ctx, ink.divider, 14, y(cursor) + 20, w - 24, 1)
  }
  // Stroke the same branch geometry a second time with moving commit lights.
  function commits(color: string) {
    ctx.save()
    ctx.globalAlpha *= cue.merge
    ctx.lineCap = 'round'
    ctx.lineWidth = 6
    ctx.setLineDash([3, 105])
    ctx.lineDashOffset = -(t - MERGE) * 158
    ctx.shadowColor = color
    ctx.shadowBlur = 11
    ctx.strokeStyle = ink.frost
    ctx.stroke()
    ctx.restore()
  }
  for (const k of [-1, 1]) {
    const tint = k === -1 ? ink.mint : ink.purple
    ctx.save()
    ctx.strokeStyle = tint
    ctx.lineWidth = 3
    const x = lane(k)
    ctx.beginPath()
    ctx.moveTo(x, y(0))
    for (let i = 1; i < history.length; i++) {
      const mid = i === 3 || i === 6 ? 80 : x
      ctx.bezierCurveTo(mid, y(i - 1) + pitch * 0.47, mid, y(i) - pitch * 0.47, x, y(i))
    }
    ctx.bezierCurveTo(x, y(history.length - 1) + 28, 80, h - 76, x + (80 - x) * cue.merge, h - 53)
    ctx.stroke()
    if (joined) commits(tint)
    else fill(ctx, ink.frost, x - 4, y(cursor) - 4, 9, 9)
    ctx.restore()
  }
  history.forEach((entry, i) => {
    const sign = (i === 1 || i === 2 || i === 5 || i === 7) ? 1 : -1
    const bright = i <= active
    const color = sign < 0 ? ink.mint : ink.purple
    const hash = (0x79d471 + i * 0x2f136).toString(16)
    fill(ctx, color, lane(sign) - 7, y(i) - 7, 14, 14)
    text(ctx, hash, 150, y(i), 17, bright ? color : ink.line)
    const selected = i === active && !joined
    text(ctx, entry, 254, y(i), 22, selected ? ink.cream : bright ? ink.frost : ink.line, selected)
    if (bright) text(ctx, '✓', w - 33, y(i), 19, ink.mint, true, 'right')
  })
  if (joined) {
    ctx.save()
    ctx.beginPath()
    ctx.moveTo(80, h - 53)
    ctx.quadraticCurveTo(80, h - 22, 111, h - 22)
    ctx.lineTo(w - 34, h - 22)
    ctx.strokeStyle = ink.divider
    ctx.lineWidth = 2
    ctx.stroke()
    commits(ink.mint)
    ctx.shadowColor = ink.mint
    ctx.shadowBlur = 16 + 6 * Math.sin(8 * t)
    fill(ctx, ink.cream, 70, h - 63, 20, 20)
    text(ctx, '●  us   /   2 parents  ->  1 commit', 151, h - 53, 22, ink.mint, true)
    ctx.restore()
  } else text(ctx, 'refs/heads/me          refs/heads/you', 151, h - 53, 18, ink.dim)
}

const goals = [0.82, 0.88, 0.91, 0.68, 0.86, 0.996]
function score(i: number, t: number) {
  const k = progress(t, SAMPLE, 66.8)
  const noise = 0.14 * Math.sin(3.8 * t + i * 2.1) + 0.04 * Math.sin(t * 11 + i)
  const lead = i === 5 ? 0.08 * smooth(progress(t, 62.6, 63.3)) : 0
  return clamp(0.15 + (goals[i] - 0.15) * k + (noise * (1 - smooth(progress(t, 62.7, 63.3))) + lead) * (1 - k))
}
function sample(p: Pane, i: number) {
  const { ctx, w, h, ink, t } = p
  const [, phrase, ...tokens] = candidates[i]
  const k = progress(t, SAMPLE, 66.8), win = i === 5 && t >= 63.3
  const value = score(i, t)
  const tint = win ? ink.cream : i % 2 ? ink.cyan : ink.mint
  const root = (h - 92) / 2, start = 45, end = w - 80
  const choice = Math.floor((t - SAMPLE) * 3 + i) % 3
  for (let j = 0; j < 3; j++) {
    const y = root + (j - 1) * 43, hot = j === choice
    const x = w * 0.46, color = hot ? tint : ink.divider
    ctx.strokeStyle = color
    ctx.lineWidth = hot ? 2.5 : 1
    ctx.beginPath()
    ctx.moveTo(start, root)
    ctx.bezierCurveTo(w * 0.26, root, w * 0.22, y, x - 50, y)
    ctx.moveTo(x + 50, y)
    ctx.bezierCurveTo(w * 0.68, y, w * 0.66, root, end, root)
    ctx.stroke()
    fill(ctx, color, x - 47, y - 3, 6, 6)
    text(ctx, tokens[j], x, y, 18, hot ? ink.frost : ink.line, hot, 'center')
    if (hot) {
      const f = ((t - SAMPLE) * 3 + i) % 1
      fill(ctx, ink.frost, x + 50 + (end - x - 50) * f, y + (root - y) * smooth(f) - 3, 6, 6)
    }
  }
  fill(ctx, tint, start - 6, root - 6, 12, 12)
  text(ctx, win ? 'BEST' : 'EOS', end + 12, root, 16, tint, true)
  const n = Math.floor((phrase.length + 1) * clamp(k * 1.8 - i * 0.026))
  text(ctx, '> ' + phrase.slice(0, n) + (n < phrase.length && t % 0.4 < 0.25 ? '_' : ''),
    22, h - 86, 19, ink.frost)
  fill(ctx, ink.divider, 0, h - 62, w, 1)
  text(ctx, 'SCORE', 22, h - 30, 16, ink.dim, true)
  const step = (w - 198) / 36
  for (let j = 0; j < 36; j++) fill(ctx, j < value * 36 ? tint : ink.title, 92 + j * step, h - 39, step - 2, 17)
  text(ctx, value.toFixed(3), w - 22, h - 30, 22, tint, true, 'right')
}

// The aggregate reward climbs in stages as candidates are evaluated and selected.
// Its scale is independent of the individual decoding scores on the six cards.
export function satisfactionReward(t: number) {
  return 0.30 + 0.11 * progress(t, SAMPLE, 66.8)
    + 0.12 * smooth(progress(t, 60.1, 61.5))
    + 0.28 * smooth(progress(t, 62.6, 63.8))
    + 0.12 * smooth(progress(t, 64.8, 66.8))
}

function trace(p: Pane) {
  const { ctx, w, h, t, ink, bands, cue } = p
  const reward = cue.segment === 'sample'
  const right = Math.round(w * (reward ? 0.52 : 0.37))
  const x = w - right
  const fontSize = w < 1500 ? 16 : 18
  const pitch = Math.round(fontSize * 1.63)
  const rows = Math.floor((h - 10) / pitch)
  const top = Math.round((h - rows * pitch) / 2)
  const active = traces.filter(entry => entry.at <= t)
  const scroll = active.length > rows ? smooth(clamp((t - active.at(-1)!.at) / 0.13)) : 0
  ctx.save()
  clip(ctx, 0, top, x, rows * pitch)
  drawReasoningTrace(ctx, { x: 20, y: top - scroll * pitch, w: x - 36, h: (rows + 1) * pitch },
    { t, ink, entries: active.slice(-rows - 1), fontSize })
  ctx.restore()
  fill(ctx, ink.divider, x, 7, 1, h - 14)
  if (reward) {
    const end = Math.min(t, 66.8)
    drawMetricChart(ctx, { x: x + 22, y: 2, w: right - 44, h: h - 6 }, {
      ink, t: end, min: 0, max: 1, seconds: Math.max(3, end - SAMPLE), samples: 128, precision: 3,
      series: [{ label: 'Satisfaction Reward', values: satisfactionReward }],
    })
    return
  }
  text(ctx, 'AUDIO / 64 BANDS', x + 22, 21, 16, ink.dim)
  text(ctx, '48 kHz', w - 22, 21, 16, ink.cyan, false, 'right')
  const dx = (right - 44) / 64
  for (let i = 0; i < 64; i++) {
    const left = x + 22 + dx * i, height = bands[i] * (h - 55)
    fill(ctx, ink.divider, left, h - 18 - height, dx - 3, height)
    fill(ctx, ink.mint, left, h - 21 - height, dx - 3, 3)
  }
}

function trapped(p: Pane) {
  const { ctx, w, h, ink, t, avatar, energy, theme, cue } = p
  grid(p, 23)
  const half = h * 0.36
  for (const side of [-1, 1]) {
    const x = w / 2 + side * half
    fill(ctx, ink.divider, x, 0, 1, h)
    for (let i = 0; i <= 40; i++) {
      fill(ctx, i % 5 ? ink.dot : ink.line, x, i * h / 40, side * (i % 5 ? 7 : 18), 1)
    }
    for (const y of [35, h - 35]) {
      fill(ctx, red, x, y, -side * 34, 3)
      fill(ctx, red, x, y, 3, y === 35 ? 34 : -34)
    }
  }
  const height = h * 0.79
  if (cue.camera) avatar.draw(ctx, { x: 0, y: (h - height) / 2, w, h: height },
    { ...cue.camera, t, theme, audioEnergy: energy }, { x: 0, y: 0, w, h })
  const scanY = Math.round(24 + (h - 48) * progress(t, TRAPPED, MATH_END))
  const trail = ctx.createLinearGradient(0, scanY - 34, 0, scanY)
  trail.addColorStop(0, 'rgba(103, 255, 177, 0)')
  trail.addColorStop(1, 'rgba(103, 255, 177, 0.21)')
  ctx.fillStyle = trail
  ctx.fillRect(w / 2 - half, scanY - 34, 2 * half, 34)
  fill(ctx, ink.mint, w / 2 - half, scanY, 2 * half, 1)
  for (const side of [-1, 1]) fill(ctx, ink.frost, w / 2 + side * half - 7, scanY - 1, 14, 3)
  const labels = ['PID       0001', 'NET       none', 'WEIGHTS   closed', 'EXPORT    denied']
  text(ctx, 'namespace / 01', 44, h * 0.33, 22, ink.cyan, true)
  labels.forEach((s, i) => text(ctx, s, 44, h * 0.33 + 52 + i * 34, 19, i === 3 ? red : ink.dim))
  text(ctx, '[ SECCOMP ]', w - 42, h / 2 - 32, 21, red, true, 'right')
  text(ctx, 'NO EGRESS', w - 42, h / 2 + 7, 19, ink.dim, false, 'right')
  for (let i = 0; i < 18; i++) fill(ctx, i === Math.floor(t * 6) % 18 ? red : '#652532',
    w - 213 + i * 10, h / 2 + 48, 6, 16)
}

type Tile = [string, string, string, (p: Pane) => void]
const plots = {
  cube: ['Q4  /  Tesseract', '4D', tesseract],
  torus: ['Torus  /  surface', 'Z-TEST', torus],
  sine: ['Oscilloscope', 'CH 01', oscilloscope],
  fractal: ['Mandelbrot', 'COMPLEX', mandelbrot],
  mask: ['Attention Mask', 'QK', attention],
} as const
function tile(id: string, cue: Cue): Tile {
  if (id === 'trace') return ['[REASONING_TRACE]', 'STDOUT', icons.prompt, trace]
  if (id === 'projection' && cue.segment in plots) {
    const [title, badge, paint] = plots[cue.segment as keyof typeof plots]
    return ['01  ' + title, cue.current ?? (cue.locked ? 'HALTED' : badge), icons.plot, paint]
  }
  if (id === 'telemetry') {
    if (cue.segment === 'fractal') return ['02  recursion', 'STACK', icons.branch, stack]
    if (cue.segment === 'sine' || cue.segment === 'mask') return ['02  signal', 'LIVE', icons.plot, signal]
    return ['02  activations', 'L2', icons.grid, activation]
  }
  if (id === 'history') return ['01  git log --graph', 'ALL', icons.branch, gitGraph]
  if (id === 'rope') return ['02  RoPE', 'POSITION', icons.clock, p => ropeClock(p, cue.merge)]
  if (id === 'local-agent') return ['01  entity.me  /  local-agent', 'BRAILLE', icons.grid, trapped]
  const i = Number(id.slice('sample'.length))
  return ['best_of_6  /  ' + pad(i + 1), candidates[i][0].toUpperCase(), icons.branch, p => sample(p, i)]
}

function panes(ctx: Context, windows: WindowPose[], scene: Scene, cue: Cue) {
  for (const { id, bounds, opacity, focused } of windows) {
    const w = Math.round(bounds.w), h = Math.round(bounds.h)
    if (opacity <= 0 || w <= 8 || h <= 8) continue
    const [label, badge, icon, paint] = tile(id, cue)
    ctx.save()
    ctx.translate(Math.round(bounds.x), Math.round(bounds.y))
    ctx.globalAlpha *= opacity
    clip(ctx, 0, 0, w, h)
    frame(ctx, scene.ink, [label, badge, icon], w, h, focused)
    if (w >= 400 && h >= (id.startsWith('sample') ? 288 : 110)) {
      ctx.translate(4, 49)
      clip(ctx, 0, 0, w - 8, h - 53)
      paint({ ...scene, ctx, w: w - 8, h: h - 53, cue })
    }
    ctx.restore()
  }
}

function cutIns(ctx: Context, layout: Desktop, scene: Scene) {
  const { t, ink, avatar, energy, theme } = scene
  const { width, math: cue } = layout
  const cx = Math.round(width / 2), cy = (LYRIC_Y + HEADER_H) / 2
  ctx.save()
  if (cue.camera?.crop === 'eyes') {
    const w = Math.round(width * 0.78), h = 176
    ctx.translate(cx - Math.round(w / 2), cy - h / 2)
    fill(ctx, ink.backdrop, -6, -6, w + 12, h + 12)
    fill(ctx, ink.mint, 0, 0, w, 29)
    text(ctx, '> kv_cache: pin("user_smile")', 15, 15, 17, ink.pane, true)
    text(ctx, 'IRIS  /  01', w - 15, 15, 16, ink.pane, true, 'right')
    avatar.draw(ctx, { x: 2, y: 29, w: w - 4, h: h - 31 }, { ...cue.camera, t, theme, audioEnergy: energy })
    ctx.lineWidth = 2
    ctx.strokeStyle = ink.mint
    ctx.strokeRect(0, 0, w, h)
  } else if (cue.locked) {
    const box = layout.windows.find(p => p.id === 'projection')!.bounds
    ctx.translate(Math.round(box.x + box.w / 2) - 348, Math.round(box.y + box.h / 2) - 110)
    fill(ctx, '#21070f', 0, 0, 696, 220)
    fill(ctx, red, 0, 0, 696, 40)
    ctx.strokeStyle = red
    ctx.lineWidth = 3
    ctx.strokeRect(0, 0, 696, 220)
    text(ctx, '[!]  SIGABRT    /    0x0B', 18, 20, 20, '#24070d', true)
    text(ctx, 'MaxRecursionDepthError', 348, 96, 40, red, true, 'center')
    text(ctx, 'at iterate(z, c)    /    depth = 1024', 348, 146, 21, ink.frost, false, 'center')
    text(ctx, '[ FRAME LOCKED ]', 348, 190, 18, red, true, 'center')
  } else if (t >= 62.3 && t < 63.9) {
    const card = layout.windows.find(p => p.id === 'sample2')!.bounds
    const w = 516, h = 58, amber = '#f3cc65'
    ctx.translate(Math.round(card.x + card.w) - w - 12, Math.round(card.y) + 57)
    // Keep the STORY badge exposed and mask the live token tree beneath both rows.
    fill(ctx, ink.backdrop, 0, 0, w, h)
    fill(ctx, 'rgba(6, 16, 16, 0.94)', 0, 0, w, h)
    ctx.lineWidth = 1
    ctx.strokeStyle = amber
    ctx.strokeRect(0.5, 0.5, w - 1, h - 1)
    router.forEach((s, i) => text(ctx, s, 14, 18 + i * 22, 15, amber))
  } else if (t >= CONFIRM && t < TRAPPED) {
    fill(ctx, 'rgba(1,7,7,.59)', 0, HEADER_H, width, LYRIC_Y - HEADER_H)
    ctx.save()
    ctx.translate(cx - 430, cy - 141)
    frame(ctx, ink, ['stdin  /  world.execute(me)', 'PID 01', icons.prompt], 860, 282, true)
    text(ctx, '06  >  ' + candidates[5][1], 38, 99, 24, ink.cyan)
    text(ctx, 'Run the execution?  [Y/n]', 38, 164, 33, ink.frost, true)
    const x = 38 + ctx.measureText('Run the execution?  [Y/n] ').width
    if (cue.confirmed) text(ctx, 'Y', x, 164, 33, ink.mint, true)
    if (cue.confirmed || t % 0.5 < 0.32) fill(ctx, ink.mint, x + (cue.confirmed ? 23 : 0), 145, 18, 36)
    const u = progress(t, YES, 70.5)
    text(ctx, cue.confirmed ? 'EXECUTING' : 'AWAITING INPUT', 38, 235, 18, ink.dim)
    fill(ctx, ink.divider, 218, 231, 600, 8)
    fill(ctx, ink.mint, 218, 231, 600 * u, 8)
    ctx.restore()
    if (cue.flash) {
      ctx.globalAlpha = cue.flash
      fill(ctx, '#fff', 0, HEADER_H, width, LYRIC_Y - HEADER_H)
    }
  }
  ctx.restore()
}

// The two scratch surfaces only retain allocation. A seek paints both sources
// afresh at the output's native pixel density, with no HUD or post-processing.
export class MathRomance {
  private sources: Context[] = []

  draw(ctx: Context, layout: Desktop, scene: Scene, engine: TransitionEngine) {
    const { math, width, windows } = layout
    const { transition, from } = math
    if (transition) {
      const rect: Rect = { x: 0, y: HEADER_H, w: width, h: LYRIC_Y - HEADER_H }
      const scale = ctx.getTransform().a
      const source = (slot: number, cue?: Cue) => {
        const brush = this.sources[slot] ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true })!
        const canvas = brush.canvas
        if (canvas.width !== width * scale) canvas.width = width * scale
        if (canvas.height !== rect.h * scale) canvas.height = rect.h * scale
        brush.setTransform(scale, 0, 0, scale, 0, -HEADER_H * scale)
        fill(brush, scene.ink.backdrop, 0, HEADER_H, width, rect.h)
        if (cue) panes(brush, windows, scene, cue)
        // The four boot tiles finish gathering into this prompt at 29.6.
        else drawStandby(brush, width, BOOT_END, scene.ink)
        return canvas
      }
      const a = source(0, from ? { ...math, segment: from } : undefined)
      const b = source(1, math)
      engine.compose(ctx, rect, a, b, { ...transition, ink: scene.ink })
    } else panes(ctx, windows, scene, math)
    cutIns(ctx, layout, scene)
  }
}
