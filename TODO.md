# Fixed Issues — ✅ All Complete

## ✅ 1. PWA App Icon — svg.png as app logo
- [x] `public/manifest.json` — Added svg.png as icon source (48x48 and 96x96 sizes)

## ✅ 2. Mobile Player Size — Responsive fix
- [x] `src/features/streaming/components/InlinePlayer.tsx` — Changed from `aspect-video` to responsive fixed heights: `h-56 min-[400px]:h-64 sm:h-72 md:h-96 lg:h-auto lg:aspect-video`
  - On phones: 224px tall
  - On tablets: 384px tall  
  - On desktop: maintains 16:9 aspect ratio

## ✅ 3. Firestore Sync Error — Timeout fix
- [x] `src/features/auth/services/userSyncService.ts` — Increased timeout from **6s to 15s** to handle slower connections

## ✅ 4. Google Sign-In — Redirect fallback for mobile
- [x] `src/features/auth/components/LoginPage.tsx` — Tries popup first, falls back to `signInWithRedirect` when popup is blocked on iOS/Safari
- [x] `src/app/AppProviders.tsx` — Added `getRedirectResult` handler to catch the redirect OAuth result, imported `getRedirectResult` and `GoogleAuthProvider`

## ✅ 5. Sidebar logo
- [x] Left as-is — `/logo.png` remains as brand logo, `/svg.png` added as app icon in manifest

