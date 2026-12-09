---
name: math-explainer
description: Make a faceless explanatory math animation (Math Antics style, no presenter) from a concept - script, storyboard, Kokoro voice, subtitles and MP4 exports in 4K/1080p, landscape and portrait - using the Math Explainer app in toolcraft-tools/math-explainer. Use when the user says "math explainer", "make a math animation/video about <concept>", "explain <topic> like Math Antics", asks to build or change scenes for a math concept, or wants to run, extend or debug the app. Routes to the script, motion, voice-captions and export skills.
---

# Math Explainer: the whole pipeline

App: `~/Github M3 Pro/toolcraft-tools/math-explainer/` (plain HTML/JS + a small Python server, no build step; sibling of voice-reactor and phoenix-studio).

```bash
python3 -B "$HOME/Github M3 Pro/toolcraft-tools/math-explainer/server.py" 5191   # then open http://localhost:5191
# or double-click math-explainer/start.command
```

## Make a video (default flow)

1. **Concept in** → follow `math-explainer-script`: refine the idea (one rule, the fear, the picture, the trap, the ladder), write the narration in the Math Antics arc, and emit the storyboard JSON.
2. **Storyboard** → follow `math-explainer-motion` for items, cues and marks. Save it as `math-explainer/projects/<slug>.json` (the app lists that folder) or paste it into the Storyboard box.
3. **Check** → open the app, scrub through every page. Fix cue words that are not spoken, items that crowd a page, marks that circle the wrong token.
4. **Voice** → Voice tab, *Generate voice* (Kokoro, local; first run downloads about 90 MB). See `math-explainer-voice-captions`.
5. **Captions** → Captions tab; settings apply to preview and export.
6. **Export** → Export tab; pick sizes and with/without subtitles. See `math-explainer-export`. Verify with ffprobe.

## Who writes the script

- **Claude Code (you, here)**: write the storyboard yourself using the script and motion skills, save it into `projects/`. Best quality.
- **The app's "Write script + storyboard" button**: sends the concept (and optional author script) to the writer chosen in the Idea tab. The server builds the system prompt from `skills/math-explainer-script/SKILL.md` + `skills/math-explainer-motion/SKILL.md` + the sample project, so **editing those skill files changes what every writer does**. Writers: **Ollama** (any model already installed; JSON mode on), **OpenAI-compatible** local servers (LM Studio, llama.cpp; base URL in the app), or **Claude Code** (`claude -p`, own login). The server never downloads a model. Small models: use a short concept, ask for ~30-60 s, and fix the JSON by hand in the Storyboard box if needed (the status line shows what is wrong).
- **The author's own script**: paste it in "Your script"; the writer keeps the words and adds the visuals.

## Files

| File | Job |
|---|---|
| `storyboard.js` | Validates the JSON, item types |
| `timeline.js` | Beat/word/page times, cue resolution (`at`) |
| `scene.js` | Layout per frame size + drawing of every item, marks, transitions, themes |
| `captions.js` | Subtitle chunks and drawing |
| `tts.js`, `tts-worker.js` | Voice providers (Kokoro), cache, beat timing |
| `fonts.js` | Google fonts, Material icons, Noto emoji |
| `export.js` | MP4 encode and save |
| `server.py` | Static server, `/save`, `/script` (writers), `/projects`, `/health` |
| `projects/*.json` | Storyboards; `multiply-fractions.json` is the reference sample |

## Guard rails

- Every frame is a pure function of time: never add randomness or wall-clock state to drawing code.
- Only emoji, icon-font names and text are pictures. No bitmap assets.
- Keep voice behind `PROVIDERS` so a second engine (Sarvam AI) can be added without touching timing, captions or export.
- Do not download models from the server. Kokoro downloads in the browser only when the user presses Generate voice.
