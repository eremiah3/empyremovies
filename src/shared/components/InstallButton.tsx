import { useState, useEffect, useCallback } from 'react';
import { GlassPanel } from './GlassPanel';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

function isIOS(): boolean {
  if (typeof window === 'undefined') return false;
  // @ts-expect-error iOS-only property
  return /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream;
}

function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  if (window.matchMedia('(display-mode: standalone)').matches) return true;
  // @ts-expect-error iOS-only property
  if (window.navigator.standalone === true) return true;
  return false;
}

export function InstallButton() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isPrompting, setIsPrompting] = useState(false);
  const [showIosModal, setShowIosModal] = useState(false);
  const isIOSDevice = isIOS();

  useEffect(() => {
    if (isStandalone()) {
      setIsInstalled(true);
      return;
    }

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleInstalled);
    };
  }, []);

  const handleInstallClick = useCallback(() => {
    if (isIOSDevice) {
      // Show iOS instructions modal
      setShowIosModal(true);
    } else if (deferredPrompt) {
      // Trigger native install prompt
      setIsPrompting(true);
      deferredPrompt.prompt();
      deferredPrompt.userChoice.then((choiceResult) => {
        setIsPrompting(false);
        if (choiceResult.outcome === 'accepted') {
          setIsInstalled(true);
          setDeferredPrompt(null);
        }
      });
    }
  }, [deferredPrompt, isIOSDevice]);

  // Hide entirely if already installed
  if (isInstalled) return null;

  // If not iOS and no deferred prompt, hide
  if (!isIOSDevice && !deferredPrompt) return null;

  return (
    <>
      <button
        type="button"
        onClick={handleInstallClick}
        disabled={isPrompting}
        className="w-full flex items-center gap-3 px-3 py-2.5 rounded-glass text-body-sm font-medium text-text-secondary hover:text-accent-light hover:bg-accent/10 transition-colors duration-fast"
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" className="flex-shrink-0">
          <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" />
          <polyline points="7 10 12 15 17 10" />
          <line x1="12" y1="15" x2="12" y2="3" />
        </svg>
        {isIOSDevice ? 'Install App' : isPrompting ? 'Installing...' : 'Install App'}
      </button>

      {/* iOS Install Instructions Modal */}
      {showIosModal && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
          onClick={() => setShowIosModal(false)}
        >
          <div
            className="w-full max-w-sm animate-scale-in"
            onClick={(e: React.MouseEvent) => e.stopPropagation()}
          >
            <GlassPanel className="p-6">
              {/* Header */}
              <div className="flex items-center justify-between mb-6">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-premium/20 flex items-center justify-center">
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-premium-light">
                      <rect x="4" y="4" width="16" height="16" rx="3" />
                      <path d="M9 9h6v6" />
                    </svg>
                  </div>
                  <div>
                    <h3 className="text-display-sm font-display font-semibold text-text-primary">Install on iPhone</h3>
                    <p className="text-body-xs text-text-secondary">Add to Home Screen</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowIosModal(false)}
                  className="p-2 rounded-full hover:bg-glass-surface text-text-secondary hover:text-text-primary transition-colors"
                  aria-label="Close"
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <line x1="18" y1="6" x2="6" y2="18" />
                    <line x1="6" y1="6" x2="18" y2="18" />
                  </svg>
                </button>
              </div>

              {/* Steps */}
              <div className="space-y-5">
                {/* Step 1 */}
                <div className="flex gap-4">
                  <div className="flex-shrink-0 w-8 h-8 rounded-full bg-accent/20 flex items-center justify-center text-body-sm font-bold text-accent-light">
                    1
                  </div>
                  <div>
                    <p className="text-body-sm font-medium text-text-primary mb-1">Tap the Share button</p>
                    <p className="text-body-xs text-text-secondary leading-relaxed">
                      It&apos;s the square icon with an arrow pointing up, at the bottom of Safari.
                    </p>
                  </div>
                </div>

                {/* Step 2 */}
                <div className="flex gap-4">
                  <div className="flex-shrink-0 w-8 h-8 rounded-full bg-accent/20 flex items-center justify-center text-body-sm font-bold text-accent-light">
                    2
                  </div>
                  <div>
                    <p className="text-body-sm font-medium text-text-primary mb-1">Scroll down and tap</p>
                    <p className="text-body-xs text-text-secondary leading-relaxed">
                      <span className="text-accent-light font-medium">"Add to Home Screen"</span> in the share sheet options.
                    </p>
                  </div>
                </div>

                {/* Step 3 */}
                <div className="flex gap-4">
                  <div className="flex-shrink-0 w-8 h-8 rounded-full bg-accent/20 flex items-center justify-center text-body-sm font-bold text-accent-light">
                    3
                  </div>
                  <div>
                    <p className="text-body-sm font-medium text-text-primary mb-1">Tap "Add"</p>
                    <p className="text-body-xs text-text-secondary leading-relaxed">
                      Confirm the name and tap <span className="text-accent-light font-medium">Add</span> in the top right corner.
                    </p>
                  </div>
                </div>
              </div>

              {/* Done message */}
              <div className="mt-6 p-3 rounded-lg bg-premium/10 border border-premium/20">
                <div className="flex items-start gap-2">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-premium-light flex-shrink-0 mt-0.5">
                    <path d="M22 11.08V12a10 10 0 11-5.93-9.14" />
                    <polyline points="22 4 12 14.01 9 11.01" />
                  </svg>
                  <p className="text-body-xs text-text-secondary">
                    ETMovies will appear on your home screen just like a normal app, with no Safari browser bars.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowIosModal(false)}
                className="w-full mt-4 px-4 py-2.5 rounded-glass bg-accent/20 text-accent-light hover:bg-accent/30 transition-colors text-body-sm font-medium"
              >
                Got it
              </button>
            </GlassPanel>
          </div>
        </div>
      )}
    </>
  );
}

