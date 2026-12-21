import { HEIGHT, WIDTH, clamp, spring } from './math'

export type Rect = { x: number; y: number; w: number; h: number }
type Axis = 'x' | 'y'
type Node = string | { axis: Axis; ratio: number; a: Node; b: Node }
type Pane = { bounds: Rect; opacity: number; floating: boolean }
export type WindowPose = Pane & { id: string; active: boolean; focused: boolean }
type Step = { t: number; delta: Rect; alpha: number }
type Track = { id: string; start: Pane; steps: Step[]; born: number; closed: number }
const GAP = 18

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

function target(tree: Node, floats: Map<string, Rect>, zoom: string | null, outer: boolean) {
  const box = outer
    ? { x: 94, y: 142, w: WIDTH - 188, h: HEIGHT - 222 }
    : { x: 16, y: 78, w: WIDTH - 32, h: HEIGHT - 96 }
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
  private outer = false
  private tracks: Track[] = []
  private active = new Map<string, Track>()
  private poses: Map<string, Pane>
  private events: { t: number; outer: number; focus: string; zoom: string | null }[] = []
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

  zoomOut(t: number, show: boolean) {
    this.check(t)
    this.outer = show
    return this.update(t)
  }

  private update(t: number, focus?: string, initial = false) {
    const next = target(this.tree, this.floats, this.zoomed, this.outer)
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
    this.events.push({ t, outer: Number(this.outer), focus: selected, zoom: this.zoomed })
    return this
  }

  at(t: number) {
    let docker = 0, prev = 0, current = this.events[0]
    for (const e of this.events) {
      if (e.t > t) break
      docker += (e.outer - prev) * spring(t - e.t)
      prev = e.outer
      current = e
    }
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
      windows.push({ id, bounds, opacity: clamp(alpha), floating: start.floating,
        active: t < closed, focused: id === current.focus && t < closed })
    }
    const layer = (p: WindowPose) => p.floating ? 2 : Number(p.id === current.zoom)
    windows.sort((a, b) => layer(a) - layer(b))
    return { windows, docker: clamp(docker), zoom: current.zoom }
  }
}
