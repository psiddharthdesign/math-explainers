// The Scenes tab: edit scenes, beats and items without touching JSON. Every change writes back to the storyboard object.
const COLORS = ["", "blue", "green", "red", "purple", "ink", "yellow", "circle"];
const FIELDS = {
  title: [["text", "Title", "text"], ["sub", "Subtitle", "text"]],
  text: [["text", "Text (*word* is emphasised)", "text"], ["size", "Size", "select", ["", "s", "m", "l"]], ["color", "Colour", "select", COLORS]],
  label: [["text", "Label", "text"], ["color", "Colour", "select", COLORS]],
  badge: [["text", "Text", "text"], ["corner", "Corner", "select", ["", "tl", "tr"]]],
  math: [["id", "Id (marks point at it)", "text"], ["expr", "Expression: stages split by |   e.g. {1/4} | × {2/3} | = {2/12}", "text"]],
  emoji: [["e", "Emoji", "text"]],
  icon: [["name", "Icon name (Material Symbols)", "text"], ["color", "Colour", "select", COLORS]],
  pie: [["n", "Filled", "number"], ["d", "Slices", "number"]],
  bar: [["n", "Filled", "number"], ["d", "Segments", "number"]],
  numberline: [["from", "From", "number"], ["to", "To", "number"], ["ticks", "Ticks", "number"]],
  mark: [
    ["kind", "Kind", "select", ["circle", "highlight", "underline", "cancel", "arrow"]],
    ["on", "On (math id)", "text"], ["stage", "Stage", "number"], ["tok", "Token", "number"],
    ["part", "Part", "select", ["", "num", "den"]], ["color", "Colour", "select", COLORS],
  ],
};
const COMMON = [["at", "Appears on word (or start / end / seconds; stages: a, b, c)", "text"], ["row", "Row (same name = side by side)", "text"], ["until", "Hide at (beat or word)", "text"]];
const NEW_ITEM = {
  title: { text: "Title" }, text: { text: "New text" }, label: { text: "Label" }, badge: { text: "Nice!" },
  math: { expr: "{1/2} | × {1/3}" }, emoji: { e: "🙂" }, icon: { name: "lightbulb" }, pie: { n: 1, d: 4 }, bar: { n: 3, d: 4 },
  numberline: { from: 0, to: 1, ticks: 4 }, mark: { kind: "circle" },
};

const PALETTE = ["🍕", "🍫", "🍰", "🍎", "🪙", "🎒", "⚽", "🧊", "📦", "🚌", "🌡️", "✂️", "💡", "🎉", "😎", "😱", "🤔", "👍", "⭐", "➕", "✖️", "➗"];
const SYMBOLS = [["{1/2}", "fraction"], ["×", "×"], ["÷", "÷"], ["+", "+"], ["-", "−"], ["=", "="], ["|", "next step"], ["^2", "power"], ["_", "blank"]];
const QUICK = [["emoji", "🙂 Emoji"], ["math", "∑ Equation"], ["text", "T Text"], ["pie", "🍕 Pie"], ["bar", "▭ Bar"], ["mark", "◯ Mark"]];
const MORE = ["title", "label", "badge", "icon", "numberline"];
const PREVIEW = (it) => it.e ?? it.expr ?? it.text ?? it.name ?? (it.n != null ? `${it.n}/${it.d}` : "") ?? "";

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const words = (say) => ["start", "end", ...new Set(String(say).split(/\s+/).map((w) => w.replace(/[^\p{L}\p{N}']/gu, "")).filter(Boolean))];

/** root: element to fill. api: { get(), change(), seek(beatIndex), timeline() } */
export function createEditor(root, api) {
  let sel = 0;
  let scenePick = 0; // index of the scene being edited, -1 = every scene
  let view = "form"; // "form" | "json"
  const locate = (sb, flat) => {
    let n = 0;
    for (let s = 0; s < sb.scenes.length; s++) for (let b = 0; b < sb.scenes[s].beats.length; b++) if (n++ === flat) return { s, b };
    return { s: sb.scenes.length - 1, b: sb.scenes[sb.scenes.length - 1].beats.length - 1 };
  };
  const fixNew = (sb) => sb.scenes.forEach((sc) => sc.beats[0] && (sc.beats[0].new = true));
  const move = (list, from, to) => {
    if (to < 0 || to >= list.length) return;
    list.splice(to, 0, list.splice(from, 1)[0]);
  };
  const mathIds = (sb) => sb.scenes.flatMap((s) => s.beats.flatMap((b) => (b.show ?? []).filter((i) => i.t === "math" && i.id).map((i) => i.id)));

  function fieldHtml([key, label, kind, options], item, at) {
    const value = Array.isArray(item[key]) ? item[key].join(", ") : (item[key] ?? "");
    const head = `data-s="${at.s}" data-b="${at.b}" data-i="${at.i}" data-f="${key}" data-kind="${kind}"`;
    if (kind === "select") return `<label>${label}<select ${head}>${options.map((o) => `<option value="${o}" ${String(value) === o ? "selected" : ""}>${o || "default"}</option>`).join("")}</select></label>`;
    if (key === "on") {
      const ids = mathIds(api.get());
      const all = value && !ids.includes(value) ? [value, ...ids] : ids;
      return `<label>${label}<select ${head}><option value="">(none)</option>${all.map((id) => `<option ${id === value ? "selected" : ""}>${esc(id)}</option>`).join("")}</select></label>`;
    }
    const picker = key === "at" || key === "until";
    const input = `<input ${head} type="${kind === "number" ? "number" : "text"}" value="${esc(value)}" ${kind === "number" ? 'step="any"' : ""} />`;
    if (!picker) return `<label>${label}${input}</label>`;
    const wordList = words(api.get().scenes[at.s].beats[at.b].say);
    const choices = key === "until" ? ["beat", ...wordList.filter((w) => w !== "start" && w !== "end")] : wordList;
    const used = String(value).split(",").map((x) => x.trim().toLowerCase());
    const chips = choices.map((w) => `<button type="button" class="chip${used.includes(w.toLowerCase()) ? " on" : ""}" data-chip="${esc(w)}" data-chipkey="${key}">${esc(w)}</button>`).join("");
    return `<label>${label}${input}</label><div class="chips" title="Click a word: the item appears when it is spoken">${chips}</div>`;
  }

  /** Extra helpers shown inside an item card, by type. */
  function helpers(item) {
    if (item.t === "emoji") return `<div class="palette">${PALETTE.map((e) => `<button type="button" data-emoji="${e}">${e}</button>`).join("")}<button type="button" data-emoji="" title="Clear">✕</button></div>`;
    if (item.t === "math") return `<div class="palette ins">${SYMBOLS.map(([v, l]) => `<button type="button" data-ins="${esc(v)}">${esc(l)}</button>`).join("")}</div>`;
    return "";
  }

  function render() {
    const sb = api.get();
    if (!sb?.scenes) {
      root.innerHTML = '<p class="note">Load or write a storyboard first.</p>';
      return;
    }
    const tl = api.timeline();
    let flat = 0;
    sel = Math.min(sel, tl ? tl.beats.length - 1 : sel);
    scenePick = Math.min(scenePick, sb.scenes.length - 1);
    const bar = `<div class="ed-bar"><div class="seg"><button type="button" data-view="form" class="${view === "form" ? "on" : ""}">Form</button><button type="button" data-view="json" class="${view === "json" ? "on" : ""}">JSON</button></div>
      <select id="scenePick" title="Which scene to edit">${[["-1", "All scenes"], ...sb.scenes.map((sc, i) => [String(i), `${i + 1} · ${sc.name || "Scene"}`])].map(([v, l]) => `<option value="${v}" ${+v === scenePick ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></div>`;
    const html = sb.scenes.map((scene, s) => {
      if (scenePick !== -1 && s !== scenePick) {
        flat += scene.beats.length;
        return "";
      }
      if (view === "json") {
        const text = JSON.stringify(scene, null, 2);
        return `<fieldset class="scene"><legend>Scene ${s + 1} · ${esc(scene.name)}</legend>
          <textarea class="json" spellcheck="false" data-json="${s}" rows="${Math.min(30, text.split("\n").length + 1)}">${esc(text)}</textarea>
          <p class="json-err" data-err="${s}">Valid. Edits apply as soon as the JSON is valid.</p></fieldset>`;
      }
      const beats = scene.beats.map((beat, b) => {
        const index = flat++;
        const start = tl?.beats[index]?.start;
        const items = (beat.show ?? []).map((item, i) => {
          const at = { s, b, i };
          return `<div class="item"><header><b>${item.t}</b><span class="sum">${esc(String(PREVIEW(item)).slice(0, 28))}</span><span class="sp"></span>
            <button data-act="item-up" data-s="${s}" data-b="${b}" data-i="${i}" title="Move up">▲</button>
            <button data-act="item-down" data-s="${s}" data-b="${b}" data-i="${i}" title="Move down">▼</button>
            <button data-act="item-del" data-s="${s}" data-b="${b}" data-i="${i}" title="Delete">✕</button></header>
            ${helpers(item)}
            <div class="fields">${[...(FIELDS[item.t] ?? []), ...COMMON].map((f) => fieldHtml(f, item, at)).join("")}</div></div>`;
        }).join("");
        return `<div class="beat${index === sel ? " selected" : ""}" data-flat="${index}">
          <datalist id="w-${s}-${b}">${words(beat.say).map((w) => `<option value="${esc(w)}">`).join("")}</datalist>
          <header><button data-act="seek" data-index="${index}" title="Show this beat in the preview">▶ ${index + 1}${start != null ? ` · ${start.toFixed(1)}s` : ""}</button><span class="sp"></span>
            <label class="check"><input type="checkbox" data-s="${s}" data-b="${b}" data-bf="new" ${beat.new || b === 0 ? "checked" : ""} ${b === 0 ? "disabled" : ""} /> new page</label>
            <button data-act="beat-up" data-s="${s}" data-b="${b}" title="Move up">▲</button>
            <button data-act="beat-down" data-s="${s}" data-b="${b}" title="Move down">▼</button>
            <button data-act="beat-dup" data-s="${s}" data-b="${b}" title="Duplicate">⧉</button>
            <button data-act="beat-del" data-s="${s}" data-b="${b}" title="Delete">✕</button></header>
          <textarea rows="2" data-s="${s}" data-b="${b}" data-bf="say" placeholder="What is said (write numbers as spoken: two thirds)">${esc(beat.say)}</textarea>
          ${items}
          <div class="row quick">${QUICK.map(([t, l]) => `<button type="button" data-addtype="${t}" data-s="${s}" data-b="${b}">+ ${l}</button>`).join("")}<select data-add="${s}-${b}"><option value="">more…</option>${MORE.map((t) => `<option>${t}</option>`).join("")}</select></div>
        </div>`;
      }).join("");
      return `<fieldset class="scene"><legend>Scene ${s + 1}</legend>
        <div class="row"><input data-s="${s}" data-sf="name" value="${esc(scene.name)}" />
          <button data-act="scene-up" data-s="${s}" title="Move up">▲</button><button data-act="scene-down" data-s="${s}" title="Move down">▼</button>
          <button data-act="scene-del" data-s="${s}" title="Delete scene">✕</button></div>
        ${beats}
        <button data-act="beat-add" data-s="${s}">+ beat</button></fieldset>`;
    }).join("");
    root.innerHTML = `${bar}${html}<button data-act="scene-add">+ scene</button>`;
  }

  const num = (v) => (v === "" || Number.isNaN(Number(v)) ? undefined : Number(v));
  const parseAt = (raw) => {
    const parts = raw.split(",").map((p) => p.trim()).filter(Boolean);
    const one = (p) => (/^-?\d+(\.\d+)?$/.test(p) ? Number(p) : p);
    return parts.length > 1 ? parts.map(one) : parts.length ? one(parts[0]) : undefined;
  };

  root.addEventListener("input", (event) => {
    const el = event.target;
    const sb = api.get();
    const d = el.dataset;
    if (sb && d.json != null) return applyJson(sb, +d.json, el);
    if (!sb || d.s == null) return;
    const scene = sb.scenes[+d.s];
    if (d.sf) scene[d.sf] = el.value;
    else if (d.bf) {
      const beat = scene.beats[+d.b];
      if (d.bf === "say") {
        beat.say = el.value;
        const list = root.querySelector(`#w-${d.s}-${d.b}`);
        if (list) list.innerHTML = words(el.value).map((w) => `<option value="${esc(w)}">`).join("");
      } else beat.new = el.checked;
    } else if (d.f) {
      const item = scene.beats[+d.b].show[+d.i];
      const value = d.f === "at" ? parseAt(el.value) : d.kind === "number" ? num(el.value) : el.value === "" ? undefined : el.value;
      if (value === undefined) delete item[d.f];
      else item[d.f] = value;
    }
    api.change();
  });

  /** Validates one scene's JSON and applies it as soon as it parses and has the right shape. */
  function applyJson(sb, s, el) {
    const note = root.querySelector(`[data-err="${s}"]`);
    try {
      const scene = JSON.parse(el.value);
      if (!scene || !Array.isArray(scene.beats) || !scene.beats.length) throw new Error('a scene needs a "beats" list with at least one beat');
      scene.beats.forEach((beat, i) => {
        if (typeof beat.say !== "string") throw new Error(`beat ${i + 1} needs a "say" text`);
        if (beat.show != null && !Array.isArray(beat.show)) throw new Error(`beat ${i + 1}: "show" must be a list`);
        (beat.show ?? []).forEach((item) => {
          if (!NEW_ITEM[item?.t]) throw new Error(`beat ${i + 1}: unknown item type "${item?.t}"`);
        });
      });
      sb.scenes[s] = scene;
      fixNew(sb);
      api.change();
      note.textContent = "Valid and applied.";
      note.classList.remove("bad");
    } catch (error) {
      note.textContent = `Not applied yet: ${error.message}`;
      note.classList.add("bad");
    }
  }

  function addItem(s, b, type) {
    const sb = api.get();
    const beat = sb.scenes[s].beats[b];
    const item = { t: type, ...structuredClone(NEW_ITEM[type]) };
    const ids = new Set(mathIds(sb));
    if (type === "math") {
      let n = 1;
      while (ids.has(`m${n}`)) n++;
      item.id = `m${n}`;
    }
    if (type === "mark") {
      const page = [];
      for (let k = b; k >= 0; k--) {
        page.push(...(sb.scenes[s].beats[k].show ?? []));
        if (sb.scenes[s].beats[k].new || k === 0) break;
      }
      const math = page.find((i) => i.t === "math" && i.id);
      if (math) item.on = math.id;
    }
    (beat.show ??= []).push(item);
    api.change();
    render();
  }

  root.addEventListener("change", (event) => {
    const el = event.target;
    if (el.id === "scenePick") {
      scenePick = +el.value;
      if (scenePick !== -1) {
        const sb = api.get();
        let first = 0;
        for (let k = 0; k < scenePick; k++) first += sb.scenes[k].beats.length;
        sel = first;
        api.seek(first);
      }
      return render();
    }
    if (!el.dataset.add || !el.value) return;
    const [s, b] = el.dataset.add.split("-").map(Number);
    addItem(s, b, el.value);
  });

  const itemInput = (button, key) => button.closest(".item")?.querySelector(`[data-f="${key}"]`);
  const poke = (input) => input.dispatchEvent(new Event("input", { bubbles: true }));

  root.addEventListener("click", (event) => {
    const t = event.target.closest("button");
    if (t?.dataset.view) {
      view = t.dataset.view;
      return render();
    }
    if (t?.dataset.addtype) return addItem(+t.dataset.s, +t.dataset.b, t.dataset.addtype);
    if (t?.dataset.chip != null) {
      const input = itemInput(t, t.dataset.chipkey);
      const isMath = t.closest(".item")?.querySelector('[data-f="expr"]');
      const word = t.dataset.chip;
      if (isMath && t.dataset.chipkey === "at") {
        const cur = input.value.split(",").map((x) => x.trim()).filter(Boolean);
        const at = cur.indexOf(word);
        if (at >= 0) cur.splice(at, 1);
        else cur.push(word);
        input.value = cur.join(", ");
      } else input.value = input.value === word ? "" : word;
      poke(input);
      t.closest(".item").querySelectorAll(`[data-chipkey="${t.dataset.chipkey}"]`).forEach((c) => c.classList.toggle("on", input.value.split(",").map((x) => x.trim().toLowerCase()).includes(c.dataset.chip.toLowerCase())));
      return;
    }
    if (t?.dataset.emoji != null) {
      const input = itemInput(t, "e");
      const e = t.dataset.emoji;
      input.value = !e || input.value === "🙂" ? e : input.value + e;
      poke(input);
      return;
    }
    if (t?.dataset.ins != null) {
      const input = itemInput(t, "expr");
      const at = input.selectionStart ?? input.value.length;
      const piece = t.dataset.ins;
      const spaced = piece.length === 1 && piece !== "_" ? ` ${piece} ` : piece === "|" ? " | " : piece;
      input.value = input.value.slice(0, at) + spaced + input.value.slice(input.selectionEnd ?? at);
      input.focus();
      const caret = at + spaced.length - (piece === "{1/2}" ? 1 : 0);
      input.setSelectionRange(caret, caret);
      poke(input);
      return;
    }
    const button = event.target.closest("button[data-act]");
    if (!button) return;
    const sb = api.get();
    const d = button.dataset;
    const s = +d.s;
    const b = +d.b;
    const i = +d.i;
    const act = d.act;
    if (act === "seek") return api.seek(+d.index);
    const scene = sb.scenes[s];
    if (act === "scene-add") sb.scenes.push({ name: `Scene ${sb.scenes.length + 1}`, beats: [{ say: "New line.", show: [{ t: "text", text: "New text" }] }] });
    else if (act === "scene-up") move(sb.scenes, s, s - 1);
    else if (act === "scene-down") move(sb.scenes, s, s + 1);
    else if (act === "scene-del") {
      if (sb.scenes.length === 1) return;
      sb.scenes.splice(s, 1);
    } else if (act === "beat-add") scene.beats.push({ say: "New line.", show: [] });
    else if (act === "beat-up") move(scene.beats, b, b - 1);
    else if (act === "beat-down") move(scene.beats, b, b + 1);
    else if (act === "beat-dup") scene.beats.splice(b + 1, 0, structuredClone(scene.beats[b]));
    else if (act === "beat-del") {
      if (scene.beats.length === 1) return;
      scene.beats.splice(b, 1);
    } else if (act === "item-up") move(scene.beats[b].show, i, i - 1);
    else if (act === "item-down") move(scene.beats[b].show, i, i + 1);
    else if (act === "item-del") scene.beats[b].show.splice(i, 1);
    if (scene?.beats[0]) scene.beats[0].new = true;
    api.change();
    render();
  });

  const followScene = () => {
    if (scenePick === -1) return;
    const sb = api.get();
    if (sb?.scenes) scenePick = locate(sb, sel).s;
  };
  const commit = () => {
    followScene();
    api.change(true);
    render();
  };
  const ops = {
    /** Moves a beat one place earlier (-1) or later (+1), crossing into the neighbouring scene at the edges. */
    move(index, dir) {
      const sb = api.get();
      const { s, b } = locate(sb, index);
      const list = sb.scenes[s].beats;
      if (dir < 0 && b > 0) move(list, b, b - 1);
      else if (dir > 0 && b < list.length - 1) move(list, b, b + 1);
      else if (dir < 0 && s > 0 && list.length > 1) sb.scenes[s - 1].beats.push(list.splice(b, 1)[0]);
      else if (dir > 0 && s < sb.scenes.length - 1 && list.length > 1) sb.scenes[s + 1].beats.unshift(list.splice(b, 1)[0]);
      else return index;
      fixNew(sb);
      sel = Math.max(0, index + dir);
      commit();
      return sel;
    },
    add(index) {
      const sb = api.get();
      const { s, b } = locate(sb, index);
      sb.scenes[s].beats.splice(b + 1, 0, { new: true, say: "New line.", show: [{ t: "text", text: "New text" }] });
      sel = index + 1;
      commit();
      return sel;
    },
    dup(index) {
      const sb = api.get();
      const { s, b } = locate(sb, index);
      sb.scenes[s].beats.splice(b + 1, 0, structuredClone(sb.scenes[s].beats[b]));
      sel = index + 1;
      commit();
      return sel;
    },
    del(index) {
      const sb = api.get();
      const { s, b } = locate(sb, index);
      const total = sb.scenes.reduce((n, sc) => n + sc.beats.length, 0);
      if (total === 1) return index;
      sb.scenes[s].beats.splice(b, 1);
      if (!sb.scenes[s].beats.length) sb.scenes.splice(s, 1);
      fixNew(sb);
      sel = Math.max(0, Math.min(index, total - 2));
      commit();
      return sel;
    },
    addScene() {
      const sb = api.get();
      sb.scenes.push({ name: `Scene ${sb.scenes.length + 1}`, beats: [{ say: "New line.", show: [{ t: "text", text: "New text" }] }] });
      fixNew(sb);
      sel = sb.scenes.reduce((n, sc) => n + sc.beats.length, 0) - 1;
      commit();
      return sel;
    },
  };

  return {
    render,
    ops,
    select(index) {
      sel = index;
      followScene();
      render();
      root.querySelector(".beat.selected")?.scrollIntoView({ block: "nearest" });
    },
    get selected() {
      return sel;
    },
  };
}
