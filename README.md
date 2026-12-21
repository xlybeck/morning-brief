# Morning Edition — Personal Daily Briefing & Dashboard

A calm, nocturnal, single-page editorial front page and executive personal dashboard built with **Next.js (App Router)**, **TypeScript**, **Tailwind CSS**, **Framer Motion**, and **Supabase (PostgreSQL, Auth, Row Level Security)**, ready to deploy on **Vercel**.

Designed directly from the Google Stitch project **Personal Morning Briefing Dashboard** (`DESIGN.md` committed at the repo root) and enhanced with bespoke **3-plane Nano-Banana parallax** atmospheric silhouettes (`public/images/parallax/*.webp`).

---

## Features & Modules

1. **Today's Weather (`yr.no`)** — MET Norway Locationforecast 2.0 API (`User-Agent` compliant) with custom SVG weather glyph, temperature arc, 4-slot hourly strip, sunrise/sunset geometry, and natural-language daily outlook.
2. **Today's Electricity Prices (15-min Intervals)** — Slices strictly from the **current 15-minute slot at page load** through **23:45 local time (`Europe/Helsinki`)**. Primary source: Pörssisähkö.net API v2 with automatic fallback to Spot-hinta.fi (`priceResolution=15`). Interactive VAT (`VAT+` / `VAT 0%`) and unit (`c/kWh` / `€/kWh`) toggles, plus hover/focus tooltips and peak/low highlighting.
3. **Flap Notes To-Dos** — Modular adapter in `src/lib/integrations/flapNotes.ts` with a built-in Supabase `morning_brief.todos` fallback table, optimistic checkboxes, quick-add inline input, and delete controls.
4. **Today's Training** — Compact module displaying today's session, readiness, metrics, and a prominent `Training Dashboard ↗` button opening `NEXT_PUBLIC_TRAINING_DASHBOARD_URL`.
5. **Morning Dispatches (4-Region Broadsheet)** — Parallel server-side aggregation with deduplication across **Finland** (Yle News, Helsingin Sanomat), **Europe** (Politico Europe, Euronews, BBC Europe), **Japan** (NHK World JSON, The Japan Times), and **Worldwide** (Reuters, AP, BBC World).
6. **Google Workspace (Calendar & Priority Gmail)** — Supabase Auth Google OAuth with `gmail.readonly` and `calendar.readonly` scopes. OAuth tokens are **AES-256-GCM encrypted** and stored in the non-exposed `morning_brief_internal.user_oauth_tokens` schema.
7. **Financial Markets Watchlist + Setup Screen (`/settings`)** — Dedicated configuration screen to define, add, remove, reorder, and toggle custom stock/index tickers, weather location, electricity VAT/unit defaults, and external URLs.

---

## Quick Start (Instant Preview / Mock Mode)

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy the environment template:
   ```bash
   cp .env.example .env.local
   ```
   `.env.local` defaults to `USE_MOCK_DATA=true`, rendering the entire broadsheet immediately with realistic Helsinki-time-anchored sample data.
3. Start the dev server:
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000) for the front page and [http://localhost:3000/settings](http://localhost:3000/settings) to customize tickers and briefing defaults.

---

## Supabase Setup

1. Create a new project at [supabase.com](https://supabase.com).
2. Open **SQL Editor** and run the full contents of [`supabase/schema.sql`](./supabase/schema.sql).
   - Creates isolated schemas under the shared `Budgeting` project: `morning_brief` (`user_settings`, `todos`, `training_sessions`, `electricity_prices_cache`, `news_cache`) and `morning_brief_internal` (`user_oauth_tokens`) with strict Row Level Security (`(select auth.uid()) = user_id`).
   - Add `morning_brief` to **Project Settings → API → Exposed schemas** in the Supabase Dashboard (`https://supabase.com/dashboard/project/wbvfjctrlxodinudjeua/settings/api`).
3. *(Optional)* Create your first user by signing in, copy their UUID from **Authentication -> Users**, replace the placeholder UUID inside [`supabase/seed.sql`](./supabase/seed.sql), uncomment the block, and run it.
4. Copy **Project URL**, **Publishable Key** (or anon key), and **Service Role Key** into `.env.local`:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` *(server-only — never prefix with `NEXT_PUBLIC_`)*

---

## Google Cloud Console OAuth Setup (Calendar + Gmail)

1. Go to [console.cloud.google.com](https://console.cloud.google.com) and create or select a project.
2. Enable **Gmail API** and **Google Calendar API** under **APIs & Services -> Library**.
3. Configure the **OAuth consent screen** and add these scopes:
   - `https://www.googleapis.com/auth/gmail.readonly`
   - `https://www.googleapis.com/auth/calendar.readonly`
4. Under **APIs & Services -> Credentials**, create an **OAuth 2.0 Client ID** (Web application):
   - **Authorized redirect URI:** `https://<YOUR-SUPABASE-PROJECT-REF>.supabase.co/auth/v1/callback`
5. In **Supabase Dashboard -> Authentication -> Providers -> Google**, enable Google and paste your **Client ID** and **Client Secret**.
6. Generate a 32-byte hex key for server-side AES-256-GCM token encryption:
   ```bash
   openssl rand -hex 32
   ```
   Paste it into `TOKEN_ENCRYPTION_KEY`, `GOOGLE_CLIENT_ID`, and `GOOGLE_CLIENT_SECRET` in `.env.local`.
7. Set `USE_MOCK_DATA=false` to activate live data and Google Workspace syncing.

---

## Deploying to Vercel & GitHub

1. Push this repository to GitHub (`.env.local` is already gitignored).
2. Import the repository in [vercel.com](https://vercel.com).
3. Add all variables from `.env.example` under **Project Settings -> Environment Variables**, setting:
   - `NEXT_PUBLIC_SITE_URL=https://your-deployment.vercel.app`
   - `USE_MOCK_DATA=false` *(once Supabase & Google OAuth are ready)*
4. Add `https://your-deployment.vercel.app/auth/callback` to **Supabase -> Authentication -> URL Configuration -> Redirect URLs**.
5. Deploy!

---

## Verification Commands

```bash
npx tsc --noEmit   # TypeScript type-check
npm run lint       # ESLint check
npm test           # Vitest unit tests (time, electricity, news, crypto)
npm run build      # Production Next.js build
```
