# SkillNest

[![CI](https://github.com/PeswikaBavagni-30/SkillNest/actions/workflows/ci.yml/badge.svg?branch=skillnest-v2)](https://github.com/PeswikaBavagni-30/SkillNest/actions/workflows/ci.yml)

**A marketplace where homemakers and local professionals (cooks, cleaners, tailors, beauticians, technicians) earn from their skills, and customers book them with trust.**

**Live demo:** https://skillnest-topaz.vercel.app · Payments run in Razorpay **test mode**: no real money.

| For customers | For providers | For admins |
|---|---|---|
| Find services **near you** on a map, compare confidence-adjusted ratings, book a free slot, pay securely, chat, review | Identity verification, services and portfolio, working hours and days off, accept/reject bookings, earnings dashboard | Review ID documents, moderate reviews, suspend accounts, monitor bookings, delivery logs |

### Highlights
- **End-to-end booking lifecycle** as a strict state machine (`pending → accepted → confirmed → completed`, with reject and cancel). Every change is recorded with who made it and why, and nobody can mark a booking "confirmed" by hand: only a verified payment does.
- **Razorpay payments** with server-side amounts, signature verification, idempotent webhooks and automatic refunds on cancellation.
- **No double booking:** slot checks against working hours, plus a unique database index.
- **"Near me" map search** (Leaflet + OpenStreetMap, cached geocoding). Provider positions are coarsened to about 1 km and distances are computed from that coarse point, so a home can't be triangulated.
- **Ranking that resists gaming:** a Bayesian average with a lower-confidence-bound penalty, so one 5★ review doesn't beat 4.8★ from 100 reviews. Earned badges: Top rated, Popular, New, Near you.
- **Email confirmation** at sign-up with SkillNest-signed, expiring links, plus **email/SMS notifications** (Resend, Twilio) with per-user preferences and daily booking reminders (Vercel Cron).
- **AI assistant:** a rule engine for exact actions (cancel a booking, post a request), and Claude for everything else, grounded in live catalog data and the platform rules. It works in Hindi/Hinglish and stays on topic.
- **Security:** rate limits, a 15-minute lockout after 5 failed logins, zod input validation, magic-byte upload checks, private storage for ID documents, a security audit log, no personal data on public endpoints, and suspended (not deleted) accounts.

### Tech stack
**Frontend:** React 19, Vite, React Router, Leaflet · **Backend:** Node.js, Express 5, zod, Jest + Supertest (52 tests) ·
**Data:** Supabase (Postgres, Auth, Storage) · **Integrations:** Razorpay, Resend, Twilio, OpenStreetMap Nominatim, Anthropic Claude ·
**Hosting:** Vercel (static frontend and serverless API on one domain, plus a cron job)

```
Browser (React) ──/api──▶ Express API on Vercel ──▶ Supabase: Postgres · Auth · Storage
                                   └──────────────▶ Razorpay · Resend · Twilio · OpenStreetMap · Claude
```

### Try it
Open the live demo and register: you'll get a confirmation email. Demo accounts with a completed booking history are kept in `DEMO_ACCOUNTS.local.md` on the maintainer's machine; that file is never committed, because the accounts live in the production database. To run it yourself, see [Running the project](#running-the-project).

```bash
cd backend && npm test          # 52 automated tests, no database needed
```

---

## Project history

`skillnest-v2` continues the team project at **[PeswikaBavagni-30/SkillNest](https://github.com/PeswikaBavagni-30/SkillNest)** (upstream `main`, commit `b95c6fa`). The sections below explain what changed since then, and **what to do to your own Supabase database** before running this version.

> **Setting up your own copy? Read [Upgrading your Supabase database](#upgrading-your-supabase-database) first.**
> This version needs new tables and columns. Until migrations 001–007 are applied, creating bookings, payments, notification settings and most admin features fail.

---

## Contents

1. [Upgrading your Supabase database](#upgrading-your-supabase-database)
2. [Running the project](#running-the-project)
3. [What changed compared to upstream](#what-changed-compared-to-upstream)
4. [Architecture](#architecture)
5. [Known limitations](#known-limitations)

---

## Upgrading your Supabase database

Upstream only had `database/schema.sql`, and some data was kept in JSON files in `backend/data/`. This version keeps everything in Supabase and adds six migrations in [`database/migrations/`](database/migrations).

### Steps

Open your project in Supabase, go to **SQL Editor → New query**, and run each file below **in order, one file per run**. Paste the whole file and press **Run**. Every script is safe to run again.

| # | File | What it adds |
|---|------|--------------|
| 0 | `database/schema.sql` | *Only for a brand-new, empty project.* The base tables (users, services, bookings, payments, reviews, notifications…). Skip it if your database already has them. |
| 1 | `001_move_json_stores_and_new_features.sql` | Tables for what used to live in `backend/data/*.json`: provider verifications, document audit log, portfolio, custom requests and quotes, user locations, provider service areas, dual-role accounts. New tables for **booking chat** (`booking_messages`), **working hours** (`provider_availability`) and **blocked days** (`provider_blocked_dates`). Also enforces one review per booking. |
| 2 | `002_intercity_jobs_and_requotes.sql` | `provider_travel_preferences`; bookings get `is_intercity`, `travel_fee`, `requoted_amount`, `requote_note`, `requote_status`. |
| 3 | `003_booking_statuses.sql` | Adds booking statuses **`confirmed`** (paid) and **`rejected`**. ⚠️ **Must be run on its own** before 004, because Postgres can't use a new enum value in the same transaction that adds it. |
| 4 | `004_booking_lifecycle.sql` | `bookings.provider_id` (filled in from services), `cancelled_by`, `cancellation_reason`, the **`booking_status_history`** table, a unique index that **prevents double-booking** a provider's slot, paid bookings moved to `confirmed`, and a "price must be greater than 0" check on services. |
| 5 | `005_razorpay_payments.sql` | Payment gateway columns (`gateway`, `razorpay_order_id`, `razorpay_payment_id`, `failure_reason`, `refund_id`, `refunded_at`, `updated_at`), a payment status check, and `payment_webhook_events`. |
| 6 | `006_admin_security.sql` | `users.account_status` / `suspended_reason` (suspend instead of delete), review moderation (`reviews.is_hidden`…, `review_reports`), `login_attempts` (lockout), `security_audit_log`, and 6 starter service categories. |
| 7 | `007_notifications_map_ranking.sql` | `notification_preferences` and `notification_deliveries` (email/SMS settings and delivery log), `bookings.reminder_sent_at` (day-before reminders), `geocode_cache` and `user_locations.coords_source` (map search), and an index for ranking by completed bookings. |

Then run [`database/migrations/verify.sql`](database/migrations/verify.sql). It changes nothing, and every row should say **ok**. A row saying `MISSING — run 00X` tells you which file to run again.

### If a step fails

- **004 fails on `uq_bookings_active_slot`:** your data already has two active bookings for the same provider, date and time. The query in the comment above that index in 004 lists them. Cancel or move one, then run 004 again.
- **004 fails with "invalid input value for enum booking_status: confirmed":** 003 hasn't been run yet, or it was pasted into the same run as 004. Run 003 on its own first.
- **005 or 006 fail on a `CHECK` constraint:** existing rows have values outside the allowed set (for example a payment status other than `pending/success/failed/refunded`). Fix those rows and run the file again.

### Old JSON data (only if you ran the upstream version with real data)

Upstream saved verifications, portfolios, requests, locations and dual-role accounts in `backend/data/*.json`. Those files are no longer tracked by git, because they contained personal data. If your local copy still has them, import them into Supabase once, after migration 001:

```bash
node backend/scripts/importJsonData.js
```

### Row-level security

As in upstream, the backend talks to Supabase with the publishable key. The new tables disable RLS and the **backend enforces all access rules**, so never expose Supabase to the browser directly.

---

## Running the project

Requirements: **Node.js 20+** and a Supabase project with the migrations above applied.

```bash
# Backend (http://localhost:5000)
cd backend
cp .env.example .env       # then fill in the values, see below
npm install
npm run dev

# Frontend (http://localhost:5173)
cd frontend
cp .env.example .env
npm install
npm run dev
```

### Backend environment (`backend/.env`)

| Variable | Required | Purpose |
|---|---|---|
| `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` | yes | Your Supabase project (Project Settings → API). |
| `JWT_SECRET` | yes | 32+ random characters. The server refuses to start without it. |
| `PORT` | no | Default `5000`. |
| `CORS_ORIGINS` | no | Comma-separated frontend URLs. Default `http://localhost:5173`. |
| `FRONTEND_URL` | no | Used in password-reset links. Defaults to the first CORS origin. |
| `TRUST_PROXY` | no | `true` behind Render, Railway or NGINX, so rate limits see real client IPs. |
| `SESSION_TTL_MINUTES` | no | Lifetime of backend-issued sessions. Default 1 day. |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` | no | Razorpay **test mode** keys. Without them, a built-in mock gateway is used. |
| `PAYMENT_GATEWAY` | no | `mock` forces the mock gateway even when keys are set. |
| `SUPABASE_SECRET_KEY` | on Vercel | Secret (service_role) key, **server-only**. Stores photos and KYC documents in Supabase Storage (buckets are created automatically). Without it, files go to the local disk. |
| `RESEND_API_KEY`, `EMAIL_FROM` | no | Email notifications via [Resend](https://resend.com). |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM` | no | SMS for urgent updates via Twilio. `SMS_DEFAULT_COUNTRY_CODE` defaults to `+91`. |
| `CRON_SECRET` | for reminders | Protects `/api/cron/booking-reminders`; Vercel Cron sends it automatically. |

### Test accounts (development only)

```bash
node backend/scripts/createTestAdmin.js              # admin
node backend/scripts/createTestAdmin.js --customer   # customer
node backend/scripts/createTestAdmin.js --provider   # provider
```

The admin can open every portal through the **DEV · View as** switcher (bottom-left).

### Checks

```bash
cd backend && npm test          # 52 automated tests (Jest + Supertest, no database needed)
cd frontend && npm run lint && npm run build
node backend/scripts/checkDatabase.js   # read-only: connection, missing migrations, storage, row counts
```

---

## Latest changes

### Deployment: one Vercel project
`vercel.json` deploys the React build as static files and the Express API as one serverless function (`api/index.js`) on the **same domain**, so no CORS setup is needed. Backend settings detect Vercel: proxy trust, allowed origins and password-reset links use the deployment URL automatically. Uploads go to **Supabase Storage** (public `service-images` bucket, private `kyc-documents` bucket), since a serverless disk is read-only and not shared. Upload limit is 4 MB, below Vercel's 4.5 MB request cap.

```bash
vercel deploy --prod      # then add the backend/.env values as Vercel environment variables
```

### New features
1. **Email + SMS notifications.** Every in-app notification can also go out by email (Resend) and, for time-sensitive events only, by SMS (Twilio): new booking request, accepted, declined, cancelled, payment received, reminders. **Day-before reminders** run daily at 08:00 IST via Vercel Cron, and each booking is reminded once. Users choose channels in **Settings → Notifications**, and admins see every attempt (sent, failed and why) at `GET /api/admin/notification-deliveries`. Without keys, everything still works in-app.
2. **Map-based search ("Near me").** Use the device location or type an area, pick a radius (2–50 km), and switch between list and map (Leaflet + OpenStreetMap, no API key). Provider areas are geocoded from their saved address (OpenStreetMap Nominatim, cached in `geocode_cache`). **The map never shows an exact home:** positions are rounded to about 1 km with a stable per-provider offset. Existing providers can be backfilled once with `node backend/scripts/backfillCoordinates.js`.
3. **Ranking and trust badges.** "Recommended" (the new default sort) blends a **confidence-adjusted rating**, completed bookings and, when searching near a place, distance. It uses a Bayesian average plus a lower-confidence-bound penalty, so one 5★ review no longer outranks 4.8★ from 100 reviews. Badges are earned: *Top rated* (≥5 reviews, high adjusted rating), *Popular* (≥10 completed bookings), *New* (listed in the last 3 weeks: a small discovery boost so new providers get a chance), and *Near you* (≤3 km). New sorts: Most booked, Nearest first.

4. **Email confirmation at sign-up.** New accounts must open a SkillNest-signed confirmation link (24 h) before logging in; **Resend confirmation email** is on the login page. (Supabase magic links were not used: verifying one on an unconfirmed account wipes its password.)
5. **Smarter assistant.** Actions (cancel a booking, post a request, my bookings) stay rule-based. Other questions are answered by Claude (`ANTHROPIC_API_KEY`, default model `claude-opus-5-5` at low effort, server-side refusal fallback), grounded in the matched catalog entries (verified providers only), the user's recent bookings and the platform rules, with on-topic, multilingual answers. Without the key, improved rule answers cover prices, refunds, safety, "what is SkillNest" and Hindi/Hinglish service words.

### Bugs fixed
- The assistant suggested services from **unverified** providers (who can't take bookings) and stated wrong facts ("DigiLocker & selfie liveness" checks, "no real money is charged", "immediate refunds").
- Sign-up confirmation: accounts confirmed through the first implementation ended up without a password, and "resend confirmation" wiped passwords. Both were found by the end-to-end test and fixed.
- Login used to let unconfirmed accounts in.
- **Privacy: public endpoints leaked home addresses.** `GET /api/location/provider/:id` (no login) returned **any user's** full home record (street address, pincode, coordinates), customers included. The public service listing also returned each provider's full home record, and for providers without a structured location, their street address in the `city` field. Both now return city and state only, and only for providers.
- The backend crashed at startup on read-only hosts (Vercel), because upload folders were created at import time.
- Uploads were stored on the server's local disk, so they were lost on redeploys and on any multi-instance host.
- The admin couldn't open KYC documents whose file name contained quotes or non-Latin letters (e.g. Hindi or Tamil): an "Invalid character in header" error.
- Production builds called `http://localhost:5000` whenever `VITE_API_URL` was empty. Builds now default to the same origin.
- The portfolio accepted any string as an image URL (`javascript:`, `data:`). Only `https://` links are allowed now.
- Replacing a service photo left the old file behind in storage.
- "Top rated" sorted by raw average rating (see ranking above).
- `backend/package-lock.json` was out of sync with `package.json`, so `npm ci` (CI and deploy installs) failed.
- The outdated manual `backend/test_*.js` scripts were replaced with an automated Jest + Supertest suite (`npm test` in `backend`, 52 tests).

## What changed compared to upstream

Upstream `main` (`b95c6fa`) contained member modules for auth, services, bookings, mock payments and notifications, plus role switching, verification, uploads, portfolio, custom requests, the AI assistant and location. Everything below was added or reworked on top of it. The work follows the project SDD (`ssd-final-2.pdf`); section numbers refer to it.

### 1. Architecture & security (backend)

- **App structure:** `server.js` only starts the server. The Express app is built in `src/app.js` with helmet security headers, CORS limited to `CORS_ORIGINS`, JSON body size limits, a JSON 404, and one final error handler that never leaks database details.
- **Request limits and checks:**
  - **Rate limiting** on the whole API, with stricter limits on login, registration, password reset and email/password changes.
  - **Input validation** with zod schemas for login, bookings, services, reviews, payments and categories.
  - **Upload checks** read each file's actual contents (its magic bytes), not just its extension. Images must be JPEG/PNG/WEBP; documents JPEG/PNG/PDF up to 5 MB.
- **Login security:**
  - **Account lockout:** 5 wrong passwords lock sign-in for 15 minutes (SDD §9.2).
  - **Suspended accounts** are refused at login and on every request.
  - **Logout revokes the session** on the server. The browser also signs out after 30 minutes of inactivity.
- **Security audit log** of logins, lockouts, suspensions, role changes and admin actions.
- **Fixed vulnerabilities from upstream:**
  - Providers could mark their own KYC as verified through the mock endpoint (now admin-only).
  - Payments trusted the amount and status sent by the browser (now server-side).
  - Any user could create categories (now admin-only).
  - Profile updates accepted another user's id in the body (an IDOR).
  - Customers who added provider access inherited "verified".
  - Public service listings exposed providers' email and phone.
  - Bookings were hard-deleted (now cancelled with history).
  - Any provider could read competitors' quotes.
  - Customers could list other customers' requests.
- Personal data files (`backend/data/*.json`) removed from the repository and ignored.

### 2. Booking lifecycle (SDD §6.4–6.5, §7.6)

- **State machine:** `pending → accepted / rejected / cancelled`, then `accepted → confirmed` (only when payment succeeds) `→ completed`. Invalid transitions are refused, and every change is recorded in `booking_status_history`.
- **Double-booking prevention:** a database unique index, plus slot checks against the provider's working hours and existing bookings. If a slot is taken, the API returns the free slots.
- **Cancellation:** records who cancelled and why. Cancelling a paid booking triggers a refund, and customers are notified of rejections and cancellations.
- Only identity-verified providers can receive bookings and list services.

### 3. Payments (SDD §4.4, FR-10/11)

- **Razorpay sandbox** integration, with a mock gateway as fallback:
  - orders are created on the server
  - the payment signature is verified (HMAC)
  - the webhook is idempotent
  - payments are reconciled
  - refunds are supported
- The checkout never sends or trusts an amount from the browser. The old card-number form was removed.

### 4. Administration (FR-14/15)

- Admin console sections:
  - Overview stats
  - Platform users: **suspend and reactivate** instead of delete; admins can't delete themselves or other admins
  - Provider KYC review
  - Custom requests
  - Bookings monitor
  - Service categories: create, edit, and delete only while unused
  - **Review moderation**: hide, restore or delete, plus user reports

### 5. Accounts & profiles

- **Settings page** (GitHub-style) instead of a profile pop-up:
  - public profile (name, phone)
  - change email and password, with your current password required
  - address and location
  - security and sessions
  - "Offer your services"
- **Customer → provider with the same email:** a customer can add provider access from Settings. Provider access stays unverified until KYC is approved.
- Public **Service details** page (`/services/:id`) with reviews, a Report button on each review, and **Help / Terms / Privacy** pages.

### 6. User interface

- **Landing page** with an animated SkillNest intro, followed by the website sections.
- **Redesigned app:** colourful theme with light and dark modes, a left sidebar, stat cards, service photos, and a working, debounced search.
- **One consistent menu per role** on every page. Each section has its own URL (for example `/provider-dashboard/earnings`). Unknown URLs redirect, and signed-in users are sent away from the login pages. Stats live only on each **Overview** page.

### 7. Workspace features

- **Booking chat panel:** conversations open beside the page instead of in a pop-up.
  - Docked right, docked left, or as a floating window, chosen from the chat header.
  - Resizable by dragging its edge, and stays open while you move between pages.
  - Full screen on phones.
- **Customisable menu:**
  - Reorder, remove or add sidebar items and shortcuts (Post a request, Add a service, Password & security…).
  - Available from **Customise menu** in the sidebar or from **Settings → Layout & tour**.
  - Settings stays in the menu.
- **Guided tour** for new customers and providers: a step-by-step walkthrough with productivity and revenue tips. It can be replayed from Settings.
- **Insights** on the Overview pages, calculated from the user's own data:
  - **Providers:** unanswered requests, listings without photos, unpaid bookings, most-booked service, busiest weekday, and what their rating suggests about pricing.
  - **Customers:** payments due, quotes to compare, upcoming visits, reviews to write.
- **Availability calendar** for providers:
  - A month view of bookings, colour-coded by status.
  - Click a booking to see its time, duration, customer, address and location, billed amount and payment status.
  - Block or reopen a day from the calendar. Days that already have active bookings can't be blocked, and the API enforces this too.

> Layout choices (menu order, chat position, tour completed) are saved **per account in the browser**, not in the database. They don't follow a user to another device.

---

## Architecture

```
backend/
  server.js                 starts the server
  src/app.js                builds the Express app: middleware, routes, error handling
  src/config/               env (required secrets), Supabase client
  src/middleware/           auth, rate limits, zod validation, upload checks
  src/controllers/          auth, bookings, services, users, categories
  src/modules/              feature modules (routes + service layer)
    account/  admin/  ai/  auth/  availability/  bookings/ (lifecycle)
    location/  messages/  payments-notifications/  portfolio/
    reviews/  security/  service-requests/  verification/
  scripts/                  createTestAdmin.js, importJsonData.js
frontend/src/
  pages/                    Landing, dashboards, Settings, ServiceDetails, payments…
  components/layout/        AppShell sidebar + header, navConfig (menus per role), NavEditor
  components/chat/          docked booking chat
  components/availability/  booking calendar + booking details pop-up
  components/onboarding/    guided tour, insights panel
  context/                  Auth, Theme, Workspace (layout preferences, open chat, tour)
  styles/                   ui.css (design system), workspace.css, calendar.css, landing.css
database/
  schema.sql, migrations/001–006, migrations/verify.sql
```

---

## Known limitations

- On Vercel, rate limits and the Nominatim 1-request-per-second throttle are per serverless instance, not global. Fine for a demo-sized deployment; use a shared store (e.g. Upstash Redis) at scale.
- Map positions come from the address a provider saved (approximate). Providers who never saved a location only appear in the list view.
- Resend only delivers to your own address until you verify a sending domain, and Twilio trial accounts only reach verified numbers.
- Providers who switched from customer **before** the "inherited verified" fix may still be marked verified. An admin should review them under Provider KYC.
