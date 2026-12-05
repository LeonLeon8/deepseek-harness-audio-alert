# deepseek-harness-audio-alert

English | [中文](README.zh.md)

Task sounds for DeepSeek Harness: a short sound when a session asks for
confirmation, finishes its work, or fails.

## Sounds

| When | Default |
|---|---|
| A confirmation prompt appears (approval, question with options) | Curious |
| A task finishes | Pleased |
| A task fails, including running out of quota | Dejected |

The three default tones are built as an old-synth WALL-E style robot voice:

- **Pleased** (about 0.6 s) — three short rising beeps (523 → 659 → 784 Hz),
  each with a slightly detuned twin for the hoarse tape edge, then a short
  rising servo sigh.
- **Dejected** — a 300 Hz to 120 Hz falling "bee-guh" with two fault stutters,
  a short low hum, and a servo venting at the end.
- **Curious** — a relay click, two narrow-band beeps 150 ms apart with the
  second one rising, and a tiny head-tilt servo.

Each state picks any tone in **Settings → General → Task sounds**; the three
earlier tones (`chime`, `knock`, `dings`) stay in the list. Every tone select
has its own **Preview** button, choosing a tone also plays it, and the row
carries the volume and a master switch.

All tones are synthesized in the browser: no audio files, no network requests.

## Install

The bundle is named `dsh-audio-alert`.

1. Download or clone this repository.
2. In DeepSeek Harness open **Plugins → Add plugin** and choose this directory.
3. Quit and restart the app: the Host schema is read when the plugin activates.
4. Open **Settings → General → Task sounds**.

## Notes

- Only a session open in the current page reports its prompts and how its run
  ended; a session running in the background uses the completion tone.
- Subagent runs stay silent, and two completions within one second merge.
- Browsers allow audio only after one click or keystroke in the page; typing a
  prompt is enough.
- `vendor/` carries schemastery 3.19.0 and cosmokit 1.9.0 (MIT, licenses
  included) from the running installation, because a profile install links this
  directory instead of copying it.

## License

MIT — see [LICENSE](LICENSE).
