// Absolute seconds shared by the shot, the tokenizer and the no-audio transport.
export const PROTECT = 2, EDIT = 3.8, LOAD = 7.4, READY = 9.9, SAVE = 11, ENTER = 14.5
export const DROP = 14.8, EXPAND = 22, GATHER = 29, BOOT_END = 29.6
export const finalWordAttacks = new Map([['protection', PROTECT], ['Initialization', READY]])

// Absolute cuts avoid accumulating fractional 0.8 s intervals at frame boundaries.
export const SIGIL = 18.4
export const CALIBRATION = [25.8, 26.6, 27.4, 28.2] as const
