# SupportDesk Lite

A **full-stack** technical support ticket management (*helpdesk*) application built as an **independent portfolio project** to demonstrate React + TypeScript frontend architecture, an Express REST API, Google Sign-In via Firebase Authentication, server-side token verification with the Firebase Admin SDK, relational persistence in PostgreSQL (Neon), role-based access control (RBAC), HTTP security hardening, and deployment preparation for both standalone Node.js and Vercel serverless environments.

> **Scope Notice:** This is an **independent portfolio project** and technical demonstration — it is **not** a commercial product, a paid client deployment, a system serving real customers, or an application certified for sensitive production data.
>
> The application also includes an interactive **Live Demo** (*Explore Live Demo* on the login screen) for evaluation without a Google account; this demo runs **exclusively in browser memory** with fictional data and simulated roles, completely isolated from real authentication, the Express API, and PostgreSQL.

---

## 1. Overview

**SupportDesk Lite** exposes two clearly separated entry modes in `src/main.tsx`:

1. **Authenticated Mode (server-persisted):**
   - Users sign in with Google via Firebase Authentication in the browser (`signInWithPopup`) and send a `Bearer <ID Token>` header on every protected API request.
   - The Express backend cryptographically verifies the Firebase ID Token via the Firebase Admin SDK, synchronizes the user record in the PostgreSQL (Neon) `users` table, and resolves the authoritative role (`admin`, `agent`, or `requester`) exclusively from the database.
   - All permission checks, requester ownership isolation, and protected-field restrictions are enforced on the server and mirrored in the React interface.
2. **Live Demo Mode (frontend-only in-memory sandbox):**
   - Allows exploring simulated roles (`Admin`, `Agent`, and `Requester`) without Google Sign-In, Firebase Authentication, calls to `/api/*`, or any Neon database connection.

---

## 2. Tech Stack

The versions below reflect the dependencies declared in `package.json`:

### Frontend
- **React** (`^19.0.1`) and **React DOM** (`^19.0.1`)
- **TypeScript** (`^7.0.2`)
- **Vite** (`^8.3.0`) and **@vitejs/plugin-react** (`^6.1.1`)
- **Tailwind CSS** (`^4.3.3`) via `@tailwindcss/vite` (`^4.3.3`) and `autoprefixer` (`^10.4.21`)
- **Lucide React** (`^0.546.0`) for icons and **Motion** (`^12.23.24`) for animations

### Backend & Build Tooling
- **Node.js** (`22.x` verified locally on `v22.23.5`) with **Express** (`^4.21.2`)
- **tsx** (`^4.21.0`) for TypeScript execution in development and tests
- **esbuild** (`^0.25.0`) to bundle `server.ts` (`build/server.js`), `server/migrateCli.ts` (`build/migrate.js`), and `server/vercel.ts` (`build/vercel-api.js`)
- **dotenv** (`^17.2.3`) for optional local environment loading via `.env`

### Authentication & Database
- **Firebase Web SDK** (`firebase` `^13.4.0`) — browser Google Sign-In
- **Firebase Admin SDK** (`firebase-admin` `^14.5.1`) — server-side ID Token verification
- **PostgreSQL (Neon)** via **pg** (`^8.23.1`) and `@types/pg` (`^8.23.1`), with versioned SQL migrations in `server/migrations/`

### HTTP Security & Testing
- **Helmet** (`^8.3.0`) — HTTP security headers
- **express-rate-limit** (`^8.7.5`) — per-route-group rate limiting
- **Automated testing:** native Node.js test runner (`node:test` + `node:assert/strict`) executed via `npx tsx --test`, with SSR rendering checks via `react-dom/server`

*(Note: `package.json` still lists `@google/genai` `^2.4.0` as an unused dependency not imported by the application.)*

---

## 3. Architecture

### High-Level Structure (Frontend, Backend, Auth, and Database)

- **Frontend (`src/`):** React 19 + Vite single-page application. `AuthenticatedEntryGate` (`src/main.tsx`) routes between the real authenticated workspace (`App.tsx`), the Live Demo role selector/sandbox (`DemoRoleSelector.tsx` / `DemoWorkspace.tsx`), and the login screen (`LoginScreen.tsx`).
- **Reusable API Factory (`server/app.ts`):** `createApiApp()` configures Express security middleware, JSON parsing (`64kb` limit), `GET /api/health`, rate-limited `/api/auth`, `/api/me`, and `/api/tickets` routers, and JSON `404` handling for unknown `/api/*` paths without coupling to Vite, static file serving, or database migrations.
- **Standalone Node Runtime (`server.ts`):** `createServerApp()` wraps `createApiApp()` with `trust proxy = false`:
  - In development (`npm run dev`), it mounts `vite.middlewares` for HMR (configurable via `DISABLE_HMR`).
  - In standalone production (`npm start`), it does **not** load Vite; it serves static assets from `dist/`, handles SPA fallback routes, and returns JSON `404` for missing `/api/*` and `/assets/*` paths.
- **Vercel Serverless Runtime (`server/vercel.ts`, `api/index.js`, and `vercel.json`):** `server/vercel.ts` wraps `createApiApp()` with environment-aware `trust proxy` resolution (`1` when `VERCEL === '1'`, otherwise `false`) and compiles to `build/vercel-api.js`, which is re-exported by `api/index.js`. Static frontend assets and SPA rewrites are served from `dist/` via `vercel.json`.
- **Identity Provider (Firebase Authentication):** issues and refreshes signed JWT ID Tokens after Google Sign-In in the browser.
- **Database (Neon PostgreSQL):** stores synchronized user profiles (`users`) and support tickets (`tickets`), with migration history tracked in `schema_migrations`. Connection pooling (`server/db.ts`) uses lazy initialization, a `globalThis` singleton, and environment-aware pool sizing (`10` in standalone/development mode, `3` per warm Vercel instance).

### Server-Side Authentication & Authorization Flow

```text
Browser (Firebase Web SDK - Google Sign-In)
   │
   ├─► POST /api/auth/verify (Bearer <ID Token>)
   │      └─ requireAuth -> verifies token signature/validity via Firebase Admin SDK
   │
   ├─► GET /api/me (Bearer <ID Token>)
   │      ├─ requireAuth -> populates req.user
   │      └─ syncAuthenticatedUser -> INSERT/UPDATE in users (new user = 'requester')
   │
   └─► /api/tickets* (authenticatedFetch with Bearer Token + single retry on 401)
          ├─ 1. requireAuth       -> validates Firebase ID Token and populates req.user
          ├─ 2. requireActiveUser -> read-only SELECT on users by firebase_uid;
          │                          requires existing record and is_active = TRUE; populates req.currentUser
          ├─ 3. requireRole(...)  -> validates req.currentUser.role against allowed roles
          └─ 4. SQL Handler       -> input validation, created_by_user_id isolation, and parameterized SQL
```

### Middleware Responsibilities

- **`requireAuth` (`server/middleware/requireAuth.ts`):** extracts the `Authorization: Bearer ...` token (up to `16384` characters), verifies it via `verifyFirebaseIdToken` (Firebase Admin), and attaches `req.user`. Missing, malformed, or invalid tokens return HTTP `401`.
- **`requireActiveUser` (`server/middleware/requireActiveUser.ts`):** performs a read-only `SELECT` on `users` filtered by `firebase_uid`. It never creates or promotes users, rejects unsynchronized (`403 USER_NOT_SYNCED`) or disabled (`403 ACCOUNT_DISABLED`) accounts, and populates `req.currentUser` directly from the database.
- **`requireRole` (`server/middleware/requireRole.ts`):** allows only the specified roles for each endpoint (`403 FORBIDDEN` otherwise).

### Roles, Ownership, and Ticket Isolation

| Operation | Admin | Agent | Requester |
| :--- | :---: | :---: | :---: |
| List tickets (`GET /api/tickets`) | All (including legacy `NULL` owner) | All (including legacy `NULL` owner) | Own tickets only (`created_by_user_id = currentUser.id`) |
| Get ticket by ID (`GET /api/tickets/:id`) | Any ticket | Any ticket | Own tickets only (`404` for others and legacy rows) |
| Create ticket (`POST /api/tickets`) | Yes (`requester` and `status` accepted) | Yes (`requester` and `status` accepted) | Yes (`requester` derived from profile and `status = 'Open'` enforced on server) |
| Edit `title`, `description`, `priority` (`PATCH /api/tickets/:id`) | Any ticket | Any ticket | Own tickets only |
| Edit `status` or `requester` (`PATCH /api/tickets/:id`) | Yes | Yes | No (`403 FORBIDDEN` on backend; read-only in UI) |
| Submit `created_by_user_id`, `role`, or server-managed fields | Rejected (`400`) | Rejected (`400`) | Rejected (`400`) |
| Delete ticket (`DELETE /api/tickets/:id`) | Yes (`requireRole('admin')`) | No (`403 FORBIDDEN`; hidden in UI) | No (`403 FORBIDDEN`; hidden in UI) |

### Client Session Protection (`authenticatedFetch` & `AuthContext`)

- `src/lib/authenticatedFetch.ts` compares the active `uid` before and after each request, forces at most one token refresh via `getIdToken(true)` on HTTP `401`, and discards stale responses if the active account changes mid-flight (`AUTH_IDENTITY_CHANGED`).
- `src/main.tsx` mounts `<App key={user.firebaseUid} />` so previous React state is discarded whenever a user signs out or switches accounts.

---

## 4. Project Structure

```text
.
├── .env.example
├── .gitignore
├── README.md
├── bun.lock
├── index.html
├── metadata.json
├── package.json
├── server.ts
├── tsconfig.json
├── vercel.json
├── vite.config.ts
├── api/
│   └── index.js
├── public/
│   └── favicon.svg
├── server/
│   ├── app.ts
│   ├── db.ts
│   ├── migrate.ts
│   ├── migrateCli.ts
│   ├── vercel.ts
│   ├── __tests__/
│   │   ├── apiApp.test.ts
│   │   ├── productionServer.test.ts
│   │   ├── securityHardening.test.ts
│   │   ├── serverlessHardening.test.ts
│   │   └── vercelDeployment.test.ts
│   ├── lib/
│   │   └── firebaseAdmin.ts
│   ├── middleware/
│   │   ├── requireActiveUser.ts
│   │   ├── requireAuth.ts
│   │   ├── requireRole.ts
│   │   ├── security.ts
│   │   └── __tests__/
│   │       └── rbacMiddleware.test.ts
│   ├── migrations/
│   │   ├── 001_init_tickets.sql
│   │   ├── 002_seed_initial_tickets.sql
│   │   ├── 003_create_users.sql
│   │   └── 004_add_ticket_owner.sql
│   ├── routes/
│   │   ├── auth.ts
│   │   ├── me.ts
│   │   ├── tickets.ts
│   │   └── __tests__/
│   │       └── ticketsRbac.test.ts
│   ├── services/
│   │   └── userSync.ts
│   ├── types/
│   │   └── express.d.ts
│   └── validation/
│       └── ticketValidation.ts
└── src/
    ├── App.tsx
    ├── index.css
    ├── main.tsx
    ├── components/
    │   ├── BrandLogo.tsx
    │   ├── ConfirmDeleteModal.tsx
    │   ├── DemoRoleSelector.tsx
    │   ├── DemoWorkspace.tsx
    │   ├── Header.tsx
    │   ├── LoginScreen.tsx
    │   ├── SettingsPlaceholder.tsx
    │   ├── Sidebar.tsx
    │   ├── SummaryCards.tsx
    │   ├── TicketFilters.tsx
    │   ├── TicketModal.tsx
    │   ├── TicketStatusDisplay.tsx
    │   ├── TicketTable.tsx
    │   └── Toast.tsx
    ├── contexts/
    │   ├── AuthContext.tsx
    │   └── DemoContext.tsx
    ├── data/
    │   └── initialTickets.ts
    ├── demo/
    │   ├── demoTickets.ts
    │   └── __tests__/
    │       └── demoSandbox.test.ts
    ├── lib/
    │   ├── authenticatedFetch.ts
    │   ├── authSync.ts
    │   ├── firebase.ts
    │   ├── permissions.ts
    │   └── __tests__/
    │       ├── authenticatedFetch.test.ts
    │       ├── authSync.test.ts
    │       └── permissions.test.ts
    ├── services/
    │   └── ticketService.ts
    └── types/
        ├── auth.ts
        └── ticket.ts
```

---

## 5. Development, Standalone Production, and Vercel Build

### Declared Scripts in `package.json`

```bash
# Development: Express + Vite middleware on the configured port (default 3000)
npm run dev

# TypeScript type checking (tsc --noEmit)
npm run lint

# Production build: generates dist/, build/server.js, build/migrate.js, and build/vercel-api.js
npm run build

# Standalone production HTTP server (NODE_ENV=production node build/server.js)
npm start

# Standalone migration CLI in development (tsx server/migrateCli.ts)
npm run migrate

# Compiled migration CLI for production (NODE_ENV=production node build/migrate.js)
npm run migrate:prod

# Static preview of the Vite frontend build only (without Express API)
npm run preview

# Remove build artifacts (dist/, build/, server.js)
npm run clean
```

### Separation Between Standalone HTTP Server, Vercel Serverless API, and Migration CLI

- **`build/server.js` (Standalone Node server):** compiled from `server.ts`. In `NODE_ENV=production`, it serves static files from `dist/`, handles SPA fallback routes, returns JSON `404` for unknown `/api/*` and `/assets/*` paths, keeps `trust proxy = false`, and validates `PORT` (`1..65535`, fallback `3000`).
- **`build/vercel-api.js` & `api/index.js` (Vercel serverless API):** `server/vercel.ts` compiles into `build/vercel-api.js` (ESM bundle with external dependencies) and is re-exported by `api/index.js`. `vercel.json` configures `buildCommand: "npm run build"` and `outputDirectory: "dist"`, rewrites `/api/(.*)` to `/api/index.js`, and rewrites non-API / non-asset routes (`/((?!api(?:/|$)|assets/).*)`) to `/index.html`.
- **`build/migrate.js` (Isolated migration CLI):** compiled from `server/migrateCli.ts`, keeping `server/migrate.ts` as a pure library with no import-time side effects. The CLI closes the PostgreSQL pool on both success and failure, exits non-zero on error, and omits credentials from logs.
- **`SKIP_MIGRATIONS=true`:** skips running `runMigrations()` during standalone HTTP server startup (`startServer()`). In production deployments, run `npm run migrate:prod` explicitly before starting the server with `SKIP_MIGRATIONS=true`. (The Vercel serverless API entrypoint never runs migrations on cold start.)

> SQL migrations in `server/migrations/` (`001` through `004`) must only be applied through an intentional, authorized execution against the target database; they are never run automatically as part of builds or static checks.

---

## 6. Environment Configuration (`.env.example`)

Variables in `.env.example` are grouped by exposure scope (never commit real secrets or credentials; `.env*` and service-account/key files are ignored in `.gitignore`, while keeping `!.env.example`):

### Backend (Server-Only — Never Prefix with `VITE_`)
- `DATABASE_URL` *(required for API and migrations)*: PostgreSQL/Neon connection URI with TLS enabled (`sslmode=require`), used in `server/db.ts`. For production or Vercel serverless deployments with Neon, use the pooled connection string (`-pooler` hostname).
- `PG_POOL_MAX` *(optional; integer `1..20`)*: overrides the maximum PostgreSQL pool connections per instance in `server/db.ts`. When omitted or empty, defaults to **`10`** in standalone/development mode and **`3`** per warm instance in Vercel serverless (`VERCEL === '1'`).
- `FIREBASE_PROJECT_ID` *(optional; defaults to `supportdesk-lite-fa2b3`)*: Firebase project ID verified by the Firebase Admin SDK (`server/lib/firebaseAdmin.ts`).
- `PORT` *(optional; defaults to `3000`)*: HTTP port (`1..65535`) for standalone execution (`server.ts`).
- `NODE_ENV` *(optional; `"development"` or `"production"`)*: in `"production"`, standalone `server.ts` serves `dist/`, disables Vite, and enables production security headers.
- `ENABLE_HSTS` *(optional; defaults to `"true"` in production)*: set to `"false"` only for local HTTP-only production tests without TLS (`server/middleware/security.ts`).
- `SKIP_MIGRATIONS` *(optional; defaults to `"false"`)*: set to `"true"` in standalone production after executing `npm run migrate:prod` separately.

### Frontend Public Config (Embedded in `dist/` Browser Bundle via `VITE_*`)
- `VITE_FIREBASE_API_KEY` *(required for real Google Sign-In)*: public Firebase Web API Key (`src/lib/firebase.ts`). Restrict allowed HTTP referrers and APIs in Google Cloud / Firebase Console before public deployment.
- `VITE_FIREBASE_APP_ID` *(optional)*: public Firebase Web App ID (`src/lib/firebase.ts`).

### Development Only
- `DISABLE_HMR` *(optional; defaults to `"false"`)*: when `"true"`, disables Vite HMR and file watching during development (`server.ts` and `vite.config.ts`).

---

## 7. Security

### Implemented Controls
- **Cryptographic identity verification:** Firebase Admin SDK verifies ID Tokens in `requireAuth`.
- **Database active-account check:** `requireActiveUser` requires an existing synchronized user row with `is_active = TRUE` in PostgreSQL.
- **RBAC & ownership isolation:** `requireRole` + SQL ownership filtering (`created_by_user_id`) and strict rejection of server-managed payload fields (`ticketValidation.ts`).
- **Parameterized SQL:** all backend SQL queries use positional parameters (`$1`, `$2`, ...).
- **HTTP security headers (`Helmet` + `vercel.json` static headers):** `X-Powered-By` disabled, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Cross-Origin-Opener-Policy: same-origin-allow-popups` (preserving Google Sign-In popup communication), `Cross-Origin-Resource-Policy: same-origin` (API/Express responses), `X-Frame-Options: SAMEORIGIN` in production, `64kb` JSON payload limit, and `Cache-Control: no-store` on API/auth responses. In `vercel.json`, static headers apply only to non-API paths (`/((?!api(?:/|$)).*)`) to avoid conflicting with Helmet on `/api/*`, and `Strict-Transport-Security` is omitted from `vercel.json` until HTTPS deployment is verified.
- **Rate limiting (`express-rate-limit`):** independent 15-minute window policies for `POST /api/auth/verify` (`30` req), `/api/me` (`60` req), and `/api/tickets` (`120` req).

### Known Security Limitations
- **No formal pentest or certification:** this project has not undergone external penetration testing or formal security certification.
- **Reverse proxy & `MemoryStore`:** in development and standalone execution (`server.ts`), `trust proxy` remains `false`. In the Vercel serverless entrypoint (`server/vercel.ts` / `api/index.js`), `trust proxy` is explicitly set to `1` (one proxy hop) only when `VERCEL === '1'` — never `trust proxy = true`. Exact Vercel reverse-proxy IP extraction behavior still requires **Preview Deployment** validation, and `express-rate-limit`'s `MemoryStore` remains local to each warm serverless instance rather than shared across concurrent instances.
- **CSP:** `Content-Security-Policy` remains disabled (`contentSecurityPolicy: false` in Helmet and omitted in `vercel.json`) pending a finalized production origin allowlist.

---

## 8. Live Demo Sandbox

- **No Google account required:** launched via the **Explore Live Demo** button on the login screen (`DemoRoleSelector.tsx` and `DemoWorkspace.tsx`).
- **Strict isolation:** does not import or call `firebase`, `AuthContext`, `authenticatedFetch`, `ticketService`, `/api/auth`, `/api/me`, `/api/tickets`, `localStorage`, `sessionStorage`, or `indexedDB`, and never connects to Neon.
- **Simulated roles and fictional data:** allows switching between **Admin**, **Agent**, and **Requester** over a fictional ticket dataset (`DEMO-101` through `DEMO-106`) stored exclusively in browser memory (`DemoContext.tsx` / `src/demo/demoTickets.ts`).
- **No real backend authorization:** role simulation applies only to the in-memory sandbox and grants zero access to protected API routes.
- **Session lifecycle:** clicking *Exit Demo* or reloading the page resets the entire demo state back to the initial dataset.

---

## 9. Testing, Validation, and Limitations

### Running the Automated Test Suite

```bash
# Build dist/ and build/* artifacts first (required by bundle/subprocess tests)
npm run build

# Run all automated tests
npx tsx --test \
  server/middleware/__tests__/rbacMiddleware.test.ts \
  server/routes/__tests__/ticketsRbac.test.ts \
  server/__tests__/apiApp.test.ts \
  server/__tests__/productionServer.test.ts \
  server/__tests__/securityHardening.test.ts \
  server/__tests__/serverlessHardening.test.ts \
  server/__tests__/vercelDeployment.test.ts \
  src/demo/__tests__/demoSandbox.test.ts \
  src/lib/__tests__/authenticatedFetch.test.ts \
  src/lib/__tests__/authSync.test.ts \
  src/lib/__tests__/permissions.test.ts
```

### Current Verification Status

#### 1. Automated tests, type checking, and build (local execution)

| Check | Result | Scope |
| :--- | :---: | :--- |
| **Automated tests (`npx tsx --test`)** | **PASS (87/87)** | `rbacMiddleware.test.ts` (9), `ticketsRbac.test.ts` (14 tests / 22 scenarios), `apiApp.test.ts` (4), `productionServer.test.ts` (8, including real `build/server.js` subprocess with `SKIP_MIGRATIONS=true` and `dist/` bundle checks), `securityHardening.test.ts` (4), `serverlessHardening.test.ts` (5), `vercelDeployment.test.ts` (5), `demoSandbox.test.ts` (7), `authenticatedFetch.test.ts` (12 tests / 15 scenarios), `authSync.test.ts` (11), and `permissions.test.ts` (8). |
| **TypeScript (`npm run lint`)** | **PASS** | `tsc --noEmit` completed with zero errors. |
| **Production build (`npm run build`)** | **PASS** | Compiled `dist/`, `build/server.js`, `build/migrate.js`, and `build/vercel-api.js` without errors. |

#### 2. Earlier manual browser testing (Google AI Studio Preview, Chrome on Android)

Previously executed with real authenticated Google accounts in Preview:
- **Admin:** Google Sign-In, viewing the six legacy tickets, creating a ticket, persistence across page reload, editing title, and deleting the test ticket.
- **Requester:** Google Sign-In, hiding ownerless legacy tickets, creating and editing own ticket, status field protection, and absence of delete action.
- **Requester isolation:** a second `Requester` account could not view the ticket created by the first account.
- **Agent:** an account temporarily promoted to `Agent` via authorized SQL in Neon viewed legacy tickets and the `Requester` ticket, created/edited tickets, and had no delete option. *(After testing, the temporary promotion was reported reverted and test tickets removed.)*

#### 3. Verifications `NOT RUN`
- Real Vercel deployment, Preview Deployment routing, and live reverse-proxy (`trust proxy = 1`) verification (`NOT RUN`).
- Real execution of `npm run migrate` / `npm run migrate:prod` and live production Neon `-pooler` connection tests (`NOT RUN`).
- Full E2E verification with real Google OAuth sign-in (`signInWithPopup`) after recent updates and in a live Vercel domain (`NOT RUN`).

### Known Limitations

- **Not verified as production-ready — portfolio demonstration only:** not intended for real customer or sensitive data without dedicated infrastructure governance, live deployment validation, and security review.
- **Role management:** newly authenticated users automatically receive the `requester` role; there is no admin UI to manage users or promote roles (`agent`/`admin` require authorized updates directly in PostgreSQL).
- **Settings screen (`src/components/SettingsPlaceholder.tsx`):** read-only visual placeholder.
- **Language consistency:** all user-facing authentication and workspace copy is standardized in English (Stage 7, Lot 5.2). Only internal test descriptions in `src/lib/__tests__/permissions.test.ts` remain in Portuguese, and interactive Google OAuth E2E validation after those updates remains `NOT RUN`.
- **Pending pre-deployment manual setup:** add the final deployment domain under Firebase *Authorized Domains* and restrict `VITE_FIREBASE_API_KEY` HTTP referrers/APIs in Google Cloud / Firebase Console; configure a dedicated production Neon database/branch (`-pooler` + SSL) and authorize initial `npm run migrate:prod` execution; validate Vercel Preview Deployment routing, proxy headers, and Google OAuth flows before sharing publicly.
