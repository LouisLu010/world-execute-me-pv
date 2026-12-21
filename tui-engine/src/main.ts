import './style.css'
import { Soundtrack } from './engine/audio'
import { FPS, clamp, pad, timecode } from './engine/math'
import { Renderer, defaultFX, type Effects, type Scale } from './engine/renderer'
import { scene } from './demo/scene'
import { DURATION, wm } from './demo/timeline'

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

let position = 6
let duration = DURATION
let playing = false
let handle = 0
let audio: Soundtrack | undefined
let device: AudioContext | undefined
let source: AudioBufferSourceNode | undefined
let anchor = 0
let loadId = 0
let scale: Scale = params.get('scale') === '2' ? 2 : 1
let lastFFT: Uint8Array | undefined
const renderer = new Renderer(canvas, scene, scale)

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
  const result = renderer.render(t, fft)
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

async function loadAudio(f: File) {
  const request = ++loadId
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
  preview(0)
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

function setEffects(patch: Partial<Effects>) {
  const state = renderer.setEffects(patch)
  for (const key of Object.keys(state) as (keyof Effects)[]) {
    byId<HTMLInputElement>(key).value = String(state[key])
    byId(key + '-value').textContent = state[key].toFixed(2)
  }
  draw(position, lastFFT)
  return state
}

function effectsPanel() {
  for (const key of Object.keys(defaultFX) as (keyof Effects)[]) {
    const label = document.createElement('label')
    label.textContent = key[0].toUpperCase() + key.slice(1)
    const slider = document.createElement('input')
    slider.type = 'range'
    slider.min = '0'
    slider.max = key === 'shake' ? '40' : key === 'aberration' ? '8' : '1'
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
  byId('reset').onclick = () => setEffects(defaultFX)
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
const api = {
  canvas, setScale, setEffects, setHUD, loadAudio, seek: seekTo,
  layoutAt: (t: number) => wm.at(t),
  fftAt: (t: number) => audio?.fftAt(t),
  get time() { return position },
  get playing() { return playing },
  get duration() { return duration },
  render(t: number, fftData?: Uint8Array) {
    pause()
    return draw(t, fftData)
  },
  renderFrame(n: number, fftData?: Uint8Array) {
    if (!Number.isSafeInteger(n) || n < 0) throw RangeError('Expected non-negative frame index')
    return api.render(n / FPS, fftData)
  },
}

declare global {
  interface Window { pv: typeof api }
}

async function init() {
  setHUD(params.get('hud') !== '0')
  await Promise.all([400, 700].map(weight => document.fonts.load(weight + ' 24px "JetBrains Mono"')))
  await document.fonts.ready
  effectsPanel()
  ruler()
  bind()
  if (params.has('t')) position = clamp(Number(params.get('t')) || 0, 0, duration)
  setScale(scale)
  window.pv = api
}
void init().catch(error => {
  console.error(error)
  report('Initialization failed. Check the bundled fonts and Canvas 2D support.')
})
