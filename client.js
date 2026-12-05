/**
 * Client half of the notification-sound bundle.
 *
 * Three sounds on one watcher: a session reaching a confirmation dialog, a
 * session finishing its work, and a session failing — including a quota
 * interruption. Each picks any tone from one shared library. Subagent sessions
 * and sessions missing from the catalog stay silent, completions closer than
 * one second merge into one sound, and nothing plays before the accepted
 * preferences arrive (so a stored "off" is always respected).
 */
window.__ModuleLoader__.load({
  id: 'dsh-audio-alert',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    /** Preferences namespace; equals the bundle's patch row id. */
    const NAMESPACE = 'notification-sound'
    /** One completion sound per second, so simultaneous work stays quiet. */
    const COOLDOWN_MS = 1000

    /**
     * The tone library: every select draws from this table. `notes` are
     * `[frequency, offset seconds, duration seconds]`; a rising or repeated
     * figure reads as "done" or "look here", a falling one as "did not finish".
     */
    const TONES = {
      chime: { wave: 'sine', notes: [[659.25, 0, 0.24], [987.77, 0.11, 0.34]] },
      rise: { wave: 'sine', notes: [[523.25, 0, 0.2], [659.25, 0.1, 0.2], [783.99, 0.2, 0.32]] },
      bell: { wave: 'sine', notes: [[783.99, 0, 0.6]] },
      chord: { wave: 'sine', notes: [[523.25, 0, 0.5], [659.25, 0, 0.5], [783.99, 0, 0.5]] },
      marimba: { wave: 'triangle', notes: [[440, 0, 0.16], [587.33, 0.08, 0.16], [880, 0.16, 0.3]] },
      soft: { wave: 'sine', notes: [[523.25, 0, 0.26], [659.25, 0.12, 0.3]] },
      ping: { wave: 'sine', notes: [[1318.51, 0, 0.5]] },
      dings: { wave: 'sine', notes: [[1046.5, 0, 0.16], [1046.5, 0.12, 0.22]] },
      beep: { wave: 'square', notes: [[880, 0, 0.18]] },
      pulse: { wave: 'sine', notes: [[660, 0, 0.08], [660, 0.12, 0.08], [660, 0.24, 0.08]] },
      alert: { wave: 'sine', notes: [[659.25, 0, 0.22], [493.88, 0.13, 0.34]] },
      low: { wave: 'sine', notes: [[330, 0, 0.3]] },
      sweep: { wave: 'sine', notes: [[880, 0, 0.16], [698.46, 0.1, 0.16], [554.37, 0.2, 0.28]] },
      knock: { wave: 'triangle', notes: [[392, 0, 0.09], [392, 0.14, 0.09]] },
      woodblock: { wave: 'triangle', notes: [[520, 0, 0.07]] },
    }

    /** Every tone a select offers, in display order. */
    const TONE_NAMES = [
      'chime', 'rise', 'bell', 'chord', 'marimba', 'soft', 'ping',
      'dings', 'beep', 'pulse', 'alert', 'low', 'sweep', 'knock', 'woodblock',
    ]
    /** `same` reuses the completion tone; `off` plays nothing. */
    const SPECIAL_TONES = ['same', 'off']
    /** Options the failure and confirmation selects offer. */
    const OTHER_TONES = TONE_NAMES.concat(SPECIAL_TONES)
    /** Defaults used until the Host's accepted values arrive. */
    const DEFAULTS = { enabled: true, volume: 0.5, tone: 'chime', failureTone: 'alert', attentionTone: 'dings' }
    /** Provider failure codes that mean the account or its quota ran out. */
    const QUOTA_CODES = new Set(['QUOTA', 'ACCOUNT_QUOTA'])

    const zh = {
      'title': '任务提示音',
      'description': '弹出确认框、任务完成、任务失败各用一种声音；子代理结束时不播放。',
      'volume': '音量',
      'doneLabel': '完成',
      'failureLabel': '失败',
      'attentionLabel': '待确认',
      'doneAria': '完成音色',
      'failureAria': '失败音色',
      'attentionAria': '待确认音色',
      'tone.chime': '清脆',
      'tone.rise': '上行',
      'tone.bell': '钟鸣',
      'tone.chord': '和弦',
      'tone.marimba': '木琴',
      'tone.soft': '柔和',
      'tone.ping': '高音',
      'tone.dings': '双叮',
      'tone.beep': '哔声',
      'tone.pulse': '三连',
      'tone.alert': '下行',
      'tone.low': '低音',
      'tone.sweep': '滑落',
      'tone.knock': '叩击',
      'tone.woodblock': '木块',
      'tone.same': '同完成',
      'tone.off': '不响',
      'preview': '试听',
      'error': '设置未能保存，本次改动只在当前页面生效。',
    }

    const en = {
      'title': 'Task sounds',
      'description': 'One sound for a confirmation prompt, one for a finished task, one for a failure. Subagent runs stay silent.',
      'volume': 'Volume',
      'doneLabel': 'Done',
      'failureLabel': 'Failed',
      'attentionLabel': 'Confirm',
      'doneAria': 'Completion tone',
      'failureAria': 'Failure tone',
      'attentionAria': 'Confirmation tone',
      'tone.chime': 'Chime',
      'tone.rise': 'Rising',
      'tone.bell': 'Bell',
      'tone.chord': 'Chord',
      'tone.marimba': 'Marimba',
      'tone.soft': 'Soft',
      'tone.ping': 'Ping',
      'tone.dings': 'Double ding',
      'tone.beep': 'Beep',
      'tone.pulse': 'Pulse',
      'tone.alert': 'Descending',
      'tone.low': 'Low',
      'tone.sweep': 'Sweep',
      'tone.knock': 'Knock',
      'tone.woodblock': 'Woodblock',
      'tone.same': 'Same as completion',
      'tone.off': 'Silent',
      'preview': 'Preview',
      'error': 'The setting was not saved; this change lasts for the current page only.',
    }

    const CSS = `
.dsh-audio-alert__row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 24px;
  padding: 16px 0;
  border-bottom: 0.5px solid var(--dsw-alias-border-l2);
}
.dsh-audio-alert__text {
  flex: 1;
  min-width: 0;
}
.dsh-audio-alert__title {
  font-size: 14px;
  font-weight: 400;
  line-height: 20px;
  color: var(--dsw-alias-label-primary);
}
.dsh-audio-alert__desc {
  margin-top: 4px;
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  font-weight: 400;
  line-height: 18px;
}
.dsh-audio-alert__controls {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 12px;
}
.dsh-audio-alert__choices {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 8px;
}
.dsh-audio-alert__range {
  width: 108px;
  margin: 0;
  accent-color: var(--dsw-alias-brand-primary);
  cursor: pointer;
}
.dsh-audio-alert__value {
  min-width: 34px;
  color: var(--dsw-alias-label-tertiary);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}
.dsh-audio-alert__label {
  color: var(--dsw-alias-label-tertiary);
  font-size: 12px;
  line-height: 18px;
}
.dsh-audio-alert__select {
  height: 28px;
  padding: 0 8px;
  border: none;
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-module-platform);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}
.dsh-audio-alert__button {
  height: 28px;
  padding: 0 12px;
  border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-md);
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}
.dsh-audio-alert__button:hover {
  background: var(--dsw-alias-interactive-bg-hover);
  color: var(--dsw-alias-label-primary);
}
.dsh-audio-alert__choice {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.dsh-audio-alert__preview {
  padding: 0 10px;
}
.dsh-audio-alert__error {
  margin-top: 8px;
  color: var(--dsw-alias-state-error-primary);
  font-size: 12px;
  line-height: 18px;
}
.dsh-audio-alert__switch {
  flex: none;
  width: 40px;
  height: 24px;
  margin-top: 2px;
  padding: 2px;
  border: none;
  border-radius: 12px;
  background: var(--dsw-alias-border-l3);
  cursor: pointer;
  transition: background 120ms ease;
}
.dsh-audio-alert__switch[aria-checked='true'] {
  background: var(--dsw-alias-brand-primary);
}
.dsh-audio-alert__switch:disabled,
.dsh-audio-alert__button:disabled,
.dsh-audio-alert__select:disabled,
.dsh-audio-alert__range:disabled {
  opacity: 0.5;
  cursor: default;
}
.dsh-audio-alert__knob {
  display: block;
  width: 20px;
  height: 20px;
  border-radius: 10px;
  background: var(--dsw-alias-switch-thumb, var(--dsw-alias-label-primary-foreground));
  transform: translateX(0);
  transition: transform 140ms ease;
}
.dsh-audio-alert__switch[aria-checked='true'] .dsh-audio-alert__knob {
  transform: translateX(16px);
}
.dsh-audio-alert__switch:focus-visible,
.dsh-audio-alert__button:focus-visible,
.dsh-audio-alert__select:focus-visible,
.dsh-audio-alert__range:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: 2px;
}
`

    /**
     * Keep a received volume inside the playable range.
     * @param value Raw stored value.
     * @returns a number between 0 and 1, or the default.
     */
    function clampVolume(value) {
      return typeof value === 'number' && Number.isFinite(value)
        ? Math.min(1, Math.max(0, value))
        : DEFAULTS.volume
    }

    /**
     * Read one completion's outcome from the turn that closed it.
     * @param reason `turn/end` reason.
     * @returns completion outcome driving the tone choice.
     */
    function classify(reason) {
      if (reason === undefined || reason === null) return 'success'
      if (reason.kind === 'completed') return 'success'
      if (reason.kind === 'forked') return 'none'
      if (reason.kind === 'error') {
        const code = reason.error === undefined ? undefined : reason.error.code
        return QUOTA_CODES.has(code) ? 'quota' : 'failure'
      }
      // aborted, blocked, interrupted, max-tokens, and plugin-defined reasons
      // all mean the turn did not finish its work.
      return 'failure'
    }

    /**
     * One labeled tone select. The label is visible and doubles as the
     * accessible name, so the three selects stay distinguishable.
     * @param props Label text, aria label, options, value, and change handler.
     * @returns the select with its label.
     */
    function ToneChoice({
      label, ariaLabel, previewLabel, options, value, disabled,
      onChange, onPreview, previewDisabled, t,
    }) {
      return h('span', { className: 'dsh-audio-alert__choice' },
        h('span', { className: 'dsh-audio-alert__label' }, label),
        h('select', {
          className: 'dsh-audio-alert__select',
          value,
          disabled,
          'aria-label': ariaLabel,
          onChange: (event) => { onChange(event.currentTarget.value) },
        }, options.map((name) => h('option', { key: name, value: name }, t('tone.' + name)))),
        h('button', {
          className: 'dsh-audio-alert__button dsh-audio-alert__preview',
          type: 'button',
          disabled: disabled || previewDisabled,
          'aria-label': previewLabel,
          onClick: () => { onPreview() },
        }, t('preview')),
      )
    }

    /**
     * General Settings row: the three sounds, volume, and the on/off switch.
     * @param props Slot props plus this registration's injected face.
     * @returns the settings row.
     */
    function SoundRow(props) {
      const {
        t, useTaskSounds, setEnabled, setVolume, setTone, setFailureTone, setAttentionTone, preview,
      } = props
      const state = useTaskSounds((value) => value)
      const locked = state.status === 'loading'
      const doneOptions = TONE_NAMES.concat('off')
      // `same` plays the completion tone, so it is silent only when that is off.
      const previewable = (choice) => (choice === 'same' ? state.tone !== 'off' : choice !== 'off')
      return h('div', { className: 'dsh-audio-alert__row' },
        h('style', { key: 'styles' }, CSS),
        h('div', { className: 'dsh-audio-alert__text' },
          h('div', { className: 'dsh-audio-alert__title' }, t('title')),
          h('div', { className: 'dsh-audio-alert__desc' }, t('description')),
          state.enabled && h('div', { className: 'dsh-audio-alert__controls' },
            h('span', { className: 'dsh-audio-alert__label' }, t('volume')),
            h('input', {
              className: 'dsh-audio-alert__range',
              type: 'range',
              min: 0,
              max: 100,
              step: 5,
              value: Math.round(state.volume * 100),
              disabled: locked,
              'aria-label': t('volume'),
              onChange: (event) => { setVolume(Number(event.currentTarget.value) / 100) },
            }),
            h('span', { className: 'dsh-audio-alert__value' }, Math.round(state.volume * 100) + '%'),
          ),
          state.enabled && h('div', { className: 'dsh-audio-alert__choices' },
            h(ToneChoice, {
              label: t('doneLabel'),
              ariaLabel: t('doneAria'),
              previewLabel: t('preview') + ' ' + t('doneAria'),
              options: doneOptions,
              value: state.tone,
              disabled: locked,
              onChange: setTone,
              onPreview: () => { preview('done') },
              previewDisabled: !previewable(state.tone),
              t,
            }),
            h(ToneChoice, {
              label: t('failureLabel'),
              ariaLabel: t('failureAria'),
              previewLabel: t('preview') + ' ' + t('failureAria'),
              options: OTHER_TONES,
              value: state.failureTone,
              disabled: locked,
              onChange: setFailureTone,
              onPreview: () => { preview('failure') },
              previewDisabled: !previewable(state.failureTone),
              t,
            }),
            h(ToneChoice, {
              label: t('attentionLabel'),
              ariaLabel: t('attentionAria'),
              previewLabel: t('preview') + ' ' + t('attentionAria'),
              options: OTHER_TONES,
              value: state.attentionTone,
              disabled: locked,
              onChange: setAttentionTone,
              onPreview: () => { preview('attention') },
              previewDisabled: !previewable(state.attentionTone),
              t,
            }),
          ),
          state.error && h('div', { className: 'dsh-audio-alert__error', role: 'alert' }, t('error')),
        ),
        h('button', {
          className: 'dsh-audio-alert__switch',
          type: 'button',
          role: 'switch',
          'aria-checked': state.enabled ? 'true' : 'false',
          'aria-label': t('title'),
          disabled: locked,
          onClick: () => { setEnabled(!state.enabled) },
        }, h('span', { className: 'dsh-audio-alert__knob' })),
      )
    }

    return {
      inject: ['slots', 'locale', 'configForms', 'uiSession', 'sessions'],
      apply(ctx) {
        const form = ctx.configForms.get(NAMESPACE)
        const initial = form.getSnapshot()
        let state = {
          ...DEFAULTS,
          status: initial.status,
          writable: initial.writable,
          error: false,
        }
        let snapshot = { ...state }
        const listeners = new Set()
        // Fields this page wrote but the Host has not echoed yet, and fields
        // whose write failed: both keep their local value, so a late answer
        // cannot pull a control back under the user's finger.
        const pending = new Map()
        const held = new Set()

        const publish = () => {
          snapshot = { ...state }
          for (const listener of [...listeners]) listener()
        }

        const source = {
          getSnapshot: () => snapshot,
          subscribe: (listener) => {
            listeners.add(listener)
            return () => { listeners.delete(listener) }
          },
        }

        /**
         * Whether an accepted field value may replace the local one.
         * @param field Preference field.
         * @param value Accepted, normalized value.
         * @returns the value to publish.
         */
        const accept = (field, value) => {
          if (held.has(field)) return state[field]
          const written = pending.get(field)
          if (written !== undefined && written !== value) return state[field]
          pending.delete(field)
          return value
        }

        // Adopt every accepted Host value the page has not written itself.
        const adopt = () => {
          const accepted = form.getSnapshot()
          const value = accepted.value
          const next = {
            status: accepted.status,
            writable: accepted.writable,
            error: state.error,
            enabled: state.enabled,
            volume: state.volume,
            tone: state.tone,
            failureTone: state.failureTone,
            attentionTone: state.attentionTone,
          }
          if (value !== undefined && value !== null) {
            next.enabled = accept('enabled', value.enabled !== false)
            next.volume = accept('volume', clampVolume(value.volume))
            next.tone = accept('tone', TONES[value.tone] === undefined ? DEFAULTS.tone : value.tone)
            next.failureTone = accept('failureTone', OTHER_TONES.includes(value.failureTone) ? value.failureTone : DEFAULTS.failureTone)
            next.attentionTone = accept('attentionTone', OTHER_TONES.includes(value.attentionTone) ? value.attentionTone : DEFAULTS.attentionTone)
          }
          const changed = Object.keys(next).some((key) => next[key] !== state[key])
          if (!changed) return
          state = next
          publish()
        }
        ctx.effect(() => {
          adopt()
          return form.subscribe(adopt)
        }, 'notification-sound: accepted preferences')

        /**
         * Persist one field. The local value stands even when the Host refuses
         * it, and the row reports that it was not saved.
         * @param field Preference field.
         * @param value New value.
         * @returns the settlement promise.
         */
        const commit = async (field, value) => {
          pending.set(field, value)
          held.delete(field)
          state = { ...state, [field]: value }
          publish()
          try {
            const accepted = await form.set(field, value)
            if (accepted) {
              state = { ...state, error: false }
            } else {
              pending.delete(field)
              held.add(field)
              state = { ...state, error: true }
            }
          } catch {
            pending.delete(field)
            held.add(field)
            state = { ...state, error: true }
          } finally {
            publish()
            adopt()
          }
        }

        let audio = null
        let volumeTimer = null

        const ensureAudio = () => {
          if (audio !== null && audio.state === 'closed') audio = null
          if (audio !== null) return audio
          const Ctor = window.AudioContext ?? window.webkitAudioContext
          if (Ctor === undefined) return null
          try {
            audio = new Ctor()
          } catch {
            audio = null
          }
          return audio
        }

        /**
         * Schedule one tone on an existing context.
         * @param context Audio context to play through.
         * @param name Tone name from {@link TONES}.
         * @param volume Level between 0 and 1.
         * @returns whether anything was scheduled.
         */
        const chime = (context, name, volume) => {
          const entry = TONES[name]
          if (context === null || entry === undefined || volume <= 0) return false
          const start = context.currentTime + 0.01
          // Louder than the first release (+6 dB), divided by the largest
          // overlap so a chord or a repeated hit never clips.
          const overlap = entry.notes.reduce((most, [, offset, length]) => {
            const simultaneous = entry.notes.filter(
              ([, otherOffset, otherLength]) => otherOffset < offset + length && offset < otherOffset + otherLength,
            ).length
            return Math.max(most, simultaneous)
          }, 1)
          const peak = Math.max(0.0002, volume * 0.6 / overlap)
          for (const [frequency, offset, duration] of entry.notes) {
            const at = start + offset
            const oscillator = context.createOscillator()
            const gain = context.createGain()
            oscillator.type = entry.wave
            oscillator.frequency.value = frequency
            gain.gain.setValueAtTime(0.0001, at)
            gain.gain.exponentialRampToValueAtTime(peak, at + 0.02)
            gain.gain.exponentialRampToValueAtTime(0.0001, at + duration)
            oscillator.connect(gain)
            gain.connect(context.destination)
            oscillator.start(at)
            oscillator.stop(at + duration + 0.02)
          }
          return true
        }

        /**
         * Resolve one state's choice to a playable tone.
         * @param choice Stored choice: a tone name, `same`, or `off`.
         * @returns a tone name, or null for silence.
         */
        const resolve = (choice) => {
          if (choice === 'off') return null
          if (choice === 'same') return TONES[state.tone] === undefined ? null : state.tone
          return TONES[choice] === undefined ? null : choice
        }

        /**
         * Tone for one outcome.
         * @param outcome `attention`, `success`, `failure`, or `quota`.
         * @returns a tone name, or null for silence.
         */
        const toneFor = (outcome) => {
          if (outcome === 'attention') return resolve(state.attentionTone)
          if (outcome === 'success') return resolve(state.tone)
          if (outcome === 'failure' || outcome === 'quota') return resolve(state.failureTone)
          return null
        }

        // An automatic sound never wakes a suspended context: a chime sounding
        // when the user finally clicks would be worse than the missed one.
        const play = (outcome) => {
          if (state.status === 'loading' || !state.enabled) return false
          const tone = toneFor(outcome)
          if (tone === null) return false
          const context = audio
          if (context === null || context.state !== 'running') return false
          return chime(context, tone, state.volume)
        }

        // The row's own controls are gestures, so they may resume playback.
        const previewTone = (tone) => {
          const context = ensureAudio()
          if (context === null) return
          if (context.state === 'suspended') void context.resume().catch(() => {})
          chime(context, tone, state.volume)
        }



        // Browsers keep an AudioContext suspended until the page sees a
        // gesture; typing in the composer unlocks it here, well before the
        // first automatic sound.
        ctx.effect(() => {
          const unlock = () => {
            const context = ensureAudio()
            if (context !== null && context.state === 'suspended') void context.resume().catch(() => {})
          }
          document.addEventListener('pointerdown', unlock, true)
          document.addEventListener('keydown', unlock, true)
          return () => {
            document.removeEventListener('pointerdown', unlock, true)
            document.removeEventListener('keydown', unlock, true)
          }
        }, 'notification-sound: audio unlock')

        ctx.effect(() => () => {
          // Persist a volume drag that was still waiting for its debounce.
          if (volumeTimer !== null) {
            clearTimeout(volumeTimer)
            volumeTimer = null
            if (pending.has('volume')) void form.set('volume', state.volume).catch(() => {})
          }
          if (audio === null) return
          const closing = audio
          audio = null
          void closing.close().catch(() => {})
        }, 'notification-sound: audio context and pending write')

        // One watcher covers all three sounds: a session that gains a pending
        // confirmation, one that stops running, and how its last turn ended.
        // Outcome data comes from the event source of a binding this page
        // retains (the session it shows); a session that only runs in the
        // background reports no turn end here, so its stop uses the completion
        // tone.
        ctx.effect(() => {
          const status = ctx.uiSession.sessionStatus
          const seen = new Map()
          const outcomes = new Map()
          const watchers = new Map()
          const last = { done: 0, attention: 0 }

          const watch = (sessionId) => {
            if (watchers.has(sessionId)) return
            const binding = ctx.sessions.binding(sessionId)
            if (binding === undefined) return
            try {
              const stop = binding.eventSource.subscribe(() => {
                const { change } = binding.eventSource.getSnapshot()
                if (change === undefined || change.kind !== 'append') return
                for (const { event } of change.entries) {
                  if (event.type !== 'turn/end') continue
                  outcomes.set(sessionId, classify(event.data.reason))
                }
              })
              watchers.set(sessionId, stop)
            } catch {
              // A binding that retired between the lookup and the subscription
              // simply reports no outcome.
            }
          }

          // Ordinary forks also carry a parent id, so only the durable origin
          // marks a subagent; a session missing from the catalog stays silent.
          const isSubagent = (sessionId) => {
            const row = ctx.sessions.list.getSnapshot().byId[sessionId]
            return row === undefined || row.origin === 'subagent'
          }

          const check = () => {
            const now = Date.now()
            for (const [sessionId, value] of status.getSnapshot()) {
              watch(sessionId)
              const previous = seen.get(sessionId)
              const waiting = value.pendingInteraction !== undefined
              seen.set(sessionId, { running: value.running, waiting })
              if (isSubagent(sessionId)) continue
              // A dialog that appears is worth a sound; one already answered
              // stays quiet, and a replacement dialog is the same prompt to the
              // person looking at it.
              if (waiting && (previous === undefined || previous.waiting !== true)) {
                if (now - last.attention >= COOLDOWN_MS && play('attention')) last.attention = now
              }
              if (previous === undefined || previous.running !== true || value.running !== false) continue
              if (now - last.done < COOLDOWN_MS) continue
              const outcome = outcomes.get(sessionId) ?? 'success'
              outcomes.delete(sessionId)
              if (play(outcome)) last.done = now
            }
          }

          // Seed the baseline without sounding, so a task already running when
          // this page loaded still chimes when it ends.
          for (const [sessionId, value] of status.getSnapshot()) {
            seen.set(sessionId, { running: value.running, waiting: value.pendingInteraction !== undefined })
            watch(sessionId)
          }
          const stopStatus = status.subscribe(check)
          return () => {
            stopStatus()
            for (const stop of watchers.values()) stop()
            watchers.clear()
          }
        }, 'notification-sound: task sounds')

        ctx.effect(() => ctx.locale.register(NAMESPACE, { zh, en }), 'notification-sound: dictionaries')

        ctx.slots.inject('settings.general.item', () => ctx.slots.register({
          name: 'settings.general.item',
          id: NAMESPACE,
          order: 60,
          locale: NAMESPACE,
          inject: () => ({
            hooks: { taskSounds: source },
            setEnabled: (enabled) => { void commit('enabled', enabled === true) },
            setVolume: (volume) => {
              const next = clampVolume(volume)
              pending.set('volume', next)
              state = { ...state, volume: next }
              publish()
              if (volumeTimer !== null) clearTimeout(volumeTimer)
              volumeTimer = setTimeout(() => {
                volumeTimer = null
                void commit('volume', next)
              }, 250)
            },
            setTone: (tone) => {
              const next = TONES[tone] === undefined && tone !== 'off' ? DEFAULTS.tone : tone
              void commit('tone', next)
              const resolved = resolve(next)
              if (resolved !== null) previewTone(resolved)
            },
            setFailureTone: (tone) => {
              const next = OTHER_TONES.includes(tone) ? tone : DEFAULTS.failureTone
              void commit('failureTone', next)
              const resolved = resolve(next)
              if (resolved !== null) previewTone(resolved)
            },
            setAttentionTone: (tone) => {
              const next = OTHER_TONES.includes(tone) ? tone : DEFAULTS.attentionTone
              void commit('attentionTone', next)
              const resolved = resolve(next)
              if (resolved !== null) previewTone(resolved)
            },
            preview: (kind) => {
              const choice = kind === 'failure'
                ? state.failureTone
                : kind === 'attention' ? state.attentionTone : state.tone
              const tone = resolve(choice)
              if (tone !== null) previewTone(tone)
            },
          }),
        }, SoundRow))
      },
    }
  },
})
