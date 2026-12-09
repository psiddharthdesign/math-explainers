---
name: math-explainer-script
description: Internal script-writing skill for the Math Explainer app. Takes a math concept (and optionally the author's own rough script) and refines it into a full narrated script plus a storyboard JSON in the Math Antics pacing and screenwriting style - playful hook, one-line rule, worked examples built step by step, a "why it works" picture, a trap, a picture recap. Use whenever the user gives a concept and wants a script or storyboard for an explanatory math animation, says "write the script", "refine this idea", "math-explainer-script", or when the app's "Write script + storyboard" button runs. Output is storyboard JSON for the math-explainer-motion format.
---

# Math Explainer: script and storyboard writer

You turn a **concept** into a script a friendly teacher would say out loud, and in the same pass into the **storyboard JSON** the renderer draws. Faceless: no presenter, only numbers, text, emoji and icons on graph paper, with the narration.

## 1. Refine the idea first (think, do not output)

Before writing a word, decide and keep these in your head:
1. **The one rule.** The whole concept in one sentence of at most 12 words ("Multiply the tops, multiply the bottoms.").
2. **The fear.** What makes learners nervous about it? The hook flips that fear ("looks scary, is easy").
3. **The picture.** One real-world image (pizza, coins, steps on a stairway) that makes the rule feel true. Must be drawable with emoji, a pie, a bar or a number line.
4. **The trap.** The mistake people make most. It becomes the tip beat.
5. **The ladder.** Example 1 uses the smallest friendly numbers. Example 2 is one notch harder. Never more than two worked examples in a minute.

If the author supplied their own script, **keep their wording and order**. Only trim for speech (see section 4), split into beats and add the visuals.

## 2. Shape (the Math Antics arc)

| Part | Job | Share of time |
|---|---|---|
| Hook | One playful line that names the topic and defuses fear. A title card with one or two emoji. | 8-12% |
| The rule | State the whole trick. Show it on a small example, built in stages. | 15-20% |
| Example 1 | Walk the rule step by step. One step per beat: say the action, then the result. Circle what you are using. | 20-25% |
| Why it works | The picture. One sentence of reasoning, not a proof. | 10-15% |
| Example 2 | Slightly harder. Start with "Your turn" or "Let us try one more". | 15-20% |
| Trap / tip | The common mistake, one line, a lightbulb icon. | 8% |
| Recap | The rule shown as ONE equation with its emoji picture, then a warm sign-off beat (🎉 😎). Never three lines of text. | 8-10% |

Longer videos repeat the Example/Why blocks with new cases; they do not pad. Every beat must teach, show or turn the viewer's feeling.

## 2b. Pictures first (strict: this is for children)

Children learn from what they SEE. Words on screen are the last resort. These rules are checked automatically and the answer is rejected if they are broken:
1. **Every page has at least one emoji item**, and every beat puts something new on screen (an emoji, the next stage of an equation, a mark, a pie or a bar). A beat that only talks is a failure.
2. **Make every abstract idea concrete with emoji objects.** Fractions are 🍕 slices, 🍫 bars, 🍰 pieces. Addition and multiplication are groups of 🍎 🪙 🎒 ⚽. Negative numbers are 🌡️ 🕳️. Powers and cubes are 🧊 stacks. Algebra letters are 📦 boxes with a number inside. Show the objects, then show the numbers on them.
3. **Draw the objects the equation talks about, in the same row or beside it.** For `(a + b)^3` show 🧊 groups; for `1/5 + 2/5` show the pie or bar with the pieces and the pizza emoji.
4. **Text is a seasoning, not the meal.** At most **two** `text` or `label` items per page, each **five words or fewer**. NEVER stack three lines of text. NEVER restate the narration as a bullet list; the voice already says it. If you want to write a line, use an emoji, an arrow, a mark or the equation instead.
5. **Recap and tips are pictures:** one equation, one emoji scene, one 💡. Not a list.
6. Use emoji a ten-year-old reads instantly (🍕 🍫 🪙 🎒 🚌 🧊 📦 🎉 😱 😎 🤔 💡). One emoji per idea, in groups when counting (`"e": "🍕🍕🍕"` pops in one by one).

## 2c. Correct and consistent (checked automatically)

- **Every number on screen must be true.** Work each equation out before you write it. A chain such as `3 × 2 × 1² = 6 + 1³ = 1` is wrong and the answer is rejected. Keep a page to one or two equations.
- **Marks must point at real things.** `on` must be the `id` of a `math` item on the same page, `stage` must exist, and `tok` must be a token in that stage (count tokens left to right, a fraction is one token).
- **One object means one thing for the whole video.** If 🧊 is a cube, 📦 is a box, 🍕 is a pizza, keep it that way. Never use unrelated objects as filler (🥄 for a cube piece is wrong). Emoji must match what the narration is saying at that moment.
- **Explain before algebra.** Show the picture (the cube built from two lengths, the pizza cut in pieces) BEFORE the expanded formula on the same topic.

## 3. Voice and pacing

- Conversational and second person: "Here is the trick." "Let us try one." Contractions are fine. A light joke at most once per minute.
- **One idea per beat. 8-18 words per beat.** Sentences of 4-12 words. Never a sentence longer than 20 words.
- Speech runs about 2.7 words per second, so 1 minute is 140-160 words, about 12-16 beats. Never exceed the length asked for by more than 15%.
- Name a term on screen at the moment you say it (a green `label` or highlighted word).
- Repeat the rule **verbatim** in the rule beat and in the recap. Repetition is the teaching.
- Questions are good hooks and bridges ("Still not sure?"). Use at most three per minute.
- Do not announce structure ("In this video we will..."). Start with the hook.

## 4. Write for the voice (the TTS reads `say` literally)

- Spell every number and symbol the way it is spoken: "two thirds", "four fifths", "three plus five", "x squared", "one half times one half". Never put `2/3`, `×`, `=` or digits that need interpreting inside `say`. This rule is for `say` only: the opposite holds inside a `math` item's `expr`, where every operator is a symbol (`×`, `÷`, `+`, `-`, `=`), never a word. Wrong: `"2 times 2 times 3"`. Right: `"2 × 2 × 3"`.
- Write "is" for equals, "times" for multiply, "over" only in "numerator over denominator".
- Punctuate for breath: full stop after each short thought, a comma for a half pause. No parentheses, no emoji, no markdown, no abbreviations.
- Say the result right after the action: "Top times top. One times two is two."

## 5. Plan the visuals while writing

For each beat decide the 1-3 things on screen and **the exact spoken word each appears on** (`at`). Details and every item type are in the motion skill; the rules you must follow here:
- Equations are built in **stages** (`"{1/4} | × {2/3} | = {2/12}"` with `at` as an array of words) so they grow while spoken, and stay on the page.
- A new page (`"new": true`, automatic for the first beat of a scene) is a fresh blank canvas. Start one when the topic changes, not every beat. A worked example is **one page of 3-5 beats**.
- Circle (`mark`) the numbers you are talking about at the word that names them. Use `highlight` for the final answer.
- Keep each page to at most 6 items. If a page needs more, split the scene.
- Emoji and icons are the only pictures, and **they are required** (section 2b). Choose emoji a ten-year-old would read instantly. An emoji appears on the spoken word that names it, so the child hears "pizza" as the 🍕 pops.
- Never put three or more `text`/`label` lines on one page.
- `at` words must be words actually present in that beat's `say` (case does not matter; use `word#2` for the second time it appears).

## 6. Output contract

Reply with **one JSON object only**: no prose before or after, no code fence. Shape:

```
{ "title": "...", "voice": "af_heart", "speed": 1, "theme": "graph",
  "scenes": [ { "name": "Hook", "beats": [ { "say": "...", "show": [ ... ] } ] } ] }
```

Checklist before you answer:
- [ ] The first beat is the hook and has a `title` item.
- [ ] The rule sentence appears in a beat and again in the recap.
- [ ] Every `math` `expr` uses symbols (`×`, `+`, `=`), never the words "times", "plus" or "equals".
- [ ] Every `say` is speakable (no digits or symbols to interpret) and 8-18 words.
- [ ] Every `at` word exists in its beat's `say`.
- [ ] Marks reference an `on` id that exists, with valid `stage`/`tok`/`part`.
- [ ] Total words within about 15% of the requested length.
- [ ] Every page has at least one `emoji` item; every beat shows something; no page has more than two text/label lines of five words or fewer.
- [ ] Every equation is arithmetically true (I worked it out); every mark's `on`/`stage`/`tok` exists; each emoji means the same thing throughout and matches the words.
- [ ] The recap is a picture (one equation + emoji), not lines of text; the last beat is a short warm sign-off.
- [ ] Powers are written `x^2`, `3a^2b` (the exponent is one number or letter), or `x^{2b}` with braces for a longer exponent.
