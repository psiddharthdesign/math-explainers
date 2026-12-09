// The timeline under the preview: scenes, spoken beats and every item as blocks on one time axis.
const hue = (i) => (i * 67 + 215) % 360;
const strip = (s) => String(s ?? "").replace(/[{}*]/g, "").replace(/\s+/g, " ").trim();

function chipLabel(item) {
  switch (item.t) {
    case "emoji": return item.e;
    case "icon": return `◆ ${item.name}`;
    case "math": return strip(item.expr).split("|")[0].trim() || "math";
    case "pie": return `◔ ${item.n}/${item.d}`;
    case "bar": return `▭ ${item.n}/${item.d}`;
    case "numberline": return `${item.from}—${item.to}`;
    case "mark": return `○ ${item.kind}`;
    default: return strip(item.text ?? item.sub ?? item.t);
  }
}

/**
 * root: container element.
 * api: { storyboard(), select(beatIndex), seek(seconds), time(), ops: { move, add, dup, del, addScene } }
 */
export function createTimelineView(root, api) {
  root.innerHTML = `
    <div class="tl-bar">
      <span class="tl-title">Timeline</span>
      <button data-op="left" title="Move the selected beat earlier">◀ Earlier</button>
      <button data-op="right" title="Move the selected beat later">Later ▶</button>
      <button data-op="add" title="Add a beat after the selected one">+ Beat</button>
      <button data-op="dup" title="Duplicate the selected beat">⧉ Duplicate</button>
      <button data-op="del" title="Delete the selected beat">✕ Delete</button>
      <button data-op="scene" title="Add a new scene at the end">+ Scene</button>
      <span class="sp"></span>
      <label>Zoom <input id="tlZoom" type="range" min="0" max="100" value="0" /></label>
    </div>
    <div class="tl-scroll"><div class="tl-inner"></div></div>`;
  const scroll = root.querySelector(".tl-scroll");
  const inner = root.querySelector(".tl-inner");
  const zoom = root.querySelector("#tlZoom");
  let tl = null;
  let selected = 0;
  let pps = 40;
  let fit = 40;
  let head = null;

  const px = (t) => Math.round(t * pps);

  function sceneOfBeat() {
    const map = [];
    (api.storyboard()?.scenes ?? []).forEach((scene, s) => scene.beats.forEach(() => map.push(s)));
    return map;
  }

  function draw() {
    if (!tl) return;
    const sb = api.storyboard();
    const sceneOf = sceneOfBeat();
    const width = px(tl.duration) + 40;
    // lanes for items
    const items = tl.pages.flatMap((page) => page.items.map((item) => ({ item, end: Math.min(item.t1, page.end) })));
    items.sort((a, b) => a.item.t0 - b.item.t0);
    const laneEnd = [];
    for (const entry of items) {
      let lane = laneEnd.findIndex((e) => e <= entry.item.t0 + 0.01);
      if (lane < 0) lane = laneEnd.length;
      laneEnd[lane] = entry.end;
      entry.lane = lane;
    }
    const lanes = Math.max(1, laneEnd.length);

    let html = `<div class="tl-ruler" style="width:${width}px">`;
    const step = pps >= 60 ? 1 : pps >= 25 ? 2 : 5;
    for (let s = 0; s <= tl.duration; s += step) html += `<span style="left:${px(s)}px">${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}</span>`;
    html += `</div>`;

    // scenes
    html += `<div class="tl-row tl-scenes" style="width:${width}px">`;
    (sb?.scenes ?? []).forEach((scene, s) => {
      const first = sceneOf.indexOf(s);
      const last = sceneOf.lastIndexOf(s);
      if (first < 0) return;
      const start = tl.pages.find((p) => p.beats.includes(tl.beats[first]))?.start ?? tl.beats[first].start;
      const end = last + 1 < tl.beats.length ? (tl.pages.find((p) => p.beats.includes(tl.beats[last + 1])) ? tl.beats[last + 1].start - 0.3 : tl.beats[last].end) : tl.duration;
      html += `<div class="tl-block tl-scene" data-beat="${first}" style="left:${px(Math.max(0, start))}px;width:${Math.max(24, px(end - Math.max(0, start)) - 2)}px;--h:${hue(s)}" title="${strip(scene.name)}">${strip(scene.name)}</div>`;
    });
    html += `</div>`;

    // beats
    html += `<div class="tl-row tl-beats" style="width:${width}px">`;
    tl.beats.forEach((beat) => {
      html += `<div class="tl-block tl-beat${beat.index === selected ? " on" : ""}" data-beat="${beat.index}" style="left:${px(beat.start)}px;width:${Math.max(18, px(beat.end - beat.start) - 2)}px;--h:${hue(sceneOf[beat.index] ?? 0)}" title="${strip(beat.say)}"><b>${beat.index + 1}</b> ${strip(beat.say)}</div>`;
    });
    html += `</div>`;

    // visuals
    html += `<div class="tl-row tl-items" style="width:${width}px;height:${lanes * 22 + 4}px">`;
    for (const { item, end, lane } of items) {
      const w = Math.max(26, px(end - item.t0) - 2);
      const stages = (item.stageT ?? []).slice(1).map((t) => `<i style="left:${px(t - item.t0)}px"></i>`).join("");
      html += `<div class="tl-chip t-${item.t}${item.beat === selected ? " on" : ""}" data-beat="${item.beat}" style="left:${px(item.t0)}px;width:${w}px;top:${lane * 22 + 2}px;--h:${hue(sceneOf[item.beat] ?? 0)}" title="${item.t}: ${strip(chipLabel(item))}">${stages}${strip(chipLabel(item))}</div>`;
    }
    html += `</div><div class="tl-head" style="left:${px(api.time())}px"></div>`;
    inner.style.width = `${width}px`;
    inner.innerHTML = html;
    head = inner.querySelector(".tl-head");
  }

  function setFit() {
    fit = tl ? Math.max(8, (scroll.clientWidth - 40) / tl.duration) : 40;
    const level = Number(zoom.value) / 100;
    pps = fit * (1 + level * 5);
  }

  zoom.oninput = () => {
    setFit();
    draw();
  };
  new ResizeObserver(() => {
    setFit();
    draw();
  }).observe(scroll);

  // seeking: click on the ruler or any block, drag along the ruler to scrub
  let scrubbing = false;
  const seekFromEvent = (event) => {
    const box = inner.getBoundingClientRect();
    api.seek(Math.max(0, Math.min(tl.duration, (event.clientX - box.left) / pps)), { keepSelection: true });
  };
  inner.addEventListener("pointerdown", (event) => {
    const block = event.target.closest("[data-beat]");
    if (block) {
      selected = Number(block.dataset.beat);
      api.select(selected);
      const beat = tl.beats[selected];
      if (event.target.closest(".tl-beat, .tl-scene")) api.seek(beat.start + 0.05, { keepSelection: true });
      else seekFromEvent(event);
      draw();
      return;
    }
    if (event.target.closest(".tl-ruler")) {
      scrubbing = true;
      inner.setPointerCapture(event.pointerId);
      seekFromEvent(event);
    }
  });
  inner.addEventListener("pointermove", (event) => scrubbing && seekFromEvent(event));
  inner.addEventListener("pointerup", () => (scrubbing = false));

  root.querySelector(".tl-bar").addEventListener("click", (event) => {
    const op = event.target.closest("button[data-op]")?.dataset.op;
    if (!op) return;
    const o = api.ops;
    if (op === "left") selected = o.move(selected, -1);
    else if (op === "right") selected = o.move(selected, 1);
    else if (op === "add") selected = o.add(selected);
    else if (op === "dup") selected = o.dup(selected);
    else if (op === "del") selected = o.del(selected);
    else if (op === "scene") selected = o.addScene();
    api.select(selected);
  });

  return {
    /** New timeline data after any edit or rebuild. */
    update(timeline) {
      tl = timeline;
      selected = Math.min(selected, Math.max(0, (tl?.beats.length ?? 1) - 1));
      setFit();
      draw();
    },
    /** Cheap per-frame update: just the playhead. */
    setTime(t) {
      if (!head) return;
      head.style.left = `${px(t)}px`;
      const x = px(t);
      if (x < scroll.scrollLeft + 20 || x > scroll.scrollLeft + scroll.clientWidth - 40) scroll.scrollLeft = Math.max(0, x - scroll.clientWidth / 3);
    },
    select(index) {
      selected = index;
      draw();
    },
    get selected() {
      return selected;
    },
  };
}
