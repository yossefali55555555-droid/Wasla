# وصلة | Wasla

A B2B marketplace for Egypt that connects **construction contractors** with **material suppliers**.

- **Frontend:** React 18 + Vite, JavaScript, plain CSS (variables, RTL, dark mode)
- **Backend:** Node.js 22 + Express 4 (the exported app runs as the Vercel `backend` service)
- **Database:** MongoDB Atlas via Mongoose (2dsphere indexes, images stored in MongoDB)
- **Sessions:** express-session + connect-mongo (stored in MongoDB)
- **Maps:** Leaflet + OpenStreetMap tiles + Nominatim (no API keys)
- **Deployment:** **one** GitHub repo → **one** Vercel project (Vercel *Services*: `frontend` + `backend`) → **one** domain

```
https://<your-app>.vercel.app/        → React app
https://<your-app>.vercel.app/api/... → Express API
```

---

## 1. Project structure

```
wasla/
├── backend/
│   ├── src/
│   │   ├── app.js            ← Express app (Vercel entrypoint): helmet, CORS, sessions, CSRF, routes
│   │   ├── server.js         ← local dev server (app.listen)
│   │   ├── config/           ← env.js, db.js (cached connection), session.js
│   │   ├── models/           ← User, Category, MasterItem, Offer, Order, Notification, Upload, RateLimit
│   │   ├── middleware/       ← auth, csrf, rateLimit (Mongo store), upload (multer memory), validate (Zod), errors
│   │   ├── controllers/      ← auth, catalog, offers, orders, notifications, uploads, admin
│   │   ├── services/         ← priceAnalysis, imageService (sharp), notifications, bootstrap/seed
│   │   ├── validators/       ← Zod schemas
│   │   └── routes/index.js   ← every route under /api
│   ├── scripts/seed.js
│   └── tests/                ← Supertest + node:test, plus e2e-server.js for Playwright
├── frontend/
│   ├── index.html            ← RTL, Arabic, fonts, theme applied before first paint
│   ├── public/               ← logos, favicons, manifest
│   └── src/                  ← components, pages, context, services, styles
├── e2e/                      ← Playwright specs
├── playwright.config.js
├── vercel.json
└── package.json              ← dev/test scripts; installs backend + frontend via postinstall
```

---

## 2. Business rules implemented

| Rule | Where |
|---|---|
| Self-registration as contractor or supplier. Every new account starts as `pending` and can't use the app until an admin approves it. | `authController.register`, `requireApproved` |
| A supplier must give a map location and a payment number. The bank account is optional. | `registerSchema` |
| Suppliers can only pick products from the master catalog: category → dependent item → the unit fills in automatically and the supplier confirms it. | `offerController.createOffer`, `SupplierOffers.jsx` |
| Offers start as `pending` and stay hidden from contractors until approved. Admins are notified, and the supplier is notified of the decision. | `browseOffers`, `adminController.setOfferStatus` |
| Sort by nearest uses MongoDB `$geoNear` on the 2dsphere index, and each offer shows "X كم من موقعك". | `browseOffers`, `NearestLocationModal` |
| Price comparison (cheapest, most expensive, average, CSS bar charts, and badges) is always shown. When nothing can be compared, it explains why. | `services/priceAnalysis.js`, `PriceAnalysis.jsx` |
| Each order snapshots `itemName`, `unit`, `unitPrice`, `classType`, `material` and `originalTotal`. | `orderController.createOrder` |
| Only four order statuses exist: `pending → confirmed → completed`, plus `pending → rejected`. | `models/Order.js` |
| After the supplier confirms, the contractor sees the payment number, bank account, phone and expected delivery. | `serializeOrder` |
| Delivery is confirmed in one step: driver name, delivered quantity (stepper), signature canvas and an optional photo, sent as multipart. | `DeliveryConfirmModal.jsx`, `confirmDelivery` |
| `finalInvoice = unitPrice × deliveredQuantity` is computed **on the server**. | `utils/money.lineTotal` |
| When there's a shortage, the supplier gets the final invoice amount with the shortage spelled out, and every admin is notified. | `confirmDelivery` |
| Admin dashboard: stats, pending accounts and offers, all tables, a shortage section (information only, no dispute flow), category and catalog management, and a cascade delete with a warning first. | `pages/admin/*`, `adminController` |

**"Best value" badge (interpretation):** within one product, this goes to the nearest supplier among the offers that are *not* the cheapest. It only appears when distance sorting is on.

---

## 3. Local development

### Requirements
- **Node.js 22.x** (LTS) and npm 10+
- A MongoDB Atlas cluster (see §4), or a local MongoDB for development

### Install
```bash
git clone <your-repo-url> wasla
cd wasla
npm install            # root tools, then backend/ and frontend/ via postinstall
```

### Configure `.env`
```bash
cp .env.example .env
```
Fill in:
```env
MONGODB_URI=mongodb+srv://USER:PASSWORD@cluster0.xxxxx.mongodb.net/wasla?retryWrites=true&w=majority
SESSION_SECRET=<at least 32 random characters>
PORT=3000
NODE_ENV=development
ADMIN_EMAIL=admin@example.com
ADMIN_PASSWORD=<strong password, 8+ chars>
VITE_API_URL=/api
```
To generate a secret: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`

### Seed the database
```bash
npm run seed
```
This creates the indexes (including 2dsphere), the 6 categories, the 22 master items and the admin. You can run it again safely; it never creates duplicates.
To reset the admin password from `.env`, run: `npm run seed:reset-admin --prefix backend`.

> If you skip seeding, the API also creates the admin and the catalog automatically on its first request against an empty database.

### Run
```bash
npm run dev                # backend on :3000 + Vite on :5173 together
# or separately:
npm run dev:backend        # http://localhost:3000/api
npm run dev:frontend       # http://localhost:5173 (proxies /api → :3000)
```
Open http://localhost:5173.

### Production build locally (single origin, like Vercel)
```bash
npm run build
SERVE_FRONTEND=1 npm start  # http://localhost:3000 serves the SPA + /api
```

---

## 4. MongoDB Atlas setup

1. **Create an account** at https://www.mongodb.com/cloud/atlas/register.
2. **Create a cluster.** The free M0 tier works. Pick a region close to your Vercel region (for example Frankfurt `eu-central-1`).
3. **Create a database user:** *Database Access → Add New Database User*, password authentication, role *Read and write to any database*. Save the password.
4. **Configure network access:** *Network Access → Add IP Address*. Vercel functions use dynamic IPs, so add `0.0.0.0/0` (allow from anywhere). Access is still protected by the user and password.
5. **Get the connection string:** *Database → Connect → Drivers*. Copy the `mongodb+srv://…` URI, put your password in it, and **add the database name** before the `?`:
   `mongodb+srv://wasla:<password>@cluster0.xxxxx.mongodb.net/wasla?retryWrites=true&w=majority`
6. **Set `MONGODB_URI`** in your local `.env` and, later, in Vercel.
7. **Seed:** run `npm run seed` locally with that URI.

Atlas clusters are replica sets, so the master-item cascade delete runs inside a transaction.

---

## 5. Deploy to Vercel (ONE project, two services)

The app deploys as **one Vercel project** using [Vercel Services](https://vercel.com/docs/services). `vercel.json` defines two services that share one domain:

| Service | Folder | Framework | Public path |
|---|---|---|---|
| `backend` | `backend/` | Express, entrypoint `src/app.js` | `/api/*` |
| `frontend` | `frontend/` | Vite, output `dist/` | everything else (`/*`) |

Vercel passes the original path to the service, so `/api/orders` reaches Express as `/api/orders`, which is where the routes are mounted. The frontend service rewrites unknown paths to `index.html`, so refreshing nested React routes works. The browser calls the API with relative `/api` URLs, so the services never call each other server-side, and there are **no bindings**.

1. **Push to GitHub.**
   ```bash
   git init && git add . && git commit -m "Wasla"
   git remote add origin https://github.com/<you>/wasla.git
   git push -u origin main
   ```
   `.env` is git-ignored. Never commit it. Commit `backend/package-lock.json` and `frontend/package-lock.json`, which are created by `npm install`.
2. **Import the repository into Vercel:** https://vercel.com/new → pick the repo. Vercel detects it as a multi-service project and reads `vercel.json`.
3. **Root directory:** keep the **repository root** (`./`), where `vercel.json` lives. Each service's folder is set in `vercel.json` (`root`).
4. **Build settings:** set per service in `vercel.json`. Leave the project-level build/output fields empty; in services mode they aren't allowed at the top level.
5. **`vercel.json`** sets up:
   - the `backend` service (Express → one Vercel Function on Fluid compute);
   - the `frontend` service (`npm run build` → `dist/`), with its SPA fallback, long-lived caching for `/assets/*`, and security headers plus the CSP (Leaflet/unpkg, OSM tiles, Nominatim, Google Fonts);
   - top-level public rewrites: `/api/(.*)` → `backend` first, then `/(.*)` → `frontend`.
6. **Environment variables:** in *Project → Settings → Environment Variables* (Production, and Preview if you use it), add the following. They're shared by both services.
   ```
   MONGODB_URI=<Atlas URI>
   SESSION_SECRET=<32+ random chars>
   NODE_ENV=production
   ADMIN_EMAIL=<admin email>
   ADMIN_PASSWORD=<admin password>
   VITE_API_URL=/api
   DELIVERY_SEAL_SECRET=<40+ random chars, never change it once deliveries exist>
   ```
   Optional:
   ```
   GMAIL_USER=<gmail address>         # email via Gmail SMTP ("forgot password" + notifications, ~500/day)
   GMAIL_APP_PASSWORD=<16-char Google App Password, never the real password>
   BREVO_API_KEY=<Brevo API key>     # alternative to Gmail (free: 300/day)
   MAIL_FROM=<sender verified in Brevo>
   MAIL_FROM_NAME=وصلة
   APP_URL=https://<your domain>      # links in emails/push; defaults to the Vercel production URL
   ```
   Push notifications need no setup: the VAPID key pair is generated once and stored in MongoDB.
7. **Connect MongoDB Atlas:** make sure Atlas *Network Access* allows `0.0.0.0/0` (step 4.4). You can also use the *MongoDB Atlas* integration in the Vercel Marketplace, which sets `MONGODB_URI` for you.
8. **Deploy:** click *Deploy*. After that, every push to `main` redeploys automatically.
9. **Test the deployed app** at `https://<project>.vercel.app`:
   1. `/api/health` returns `{ "ok": true }` (this confirms the backend service and MongoDB).
   2. The home page loads, and refreshing `/contractor/browse` still works (SPA fallback).
   3. Register a contractor and a supplier. You should see the pending page.
   4. Log in as `ADMIN_EMAIL` and approve both. Log out and back in to check the session persists.
   5. As the supplier, add an offer. As the admin, approve it. As the contractor, browse, sort by nearest, and order.
   6. As the supplier, confirm the order. As the contractor, confirm delivery with a signature and photo, using a smaller quantity.
   7. Check the notifications, the admin shortage section, and that `/api/uploads/<id>` returns 401 when logged out.
   8. Run Playwright against the deployment: `E2E_BASE_URL=https://<project>.vercel.app npx playwright test` (only against a test deployment that uses the admin credentials in `e2e/constants.js`).

   To run both services locally the way Vercel does: `npm i -g vercel` and then `vercel dev` (or `npm run dev:vercel`).
10. **Troubleshooting**

| Symptom | Fix |
|---|---|
| `/api/health` → 503 `DB_UNAVAILABLE` | `MONGODB_URI` is wrong or missing the DB name, or the Atlas IP allow list doesn't include `0.0.0.0/0`. |
| Login works, but the next request is logged out | Use the `https://` URL (cookies are `Secure` in production). Make sure `NODE_ENV=production` and you aren't mixing `www`/non-`www` domains. |
| `403 CSRF_INVALID` | The session expired. The app refreshes the token and retries once. Hard-refresh the page if it keeps happening. |
| `403 CSRF_ORIGIN` | You're calling the API from another domain. Add it to `CORS_ORIGINS` (normally not needed). |
| 404 when refreshing a nested page | `vercel.json` is missing, or the root directory isn't the repo root (the `frontend` service's `index.html` rewrite isn't being applied). |
| `/api/...` returns the React page | The top-level `/api/(.*)` rewrite must come **before** the `/(.*)` catch-all. |
| Backend build error: `Cannot find module` | Each service installs from its own folder. Make sure the dependency is in `backend/package.json` and that `backend/package-lock.json` is committed. |
| Map shows "الخريطة مش قادرة تتحمّل" | unpkg.com is blocked on that network. GPS coordinates still work. |
| `413` on delivery upload | Vercel's body limit is 4.5 MB. The app compresses photos to about 1.5 MB in the browser first. |
| Build error about `sharp` | Keep Node 22.x (`engines` in `backend/package.json`). Vercel installs the Linux binary itself. |
| `SESSION_SECRET … required` in logs | Add `SESSION_SECRET` (32+ chars) to the Vercel env vars and redeploy. |

---

## 6. Admin login

The single admin is created from **`ADMIN_EMAIL`** and **`ADMIN_PASSWORD`**, either by `npm run seed` or automatically on the first API request against an empty database. Log in at `/login` with those values.

Real credentials never belong in this README or in Git. Set them only in `.env` (local) and in the Vercel environment variables.

---

## 7. Tests

```bash
npm test                    # backend: unit + full API workflow (Supertest, in-memory MongoDB)
npx playwright install chromium   # once
npm run test:e2e            # builds the frontend, then runs Playwright
```

- **API tests** (`backend/tests/api.test.js`) cover CSRF, origin checks, registration rules, pending blocking, admin approval, catalog-only offers, hidden pending offers, `$geoNear` distance and badges, order snapshots, ownership checks, the confirm/reject transitions, signature/photo validation (magic bytes, blank signatures), the server-side shortage invoice, notifications to the supplier and **all** admins, private uploads, admin stats, cascade delete and logout.
  They use `mongodb-memory-server`, which downloads a MongoDB binary the first time. To use a real database instead, set `MONGODB_URI_TEST`.
- **E2E** (`e2e/workflow.spec.js`) runs all 19 steps of the business scenario on desktop (1440px) and on mobile (390px, where the signature is drawn with touch pointer events).
- **Responsive** (`e2e/responsive.spec.js`) checks 375, 390, 768 and 1440px for page overflow, the sticky header, map size, 40px+ touch targets, scrolling table wrappers, near-full-screen modals on phones, the mobile menu, and that dark mode persists.

---

## 8. Security summary

- bcrypt (12 rounds); login timing is equalised so attackers can't probe for emails.
- Sessions live in MongoDB with `httpOnly`, `secure` (in production) and `sameSite=lax` cookies; the session ID is regenerated on login; `trust proxy` is set.
- CSRF uses a synchronizer token stored in the session and sent in the `X-CSRF-Token` header on every POST/PUT/PATCH/DELETE, plus an Origin/Referer check.
- Helmet with a CSP; strict CORS (same origin, plus an optional `CORS_ORIGINS` list).
- Rate limits on login, registration, sensitive actions and uploads. The counters are stored in MongoDB so they work across serverless instances.
- Every input is validated with Zod on the server; every order and offer action checks role and ownership.
- Uploads are handled in memory only (never written to disk). The server checks the MIME type and magic bytes, re-encodes with sharp (≤ 2 MB), checks that a signature isn't blank, and serves files only to the order's parties and admins.
- Production errors are generic (with a request ID) and never include stack traces; full details go to the server logs.
