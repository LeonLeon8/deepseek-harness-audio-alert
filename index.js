/**
 * Host half of the notification-sound bundle.
 *
 * The browser owns the sounds, so this half only declares the preferences the
 * General Settings row edits: `settings` projects the volatile fields below
 * into the Host settings document, and the Client reads and writes them
 * through `configForms`. The schema package is vendored under `vendor/` because
 * a profile install links this directory instead of copying it, so a bare
 * `@deepseek-ai/schemastery` import would not resolve from here.
 */
import z from './vendor/schemastery.mjs'

/** Tones every select offers, matching the client's library. */
const TONE_NAMES = [
  'chime', 'rise', 'bell', 'chord', 'marimba', 'soft', 'ping',
  'dings', 'beep', 'pulse', 'alert', 'low', 'sweep', 'knock', 'woodblock',
]
/** `same` reuses the completion tone; `off` plays nothing. */
const SPECIAL_TONES = ['same', 'off']

/** Editable preferences owned by the bundle's patch row. */
export const Config = z.object({
  /** Whether any automatic sound plays at all. */
  enabled: z.boolean().default(true).volatile(),
  /** Playback level, 0 (silent) to 1 (full). */
  volume: z.number().default(0.5).volatile(),
  /** Sound for a completed task. */
  tone: z.union([...TONE_NAMES, 'off']).default('chime').volatile(),
  /** Sound for a failed or interrupted task. */
  failureTone: z.union([...TONE_NAMES, ...SPECIAL_TONES]).default('alert').volatile(),
  /** Sound when a confirmation dialog asks for the user. */
  attentionTone: z.union([...TONE_NAMES, ...SPECIAL_TONES]).default('dings').volatile(),
})

/**
 * Mark this entry as owning its own Settings surface, so no generated page is
 * built for it. A late Settings service still picks the policy up.
 * @param ctx Host plugin context.
 */
export function apply(ctx) {
  ctx.inject(['settings'], (child) => {
    child.effect(() => child.settings.configure({ auto: false }, ctx.fiber))
  })
}
