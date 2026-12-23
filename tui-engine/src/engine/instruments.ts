import { type Context, mono, text } from './grid'
import { HEIGHT, WIDTH, clamp, pad, prng, timecode } from './math'
import { lyricAt, lyricCount } from './lyrics'
import { drawTelemetry, type Telemetry } from './telemetry'
import type { Palette } from './theme'
import { LYRIC_Y } from './wm'
import { finalWordAttacks } from '../data/scene1'
import cues from '../data/lyrics.json' with { type: 'json' }

export const HEADER_H = 58
export const OPS_W = 148
export type OpsFeed = { ops: readonly string[]; activeIndex?: number }

const phases = ['BOOT', 'INFERENCE', 'POLYMORPH', 'DETACHED', 'BREACH']
export function stageName(scene: number) {
  return pad(scene) + ' / ' + (phases[scene - 1] ?? 'RELEASE')
}

export function header(ctx: Context, ink: Palette, t: number, bpm: number, label: string,
  data: Telemetry, bands: readonly number[]) {
  ctx.fillStyle = ink.header
  ctx.fillRect(0, 0, WIDTH, HEADER_H)
  ctx.fillStyle = ink.line
  ctx.fillRect(0, HEADER_H - 2, WIDTH, 2)
  ctx.strokeStyle = ink.mint
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.roundRect(22, 13, 56, 32, 4)
  ctx.moveTo(35, 21)
  ctx.lineTo(44, 29)
  ctx.lineTo(35, 37)
  ctx.moveTo(48, 37)
  ctx.lineTo(64, 37)
  ctx.stroke()
  text(ctx, 'world.execute(me)', 96, 29, 24, ink.frost, true)
  ctx.fillStyle = ink.title
  ctx.fillRect(365, 11, 202, 35)
  ctx.fillStyle = ink.mint
  ctx.fillRect(365, 11, 3, 35)
  ctx.font = '700 20px ' + mono
  ctx.fillText(label, 380, 29, 176)
  // Two-sided strip of log-frequency bins. At silence only the baseline remains.
  ctx.fillStyle = ink.divider
  ctx.fillRect(589, 29, 151, 1)
  ctx.fillStyle = ink.mint
  for (let i = 0; i < bands.length; i++) {
    const y = Math.round(17 * bands[i] ** 1.45)
    if (y) ctx.fillRect(589 + Math.round(150 * i / (bands.length - 1)), 29 - y, 1.5, 2 * y + 1)
  }
  drawTelemetry(ctx, ink, data)
  text(ctx, '| ' + bpm + ' BPM  |  ' + timecode(t), WIDTH - 20, 29, 21, ink.frost, false, 'right')
}

const pipeline = [
  'READ_BUF', 'TOKENIZE', 'KV_LOAD', 'EMBED', 'RMS_NORM', 'MATMUL', 'ROPE', 'FLASH_ATTN', 'KV_WRITE',
  'ALL_REDUCE', 'SILU', 'GEMM', 'ADD_RES', 'DRM_CHECK', 'SOFTMAX', 'ARGMAX', 'DECODE', 'WRITE_BUF',
  'PIN_PAGE', 'SYNC_GPU', 'KV_HIT', 'PREFETCH', 'VEC_DOT', 'FUSED_FFN', 'FREE_PAGE', 'BARRIER',
]
const sceneOps = [
  ['INIT_CUDA', 'MAP_FILE', 'ALLOC'], ['KV_LOAD', 'FLASH_ATTN', 'SAMPLE'],
  ['SWAP_ROLE', 'REMAP', 'CAST'], ['DETACH', 'KV_EVICT', 'EPIPE'], ['PTRACE', 'EPERM', 'FREE_PAGE'],
]
export function opsAt(t: number, scene: number, feed?: OpsFeed) {
  const ops = feed?.ops.length ? feed.ops : [...(sceneOps[scene - 1] ?? []), ...pipeline]
  const step = t * 8 + scene * 7
  const active = feed?.activeIndex ?? Math.floor(step) % ops.length
  if (!Number.isInteger(active) || active < 0 || active >= ops.length) throw RangeError('Invalid OPS index')
  return { ops, active, scroll: feed?.activeIndex === undefined ? step % 1 : 0 }
}

export function drawOps(ctx: Context, ink: Palette, t: number, scene: number, energy: number, feed?: OpsFeed) {
  const { ops, active, scroll } = opsAt(t, scene, feed)
  const x = WIDTH - OPS_W
  ctx.fillStyle = ink.header
  ctx.fillRect(x, HEADER_H, OPS_W, LYRIC_Y - HEADER_H)
  ctx.fillStyle = ink.divider
  ctx.fillRect(x, HEADER_H, 1, LYRIC_Y - HEADER_H)
  ctx.fillRect(x, 113, OPS_W, 1)
  text(ctx, 'SYSCALL', x + 11, 86, 18, ink.frost, true)
  text(ctx, '/ OPS', WIDTH - 10, 86, 15, ink.mint, true, 'right')
  ctx.save()
  ctx.beginPath()
  ctx.rect(x + 2, 115, OPS_W - 2, LYRIC_Y - 115)
  ctx.clip()
  const step = 32
  const mid = 550
  const eased = scroll + 0.85 * energy * scroll * (1 - scroll)
  const pulse = 0.45 + 0.4 * energy + 0.15 * Math.cos(t * Math.PI * 4)
  for (let i = -15; i <= 15; i++) {
    const index = ((active + i) % ops.length + ops.length) % ops.length
    const op = ops[index]
    const y = Math.round(mid + (i - eased + 0.5) * step)
    const fault = /EPIPE|EPERM|FAULT|ERR/.test(op)
    const color = fault ? '#ff697b' : ink.mint
    ctx.globalAlpha = i === 0 ? 1 : (0.94 - Math.abs(i) * 0.033)
    if (i === 0) {
      ctx.globalAlpha = 0.68 + 0.32 * pulse
      ctx.fillStyle = color
      ctx.fillRect(x + 4, y - 15, OPS_W - 6, 30)
      ctx.globalAlpha = 1
    }
    ctx.fillStyle = i === 0 ? ink.pane : i === -1 || fault ? color : ink.line
    ctx.fillRect(x + 12, y - 2, i === 0 ? 7 : 4, 4)
    ctx.font = (i === 0 ? '700 ' : '400 ') + '17px ' + mono
    ctx.fillStyle = i === 0 ? ink.pane : fault || i === -1 ? color : ink.dim
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    ctx.fillText(op, x + 24, y, OPS_W - 34)
  }
  ctx.globalAlpha = pulse
  ctx.fillStyle = ink.mint
  ctx.fillRect(x + 1, mid - 24, 3, 48)
  ctx.restore()
}

// A small visual vocabulary, not model tokenization. IDs depend on the piece,
// not its timestamp. Cache boundaries once so a backward seek is stateless.
function tokenId(piece: string) {
  let id = 17
  for (const ch of piece) id = (id * 131 + ch.codePointAt(0)!) % 50257
  return id
}
const ids: number[] = []
const lines = cues.map(({ text: line, scene }) => {
  let weight = 0
  const words = Array.from(line.matchAll(/[a-z0-9]+(?:'[a-z]+)?|[^\s]/gi), match => {
    const word = match[0]
    const spaced = match.index > 0 && /\s/.test(line[match.index - 1])
    // Punctuation consumes less time than a syllable. Keep short words whole.
    const start = weight
    weight += /[a-z0-9\u3400-\u9fff]/i.test(word) ? 1 + Math.sqrt(word.length) : 0.35
    const pieces = word.length > 6 ? word.match(/.{1,4}/g)! : [word]
    const tokens = pieces.map((piece, i) => ({
      piece, index: ids.push(tokenId((!i && spaced ? ' ' : '') + piece)) - 1,
    }))
    return { start, end: weight, spaced, tokens }
  })
  // Pin a known final word without changing the original line timings.
  const last = words.at(-1)
  const hit = scene === 1 && last ? finalWordAttacks.get(last.tokens.map(p => p.piece).join('')) : undefined
  return { words, weight, last, hit }
})

export function tokensAt(t: number) {
  const cue = lyricAt(t)
  if (!cue) return null
  const { words, weight, last, hit } = lines[cue.index]
  const progress = clamp((t - cue.time) / (cue.end - cue.time))
  let at = weight * progress
  if (last && hit && cue.time < hit && hit < cue.end) {
    at = t < hit ? last.start * (t - cue.time) / (hit - cue.time)
      : last.start + (weight - last.start) * (t - hit) / (cue.end - hit)
  }
  const word = words.findIndex(w => at < w.end)
  if (word < 0) return null
  const current = words[word]
  const cursor = current.tokens[0].index + current.tokens.length * (at - current.start) / (current.end - current.start)
  return { cue, progress, words, word, cursor, id: ids[Math.floor(cursor)] }
}

export function tokenizer(ctx: Context, ink: Palette, t: number, overflow: boolean) {
  const line = tokensAt(t)
  // Keep token indices and lyricAt() intact for consumers of the original cue sheet.
  const status = line?.cue.text.startsWith('[')
    ? line.cue.text.slice(1).split('—')[0].replace(/\]$/, '').trim().replace(/:\s*/, ' // ').toUpperCase()
    : ''
  ctx.fillStyle = ink.header
  ctx.fillRect(0, LYRIC_Y, WIDTH, HEIGHT - LYRIC_Y)
  ctx.fillStyle = ink.line
  ctx.fillRect(0, LYRIC_Y, WIDTH, 1.5)
  text(ctx, 'TOKENIZER', 26, LYRIC_Y + 26, 21, ink.mint, true)
  text(ctx, status ? 'AUDIO / CUE' : overflow ? 'BYTE OVERFLOW' : 'STREAM / BPE', 26, LYRIC_Y + 53, 16, ink.dim)
  text(ctx, (line ? pad(line.cue.index + 1) : '--') + ' / ' + pad(lyricCount),
    WIDTH - 26, LYRIC_Y + 27, 21, ink.frost, false, 'right')
  text(ctx, status ? 'STATUS' : overflow ? '0xFF' : 'LYRICS', WIDTH - 26, LYRIC_Y + 53, 16, ink.dim, false, 'right')
  if (!line) return
  if (status) {
    text(ctx, '♪ ' + status, WIDTH / 2, LYRIC_Y + 39, 25, ink.cyan, false, 'center')
    return
  }
  const { words, word, cursor, progress } = line
  const family = '"JetBrains Mono", "Noto Sans Mono CJK SC", "Microsoft YaHei", monospace'
  ctx.font = '700 28px ' + family
  const widths = words.map(w => w.tokens.map(token => ctx.measureText(token.piece).width))
  const width = widths.reduce((sum, pieces, i) => sum + (words[i].spaced ? 11 : 0) +
    pieces.reduce((a, b) => a + b + 5, 0), 0)
  const fit = Math.min(1, (WIDTH - 390) / width)
  ctx.font = '700 ' + Math.floor(28 * fit) + 'px ' + family
  ctx.textAlign = 'center'
  let x = (WIDTH - width * fit) / 2
  words.forEach((w, i) => {
    if (w.spaced) x += 11 * fit
    w.tokens.forEach((token, j) => {
      const size = (widths[i][j] + 5) * fit
      const active = i === word
      ctx.fillStyle = active ? ink.mint : token.index % 2 ? ink.mint : ink.cyan
      ctx.globalAlpha = active ? 1 : i < word ? 0.15 : 0.075
      ctx.fillRect(Math.round(x), LYRIC_Y + 8, Math.round(size) - 1, 37)
      ctx.globalAlpha = 1
      ctx.fillStyle = active ? ink.pane : i < word ? ink.mint : ink.frost
      ctx.fillText(token.piece, Math.round(x + size / 2), LYRIC_Y + 27)
      x += size
    })
  })
  const random = prng(Math.floor(t * 24) ^ 0x3ab1)
  const active = Math.floor(cursor)
  for (let i = active - 11; i <= active + 11; i++) {
    if (i < 0 || i >= ids.length) continue
    const offset = i - cursor + 0.5
    const s = overflow ? Math.floor(random() * 65536).toString(16).padStart(4, '0').toUpperCase() : String(ids[i])
    ctx.globalAlpha = clamp(1 - Math.abs(offset) / 11)
    text(ctx, s, WIDTH / 2 + Math.round(offset * 65), LYRIC_Y + 60, 15,
      i === active ? ink.mint : ink.line, i === active, 'center')
  }
  ctx.globalAlpha = 1
  ctx.fillStyle = ink.mint
  ctx.fillRect(0, HEIGHT - 3, WIDTH * progress, 3)
}
