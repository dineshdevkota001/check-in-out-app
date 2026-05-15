# Home Check-In / Check-Out

A tiny realtime app for households (or any small group) to see at a glance
who's home, who's out, and who isn't coming back tonight — so the last
person home knows whether to lock up.

Built as a static site with **Vite + React + TypeScript + Tailwind**, with
**Supabase** as the realtime backend.

---

## Features

- **Rooms** — create a room and share its 6-character code, or join an
  existing one.
- **Identity per device** — each member picks a *display name* (what
  others see) and a *username* (a per-room handle that distinguishes
  multiple people sharing a name, or one person on multiple devices).
  Identity is remembered in `localStorage`.
- **Three statuses**:
  - 🏠 **In home**
  - 🚶 **Out of home**
  - 🌙 **Not coming today** (with optional description, e.g.
    "staying at a friend's place")
- **One-tap toggling** between in / out / away.
- **Plan ahead** — pick a date range and pre-mark yourself as out or away
  for any number of upcoming days. Each day can carry its own note.
- **Realtime** — Supabase Realtime pushes status changes to every
  connected device instantly.
- **Door banner** — a top-of-screen summary that tells the last
  person home whether it's safe to lock up.

---

## 1. Set up Supabase

1. Create a free project at [supabase.com](https://supabase.com).
2. In the SQL editor, paste and run [`supabase/schema.sql`](./supabase/schema.sql).
   It creates three tables (`rooms`, `members`, `planned_statuses`),
   enables Realtime on them, and adds permissive RLS policies suitable
   for an unauthenticated app.
3. From **Project Settings → API**, copy:
   - **Project URL** → `VITE_SUPABASE_URL`
   - **anon public key** → `VITE_SUPABASE_ANON_KEY`

> The app uses the `anon` key only and runs entirely in the browser —
> there is no server-side component.

## 2. Configure the frontend

```sh
cp .env.example .env
# then edit .env with the values from step 1
```

## 3. Run locally

```sh
npm install
npm run dev
```

Open the printed URL on multiple devices/tabs to see realtime in action.

## 4. Build & deploy as a static site

```sh
npm run build
# outputs to ./dist
```

Deploy the `dist/` folder to any static host:

- **Vercel / Netlify** — point them at this repo and set the two
  `VITE_SUPABASE_*` environment variables; the default Vite build/output
  settings work out of the box.
- **GitHub Pages / Cloudflare Pages / S3** — upload the contents of
  `dist/` after running `npm run build` locally.

There is no backend to host.

---

## Data model

```
rooms            (id, code, name, created_at)
  └── members             (id, room_id, username, display_name,
                           status, status_description, status_until,
                           created_at, updated_at)
        └── planned_statuses (id, member_id, date, status, description,
                              created_at)
```

- A member is uniquely identified by `(room_id, username)`.
- `status` is one of `in`, `out`, `away`.
- `planned_statuses` holds one row per (member, date) for any future
  day a member has pre-planned, with `status` ∈ `{out, away}`.

## Security note

This app is intentionally low-friction: there is no auth, and any
person with a room's 6-char code can join, see, and modify members in
that room. RLS is enabled but left wide open. If you need tighter
control (e.g. only authenticated users can write) extend the policies
in `supabase/schema.sql`.
