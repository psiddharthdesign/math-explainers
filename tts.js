// Voice providers. Kokoro (local, in the browser) is the default. Add a provider by adding an entry to PROVIDERS
// with the same shape: { label, voices, synthesize(pieces, { voice, speed }, onStep) -> { audio: Float32Array[], rate } }.
import { TIMING } from "./timeline.js";

export const KOKORO_VOICES = [
  ["af_heart", "Heart · US female (best quality)"],
  ["af_bella", "Bella · US female"],
  ["af_nicole", "Nicole · US female, soft"],
  ["af_sarah", "Sarah · US female"],
  ["af_nova", "Nova · US female"],
  ["am_michael", "Michael · US male"],
  ["am_adam", "Adam · US male"],
  ["am_puck", "Puck · US male, playful"],
  ["am_fenrir", "Fenrir · US male"],
  ["bf_emma", "Emma · British female"],
  ["bf_isabella", "Isabella · British female"],
  ["bm_george", "George · British male"],
  ["bm_fable", "Fable · British male, storyteller"],
];

let worker = null;
let requests = 0;

function kokoroSynthesize(pieces, { voice, speed }, onStep) {
  worker ??= new Worker(new URL("./tts-worker.js?v=1", import.meta.url), { type: "module" });
  const id = ++requests;
  return new Promise((resolve, reject) => {
    const done = () => {
      worker.removeEventListener("message", onMessage);
      worker.removeEventListener("error", onError);
    };
    const onMessage = ({ data }) => {
      if (data.id !== id) return;
      if (data.step) return onStep?.(data.step, data.progress);
      done();
      data.error ? reject(new Error(data.error)) : resolve(data);
    };
    const onError = (event) => {
      done();
      worker = null;
      reject(new Error(event.message || "The Kokoro worker could not start (are you online for the first download?)"));
    };
    worker.addEventListener("message", onMessage);
    worker.addEventListener("error", onError);
    worker.postMessage({ id, pieces, voice, speed });
  });
}

export const PROVIDERS = {
  kokoro: { label: "Kokoro (local)", voices: KOKORO_VOICES, synthesize: kokoroSynthesize },
};

/** Sentence-sized pieces so long beats stay inside the model's input limit. */
export function splitSay(text, limit = 280) {
  const sentences = text.replace(/\s+/g, " ").trim().match(/[^.!?;]+[.!?;]*/g) ?? [text];
  const pieces = [];
  for (const sentence of sentences) {
    let rest = sentence.trim();
    while (rest.length > limit) {
      const cut = rest.lastIndexOf(" ", limit);
      pieces.push(rest.slice(0, cut > 0 ? cut : limit));
      rest = rest.slice(cut > 0 ? cut + 1 : limit);
    }
    if (rest) pieces.push(rest);
  }
  return pieces;
}

function trim(samples, rate) {
  let a = 0;
  let b = samples.length - 1;
  while (a < b && Math.abs(samples[a]) < 0.01) a++;
  while (b > a && Math.abs(samples[b]) < 0.01) b--;
  const head = Math.round(rate * 0.03);
  const tail = Math.round(rate * 0.08);
  return samples.slice(Math.max(0, a - head), Math.min(samples.length, b + tail));
}

// ---------- cache (so changing a caption or a visual never re-speaks the script) ----------
const open = () =>
  new Promise((resolve, reject) => {
    const request = indexedDB.open("math-explainer-voice", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("clips");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
const idb = async (mode, run) => {
  const db = await open();
  return new Promise((resolve, reject) => {
    const store = db.transaction("clips", mode).objectStore("clips");
    const request = run(store);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
};

/**
 * Speaks every beat. Returns { buffer: AudioBuffer (mono, with the gaps), durations: seconds of speech per beat }.
 * Beat starts must match buildTimeline(), so the same gap rules are applied here.
 */
export async function speakStoryboard(beats, { provider = "kokoro", voice, speed = 1 }, onStep, signal) {
  const impl = PROVIDERS[provider];
  if (!impl) throw new Error(`Unknown voice provider "${provider}"`);
  const clips = [];
  let rate = 24000;
  for (const [i, beat] of beats.entries()) {
    if (signal?.aborted) throw new DOMException("Stopped", "AbortError");
    const key = `${provider}|${voice}|${speed}|${beat.say}`;
    let hit = await idb("readonly", (s) => s.get(key)).catch(() => null);
    if (!hit) {
      onStep?.(`Beat ${i + 1}/${beats.length}`, i / beats.length);
      const result = await impl.synthesize(splitSay(beat.say), { voice, speed }, (message) => onStep?.(`${message} (beat ${i + 1}/${beats.length})`, i / beats.length));
      rate = result.rate;
      const parts = result.audio.map((a) => trim(a, rate));
      const gap = Math.round(rate * 0.12);
      const joined = new Float32Array(parts.reduce((n, p) => n + p.length, 0) + gap * Math.max(0, parts.length - 1));
      let at = 0;
      parts.forEach((p, k) => {
        joined.set(p, at);
        at += p.length + (k < parts.length - 1 ? gap : 0);
      });
      hit = { samples: joined, rate };
      await idb("readwrite", (s) => s.put(hit, key)).catch(() => {});
    }
    rate = hit.rate;
    clips.push(hit.samples);
  }
  const durations = clips.map((c) => c.length / rate);
  // lay clips on a timeline using exactly the same maths as buildTimeline
  let cursor = TIMING.intro;
  const starts = beats.map((beat, i) => {
    const start = cursor;
    const next = beats[i + 1];
    cursor = start + durations[i] + (beat.gap ?? (next ? (next.new ? TIMING.pageGap : TIMING.beatGap) : TIMING.tail));
    return start;
  });
  const total = Math.ceil(cursor * rate);
  const buffer = new AudioBuffer({ length: total, numberOfChannels: 1, sampleRate: rate });
  const data = buffer.getChannelData(0);
  clips.forEach((clip, i) => data.set(clip, Math.round(starts[i] * rate)));
  return { buffer, durations };
}
