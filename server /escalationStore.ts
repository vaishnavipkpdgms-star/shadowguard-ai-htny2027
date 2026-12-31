import fs from 'node:fs';
import path from 'node:path';
import {
  validateEscalationMetadata,
  validateEscalationPatch,
} from '../src/engine/escalationSchema';
import {
  BackendEscalationRecord,
  EscalationMetadataPayload,
  EscalationStatus,
} from '../src/engine/types';

/**
 * Local metadata-only persistence store for Phase 4 prototype records.
 *
 * Security invariants:
 * - Persists ONLY validated metadata fields plus optional safe status/coachingNote.
 * - Never writes raw prompts, secrets, masked prompt text, or temporary mappings.
 * - Deduplicates idempotently by eventId.
 * - Uses strict path confinement inside the project's gitignored data/ folder.
 */

export interface EscalationSummary {
  total: number;
  pending: number;
  reviewing: number;
  resolved: number;
  patternTotals: Record<string, number>;
}

const DEFAULT_DATA_DIR = path.resolve(process.cwd(), 'data');
const DEFAULT_STORE_FILE = path.join(DEFAULT_DATA_DIR, 'escalations.local.json');

function projectSafeRecord(record: BackendEscalationRecord): BackendEscalationRecord {
  return {
    eventId: record.eventId,
    timestamp: record.timestamp,
    domain: record.domain,
    detectedPatternTypes: [...record.detectedPatternTypes],
    patternCounts: { ...record.patternCounts },
    strikeCount: record.strikeCount,
    status: record.status,
    receivedAt: record.receivedAt,
    coachingNote: record.coachingNote,
    source: 'extension',
  };
}

export class EscalationStore {
  private readonly records = new Map<string, BackendEscalationRecord>();
  private readonly filePath: string | null;

  constructor(filePath: string | null = DEFAULT_STORE_FILE) {
    this.filePath = filePath ? path.resolve(filePath) : null;
    if (this.filePath) {
      this.loadFromDisk();
    }
  }

  private loadFromDisk(): void {
    if (!this.filePath || !fs.existsSync(this.filePath)) return;
    try {
      const raw = fs.readFileSync(this.filePath, 'utf8');
      const parsed = JSON.parse(raw) as unknown;
      if (!Array.isArray(parsed)) return;

      for (const item of parsed) {
        if (!item || typeof item !== 'object') continue;
        const obj = item as Record<string, unknown>;
        const check = validateEscalationMetadata({
          eventId: obj.eventId,
          timestamp: obj.timestamp,
          domain: obj.domain,
          detectedPatternTypes: obj.detectedPatternTypes,
          patternCounts: obj.patternCounts,
          strikeCount: obj.strikeCount,
          status: obj.status ?? 'pending',
        });
        if (!check.ok) continue;

        const storedStatus: EscalationStatus =
          obj.status === 'reviewing' || obj.status === 'resolved'
            ? obj.status
            : 'pending';

        let safeNote = '';
        if (typeof obj.coachingNote === 'string' && obj.coachingNote.trim()) {
          const noteCheck = validateEscalationPatch({ coachingNote: obj.coachingNote });
          if (noteCheck.ok && noteCheck.value.coachingNote !== undefined) {
            safeNote = noteCheck.value.coachingNote;
          }
        }

        const receivedAt =
          typeof obj.receivedAt === 'string' && !Number.isNaN(Date.parse(obj.receivedAt))
            ? new Date(Date.parse(obj.receivedAt)).toISOString()
            : check.value.timestamp;

        this.records.set(check.value.eventId, {
          ...check.value,
          status: storedStatus,
          receivedAt,
          coachingNote: safeNote,
          source: 'extension',
        });
      }
    } catch {
      // Ignore corrupt local prototype file; start clean rather than exposing raw bytes
      this.records.clear();
    }
  }

  private persistToDisk(): void {
    if (!this.filePath) return;
    const dir = path.dirname(this.filePath);
    fs.mkdirSync(dir, { recursive: true });
    const serialized = JSON.stringify(
      this.list().map(projectSafeRecord),
      null,
      2
    );
    const tmpPath = `${this.filePath}.tmp`;
    fs.writeFileSync(tmpPath, serialized, 'utf8');
    fs.renameSync(tmpPath, this.filePath);
  }

  ingest(payload: EscalationMetadataPayload): {
    duplicate: boolean;
    event: BackendEscalationRecord;
  } {
    const existing = this.records.get(payload.eventId);
    if (existing) {
      return { duplicate: true, event: projectSafeRecord(existing) };
    }

    const record: BackendEscalationRecord = {
      eventId: payload.eventId,
      timestamp: payload.timestamp,
      domain: payload.domain,
      detectedPatternTypes: [...payload.detectedPatternTypes],
      patternCounts: { ...payload.patternCounts },
      strikeCount: payload.strikeCount,
      status: 'pending',
      receivedAt: new Date().toISOString(),
      coachingNote: '',
      source: 'extension',
    };

    this.records.set(record.eventId, record);
    this.persistToDisk();
    return { duplicate: false, event: projectSafeRecord(record) };
  }

  list(statusFilter?: EscalationStatus): BackendEscalationRecord[] {
    const items = Array.from(this.records.values())
      .filter((r) => (statusFilter ? r.status === statusFilter : true))
      .sort((a, b) => Date.parse(b.receivedAt) - Date.parse(a.receivedAt));
    return items.map(projectSafeRecord);
  }

  update(
    eventId: string,
    patch: { status?: EscalationStatus; coachingNote?: string }
  ): BackendEscalationRecord | null {
    const existing = this.records.get(eventId);
    if (!existing) return null;

    const updated: BackendEscalationRecord = {
      ...existing,
      status: patch.status ?? existing.status,
      coachingNote:
        patch.coachingNote !== undefined ? patch.coachingNote : existing.coachingNote,
    };

    this.records.set(eventId, updated);
    this.persistToDisk();
    return projectSafeRecord(updated);
  }

  clearAll(): number {
    const removed = this.records.size;
    this.records.clear();
    this.persistToDisk();
    return removed;
  }

  getSummary(): EscalationSummary {
    const patternTotals: Record<string, number> = {};
    let pending = 0;
    let reviewing = 0;
    let resolved = 0;

    for (const record of this.records.values()) {
      if (record.status === 'pending') pending += 1;
      else if (record.status === 'reviewing') reviewing += 1;
      else if (record.status === 'resolved') resolved += 1;

      for (const [cat, count] of Object.entries(record.patternCounts)) {
        patternTotals[cat] = (patternTotals[cat] ?? 0) + count;
      }
    }

    return {
      total: this.records.size,
      pending,
      reviewing,
      resolved,
      patternTotals,
    };
  }
}
