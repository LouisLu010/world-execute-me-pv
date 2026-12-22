import { clamp, prng } from '../engine/math'
export { BOOT_END as DURATION } from '../data/scene1'

export const BPM = 120
export const SEED = 0x67ffb1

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
