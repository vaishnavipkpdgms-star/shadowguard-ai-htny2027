import { FormEvent, useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  ExternalLink,
  Loader2,
  Lock,
  Search,
  ShieldCheck,
} from 'lucide-react';
import {
  GuidanceSearchResultItem,
  GuidanceTopicId,
  SAFE_GUIDANCE_TOPICS,
  validateGuidanceSearchRequest,
} from '../engine/guidanceSchema';

interface PublicTopic {
  id: GuidanceTopicId;
  label: string;
  category: string;
  description: string;
}

const FALLBACK_TOPICS: PublicTopic[] = SAFE_GUIDANCE_TOPICS.map(
  ({ id, label, category, description }) => ({
    id,
    label,
    category,
    description,
  })
);

export function SecurityGuidanceView() {
  const [topics, setTopics] = useState<PublicTopic[]>(FALLBACK_TOPICS);
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);

  const [selectedTopicId, setSelectedTopicId] = useState<GuidanceTopicId>(
    'shadow-ai-governance'
  );
  const [focus, setFocus] = useState('');

  const [loading, setLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [hasSearched, setHasSearched] = useState(false);
  const [lastQuery, setLastQuery] = useState<string | null>(null);
  const [lastTopicLabel, setLastTopicLabel] = useState<string | null>(null);
  const [queriedAt, setQueriedAt] = useState<string | null>(null);
  const [results, setResults] = useState<GuidanceSearchResultItem[]>([]);

  const loadTopics = useCallback(async () => {
    setStatusError(null);
    try {
      const response = await fetch('/api/guidance/topics', {
        headers: { Accept: 'application/json' },
      });
      if (!response.ok) {
        setConfigured(null);
        setStatusError('Local backend is unavailable. Start the server with npm run dev.');
        return;
      }
      const data = (await response.json()) as {
        ok?: boolean;
        configured?: boolean;
        topics?: PublicTopic[];
      };
      if (data.ok && Array.isArray(data.topics)) {
        setTopics(data.topics);
        setConfigured(Boolean(data.configured));
      } else {
        setConfigured(null);
        setStatusError('Unable to check Tavily configuration status.');
      }
    } catch {
      setConfigured(null);
      setStatusError('Local backend is unavailable. Start the server with npm run dev.');
    }
  }, []);

  useEffect(() => {
    void loadTopics();
  }, [loadTopics]);

  const selectedTopic =
    topics.find((t) => t.id === selectedTopicId) ?? topics[0];

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setSearchError(null);

    const payload = focus.trim()
      ? { topicId: selectedTopicId, focus: focus.trim() }
      : { topicId: selectedTopicId };

    // Client-side pre-validation mirrors the backend safeguard before leaving the browser
    const preCheck = validateGuidanceSearchRequest(payload);
    if (!preCheck.ok) {
      setSearchError(preCheck.error);
      return;
    }

    setLoading(true);
    try {
      const response = await fetch('/api/guidance/search', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(payload),
      });

      const data = (await response.json()) as {
        ok?: boolean;
        code?: string;
        error?: string;
        query?: string;
        queriedAt?: string;
        topic?: { label: string };
        results?: GuidanceSearchResultItem[];
      };

      if (!response.ok || !data.ok) {
        if (data.code === 'not_configured') {
          setConfigured(false);
        }
        setResults([]);
        setHasSearched(false);
        setSearchError(
          data.error ?? 'Unable to retrieve guidance results right now.'
        );
        return;
      }

      setConfigured(true);
      setResults(Array.isArray(data.results) ? data.results : []);
      setLastQuery(data.query ?? null);
      setLastTopicLabel(data.topic?.label ?? selectedTopic.label);
      setQueriedAt(data.queriedAt ?? null);
      setHasSearched(true);
    } catch {
      setResults([]);
      setHasSearched(false);
      setSearchError('Could not reach the local backend on 127.0.0.1:3000.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Privacy & configuration disclosure banner */}
      <div
        className={`flex flex-col gap-3 rounded-xl border px-5 py-4 sm:flex-row sm:items-start sm:justify-between ${
          configured === true
            ? 'border-emerald-200 bg-emerald-50/70'
            : configured === false
              ? 'border-amber-200 bg-amber-50/70'
              : 'border-slate-200 bg-white'
        }`}
      >
        <div className="flex items-start gap-3 text-xs leading-relaxed text-[#0F172A]">
          <Lock
            className={`mt-0.5 h-4 w-4 shrink-0 ${
              configured === true
                ? 'text-[#059669]'
                : configured === false
                  ? 'text-[#D97706]'
                  : 'text-slate-500'
            }`}
          />
          <div>
            <p className="font-semibold text-[#0F172A]">
              {configured === true
                ? 'Tavily Search key detected on local backend (server-only)'
                : configured === false
                  ? 'Tavily Search not connected yet — TAVILY_API_KEY is not set'
                  : 'Checking local Tavily Search configuration'}
            </p>
            <p className="mt-1 text-slate-700">
              {configured === false
                ? 'Set TAVILY_API_KEY in your local .env file and restart the server to run live guidance searches. Raw prompts, emails, API keys, confidential text, employee IDs, and [REDACTED_*] placeholders are strictly blocked before leaving the server.'
                : 'Requests go strictly through the local Express backend using allowlisted cybersecurity and privacy topics. Raw prompts, secrets, emails, employee IDs, and placeholder mappings are never sent to Tavily.'}
            </p>
            {statusError && (
              <p className="mt-1.5 font-medium text-[#DC2626]">{statusError}</p>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={() => void loadTopics()}
          className="inline-flex items-center justify-center rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-medium text-[#0F172A] hover:bg-slate-50 whitespace-nowrap shrink-0"
        >
          Recheck Status
        </button>
      </div>

      {/* Topic selection + search form */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <section className="xl:col-span-5 rounded-xl border border-[#CBD5E1] bg-white p-5 space-y-4">
          <div>
            <h2 className="font-display text-base font-bold text-[#0F172A]">
              Safe Guidance Topics
            </h2>
            <p className="text-xs text-slate-500">
              Select a curated cybersecurity or privacy topic (arbitrary URLs disabled)
            </p>
          </div>

          <div className="space-y-2">
            {topics.map((topic) => {
              const active = topic.id === selectedTopicId;
              return (
                <button
                  key={topic.id}
                  type="button"
                  onClick={() => {
                    setSelectedTopicId(topic.id);
                    setSearchError(null);
                  }}
                  className={`w-full rounded-lg border px-3.5 py-3 text-left transition-colors ${
                    active
                      ? 'border-[#1D4ED8] bg-blue-50/70'
                      : 'border-slate-200 bg-[#F8FAFC] hover:border-slate-300 hover:bg-white'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-[#0F172A]">
                      {topic.label}
                    </span>
                    <span className="text-[11px] font-medium text-slate-500 shrink-0">
                      {topic.category}
                    </span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">
                    {topic.description}
                  </p>
                </button>
              );
            })}
          </div>
        </section>

        <section className="xl:col-span-7 space-y-5">
          <form
            onSubmit={(e) => void handleSubmit(e)}
            className="rounded-xl border border-[#CBD5E1] bg-white p-5 space-y-4"
          >
            <div>
              <h2 className="font-display text-base font-bold text-[#0F172A]">
                Search External Guidance: {selectedTopic.label}
              </h2>
              <p className="text-xs text-slate-500">
                Optional short refinement only — never paste prompts, emails, keys, project names, or URLs.
              </p>
            </div>

            <div className="flex flex-col gap-2.5 sm:flex-row">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={focus}
                  onChange={(e) => {
                    setFocus(e.target.value);
                    if (searchError) setSearchError(null);
                  }}
                  maxLength={80}
                  placeholder="Optional focus (e.g., AWS IAM, healthcare, SOC 2)"
                  aria-label="Optional non-sensitive search focus"
                  className="w-full rounded-lg border border-[#CBD5E1] bg-white py-2.5 pl-9 pr-3 text-sm text-[#0F172A] placeholder:text-slate-400 focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#1D4ED8] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#1E40AF] disabled:cursor-wait disabled:opacity-70 whitespace-nowrap shrink-0"
              >
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Searching…
                  </>
                ) : (
                  <>
                    <BookOpen className="h-4 w-4" />
                    Search Guidance
                  </>
                )}
              </button>
            </div>

            <p className="text-[11px] leading-relaxed text-slate-500">
              Non-sensitive query screen checks input locally and again on the backend
              before forwarding a general query to Tavily. API credentials never leave the server.
            </p>

            {searchError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs leading-relaxed text-rose-900"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#DC2626]" />
                <span>{searchError}</span>
              </div>
            )}
          </form>

          {/* Results area */}
          <div className="rounded-xl border border-[#CBD5E1] bg-white overflow-hidden">
            <div className="flex flex-col gap-1 border-b border-slate-200 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="font-display text-sm font-bold text-[#0F172A]">
                  Guidance Results
                </h3>
                <p className="text-xs text-slate-500">
                  {hasSearched && lastTopicLabel
                    ? `${results.length} source${results.length === 1 ? '' : 's'} for ${lastTopicLabel}`
                    : 'Titles, links, and concise summaries appear here after a search'}
                </p>
              </div>
              {queriedAt && (
                <span className="font-mono text-[11px] text-slate-500">
                  {new Date(queriedAt).toLocaleTimeString()}
                </span>
              )}
            </div>

            {loading ? (
              <div className="flex items-center justify-center gap-2.5 px-5 py-12 text-sm text-slate-600">
                <Loader2 className="h-4 w-4 animate-spin text-[#1D4ED8]" />
                <span>Querying Tavily through the local backend…</span>
              </div>
            ) : !hasSearched ? (
              <div className="px-5 py-12 text-center">
                <ShieldCheck className="mx-auto h-7 w-7 text-slate-300" />
                <p className="mt-2.5 text-sm font-medium text-[#0F172A]">
                  Ready to look up security &amp; privacy references
                </p>
                <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-slate-500">
                  Pick a safe topic on the left and click <strong>Search Guidance</strong>.
                  No search runs automatically and no local prompt data is ever shared.
                </p>
              </div>
            ) : results.length === 0 ? (
              <div className="px-5 py-12 text-center">
                <Search className="mx-auto h-6 w-6 text-slate-300" />
                <p className="mt-2 text-sm font-medium text-[#0F172A]">
                  No guidance articles matched that query
                </p>
                <p className="mx-auto mt-1 max-w-sm text-xs text-slate-500">
                  Try removing the optional focus phrase or selecting another curated topic.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                {lastQuery && (
                  <div className="bg-[#F8FAFC] px-5 py-2.5 text-[11px] text-slate-600">
                    General query sent:{' '}
                    <span className="font-mono text-[#0F172A]">{lastQuery}</span>
                  </div>
                )}
                {results.map((item) => (
                  <article key={item.url} className="px-5 py-4 hover:bg-slate-50/70 transition-colors">
                    <div className="flex items-start justify-between gap-3">
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="group inline-flex items-start gap-1.5 text-sm font-semibold text-[#1D4ED8] hover:text-[#1E40AF]"
                      >
                        <span className="leading-snug">{item.title}</span>
                        <ExternalLink className="mt-0.5 h-3.5 w-3.5 shrink-0 opacity-70 group-hover:opacity-100" />
                      </a>
                      <span className="font-mono text-[11px] text-slate-500 shrink-0">
                        {item.domain}
                      </span>
                    </div>
                    {item.summary && (
                      <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                        {item.summary}
                      </p>
                    )}
                    <p className="mt-1.5 truncate font-mono text-[11px] text-slate-400">
                      {item.url}
                    </p>
                  </article>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
