 # Fix Plan — Playback UX Issues

## Issues to Fix
1. **Slow loading** — 35s timeout is too long; reduce to 15s
2. **Double-click to play** — Autoplay blocked by browser; add play overlay in VideoPlayer
3. **Clicking buttons takes user out of site** — `window.location.href` in DownloadButton causes full page navigation
4. **Movies not playing on time** — Same autoplay issue + slow manifest fetch
5. **All subtitles should use OpenSubtitles** — Remove embedded Videasy subtitle tracks in InlinePlayer

## Files to Modify
1. `src/features/streaming/components/DownloadButton.tsx` — Replace `window.location.href` with `useNavigate` + `onPlayHere` callback prop
2. `src/features/player/components/VideoPlayer.tsx` — Add play button overlay for when autoplay is blocked
3. `src/features/player/services/streamingService.ts` — Reduce timeout from 35s to 15s
4. `src/features/streaming/components/InlinePlayer.tsx` — Use only OpenSubtitles, remove embedded tracks
5. `src/features/movie-details/components/MovieDetailsPage.tsx` — Pass `onPlayHere` to DownloadButton
6. `src/features/movie-details/components/TVDetailsPage.tsx` — Pass `onPlayHere` to DownloadButton
