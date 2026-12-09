---
name: math-explainer-motion
description: Motion and visual language for the Math Explainer app - the storyboard JSON format (scenes, beats, show items), every drawable item (title, text, label, badge, math with staged reveals, emoji, Material icon, pie, bar, number line, marks), cue words, timing and easing numbers, palette and themes, layout rules for 16:9 and 9:16, and how to add a new primitive. Faceless explanatory math animation in the Math Antics look: graph paper, big blue numerals, green serif labels, yellow circles and highlights, blur transitions. Use when writing or editing a storyboard, designing a new scene or visual, or extending scene.js.
---

# Math Explainer: storyboard format and motion language

The look comes from the Math Antics reference: pale **graph paper** background, big **blue** numerals and operators, **green serif** keyword labels, **yellow/olive circles** around what is being discussed, a **yellow highlight** on the answer, arrows, and a soft **blur-and-fade** between pages. No photos, no illustrations: only text, numbers, emoji and icon names. **Pictures first:** every page carries an emoji, and a page never has more than two short text/label lines.

## Storyboard shape

```
{ "title": "Multiplying Fractions", "voice": "af_heart", "speed": 1, "theme": "graph",
  "scenes": [ { "name": "Hook", "beats": [ { "say": "…spoken text…", "new": false, "gap": 0.3, "show": [ item, … ] } ] } ] }
```

- **Beat** = what is said + what is shown while it is said. The audio length of `say` sets the beat length.
- **Page** = a blank canvas. Every scene's first beat starts a page; `"new": true` on any beat starts another. Items stay on their page until it ends, so a worked example is one page of several beats.
- All items on a page are laid out together up front (vertically stacked, centred). Nothing jumps when later items appear.
- `gap` (optional) overrides the silence after the beat. Defaults: 0.3 s between beats, 0.65 s before a new page.

## Cues: `at`

Every item has `at`, the moment it appears:
| Value | Meaning |
|---|---|
| `"start"` (default) | When the beat starts |
| `"end"` | 0.5 s before the beat ends |
| `1.5` | seconds into the beat |
| `"pizza"` | when the word is spoken (case and punctuation ignored; prefix match for words over 3 letters) |
| `"two#2"` | the second time "two" is spoken |
| `"twelve@2"` | look in the beat **two beats later** on the same page (for growing an equation across beats) |

Also `delay` (seconds added), `until` (`"beat"` or a word: item fades away then; its space stays reserved), `row` (see below), `anim` (`pop`, `rise`, `fade`, `none`).
Items appear **0.06 s before** the word so the motion lands on it.

## Items (`t`)

| `t` | Fields | Notes |
|---|---|---|
| `title` | `text`, `sub`, `color`, `size` | Big blue display text with a soft white edge. Pops in. First beat only, normally. |
| `text` | `text`, `size` (`s`,`m`,`l` or a number), `color`, `hl` | `*word*` inside text is emphasised in `hl` (default red). Rises in. |
| `label` | `text`, `color` | Green serif keyword label ("Multiply across"). Use to name a term the moment it is spoken. |
| `badge` | `text`, `corner` (`tl` default, `tr`) | Short flash word in a corner ("Really?", "Nice!", "Your turn"). Does not take layout space. |
| `math` | `id`, `expr`, `size`, `at` (array for stages) | See below. |
| `emoji` | `e` (one or several), `size`, `stagger` | Pops with overshoot, gentle bob. Several in one string pop in sequence. |
| `icon` | `name`, `color`, `size` | Material Symbols Rounded ligature name as text: `lightbulb`, `check_circle`, `warning`, `star`, `arrow_forward`, `help`, `bolt`, `schedule`, `calculate`. |
| `pie` | `n`, `d`, `color` | Circle in `d` slices, `n` filled, filling clockwise from the top. |
| `bar` | `n`, `d`, `color` | Bar of `d` segments, `n` filled. |
| `numberline` | `from`, `to`, `ticks`, `labels`, `points[{at,label,color,delay}]` | Line draws, ticks label, points drop in. |
| `mark` | `kind`, `on`, `stage`, `tok`, `part`, `color`, `dir` | Annotation over another item. Takes no layout space. |

### Math expressions

`expr` is stages separated by `|`; each stage is space-separated tokens. Stages are revealed left to right at the matching `at` entry, with a wipe, and the whole expression is positioned as if complete (so it never jumps).
- Fraction: `{2/3}`; mixed number `{1 2/3}`. Colour a token: `{2/3}:red`, `x:green`.
- Operators are always symbols, never words (`times` is wrong; write `×`): `×` or `*` (times), `÷` or `/` (divide), `+`, `-` (minus), `=`, `?`. `_` is a blank line to fill. Powers: `x^2`, `x^n`, `x^-1`: an exponent is ONE number or ONE letter, and whatever follows is normal size again, so `3a^2b` is 3a² then b. For a longer exponent use braces: `x^{2b}`, `a^{n+1}`. A lone `x` is a variable, not times.
- Example: `"{1/4} | × {2/3} | = {2/12}"` with `"at": ["Here", "trick", "twelve@2"]`.

### Marks

`{ "t":"mark", "kind":"circle", "on":"<math id>", "stage":0, "tok":0, "part":"num", "at":"Top" }`
- `kind`: `circle` (draws round in 0.55 s), `highlight` (yellow box behind, wipes in 0.45 s, use for answers), `underline`, `cancel` (red diagonal strike), `arrow` (with `dir`: `left right up down`, points at the target).
- `on`: id of a `math` item (default: last math on the page) or any item id.
- `stage` + `tok`: which stage and which token in it (`tok` counts tokens, so in `× {2/3}` the fraction is `tok: 1`). `part`: `num`, `den` or omit for the whole token. Omit stage/tok to mark the whole item.
- Colours: `circle` (olive, default), `red`, `green`, `blue`, `purple`, `yellow`.

### Rows

Items with the same `row` string that are next to each other in the list sit side by side: `pie × pie = pie`, or two emoji. Use `text` items with `size: "l"` for the operators.

## Motion numbers (do not freelance)

| What | Time | Easing |
|---|---|---|
| Pop (title, emoji, icon, pie) | 0.45 s, scale 0.62 → 1, alpha in 0.16 s | out-back |
| Rise (text, label) | 0.5 s, 38 px up, alpha in 0.28 s | out-cubic |
| Math stage write | 0.55 s clip wipe left→right + 10% rise | out-cubic |
| Circle draw | 0.55 s | out-cubic |
| Highlight / underline / arrow | 0.45 s | out-cubic |
| Page in | 0.4 s: blur 12 px → 0, scale 0.965 → 1, fade | in-out |
| Page out | last 0.42 s: blur 14 px, scale 1.03, fade | in-out |
| Idle | emoji and icons bob 2% of size; marks breathe 1%; paper drifts 5 px/s | sine |

Rhythm: something new on screen at least every 3 s, nothing more than 3 changes in one beat, hold the final state of an equation for the rest of the beat.

## Palette (theme `graph`)

Paper `#e9e9f8 → #d9d9f0` with faint tiles and grid. Ink `#1c2060`. Blue numerals `#2431d6`. Green label `#2c7d1f`. Red `#cf2a1f`. Purple `#7b2fd2`. Yellow highlight `#ffe53b`. Circle olive `#b3a516`. Other themes: `chalk` (green board, white ink) and `night`. Colour means something: blue = the problem, red = the thing to watch or the mistake, green = a term being named, olive circle = "look here", yellow = the answer.

## Typography

Display (titles, text): Fredoka 600. Math: Nunito 800. Labels: EB Garamond 600. Icons: Material Symbols Rounded. Emoji: Noto Color Emoji (Android set) or Apple Color Emoji (macOS system set), chosen in the Look tab. Sizes are for a 1080-short-side frame and scale with it: math 190, title 124, text 46/70/104, label 62.

## Layout rules

- **16:9**: content column is 84% of the width (max 1560 px at 1080 tall); vertical area from 7% to 83.5% of the height. The bottom 16.5% is reserved for subtitles **even when subtitles are off**, so versions with and without subtitles are identical.
- **9:16**: column is 88% of the width; vertical area from 7% to 74%. Everything is auto-fitted (shrunk) when it does not fit, never cropped.
- Keep a page to at most 6 items; for equations wider than about 4 stages, split into two math items.
- Do not place text in the safe margins for phone UI (top 7%, bottom 26% in 9:16 are left free by the layout).

## Adding a new primitive

In `scene.js`: add a measurer in `measurers` (returns `{w, h, …}` at scale `k`), a painter in `painters` (drawn centred on the item with local coordinates), a default entrance in `DEFAULT_ENTER`; add the type to `ITEM_TYPES` in `storyboard.js`; document it here; add a sample beat to `projects/multiply-fractions.json` or a new project. Everything must be a pure function of time `t` so preview, scrubbing and export match frame for frame.

## Automatic checks (the app rejects a storyboard and asks the writer to retry)

- Every page has at least one `emoji` item; every beat shows something; at most two `text`/`label` items per page.
- Numeric equations must be true (`2 × 3 = 6`, not `= 7`); expressions with letters are not evaluated.
- A `mark` needs `on` = the id of a `math` item on the same page, a `stage` inside it and a `tok` inside that stage.
- Edit these rules in this repo's `skills/` folder (it is symlinked into `~/.claude/skills`); `server.py` `check()` enforces them.
