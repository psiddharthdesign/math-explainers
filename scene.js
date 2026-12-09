// Lays a timeline out for one frame size, then draws any moment of it on a canvas 2D context.
// Everything is deterministic in `t`, so the preview, the scrubber and the exporter all draw identical frames.

export const THEMES = {
  graph: { name: "Graph paper", bg: "#e9e9f8", bg2: "#d9d9f0", tile: "rgba(110,110,190,0.075)", grid: "rgba(100,100,180,0.12)", ink: "#1c2060", blue: "#2431d6", green: "#2c7d1f", red: "#cf2a1f", purple: "#7b2fd2", yellow: "#ffe53b", circle: "#b3a516", stroke: "rgba(255,255,255,0.9)", pie: "#2431d6", pieEmpty: "#ffffff" },
  chalk: { name: "Chalkboard", bg: "#17352d", bg2: "#0f241e", tile: "rgba(255,255,255,0.025)", grid: "rgba(255,255,255,0.05)", ink: "#f4f1e6", blue: "#ffe27a", green: "#8be28b", red: "#ff8a7a", purple: "#c9a8ff", yellow: "#ffe27a", circle: "#ffffff", stroke: "rgba(0,0,0,0.35)", pie: "#ffe27a", pieEmpty: "#1f4a3f" },
  night: { name: "Night", bg: "#12142b", bg2: "#0b0c1d", tile: "rgba(120,120,255,0.04)", grid: "rgba(140,140,255,0.08)", ink: "#eceeff", blue: "#7aa2ff", green: "#6ee7a8", red: "#ff7d8b", purple: "#c59bff", yellow: "#ffe45c", circle: "#ffd24a", stroke: "rgba(0,0,0,0.4)", pie: "#7aa2ff", pieEmpty: "#1e2144" },
};

const FONT = {
  display: '"Fredoka", "Baloo 2", ui-rounded, system-ui, sans-serif',
  math: '"Nunito", ui-rounded, system-ui, sans-serif',
  label: '"EB Garamond", Georgia, serif',
  icon: '"Material Symbols Rounded"',
};
const emojiFont = (look) => (look.emoji === "apple" ? '"Apple Color Emoji"' : '"Noto Color Emoji", "Apple Color Emoji"');

const clamp01 = (x) => Math.max(0, Math.min(1, x));
const ease = {
  out: (x) => 1 - (1 - x) ** 3,
  back: (x) => 1 + 2.70158 * (x - 1) ** 3 + 1.70158 * (x - 1) ** 2,
  inOut: (x) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2),
};
const graphemes = (text) => (Intl.Segmenter ? [...new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text)].map((s) => s.segment) : [...text]);
const scratch = document.createElement("canvas").getContext("2d");

const colour = (theme, name, fallback = "blue") => theme[name] ?? name ?? theme[fallback];
const OPS = { "*": "×", "/": "÷", "-": "−", times: "×", plus: "+", minus: "−", equals: "=", "divided-by": "÷" };
const COLOUR_RE = /^(.*):(blue|green|red|purple|ink|yellow)$/;

// ---------- math parsing ----------
/**
 * "3a^2b" -> 3a, raised 2, then b. An exponent is ONE number, ONE letter or a {braced group}:
 * x^2, x^n, x^-1, x^{2b}, x^{n+1}. Whatever follows it is normal text again.
 */
function splitPowers(text) {
  const parts = [];
  const re = /\^(\{[^}]*\}|-?\d+|[A-Za-z])/g;
  let last = 0;
  for (let m; (m = re.exec(text)); ) {
    if (m.index > last) parts.push({ s: text.slice(last, m.index) });
    parts.push({ s: m[1].replace(/^\{|\}$/g, ""), sup: true });
    last = re.lastIndex;
  }
  if (last < text.length) parts.push({ s: text.slice(last) });
  return parts.map((p) => ({ ...p, s: p.s.replace(/\^/g, "") }));
}

function tokenize(stage) {
  const tokens = [];
  const re = /\{([^}]+)\}(?::(blue|green|red|purple|ink|yellow))?|(\S+)/g;
  for (let m; (m = re.exec(stage)); ) {
    if (m[1]) {
      const f = m[1].trim().match(/^(?:(\S+)\s+)?(\S+)\/(\S+)$/);
      tokens.push(f ? { k: "frac", whole: f[1], num: f[2], den: f[3], color: m[2] } : { k: "txt", text: m[1], color: m[2] });
    } else {
      let text = m[3];
      let color;
      const c = text.match(COLOUR_RE);
      if (c) [, text, color] = c;
      if (text === "_") tokens.push({ k: "blank", color });
      else if (text.includes("^")) tokens.push({ k: "pow", parts: splitPowers(text), color });
      else tokens.push({ k: "txt", text: OPS[text.toLowerCase()] ?? text, color });
    }
  }
  return tokens;
}

// ---------- measuring ----------
function setFont(ctx, weight, px, family) {
  ctx.font = `${weight} ${px}px ${family}`;
}

function wrapWords(ctx, text, maxW) {
  const words = [];
  for (const m of text.matchAll(/\*([^*]+)\*|([^\s*]+)/g)) {
    if (m[1]) m[1].split(/\s+/).forEach((t) => words.push({ t, em: true }));
    else words.push({ t: m[2], em: false });
  }
  const space = ctx.measureText(" ").width;
  const lines = [];
  let line = { words: [], width: 0 };
  for (const word of words) {
    word.w = ctx.measureText(word.t).width;
    const next = line.words.length ? line.width + space + word.w : word.w;
    if (line.words.length && next > maxW) {
      lines.push(line);
      line = { words: [word], width: word.w };
    } else {
      line.words.push(word);
      line.width = next;
    }
  }
  if (line.words.length) lines.push(line);
  return { lines, space };
}

const TEXT_SIZE = { s: 46, m: 70, l: 104 };

const measurers = {
  title(item, k, cw, look) {
    const px = 124 * k * (item.size ?? 1);
    setFont(scratch, 600, px, FONT.display);
    const { lines } = wrapWords(scratch, item.text, cw);
    const sub = item.sub ? 58 * k : 0;
    return { w: Math.min(cw, Math.max(...lines.map((l) => l.width))), h: lines.length * px * 1.12 + (sub ? sub * 1.5 : 0), px, lines };
  },
  text(item, k, cw) {
    const px = (TEXT_SIZE[item.size] ?? TEXT_SIZE.m) * k * (typeof item.size === "number" ? item.size : 1);
    setFont(scratch, 600, px, FONT.display);
    const { lines } = wrapWords(scratch, item.text, cw);
    return { w: Math.max(...lines.map((l) => l.width)), h: lines.length * px * 1.18, px, lines };
  },
  label(item, k, cw) {
    const px = 62 * k * (item.size ?? 1);
    setFont(scratch, 600, px, FONT.label);
    const { lines } = wrapWords(scratch, item.text, cw);
    return { w: Math.max(...lines.map((l) => l.width)), h: lines.length * px * 1.15, px, lines };
  },
  math(item, k, cw) {
    const stages = String(item.expr).split("|").map((s) => tokenize(s.trim()));
    let fs = 190 * k * (item.size ?? 1);
    for (let pass = 0; pass < 2; pass++) {
      const laid = layoutMath(stages, fs);
      if (laid.w <= cw || pass) return { ...laid, fs };
      fs *= cw / laid.w;
    }
  },
  emoji(item, k, cw, look) {
    const list = graphemes(String(item.e ?? item.emojis ?? "").replace(/\s+/g, ""));
    let px = 150 * k * (item.size ?? 1);
    if (list.length * px * 1.12 > cw) px = cw / (list.length * 1.12);
    return { w: list.length * px * 1.12, h: px * 1.2, px, list };
  },
  icon(item, k) {
    const px = 150 * k * (item.size ?? 1);
    return { w: px, h: px * 1.1, px };
  },
  pie(item, k) {
    const r = 150 * k * (item.size ?? 1);
    return { w: r * 2, h: r * 2, r };
  },
  bar(item, k, cw) {
    const w = Math.min(cw, 760 * k * (item.size ?? 1));
    return { w, h: w * 0.2, bw: w };
  },
  numberline(item, k, cw) {
    const w = Math.min(cw, 1400 * k * (item.size ?? 1));
    return { w, h: 250 * k, nw: w };
  },
};

function layoutMath(stages, fs) {
  scratch.font = `800 ${fs}px ${FONT.math}`;
  const gap = fs * 0.34;
  const fracFs = fs * 0.8;
  let x = 0;
  let hasFrac = false;
  const laid = stages.map((tokens, si) => {
    const x0 = x;
    const boxes = tokens.map((token) => {
      let w;
      if (token.k === "frac") {
        hasFrac = true;
        scratch.font = `800 ${fracFs}px ${FONT.math}`;
        const nw = scratch.measureText(token.num).width;
        const dw = scratch.measureText(token.den).width;
        const whole = token.whole ? scratch.measureText(token.whole).width + fracFs * 0.2 : 0;
        const fw = Math.max(nw, dw) + fracFs * 0.34;
        token = { ...token, whole: token.whole, wholeW: whole, fw };
        w = whole + fw;
      } else if (token.k === "blank") w = fs * 0.7;
      else if (token.k === "pow") {
        const widths = token.parts.map((part) => {
          scratch.font = `800 ${part.sup ? fs * 0.55 : fs}px ${FONT.math}`;
          return scratch.measureText(part.s).width + (part.sup ? fs * 0.04 : 0);
        });
        w = widths.reduce((a, b) => a + b, 0);
        token = { ...token, widths };
      } else {
        scratch.font = `800 ${fs}px ${FONT.math}`;
        w = scratch.measureText(token.text).width;
      }
      const box = { token, x, w };
      x += w + gap;
      return box;
    });
    return { boxes, x0, x1: x - gap, index: si };
  });
  const w = Math.max(0, x - gap);
  return { stages: laid, w, h: (hasFrac ? 2.05 : 1.3) * fs, hasFrac, fracFs };
}

// ---------- layout ----------
/** Positions every item of every page for a frame size. Cached by the caller per size. */
export function layout(timeline, w, h, look) {
  const portrait = h > w;
  const S = portrait ? w / 1080 : h / 1080;
  const cw = portrait ? w * 0.88 : Math.min(w * 0.84, 1560 * S);
  const top = h * 0.07;
  const bottom = portrait ? h * 0.74 : h * 0.835;
  const availH = bottom - top;
  const gapY = 44 * S;

  const pages = timeline.pages.map((page) => {
    const flow = page.items.filter((it) => !["mark", "badge"].includes(it.t));
    const blocks = [];
    for (const it of flow) {
      const last = blocks[blocks.length - 1];
      if (it.row && last?.row === it.row) last.items.push(it);
      else blocks.push({ row: it.row, items: [it] });
    }
    let k = S;
    let measured;
    for (let pass = 0; pass < 3; pass++) {
      measured = blocks.map((block) => {
        const parts = block.items.map((it) => ({ it, m: measurers[it.t](it, k, cw / (block.items.length > 1 ? block.items.length : 1) * (block.items.length > 1 ? 1.1 : 1), look) }));
        const gx = 40 * k;
        return { parts, gx, w: parts.reduce((s, p) => s + p.m.w, 0) + gx * (parts.length - 1), h: Math.max(...parts.map((p) => p.m.h)) };
      });
      const total = measured.reduce((s, b) => s + b.h, 0) + gapY * Math.max(0, measured.length - 1);
      const fit = Math.min(1, availH / total, ...measured.map((b) => cw / b.w));
      if (fit >= 0.995) break;
      k *= fit * 0.995;
    }
    const total = measured.reduce((s, b) => s + b.h, 0) + gapY * Math.max(0, measured.length - 1);
    let y = top + (availH - total) / 2;
    const placed = [];
    for (const block of measured) {
      let x = w / 2 - block.w / 2;
      for (const { it, m } of block.parts) {
        placed.push({ ...it, m, k, w: m.w, h: m.h, cx: x + m.w / 2, cy: y + block.h / 2 });
        x += m.w + block.gx;
      }
      y += block.h + gapY;
    }
    const byId = new Map(placed.map((p) => [p.id, p]));
    const overlays = page.items.filter((it) => ["mark", "badge"].includes(it.t)).map((it) => {
      if (it.t === "badge") {
        const px = 66 * S * (it.size ?? 1);
        setFont(scratch, 700, px, FONT.display);
        const tw = scratch.measureText(it.text).width;
        const right = it.corner === "tr";
        return { ...it, S, px, cx: right ? w - w * 0.06 - tw / 2 : w * 0.06 + tw / 2, cy: h * 0.09, w: tw, h: px };
      }
      let target = it.on ? byId.get(it.on) : [...placed].reverse().find((p) => p.t === "math");
      if (!target) target = placed[placed.length - 1];
      return { ...it, S, target, rect: target ? targetRect(target, it) : null };
    });
    return { ...page, placed, overlays, k };
  });
  return { w, h, S, pages };
}

function targetRect(target, mark) {
  const left = target.cx - target.w / 2;
  if (target.t !== "math" || mark.stage == null) return { x: target.cx - target.w / 2, y: target.cy - target.h / 2, w: target.w, h: target.h };
  const stage = target.m.stages[mark.stage] ?? target.m.stages[target.m.stages.length - 1];
  const fs = target.m.fs;
  const fracFs = target.m.fracFs;
  const box = mark.tok != null ? stage.boxes[mark.tok] : null;
  if (!box) return { x: left + stage.x0, y: target.cy - target.h / 2, w: stage.x1 - stage.x0, h: target.h };
  const token = box.token;
  if (token.k === "frac") {
    const bx = left + box.x + (token.wholeW ?? 0);
    if (mark.part === "num") return { x: bx + token.fw * 0.18, y: target.cy - fracFs * 1.02, w: token.fw * 0.64, h: fracFs * 0.8 };
    if (mark.part === "den") return { x: bx + token.fw * 0.18, y: target.cy + fracFs * 0.26, w: token.fw * 0.64, h: fracFs * 0.8 };
    return { x: left + box.x, y: target.cy - fracFs * 1.1, w: box.w, h: fracFs * 2.2 };
  }
  return { x: left + box.x, y: target.cy - fs * 0.5, w: box.w, h: fs * 1.0 };
}

// ---------- drawing ----------
export const BG_STYLES = { graph: "Graph paper (tiles + grid)", grid: "Grid lines", dots: "Dots", ruled: "Ruled lines", plain: "Plain colour", gradient: "Soft gradient" };

const luminance = (hex) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex ?? "");
  if (!m) return 1;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** The theme with the Look tab's overrides applied. A custom background picks the light or dark palette that reads best on it. */
export function resolveTheme(look) {
  const base = THEMES[look.theme] ?? THEMES.graph;
  if (!look.custom) return { ...base, ...(look.inkOn ? { ink: look.ink } : {}) };
  const dark = luminance(look.bg) < 0.45;
  const palette = dark ? THEMES.night : THEMES.graph;
  return {
    ...palette,
    name: dark ? "custom-dark" : "custom-light",
    bg: look.bg || base.bg,
    bg2: look.bg2 || look.bg || base.bg2,
    tile: dark ? "rgba(255,255,255,0.04)" : "rgba(60,60,140,0.07)",
    grid: dark ? "rgba(255,255,255,0.09)" : "rgba(60,60,140,0.13)",
    ink: look.inkOn ? look.ink : palette.ink,
  };
}

function background(ctx, w, h, t, theme, S, look) {
  const style = look.bgStyle ?? "graph";
  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, theme.bg);
  g.addColorStop(1, style === "plain" ? theme.bg : theme.bg2);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  const cell = 96 * S;
  const speed = look.drift === false ? 0 : 5 * S;
  const drift = (t * speed) % cell;
  const cols = Math.ceil(w / cell) + 2;
  const rows = Math.ceil(h / cell) + 2;
  const base = Math.floor((t * speed) / cell);
  const gridPath = () => {
    ctx.beginPath();
    for (let c = 0; c <= cols; c++) {
      ctx.moveTo(c * cell - drift, 0);
      ctx.lineTo(c * cell - drift, h);
    }
    for (let r = 0; r <= rows; r++) {
      ctx.moveTo(0, r * cell);
      ctx.lineTo(w, r * cell);
    }
  };
  ctx.strokeStyle = theme.grid;
  ctx.lineWidth = Math.max(1, 1.4 * S);
  if (style === "graph") {
    ctx.fillStyle = theme.tile;
    for (let r = -1; r < rows; r++) {
      for (let c = -1; c < cols; c++) {
        const n = Math.sin((c + base) * 127.1 + r * 311.7) * 43758.5453;
        if (n - Math.floor(n) > 0.62) ctx.fillRect(c * cell - drift, r * cell, cell, cell);
      }
    }
    gridPath();
    ctx.stroke();
  } else if (style === "grid") {
    gridPath();
    ctx.stroke();
  } else if (style === "dots") {
    ctx.fillStyle = theme.grid;
    const radius = Math.max(2, 3.2 * S);
    for (let r = 0; r <= rows; r++) {
      for (let c = 0; c <= cols; c++) {
        ctx.beginPath();
        ctx.arc(c * cell - drift, r * cell, radius, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (style === "ruled") {
    ctx.beginPath();
    for (let r = 0; r <= rows; r++) {
      const y = ((r * cell * 0.7 + t * speed * 0.7) % (rows * cell * 0.7)) - cell;
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
    }
    ctx.stroke();
  }
  if (look.vignette !== false && style !== "plain") {
    const v = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.45, w / 2, h / 2, Math.max(w, h) * 0.75);
    v.addColorStop(0, "rgba(0,0,0,0)");
    v.addColorStop(1, luminance(theme.bg) > 0.6 ? "rgba(60,60,140,0.10)" : "rgba(0,0,0,0.35)");
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, w, h);
  }
}

/** Applies the item's entrance and returns its alpha (0 = not visible yet). */
function enter(ctx, it, t, kind, k) {
  const a = t - it.t0;
  if (a < 0 || t > it.t1) return 0;
  let alpha = 1;
  if (kind === "pop") {
    const s = 0.62 + 0.38 * ease.back(clamp01(a / 0.45));
    ctx.scale(s, s);
    alpha = clamp01(a / 0.16);
  } else if (kind === "rise") {
    ctx.translate(0, (1 - ease.out(clamp01(a / 0.5))) * 38 * k);
    alpha = clamp01(a / 0.28);
  } else if (kind === "fade") alpha = clamp01(a / 0.4);
  if (Number.isFinite(it.t1)) alpha *= 1 - clamp01((t - (it.t1 - 0.25)) / 0.25);
  return alpha;
}

function paintLines(ctx, m, theme, item, k, family, weight, baseColour, strokeW) {
  setFont(ctx, weight, m.px, family);
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  const space = ctx.measureText(" ").width;
  const lineH = m.px * 1.15;
  const total = m.lines.length * lineH;
  m.lines.forEach((line, i) => {
    let x = -line.width / 2;
    const y = -total / 2 + lineH * (i + 0.5);
    for (const word of line.words) {
      if (strokeW) {
        ctx.lineWidth = strokeW;
        ctx.strokeStyle = theme.stroke;
        ctx.strokeText(word.t, x, y);
      }
      ctx.fillStyle = word.em ? colour(theme, item.hl ?? "red") : baseColour;
      ctx.fillText(word.t, x, y);
      x += word.w + space;
    }
  });
}

const painters = {
  title(ctx, it, t, theme, look) {
    const { m, k } = it;
    const sub = it.sub ? 58 * k : 0;
    ctx.save();
    ctx.translate(0, -sub * 0.75);
    paintLines(ctx, m, theme, it, k, FONT.display, 600, colour(theme, it.color ?? "blue"), m.px * 0.09);
    ctx.restore();
    if (it.sub) {
      setFont(ctx, 500, sub, FONT.display);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = theme.ink;
      ctx.fillText(it.sub, 0, it.h / 2 - sub * 0.7);
    }
  },
  text(ctx, it, t, theme) {
    paintLines(ctx, it.m, theme, it, it.k, FONT.display, 600, colour(theme, it.color ?? "ink"), it.m.px * 0.08);
  },
  label(ctx, it, t, theme) {
    paintLines(ctx, it.m, theme, it, it.k, FONT.label, 600, colour(theme, it.color ?? "green"), it.m.px * 0.06);
  },
  emoji(ctx, it, t, theme, look) {
    const { m } = it;
    ctx.font = `${m.px}px ${emojiFont(look)}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const step = m.px * 1.12;
    m.list.forEach((e, i) => {
      const a = t - it.t0 - i * (it.stagger ?? 0.09);
      if (a < 0) return;
      const s = 0.55 + 0.45 * ease.back(clamp01(a / 0.4));
      ctx.save();
      ctx.globalAlpha *= clamp01(a / 0.15);
      ctx.translate(-m.w / 2 + step * (i + 0.5), Math.sin(t * 2.2 + i * 0.9) * m.px * 0.018);
      ctx.scale(s, s);
      ctx.fillText(e, 0, 0);
      ctx.restore();
    });
  },
  icon(ctx, it, t, theme) {
    const { m } = it;
    setFont(ctx, 400, m.px, FONT.icon);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = colour(theme, it.color ?? "blue");
    ctx.translate(0, Math.sin(t * 2.2) * m.px * 0.02);
    ctx.fillText(it.name, 0, 0);
  },
  math(ctx, it, t, theme) {
    const { m } = it;
    ctx.translate(-it.w / 2, 0);
    m.stages.forEach((stage, si) => {
      const t0 = it.stageT?.[si] ?? (si === 0 ? it.t0 : it.t0 + si * 0.7);
      const a = t - t0;
      if (a < 0) return;
      const p = ease.out(clamp01(a / 0.55));
      ctx.save();
      ctx.beginPath();
      const pad = m.fs * 0.2;
      ctx.rect(stage.x0 - pad, -it.h, (stage.x1 - stage.x0 + pad * 2) * p + 1, it.h * 2);
      ctx.clip();
      ctx.globalAlpha *= clamp01(a / 0.12);
      ctx.translate(0, (1 - p) * m.fs * 0.1);
      stage.boxes.forEach((box) => paintMathToken(ctx, box, m, theme));
      ctx.restore();
    });
  },
  pie(ctx, it, t, theme) {
    const { r } = it.m;
    const d = Math.max(1, it.d ?? 4);
    const n = it.n ?? 0;
    const a = clamp01((t - it.t0 - 0.25) / 0.7);
    const fill = a * n;
    ctx.lineWidth = r * 0.06;
    ctx.strokeStyle = theme.ink;
    ctx.lineJoin = "round";
    for (let i = 0; i < d; i++) {
      const from = -Math.PI / 2 + (i / d) * Math.PI * 2;
      const to = -Math.PI / 2 + ((i + 1) / d) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, r, from, to);
      ctx.closePath();
      ctx.fillStyle = theme.pieEmpty;
      ctx.fill();
      const part = clamp01(fill - i);
      if (part > 0) {
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, r, from, from + (to - from) * part);
        ctx.closePath();
        ctx.fillStyle = colour(theme, it.color ?? "pie");
        ctx.fill();
      }
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, r, from, to);
      ctx.closePath();
      ctx.stroke();
    }
  },
  bar(ctx, it, t, theme) {
    const { bw } = it.m;
    const bh = it.h;
    const d = Math.max(1, it.d ?? 4);
    const n = it.n ?? 0;
    const fill = clamp01((t - it.t0 - 0.25) / 0.7) * n;
    ctx.lineWidth = bh * 0.07;
    ctx.strokeStyle = theme.ink;
    ctx.lineJoin = "round";
    for (let i = 0; i < d; i++) {
      const x = -bw / 2 + (bw / d) * i;
      ctx.fillStyle = theme.pieEmpty;
      ctx.fillRect(x, -bh / 2, bw / d, bh);
      const part = clamp01(fill - i);
      if (part > 0) {
        ctx.fillStyle = colour(theme, it.color ?? "pie");
        ctx.fillRect(x, -bh / 2, (bw / d) * part, bh);
      }
      ctx.strokeRect(x, -bh / 2, bw / d, bh);
    }
  },
  numberline(ctx, it, t, theme, look) {
    const { nw } = it.m;
    const k = it.k;
    const from = it.from ?? 0;
    const to = it.to ?? 1;
    const ticks = it.ticks ?? 4;
    ctx.strokeStyle = theme.ink;
    ctx.lineWidth = 7 * k;
    ctx.lineCap = "round";
    const grow = ease.out(clamp01((t - it.t0) / 0.6));
    ctx.beginPath();
    ctx.moveTo(-nw / 2, 0);
    ctx.lineTo(-nw / 2 + nw * grow, 0);
    ctx.stroke();
    setFont(ctx, 800, 54 * k, FONT.math);
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    for (let i = 0; i <= ticks; i++) {
      if (i / ticks > grow + 0.001) break;
      const x = -nw / 2 + (nw / ticks) * i;
      ctx.beginPath();
      ctx.moveTo(x, -22 * k);
      ctx.lineTo(x, 22 * k);
      ctx.stroke();
      const value = from + ((to - from) * i) / ticks;
      ctx.fillStyle = theme.ink;
      ctx.fillText(it.labels?.[i] ?? String(Math.round(value * 100) / 100), x, 38 * k);
    }
    for (const point of it.points ?? []) {
      const a = clamp01((t - it.t0 - 0.7 - (point.delay ?? 0)) / 0.4);
      if (a <= 0) continue;
      const x = -nw / 2 + nw * ((point.at - from) / (to - from));
      const y = -ease.back(a) * 62 * k + 62 * k - 62 * k;
      ctx.fillStyle = colour(theme, point.color ?? "red");
      ctx.beginPath();
      ctx.arc(x, 0, 20 * k * ease.back(a), 0, Math.PI * 2);
      ctx.fill();
      if (point.label) {
        setFont(ctx, 800, 56 * k, FONT.math);
        ctx.textBaseline = "alphabetic";
        ctx.fillText(point.label, x, -48 * k + y * 0);
      }
    }
  },
};

function paintMathToken(ctx, box, m, theme) {
  const { token } = box;
  const fs = m.fs;
  const ink = colour(theme, token.color ?? "blue");
  ctx.fillStyle = ink;
  ctx.strokeStyle = ink;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const cx = box.x + box.w / 2;
  if (token.k === "txt") {
    setFont(ctx, 800, fs, FONT.math);
    ctx.fillText(token.text, cx, fs * 0.04);
  } else if (token.k === "frac") {
    const ff = m.fracFs;
    setFont(ctx, 800, ff, FONT.math);
    const fx = box.x + (token.wholeW ?? 0) + token.fw / 2;
    if (token.whole) {
      ctx.fillText(token.whole, box.x + (token.wholeW - ff * 0.2) / 2, ff * 0.04);
    }
    ctx.fillText(token.num, fx, -ff * 0.62);
    ctx.fillText(token.den, fx, ff * 0.66);
    ctx.lineWidth = ff * 0.075;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(fx - token.fw / 2, 0);
    ctx.lineTo(fx + token.fw / 2, 0);
    ctx.stroke();
  } else if (token.k === "blank") {
    ctx.lineWidth = fs * 0.07;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(box.x + fs * 0.05, 0);
    ctx.lineTo(box.x + box.w - fs * 0.05, 0);
    ctx.stroke();
  } else if (token.k === "pow") {
    ctx.textAlign = "left";
    let x = box.x;
    token.parts.forEach((part, i) => {
      setFont(ctx, 800, part.sup ? fs * 0.55 : fs, FONT.math);
      ctx.fillText(part.s, x + (part.sup ? fs * 0.04 : 0), part.sup ? -fs * 0.36 : fs * 0.04);
      x += token.widths[i];
    });
  }
}

// ---------- marks: circle, highlight, underline, cancel, arrow ----------
function drawMark(ctx, mk, t, theme, back) {
  const isBack = mk.kind === "highlight";
  if (isBack !== back || !mk.rect || t < mk.t0 || t > mk.t1) return;
  const S = mk.S;
  const a = t - mk.t0;
  const r = mk.rect;
  const pad = (mk.pad ?? 0.2) * Math.max(Math.min(r.h, r.w), 60 * S);
  const colourName = mk.color ?? (mk.kind === "cancel" ? "red" : mk.kind === "highlight" ? "yellow" : "circle");
  const c = colour(theme, colourName);
  const pulse = 1 + Math.sin(t * 5) * 0.012;
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = c;
  ctx.fillStyle = c;
  const cx = r.x + r.w / 2;
  const cy = r.y + r.h / 2;
  if (mk.kind === "circle") {
    const p = ease.out(clamp01(a / 0.55));
    ctx.lineWidth = Math.max(5, 9 * S);
    ctx.beginPath();
    ctx.ellipse(cx, cy, (r.w / 2 + pad) * pulse * 1.05, (r.h / 2 + pad * 0.8) * pulse, -0.04, -Math.PI * 0.6, -Math.PI * 0.6 + Math.PI * 2 * 1.02 * p);
    ctx.stroke();
  } else if (mk.kind === "highlight") {
    const p = ease.out(clamp01(a / 0.45));
    ctx.globalAlpha = 0.92;
    ctx.beginPath();
    ctx.roundRect(r.x - pad, r.y - pad * 0.5, (r.w + pad * 2) * p, r.h + pad, pad * 0.6);
    ctx.fill();
  } else if (mk.kind === "underline") {
    const p = ease.out(clamp01(a / 0.45));
    ctx.lineWidth = Math.max(6, 10 * S);
    const y = r.y + r.h + pad * 0.6;
    ctx.beginPath();
    ctx.moveTo(r.x - pad * 0.4, y);
    ctx.lineTo(r.x - pad * 0.4 + (r.w + pad * 0.8) * p, y);
    ctx.stroke();
  } else if (mk.kind === "cancel") {
    const p = ease.out(clamp01(a / 0.4));
    ctx.lineWidth = Math.max(7, 12 * S);
    ctx.beginPath();
    ctx.moveTo(r.x - pad * 0.3, r.y + r.h + pad * 0.3);
    ctx.lineTo(r.x - pad * 0.3 + (r.w + pad * 0.6) * p, r.y + r.h + pad * 0.3 - (r.h + pad * 0.6) * p);
    ctx.stroke();
  } else if (mk.kind === "arrow") {
    const p = ease.out(clamp01(a / 0.45));
    const dir = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] }[mk.dir ?? "left"];
    const reach = (Math.abs(dir[0]) ? r.w / 2 : r.h / 2) + pad * 1.2;
    const len = 130 * S * p;
    const tipX = cx + dir[0] * reach;
    const tipY = cy + dir[1] * reach;
    const tailX = tipX + dir[0] * len;
    const tailY = tipY + dir[1] * len;
    ctx.lineWidth = Math.max(7, 12 * S);
    ctx.beginPath();
    ctx.moveTo(tailX, tailY);
    ctx.lineTo(tipX, tipY);
    ctx.stroke();
    const ang = Math.atan2(tipY - tailY, tipX - tailX);
    const head = 36 * S;
    ctx.beginPath();
    ctx.moveTo(tipX, tipY);
    ctx.lineTo(tipX - Math.cos(ang - 0.5) * head, tipY - Math.sin(ang - 0.5) * head);
    ctx.moveTo(tipX, tipY);
    ctx.lineTo(tipX - Math.cos(ang + 0.5) * head, tipY - Math.sin(ang + 0.5) * head);
    ctx.stroke();
  }
  ctx.restore();
}

const DEFAULT_ENTER = { title: "pop", text: "rise", label: "rise", emoji: "none", icon: "pop", math: "none", pie: "pop", bar: "pop", numberline: "fade" };

function drawPage(ctx, page, t, theme, look, S) {
  page.overlays.forEach((mk) => mk.t === "mark" && drawMark(ctx, mk, t, theme, true));
  for (const it of page.placed) {
    ctx.save();
    ctx.translate(it.cx, it.cy);
    const kind = it.anim ?? DEFAULT_ENTER[it.t] ?? "fade";
    const alpha = enter(ctx, it, t, kind, it.k);
    if (alpha > 0) {
      ctx.globalAlpha *= alpha;
      painters[it.t](ctx, it, t, theme, look);
    }
    ctx.restore();
  }
  page.overlays.forEach((mk) => mk.t === "mark" && drawMark(ctx, mk, t, theme, false));
  for (const b of page.overlays.filter((o) => o.t === "badge")) {
    ctx.save();
    ctx.translate(b.cx, b.cy);
    const alpha = enter(ctx, b, t, "pop", S);
    if (alpha > 0) {
      ctx.globalAlpha *= alpha;
      setFont(ctx, 700, b.px, FONT.display);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.lineJoin = "round";
      ctx.lineWidth = b.px * 0.12;
      ctx.strokeStyle = theme.stroke;
      ctx.strokeText(b.text, 0, 0);
      ctx.fillStyle = colour(theme, b.color ?? "blue");
      ctx.fillText(b.text, 0, 0);
    }
    ctx.restore();
  }
}

/** Draws the whole frame at time t. `laid` comes from layout(). */
export function drawScene(ctx, laid, t, look) {
  const { w, h, S } = laid;
  const theme = resolveTheme(look);
  ctx.save();
  background(ctx, w, h, t, theme, S, look);
  const last = laid.pages.length - 1;
  laid.pages.forEach((page, i) => {
    if (t < page.start || (t >= page.end && i !== last)) return;
    const aIn = ease.inOut(clamp01((t - page.start) / 0.4));
    const aOut = i === last ? 1 : 1 - ease.inOut(clamp01((t - (page.end - 0.42)) / 0.42));
    const alpha = aIn * aOut;
    if (alpha <= 0.002) return;
    ctx.save();
    ctx.globalAlpha = alpha;
    const blur = (1 - aIn) * 12 * S + (1 - aOut) * 14 * S;
    if (blur > 0.4) ctx.filter = `blur(${blur.toFixed(1)}px)`;
    const scale = 0.965 + 0.035 * aIn + (1 - aOut) * 0.03;
    ctx.translate(w / 2, h / 2);
    ctx.scale(scale, scale);
    ctx.translate(-w / 2, -h / 2);
    drawPage(ctx, page, t, theme, look, S);
    ctx.restore();
  });
  ctx.restore();
}
