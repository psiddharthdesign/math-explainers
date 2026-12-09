# Math Explainer

Faceless explanatory math animations in the Math Antics look: graph paper, big blue numbers, circles and highlights,
emoji and text icons instead of images, Kokoro narration with subtitles, MP4 export at 3840×2160, 1920×1080,
1080×1920 and 2160×3840. Plain HTML + JS + canvas, no build step. Chrome or Edge (WebCodecs).

## Run
```bash
python3 -B server.py 5191      # or double-click start.command
./install-skills.sh            # optional: links the skills into ~/.claude/skills
```
Open http://localhost:5191. Needs Python 3.9+ and Chrome or Edge. `ffmpeg` is optional.

## Use
1. **Idea**: type a concept (and optionally your own script), choose a script writer, press *Write script + storyboard*.
   Or load `projects/multiply-fractions.json`, or paste a storyboard.
2. **Scenes** and the **timeline** under the preview: click any beat or item to edit it, move beats earlier or later,
   add, duplicate or delete beats and scenes, and set which spoken word each item appears on.
3. **Voice**: *Generate voice* (Kokoro, local). First use downloads about 90 MB, cached by the browser.
4. **Captions / Look**: subtitle style, font, colours, background, shadow; graph/chalk/night theme; Android or Apple emoji.
5. **Export**: tick sizes, pick with / without / both subtitles, press *Export MP4s*.
   Files go to the folder named in `export-folder.txt` (create it with one line: a folder path; it falls back to
   `~/Downloads/Math Explainer`). That file is not committed because it is personal.

## Script writers (Idea tab)
- **Ollama**: any model installed on this Mac or on another computer (type its address, press *Find models*).
- **OpenAI-compatible**: LM Studio, llama.cpp server, vLLM; set the server address.
- **Claude Code**: uses the `claude` CLI on this Mac.
- **Codex**: uses the `codex` CLI (including the one bundled with the ChatGPT app) and the models your login allows.
- **Custom command**: any tool that reads a prompt on stdin and prints the storyboard JSON.
They all receive the same instructions, read from `skills/math-explainer-script` and `skills/math-explainer-motion`.

## Skills
`skills/` holds the skills (`install-skills.sh` links them into `~/.claude/skills`): `math-explainer` (pipeline),
`math-explainer-script` (concept → script + storyboard), `math-explainer-motion` (format and visual language),
`math-explainer-voice-captions`, `math-explainer-export`.

## Voice engines
`tts.js` has a `PROVIDERS` map. Kokoro is the only one for now; Sarvam AI can be added as a second entry later
(see `skills/math-explainer-voice-captions`).

## Notes
- `vendor/mediabunny.mjs` is a vendored copy of [Mediabunny](https://mediabunny.dev) (MPL-2.0) used for MP4 muxing.
- Kokoro (kokoro-js) and the Google Fonts load from their CDNs in the browser the first time they are used.
