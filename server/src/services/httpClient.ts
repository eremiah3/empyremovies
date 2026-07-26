import { env } from '../config.js';

// ─── Types ───────────────────────────────────────────────

export class HttpClientError extends Error {
  constructor(
    public status: number,
    message: string,
    public body?: unknown,
  ) {
    super(message);
    this.name = 'HttpClientError';
  }
}

// ─── HTTP Client ─────────────────────────────────────────

async function request<T>(
  method: string,
  url: string,
  options: {
    body?: unknown;
    headers?: Record<string, string>;
    timeout?: number;
  } = {},
): Promise<T> {
  const { body, headers = {}, timeout = 15000 } = options;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeout);

  try {
    const response = await fetch(url, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...headers,
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });

    let data: T;
    const text = await response.text();
    try {
      data = JSON.parse(text) as T;
    } catch {
      data = text as unknown as T;
    }

    if (!response.ok) {
      throw new HttpClientError(
        response.status,
        `HTTP ${response.status}: ${response.statusText}`,
        data,
      );
    }

    return data;
  } catch (error) {
    if (error instanceof HttpClientError) throw error;
    if (error instanceof Error && error.name === 'AbortError') {
      throw new HttpClientError(408, 'Request timed out');
    }
    throw new HttpClientError(500, (error as Error).message);
  } finally {
    clearTimeout(timeoutId);
  }
}

// ─── Convenience Methods ─────────────────────────────────

export const http = {
  get: <T>(url: string, headers?: Record<string, string>) =>
    request<T>('GET', url, { headers }),

  post: <T>(url: string, body?: unknown, headers?: Record<string, string>) =>
    request<T>('POST', url, { body, headers }),

  put: <T>(url: string, body?: unknown, headers?: Record<string, string>) =>
    request<T>('PUT', url, { body, headers }),

  patch: <T>(url: string, body?: unknown, headers?: Record<string, string>) =>
    request<T>('PATCH', url, { body, headers }),

  delete: <T>(url: string, headers?: Record<string, string>) =>
    request<T>('DELETE', url, { headers }),
};

// ─── Flutterwave-specific HTTP Client ────────────────────

export function flutterwaveHeaders(): Record<string, string> {
  return {
    Authorization: `Bearer ${env.FLUTTERWAVE_SECRET_KEY}`,
  };
}

export const flutterwaveHttp = {
  get: <T>(path: string) =>
    http.get<T>(`${env.FLUTTERWAVE_API_BASE}${path}`, flutterwaveHeaders()),

  post: <T>(path: string, body?: unknown) =>
    http.post<T>(`${env.FLUTTERWAVE_API_BASE}${path}`, body, flutterwaveHeaders()),

  put: <T>(path: string, body?: unknown) =>
    http.put<T>(`${env.FLUTTERWAVE_API_BASE}${path}`, body, flutterwaveHeaders()),
};
