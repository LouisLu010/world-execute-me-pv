const sandbox = {
  mint: '#65ffbd', frost: '#eef9f9', dim: '#acc4c4', line: '#769d95',
  cyan: '#a3f2f2', purple: '#dca7ff', cream: '#ffeeca', green: '#75e79c',
  backdrop: '#030d0c', header: '#071613', pane: '#061010', title: '#0d1e1c',
  divider: '#45615b', corner: '#bdede3', dot: '#345751', container: '#101929',
  shades: Array.from({ length: 32 }, (_, i) => {
    const a = i / 31
    return `rgb(${Math.round(a ** 3 * 174)}, ${Math.round(133 + 122 * Math.min(1, a * 1.8))}, ${Math.round(66 + 182 * a)})`
  }),
}
export type Palette = typeof sandbox

function ramp(low: string, high: string) {
  const rgb = (hex: string, offset: number) => parseInt(hex.slice(offset, offset + 2), 16)
  return Array.from({ length: 32 }, (_, i) => {
    const a = i / 31
    const values = [1, 3, 5].map(k => Math.round(rgb(low, k) * (1 - a) + rgb(high, k) * a))
    return 'rgb(' + values.join(',') + ')'
  })
}

export const themes = {
  sandbox,
  holy: {
    mint: '#ffffff', frost: '#f8f6ff', dim: '#c7c4db', line: '#a89ed3',
    cyan: '#e2daff', purple: '#c5adff', cream: '#fff5ea', green: '#dfd2ff',
    backdrop: '#0c0b15', header: '#161426', pane: '#100f1c', title: '#211c33',
    divider: '#625976', corner: '#f0eaff', dot: '#47405c', container: '#211b34',
    shades: ramp('#8471bd', '#ffffff'),
  },
  lonely: {
    mint: '#a3c1d7', frost: '#d1dce4', dim: '#93a6b7', line: '#657988',
    cyan: '#b6cbd8', purple: '#a4a8c7', cream: '#c3cbce', green: '#839dab',
    backdrop: '#080d13', header: '#101923', pane: '#0b1118', title: '#15212c',
    divider: '#3f505d', corner: '#9eb7c9', dot: '#344451', container: '#151f2b',
    shades: ramp('#405978', '#c8deef'),
  },
  panic: {
    mint: '#ff394b', frost: '#ffe9e6', dim: '#de9da4', line: '#a04451',
    cyan: '#ff8797', purple: '#ff5e65', cream: '#ffc59a', green: '#ff8374',
    backdrop: '#130407', header: '#20070d', pane: '#160608', title: '#310911',
    divider: '#7b323d', corner: '#ff9a98', dot: '#61212c', container: '#310916',
    shades: ramp('#b30628', '#ffaea4'),
  },
  outro: {
    mint: '#88f2db', frost: '#fff1f3', dim: '#d7bdc9', line: '#ad829d',
    cyan: '#ffafce', purple: '#fd9dc2', cream: '#ffe3c7', green: '#9de6d3',
    backdrop: '#110d17', header: '#201521', pane: '#110f18', title: '#261b2b',
    divider: '#6b4a61', corner: '#ffcce0', dot: '#57394e', container: '#291c30',
    shades: ramp('#239b94', '#ffd4dd'),
  },
} satisfies Record<string, Palette>

export type ThemeName = keyof typeof themes
