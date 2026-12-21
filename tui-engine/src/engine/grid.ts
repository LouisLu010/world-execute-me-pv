export type Context = CanvasRenderingContext2D
export const mono = '"JetBrains Mono", "Fira Code", monospace'
export const ink = {
  mint: '#65ffbd', frost: '#eef9f9', dim: '#acc4c4', muted: '#779591', line: '#769d95',
  cyan: '#a3f2f2', purple: '#dca7ff', cream: '#ffeeca', green: '#75e79c',
}

export function text(ctx: Context, value: string, x: number, y: number, size: number,
  color: string = ink.frost, bold = false, align: CanvasTextAlign = 'left') {
  ctx.font = `${bold ? 700 : 400} ${size}px ${mono}`
  ctx.textAlign = align
  ctx.textBaseline = 'middle'
  ctx.fillStyle = color
  ctx.fillText(value, x, y)
}

/** Fixed pitch in logical pixels. Each write clips to the visible cells of a single row. */
export class Grid {
  readonly cols: number
  readonly rows: number
  readonly pitch: number

  constructor(private ctx: Context, private x: number, private y: number,
    w: number, h: number, private size: number, private leading: number) {
    this.pitch = size * 0.6
    this.cols = Math.max(0, Math.floor(w / this.pitch))
    this.rows = Math.max(0, Math.floor(h / leading))
  }

  write(col: number, row: number, value: string, color: string = ink.frost) {
    if (row < 0 || row >= this.rows || col >= this.cols) return
    const start = Math.max(0, col)
    const run = Array.from(value).slice(start - col, this.cols - col).join('')
    text(this.ctx, run, this.x + start * this.pitch, this.y + (row + 0.5) * this.leading, this.size, color)
  }

  cursor(col: number, row: number) {
    if (row < 0 || row >= this.rows || col < 0 || col >= this.cols) return
    this.ctx.fillStyle = ink.mint
    this.ctx.fillRect(this.x + col * this.pitch, this.y + row * this.leading + 2, this.pitch, this.leading - 4)
  }
}
