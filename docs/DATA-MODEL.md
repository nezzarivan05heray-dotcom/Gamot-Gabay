# Gamot Gabay – Data Model

Database: **`gamot_gabay`** (MongoDB). There are 13 collections, defined as Mongoose models in [`server/src/models/`](../server/src/models/).

The field tables in section 4 are **generated from the Mongoose schemas themselves**, so they match the code exactly.

## 1. Entity-relationship diagram

```mermaid
erDiagram
    USERS ||--o{ SESSIONS : "user"
    USERS ||--o{ USER_ACTIVITY_LOGS : "user"
    USERS ||--o{ AUDIT_LOGS : "user"
    USERS ||--o{ STOCK_TRANSACTIONS : "performedBy"
    USERS ||--o{ INVENTORY_ADJUSTMENTS : "requestedBy / reviewedBy"
    USERS ||--o{ USERS : "createdBy"
    MEDICINES ||--o{ BATCHES : "medicine"
    MEDICINES }o--o{ SUPPLIERS : "suppliers[]"
    SUPPLIERS ||--o{ BATCHES : "supplier"
    MEDICINES ||--o{ STOCK_TRANSACTIONS : "medicine"
    BATCHES ||--o{ STOCK_TRANSACTIONS : "batch"
    SUPPLIERS ||--o{ STOCK_TRANSACTIONS : "supplier (stock-in)"
    BATCHES ||--o{ INVENTORY_ADJUSTMENTS : "batch"
    INVENTORY_ADJUSTMENTS |o--o| STOCK_TRANSACTIONS : "transaction / adjustment"
    MEDICINES ||--o{ AUDIT_LOGS : "medicine"
    BATCHES ||--o{ AUDIT_LOGS : "batch"
    POS_TRANSACTIONS }o--o{ MEDICINES : "items[].medicine"
    POS_TRANSACTIONS }o--o{ BATCHES : "items[].allocations[].batch"
    MEDICINES ||--o{ NOTIFICATIONS : "medicine"
    BATCHES ||--o{ NOTIFICATIONS : "batch"
    SETTINGS ||--|| SETTINGS : "singleton _id = system"
```z

## 2. Why the model looks like this

| Decision | Reason |
|---|---|
| **References**, not embedding, between medicines, batches, suppliers and users | These entities are shared and change on their own. A batch must be queried by expiry across all medicines, which embedding would make expensive. |
| **Embedding** for `unitConversions`, POS `items[].allocations[]` and notification `readBy[]` | These are small, bounded lists that only make sense inside their parent. |
| **No stock field on `medicines`** | Available stock is computed from `batches.remainingQuantity` by aggregation (`stockLookupStages()` in `inventoryService.js`), so it can never drift out of step with the batches. |
| **Integer base units** | All quantities are whole base units (tablet, capsule, bottle...). Integer conversion factors avoid rounding errors. |
| **Snapshot fields in logs** (`userName`, `userRole`, `medicineName`, `lotNumber`) | Logs must stay readable even if the user or medicine is renamed or archived later. |
| **Append-only plugin** on `stockTransactions`, `auditLogs` and `userActivityLogs` | `plugins/appendOnly.js` throws on every update, replace and delete query and on re-saving an existing document. History cannot be changed through the application. |
| **Soft delete** (`is_archived`, `archivedAt`, `archivedBy`) on medicines and suppliers | References from past transactions stay valid. |
| **Idempotency key** (`posTransactions.requestId`, unique) | A POS that retries after a timeout cannot deduct stock twice. |
| **TTL index** on `sessions.expiresAt` | MongoDB deletes expired sessions automatically. |
| **Counters collection** | Human-readable sequential codes (MED-0001, BAT-000001, SI-000001, ADJ-000001, OR-0000001, ...). |

## 3. Data types in use

The schemas use these types: `String` (with enum, trim, length and case rules), `Number` (with min / integer validators), `Date`, `Boolean`, `ObjectId` (with `ref`), `Array` of subdocuments, `Mixed` (only for free-form before/after values in logs), and a `String` `_id` for `counters` and `settings`. Money is stored in pesos as a `Number` with two decimals. Quantities are integers.

Cross-field rules:

- In the `Batch` model:
  - `expirationDate > manufacturingDate`;
  - `manufacturingDate ≤ dateReceived`;
  - `remainingQuantity ≤ quantityReceived`.
- In the `InventoryAdjustment` model: an explanation is required when the reason is *Other*, *Lost or Missing* or *Counting Error*.
- In the `Medicine` model: no unit may appear twice in `unitConversions`.
- In `unitService.normaliseConversions`: the base unit is always present with factor 1, and every other factor must be a whole number of at least 2.
- In the service layer: a delivery whose expiry date has already passed is refused, and deductions only touch batches whose expiry is on or after tomorrow.

## 4. Collections (generated)

### `auditLogs` (model `AuditLog`)

| Field | Type | Rules |
|---|---|---|
| `user` | ObjectId | ref → User; required |
| `userName` | String | required |
| `userRole` | String | required |
| `action` | String | required; enum: ADD, EDIT, ARCHIVE, RESTORE, STOCK_IN, STOCK_OUT, DISPOSE, ADJUSTMENT_REQUEST, APPROVE_ADJUSTMENT, REJECT_ADJUSTMENT, POS_DEDUCTION |
| `medicine` | ObjectId | ref → Medicine; default null |
| `medicineName` | String | default "" |
| `batch` | ObjectId | ref → Batch; default null |
| `lotNumber` | String | default "" |
| `quantityChanged` | Number | default 0 |
| `previousQuantity` | Number | default null |
| `newQuantity` | Number | default null |
| `reason` | String | default "" |
| `referenceNo` | String | default "" |
| `details` | Mixed | default null |
| `timestamp` | Date |  |
| `_id` | ObjectId |  |

**Indexes:** `{"timestamp":-1}`, `{"medicine":1,"timestamp":-1}`, `{"batch":1,"timestamp":-1}`, `{"user":1,"timestamp":-1}`, `{"action":1,"timestamp":-1}`

### `batches` (model `Batch`)

| Field | Type | Rules |
|---|---|---|
| `batchCode` | String | required |
| `medicine` | ObjectId | ref → Medicine; required |
| `lotNumber` | String | required; max length 40; uppercase |
| `manufacturingDate` | Date |  |
| `expirationDate` | Date | required |
| `quantityReceived` | Number | required; min 1 |
| `remainingQuantity` | Number | required; min 0 |
| `supplier` | ObjectId | ref → Supplier |
| `dateReceived` | Date | required |
| `purchaseCost` | Number | min 0; default 0 |
| `unitCost` | Number | min 0; default 0 |
| `receivedUnit` | String |  |
| `receivedUnitQuantity` | Number | min 0 |
| `status` | String | enum: active, depleted, disposed; default "active" |
| `notes` | String | max length 500; default "" |
| `createdBy` | ObjectId | ref → User |
| `updatedBy` | ObjectId | ref → User |
| `_id` | ObjectId |  |
| `createdAt` | Date |  |
| `updatedAt` | Date |  |

**Indexes:** `{"batchCode":1}` unique, `{"medicine":1,"lotNumber":1}` unique, `{"medicine":1,"status":1,"expirationDate":1}`, `{"medicine":1,"status":1,"dateReceived":1}`, `{"expirationDate":1}`, `{"supplier":1}`

`createdAt` / `updatedAt` are maintained automatically.

### `counters` (model `Counter`)

| Field | Type | Rules |
|---|---|---|
| `_id` | String | required |
| `seq` | Number | default 0 |

### `inventoryAdjustments` (model `InventoryAdjustment`)

| Field | Type | Rules |
|---|---|---|
| `adjustmentCode` | String | required |
| `medicine` | ObjectId | ref → Medicine; required |
| `batch` | ObjectId | ref → Batch; required |
| `direction` | String | required; enum: increase, decrease |
| `quantity` | Number | required; min 1 |
| `unit` | String |  |
| `unitQuantity` | Number |  |
| `reason` | String | required; enum: Damaged, Expired, Counting Error, Lost or Missing, Other |
| `explanation` | String | max length 500; default "" |
| `isDisposal` | Boolean | default false |
| `status` | String | enum: pending, approved, rejected; default "pending" |
| `quantityBefore` | Number | required; min 0 |
| `quantityAfter` | Number | required; min 0 |
| `requestedBy` | ObjectId | ref → User; required |
| `reviewedBy` | ObjectId | ref → User; default null |
| `reviewedAt` | Date | default null |
| `reviewNotes` | String | max length 500; default "" |
| `transaction` | ObjectId | ref → StockTransaction; default null |
| `_id` | ObjectId |  |
| `createdAt` | Date |  |
| `updatedAt` | Date |  |

**Indexes:** `{"adjustmentCode":1}` unique, `{"status":1,"createdAt":-1}`, `{"medicine":1,"createdAt":-1}`, `{"requestedBy":1,"createdAt":-1}`

`createdAt` / `updatedAt` are maintained automatically.

### `medicines` (model `Medicine`)

| Field | Type | Rules |
|---|---|---|
| `medicineCode` | String | required |
| `name` | String | required; max length 120 |
| `genericName` | String | required; max length 120 |
| `brandName` | String | max length 120; default "" |
| `category` | String | required; enum: Analgesic, Antibiotic, Antihypertensive, Antidiabetic, Antihistamine, Antipyretic, Anti-inflammatory, Antacid / GI, Respiratory, Cardiovascular, Vitamins & Supplements, Dermatological, Antiseptic, Other |
| `dosageForm` | String | required; enum: Tablet, Capsule, Syrup, Suspension, Injection, Cream, Ointment, Drops, Inhaler, Powder, Solution, Other |
| `strength` | String | required; max length 40 |
| `manufacturer` | String | max length 120; default "" |
| `barcode` | String | max length 64 |
| `prescriptionClass` | String | required; enum: OTC, Rx, Rx-Controlled; default "OTC" |
| `baseUnit` | String | required; enum: carton, box, strip, pack, tablet, capsule, piece, bottle, vial, ampule, sachet, tube |
| `unitConversions` | Array<subdocument> |  |
| `unitConversions[].unit` | String | required; enum: carton, box, strip, pack, tablet, capsule, piece, bottle, vial, ampule, sachet, tube |
| `unitConversions[].factor` | Number | required; min 1 |
| `minimumStockLevel` | Number | required; min 0; default 0 |
| `unitPrice` | Number | min 0; default 0 |
| `description` | String | max length 1000; default "" |
| `suppliers` | Array<ObjectId> |  |
| `is_archived` | Boolean | default false |
| `archivedAt` | Date | default null |
| `archivedBy` | ObjectId | ref → User; default null |
| `createdBy` | ObjectId | ref → User |
| `updatedBy` | ObjectId | ref → User |
| `_id` | ObjectId |  |
| `createdAt` | Date |  |
| `updatedAt` | Date |  |

**Indexes:** `{"medicineCode":1}` unique, `{"barcode":1}` unique partial, `{"name":1,"strength":1,"dosageForm":1}`, `{"category":1,"is_archived":1}`, `{"name":"text","genericName":"text","brandName":"text"}`

`createdAt` / `updatedAt` are maintained automatically.

### `notifications` (model `Notification`)

| Field | Type | Rules |
|---|---|---|
| `key` | String | required |
| `type` | String | required; enum: LOW_STOCK, OUT_OF_STOCK, NEAR_EXPIRY, EXPIRED, SLOW_MOVING, PENDING_ADJUSTMENT, ADMIN_ACTIVITY |
| `severity` | String | enum: info, warning, critical; default "info" |
| `title` | String | required; max length 150 |
| `message` | String | required; max length 500 |
| `link` | String | default "" |
| `audience` | Array<String> |  |
| `medicine` | ObjectId | ref → Medicine; default null |
| `batch` | ObjectId | ref → Batch; default null |
| `readBy` | Array<ObjectId> |  |
| `isResolved` | Boolean | default false |
| `resolvedAt` | Date | default null |
| `_id` | ObjectId |  |
| `createdAt` | Date |  |
| `updatedAt` | Date |  |

**Indexes:** `{"key":1,"isResolved":1}`, `{"audience":1,"isResolved":1,"createdAt":-1}`, `{"type":1}`

`createdAt` / `updatedAt` are maintained automatically.

### `posTransactions` (model `PosTransaction`)

| Field | Type | Rules |
|---|---|---|
| `requestId` | String | required; max length 80 |
| `receiptNo` | String | required |
| `source` | String | required; enum: POS-SIMULATOR, EXTERNAL-POS, EHR |
| `status` | String | enum: completed, failed; default "completed" |
| `items` | Array<subdocument> |  |
| `items[].medicine` | ObjectId | required; ref → Medicine |
| `items[].medicineName` | String |  |
| `items[].quantity` | Number | required; min 1 |
| `items[].unit` | String |  |
| `items[].baseQuantity` | Number | required; min 1 |
| `items[].unitPrice` | Number | min 0 |
| `items[].lineTotal` | Number | min 0 |
| `items[].allocations` | Array |  |
| `totalAmount` | Number | min 0; default 0 |
| `customerName` | String | max length 120; default "" |
| `prescriptionRef` | String | max length 80; default "" |
| `processedBy` | ObjectId | ref → User; required |
| `_id` | ObjectId |  |
| `createdAt` | Date |  |
| `updatedAt` | Date |  |

**Indexes:** `{"requestId":1}` unique, `{"receiptNo":1}` unique, `{"createdAt":-1}`

`createdAt` / `updatedAt` are maintained automatically.

### `sessions` (model `Session`)

| Field | Type | Rules |
|---|---|---|
| `sid` | String | required |
| `user` | ObjectId | ref → User; required |
| `ipAddress` | String |  |
| `userAgent` | String |  |
| `lastActivityAt` | Date |  |
| `expiresAt` | Date | required |
| `revokedAt` | Date | default null |
| `revokeReason` | String | enum: logout, timeout, deactivated, password_change, admin, ; default null |
| `_id` | ObjectId |  |
| `createdAt` | Date |  |
| `updatedAt` | Date |  |

**Indexes:** `{"sid":1}` unique, `{"user":1,"revokedAt":1}`, `{"expiresAt":1}` TTL

`createdAt` / `updatedAt` are maintained automatically.

### `settings` (model `Setting`)

| Field | Type | Rules |
|---|---|---|
| `_id` | String | default "system" |
| `pharmacyName` | String | max length 120; default "Gamot Gabay Pharmacy" |
| `expiryAlertThresholds` | Array<Number> | default [90,60,30] |
| `defaultRotationMethod` | String | enum: FEFO, FIFO; default "FEFO" |
| `slowMovingDays` | Number | min 7; max 365; default 60 |
| `sessionTimeoutMinutes` | Number | min 5; max 60; default 15 |
| `maxFailedLogins` | Number | min 3; max 10; default 5 |
| `lockoutMinutes` | Number | min 1; max 1440; default 15 |
| `adminAdjustmentsAutoApprove` | Boolean | default true |
| `updatedBy` | ObjectId | ref → User; default null |
| `createdAt` | Date |  |
| `updatedAt` | Date |  |

`createdAt` / `updatedAt` are maintained automatically.

### `stockTransactions` (model `StockTransaction`)

| Field | Type | Rules |
|---|---|---|
| `referenceNo` | String | required |
| `type` | String | required; enum: STOCK_IN, STOCK_OUT, ADJUSTMENT_IN, ADJUSTMENT_OUT, DISPOSAL, POS_SALE |
| `medicine` | ObjectId | ref → Medicine; required |
| `batch` | ObjectId | ref → Batch; required |
| `supplier` | ObjectId | ref → Supplier; default null |
| `quantity` | Number | required; min 1 |
| `unit` | String |  |
| `unitQuantity` | Number |  |
| `conversionFactor` | Number | min 1 |
| `previousQuantity` | Number | required; min 0 |
| `newQuantity` | Number | required; min 0 |
| `unitCost` | Number | min 0; default 0 |
| `totalCost` | Number | min 0; default 0 |
| `rotationMethod` | String | enum: FEFO, FIFO, MANUAL, ; default null |
| `source` | String | enum: manual, pos, integration, adjustment; default "manual" |
| `externalReference` | String | default null |
| `adjustment` | ObjectId | ref → InventoryAdjustment; default null |
| `recipient` | String | max length 120; default "" |
| `remarks` | String | max length 500; default "" |
| `performedBy` | ObjectId | ref → User; required |
| `transactionDate` | Date |  |
| `_id` | ObjectId |  |
| `createdAt` | Date |  |

**Indexes:** `{"referenceNo":1}`, `{"type":1,"transactionDate":-1}`, `{"medicine":1,"transactionDate":-1}`, `{"batch":1}`, `{"supplier":1,"transactionDate":-1}`, `{"performedBy":1,"transactionDate":-1}`

`createdAt` / `updatedAt` are maintained automatically.

### `suppliers` (model `Supplier`)

| Field | Type | Rules |
|---|---|---|
| `supplierCode` | String | required |
| `name` | String | required; max length 120 |
| `contactPerson` | String | required; max length 100 |
| `phone` | String | required |
| `email` | String | required; lowercase |
| `address` | String | required; max length 300 |
| `notes` | String | max length 500; default "" |
| `is_archived` | Boolean | default false |
| `archivedAt` | Date | default null |
| `createdBy` | ObjectId | ref → User |
| `updatedBy` | ObjectId | ref → User |
| `_id` | ObjectId |  |
| `createdAt` | Date |  |
| `updatedAt` | Date |  |

**Indexes:** `{"supplierCode":1}` unique, `{"name":1}` unique (case-insensitive), `{"is_archived":1}`

`createdAt` / `updatedAt` are maintained automatically.

### `users` (model `User`)

| Field | Type | Rules |
|---|---|---|
| `fullName` | String | required; max length 100 |
| `email` | String | required; max length 120; lowercase |
| `username` | String | required; max length 30; lowercase |
| `passwordHash` | String | required; hidden (select: false) |
| `role` | String | required; enum: admin, staff, viewer; default "viewer" |
| `isActive` | Boolean | default true |
| `failedLoginAttempts` | Number | min 0; default 0 |
| `lockUntil` | Date | default null |
| `lastLoginAt` | Date |  |
| `passwordChangedAt` | Date |  |
| `mustChangePassword` | Boolean | default false |
| `createdBy` | ObjectId | ref → User; default null |
| `updatedBy` | ObjectId | ref → User; default null |
| `_id` | ObjectId |  |
| `createdAt` | Date |  |
| `updatedAt` | Date |  |

**Indexes:** `{"email":1}` unique, `{"username":1}` unique, `{"role":1,"isActive":1}`

`createdAt` / `updatedAt` are maintained automatically.

### `userActivityLogs` (model `UserActivityLog`)

| Field | Type | Rules |
|---|---|---|
| `activityCode` | String | required |
| `user` | ObjectId | ref → User; default null |
| `userName` | String | required |
| `userRole` | String | default "unknown" |
| `action` | String | required |
| `module` | String | required; enum: Authentication, Users, Medicines, Batches, Stock-In, Stock-Out, Adjustments, Suppliers, Settings, Notifications, Reports, Integrations, System |
| `description` | String | required; max length 500 |
| `targetId` | ObjectId | default null |
| `targetModel` | String | default null |
| `previousValues` | Mixed | default null |
| `newValues` | Mixed | default null |
| `status` | String | enum: success, failure; default "success" |
| `ipAddress` | String | default "" |
| `userAgent` | String | default "" |
| `timestamp` | Date |  |
| `_id` | ObjectId |  |

**Indexes:** `{"activityCode":1}` unique, `{"timestamp":-1}`, `{"user":1,"timestamp":-1}`, `{"module":1,"action":1,"timestamp":-1}`, `{"userRole":1,"timestamp":-1}`

