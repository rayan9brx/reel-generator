# reel-generator

Remotion (TypeScript) project that turns small JSON scripts into 9:16 TikTok videos (1080×1920, 30 fps).

## Setup

Requires Node 22.18+ (the render script runs as plain `.ts` through Node's built-in type stripping).

```sh
npm install
```

## Usage

1. Put your screen recording in `public/clips/`, e.g. `public/clips/06.mp4`.
2. Add a script to `scripts/`, e.g. `scripts/06.json`:

   ```json
   {
     "id": "06",
     "hook": "Passt dieser Lebenslauf zu dieser Stelle?",
     "lines": ["Lebenslauf hochladen", "Stellenanzeige einfügen"],
     "screenClip": "clips/06.mp4",
     "durationSec": 30
   }
   ```

   `screenClip` is a path relative to `public/`.

3. Render every script in `scripts/` to `out/<id>.mp4`:

   ```sh
   npm run render
   ```

`npm run dev` opens Remotion Studio for a live preview (it uses the default props in `src/Root.tsx`).

## Timeline

| Time                     | Overlay (top third)          |
| ------------------------ | ---------------------------- |
| 0 – 2 s                  | `hook`                       |
| 2 s – (duration − 2 s)   | each of `lines`, split evenly |
| last 2 s                 | `Link in Bio · rezumo.eu`    |

The clip fills the frame (`object-fit: cover`) and is muted. The clip isn't looped, so make it at least `durationSec` long.

## Files

- `src/Reel.tsx`: the composition
- `src/Root.tsx`: registers the `Reel` composition; length comes from `durationSec`
- `render.ts`: bundles once, renders each JSON in `scripts/`
- `public/clips/06.mp4`: a placeholder test clip (color cycle with frame numbers). Replace it with the real recording.

## Web app

Generates a reel from a plain-text description.

1. Copy `.env.example` to `.env` and set `ANTHROPIC_API_KEY`.
2. Start frontend and backend together:

   ```sh
   npm run app
   ```

3. Open http://localhost:3000. Enter a description, pick a language, optionally upload a screen clip, then click **Generate**.

How it works:

- **Frontend** (`web/`, Vite + React, port 3000) proxies `/api` and `/out` to the backend.
- **Backend** (`server/`, Express, port 3001, localhost only):
  - Bundles the Remotion project once at startup.
  - `POST /api/generate` takes multipart form data (`description`, `language` = `de`|`en`, optional `clip` file) and returns `{ id }`.
  - Claude (`claude-sonnet-5-5`, structured output) turns the description into the script JSON: hook, 3–7 lines, 20–45 s. The prompt forbids invented numbers and guarantees.
  - Renders run one at a time to `out/<id>.mp4`. The generated script is saved next to it as `out/<id>.json`.
  - `GET /api/jobs/:id` returns `{ status, progress, script, videoUrl, error }`. `status` is one of `queued`, `scripting`, `rendering`, `done` or `error`.
- Uploaded clips go to `uploads/`. Without a clip, the reel uses an animated gradient background with more animated text.

Jobs live in memory, so restarting the server forgets them (finished files stay in `out/`). Voice-over (TTS), captions and zooms are not implemented yet.
