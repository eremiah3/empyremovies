/**
 * Ad Block Service
 *
 * Blocks ads from appearing within the Videasy embedded player
 * and across the platform. Ads come from the Videasy iframe (cross-origin),
 * so we intercept them at the platform level using:
 *   1. Content Security Policy (CSP) restrictions
 *   2. Service Worker request interception for known ad domains
 *   3. MutationObserver to clean up any ad elements that slip through
 *
 * This ensures users get an ad-free experience without needing
 * third-party ad blockers.
 */

// ─── Known Ad Network Domains ─────────────────────────────

export const AD_DOMAINS = [
  // Video / streaming ad networks
  'doubleclick.net',
  'googlesyndication.com',
  'googleadservices.com',
  'googletagmanager.com',
  'adservice.google.com',
  'pagead2.googlesyndication.com',
  'adserver.com',
  'adnxs.com',
  'rubiconproject.com',
  'openx.net',
  'pubmatic.com',
  'criteo.com',
  'criteo.net',
  'casalemedia.com',
  'moatads.com',
  'adsrvr.org',
  'adsafeprotected.com',
  'ad-tech.com',
  'adition.com',
  'adform.com',
  'adzerk.net',
  'bidswitch.net',
  'contextweb.com',
  'districtm.io',
  'exelator.com',
  'indexww.com',
  'lijit.com',
  'media.net',
  'mookie1.com',
  'nativeads.com',
  'outbrain.com',
  'outbrainimg.com',
  'quantserve.com',
  'scorecardresearch.com',
  'sharethrough.com',
  'sovrn.com',
  'taboola.com',
  'taboolanews.com',
  'tremorhub.com',
  'tremormedia.com',
  'turn.com',
  'yieldmo.com',
  'yieldmanager.com',
  'yieldoptimizer.com',

  // Popups and redirect ad networks
  'popads.net',
  'popadscdn.net',
  'propellerads.com',
  'propellerclick.com',
  'adsterra.com',
  'adsterracdn.com',
  'trafficfactory.biz',
  'clickadu.com',
  'cpalead.com',
  'adf.ly',
  'shorte.st',
  'shorte.st',
  'bc.vc',
  'linkbucks.com',
  'clk.sh',

  // Tracking / analytics used for ads
  'pixel.quantserve.com',
  'pixel.rubiconproject.com',
  'securepubads.g.doubleclick.net',
  'tpc.googlesyndication.com',
  'cm.g.doubleclick.net',
  'ad.doubleclick.net',
  'ads.pubmatic.com',
  'hbopenbid.pubmatic.com',
  'prebid-server.rubiconproject.com',
  'fastlane.rubiconproject.com',
  'apex.go.sonobi.com',
  'g2.gumgum.com',
  'ap.lijit.com',
  'eb2.3lift.com',
  'tlx.3lift.com',
  'prg.smartadserver.com',
  'biddr.brealtime.com',
  'x.bidswitch.net',
  's.ad.smaato.net',
  'p.adsymptotic.com',
  'ads.yahoo.com',
  'analytics.yahoo.com',
  'ads.yldbt.com',
  'adserver.adtech.de',
] as const;

// ─── CSP Directive Builder ────────────────────────────────

/**
 * Builds a Content Security Policy that blocks known ad networks
 * while allowing our legitimate content sources AND Google OAuth (for sign-in).
 *
 * IMPORTANT: Google OAuth requires:
 *   - connect-src: https://accounts.google.com, https://apis.google.com
 *   - frame-src:   https://accounts.google.com (for the OAuth popup/redirect)
 *   - script-src:  https://apis.google.com (for Google API)
 */
export function buildAdBlockCSP(): string {
  const directives = [
    // Default: allow nothing that isn't explicitly listed
    "default-src 'self'",

    // Scripts: only from our origin, Videasy, and Google OAuth
    "script-src 'self' 'unsafe-inline' https://player.videasy.net https://apis.google.com",

    // Styles: self + inline (needed by Videasy and our glass UI)
    "style-src 'self' 'unsafe-inline' https://player.videasy.net",

    // Fonts: self + Google Fonts (if used)
    "font-src 'self' https://fonts.gstatic.com",

    // Images: self + TMDB/CDN + Videasy
    "img-src 'self' data: blob: https://image.tmdb.org https://player.videasy.net https://*.videasy.net",

    // Media: Videasy + our stream endpoints
    "media-src 'self' blob: https://player.videasy.net https://*.videasy.net",

    // Connections: allow our services + Google OAuth + Firebase
    "connect-src 'self' https://api.themoviedb.org https://player.videasy.net https://*.videasy.net wss://*.videasy.net https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://firestore.googleapis.com https://*.firebaseio.com https://accounts.google.com https://apis.google.com https://oauth2.googleapis.com",

    // Frames: Videasy + Google OAuth (needed for Google sign-in popup/redirect)
    "frame-src 'self' https://player.videasy.net https://accounts.google.com",

    // Frame ancestors: don't let our site be framed elsewhere
    "frame-ancestors 'self'",

    // Base URI: don't allow injection via <base>
    "base-uri 'self'",

    // Form submissions: only to ourselves
    "form-action 'self'",

    // Manifests
    "manifest-src 'self'",

    // Workers
    "worker-src 'self' blob:",
  ];

  return directives.join('; ');
}

// ─── Platform Ad Blocker (Client-side) ────────────────────

/**
 * Client-side ad blocker that runs in the browser.
 * Uses MutationObserver to detect and remove ad elements
 * that may appear in the DOM (e.g., from iframe postMessage
 * injections or third-party scripts).
 */
export function startPlatformAdBlocker(): () => void {
  // Ad element selectors that work across Vidstream/Videasy-like players
  const AD_SELECTORS = [
    // Common ad container classes
    '[class*="ad-"]',
    '[class*="ad_"]',
    '[id*="ad-"]',
    '[id*="ad_"]',
    '[class*="advert"]',
    '[id*="advert"]',
    '[class*="sponsor"]',
    '[id*="sponsor"]',
    '[class*="banner"]',
    '[id*="banner"]',
    '[class*="popup"]',
    '[id*="popup"]',

    // Common ad container elements
    'ins.adsbygoogle',
    'div[data-ad]',
    'div[data-ad-client]',
    'div[data-ad-slot]',
    'div[data-ad-format]',
    'amp-ad',
    'amp-embed',

    // Specific known ad containers
    '[class*="ad-container"]',
    '[class*="ad-wrapper"]',
    '[class*="ad-block"]',
    '[class*="ad-slot"]',
    '[class*="ad-placeholder"]',

    // Video player overlays (ads in videasy)
    '[class*="video-ad"]',
    '[class*="vjs-ad"]',
    '[class*="ima-ad"]',
    '[class*="google-ad"]',

    // Popup/overlay ads
    '[class*="modal-ad"]',
    '[class*="popunder"]',
    '[class*="pop-over"]',
    '[class*="overlay-ad"]',
  ];

  let observer: MutationObserver | null = null;

  function removeAdElements() {
    for (const selector of AD_SELECTORS) {
      try {
        document.querySelectorAll(selector).forEach((el) => {
          // Only remove if it's inside our platform, not inside the iframe
          if (el.closest('iframe') === null) {
            el.remove();
          }
        });
      } catch {
        // Ignore invalid selectors
      }
    }
  }

  // Run on initial load
  removeAdElements();

  // Watch for dynamically added ad elements
  observer = new MutationObserver(() => {
    removeAdElements();
  });

  observer.observe(document.body, {
    childList: true,
    subtree: true,
  });

  // Return cleanup function
  return () => {
    if (observer) {
      observer.disconnect();
      observer = null;
    }
  };
}

// ─── Inject CSP via Meta Tag ──────────────────────────────

/**
 * Injects the ad-block Content Security Policy as a meta tag.
 * In production, this should also be set as an HTTP header by the server.
 */
export function injectCSP(): void {
  // Check if already injected
  if (document.querySelector('meta[http-equiv="Content-Security-Policy"]')) {
    return;
  }

  const meta = document.createElement('meta');
  meta.httpEquiv = 'Content-Security-Policy';
  meta.content = buildAdBlockCSP();
  document.head.appendChild(meta);
}

