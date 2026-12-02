# deepseek-harness-audio-alert

English | [中文](README.zh.md)

Task sounds for DeepSeek Harness: a short sound when a session asks for
confirmation, finishes its work, or fails.

## Sounds

| When | Default |
|---|---|
| A confirmation prompt appears (approval, question with options) | Double ding |
| A task finishes | Chime |
| A task fails, including running out of quota | Descending |

Each state picks its own tone in **Settings → General → Task sounds**, or
chooses *Same as completion* / *Silent*. Volume, preview, and a master switch
sit in the same row.

Tones: `chime` · `rise` · `soft` · `ping` · `dings` · `beep` · `alert` · `low` ·
`knock`. Every tone is synthesized in the browser, so there are no audio files
and no network requests.

## Install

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
