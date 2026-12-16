# Activity Guide – Self-Paced Activities 1.1 to 1.4

This guide lists what to capture for each activity, where it is in the project, and how to reproduce it. All screenshots must be taken by you on your own machine while the application is running. Nothing here replaces your own captures.

**Before you start capturing:**

```bash
cd server && npm run seed && cd ..   # clean, realistic demo data
npm run dev                          # API :5000 + client :5173
```

Open http://localhost:5173 in a maximised browser window. The [demo accounts](../README.md#13-demo-accounts) are in the README.

---

## Activity 1.1 – User Interface

Goal: show a consistent, intuitive and responsive UI covering the CRUD screens.

| # | Screen | How to get there | What it should show |
|---|---|---|---|
| 1 | Login | sign out, or open `/login` | branding, validation (submit empty), show/hide password, "remember me" |
| 2 | Account lockout | enter a wrong password for `auditor` 5 times | the lockout message (unlock afterwards: sign in as admin → User Management → Roberto Lim → Unlock) |
| 3 | Dashboard | sign in as `admin` | 8 summary cards, movement chart, expiry chart, low stock, recent activity |
| 4 | Medicines list | sidebar → Medicines | search, filters, sort, stock status badges |
| 5 | Create medicine | Medicines → Add medicine | the form with unit conversions; submit it empty to show the validation messages |
| 6 | Medicine detail | click any medicine | batches with expiry, FEFO recommendation, history |
| 7 | Edit / archive | pencil / archive icon on a row | edit modal, archive confirmation, *Archived* tab |
| 8 | Batches / Expiry monitoring | sidebar | near-expiry tiers (90/60/30), expired (blocked) tab |
| 9 | Stock-In | sidebar → Stock-In | delivery form with base-unit conversion preview |
| 10 | Stock-Out | sidebar → Stock-Out | FEFO / FIFO / choose batch, allocation preview |
| 11 | POS checkout | sidebar → POS Checkout | cart, receipt after checkout |
| 12 | Adjustments | sidebar → Adjustments | pending approvals with Approve / Reject |
| 13 | Suppliers | sidebar → Suppliers | list and supplier detail |
| 14 | Reports | sidebar → Reports | the 12 reports, Export CSV, Print |
| 15 | Activity history / Audit trail | sidebar | filters; click a row for the detail dialog with before/after values |
| 16 | User management / Register account | sidebar → User Management | list, register form with role cards and password rules |
| 17 | Role differences | sign in as `jdelacruz` (staff) and `auditor` (viewer) | reduced sidebar; open `/users` as staff to show "Access restricted" |
| 18 | Responsive layout | browser DevTools → device toolbar (e.g. iPhone 12) | the mobile drawer menu, stacked cards |
| 19 | Idle timeout | Settings → set the inactivity timeout to 5 min, wait about 4 min | the "Are you still there?" warning dialog with a countdown |

## Activity 1.2 – Web Server Development (source code + API testing)

Goal: an Express REST API with full CRUD, tested in **Postman, Insomnia or Thunder Client**.

**Source code to show** (open in VS Code):

| File | Why |
|---|---|
| [`server/src/server.js`](../server/src/server.js) | starts the HTTP server, connects to MongoDB, schedules jobs |
| [`server/src/app.js`](../server/src/app.js) | Express app with helmet, CORS, rate limit, sanitising, routes, error handler |
| [`server/src/routes/index.js`](../server/src/routes/index.js) | mounts every resource router behind authentication |
| [`server/src/routes/medicineRoutes.js`](../server/src/routes/medicineRoutes.js) | a complete CRUD router with role checks and validation |
| [`server/src/middleware/auth.js`](../server/src/middleware/auth.js) | JWT + session check, `authorize(...roles)` |
| [`server/src/validators/schemas.js`](../server/src/validators/schemas.js) | Zod request validation |
| [`server/.env.example`](../server/.env.example) | configuration through environment variables |

**API testing:**

1. Import [`server/postman/GamotGabay.postman_collection.json`](../server/postman/GamotGabay.postman_collection.json) into Postman. Alternatives: Thunder Client → Collections → Import, or Insomnia → Import.
2. Set the collection variable `integrationKey` to `POS_API_KEY` from `server/.env`.
3. Capture these individual requests, showing the request body, status code and response:

| CRUD | Request (folder) | Expected |
|---|---|---|
| Create | 02 → *Create medicine* | `201` with `MED-xxxx` code |
| Read | 02 → *List medicines*, *Get medicine by id* | `200` with data |
| Update | 02 → *Update medicine* | `200` with new value |
| Delete (soft) | 13 → *Archive medicine* | `200`, `is_archived: true` |
| Validation | 02 → *Create medicine - invalid data* | `400` with field errors |
| Auth | 01 → *Login - admin* / *Login - wrong password* | `200` token / `401` |
| RBAC | 09 → *Staff cannot create medicine* | `403` |

4. Run the whole collection (**Run** → Run Gamot Gabay) and capture the summary. The latest run passed all 86 requests and 203 assertions: [test-evidence/newman-run.txt](test-evidence/newman-run.txt).
5. Optional: run `cd server && npm test` in the VS Code terminal and capture `tests 63 / pass 63 / fail 0` ([test-evidence/server-tests.txt](test-evidence/server-tests.txt)).

## Activity 1.3 – Database (management dashboard, data modelling, Models / Controller / Router)

**MongoDB Compass captures** (connect to `mongodb://127.0.0.1:27017`):

| # | Capture | Where in Compass |
|---|---|---|
| 1 | Database `gamot_gabay` with its 13 collections and document counts | left sidebar → gamot_gabay |
| 2 | Documents of `medicines`, `batches`, `suppliers`, `users` | collection → Documents (note: `users` has no plaintext passwords, only `passwordHash`) |
| 3 | Schema / data types | collection → **Schema** tab → Analyze (e.g. `batches`) |
| 4 | Indexes (unique and compound) | collection → **Indexes** tab (e.g. `batches`: `medicine_1_lotNumber_1` unique) |
| 5 | Relationships | open a batch: `medicine` and `supplier` hold ObjectIds that match documents in `medicines` / `suppliers` |
| 6 | An aggregation | `batches` → Aggregations: `$match {status:"active"}` → `$group {_id:"$medicine", stock:{$sum:"$remainingQuantity"}}` |

**Data modelling:** the ER diagram and the full field and type tables are in [DATA-MODEL.md](DATA-MODEL.md). It renders in VS Code's Markdown preview and on GitHub.

**Models / Controller / Router** (one consistent example per layer; every resource follows the same pattern):

| Layer | Example files |
|---|---|
| Model | [`models/Medicine.js`](../server/src/models/Medicine.js), [`models/Batch.js`](../server/src/models/Batch.js), [`models/User.js`](../server/src/models/User.js), [`models/plugins/appendOnly.js`](../server/src/models/plugins/appendOnly.js) |
| Service (business logic) | [`services/inventoryService.js`](../server/src/services/inventoryService.js) |
| Controller | [`controllers/medicineController.js`](../server/src/controllers/medicineController.js), [`controllers/stockController.js`](../server/src/controllers/stockController.js) |
| Router | [`routes/medicineRoutes.js`](../server/src/routes/medicineRoutes.js), [`routes/stockRoutes.js`](../server/src/routes/stockRoutes.js) |

## Activity 1.4 – Full-stack integration (UI with real database data)

Goal: prove the React UI reads and writes the real MongoDB data.

**Suggested demonstration, capturing each step:**

1. **Stock-In** 2 boxes of a medicine in the UI (a new lot).
2. In **Compass**, refresh `batches`: the new lot appears with `remainingQuantity` equal to 2 × the box factor. Refresh `stockTransactions` and `auditLogs`: new SI- entries.
3. **Stock-Out** some units in the UI. The dashboard numbers, Transaction History and the batch's remaining quantity change. Show the same change in Compass.
4. **Edit** a medicine's minimum level in the UI, then open the document in Compass, and the entry in **Activity History** with previous → new values.
5. **Archive** a medicine. In Compass, `is_archived: true`; the record is not deleted.

**Integration code to show:**

| Concern | File |
|---|---|
| HTTP client (base URL, cookies, error / timeout handling) | [`client/src/api/client.js`](../client/src/api/client.js) |
| Dev proxy from React to Express | [`client/vite.config.js`](../client/vite.config.js) |
| Auth state and session timeout | [`client/src/context/AuthContext.jsx`](../client/src/context/AuthContext.jsx) |
| Data fetching hook | [`client/src/utils/useFetch.js`](../client/src/utils/useFetch.js) |
| Page calling the API (CRUD) | [`client/src/pages/Medicines.jsx`](../client/src/pages/Medicines.jsx), [`client/src/components/MedicineForm.jsx`](../client/src/components/MedicineForm.jsx) |
| Live dashboard from aggregations | [`client/src/pages/Dashboard.jsx`](../client/src/pages/Dashboard.jsx) ↔ [`server/src/controllers/dashboardController.js`](../server/src/controllers/dashboardController.js) |

---

## Rubric cross-reference (target: Exemplary)

| Criterion | Evidence |
|---|---|
| **Functionality**: all CRUD operations work flawlessly | Medicines, suppliers and users have full create / read / update / archive. Batches are created by Stock-In and corrected by admins. Adjustments are created, approved or rejected. 63 automated tests and the 86-request Postman run pass (see `test-evidence/`). |
| **UI/UX**: intuitive, consistent, responsive | One design system (`components/ui.jsx`) used on 24 screens. Validation messages beside each field, empty and error states, toasts, confirmation dialogs, a mobile drawer, table views for charts. |
| **Database integration**: relationships and data types optimal | 13 collections with ObjectId references, typed and validated fields, unique / compound / text / TTL indexes, computed stock, append-only logs ([DATA-MODEL.md](DATA-MODEL.md)). |
| **Testing and debugging**: thoroughly tested | Automated tests cover auth, RBAC, CRUD, FEFO/FIFO, the expired-batch block, a concurrency race, approvals, idempotency and reports. The Postman collection has assertions on every request. Lint is clean on both apps. |
| **Documentation**: comprehensive for all configurations | [README.md](../README.md): install, environment variables, MongoDB / Compass, running each part, API reference, roles, testing, backup and restore, security, limitations, troubleshooting. |
