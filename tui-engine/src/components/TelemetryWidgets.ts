import { type Context, mono, text } from '../engine/grid'
import { clamp, pad, timecode } from '../engine/math'
import { themes, type Palette } from '../engine/theme'
import type { Rect } from '../engine/wm'

type Base = { t: number; ink?: Palette }
type Value = number | ((t: number) => number)
const valueAt = (value: Value, t: number) => typeof value === 'function' ? value(t) : value
const fault = '#ff6c7f'

// Draw in local coordinates with an integer origin. Never shrink a bitmap or
// leak a clip, dash, shadow or font into the next pane.
function widget(ctx: Context, rect: Rect, opts: Base, draw: (w: number, h: number, ink: Palette) => void) {
  const w = Math.floor(rect.w), h = Math.floor(rect.h)
  if (w < 1 || h < 1) return
  ctx.save()
  try {
    ctx.translate(Math.round(rect.x), Math.round(rect.y))
    ctx.beginPath()
    ctx.rect(0, 0, w, h)
    ctx.clip()
    ctx.shadowBlur = 0
    ctx.filter = 'none'
    ctx.setLineDash([])
    draw(w, h, opts.ink ?? themes.sandbox)
  } finally {
    ctx.restore()
  }
}

function fit(ctx: Context, s: string, width: number, size: number) {
  ctx.font = size + 'px ' + mono
  if (ctx.measureText(s).width <= width) return s
  const chars = Array.from(s)
  let l = 0, r = chars.length
  while (l < r) {
    const mid = Math.ceil((l + r) / 2)
    if (ctx.measureText(chars.slice(0, mid).join('') + '…').width <= width) l = mid
    else r = mid - 1
  }
  return chars.slice(0, l).join('') + '…'
}

export type MetricSeries = {
  label: string
  unit?: string
  color?: string
  values: readonly number[] | ((time: number) => number)
  alertAbove?: number
}
export type MetricOptions = Base & {
  series: readonly MetricSeries[]
  min?: number; max?: number; seconds?: number; samples?: number
  unit?: string; smooth?: boolean; precision?: number
}

export function drawMetricChart(ctx: Context, rect: Rect, opts: MetricOptions) {
  widget(ctx, rect, opts, (w, h, ink) => {
    if (!opts.series.length) return
    const seconds = opts.seconds ?? 10
    const count = Math.max(2, Math.floor(opts.samples ?? w / 5))
    const series = opts.series.map(({ values, label, color, alertAbove, unit = opts.unit }, i) => ({
      unit,
      label, color: color ?? [ink.mint, ink.purple, ink.cyan][i % 3], limit: alertAbove ?? Infinity,
      points: typeof values === 'function'
        ? Array.from({ length: count }, (_, j) => values(opts.t - seconds * (1 - j / (count - 1))))
        : values,
    })).filter(s => s.points.length)
    if (!series.length) return
    let min = 0, max = -Infinity
    for (const s of series) for (const v of s.points) if (Number.isFinite(v)) {
      min = Math.min(min, v)
      max = Math.max(max, v)
    }
    min = opts.min ?? min
    max = Math.max(min + 0.001, opts.max ?? (Number.isFinite(max) ? max + (max - min || 1) * 0.12 : 1))
    const font = Math.round(clamp(w / 45, 12, 18))
    const header = h > 180 ? 64 : 34
    const left = Math.round(font * 3.8), right = w - 12
    const bottom = h - font - 11
    const precision = Math.floor(clamp(opts.precision ?? 1, 0, 6))
    const value = (n: number) => Number.isFinite(n) ? n.toFixed(precision) : 'NaN'
    const column = w / series.length
    series.forEach((s, i) => {
      const current = s.points[s.points.length - 1]
      const color = current > s.limit || !Number.isFinite(current) ? fault : s.color
      const x = Math.round(column * i)
      const label = value(current) + (s.unit ? ' ' + s.unit : '')
      const size = Math.floor(clamp(column / (label.length * 1.6), 12, header === 64 ? 29 : 16))
      ctx.fillStyle = color
      ctx.fillRect(x, 4, 4, size + 4)
      const edge = x + 15 + label.length * size * 0.6
      text(ctx, label, x + 14, 6 + size / 2, size, color, true)
      if (edge < x + column - 50) text(ctx, fit(ctx, s.label, column - (edge - x) - 24, font),
        edge + 12, 7 + size / 2, font, ink.dim)
    })
    if (bottom <= header || right <= left) return
    const y = (v: number) => bottom - clamp((v - min) / (max - min)) * (bottom - header)
    const ticks = Math.max(2, Math.min(5, Math.floor((bottom - header) / 31)))
    const divs = Math.max(2, Math.min(6, Math.floor((right - left) / 95)))
    ctx.fillStyle = ink.divider
    for (let i = 0; i <= ticks; i++) {
      const v = min + (max - min) * i / ticks
      const py = Math.round(y(v))
      ctx.fillStyle = ink.divider
      ctx.fillRect(left, py, right - left, 1)
      text(ctx, v.toFixed(max - min < 5 ? 2 : 0), left - 11, py, font - 1, ink.dim, false, 'right')
    }
    for (let i = 0; i <= divs; i++) {
      const x = Math.round(left + (right - left) * i / divs)
      ctx.fillStyle = ink.divider
      ctx.fillRect(x, header, 1, bottom - header)
      const stamp = Math.max(0, opts.t - seconds * (1 - i / divs))
      text(ctx, timecode(stamp).slice(0, 5), x, h - font / 2, font - 1, ink.dim, false,
        i === divs ? 'right' : 'center')
    }
    series.forEach(({ color, limit, points }, index) => {
      const path = new Path2D(), alert = new Path2D()
      let peak = -Infinity, px = 0, connected = false
      const dx = (right - left) / Math.max(1, points.length - 1)
      for (let i = 0; i < points.length; i++) {
        const v = points[i]
        if (!Number.isFinite(v)) { connected = false; continue }
        const x = left + i * dx, py = y(v)
        if (v > peak) { peak = v; px = x }
        if (!connected) path.moveTo(x, py)
        else {
          const prev = points[i - 1]
          const segment = (line: Path2D) => {
            if (opts.smooth) line.bezierCurveTo(x - dx / 2, y(prev), x - dx / 2, py, x, py)
            else line.lineTo(x, py)
          }
          segment(path)
          if (Math.max(v, prev) > limit) {
            alert.moveTo(x - dx, y(prev))
            segment(alert)
          }
        }
        connected = true
      }
      if (!index && points.length > 1 && points.every(Number.isFinite)) {
        const fill = new Path2D(path)
        fill.lineTo(right, bottom)
        fill.lineTo(left, bottom)
        fill.closePath()
        const gradient = ctx.createLinearGradient(0, header, 0, bottom)
        gradient.addColorStop(0, color)
        gradient.addColorStop(1, 'transparent')
        ctx.save()
        ctx.globalAlpha *= 0.25
        ctx.fillStyle = gradient
        ctx.fill(fill)
        ctx.restore()
      }
      ctx.lineWidth = index ? 2.5 : 3
      ctx.lineJoin = 'round'
      ctx.strokeStyle = color
      ctx.stroke(path)
      ctx.strokeStyle = fault
      ctx.stroke(alert)
      if (peak > limit) {
        const py = y(peak)
        ctx.save()
        ctx.setLineDash([4, 5])
        ctx.lineWidth = 1
        ctx.beginPath()
        ctx.moveTo(px, py)
        ctx.lineTo(px, bottom)
        ctx.stroke()
        ctx.restore()
        ctx.fillStyle = fault
        ctx.fillRect(px - 4, py - 4, 8, 8)
        const label = value(peak)
        const tagWidth = Math.ceil(font * 0.6 * label.length) + 12
        const tagX = Math.round(px + (px + tagWidth < w - 10 ? 10 : -tagWidth - 10))
        const tagY = Math.round(py - 6)
        ctx.fillStyle = ink.pane
        ctx.fillRect(tagX, tagY - font / 2 - 3, tagWidth, font + 6)
        text(ctx, label, tagX + 6, tagY, font, fault, true)
      }
      const last = points[points.length - 1]
      if (Number.isFinite(last)) {
        ctx.fillStyle = last > limit ? fault : color
        ctx.beginPath()
        ctx.arc(right, y(last), 5, 0, Math.PI * 2)
        ctx.fill()
      }
    })
  })
}

export type MatrixCell = number | { value?: number; color?: string; text?: string; textColor?: string }
export type MatrixOptions = Base & {
  rows: number; cols: number; cell: (row: number, column: number, t: number) => MatrixCell
  rowLabel?: (row: number) => string; colLabel?: (column: number) => string
  legend?: string
}

export function drawMatrixHeatmap(ctx: Context, rect: Rect, opts: MatrixOptions) {
  widget(ctx, rect, opts, (w, h, ink) => {
    const { rows, cols } = opts
    if (rows < 1 || cols < 1) return
    const font = Math.floor(clamp(w / 27, 12, 17))
    const top = opts.colLabel ? font + 14 : 0
    const left = opts.rowLabel ? font * 3.5 : 0
    const dx = (w - left) / cols, dy = (h - top - (opts.legend ? 38 : 0)) / rows
    if (dx <= 0 || dy <= 0) return
    const gap = Math.min(4, Math.floor(Math.min(dx, dy) / 8))
    const shade = (v: number) => {
      const level = clamp(v)
      const tint = ink.shades[Math.round(level * (ink.shades.length - 1))]
      return `color-mix(in srgb, ${ink.pane}, ${tint} ${Math.round(20 + 80 * level)}%)`
    }
    for (let c = 0; c < cols; c++) if (opts.colLabel && dx > 15) {
      text(ctx, opts.colLabel(c), Math.round(left + (c + 0.5) * dx), font / 2 + 2, font - 2, ink.dim, false, 'center')
    }
    for (let r = 0; r < rows; r++) {
      const y = top + Math.round(r * dy)
      const height = Math.round((r + 1) * dy) - Math.round(r * dy) - gap
      if (opts.rowLabel && dy > font) text(ctx, opts.rowLabel(r), 0, y + height / 2, font - 1, ink.dim)
      for (let c = 0; c < cols; c++) {
        const raw = opts.cell(r, c, opts.t)
        const cell = typeof raw === 'number' ? { value: raw } : raw
        const v = cell.value ?? 0, invalid = !Number.isFinite(v)
        const label = cell.text ?? (invalid ? Number.isNaN(v) ? 'NaN' : 'inf' : '')
        const x = Math.round(left + dx * c)
        const width = Math.round(left + dx * (c + 1)) - x - gap
        ctx.fillStyle = cell.color ?? (invalid ? fault : shade(v))
        ctx.fillRect(x, y, width, height)
        if (label) {
          const size = Math.floor(Math.min(height * 0.7, (width - 2) / (0.6 * label.length), 18))
          if (size >= 8) text(ctx, label, x + width / 2, y + height / 2, size,
            cell.textColor ?? (invalid || v > 0.46 ? ink.pane : ink.frost), true, 'center')
        }
      }
    }
    if (opts.legend) {
      const span = Math.floor(w * 0.4 / 16)
      text(ctx, fit(ctx, opts.legend, w - 16 * span - 12, font), 0, h - 12, font, ink.dim)
      for (let i = 0; i < 16; i++) {
        ctx.fillStyle = shade(i / 15)
        ctx.fillRect(w - (16 - i) * span, h - 18, span - 1, 12)
      }
    }
  })
}

export type ProbabilityOptions = Base & {
  items: readonly { label: string; value: Value; color?: string }[]
  selected?: number; precision?: number
}

export function drawProbBars(ctx: Context, rect: Rect, opts: ProbabilityOptions) {
  widget(ctx, rect, opts, (w, h, ink) => {
    if (!opts.items.length) return
    const probs = opts.items.map(item => clamp(valueAt(item.value, opts.t)))
    const selected = opts.selected ?? probs.indexOf(Math.max(...probs))
    const row = h / opts.items.length
    const font = Math.floor(clamp(Math.min(w / 21, row / 3), 10, 22))
    const digits = Math.floor(clamp(opts.precision ?? 2, 0, 6))
    opts.items.forEach(({ label, color }, i) => {
      const y = Math.round(row * i + row / 2)
      const v = probs[i], chosen = i === selected
      const tint = color ?? (chosen ? ink.mint : ink.cyan)
      const left = font * 2.1
      const compact = row < 40
      const ty = y - (compact ? 0 : font * 0.55)
      text(ctx, chosen ? '▶' : pad(i + 1), 2, ty, font - 3, chosen ? tint : ink.line, chosen)
      text(ctx, fit(ctx, label, w * (compact ? 0.3 : 0.54), font), left, ty, font, chosen ? tint : ink.frost, chosen)
      text(ctx, (v * 100).toFixed(digits) + '%', w - 2, ty, font, chosen ? tint : ink.dim, true, 'right')
      const x = compact ? Math.round(w * 0.45) : Math.round(left)
      const width = Math.round(w - x - (compact ? (6 + digits) * font * 0.6 : 3))
      const height = Math.floor(clamp(row * 0.16, 4, 14))
      const top = Math.round((compact ? y : y + font * 0.75) - height / 2)
      if (width <= 0) return
      ctx.fillStyle = ink.title
      ctx.fillRect(x, top, width, height)
      ctx.fillStyle = tint
      ctx.fillRect(x, top, width * v, height)
      ctx.fillStyle = ink.pane
      for (let j = 10; j < width; j += 10) ctx.fillRect(x + j, top, 1, height)
    })
  })
}

export type TraceEntry = {
  at: number; kind: 'thought' | 'tool_call' | 'kv_cache' | 'result'
  message: string; icon?: string; details?: readonly string[]; collapsed?: boolean
}
export type TraceOptions = Base & { entries: readonly TraceEntry[]; fontSize?: number }

export function drawReasoningTrace(ctx: Context, rect: Rect, opts: TraceOptions) {
  widget(ctx, rect, opts, (w, h, ink) => {
    const font = opts.fontSize ?? Math.floor(clamp(w / 35, 12, 20))
    const pitch = Math.round(font * 1.63)
    const colors = { thought: ink.cyan, tool_call: ink.purple, kv_cache: ink.mint, result: ink.cream }
    const lines = opts.entries.filter(entry => entry.at <= opts.t).flatMap(entry => [
      { entry, detail: '' }, ...(entry.collapsed ? [] : entry.details ?? []).map(detail => ({ entry, detail })),
    ])
    const visible = lines.slice(-Math.max(1, Math.floor(h / pitch)))
    const stampWidth = Math.round(font * 5.7)
    visible.forEach(({ entry, detail }, i) => {
      const y = Math.round((i + 0.5) * pitch)
      const tint = colors[entry.kind]
      if (detail) {
        ctx.fillStyle = ink.divider
        ctx.fillRect(stampWidth + 5, y - pitch / 2, 2, pitch)
        text(ctx, fit(ctx, detail, w - stampWidth - 26, font - 1), stampWidth + 23, y, font - 1, ink.dim)
        return
      }
      const icon = entry.icon ?? (entry.details?.length ? entry.collapsed ? '▸' : '▾' : '>')
      const prefix = icon + ' ' + entry.kind + ':'
      const x = Math.round(stampWidth + (prefix.length + 1) * font * 0.6)
      text(ctx, timecode(entry.at), 0, y, font - 2, ink.line)
      text(ctx, prefix, stampWidth, y, font, tint, true)
      const folded = entry.collapsed && entry.details?.length ? ' [+' + entry.details.length + ']' : ''
      text(ctx, fit(ctx, entry.message + folded, w - x - 8, font), x, y, font, ink.frost)
    })
  })
}

export type Unit = {
  code: string; status: 'OK' | 'PASS' | 'FAIL' | 'EPERM' | 'DENY' | 'LOCKED'
  indent?: number; at?: number; durationMs?: number
}
export type ChecklistOptions = Base & { items: readonly Unit[]; badgeSide?: 'start' | 'end' }

export function drawUnitChecklist(ctx: Context, rect: Rect, opts: ChecklistOptions) {
  widget(ctx, rect, opts, (w, h, ink) => {
    const items = opts.items.filter(item => (item.at ?? 0) <= opts.t)
    if (!items.length) return
    const colors = { OK: ink.cyan, PASS: ink.mint, FAIL: fault, EPERM: '#ffbc77', DENY: '#ff9968', LOCKED: '#ffca64' }
    const font = Math.floor(clamp(Math.min(w / 32, h / items.length / 1.5), 11, 21))
    const pitch = Math.min(font * 2.2, h / items.length)
    items.forEach(({ status, code, indent = 0, durationMs }, i) => {
      const y = Math.round((i + 0.5) * pitch)
      const tint = colors[status]
      const trailing = opts.badgeSide === 'end'
      const right = w - (durationMs === undefined ? 0 : font * 5.7)
      text(ctx, '[' + status + ']', trailing ? right : 0, y, font - 1, tint, true, trailing ? 'right' : 'left')
      let x = Math.round(font * ((trailing ? 0 : 5.2) + indent * 1.15))
      const end = right - (trailing ? font * 5.2 : 0)
      const snippet = fit(ctx, code, end - x, font)
      for (const token of snippet.match(/"[^"]*"|'[^']*'|\w+|\s+|./g) ?? []) {
        const color = /^(assert|await|test|expect|return)$/.test(token) ? ink.purple
          : /^['"]/.test(token) ? ink.cream : /^\d/.test(token) ? ink.cyan
          : /^[^\w ]/.test(token) ? ink.dim : ink.frost
        text(ctx, token, Math.round(x), y, font, color)
        x += ctx.measureText(token).width
      }
      if (durationMs !== undefined) text(ctx, durationMs.toFixed(1) + ' ms', w - 1, y, font - 3, ink.dim, false, 'right')
    })
  })
}
