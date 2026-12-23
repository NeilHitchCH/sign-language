# ASL Sign Studio

A lightweight, mobile-first American Sign Language (ASL) web app built for Render's free tier (Node.js + Express, zero GPU required).

## Features

### 1. Text → ASL (Real Video Clip Dictionary + Fingerspelling Fallback)
- **650 verified ASL MP4 video clips** indexed from the WLASL v0.3 dataset (SpreadTheSign, Start ASL, and ASLdeafined), all verified HTTP 200 `video/mp4` for direct HTML5 playback on iPhone Safari and desktop Chrome.
- **Smart tokenization**: matches multi-word phrases (e.g. `thank you`), handles plurals and common English inflections (`books` → `book`, `eating` → `eat`), and automatically falls back to animated **illustrated ASL fingerspelling SVG hand cards** (A–Z, 0–9) for names or unlisted words.
- **Full playback controls**: Play/Pause, Prev/Next, Speed (0.5×, 0.75×, 1×), Loop, clickable word sequence strip, and a searchable/browsable **Dictionary** tab.

### 2. Live Read (Video → Text, Free Browser Mode)
- Runs **MediaPipe Hands** directly in the browser on live camera (front/back toggle) or an uploaded video file (MP4/WebM/MOV) — no server GPU or API key needed.
- Geometric + motion-aware classifier for **A–Z fingerspelling** and starter everyday ASL signs (`HELLO`, `THANK YOU`, `YES`, `NO`, `PLEASE`, `I LOVE YOU`, `STOP`, `OK/F`, `GOOD`).
- Hold-to-commit progress ring to prevent jitter, toggleable hand-skeleton overlay, confidence readout, and **Space / Backspace / Clear / Speak (Web Speech API) / Sign Back** controls.

### 3. Analyze Clip (Optional Cloud Vision API Mode)
- Upload a video clip or record one in the browser; extracts 6–12 evenly spaced JPEG keyframes client-side and sends them to `POST /api/analyze-clip`.
- Supports **Google Gemini** (`gemini-2.5-flash`), **OpenAI** (`gpt-4o-mini`), and **xAI Grok** (`grok-2-vision-latest`).
- Supply your API key in the in-app **Settings** modal (stored only in `localStorage` and sent per-request via header — never logged or saved on the server) or via Render environment variables (`GEMINI_API_KEY`, `OPENAI_API_KEY`, `XAI_API_KEY`).

## Running Locally

```bash
npm install
npm start
# Open http://localhost:8788
```

Run tests:

```bash
npm test
```

## Deploying to Render (Free Tier, Frankfurt)

This repository includes a `render.yaml` Blueprint configured for Render's free tier in the **Frankfurt** region:
1. In the Render Dashboard, click **New + → Blueprint** (or **Web Service**) and connect `NeilHitchCH/sign-language`.
2. Render reads `render.yaml` automatically (`npm install`, `npm start`, health check `/healthz`).
3. Optionally add `GEMINI_API_KEY`, `OPENAI_API_KEY`, or `XAI_API_KEY` in Render's Environment tab (or leave blank and enter keys in the browser Settings modal).

## Attribution & Licensing
- Video clip URLs are indexed from the [WLASL v0.3](https://github.com/dxli94/WLASL) dataset and stream directly from their educational dictionary hosts (SpreadTheSign, Start ASL, and ASLdeafined), with per-clip attribution shown in the player.
- App code is MIT licensed.
