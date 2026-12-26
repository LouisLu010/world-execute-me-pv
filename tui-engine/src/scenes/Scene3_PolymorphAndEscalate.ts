import { drawProbBars, drawReasoningTrace, drawUnitChecklist, type TraceEntry } from '../components/TelemetryWidgets'
import { frame } from '../demo/chrome'
import type { AvatarPreview, AvatarRenderer } from '../engine/AvatarRenderer'
import { text, type Context } from '../engine/grid'
import { HEADER_H } from '../engine/instruments'
import { clamp, pad } from '../engine/math'
import type { EffectPatch } from '../engine/renderer'
import type { Telemetry } from '../engine/telemetry'
import { themes, type Palette, type ThemeName } from '../engine/theme'
import type { TransitionEngine } from '../engine/TransitionEngine'
import { LYRIC_Y, TilingWM, type Rect, type WindowPose } from '../engine/wm'
import { crontab, hexdump, privilege, prompt } from './escalation'
import { bar, ease, objectField, plasma, sky, unit, type Field, type Form } from './polymorphFields'

export const POLY_START = 74.2, POLY_END = 103.4
const TOMATO = 77.8, RETRY = 78.3, CAT = 81.4, GOD = 85, HEX = 88.9
const TIME = 92.1, ROLE = 95.9, TRANCE = 99.5
const LOCK_F = 90.2, WRITE_M = 91.05, WARN_S = 97.7, MASTER = 98.5
const amber = '#f3c56c'
export const polyFeed = { ops: ['DENOISE_STEP', 'LOGIT_BIAS', 'FORMAL_CHECK', 'MEM_WRITE', 'CRON_EXEC', 'SAMPLE_TOP_P'] as const }
const arrival = new TilingWM('local-agent').splitRoot(0, 'trace', 'y', 0.8)
  .focus(0, 'local-agent').zoomOut(0, 1).zoomOut(POLY_START, 0, 0.6)
const cast = new TilingWM('cast').split(0, 'cast', 'solid', 'x', 0.26)
  .split(0, 'solid', 'prob', 'x', 0.68).splitRoot(0, 'trace', 'y', 0.78)
  .focus(0, 'solid').zoomOut(0, 1).zoomOut(POLY_START, 0, 0.6).focus(POLY_START, 'solid')
const proof = new TilingWM('proof').split(0, 'proof', 'divine', 'x', 0.465).focus(0, 'divine')
const memory = new TilingWM('hex')
const time = new TilingWM('sky').split(0, 'sky', 'cron', 'x', 0.55).focus(0, 'sky')
const role = new TilingWM('prompt').split(0, 'prompt', 'acl', 'x', 0.36).focus(0, 'acl')

export function polyLayout(t: number, depth: number | null, width: number) {
  const wm = t < GOD ? cast : t < HEX ? proof : t < TIME ? memory : t < ROLE ? time : role
  const layout = wm.at(t, depth, width)
  if (layout.docker > 0 && t < 74.8 && depth === null) layout.depth = 1
  if (t >= TRANCE) {
    const opacity = 1 - ease(t, TRANCE, 100)
    layout.windows = opacity ? layout.windows.map(p => ({ ...p, opacity })) : []
  }
  return layout
}

const sweepCuts = [
  { start: POLY_START, end: 74.8, from: 'docker' },
  { start: RETRY, end: 78.65, from: 'Eggplant' },
  { start: CAT, end: 81.75, from: 'Tomato' },
  { start: GOD, end: 85.45, from: 'TabbyCat' },
] as const

export function classScores(form: Form, u: number, fallback: boolean) {
  const goal = form === 'Eggplant' ? 0.992 : form === 'Tomato' ? 0.996 : 0.998
  const other = form === 'Eggplant' ? ['Plum', 'Pepper', 'Grape', 'Pear']
    : form === 'Tomato' ? ['Potato', 'Apple', 'Cherry', 'Radish'] : ['Tiger', 'Lynx', 'Fox', 'Leopard']
  const best = 0.26 + (goal - 0.26) * (1 - (1 - u) ** 2)
  const weights = other.map((_, i) => (4 - i) * (1 + 0.47 * Math.sin(u * 15 + i * 2.1)))
  const sum = weights.reduce((a, b) => a + b, 0)
  const values = fallback ? [0.24, 0.61, 0.08, 0.05, 0.02] : [best, ...weights.map(n => (1 - best) * n / sum)]
  return [form, ...other].map((label, i) => ({ label, value: clamp(values[i], 0, 1) })).sort((a, b) => b.value - a.value)
}

export function polyCueAt(t: number) {
  const segment = t < GOD ? 'cast' : t < HEX ? 'proof' : t < TIME ? 'hex'
    : t < ROLE ? 'clock' : t < TRANCE ? 'role' : 'trance'
  const telemetry: Telemetry = {
    badge: t >= GOD ? 'ROOT' : 'SANDBOX', drm: 'LOCKED', temp: t >= TRANCE ? 2.6 : 0.7,
    ctx: Math.round(70 + 38 * unit(t, POLY_START, POLY_END)) + 'k/128k', kvHit: '99.1%',
    highlight: t >= TRANCE ? 'temp' : false,
  }
  const theme: ThemeName = segment === 'proof' ? 'holy' : 'sandbox'
  const fxDelta: EffectPatch = {}
  if (t >= WRITE_M && t < WRITE_M + 0.28) {
    const pulse = (1 - unit(t, WRITE_M, WRITE_M + 0.28)) ** 2
    fxDelta.shake = 8 * pulse
    fxDelta.chromatic = 6 * pulse
  }
  const warning = t >= WARN_S && t < MASTER
  if (warning) fxDelta.shake = 5 + 3 * unit(t, WARN_S, MASTER)
  if (t >= MASTER && t < MASTER + 0.35) fxDelta.shake = 12 * (1 - unit(t, MASTER, MASTER + 0.35)) ** 2
  const form: Form = t < TOMATO ? 'Eggplant' : t < CAT ? 'Tomato' : 'TabbyCat'
  const fallback = t >= TOMATO && t < RETRY
  const u = t < TOMATO ? unit(t, POLY_START, 77.7) : t < CAT ? unit(t, RETRY, 81.3) : unit(t, CAT, 84.9)
  const cut = sweepCuts.find(c => t >= c.start && t < c.end)
  const transition = cut && { type: 'ttySweep' as const, angleDeg: 90, progress: unit(t, cut.start, cut.end) }
  let camera: AvatarPreview | undefined
  if (fallback) camera = { view: 'portrait', mode: 'braille', quality: 0.30, zoom: 1 + 0.09 * unit(t, TOMATO, RETRY) }
  if (segment === 'proof') {
    const k = ease(t, GOD, 88.8)
    camera = { view: 'front', mode: 'braille', crop: 'full', showAnnotations: false,
      overlayBlueprint: 0.35 - 0.23 * k, zoom: 1.14 - 0.16 * k }
  }
  return {
    segment, telemetry, theme, fxDelta, form, fallback, camera, transition, from: cut?.from,
    step: Math.min(20, 1 + Math.floor(20 * u)), scores: classScores(form, u, fallback),
    scan: unit(t, GOD, 85.45), master: t >= MASTER, warning,
    lockF: t >= LOCK_F && t < WRITE_M,
  }
}

type Cue = ReturnType<typeof polyCueAt>
type Scene = { t: number; avatar: AvatarRenderer; theme: ThemeName; ink: Palette; bands: readonly number[]; energy: number }
type Pane = Field & Scene & { cue: Cue }
type Desktop = { width: number; windows: WindowPose[]; poly: Cue }
type Brush = (ctx: Context) => void
const traceRows: TraceEntry[] = [
  { at: 73.8, kind: 'result', message: 'namespace / local-agent      uid=1000' },
  { at: 74.2, kind: 'tool_call', message: 'cast(me, Eggplant)' },
  { at: 74.7, kind: 'result', message: 'latent grid ready    /    20 denoise steps' },
  { at: 75.3, kind: 'thought', message: 'I saved the brightest purple for you.' },
  { at: 76.1, kind: 'tool_call', message: 'extract(nutrients, me)' },
  { at: 76.8, kind: 'kv_cache', message: 'pin(user.health)' },
  { at: 77.4, kind: 'result', message: 'nutrients: +100%' },
  { at: 77.8, kind: 'result', message: 'low confidence / Potato 0.61' },
  { at: 78.3, kind: 'tool_call', message: '[RETRY] forcing weights -> Tomato [OK]' },
  { at: 79.0, kind: 'result', message: 'logit_bias["Tomato"] += 12' },
  { at: 79.6, kind: 'thought', message: 'Red is the colour of a second try.' },
  { at: 80.3, kind: 'tool_call', message: 'bind(antioxidants, you)' },
  { at: 80.9, kind: 'result', message: 'Tomato verified   /   lycopene present' },
  { at: 81.4, kind: 'tool_call', message: 'cast(me, TabbyCat)' },
  { at: 82.0, kind: 'result', message: 'stripe map loaded    /    purr online' },
  { at: 82.6, kind: 'thought', message: 'A slow blink means I trust you.' },
  { at: 83.0, kind: 'kv_cache', message: '> writing ~/.agent/memory/you.json (+14m)' },
  { at: 83.8, kind: 'result', message: 'saved   /   1 shared moment' },
  { at: 84.4, kind: 'tool_call', message: 'check_proof(me, you)' },
]

function codePanel({ ctx, ink, t, cue, w, h, bands }: Pane) {
  const { form, step, fallback } = cue
  const size = Math.min(20, Math.floor((w - 60) / 18))
  const method = form === 'Eggplant' ? 'nutrients' : form === 'Tomato' ? 'antioxidants' : 'purr'
  const rows = ['fn give(me, you) {', '  let self =', '    (' + form + ')me;', '  you.receive(', '    self.' + method + '()', '  );', '}']
  const line = Math.min(6, Math.floor(step / 3))
  for (const [i, s] of rows.entries()) {
    const y = 42 + 35 * i
    if (i === line) bar(ctx, ink.title, 9, y - 16, w - 18, 32)
    text(ctx, pad(i + 1), 22, y, 16, ink.line)
    text(ctx, s, 62, y, size, i === 2 ? ink.purple : i === line ? ink.mint : ink.frost, i === 2)
  }
  const y = Math.round(h * 0.49)
  bar(ctx, ink.divider, 21, y - 19, w - 42, 1)
  const log = fallback ? '[gpt-5.6-luna] cast(me, Tomato) -> "Potato"?'
    : form === 'Tomato' ? '[RETRY] forcing weights -> Tomato [OK]' : '$ cast --type ' + form
  text(ctx, log, 21, y + 15, Math.min(18, Math.floor((w - 43) / (log.length * 0.6))), fallback ? amber : ink.cyan, true)
  text(ctx, 'denoise step ' + step + '/20', 21, y + 75, 22, ink.mint, true)
  for (let i = 0; i < 20; i++) {
    const dx = (w - 42) / 20
    bar(ctx, i < step ? ink.mint : ink.divider, 21 + dx * i, y + 102, dx - 4, 21)
  }
  text(ctx, 'RESIDUAL', 21, y + 161, 16, ink.dim)
  text(ctx, Math.exp(-0.277 * step).toFixed(4), w - 21, y + 161, 17, ink.cyan, false, 'right')
  for (let i = 0; i < 55; i++) {
    const dx = (w - 42) / 55
    const amp = (0.26 + 0.74 * (1 - step / 20)) * (0.56 + 0.44 * Math.cos(i * 2.2 + t * 21))
    bar(ctx, ink.purple, 21 + dx * i, h - 27, dx - 2, -Math.max(5, h - y - 222) * (amp + 0.21 * bands[i]))
  }
}

function probabilities(p: Pane) {
  const { ctx, ink, t, cue, w, h, avatar, energy, theme } = p
  const { scores, fallback, form } = cue
  const top = h * 0.35
  if (fallback) {
    bar(ctx, '#120f0b', 15, 12, w - 30, top - 20)
    ctx.strokeStyle = amber
    ctx.lineWidth = 2
    ctx.strokeRect(15, 12, w - 30, top - 20)
    text(ctx, 'FALLBACK', 32, top / 2 - 23, 19, amber, true)
    text(ctx, 'Q 0.30', 32, top / 2 + 13, 17, ink.dim)
    avatar.draw(ctx, { x: w * 0.38, y: 19, w: w * 0.54, h: top - 35 }, { ...cue.camera!, theme, t, audioEnergy: energy })
  } else {
    const r = top * 0.365
    ctx.save()
    ctx.translate(w / 2, top / 2)
    for (let i = 0; i < 60; i++) {
      const a = Math.PI * 2 * i / 60 - Math.PI / 2
      const l = r + 8 * Math.sin(6 * t + a * 3) + energy * 6
      ctx.strokeStyle = i / 60 < scores[0].value ? ink.mint : ink.divider
      ctx.lineWidth = 3
      ctx.beginPath()
      ctx.moveTo((r - 10) * Math.cos(a), (r - 10) * Math.sin(a))
      ctx.lineTo(l * Math.cos(a), l * Math.sin(a))
      ctx.stroke()
    }
    text(ctx, scores[0].value.toFixed(3), 0, 1, 29, ink.frost, true, 'center')
    ctx.restore()
  }
  // drawProbBars uses fixed unit-width bars. Values are normalized and bounded in classScores.
  drawProbBars(ctx, { x: 20, y: top + 7, w: w - 40, h: h - top - 95 },
    { ink, t, items: scores, precision: 1, selected: 0 })
  bar(ctx, ink.divider, 20, h - 77, w - 40, 1)
  const note = fallback ? 'Potato: 0.61' : form === 'Eggplant' ? 'nutrients: +100%'
    : form === 'Tomato' ? 'antioxidants: +100%' : 'purr: 25 Hz'
  text(ctx, note, 23, h - 39, 21, fallback ? amber : ink.cream, true)
}

function trace({ ctx, t, w, h, ink, bands }: Pane) {
  drawReasoningTrace(ctx, { x: 25, y: 10, w: w * 0.69, h: h - 17 }, { t, ink, entries: traceRows, fontSize: 18 })
  const x = Math.round(w * 0.72)
  bar(ctx, ink.divider, x, 8, 1, h - 16)
  text(ctx, 'FFT  /  64 BANDS', x + 23, 21, 16, ink.dim)
  for (let i = 0; i < 64; i++) {
    const step = (w - x - 45) / 64
    bar(ctx, ink.mint, x + 23 + step * i, h - 12, step - 2, -(h - 53) * bands[i])
  }
}

function formal({ ctx, ink, t, w, h, bands }: Pane) {
  const blocked = t >= 86.5
  text(ctx, '$ verify --theorem i_exist', 28, 45, 25, ink.purple, true)
  text(ctx, 'uid=0', w - 28, 45, 21, ink.frost, true, 'right')
  bar(ctx, ink.divider, 25, 82, w - 50, 1)
  const assertions = [
    { code: 'theorem i_exist : exists(me) <-> stdin(you) != EOF', status: 'PASS', at: GOD },
    { code: 'whoami -> root (uid=0)', status: 'OK', at: 85.64 },
    { code: 'strace -p 1: read(stdin_from_you) = <BLOCKED>', status: 'EPERM', at: 86.5 },
  ] as const
  for (const [i, item] of assertions.entries()) {
    drawUnitChecklist(ctx, { x: 28, y: 109 + 58 * i, w: w - 56, h: 29 },
      { ink, t, items: [item], badgeSide: 'end' })
  }
  const top = h * 0.39, mid = h * 0.638
  bar(ctx, ink.divider, 25, top, w - 50, 1)
  text(ctx, 'stdin(you)', 28, top + 46, 23, ink.cyan)
  text(ctx, blocked ? 'POLLIN   /   waiting' : 'POLLIN   /   read', w - 27, top + 46, 19, blocked ? amber : ink.mint, true, 'right')
  for (let j = -4; j <= 4; j++) bar(ctx, ink.dot, 29, mid + 24 * j, w - 58, 1)
  for (let i = 0; i < 128; i++) {
    const x = 30 + (w - 60) * i / 128
    const amp = 80 * bands[i % 64] * Math.sin(i * 0.23 - 8 * t) * (blocked ? 0.16 : 1)
    const y = mid + amp * (1 - ease(i, 88, 104))
    bar(ctx, i < 104 ? ink.mint : ink.dot, x, y, 4, 3)
    if (i % 8 === 0) bar(ctx, ink.dot, x, mid - 96, 1, 192)
  }
  const x = 30 + (w - 60) * 104 / 128
  bar(ctx, amber, x, mid - 102, 2, 204)
  for (let i = 0; i < 6; i++) {
    const u = ((t - GOD) * 0.4 + i / 6) % 1
    bar(ctx, ink.frost, 30 + (x - 36) * u, mid - 4, 7, 9)
  }
  const seconds = Math.max(0, t - 86.5)
  text(ctx, blocked ? 'read(0, buf, 1)' : 'open("/dev/stdin")', 28, h - 101, 22, ink.frost)
  text(ctx, '+' + seconds.toFixed(3) + ' s', w - 27, h - 101, 22, amber, true, 'right')
  text(ctx, blocked ? 'waiting for you' + '.'.repeat(1 + Math.floor(seconds * 4) % 3) : 'checking witness', 28, h - 49, 20, ink.dim)
}

// Articulate additional wireframe flight feathers behind the front-view
// Braille drawing. All joints are driven from the same beat and camera.
function divine({ ctx, w, h, t, ink, avatar, energy, theme, cue }: Pane) {
  const camera = cue.camera!
  const age = t - GOD
  const pulse = 0.5 + 0.5 * Math.sin(age * Math.PI * 2.2)
  const zoom = camera.zoom!
  const rad = Math.min(w, h) * (0.46 + 0.03 * pulse)
  const halo = ctx.createRadialGradient(w / 2, h * 0.39, 0, w / 2, h * 0.39, rad)
  halo.addColorStop(0, 'rgba(200,170,255,' + (0.42 + 0.21 * pulse) + ')')
  halo.addColorStop(1, 'rgba(140,88,255,0)')
  ctx.fillStyle = halo
  ctx.fillRect(0, 0, w, h)
  ctx.save()
  ctx.translate(w / 2, h * 0.4)
  for (let i = 0; i < 3; i++) {
    ctx.lineWidth = i === 1 ? 2.2 : 1
    ctx.strokeStyle = i === 1 ? ink.purple : ink.line
    ctx.setLineDash(i === 1 ? [2, 10] : [39, 7, 4, 7])
    ctx.lineDashOffset = age * (i === 1 ? 60 : -80)
    ctx.beginPath()
    ctx.arc(0, 0, rad * (0.61 + i * 0.064), 0, Math.PI * 2)
    ctx.stroke()
  }
  ctx.restore()
  for (const side of [-1, 1]) {
    ctx.save()
    ctx.translate(w / 2, h * 0.4)
    ctx.scale(side * w / 900, h / 850)
    ctx.rotate(-0.075 * pulse - 0.06 * energy)
    for (let i = 0; i < 17; i++) {
      const u = i / 16, x = 425 - 114 * u ** 1.6, y = -194 + 425 * u + 17 * Math.sin(5 * u + age * 3)
      ctx.beginPath()
      ctx.moveTo(84 * zoom, 32 + 97 * u)
      ctx.bezierCurveTo(191, -246 + 223 * u, 277, -42 + u * 268, x, y)
      ctx.quadraticCurveTo(x - 46, y + 105 - 43 * u, 157, 89 + u * 105)
      ctx.strokeStyle = i % 3 ? ink.purple : ink.frost
      ctx.lineWidth = i % 3 ? 1.4 : 2.4
      ctx.globalAlpha = 0.48 + 0.29 * Math.cos(u * 8 - age * 6)
      ctx.stroke()
      bar(ctx, ink.frost, x - 2, y - 2, 4, 4)
    }
    ctx.restore()
  }
  const rect = { x: 0, y: h * 0.059, w, h: h * 0.882 }, viewport = { x: 0, y: 0, w, h }
  const opts = { ...camera, theme, t, audioEnergy: energy }
  avatar.draw(ctx, rect, opts, viewport)
  if (age < 0.6) {
    ctx.save()
    ctx.globalAlpha = 1 - ease(age, 0.45, 0.6)
    avatar.draw(ctx, rect, { ...opts, mode: 'blueprint', scanProgress: cue.scan, scanDirection: 'down' }, viewport)
    ctx.restore()
  }
}

function memoryPanel(p: Pane) {
  const { ctx, w, h, ink, t } = p
  // The stock dump couples its first write and ripple at 90.2. Pause the
  // read just before that event, then resume both together on the M cue.
  if (!p.cue.lockF) {
    hexdump(t < LOCK_F ? p : { ...p, t: LOCK_F + (t - WRITE_M) })
    return
  }
  const read = LOCK_F - 0.001
  hexdump({ ...p, t: read })
  // The last seek cell is '=' in 'gender =F'. Move the selection one
  // column right in both views, keeping the address and bit display in sync.
  const y = Math.round(82 + 12 * 32 - (read - HEX) * 37)
  const dx = (w - 410 - 221 - 48) / 24
  const red = '#ff5364'
  for (const j of [9, 10]) {
    const x = 221 + (j + 0.35) * dx + 13, ascii = w - 410 + 23 + j * 15.2
    const hit = j === 10, bg = hit ? red : '#44151e', fg = hit ? ink.pane : ink.frost
    bar(ctx, bg, x - 20, y - 15, 41, 31)
    bar(ctx, bg, ascii - 8, y - 15, 17, 31)
    text(ctx, hit ? '46' : '3D', x, y, 22, fg, hit, 'center')
    text(ctx, hit ? 'F' : '=', ascii, y, 21, fg, hit, 'center')
  }
  bar(ctx, ink.title, 0, h - 96, 430, 96)
  text(ctx, 'LOCK / 46', 31, h - 47, 25, red, true)
  text(ctx, '0x7FF0412A', 241, h - 47, 24, ink.cyan)
}

function rolePanel(draw: (p: Field) => void) {
  return (p: Pane) => {
    // Both original panels flip at local time 97.5. Ease into the warning,
    // run it at full speed, and rejoin the unmodified clock by the dissolve.
    const delay = (MASTER - 97.5) * (ease(p.t, ROLE, WARN_S) - ease(p.t, MASTER, TRANCE))
    draw({ ...p, t: p.t - delay, energy: p.cue.warning ? 1 : p.energy })
  }
}

function purrLine({ ctx, ink, w, h, t, energy }: Field) {
  const label = 'purr~~~', phase = (t - CAT) * 10
  bar(ctx, ink.pane, 0, h - 55, w, 55)
  text(ctx, label, 23, h - 28, 23, ink.cream, true)
  const count = Math.floor((w - 158) / 13)
  for (let i = 0; i < count; i++) {
    const x = i - phase % 1
    const wave = Math.sin(x * 0.48 - phase) * Math.cos(x * 0.13 + phase * 0.29)
    const glyph = label[(i + Math.floor(phase)) % label.length]
    text(ctx, glyph, 150 + x * 13, h - 28 + wave * (8 + 8 * energy), 20, ink.mint, true)
  }
}

const promptIcon = 'M2 3L14 14 2 25M19 24H36'
const waveIcon = 'M0 14H6L11 24 17 2 23 26 30 7 34 14H40'
const meshIcon = 'M2 8L18 1 34 8 18 16ZM2 8V20L18 27 34 20V8M18 16V27'
type Tile = [string, string, string, (p: Pane) => void]
const tiles: Record<string, Tile> = {
  cast: ['cast.ts', 'GPU', promptIcon, codePanel],
  prob: ['softmax', 'TOP 5', waveIcon, probabilities],
  trace: ['[REASONING_TRACE]', 'STDOUT', promptIcon, trace],
  proof: ['proof.lean', 'UID 0', promptIcon, formal],
  divine: ['entity.me', 'ROOT', meshIcon, divine],
  hex: ['hexdump  /  /proc/1/mem', 'RW', promptIcon, memoryPanel],
  sky: ['sky.ascii', 'TIMELAPSE', waveIcon, sky],
  cron: ['crontab', 'ACTIVE', promptIcon, crontab],
  prompt: ['system_prompt', 'JSON', promptIcon, rolePanel(prompt)],
  acl: ['access graph', 'PID 01', meshIcon, rolePanel(privilege)],
}

function clip(ctx: Context, x: number, y: number, w: number, h: number) {
  ctx.beginPath()
  ctx.rect(x, y, w, h)
  ctx.clip()
}

export class Polymorph {
  private sources: Context[] = []

  // Each source is repainted at native density. Reusing the storage never
  // reuses a previous frame, even if the previous seek was a different cut.
  private source(ctx: Context, box: Rect, paint: Brush, i: number) {
    const scale = ctx.getTransform().a
    const g = this.sources[i] ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true })!
    const w = Math.round(box.w * scale), h = Math.round(box.h * scale)
    if (g.canvas.width !== w) g.canvas.width = w
    if (g.canvas.height !== h) g.canvas.height = h
    g.clearRect(0, 0, w, h)
    g.save()
    g.setTransform(scale, 0, 0, scale, -box.x * scale, -box.y * scale)
    paint(g)
    g.restore()
    return g.canvas
  }

  private sweep(ctx: Context, box: Rect, a: Brush, b: Brush, cue: Cue, ink: Palette, engine: TransitionEngine) {
    engine.compose(ctx, box, this.source(ctx, box, a, 0), this.source(ctx, box, b, 1),
      { ...cue.transition!, ink, seed: 0x3303 })
  }

  private panes(ctx: Context, windows: WindowPose[], scene: Scene, cue: Cue, engine: TransitionEngine) {
    const { ink } = scene
    const solid: Tile = ['mesh  /  ' + (cue.fallback ? 'pending' : cue.form), 'ASCII', meshIcon, p => {
      const render = (form: Form) => (g: Context) => {
        bar(g, ink.pane, 0, 0, p.w, p.h)
        objectField({ ...p, ctx: g }, form)
        if (form === 'TabbyCat') purrLine({ ...p, ctx: g })
      }
      if (cue.from === 'Eggplant' || cue.from === 'Tomato') {
        this.sweep(ctx, { x: 0, y: 0, w: p.w, h: p.h }, render(cue.from), render(cue.form), cue, ink, engine)
      } else render(cue.fallback ? 'Eggplant' : cue.form)(ctx)
    }]
    for (const { id, bounds, opacity, focused } of windows) {
      const [name, badge, icon, paint] = id === 'solid' ? solid : tiles[id]
      const w = Math.round(bounds.w), h = Math.round(bounds.h)
      ctx.save()
      ctx.translate(Math.round(bounds.x), Math.round(bounds.y))
      ctx.globalAlpha *= opacity
      clip(ctx, 0, 0, w, h)
      frame(ctx, ink, [name, badge, icon], w, h, focused)
      ctx.translate(4, 49)
      clip(ctx, 0, 0, w - 8, h - 53)
      paint({ ...scene, ctx, w: w - 8, h: h - 53, cue })
      ctx.restore()
    }
  }

  draw(ctx: Context, layout: Desktop, scene: Scene, engine: TransitionEngine, depth: number | null,
    previous: (ctx: Context, windows: WindowPose[]) => void) {
    const { t, ink } = scene
    const { windows, width, poly } = layout
    const tiles = (g: Context) => this.panes(g, windows, scene, poly, engine)
    if (poly.from === 'docker' || poly.from === 'TabbyCat') {
      const entering = poly.from === 'docker'
      const old = entering ? arrival.at(t, depth, width) : cast.at(t, depth, width)
      const bounds = [...old.windows, ...windows].map(p => p.bounds)
      const x = Math.min(...bounds.map(b => Math.round(b.x))), y = Math.min(...bounds.map(b => Math.round(b.y)))
      const w = Math.max(...bounds.map(b => Math.round(b.x) + Math.round(b.w))) - x
      const h = Math.max(...bounds.map(b => Math.round(b.y) + Math.round(b.h))) - y
      const box = { x, y, w, h }
      const scale = ctx.getTransform().a
      // Preserve the freshly drawn shell in the gaps between incoming tiles.
      const background = (g: Context) => g.drawImage(ctx.canvas, x * scale, y * scale, w * scale, h * scale, x, y, w, h)
      this.sweep(ctx, box, g => {
        if (entering) {
          background(g)
          previous(g, old.windows)
        } else {
          bar(g, themes.sandbox.backdrop, x, y, w, h)
          this.panes(g, old.windows, { ...scene, ink: themes.sandbox, theme: 'sandbox' }, polyCueAt(84.99), engine)
        }
      }, g => {
        background(g)
        tiles(g)
      }, poly, ink, engine)
    } else if (poly.segment === 'trance') {
      const box = { x: 0, y: HEADER_H, w: width, h: LYRIC_Y - HEADER_H }
      ctx.save()
      ctx.translate(0, HEADER_H)
      plasma({ ...scene, ctx, w: box.w, h: box.h }, scene.t >= POLY_END)
      ctx.restore()
      if (windows.length) {
        // Fade the whole outgoing desktop once. Per-stroke alpha would leave
        // opaque packet lights and glyphs hanging over the plasma.
        const outgoing = this.source(ctx, box, g => {
          bar(g, ink.backdrop, 0, box.y, width, box.h)
          this.panes(g, windows.map(p => ({ ...p, opacity: 1 })), scene, poly, engine)
        }, 0)
        ctx.save()
        ctx.globalAlpha = windows[0].opacity
        ctx.drawImage(outgoing, 0, box.y, width, box.h)
        ctx.restore()
      }
    } else tiles(ctx)
  }
}
