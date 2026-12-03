# AgizaFlow Botanicals

Full-stack e-commerce storefront, order management, payment verification, and admin dashboard for **Kisukari** & **Pressure** wellness packages.

## Running From GitHub

1. **Install dependencies** (requires Node.js `>= 22.18.0` for `npm start`, or Node.js `>= 20` for `npm run dev`):
   ```bash
   npm install
   ```

2. **Start in development mode** (runs Express + Vite + SQLite on port `3000`):
   ```bash
   npm run dev
   ```

3. **Build & run in production mode**:
   ```bash
   npm run build
   NODE_ENV=production npm start
   ```
   > Even if `npm start` is run right after cloning without running `npm run build` first, the server automatically builds `dist/` on startup.

## Publishing / Hosting Notes

- **Recommended Full-Stack Hosting** (Render, Railway, Cloud Run, Fly.io, VPS):
  This app uses Express (`server.ts`) and SQLite (`better-sqlite3`) for registration, login, order checkout, and image uploads. Deploy as a Node web service running `npm install && npm run build` and `npm start` with Node `>= 22.18.0` (a `render.yaml` blueprint is included).
- **GitHub Pages / Vercel / Netlify (Static Frontend)**:
  - A GitHub Actions workflow (`.github/workflows/deploy-pages.yml`) is included: enable **Settings → Pages → Source: GitHub Actions** and push to `main` (or run the workflow manually) so Vite builds `dist/` with the repository's `VITE_BASE_PATH` and `404.html` SPA fallback.
  - `vercel.json` and `public/_redirects` are included for SPA routing on Vercel, Netlify, and Cloudflare Pages.
  - Static hosts cannot run `server.ts` or SQLite directly, so `/api/*` auth calls require a running Node backend:
    1. Deploy the backend (`npm start`) on Render, Railway, Cloud Run, or a VPS.
    2. Set `VITE_API_BASE_URL=https://your-backend-domain` when building the static frontend.
    3. Set `ALLOWED_ORIGINS=https://your-frontend-domain` on the backend server.

## Optional Environment Variables

Copy `.env.example` to `.env` and fill in any optional keys (`ADMIN_PASSCODE`, WhatsApp Cloud API, `RESEND_API_KEY` for customer email OTP codes, `APP_URL`). SQLite data is created automatically in `data/agizaflow.db`.
