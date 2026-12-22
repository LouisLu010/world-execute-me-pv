import { drawMetricChart, drawMatrixHeatmap, drawProbBars, drawReasoningTrace, drawUnitChecklist,
  type TraceEntry } from '../components/TelemetryWidgets'
import { type Context, text } from '../engine/grid'
import { clamp, pad, prng } from '../engine/math'
import type { Rect } from '../engine/wm'
import type { Palette } from '../engine/theme'
import { frame } from './chrome'

const symbols = {
  metric: 'M0 14H7L12 2 20 26 25 9 29 14H37',
  matrix: 'M2 2H13V12H2ZM20 2H31V12H20ZM2 18H13V28H2ZM20 18H31V28H20Z',
  bars: 'M2 4H33M2 14H22M2 24H11',
  trace: 'M3 3L15 14 3 25M18 25H34',
  test: 'M2 14L11 23 30 3M2 2H12M30 14V27H2',
}

// Scripted diagnostic fixtures. No model, network calls or system operations.
const events: Omit<TraceEntry, 'at'>[] = [
  { kind: 'thought', message: 'Read the local scene graph.' },
  { kind: 'tool_call', message: 'world.inspect()', details: ['entities: 02    edges: 01'], collapsed: true },
  { kind: 'kv_cache', message: 'prefix hit  /  1536 tokens' },
  { kind: 'thought', message: 'Find the tangent at point P.' },
  { kind: 'tool_call', message: 'geometry.tangent(P)', details: ['circle.r = 1.0000', 'vector   = [-0.412, 0.911]'] },
  { kind: 'result', message: 'normal verified', icon: '+' },
  { kind: 'kv_cache', message: 'write page 0x0042' },
  { kind: 'thought', message: 'Check the boundary.' },
  { kind: 'tool_call', message: 'sandbox.query(scope)', details: ['scope: local    host: denied'], collapsed: true },
  { kind: 'result', message: 'continue in sandbox', icon: '+' },
]
const trace = Array.from({ length: 520 }, (_, i) => ({ ...events[i % events.length], at: i * 0.45 }))

function throughput(t: number) {
  const phase = (t % 10 + 10) % 10
  const peak = 68 * Math.exp(-(((phase - 1.3) / 0.21) ** 2))
  const noise = prng(0x4c2a ^ Math.floor(t * 13))()
  return 103 + 14 * Math.sin(t * 2.8) + 8 * Math.sin(t * 10.5) + 5 * Math.cos(t * 18.5) + noise * 16 + peak
}

export function previewMonitor(ctx: Context, rect: Rect, ink: Palette, t: number, energy: number) {
  const { x, y, w, h } = rect
  const gap = 16, left = Math.round(w * 0.57), right = w - left - gap
  const half = Math.round((left - gap) / 2)
  function pane(box: Rect, title: string, status: string, icon: keyof typeof symbols, focused = false) {
    ctx.save()
    ctx.translate(box.x, box.y)
    frame(ctx, ink, [title, status, symbols[icon]], box.w, box.h, focused)
    ctx.restore()
    return { x: box.x + 22, y: box.y + 67, w: box.w - 44, h: box.h - 86 }
  }
  const chart = pane({ x, y, w: left, h: 433 }, '01  inference.rate', 'LIVE', 'metric', true)
  drawMetricChart(ctx, chart, {
    t, ink, min: 0, max: 200, seconds: 12, unit: 'tok/s', samples: 157, smooth: true,
    series: [
      { label: 'decode', values: throughput, alertAbove: 151 },
      { label: 'prefill', values: s => 56 + 9 * Math.sin(s * 3.4) + 4 * Math.sin(s * 13) +
        prng(Math.floor(s * 17))() * 10 },
    ],
  })
  const matrix = pane({ x, y: y + 449, w: half, h: h - 449 }, '02  vram.map', '8 GPU', 'matrix')
  drawMatrixHeatmap(ctx, matrix, {
    t, ink, rows: 8, cols: 12, rowLabel: i => 'GPU' + i, colLabel: pad, legend: '96 LAYERS  /  LOAD',
    cell: (r, c, s) => {
      if (r === 2 && c === 8) return NaN
      if (r === 5 && c === 4) return Infinity
      const base = prng((r + 7) * 103 + c)()
      const value = clamp(0.09 + base ** 2 * 0.82 + 0.11 * Math.cos(s * 3 + r - c) + 0.08 * energy)
      return value
    },
  })
  const bars = pane({ x: x + half + gap, y: y + 449, w: left - half - gap, h: h - 449 },
    '03  next_token', 'TOP 5', 'bars')
  const shift = Math.sin(t * 3) * 0.024 + energy * 0.009
  drawProbBars(ctx, bars, { t, ink, items: [
    { label: '"tangent"', value: 0.614 + shift },
    { label: '"radius"', value: 0.186 - shift, color: ink.cyan },
    { label: '"circle"', value: 0.112, color: ink.purple },
    { label: '"vector"', value: 0.057, color: ink.dim },
    { label: '"limit"', value: 0.031, color: ink.line },
  ] })
  const rightX = x + left + gap
  const stream = pane({ x: rightX, y, w: right, h: 520 }, '04  agent.trace', 'ASYNC', 'trace')
  drawReasoningTrace(ctx, { ...stream, h: stream.h - 32 }, { t, ink, entries: trace, fontSize: 20 })
  const bottom = stream.y + stream.h - 9
  text(ctx, '> awaiting next event', stream.x, bottom, 19, ink.mint)
  if (Math.floor(t * 2) % 2 === 0) {
    ctx.fillStyle = ink.mint
    ctx.fillRect(stream.x + 250, bottom - 10, 10, 20)
  }
  const list = pane({ x: rightX, y: y + 536, w: right, h: h - 536 }, '05  unit.checks', '7 TESTS', 'test')
  drawUnitChecklist(ctx, list, { t, ink, items: [
    { status: 'OK', code: 'await runtime.init()', durationMs: 12.4 },
    { status: 'PASS', code: 'assert shape == [8, 12]', indent: 1, durationMs: 0.8 },
    { status: 'PASS', code: 'assert rank(K) == 96', indent: 1, durationMs: 1.6 },
    { status: 'FAIL', code: 'assert finite(layer[32])', indent: 1, durationMs: 2.7 },
    { status: 'OK', code: 'await cache.restore()', durationMs: 4.1 },
    { status: 'PASS', code: 'test("scope.local")', indent: 1, durationMs: 0.5 },
    { status: 'EPERM', code: 'test("scope.host")', indent: 1, durationMs: 0.1 },
  ] })
}
