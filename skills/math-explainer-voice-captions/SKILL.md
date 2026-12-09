---
name: math-explainer-voice-captions
description: Voice and subtitle rules for the Math Explainer app - Kokoro text-to-speech (local, in the browser) as the first-choice voice, voice picking, speed, how spoken audio sets beat length and word times, caching, how to add another voice engine later (Sarvam AI), and the subtitle styles (one word, N words, whole line; black box or none; shadow; outline; Google font; position). Use when choosing or tuning the narration voice, fixing audio/visual sync, changing subtitle looks, or adding a voice provider.
---

# Math Explainer: voice and subtitles

## Voice: Kokoro first

Kokoro-82M runs **locally in the browser** (kokoro-js 1.2.1, ONNX, WASM). The model (about 90 MB) downloads once, the first time **Generate voice** is pressed, then works offline. Nothing is sent to a server.

- Default voice `af_heart` (highest quality). Friendly teacher alternatives: `am_michael` (US male), `af_bella`, `bf_emma` (British), `bm_fable` (storyteller). Pick one voice per video; do not mix.
- Speed `1.0` is right for explainers. Use `0.9` for younger learners, never above `1.15`.
- The voice reads `say` literally. Spell numbers and symbols as spoken ("two thirds"); the script skill enforces this.
- Each beat is spoken as its own clip (sentence-split under 280 characters), trimmed of silence (30 ms head, 80 ms tail) and placed on the timeline with the standard gaps. **Beat length = real speech length**, so visuals always follow the voice.
- **Cache**: clips are stored in IndexedDB keyed by provider, voice, speed and text. Editing one line re-speaks only that line. Changing voice or speed re-speaks all.
- If the storyboard text changes after the voice was made, the app marks the voice "out of date" and falls back to estimated timing until the voice is generated again.

### Word timing

Kokoro gives no word timestamps, so words are timed by syllable weight inside the beat: syllables (+0.5 for words over 9 letters), plus a 0.55 weight pause after commas/colons/dashes and 1.5 after sentence ends. Cue words (`at`) and spoken-word highlighting use these times. Accuracy is within about 100-150 ms, good enough for pops and circles; if a cue feels early, move `at` to the next word.

### Adding another voice engine (e.g. Sarvam AI, later)

All engines live in the `PROVIDERS` map in `tts.js`:
`{ label, voices: [[id, label]…], synthesize(pieces, { voice, speed }, onStep) -> Promise<{ audio: Float32Array[], rate }> }`.
For a hosted engine, add a server route in `server.py` that holds the API key in an environment variable (never in the page), return mono float PCM per piece, and add an option to the Voice engine select. Nothing else changes: caching, timing, captions and export already work off `PROVIDERS`.

## Subtitles

Drawn from the word timeline onto each frame, so they are identical in preview and export. Export can produce **with** and **without** versions from one run.

| Setting | Values | Default |
|---|---|---|
| Style | `word` (one word at a time), `words` (groups), `line` (whole sentence, up to 8 words) | `words` |
| Words per group | 1-8 | 3 |
| Font | any Google Font name (loaded on demand): Poppins, Inter, Montserrat, Nunito, Fredoka, Bebas Neue, Lilita One, Oswald, Roboto Slab, EB Garamond, Caveat, Space Grotesk | Poppins |
| Weight / size | 400-900 / px on a 1080 short side | 800 / 58 |
| Colours | text and spoken-word colour | white / yellow `#ffe53b` |
| Background | `none` or `black` box (per-line rounded boxes, opacity 0.2-1) | none |
| Text shadow | 0-1 | 0.6 |
| Outline | 0-10 px | 0 |
| Case | normal or UPPERCASE | normal |
| Position | bottom, middle, top, plus a nudge in % of height | bottom |

Rules of thumb: on graph paper use **white text with shadow 0.6 and yellow active word**; if text sits over busy content use the **black box**. In `word` mode every word is shown in the text colour (one word is the whole caption); in grouped modes the word being spoken is tinted. Never put captions in the top 7% of 9:16 frames (platform UI). Captions show 40 ms before a word and hold up to 0.45 s after the last one.
