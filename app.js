import { allBeats, normalize, pictureWarnings } from "./storyboard.js";
import { buildTimeline } from "./timeline.js";
import { THEMES, BG_STYLES, layout, drawScene } from "./scene.js";
import { CAPTION_FONTS, DEFAULT_CAPTIONS, drawCaptions, makeChunks, prepareCaptionFont } from "./captions.js";
import { loadGlyphs, loadGoogleFont, loadSceneFonts } from "./fonts.js";
import { PROVIDERS, speakStoryboard } from "./tts.js";
import { SIZES, encodeVideo, saveExport } from "./export.js";
import { createEditor } from "./editor.js";
import { createTimelineView } from "./timelineview.js";

const $ = (id) => document.getElementById(id);
const SAVED = "math-explainer-state-v1";

const state = {
  look: { theme: "graph", emoji: "android", shape: "h", bgStyle: "graph", custom: false, bg: "#fff4d6", bg2: "#ffe0a8", inkOn: false, ink: "#1c2060", drift: true, vignette: true },
  voice: { provider: "kokoro", voice: "af_heart", speed: 1 },
  captions: { ...DEFAULT_CAPTIONS, on: true },
  writer: { provider: "ollama", model: "", models: {}, baseUrl: "", command: "", minutes: "1", audience: "", concept: "", script: "" },
  export: { sizes: ["hd-h"], subs: "both", fps: 30 },
  storyboard: "",
  usage: [], // token use of each script-writer run, newest last
};
try {
  const saved = JSON.parse(localStorage.getItem(SAVED) ?? "{}");
  for (const key of Object.keys(state)) state[key] = typeof state[key] === "object" && !Array.isArray(state[key]) ? { ...state[key], ...saved[key] } : (saved[key] ?? state[key]);
} catch {}
const persist = () => localStorage.setItem(SAVED, JSON.stringify(state));

let storyboard = null;
let audio = null; // { buffer, durations, says }
let timeline = null;
let chunks = [];
const layouts = new Map();
let t = 0;
let health = null;

/** A bare "Failed to fetch" means the request never reached a server; say which one. */
const explain = (error, what) =>
  error instanceof TypeError && /fetch/i.test(error.message)
    ? `Could not reach ${what}. Is the Math Explainer server running? Start math-explainer/start.command and use http://localhost:5191 (not the file).`
    : error.message;

const setStatus = (message, error = false) => {
  $("status").textContent = message;
  $("status").className = error ? "err" : "";
};

// ---------- core pipeline ----------
function audioMatches() {
  if (!audio || !storyboard) return false;
  const says = allBeats(storyboard).map((b) => b.say);
  return says.length === audio.says.length && says.every((s, i) => s === audio.says[i]);
}

async function rebuild({ keepTime = true } = {}) {
  try {
    storyboard = normalize(state.storyboard);
  } catch (error) {
    $("sbStatus").textContent = error.message;
    $("sbStatus").className = "note err";
    return;
  }
  $("sbStatus").className = "note";
  timeline = buildTimeline(storyboard, audioMatches() ? audio.durations : null);
  const parts = [`${allBeats(storyboard).length} beats`, `${timeline.duration.toFixed(1)}s`];
  parts.push(audioMatches() ? "voice ready" : audio ? "voice out of date: generate again" : "no voice yet (estimated timing)");
  if (timeline.missing.length) parts.push(`cues not found: ${timeline.missing.slice(0, 3).join("; ")}`);
  const picture = pictureWarnings(storyboard);
  if (picture.length) parts.push(`picture check: ${picture.slice(0, 3).join("; ")}${picture.length > 3 ? "…" : ""}`);
  $("sbStatus").textContent = parts.join(" · ");
  chunks = makeChunks(timeline.words, state.captions);
  layouts.clear();
  if (!keepTime || t > timeline.duration) t = 0;
  await loadGlyphs(storyboard, state.look);
  tlView?.update(timeline);
  render();
}

function getLayout(w, h) {
  const key = `${w}x${h}`;
  if (!layouts.has(key)) layouts.set(key, layout(timeline, w, h, state.look));
  return layouts.get(key);
}

const canvas = $("preview");
const ctx = canvas.getContext("2d");

function sizePreview() {
  const portrait = state.look.shape === "v";
  canvas.width = portrait ? 720 : 1280;
  canvas.height = portrait ? 1280 : 720;
  fitPreview();
}

/** Fits the canvas inside the stage at its own aspect ratio, whatever the window size. */
function fitPreview() {
  const stage = $("stage");
  const scale = Math.min(stage.clientWidth / canvas.width, stage.clientHeight / canvas.height);
  if (!(scale > 0)) return;
  canvas.style.width = `${Math.floor(canvas.width * scale)}px`;
  canvas.style.height = `${Math.floor(canvas.height * scale)}px`;
}
new ResizeObserver(fitPreview).observe($("stage"));

function paint(context, w, h, time, withCaptions) {
  drawScene(context, getLayout(w, h), time, state.look);
  if (withCaptions) drawCaptions(context, w, h, time, chunks, state.captions);
}

function render() {
  if (!timeline) return;
  paint(ctx, canvas.width, canvas.height, t, state.captions.on);
  $("scrub").value = String(Math.round((t / timeline.duration) * 1000));
  const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
  $("time").textContent = `${fmt(t)} / ${fmt(timeline.duration)}`;
  tlView?.setTime(t);
}

// ---------- scenes editor ----------
let sbObj = null; // the storyboard as a plain object; the editor mutates it
const parseObj = () => {
  try {
    sbObj = JSON.parse(state.storyboard);
  } catch {
    sbObj = null;
  }
};
let rebuildTimer;
const editor = createEditor($("sceneEditor"), {
  get: () => sbObj,
  timeline: () => timeline,
  change(immediate = false) {
    state.storyboard = JSON.stringify(sbObj, null, 2);
    $("sbText").value = state.storyboard;
    persist();
    clearTimeout(rebuildTimer);
    if (immediate) rebuild();
    else rebuildTimer = setTimeout(() => rebuild(), 300);
  },
  seek(index) {
    if (!timeline?.beats[index]) return;
    stop();
    t = timeline.beats[index].start + 0.05;
    tlView.select(index);
    render();
  },
});

const tlView = createTimelineView($("timeline"), {
  storyboard: () => sbObj,
  time: () => t,
  ops: editor.ops,
  select(index) {
    editor.select(index);
  },
  seek(seconds) {
    stop();
    t = seconds;
    render();
  },
});
/** Call whenever the storyboard text changed from outside the editor. */
function storyboardReplaced() {
  parseObj();
  editor.render();
}

// ---------- player ----------
let playing = false;
let startedAt = 0;
let audioContext = null;
let source = null;
const clock = () => (source ? audioContext.currentTime : performance.now() / 1000);

function stop() {
  playing = false;
  source?.stop();
  source = null;
  $("play").textContent = "Play";
}
function play() {
  if (!timeline) return;
  if (t >= timeline.duration - 0.05) t = 0;
  if (audioMatches()) {
    audioContext ??= new AudioContext();
    source = audioContext.createBufferSource();
    source.buffer = audio.buffer;
    source.connect(audioContext.destination);
    source.start(0, t);
  }
  startedAt = clock() - t;
  playing = true;
  $("play").textContent = "Pause";
  const tick = () => {
    if (!playing) return;
    t = clock() - startedAt;
    if (t >= timeline.duration) {
      t = timeline.duration;
      stop();
    }
    render();
    if (playing) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
$("play").onclick = () => (playing ? stop() : play());

// Space bar plays and pauses, except while typing in a text field or choosing from a dropdown.
const typing = (el) => el && (el.isContentEditable || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || (el.tagName === "INPUT" && !["range", "checkbox", "color", "button"].includes(el.type)));
addEventListener("keydown", (event) => {
  if (event.code !== "Space" || event.repeat || event.ctrlKey || event.metaKey || event.altKey || typing(event.target)) return;
  event.preventDefault();
  playing ? stop() : play();
});
// a focused button would also "click" on key release; the space bar belongs to play/pause
addEventListener("keyup", (event) => {
  if (event.code === "Space" && !typing(event.target)) event.preventDefault();
});
$("scrub").oninput = (event) => {
  const was = playing;
  stop();
  t = (Number(event.target.value) / 1000) * (timeline?.duration ?? 0);
  render();
  if (was) play();
};

// ---------- panel wiring ----------
document.querySelectorAll("#tabs button").forEach((button) => {
  button.onclick = () => {
    document.querySelectorAll("#tabs button").forEach((b) => b.classList.toggle("on", b === button));
    document.querySelectorAll("[data-pane]").forEach((pane) => (pane.hidden = pane.dataset.pane !== button.dataset.tab));
    if (button.dataset.tab === "scenes") editor.render();
  };
});

/** Binds an input to state[group][key]. kind: "text" | "number" | "check" */
function bind(id, group, key, kind, after) {
  const el = $(id);
  const read = () => (kind === "check" ? el.checked : kind === "number" ? Number(el.value) : el.value);
  if (kind === "check") el.checked = Boolean(state[group][key]);
  else el.value = state[group][key] ?? "";
  el.addEventListener("input", () => {
    state[group][key] = read();
    persist();
    after?.();
  });
}

const redraw = () => requestAnimationFrame(render);
const captionsChanged = async () => {
  await prepareCaptionFont(state.captions);
  if (timeline) chunks = makeChunks(timeline.words, state.captions);
  render();
};
const lookChanged = async () => {
  layouts.clear();
  if (storyboard) await loadGlyphs(storyboard, state.look);
  render();
};

function setup() {
  $("theme").innerHTML = Object.entries(THEMES).map(([id, th]) => `<option value="${id}">${th.name}</option>`).join("");
  bind("theme", "look", "theme", "text", lookChanged);
  $("bgStyle").innerHTML = Object.entries(BG_STYLES).map(([id, label]) => `<option value="${id}">${label}</option>`).join("");
  const syncLook = () => {
    $("customColours").style.opacity = state.look.custom ? "1" : ".4";
    $("customColours").style.pointerEvents = state.look.custom ? "" : "none";
    lookChanged();
  };
  bind("bgStyle", "look", "bgStyle", "text", syncLook);
  for (const [id, kind] of [["custom", "check"], ["bg", "text"], ["bg2", "text"], ["inkOn", "check"], ["ink", "text"], ["drift", "check"], ["vignette", "check"]]) bind(id, "look", id, kind, syncLook);
  syncLook();
  bind("emoji", "look", "emoji", "text", lookChanged);
  bind("previewShape", "look", "shape", "text", () => {
    sizePreview();
    layouts.clear();
    render();
  });
  const pick = $("capFontPick");
  pick.innerHTML = [...CAPTION_FONTS.map((f) => `<option value="${f}" style="font-family:'${f}'">${f}</option>`), '<option value="__other">Other Google font…</option>'].join("");
  const syncFontPick = () => {
    const known = CAPTION_FONTS.includes(state.captions.font);
    pick.value = known ? state.captions.font : "__other";
    $("capFontOther").hidden = known;
  };
  pick.onchange = () => {
    if (pick.value === "__other") {
      $("capFontOther").hidden = false;
      $("capFont").focus();
      return;
    }
    state.captions.font = pick.value;
    $("capFont").value = pick.value;
    $("capFontOther").hidden = true;
    persist();
    captionsChanged();
  };
  syncFontPick();
  for (const [id, key, kind] of [
    ["capOn", "on", "check"], ["capMode", "mode", "text"], ["capCount", "count", "number"], ["capFont", "font", "text"],
    ["capWeight", "weight", "number"], ["capSize", "size", "number"], ["capColor", "color", "text"], ["capActive", "active", "text"],
    ["capBg", "background", "text"], ["capBgColor", "bgColor", "text"], ["capBgOpacity", "bgOpacity", "number"], ["capShadow", "shadow", "number"],
    ["capOutline", "outline", "number"], ["capUpper", "upper", "check"], ["capPos", "position", "text"], ["capOffset", "offset", "number"],
  ]) bind(id, "captions", key, kind, id === "capBg" ? () => { $("capBgColorRow").hidden = state.captions.background !== "custom"; captionsChanged(); } : captionsChanged);
  $("capBgColorRow").hidden = state.captions.background !== "custom";

  const voice = PROVIDERS[state.voice.provider];
  $("voiceName").innerHTML = voice.voices.map(([id, label]) => `<option value="${id}">${label}</option>`).join("");
  bind("voiceProvider", "voice", "provider", "text");
  bind("voiceName", "voice", "voice", "text");
  bind("voiceSpeed", "voice", "speed", "number");

  ["concept", "userScript", "minutes", "audience", "writerProvider", "baseUrl", "command"].forEach((id) => {
    const key = { userScript: "script", writerProvider: "provider" }[id] ?? id;
    bind(id, "writer", key, "text", id === "writerProvider" ? switchWriter : undefined);
  });
  bind("writerModel", "writer", "model", "text");
  $("writerModelText").value = state.writer.model;
  $("writerModelText").oninput = (e) => {
    state.writer.model = e.target.value;
    persist();
  };

  $("sizes").innerHTML = SIZES.map((s) => `<label><input type="checkbox" value="${s.id}" ${state.export.sizes.includes(s.id) ? "checked" : ""} /> ${s.label}</label>`).join("");
  $("sizes").onchange = () => {
    state.export.sizes = [...$("sizes").querySelectorAll("input:checked")].map((i) => i.value);
    persist();
  };
  bind("expSubs", "export", "subs", "text");
  bind("expFps", "export", "fps", "number");

  $("sbText").value = state.storyboard;
  let timer;
  $("sbText").addEventListener("input", () => {
    state.storyboard = $("sbText").value;
    persist();
    parseObj();
    clearTimeout(timer);
    timer = setTimeout(() => rebuild(), 400);
  });
}

// ---------- projects ----------
async function loadProjectList() {
  try {
    const names = await (await fetch("/projects")).json();
    $("projectSelect").innerHTML = names.map((n) => `<option>${n}</option>`).join("");
  } catch {}
}
async function loadProject(name) {
  const text = await (await fetch(`/projects/${name}`)).text();
  state.storyboard = JSON.stringify(JSON.parse(text), null, 2);
  $("sbText").value = state.storyboard;
  audio = null;
  persist();
  storyboardReplaced();
  await rebuild({ keepTime: false });
}
$("loadProject").onclick = () => loadProject($("projectSelect").value).catch((e) => setStatus(e.message, true));
$("saveProject").onclick = async () => {
  try {
    const name = (storyboard?.title ?? "project").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    const response = await fetch(`/project?name=${name}`, { method: "POST", headers: { "X-Local": "1" }, body: state.storyboard });
    if (!response.ok) throw new Error((await response.json()).error);
    setStatus(`Saved projects/${name}.json`);
    loadProjectList();
  } catch (error) {
    setStatus(error.message, true);
  }
};

// ---------- script writer ----------
let shownWriter = state.writer.provider;
/** Each writer remembers its own model, so an Ollama name never reaches Codex or Claude. */
function switchWriter() {
  const w = state.writer;
  w.models[shownWriter] = w.model;
  shownWriter = w.provider;
  w.model = w.models[w.provider] ?? (w.provider === "claude" ? "sonnet" : "");
  if (w.provider === "claude" && /[:\/]/.test(w.model)) w.model = "sonnet";
  $("writerModelText").value = w.model;
  if (w.provider === "ollama" && health?.ollamaModels?.length && !health.ollamaModels.includes(w.model)) w.model = health.ollamaModels[0];
  $("writerModel").value = w.model;
  persist();
  writerChanged();
}

function writerChanged() {
  const p = state.writer.provider;
  $("modelRow").hidden = p !== "ollama";
  $("modelText").hidden = p === "ollama";
  const hosted = p === "ollama" || p === "openai";
  $("baseRow").hidden = !hosted;
  $("findRow").hidden = !hosted;
  $("cmdRow").hidden = p !== "command";
  $("modelText").hidden = p === "ollama" || p === "command";
  $("writerModelText").placeholder = p === "codex" ? "empty = first model your login allows" : p === "claude" ? "sonnet, opus or haiku" : "model name (optional)";
  if (p === "codex" && health?.codexModels) $("writerModelList").innerHTML = health.codexModels.map((m) => `<option value="${m}">`).join("");
  $("baseUrl").placeholder = p === "ollama" ? "empty = this Mac, or http://192.168.1.20:11434" : "http://localhost:1234/v1";
  $("writeNote").textContent =
    p === "ollama" ? "Any model in Ollama, on this Mac or another computer. Nothing is downloaded by this app." :
    p === "openai" ? "Any OpenAI-compatible server (LM Studio, llama.cpp, vLLM, Ollama's /v1). Leave the model blank to use whatever it has loaded." :
    p === "codex" ? "Uses the Codex login on this Mac. If a model is refused, pick one from the list: Codex only allows the models your account has." :
    p === "command" ? "Runs any tool on this Mac. The prompt goes to its standard input; whatever it prints must contain the storyboard JSON." :
    "Uses the Claude Code login on this Mac (model alias such as sonnet, opus, haiku).";
}

/** Asks the chosen server which models it has and fills the model list. */
async function findModels() {
  const w = state.writer;
  $("findNote").className = "note";
  $("findNote").textContent = "Looking…";
  try {
    const response = await fetch("/models", { method: "POST", headers: { "X-Local": "1", "Content-Type": "application/json" }, body: JSON.stringify({ provider: w.provider, baseUrl: w.baseUrl }) });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error);
    if (w.provider === "ollama") {
      $("writerModel").innerHTML = data.models.map((m) => `<option>${m}</option>`).join("") || "<option value=''>No models found</option>";
      if (!data.models.includes(w.model)) w.model = data.models[0] ?? "";
      $("writerModel").value = w.model;
    } else {
      $("writerModelList").innerHTML = data.models.map((m) => `<option value="${m}">`).join("");
      if (!w.model && data.models[0]) {
        w.model = data.models[0];
        $("writerModelText").value = w.model;
      }
    }
    persist();
    $("findNote").textContent = `${data.models.length} model${data.models.length === 1 ? "" : "s"} found`;
  } catch (error) {
    $("findNote").className = "note err";
    $("findNote").textContent = explain(error, "the Math Explainer server");
  }
}
$("findModels").onclick = findModels;

$("stopPlay").onclick = () => {
  stop();
  t = 0;
  render();
};

// ---------- token use ----------
const WRITER_NAMES = { ollama: "Ollama", openai: "OpenAI-compatible", claude: "Claude", codex: "Codex", command: "Custom command" };
const fmt = (n) => Number(n).toLocaleString();
function usageText(u) {
  if (!u.reported) return `${u.ok ? "" : "failed · "}tokens not reported by this tool`;
  return `${fmt(u.input)} in + ${fmt(u.output)} out = ${fmt(u.total)} tokens${u.cost != null ? ` · ≈ $${u.cost.toFixed(2)}` : ""}`;
}
function renderUsage() {
  const log = state.usage;
  $("tokens").hidden = !log.length;
  if (!log.length) return;
  const last = log[log.length - 1];
  const who = (u) => `${WRITER_NAMES[u.writer] ?? u.writer}${u.model ? ` ${u.model}` : ""}`;
  $("tokenLast").textContent = `Last run: ${usageText(last)} · ${who(last)} · ${last.calls} call${last.calls > 1 ? "s" : ""}${last.ok ? "" : " (failed)"}`;
  const all = log.reduce((n, u) => n + (u.total || 0), 0);
  $("tokenTotal").textContent = `${log.length} run${log.length > 1 ? "s" : ""} · ${fmt(all)} tokens in total`;
  $("tokenList").innerHTML = [...log].reverse().map((u) => `<div class="tokrow"><span>${new Date(u.time).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}</span><span>${who(u)}</span><span>${usageText(u)}</span></div>`).join("");
}
function recordUsage(usage, ok) {
  if (!usage) return;
  state.usage.push({ time: Date.now(), ok, writer: usage.writer, model: usage.model, input: usage.input, output: usage.output, total: usage.total, cost: usage.cost, calls: usage.calls, reported: usage.reported });
  state.usage = state.usage.slice(-60);
  persist();
  renderUsage();
}
$("tokenClear").onclick = () => {
  state.usage = [];
  persist();
  renderUsage();
};
renderUsage();

let writerAbort = null;
$("stopWriter").onclick = () => writerAbort?.abort();
$("writeScript").onclick = async () => {
  const w = state.writer;
  if (!w.concept.trim() && !w.script.trim()) return setStatus("Write a concept first.", true);
  $("writeScript").disabled = true;
  $("stopWriter").hidden = false;
  writerAbort = new AbortController();
  setStatus("Writing the script and storyboard… local models can take a minute or two.");
  try {
    const response = await fetch("/script", {
      method: "POST",
      signal: writerAbort.signal,
      headers: { "X-Local": "1", "Content-Type": "application/json" },
      body: JSON.stringify({ provider: w.provider, model: w.model, baseUrl: w.baseUrl, command: w.command, concept: w.concept || "Explain the script below", script: w.script, minutes: w.minutes, audience: w.audience }),
    });
    const data = await response.json();
    recordUsage(data.usage, response.ok);
    if (!response.ok) throw new Error(data.error);
    state.storyboard = JSON.stringify(data.storyboard, null, 2);
    $("sbText").value = state.storyboard;
    audio = null;
    persist();
    storyboardReplaced();
    await rebuild({ keepTime: false });
    setStatus(`Storyboard ready (${data.attempts} attempt${data.attempts > 1 ? "s" : ""}${data.usage?.reported ? `, ${fmt(data.usage.total)} tokens` : ""}). Press Play, then generate the voice.`);
  } catch (error) {
    if (error.name === "AbortError") setStatus("Stopped. Your storyboard was not changed.");
    else setStatus(explain(error, "the script writer (the local server's /script)"), true);
  } finally {
    $("stopWriter").hidden = true;
    $("writeScript").disabled = false;
  }
};

// ---------- voice ----------
let voiceAbort = null;
$("stopVoice").onclick = () => voiceAbort?.abort();
$("makeVoice").onclick = async () => {
  if (!storyboard) return setStatus("Load or write a storyboard first.", true);
  stop();
  $("makeVoice").disabled = true;
  $("stopVoice").hidden = false;
  voiceAbort = new AbortController();
  try {
    const result = await speakStoryboard(allBeats(storyboard), state.voice, (message, progress) => {
      $("voiceNote").textContent = message;
      if (progress != null) $("voiceBar").style.width = `${Math.round(progress * 100)}%`;
    }, voiceAbort.signal);
    audio = { ...result, says: allBeats(storyboard).map((b) => b.say) };
    $("voiceBar").style.width = "100%";
    $("voiceNote").textContent = `Voice ready: ${result.buffer.duration.toFixed(1)}s.`;
    await rebuild();
    setStatus("Voice generated. Timing now follows the speech.");
  } catch (error) {
    if (error.name === "AbortError") {
      $("voiceNote").textContent = "Stopped. Lines already spoken are kept, so the next run continues from there.";
      setStatus("Voice generation stopped.");
    } else {
      $("voiceNote").textContent = error.message;
      $("voiceNote").className = "note err";
      setStatus(error.message, true);
    }
  } finally {
    $("stopVoice").hidden = true;
    $("makeVoice").disabled = false;
  }
};

// ---------- export ----------
let abort = null;
$("exportStop").onclick = () => abort?.abort();
$("exportGo").onclick = async () => {
  if (!timeline) return setStatus("Load a storyboard first.", true);
  const sizes = SIZES.filter((s) => state.export.sizes.includes(s.id));
  if (!sizes.length) return setStatus("Tick at least one size.", true);
  const variants = state.export.subs === "both" ? [false, true] : [state.export.subs === "with"];
  const jobs = sizes.flatMap((size) => variants.map((subs) => ({ size, subs })));
  stop();
  abort = new AbortController();
  $("exportGo").disabled = true;
  $("exportStop").hidden = false;
  $("exportNote").className = "note";
  if (!audioMatches()) $("exportNote").textContent = "No matching voice yet: exporting silent video.";
  await Promise.all([loadSceneFonts(), loadGoogleFont(state.captions.font, [state.captions.weight]), loadGlyphs(storyboard, state.look)]);
  const slug = (storyboard.title || "explainer").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const fps = state.export.fps;
  try {
    for (const [index, { size, subs }] of jobs.entries()) {
      const target = document.createElement("canvas");
      target.width = size.width;
      target.height = size.height;
      const c = target.getContext("2d");
      const laid = layout(timeline, size.width, size.height, state.look);
      const label = `${size.width}x${size.height} ${subs ? "with" : "without"} subtitles`;
      const result = await encodeVideo({
        canvas: target, fps, frameCount: Math.ceil(timeline.duration * fps), signal: abort.signal,
        audio: audioMatches() ? audio.buffer : null,
        drawFrame: (i) => {
          drawScene(c, laid, i / fps, state.look);
          if (subs) drawCaptions(c, size.width, size.height, i / fps, chunks, state.captions);
        },
        onProgress: (p) => {
          $("exportBar").style.width = `${Math.round(p * 100)}%`;
          setStatus(`Exporting ${index + 1}/${jobs.length}: ${label} · ${Math.round(p * 100)}%`);
        },
      });
      if (!result) {
        setStatus("Export stopped.");
        break;
      }
      const path = await saveExport(result.blob, `${slug}_${size.width}x${size.height}_${subs ? "subs" : "nosubs"}`);
      const li = document.createElement("li");
      li.textContent = `${path ?? "downloaded"} · ${(result.blob.size / 1e6).toFixed(1)} MB · ${result.codec}${result.hasAudio ? " + audio" : " (no audio)"}`;
      $("exportList").prepend(li);
      setStatus(`Saved ${label}.`);
    }
  } catch (error) {
    setStatus(explain(error, "the server to save the file, or a font host (fonts.googleapis.com)"), true);
  } finally {
    $("exportGo").disabled = false;
    $("exportStop").hidden = true;
    $("exportBar").style.width = "0";
    render();
  }
};

// ---------- start ----------
(async function start() {
  setup();
  sizePreview();
  writerChanged();
  try {
    health = await (await fetch("/health")).json();
    $("health").textContent = `ffmpeg ${health.ffmpeg ? "✓" : "–"} · ollama ${health.ollama ? "✓" : "–"} · claude ${health.claude ? "✓" : "–"} · codex ${health.codex ? "✓" : "–"}`;
    writerChanged();
    $("writerModel").innerHTML = health.ollamaModels.map((m) => `<option>${m}</option>`).join("") || "<option value=''>No Ollama models found</option>";
    const w = state.writer;
    if (w.provider === "codex" && !health.codexModels.includes(w.model)) w.model = "";
    if (w.provider !== "ollama" && health.ollamaModels.includes(w.model)) w.model = "";
    $("writerModelText").value = w.model;
    if (state.writer.provider === "ollama" && state.writer.baseUrl) await findModels();
    else {
      if (!state.writer.model || !health.ollamaModels.includes(state.writer.model)) state.writer.model = health.ollamaModels[0] ?? "";
      $("writerModel").value = state.writer.model;
    }
    if (!health.ollama && state.writer.provider === "ollama" && !state.writer.baseUrl) $("writeNote").textContent = "Ollama is not running on this Mac. Start it, enter another computer's address, or choose another writer.";
  } catch {
    $("health").textContent = "server offline: exports download instead";
  }
  await loadProjectList();
  await loadSceneFonts();
  await prepareCaptionFont(state.captions);
  parseObj();
  if (!state.storyboard && $("projectSelect").options.length) await loadProject($("projectSelect").value);
  else await rebuild({ keepTime: false });
  if (new URLSearchParams(location.search).has("autoplay")) play();
})();
