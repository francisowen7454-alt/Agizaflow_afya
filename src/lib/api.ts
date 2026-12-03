const rawBaseUrl =
  typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_BASE_URL
    ? String(import.meta.env.VITE_API_BASE_URL).trim().replace(/\/+$/, '')
    : '';

export function getBasePrefix(): string {
  const raw =
    typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL
      ? String(import.meta.env.BASE_URL).trim()
      : '/';
  if (!raw || raw === '/' || raw === './') return '';
  const withLeading = raw.startsWith('/') ? raw : `/${raw}`;
  return withLeading.replace(/\/+$/, '');
}

export function stripBasePath(pathname: string): string {
  const clean = pathname || '/';
  const prefix = getBasePrefix();
  if (!prefix) return clean;
  if (clean === prefix || clean === `${prefix}/`) return '/';
  if (clean.startsWith(`${prefix}/`)) {
    return clean.slice(prefix.length) || '/';
  }
  return clean;
}

export function appPath(routePath: string): string {
  if (!routePath) return getBasePrefix() || '/';
  if (/^https?:\/\//i.test(routePath)) return routePath;
  const normalized = routePath.startsWith('/') ? routePath : `/${routePath}`;
  const prefix = getBasePrefix();
  return prefix ? `${prefix}${normalized}` : normalized;
}

export function apiUrl(path: string): string {
  if (!path) return rawBaseUrl || '/';
  if (/^https?:\/\//i.test(path)) return path;
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return rawBaseUrl ? `${rawBaseUrl}${normalized}` : normalized;
}

export function mediaUrl(path: string): string {
  if (!path) return '';
  if (/^(https?:|data:|blob:)/i.test(path)) return path;
  const normalized = path.startsWith('/') ? path : `/${path}`;
  if (normalized.startsWith('/api/')) {
    return apiUrl(normalized);
  }
  return appPath(normalized);
}

export class ApiRequestError extends Error {
  status?: number;
  isNetworkError: boolean;
  isBackendUnavailable: boolean;

  constructor(
    message: string,
    options?: { status?: number; isNetworkError?: boolean; isBackendUnavailable?: boolean }
  ) {
    super(message);
    this.name = 'ApiRequestError';
    this.status = options?.status;
    this.isNetworkError = Boolean(options?.isNetworkError);
    this.isBackendUnavailable = Boolean(options?.isBackendUnavailable);
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function extractNonJsonHint(rawText: string, res: Response): string {
  const serverHdr = (
    res.headers.get('server') ||
    res.headers.get('via') ||
    res.headers.get('x-powered-by') ||
    ''
  ).trim();
  const titleMatch = rawText.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const rawTitle = titleMatch ? titleMatch[1] : '';
  const cleaned = (rawTitle || rawText)
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);

  const combined = `${serverHdr} ${cleaned}`.toLowerCase();
  if (combined.includes('cloudflare')) return 'Cloudflare / Static Hosting';
  if (combined.includes('cloudfront') || combined.includes('amazons3') || combined.includes('accessdenied')) {
    return 'AWS CloudFront / S3 Static Hosting';
  }
  if (combined.includes('vercel')) return 'Vercel Static Routing';
  if (combined.includes('netlify')) return 'Netlify Static Routing';
  if (combined.includes('github')) return 'GitHub Pages Static Hosting';
  if (
    combined.includes('google') ||
    combined.includes('gws') ||
    combined.includes('gfe') ||
    (typeof window !== 'undefined' && window.location.hostname.endsWith('.run.app'))
  ) {
    return cleaned ? `Google / Cloud Proxy (${cleaned})` : 'Google / Cloud Proxy';
  }
  if (serverHdr && cleaned) return `${serverHdr}: ${cleaned}`;
  return serverHdr || cleaned || 'Proxy / Hosting';
}

export async function apiFetchJson<T = Record<string, unknown>>(
  path: string,
  init?: RequestInit,
  options?: { retries?: number; timeoutMs?: number }
): Promise<{ res: Response; data: T }> {
  const maxRetries = options?.retries ?? 1;
  const timeoutMs = options?.timeoutMs ?? 25000;
  const targetUrl = apiUrl(path);

  let lastError: unknown;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? window.setTimeout(() => controller.abort(), timeoutMs) : null;

    try {
      const mergedHeaders = new Headers(init?.headers || undefined);
      if (!mergedHeaders.has('Accept')) {
        mergedHeaders.set('Accept', 'application/json');
      }

      const res = await fetch(targetUrl, {
        credentials: init?.credentials ?? (rawBaseUrl ? 'omit' : 'same-origin'),
        ...init,
        headers: mergedHeaders,
        signal: init?.signal || controller?.signal,
      });
      if (timer !== null) window.clearTimeout(timer);

      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      const rawText = await res.text();

      let parsed: T | null = null;
      if (rawText) {
        try {
          parsed = JSON.parse(rawText) as T;
        } catch {
          parsed = null;
        }
      }

      const looksLikeHtml =
        contentType.includes('text/html') || /^\s*</.test(rawText);

      // Retry transient proxy/cold-start errors (502, 503 HTML, 504)
      if (
        attempt < maxRetries &&
        (res.status === 502 || res.status === 504 || (res.status === 503 && looksLikeHtml))
      ) {
        await sleep(900);
        continue;
      }

      if (parsed === null || looksLikeHtml) {
        if (res.status === 403) {
          const hint = extractNonJsonHint(rawText, res);
          throw new ApiRequestError(
            `Ombi limezuiwa (HTTP 403 — ${hint}) kabla ya kufikia seva ya backend (${targetUrl}). Kama unatumia AI Studio Preview/Shared App, fungua kwenye tab mpya au fanya Refresh; kama umeweka kwenye static hosting, hakikisha seva ya Node (npm start) imewashwa (mf. Render) na VITE_API_BASE_URL imewekwa.`,
            { status: 403, isBackendUnavailable: true }
          );
        }
        if (res.status === 404 || res.status === 405 || (res.ok && looksLikeHtml)) {
          throw new ApiRequestError(
            `Seva ya backend (/api) haikupatikana kwenye anwani hii (${targetUrl}). Hakikisha mfumo umewashwa kwa seva ya Node (npm start), si static hosting pekee.`,
            { status: res.status, isBackendUnavailable: true }
          );
        }
        throw new ApiRequestError(
          res.status >= 500
            ? `Seva imerudisha hitilafu ya muda (HTTP ${res.status}). Tafadhali jaribu tena baada ya sekunde chache.`
            : `Majibu ya seva hayakuwa sahihi (HTTP ${res.status}).`,
          { status: res.status, isBackendUnavailable: res.status >= 500 }
        );
      }

      return { res, data: parsed };
    } catch (err) {
      if (timer !== null) window.clearTimeout(timer);
      if (err instanceof ApiRequestError) {
        throw err;
      }
      lastError = err;
      const isAbort = err instanceof DOMException && err.name === 'AbortError';
      if (attempt < maxRetries && !isAbort) {
        await sleep(900);
        continue;
      }
      if (isAbort) {
        throw new ApiRequestError(
          'Seva imechukua muda mrefu kujibu. Tafadhali jaribu tena baada ya sekunde chache.',
          { isNetworkError: true }
        );
      }
      throw new ApiRequestError(
        'Hitilafu ya mtandao: Imeshindwa kuwasiliana na seva. Hakikisha intaneti yako ipo sawa na seva inafanya kazi.',
        { isNetworkError: true }
      );
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new ApiRequestError('Hitilafu ya mtandao.', { isNetworkError: true });
}
