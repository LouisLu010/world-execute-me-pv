import { clamp } from './math'
import type { Rect } from './wm'

/** Logical pixels, seconds, degrees. Absolute trajectories independent of all BSP transforms. */
export type FloatingWindow = Rect & {
  id: string
  title?: string
  text?: string
  badge?: string
  start?: number
  end?: number
  vx?: number
  vy?: number
  angle?: number
  spin?: number
  z?: number
  opacity?: number
}

export class FloatingLayer {
  private windows: FloatingWindow[] = []

  set(windows: readonly FloatingWindow[]) {
    const ids = new Set<string>()
    this.windows = windows.map(item => {
      const { id, x, y, w, h, start = 0, end, vx = 0, vy = 0, angle = 0, spin = 0, z = 0, opacity = 1 } = item
      if (!id || ids.has(id) || w <= 0 || h <= 0 || start < 0 ||
        ![x, y, w, h, start, vx, vy, angle, spin, z, opacity].every(Number.isFinite) ||
        (end !== undefined && (!Number.isFinite(end) || end <= start))) {
        throw RangeError('Invalid floating window ' + id)
      }
      ids.add(id)
      return { ...item }
    }).sort((a, b) => (a.z ?? 0) - (b.z ?? 0))
  }

  at(t: number) {
    return this.windows.flatMap(item => {
      const age = t - (item.start ?? 0)
      if (age < 0 || t >= (item.end ?? Infinity)) return []
      return [{
        ...item,
        x: item.x + (item.vx ?? 0) * age,
        y: item.y + (item.vy ?? 0) * age,
        angle: (item.angle ?? 0) + (item.spin ?? 0) * age,
        opacity: clamp(item.opacity ?? 1),
      }]
    })
  }
}
