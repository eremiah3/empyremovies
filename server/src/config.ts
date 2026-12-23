// Load .env file — Node 20 has native --env-file support,
// but tsx doesn't pass it through automatically, so we read
// it manually instead of depending on the `dotenv` package.
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

const envPath = resolve(__dirname, '..', '.env');
if (existsSync(envPath)) {
  const lines = readFileSync(envPath, 'utf-8').split('\n');
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let value = trimmed.slice(eqIdx + 1).trim();
    // Strip surrounding quotes
    if ((value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = value;
    }
  }
}

function required(key: string): string {
  const value = process.env[key];
  if (!value) {
    throw new Error(`Missing required environment variable: ${key}`);
  }
  return value;
}

function optional(key: string, defaultValue: string): string {
  return process.env[key] ?? defaultValue;
}

function optionalInt(key: string, defaultValue: number): number {
  const value = process.env[key];
  if (!value) return defaultValue;
  const parsed = parseInt(value, 10);
  return Number.isNaN(parsed) ? defaultValue : parsed;
}

export const env = {
  PORT: optionalInt('PORT', 4000),
  HOST: optional('HOST', '0.0.0.0'),
  NODE_ENV: optional('NODE_ENV', 'development'),
  CORS_ORIGINS: optional('CORS_ORIGINS', 'http://localhost:5173').split(','),

  // Flutterwave
  FLUTTERWAVE_SECRET_KEY: required('FLUTTERWAVE_SECRET_KEY'),
  FLUTTERWAVE_PUBLIC_KEY: required('FLUTTERWAVE_PUBLIC_KEY'),
  FLUTTERWAVE_ENCRYPTION_KEY: required('FLUTTERWAVE_ENCRYPTION_KEY'),
  FLUTTERWAVE_WEBHOOK_SECRET: required('FLUTTERWAVE_WEBHOOK_SECRET'),

  // Firebase Admin (for verifying auth tokens)
  FIREBASE_PROJECT_ID: required('FIREBASE_PROJECT_ID'),
  FIREBASE_CLIENT_EMAIL: required('FIREBASE_CLIENT_EMAIL'),
  FIREBASE_PRIVATE_KEY: required('FIREBASE_PRIVATE_KEY').replace(/\\n/g, '\n'),

  // Database
  DATABASE_URL: required('DATABASE_URL'),

  // Internal JWT
  JWT_SECRET: required('JWT_SECRET'),

  // Flutterwave API base URL
  FLUTTERWAVE_API_BASE: optional(
    'FLUTTERWAVE_API_BASE',
    'https://api.flutterwave.com/v3'
  ),

  // TMDB API (server-side, for downloader & streaming services)
  TMDB_API_KEY: optional('TMDB_API_KEY', ''),

  // US Proxy for geo-restricted streaming services (Tubi, Pluto, etc.)
  // Free providers: ScrapingAnt (10k req/mo), ScraperAPI (1k req/mo), ScrapingBee (1k req/mo)
  PROXY_API_KEY: optional('PROXY_API_KEY', ''),
  PROXY_PROVIDER: optional('PROXY_PROVIDER', ''),

  // Is production
  get isProduction() {
    return this.NODE_ENV === 'production';
  },

  get isDevelopment() {
    return this.NODE_ENV === 'development';
  },
} as const;

