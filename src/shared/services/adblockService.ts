/**
 * Ad Block Service
 *
 * Blocks ads from appearing within the Videasy embedded player
 * and across the platform. Uses:
 *   1. Service Worker request interception (in sw.js) for known ad domains
 *   2. MutationObserver to clean up any visible ad elements
 *
 * We do NOT inject CSP headers client-side as they break the Videasy player
 * and Google OAuth. CSP should be set server-side via HTTP response headers.
 */

// ─── Platform Ad Blocker (Client-side) ────────────────────

/**
 * Client-side ad blocker that runs in the browser.
 * Uses MutationObserver to detect and remove visible ad elements ONLY.
 * Selectors are carefully scoped to not interfere with the Videasy player.
 */
export function startPlatformAdBlocker(): () => void {
  // Only target known ad containers — avoid generic selectors that
  // could break the Videasy player (e.g. [class*="ad-"] is too broad)
  const AD_SELECTORS = [
    // Known popup/overlay ad networks
    '[class*="popunder"]',
    '[class*="pop-over"]',

    // Google Adsense (not used by us)
    'ins.adsbygoogle',
  ];

  let observer: MutationObserver | null = null;

  function removeAdElements() {
    for (const selector of AD_SELECTORS) {
      try {
        document.querySelectorAll(selector).forEach((el) => {
          // Only remove if it's inside our platform DOM, not inside the Videasy iframe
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

/**
 * CSP injection is disabled — it blocks the Videasy player and Google OAuth.
 * CSP headers should be set at the server/reverse proxy level in production.
 * 
 * This function is kept as a no-op for compatibility but does nothing.
 */
export function injectCSP(): void {
  // CSP is intentionally not injected client-side
  // to avoid breaking Videasy player and Google OAuth.
}

