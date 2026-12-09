// Runs Kokoro off the main thread. The model (~90 MB) downloads on first use, then the browser caches it.
const LIBRARY = "https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/dist/kokoro.web.js";
const MODEL = "onnx-community/Kokoro-82M-v1.0-ONNX";
let engine = null;

function load(id) {
  engine ??= (async () => {
    let KokoroTTS;
    try {
      ({ KokoroTTS } = await import(LIBRARY));
    } catch (error) {
      throw new Error(`Could not load the Kokoro library from cdn.jsdelivr.net (${error.message}). Check your internet connection or any content blocker, then try again.`);
    }
    try {
      return await KokoroTTS.from_pretrained(MODEL, {
        dtype: "q8",
        device: "wasm",
        progress_callback: (event) => {
          if (event.status === "progress" && event.file?.endsWith(".onnx")) {
            self.postMessage({ id, step: `Downloading Kokoro voice model… ${Math.round(event.progress ?? 0)}%` });
          }
        },
      });
    } catch (error) {
      throw new Error(`Could not download the Kokoro model from huggingface.co (${error.message}). Check your internet connection, VPN or firewall, then try again.`);
    }
  })().catch((error) => {
    engine = null;
    throw error;
  });
  return engine;
}

self.onmessage = async ({ data: { id, pieces, voice, speed } }) => {
  try {
    const model = await load(id);
    const audio = [];
    let rate = 24000;
    for (let i = 0; i < pieces.length; i++) {
      self.postMessage({ id, step: `Speaking ${i + 1}/${pieces.length}…`, progress: i / pieces.length });
      const result = await model.generate(pieces[i], { voice, speed });
      rate = result.sampling_rate;
      audio.push(result.audio);
    }
    self.postMessage({ id, done: true, audio, rate });
  } catch (error) {
    self.postMessage({ id, error: error.message ?? String(error) });
  }
};
