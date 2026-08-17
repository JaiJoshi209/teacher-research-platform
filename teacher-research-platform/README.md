# Meridian Research Console

Teacher Assessment & Learning Data Platform — a static front-end
(plain HTML/CSS/JS, no build step) that can run with either local-only
storage or a shared cloud database.

## Storage: local vs cloud

By default the app runs in **local mode** — data saves to the browser's
`localStorage` and stays on that one device only. Fine for solo testing,
not enough for a real study where teachers use their own phones/laptops.

**To make data shared across every device (recommended for a real study):**

1. Create a free project at [supabase.com](https://supabase.com).
2. In your Supabase project, open **SQL Editor** → paste the contents of
   `supabase/schema.sql` (included in this project) → **Run**. This creates
   the tables the app needs.
3. Go to **Project Settings → API** in Supabase. Copy the **Project URL**
   and the **anon public** key.
4. Open `js/supabase-config.js` in this project and paste them in:
   ```js
   window.SUPABASE_URL = 'https://xxxxx.supabase.co';
   window.SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...';
   ```
5. Save, then reload the app (or redeploy if hosted). The Settings screen
   in the admin console will confirm **"Storage: Cloud (Supabase)"**.

Once configured, every device that runs this same app pointed at the same
Supabase project — your laptop, a teacher's phone, another admin's browser
— reads and writes the same shared data. Hosting the app itself (e.g. on
Netlify) only makes the *app* reachable by URL; it's this Supabase step
that makes the *data* shared. Both together give you: one link, one shared
dataset, viewable by you from anywhere.

> Security note: this setup uses Supabase's public "anon" key with open
> read/write access — appropriate for a small internal research tool used
> by a known group, not for handling sensitive data at scale. Don't share
> the Supabase URL/key outside your team.

## Run it in VS Code

Pick either option — both serve the app at `http://localhost:5500`.

**Option A — Live Server extension (fastest)**
1. Open this folder in VS Code.
2. Install the recommended extension when prompted (or search "Live Server"
   by ritwickdey in the Extensions panel).
3. Right-click `index.html` → **Open with Live Server**.

**Option B — npm**
```bash
npm install
npm start
```
This opens `http://localhost:5500` automatically.

> Opening `index.html` directly by double-clicking it (`file://...`) also
> works for this app, but a local server is recommended so relative paths
> and future changes behave the same as in production.

## Logging in

- **Admin / Researcher** — `admin` / `research2026`
- **Super admin** — `superadmin` / `super2026`
- **Teacher** — use a Research ID from the admin's Teachers list, or click
  "I'm a new participant" on the teacher login screen (only available once
  an admin has created a project and at least one school).

These are prototype-only credentials defined in `js/auth.js`; nothing is
sent anywhere. Do not reuse this auth approach in production — see the
comment at the top of that file.

## Starting fresh

The app starts completely empty — no demo schools, teachers, questions,
or responses are pre-loaded. The first time an admin signs in, a "Research
projects" prompt appears asking them to create their first study; from
there, build it out by adding schools, teachers, questions, and tests
through the admin console.

If you ever want to wipe everything and start over, go to
**Settings → Danger zone → Reset everything** in the admin console. This
clears all data (local or cloud, whichever mode is active).

## Project structure

```
index.html
supabase/
  schema.sql          # run once in Supabase's SQL Editor to enable cloud mode
css/
  style.css          # core styles
  responsive.css      # breakpoints
js/
  supabase-config.js  # your Supabase URL/key (leave blank for local-only mode)
  storage.js          # data-access layer — local or cloud, auto-detected
  auth.js              # prototype login/session handling
  ui.js                # shared UI helpers (toasts, modals)
  schools.js           # school CRUD
  teachers.js          # teacher CRUD + Research ID handling
  questions.js         # question bank
  tests.js              # test/assessment builder
  learning.js           # learning module content
  assessment.js         # teacher-facing pre-test → learning → post-test flow
  analytics.js           # charts (Chart.js)
  integrity.js            # response integrity flags
  dashboard.js             # admin dashboard widgets
  export.js                # dataset export (SheetJS/xlsx)
  app.js                     # app shell, routing, boot sequence
```

External dependencies are loaded from CDN in `index.html` (Chart.js,
SheetJS/xlsx, and the Supabase client library) — an internet connection is
needed the first time each is fetched by the browser.
