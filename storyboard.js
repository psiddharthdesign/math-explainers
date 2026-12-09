// A storyboard is the one format shared by the script skill, the app and the renderer.
// scenes -> beats. A beat is one spoken sentence-or-two (`say`) plus the things to `show` while it is spoken.
// See skills/math-explainer-motion/SKILL.md for every item type.

export const normKey = (text) => String(text).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

export const ITEM_TYPES = ["title", "text", "label", "badge", "math", "emoji", "icon", "pie", "bar", "numberline", "mark"];

/** Validates and fills defaults. Throws a readable Error for anything the renderer could not draw. */
export function normalize(input) {
  const sb = typeof input === "string" ? JSON.parse(input) : input;
  if (!sb || !Array.isArray(sb.scenes) || !sb.scenes.length) throw new Error('Storyboard needs a non-empty "scenes" array.');
  const out = { title: String(sb.title || "Untitled"), voice: sb.voice, speed: sb.speed, theme: sb.theme, scenes: [] };
  sb.scenes.forEach((scene, si) => {
    if (!Array.isArray(scene.beats) || !scene.beats.length) throw new Error(`Scene ${si + 1} has no beats.`);
    const beats = scene.beats.map((beat, bi) => {
      const say = String(beat.say ?? "").trim();
      if (!say) throw new Error(`Scene ${si + 1}, beat ${bi + 1} has no "say" text.`);
      const show = (beat.show ?? []).map((item, k) => {
        if (!ITEM_TYPES.includes(item.t)) throw new Error(`Scene ${si + 1}, beat ${bi + 1}: unknown item type "${item.t}". Use one of ${ITEM_TYPES.join(", ")}.`);
        return { ...item, id: item.id ?? `s${si + 1}b${bi + 1}i${k + 1}` };
      });
      return { say, show, new: bi === 0 || Boolean(beat.new), gap: beat.gap };
    });
    out.scenes.push({ name: scene.name ?? `Scene ${si + 1}`, beats });
  });
  return out;
}

export const beatCount = (sb) => sb.scenes.reduce((sum, scene) => sum + scene.beats.length, 0);
export const allBeats = (sb) => sb.scenes.flatMap((scene) => scene.beats);

/** Pulls the first JSON object out of model output (handles code fences and chatter around it). */
export function extractJson(text) {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = fenced ? fenced[1] : text;
  const start = body.indexOf("{");
  const end = body.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("The model did not return a storyboard.");
  return JSON.parse(body.slice(start, end + 1));
}

/** Pages = the first beat of each scene plus every beat with new:true. Returns warnings about the "pictures first" rules. */
export function pictureWarnings(sb) {
  const out = [];
  let flat = 0;
  for (const scene of sb.scenes ?? []) {
    let page = null;
    (scene.beats ?? []).forEach((beat, b) => {
      flat++;
      if (b === 0 || beat.new) {
        if (page) out.push(...judge(page));
        page = { start: flat, emoji: 0, text: 0, beats: 0 };
      }
      page.beats++;
      for (const item of beat.show ?? []) {
        if (item.t === "emoji") page.emoji++;
        if (item.t === "text" || item.t === "label") page.text++;
      }
    });
    if (page) out.push(...judge(page));
  }
  return out;
}
const judge = (page) => [
  ...(page.emoji === 0 ? [`page at beat ${page.start} has no emoji`] : []),
  ...(page.text > 2 ? [`page at beat ${page.start} has ${page.text} text lines`] : []),
];
