// Google Fonts for canvas text, plus text-based icons (Material Symbols) and Android emoji (Noto Color Emoji).
const loaded = new Map();

function addStylesheet(href) {
  return new Promise((resolve) => {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = href;
    link.onload = () => resolve(true);
    link.onerror = () => resolve(false); // offline: the canvas falls back to system fonts
    document.head.append(link);
  });
}

/** Loads a Google font family at the given weights so canvas text can use it. */
export function loadGoogleFont(family, weights = [400, 700]) {
  const key = `${family}:${weights.join(",")}`;
  if (!loaded.has(key)) {
    const spec = [...new Set(weights)].sort((a, b) => a - b).join(";");
    const url = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(family).replace(/%20/g, "+")}:wght@${spec}&display=swap`;
    loaded.set(
      key,
      addStylesheet(url).then(async (ok) => {
        if (ok) await Promise.all(weights.map((w) => document.fonts.load(`${w} 40px "${family}"`, "Aa0123456789")));
        return ok;
      }),
    );
  }
  return loaded.get(key);
}

let baseReady = null;
/** Everything the scenes draw with. Safe to call repeatedly. */
export function loadSceneFonts() {
  baseReady ??= Promise.all([
    loadGoogleFont("Fredoka", [500, 600, 700]),
    loadGoogleFont("Nunito", [800, 900]),
    loadGoogleFont("EB Garamond", [500, 600]),
    addStylesheet("https://fonts.googleapis.com/css2?family=Material+Symbols+Rounded:opsz,wght,FILL,GRAD@24,400,0,0&display=block"),
    addStylesheet("https://fonts.googleapis.com/css2?family=Noto+Color+Emoji&display=swap"),
  ]).then(() => true);
  return baseReady;
}

/** Makes sure the exact emoji and icon names a storyboard uses are loaded before drawing. */
export async function loadGlyphs(storyboard, look) {
  await loadSceneFonts();
  const emoji = new Set();
  const icons = new Set();
  for (const scene of storyboard.scenes)
    for (const beat of scene.beats)
      for (const item of beat.show) {
        if (item.t === "emoji") emoji.add(item.e ?? item.emojis ?? "");
        if (item.t === "icon") icons.add(item.name);
      }
  const jobs = [];
  if (emoji.size && look.emoji !== "apple") jobs.push(document.fonts.load('64px "Noto Color Emoji"', [...emoji].join("")));
  if (icons.size) jobs.push(document.fonts.load('64px "Material Symbols Rounded"', [...icons].join(" ")));
  await Promise.all(jobs);
}
