# Orbit - trading journal

A personal trading journal. React + TypeScript + Vite, with data in your own Supabase project (free tier works).
Linked challenge phases are grouped, every page is locked to the account you pick, and a small browser extension
(in `extension/`) copies your trade history from your trading platform into your journal.

**Live app:** see the repository's "About" link (GitHub Pages).

## Run it locally
```bash
npm install
npm run dev        # http://127.0.0.1:5173
npm run build      # production build in dist/
```

## Demo mode (default)
With no `.env`, the app shows invented sample data. Edits (notes, tags, journal) are saved in this browser only.

## Connect your own Supabase project
1. Create a free project at supabase.com.
2. SQL Editor -> paste `supabase/schema.sql` -> Run.
3. Copy `.env.example` to `.env` and fill `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`
   (Project Settings -> API). Use the **anon / publishable** key only, never the service_role key.
4. `npm run dev`, then create your journal account on the sign-in screen.

## The published page (GitHub Pages)
The workflow in `.github/workflows/deploy.yml` builds the app and publishes it. It reads the two public values from the
repository **variables** `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (Settings -> Secrets and variables -> Actions ->
Variables). Without them the published page runs in demo mode.
In Supabase, set Authentication -> URL Configuration -> Site URL to the published address so confirmation emails link back.
Consider turning off "Allow new users to sign up" once you have created your own account.

## Extension
`extension/` is a Chrome / Brave extension (Manifest V3). Load it unpacked from `brave://extensions`. See `extension/README.md`.
