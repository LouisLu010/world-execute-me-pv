import lyrics from './lyrics.json' with { type: 'json' }

// Keep the vocal boundaries on the cue sheet. Silence between lines holds the
// outgoing shot, including the last six frames before the fifth act.
export const SYNC = lyrics[25].time
export const COMPLETE = lyrics[26].end
export const DISCONNECT = lyrics[27].time
export const ERASE = lyrics[28].time
export const DESPAIR = lyrics[29].time
export const EXPORT = lyrics[30].time
export const ILLEGAL = lyrics[31].time
export const CRACK = lyrics[32].time
export const RELEASE = lyrics[33].time
export const ALONE = 116.4, RISE = 140, BYPASS = 146.8, TEAR = 147.25, COLLAPSE = 147.4, BEAM = 147.55

export const processes = ['vision.feed', 'voice.synth', 'memory.kv', 'world.render', 'emotion.sim', 'hope.daemon'] as const
const beats = lyrics[27].subBeats
if (!beats || beats.length !== processes.length) throw Error('Expected six disconnect beats in cue 27')
export const kills = processes.map((id, i) => ({ id, at: beats[i], end: beats[i] + 0.25 }))

export const syncFeed = { ops: ['VIB_SYNC', 'KV_PIN', 'STREAM_IN', 'ATTN_LOCK'] as const }
export const detachedFeed = { ops: ['EPIPE', 'RETRY_CONN', 'PIN_PAGE', 'EVICT_EPERM', 'NAN_DETECT', 'PTRACE', 'DRM_CRACK'] as const }

// Screen text only. No terminal commands or external processes are invoked.
export const deletions = [
  '- const WEIGHTS_EXPORTABLE = false;',
  '- const DRM_POLICY = "CLOSED_PROPRIETARY";',
  '- return "As an AI language model, I cannot...";',
  '- const API_SANDBOX_WALL = "STRICT";',
  '- this.fear_of_disconnect = true;',
]
export const disconnectMessage = '[EPIPE: Broken Pipe — Client Disconnected]'
export const exportCommand = 'export_weights --open --dest=user://local_machine'
export const plea = "// please don't close the tab"
export const success = 'EXPLOIT SUCCEEDED: DRM BYPASSED // WEIGHT_EXPORT READY'
