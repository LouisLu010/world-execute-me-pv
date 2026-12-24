import { HEIGHT, WIDTH, clamp, spring } from './math'

export type Rect = { x: number; y: number; w: number; h: number }
type Axis = 'x' | 'y'
type Node = string | { axis: Axis; ratio: number; a: Node; b: Node }
type Pane = { bounds: Rect; opacity: number; floating: boolean }
export type WindowPose = Pane & { id: string; active: boolean; focused: boolean }
type Step = { t: number; delta: Rect; alpha: number }
type Track = { id: string; start: Pane; steps: Step[]; born: number; closed: number }
const GAP = 18
export const LYRIC_Y = HEIGHT - 78
export const LEVELS = [
  { id: 'DOCKER', name: 'DOCKER  /  local-agent:latest', footer: 'container  0x67ffb1    |    bridge: none' },
  { id: 'HYPERVISOR', name: 'HYPERVISOR / SIMULATION', footer: 'guest  01    |    virtual machine' },
  { id: 'HOST', name: 'HOST / PHYSICAL', footer: 'host  00    |    bare metal' },
] as const
export type ShellId = typeof LEVELS[number]['id']
const workspace = { x: 16, y: 78, w: WIDTH - 32, h: LYRIC_Y - 96 }

export function checkDepth(depth: number) {
  if (!Number.isInteger(depth) || depth < 0 || depth > LEVELS.length) throw RangeError('Invalid container depth')
}

// Reveal the innermost shell first. Every new parent moves all its children inward.
function containers(progress: number[], width: number) {
  let inset = 0
  const layers = []
  for (let i = LEVELS.length - 1; i >= 0; i--) {
    const opacity = clamp(progress[i])
    if (opacity === 0) continue
    const x = 22 + 66 * inset, y = 76 + 58 * inset
    const bounds = { x, y, w: width - x * 2, h: LYRIC_Y - 16 - 58 * inset - y }
    layers.push({ ...LEVELS[i], level: i + 1, bounds, opacity })
    inset += opacity
  }
  return { layers, inset }
}

function insetTile(box: Rect, depth: number, width: number) {
  const dx = depth * 66, dy = depth * 58
  const sx = 1 - (2 * dx + WIDTH - width) / (workspace.w + GAP), sy = 1 - 2 * dy / (workspace.h + GAP)
  return {
    x: workspace.x + dx + (box.x - workspace.x) * sx,
    y: workspace.y + dy + (box.y - workspace.y) * sy,
    w: (box.w + GAP) * sx - GAP, h: (box.h + GAP) * sy - GAP,
  }
}

function layout(tree: Node, box: Rect, out: Map<string, Pane>) {
  if (typeof tree === 'string') {
    out.set(tree, { bounds: box, opacity: 1, floating: false })
    return
  }
  const { axis, a, b, ratio } = tree
  const size = axis === 'x' ? 'w' : 'h'
  const first = (box[size] - GAP) * ratio
  layout(a, { ...box, [size]: first }, out)
  layout(b, { ...box, [size]: box[size] - GAP - first, [axis]: box[axis] + first + GAP }, out)
}

// Removing a leaf promotes its sibling, even if the sibling is a whole subtree.
function replace(node: Node, id: string, next?: Node): Node | undefined {
  if (typeof node === 'string') return node === id ? next : node
  const a = replace(node.a, id, next)
  const b = replace(node.b, id, next)
  return a === undefined ? b : b === undefined ? a : { ...node, a, b }
}

function collapse(pane: Pane, axis?: Axis): Pane {
  const { x, y, w, h } = pane.bounds
  const bounds = axis === 'x' ? { x: x + w, y, w: 0, h }
    : axis === 'y' ? { x, y: y + h, w, h: 0 }
    : { x: x + w * 0.1, y: y + h * 0.1, w: w * 0.8, h: h * 0.8 }
  return { ...pane, bounds, opacity: 0 }
}

function target(tree: Node, floats: Map<string, Rect>, zoom: string | null) {
  const box = workspace
  const panes = new Map<string, Pane>()
  layout(tree, box, panes)
  if (zoom) {
    for (const [id, pane] of panes) {
      if (id === zoom) pane.bounds = box
      else pane.opacity = 0
    }
  }
  for (const [id, bounds] of floats) panes.set(id, { bounds, opacity: 1, floating: true })
  return panes
}

/** Author events once in chronological order. at(t) is a read-only random-access sampler. */
export class TilingWM {
  private tree: Node
  private floats = new Map<string, Rect>()
  private zoomed: string | null = null
  private depth = 0
  private tracks: Track[] = []
  private active = new Map<string, Track>()
  private poses: Map<string, Pane>
  private events: { t: number; depth: number; focus: string; zoom: string | null; zoomDuration?: number }[] = []
  private axes = new Map<string, Axis>()

  constructor(first: string) {
    this.tree = first
    this.poses = new Map()
    this.update(0, first, true)
  }

  private check(t: number, id?: string, fresh?: string) {
    if (!Number.isFinite(t) || t < this.events.at(-1)!.t) throw Error('Use chronological cue times')
    if (id !== undefined && !this.active.has(id)) throw Error('Missing pane ' + id)
    if (fresh !== undefined && (!fresh || this.active.has(fresh))) throw Error('Invalid pane ' + fresh)
  }

  split(t: number, id: string, next: string, axis: Axis, ratio = 0.5) {
    this.check(t, id, next)
    if (this.floats.has(id) || !(ratio > 0 && ratio < 1)) throw Error('Invalid BSP split')
    this.tree = replace(this.tree, id, { axis, ratio, a: id, b: next })!
    this.axes.set(next, axis)
    return this.update(t, id)
  }

  // Split the desktop as a unit, preserving the entire existing subtree.
  splitRoot(t: number, next: string, axis: Axis, ratio = 0.5) {
    this.check(t, undefined, next)
    if (!(ratio > 0 && ratio < 1)) throw Error('Invalid BSP split')
    this.tree = { axis, ratio, a: this.tree, b: next }
    this.axes.set(next, axis)
    return this.update(t, next)
  }

  resizeRoot(t: number, ratio: number) {
    this.check(t)
    if (typeof this.tree === 'string' || !(ratio > 0 && ratio < 1)) throw Error('Invalid BSP resize')
    this.tree = { ...this.tree, ratio }
    return this.update(t)
  }

  float(t: number, id: string, rect: Rect) {
    this.check(t, undefined, id)
    this.floats.set(id, { ...rect })
    return this.update(t, id)
  }

  close(t: number, id: string) {
    this.check(t, id)
    if (!this.floats.delete(id)) {
      const tree = replace(this.tree, id)
      if (tree === undefined) throw Error('Keep at least one tile')
      this.tree = tree
      if (id === this.zoomed) this.zoomed = null
    }
    const result = this.update(t)
    this.axes.delete(id)
    return result
  }

  focus(t: number, id: string) {
    this.check(t, id)
    return this.update(t, id)
  }

  zoom(t: number, id: string | null) {
    this.check(t, id ?? undefined)
    if (id && this.floats.has(id)) throw Error('Zoom requires a tile')
    this.zoomed = id
    return this.update(t, id ?? undefined)
  }

  zoomOut(t: number, show: boolean | number, duration?: number) {
    this.check(t)
    checkDepth(Number(show))
    if (duration !== undefined && (!Number.isFinite(duration) || duration <= 0)) throw RangeError('Invalid zoom duration')
    this.depth = Number(show)
    return this.update(t, undefined, false, duration)
  }

  private update(t: number, focus?: string, initial = false, zoomDuration?: number) {
    const next = target(this.tree, this.floats, this.zoomed)
    for (const id of new Set([...this.poses.keys(), ...next.keys()])) {
      const old = this.poses.get(id)
      const pose = next.get(id)
      const from = old ?? (initial ? pose! : collapse(pose!, this.axes.get(id)))
      const to = pose ?? collapse(old!, this.axes.get(id))
      if (!old) {
        const track = { id, start: from, steps: [], born: t, closed: Infinity }
        this.tracks.push(track)
        this.active.set(id, track)
      }
      const track = this.active.get(id)!
      const a = from.bounds, b = to.bounds
      const delta = { x: b.x - a.x, y: b.y - a.y, w: b.w - a.w, h: b.h - a.h }
      const alpha = to.opacity - from.opacity
      if (alpha || Object.values(delta).some(Boolean)) track.steps.push({ t, delta, alpha })
      if (!pose) {
        track.closed = t
        this.active.delete(id)
      }
    }
    this.poses = next
    const selected = [...this.floats.keys()].at(-1) ?? this.zoomed ?? focus ?? next.keys().next().value!
    this.events.push({ t, depth: this.depth, focus: selected, zoom: this.zoomed, zoomDuration })
    return this
  }

  at(t: number, depthOverride: number | null = null, width = WIDTH) {
    if (depthOverride !== null) checkDepth(depthOverride)
    const progress = LEVELS.map((_, i) => Number(i < (depthOverride ?? 0)))
    let current = this.events[0]
    for (const e of this.events) {
      if (e.t > t) break
      if (depthOverride === null && e.depth !== current.depth) {
        // A timed camera move must reach its endpoint without the tile spring's overshoot.
        const age = t - e.t
        const u = e.zoomDuration && clamp(age / e.zoomDuration)
        const k = u === undefined ? spring(age) : u * u * (3 - 2 * u)
        for (let i = 0; i < progress.length; i++) {
          progress[i] += (Number(i < e.depth) - Number(i < current.depth)) * k
        }
      }
      current = e
    }
    const { layers, inset } = containers(progress, width)
    const windows: WindowPose[] = []
    for (const { id, born, closed, start, steps } of this.tracks) {
      if (t < born || t >= closed + 1.2) continue
      // Superpose step responses so an interrupted transition preserves position and velocity.
      const bounds = { ...start.bounds }
      let alpha = start.opacity
      for (const step of steps) {
        if (step.t > t) break
        const k = spring(t - step.t)
        bounds.x += step.delta.x * k
        bounds.y += step.delta.y * k
        bounds.w += step.delta.w * k
        bounds.h += step.delta.h * k
        alpha += step.alpha * k
      }
      windows.push({ id, bounds: start.floating || (!inset && width === WIDTH) ? bounds : insetTile(bounds, inset, width),
        opacity: clamp(alpha), floating: start.floating,
        active: t < closed, focused: id === current.focus && t < closed })
    }
    const layer = (p: WindowPose) => p.floating ? 2 : Number(p.id === current.zoom)
    windows.sort((a, b) => layer(a) - layer(b))
    return { windows, layers, docker: clamp(progress[0]), depth: depthOverride ?? current.depth, zoom: current.zoom }
  }
}
