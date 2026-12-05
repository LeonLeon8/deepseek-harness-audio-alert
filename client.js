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
     * Scheduled sounds. The three state sounds are rendered for a WALL-E style
     * robot voice: short, buzzy, slightly hoarse old-synth tones; the three
     * previous tones stay selectable so a saved choice never breaks.
     */
    const TONES = {
      done: { render: renderDone },
      fail: { render: renderFail },
      ask: { render: renderAsk },
      bouncy: { render: renderBouncy },
      crisp: { render: renderCrisp },
      insistent: { render: renderInsistent },
      eveDone: { render: renderEveDone },
      eveFail: { render: renderEveFail },
      eveAsk: { render: renderEveAsk },
      chime: { wave: 'sine', notes: [[659.25, 0, 0.24], [987.77, 0.11, 0.34]] },
      knock: { wave: 'triangle', notes: [[392, 0, 0.09], [392, 0.14, 0.09]] },
      dings: { wave: 'sine', notes: [[1046.5, 0, 0.16], [1046.5, 0.12, 0.22]] },
    }

    /** Every tone a select offers, in display order. */
    const TONE_NAMES = [
      'done', 'fail', 'ask', 'bouncy', 'crisp', 'insistent',
      'eveDone', 'eveFail', 'eveAsk', 'chime', 'knock', 'dings',
    ]
    /** `same` reuses the completion tone; `off` plays nothing. */
    const SPECIAL_TONES = ['same', 'off']
    /** Options the failure and confirmation selects offer. */
    const OTHER_TONES = TONE_NAMES.concat(SPECIAL_TONES)
    /** Defaults used until the Host's accepted values arrive. */
    const DEFAULTS = { enabled: true, volume: 0.5, tone: 'done', failureTone: 'fail', attentionTone: 'ask' }

    /** Deterministic noise buffer per audio context, for tape hiss and servo air. */
    const NOISE_BUFFERS = new WeakMap()

    /**
     * Shared noise buffer, generated once per context so every burst can reuse it.
     * @param context Audio context.
     * @returns a 0.4 s buffer of deterministic white noise.
     */
    function noiseBuffer(context) {
      const cached = NOISE_BUFFERS.get(context)
      if (cached !== undefined) return cached
      const frames = Math.max(1, Math.floor(context.sampleRate * 0.4))
      const buffer = context.createBuffer(1, frames, context.sampleRate)
      const channel = buffer.getChannelData(0)
      let seed = 0x2f6e2b1
      for (let index = 0; index < frames; index += 1) {
        seed = (seed * 1103515245 + 12345) & 0x7fffffff
        channel[index] = (seed / 0x7fffffff) * 2 - 1
      }
      NOISE_BUFFERS.set(context, buffer)
      return buffer
    }

    /**
     * Schedule one shaped oscillator note.
     * @param context Audio context.
     * @param spec Note frequency, timing, level, and optional filter, glide, vibrato.
     */
    function note(context, spec) {
      const amplitude = Math.max(0.0002, spec.level)
      const oscillator = context.createOscillator()
      oscillator.type = spec.wave ?? 'sine'
      oscillator.frequency.setValueAtTime(spec.frequency, spec.at)
      if (spec.glide !== undefined) {
        oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, spec.glide), spec.at + spec.duration)
      }
      const amp = context.createGain()
      amp.gain.setValueAtTime(0.0001, spec.at)
      amp.gain.exponentialRampToValueAtTime(amplitude, spec.at + 0.015)
      amp.gain.setValueAtTime(amplitude, spec.at + spec.duration * 0.6)
      amp.gain.exponentialRampToValueAtTime(0.0001, spec.at + spec.duration)
      let output = oscillator
      if (spec.filter !== undefined) {
        const biquad = context.createBiquadFilter()
        biquad.type = spec.filterType ?? 'lowpass'
        biquad.Q.value = spec.q ?? 1
        biquad.frequency.setValueAtTime(spec.filter, spec.at)
        if (spec.filterGlide !== undefined) {
          biquad.frequency.exponentialRampToValueAtTime(Math.max(40, spec.filterGlide), spec.at + spec.duration)
        }
        output.connect(biquad)
        output = biquad
      }
      if (spec.vibrato !== undefined) {
        const lfo = context.createOscillator()
        const depth = context.createGain()
        lfo.frequency.value = spec.vibrato.rate
        depth.gain.value = spec.vibrato.depth
        lfo.connect(depth)
        depth.connect(oscillator.frequency)
        lfo.start(spec.at)
        lfo.stop(spec.at + spec.duration + 0.02)
      }
      output.connect(amp)
      amp.connect(context.destination)
      oscillator.start(spec.at)
      oscillator.stop(spec.at + spec.duration + 0.02)
    }

    /**
     * Schedule one filtered noise burst.
     * @param context Audio context.
     * @param spec Timing, level, and filter shape.
     */
    function noise(context, spec) {
      const source = context.createBufferSource()
      source.buffer = noiseBuffer(context)
      const biquad = context.createBiquadFilter()
      biquad.type = spec.filterType ?? 'bandpass'
      biquad.Q.value = spec.q ?? 1
      biquad.frequency.setValueAtTime(spec.filter, spec.at)
      if (spec.sweepTo !== undefined) {
        biquad.frequency.exponentialRampToValueAtTime(Math.max(40, spec.sweepTo), spec.at + spec.duration)
      }
      const amp = context.createGain()
      amp.gain.setValueAtTime(0.0001, spec.at)
      amp.gain.exponentialRampToValueAtTime(Math.max(0.0002, spec.level), spec.at + Math.min(0.01, spec.duration / 2))
      amp.gain.exponentialRampToValueAtTime(0.0001, spec.at + spec.duration)
      source.connect(biquad)
      biquad.connect(amp)
      amp.connect(context.destination)
      source.start(spec.at)
      source.stop(spec.at + spec.duration + 0.02)
    }

    /**
     * WALL-E style "pleased": three short rising beeps, then a servo sigh that
     * rises and settles. About 0.6 s, no long melody, no glassy highs.
     * @param context Audio context.
     * @param start Scheduled start time.
     * @param volume Playback level, 0 to 1.
     */
    function renderDone(context, start, volume) {
      const steps = [[523.25, 0], [659.25, 0.11], [783.99, 0.22]]
      for (const [frequency, offset] of steps) {
        const at = start + offset
        // A buzzy body plus a detuned twin: the slow beat is the hoarse, taped edge.
        note(context, {
          at, frequency, duration: 0.12, wave: 'square', level: volume * 0.4,
          filter: 2400, q: 0.7, glide: frequency * 1.004,
        })
        note(context, {
          at, frequency: frequency * 1.007, duration: 0.12, wave: 'triangle', level: volume * 0.2,
          filter: 1800, q: 0.7,
        })
        noise(context, { at, duration: 0.05, level: volume * 0.045, filter: 3000, q: 0.6 })
      }
      note(context, {
        at: start + 0.4, frequency: 200, glide: 330, duration: 0.18, wave: 'triangle',
        level: volume * 0.32, filter: 900, filterType: 'bandpass', q: 2.2,
        vibrato: { rate: 26, depth: 24 },
      })
      noise(context, { at: start + 0.4, duration: 0.17, level: volume * 0.06, filter: 1200, sweepTo: 2400, q: 1.2 })
    }

    /**
     * WALL-E style "dejected": a falling 300 Hz to 120 Hz bee-guh, stuttered by
     * fault gaps and a short low hum, ending as a servo vents. No alarm, no rumble.
     * @param context Audio context.
     * @param start Scheduled start time.
     * @param volume Playback level, 0 to 1.
     */
    function renderFail(context, start, volume) {
      const glide = (seconds) => 300 * Math.pow(0.4, Math.max(0, seconds) / 0.5)
      const segments = [[0, 0.15], [0.17, 0.1], [0.29, 0.21]]
      note(context, { at: start, frequency: 62, duration: 0.34, wave: 'sine', level: volume * 0.14 })
      for (const [offset, duration] of segments) {
        note(context, {
          at: start + offset,
          frequency: glide(offset),
          glide: glide(offset + duration),
          duration,
          wave: 'sawtooth',
          level: volume * 0.4,
          filter: 900,
          filterGlide: 460,
          q: 3.2,
          vibrato: { rate: 7, depth: 5 },
        })
        noise(context, { at: start + offset, duration: 0.02, level: volume * 0.09, filter: 1700, q: 1.4 })
      }
      note(context, {
        at: start + 0.54, frequency: 220, glide: 120, duration: 0.14, wave: 'triangle',
        level: volume * 0.16, filter: 700, filterType: 'bandpass', q: 1.6,
        vibrato: { rate: 18, depth: 14 },
      })
      noise(context, { at: start + 0.54, duration: 0.14, level: volume * 0.11, filter: 900, sweepTo: 300, q: 1 })
    }

    /**
     * WALL-E style "curious": a relay click, two narrow-band beeps 150 ms apart
     * with the second one rising, and a tiny head-tilt servo.
     * @param context Audio context.
     * @param start Scheduled start time.
     * @param volume Playback level, 0 to 1.
     */
    function renderAsk(context, start, volume) {
      noise(context, { at: start, duration: 0.012, level: volume * 0.15, filter: 2600, q: 0.8 })
      note(context, {
        at: start + 0.02, frequency: 660, glide: 690, duration: 0.07, wave: 'triangle',
        level: volume * 0.4, filter: 1500, filterType: 'bandpass', q: 2,
      })
      note(context, {
        at: start + 0.17, frequency: 780, glide: 870, duration: 0.1, wave: 'triangle',
        level: volume * 0.38, filter: 1700, filterType: 'bandpass', q: 2,
      })
      note(context, {
        at: start + 0.18, frequency: 1100, glide: 1260, duration: 0.08, wave: 'sine',
        level: volume * 0.09, filter: 2200, filterType: 'bandpass', q: 3,
        vibrato: { rate: 40, depth: 40 },
      })
      noise(context, { at: start, duration: 0.28, level: volume * 0.022, filter: 3200, q: 0.6 })
    }

    /**
     * WALL-E bright set, "perky": four quick rising beeps, brighter and a bit
     * louder than `done`, closed by a short servo hop.
     * @param context Audio context.
     * @param start Scheduled start time.
     * @param volume Playback level, 0 to 1.
     */
    function renderBouncy(context, start, volume) {
      const steps = [[523.25, 0], [659.25, 0.09], [783.99, 0.18], [880, 0.27]]
      for (const [frequency, offset] of steps) {
        const at = start + offset
        note(context, { at, frequency, duration: 0.1, wave: 'square', level: volume * 0.44, filter: 3000, q: 0.6, glide: frequency * 1.005 })
        note(context, { at, frequency: frequency * 1.006, duration: 0.1, wave: 'triangle', level: volume * 0.2, filter: 2400, q: 0.6 })
        noise(context, { at, duration: 0.04, level: volume * 0.04, filter: 3400, q: 0.6 })
      }
      note(context, {
        at: start + 0.38, frequency: 260, glide: 420, duration: 0.14, wave: 'triangle',
        level: volume * 0.34, filter: 1100, filterType: 'bandpass', q: 2,
        vibrato: { rate: 30, depth: 26 },
      })
      noise(context, { at: start + 0.38, duration: 0.13, level: volume * 0.06, filter: 1400, sweepTo: 2800, q: 1.2 })
    }

    /**
     * WALL-E bright set, "crisp": a clear descending three-step bwoop with an
     * open filter, so failure reads without being muffled or hoarse.
     * @param context Audio context.
     * @param start Scheduled start time.
     * @param volume Playback level, 0 to 1.
     */
    function renderCrisp(context, start, volume) {
      const steps = [[440, 330, 0, 0.16], [330, 220, 0.18, 0.18], [220, 165, 0.38, 0.14]]
      for (const [from, to, offset, duration] of steps) {
        note(context, {
          at: start + offset, frequency: from, glide: to, duration, wave: 'triangle',
          level: volume * 0.46, filter: 2600, filterGlide: 1600, q: 1.2,
        })
        noise(context, { at: start + offset, duration: 0.025, level: volume * 0.06, filter: 2200, q: 1.2 })
      }
      note(context, {
        at: start + 0.54, frequency: 260, glide: 170, duration: 0.1, wave: 'sine',
        level: volume * 0.22, filter: 1200, filterType: 'bandpass', q: 1.4,
        vibrato: { rate: 20, depth: 12 },
      })
    }

    /**
     * WALL-E bright set, "insistent": a loud relay click and two strong beeps
     * whose last one rises a long way, so the question carries across a room.
     * @param context Audio context.
     * @param start Scheduled start time.
     * @param volume Playback level, 0 to 1.
     */
    function renderInsistent(context, start, volume) {
      noise(context, { at: start, duration: 0.014, level: volume * 0.2, filter: 2800, q: 0.8 })
      note(context, {
        at: start + 0.02, frequency: 880, glide: 940, duration: 0.1, wave: 'square',
        level: volume * 0.52, filter: 1800, filterType: 'bandpass', q: 1.6,
      })
      note(context, {
        at: start + 0.17, frequency: 1046.5, glide: 1244.5, duration: 0.18, wave: 'square',
        level: volume * 0.5, filter: 2200, filterType: 'bandpass', q: 1.6,
      })
      note(context, {
        at: start + 0.19, frequency: 1244.5, glide: 1397, duration: 0.1, wave: 'sine',
        level: volume * 0.14, filter: 2600, filterType: 'bandpass', q: 3,
        vibrato: { rate: 36, depth: 36 },
      })
      noise(context, { at: start, duration: 0.32, level: volume * 0.05, filter: 3400, q: 0.6 })
    }

    /**
     * EVE style "done": a smooth two-stage rising glide, a soft high ping, and
     * an airy sweep. Clean sines only, no tape noise.
     * @param context Audio context.
     * @param start Scheduled start time.
     * @param volume Playback level, 0 to 1.
     */
    function renderEveDone(context, start, volume) {
      note(context, {
        at: start, frequency: 660, glide: 880, duration: 0.16, wave: 'sine',
        level: volume * 0.5, filter: 4200, q: 0.7,
      })
      note(context, {
        at: start + 0.17, frequency: 880, glide: 1174.66, duration: 0.2, wave: 'sine',
        level: volume * 0.46, filter: 4600, q: 0.7,
      })
      note(context, {
        at: start + 0.36, frequency: 1567.98, duration: 0.24, wave: 'sine',
        level: volume * 0.16, filter: 5200, q: 0.8,
      })
      noise(context, { at: start, duration: 0.34, level: volume * 0.04, filter: 2600, sweepTo: 5200, q: 0.9 })
    }

    /**
     * EVE style "fail": a soft descending glide in two steps with a gentle
     * pulse and a short low body; clear, never an alarm.
     * @param context Audio context.
     * @param start Scheduled start time.
     * @param volume Playback level, 0 to 1.
     */
    function renderEveFail(context, start, volume) {
      note(context, {
        at: start, frequency: 520, glide: 330, duration: 0.22, wave: 'sine',
        level: volume * 0.46, filter: 2400, q: 0.8, vibrato: { rate: 5, depth: 4 },
      })
      note(context, {
        at: start + 0.24, frequency: 330, glide: 208, duration: 0.24, wave: 'triangle',
        level: volume * 0.38, filter: 1800, q: 0.8,
      })
      note(context, { at: start, frequency: 92, duration: 0.18, wave: 'sine', level: volume * 0.12 })
      noise(context, { at: start + 0.46, duration: 0.08, level: volume * 0.05, filter: 1400, sweepTo: 600, q: 0.9 })
    }

    /**
     * EVE style "ask": a bright rising question chirp and a second, higher
     * wave; clean and carrying.
     * @param context Audio context.
     * @param start Scheduled start time.
     * @param volume Playback level, 0 to 1.
     */
    function renderEveAsk(context, start, volume) {
      note(context, {
        at: start, frequency: 880, glide: 1174.66, duration: 0.2, wave: 'sine',
        level: volume * 0.5, filter: 3400, q: 0.8,
      })
      note(context, {
        at: start + 0.22, frequency: 1318.51, glide: 1396.91, duration: 0.12, wave: 'sine',
        level: volume * 0.34, filter: 3800, q: 0.9,
      })
      note(context, {
        at: start + 0.24, frequency: 1760, glide: 1975.53, duration: 0.08, wave: 'sine',
        level: volume * 0.1, filter: 4200, q: 1,
      })
      noise(context, { at: start, duration: 0.3, level: volume * 0.03, filter: 3000, sweepTo: 5000, q: 0.8 })
    }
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
      'tone.done': '得意',
      'tone.fail': '泄气',
      'tone.ask': '疑问',
      'tone.bouncy': '雀跃',
      'tone.crisp': '干脆',
      'tone.insistent': '追问',
      'tone.eveDone': 'EVE 完成',
      'tone.eveFail': 'EVE 失败',
      'tone.eveAsk': 'EVE 询问',
      'tone.chime': '清脆',
      'tone.knock': '叩击',
      'tone.dings': '双叮',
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
      'tone.done': 'Pleased',
      'tone.fail': 'Dejected',
      'tone.ask': 'Curious',
      'tone.bouncy': 'Perky',
      'tone.crisp': 'Crisp',
      'tone.insistent': 'Insistent',
      'tone.eveDone': 'EVE done',
      'tone.eveFail': 'EVE fail',
      'tone.eveAsk': 'EVE ask',
      'tone.chime': 'Chime',
      'tone.knock': 'Knock',
      'tone.dings': 'Double ding',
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
          if (entry.render !== undefined) {
            entry.render(context, start, volume)
            return true
          }
          const peak = Math.max(0.0002, volume * 0.6)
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
