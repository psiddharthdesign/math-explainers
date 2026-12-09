---
name: math-explainer-script
description: Internal script-writing skill for the Math Explainer app. Takes a math concept (and optionally the author's own rough script) and refines it into a full narrated script plus a storyboard JSON in the Math Antics pacing and screenwriting style - playful hook, one-line rule, worked examples built step by step, a "why it works" picture, a trap, a three-line recap. Use whenever the user gives a concept and wants a script or storyboard for an explanatory math animation, says "write the script", "refine this idea", "math-explainer-script", or when the app's "Write script + storyboard" button runs. Output is storyboard JSON for the math-explainer-motion format.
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
| Recap | Exactly three short lines (rule of three), then a warm sign-off. | 8-10% |

Longer videos repeat the Example/Why blocks with new cases; they do not pad. Every beat must teach, show or turn the viewer's feeling.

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
- Emoji and icons are the only pictures. Choose emoji a ten-year-old would read instantly (🍕 🪙 🎒 🚌 🎉 😱 😎 🤔). One emoji per idea, not decoration.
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
- [ ] Recap has exactly three lines; the last beat is a short warm sign-off.
