import { isAppPreview } from '@/lib/publicSite';
import { t, translateSystemMessage } from '@/i18n';
import { getLanguage } from '@/i18n/language';
import { runtimeTrace } from '@/utils/runtimeTracing';
import { env } from '@/lib/env';
import { useSupportSessionStore } from '@/features/superadmin/customers/supportSessionStore';

export class ApiError extends Error {
  status: number;
  details?: unknown;
  requestId?: string | null;

  constructor(
    message: string,
    status = 500,
    details?: unknown,
    requestId?: string | null,
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
    this.requestId = requestId;
  }
}

type Primitive = string | number | boolean;
type QueryValue = Primitive | null | undefined;
export type QueryParams = Record<string, QueryValue>;
type ApiRequestInit = RequestInit & { timeoutMs?: number };

const OPTIONAL_REQUEST_HARD_LIMIT = 2;
const API_REQUEST_TIMEOUT = 12_000;

function newRequestId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return `req_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function apiRoot(): string {
  return env.apiBaseUrl.replace(/\/+$/, '');
}

function buildBasePath(path: string): string {
  if (path.startsWith('http://') || path.startsWith('https://')) {
    return path;
  }

  const root = apiRoot();

  if (path.startsWith('/api/v1')) {
    const rest = path.length > 8 ? path.slice(8) : '';
    const clean = rest.startsWith('/') ? rest.slice(1) : rest;
    return clean ? `${root}/${clean}` : `${root}/`;
  }

  if (path.startsWith('/api/')) {
    return path;
  }

  const trimmed = path.startsWith('/') ? path.slice(1) : path;
  return trimmed ? `${root}/${trimmed}` : `${root}/`;
}

function buildHeaders(init?: RequestInit, path?: string): Headers {
  const headers = new Headers(init?.headers || {});

  if (!headers.has('Accept')) {
    headers.set('Accept', 'application/json');
  }
  if (!headers.has('Accept-Language')) headers.set('Accept-Language', getLanguage());

  if (!headers.has('X-Request-Id')) {
    headers.set('X-Request-Id', newRequestId());
  }

  if (
    init?.body &&
    !(init.body instanceof FormData) &&
    !headers.has('Content-Type')
  ) {
    headers.set('Content-Type', 'application/json');
  }

  if (path) {
    const requestUrl = new URL(buildBasePath(path), window.location.origin);
    const backendUrl = new URL(apiRoot(), window.location.origin);
    const apiPath = requestUrl.pathname.replace(/^\/api\/v1(?=\/|$)/, '');
    const support = useSupportSessionStore.getState().session;
    if (
      support &&
      requestUrl.origin === backendUrl.origin &&
      !/^\/(auth|superadmin|platform|billing|public|health)(\/|$)/.test(apiPath)
    ) {
      if (
        !Number.isFinite(Date.parse(support.expires_at)) ||
        Date.parse(support.expires_at) <= Date.now()
      )
        throw new ApiError(
          t("De meekijksessie is verlopen. Ga terug naar het klantdossier."),
          403,
        );
      if (
        !['GET', 'HEAD', 'OPTIONS'].includes(
          (init?.method || 'GET').toUpperCase(),
        )
      )
        throw new ApiError(
          t("Deze meekijksessie is alleen-lezen. Beëindig de sessie om verder te werken."),
          403,
        );
      headers.set('X-Support-Session', support.id);
    }
  }
  return headers;
}

let refreshPromise: Promise<boolean> | null = null;

function classifyCompatPattern(path: string): void {
  const segments = path.split('/').map((s) => s.toLowerCase());
  const legacySegments = new Set(['legacy', 'compat', 'fallback']);
  const matchedSegment = segments.find((s) => legacySegments.has(s));

  if (!matchedSegment) {
    runtimeTrace('COMPAT_CLASS_A_CANONICAL', { path });
    return;
  }

  runtimeTrace('COMPAT_CLASS_B_LOW_TRAFFIC', {
    path,
    matchedPattern: matchedSegment,
  });
}

async function parseResponse<T>(response: Response): Promise<T> {
  if (!response.ok) {
    let details: unknown = null;

    try {
      details = await response.clone().json();
    } catch {
      try {
        details = await response.text();
      } catch {
        details = null;
      }
    }

    const requestId =
      response.headers.get('x-request-id') ||
      response.headers.get('X-Request-Id') ||
      response.headers.get('x-correlation-id') ||
      null;

    const body =
      details && typeof details === 'object'
        ? (details as Record<string, unknown>)
        : null;
    const detail = body?.detail;
    const detailRecord =
      detail && typeof detail === 'object' && !Array.isArray(detail)
        ? (detail as Record<string, unknown>)
        : null;
    const reported =
      detailRecord?.message ??
      (typeof detail === 'string' ? detail : null) ??
      body?.message;
    const fallback =
      response.status === 409
        ? t("De gegevens zijn intussen gewijzigd. Vernieuw het scherm voordat je opnieuw opslaat.")
        : response.status === 403
          ? t("Je hebt geen toegang tot deze handeling.")
          : response.status === 401
            ? t("Je sessie is verlopen. Log opnieuw in.")
            : response.status === 422
              ? t("Controleer de ingevulde gegevens.")
              : t("De server kon deze aanvraag niet uitvoeren.");
    const message =
      typeof reported === 'string' && reported.trim() ? translateSystemMessage(reported) : fallback;
    throw new ApiError(message, response.status, details, requestId);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const contentType = response.headers.get('content-type') || '';

  if (contentType.includes('application/json')) {
    return (await response.json()) as T;
  }

  if (
    contentType.includes('application/pdf') ||
    contentType.includes('application/octet-stream') ||
    contentType.includes('application/zip')
  ) {
    return (await response.blob()) as T;
  }

  return (await response.text()) as T;
}

async function refreshAuth(): Promise<boolean> {
  if (!refreshPromise) {
    refreshPromise = fetchWithTimeout(buildBasePath('/auth/refresh'), {
      method: 'POST',
      credentials: 'include',
      headers: (() => {
        const h = new Headers();
        h.set('Content-Type', 'application/json');
        h.set('X-Request-Id', newRequestId());
        return h;
      })(),
      body: '{}',
    })
      .then((response) => response.ok)
      .catch(() => false)
      .finally(() => {
        refreshPromise = null;
      });
  }

  return refreshPromise;
}

function stripApiOnlyInit(init?: ApiRequestInit): RequestInit | undefined {
  if (!init) return undefined;
  const { timeoutMs: _timeoutMs, ...requestInit } = init;
  return requestInit;
}

async function fetchWithTimeout(
  input: RequestInfo | URL,
  init?: ApiRequestInit,
): Promise<Response> {
  const controller = new AbortController();
  const requestInit = stripApiOnlyInit(init);
  const timeoutMs = Math.max(1_000, init?.timeoutMs ?? API_REQUEST_TIMEOUT);
  let timedOut = false;

  const abort = () => controller.abort(init?.signal?.reason);
  if (init?.signal?.aborted) abort();
  else init?.signal?.addEventListener('abort', abort, { once: true });
  const timeout = window.setTimeout(() => {
    if (controller.signal.aborted) return;
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    return await fetch(input, {
      ...requestInit,
      signal: controller.signal,
    });
  } catch (error) {
    // Caller cancellations retain their original reason and abort semantics.
    if (!timedOut) throw error;
    const readOnly = ['GET', 'HEAD', 'OPTIONS'].includes(
      (init?.method || 'GET').toUpperCase(),
    );
    throw new ApiError(
      readOnly
        ? t("De server reageert niet op tijd. Probeer het over een moment opnieuw.")
        : t("De server reageert niet op tijd. Controleer eerst of je wijziging is opgeslagen."),
      0, // A client deadline has no HTTP response status.
      { code: 'REQUEST_TIMEOUT' },
      new Headers(requestInit?.headers).get('X-Request-Id'),
    );
  } finally {
    clearTimeout(timeout);
    init?.signal?.removeEventListener('abort', abort);
  }
}

async function waitForAuthRefresh(signal?: AbortSignal | null): Promise<boolean> {
  if (!signal) return refreshAuth();
  if (signal.aborted) throw signal.reason;
  let abort!: () => void;
  const cancelled = new Promise<never>((_resolve, reject) => {
    abort = () => reject(signal.reason);
    signal.addEventListener('abort', abort, { once: true });
  });
  try {
    // A caller leaving its viewer must not cancel another request's refresh.
    return await Promise.race([refreshAuth(), cancelled]);
  } finally {
    signal.removeEventListener('abort', abort);
  }
}

async function fetchWithAuthRefresh(
  path: string,
  init?: ApiRequestInit,
  retryUnauthorized = true,
): Promise<Response> {
  const resolved = buildBasePath(path);
  const target = new URL(resolved, window.location.origin);
  const backend = new URL(apiRoot(), window.location.origin);
  if (isAppPreview() && target.origin !== window.location.origin) {
    throw new ApiError(t('Je hebt geen toegang tot deze handeling.'), 403);
  }
  const trusted = target.origin === window.location.origin || target.origin === backend.origin;
  const credentials = trusted ? (init?.credentials ?? 'include') : 'omit';
  const apiPath = target.origin === backend.origin && target.pathname.startsWith(backend.pathname + '/')
    ? target.pathname.slice(backend.pathname.length)
    : target.pathname.replace(/^\/api\/v1(?=\/|$)/, '');
  const authenticationRoute = /^\/auth(?:\/|$)/.test(apiPath);
  const requestHeaders = new Headers(init?.headers);
  if (!requestHeaders.has('X-Request-Id')) requestHeaders.set('X-Request-Id', newRequestId());
  let supportScope: string | null | undefined;
  const executeRequest = () => {
    // Recheck expiry before each dispatch and never retry a customer read in a
    // different support context. Preserve the request ID across this retry.
    const headers = buildHeaders({ ...init, headers: requestHeaders }, path);
    const activeScope = headers.get('X-Support-Session');
    if (supportScope !== undefined && activeScope !== supportScope) {
      throw new ApiError(t("De meekijksessie is verlopen. Ga terug naar het klantdossier."), 403);
    }
    supportScope = activeScope;
    return fetchWithTimeout(resolved, { ...init, credentials, headers });
  };
  let response = await executeRequest();
  const sendsCookies = credentials === 'include'
    || (credentials === 'same-origin' && target.origin === window.location.origin);
  if (response.status === 401 && retryUnauthorized && trusted && sendsCookies && !authenticationRoute) {
    runtimeTrace('AUTH_REFRESH_RETRY_TRIGGERED', { path });
    if (await waitForAuthRefresh(init?.signal)) {
      if (init?.signal?.aborted) throw init.signal.reason;
      response = await executeRequest();
    }
  }
  return response;
}

export async function apiRequest<T = unknown>(
  path: string,
  init?: ApiRequestInit,
  ...legacyArgs: unknown[]
): Promise<T> {
  classifyCompatPattern(path);

  if (legacyArgs.length > 0) {
    runtimeTrace('DEPRECATED_VARIADIC_APIREQUEST_SIGNATURE_USED', {
      path,
      legacyArgumentCount: legacyArgs.length,
      replacement: 'apiRequest(path, init)',
    });
  }

  const response = await fetchWithAuthRefresh(path, init);
  return parseResponse<T>(response);
}

export async function healthRequest<T = unknown>(): Promise<T> {
  const response = await fetchWithTimeout(env.healthUrl, {
    credentials: 'include',
    headers: buildHeaders(),
  });
  return parseResponse<T>(response);
}

export function buildListPath(path: string, params?: QueryParams): string {
  const resolved = buildBasePath(path);
  const url =
    resolved.startsWith('http://') || resolved.startsWith('https://')
      ? new URL(resolved)
      : new URL(resolved, window.location.origin);

  if (params) {
    Object.entries(params).forEach(([key, value]) => {
      if (value === undefined || value === null || value === '') {
        return;
      }

      url.searchParams.set(key, String(value));
    });
  }

  return `${url.pathname}${url.search}`;
}

export async function listRequest<T = unknown>(
  path: string,
  params?: QueryParams,
  init?: Pick<RequestInit, 'signal'>,
): Promise<T> {
  return apiRequest<T>(buildListPath(path, params), init);
}

/**
 * Try list endpoints in order. On ApiError with a status in skipStatuses, continue to the next path.
 * Returns null if every candidate failed with a skippable status (typical for optional compat routes).
 */
export async function firstSuccessfulListRequest<T = unknown>(
  paths: readonly string[],
  params?: QueryParams,
  options?: { skipStatuses?: readonly number[] },
): Promise<T | null> {
  const skip = new Set(options?.skipStatuses ?? [404, 405, 500, 501]);
  let lastError: unknown = null;

  for (const path of paths) {
    try {
      return await listRequest<T>(path, params);
    } catch (error) {
      lastError = error;
      if (error instanceof ApiError && skip.has(error.status)) {
        continue;
      }
      throw error;
    }
  }

  if (lastError instanceof Error) {
    runtimeTrace('LIST_FALLBACK_ALL_SKIPPED', {
      paths: [...paths],
      message: lastError.message,
    });
  }

  return null;
}

export async function optionalRequest<T = unknown>(
  paths: string[],
  init?: ApiRequestInit,
): Promise<T> {
  runtimeTrace('OPTIONAL_REQUEST_STARTED', {
    candidateCount: paths.length,
    canonicalPath: paths[0] || null,
  });

  const normalizedPaths =
    paths.length > OPTIONAL_REQUEST_HARD_LIMIT
      ? paths.slice(0, OPTIONAL_REQUEST_HARD_LIMIT)
      : paths;

  let lastError: unknown = null;

  for (const [index, path] of normalizedPaths.entries()) {
    try {
      const result = await apiRequest<T>(path, init);

      runtimeTrace(
        index === 0
          ? 'OPTIONAL_REQUEST_CANONICAL_SUCCESS'
          : 'OPTIONAL_REQUEST_FALLBACK_SUCCESS',
        {
          path,
          index,
        },
      );

      return result;
    } catch (error) {
      lastError = error;

      runtimeTrace('OPTIONAL_REQUEST_FALLBACK_TRIGGERED', {
        path,
        index,
      });
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new ApiError(t("No optional request succeeded"));
}

export async function downloadRequest(
  path: string,
  init?: ApiRequestInit,
): Promise<Blob> {
  return apiRequest<Blob>(path, init);
}

export async function downloadUrlAsBlob(
  path: string,
  init?: ApiRequestInit,
): Promise<{ blob: Blob; filename: string }> {
  // Existing POST exports can create server-side work. Only read-only
  // downloads gain the automatic retry after a confirmed session refresh.
  const readOnly = ['GET', 'HEAD', 'OPTIONS'].includes((init?.method || 'GET').toUpperCase());
  const response = await fetchWithAuthRefresh(path, init, readOnly);

  if (!response.ok) {
    const requestId =
      response.headers.get('x-request-id') ||
      response.headers.get('X-Request-Id') ||
      response.headers.get('x-correlation-id') ||
      null;
    throw new ApiError(
      t("Download failed"),
      response.status,
      undefined,
      requestId,
    );
  }

  const blob = await response.blob();
  const disposition = response.headers.get('content-disposition') || '';
  const match = disposition.match(
    /(?:^|;)\s*filename\s*=\s*(?:"((?:\\.|[^"\\])*)"|([^;]*))/i,
  );
  let filename = (match?.[1]?.replace(/\\(.)/g, '$1') ?? match?.[2])?.trim();
  const extended = disposition.match(
    /(?:^|;)\s*filename\*\s*=\s*UTF-8'[^']*'([^;]+)/i,
  );
  if (extended) {
    try {
      const decoded = decodeURIComponent(extended[1].trim());
      if (decoded.trim()) filename = decoded;
    } catch {
      // A malformed extended name must not prevent downloading valid bytes.
    }
  }

  return {
    blob,
    filename: filename || 'download',
  };
}

export async function downloadUrlAsObjectUrl(
  path: string,
  init?: ApiRequestInit,
): Promise<{ url: string; filename: string; contentType: string }> {
  const { blob, filename } = await downloadUrlAsBlob(path, init);

  return {
    url: URL.createObjectURL(blob),
    filename,
    contentType: blob.type || 'application/octet-stream',
  };
}

export async function openProtectedFile(
  path: string,
  fallbackName = 'download.pdf',
  init?: ApiRequestInit,
): Promise<void> {
  const { url, filename } = await downloadUrlAsObjectUrl(path, init);
  const popup = window.open(url, '_blank', 'noopener,noreferrer');

  if (!popup) {
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename || fallbackName;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  }

  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 60000);
}

const client = {
  get: <T = unknown>(path: string, init?: ApiRequestInit) =>
    apiRequest<T>(path, { ...init, method: 'GET' }),
  post: <T = unknown>(path: string, body?: unknown, init?: ApiRequestInit) =>
    apiRequest<T>(path, {
      ...init,
      method: 'POST',
      body:
        body instanceof FormData
          ? body
          : body
            ? JSON.stringify(body)
            : undefined,
    }),
  put: <T = unknown>(path: string, body?: unknown, init?: ApiRequestInit) =>
    apiRequest<T>(path, {
      ...init,
      method: 'PUT',
      body:
        body instanceof FormData
          ? body
          : body
            ? JSON.stringify(body)
            : undefined,
    }),
  patch: <T = unknown>(path: string, body?: unknown, init?: ApiRequestInit) =>
    apiRequest<T>(path, {
      ...init,
      method: 'PATCH',
      body:
        body instanceof FormData
          ? body
          : body
            ? JSON.stringify(body)
            : undefined,
    }),
  delete: <T = unknown>(path: string, init?: ApiRequestInit) =>
    apiRequest<T>(path, { ...init, method: 'DELETE' }),
};

export default client;
