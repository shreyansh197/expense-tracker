# Capacity, load test and security review — December 2026

Everything below was measured on the production build of this code, running
against Postgres 17 seeded with 2,000 users and 625,000 entries. The test
machine had 2 CPU cores shared by the app, the database and the load
generator, so the request rates are a floor. The **CPU per request** figures
are the numbers that carry over to Vercel and Supabase.

## Measured

| Request | Throughput (1 app process) | p50 / p99 | App CPU | DB CPU |
|---|---|---|---|---|
| Idle poll (`/api/sync/changes`, nothing new) | 320–400 req/s | 60 / 120 ms at 20 conc. | 2.2–2.9 ms | 1.0–1.2 ms |
| Log an entry (`/api/sync/commit`) | 260–290 req/s | 67 / 117 ms | 3.2–3.5 ms | 1.2–1.6 ms |
| Wishlist / settings write | 240 req/s | 83 / 129 ms | 3.8 ms | 1.9 ms |
| First sync on a new phone (full page) | 150 req/s | 65 / 124 ms | 6.2 ms | 2.9 ms |
| Token refresh | 400 req/s | 48 / 80 ms | 2.3 ms | 0.7 ms |
| Sign-in (bcrypt cost 12) | 7 /s | 1.2 / 2.2 s | 268 ms | 4.3 ms |
| Page render / client navigation | — | — | 8.7 / 1.6 ms | — |

No request failed in any run (every response was 200). The app process is
the bottleneck on one core; Postgres used under half a core at the same rate.
Each entry costs about 240 bytes of database, indexes included.

## Fixed as a result

1. **Sign-in froze the server.** `bcryptjs` ran bcrypt in JavaScript on the
   one thread that serves every request. Replaced by `@node-rs/bcrypt`
   (native, thread pool). Existing hashes verify unchanged. Sign-ins went
   from 3/s to 7/s on this machine, and the server keeps answering while
   they run.
2. **Polling every 3 s after each change**, even when the realtime channel
   already tells the phone about changes from other devices. Now the poll
   relaxes while the channel is connected, and speeds up again if it drops.
   A typical logging session went from about 46 requests to about 10.
3. **Schema checks on every cold start took table locks.** `ADD COLUMN IF NOT
   EXISTS` and `ENABLE ROW LEVEL SECURITY` lock the table even when nothing
   changes. Both checks now read the catalogue first and skip the DDL.
4. **Database connections per instance** went from 10 to 5 (`DB_POOL_MAX`),
   so twice as many Vercel instances fit under Supabase's pooler client cap
   (200 on Nano/Micro). Measured cost: none for writes, about 13% on reads
   at 50 concurrent requests on one instance.
5. **Two tables only ever grew** (`rate_limits` and the new
   `session_rotations`). The daily maintenance job now trims both.
6. **A burst of realtime broadcasts became a burst of pulls.** Pulls from
   broadcasts are now coalesced, at most one per 2 s.

## Security review

Already sound: `npm audit` reports 0 vulnerabilities. Passwords use bcrypt at
cost 12, with timing equalised for unknown emails. The refresh cookie is
httpOnly, SameSite=Strict and Secure. Google sign-in checks its CSRF state.
Login, 2FA, reset and sync are rate-limited per IP and per account. Every
sync write checks workspace membership and record ownership. Deleting a
workspace requires OWNER. The CSP uses nonces and `strict-dynamic`, and
`img-src` is locked down. Row-level security is on for every table in the
migrations.

Fixed:

- **Refresh-token reuse detection could never fire.** Rotation overwrote the
  old hash, so a replayed stolen token looked like garbage instead of theft.
  Rotation is now an atomic compare-and-swap, and the old hash is kept
  (`session_rotations`, migration 019). A token replayed within 60 s (two tabs
  racing) gets an access token only. Replayed later, it ends every session
  that person has.
- **Two tabs refreshing together could sign one out.** The same change fixes it.
- **JWT algorithm pinned** to HS256 on all three verifications. A 2FA or
  password-reset token can no longer be accepted as a session, even in theory.
- **Email-verification links returned 401.** The middleware demanded a bearer
  token on a link opened from an email. That route is now public; the token
  in the link is the proof.
- **Runtime-created tables now get row-level security**
  (`processed_idempotency_keys`, `session_rotations`). Supabase's public REST
  API cannot read them.
- **New data is validated strictly.** Wishlist items accept only known keys,
  names up to 80 characters, amounts within limits and at most 100 items,
  with a database CHECK backing it up. The bank-statement file is read on the
  phone and never uploaded, capped at 5 MB and 5,000 rows. The parser has no
  regex that can be made to run away on crafted input.

Left as recommendations:

- The realtime channel is a public Supabase broadcast channel named after the
  workspace id. Anyone who learned that id could listen for *when* someone
  syncs (never what) or nudge their devices to pull. The coalescing above caps
  the effect. The full fix is Supabase private channels (Realtime
  Authorization), which needs Supabase-issued JWTs.
- Settings arrays other than the wishlist (`categories`, `customCategories`,
  `recurringExpenses`) are still `unknown[]` on the server. A shared-workspace
  member could store junk in them, up to the 1 MB body limit. Worth tightening
  once old clients are gone.

## How many people

Sessions are database rows with 30-day refresh, so "logged in" has no
practical limit. What limits "using it at once" depends on the plan:

**Vercel Hobby + Supabase Free (today):**
- About **200 people with the app open at the same moment** keep instant
  cross-device sync (Supabase Realtime cap). Beyond that, the app falls back
  to polling. It keeps working, just slower to see other devices' changes.
- About **1,000–1,250 monthly active users** before Vercel's 1M monthly
  invocations is used up. This assumes 2 sessions a day at about 13
  invocations each (half that if middleware invocations count separately).
  When the allowance is exceeded, Vercel **pauses the deployment** until you
  act. Before the polling fix this was about 340 users. A desktop tab left
  open and visible all day polls about 240 times a day, roughly as much as 9
  ordinary users.
- Storage: 500 MB at about 430 KB per user-year is roughly 1,000 user-years.
- Vercel Hobby is **non-commercial only**. Move to Pro before charging.

**Vercel Pro + Supabase Pro (Micro):**
- 500 open apps with realtime included; above that it's $10 per extra 1,000.
- Load: an active person makes about 0.05 requests/s. One app instance
  (~300 req/s) covers about 5,000 people active at once. Vercel adds
  instances by itself. The database is the shared limit, at roughly
  10,000–15,000 simultaneously active people on Micro before a bigger compute
  size is needed. That is an extrapolation from the per-request CPU above,
  not a measurement on Supabase hardware.
- Cost per monthly user on Vercel Pro (Mumbai pricing) is about $0.001, so
  10,000 users is about $10/month on top of the plan.

## To deploy

Migrations 018 and 019 apply themselves at cold start through
`ensureSyncColumns()`. Running them by hand first is optional. Nothing needs
`prisma db push`.
