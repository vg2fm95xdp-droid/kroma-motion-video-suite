# Kroma Motion — Pro iPhone Video Suite (PWA)

**Kroma Motion** is a complete, mobile-first professional video editing suite built for **iPhone** (installable directly from Safari via **Add to Home Screen** with zero Mac or Xcode required) and desktop browsers. All video editing, color grading, artistic sketch/anime shaders, audio mixing, and GIF encoding run **100% client-side** with non-destructive edit recipes and instant privacy.

![Kroma Motion Icon](./public/icons/icon-192.png)

## Core Features

1. **Multi-Clip NLE Video Editing (`Edit` → `Clip`, `Color`, `Audio`, `Titles`)**
   - **Timeline Editing**: Import real iPhone `.mov`/`.mp4`/`.webm` clips (or start immediately with 3 built-in animated 60fps cinema demo scenes: `Golden Coast`, `Tokyo Rain`, and `Editorial Studio`). Trim In/Out, **Split at Playhead**, duplicate, reorder, remove, playback speed (`0.25×`–`4×`), **Reverse Playback**, and clip-to-clip **Transitions** (`Cut`, `Dissolve`, `Dip to Black`, `Dip to White`, `Wipe`).
   - **Primary Color Grade**: Exposure (EV), Contrast, Highlights, Shadows, Whites, Blacks, Skin-Safe Vibrance, Saturation, Clarity, Unsharp-Mask Sharpen, Vignette, one-tap **Auto-Color**, and interactive monotone-cubic **Tone Curves** (`RGB`, `Red`, `Green`, `Blue`) with presets (`Film S`, `Matte Lift`, `High Key`, `Moody Low`, `Hard Punch`).
   - **Frame & Geometry**: Aspect Ratio Crop (`Original`, `16:9`, `9:16`, `1:1`, `4:5`, `2.39:1`), Zoom, Pan X/Y, Straighten with auto-zoom corner protection, Rotate 90°, and Flip H/V.
   - **Master Audio & 3-Band EQ**: Master Volume (0–150%), Mute, Fade-In / Fade-Out envelopes, 120 Hz Low Shelf, 1.8 kHz Presence, 8 kHz Air/Treble, **Voice Clarity** (95 Hz High-Pass Filter), and real-time VU metering.
   - **Titles & Timecode**: `Minimal`, `Lower Third`, `Subtitle`, `VHS Stamp`, and optional **SMPTE Timecode Burn-In** (`HH:MM:SS:FF`) with position, font, scale, opacity, and start/end timing controls.

2. **28 Curated Film & Cinema Filters (`Filters`)**
   - Categories: **Cinema** (`Teal & Orange`, `Neo Noir`, `Nordic Mist`, `Desert Amber`, `Emerald Hour`, `Tokyo Neon`), **Film Stock** (`Portra 400`, `CineStill 800T`, `Gold 200`, `Velvia 50`, `Ektachrome`, `Kodachrome 64`), **Editorial**, **Retro** (`Super 8`, `VHS 1994`, `Instant 600`, `Bleach Bypass`, `Archival Sepia`), and **B&W** (`Ilford HP5`, `Tri-X 400`, `Silver Gelatin`, `Noir 35mm`, `Selenium Tone`, `Cyanotype`).
   - Live miniature preview thumbnails rendered from your active clip, adjustable **LUT Intensity**, Favorites ⭐, and persistent **My LUTs** saved locally on your device.

3. **Light Room, Color Temperature & Moving Textures (`Light`)**
   - Calibrated blackbody **Kelvin Temperature** (`2000K–10000K`) & **Green/Magenta Tint** slider with quick lighting presets (`Candle`, `Tungsten`, `Golden`, `Daylight`, `Cloudy`, `Shade`).
   - Interactive **White Balance Eyedropper (`WB Picker`)** — tap any gray/white area on the video monitor to calibrate.
   - **Directional Studio Relight** (`Golden Rim`, `Studio Key`, `Anamorphic`, `Window Beam`, `Neon Dual`, `Spotlight`) with an interactive 2D XY touch pad, intensity, warmth, and spread controls.
   - **3-Way Split Toning** (`Shadows`, `Midtones`, `Highlights` hue/saturation + zone balance).
   - **Animated Light Leaks** (`Prism Amber`, `Edge Burn`, `Sunburst`, `Blue Flare`, `Crimson`), **Optical Halation Glow**, and **Chromatic Aberration**.
   - **Moving 35mm Film Grain**, **Dust & Micro-Scratches**, and **Procedural Textures** (`VHS Scan`, `Cotton Paper`, `Canvas`, `Edge Frost`, `2.39:1 Bars`, `1.85:1 Bars`) with blend modes (`Overlay`, `Soft Light`, `Screen`, `Multiply`).

4. **Pencil Sketch & Anime Video Studio (`Art`)**
   - **8 real-time artistic video transformations**: `Graphite Pencil`, `Charcoal`, `Color Pencil`, `Anime Cel`, `Manga Tone`, `Comic Pop`, `Watercolor`, and `Blueprint`.
   - Controls for Effect Blend, Ink/Line Weight, Hatching & Detail, Paper Tooth Texture, Cel Color Levels, and **Hand-Drawn Frame Boil** (`Off`, `12 fps`, `8 fps`) so sketches animate with authentic frame-to-frame line shimmer.
   - One-tap **Create Animated Sketch / Anime GIF** bridge into the GIF Studio.

5. **Video → Animated GIF Studio (`GIF`)**
   - Client-side **GIF89a** encoding powered by `gifenc` with **all active Color, Filter, Light Room, Pencil/Anime Art, and Title effects baked in**.
   - Trim Start/End range, playback directions (**Forward**, **Reverse**, **Boomerang**), FPS (`6/10/12/15`), width (`240/320/420/480px`), speed (`0.5×`–`2×`), palette depth (`64/128/256`), and infinite loop toggle.
   - Live animated preview showing dimensions, frame count, loop duration, and file size with Save, iOS Share, and Email GIF actions.

6. **Export & Native iPhone Email Studio (`Share`)**
   - **Video Export**: Auto-negotiates iOS-native **MP4 (H.264)** when supported (falling back cleanly to **WebM VP9/VP8**), with `HD Master`, `720p Balanced`, and `480p Email Compact` presets, `24/30/60 fps`, optional graded audio mix, live progress, cancel control, and one-tap **Grab Current Frame (PNG)**.
   - **Email Studio**: Choose Video Cut or Animated GIF attachment, smart **20 MB email attachment size advisor**, quick message templates (`Client Cut`, `GIF Teaser`, `Pencil / Anime Reel`), recent recipients history, and optional technical edit specs footer.
   - Direct **Attach & Share to Mail / Gmail (iOS)** via the native Web Share API, plus **Apple Mail Draft** (`mailto:`), **Gmail Compose**, and copy-to-clipboard shortcuts.

7. **Bonus Pro Filmmaking Tools**
   - **Live RGB + Luma Scopes & Clipping Warnings** (`BLK%` / `WHT%`) + full **Luma Waveform Monitor** inside the Media Specs inspector.
   - **Before / After Split Wipe**, press-and-hold **Peek Original**, and **Rule-of-Thirds / Safe Margin Guides**.
   - **40-Step Undo / Redo** & persistent favorites/custom LUTs/recent email recipients.
   - **Cinema Camera Capture** dialog (`getUserMedia` rear/front flip + native iPhone Camera fallback).

## Install on iPhone (Safari PWA)

1. Open **[https://vg2fm95xdp-droid.github.io/kroma-motion-video-suite/](https://vg2fm95xdp-droid.github.io/kroma-motion-video-suite/)** in **Safari** on iPhone.
2. Tap the **Share** button at the bottom of Safari.
3. Choose **Add to Home Screen** and confirm **Add**.
4. Launch **Kroma Motion** from your Home Screen for full-screen video editing, offline support, and native Mail/Gmail sharing.

## Local Development & Verification

```bash
# Install dependencies (Bun or npm)
bun install

# Start Vite dev server
bun run dev

# Run unit tests (color math, timeline math, 8 Art shaders, GIF89a, email helpers)
bun run test

# Type-check and build production bundle
bun run build

# Serve production bundle (Express on PORT=8080)
npm start
```

## Architecture

```text
src/
├── types/studio.ts              # Complete video NLE domain schema
├── data/presets.ts              # 28 filters, 3 demo clips, curve/Kelvin/email presets
├── engine/
│   ├── colorMath.ts             # Blackbody Kelvin, monotone cubic LUTs, WB picker, auto-color, SMPTE
│   ├── timelineMath.ts          # Trim clamping, speed/reverse resolution, clip splitting, transitions
│   ├── demoVideoGenerator.ts    # 3 animated Canvas 2D cinema demo scenes
│   ├── videoPipeline.ts         # Non-destructive renderer, 8 Art modes, Light Room, titles, scopes
│   ├── audioEngine.ts           # Web Audio 3-band EQ, Voice Clarity, fades, VU meter, stream capture
│   ├── videoExporter.ts         # MP4/WebM MediaRecorder exporter + PNG still frame grab
│   ├── gifEngine.ts             # GIF89a encoder + forward/reverse/boomerang modes
│   ├── emailShare.ts            # iOS Share Sheet, mailto, Gmail Compose, 20 MB advisor
│   └── __tests__/videoEngine.test.ts
├── hooks/useStudioState.ts      # Timeline, 40-step undo/redo, playback loop, localStorage persistence
├── styles/                      # Handcrafted obsidian darkroom Vanilla CSS (tokens, layout, components)
└── components/                  # TopBar, VideoMonitor, TimelineStrip, 5 Panels, 3 Accessible Dialogs
```

## License

MIT
