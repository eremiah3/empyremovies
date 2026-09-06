# ✅ DONE — Fix Playback Error & Broken Downloads

## Root Causes Found & Fixed

### 1. Videasy source decryption broken (Playback Error)
- **File**: `server/src/services/videasySourceService.ts`
- **Fix**: `new Array(61).fill(0)` → `new Array(61)` (sparse array). The PRNG uses `n in state` which always returns `true` for dense arrays, producing wrong keystream → `decryptSources` throws → `/api/stream/proxy/hls/*` 500 → "Playback Error"
- **Also**: `mediaType: 'Movie'` → `mediaType: opts.mediaType` (lowercase), matching the working request format

### 2. API port mismatch (ECONNREFUSED in dev)
- **File**: `vite.config.ts`
- **Fix**: Added `/api` proxy → `http://localhost:3001` so the frontend uses relative `/api` URLs regardless of backend port
- **Files updated**: `src/features/player/services/streamingService.ts`, `src/features/streaming/services/downloaderService.ts`, `src/features/streaming/components/InlinePlayer.tsx`, `src/features/admin/services/adminService.ts`

### 3. Server crash on failed segment fetch (unhandled Readable error)
- **File**: `server/src/routes/stream.ts`
- **Fix**: Added `body.on('error')` handler + `res.on('close') → body.destroy()` in `streamUpstream()`. Previously an aborted segment fetch emitted `error` on a `Readable` with no listener → whole Node process crashed → all subsequent requests got ECONNREFUSED.

### 4. Truncated FFmpeg stdout handler (downloads.ts)
- **File**: `server/src/routes/downloads.ts`
- **Fix**: Repaired a truncated `ffmpeg.stdout.on('data')` handler (dangling comment + missing `res.write`/callbacks) that was a syntax error preventing server startup.

### 5. Missing download sizes (MB/GB)
- **Files**: `src/features/movie-details/components/MovieDetailsPage.tsx`, `src/features/movie-details/components/TVDetailsPage.tsx`, `src/features/streaming/components/DownloadButton.tsx`, `src/features/streaming/services/downloaderService.ts`
- **Fix**: `estimateSizeBytes()` uses bitrate-based formula (1080p: 8Mbps+128kbps, 720p: 4Mbps+128kbps, 480p: 1.5Mbps+96kbps, 360p: 800kbps+64kbps); detail pages pass `runtimeMinutes`/`episodeRuntimeMinutes` from TMDB; DownloadButton forwards them → `formatFileSize()` displays real MB/GB

### 6. DASH player hook running on HLS streams (Playback Error)
- **Files**: `src/features/player/hooks/useDASHPlayer.ts`, `src/features/player/hooks/useHLSPlayer.ts`, `src/features/player/components/VideoPlayer.tsx`
- **Root cause**: Both `useHLSPlayer` and `useDASHPlayer` hooks ran unconditionally in `VideoPlayer.tsx`, regardless of the stream protocol. When playing an HLS stream (the most common case), `useDASHPlayer` also initialized dash.js with the HLS playlist URL. dash.js tried to parse the M3U8 playlist as a DASH MPD (XML) manifest, failed with a `manifestError`, and called `onError` → `setError()` → status became `'error'` → "Playback Error" overlay appeared — even though hls.js was playing the video correctly.
- **Fix**:
  - `useDASHPlayer.ts`: Added `protocol: StreamProtocol` parameter; added early return `if (protocol !== 'dash') return;` so dash.js only initializes for actual DASH streams. Added `protocol` to the `useEffect` dependency array.
  - `useHLSPlayer.ts`: Added early return `if (protocol === 'dash') return;` so hls.js doesn't try to parse DASH manifests as HLS.
  - `VideoPlayer.tsx`: Pass `protocol: streamProtocol` to `useDASHPlayer` so it knows which protocol to handle.

## Verification
- [x] Server TypeScript compiles clean (`npx tsc --noEmit` → exit 0)
- [x] Frontend TypeScript compiles clean (`npx tsc --noEmit -p tsconfig.app.json` → TSC_SUCCESS)
- [x] Frontend Vite build clean (8.12s, 0 errors)
- [x] `GET /api/health` → `{"status":"ok"}` (server running on port 3001)
- [x] `GET /api/stream/play/movie/550` → **proxied** HLS URL (`/api/stream/proxy/hls/movie/550`, 1080p, protocol: hls)
- [x] `GET /api/stream/proxy/hls/movie/550` → rewritten HLS playlist (HTTP 200) with proxied segment URLs
- [x] `GET /api/stream/proxy/seg/<base64url>.ts` → HTTP 200, `video/MP2T`, 655KB valid TS segment (proves CORS proxy works)
- [x] `GET /api/downloads/stream/movie/550?quality=360p&title=Fight+Club` → HTTP 200, `video/mp4`, 1.35MB valid MP4 (FFmpeg remux download works)
- [x] Download sizes: `estimateSizeBytes()` produces realistic MB/GB values for all 4 quality tiers
- [x] FFmpeg capture: proxy playlist rewrite (.jpg→.ts) so FFmpeg/hls.js accept the segments
- [x] Server crash fix: `body.on('error')` handler + `res.on('close') → body.destroy()` prevents Node crash on aborted streams
- [x] Port proxy: Vite dev server proxies `/api` → `http://localhost:3001`
- [x] Empty `href=""` warning: no matches found in `src/` (already resolved)
- [x] DASH/HLS player conflict: `useDASHPlayer` only initializes for `protocol === 'dash'`; `useHLSPlayer` skips DASH; `VideoPlayer` passes `streamProtocol` to both hooks

## Key Fix: Playback now uses the proxied HLS URL (CORS fix)
- **File**: `server/src/routes/stream.ts`
- **Fix**: `/api/stream/play/movie/:tmdbId` and `/api/stream/play/tv/:tmdbId/:season/:episode` now return the **proxied** playlist URL (`/api/stream/proxy/hls/...`) instead of the raw CDN HLS URL. The CDN blocks browser CORS requests (no `Access-Control-Allow-Origin` for `http://localhost:5173`), which caused hls.js to fail with "Playback Error". The proxy rewrites all segment/key URLs through our server (which sets `Access-Control-Allow-Origin: *`), so the browser can now load the playlist and every segment without CORS failures.

## Files Modified
1. `server/src/services/videasySourceService.ts` — sparse array + lowercase mediaType
2. `vite.config.ts` — `/api` proxy → `http://localhost:3001`
3. `src/features/player/services/streamingService.ts` — relative `/api` URLs
4. `src/features/streaming/services/downloaderService.ts` — relative `/api` + `estimateSizeBytes()`
5. `src/features/streaming/components/InlinePlayer.tsx` — preconnect fix
6. `src/features/admin/services/adminService.ts` — relative `/api` URLs
7. `server/src/routes/stream.ts` — error handler for Readable stream (crash fix)
8. `server/src/routes/downloads.ts` — repaired truncated FFmpeg handler
9. `server/src/services/videasyCaptureService.ts` — try/catch res.write
10. `server/src/services/cocoaCutService.ts` — try/catch res.write
11. `src/features/movie-details/components/MovieDetailsPage.tsx` — runtimeMinutes prop
12. `src/features/movie-details/components/TVDetailsPage.tsx` — episodeRuntimeMinutes prop
13. `src/features/streaming/components/DownloadButton.tsx` — runtimeMinutes/episodeRuntimeMinutes props
14. `src/features/player/hooks/useDASHPlayer.ts` — added `protocol` param + early return for non-DASH
15. `src/features/player/hooks/useHLSPlayer.ts` — added early return for DASH protocol
16. `src/features/player/components/VideoPlayer.tsx` — pass `streamProtocol` to `useDASHPlayer`
