import {
  GuidanceSearchResultItem,
  sanitizeExternalResultUrl,
  truncateSummary,
} from '../src/engine/guidanceSchema';

/**
 * Server-only Tavily Search API client.
 *
 * Security invariants:
 * - Reads TAVILY_API_KEY strictly from process.env (never exposed to browser or extension).
 * - Calls ONLY the hardcoded https://api.tavily.com/search endpoint (never arbitrary URLs).
 * - Sends the key in the Authorization header (never inside query strings or logs).
 * - Maps upstream failures to safe static messages without leaking key material or raw bodies.
 */

export const TAVILY_SEARCH_ENDPOINT = 'https://api.tavily.com/search';
const REQUEST_TIMEOUT_MS = 8000;
const MAX_RESULTS = 6;

export type FetchLike = typeof fetch;

export interface TavilySearchOutcome {
  ok: true;
  results: GuidanceSearchResultItem[];
  source: 'tavily';
  queriedAt: string;
}

export interface TavilySearchError {
  ok: false;
  statusCode: number;
  code:
    | 'not_configured'
    | 'auth_failed'
    | 'rate_limited'
    | 'timeout'
    | 'upstream_error';
  error: string;
}

export function isTavilyConfigured(apiKey?: string): boolean {
  const value = apiKey ?? process.env.TAVILY_API_KEY;
  return typeof value === 'string' && value.trim().length > 0;
}

interface RawTavilyResult {
  title?: unknown;
  url?: unknown;
  content?: unknown;
  score?: unknown;
}

interface RawTavilyResponse {
  results?: unknown;
}

export async function searchTavilyGuidance(options: {
  query: string;
  apiKey?: string;
  fetchImpl?: FetchLike;
  maxResults?: number;
}): Promise<TavilySearchOutcome | TavilySearchError> {
  const key = (options.apiKey ?? process.env.TAVILY_API_KEY ?? '').trim();
  if (!key) {
    return {
      ok: false,
      statusCode: 503,
      code: 'not_configured',
      error:
        'Tavily Search is not configured yet. Add TAVILY_API_KEY to your local .env file and restart the server.',
    };
  }

  const fetchFn = options.fetchImpl ?? fetch;
  const maxResults = Math.max(1, Math.min(MAX_RESULTS, options.maxResults ?? 5));

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetchFn(TAVILY_SEARCH_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        query: options.query,
        search_depth: 'basic',
        topic: 'general',
        max_results: maxResults,
        include_answer: false,
        include_images: false,
        include_raw_content: false,
      }),
      signal: controller.signal,
    });

    if (response.status === 401 || response.status === 403) {
      return {
        ok: false,
        statusCode: 502,
        code: 'auth_failed',
        error:
          'Tavily rejected the configured API key. Verify TAVILY_API_KEY in your local environment.',
      };
    }

    if (response.status === 429) {
      return {
        ok: false,
        statusCode: 429,
        code: 'rate_limited',
        error: 'Tavily rate limit reached. Please wait a moment and try again.',
      };
    }

    if (!response.ok) {
      return {
        ok: false,
        statusCode: 502,
        code: 'upstream_error',
        error: 'Tavily Search returned an unexpected error. Please try again later.',
      };
    }

    const parsed = (await response.json()) as RawTavilyResponse;
    const rawItems = Array.isArray(parsed?.results) ? (parsed.results as RawTavilyResult[]) : [];

    const results: GuidanceSearchResultItem[] = [];
    for (const item of rawItems) {
      if (results.length >= maxResults) break;
      const sanitizedUrl = sanitizeExternalResultUrl(item?.url);
      if (!sanitizedUrl) continue;

      const title =
        typeof item?.title === 'string' && item.title.trim().length > 0
          ? item.title.replace(/\s+/g, ' ').trim().slice(0, 180)
          : sanitizedUrl.domain;

      const summary = truncateSummary(item?.content, 280);
      const score =
        typeof item?.score === 'number' && Number.isFinite(item.score)
          ? Math.max(0, Math.min(1, Math.round(item.score * 100) / 100))
          : null;

      results.push({
        title,
        url: sanitizedUrl.url,
        summary,
        domain: sanitizedUrl.domain,
        score,
      });
    }

    return {
      ok: true,
      results,
      source: 'tavily',
      queriedAt: new Date().toISOString(),
    };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return {
      ok: false,
      statusCode: isAbort ? 504 : 502,
      code: isAbort ? 'timeout' : 'upstream_error',
      error: isAbort
        ? 'Tavily Search request timed out. Please try again.'
        : 'Unable to reach Tavily Search right now. Check network connectivity and try again.',
    };
  } finally {
    clearTimeout(timer);
  }
}
