import { clamp, prng } from './math'
import type { Rect } from './wm'

export const views = ['front', 'side', 'back', 'portrait', 'all3'] as const
export type AvatarView = typeof views[number]

type Target = {
  x: number; y: number; depth: number; phase: number; speed: number
  column: number; offset: number; weight: number; glyph: string; tx: number; ty: number
}

export type AvatarMap = {
  view: AvatarView
  crop: Rect
  gray: Uint8Array
  mask: Uint8Array
  edge: Uint8Array
  targets: Target[]
}

// Only a four-connected path to the outside can remove a white pixel. Mark a
// candidate on enqueue so each pixel takes at most one slot in the BFS queue.
export function foreground(w: number, h: number, white: Uint8Array) {
  const mask = new Uint8Array(w * h).fill(1)
  const queue = new Uint32Array(mask.length)
  let head = 0, tail = 0
  function visit(i: number) {
    if (mask[i] && white[i]) {
      mask[i] = 0
      queue[tail++] = i
    }
  }
  for (let x = 0; x < w; x++) {
    visit(x)
    visit((h - 1) * w + x)
  }
  for (let y = 0; y < h; y++) {
    visit(y * w)
    visit(y * w + w - 1)
  }
  while (head < tail) {
    const i = queue[head++]
    if (i % w !== 0) visit(i - 1)
    if (i % w !== w - 1) visit(i + 1)
    if (i >= w) visit(i - w)
    if (i + w < mask.length) visit(i + w)
  }
  return mask
}

function sobel(gray: Uint8Array, mask: Uint8Array, w: number, h: number) {
  const edge = new Uint8Array(w * h)
  for (let y = 1; y < h - 1; y++) {
    for (let i = y * w + 1; i < (y + 1) * w - 1; i++) {
      if (!mask[i]) continue
      const a = i - w, b = i + w
      const gx = gray[a+1] - gray[a-1] + 2 * (gray[i+1] - gray[i-1]) + gray[b+1] - gray[b-1]
      const gy = gray[b-1] - gray[a-1] + 2 * (gray[b] - gray[a]) + gray[b+1] - gray[a+1]
      const rim = !(mask[i-1] && mask[i+1] && mask[a] && mask[b])
      edge[i] = rim ? 255 : Math.min(255, Math.round(Math.sqrt(gx * gx + gy * gy) * 0.85))
    }
  }
  return edge
}

// Stratify the cumulative weight into equal intervals to cover small details
// across the entire sheet, including all three figures in a single 3000-point set.
function sample(map: AvatarMap, seed: number) {
  const rand = prng(seed)
  const { gray, mask, edge, crop: { w, h } } = map
  const weights = new Float32Array(w * h)
  let total = 0
  for (let i = 0; i < weights.length; i++) {
    if (!mask[i]) continue
    const l = gray[i] / 255, e = edge[i] / 255
    weights[i] = 0.045 * l * l + e * e
    total += weights[i]
  }
  if (total === 0) throw Error('No foreground in avatar view ' + map.view)
  let i = 0, sum = weights[0]
  for (let n = 0; n < 3000; n++) {
    const threshold = (n + rand()) * total / 3000
    while (sum <= threshold && i + 1 < weights.length) sum += weights[++i]
    // A short, tangential pixel trail picks out the wing and dress contours.
    const gx = (gray[i+1] - gray[i-1]) || 0, gy = (gray[i+w] - gray[i-w]) || 0
    const strength = edge[i] / (255 * Math.max(1, Math.hypot(gx, gy)))
    map.targets.push({
      x: (i % w + rand()) / w, y: (Math.floor(i / w) + rand()) / h,
      tx: -gy * strength, ty: gx * strength,
      weight: clamp((edge[i] * 0.8 + gray[i] * 0.42) / 255),
      depth: rand() * 2 - 1, phase: rand() * Math.PI * 2,
      speed: 0.06 + rand() * 0.11, column: rand(), offset: rand(),
      glyph: '0123456789ABCDEF{}[]<>:;'[Math.floor(rand() * 24)],
    })
  }
}

// Start at exact thirds. When a wing or train crosses the nominal seam,
// move the cut to the closest continuous white gutter, never through a line.
function seam(sheet: ImageData, nominal: number) {
  const { width: w, data } = sheet
  const margin = Math.floor(w / 18)
  const clear = (x: number) => {
    for (let i = x * 4; i < data.length; i += w * 4) {
      if (data[i + 3] && Math.min(data[i], data[i+1], data[i+2]) < 235) return false
    }
    return true
  }
  if (clear(nominal)) return nominal
  let best = nominal, distance = Infinity
  for (let x = nominal - margin; x <= nominal + margin; x++) {
    if (!clear(x)) continue
    const start = x
    while (x < nominal + margin && clear(x + 1)) x++
    const center = Math.round((start + x) / 2)
    if (x - start >= 2 && Math.abs(center - nominal) < distance) {
      best = center
      distance = Math.abs(center - nominal)
    }
  }
  return best
}

export function prepareViews(sheet: ImageData): Record<AvatarView, AvatarMap> {
  const { width, height: h, data } = sheet
  if (width < 12 || h < 8) throw Error('Expected a three-view character sheet')
  const left = seam(sheet, Math.round(width / 3))
  const right = seam(sheet, Math.round(2 * width / 3))
  function prepare(view: AvatarView, crop: Rect, parent?: AvatarMap): AvatarMap {
    const { w, h } = crop
    const gray = new Uint8Array(w * h), white = new Uint8Array(w * h)
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x, sx = x + crop.x, sy = y + crop.y, j = 4 * (sy * width + sx)
        const r = data[j], g = data[j+1], b = data[j+2]
        gray[i] = Math.round(0.2126 * r + 0.7152 * g + 0.0722 * b)
        const lowChroma = Math.max(r,g,b) - Math.min(r,g,b) <= 14
        // A portrait cuts across the dress. Respect the closed silhouette of the full front.
        const protectedPixel = parent?.mask[(sy - parent.crop.y) * parent.crop.w + sx - parent.crop.x]
        white[i] = Number(!protectedPixel && (!data[j+3] || (gray[i] > 240 && lowChroma)))
      }
    }
    const mask = foreground(w, h, white)
    const map = { view, crop, gray, mask, edge: sobel(gray, mask, w, h), targets: [] }
    sample(map, 0x67ffb1 + views.indexOf(view))
    return map
  }
  const front = prepare('front', { x: 0, y: 0, w: left, h })
  return {
    front,
    side: prepare('side', { x: left, y: 0, w: right - left, h }),
    back: prepare('back', { x: right, y: 0, w: width - right, h }),
    portrait: prepare('portrait', { x: Math.round(left * 0.18), y: 0,
      w: Math.round(left * 0.61), h: Math.round(h * 0.31) }, front),
    all3: prepare('all3', { x: 0, y: 0, w: width, h }),
  }
}

export async function loadSheet(url: string) {
  const image = new Image()
  image.src = url
  try {
    await image.decode()
  } catch (cause) {
    throw new Error('Unable to decode avatar sheet ' + url, { cause })
  }
  const canvas = document.createElement('canvas')
  canvas.width = image.naturalWidth
  canvas.height = image.naturalHeight
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  // The only draw of the source PNG. No image or RGBA source is retained.
  ctx.drawImage(image, 0, 0)
  return prepareViews(ctx.getImageData(0, 0, canvas.width, canvas.height))
}

// Extract only the preprocessed channels. A cut through an eye or a white
// wing must not become a new flood-fill boundary.
export function detailMap(parent: AvatarMap, region: Rect, sheet: Rect): AvatarMap {
  const { crop } = parent
  const sx = sheet.w / 1536, sy = sheet.h / 1024
  const x = clamp(Math.round(region.x * sx), crop.x, crop.x + crop.w - 1)
  const y = clamp(Math.round(region.y * sy), crop.y, crop.y + crop.h - 1)
  const w = clamp(Math.round(region.w * sx), 1, crop.x + crop.w - x)
  const h = clamp(Math.round(region.h * sy), 1, crop.y + crop.h - y)
  const slice = (channel: Uint8Array) => {
    const result = new Uint8Array(w * h)
    for (let row = 0; row < h; row++) {
      const i = (y - crop.y + row) * crop.w + x - crop.x
      result.set(channel.subarray(i, i + w), row * w)
    }
    return result
  }
  const map: AvatarMap = {
    view: parent.view, crop: { x, y, w, h }, targets: [],
    gray: slice(parent.gray), mask: slice(parent.mask), edge: slice(parent.edge),
  }
  sample(map, 0x67ffb1 ^ (x << 16) ^ y)
  return map
}
