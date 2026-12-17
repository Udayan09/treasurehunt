# Netlify + Supabase Backend

## 1. Create Supabase project

Run the latest `supabase/schema.sql` in the Supabase SQL editor. It migrates clue metadata from Easy/Hard categories to floor numbers.

Create these Netlify environment variables:

- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`
- `ADMIN_PIN`

Never expose `SUPABASE_SERVICE_ROLE_KEY` in browser code.

## 2. Deploy to Netlify

This repository is a static publish with Netlify Functions:

- Static files publish from the repository root
- Functions live in `netlify/functions`
- API URL: `/.netlify/functions/api`

Run locally with:

```bash
npm install
npx netlify dev
```

## 3. API routes

- `POST /.netlify/functions/api/login`
- `GET /.netlify/functions/api/status/:teamId`
- `POST /.netlify/functions/api/submit`
- `GET /.netlify/functions/api/leaderboard`
- `GET /.netlify/functions/api/admin/status` with `x-admin-pin`
- `POST /.netlify/functions/api/admin/reset` with `x-admin-pin`
- `POST /.netlify/functions/api/admin/bootstrap` with `x-admin-pin`

After deployment, open `admin.html`, enter `ADMIN_PIN`, and click **Sync Hunt Data**. This creates the clue rows and unique team routes in Supabase.

Syncing replaces the routes, resets every team's progress, and clears the leaderboard. Do this before the hunt starts or after intentionally resetting the game.

Each team receives six non-final clues plus the shared final clue. The second-last clue is always from floor 6; the first five include at least one floor-7 clue and exactly one of B1 or the vehicle entrance. The six non-final clue sets are unique across teams regardless of order.

The frontend loads team progress and submits codes through the API. Local storage remains available as a development fallback.

## 404 troubleshooting

If `/.netlify/functions/bootstrap` or `/api/admin/status` returns HTML:

1. Open the Netlify deploy log for the latest commit.
2. Confirm the deploy summary lists `netlify/functions/api.js` and `netlify/functions/bootstrap.js` under Functions.
3. Confirm the Netlify build base directory is the repository root.
4. Confirm `netlify.toml` is included in the committed repository.
5. Trigger a new deploy after pushing all backend files.
6. Test `/.netlify/functions/bootstrap` directly. HTML means Functions were not deployed; JSON unauthorized means Functions are working.
