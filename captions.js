// Subtitles drawn from the timeline's word times: one word at a time, N words, or whole lines.
import { loadGoogleFont } from "./fonts.js";

export const DEFAULT_CAPTIONS = {
  mode: "words", // word | words | line
  count: 3,
  font: "Poppins",
  weight: 800,
  size: 58, // px on a 1080-short-side frame
  color: "#ffffff",
  active: "#ffe53b",
  background: "none", // none | black | custom
  bgColor: "#000000",
  bgOpacity: 0.72,
  shadow: 0.6,
  outline: 0,
  upper: false,
  position: "bottom", // bottom | middle | top
  offset: 0, // % of frame height, + is down
};

export const CAPTION_FONTS = ["Poppins", "Inter", "Montserrat", "Nunito", "Fredoka", "Bebas Neue", "Lilita One", "Oswald", "Roboto Slab", "EB Garamond", "Caveat", "Space Grotesk"];

/** Groups timeline words into on-screen chunks. */
export function makeChunks(words, options) {
  const chunks = [];
  let group = [];
  const flush = () => {
    if (group.length) chunks.push({ words: group, start: group[0].start, end: group[group.length - 1].end });
    group = [];
  };
  for (const [i, word] of words.entries()) {
    if (options.mode === "word") {
      chunks.push({ words: [word], start: word.start, end: word.end });
      continue;
    }
    const limit = options.mode === "line" ? 8 : Math.max(1, options.count);
    if (group.length && words[i - 1].beat !== word.beat) flush();
    group.push(word);
    if (group.length >= limit || (options.mode === "line" && word.sentenceEnd) || (options.mode === "words" && word.sentenceEnd)) flush();
  }
  flush();
  chunks.forEach((chunk, i) => {
    const next = chunks[i + 1];
    chunk.show = chunk.start - 0.04;
    chunk.hide = Math.min(next ? next.start - 0.01 : Infinity, chunk.end + 0.45);
  });
  return chunks;
}

export async function prepareCaptionFont(options) {
  await loadGoogleFont(options.font, [options.weight]);
}

/** Draws the current chunk. `chunks` from makeChunks(). */
export function drawCaptions(ctx, w, h, t, chunks, options) {
  const chunk = chunks.find((c) => t >= c.show && t < c.hide);
  if (!chunk) return;
  const S = (h > w ? w : h) / 1080;
  const px = options.size * S;
  ctx.save();
  ctx.font = `${options.weight} ${px}px "${options.font}", system-ui, sans-serif`;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  const space = ctx.measureText(" ").width;
  const words = chunk.words.map((word) => {
    const text = options.upper ? word.text.toUpperCase() : word.text;
    return { word, text, w: ctx.measureText(text).width };
  });
  const maxW = w * (h > w ? 0.88 : 0.8);
  const lines = [];
  let line = { words: [], width: 0 };
  for (const entry of words) {
    const next = line.words.length ? line.width + space + entry.w : entry.w;
    if (line.words.length && next > maxW) {
      lines.push(line);
      line = { words: [entry], width: entry.w };
    } else {
      line.words.push(entry);
      line.width = next;
    }
  }
  lines.push(line);
  const lineH = px * 1.28;
  const total = lines.length * lineH;
  const reserve = h > w ? 0.74 : 0.835;
  const base = { bottom: reserve + (1 - reserve) / 2, middle: 0.5, top: 0.12 }[options.position] ?? 0.9;
  const centerY = h * (base + options.offset / 100);
  const pop = 0.94 + 0.06 * Math.min(1, (t - chunk.show) / 0.1);
  ctx.translate(w / 2, centerY);
  ctx.scale(pop, pop);
  lines.forEach((ln, li) => {
    const y = -total / 2 + lineH * (li + 0.5);
    let x = -ln.width / 2;
    if (options.background === "black" || options.background === "custom") {
      const padX = px * 0.38;
      const hex = options.background === "custom" ? options.bgColor || "#000000" : "#000000";
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) || 0);
      ctx.fillStyle = `rgba(${r},${g},${b},${options.bgOpacity})`;
      ctx.beginPath();
      ctx.roundRect(x - padX, y - lineH * 0.5, ln.width + padX * 2, lineH, px * 0.28);
      ctx.fill();
    }
    ctx.lineJoin = "round";
    for (const entry of ln.words) {
      const live = options.mode !== "word" && t >= entry.word.start - 0.02 && t < entry.word.end + 0.02;
      ctx.shadowColor = options.shadow > 0 ? `rgba(0,0,0,${Math.min(0.9, 0.35 + options.shadow * 0.5)})` : "transparent";
      ctx.shadowBlur = options.shadow * 22 * S;
      ctx.shadowOffsetY = options.shadow * 5 * S;
      if (options.outline > 0) {
        ctx.lineWidth = options.outline * S * 2;
        ctx.strokeStyle = "#000";
        ctx.strokeText(entry.text, x, y);
        ctx.shadowColor = "transparent";
      }
      ctx.fillStyle = options.mode === "word" || live ? options.active : options.color;
      if (options.mode === "word") ctx.fillStyle = options.color;
      ctx.fillText(entry.text, x, y);
      x += entry.w + space;
    }
  });
  ctx.restore();
}
