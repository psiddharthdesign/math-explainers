---
name: math-explainer-export
description: Export and quality rules for the Math Explainer app - the four sizes (3840x2160, 1920x1080, 1080x1920, 2160x3840), with and without subtitles, MP4 H.264 with AAC voice, frame rates, file naming, where files are saved, how to verify an export with ffprobe, and troubleshooting. Use when exporting videos, checking a render, changing the export folder, or debugging a failed or silent export.
---

# Math Explainer: export

Frames are drawn offline at the exact output size (the same `drawScene` + `drawCaptions` the preview uses), encoded with WebCodecs through mediabunny, and the voice track is muxed in. No ffmpeg is needed for export; the server only saves the file.

## Matrix

| Id | Size | Shape |
|---|---|---|
| `uhd-h` | 3840×2160 | 16:9 landscape |
| `hd-h` | 1920×1080 | 16:9 landscape |
| `hd-v` | 1080×1920 | 9:16 portrait |
| `uhd-v` | 2160×3840 | 9:16 portrait |

Subtitles: **Both** (default) writes two files per size, **With** or **Without** writes one. Frame rate 24, 30 (default) or 60.
Layouts keep a bottom band free for subtitles even when they are off, so the two versions of a size are identical apart from the captions.

## Files

`<title-slug>_<width>x<height>_<subs|nosubs>.mp4` saved into the folder named in `math-explainer/export-folder.txt` (one absolute path). If that folder is missing (an unplugged drive) the server falls back to `~/Downloads` and never creates the folder. With the server offline the browser downloads the files instead. A name that already exists gets a time suffix; nothing is overwritten. Current setting: `~/Downloads/Math Explainer`.

## Quality notes

- Codec: first of `avc`, `hevc`, `vp9`, `av1` the browser can encode at that size; bitrate QUALITY_HIGH. Chrome on Apple Silicon encodes 4K H.264 in hardware.
- 4K files are built in memory (about 60-120 MB per minute at 30 fps). Export 4K one at a time for videos over 3 minutes, or choose fewer sizes.
- Export needs the voice generated first. Without it the export is silent and the page says so.
- Fonts (Fredoka, Nunito, EB Garamond, Material Symbols, Noto Color Emoji, and the caption font) are loaded before the first frame; export offline and they fall back to system fonts, so be online the first time.
- Apple emoji only render on Apple devices; for a look that matches everywhere choose the Android set.

## Verify an export

```bash
ffprobe -v error -show_entries stream=codec_name,width,height,r_frame_rate,duration,nb_frames -of compact file.mp4
ffmpeg -v error -y -ss 16 -i file.mp4 -frames:v 1 check.png      # look at one frame
ffmpeg -v error -i file.mp4 -f null -                              # decode the whole file; silence means OK
```
Expect: `h264`, the exact width and height, `30/1`, `nb_frames ≈ duration × fps`, and an `aac` stream when the voice was generated.

## Troubleshooting

| Symptom | Cause / fix |
|---|---|
| "This browser can't encode WxH" | Use Chrome/Edge (WebCodecs). Try a smaller size. |
| Export is silent | No voice yet or storyboard text changed since the voice: press Generate voice. |
| Fonts look plain | Offline on first run: connect, reload, export again. |
| Emoji boxes | Chosen set missing: switch Android/Apple in the Look tab. |
| "not enough disk space" | The export folder drive is full; the server keeps 700 MB spare. Change `export-folder.txt`. |
| Caption timing slightly off | Word times are estimated; shift the cue word or use `gap` (see voice-captions skill). |
