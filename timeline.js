// Turns a storyboard plus per-beat audio lengths into absolute times: beats, words, pages, item cues.
import { allBeats, normKey } from "./storyboard.js";

export const TIMING = { beatGap: 0.3, pageGap: 0.65, tail: 1.1, wordsPerSecond: 2.7, intro: 0.35 };

const syllables = (word) => Math.max(1, (word.toLowerCase().replace(/[^a-z]/g, "").match(/[aeiouy]+/g) ?? []).length);

/** Splits one beat's duration over its words by syllables, with room for the pause after commas and full stops. */
export function wordTimes(say, start, duration) {
  const words = say.split(/\s+/).filter(Boolean);
  const weights = words.map((text) => {
    const pause = /[.!?]["')\]]*$/.test(text) ? 1.5 : /[,;:—–-]["')\]]*$/.test(text) ? 0.55 : 0;
    return { text, key: normKey(text), syl: syllables(text) + (text.length > 9 ? 0.5 : 0), pause };
  });
  const total = weights.reduce((sum, w) => sum + w.syl + w.pause, 0) || 1;
  let cursor = 0;
  return weights.map((w) => {
    const from = start + (cursor / total) * duration;
    cursor += w.syl;
    const to = start + (cursor / total) * duration;
    cursor += w.pause;
    return { text: w.text, key: w.key, start: from, end: to, sentenceEnd: w.pause >= 1.5 };
  });
}

const lead = () => TIMING.intro * 0.35;

/**
 * Seconds for an `at` cue. Forms: "start" | "end" | 1.5 (seconds into the beat) | "word" | "word#2" (second time it is
 * spoken) | "word@1" (look in the beat after this one; stays on the same page) | "word#2@1".
 * `beats` is every beat, `from` the index of the beat the item was written in. Returns null when the word is not found.
 */
export function cueTime(at, beats, from) {
  const beat = beats[from];
  if (at == null || at === "start") return beat.start + lead();
  if (at === "end") return Math.max(beat.start, beat.end - 0.5);
  if (typeof at === "number") return beat.start + at;
  const [spec, ahead = "0"] = String(at).split("@");
  const target = beats[from + Number(ahead)];
  if (!target) return null;
  const [word, nth = "1"] = spec.split("#");
  const key = normKey(word);
  if (key === "start") return target.start + lead();
  if (key === "end") return Math.max(target.start, target.end - 0.5);
  let seen = 0;
  for (const w of target.words) {
    if (w.key === key || (key.length > 3 && w.key.startsWith(key))) {
      seen += 1;
      if (seen === Number(nth)) return Math.max(target.start, w.start - 0.06);
    }
  }
  return null;
}

/** durations: seconds of speech per beat (storyboard order), or null to estimate for a silent preview. */
export function buildTimeline(storyboard, durations) {
  const flat = allBeats(storyboard);
  const beats = [];
  const pages = [];
  const missing = [];
  let cursor = TIMING.intro;
  flat.forEach((source, index) => {
    const speech = durations?.[index] ?? Math.max(1.6, source.say.split(/\s+/).length / TIMING.wordsPerSecond);
    const beat = { index, say: source.say, start: cursor, end: cursor + speech, speech };
    beat.words = wordTimes(source.say, beat.start, speech);
    beats.push(beat);
    if (source.new || !pages.length) pages.push({ start: beat.start - lead(), beats: [], items: [] });
    pages[pages.length - 1].beats.push(beat);
    const next = flat[index + 1];
    cursor = beat.end + (source.gap ?? (next ? (next.new ? TIMING.pageGap : TIMING.beatGap) : TIMING.tail));
  });

  // second pass: every beat has a time, so cues may point at later beats of the same page
  flat.forEach((source, index) => {
    const page = pages.find((p) => p.beats.includes(beats[index]));
    source.show.forEach((item) => {
      const cues = Array.isArray(item.at) ? item.at : [item.at];
      const times = cues.map((cue) => {
        const found = cueTime(cue, beats, index);
        if (found == null) missing.push(`beat ${index + 1}: "${cue}" is not spoken there`);
        return found ?? beats[index].start + lead();
      });
      const beat = beats[index];
      page.items.push({
        ...item,
        beat: index,
        t0: times[0] + (item.delay ?? 0),
        stageT: Array.isArray(item.at) ? times : null,
        t1: item.until == null ? Infinity : item.until === "beat" ? beat.end + 0.1 : (cueTime(item.until, beats, index) ?? Infinity),
      });
    });
  });
  pages.forEach((page, i) => {
    page.end = i + 1 < pages.length ? pages[i + 1].start : cursor;
  });
  const words = beats.flatMap((beat) => beat.words.map((w) => ({ ...w, beat: beat.index })));
  return { duration: cursor, beats, pages, words, missing, silent: !durations };
}
