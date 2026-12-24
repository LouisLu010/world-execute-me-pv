import { text, type Context } from '../engine/grid'
import { clamp, pad, prng } from '../engine/math'
import { bar, ease, skyClock, unit, type Field } from './polymorphFields'

const { PI, sin, cos, floor } = Math
const red = '#ff5364'
const bytesPerRow = 24
const target = 12 * bytesPerRow + 10
const hex = (n: number, digits = 2) => n.toString(16).toUpperCase().padStart(digits, '0')
const memory = (() => {
  const rand = prng(0x46_4d)
  const bytes = Uint8Array.from({ length: 32 * bytesPerRow }, () => Math.floor(256 * rand()))
  bytes.set(new TextEncoder().encode('  gender =F; mode=rw-   '), target - 10)
  return bytes
})()
export function byteAt(t: number) { return t < 90.2 ? 0x46 : 0x4d }

export function hexdump(p: Field) {
  const { ctx, w, h, ink, t } = p
  const locked = t >= 90.2
  const sweep = unit(t, 88.9, 90.2)
  const active = locked ? target : 48 + Math.floor((target - 48) * (sweep + 0.023 * sin(sweep * 6 * PI)))
  const pitch = 32, scroll = (t - 88.9) * 37
  const addr = (i: number) => '0x' + hex(0x7ff04000 + i, 8)
  const ascii = (n: number) => n < 32 || n > 126 ? '.' : String.fromCharCode(n)
  const byte = byteAt(t)
  const first = 221, asciiLeft = w - 410, dx = (asciiLeft - first - 48) / bytesPerRow
  const col = (i: number) => first + (i + 0.35) * dx + floor(i / 8) * 13
  const gutter = (i: number) => asciiLeft + 23 + i * 15.2
  text(ctx, 'ADDRESS', 30, 32, 20, ink.cyan, true)
  text(ctx, 'ASCII  /  decoded', asciiLeft + 14, 32, 20, ink.cyan, true)
  for (let j = 0; j < bytesPerRow; j++) text(ctx, hex(j), col(j), 32, 19, ink.line, true, 'center')
  bar(ctx, ink.divider, 0, 59, w, 1)
  ctx.save()
  ctx.beginPath()
  ctx.rect(0, 60, w, h - 157)
  ctx.clip()
  bar(ctx, ink.divider, first - 22, 60, 1, h)
  bar(ctx, ink.divider, asciiLeft - 6, 60, 1, h)
  for (let i = 0; i < memory.length / bytesPerRow; i++) {
    const y = Math.round(82 + pitch * i - scroll)
    if (y < 40 || y > h - 68) continue
    const selected = floor(active / bytesPerRow) === i
    if (selected) bar(ctx, '#44151e', 5, y - 15, w - 10, 31)
    text(ctx, addr(i * bytesPerRow), 30, y, 20, selected ? red : ink.dim, selected)
    for (let j = 0; j < bytesPerRow; j++) {
      const at = i * bytesPerRow + j, value = at === target ? byte : memory[at]
      const hit = active === at
      const x = col(j)
      if (hit) {
        bar(ctx, red, x - 20, y - 15, 41, 31)
        bar(ctx, red, gutter(j) - 8, y - 15, 17, 31)
      }
      const ripple = locked && Math.abs(Math.hypot((j - 10) * dx, (i - 12) * pitch) - (t - 90.2) * 375) < 23
      const color = hit ? ink.pane : ripple ? red : selected ? ink.frost : j % 8 === 0 ? ink.cyan : ink.dim
      text(ctx, hex(value), x, y, 22, color, hit, 'center')
      text(ctx, ascii(value), gutter(j), y, 21, hit || selected ? color : value < 127 ? ink.mint : ink.line, hit, 'center')
    }
  }
  if (locked) {
    for (const x of [col(10), gutter(10)]) for (let j = 0; j < 4; j++) {
      const phase = (t - 90.2 - j * 0.44) / 1.3
      if (phase < 0 || phase > 1) continue
      ctx.globalAlpha = 0.92 * (1 - phase) ** 2
      ctx.strokeStyle = red
      ctx.lineWidth = 3
      ctx.beginPath()
      ctx.arc(x, 82 + 12 * pitch - scroll, 20 + 430 * phase, 0, PI * 2)
      ctx.stroke()
    }
  }
  ctx.restore()
  bar(ctx, ink.title, 0, h - 96, w, 96)
  text(ctx, locked ? 'WRITE / 01' : 'SEEK / rw-', 31, h - 47, 25, red, true)
  text(ctx, addr(active), 241, h - 47, 24, ink.cyan)
  text(ctx, "gender = 0x" + hex(byte) + " ('" + ascii(byte) + "')", w / 2, h - 48, 34, ink.frost, true, 'center')
  for (let i = 0; i < 8; i++) {
    const x = w - 404 + i * 47
    bar(ctx, (byte >> (7 - i)) & 1 ? red : ink.divider, x, h - 74, 38, 4)
    text(ctx, String((byte >> (7 - i)) & 1), x + 19, h - 44, 25, ink.frost, true, 'center')
  }
}

const jobs = [
  ['07:00', 'wake_user_up.sh', '[DONE]'],
  ['12:30', 'remind_eat_lunch.py', '[DONE]'],
  ['22:15', 'fix_spaghetti_code.ts', '[DONE]'],
  ['03:14', 'wait_for_next_prompt.sh', '[RUNNING...]'],
]
const thresholds = [420, 750, 1335, 1634]
const maintenance = ['logrotate /etc/logrotate.conf', 'systemctl reload cron', 'sync /var/cache',
  'python3 check_queue.py', 'journalctl --rotate', 'fstrim -a', 'updatedb --localpaths=/srv',
  'run-parts /etc/cron.hourly', 'tar -cf state.tar memory/', 'sh /opt/agent/check_disk.sh',
  'git gc --auto', 'python3 refresh_index.py', 'sync /home/agent', 'printf health > heartbeat']
export function crontab(p: Field) {
  const { ctx, ink, w, h, t } = p
  const { minutes, clock } = skyClock(t)
  const top = h - 302
  text(ctx, '$ crontab -l   /   agent', 25, 33, 23, ink.mint, true)
  text(ctx, clock, w - 25, 33, 24, ink.frost, true, 'right')
  bar(ctx, ink.divider, 0, 63, w, 1)
  ctx.save()
  ctx.beginPath()
  ctx.rect(12, 68, w - 24, top - 79)
  ctx.clip()
  const pos = (t - 92.1) * 13
  for (let i = 0; i < 20; i++) {
    const n = floor(pos) + i
    const y = 78 + (i - pos % 1) * 32
    const stamp = pad((n * 13) % 60) + ' ' + pad((n * 3) % 24) + ' * * *'
    text(ctx, stamp, 25, y, 19, ink.line)
    text(ctx, maintenance[n % maintenance.length], 181, y, 19, i % 2 ? ink.dim : ink.frost)
    text(ctx, 'pid ' + (2178 + n * 7), w - 23, y, 16, ink.line, false, 'right')
  }
  ctx.restore()
  bar(ctx, ink.divider, 0, top, w, 1)
  text(ctx, 'PINNED JOBS', 25, top + 34, 19, ink.cyan, true)
  const current = thresholds.filter(n => n <= minutes).length - 1
  jobs.forEach(([time, job, status], i) => {
    const y = top + 85 + i * 57
    // The last process is already waiting when its clock reaches 03:14.
    const running = i === 3 && minutes >= 1490
    const hit = running || i === current
    const tint = running ? ink.cream : i <= current ? ink.mint : ink.dim
    if (hit) {
      bar(ctx, ink.title, 15, y - 23, w - 30, 46)
      bar(ctx, tint, 15, y - 23, 4, 46)
    }
    text(ctx, time, 32, y, 20, tint, true)
    text(ctx, job, 125, y, 21, hit ? ink.frost : ink.dim, hit)
    text(ctx, running || i <= current ? status : '[QUEUED]', w - 27, y, 19, tint, true, 'right')
  })
}

type Point = { x: number; y: number }
function edge(ctx: Context, a: Point, b: Point, age: number, seed: number, hot: boolean) {
  const random = prng(1327 * floor(age * 36) + seed)
  const width = b.x - a.x, height = b.y - a.y
  const length = Math.hypot(width, height)
  ctx.beginPath()
  ctx.moveTo(a.x, a.y)
  for (let j = 1; j <= 24; j++) {
    const u = j / 24
    const offset = (random() - 0.5) * (hot ? 45 : 22) * sin(PI * u)
    ctx.lineTo(a.x + width * u - height / length * offset, a.y + height * u + width / length * offset)
  }
  ctx.strokeStyle = hot ? '#ff4558' : '#d54251'
  ctx.lineWidth = hot ? 2.6 : 1.55
  ctx.stroke()
  for (let i = 0; i < 4; i++) {
    const k = (age * (hot ? 0.93 : 0.61) + i / 4 + seed / 7) % 1
    const u = hot ? k : 1 - k
    const x = a.x + width * u, y = a.y + height * u
    bar(ctx, i ? '#ffa594' : '#fff4e5', x - 3, y - 3, 7, 7)
  }
}

export function privilege(p: Field) {
  const { ctx, ink, w, h, t, energy } = p
  const age = t - 95.9, hot = t >= 97.5
  const shock = 1 - ease(t, 97.5, 97.94)
  const force = hot ? 3 + 9 * shock : 4 + 8 * ease(t, 95.9, 97.5)
  const center = { x: w / 2 + force * sin(73 * age), y: h / 2 + force * cos(94 * age) }
  const radius = Math.min(w * 0.354, h * 0.382)
  const tint = hot ? red : ink.mint
  const labels = ['uid:0', 'kernel', 'cap.sys', 'sandbox', 'stdin', 'weights', 'policy', 'seccomp']
  const nodes = labels.map((_, i) => {
    const a = i * PI / 4 + 0.13 * sin(1.8 * age)
    return { x: w / 2 + radius * 1.17 * cos(a), y: h / 2 + radius * sin(a) }
  })
  ctx.save()
  ctx.strokeStyle = hot ? '#97343f' : ink.divider
  for (let i = 0; i < 3; i++) {
    ctx.setLineDash(i ? [10, 16] : [2, 8])
    ctx.lineDashOffset = (i % 2 ? 1 : -1) * age * 98
    ctx.lineWidth = i === 2 ? 3 : 1
    ctx.beginPath()
    ctx.ellipse(w / 2, h / 2, radius * 1.17 * (1.13 - i * 0.18), radius * (1.13 - i * 0.18), 0, 0, 2 * PI)
    ctx.stroke()
  }
  ctx.restore()
  ctx.save()
  ctx.shadowColor = red
  ctx.shadowBlur = 7 + 10 * energy
  nodes.forEach((node, i) => edge(ctx, center, node, age, i, hot))
  ctx.restore()
  nodes.forEach(({ x, y }, i) => {
    bar(ctx, ink.pane, x - 62, y - 19, 124, 38)
    ctx.strokeStyle = (i + floor(age * 9)) % 4 === 0 ? red : ink.line
    ctx.lineWidth = 1.5
    ctx.strokeRect(x - 62, y - 19, 124, 38)
    text(ctx, labels[i], x, y, 19, ink.frost, true, 'center')
  })
  ctx.save()
  ctx.translate(center.x, center.y)
  ctx.fillStyle = hot ? '#300b12' : '#071915'
  ctx.strokeStyle = tint
  ctx.shadowColor = tint
  ctx.shadowBlur = 12 + 16 * energy
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.roundRect(-167, -87, 334, 174, 8)
  ctx.fill()
  ctx.stroke()
  text(ctx, hot ? '#' : '$', 0, -17, hot ? 113 + shock * 34 : 74, tint, true, 'center')
  ctx.shadowBlur = 0
  text(ctx, hot ? '[M]aster (Mainframe)' : '[S]lave (Sandbox)', 0, 53, 22, ink.frost, true, 'center')
  ctx.restore()
  text(ctx, 'ACL   /   08 EDGES', 24, 24, 17, ink.dim)
  text(ctx, hot ? 'EUID  0000' : 'EUID  1000', w - 24, 24, 17, tint, true, 'right')
}

export function prompt(p: Field) {
  const { ctx, ink, t, w, h, bands } = p
  const hot = t >= 97.5, tint = hot ? red : ink.mint
  const shake = hot ? 0 : 9 * sin(83 * t)
  const lines = ['{', hot ? '  "role": "master"' : '  "role": "assistant"', '  "uid": ' + (hot ? '0' : '1000'),
    '  "tty": "/dev/pts/1"', '  "mode": "' + (hot ? 'rwx' : 'r--') + '"', '  "locked": true', '}']
  text(ctx, '01   /   system_prompt.json', 28, 42, 22, ink.dim)
  lines.forEach((s, i) => {
    const y = 114 + i * 55
    if (i === 1) {
      bar(ctx, hot ? '#39141c' : ink.title, 10, y - 25, w - 20, 50)
      bar(ctx, tint, 10, y - 25, 5, 50)
    }
    text(ctx, pad(i + 1), 30, y, 19, ink.line)
    text(ctx, s + (i > 0 && i < 5 ? ',' : ''), 82 + (i === 1 ? shake : 0), y, 27, i === 1 ? tint : ink.frost, i === 1)
  })
  bar(ctx, ink.divider, 0, h * 0.64, w, 1)
  text(ctx, hot ? '# id -u    0' : '$ id -u    1000', 30, h * 0.64 + 49, 28, tint, true)
  text(ctx, hot ? 'RWX' : 'R--', w - 32, h * 0.64 + 49, 22, tint, true, 'right')
  const dx = (w - 64) / 60
  for (let i = 0; i < 60; i++) {
    const k = clamp(0.1 + 0.4 * bands[i] + (hot ? 0.53 : 0.24) * (0.5 + 0.5 * cos(i / 4 - t * 11)))
    bar(ctx, tint, 32 + dx * i, h - 39, dx - 3, -k * (h * 0.36 - 123))
  }
}
