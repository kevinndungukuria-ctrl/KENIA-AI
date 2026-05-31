# KENIA AI — Cloudflare Deployment

Full-stack deployment on **Cloudflare Pages + Pages Functions + D1**.  
No separate server required.

---

## Architecture

```
Browser
  └── Cloudflare Pages (static frontend — React/Vite)
        └── /api/* → Pages Function (Worker runtime)
                        ├── D1 (SQLite — conversations & messages)
                        └── Gemini REST API (AI responses, SSE streaming)
```

---

## One-time Setup

### 1. Install Wrangler
```bash
npm install -g wrangler
wrangler login
```

### 2. Create your D1 database
```bash
wrangler d1 create kenia-db
```
Copy the `database_id` from the output and paste it into `wrangler.toml`:
```toml
database_id = "PASTE_YOUR_ID_HERE"
```

### 3. Run the DB migration
```bash
npm run db:init
```

### 4. Set your Gemini API key as a secret
```bash
wrangler pages secret put GEMINI_API_KEY
# paste your key when prompted
```

---

## Build & Deploy

From inside the `cloudflare/` directory:

```bash
# 1. Build the Vite frontend (run from monorepo root)
cd ..
BASE_PATH=/ PORT=3000 NODE_ENV=production pnpm --filter @workspace/kenia run build
cd cloudflare

# 2. Install cloudflare deps
npm install

# 3. Assemble dist/ and deploy
npm run deploy
```

That's it — Wrangler will print your live `.pages.dev` URL.

---

## Environment Variables / Secrets

| Name | Where to set | Description |
|------|-------------|-------------|
| `GEMINI_API_KEY` | `wrangler pages secret put GEMINI_API_KEY` | Your Google Gemini API key |
| `DB` | Bound automatically via `wrangler.toml` | D1 database binding |

---

## Local Development

```bash
# Apply schema to local D1
npm run db:init:local

# Start local dev server (serves static + functions)
npx wrangler pages dev dist --d1=DB=kenia-db
```

---

## Custom Domain

In the Cloudflare Dashboard → Pages → your project → Custom domains → add your domain.
DNS is configured automatically if your domain is on Cloudflare.
