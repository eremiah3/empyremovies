
const LAUNCH_DATE_KEY = 'etmovies-launch-date';
const EARLY_ACCESS_DURATION_MS = 6 * 30 * 24 * 60 * 60 * 1000; // ~6 months

interface EarlyAccessConfig {
  launchDate: string; // ISO date string
  earlyAccessEndDate: string; // ISO date string
}

function getConfig(): EarlyAccessConfig {
  const stored = localStorage.getItem(LAUNCH_DATE_KEY);
  if (stored) {
    const parsed = JSON.parse(stored) as EarlyAccessConfig;
    return parsed;
  }

  const launchDate = new Date().toISOString();
  const earlyAccessEndDate = new Date(Date.now() + EARLY_ACCESS_DURATION_MS).toISOString();
  const config: EarlyAccessConfig = { launchDate, earlyAccessEndDate };
  localStorage.setItem(LAUNCH_DATE_KEY, JSON.stringify(config));
  return config;
}
export function isEarlyAccessActive(): boolean {
  const config = getConfig();
  const now = Date.now();
  const end = new Date(config.earlyAccessEndDate).getTime();
  return now < end;
}

export function getEarlyAccessRemainingMs(): number {
  const config = getConfig();
  const now = Date.now();
  const end = new Date(config.earlyAccessEndDate).getTime();
  return Math.max(0, end - now);
}

export function getEarlyAccessEndDate(): Date {
  const config = getConfig();
  return new Date(config.earlyAccessEndDate);
}

export function getLaunchDate(): Date {
  const config = getConfig();
  return new Date(config.launchDate);
}

export function getEarlyAccessRemainingText(): string {
  const remainingMs = getEarlyAccessRemainingMs();
  if (remainingMs <= 0) return 'Ended';

  const days = Math.floor(remainingMs / (24 * 60 * 60 * 1000));
  const months = Math.floor(days / 30);
  const remainingDays = days % 30;

  if (months > 0) {
    return `${months} month${months > 1 ? 's' : ''}${remainingDays > 0 ? `, ${remainingDays} day${remainingDays > 1 ? 's' : ''}` : ''}`;
  }
  return `${remainingDays} day${remainingDays !== 1 ? 's' : ''}`;
}

export function shouldHavePremiumAccess(
  userRole: string | undefined,
  subscriptionStatus: string | undefined,
): boolean {
  // Early Access grants Premium to everyone
  if (isEarlyAccessActive()) return true;

  return userRole === 'premium' || userRole === 'admin' || subscriptionStatus === 'active';
}