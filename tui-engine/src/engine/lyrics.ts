import cues from '../data/lyrics.json' with { type: 'json' }

type Cue = Readonly<{ time: number; end: number; scene: number; text: string }>
export function lyricTrack(lines: readonly Cue[]) {
  let end = 0
  const track = lines.map((line, i) => {
    if (!Number.isFinite(line.time) || !Number.isFinite(line.end) ||
        line.time < end || line.end <= line.time || typeof line.text !== 'string' ||
        !Number.isInteger(line.scene) || line.scene < 1) {
      throw Error('Invalid or overlapping lyric at index ' + i)
    }
    end = line.end
    return Object.freeze({ ...line, index: i })
  })
  // Upper bound on start time. Silence in a gap is explicit, even after a backward seek.
  return (t: number) => {
    let lo = 0, hi = track.length
    while (lo < hi) {
      const mid = (lo + hi) >>> 1
      if (track[mid].time <= t) lo = mid + 1
      else hi = mid
    }
    const line = track[lo - 1]
    return line && t < line.end ? line : null
  }
}

export const lyricAt = lyricTrack(cues)
export const lyricCount = cues.length

// A cut belongs to the incoming act. Gaps silence the lyrics, not the stage.
const starts = cues.flatMap(({ scene, time }, i) =>
  i > 0 && scene === cues[i - 1].scene ? [] : [{ scene, start: i === 0 ? 0 : time }]).reverse()

export function sceneAt(t: number) {
  if (!Number.isFinite(t) || t < 0) throw RangeError('Expected non-negative seconds')
  const { scene, start } = starts.find(entry => t >= entry.start) ?? { scene: 1, start: 0 }
  return { t, scene, start, localTime: t - start, lyric: lyricAt(t) }
}
