import { adminConfigState } from '@/src/store/admin-config';
import type { ApiEnvelope } from '@/src/types/admin';

function buildRequestUrl(baseUrl: string, path: string) {
  const normalizedBase = baseUrl.trim().replace(/\/$/, '');
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const duplicatedPrefixes = ['/api/v1', '/api'];

  for (const prefix of duplicatedPrefixes) {
    if (normalizedBase.endsWith(prefix) && normalizedPath.startsWith(`${prefix}/`)) {
      const baseWithoutPrefix = normalizedBase.slice(0, -prefix.length);
      return `${baseWithoutPrefix}${normalizedPath}`;
    }
  }

  return `${normalizedBase}${normalizedPath}`;
}

export async function adminFetch<T>(
  path: string,
  init: RequestInit = {},
  options?: { idempotencyKey?: string }
): Promise<T> {
  const baseUrl = adminConfigState.baseUrl.trim().replace(/\/$/, '');
  const adminApiKey = adminConfigState.adminApiKey.trim();

  if (!baseUrl) {
    throw new Error('BASE_URL_REQUIRED');
  }

  if (!adminApiKey) {
    throw new Error('ADMIN_API_KEY_REQUIRED');
  }

  const headers = new Headers(init.headers);
  headers.set('Content-Type', 'application/json');
  if (adminApiKey) {
    headers.set('x-api-key', adminApiKey);
  }

  if (options?.idempotencyKey) {
    headers.set('Idempotency-Key', options.idempotencyKey);
  }

  const response = await fetch(buildRequestUrl(baseUrl, path), {
    ...init,
    headers,
  });

  let json: ApiEnvelope<T>;
  const rawText = await response.text();

  try {
    json = JSON.parse(rawText) as ApiEnvelope<T>;
  } catch {
    throw new Error('INVALID_SERVER_RESPONSE');
  }

  if (!response.ok || json.code !== 0) {
    throw new Error(json.reason || json.message || 'REQUEST_FAILED');
  }

  return json.data as T;
}

/** Raw-text request for endpoints that respond with SSE instead of the JSON envelope. */
export async function adminStream(path: string, init: RequestInit = {}): Promise<string> {
  const baseUrl = adminConfigState.baseUrl.trim().replace(/\/$/, '');
  const adminApiKey = adminConfigState.adminApiKey.trim();

  if (!baseUrl) throw new Error('BASE_URL_REQUIRED');
  if (!adminApiKey) throw new Error('ADMIN_API_KEY_REQUIRED');

  const headers = new Headers(init.headers);
  headers.set('Content-Type', 'application/json');
  headers.set('Accept', 'text/event-stream');
  headers.set('x-api-key', adminApiKey);

  const response = await fetch(buildRequestUrl(baseUrl, path), { ...init, headers });
  const rawText = await response.text();

  if (!response.ok) {
    let message = `HTTP ${response.status}`;
    try {
      const json = JSON.parse(rawText) as ApiEnvelope<unknown>;
      message = json.reason || json.message || message;
    } catch {
      // body was not JSON; keep the status-code message
    }
    throw new Error(message);
  }

  return rawText;
}
