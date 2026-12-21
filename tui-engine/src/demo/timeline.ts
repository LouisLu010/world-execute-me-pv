import { TilingWM } from '../engine/wm'
import { clamp, prng } from '../engine/math'

export const BPM = 120
const beat = (n: number) => n * 60 / BPM
export const DURATION = beat(32)
export const SEED = 0x67ffb1

export const wm = new TilingWM('code')
  .split(beat(4), 'code', 'torus', 'x', 0.452)
  .split(beat(8), 'code', 'terminal', 'y', 0.665)
  .split(beat(8), 'torus', 'spectrum', 'y', 0.665)
  .focus(beat(8), 'code')
  .float(beat(16), 'inspect', { x: 570, y: 356, w: 780, h: 348 })
  .close(beat(19), 'inspect')
  .zoom(beat(20), 'torus')
  .zoom(beat(23), null)
  .zoomOut(beat(24), 1)
  .zoomOut(beat(26), 2)
  .close(beat(28), 'terminal')
  .close(beat(28), 'spectrum')
  .zoomOut(beat(30), false)
  .close(beat(30), 'torus')
  // Keep the diagnostic spectrum visible on full-length tracks after the demo ends.
  .split(DURATION, 'code', 'torus', 'x', 0.452)
  .split(DURATION, 'code', 'terminal', 'y', 0.665)
  .split(DURATION, 'torus', 'spectrum', 'y', 0.665)
  .focus(DURATION, 'code')

// The renderer accepts linear bins from DC to 24 kHz, in normalized dB.
export const BANDS = 64
export function bandsAt(t: number, fft?: Uint8Array) {
  const rand = prng(SEED)
  const pulse = Math.exp(-6 * ((t * BPM / 60) % 1))
  return Array.from({ length: BANDS }, (_, i) => {
    if (fft) {
      const bin = (j: number) => Math.floor(30 * 600 ** (j / BANDS) * fft.length / 24000)
      let peak = 0
      for (let k = bin(i); k < Math.max(bin(i + 1), bin(i) + 1); k++) peak = Math.max(peak, fft[k] ?? 0)
      return peak / 255
    }
    const bass = Math.exp(-(((i - 5 - Math.sin(t * 3)) / 3.5) ** 2))
    return clamp(0.1 + 0.2 * Math.exp(-i / 16) + bass * (0.4 + pulse * 0.26)
      + (0.09 + 0.11 * rand()) * (0.5 + 0.5 * Math.sin(i * 0.86 + t * 5)) + rand() * 0.12 * pulse)
  })
}
