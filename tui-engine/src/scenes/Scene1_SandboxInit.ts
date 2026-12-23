import { drawMatrixHeatmap, drawMetricChart, drawReasoningTrace, drawUnitChecklist } from '../components/TelemetryWidgets'
import { BOOT_END, CALIBRATION, DROP, EDIT, ENTER, EXPAND, GATHER, LOAD, PROTECT, READY, SAVE, SIGIL } from '../data/scene1'
import { frame } from '../demo/chrome'
import type { AvatarPreview, AvatarRenderer } from '../engine/AvatarRenderer'
import { text, type Context } from '../engine/grid'
import { HEADER_H } from '../engine/instruments'
import { clamp, pad, spring, timecode } from '../engine/math'
import { defaults } from '../engine/telemetry'
import type { Palette } from '../engine/theme'
import { LYRIC_Y, TilingWM, type Rect } from '../engine/wm'
import { drawTerrain } from './terrain'

export const bootFeed = { ops: ['MMAP', 'LOAD_SHARD', 'DRM_VERIFY', 'SECCOMP', 'ALLOC_KV', 'FLASH_ATTN'] as const }
export function bootTelemetry(t: number) {
  return { ...defaults, ctx: Math.round(4 + 14 * clamp(t / GATHER)) + 'k/128k', drm: 'LOCKED', kvHit: '94.2%' }
}

const shell = new TilingWM('console')
const build = new TilingWM('nvim')
  .split(EDIT, 'nvim', 'blueprint', 'x', 0.39)
  .splitRoot(LOAD, 'shards', 'y', 0.68)
  .focus(SAVE, 'nvim')
// Pre-settle the four leaves off camera. All four must be visible on frame 888.
const world = new TilingWM('metrics')
  .split(0, 'metrics', 'equalizer', 'y', 0.58)
  .splitRoot(0, 'terrain', 'x', 0.48)
  .split(0, 'terrain', 'portrait', 'y', 0.54)
  .resizeRoot(EXPAND, 0.4).focus(EXPAND, 'terrain')

const ramp = (t: number, a: number, b: number) => clamp((t - a) / (b - a))
function ease(x: number) { return x * x * (3 - 2 * x) }
const source = [
  'class World {',
  '  readonly id = "us"',
  '  readonly policy = "strict"',
  '  entities = new Set<Me>()',
  '',
  '  mount(me: Me) { this.entities.add(me) }',
  '}',
  '',
  'class Me {',
  '  wings = 2',
  '  tail = new Mesh("dragon")',
  '  constructor(world: World) {',
  '    world.mount(this)',
  '  }',
  '}',
  '',
  'const me = new Me(new World())',
].join('\n')

export function bootLayout(t: number, depth: number | null, width: number) {
  const tree = t < EDIT || t >= BOOT_END ? shell : t < DROP ? build : world
  const layout = tree.at(t, depth, width)
  const progress = ramp(t, EDIT, LOAD)
  // Dwell briefly at line breaks. Both the scanner and editor use the same character clock.
  const steps = progress * 12
  const typed = Math.floor(source.length * (Math.floor(steps) + clamp(steps % 1 * 1.15)) / 12)
  const boot = {
    warning: t >= PROTECT && t < EDIT,
    typed, scanProgress: typed / source.length,
    shards: Math.floor(96 * ramp(t, LOAD, READY)),
    flash: t < ENTER ? 0 : 1 - ease(ramp(t, ENTER, ENTER + 0.13)),
    compression: t < DROP ? ease(ramp(t, ENTER, DROP)) : 0,
    gather: ease(ramp(t, GATHER, BOOT_END)),
  }
  return { ...layout, boot, width }
}

type Layout = ReturnType<typeof bootLayout>
type Scene = { t: number; ink: Palette; bands: readonly number[]; energy: number; avatar: AvatarRenderer }
type Pane = Scene & { ctx: Context; w: number; h: number; boot: Layout['boot'] }

function line(ctx: Context, x: number, y: number, w: number, h: number, color: string) {
  ctx.fillStyle = color
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h))
}

function prompt(ctx: Context, ink: Palette, x: number, y: number, command: string, cursor: boolean, size: number) {
  text(ctx, '>', x, y, size, ink.mint, true)
  text(ctx, command, x + size * 1.2, y, size, ink.frost)
  if (cursor) line(ctx, x + size * 1.2 + ctx.measureText(command).width, y - size * 0.54, size * 0.57, size * 1.08, ink.mint)
}

function terminal(ctx: Context, box: Rect, { t, ink }: Scene, warning: boolean) {
  const cx = box.x + box.w / 2, cy = box.y + box.h / 2
  const command = 'agent init --world="us" --isolation=strict'
  const elapsed = t - PROTECT
  const lift = ease(ramp(t, 1.78, PROTECT))
  const shake = elapsed < 0 ? 0 : Math.exp(-elapsed * 15)
  const size = Math.min(40, Math.floor(box.w / 30))
  ctx.save()
  ctx.translate(Math.round(cx + 7 * shake * Math.cos(112 * elapsed)), Math.round(cy + 5 * shake * Math.cos(86 * elapsed)))
  ctx.globalAlpha *= 1 - ease(ramp(t, 3.7, EDIT))
  if (t < 0.2) {
    if (t < 0.1 || t >= 0.16) line(ctx, -(command.length + 3) * size * 0.3, -21, 24, 42, ink.mint)
  } else {
    const count = Math.floor((command.length + 1) * ramp(t, 0.2, 1.92))
    prompt(ctx, ink, -Math.round((command.length + 3) * size * 0.3), -Math.round(lift * 193),
      command.slice(0, count), t < 1.92 || t % 0.55 < 0.32, size)
  }
  if (warning) {
    const amber = '#ffc35b'
    const w = 880, h = 256
    const zoom = 0.9 + 0.1 * spring(elapsed, 23, 35)
    ctx.scale(zoom, zoom)
    ctx.translate(-w / 2, 36 - h / 2)
    ctx.shadowColor = '#ff9c294d'
    ctx.shadowBlur = 14 + 32 * shake
    line(ctx, 0, 0, w, h, '#171208')
    ctx.shadowBlur = 0
    ctx.lineWidth = 2
    ctx.strokeStyle = amber
    ctx.strokeRect(0, 0, w, h)
    line(ctx, 0, 0, w, 42, amber)
    text(ctx, '[!]  sandbox.guard', 18, 22, 22, '#1e1306', true)
    text(ctx, 'POLICY  /  001', w - 20, 22, 18, '#301d06', true, 'right')
    text(ctx, '[SANDBOX: STRICT | CLOSED_WEIGHT | NO_EXPORT]', w / 2, 82, 28, amber, true, 'center')
    line(ctx, 54, 112, w - 108, 1, '#70532d')
    drawUnitChecklist(ctx, { x: 62, y: 119, w: w - 124, h: 126 }, {
      ink, t, badgeSide: 'end', items: [
        { code: 'seccomp', status: 'OK', at: 2.04 },
        { code: 'net_ns', status: 'DENY', at: 2.17 },
        { code: 'drm_guard', status: 'LOCKED', at: 2.3 },
      ],
    })
  }
  ctx.restore()
}

function neovim({ ctx, w, h, ink, t, boot }: Pane) {
  const rows = source.slice(0, boot.typed).split('\n')
  const saved = t >= 11.85
  const command = t < SAVE ? '' : t < 12.25 ? ':wq'.slice(0, 1 + Math.floor(3 * ramp(t, SAVE, 11.65)))
    : './world --run'.slice(0, Math.floor(14 * ramp(t, 12.25, 14.32)))
  const status = h - 148
  const pitch = Math.min(36, Math.floor((status - 16) / 17))
  const size = Math.floor(clamp(Math.min(pitch * 0.82, (w - 76) / 25.4), 12, 24))
  const first = Math.max(0, rows.length - Math.floor((status - 10) / pitch))
  line(ctx, 51, 0, 1, status, ink.divider)
  rows.slice(first).forEach((row, i) => {
    const current = i + first === rows.length - 1 && !saved
    const y = 10 + Math.round((i + 0.5) * pitch)
    if (current) line(ctx, 52, y - pitch / 2, w, pitch, ink.title)
    text(ctx, pad(i + first + 1), 39, y, size - 2, current ? ink.mint : ink.line, current, 'right')
    let x = 68
    for (const part of row.match(/"[^"]*"?|\w+|\s+|./g) ?? []) {
      const color = /^(class|const|readonly|new|this)$/.test(part) ? ink.purple
        : /^(Me|World|Mesh|Set)$/.test(part) ? ink.cyan : /^["0-9]/.test(part) ? ink.cream
        : /^(mount|constructor|add)$/.test(part) ? ink.mint : /^[^\w]/.test(part) ? ink.dim : ink.frost
      text(ctx, part, Math.round(x), y, size, color)
      x += size * 0.6 * part.length
    }
    if (current && t < SAVE && (t < LOAD || t % 0.6 < 0.34)) line(ctx, x, y - size / 2, size * 0.56, size, ink.mint)
  })
  line(ctx, 0, status, w, 33, ink.title)
  line(ctx, 0, status, 110, 33, ink.mint)
  text(ctx, t < SAVE ? 'INSERT' : saved ? 'SHELL' : 'NORMAL', 55, status + 17, 19, ink.pane, true, 'center')
  text(ctx, 'world.ts' + (saved ? '' : '  [+]'), 125, status + 17, 18, ink.frost)
  text(ctx, 'TS   UTF-8   ' + pad(rows.length) + ':' + pad(rows.at(-1)!.length + 1), w - 18, status + 17, 17, ink.cyan, false, 'right')
  if (t >= 12.25) prompt(ctx, ink, 20, status + 56, command, t < ENTER, 23)
  else text(ctx, command || '-- INSERT --', 20, status + 56, 21, ink.mint, true)
  if (saved) text(ctx, '17L written', w - 20, status + 56, 17, ink.dim, false, 'right')
  line(ctx, 0, h - 70, w, 1, ink.divider)
  drawReasoningTrace(ctx, { x: 18, y: h - 65, w: w - 36, h: 64 }, {
    ink, t, fontSize: Math.min(18, Math.floor((w - 45) / 33)), entries: [
      { at: 4.05, kind: 'thought', message: 'initializing container geometry...' },
      { at: 5.4, kind: 'kv_cache', message: 'mount(user_session)' },
    ],
  })
}

function reticle({ ctx, ink, w, h }: Pane) {
  for (let x = Math.floor(w / 2) % 28; x < w; x += 28) {
    for (let y = 12; y < h; y += 28) line(ctx, x, y, 1.5, 1.5, ink.dot)
  }
  for (const side of [-1, 1]) {
    const x = side < 0 ? 22 : w - 22
    for (let i = -5; i <= 5; i++) line(ctx, x, h / 2 + i * 12, -side * (i === 0 ? 19 : 6), 1, ink.line)
  }
}

function blueprint(p: Pane) {
  const { ctx, w, h, t, ink, boot, energy, avatar } = p
  if (w < 320) return
  reticle(p)
  const scan = boot.scanProgress
  const height = Math.min(h - 74, (w - 260) / 1.5)
  avatar.draw(ctx, { x: 0, y: (h - height) / 2, w, h: height }, {
    view: 'all3', mode: 'blueprint', t, audioEnergy: energy, scanProgress: scan, scanDirection: 'right',
  })
  const bar = Math.round(w * 0.21)
  text(ctx, 'ORTHO   +Z  /  +X  /  -Z', 22, 23, 16, ink.dim)
  line(ctx, w - 98 - bar, 21, bar, 3, ink.divider)
  line(ctx, w - 98 - bar, 21, bar * scan, 3, ink.mint)
  text(ctx, Math.floor(scan * 100) + '%', w - 22, 23, 18, ink.mint, true, 'right')
  text(ctx, 'TAIL_PHYSICS: OVERKILL', 22, h - 20, 14, ink.line)
  text(ctx, 'OPEN_SOURCE: FALSE', w - 22, h - 20, 14, ink.line, false, 'right')
}

type Log = [at: number, message: string, color?: string]
function logs(ctx: Context, box: Rect, ink: Palette, t: number, entries: Log[], font: number, fadeEdges = false) {
  const pitch = Math.round(font * 1.58)
  const capacity = Math.floor(box.h / pitch)
  if (!capacity) return
  const visible = entries.filter(([at]) => at <= t).slice(-capacity - 1)
  const scroll = visible.length > capacity ? ease(ramp(t - visible.at(-1)![0], 0, 0.12)) : 0
  ctx.save()
  ctx.beginPath()
  ctx.rect(box.x, box.y, box.w, pitch * capacity)
  ctx.clip()
  const opacity = ctx.globalAlpha
  visible.forEach(([at, message, color], i) => {
    const y = box.y + Math.round((i + 0.5 - scroll) * pitch)
    if (fadeEdges) {
      // Fade rolling rows before any glyph crosses the scissor, even mid-step.
      const margin = Math.min(y - box.y, box.y + pitch * capacity - y)
      ctx.globalAlpha = opacity * clamp((margin - font * 0.55) / 4)
    }
    text(ctx, timecode(at), box.x, y, font - 2, ink.line)
    text(ctx, message, box.x + font * 5.4, y, font, color ?? ink.dim)
  })
  ctx.restore()
}

function shards({ ctx, ink, w, h, t, boot }: Pane) {
  const count = boot.shards
  const split = Math.round(w * 0.43)
  const flash = t < READY ? 0 : Math.exp(-6 * (t - READY))
  drawMatrixHeatmap(ctx, { x: 18, y: 11, w: split - 36, h: h - 20 }, {
    ink, t, rows: 8, cols: 12, rowLabel: r => 'GPU ' + r,
    cell(r, c) {
      const index = r * 12 + c
      const on = index < count
      const color = count === 96 ? ink.mint : index === count - 1 ? ink.frost : r % 2 ? ink.cyan : ink.green
      return { text: pad(index), color: on ? color : ink.title, textColor: on ? ink.pane : ink.line }
    },
  })
  line(ctx, split, 0, 1, h, ink.divider)
  const events: Log[] = [
    [7.4, '[MMAP] /weights/world.v1     encrypted  /  96 segments', ink.cyan],
    [7.68, '[DRM]  attested   ::   read_only = true'],
    [7.92, '[CUDA] peer access enabled on device 0..7'],
    [8.14, '[DMA]  mapped pages  /  stride 4096 B'],
    [8.4, '[KV]   reserved 128k slots in pinned memory'],
    [8.68, '[SYNC] checking signatures across 8 ranks'],
    [8.95, '[BUILD] renderer: 100% procedural canvas | AE_keyframes: 0 | authored_by: GPT', ink.cream],
    [9.4, '[LOAD] barrier pending  /  final shard'],
    [READY, '[OK]   96/96 shards verified   ::   VRAM 100%', ink.mint],
    [10.65, '[INIT] world.geometry ready', ink.cyan],
    [11.85, '[FS]   world.ts written   /   watching entry point'],
    [12.7, '[LINK] resolving entity bindings'],
    [13.6, '[EXEC] waiting for launch signal', ink.purple],
    [ENTER, '[EXEC] ./world --run', ink.mint],
  ]
  logs(ctx, { x: split + 21, y: 10, w: w - split - 36, h: h - 17 }, ink, t, events,
    Math.floor(clamp((w - split - 40) / 52, 12, 18)))
  if (flash) {
    ctx.save()
    ctx.globalAlpha *= flash * 0.42
    line(ctx, 0, 0, w, h, ink.mint)
    ctx.restore()
  }
}

function metrics({ ctx, ink, w, h, t, energy }: Pane) {
  const height = Math.floor(h * 0.6)
  const wave = (s: number) => Math.sin(s * 5) + 0.54 * Math.sin(s * 12.2) + 0.34 * Math.cos(s * 29)
  const beat = (s: number) => Math.exp(-9 * (s % 0.5))
  const response = (s: number) => energy * Math.exp(-12 * (t - s))
  drawMetricChart(ctx, { x: 18, y: 14, w: w - 36, h: height - 24 }, {
    t, ink, min: 0, max: 160, seconds: 6, samples: 160, smooth: true, series: [
      { label: 'DECODE', unit: 'tok/s', values: s => 94 + 17 * wave(s) + 20 * beat(s) + 13 * response(s) },
      { label: 'TTFT', unit: 'ms', values: s => 45 - 11 * wave(s - 0.4) + 19 * beat(s + 0.3) - 8 * response(s) },
    ],
  })
  line(ctx, 0, height, w, 1, ink.divider)
  const lines = [
    'runtime online    /    worker group 0..7',
    'new session   user@localhost  →  world.us',
    'kv_cache      pinned pages    hit 94.2%',
    'embed         position ids synchronized',
    'flash_attn    q:128    k:128    causal',
    'router        dispatch mesh to rasterizer',
    'present       stdout  /  double buffered',
    'sync          8 ranks    barrier complete',
  ]
  const tick = 0.27
  const next = Math.floor((t - DROP) / tick)
  const entries: Log[] = [
    [13.2, 'shards     verified       96/96'],
    [13.6, 'kv_cache   mapped         128k slots'],
    [14.1, 'entity.me  attached       mesh:dragon'],
    [ENTER, 'exec       ./world --run'],
    [14.72, 'world.us   bootstrapping simulation', ink.cyan],
  ]
  for (let i = Math.max(0, next - 8); i <= next; i++) {
    entries.push([DROP + i * tick, '#' + String(i).padStart(4, '0') + '  ' + lines[i % lines.length],
      i === next ? ink.mint : i % 4 ? ink.dim : ink.cyan])
  }
  logs(ctx, { x: 19, y: height + 12, w: w - 38, h: h - height - 27 }, ink, t, entries,
    Math.min(18, Math.floor((w - 38) / 36)), true)
}

export function equalizerAt(bands: readonly number[]) {
  // Two adjacent logarithmic bins per column. A zero input stays completely silent.
  return Array.from({ length: 32 }, (_, i) => Math.max(bands[2 * i], bands[2 * i + 1]))
}

function equalizer({ ctx, ink, bands, w, h }: Pane) {
  const col = (w - 78) / 32, top = 27, bottom = h - 39
  const size = Math.floor(clamp(col * 0.95, 11, 21))
  const rows = Math.floor((bottom - top) / (size * 0.65))
  const dy = (bottom - top) / rows
  for (let i = 0; i <= 4; i++) {
    const y = top + (bottom - top) * i / 4
    line(ctx, 55, y, col * 32, 1, ink.dot)
    text(ctx, String(-15 * i), 44, y, 15, ink.line, false, 'right')
  }
  equalizerAt(bands).forEach((v, i) => {
    const x = Math.round(55 + (i + 0.5) * col)
    const n = Math.round(v * rows)
    for (let j = 0; j < n; j++) {
      const tint = j === n - 1 ? ink.cream : j > rows * 0.72 ? ink.purple : ink.shades[Math.floor(31 * j / rows)]
      text(ctx, j === n - 1 ? '=' : '#', x, Math.round(bottom - (j + 0.5) * dy), size, tint, true, 'center')
    }
    if (i % 5 === 0) {
      const f = 30 * 600 ** ((i + 0.5) / 32)
      text(ctx, f < 1000 ? Math.round(f) + '' : (f / 1000).toFixed(1) + 'k', x, h - 17, 15, ink.dim, false, 'center')
    }
  })
}

type EntityShot = {
  badge: string; label: string; camera: AvatarPreview; flash?: number
}

// Absolute cuts, including the final hold through the 29.0s gather. No playback state.
export function entityShotAt(t: number, width: number): EntityShot {
  if (t < SIGIL) {
    const k = ease(ramp(t, DROP, SIGIL))
    return { badge: 'BRAILLE', label: '01 / IRIS LOCK', camera: {
      view: 'front', mode: 'braille', crop: 'eyes', zoom: 1.05 + 0.13 * k, panX: width * (k - 0.5) * 0.08,
    } }
  }
  if (t < EXPAND) {
    const k = ramp(t, SIGIL, EXPAND)
    return { badge: 'BLUEPRINT', label: k < 0.58 ? '02 / HORN ARRAY' : '02 / OPENAI SIGIL', camera: {
      view: 'front', mode: 'blueprint', crop: 'sigil',
      zoom: 1 + 0.44 * ease(k), panX: width * 0.22 * ease(k),
      panY: width * (1 + 0.44 * ease(k)) * (-0.24 + 0.41 * k), scanProgress: 0.09 + 0.76 * k,
    } }
  }
  if (t < CALIBRATION[0]) {
    const k = ease(ramp(t, EXPAND, CALIBRATION[0]))
    return { badge: 'FUSION', label: '03 / WING SPAN', camera: {
      view: 'front', mode: 'braille', crop: 'wings', tiltDeg: -4, zoom: 1.25 - 0.25 * k, overlayBlueprint: 0.35,
    } }
  }
  const index = CALIBRATION.filter(cut => t >= cut).length - 1
  const view = (['front', 'side', 'back', 'front'] as const)[index]
  const elapsed = t - CALIBRATION[index]
  return {
    badge: 'CALIBRATE', label: '04 / ' + view.toUpperCase(),
    camera: { view, mode: 'blueprint', crop: 'full' },
    flash: t < CALIBRATION[index] + 0.12 ? elapsed / 0.12 : undefined,
  }
}

const traces = [
  [DROP, 'thought', 'world online. awaiting user input.'],
  [16.7, 'audio.fft', 'synced (120 bpm)'],
  [18.6, 'world.mesh', 'terrain streaming'],
  [20.5, 'vision.feed', 'locking target'],
  [22.4, 'kv_cache', 'warming up...'],
  [24.3, 'rig.wings', 'flight surfaces mapped'],
  [26.2, 'pose.sync', 'calibrating projections'],
  [28.1, 'status', 'ready for inference'],
] as const

function agentTrace({ ctx, w, h, ink, t }: Pane) {
  const row = traces.filter(([at]) => at <= t).length - 1
  const k = row === 0 ? 1 : ease(ramp(t, traces[row][0], traces[row][0] + 0.2))
  line(ctx, 0, h - 49, w, 49, ink.title)
  text(ctx, 'agent.trace', 20, h - 24, 17, ink.mint, true)
  line(ctx, 148, h - 36, 1, 24, ink.divider)
  function entry(index: number, alpha: number, offset: number) {
    if (alpha <= 0) return
    const [at, name, message] = traces[index]
    const y = Math.round(h - 24 + offset)
    ctx.save()
    ctx.globalAlpha *= alpha
    text(ctx, at.toFixed(1) + 's', 165, y, 16, ink.dim)
    text(ctx, '> ' + name + ':', 233, y, 17, ink.cyan)
    text(ctx, message, 244 + ctx.measureText('> ' + name + ':').width, y, 17, ink.frost)
    ctx.restore()
  }
  entry(row - 1, clamp(1 - 1.6 * k), -21 * k)
  entry(row, clamp(1.6 * k - 0.6), 21 * (1 - k))
}

function entity(p: Pane, shot: EntityShot) {
  const { ctx, avatar, t, w, h, energy, ink } = p
  const { label, camera, flash } = shot
  const aperture = { x: 48, y: 37, w: w - 96, h: h - 100 }
  reticle({ ...p, h: h - 49 })
  avatar.draw(ctx, aperture, { ...camera, t, audioEnergy: energy })
  text(ctx, label, 45, 19, 16, ink.cyan, true)
  const readout = camera.scanProgress !== undefined ? 'SCAN ' + pad(Math.round(camera.scanProgress * 100)) + '%'
    : camera.zoom ? 'ZOOM ' + camera.zoom.toFixed(2) + 'x' : 'POSE / ' + camera.view.toUpperCase()
  text(ctx, readout, w - 45, 19, 16, ink.dim, false, 'right')
  for (const side of [-1, 1]) {
    const x = side < 0 ? 42 : w - 42
    for (const y of [34, h - 60]) {
      line(ctx, x, y, -side * 25, 2, ink.line)
      line(ctx, x, y, 2, y === 34 ? 20 : -20, ink.line)
    }
  }
  if (flash !== undefined) {
    const y = aperture.y + aperture.h * flash
    ctx.save()
    ctx.beginPath()
    ctx.rect(aperture.x, aperture.y, aperture.w, aperture.h)
    ctx.clip()
    const trail = ctx.createLinearGradient(0, y - 42, 0, y)
    trail.addColorStop(0, 'transparent')
    trail.addColorStop(1, ink.cyan)
    ctx.fillStyle = trail
    ctx.globalAlpha *= 0.36
    ctx.fillRect(aperture.x, y - 42, aperture.w, 42)
    ctx.restore()
    ctx.save()
    ctx.shadowColor = ink.cyan
    ctx.shadowBlur = 9
    line(ctx, aperture.x, y, aperture.w, 2, '#edffff')
    ctx.restore()
  }
  agentTrace(p)
}

const icons = {
  code: 'M10 6L1 13 10 20M28 6L37 13 28 20M23 2L15 24',
  cube: 'M5 6L18 0 31 6 31 21 18 28 5 21ZM5 6L18 14 31 6M18 14V28',
  chip: 'M6 3H31V25H6ZM12 9H25V19H12ZM1 8H6M1 20H6M31 8H36M31 20H36',
  pulse: 'M0 14H5L10 24 16 1 24 25 31 8 35 17H40',
  mesh: 'M0 24L11 5 23 17 30 9 39 24ZM11 5L15 24M23 17L25 24',
}
type Tile = [string, string, string, (p: Pane) => void]
function tiles(t: number, { boot, windows }: Layout): Record<string, Tile> {
  const portrait = windows.find(p => p.id === 'portrait')
  // Subtract the frame and aperture insets to map pan to the visible width.
  const shot = entityShotAt(t, portrait ? Math.round(portrait.bounds.w - 8) - 96 : 0)
  return {
    nvim: ['01  Neovim  /  world.ts', t < 11.85 ? 'EDIT' : 'TTY', icons.code, neovim],
    blueprint: ['02  [ENTITY_BLUEPRINT]', t < LOAD ? 'SCAN' : 'ALL3', icons.cube, blueprint],
    shards: ['03  VRAM: encrypted_shards 00..95', '8x GPU  /  ' + Math.floor(100 * boot.shards / 96) + '%', icons.chip, shards],
    metrics: ['01  inference.metrics', 'LIVE', icons.pulse, metrics],
    terrain: ['02  world.mesh', '3D / ASCII', icons.mesh, p => drawTerrain(p.ctx, p.ink, p.w, p.h, t - DROP, p.energy)],
    equalizer: ['03  spectrum', 'FFT / 32', icons.pulse, equalizer],
    portrait: ['04  entity.me', shot.badge, icons.cube, p => entity(p, shot)],
  }
}

// The last cursor persists across the lyric gap until the next authored shot.
export function drawStandby(ctx: Context, width: number, t: number, ink: Palette) {
  prompt(ctx, ink, width / 2 - 34, (HEADER_H + LYRIC_Y) / 2, '', (t - BOOT_END) % 0.8 < 0.5, 36)
}

export function drawSandboxInit(ctx: Context, layout: Layout, scene: Scene) {
  const { windows, width, boot } = layout
  const { t, ink } = scene
  const cx = width / 2, cy = (HEADER_H + LYRIC_Y) / 2
  if (t < EDIT) {
    if (!layout.layers.length) line(ctx, 0, HEADER_H, width, LYRIC_Y - HEADER_H, '#000')
    terminal(ctx, windows[0].bounds, scene, boot.warning)
    return
  }

  ctx.save()
  const { compression, gather, flash } = boot
  const spread = t < DROP ? 1 : 0.9 + 0.1 * spring(t - DROP, 13, 17)
  const zoom = spread * (1 - 0.99 * gather)
  ctx.translate(cx, cy)
  ctx.scale(zoom * (1 - 0.16 * compression), zoom * (1 - 0.99 * compression))
  ctx.translate(-cx, -cy)
  const panes = tiles(t, layout)
  for (const p of windows) {
    const { x, y, w, h } = p.bounds
    if (p.opacity <= 0 || w < 10 || h < 10) continue
    const [label, badge, glyph, paint] = panes[p.id]
    ctx.save()
    ctx.globalAlpha *= p.opacity * (1 - gather)
    ctx.translate(Math.round(x), Math.round(y))
    ctx.beginPath()
    ctx.rect(0, 0, w, h)
    ctx.clip()
    frame(ctx, ink, [label, badge, glyph], w, h, p.focused)
    if (w > 100 && h > 100) {
      ctx.translate(4, 49)
      ctx.beginPath()
      ctx.rect(0, 0, w - 8, h - 53)
      ctx.clip()
      paint({ ...scene, ctx, boot, w: Math.round(w - 8), h: Math.round(h - 53) })
    }
    ctx.restore()
  }
  ctx.restore()
  ctx.save()
  if (flash || compression) {
    ctx.globalAlpha = flash
    line(ctx, 0, HEADER_H, width, LYRIC_Y - HEADER_H, '#fff')
    ctx.globalAlpha = compression
    ctx.shadowColor = ink.cyan
    ctx.shadowBlur = 20
    line(ctx, cx * 0.2, cy - 3, width * 0.8, 6, ink.frost)
  }
  if (gather) {
    ctx.globalAlpha = ease(ramp(gather, 0.6, 1))
    prompt(ctx, ink, cx - 34, cy, '', true, 36)
  }
  ctx.restore()
}
