import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { AddressInfo } from 'node:net';
import {
  getPublicGuidanceTopics,
  sanitizeExternalResultUrl,
  truncateSummary,
  validateGuidanceSearchRequest,
} from '../src/engine/guidanceSchema';
import {
  FetchLike,
  TAVILY_SEARCH_ENDPOINT,
  isTavilyConfigured,
  searchTavilyGuidance,
} from '../server/tavilyClient';
import { EscalationStore } from '../server/escalationStore';
import { createApiApp } from '../server';

const FAKE_TAVILY_KEY = 'tvly-MOCK-ONLY-DO-NOT-USE-1234567890';
const TEST_EXTENSION_ID = 'abcdefghijklmnopabcdefghijklmnop';

async function httpRequest(options: {
  port: number;
  method: string;
  path: string;
  headers?: Record<string, string>;
  body?: string;
}): Promise<{ status: number; headers: http.IncomingHttpHeaders; raw: string }> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: options.port,
        method: options.method,
        path: options.path,
        headers: options.headers,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
        res.on('end', () => {
          resolve({
            status: res.statusCode ?? 0,
            headers: res.headers,
            raw: Buffer.concat(chunks).toString('utf8'),
          });
        });
      }
    );
    req.on('error', reject);
    if (options.body !== undefined) {
      req.write(options.body);
    }
    req.end();
  });
}

function runSchemaAndUrlTests() {
  const topics = getPublicGuidanceTopics();
  assert.ok(topics.length >= 4, 'Expected curated safe guidance topics');
  assert.ok(
    topics.every((t) => !('baseQuery' in t)),
    'Public topic catalog should omit internal baseQuery field'
  );

  // Valid requests
  const baseValid = validateGuidanceSearchRequest({ topicId: 'shadow-ai-governance' });
  assert.equal(baseValid.ok, true);

  const focusValid = validateGuidanceSearchRequest({
    topicId: 'api-key-rotation',
    focus: 'AWS IAM SOC 2',
  });
  assert.equal(focusValid.ok, true);
  if (focusValid.ok) {
    assert.ok(focusValid.value.finalQuery.includes('AWS IAM SOC 2'));
  }

  // Unsupported topic rejected
  assert.equal(
    validateGuidanceSearchRequest({ topicId: 'arbitrary-web-search' }).ok,
    false
  );

  // Forbidden keys rejected without echoing values
  const canary = 'SECRET_CANARY_XYZZY_999';
  const forbiddenKeys = [
    'prompt',
    'rawPrompt',
    'maskedPrompt',
    'apiKey',
    'api_key',
    'tavilyApiKey',
    'temporaryMappings',
    'email',
    'employeeId',
    'url',
    'targetUrl',
    'include_domains',
  ];
  for (const key of forbiddenKeys) {
    const res = validateGuidanceSearchRequest({
      topicId: 'browser-dlp',
      [key]: canary,
    });
    assert.equal(res.ok, false, `Expected forbidden key rejected: ${key}`);
    assert.ok(!JSON.stringify(res).includes(canary));
  }

  // Sensitive focus values rejected without echoing input
  const unsafeFocusValues = [
    'AKIAIOSFODNN7EXAMPLE',
    'alice@acme-synth.example',
    'Project-Orion-Q4-Merger',
    'FY26-Forecast',
    '[REDACTED_API_KEY_1]',
    'EMP-48219',
    'https://evil.example/fetch-me',
    'http://127.0.0.1:3000/api/health',
    'javascript:alert(1)',
    '192.168.1.10',
    '+1-555-014-8821',
    'a'.repeat(81),
  ];
  for (const value of unsafeFocusValues) {
    const res = validateGuidanceSearchRequest({
      topicId: 'browser-dlp',
      focus: value,
    });
    assert.equal(res.ok, false, `Expected sensitive focus rejected: ${value}`);
    assert.ok(!JSON.stringify(res).includes(value), `Error echoed sensitive input: ${value}`);
  }

  // External result URL sanitizer (prevents javascript:, data:, loopback, private IP links)
  assert.deepEqual(
    sanitizeExternalResultUrl('https://owasp.org/www-project-top-10-for-large-language-model-applications/'),
    {
      url: 'https://owasp.org/www-project-top-10-for-large-language-model-applications/',
      domain: 'owasp.org',
    }
  );
  assert.equal(sanitizeExternalResultUrl('javascript:alert(1)'), null);
  assert.equal(sanitizeExternalResultUrl('data:text/html,<script>alert(1)</script>'), null);
  assert.equal(sanitizeExternalResultUrl('http://localhost:3000/admin'), null);
  assert.equal(sanitizeExternalResultUrl('http://127.0.0.1:8080/internal'), null);
  assert.equal(sanitizeExternalResultUrl('http://169.254.169.254/latest/meta-data'), null);
  assert.equal(sanitizeExternalResultUrl('http://10.0.0.5/secret'), null);
  assert.equal(sanitizeExternalResultUrl('https://user:pass@example.com'), null);
  assert.equal(sanitizeExternalResultUrl('http://internal.local/doc'), null);

  // Summary truncation
  assert.equal(truncateSummary('  a   b  c ', 20), 'a b c');
  assert.ok(truncateSummary('word '.repeat(100), 120).length <= 120);
}

async function runMockedClientTests() {
  assert.equal(isTavilyConfigured(''), false);
  assert.equal(isTavilyConfigured('   '), false);
  assert.equal(isTavilyConfigured(FAKE_TAVILY_KEY), true);

  // Missing key returns 503 not_configured without calling fetch
  let fetchCalled = false;
  const noKey = await searchTavilyGuidance({
    query: 'shadow AI governance',
    apiKey: '',
    fetchImpl: (async () => {
      fetchCalled = true;
      throw new Error('Should not be called');
    }) as FetchLike,
  });
  assert.equal(noKey.ok, false);
  if (!noKey.ok) {
    assert.equal(noKey.code, 'not_configured');
    assert.equal(noKey.statusCode, 503);
  }
  assert.equal(fetchCalled, false);

  // Valid mocked Tavily response: verifies hardcoded endpoint, Bearer header, URL sanitization
  let capturedUrl = '';
  let capturedAuth = '';
  let capturedBody = '';
  const mockSuccess: FetchLike = async (input, init) => {
    capturedUrl = String(input);
    const headers = new Headers(init?.headers);
    capturedAuth = headers.get('Authorization') ?? '';
    capturedBody = typeof init?.body === 'string' ? init.body : '';
    return new Response(
      JSON.stringify({
        results: [
          {
            title: 'NIST AI Risk Management Framework',
            url: 'https://www.nist.gov/itl/ai-risk-management-framework',
            content: 'Guidance for managing risks in enterprise AI systems.',
            score: 0.9421,
          },
          {
            title: 'Unsafe Script Link',
            url: 'javascript:alert(1)',
            content: 'Should be dropped by sanitizer.',
            score: 0.99,
          },
          {
            title: 'Unsafe Localhost Link',
            url: 'http://127.0.0.1:3000/api/health',
            content: 'Should be dropped by sanitizer.',
            score: 0.95,
          },
          {
            title: 'OWASP Secrets Management Cheat Sheet',
            url: 'https://cheatsheetseries.owasp.org/cheatsheets/Secrets_Management_Cheat_Sheet.html',
            content: 'Best practices for rotating and protecting API keys.',
            score: 0.88,
          },
        ],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  };

  const okRes = await searchTavilyGuidance({
    query: 'OWASP secrets management',
    apiKey: FAKE_TAVILY_KEY,
    fetchImpl: mockSuccess,
  });
  assert.equal(capturedUrl, TAVILY_SEARCH_ENDPOINT);
  assert.equal(capturedAuth, `Bearer ${FAKE_TAVILY_KEY}`);
  assert.ok(!capturedBody.includes(FAKE_TAVILY_KEY), 'API key must stay out of JSON body');
  assert.equal(okRes.ok, true);
  if (okRes.ok) {
    assert.equal(okRes.results.length, 2, 'Unsafe URLs must be filtered out');
    assert.equal(okRes.results[0].domain, 'www.nist.gov');
    assert.equal(okRes.results[0].score, 0.94);
    assert.equal(okRes.results[1].domain, 'cheatsheetseries.owasp.org');
    assert.ok(!JSON.stringify(okRes).includes(FAKE_TAVILY_KEY));
  }

  // Empty result list
  const emptyRes = await searchTavilyGuidance({
    query: 'shadow AI governance',
    apiKey: FAKE_TAVILY_KEY,
    fetchImpl: (async () =>
      new Response(JSON.stringify({ results: [] }), { status: 200 })) as FetchLike,
  });
  assert.equal(emptyRes.ok, true);
  if (emptyRes.ok) {
    assert.deepEqual(emptyRes.results, []);
  }

  // Auth error (401) mapped safely without leaking key
  const authErr = await searchTavilyGuidance({
    query: 'shadow AI governance',
    apiKey: FAKE_TAVILY_KEY,
    fetchImpl: (async () =>
      new Response(`invalid key ${FAKE_TAVILY_KEY}`, { status: 401 })) as FetchLike,
  });
  assert.equal(authErr.ok, false);
  if (!authErr.ok) {
    assert.equal(authErr.code, 'auth_failed');
    assert.equal(authErr.statusCode, 502);
    assert.ok(!JSON.stringify(authErr).includes(FAKE_TAVILY_KEY));
  }

  // Rate limit (429)
  const rateErr = await searchTavilyGuidance({
    query: 'shadow AI governance',
    apiKey: FAKE_TAVILY_KEY,
    fetchImpl: (async () => new Response('too many', { status: 429 })) as FetchLike,
  });
  assert.equal(rateErr.ok, false);
  if (!rateErr.ok) {
    assert.equal(rateErr.code, 'rate_limited');
    assert.equal(rateErr.statusCode, 429);
  }

  // Timeout (AbortError)
  const abortErr = await searchTavilyGuidance({
    query: 'shadow AI governance',
    apiKey: FAKE_TAVILY_KEY,
    fetchImpl: (async () => {
      const e = new Error('aborted');
      e.name = 'AbortError';
      throw e;
    }) as FetchLike,
  });
  assert.equal(abortErr.ok, false);
  if (!abortErr.ok) {
    assert.equal(abortErr.code, 'timeout');
    assert.equal(abortErr.statusCode, 504);
  }
}

async function runBackendRouteTests() {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aegismask-tavily-'));
  const store = new EscalationStore(path.join(tempDir, 'escalations.local.json'));

  let upstreamCallCount = 0;
  const mockFetch: FetchLike = async () => {
    upstreamCallCount += 1;
    return new Response(
      JSON.stringify({
        results: [
          {
            title: 'Enterprise Shadow AI Policy Guide',
            url: 'https://www.cisa.gov/resources-tools/resources',
            content: 'Practical guidance for mitigating unapproved AI tool usage.',
            score: 0.91,
          },
          {
            title: 'Bad Data URL',
            url: 'data:text/html,oops',
            content: 'Dropped',
          },
        ],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  };

  // App 1: unconfigured key
  const unconfigured = createApiApp({
    port: 3000,
    extensionId: TEST_EXTENSION_ID,
    store,
    tavilyApiKey: '',
    tavilyFetch: mockFetch,
  });
  const srvUnconf = http.createServer(unconfigured.app);
  await new Promise<void>((resolve) => srvUnconf.listen(0, '127.0.0.1', resolve));
  const portUnconf = (srvUnconf.address() as AddressInfo).port;

  try {
    const statusRes = await httpRequest({
      port: portUnconf,
      method: 'GET',
      path: '/api/guidance/topics',
    });
    assert.equal(statusRes.status, 200);
    const statusJson = JSON.parse(statusRes.raw) as { configured: boolean; topics: unknown[] };
    assert.equal(statusJson.configured, false);
    assert.ok(statusJson.topics.length >= 4);

    const searchRes = await httpRequest({
      port: portUnconf,
      method: 'POST',
      path: '/api/guidance/search',
      headers: { Origin: 'http://localhost:3000', 'Content-Type': 'application/json' },
      body: JSON.stringify({ topicId: 'shadow-ai-governance' }),
    });
    assert.equal(searchRes.status, 503);
    assert.equal(upstreamCallCount, 0);
  } finally {
    await new Promise<void>((resolve) => srvUnconf.close(() => resolve()));
  }

  // App 2: configured mocked key
  const configured = createApiApp({
    port: 3000,
    extensionId: TEST_EXTENSION_ID,
    store,
    tavilyApiKey: FAKE_TAVILY_KEY,
    tavilyFetch: mockFetch,
  });
  const srvConf = http.createServer(configured.app);
  await new Promise<void>((resolve) => srvConf.listen(0, '127.0.0.1', resolve));
  const portConf = (srvConf.address() as AddressInfo).port;

  try {
    // Topics endpoint reveals boolean configured status only (never the key)
    const topicsRes = await httpRequest({
      port: portConf,
      method: 'GET',
      path: '/api/guidance/topics',
      headers: { Origin: 'http://localhost:3000' },
    });
    assert.equal(topicsRes.status, 200);
    assert.ok(!topicsRes.raw.includes(FAKE_TAVILY_KEY));
    assert.equal((JSON.parse(topicsRes.raw) as { configured: boolean }).configured, true);

    // Extension origin blocked from Tavily endpoints (dashboard-only)
    const extBlocked = await httpRequest({
      port: portConf,
      method: 'POST',
      path: '/api/guidance/search',
      headers: {
        Origin: `chrome-extension://${TEST_EXTENSION_ID}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ topicId: 'shadow-ai-governance' }),
    });
    assert.equal(extBlocked.status, 403);

    // External origin blocked
    const externalBlocked = await httpRequest({
      port: portConf,
      method: 'POST',
      path: '/api/guidance/search',
      headers: {
        Origin: 'https://evil.example',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ topicId: 'shadow-ai-governance' }),
    });
    assert.equal(externalBlocked.status, 403);

    // Sensitive focus blocked BEFORE calling Tavily
    const sensitive = await httpRequest({
      port: portConf,
      method: 'POST',
      path: '/api/guidance/search',
      headers: { Origin: 'http://localhost:3000', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        topicId: 'api-key-rotation',
        focus: 'AKIAIOSFODNN7EXAMPLE',
      }),
    });
    assert.equal(sensitive.status, 400);
    assert.ok(!sensitive.raw.includes('AKIAIOSFODNN7EXAMPLE'));
    assert.equal(upstreamCallCount, 0);

    // Valid search succeeds and filters unsafe URLs without leaking key
    const okSearch = await httpRequest({
      port: portConf,
      method: 'POST',
      path: '/api/guidance/search',
      headers: { Origin: 'http://localhost:3000', 'Content-Type': 'application/json' },
      body: JSON.stringify({ topicId: 'shadow-ai-governance', focus: 'healthcare' }),
    });
    assert.equal(okSearch.status, 200);
    assert.equal(upstreamCallCount, 1);
    assert.ok(!okSearch.raw.includes(FAKE_TAVILY_KEY));
    const okJson = JSON.parse(okSearch.raw) as {
      ok: boolean;
      source: string;
      results: Array<{ url: string; domain: string; title: string }>;
    };
    assert.equal(okJson.source, 'tavily');
    assert.equal(okJson.results.length, 1);
    assert.equal(okJson.results[0].domain, 'www.cisa.gov');
  } finally {
    await new Promise<void>((resolve) => srvConf.close(() => resolve()));
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

function runClientSecretExposureAudit() {
  const dirsToScan = ['src', 'extension'];
  for (const dir of dirsToScan) {
    const abs = path.resolve(process.cwd(), dir);
    if (!fs.existsSync(abs)) continue;
    const walk = (folder: string) => {
      for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
        const full = path.join(folder, entry.name);
        if (entry.isDirectory()) {
          walk(full);
        } else if (/\.(ts|tsx|js|jsx|html|json|css)$/.test(entry.name)) {
          const text = fs.readFileSync(full, 'utf8');
          assert.ok(
            !text.includes('process.env.TAVILY_API_KEY'),
            `Secret env ref must not appear in client file: ${full}`
          );
          assert.ok(
            !text.includes('VITE_TAVILY_API_KEY'),
            `Tavily key must never use VITE_ prefix: ${full}`
          );
          assert.ok(
            !text.includes('api.tavily.com'),
            `Client/extension code must not call Tavily directly: ${full}`
          );
        }
      }
    };
    walk(abs);
  }
}

async function main() {
  const started = Date.now();
  runSchemaAndUrlTests();
  console.log('PASS: Tavily guidance topic schema, privacy screen, & URL sanitizer');
  await runMockedClientTests();
  console.log('PASS: Mocked Tavily client (hardcoded endpoint, auth header, empty/errors/timeout)');
  await runBackendRouteTests();
  console.log('PASS: Express guidance routes (origin rules, extension block, 503 unconfigured, 200 mocked)');
  runClientSecretExposureAudit();
  console.log('PASS: Client & extension secret-exposure audit');
  console.log(`ALL_TAVILY_TESTS_PASSED (${Date.now() - started}ms)`);
}

void main().catch((err) => {
  console.error('TAVILY_TEST_FAILURE:', err);
  process.exit(1);
});
