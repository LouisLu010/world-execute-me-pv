import { mono, text, type Context } from './grid'
import type { Palette } from './theme'

export type Telemetry = {
  badge: string
  temp: number
  ctx: string
  drm?: string
  kvHit?: string
  highlight: boolean | 'temp' | 'ctx'
}

export const defaults: Readonly<Telemetry> = {
  badge: 'SANDBOX', temp: 0.7, ctx: '12k/128k', highlight: false,
}

export function patchTelemetry(base: Telemetry, patch: Partial<Telemetry>): Telemetry {
  const { badge = base.badge, temp = base.temp, ctx = base.ctx, highlight = base.highlight } = patch
  if (!Number.isFinite(temp) || ![true, false, 'temp', 'ctx'].includes(highlight)) {
    throw RangeError('Invalid telemetry')
  }
  const field = (s: string, limit: number) => Array.from(s.trim()).slice(0, limit).join('')
  const next: Telemetry = { badge: field(badge, 28) || defaults.badge, temp, ctx: field(ctx, 24) || defaults.ctx, highlight }
  for (const key of ['drm', 'kvHit'] as const) {
    const value = patch[key] ?? base[key]
    if (value !== undefined) next[key] = field(value, 16)
  }
  return next
}

export function drawTelemetry(ctx: Context, ink: Palette, data: Telemetry) {
  const alert = '#ff5964'
  const color = (key: 'temp' | 'ctx') => data.highlight === true || data.highlight === key ? alert : ink.frost
  const badgeColor = data.highlight === true ? alert : ink.mint
  // Lay out from the fixed BPM divider. Only condense for unusually long labels.
  ctx.save()
  ctx.translate(1600, 29)
  ctx.font = '700 21px ' + mono
  const x = -Math.round(ctx.measureText(data.badge).width)
  const fields = [
    ['TEMP: ', ink.dim], [data.temp.toFixed(2), color('temp')],
    [' | CTX: ', ink.dim], [data.ctx, color('ctx')],
  ]
  if (data.drm) fields.push([' | DRM: ', ink.dim], [data.drm, data.highlight === true ? alert : ink.cream])
  if (data.kvHit) fields.push([' | KV_HIT: ', ink.dim], [data.kvHit, data.highlight === true ? alert : ink.cyan])
  const size = data.kvHit && data.drm ? 19 : 21
  ctx.font = size + 'px ' + mono
  let left = x - 46
  const items = fields.reverse().map(([value, tint]) => {
    left -= ctx.measureText(value).width
    return { value, tint, left: Math.round(left) }
  })
  ctx.scale(Math.min(1, (1600 - 766) / -left), 1)
  for (const item of items) text(ctx, item.value, item.left, 0, size, item.tint)
  ctx.beginPath()
  ctx.arc(x - 20, 0, 6, 0, 2 * Math.PI)
  ctx.fillStyle = badgeColor
  ctx.fill()
  text(ctx, data.badge, x, 0, 21, badgeColor, true)
  ctx.restore()
}
