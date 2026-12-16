# Gamot Gabay – Pharmacy Inventory Management System

*"Ang gabay ng bawat gamot"*: the right medicine, the right batch, every time.

Gamot Gabay is a full-stack MERN web application for a small-to-medium pharmacy. It tracks medicines by **batch, lot and expiry date**. It releases stock **FEFO / FIFO**, blocks expired stock automatically, and needs approval for every adjustment. It records an **append-only audit trail** and a **user activity history** for every action. All of this sits behind role-based access control: Admin, Staff and Viewer.

| | |
|---|---|
| **Frontend** | React 19, React Router 7, Vite 8, Tailwind CSS 4, Recharts 3, Axios, lucide-react |
| **Backend** | Node.js (≥ 20), Express 5, Mongoose 9, Zod 4 validation |
| **Database** | MongoDB 7+ (developed on MongoDB 9.0), managed with MongoDB Compass |
| **Security** | bcrypt (12 rounds), JWT in an httpOnly cookie, server-side sessions, helmet, CORS allow-list, rate limiting, NoSQL-injection sanitising |
| **Testing** | `node:test` + supertest (63 automated tests), Postman/Thunder Client collection (86 requests, 203 assertions) |

---

## Contents

1. [Features](#1-features)
2. [Project structure](#2-project-structure)
3. [Requirements](#3-requirements)
4. [Installation and first run](#4-installation-and-first-run)
5. [Environment variables](#5-environment-variables)
6. [MongoDB setup and Compass](#6-mongodb-setup-and-compass)
7. [Database design](#7-database-design)
8. [Authentication, sessions and roles](#8-authentication-sessions-and-roles)
9. [REST API reference](#9-rest-api-reference)
10. [Testing (automated, Postman / Thunder Client / Insomnia)](#10-testing)
11. [Backup and restore](#11-backup-and-restore)
12. [Security measures](#12-security-measures)
13. [Demo accounts](#13-demo-accounts)
14. [Known limitations](#14-known-limitations)
15. [Troubleshooting](#15-troubleshooting)

Further documents:

- [docs/DATA-MODEL.md](docs/DATA-MODEL.md): the ER diagram and every collection, field and index.
- [docs/ACTIVITY-GUIDE.md](docs/ACTIVITY-GUIDE.md): which screen, file or test answers each part of Self-Paced Activities 1.1–1.4.
- [docs/test-evidence/](docs/test-evidence/): raw output of the latest automated test and Postman runs.

---

## 1. Features

| Module | What it does |
|---|---|
| **Login** | Email or username. Show/hide password and "remember my username". Field validation. The account locks for 15 minutes after **5** failed attempts. Login requests are rate-limited. |
| **Inactivity timeout** | The server ends a session after **15 minutes** of inactivity (configurable, 5–60 min). The browser warns 60 seconds before sign-out. |
| **Admin-controlled sign-up** | There is no public self-registration. An Admin creates each account (full name, email, username, password + confirmation, role). The system records who created it and when. New users must change the temporary password at first sign-in. |
| **User management** | List, search and filter users. Edit details and change roles. Activate or deactivate accounts. Reset passwords and unlock accounts. View each user's activity history. The last active admin cannot be demoted or deactivated. |
| **Dashboard** | 8 live summary cards and an inventory movement chart (7/30/90 days). Also an expiry-bucket chart, category distribution, low-stock list, top dispensed medicines, recent transactions and recent activity. Every chart has a table view. No number is hard-coded. |
| **Medicines** | Full CRUD with a **soft archive** (`is_archived = true`) and restore. Search, filter (category, stock level, Rx class), sort and pagination. Generic and brand names, dosage form, strength, barcode, prescription class, minimum level and price. |
| **Multi-unit conversion** | Each medicine has a base unit (e.g. tablet) plus integer conversions (strip = 10, box = 100). Stock is always stored in base units. |
| **Batches and expiry** | Each delivery is a batch with lot number, manufacturing date, expiry date, supplier and cost. Near-expiry alerts at **90 / 60 / 30 days** (configurable). Expired batches are **blocked from Stock-Out and POS**. |
| **Stock-In** | Receive deliveries into a new or existing lot. A delivery whose expiry date has passed is refused. |
| **Stock-Out** | Release by **FEFO** (first expired, first out), **FIFO** (first in, first out) or a manually chosen batch, with a live allocation preview. Over-dispensing is impossible: deductions are guarded atomic updates. |
| **Adjustments and disposal** | Increase or decrease with a required reason (Damaged, Expired, Counting Error, Lost or Missing, Other). Some reasons also need an explanation. Staff requests wait for an Admin, and **nobody can approve their own request**. Disposal of expired stock is supported. |
| **Suppliers** | CRUD with archive. Each supplier shows its delivery history and the medicines it supplies. |
| **Notifications** | Out-of-stock, low-stock, near-expiry (per tier), expired, slow-moving and pending-approval alerts, each with read/unread state. Alerts are recomputed automatically and resolve themselves when the condition clears. |
| **User Activity History** | Every login, logout, failed login, create/update/archive, stock movement, approval and report is recorded with user, role, module, before/after values, IP and user agent. It is **append-only**. Filters: user, role, module, action, result and date range. |
| **Inventory Audit Trail** | A separate append-only log of every quantity change: previous → new quantity, batch, reason and reference number. |
| **Reports (12)** | Current inventory, stock-in, stock-out, low stock, out of stock, near expiry, expired, slow-moving, adjustments, suppliers, user activity and inventory audit. Each can be filtered, exported to **CSV** and **printed**. |
| **POS checkout (simulated)** | An in-app point of sale that calls the same deduction service an external system would. Each request carries an **idempotency key** (`requestId`), so a retried request never deducts twice. |
| **Integration API** | `POST /api/integrations/inventory/deduct` with an `X-Integration-Key` header, for a future POS/EHR. See [Known limitations](#14-known-limitations). |
| **Settings** | Pharmacy name, rotation method, expiry tiers, slow-moving threshold, session timeout, lockout policy and the admin auto-approve setting. Every change is logged. |
| **Backup** | A daily automatic backup (02:00) with retention pruning, plus manual backup and a guarded restore. |

There are 24 screens in total: Login, Change password, Dashboard, Medicines, Medicine detail, Batches, Expiry monitoring, Stock-In, Stock-Out, POS, Adjustments, Transaction history, Suppliers, Supplier detail, Reports, Activity history, Audit trail, Users, Register account, User detail, Profile, Notifications, Settings and Not found.

---

## 2. Project structure

```
Gamot Gabay/
├── package.json              root convenience scripts (dev, test, lint, build, ...)
├── scripts/dev.mjs           starts API + client together
├── docs/                     data model, activity guide, test evidence
├── server/                   Express + MongoDB REST API
│   ├── .env.example          copy to .env
│   ├── src/
│   │   ├── app.js            Express app: security middleware, routes, error handler
│   │   ├── server.js         DB connection, HTTP listener, cron jobs (alerts, backup)
│   │   ├── config/           env.js, db.js, constants.js (roles, units, categories...)
│   │   ├── models/           13 Mongoose models + appendOnly plugin
│   │   ├── controllers/      request handlers (one file per resource)
│   │   ├── routes/           Express routers (one file per resource) + index.js
│   │   ├── services/         business logic: inventory (FEFO/FIFO, stock-in/out, adjustments, POS),
│   │   │                     notifications, activity/audit logging, settings, units, backup
│   │   ├── middleware/       auth (JWT + sessions + RBAC), validate (Zod), sanitize,
│   │   │                     rate limiters, password gate, id check, error handler
│   │   ├── validators/       Zod request schemas
│   │   └── utils/            ApiError, asyncHandler, helpers (CSV, pagination, dates)
│   ├── scripts/              seed, create-admin, backup, restore, register-backup-task.ps1
│   ├── tests/                automated API tests (node:test + supertest)
│   ├── postman/              Postman collection + its generator
│   └── backups/              backup output (git-ignored)
└── client/                   React SPA
    ├── vite.config.js        dev proxy /api -> http://localhost:5000
    └── src/
        ├── App.jsx           routes, role guards, forced password change
        ├── api/client.js     Axios instance (cookies, 401/timeout handling, CSV download)
        ├── context/          AuthContext (session, idle-timeout warning)
        ├── components/       Layout, UI kit (ui.jsx), forms, tables, status badges
        ├── pages/            one file per screen
        └── utils/            permissions matrix, formatters, data hooks
```

The backend follows **Model → Service → Controller → Router**:

- **Models** define the schema, validation and indexes.
- **Services** hold the business rules: stock allocation, expiry, approvals.
- **Controllers** translate HTTP requests into service calls.
- **Routers** attach authentication, role checks and validation to each endpoint.

---

## 3. Requirements

| Software | Version used | Notes |
|---|---|---|
| Node.js | 26.x (≥ 20 works) | includes npm |
| MongoDB Community Server | 9.0 (≥ 7 works) | runs as a local service on `127.0.0.1:27017` |
| MongoDB Compass | 1.54 | optional, for browsing the database |
| A browser | Chrome / Edge / Firefox | |
| VS Code | any | recommended editor |
| Postman, Thunder Client or Insomnia | any | optional, for manual API testing |

---

## 4. Installation and first run

```bash
# 1. Install dependencies for both apps (from the project root)
npm run install:all

# 2. Configure the server
cd server
copy .env.example .env        # Windows   (macOS/Linux: cp .env.example .env)
#    then edit .env: set JWT_SECRET and POS_API_KEY to long random values, e.g.
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"

# 3. Make sure MongoDB is running (Windows service "MongoDB"), then load demo data
npm run seed                  # DROPS and recreates the gamot_gabay database
cd ..

# 4. Start everything
npm run dev                   # API on http://localhost:5000, client on http://localhost:5173
```

Open **http://localhost:5173** and sign in with a [demo account](#13-demo-accounts).

### Running the parts separately

| Goal | Command (from the given folder) |
|---|---|
| Backend only, auto-restart on change | `server/` → `npm run dev` |
| Backend, production mode | `server/` → `npm start` |
| Frontend only (dev server, proxies `/api`) | `client/` → `npm run dev` |
| Frontend production build | `client/` → `npm run build`, then `npm run preview` (http://localhost:4173) |
| Whole application | root → `npm run dev` |

### Starting with an empty database: create the first admin

Because public sign-up is disabled, a real deployment starts by creating one administrator from the command line:

```bash
cd server
npm run create-admin          # asks for full name, email, username, password (hidden input)
```

For scripts or CI, set `ADMIN_FULLNAME`, `ADMIN_EMAIL`, `ADMIN_USERNAME` and `ADMIN_PASSWORD` instead. The password must be at least 10 characters with an upper-case letter, a lower-case letter, a digit and a symbol. That admin then creates every other account in **User Management → Register account**.

---

## 5. Environment variables

All configuration lives in `server/.env`, which git ignores. Nothing secret is in the source code. `server/.env.example` documents every variable:

| Variable | Default | Purpose |
|---|---|---|
| `NODE_ENV` | `development` | `production` enables secure cookies and disables the seed script |
| `PORT` | `5000` | API port |
| `MONGODB_URI` | `mongodb://127.0.0.1:27017/gamot_gabay` | main database |
| `MONGODB_TEST_URI` | `mongodb://127.0.0.1:27017/gamot_gabay_test` | used only by `npm test` (the database name must end in `_test`) |
| `CLIENT_ORIGIN` | `http://localhost:5173` | CORS allow-list (comma-separate several origins) |
| `JWT_SECRET` | **required** | at least 32 random characters, used to sign tokens |
| `JWT_EXPIRES_IN` | `8h` | absolute token lifetime (the inactivity timeout is shorter) |
| `SESSION_TIMEOUT_MINUTES` | `15` | default inactivity timeout (can be overridden in Settings) |
| `POS_API_KEY` | **required for the integration API** | shared secret for `X-Integration-Key` |
| `BACKUP_DIR` | `./backups` | where backups are written |
| `BACKUP_CRON` | `0 2 * * *` | schedule of the automatic backup (daily at 02:00) |
| `BACKUP_RETENTION_DAYS` | `14` | older backups are deleted automatically |
| `ENABLE_SCHEDULED_BACKUP` | `true` | turn the in-process backup job on or off |

The client needs no `.env`. In development Vite proxies `/api` to the backend, so the browser treats the app as one site and the session cookie stays `SameSite=Strict`.

---

## 6. MongoDB setup and Compass

1. Install **MongoDB Community Server** and choose *"Install MongoD as a Service"*. It then starts with Windows and listens on `127.0.0.1:27017`.
2. Install **MongoDB Compass** and connect to `mongodb://127.0.0.1:27017`.
3. Run `npm run seed` in `server/`. The database **`gamot_gabay`** appears with 13 collections.
4. In Compass you can:
   - browse documents;
   - open the **Schema** tab to see each collection's data types;
   - open the **Indexes** tab to see unique and compound indexes;
   - run aggregations. Example: on `batches`, `[{ $group: { _id: "$medicine", total: { $sum: "$remainingQuantity" } } }]`.

Collections are created and indexed automatically by Mongoose on first start, so no manual DDL is needed.

---

## 7. Database design

Thirteen collections. Arrows point from the referencing collection to the referenced one (`ObjectId` refs). See [docs/DATA-MODEL.md](docs/DATA-MODEL.md) for every field.

```mermaid
erDiagram
    USERS ||--o{ SESSIONS : "signs in with"
    USERS ||--o{ USER_ACTIVITY_LOGS : "performs"
    USERS ||--o{ STOCK_TRANSACTIONS : "performedBy"
    USERS ||--o{ INVENTORY_ADJUSTMENTS : "requests / reviews"
    MEDICINES ||--o{ BATCHES : "stocked as"
    SUPPLIERS ||--o{ BATCHES : "delivers"
    MEDICINES }o--o{ SUPPLIERS : "supplied by"
    BATCHES ||--o{ STOCK_TRANSACTIONS : "moves"
    BATCHES ||--o{ INVENTORY_ADJUSTMENTS : "corrected by"
    INVENTORY_ADJUSTMENTS |o--o| STOCK_TRANSACTIONS : "applied as"
    MEDICINES ||--o{ AUDIT_LOGS : "audited in"
    POS_TRANSACTIONS ||--o{ STOCK_TRANSACTIONS : "deducts via"
    MEDICINES ||--o{ NOTIFICATIONS : "alerts"
```

| Collection | Holds | Key constraints |
|---|---|---|
| `users` | accounts, role, lockout counters, creator | unique `email`, unique `username`; `passwordHash` is never returned |
| `sessions` | server-side sessions (logout, timeout, revoke) | unique `sid`; TTL index removes expired sessions |
| `medicines` | the medicine master record | auto `medicineCode` (MED-0001); unique barcode (partial index); text index for search |
| `batches` | each lot: expiry, received/remaining quantity, cost | unique (`medicine`, `lotNumber`); FEFO index (`medicine`, `expirationDate`); `remainingQuantity ≥ 0` |
| `suppliers` | supplier directory | unique case-insensitive `name` |
| `stockTransactions` | every quantity movement (append-only) | reference numbers SI-, SO-, ADJ-, POS- |
| `inventoryAdjustments` | adjustment and disposal requests with approval state | reason enum; explanation required for some reasons |
| `auditLogs` | inventory audit trail (append-only) | previous / new quantity on every entry |
| `userActivityLogs` | user activity history (append-only) | before / after values, IP and user agent |
| `notifications` | alerts with per-user read state | unique `key` (one alert per condition) |
| `posTransactions` | POS / integration sales | unique `requestId` (idempotency) |
| `settings` | one system settings document | `_id: "system"` |
| `counters` | sequences for human-readable codes | |

**Design decisions:**

- **Stock is never stored on the medicine.** It is the sum of the remaining quantities of its sellable batches, computed by aggregation. Total, low and out-of-stock figures therefore cannot drift out of step with the batches.
- **Quantities are integers in the base unit.** Unit conversions only change how a quantity is entered and displayed.
- **Logs cannot be edited.** A Mongoose plugin rejects every update, replace and delete query on `stockTransactions`, `auditLogs` and `userActivityLogs`, and no API endpoint changes them.
- **Soft delete.** Medicines and suppliers are archived (`is_archived: true`) and never removed, so the history stays complete.

---

## 8. Authentication, sessions and roles

**Sign-in flow:**

1. `POST /api/auth/login` checks the bcrypt hash and the account status.
2. The server creates a **session** document.
3. It returns a signed **JWT** in the httpOnly, `SameSite=Strict` cookie `gg_token`. The token is also in the response body, for API clients.
4. Every request re-checks:
   - the JWT signature;
   - that the session exists and has not been revoked;
   - that it is still within the inactivity timeout;
   - that the account is still active;
   - that the password has not changed since the token was issued.

**Lockout:** 5 wrong passwords lock the account for 15 minutes. Both values are configurable. Admins are notified and the event is logged. Separately, an IP address is limited to 10 failed sign-in attempts per 15 minutes.

**Logout and changes:**

- Logout revokes the session on the server, so a copied token stops working.
- Changing your password signs out your other sessions.
- When an admin changes a user's role, deactivates the account or resets the password, that user's sessions end.

Permissions are enforced by `authorize()` middleware on every route. The client only hides buttons the user cannot use.

| Capability | Admin / Head Pharmacist | Staff / Clerk | Viewer / Auditor |
|---|:-:|:-:|:-:|
| Dashboard, medicines, batches, expiry, suppliers (view) | ✔ | ✔ | ✔ |
| Create / edit / archive medicines and suppliers, edit batches | ✔ | – | – |
| Stock-In, Stock-Out, POS | ✔ | ✔ | – |
| Request an adjustment or disposal | ✔ (applied immediately when the setting is on) | ✔ (pending) | – |
| Approve / reject adjustments (never their own) | ✔ | – | – |
| Reports | all 12 | 10 (not Suppliers or Audit) | all 12 |
| Activity history | everyone | own only | inventory modules and own |
| Inventory audit trail | ✔ | – | ✔ |
| User management, settings changes | ✔ | – | – |

---

## 9. REST API reference

Base URL: `http://localhost:5000/api`. Every response is JSON in the form `{ success, message?, data?, meta?, details? }`. Validation errors return `400` with `details: [{ field, message }]`.

**Authentication:** send the `gg_token` cookie (browser) or an `Authorization: Bearer <token>` header (Postman). Most list endpoints accept `page`, `limit`, `sort` (prefix `-` for descending), `search`, `from` and `to`.

| Method | Endpoint | Roles | Description |
|---|---|---|---|
| GET | `/health` | public | liveness check |
| POST | `/auth/login` | public | `{ identifier, password }` → user + token |
| POST | `/auth/logout` | signed in | revoke the session |
| GET | `/auth/me` | signed in | current user |
| POST | `/auth/ping` | signed in | keep the session alive |
| PUT | `/auth/password` | signed in | change own password |
| PUT | `/auth/profile` | signed in | update own display name |
| GET | `/dashboard` | all | summary cards, charts, lists |
| GET / POST | `/users` | admin | list / register an account |
| GET / PUT | `/users/:id` | admin | details / edit (role, name, email) |
| PATCH | `/users/:id/status` | admin | `{ isActive }` |
| POST | `/users/:id/reset-password` | admin | `{ newPassword, confirmPassword }` |
| POST | `/users/:id/unlock` | admin | clear a lockout |
| GET | `/medicines/meta` | all | categories, units, dosage forms |
| GET / POST | `/medicines` | all / admin | list with filters (`category`, `stockStatus`, `prescriptionClass`, `archived`) / create |
| GET / PUT | `/medicines/:id` | all / admin | details with batches and history / update |
| PATCH | `/medicines/:id/archive`, `/restore` | admin | soft delete / restore |
| GET | `/medicines/:id/recommendation` | all | FEFO/FIFO batch suggestion (`quantity`, `unit`, `method`) |
| GET | `/batches`, `/batches/:id` | all | batches (`medicine`, `supplier`, `status`, `expiry`) |
| PUT | `/batches/:id` | admin | correct lot, dates, cost (`reason` required) |
| GET / POST | `/suppliers` | all / admin | list / create |
| GET / PUT | `/suppliers/:id` | all / admin | details / update |
| PATCH | `/suppliers/:id/archive`, `/restore` | admin | archive / restore |
| POST | `/stock/in` | admin, staff | receive a delivery |
| POST | `/stock/out` | admin, staff | release by FEFO / FIFO / chosen batch |
| GET | `/stock/transactions` | all | transaction history |
| GET / POST | `/adjustments` | all / admin, staff | list / request |
| PATCH | `/adjustments/:id/approve`, `/reject` | admin | review (`notes`; required for reject) |
| POST | `/pos/checkout` | admin, staff | simulated POS sale (idempotent `requestId`) |
| GET | `/pos/transactions` | all | POS history |
| POST | `/integrations/inventory/deduct` | `X-Integration-Key` | external deduction API |
| GET | `/activity`, `/activity/:id` | all (scoped) | user activity history |
| GET | `/activity/user/:userId` | admin, or self | one user's history |
| GET | `/audit-logs`, `/audit-logs/:id` | admin, viewer | inventory audit trail |
| GET | `/notifications`, `/notifications/unread-count` | all | alerts |
| PATCH | `/notifications/:id/read`, `/:id/unread`, `/read-all` | all | read state |
| POST | `/notifications/refresh` | admin | recompute alerts now |
| GET / PUT | `/settings` | all / admin | system settings |
| GET | `/reports` | all | list of reports allowed for the role |
| GET | `/reports/:type` | all (scoped) | run a report; add `format=csv` to download |

Example, a stock-in of 2 boxes (each box = 100 tablets):

```http
POST /api/stock/in
Content-Type: application/json
Authorization: Bearer <token>

{ "medicineId": "…", "supplierId": "…", "lotNumber": "PAR26-2001",
  "expirationDate": "2028-06-30", "quantity": 2, "unit": "box", "purchaseCost": 600 }
```

→ `201 { "success": true, "message": "Stock-in recorded (SI-000030). 200 tablet(s) added to lot PAR26-2001.", "data": { … } }`

---

## 10. Testing

### Automated API tests

```bash
cd server
npm test            # 63 tests, about 17 s
```

The tests use a separate database, `gamot_gabay_test`. They refuse to run against any database whose name does not end in `_test`, so they never touch the demo data. They cover:

- **Authentication:** login, lockout, inactivity timeout, logout revocation, forced password change.
- **RBAC:** every role against protected routes.
- **Medicine CRUD:** including validation and archiving.
- **Stock and units:** unit conversion, FEFO vs FIFO, the expired-batch block, and a concurrent stock-out race (no overselling).
- **Adjustments:** the approval workflow, including the self-approval block.
- **Integrity and integrations:** append-only enforcement, POS idempotency, integration-key checks.
- **Admin features:** user management, dashboard figures, alerts, reports and CSV, settings.

### Postman / Thunder Client / Insomnia

Import **`server/postman/GamotGabay.postman_collection.json`**. Postman, Insomnia and Thunder Client all accept the Postman v2.1 format.

1. Start the API and load the demo data (`npm run seed`).
2. In the collection variables, set **`integrationKey`** to `POS_API_KEY` from `server/.env`. It is left blank so no secret is ever committed.
3. Run the folders in order (**Run collection**). Folder 01 signs in the admin, staff and viewer accounts and stores their tokens. Later requests reuse the tokens and capture the IDs they create.

There are 86 requests in 14 folders, and every request has `pm.test` assertions. Besides the normal flows, the collection checks:

- wrong password, missing fields and a NoSQL-injection payload;
- weak passwords and duplicate usernames;
- expired deliveries and over-dispensing;
- self-approval and every role boundary;
- the idempotent POS replay;
- token revocation after logout.

From the command line (downloads newman on first use):

```bash
# from the project root; replace <key> with POS_API_KEY from server/.env
npx --yes newman@6 run server/postman/GamotGabay.postman_collection.json --env-var "integrationKey=<key>"
```

Latest results: 86 requests, 203 assertions, 0 failures ([docs/test-evidence/newman-run.txt](docs/test-evidence/newman-run.txt)). The collection is generated from `server/postman/build-collection.mjs`; edit that file and run `node postman/build-collection.mjs` to regenerate it. Each run creates its own uniquely named records, so it can be repeated. Run `npm run seed` afterwards for clean demo data.

> The login limiter allows 10 **failed** sign-ins per IP every 15 minutes, and one collection run uses 3. After several runs in a row you may see `429`. Wait 15 minutes or restart the API.

### Lint and build

```bash
npm run lint        # ESLint for server and client
npm run build       # production build of the client
```

---

## 11. Backup and restore

**Automatic backup**

The running API backs up every collection, with its indexes, at **02:00 every day** (`BACKUP_CRON`). Backups older than `BACKUP_RETENTION_DAYS` are deleted. Each backup is a folder `server/backups/gamot_gabay_YYYY-MM-DD_HHmmss/` holding one Extended-JSON file per collection, which keeps ObjectIds and dates, plus a `manifest.json`. If `mongodump` is installed, `npm run backup` uses it instead.

If the API is not always running, register a Windows scheduled task (run once in an **administrator** PowerShell):

```powershell
cd server
powershell -ExecutionPolicy Bypass -File scripts/register-backup-task.ps1
```

**Manual backup**

```bash
cd server
npm run backup
```

**Restore procedure**

1. Stop the API, so nothing writes during the restore.
2. Pick a folder from `server/backups/`.
3. Run:
   ```bash
   cd server
   npm run restore -- backups/gamot_gabay_2026-12-16_020000 --yes
   ```
   `--yes` is required because the restore **replaces** the current collections.
4. Start the API again and check the dashboard.

Copy the `backups` folder to another drive or to cloud storage regularly. A backup kept on the same disk does not protect against disk failure.

---

## 12. Security measures

| Threat | Measure |
|---|---|
| Password theft | bcrypt (12 rounds); hashes are never returned (`select: false`) and are excluded from logs |
| Weak passwords | at least 10 characters with upper, lower, digit and symbol, checked on the client **and** the server |
| Brute force | per-account lockout (5 attempts / 15 min) and a per-IP login rate limit; general API limit of 300 requests/min |
| Session hijacking / XSS token theft | JWT kept in an **httpOnly**, `SameSite=Strict` cookie (`Secure` in production); server-side sessions, so logout really revokes |
| Idle sessions | inactivity timeout enforced on the server, with a warning in the browser |
| Privilege escalation | role checks on every route; users cannot change their own role; the last admin is protected; nobody approves their own adjustment |
| NoSQL injection | `$`-prefixed or dotted keys are stripped from body, query and params; all input passes Zod schemas; ObjectIds are validated |
| Mass assignment | controllers copy only whitelisted fields |
| CSV / formula injection | exported cells that start with `= + - @` (or tab / carriage return) are prefixed with `'` |
| Clickjacking, MIME sniffing and similar | `helmet` security headers; the API sends `Cache-Control: no-store` |
| Cross-origin abuse | CORS allow-list (`CLIENT_ORIGIN`) with credentials |
| Secrets in code | all secrets come from `.env` (git-ignored); the integration key is compared in constant time |
| Tampering with history | logs are append-only at the model level, and no update or delete endpoints exist |
| Accidental data loss | soft archive, daily backups, guarded restore; the seed script refuses to run in production |

---

## 13. Demo accounts

These accounts are created by `npm run seed` for **development and demonstration only**. Remove them, or run `create-admin` on an empty database, before real use.

| Role | Username | Password |
|---|---|---|
| Admin / Head Pharmacist | `admin` | `Admin@2026!` |
| Admin (second approver) | `jmercado` | `Admin2@2026!` |
| Staff / Clerk | `jdelacruz` | `Staff@2026!` |
| Staff / Clerk | `areyes` | `Staff2@2026!` |
| Viewer / Auditor | `auditor` | `Viewer@2026!` |
| Deactivated staff (cannot sign in) | `pgarcia` | `Former@2026!` |

The seed data contains:

- 22 medicines and 29 batches;
- 6 suppliers (one archived);
- 30 days of transactions;
- adjustments that are pending, approved, rejected and disposed;
- live alerts: low stock, out of stock, near expiry, one expired lot and slow-moving items.

All brand names are fictional.

---

## 14. Known limitations

- **No real POS or EHR is connected.** The POS screen is an in-app simulator. `/api/integrations/inventory/deduct` is an implemented, tested and API-key-protected endpoint that an external system *could* call, but no third-party product has been integrated.
- **Multi-document transactions** need MongoDB to run as a replica set. A default local install is a standalone server. In that case Gamot Gabay uses guarded atomic updates (`$inc` with a `remainingQuantity ≥ n` condition) with automatic compensation, which still prevents negative or oversold stock. When a replica set is detected, real transactions are used automatically. To enable one locally, add `replication: { replSetName: rs0 }` to `mongod.cfg`, restart the service, run `rs.initiate()` in `mongosh`, and add `?replicaSet=rs0` to `MONGODB_URI`.
- **The Windows scheduled backup task** (`register-backup-task.ps1`) is provided but must be registered by the user. The in-process daily backup works without it while the API is running.
- **Login rate limiting is kept in memory.** Restarting the API resets the per-IP counter. Per-account lockout is stored in the database and survives restarts.

---

## 15. Troubleshooting

| Symptom | Fix |
|---|---|
| `MongooseServerSelectionError` / `ECONNREFUSED 27017` | Start the MongoDB service: `net start MongoDB` (admin PowerShell) or Services → MongoDB Server |
| `Missing required environment variable: JWT_SECRET` on start | Copy `.env.example` to `.env` and set `JWT_SECRET` |
| Client shows "Network Error" | The API is not running on port 5000; start `server` → `npm run dev` |
| `429 Too many login attempts` | Wait 15 minutes or restart the API (see the limiter note in section 10) |
| Account locked | Wait for the lockout to expire, or an admin opens **Users → user → Unlock** |
| Port 5000 or 5173 already in use | Stop the other process, or change `PORT` (also update `vite.config.js` proxy) |
| Dashboard empty | Run `npm run seed` in `server/` |
