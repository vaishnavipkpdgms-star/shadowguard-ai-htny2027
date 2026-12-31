/**
 * Strict Origin & CORS policy for the AegisMask local backend.
 *
 * Security invariants:
 * - Never allows wildcard origins (`*` or `chrome-extension://*`).
 * - Allows only the exact local dashboard origins (localhost / 127.0.0.1 on the configured port)
 *   and the single configured AegisMask Chrome extension ID (32 lowercase letters a-p).
 * - Rejects external origins and mutating requests lacking an allowlisted Origin.
 */

const CHROME_EXTENSION_ID_PATTERN = /^[a-p]{32}$/;

export interface OriginPolicyConfig {
  port: number;
  extensionId?: string;
}

export function normalizeExtensionId(raw?: string): string | null {
  if (!raw) return null;
  const trimmed = raw.trim().toLowerCase();
  return CHROME_EXTENSION_ID_PATTERN.test(trimmed) ? trimmed : null;
}

export function buildAllowedOrigins(config: OriginPolicyConfig): ReadonlySet<string> {
  const allowed = new Set<string>([
    `http://localhost:${config.port}`,
    `http://127.0.0.1:${config.port}`,
  ]);

  const extId = normalizeExtensionId(config.extensionId);
  if (extId) {
    allowed.add(`chrome-extension://${extId}`);
  }

  return allowed;
}

export function isOriginAllowed(
  originHeader: string | undefined,
  allowedOrigins: ReadonlySet<string>
): boolean {
  if (!originHeader || typeof originHeader !== 'string') return false;
  const normalized = originHeader.trim();
  if (normalized.includes('*')) return false;
  return allowedOrigins.has(normalized);
}
