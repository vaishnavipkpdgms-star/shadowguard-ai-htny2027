# AegisMask Chrome Browser Extension (Manifest V3 — Phase 4)

A lightweight, privacy-first Chrome extension built separately from the AegisMask governance dashboard while **reusing the exact shared, tested local masking engine** (`src/engine/`) and **strict metadata validation schema** (`src/engine/escalationSchema.ts`).

## Honest Scope Notice

- **Supported right now:** **ONLY** the documented local test AI webpage:
  - `http://localhost:3000/extension-test-ai.html`
  - `http://127.0.0.1:3000/extension-test-ai.html`
- **Not yet active on external AI sites:** This extension does **not** protect every AI website, and protection is **not** claimed on any domain until it has been explicitly tested and verified there.
- **No Nebius API connection:** The Nebius destination URL defaults to a placeholder (`https://nebius-enterprise.placeholder.internal/workspace`) and can be configured in the popup when an approved enterprise workspace becomes available.
- **Metadata-only Strike-3 delivery (Phase 4):** Clean prompts, Strike 1, Strike 2, **Use Safe Prompt**, and **Open Safely in Nebius** send **zero** network requests. Only a qualifying **3rd consecutive raw bypass** triggers a `POST` of 7 validated metadata fields to the localhost-only backend (`127.0.0.1:3000`).

## Build the Extension

From the project root:

```bash
npm run build:extension
```

This generates a standalone, loadable Chrome extension folder at `extension-dist/` containing:

- `manifest.json` (Manifest V3, `v0.4.0`)
- `background.js` (icon state worker + metadata-only loopback delivery & offline retry)
- `content-script.js` (local interceptor + Shadow DOM amber warning banner — zero `fetch()` / network calls)
- `popup.html`, `popup.css`, `popup.js` (status, category toggles, Extension ID copy button, loopback backend URL, Nebius placeholder URL, offline retry)
- `icons/` (emerald active, amber warning, and rose Strike-3 PNG icons at 16/32/48/128px)
- `test-page/extension-test-ai.html` (offline copy of the local test page)

## Install & Configure Exact Origin Security (`AEGIS_EXTENSION_ID`)

1. Run `npm run build:extension` so `extension-dist/` exists.
2. Open Chrome and navigate to `chrome://extensions`.
3. Enable **Developer mode** using the toggle in the top-right corner.
4. Click **Load unpacked** and select the generated `extension-dist/` folder.
5. Open the **AegisMask** popup and click **Copy ID** next to **Extension ID**.
6. Set that exact 32-character lowercase ID in your local environment (do **not** use wildcards like `chrome-extension://*`):
   ```bash
   AEGIS_EXTENSION_ID="paste_your_32_char_extension_id_here" npm run dev
   ```
   The backend binds strictly to **`127.0.0.1:3000`** (never `0.0.0.0`) and rejects requests from any origin other than `http://localhost:3000`, `http://127.0.0.1:3000`, or your exact configured `chrome-extension://<id>`.
7. Pin **AegisMask** to the Chrome toolbar so you can see the shield icon change between emerald (active), amber (warning), and rose (Strike-3 escalated).

## Test Phase 4 End-to-End Locally

1. Open `http://localhost:3000/extension-test-ai.html` in Chrome.
2. Click **All 4 Categories** and press **Submit Prompt** (or **Enter**).
3. Verify:
   - **Strike 0 → Nudge:** Submission pauses locally, icon turns **amber**, and **no network call** is made.
   - **Use Safe Prompt:** Replaces input with `[REDACTED_*]`, resets counter to `0 / 3`, restores **emerald** icon, and sends **no** escalation metadata.
   - **Bypass Warning & Send Raw (1/3 and 2/3):** Counter advances locally; **no** request is sent to `/api/escalations`.
   - **Bypass Warning & Send Raw (3/3):** `background.js` sends strictly the 7 allowed metadata fields (`eventId`, `timestamp`, `domain`, `detectedPatternTypes`, `patternCounts`, `strikeCount`, `status`) to `http://localhost:3000/api/escalations`.
   - Open the Governance Dashboard at `http://localhost:3000` → **Escalation Queue** and confirm the new `Extension (Live)` record appears with **Pending**, **Reviewing**, and **Resolved** controls, pattern counts, and risk explanation.
4. **Offline & Retry Test:** Stop the backend and trigger Strike 3. Verify the extension does **not** crash and shows **Queued offline** with a **Retry Delivery** button in the popup. Restart the backend and click **Retry Delivery** to deliver the queued metadata cleanly (duplicate `eventId` retries return `200 duplicate: true` without creating duplicates).

## Local Storage & Analyst Note Privacy

- Prototype backend records are stored locally in `data/escalations.local.json`, which is **gitignored** (`data/`). Never commit local incident records.
- Use **Clear Local Records** inside the Escalation Queue to safely delete local prototype records (`DELETE /api/escalations`).
- Optional **Coaching Notes** carry an explicit warning and are validated server-side to reject `[REDACTED_*]` placeholders, API keys, emails, project names, and financial tags.

## Permissions Justification (Minimal by Design)

| Permission | Scope | Why It Is Needed |
| --- | --- | --- |
| `storage` | `chrome.storage.local` only | Persists user toggles, configurable Nebius placeholder URL, loopback backend URL, icon state, integer bypass counter (`0–3`), and metadata-only delivery status. **Never** stores raw prompts, masked prompts, secrets, or mappings. |
| `host_permissions` | `http://localhost:3000/extension-test-ai.html`, `http://127.0.0.1:3000/extension-test-ai.html`, `http://localhost:3000/api/*`, `http://127.0.0.1:3000/api/*` | Limits content script injection strictly to `/extension-test-ai.html` and allows the background worker to deliver Strike-3 metadata strictly to the localhost-only backend. |

No `tabs`, `history`, `webRequest`, `cookies`, or `<all_urls>` permissions are requested.

## Architecture Overview

- **Shared, tested core (`src/engine/`):** `maskingEngine.ts`, `defaultRules.ts`, `bypassCounter.ts`, and `escalationSchema.ts` (exact 7-field metadata validation + note privacy scanner + risk explanation builder).
- **Local backend (`server.ts`, `server/`):** Express server bound strictly to `127.0.0.1`, exact-origin CORS enforcement (`originPolicy.ts`), and atomic metadata-only JSON storage (`escalationStore.ts`).
- **Governance Dashboard (`src/components/`):** React UI displaying live backend escalation records alongside clearly labeled synthetic demo records.
- **Extension (`extension/` → `extension-dist/`):** Decoupled MV3 companion keeping all network delivery inside `background.js`.
