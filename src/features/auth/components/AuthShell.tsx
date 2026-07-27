import { useState, useEffect, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { tmdbService } from '@/shared/services/tmdb';
import { getPosterUrl } from '@/shared/utils/imageHelpers';
import { APP_NAME } from '@/shared/constants/config';
import { ROUTES } from '@/shared/constants/routes';
import { cn } from '@/shared/utils/cn';

interface AuthShellProps {
  title: string;
  subtitle: string;
  children: ReactNode;
  footer?: ReactNode;
}

export function AuthShell({ title, subtitle, children, footer }: AuthShellProps) {
  const [posters, setPosters] = useState<string[]>([]);

  useEffect(() => {
    let cancelled = false;

    tmdbService
      .getTrending('movie', 'week')
      .then((data) => {
        if (cancelled) return;
        const urls = data.results
          .map((item) => getPosterUrl(item.poster_path, 'large'))
          .filter((url): url is string => !!url)
          .slice(0, 8);
        setPosters(urls);
      })
      .catch(() => {
        // Non-fatal — the collage panel just stays empty/gradient-only.
      });

    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="min-h-screen flex bg-surface-dark">
      {/* Poster collage — full desktop side + mobile backdrop */}
      <div className="relative overflow-hidden bg-surface-dark lg:w-[46%]">
        {/* Mobile/tablet: fixed background collage (behind the form panel) */}
        <div className="lg:hidden fixed inset-0 overflow-hidden">
          <div className="absolute inset-0 flex flex-wrap gap-1 p-2 opacity-[0.12] scale-110">
            {posters.slice(0, 12).map((url) => (
              <div key={url} className="w-[calc(25%-0.25rem)] aspect-[2/3] rounded-md overflow-hidden">
                <img src={url} alt="" aria-hidden="true" className="w-full h-full object-cover" />
              </div>
            ))}
          </div>
          <div className="absolute inset-0 bg-gradient-to-b from-surface-dark/70 via-surface-dark/60 to-surface-dark" />
          <div className="absolute inset-0 bg-gradient-to-br from-accent/10 via-transparent to-premium/5" />
        </div>

        {/* Desktop: visible poster collage panel */}
        <div className="hidden lg:block h-full min-h-screen">
          <div className="absolute inset-0 grid grid-cols-4 gap-3 p-8 -rotate-6 scale-125">
            {posters.map((url, i) => (
              <div
                key={url}
                className={cn(
                  'rounded-glass-lg overflow-hidden shadow-glass-lg aspect-[2/3] bg-surface-card',
                  i % 2 === 0 ? 'translate-y-6' : '-translate-y-6',
                )}
              >
                <img src={url} alt="" aria-hidden="true" className="w-full h-full object-cover" />
              </div>
            ))}
          </div>
          <div className="absolute inset-0 bg-gradient-to-r from-surface-dark/15 via-surface-dark/35 to-surface-dark/95" />
          <div className="absolute inset-0 bg-gradient-to-t from-surface-dark via-surface-dark/10 to-transparent" />
          <div className="absolute inset-0 bg-gradient-to-br from-accent/15 via-transparent to-premium/10" />

          <div className="relative z-10 h-full min-h-screen flex flex-col justify-end p-12">
            <Link to={ROUTES.HOME} className="inline-block mb-4">
              <span className="text-display-xl font-display font-bold text-gradient leading-none">
                {APP_NAME}
              </span>
            </Link>
            <p className="text-body-lg text-text-secondary max-w-sm leading-relaxed">
              Unlimited movies and TV shows, curated Premium titles, and everything else
              a streaming platform should be.
            </p>
          </div>
        </div>
      </div>

      {/* Form panel */}
      <div className="flex-1 relative flex items-center justify-center p-4 sm:p-8">
        <div className="lg:hidden absolute inset-0 bg-gradient-to-br from-accent/15 via-surface-dark to-premium/10" />

        <div className="relative z-10 w-full max-w-md animate-glass-enter">
          <div className="lg:hidden text-center mb-6">
            <Link to={ROUTES.HOME} className="inline-block">
              <span className="text-display-md font-display font-bold text-gradient">
                {APP_NAME}
              </span>
            </Link>
          </div>

          {/* Gradient-border glass card */}
          <div className="rounded-glass-xl p-[1.5px] bg-gradient-to-br from-accent/60 via-glass-border to-premium/50 shadow-glass-xl">
            <div className="rounded-glass-xl bg-glass-base backdrop-blur-glass-heavy p-8 sm:p-10">
              <h1 className="text-display-sm font-display font-semibold text-text-primary mb-1">
                {title}
              </h1>
              <p className="text-body-sm text-text-secondary mb-6">{subtitle}</p>
              {children}
            </div>
          </div>

          {footer && <div className="mt-6 text-center">{footer}</div>}
        </div>
      </div>
    </div>
  );
}
