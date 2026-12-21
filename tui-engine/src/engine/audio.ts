import { clamp } from './math'

const RATE = 48000
const N = 4096
const windowFn = Float64Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N))

// Iterative radix-2 Cooley-Tukey. No smoothing state or dependence on the audio device.
function transform(real: Float64Array, imag: Float64Array) {
  for (let i = 1, j = 0; i < N; i++) {
    let bit = N >> 1
    while (j & bit) {
      j ^= bit
      bit >>= 1
    }
    j ^= bit
    if (i < j) [real[i], real[j]] = [real[j], real[i]]
  }
  for (let length = 2; length <= N; length *= 2) {
    const step = -2 * Math.PI / length
    for (let k = 0; k < length / 2; k++) {
      const c = Math.cos(step * k), s = Math.sin(step * k)
      for (let a = k; a < N; a += length) {
        const b = a + length / 2
        const re = c * real[b] - s * imag[b], im = s * real[b] + c * imag[b]
        real[b] = real[a] - re
        imag[b] = imag[a] - im
        real[a] += re
        imag[a] += im
      }
    }
  }
}

export class Soundtrack {
  private channels: Float32Array[]

  private constructor(readonly buffer: AudioBuffer) {
    this.channels = Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i))
  }

  static async decode(file: File) {
    const decoder = new OfflineAudioContext(1, 1, RATE)
    return new Soundtrack(await decoder.decodeAudioData(await file.arrayBuffer()))
  }

  fftAt(t: number) {
    const start = Math.round(t * RATE) - N / 2
    const real = new Float64Array(N), imag = new Float64Array(N)
    for (let i = 0; i < N; i++) {
      for (const channel of this.channels) real[i] += channel[start + i] ?? 0
      real[i] *= windowFn[i] / this.channels.length
    }
    transform(real, imag)
    return Uint8Array.from({ length: N / 2 }, (_, i) => {
      const amplitude = Math.hypot(real[i], imag[i]) * 4 / N
      return Math.round(255 * clamp(1 + 20 * Math.log10(amplitude) / 60))
    })
  }
}
