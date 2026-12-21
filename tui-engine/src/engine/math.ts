export const WIDTH = 1920
export const HEIGHT = 1080
export const FPS = 60
export const clamp = (n: number, min = 0, max = 1) => Math.min(max, Math.max(min, n))
export const pad = (n: number) => String(n).padStart(2, '0')

export function timecode(seconds: number) {
  const f = Math.round(seconds * FPS)
  return [Math.floor(f / (FPS * 60)), Math.floor(f / FPS) % 60, f % FPS].map(pad).join(':')
}

// Mulberry32. Instantiate a new stream per frame and effect, never per session.
export function prng(seed: number) {
  let state = seed | 0
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let x = Math.imul(state ^ (state >>> 15), 1 | state)
    x ^= x + Math.imul(x ^ (x >>> 7), 61 | x)
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296
  }
}

// Analytic unit step response of x'' + 2d x' + (d² + w²) x = d² + w².
export function spring(age: number, d = 12, w = 12) {
  if (age <= 0) return 0
  if (age >= 1.2) return 1
  return 1 - Math.exp(-d * age) * (Math.cos(w * age) + d * Math.sin(w * age) / w)
}
