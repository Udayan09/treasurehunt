# Netlify + Supabase Backend

## 1. Create Supabase project

Run `supabase/schema.sql` in the Supabase SQL editor.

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

The frontend loads team progress and submits codes through the API. Local storage remains available as a development fallback.
