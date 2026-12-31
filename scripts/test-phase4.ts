import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { AddressInfo } from 'node:net';
import {
  createBypassCounterState,
  markLocalNudge,
  recordRawBypassAttempt,
  resetBypassCounter,
} from '../src/engine/bypassCounter';
import { DEFAULT_POLICY_RULES } from '../src/engine/defaultRules';
import {
  buildRiskExplanation,
  validateEscalationMetadata,
  validateEscalationPatch,
} from '../src/engine/escalationSchema';
import { runLocalMasking, validateRulePattern } from '../src/engine/maskingEngine';
import { EscalationMetadataPayload } from '../src/engine/types';
import {
  isLoopbackBackendUrl,
  sanitizeBackendUrl,
  toMetadataPayload,
} from '../extension/src/shared';
import { EscalationStore } from '../server/escalationStore';
import {
  buildAllowedOrigins,
  isOriginAllowed,
  normalizeExtensionId,
} from '../server/originPolicy';
import { createApiApp } from '../server';

const TEST_EXTENSION_ID = 'abcdefghijklmnopabcdefghijklmnop'; // exact 32 lowercase a-p chars
const WRONG_EXTENSION_ID = 'ponmlkjihgfedcbaponmlkjihgfedcba';

function makeValidPayload(
  overrides: Partial<EscalationMetadataPayload> = {}
): EscalationMetadataPayload {
  return {
    eventId: 'evt-test-phase4-0001',
    timestamp: new Date().toISOString(),
    domain: 'localhost',
    detectedPatternTypes: ['API_KEY', 'EMAIL'],
    patternCounts: { API_KEY: 1, EMAIL: 2 },
    strikeCount: 3,
    status: 'pending',
    ...overrides,
  };
}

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

async function runPhase2RegressionTests() {
  // Verify all default rules pass ReDoS/regex validation
  for (const rule of DEFAULT_POLICY_RULES) {
    const check = validateRulePattern(rule.pattern);
    assert.equal(check.valid, true, `Default rule invalid: ${rule.name}`);
  }

  // Normal prompt unchanged
  const clean = runLocalMasking('Draft a friendly agenda for Friday sync.', DEFAULT_POLICY_RULES);
  assert.equal(clean.hasSensitiveData, false);
  assert.equal(clean.maskedText, 'Draft a friendly agenda for Friday sync.');

  // All 4 primary synthetic categories + multiple matches
  const sample =
    'Key AKIAIOSFODNN7EXAMPLE and email client.rahul@synth-bank.example plus backup alice@acme-synth.example for Project-Orion-Q4-Merger tag FY26-Forecast.';
  const res = runLocalMasking(sample, DEFAULT_POLICY_RULES);
  assert.equal(res.hasSensitiveData, true);
  assert.ok(res.maskedText.includes('[REDACTED_API_KEY_1]'));
  assert.ok(res.maskedText.includes('[REDACTED_EMAIL_1]'));
  assert.ok(res.maskedText.includes('[REDACTED_EMAIL_2]'));
  assert.ok(res.maskedText.includes('[REDACTED_INTERNAL_PROJECT_1]'));
  assert.ok(res.maskedText.includes('[REDACTED_FINANCIAL_TAG_1]'));
  assert.ok(!res.maskedText.includes('AKIAIOSFODNN7EXAMPLE'));
  assert.ok(!res.maskedText.includes('client.rahul@synth-bank.example'));
  assert.ok(!res.maskedText.includes('Project-Orion-Q4-Merger'));
  assert.ok(!res.maskedText.includes('FY26-Forecast'));
  assert.ok(res.temporaryMappings.length >= 5);
  assert.equal(res.categoryCounts.EMAIL, 2);
}

async function runPhase3RegressionTests() {
  // 3-strike bypass state machine
  let state = createBypassCounterState(3);
  state = markLocalNudge(state);
  assert.equal(state.iconState, 'nudge');
  assert.equal(state.consecutiveCount, 0);

  const s1 = recordRawBypassAttempt(state);
  assert.equal(s1.shouldEscalate, false);
  assert.equal(s1.nextState.consecutiveCount, 1);

  const s2 = recordRawBypassAttempt(s1.nextState);
  assert.equal(s2.shouldEscalate, false);
  assert.equal(s2.nextState.consecutiveCount, 2);

  const s3 = recordRawBypassAttempt(s2.nextState);
  assert.equal(s3.shouldEscalate, true);
  assert.equal(s3.nextState.consecutiveCount, 3);
  assert.equal(s3.nextState.iconState, 'alert');

  const reset = resetBypassCounter(s3.nextState);
  assert.equal(reset.consecutiveCount, 0);
  assert.equal(reset.escalated, false);
  assert.equal(reset.iconState, 'active');

  // Verify extension-dist build artifacts & security invariants
  const distDir = path.resolve(process.cwd(), 'extension-dist');
  const manifestPath = path.join(distDir, 'manifest.json');
  assert.ok(fs.existsSync(manifestPath), 'extension-dist/manifest.json missing');

  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as {
    version: string;
    permissions: string[];
    host_permissions: string[];
    content_scripts: Array<{ matches: string[] }>;
  };

  assert.equal(manifest.version, '0.4.0');
  assert.deepEqual(manifest.permissions, ['storage']);
  assert.ok(
    manifest.host_permissions.every(
      (h) => h.startsWith('http://localhost:3000/') || h.startsWith('http://127.0.0.1:3000/')
    ),
    'host_permissions must stay scoped strictly to localhost/127.0.0.1:3000'
  );
  assert.ok(
    manifest.host_permissions.every((h) => !h.includes('<all_urls>')),
    'host_permissions must never include <all_urls>'
  );
  assert.ok(
    manifest.content_scripts[0].matches.every((m) => m.endsWith('/extension-test-ai.html')),
    'content script must remain scoped strictly to /extension-test-ai.html'
  );

  // Content script bundle must stay 100% network-free
  const contentScript = fs.readFileSync(path.join(distDir, 'content-script.js'), 'utf8');
  assert.ok(!/\bfetch\s*\(/.test(contentScript), 'content-script.js must not call fetch()');
  assert.ok(!/XMLHttpRequest/.test(contentScript), 'content-script.js must not use XHR');

  // Background bundle must not contain wildcard chrome-extension://* or external escalation URLs
  const bgScript = fs.readFileSync(path.join(distDir, 'background.js'), 'utf8');
  assert.ok(!bgScript.includes('chrome-extension://*'), 'background.js must not contain wildcard origin');
  assert.ok(
    !bgScript.includes('nebius-enterprise.placeholder.internal/api'),
    'background.js must never call a fake Nebius API'
  );

  // Loopback URL sanitizer rejects external hosts
  assert.equal(isLoopbackBackendUrl('http://localhost:3000/api/escalations'), true);
  assert.equal(isLoopbackBackendUrl('http://127.0.0.1:3000/api/escalations'), true);
  assert.equal(isLoopbackBackendUrl('https://evil.example/api/escalations'), false);
  assert.equal(isLoopbackBackendUrl('http://localhost:3000/api/escalations?raw=1'), false);
  assert.equal(
    sanitizeBackendUrl('https://evil.example/steal'),
    'http://localhost:3000/api/escalations'
  );

  // 7-key projection drops delivery bookkeeping fields
  const projected = toMetadataPayload({
    ...makeValidPayload(),
    status: 'pending',
    deliveryStatus: 'queued_offline',
    lastDeliveryError: 'offline',
  });
  assert.deepEqual(Object.keys(projected).sort(), [
    'detectedPatternTypes',
    'domain',
    'eventId',
    'patternCounts',
    'status',
    'strikeCount',
    'timestamp',
  ]);
}

async function runSchemaAndOriginTests() {
  // Valid payload passes
  const valid = validateEscalationMetadata(makeValidPayload({ status: 'resolved' }));
  assert.equal(valid.ok, true);
  if (valid.ok) {
    // Backend ingestion always normalizes status to pending
    assert.equal(valid.value.status, 'pending');
  }

  // Forbidden fields rejected
  const forbiddenKeys = [
    'prompt',
    'rawPrompt',
    'maskedPrompt',
    'maskedText',
    'secret',
    'originalValue',
    'temporaryMappings',
    'entities',
    'segments',
    'email',
    'url',
  ];
  for (const key of forbiddenKeys) {
    const check = validateEscalationMetadata({
      ...makeValidPayload(),
      [key]: 'SENSITIVE_CANARY_VALUE',
    });
    assert.equal(check.ok, false, `Forbidden key should be rejected: ${key}`);
    assert.ok(!JSON.stringify(check).includes('SENSITIVE_CANARY_VALUE'));
  }

  // Unknown key rejected
  assert.equal(
    validateEscalationMetadata({ ...makeValidPayload(), extraField: 123 }).ok,
    false
  );

  // Invalid values rejected
  assert.equal(validateEscalationMetadata(makeValidPayload({ strikeCount: 2 })).ok, false);
  assert.equal(validateEscalationMetadata(makeValidPayload({ eventId: 'bad' })).ok, false);
  assert.equal(validateEscalationMetadata(makeValidPayload({ timestamp: 'not-a-date' })).ok, false);
  assert.equal(
    validateEscalationMetadata(makeValidPayload({ domain: 'https://example.com/path' })).ok,
    false
  );
  assert.equal(
    validateEscalationMetadata(makeValidPayload({ domain: 'user@example.com' })).ok,
    false
  );
  assert.equal(
    validateEscalationMetadata(
      makeValidPayload({ detectedPatternTypes: ['API_KEY', 'API_KEY'] })
    ).ok,
    false
  );
  assert.equal(
    validateEscalationMetadata(
      makeValidPayload({ patternCounts: { API_KEY: 1 } })
    ).ok,
    false
  );
  assert.equal(
    validateEscalationMetadata(
      makeValidPayload({ patternCounts: { API_KEY: 0, EMAIL: 1 } })
    ).ok,
    false
  );

  // Analyst note privacy validation
  assert.equal(
    validateEscalationPatch({ status: 'reviewing', coachingNote: 'Scheduled team workshop.' }).ok,
    true
  );
  assert.equal(
    validateEscalationPatch({ coachingNote: 'Saw [REDACTED_API_KEY_1] in attempt.' }).ok,
    false
  );
  assert.equal(
    validateEscalationPatch({ coachingNote: 'Key was AKIAIOSFODNN7EXAMPLE' }).ok,
    false
  );
  assert.equal(
    validateEscalationPatch({ coachingNote: 'Contact priya@acme-synth.example' }).ok,
    false
  );
  assert.equal(
    validateEscalationPatch({ coachingNote: 'Project-Orion-Q4-Merger leak' }).ok,
    false
  );
  assert.equal(
    validateEscalationPatch({ coachingNote: 'Tag FY26-Forecast' }).ok,
    false
  );
  assert.equal(validateEscalationPatch({ coachingNote: 'x'.repeat(501) }).ok, false);
  assert.equal(validateEscalationPatch({ rawPrompt: 'secret' }).ok, false);

  // Risk explanation helper
  const riskHigh = buildRiskExplanation(['API_KEY'], { API_KEY: 2 }, 3, 'localhost');
  assert.equal(riskHigh.level, 'High');
  const riskMed = buildRiskExplanation(['INTERNAL_PROJECT'], { INTERNAL_PROJECT: 1 }, 3, 'localhost');
  assert.equal(riskMed.level, 'Elevated');
  const riskMod = buildRiskExplanation(['EMAIL'], { EMAIL: 1 }, 3, 'localhost');
  assert.equal(riskMod.level, 'Moderate');

  // Strict origin policy
  assert.equal(normalizeExtensionId('chrome-extension://*'), null);
  assert.equal(normalizeExtensionId('INVALID_ID'), null);
  assert.equal(normalizeExtensionId(TEST_EXTENSION_ID), TEST_EXTENSION_ID);

  const allowed = buildAllowedOrigins({ port: 3000, extensionId: TEST_EXTENSION_ID });
  assert.equal(isOriginAllowed('http://localhost:3000', allowed), true);
  assert.equal(isOriginAllowed('http://127.0.0.1:3000', allowed), true);
  assert.equal(isOriginAllowed(`chrome-extension://${TEST_EXTENSION_ID}`, allowed), true);
  assert.equal(isOriginAllowed(`chrome-extension://${WRONG_EXTENSION_ID}`, allowed), false);
  assert.equal(isOriginAllowed('chrome-extension://*', allowed), false);
  assert.equal(isOriginAllowed('*', allowed), false);
  assert.equal(isOriginAllowed('https://evil.example', allowed), false);
  assert.equal(isOriginAllowed(undefined, allowed), false);
}

async function runBackendIntegrationTests() {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aegismask-p4-'));
  const storeFile = path.join(tempDir, 'escalations.local.json');
  const store = new EscalationStore(storeFile);
  const { app } = createApiApp({
    port: 3000,
    extensionId: TEST_EXTENSION_ID,
    store,
  });

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address() as AddressInfo;
  assert.equal(address.address, '127.0.0.1', 'Server must bind strictly to 127.0.0.1');
  const port = address.port;

  try {
    // 1. Health endpoint
    const health = await httpRequest({ port, method: 'GET', path: '/api/health' });
    assert.equal(health.status, 200);
    const healthJson = JSON.parse(health.raw) as {
      ok: boolean;
      bindHost: string;
      extensionOriginConfigured: boolean;
    };
    assert.equal(healthJson.ok, true);
    assert.equal(healthJson.bindHost, '127.0.0.1');
    assert.equal(healthJson.extensionOriginConfigured, true);

    const payload = makeValidPayload({ eventId: 'evt-integration-001' });

    // 2. Origin enforcement: missing, wildcard, wrong ext, external all return 403
    const badOrigins: Array<string | undefined> = [
      undefined,
      'chrome-extension://*',
      `chrome-extension://${WRONG_EXTENSION_ID}`,
      'https://external.example',
      '*',
    ];
    for (const badOrigin of badOrigins) {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (badOrigin !== undefined) headers.Origin = badOrigin;
      const res = await httpRequest({
        port,
        method: 'POST',
        path: '/api/escalations',
        headers,
        body: JSON.stringify(payload),
      });
      assert.equal(res.status, 403, `Expected 403 for Origin=${String(badOrigin)}`);
      assert.notEqual(res.headers['access-control-allow-origin'], '*');
    }

    // 3. Valid POST from exact configured Chrome Extension ID returns 201 and echoes exact Origin
    const extOrigin = `chrome-extension://${TEST_EXTENSION_ID}`;
    const created = await httpRequest({
      port,
      method: 'POST',
      path: '/api/escalations',
      headers: {
        Origin: extOrigin,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });
    assert.equal(created.status, 201);
    assert.equal(created.headers['access-control-allow-origin'], extOrigin);
    assert.equal(created.headers['cache-control'], 'no-store');
    assert.equal(created.headers['x-content-type-options'], 'nosniff');
    const createdJson = JSON.parse(created.raw) as {
      ok: boolean;
      duplicate: boolean;
      event: { eventId: string; status: string };
      summary: { total: number; pending: number };
    };
    assert.equal(createdJson.duplicate, false);
    assert.equal(createdJson.event.status, 'pending');
    assert.equal(createdJson.summary.total, 1);

    // 4. Duplicate eventId returns 200 duplicate:true and does not add a second row
    const dup = await httpRequest({
      port,
      method: 'POST',
      path: '/api/escalations',
      headers: {
        Origin: extOrigin,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });
    assert.equal(dup.status, 200);
    const dupJson = JSON.parse(dup.raw) as { duplicate: boolean; summary: { total: number } };
    assert.equal(dupJson.duplicate, true);
    assert.equal(dupJson.summary.total, 1);

    // 5. Forbidden prompt payload rejected (400) without echoing secret
    const canary = 'TOP_SECRET_CANARY_998877';
    const forbidden = await httpRequest({
      port,
      method: 'POST',
      path: '/api/escalations',
      headers: {
        Origin: 'http://localhost:3000',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ ...makeValidPayload({ eventId: 'evt-bad-001' }), rawPrompt: canary }),
    });
    assert.equal(forbidden.status, 400);
    assert.ok(!forbidden.raw.includes(canary), 'Response must never echo rejected secret');

    // 6. Non-JSON Content-Type rejected (415)
    const wrongType = await httpRequest({
      port,
      method: 'POST',
      path: '/api/escalations',
      headers: {
        Origin: 'http://localhost:3000',
        'Content-Type': 'text/plain',
      },
      body: 'hello',
    });
    assert.equal(wrongType.status, 415);

    // 7. Oversized payload (>8kb) rejected (413)
    const huge = await httpRequest({
      port,
      method: 'POST',
      path: '/api/escalations',
      headers: {
        Origin: 'http://localhost:3000',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ ...makeValidPayload(), rawPrompt: 'a'.repeat(9000) }),
    });
    assert.equal(huge.status, 413);

    // 8. PATCH status transitions (pending -> reviewing -> resolved) + analyst note validation
    const patchBadNote = await httpRequest({
      port,
      method: 'PATCH',
      path: `/api/escalations/${payload.eventId}`,
      headers: {
        Origin: 'http://localhost:3000',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ coachingNote: 'User pasted [REDACTED_API_KEY_1]' }),
    });
    assert.equal(patchBadNote.status, 400);

    const patchReview = await httpRequest({
      port,
      method: 'PATCH',
      path: `/api/escalations/${payload.eventId}`,
      headers: {
        Origin: 'http://localhost:3000',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        status: 'reviewing',
        coachingNote: 'Reached out with Nebius onboarding guide.',
      }),
    });
    assert.equal(patchReview.status, 200);
    const reviewJson = JSON.parse(patchReview.raw) as {
      event: { status: string; coachingNote: string };
      summary: { reviewing: number; pending: number };
    };
    assert.equal(reviewJson.event.status, 'reviewing');
    assert.equal(reviewJson.summary.reviewing, 1);
    assert.equal(reviewJson.summary.pending, 0);

    const patchResolved = await httpRequest({
      port,
      method: 'PATCH',
      path: `/api/escalations/${payload.eventId}`,
      headers: {
        Origin: 'http://localhost:3000',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ status: 'resolved' }),
    });
    assert.equal(patchResolved.status, 200);
    assert.equal(
      (JSON.parse(patchResolved.raw) as { summary: { resolved: number } }).summary.resolved,
      1
    );

    const patchMissing = await httpRequest({
      port,
      method: 'PATCH',
      path: '/api/escalations/evt-does-not-exist',
      headers: {
        Origin: 'http://localhost:3000',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ status: 'resolved' }),
    });
    assert.equal(patchMissing.status, 404);

    // 9. Verify persisted JSON file contains only metadata-only keys & survives reload
    const diskRecords = JSON.parse(fs.readFileSync(storeFile, 'utf8')) as Array<
      Record<string, unknown>
    >;
    assert.equal(diskRecords.length, 1);
    assert.equal(diskRecords[0].status, 'resolved');
    const allowedDiskKeys = new Set([
      'eventId',
      'timestamp',
      'domain',
      'detectedPatternTypes',
      'patternCounts',
      'strikeCount',
      'status',
      'receivedAt',
      'coachingNote',
      'source',
    ]);
    for (const k of Object.keys(diskRecords[0])) {
      assert.ok(allowedDiskKeys.has(k), `Unexpected key written to disk: ${k}`);
    }

    const reloadedStore = new EscalationStore(storeFile);
    assert.equal(reloadedStore.list().length, 1);
    assert.equal(reloadedStore.list()[0].coachingNote, 'Reached out with Nebius onboarding guide.');

    // 10. DELETE /api/escalations clears local records cleanly
    const cleared = await httpRequest({
      port,
      method: 'DELETE',
      path: '/api/escalations',
      headers: { Origin: 'http://localhost:3000' },
    });
    assert.equal(cleared.status, 200);
    assert.equal(
      (JSON.parse(cleared.raw) as { cleared: number; summary: { total: number } }).cleared,
      1
    );
    assert.equal(store.list().length, 0);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    fs.rmSync(tempDir, { recursive: true, force: true });
  }

  // 11. Offline backend behavior check (posting to closed loopback port fails cleanly)
  const closedPort = port;
  let offlineFailedGracefully = false;
  try {
    await httpRequest({
      port: closedPort,
      method: 'POST',
      path: '/api/escalations',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(makeValidPayload()),
    });
  } catch (err) {
    offlineFailedGracefully = err instanceof Error;
  }
  assert.equal(offlineFailedGracefully, true, 'Closed loopback port must raise handled error');
}

async function main() {
  const started = Date.now();
  await runPhase2RegressionTests();
  console.log('PASS: Phase 2 masking engine regression suite');
  await runPhase3RegressionTests();
  console.log('PASS: Phase 3 bypass counter & extension-dist security suite');
  await runSchemaAndOriginTests();
  console.log('PASS: Phase 4 schema, analyst note privacy, & strict origin policy suite');
  await runBackendIntegrationTests();
  console.log('PASS: Phase 4 localhost-only Express backend & persistence integration suite');
  console.log(`ALL_PHASE_4_TESTS_PASSED (${Date.now() - started}ms)`);
}

void main().catch((err) => {
  console.error('TEST_FAILURE:', err);
  process.exit(1);
});
