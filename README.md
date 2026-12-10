# Aayush Fitness Centre — Gym Management Platform (v0.3.1)

Members, plans, renewals, payments, attendance, lead CRM (enquiries + free trials), dashboard KPIs, staff & trainer management, workout plans, member progress, website CMS (blog, gallery, testimonials), admin password reset, a shared rate limiter and a daily renewal cron — behind an RBAC-protected admin panel.

**Stack:** Next.js 14 (App Router) · TypeScript · Tailwind CSS · Prisma · PostgreSQL · NextAuth (credentials, bcrypt) · Zod

---

## 1. Quick start

Prerequisites: Node 18.18+ (20 LTS recommended), PostgreSQL 14+ (local, Docker, or a free Neon/Supabase DB).

```bash
# 1. Install dependencies (also runs `prisma generate`)
npm install

# 2. Configure environment
cp .env.example .env
#   → set DATABASE_URL, NEXTAUTH_SECRET (openssl rand -base64 32),
#     SEED_SUPER_ADMIN_EMAIL / SEED_SUPER_ADMIN_PASSWORD (12+ chars), IP_HASH_SALT, CRON_SECRET

# 3. Create the schema (applies prisma/migrations/*_init)
npx prisma migrate deploy        # or `npm run db:migrate` while developing schema changes

# 4. Seed plans, trainers and the super admin
npm run db:seed

# 5. Run
npm run dev
```

- Public site + enquiry/trial form: http://localhost:3000
- Admin panel: http://localhost:3000/admin (sign in at `/login` with the seeded super admin)

Local Postgres via Docker:

```bash
docker run --name afc-db -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=aayush_fitness -p 5432:5432 -d postgres:16
```

Environment variables (see `.env.example`)

| Variable | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | ✅ | Postgres connection (pooled URL on serverless) |
| `NEXTAUTH_URL`, `NEXTAUTH_SECRET` | ✅ | Auth; `NEXTAUTH_URL` is also the base for reset links |
| `IP_HASH_SALT` | ✅ | Salt for hashed IPs and rate-limit keys |
| `CRON_SECRET` | ✅ (prod) | Bearer secret for `/api/cron/renewals` (16+ chars) |
| `RESEND_API_KEY` **or** `SMTP_URL`, `EMAIL_FROM` | ✅ (prod) | Password-reset email. Without one, production logs a warning and no email is sent |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | recommended | Shared rate-limit store; falls back to the Postgres `RateLimit` table |
| `APP_URL` | optional | Override base URL for emailed links |
| `RENEWAL_REMINDER_DAYS` | optional | Reminder stages, default `7,3,1` |
| `RATE_LIMIT_STORE` | optional | `memory` for local experiments only |
| `SEED_SUPER_ADMIN_*`, `GYM_NAME`, `RAZORPAY_*`, `ALLOWED_ORIGINS` | as before | |

Useful scripts

| Command | What it does |
| --- | --- |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` | ESLint (app, components, lib, scripts, tests, prisma) |
| `npm test` | Vitest unit tests (`npm run test:watch` for watch mode) |
| `npm run db:studio` | Prisma Studio (browse data) |
| `npm run db:migrate` | Create a new migration from schema changes (`prisma migrate dev`) |
| `npm run db:deploy` | Apply migrations in production (`prisma migrate deploy`) |
| `npm run db:migrate:diff` | Print the full schema as SQL from empty (no DB needed) |
| `npm run jobs:renewals` | Renewal job (`-- --dry-run` to preview) |
| `npm run db:demo` | Load realistic demo data (local/staging only, see [Demo](#demo)) |

### Seeded data
| Plan | Price | Duration |
| --- | --- | --- |
| Monthly | ₹1,500 | 30 days |
| Quarterly | ₹4,000 | 90 days |
| Half-Yearly | ₹7,500 | 180 days |
| Annual | ₹13,000 | 365 days |
| Personal Training | ₹5,000 | 30 days |

All amounts are stored as integer **paise** (`150000` = ₹1,500). Trainers: Rahul Patil, Sneha Kulkarni, Vikram Desai. The seed is idempotent and never overwrites prices an admin has edited.

---

## Demo

Realistic demo data for client walkthroughs: `prisma/demo-seed.ts`.

```bash
npm run db:seed    # plans, trainers, super admin (required first)
npm run db:demo    # demo data — safe to re-run
npm run build && npm start
```

- **Idempotent:** every run deletes the previous demo rows (member codes `AFC-DM…`, `@example.com` emails, enquiries tagged `demo-seed`, the fixed blog slugs / gallery URLs / template titles) and recreates them relative to *today*, so attendance, expiring plans and "this month" KPIs always look current. Rows it does not own are never touched. Demo staff passwords are reset to the values below on every run.
- **Never in production:** it is not wired into build, `postinstall` or `prisma db seed`, and it exits immediately when `NODE_ENV` or `VERCEL_ENV` is `production`.
- **What it creates:** 40 members across all plans (32 active incl. 6 expiring within 7 days, 8 expired; 5 joined this month), ~60 payments over the last 3 months (UPI / cash / card), ~450 check-ins over the last 30 days, 10 enquiries in every lead status with notes and follow-ups, 5 trial bookings, 4 staff logins, 3 published blog posts + 1 draft, 8 gallery photos (Unsplash), 5 approved and published testimonials, 3 workout templates (copies assigned to 8 members) and 8 weeks of progress logs for 6 members.
- Public pages cache content for 5 minutes; restart the server after re-seeding if a public page looks stale.

### Demo logins

| Role | Email | Password |
| --- | --- | --- |
| Super admin | `owner@aayushfitness.in` | value of `SEED_SUPER_ADMIN_PASSWORD` (`.env.example` default: `ChangeMe!2026-Strong`) |
| Gym manager | `manager@aayushfitness.in` | `Demo@Manager-2026` |
| Reception | `reception@aayushfitness.in` | `Demo@Reception-2026` |
| Trainer (Rahul Patil) | `rahul@aayushfitness.in` | `Demo@Trainer-Rahul26` |
| Trainer (Sneha Kulkarni) | `sneha@aayushfitness.in` | `Demo@Trainer-Sneha26` |

Trainers only see the members assigned to them (and those members' workout plans and progress), plus the shared workout templates — log in as Rahul and as Sneha to show the difference. **These are public demo credentials: never load demo data into a real deployment.**

---

## 2. Project layout

```
app/
  page.tsx                      public landing + <EnquiryTrialForm/> + published testimonials
  blog/, blog/[slug]/           public blog (PUBLISHED posts only)
  gallery/                      public gallery (published images only)
  login/                        staff login (NextAuth credentials) + "Forgot password?"
  forgot-password/, reset-password/   admin password reset flow
  admin/                        dashboard, members, members/[id] (+ workouts & progress), plans, enquiries, trials,
                                attendance, payments, staff, trainers, workouts, progress, blog, gallery, testimonials
  api/
    auth/[...nextauth]          NextAuth (+ per-IP login limiter → 429)
    password-reset/{request,confirm}
    members, members/[id], members/[id]/renew, members/[id]/suspend, members/[id]/progress
    plans, plans/[id]
    subscriptions
    payments, payments/razorpay/{order,webhook}
    attendance, attendance/[id]
    enquiries, enquiries/[id], enquiries/[id]/notes
    trials, trials/[id]
    staff, staff/[id]
    trainers, trainers/[id]
    workouts, workouts/[id], workouts/[id]/assign
    progress, progress/[id]
    blog, blog/[id] · gallery, gallery/[id] · testimonials, testimonials/[id]
    cron/renewals               daily renewal job (Bearer CRON_SECRET)
    dashboard/stats
components/admin/               sidebar, KPI cards, form-kit (shared hooks), forms, cms-forms, staff-forms,
                                workout-forms, progress-forms, ProgressHistory
components/public/              EnquiryTrialForm, SiteHeader, Testimonials
tests/                          Vitest unit tests
vercel.json                     Vercel Cron (03:30 UTC = 09:00 IST)
lib/
  permissions.ts                RBAC matrix (edge-safe, used by middleware)
  rbac.ts                       requirePermission / requirePagePermission
  auth.ts                       NextAuth options, bcrypt, lockout
  api.ts                        handle() wrapper, Zod parsing, CSRF origin check, error mapping
  validators.ts                 all Zod schemas
  audit.ts                      audit log writer
  rate-limit.ts                 shared limiter: Upstash Redis REST → Postgres RateLimit table (memory only in tests)
  spam.ts                       public-form guard (rate limit + honeypot/time-trap)
  password-reset.ts, email.ts   hashed single-use reset tokens; Resend / SMTP / console email
  public-content.ts             cached public reads (blog, gallery, testimonials, plans) + revalidation tags
  cron.ts                       constant-time CRON_SECRET check
  razorpay.ts                   Razorpay stub (disabled)
  whatsapp.ts                   wa.me link builder + message templates
  services/                     subscription, member, workout and renewal-job domain logic
  stats.ts                      dashboard KPIs
middleware.ts                   protects /admin/* by session + role
prisma/schema.prisma, seed.ts, migrations/<ts>_init/
scripts/renewal-reminders.ts    CLI wrapper around lib/services/renewals.ts
docs/ER-diagram.md
```

## 3. API overview

All routes return JSON, validate input with Zod (`422` with `details.fieldErrors` on failure) and write an `AuditLog` row for every mutation.

| Method & path | Permission | Notes |
| --- | --- | --- |
| `GET/POST /api/members` | members:read / members:write | `?q=&status=active|expired|suspended`; POST can start a plan + record payment |
| `GET/PATCH/DELETE /api/members/:id` | members:read / write / delete | DELETE = soft delete + cancels plans |
| `POST /api/members/:id/renew` | subscriptions:write | Starts the day after current plan ends |
| `POST /api/members/:id/suspend` | subscriptions:suspend | `{action:"suspend",reason}` / `{action:"resume"}` (extends end date) |
| `GET /api/plans` | public | `?all=1` needs plans:read |
| `POST/PATCH/DELETE /api/plans[/:id]` | plans:write | |
| `GET/POST /api/subscriptions` | subscriptions:read / write | `?expiringInDays=7` |
| `GET/POST /api/payments` | payments:read / write | Manual UPI/CASH/CARD/NETBANKING; duplicate UPI ref guard |
| `GET/POST /api/attendance`, `PATCH /api/attendance/:id` | attendance:read / write | Check-in by member code or mobile; blocks expired members (manager override) |
| `POST /api/enquiries` | public | Rate-limited + honeypot + time-trap. Staff session → admin create |
| `GET /api/enquiries`, `PATCH /api/enquiries/:id` | enquiries:read / write | Status change auto-logs a timeline note |
| `POST /api/enquiries/:id/notes` | enquiries:write | Optional `followUpAt` schedules a FollowUp |
| `POST /api/trials` | public | Creates TrialBooking + Enquiry (TRIAL_BOOKED) |
| `GET /api/trials`, `PATCH /api/trials/:id` | trials:read / write | Syncs lead status; queues WhatsApp confirmation |
| `GET /api/dashboard/stats` | dashboard:read | KPIs (money in paise) |
| `GET/POST /api/staff`, `GET/PATCH/DELETE /api/staff/:id` | staff:manage | Optional `login {email,password}` creates/updates the AdminUser. Can't demote/deactivate yourself or remove the last super admin. DELETE = archive + disable login + unassign leads |
| `GET/POST /api/trainers`, `GET/PATCH/DELETE /api/trainers/:id` | trainers:read / trainers:write | Slug auto-generated (unique). DELETE = archive + unassign members |
| `GET/POST /api/workouts`, `GET/PATCH/DELETE /api/workouts/:id` | workouts:read / workouts:write | `exercises[]` replaces the exercise list atomically. Non-templates need a member |
| `POST /api/workouts/:id/assign` | workouts:write | Copies a plan/template (with exercises) to `{memberId}` |
| `GET/POST /api/members/:id/progress` | progress:read / progress:write | Weight, body fat, measurements, notes. Audit logs field names, never values |
| `GET /api/progress`, `PATCH/DELETE /api/progress/:id` | progress:read / progress:write | Recent entries across members; corrections |
| `GET/POST /api/blog`, `GET/PATCH/DELETE /api/blog/:id` | content:read / content:write | `status` DRAFT/PUBLISHED/ARCHIVED; first publish stamps `publishedAt`; slug auto + unique |
| `GET/POST /api/gallery`, `GET/PATCH/DELETE /api/gallery/:id` | content:read / content:write | https or site-relative image URLs; alt text required |
| `GET/POST /api/testimonials`, `GET/PATCH/DELETE /api/testimonials/:id` | content:read / content:write | `{isApproved:true}` approves; publishing requires consent **and** approval; withdrawing either unpublishes |
| `POST /api/password-reset/request` | public | Always the same 200 body (no enumeration); 429 per IP |
| `POST /api/password-reset/confirm` | public | `{token,password,confirmPassword}`; single use, 30 min |
| `GET /api/cron/renewals[?dry=1]` | `Authorization: Bearer $CRON_SECRET` | Renewal job + housekeeping (see §5) |

All mutating routes are rate-limited per IP (`LIMITS.write`, 120/min) via `handle()` and return **429 + `Retry-After`** when exceeded. Content edits revalidate the public pages immediately (cache tags).

## 4. Roles (RBAC)

Defined in `lib/permissions.ts`; enforced in **three** places: `middleware.ts` (page access), `requirePagePermission` (server components) and `requirePermission` (every API handler).

| Role | Access |
| --- | --- |
| SUPER_ADMIN | Everything incl. staff, audit, settings |
| GYM_MANAGER | All operations, plan pricing, suspensions, deletions, lead assignment, audit read |
| RECEPTION | Members, renewals, payments, attendance, enquiries, trials (no delete, no pricing) |
| TRAINER | **Own assigned members only** (read), their workouts + progress (read + write), shared workout templates, attendance |
| CONTENT_MANAGER | Website content (blog, gallery, testimonials, programmes) and trainer profiles |

New in v0.3: `trainers:read` (manager, reception, trainer, content), `trainers:write` (manager, content), `progress:read` (manager, trainer). `staff:manage` is SUPER_ADMIN only. Admin landing page per role: dashboard (admin/manager/reception), `/admin/progress` (trainer), `/admin/blog` (content manager).

**Row-level scoping (v0.3.1):** `lib/scope.ts` limits TRAINER logins to members whose `assignedTrainerId` is their trainer profile — members, workouts and progress lists, detail pages and every related API. Other members answer **404**; templates are visible to all trainers but editable only by their author (**403**); trainers always author plans as themselves. A TRAINER login without a linked trainer profile sees no members. Tests: `tests/trainer-scope.test.ts`.

> Role changes take effect on next login (JWT session, 12h max age).

## 5. Renewal reminders (daily job)

Logic lives in `lib/services/renewals.ts` and runs from two entry points:

- **Vercel Cron** → `GET /api/cron/renewals`, scheduled in `vercel.json` at `30 3 * * *` (**03:30 UTC = 09:00 IST**). Vercel sends `Authorization: Bearer $CRON_SECRET` automatically; the route refuses to run if `CRON_SECRET` is unset. `?dry=1` previews without writing.
- **CLI / other schedulers** → `npm run jobs:renewals` (`-- --dry-run` to preview). Loads `.env` when present.

Each run:
1. Marks lapsed `ACTIVE` subscriptions `EXPIRED` (one `subscription.auto_expire` audit row with the count).
2. Finds members whose plan ends in **7, 3 or 1** IST calendar days (`RENEWAL_REMINDER_DAYS`, default `7,3,1`) or **ended yesterday** (expired notice), skipping members who already renewed (another ACTIVE plan that started later and runs past this one — a parallel PT plan bought earlier does not count). Multiple plans per member are merged into one message.
3. Creates one `Notification` (`type=RENEWAL_REMINDER`, `channel=WHATSAPP`, `status=PENDING`) with a pre-filled `wa.me` link for the front desk. **Idempotent per member per IST day** via `dedupeKey = renewal:<memberId>:<YYYY-MM-DD>` + `skipDuplicates`, so retries and double runs never double-notify.
4. (Cron route, non-dry only) prunes expired `RateLimit` rows and reset tokens older than 7 days.

Manual trigger: `curl -H "Authorization: Bearer $CRON_SECRET" https://<domain>/api/cron/renewals?dry=1`

## 6. Payments & Razorpay

Phase 2 records **manual** payments only. `lib/razorpay.ts` contains order creation and HMAC webhook/payment signature verification but is **disabled** (`RAZORPAY_ENABLED=false`; endpoints return 503).

> ⚠️ **Before enabling:** the owner must approve final online prices and publish refund/cancellation terms, and Razorpay KYC must be complete. Then set keys, configure the webhook URL `https://<domain>/api/payments/razorpay/webhook` with events `payment.captured` and `payment.failed`, and set `RAZORPAY_ENABLED=true`. Amounts are always computed server-side.

## 7. Deployment recommendation

- **App:** Vercel (zero-config for Next.js), or Render / Railway / AWS Amplify. Pick the Mumbai region (`bom1` / `ap-south-1`) for low latency.
- **Database:** Managed Postgres — **Neon** or **Supabase** (simple, free tier, pooling) or **AWS RDS** (ap-south-1) for more control. Use the pooled connection string for `DATABASE_URL` on serverless; run `prisma migrate deploy` in the build/release step.
- **Images:** Object storage + CDN (Cloudflare R2, AWS S3 + CloudFront, Supabase Storage or Cloudinary). Store only URLs in the DB; add the host to `next.config.mjs → images.remotePatterns`.
- **Backups:** Enable automated daily backups with point-in-time recovery (Neon/Supabase PITR, RDS automated backups ≥ 7 days). Do a monthly restore test, plus a weekly `pg_dump` to separate storage.
- **SSL/TLS:** HTTPS everywhere (automatic on Vercel); enforce `sslmode=require` on the DB connection; HSTS header is already set in `next.config.mjs`.
- **Secrets:** Store env vars in the platform's encrypted secret store; never commit `.env`. Rotate `NEXTAUTH_SECRET` and DB passwords on staff changes.
- **Cron:** `vercel.json` schedules `/api/cron/renewals` daily at 03:30 UTC (09:00 IST). Set `CRON_SECRET` in the Vercel project env. Other hosts: call the route with the bearer header from any scheduler, or run `npm run jobs:renewals`.
- **Rate limiting:** add an Upstash Redis database (free tier) and set `UPSTASH_REDIS_REST_URL`/`TOKEN`; without it the Postgres table is used (works, but adds one DB write per limited request).
- **Monitoring:** Sentry (errors), uptime check on `/`, Vercel/host logs.

## 8. Security notes

- **Passwords:** bcrypt (cost 12, `bcryptjs`); account lockout for 15 min after 5 failed attempts; login attempts rate-limited per email (10/15 min) and per IP (30/15 min → 429); generic error messages. New passwords need 12+ chars with a letter and a number.
- **Password reset:** `/forgot-password` → emailed link to `/reset-password?token=…`. 256-bit random token; only its SHA-256 is stored (`PasswordResetToken`); expires in 30 min; redeemed by an atomic claim so it works exactly once; a new request (or an admin password change) burns older tokens; success clears lockouts and stamps `passwordChangedAt`. The request endpoint always returns the same body after a padded minimum time, limits 5 requests / 15 min per IP (429) and silently stops sending after 3 / hour per address. Links use `APP_URL`/`NEXTAUTH_URL`, never the Host header.
- **Sessions & CSRF:** NextAuth JWT sessions in HttpOnly, `SameSite=Lax`, `Secure` (in prod) cookies; NextAuth's built-in CSRF token protects auth endpoints; every mutating `/api` call additionally requires a same-origin `Origin` header (`lib/api.ts → assertSameOrigin`).
- **RBAC:** Deny-by-default permission matrix, checked in middleware, pages and every handler.
- **Input validation:** Zod on every body and query string; Indian mobile normalisation; amounts are integer paise with bounds.
- **Spam / abuse:** Public forms use per-IP rate limiting (5 / 10 min), a honeypot field, a minimum-fill-time trap and duplicate suppression. IPs are stored only as salted hashes.
- **Rate limiting:** `lib/rate-limit.ts` — `await rateLimit(key, limit, windowMs)`. Fixed window in a shared store: **Upstash Redis REST** (single atomic Lua `EVAL`) when `UPSTASH_REDIS_REST_URL`/`TOKEN` are set, otherwise the **Postgres `RateLimit` table** (one atomic `INSERT … ON CONFLICT DO UPDATE … RETURNING`). In-memory is used only under `NODE_ENV=test` (or `RATE_LIMIT_STORE=memory`). Keys are salted SHA-256 (`IP_HASH_SALT`) so no raw IP/email is stored. If the shared store errors, requests fall back to a per-instance memory limiter (logged) instead of failing. Exceeded limits return **429 with `Retry-After`**.
- **Audit trail:** Append-only `AuditLog` for logins and every create/update/delete (medical notes contents are never logged).
- **Data protection:** Soft deletes for members/plans/leads; medical notes visible only to staff with member access; security headers (HSTS, X-Frame-Options, nosniff, Referrer-Policy) set globally. Follow India's DPDP Act 2023: collect only what's needed and honour deletion requests.
- **Role changes / password changes** take effect at the next login (12h JWT). `AdminUser.passwordChangedAt` is recorded so session revocation can be added later.

## 9. Migrations & tests

- **Migrations:** `prisma/migrations/<timestamp>_init/migration.sql` holds the full schema (generated with `prisma migrate diff --from-empty --to-schema-datamodel prisma/schema.prisma --script`) plus `migration_lock.toml`. Fresh database: `npx prisma migrate deploy && npm run db:seed`. Future changes: `npm run db:migrate -- --name <change>`.
  - Existing v0.2 database created with `prisma db push`/an ad-hoc migration? Baseline it once: `npx prisma migrate resolve --applied <timestamp>_init` after applying the v0.3 additions (`PasswordResetToken`, `RateLimit`, `AdminUser.passwordChangedAt`, `Testimonial.isApproved/approvedAt`, new indexes) — or `prisma migrate diff --from-url "$DATABASE_URL" --to-schema-datamodel prisma/schema.prisma --script` to get exactly that delta.
- **Tests:** `npm test` (Vitest, node env, Prisma mocked/faked — no DB needed). Covers the rate limiter (memory / Upstash / Postgres stores, hashing, fallback, 429 + Retry-After), validators, IST dates & paise money, renewal job (stages, idempotency, dry run, auto-expire), password-reset tokens and the no-enumeration endpoint, and RBAC (matrix, route mapping, requirePermission).
- **Build:** pages never query the DB at build time (all DB-backed pages are dynamic). `next build` only needs `DATABASE_URL` and `NEXTAUTH_SECRET` to be present (dummy values are fine).

## 10. Roadmap

1. **Online payments:** Razorpay checkout + payment links, auto-activation on webhook, GST invoices (PDF), refunds workflow.
2. **WhatsApp Business Cloud API:** automated renewal, payment-receipt and trial-confirmation templates; delivery status tracking.
3. **Member app / portal:** OTP login, digital membership card with QR check-in, workout plan & progress view, self-service renewal.
4. **Access control:** QR / biometric / RFID turnstile integration feeding `Attendance`.
5. **Trainer tools:** ✅ workout plan builder & progress log (v0.3). Still to do: progress charts, PT session scheduling, trainer commission reports, restricting trainers to their own members.
6. **CMS:** ✅ blog, gallery, testimonials (v0.3). Still to do: programmes admin, image uploads to object storage, rich-text/markdown editor.
7. **Reports:** revenue by plan/method, churn & retention cohorts, lead-source ROI, CSV/Excel export.
8. **Staff management UI:** ✅ staff CRUD, logins, password reset (v0.3). Still to do: email invites, session revocation on role/password change, 2FA for admins.
9. **Platform:** ✅ shared rate limiter, daily cron, unit tests (v0.3). Still to do: background job queue (Inngest / QStash), Sentry, E2E tests (Playwright), CI pipeline.
