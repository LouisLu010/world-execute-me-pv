import './style.css'
import { Soundtrack } from './engine/audio'
import { FPS, clamp, pad, timecode } from './engine/math'
import { Renderer, defaultFX, effectRanges, type EffectPatch, type Effects, type Scale } from './engine/renderer'
import { drawMunmapFade } from './engine/TransitionEngine'
import { Stage, type SceneHandler } from './demo/scene'
import { DURATION } from './demo/timeline'
import { themes, type ThemeName } from './engine/theme'
import { checkDepth, LEVELS, type ShellId } from './engine/wm'
import { lyricAt, sceneAt } from './engine/lyrics'
import { tokensAt } from './engine/instruments'
import type { FloatingWindow } from './engine/floating'
import { defaults, patchTelemetry, type Telemetry } from './engine/telemetry'
import { avatarQuality, crops, modes, views, type AvatarCrop, type AvatarMode, type AvatarPreview, type AvatarView } from './engine/AvatarRenderer'

const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const canvas = document.querySelector('canvas')!
const params = new URLSearchParams(location.search)
const seek = byId<HTMLInputElement>('seek')
const file = byId<HTMLInputElement>('file')
const hud = byId('hud')
const play = byId('play')
const panel = byId('panel')
const notice = byId('notice')
const drop = byId('drop')
for (const svg of document.querySelectorAll('svg')) svg.setAttribute('viewBox', '0 0 24 24')

let position = 0
let duration = DURATION
let playing = false
let configured = false
let handle = 0
let audio: Soundtrack | undefined
let device: AudioContext | undefined
let source: AudioBufferSourceNode | undefined
let anchor = 0
let loadId = 0
let scale: Scale = params.get('scale') === '2' ? 2 : 1
let lastFFT: Uint8Array | undefined
const stage = new Stage()
const renderer = new Renderer(canvas, stage.draw, scale)
const themeInput = byId<HTMLSelectElement>('theme')
const statusInput = byId<HTMLInputElement>('status')
const depthInput = byId<HTMLSelectElement>('depth')
const modeInput = byId<HTMLSelectElement>('avatar-mode')
const viewInput = byId<HTMLSelectElement>('avatar-view')
const qualityInput = byId<HTMLInputElement>('quality')

function ruler() {
  const count = innerWidth < 550 ? 4 : innerWidth < 930 ? 8 : 16
  const ticks = byId('ticks')
  ticks.replaceChildren()
  for (let i = 0; i <= count; i++) {
    const span = document.createElement('span')
    const s = duration * i / count
    span.textContent = duration >= 60 ? timecode(s).slice(0, 5)
      : duration < count ? s.toFixed(1) + 's' : pad(Math.round(s)) + 's'
    ticks.append(span)
  }
}

function draw(t: number, fft?: Uint8Array) {
  // Apply all URL and HUD options before the first expensive 4K composition.
  if (!configured) return canvas
  const result = renderer.render(t, fft)
  byId<HTMLInputElement>('ops').checked = stage.showingOps
  position = t
  lastFFT = fft?.slice()
  seek.value = String(t)
  const ratio = clamp(t / duration)
  seek.parentElement!.style.setProperty('--progress', `calc(${ratio * 100}% + ${6 - 12 * ratio}px)`)
  byId('time').textContent = timecode(t) + ' / ' + timecode(duration)
  return result
}

function preview(t: number) {
  const seconds = clamp(t, 0, duration)
  return draw(seconds, audio?.fftAt(seconds))
}

function pause() {
  playing = false
  cancelAnimationFrame(handle)
  source?.stop()
  source = undefined
  play.classList.remove('playing')
  play.setAttribute('aria-label', 'Play')
  play.title = 'Play (Space)'
}

// Clocks only choose preview timestamps. No clock is accessible to the rendering core.
function tick(timestamp: number) {
  if (!playing) return
  const elapsed = (source ? device!.currentTime : timestamp / 1000) - anchor
  if (elapsed >= duration) {
    pause()
    preview(duration)
    return
  }
  const t = Math.max(0, Math.floor(elapsed * FPS) / FPS)
  if (position !== t) preview(t)
  handle = requestAnimationFrame(tick)
}

async function togglePlay() {
  if (playing) return pause()
  if (position >= duration) preview(0)
  playing = true
  play.classList.add('playing')
  play.setAttribute('aria-label', 'Pause')
  play.title = 'Pause (Space)'
  if (audio) {
    device ??= new AudioContext()
    await device.resume()
    if (!playing || source) return
    source = device.createBufferSource()
    source.buffer = audio.buffer
    source.connect(device.destination)
    anchor = device.currentTime - position
    source.start(0, position)
  } else anchor = performance.now() / 1000 - position
  handle = requestAnimationFrame(tick)
}

function seekTo(t: number) {
  pause()
  return preview(t)
}

function step(direction: number) {
  seekTo((Math.round(position * FPS) + direction) / FPS)
}

async function installAudio(f: File, request: number, initialTime: number) {
  pause()
  notice.hidden = true
  const track = await Soundtrack.decode(f)
  if (request !== loadId) return
  pause()
  audio = track
  duration = track.buffer.duration
  seek.max = String(duration)
  byId('filename').textContent = f.name
  byId('load').title = f.name + ' · Click to replace'
  ruler()
  preview(initialTime < duration ? initialTime : 0)
}

function loadAudio(f: File) {
  return installAudio(f, ++loadId, 0)
}

async function autoLoad(requestedTime: number) {
  if (params.get('bgm') === '0') return
  const request = ++loadId
  try {
    // Public files resolve relative to the Vite entry, including subdirectory builds.
    const response = await fetch(new URL('bgm.mp3', document.baseURI), { cache: 'no-store' })
    if (request !== loadId || response.status === 404 ||
        response.headers.get('Content-Type')?.includes('text/html')) return
    if (!response.ok) throw Error('BGM fetch failed')
    const blob = await response.blob()
    if (request !== loadId) return
    await installAudio(new File([blob], 'bgm.mp3', { type: 'audio/mpeg' }), request, requestedTime)
  } catch {
    if (request === loadId) report('Unable to load bgm.mp3. Drop a local MP3 to replace it.')
  }
}

function report(message: string) {
  pause()
  notice.textContent = message
  notice.hidden = false
  window.setTimeout(() => { notice.hidden = true }, 3500)
}

function onFile(f?: File) {
  if (f) void loadAudio(f).catch(() => report('Unable to decode audio. Try a local MP3 or WAV.'))
}

function setScale(next: Scale) {
  if (scale !== next) renderer.setScale(next)
  scale = next
  byId('hd').setAttribute('aria-pressed', String(scale === 1))
  byId('uhd').setAttribute('aria-pressed', String(scale === 2))
  return draw(position, lastFFT)
}

function setTheme(name: ThemeName) {
  if (!Object.hasOwn(themes, name)) throw RangeError('Unknown theme: ' + name)
  stage.theme = name
  themeInput.value = name
  const root = document.documentElement
  const ink = themes[name]
  if (name === 'sandbox') delete root.dataset.theme
  else root.dataset.theme = name
  for (const [key, value] of Object.entries({ mint: ink.mint, line: ink.line, panel: ink.title,
    field: ink.pane, frost: ink.frost, dim: ink.dim, backdrop: ink.backdrop })) {
    if (name === 'sandbox') root.style.removeProperty('--' + key)
    else root.style.setProperty('--' + key, value)
  }
  draw(position, lastFFT)
}

function setTelemetry(patch: Partial<Telemetry>) {
  // Store only explicit overrides so e.g. changing a badge never freezes CTX.
  const next = patchTelemetry({ ...defaults, ...stage.telemetry }, patch)
  for (const key of Object.keys(patch) as (keyof Telemetry)[]) {
    if (patch[key] !== undefined) Object.assign(stage.telemetry, { [key]: next[key] })
  }
  statusInput.value = next.badge
  draw(position, lastFFT)
}

function setStage(label: string) {
  stage.label = label.trim()
  draw(position, lastFFT)
}

function setOpsVisible(visible: boolean | null) {
  stage.opsVisible = visible
  byId<HTMLInputElement>('ops').checked = stage.layoutAt(position).ops
  draw(position, lastFFT)
}

function setOpsFeed(ops: readonly string[], activeIndex?: number) {
  if (activeIndex !== undefined && (!Number.isInteger(activeIndex) || activeIndex < 0 || activeIndex >= ops.length)) {
    throw RangeError('Invalid OPS index')
  }
  stage.feed = ops.length ? { ops: [...ops], activeIndex } : undefined
  setOpsVisible(ops.length > 0)
}

function setTokenOverflow(value: boolean | null) {
  stage.tokenOverflow = value
  draw(position, lastFFT)
}

function setMonitor(enabled: boolean) {
  stage.monitor = enabled
  byId('monitor').setAttribute('aria-pressed', String(enabled))
  byId<HTMLInputElement>('ops').checked = stage.layoutAt(position).ops
  draw(position, lastFFT)
}

function setStatusBadge(value: string) {
  setTelemetry({ badge: value })
}

function setShellFooter(id: ShellId, value: string | null) {
  if (!LEVELS.some(level => level.id === id)) throw RangeError('Unknown shell')
  if (value === null) delete stage.footers[id]
  else stage.footers[id] = value
  draw(position, lastFFT)
}

function setSceneHandler(scene: number, handler: SceneHandler | null) {
  if (!Number.isInteger(scene) || scene < 1) throw RangeError('Invalid scene number')
  if (handler) stage.handlers.set(scene, handler)
  else stage.handlers.delete(scene)
  draw(position, lastFFT)
}

function setZoomDepth(depth: number | null) {
  if (depth !== null) checkDepth(depth)
  stage.depth = depth
  depthInput.value = depth === null ? '' : String(depth)
  draw(position, lastFFT)
}

function setFloatingWindows(items: readonly FloatingWindow[]) {
  stage.floating.set(items)
  draw(position, lastFFT)
}

function setEffects(patch: EffectPatch) {
  const state = renderer.setEffects(patch)
  for (const key of Object.keys(state) as (keyof Effects)[]) {
    byId<HTMLInputElement>(key).value = String(state[key])
    byId(key + '-value').textContent = state[key].toFixed(2)
  }
  draw(position, lastFFT)
  return state
}

function setAvatar(next: AvatarPreview | null) {
  if (next && (!modes.includes(next.mode) || !views.includes(next.view) || !crops.includes(next.crop ?? 'full'))) {
    throw RangeError('Invalid avatar mode, view or crop')
  }
  if (next?.tintColor && !CSS.supports('color', next.tintColor)) throw RangeError('Invalid avatar tint')
  const quality = avatarQuality(next?.quality)
  if (stage.monitor && next) setMonitor(false)
  stage.avatar = next ? { ...next, quality } : null
  qualityInput.parentElement!.hidden = !next
  qualityInput.value = String(quality)
  byId('quality-value').textContent = quality.toFixed(2)
  modeInput.value = next?.mode ?? ''
  viewInput.disabled = !next
  if (next) viewInput.value = next.view
  draw(position, lastFFT)
}

function avatarFromURL() {
  const mode = params.get('mode') as AvatarMode | null
  if (!mode) return null
  const numeric = (key: string, unit = true) => {
    if (!params.has(key)) return undefined
    const value = Number(params.get(key))
    if (!Number.isFinite(value)) throw RangeError('Invalid ' + key + ' value')
    return unit ? clamp(value) : value
  }
  const scanDirection = params.get('direction') ?? 'down'
  if (scanDirection !== 'down' && scanDirection !== 'right') throw RangeError('Invalid scan direction')
  const preview: AvatarPreview = {
    mode, view: (params.get('view') ?? 'all3') as AvatarView,
    scanProgress: numeric('scan'), assembleProgress: numeric('assemble'), glitch: numeric('glitch'),
    scanDirection, quality: numeric('quality'),
    crop: (params.get('crop') ?? 'full') as AvatarCrop,
    zoom: numeric('zoom', false), panX: numeric('panX', false), panY: numeric('panY', false),
    tiltDeg: numeric('tiltDeg', false), overlayBlueprint: numeric('overlayBlueprint'),
    tintColor: params.get('tint') || undefined,
  }
  return preview
}

function effectsPanel() {
  for (const mode of modes) modeInput.add(new Option(mode, mode))
  for (const view of views) viewInput.add(new Option(view, view))
  viewInput.value = 'all3'
  viewInput.disabled = true
  modeInput.onchange = viewInput.onchange = () => setAvatar(modeInput.value ? {
    ...stage.avatar, mode: modeInput.value as AvatarMode, view: viewInput.value as AvatarView,
  } : null)
  qualityInput.oninput = () => {
    if (stage.avatar) setAvatar({ ...stage.avatar, quality: qualityInput.valueAsNumber })
  }
  for (const name of Object.keys(themes)) themeInput.add(new Option(name, name))
  themeInput.onchange = () => setTheme(themeInput.value as ThemeName)
  statusInput.oninput = () => {
    stage.telemetry.badge = statusInput.value
    draw(position, lastFFT)
  }
  statusInput.onchange = () => setStatusBadge(statusInput.value)
  depthInput.onchange = () => setZoomDepth(depthInput.value === '' ? null : Number(depthInput.value))
  for (const key of Object.keys(defaultFX) as (keyof Effects)[]) {
    const label = document.createElement('label')
    label.textContent = key === 'tilt3D' ? 'Tilt 3D (°)' : key === 'invertFlash' ? 'Invert flash'
      : key[0].toUpperCase() + key.slice(1)
    const slider = document.createElement('input')
    slider.type = 'range'
    slider.min = String(effectRanges[key][0])
    slider.max = String(effectRanges[key][1])
    slider.step = '0.01'
    slider.id = key
    slider.value = String(defaultFX[key])
    const out = document.createElement('output')
    out.id = key + '-value'
    out.textContent = defaultFX[key].toFixed(2)
    slider.oninput = () => setEffects({ [key]: slider.valueAsNumber })
    label.append(slider, out)
    byId('sliders').append(label)
  }
  const opsInput = byId<HTMLInputElement>('ops')
  opsInput.onchange = () => setOpsVisible(opsInput.checked)
  byId('reset').onclick = () => {
    stage.label = ''
    stage.feed = undefined
    stage.opsVisible = null
    stage.tokenOverflow = null
    stage.telemetry = {}
    setMonitor(false)
    if (stage.avatar) setAvatar(null)
    if (stage.theme !== 'sandbox') setTheme('sandbox')
    stage.footers = {}
    statusInput.value = defaults.badge
    if (stage.depth !== null) setZoomDepth(null)
    setEffects(defaultFX)
  }
}

function togglePanel(open: boolean) {
  panel.hidden = !open
  byId('effects').setAttribute('aria-expanded', String(open))
}

function setHUD(visible: boolean) {
  hud.hidden = !visible
  togglePanel(false)
}

function bind() {
  const toggle = () => void togglePlay().catch(() => report('Audio playback unavailable'))
  play.onclick = toggle
  byId('prev').onclick = () => step(-1)
  byId('next').onclick = () => step(1)
  byId('hd').onclick = () => setScale(1)
  byId('uhd').onclick = () => setScale(2)
  byId('monitor').onclick = () => {
    togglePanel(false)
    setMonitor(!stage.monitor)
    if (stage.monitor && !playing && position === 0) seekTo(duration > 36.2 ? 36.2 : Math.min(6, duration / 2))
  }
  byId('effects').onclick = () => togglePanel(Boolean(panel.hidden))
  byId('hide').onclick = () => setHUD(false)
  canvas.onclick = () => hud.hidden ? setHUD(true) : togglePanel(false)
  seek.oninput = () => seekTo(seek.valueAsNumber)
  byId('load').onclick = () => file.click()
  file.onchange = () => {
    onFile(file.files?.[0])
    file.value = ''
  }
  window.onresize = ruler
  window.ondragover = event => {
    event.preventDefault()
    if (event.dataTransfer?.types.includes('Files')) drop.hidden = false
  }
  window.ondragleave = event => { if (!event.relatedTarget) drop.hidden = true }
  window.ondrop = event => {
    event.preventDefault()
    drop.hidden = true
    onFile(event.dataTransfer?.files[0])
  }
  window.onkeydown = event => {
    if (event.ctrlKey || event.metaKey || event.altKey) return
    if (event.target === statusInput || event.target === byId('ops') || event.target instanceof HTMLSelectElement) {
      if ((event.code === 'Enter' || event.code === 'Escape') && event.target instanceof HTMLElement) event.target.blur()
      return
    }
    if (event.code === 'KeyH') setHUD(Boolean(hud.hidden))
    if (event.code === 'Escape') setHUD(true)
    if (event.code === 'Space') {
      event.preventDefault()
      if (!event.repeat) toggle()
    }
    if (event.target instanceof HTMLInputElement && event.target !== seek) return
    if (['ArrowRight', 'ArrowLeft'].includes(event.code)) {
      event.preventDefault()
      step(event.code === 'ArrowRight' ? 1 : -1)
    }
  }
}

// Explicit render() never reads a preview track. Pass fftAt(t) to opt into it.
type FFTData = Uint8Array | { bins: Uint8Array }
const api = {
  canvas, setScale, setEffects, setHUD, loadAudio, seek: seekTo,
  setTheme, setStatusBadge, setTelemetry, setShellFooter, setZoomDepth, setFloatingWindows,
  lyricAt, sceneAt, setSceneHandler, tokensAt, setStage, setOpsFeed, setOpsVisible, setTokenOverflow, setMonitor,
  get monitor() { return stage.monitor },
  avatarRenderer: stage.avatarRenderer, setAvatar,
  transitions: stage.transitions, drawMunmapFade,
  get avatar() { return stage.avatar ? { ...stage.avatar } : null },
  get theme() { return stage.theme },
  get telemetry() { return stage.layoutAt(position).telemetry },
  get statusBadge() { return api.telemetry.badge },
  layoutAt: (t: number) => stage.layoutAt(t),
  fftAt: (t: number) => audio?.fftAt(t),
  get time() { return position },
  get playing() { return playing },
  get duration() { return duration },
  render(t: number, fftData?: FFTData) {
    pause()
    const bins = fftData && 'bins' in fftData ? fftData.bins : fftData
    return draw(t, bins ?? audio?.fftAt(t))
  },
  renderFrame(n: number, fftData?: FFTData) {
    if (!Number.isSafeInteger(n) || n < 0) throw RangeError('Expected non-negative frame index')
    return api.render(n / FPS, fftData)
  },
}

declare global {
  interface Window { pv: typeof api; __ready: boolean; __initError?: string }
}

async function init() {
  window.__ready = false
  setHUD(params.get('hud') !== '0')
  await Promise.all([
    ...[400, 700].map(weight => document.fonts.load(weight + ' 24px "JetBrains Mono"')),
    stage.avatarRenderer.load(new URL('gpt.png', document.baseURI).href),
  ])
  await document.fonts.ready
  effectsPanel()
  ruler()
  bind()
  const monitor = params.get('monitor') === '1'
  const requestedTime = params.has('t') ? Math.max(0, Number(params.get('t')) || 0)
    : monitor ? (params.get('bgm') === '0' ? 6 : 36.2) : position
  position = Math.min(requestedTime, duration)
  const theme = params.get('theme') as ThemeName | null
  if (theme) setTheme(theme)
  if (params.has('status')) setStatusBadge(params.get('status')!)
  if (params.has('tilt')) setEffects({ tilt3D: Number(params.get('tilt')) })
  const avatar = avatarFromURL()
  if (avatar) setAvatar(avatar)
  if (monitor) setMonitor(true)
  if (params.has('stage')) setStage(params.get('stage')!)
  if (params.has('ops')) setOpsVisible(params.get('ops') !== '0')
  if (params.has('overflow')) setTokenOverflow(params.get('overflow') === '1')
  if (params.has('drm') || params.has('kvHit')) {
    setTelemetry({ drm: params.get('drm') ?? undefined, kvHit: params.get('kvHit') ?? undefined })
  }
  configured = true
  setScale(scale)
  await autoLoad(requestedTime)
  window.pv = api
  window.__ready = true
}
void init().catch(error => {
  console.error(error)
  window.__initError = String(error)
  notice.textContent = 'Initialization failed. ' + window.__initError
  notice.hidden = false
})
