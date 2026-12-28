# Optional cloud sync — preparation only

Status: design spike, based on Marshalling Logbook v0.9.114 on main, reviewed 2026-12-28.
No runtime integration, no hosted project, no configuration, no keys, no operational records.
Do not merge or deploy this as a working cloud feature. The Assessor App is out of scope.

## Current storage audit

- index.html loads app.js and update-ui.js; the current app has no Supabase dependency.
- app.js uses the existing localStorage database key `amh-v03` and a shared in-memory db object.
- Existing docking and shift IDs are strings, with UUIDs for new entries where supported; preserve legacy IDs verbatim. Existing registration normalization and repair remain local.
- save() is the usual persistence path, but full replacement restore and banner save write the key directly. Do not patch only save() or monkey-patch global localStorage.
- The full JSON exporter writes db + exportedAt; prepareFullRestore validates rows, settings, photos and unique IDs. Merge import has a separate path. Full restore confirms replacement and commits local storage before reloading. Existing backups must remain compatible.
- Theme, collection sort, history preferences and other UI preferences live in separate storage keys. Existing JSON export does not capture every separate key. Never capture all localStorage; it may include unrelated data or authentication sessions.
- Collection and statistics are derived from source records; recalculate rather than syncing counters.
- Photos/banner can be base64 and exceed the proposed text limit. Keep them local and retain manual export. Any future cloud media needs separate consent, private Storage policies, a quota and its own backup strategy.
- The service worker already handles app caching and update workflow; preserve its behavior and verify offline cold starts before release.

## Approval gates and data scope

1. No hosted resources until the project owner approves cost, exact EU region and provider.
2. Before any real data upload, review company authorization, data classification and privacy/DPA/retention with the appropriate stakeholders. Account opt-in does not replace organizational approval.
3. Start with synthetic records only, then an explicitly approved minimal field allowlist. Do not automatically upload free-text notes, medical or technical descriptions, VDGS fault details, personal identifiers embedded in records, aircraft photos, banners, or exact operational records until the specific scope is approved. No shared cross-user statistics. A cloud restore may only restore the fields actually synchronized, not a complete manual backup.
4. Production remains opt-in, off by default. Local-only mode must never import the Supabase SDK, contact its endpoints or require a login.

## Architecture proposed

- Static PWA remains on GitHub Pages; Supabase Auth + Postgres for cloud users. Choose exact region Frankfurt (eu-central-1), not broad Europe. Use invitation-only registration initially, verified email and password reset via approved custom SMTP. Optional MFA; validate redirect allowlists and revoke sessions on account change. Never put secret/service-role keys in browser code or Git.
- Each record is keyed by owner, entity kind and existing record ID; settings must have stable IDs and an explicit allowlist. Model dockings, shifts, archives and selected preferences individually. Do not overwrite an entire remote snapshot.
- The SQL draft exposes own-row SELECT with RLS and no direct writes; one atomic, explicitly owner-scoped RPC checks expected revision then applies an edit, delete or restore. Server-generated revision and timestamps avoid trusting device clocks. The RPC is privileged: review its owner, grants, search path, return values and authorization carefully before enabling. The payload schema is intentionally generic for this spike; field-level validation and limits are a production gate.
- Use an IndexedDB account-scoped durable outbox and acknowledged shadow records, with a single sync worker (cross-tab lock or equivalent). Persist each local change and its queued mutation atomically in one IndexedDB transaction once cloud mode is enabled. Until migration, keep legacy localStorage as authoritative. Do not treat a failed local write as success. Do not run network requests during service-worker background tasks unless separately tested.
- Pull paginated records in predictable key order, including tombstones, then reconcile queued actions against server revisions. For initial beta use repeated full, paginated account snapshots with final re-check; use a server commit-safe change feed/cursor for larger datasets. Do not use client timestamps or an unverified max timestamp as an incremental cursor. Sync on foreground startup, explicit button and reconnect; exponential backoff; no guarantee of sync while PWA closed.
- Persist pending mutation UUID and exact payload until acknowledgement; one outstanding mutation per record, queue later edits separately. A retry of the latest accepted action is recognized; if another mutation has intervened, show conflict instead of replaying. Pending actions must survive refresh, offline, auth expiration and crash. Never mark synchronized until the server confirms the revision and the local acknowledgement was committed.
- State display: local only, pending, syncing, synced, conflict, unavailable, reauthentication needed. Never promise recovery of data not yet uploaded.

## Migration and account switching

1. Export and verify a local JSON backup before enabling; leave original storage and old backup untouched until migration has been verified.
2. Authenticate first. Read the selected account's cloud rows, confirm account ID/email, show local/cloud counts and the approved scope.
3. Validate local records using existing import rules. Preserve stable IDs, empty historical time fields and unknown IDs; do not generate replacements on retries. Stage candidate records in an account-specific IndexedDB namespace. First sync: classify local-only, cloud-only and matching IDs; matching IDs and probable duplicates (different IDs) require review. Never infer deletion because a row is absent.
4. Preview merges and explicit consent; apply/upload only approved data. On error, keep local backup and outbox. Confirm server acknowledgements and reconcile counts before declaring complete. On new phone, download owned cloud rows before allowing any empty state to upload.
5. On logout/switch, stop requests and reject late responses for previous account; local profiles/outboxes must not cross accounts. Prompt to handle unsynced changes, and distinguish removing local copies from deleting cloud data. A local-only legacy database can only be claimed with explicit confirmation; don't silently attach it to the next login.
6. Existing merge import remains explicit additions; replacement restore while cloud is enabled must pause sync, preview all changes and never infer cloud deletion. Keep a recoverable before-image. Export format stays readable by older versions; don't include secrets/auth tokens in any backup.

## Conflicts and recovery

- If current server revision differs from an edit's base revision, retain both versions and offer keep local, keep cloud, or manually merge with explicit confirmation; resubmit against latest server revision. Never automatically pick by phone time.
- Explicit delete creates a tombstone with server timestamp; stale edits cannot revive deleted rows. Restore is available within a proposed 30 days, subject to retention approval. Restore uses revision matching.
- Before launch implement a trusted scheduled retention job to scrub expired deleted payloads while retaining minimal tombstone IDs to stop stale resurrection. Test complete account deletion and recovery limitations; retain backups according to agreed policy. A 30-day trash is not a provider backup. Never silently purge pending local edits.
- Keep existing manual exports, and independent encrypted provider DB dumps with tested restoration. Provider daily DB backups do not cover files in Storage; restoration of one colleague must not roll back all colleagues in production.

## Cost and residency (official sources checked 2026-12-28)

Free: $0/mo, 500 MB DB, 50k MAU, 5 GB egress, no automatic backups, may pause after a week of inactivity. Pro: starts $25/mo, first project included, 8 GB disk, 100k MAU, 250 GB egress, daily backups retained 7 days, no inactivity pausing. Extra projects, email service, taxes and overage may cost extra; no subscription authorized.
- https://supabase.com/pricing
- https://supabase.com/docs/guides/platform/regions
- https://supabase.com/docs/guides/platform/backups
- https://supabase.com/legal/privacy-resources/data-residency-and-transfers-faq
- https://supabase.com/docs/guides/security/gdpr-compliance
- https://supabase.com/docs/guides/auth/auth-smtp
- https://supabase.com/docs/guides/database/postgres/row-level-security
- https://supabase.com/docs/guides/getting-started/api-keys

Region choice pins core project data to selected region; does not guarantee every processing flow stays in the EU. Verify DPA, subprocessors, logs, SMTP/data flows and organizational requirements. Default SMTP supports only project team addresses and has restrictive rate limits, unsuitable for colleague onboarding. Free is for synthetic pilot; Pro plus independent backup is recommended once colleagues depend on cloud recovery.

## Prototype and acceptance tests

`node --test cloud-preparation/sync-model.test.mjs`: 11 passing offline tests (mutation decisions, replay, conflicts, deletion and first-sync plan). The model is not a sync engine; no UI, auth, IndexedDB, network or production integration has been implemented. SQL has NOT been executed: no local Postgres/Supabase available.

Required before release:
- Deploy on a local throwaway Supabase emulator; pgTAP or equivalent tests with two unrelated accounts plus unauthenticated/anonymous actor. Test SELECT isolation, forged owner IDs, direct writes rejected, RPC access with foreign IDs, concurrent CAS, repeated requests, deletion/restore expiry, payload validation and account deletion. Review privileged RPC with a security reviewer.
- Integration tests for 0/1/10k mock dockings, legacy IDs, historical dates without times, archive, manual imports/exports and all local write paths; verify no storage loss after failed write, migration crash or version update.
- Android/iOS PWA tests: airplane mode, reload, reinstalls/new device, account switching, auth expiry, intermittent network, concurrent tabs and two devices, restore and manual backup compatibility.
- Test disabled mode with zero Supabase requests, rollback to last stable app without deleting old local storage, and independent backup/restore drills.
- Pilot with mock data and separately approved users; no operational uploads until explicit approval. Production release only after all gates pass.
