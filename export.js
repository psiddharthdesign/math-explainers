// Offline MP4 export: every frame is drawn at the exact size, encoded with WebCodecs (via mediabunny), voice muxed in.
import {
  AudioBufferSource,
  BufferTarget,
  CanvasSource,
  getFirstEncodableAudioCodec,
  getFirstEncodableVideoCodec,
  Mp4OutputFormat,
  Output,
  QUALITY_HIGH,
} from "./vendor/mediabunny.mjs";

export const SIZES = [
  { id: "uhd-h", label: "3840×2160 · 16:9", width: 3840, height: 2160 },
  { id: "hd-h", label: "1920×1080 · 16:9", width: 1920, height: 1080 },
  { id: "hd-v", label: "1080×1920 · 9:16", width: 1080, height: 1920 },
  { id: "uhd-v", label: "2160×3840 · 9:16", width: 2160, height: 3840 },
];

function browserDownload(blob, name) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 4000);
}

/** Saves into the server's export folder and returns the path; falls back to a browser download. */
export async function saveExport(blob, name) {
  let response;
  try {
    response = await fetch(`/save?${new URLSearchParams({ name })}`, { method: "POST", headers: { "X-Local": "1" }, body: blob });
  } catch {
    response = null;
  }
  if (!response || [404, 405, 501].includes(response.status)) {
    browserDownload(blob, `${name}.mp4`);
    return null;
  }
  const data = await response.json();
  if (!response.ok) throw new Error(data.error);
  return data.path;
}

/** drawFrame(i) must paint frame i onto `canvas`. Returns an MP4 Blob. */
export async function encodeVideo({ canvas, drawFrame, frameCount, fps, audio, onProgress, signal }) {
  const size = { width: canvas.width, height: canvas.height };
  const codec = await getFirstEncodableVideoCodec(["avc", "hevc", "vp9", "av1"], size);
  if (!codec) throw new Error(`This browser can't encode ${size.width}×${size.height}. Use Chrome, or pick a smaller size.`);
  const target = new BufferTarget();
  const output = new Output({ format: new Mp4OutputFormat(), target });
  const video = new CanvasSource(canvas, { codec, bitrate: QUALITY_HIGH });
  output.addVideoTrack(video, { frameRate: fps });
  let sound = null;
  if (audio) {
    const audioCodec = await getFirstEncodableAudioCodec(["aac", "opus"], { numberOfChannels: audio.numberOfChannels, sampleRate: audio.sampleRate });
    if (audioCodec) {
      sound = new AudioBufferSource({ codec: audioCodec, bitrate: QUALITY_HIGH });
      output.addAudioTrack(sound);
    }
  }
  await output.start();
  if (sound) await sound.add(audio);
  for (let i = 0; i < frameCount; i++) {
    if (signal.aborted) {
      await output.cancel();
      return null;
    }
    await drawFrame(i);
    await video.add(i / fps, 1 / fps);
    onProgress((i + 1) / frameCount);
    if (i % 8 === 0) await new Promise((r) => setTimeout(r)); // keep the page responsive
  }
  await output.finalize();
  return { blob: new Blob([target.buffer], { type: "video/mp4" }), hasAudio: Boolean(sound), codec };
}
