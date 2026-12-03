<!--
  CHANGELOG.md — Technical change log for ExpenStream
  Owner: AI Engineering Team
  Audience: Engineers, auditors, support, returning contributors.
  Companion docs: RELEASE_NOTES.md (user-facing), SPRINT_BOARD.md,
                  IMPLEMENTATION_QUEUE.md, PROJECT_MASTER_PLAN.md.
  Rule: Every merge that changes behavior, schema, dependencies, or docs must
        land an entry here before or with the commit. Group by version using
        Keep a Changelog format. No PII / no monetary values, ever.
-->

# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog 1.1.0](https://keepachangelog.com/en/1.1.0/) and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html). Section guide is captured at the bottom of the file.

**Version scheme:** Sprint-tagged releases (`Sprint N.M`) until the first public tag; semver resumes at v1.0.0 at the Horizon 1 exit gate.

Companion documents: [RELEASE_NOTES.md](RELEASE_NOTES.md) (user-facing highlights), [SPRINT_BOARD.md](SPRINT_BOARD.md), [IMPLEMENTATION_QUEUE.md](IMPLEMENTATION_QUEUE.md).

---

## [Unreleased]

### Changed — Design System 2026.2 (app-wide redesign)

Major design-system revision. Rationale, trade-offs, and what was and was not verified: [ADR-0002](adr/0002-design-system-2026-2-surface-and-type-retune.md). Token and class names are unchanged; values and roles are not.

- **Surfaces:** page, card, sheet, and popover are ordered by lightness in both themes. The card is now `--surface`; `--surface-secondary` is a well inside a card. Dark cards have no resting shadow. Grain, glow, page gradients, and backdrop blur on app chrome are removed. `--radius-card` is 20 px. New values are tabled in [DESIGN_SYSTEM.md §5–§7](DESIGN_SYSTEM.md).
- **Type:** DM Mono removed. Money is set in the body family with tabular figures (`--font-numeric` now aliases `--font-body`). Section titles are sentence case; uppercase labels and italics are gone.
- **Colour:** new `--on-accent` token (white in light, ink in dark) for text on accent, business, and danger fills; `text-white` on token fills replaced. A category's colour is now only a dot, a tint, or a chart mark — never a fill behind text. New `CategoryIcon` component.
- **Navigation:** the add button is docked in the centre of a 64 px, five-slot tab bar, and every tab shows its label. In Business mode Analytics and Settings move under a "More" disclosure, so the add button no longer shifts off-centre. Home, Expenses, Analytics, and Business share one `PageHeader`.
- **Home:** hero restyled as one card; the animated stream is replaced by daily bars on a square-root scale with a pace line ([UX-5.4](UX_DECISIONS.md)).
- **Expenses:** one card per day; tap a row to edit; swipe for Repeat and Delete; a "Select" mode replaces the permanent row checkboxes ([UX-4.5](UX_DECISIONS.md)).
- **Analytics:** header uses `PageHeader` with the period selector on its own row; cards and charts restyled. `DataTableView` gains an optional `toolbarClassName`.
- **Business:** the KPI tile grid is replaced by one collection summary card; ledger cards, tag breakdown, chart, and ledger detail restyled; the status filter is a chip row. `EmptyState` gains a `compact` prop for use inside cards.
- **Settings:** plain title, jump chips on mobile, and four groups (Account, Budget & categories, Data & automation, Preferences), each one `.list-group`.
- **New shared classes:** `.list-group`, `.chip`, `.icon-btn`, `.hairline`. Legacy card classes are kept and share the `.card` material.
- **Docs:** [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md) 2026.2, [SCREEN_GUIDELINES.md](SCREEN_GUIDELINES.md) 1.1, [UX_DECISIONS.md](UX_DECISIONS.md) 1.1 (UX-1.4, 2.4, 2.5, 4.5, 5.4, 7.5–7.7 added; UX-3.3 superseded).

### Fixed — found during the redesign

- Dark theme: white text on pastel accent fills failed contrast (about 2.2 : 1); it now uses `--on-accent`. `.btn-danger` follows the same token. Dark `--text-tertiary` was nudged so it stays above 4.5 : 1 on wells.
- Quick templates rendered a `<button>` inside a `<button>` (invalid HTML and a hydration error).
- `--border-default`, `--border-color`, and `--brand` were referenced by components but never defined; they are now aliases.
- Collections chart could compute a negative bar width or height.
- Scroll padding under the tab bar ignored the device safe-area inset, so the last row could sit under the bar on phones with a home indicator.
- Business page: chart and tag cards overflowed the screen at narrow widths.
- Expense rows: the per-row actions on phones are reachable by assistive technology again (they had moved into a swipe tray that is hidden from it).

### Deprecated

- `--shadow-glow` — unused; to be removed in the next major design-system revision.

### Tests

- New `src/__tests__/categoryIcon.contract.test.ts`: `CategoryIcon`, category colour never a fill, `PageHeader`, docked add button, five fixed tab slots, visible tab labels, the More disclosure, `--on-accent`, and accessible row actions.
- Updated to the new structure: `analyticsLayout.contract.test.ts` (header composition) and `componentContracts.test.ts` (bottom-sheet surface token).

### Known gaps

- Layouts at `lg` and above, the Sunset theme, real devices, and screen readers were not checked for this change (see ADR-0002).
- Light theme: white on the Clay accent is about 4.3 : 1, just under the 4.5 : 1 target. Pre-existing; left for a brand decision.

### Fixed — Cross-device sync

- **Rejected uploads are no longer silently dropped:** `pushMutations` deleted every mutation in a batch after any HTTP 200, even when the server answered `error` (or omitted a result) for individual items. It now removes only mutations acknowledged `applied`/`skipped` by idempotency key; the rest are retried with backoff and surface in the dead-letter banner.
- **Signed-out devices no longer look signed in:** `POST /api/auth/refresh` returned `400` when the refresh cookie was missing; clients treat 400 as a transient network error, so an expired device kept the cached UI, held no access token, and silently skipped every push/pull. It now returns `401`, which prompts sign-in.
- **Pull cursor could skip rows:** the cursor was the newest `updatedAt` across all tables while ledgers/payments were capped (200/500), permanently skipping capped rows. Pages are now computed per table (`src/lib/server/syncCursor.ts`), expenses are paginated (1000), `since`/`workspaceId` are validated (400, not 500), and the client stops if a cursor fails to advance.
- **Offline queue no longer evicts changes:** at 500 queued mutations the oldest 10% were deleted (a CSV import of >500 rows lost data). Mutations are never evicted.
- **Category merge now syncs:** merging categories rewrote expenses in IndexedDB only; other devices kept the old category. It now queues a mutation per expense (`src/lib/expenseOps.ts`).
- Expense adds, edits, deletes, bulk deletes, and category reassignments persist local changes, queued mutations, and calculation-cache invalidation in one IndexedDB transaction. A queue failure rolls back the local change; edits cannot cross the active workspace boundary.
- **`delete` mutations require an `id`:** a delete without one matched every row in the workspace. Rejected by the schema (400); the client purges such queued items.

### Security

- Service worker no longer caches `/api/*` (sync data, workspace key); old entries are purged on activation.
- Push subscription endpoints are allow-listed to real push-service hosts (SSRF), also enforced at dispatch.
- `/api/admin/push/health` accepts only `CRON_SECRET` (any registered user previously passed the workspace-admin check); secrets are compared in constant time and no longer accepted as `?secret=`.
- Google sign-in requires a verified Google email and no longer links into an unverified password account.
- Per-account limits on 2FA verification and 2FA disable. Challenges are persisted in the existing verification-token table and consumed once, in the session transaction. Recovery-code removal uses the current PostgreSQL array rather than a stale snapshot, preventing concurrently spent codes from being restored.
- Google sign-in honors enabled 2FA and redirects to a code challenge without creating a new session or issuing access/refresh tokens first.
- Login no longer reveals whether an email exists via response time; login/register no longer return internal error details; the sign-in screen no longer echoes URL-supplied text.
- Password login also limits attempts by a hash of the normalized email, so rotating IPs cannot bypass the account cap; unknown and registered addresses follow the same limit.
- PDF export HTML-escapes user text (stored XSS); CSV export neutralises spreadsheet formulas.
- Commit endpoint rejects bodies over 1 MB. Production rate limiting fails closed when PostgreSQL is unavailable; the non-production memory fallback rejects new keys at capacity without evicting live limits. Concurrent callers wait for table initialization.
- Upgraded Next.js and Sentry, using Sentry's dedicated configuration entry point. Replaced `xlsx` with the smaller, write-only `write-excel-file` package; generated workbook tests check numeric amounts and literal formula-like text. Production dependency audit reports zero findings.
- Overrode Prisma configuration's pinned Effect dependency with a patched, same-major version to close the development-only TemplateLiteral ReDoS advisory without downgrading Prisma.
- Production script CSP uses per-request nonces and `strict-dynamic`, without `unsafe-inline`, `unsafe-eval`, or a script CDN allow-list. OCR retains worker/connect permissions and `wasm-unsafe-eval`. Pages render dynamically to keep framework and install-listener nonces consistent. The API gate moved to the supported Next.js `src/proxy.ts` convention.

### Fixed — Other

- CSV import: RFC 4180 parser (empty fields misaligned columns), calendar-valid dates, negative/overflow amounts, server-side field limits; rows flagged as errors are no longer imported.
- Malformed CSV quoting, duplicate/empty headers, and inconsistent column counts are reported instead of dropping values. Invalid supplied currencies and overlong remarks are flagged, not silently changed. Uploads are limited to 10 MB; interrupted imports retain only remaining rows for retry.
- CSV dates use calendar-valid numeric or named-month date formats rather than permissive Date parsing; timestamps must be converted to date-only values before import. Missing amounts are shown as errors.
- Color contracts follow the current theme-based auth screen and shared funding sheet. Category/goal swatches are centralized, and theme-preview tokens preserve the existing colors; canvas/standalone print colors are checked separately from CSS-rendered UI.
- Type errors in test files that made `npm run build` fail; time-dependent and stale tests corrected.

### Removed

- Unused code: `useDragDismiss`, `useHoldReveal`, `useSwipeGesture`, `useViewTransition`, `Confetti`, `SuccessFlash`, `UpdateBanner`, `ObserverCharacter`, `withValidation`, `lib/server/index.ts`, `lib/firebase`, unused `NotificationSettings` toggle handler, and the deprecated `@simplewebauthn/types` dev dependency.

### Changed — Sync dead-letter recovery UI

- **`SyncDeadLetterBanner` replaces the diagnostics panel's recovery UI:** Dead-lettered mutations (changes that failed to sync after `MAX_MUTATION_ATTEMPTS` retries, see [syncEngine.ts](../src/lib/syncEngine.ts)) were only recoverable from the `SyncDiagnosticsCard` accordion buried in Settings › Data & Automation. The accordion is removed and replaced with [src/components/sync/SyncDeadLetterBanner.tsx](../src/components/sync/SyncDeadLetterBanner.tsx), a small global "Sync needs attention" alert (mounted in `AppShell`, visible on every page) that appears only when the queue is non-empty and exposes the same Retry / Discard / Undo actions. Session-only observability counters (queue depth, pull/push counts, last error) were dropped along with the panel — the sync engine itself does not depend on them. Underlying dead-letter handling in `syncEngine.ts` is unchanged.

### Added — M4 Accessibility Contracts (Sprints 4.1–4.2)

- **Contract-test guide (T-4.1.1):** New [CONTRACT_TESTS.md](CONTRACT_TESTS.md) — anatomy, baseline contract, matchers, reduced-motion / focus-ring / touch-target checks, chart rule, CI gate; cross-linked from [DESIGN_SYSTEM.md §17.4a](DESIGN_SYSTEM.md) and [AI_CONTEXT.md §12](AI_CONTEXT.md). Shared assertions in `src/__tests__/helpers/contractAssertions.ts`.
- **Contract scaffolder (T-4.1.2):** `scripts/gen-contract-test.js` (`npm run contracts:new -- <component>`) writes `src/__tests__/<camelName>.contract.test.ts` with the baseline contract plus the ARIA names/roles/states detected in the component; the skeleton passes on first run.
- **CI contract gate (T-4.1.3):** `scripts/check-contract-tests.js` (`npm run contracts:check` / `contracts:report`) fails when a component lacks a contract, an allowlist entry is stale/unjustified, or coverage < 90 %. Allowlist in `contract-tests.allowlist.json` (decorative illustrations, icon barrel, non-rendering providers). New `.github/workflows/ci.yml` runs the gate and `npm run test:contracts`.
- **Contract backfill (T-4.1.4):** 20 dedicated `*.contract.test.ts` specs (ExpenseForm, SpendingStream, SyncDiagnosticsCard, MonthlyPostcard, CSVImportWizard, WatcherConstellation, TimeMachine, CategorySelector, SpendingForecastCalendar, LedgerForm, CategoryChart, AppShell, QuickHelpButton, SpendingChallenges, QuickAddSheet, ConfirmDialog, Sidebar, GoalFundingSheet, InstallBanner, MonthSwitcher) plus an inventory block in `accessibilityContracts.test.ts`. Coverage 39 % → 100 % of non-allowlisted components.
- **`DataTableView` (T-4.2.1):** New [src/components/ui/DataTableView.tsx](../src/components/ui/DataTableView.tsx) — keyboard toggle (`aria-pressed`, polite live announcement) that swaps a chart for a semantic `role="table"` built from the chart's own rows. Applied to RollingAverageChart, YearOverYearChart, RidgeLine, CollectionChart, LedgerProgressRing, MerchantBreakdown, CategoryVelocity, CategorySeasons, plus the new MonthRidge, SpendingVelocity and FingerprintBlob.
- **Chart models:** New [src/lib/analyticsCharts.ts](../src/lib/analyticsCharts.ts) (ridge, weekly velocity, rolling series, category velocity, merchants, year-over-year, period parsing) and [src/lib/analyticsSummary.ts](../src/lib/analyticsSummary.ts); unit-tested in `analyticsCharts.test.ts`.
- **Analytics components:** `AnalyticsHeader`, `AnalyticsPeriodSelector`, `AnalyticsSection`, `ThisMonthOverview`, `MonthRidge`, `SpendingVelocity`, `BiggestExpenses`, `AnalyticsDeepDive`; hooks `useAnalyticsPeriod` (`?period=` URL state, Zod-validated), `useExpenseRange` (raw expenses for a month range), `useAnalyticsShare`; `src/lib/analyticsShareImage.ts`.
- **`StickyReveal` + `stickyReveal` variant:** zero-height sticky rail with a tokenised fade/slide reveal (reduced-motion cross-fade).
- **A11y audit (T-4.2.2):** [docs/a11y/2026-audit.md](a11y/2026-audit.md) — `/`, `/analytics`, `/business`, `/settings`, `/expenses`, findings triaged P0/P1/P2.
- **SVG chart rule (T-4.2.4):** `phaseFContracts.test.ts` now fails any component rendering a non-decorative `<svg>` without a `role="table"` alternative.

### Changed — M4

- **Analytics information hierarchy (UX-9.6):** the page leads with a "Spent in {month}" hero (budget context, plain-language read, labelled projection, anomalies), then Month vs Month, the {period}-Month Ridge, Spending Velocity + Biggest This Month, and a collapsed Deep Dive. `src/app/analytics/page.tsx` shrank from 832 to 216 lines.
- **Reduced motion app-wide:** `<MotionConfig reducedMotion="user">` wraps the app; `AnimatedNumber` and `Confetti` honour the preference.
- **Accessible names/labels (T-4.2.3):** label associations in LedgerForm, TimeMachine, PinLockSettings and ConfirmDialog (type-to-confirm); named QuickHelp close and ledger tag-remove buttons; QuickHelp `aria-expanded`/Escape/44 px; ConfirmDialog Escape-to-cancel; MoneyDnaCard `aria-expanded`; visible focus on CategorySelector inputs/swatches; analytics `h1` and section headings.

### Fixed — M4

- **Home:** the compact money-spent bar no longer appears abruptly or shifts the page when scrolling — it reveals smoothly through `StickyReveal`.
- **Analytics mobile header:** the 3M/6M/12M selector no longer squeezes or hides the month name and arrows; the header stacks on `< md`.
- **Month Ridge:** the title, bars, share image and table follow 3M/6M/12M (was stuck at "6-Month Ridge"); a 3M period now shows exactly 3 months (previously period + 1).
- **Spending Velocity:** bars live in a clipped plot whose scale includes the budget pace, so a month far over budget no longer draws over the heading or labels.
- **Rolling Average:** 30/60/90 now sets the visible range (it only re-windowed a single month of data, so the graph never changed); fed by raw expenses across the full range with a 7-day trailing mean (matching its explanation).
- **Category Velocity:** anchored on the selected month instead of today, and fed raw expenses (cached months previously contributed no line items).
- **PredictiveBurnBar:** invalid `var(--x)18` colour strings replaced with `color-mix`; projection labelled "estimate".
- **Analytics empty state** now appears when the whole period has no expenses (the previous `months.length === 0` check could never be true).
- **phaseFContracts:** two stale assertions (accent reset strategy, achievement IDs) aligned with current behaviour so the suite is green.

### Removed — M4

- Analytics insight-card row (Avg Monthly / Top Category / Biggest Spend) — redundant with the ridge, comparison and biggest-expenses list; average and top category moved to the ridge footer (UX-9.6). `InsightCard.tsx` deleted (no remaining consumers).
- Orphaned, unimported components `BudgetRing.tsx`, `PaceGauge.tsx`, `SpendingDonut.tsx` (dead code carrying unlabelled SVG charts).

### Added

- **Persistent mutation-queue retry metadata (T-2.2.1):** Dexie schema bumped to v4 in [src/lib/db.ts](../src/lib/db.ts). `IDBMutation` now carries `attempts`, `nextRetryAt`, and `lastError`; the v4 upgrade back-fills defaults so rows written before the migration remain drainable. Indexes updated so the drain loop can query eligible mutations in constant time.
- **Exponential backoff + jitter drain (T-2.2.2):** [src/lib/syncEngine.ts](../src/lib/syncEngine.ts) now filters `pushMutations` by `nextRetryAt`, promotes failed batches to `computeBackoffDelay(attempts)` (capped at 30 s + jitter), and schedules a targeted retry via `_scheduleRetryDrain` so recovery does not wait for the slow-poll tick. Existing `online` / `visibilitychange` handlers benefit automatically.
- **Idempotency migration & replay body (T-2.2.3):** New `prisma/migrations/014_mutation_idempotency.sql` adds `entity_id` to `processed_idempotency_keys`, formalises the named unique index, and re-enables RLS. `src/app/api/sync/commit/route.ts` stores the produced entity id on first apply and returns it on replay so two commits with the same key produce byte-for-byte identical `{ status: "applied", id }` bodies. Corresponding `ProcessedIdempotencyKey` model added to [prisma/schema.prisma](../prisma/schema.prisma); `ensureSyncColumns` mirrors the migration for hot deploys.
- **Dead-letter surface (T-2.2.4):** After `MAX_MUTATION_ATTEMPTS` (8) failures a mutation surfaces via new `getDeadLetterMutations`, `retryDeadLetter`, `discardDeadLetter`, `restoreDiscardedMutation`, and the `onDeadLetterChange` observable. `SyncDiagnosticsCard` renders a per-item panel with Retry / Discard actions, an Undo toast for discards, and audit-logged user actions via new `/api/audit/sync-dead-letter` route. Audit action union extended with `sync.dead_letter_retry` / `sync.dead_letter_discard`.
- **Reliability & idempotency tests (T-2.2.5):** New `src/__tests__/syncEngine.reliability.test.ts` (persistence across simulated tab close, failing-push backoff, workspace isolation, dead-letter lifecycle) and `src/__tests__/syncCommit.idempotency.test.ts` (replay body invariant, mixed-batch dedup). Both suites are green and form the M2 exit gate for the mutation-queue contract.
- **Sync counters (T-2.1.1):** Session-scoped `pullBatches`, `pushBatches`, `conflicts`, `failures`, `lastPullAt`, `lastPushAt`, and redacted `lastError` in [src/lib/syncEngine.ts](../src/lib/syncEngine.ts); exposed via new `useSyncCounters` hook in [src/hooks/useSyncStatus.ts](../src/hooks/useSyncStatus.ts). No PII/money in payload; counters clear on tab close or `resetSyncCounters()`.
- **Sync Diagnostics panel (T-2.1.2):** New `src/components/settings/SyncDiagnosticsCard.tsx` under Settings › Data & Automation; shows queue depth, per-session pull/push counters, conflict count, last pull/push time, last error, and a Reset button. Five states honored (empty/loading/error/offline/success), ≥44 × 44 px target, keyboard + `aria-live` region.
- **Conflict reproduction test (T-2.1.3):** New `src/__tests__/syncEngine.repro.test.ts` — two virtual clients mutating `expense.amount` concurrently; snapshots the current non-deterministic last-write-wins overwrite plus conflict-counter increment so Sprint 2.3 can measure the fix objectively.
- **Docs (T-2.1.4):** [AI_CONTEXT.md §16.1](AI_CONTEXT.md) now documents the `NEXT_PUBLIC_SYNC_LOG` compile-time toggle with sample output and explicit "no monetary values in logs" caveats.
- **Per-field last-writer-wins conflict engine (T-2.3.1):** [src/lib/syncEngine.ts](../src/lib/syncEngine.ts) now merges each pulled record field-by-field via `_mergePulledRecord`. Non-money fields keep deterministic whole-record timestamp LWW; money fields (`amount` on expenses/payments, `expectedAmount` on ledgers) are never silently overwritten — on a divergent collision the local value is preserved and a `MoneyConflict` is registered for explicit user resolution. New public API: `getPendingMoneyConflicts`, `onMoneyConflictsChange`, `resolveMoneyConflict(key, "mine" | "theirs")` (the only reconciliation path), and `clearMoneyConflicts`. `"mine"` re-queues the record's current local value with a monotonic `updatedAt`; a resolution-intent guard stops a just-resolved conflict from re-opening on the next pull before the server converges; incoming tombstones clear any dangling conflict. Ledger/payment pulls now batch-fetch existing rows for the same collision detection already used for expenses. Registry is session-scoped in memory (durable persistence tracked below). No monetary values are logged.
- **ConflictReviewSheet (T-2.3.2):** New [src/components/sync/ConflictReviewSheet.tsx](../src/components/sync/ConflictReviewSheet.tsx) subscribes to the money-conflict registry and opens a focus-trapped, reduced-motion [BottomSheet](../src/components/ui/BottomSheet.tsx) whenever a money conflict is pending. It shows both contested values side by side ("This device" vs "Other device", formatted via `useCurrency`) and resolves via deterministic Keep-mine / Keep-theirs actions (`resolveMoneyConflict`). Money is scalar, so no automatic-merge action is offered. Mounted globally in [src/app/providers.tsx](../src/app/providers.tsx). Design-tokens only, 48 px touch targets, keyboard operable.
- **Money-conflict audit trail (T-2.3.3):** `resolveMoneyConflict` tags its corrective upsert with `conflict: { field, choice }` (added to `IDBMutation` in [src/lib/db.ts](../src/lib/db.ts) and to every mutation schema in [src/lib/validators.ts](../src/lib/validators.ts)); `src/app/api/sync/commit/route.ts` emits a `conflict.resolve.money` [audit_logs](../src/lib/server/audit.ts) row capturing entity type, id, and chosen side only — never a monetary value (R-8). Best-effort (never fails an applied mutation); skipped on idempotent replays.
- **Money branded type + decimal-safe helpers (T-2.3.4):** New [src/lib/money.ts](../src/lib/money.ts) — `type Money = number & { __brand: "minor-units" }` with `toMinor`, `fromMinor`, `addMoney`, `subMoney`, `mulMoney`, `sumMoney`, `formatMoney`. All arithmetic runs in integer minor units, eliminating binary-float drift (`addMoney(0.1, 0.2) === 0.3`). Non-finite inputs throw. Closes TD-9.
- **Money-path migration (T-2.3.5):** All 108 raw money-arithmetic sites across 40 files (calculations, exchangeRates, filters, analytics/business/dashboard/expenses components, hooks, pages) migrated to the `money.ts` helpers. A colour-blend factor misnamed `amount` in [AccentColorPicker](../src/components/settings/AccentColorPicker.tsx) was renamed to `factor` (not money). Removes silent float rounding across analytics (R-5).
- **Money-arithmetic lint guard (T-2.3.6):** A `no-restricted-syntax` rule in [eslint.config.mjs](../eslint.config.mjs) (selectors shared via `eslint.money-rule.cjs`) forbids `+`/`-`/`*` and their compound forms on `amount`/`expectedAmount`/`receivedAmount` identifiers outside `src/lib/money.ts`; `error`-level so CI blocks regressions. Codifies TD-9.
- **Conflict + money test suites (T-2.3.7):** New `money.helpers.test.ts` (full-branch helper coverage), `syncEngine.conflict.test.ts` (two-client edit → pending conflict → deterministic resolution + audit signal), `conflictReviewSheet.contract.test.ts` (visual invariants), `moneyLintRule.test.ts` (guard fires on synthetic violations); `calculations.test.ts` extended with a Money-precision block.
- **Push dispatcher with retry + dead-letter (T-3.1.1, T-3.1.3, T-3.1.5):** New [src/lib/server/pushDispatcher.ts](../src/lib/server/pushDispatcher.ts) drives every scheduled Web Push through a durable lifecycle. `enqueueDeliveries` materialises `push_deliveries` rows; `dispatchDueDeliveries` sends due rows and advances them (`sent`, `failed` with backoff, or `dead`). Backoff schedule is `30s → 5min → 30min → dead` with ±20% jitter (`nextBackoffMs`/`jitteredDelay`), dead-lettering after `PUSH_MAX_ATTEMPTS` (4). On `404`/`410` from the push service, `pruneStaleSubscription` removes the `push_subscriptions` row (deliveries cascade) and emits a `push.subscription_pruned` audit entry. `last_error` stores only status codes / short messages — no PII or monetary values.
- **push_deliveries table (T-3.1.2):** New `prisma/migrations/015_push_deliveries.sql` adds `push_deliveries(id, subscription_id, scheduled_for, attempts, last_error, status, payload)` with a `status` CHECK (`pending|sent|failed|dead`), FK to `push_subscriptions` (`ON DELETE CASCADE`), an index on `(status, scheduled_for)` for the scheduler hot path, and RLS enabled (deny-all, service-role access only — matches migration 012). Corresponding `PushDelivery` model added to [prisma/schema.prisma](../prisma/schema.prisma).
- **Per-minute cron entry (T-3.1.4):** New [vercel.json](../vercel.json) schedules `POST /api/push/send` every minute; the route stays whitelisted in [src/middleware.ts](../src/middleware.ts). New [docs/ops/push.md](ops/push.md) runbook documents the pipeline, backoff/dead-letter behaviour, required env, stale-endpoint hygiene, and monitoring queries.
- **Retry + stale tests (T-3.1.6):** New `src/__tests__/pushSend.retry.test.ts` (backoff schedule + jitter bounds; persistently-failing endpoint dead-lettered after exactly 4 attempts) and `src/__tests__/pushSubscription.stale.test.ts` (410/404 prunes the subscription, dead-letters the delivery, emits one privacy-safe audit entry). Both green.
- **Quiet-hours schema (T-3.2.1):** [src/types/index.ts](../src/types/index.ts) `NotificationPrefs` gains `quietHoursEnabled`, `quietHoursStart`/`quietHoursEnd` (`"HH:MM"`, `end < start` allowed as an overnight wrap), and `quietHoursTimezone` (defaults to `timezone`). New `notificationPrefsSchema` in [src/lib/validators.ts](../src/lib/validators.ts) validates `HH:MM` formatting and rejects only an identical start/end (same-day and overnight windows both pass); wired into `settingsMutationData` in place of the previous `z.unknown()`. [src/hooks/useNotifications.ts](../src/hooks/useNotifications.ts) now defaults `quietHoursTimezone` alongside `timezone` the moment the browser timezone is known.
- **Quiet-hours settings UI (T-3.2.2):** [src/components/settings/NotificationSettings.tsx](../src/components/settings/NotificationSettings.tsx) gains a "Quiet hours" toggle (same `role="switch"` pattern as its siblings) plus paired `<input type="time">` start/end pickers, shown once enabled. Seeds sane defaults (`22:00`–`07:00`, browser timezone) the first time it's turned on. Labelled via `aria-label`/`htmlFor` for full keyboard + screen-reader support.
- **Quiet-hours delivery gating (T-3.2.3):** [src/lib/server/pushDispatcher.ts](../src/lib/server/pushDispatcher.ts) resolves each due delivery's recipient quiet-hours window (from an optional `workspaceSettings` lookup — omitted entirely preserves prior Sprint 3.1 behaviour) and, when `now` falls inside it, holds the delivery and reschedules `scheduledFor` to the exact instant the window ends — *without* spending a retry attempt. New exported helpers: `parseHHMMToMinutes`, `resolveQuietHoursWindow`, `isQuietHoursActive` (handles overnight/midnight-crossing windows), and `nextLocalClockTimeUtc` (DST-aware next-occurrence resolution via `Intl.DateTimeFormat`, no new date library dependency).
- **Timezone- and locale-correct week bounds (T-3.2.4):** New `getWeekBounds(now, timezone, weekStartsOn)` in [src/lib/calculations.ts](../src/lib/calculations.ts) resolves the calendar week containing a UTC instant *in the user's own timezone* (not the server's UTC "today"), honoring a Sunday-first (`0`) or Monday-first (`1`) week-start convention. New `isDateWithinWeekBounds` and `getWeeklyTotal` (money-safe via `sumMoney`) companions.
- **`/api/admin/push/health` ops endpoint (T-3.2.5):** New [src/app/api/admin/push/health/route.ts](../src/app/api/admin/push/health/route.ts) returns last-24h `push_deliveries` status counts, a `deliveredRatio`, and the top dead-lettered subscriptions (identified only by opaque `subscriptionId` — never a raw `endpoint`/`p256dh`/`auth` key). Auth accepts either `CRON_SECRET` (so an external monitor can poll it) or an authenticated `OWNER`/`ADMIN` session; rate-limited 20/min per caller IP. Whitelisted in [src/middleware.ts](../src/middleware.ts) alongside `/api/push/send`. [docs/ops/push.md](ops/push.md) documents the endpoint, response shape, and alert thresholds (dead-letter rate, no-`sent` window, `deliveredRatio < 0.95`).
- **Quiet-hours + timezone + admin-health tests (T-3.2.6):** New `src/__tests__/pushQuietHours.test.ts` (pure helper edge cases including overnight windows across multiple IANA timezones; `dispatchDueDeliveries` integration proving held/rescheduled-without-attempt, workspace isolation, backward compatibility with no `workspaceSettings` lookup; a 40-subscription mixed fixture clearing the ≥ 95% M3 delivery bar) and `src/__tests__/weeklyDigest.timezone.test.ts` (Sunday-first vs. Monday-first divergence, UTC-midnight-crossing correctness east/west of UTC, month/year boundaries). `notificationSettings.test.ts` extended with the quiet-hours UI contract and the new admin health route contract; `validators.test.ts` extended with `notificationPrefsSchema` coverage.

### Changed

- **`/api/push/send` reworked into a batched scheduler (T-3.1.1):** [src/app/api/push/send/route.ts](../src/app/api/push/send/route.ts) no longer sends inline. After computing due notifications it enqueues one `push_deliveries` row per (subscription × payload) and delegates to `dispatchDueDeliveries`, so retries persisted by earlier ticks are drained every minute even when no new notifications are due. The endpoint is now rate-limited (`cron:push-send`, 10/min → `429` with `Retry-After`) in addition to the existing `CRON_SECRET` gate, and returns per-batch counters `{ sent, failed, dead, enqueued, time }`. `notificationSettings.test.ts` push-route contract updated to assert the new dispatcher delegation and dispatcher-owned stale-endpoint cleanup.
- **Conflict reproduction test flipped to the fixed contract (T-2.3.1):** `src/__tests__/syncEngine.repro.test.ts` no longer snapshots the old silent-overwrite baseline. It now asserts the deterministic outcome (local money value preserved, `finalAmount: 150`, a pending conflict surfaced) and adds coverage for the `"mine"` and `"theirs"` resolution paths, including that a pre-push pull does not re-open a resolved conflict.

### Fixed


- _Pending._

### Removed

- _Pending._

### Performance

- _Pending._

### Accessibility

- Sync Diagnostics panel meets a11y contract: `role="region"`, `aria-label="Sync diagnostics"`, `aria-live="polite"`, focus-visible ring, ≥44 × 44 px reset control.

### Security

- Sync counters and diagnostics UI never surface monetary values, request bodies, or auth tokens; `lastError` stores only tag + status code / error name (max 200 chars).
- Push delivery records (`push_deliveries.last_error`) and `push.subscription_pruned` audit entries store only status codes, short failure messages, and workspace/subscription ids — never PII or monetary values. `push_deliveries` is RLS-enabled (deny-all; service-role access only).

### Notes

- Sprint 2.1 (M2) is code-complete. Baseline captured; Sprint 2.2 (persistent queue) and Sprint 2.3 (deterministic conflict UX) will use the new counters to measure improvement.

---

## [Sprint 1.1] — 2026-07-23 — Documentation Truth (M1, part 1 of 2)

Sprint 1.1 is documentation-only. It closes the "empty living docs" debt (TD-1, TD-2, drifts DRIFT-1 through DRIFT-4 recorded in [Sprint 0](#sprint-0--2026-07-22--master-audit-documentation-only)) so any engineer or AI agent can bootstrap from `docs/` without asking clarifying questions.

### Added

- Backfilled [CHANGELOG.md](CHANGELOG.md) (this file) from `git log`, [`prisma/migrations/`](../prisma/migrations), and [RELEASE_NOTES.md](RELEASE_NOTES.md) hints — grouped by version using Keep a Changelog sections.
- Backfilled [RELEASE_NOTES.md](RELEASE_NOTES.md) with a user-facing highlight per shipped era, phrased in the calm editorial voice defined in [AI_CONTEXT.md](AI_CONTEXT.md).
- Authored full [PRODUCTION_CHECKLIST.md](PRODUCTION_CHECKLIST.md) covering env vars, migrations, RLS verification, rate-limit table, VAPID keys, Sentry DSN, DNS, backups, and rollback strategy for migrations / deploys / feature flags.
- Authored full [TESTING_CHECKLIST.md](TESTING_CHECKLIST.md) covering unit, integration, accessibility contract, sync integration, performance smoke, security scan, and manual smoke gates — each mapped to its owning spec file under [`src/__tests__/`](../src/__tests__).
- Added [sprint-reports/SPRINT_1_SUMMARY.md](../sprint-reports/SPRINT_1_SUMMARY.md) with the executive summary, files touched, and suggested commit message per [`prompts/STANDARD_HEADER.md`](../prompts/STANDARD_HEADER.md) §8.

### Changed

- [PROJECT_MASTER_PLAN.md](PROJECT_MASTER_PLAN.md) Appendix — cross-links updated: removed the _pending_ markers on ARCHITECTURE and SPRINT_BOARD; added links to [IMPLEMENTATION_QUEUE.md](IMPLEMENTATION_QUEUE.md), [IMPLEMENTATION_RULES.md](IMPLEMENTATION_RULES.md), [PRODUCT_PRINCIPLES.md](PRODUCT_PRINCIPLES.md), [UX_DECISIONS.md](UX_DECISIONS.md), [AI_AGENT_HANDBOOK.md](AI_AGENT_HANDBOOK.md) (added in Sprint 1.2), and the ADR index.
- Added `Last reviewed: 2026-07-23` footer to every `docs/*.md` file that lacked one (CHANGELOG, RELEASE_NOTES, PRODUCTION_CHECKLIST, TESTING_CHECKLIST, AI_CONTEXT).
- Marked Sprint 1.1 tasks T-1.1.1 … T-1.1.6 as `[x] Done` in [IMPLEMENTATION_QUEUE.md](IMPLEMENTATION_QUEUE.md); marked Sprint 1.1 as `Done` on [SPRINT_BOARD.md](SPRINT_BOARD.md).

### Fixed

- Sprint 0 DRIFT-4 (empty scaffolds for CHANGELOG / RELEASE_NOTES / PRODUCTION_CHECKLIST / TESTING_CHECKLIST) — closed.

### Removed

- _None — no application code touched._

### Performance / Accessibility / Security

- _No code changes; no runtime effects._

### Notes

- Sprint 1.1 is documentation-only per Sprint 1.1 goal in [SPRINT_BOARD.md](SPRINT_BOARD.md).
- The `Sprint 2 … Sprint 10` scaffolds previously in this file were removed; future sprints append new sections at the top under `[Unreleased]` then get versioned on merge.

---

## [Sprint 1.2] — 2026-07-23 — Documentation Truth (M1, part 2 of 2)

Sprint 1.2 completes M1 by closing the visual, structural, and repo-hygiene gaps that block onboarding and AI-assisted work.

### Added

- [docs/ARCHITECTURE_DIAGRAMS.md](ARCHITECTURE_DIAGRAMS.md) — Mermaid sequence diagrams for the critical flows: password + TOTP login, device-link accept, sync pull, mutation commit, workspace invite accept, and Web Push send. Every diagram labels the guard chain `requireAuth → requireWorkspaceMember → checkRateLimit`.
- [docs/AI_AGENT_HANDBOOK.md](AI_AGENT_HANDBOOK.md) — Repo memory layout, canonical doc-read order (`AI_CONTEXT → ARCHITECTURE → DESIGN_SYSTEM → PROJECT_MASTER_PLAN → SPRINT_BOARD → IMPLEMENTATION_QUEUE`), boundary rules, forbidden actions, and the "do not modify application code without approval" contract.
- [docs/adr/0000-template.md](adr/0000-template.md) — Standard ADR template (Context / Decision / Consequences / Alternatives / References).
- [docs/adr/0001-postgres-over-firestore.md](adr/0001-postgres-over-firestore.md) — Records the historical decision to standardize on Postgres (Supabase) as the source of truth and disable Firestore. References [`firestore.rules`](../firestore.rules) as the legacy artifact retained for audit only.
- [`prisma/legacy/`](../prisma/legacy) — new folder for archived, non-Prisma-authored SQL kept for provenance.

### Changed

- Migrations consolidation (TD-12): moved the six root-level Supabase SQL files into `prisma/legacy/` — `supabase-migration.sql`, `supabase-migration-business.sql`, `supabase-migration-device-id.sql`, `supabase-migration-goals.sql`, `supabase-migration-settings.sql`, `supabase-migration-workspace.sql`, and `supabase-setup.sql`. `prisma/migrations/001_initial_schema.sql` … `013_rate_limit_table.sql` remain the sole authoritative migration history.
- [ARCHITECTURE.md §8.3 (Migration history)](ARCHITECTURE.md) — clarified that `prisma/migrations/` is authoritative and `prisma/legacy/` is provenance-only (not applied by `prisma migrate`).
- Doc link audit (T-1.2.5): normalized relative links across `docs/*.md`; every outbound link resolves within the repo tree.
- Marked Sprint 1.2 tasks T-1.2.1 … T-1.2.5 as `[x] Done` in [IMPLEMENTATION_QUEUE.md](IMPLEMENTATION_QUEUE.md); marked Sprint 1.2 as `Done` on [SPRINT_BOARD.md](SPRINT_BOARD.md); marked milestone M1 as `Done`.

### Fixed

- Sprint 0 DRIFT-3 (stray `.sql` files at repo root shadowing Prisma migration authority) — closed.

### Removed

- No application code removed. The seven root-level `supabase-*.sql` files were relocated (not deleted) into `prisma/legacy/` for audit continuity.

### Performance / Accessibility

- _No code changes._

### Security

- ADR-0001 records why Firestore rules at [`firestore.rules`](../firestore.rules) are inactive and how [migration 012](../prisma/migrations/012_enable_rls_all_tables.sql) enforces authorization via Postgres RLS instead.

### Notes

- Milestone **M1 — Documentation Truth** is now complete. Next active milestone is **M2 — Sync Engine Reliability & Correctness**; see [Sprint 2.1](IMPLEMENTATION_QUEUE.md#sprint-21) for the first task set.

---

## [Sprint 0] — 2026-07-22 — Master Audit (documentation only)

### Added

- [`sprint-reports/SPRINT_0_SUMMARY.md`](../sprint-reports/SPRINT_0_SUMMARY.md) — full Master Audit per [`prompts/MASTER_AUDIT.md`](../prompts/MASTER_AUDIT.md): Executive Summary, source-verified Current State, Critical Issues (CI-1..9), High-Priority Improvements (HP-1..12), audits across UI / UX / Accessibility / Performance / Backend / Security / Architecture, Technical Debt register, retention audit, competitive comparison, 14-milestone priority roadmap, sprint recommendations, risks, category scoring, Final Score 72/100.
- [`docs/IMPLEMENTATION_QUEUE.md`](IMPLEMENTATION_QUEUE.md) verified present and complete: `Sprint × Epic × Task` decomposition for Sprints 1.1 → 14.3 with the full attribute set (Sprint, Epic, Task ID, Description, Business Value, Technical Value, Priority, Impact, Effort, Dependencies, Affected Files, Acceptance Criteria, Status — all default `Pending`).

### Changed

- Recorded four drifts (SPRINT_0_SUMMARY §12) and routed them to milestone M1: DRIFT-1 (spec-file count in `AI_CONTEXT §15`), DRIFT-2 (missing `challenges`/`chronicle`/`moneyDna`/`supabase` in `ARCHITECTURE §11`), DRIFT-3 (stray `firestore.rules`), DRIFT-4 (empty scaffolds for CHANGELOG / RELEASE_NOTES / PRODUCTION_CHECKLIST / TESTING_CHECKLIST).

### Fixed

- _No application source code modified during Sprint 0._

### Notes

- Sprint 0 mode was documentation-only per the "IMPORTANT RULES" in [`prompts/MASTER_AUDIT.md`](../prompts/MASTER_AUDIT.md).
- Roadmap of record: [SPRINT_BOARD.md](SPRINT_BOARD.md). Execution plan of record: [IMPLEMENTATION_QUEUE.md](IMPLEMENTATION_QUEUE.md).

---

## [Pre-Sprint 0] — 2026-03-21 → 2026-07-22 — Historical development

Consolidated retrospective entry backfilled from `git log` and [`prisma/migrations/`](../prisma/migrations). Grouped by milestone rather than by commit to keep the log readable; per-commit archaeology is available via `git log`.

### Added — Foundation (2026-03)

- **Core schema (`001_initial_schema.sql`, 2026-03-21):** workspaces, memberships, expenses, categories, budgets, recurring templates, savings goals, business ledger tables (`business_customers`, `business_invoices`, `business_payments`), sync columns (`updated_at`, `deleted_at`, `client_id`, `version`).
- **Auth stack (`002_auth_schema.sql`, 2026-03-23):** users, refresh tokens, TOTP secrets, WebAuthn credentials, devices, audit log.
- **EOM forecast + MAD anomaly detection** on the analytics surface (2026-03-21).
- **Google OAuth sign-in** and **savings goals dashboard widget** (`003_google_oauth.sql`, 2026-03-25).
- **Phone OTP sign-in** (`004_phone_otp.sql`, 2026-03-25).
- **Stable per-browser client device ID** for multi-device linking (`005_device_client_id.sql`, 2026-03-28).
- **Multi-currency + expanded workspace settings** columns (`006_new_settings_columns.sql`, 2026-03-31).

### Added — Premium visual redesign (2026-04)

- **Design token system, motion variants, character illustrations, spending-pulse card, savings-goals widget** — the "Living Terrain 2026" pass ([DESIGN_SYSTEM.md](DESIGN_SYSTEM.md) codename).
- **Comprehensive audit improvements (P0 + P1 + P2)** including workspace-scoped encryption key (`008_workspace_encryption_key.sql`).
- **Achievements + accent-color personalization** (`009_achievements_accent_color.sql`, 2026-04-11).
- **Web Push notifications**: `push_subscriptions` table, VAPID plumbing, notification preferences (`010_push_subscriptions_notification_prefs.sql`, 2026-04-18).
- **Forgot / reset password flow** via Resend transactional email (2026-04-08).
- **Verification tokens** table for email verification + password reset (`011_verification_tokens.sql`, 2026-04-23).
- **Category chip peek, voice input, MoneyEcho, SpendingHeatmap, Monthly Postcard** analytics surfaces.
- **Currency-column-per-expense** to support multi-currency ledgers (`007_expense_currency_column.sql`, 2026-03-31 → surfaced in April).

### Added — PWA + security posture (2026-04 → 2026-05)

- **PWA improvements pass** (2026-04-23): manifest polish, service worker resilience.
- **RLS on all tables** (`012_enable_rls_all_tables.sql`, 2026-05-06) — every domain table now filters by `workspace_id`; `postgres_changes` listeners removed in the same commit.
- **Biometric app unlock, native PIN keyboard, configurable lock timeout** (2026-05-06); later refined to WebAuthn Conditional UI on iOS.
- **Weekly digest, budget alerts, smart nudges (≤ 2/day) via server cron push** (2026-05-06).
- **PaceGauge** replaces HeroOrb on the dashboard hero (2026-05-01).
- **Today's Allowance hero, Quick Templates, Category View toggle** (2026-05-14).
- **Animated numbers + contextual help / info system + auth soft-network-error handling** (2026-05-16).

### Added — Premium overhaul + rate-limit hardening (2026-06 → 2026-07)

- **Premium overhaul (`feat1`, 2026-06-17):** DB-backed rate-limit table (`013_rate_limit_table.sql`), broader UI polish pass.
- **AI Development Kit v1** — living docs skeleton (2026-07-22) landing [`docs/AI_CONTEXT.md`](AI_CONTEXT.md), [`docs/PROJECT_MASTER_PLAN.md`](PROJECT_MASTER_PLAN.md), [`docs/ARCHITECTURE.md`](ARCHITECTURE.md), [`docs/DESIGN_SYSTEM.md`](DESIGN_SYSTEM.md), [`docs/UX_DECISIONS.md`](UX_DECISIONS.md), [`docs/PRODUCT_PRINCIPLES.md`](PRODUCT_PRINCIPLES.md), [`docs/IMPLEMENTATION_RULES.md`](IMPLEMENTATION_RULES.md), [`docs/SPRINT_BOARD.md`](SPRINT_BOARD.md), and this file's scaffold.

### Changed — Reliability & UX polish (rolling)

- **Sync engine cross-platform reliability** — race-condition and re-auth handling stabilized (2026-05).
- **Scroll jank fix** — address-bar resize events no longer misidentified as keyboard events; removed `dvh` overrides that regressed mobile scrolling (2026-05).
- **Design-token migration & spec test suite** (2026-04-11 "Week 4+ UI/UX overhaul") — replaced hard-coded tokens with semantic tokens; added `src/__tests__/` accessibility and design-token contract tests.

### Fixed — Selected regressions (representative, not exhaustive)

- Expense data erasure on currency-column migration path (2026-03-31).
- Google OAuth 401 caused by middleware ordering (2026-03-25).
- Vercel TS error from invalid cast in `_setShared` (2026-05).
- Duplicate biometric prompt after feature removal (2026-05-06).
- Multiple mobile UX regressions on the expenses page — toggle row, template delete, calendar overflow (2026-04).

### Security

- Postgres **Row-Level Security enforced on every table** (migration 012, 2026-05-06). Removed direct `postgres_changes` client listeners in the same landing.
- **DB-backed sliding-window rate limiter** (migration 013, 2026-06-17) — replaces in-memory limiter for horizontally scaled deploys.
- **Workspace-scoped encryption key** (migration 008) — client-side envelope encryption prerequisite.
- **Passkeys (WebAuthn)** with Conditional UI on iOS (2026-05-06) — reduces reliance on password memory.

### Notes

- This block is a retrospective. Individual commits remain the ground truth; consult `git log --follow <path>` for byte-level provenance.
- Per project rule, **no PII or monetary values** appear in this changelog. If a future entry needs to reference a currency amount, replace with a bucketed label (e.g., "amounts under a small threshold").

---

<!--
Section Guide (Keep a Changelog):
- Added         — new features
- Changed       — changes to existing functionality
- Fixed         — bug fixes
- Removed       — features removed in this release
- Performance   — performance improvements
- Accessibility — a11y improvements (WCAG, keyboard, screen reader, contrast)
- Security      — vulnerabilities addressed, hardening changes
- Notes         — context, migration guidance, known issues
-->

**Last reviewed:** 2026-07-23
