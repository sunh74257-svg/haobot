# Rental Admin Usability Optimization Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the current rental admin prototype into a consistent, continuously demoable interface with real time-based state transitions, functional filters/import/pagination, dynamic summaries, and guarded rental operations.

**Architecture:** Keep domain behavior in `prototype-state.mjs` as pure functions that accept explicit state and time values. Keep React components responsible for local form state, rendering, and dispatching domain actions. Reuse the existing fixture-backed in-memory state and preserve the three-menu information architecture.

**Tech Stack:** React 19, TypeScript/TSX, vinext, Node test runner, CSS.

## Global Constraints

- The artifact remains a pure front-end prototype; no Java backend, database, Redis, or real payment integration.
- Keep only 租赁概览, 号码资源管理, and 租赁管理.
- Background manual extensions and upgrades are free administrative adjustments.
- Early termination does not automatically refund.
- Use test-first development for every domain behavior change.

---

### Task 1: Time-Derived State and Dynamic Metrics

**Files:**
- Modify: `prototype/app/prototype-state.mjs`
- Modify: `prototype/tests/prototype-state.test.mjs`

**Interfaces:**
- Produces: `getRemainingSeconds(expiresAt, nowIso)`, `getDaysLeft(endsAt, nowIso)`, `synchronizeTimedState(state, nowIso)`, and `getOverviewMetrics(state, nowIso)`.
- Consumes: the existing number and rental fixture shapes.

- [ ] **Step 1: Write failing tests**

Add tests that assert:

```js
assert.equal(getRemainingSeconds("2026-07-31T08:10:00Z", "2026-07-31T08:09:20Z"), 40);
assert.equal(getDaysLeft("2026-08-01T08:00:00Z", "2026-07-31T08:00:00Z"), 1);

const expiredOrderState = synchronizeTimedState(createPrototypeState(), "2026-07-31T08:40:00Z");
assert.equal(expiredOrderState.rentals.find((item) => item.id === 102).rentalStatus, "EXPIRED");
assert.equal(expiredOrderState.numbers.find((item) => item.id === 2).status, "AVAILABLE");

const metrics = getOverviewMetrics(createPrototypeState(), "2026-07-30T08:25:40Z");
assert.equal(metrics.availableNumbers, 11);
assert.equal(metrics.statusCounts.AVAILABLE, 11);
```

- [ ] **Step 2: Run the state tests and verify RED**

Run: `node --test tests/prototype-state.test.mjs`

Expected: FAIL because the four exported helpers do not exist.

- [ ] **Step 3: Implement the pure time and metric helpers**

Implement:

```js
export function getRemainingSeconds(expiresAt, nowIso) {
  return Math.max(0, Math.ceil((Date.parse(expiresAt) - Date.parse(nowIso)) / 1000));
}

export function getDaysLeft(endsAt, nowIso) {
  return Math.max(0, Math.ceil((Date.parse(endsAt) - Date.parse(nowIso)) / 86_400_000));
}
```

`synchronizeTimedState` must clone state, expire only matching locked orders/rentals, and clear number binding fields only when `number.rentalId === rental.id`.

`getOverviewMetrics` must calculate all counts from state and only count paid records created on the same UTC date as `nowIso` for `todayRevenue`.

- [ ] **Step 4: Run the state tests and verify GREEN**

Run: `node --test tests/prototype-state.test.mjs`

Expected: PASS.

### Task 2: Validation, Import, Filtering, and Pagination

**Files:**
- Modify: `prototype/app/prototype-state.mjs`
- Modify: `prototype/tests/prototype-state.test.mjs`

**Interfaces:**
- Produces: `deriveNumberCategory(phoneNumber)`, `validateNumberDraft(draft, numbers, editingId)`, `buildImportedNumbers(content, numbers, nextId, createdAt)`, `filterRentals(rentals, numbers, filters)`, and `paginateRows(rows, page, pageSize)`.

- [ ] **Step 1: Write failing tests**

Add assertions for:

```js
assert.equal(deriveNumberCategory("+888 0286 5317"), "NO_FOUR");
assert.equal(deriveNumberCategory("+888 0576 3924"), "HAS_FOUR");
assert.equal(validateNumberDraft(validDraft, numbers, null).errors.phoneNumber, "号码已存在");

const importResult = buildImportedNumbers("+888 0123 5678\ninvalid\n+888 0576 3924", numbers, 19, nowIso);
assert.equal(importResult.created.length, 1);
assert.equal(importResult.invalid.length, 1);
assert.equal(importResult.duplicates.length, 1);

assert.equal(filterRentals(rentals, numbers, { packageMode: "UNLIMITED" }).every((item) => item.packageMode === "UNLIMITED"), true);
assert.deepEqual(paginateRows([1, 2, 3, 4], 2, 2), { rows: [3, 4], page: 2, pageSize: 2, total: 4, totalPages: 2 });
```

- [ ] **Step 2: Run the state tests and verify RED**

Run: `node --test tests/prototype-state.test.mjs`

Expected: FAIL because the new exports do not exist.

- [ ] **Step 3: Implement the helpers**

Validation must reject duplicate numbers, invalid format, non-integer priority below one, and negative prices. Import must deduplicate against existing numbers and repeated lines in the same input. Rental filtering must apply tab, keyword, package mode, and payment method together.

- [ ] **Step 4: Run the state tests and verify GREEN**

Run: `node --test tests/prototype-state.test.mjs`

Expected: PASS.

### Task 3: Rental Action Guardrails

**Files:**
- Modify: `prototype/app/prototype-state.mjs`
- Modify: `prototype/tests/prototype-state.test.mjs`

**Interfaces:**
- Consumes: `applyRentalAction(state, rentalId, payload)`.
- Produces: guarded behavior for `RENEW`, `ADJUST_USAGE`, `UPGRADE_UNLIMITED`, and `TERMINATE`.

- [ ] **Step 1: Write failing tests**

Add tests proving:

```js
assert.throws(
  () => applyRentalAction(state, unlimitedRentalId, { type: "ADJUST_USAGE", usageDelta: 1, reason: "test" }),
  /无限次套餐不能调整次数/,
);

const renewed = applyRentalAction(state, limitedRentalId, { type: "RENEW", durationDays: 30, reason: "test" });
assert.equal(renewed.rentals.find((item) => item.id === limitedRentalId).totalUsageCount, previousTotal + 2);
```

Also assert that confirmation of an expired pending order is rejected and termination records a “不自动退款” summary.

- [ ] **Step 2: Run the state tests and verify RED**

Run: `node --test tests/prototype-state.test.mjs`

Expected: FAIL on unlimited adjustment and renewal quota behavior.

- [ ] **Step 3: Implement guarded actions**

- Require `PENDING_PAYMENT` and `expiresAt > nowIso` for confirmation.
- Allow renewal only for `ACTIVE` and `QUOTA_USED`.
- Increase limited quota by 2/4/6 for 30/60/90 days.
- Reject usage adjustments for unlimited rentals.
- Label upgrade as a free admin adjustment in the action record.
- Label termination as not automatically refunded.

- [ ] **Step 4: Run the state tests and verify GREEN**

Run: `node --test tests/prototype-state.test.mjs`

Expected: PASS.

### Task 4: Clock, Overview, Refresh, and Real Pagination UI

**Files:**
- Modify: `prototype/app/rental-admin.tsx`
- Modify: `prototype/app/globals.css`
- Modify: `prototype/tests/rendered-html.test.mjs`

**Interfaces:**
- Consumes: time helpers, `synchronizeTimedState`, `getOverviewMetrics`, and `paginateRows`.

- [ ] **Step 1: Add failing rendered-source assertions**

Assert that the UI source contains:

```js
assert.match(source, /synchronizeTimedState/);
assert.match(source, /恢复演示数据/);
assert.match(source, /pageSize/);
```

and no longer contains hard-coded donut values or `08:20`.

- [ ] **Step 2: Run rendered tests and verify RED**

Run: `node --test tests/rendered-html.test.mjs`

Expected: FAIL on missing synchronization and remaining hard-coded values.

- [ ] **Step 3: Implement the UI**

- Store `nowIso` in the root component and synchronize state each second.
- Make refresh replace state with `createPrototypeState()` and reset the clock.
- Pass `nowIso` into overview, numbers, and rentals.
- Render dynamic overview metrics and status distribution.
- Replace the pagination stub with controlled `page` and `pageSize` props.

- [ ] **Step 4: Run rendered tests and build**

Run: `npm run build && node --test tests/rendered-html.test.mjs`

Expected: PASS.

### Task 5: Number Pool UX

**Files:**
- Modify: `prototype/app/rental-admin.tsx`
- Modify: `prototype/app/globals.css`
- Modify: `prototype/tests/rendered-html.test.mjs`

**Interfaces:**
- Consumes: number validation, import, category derivation, and pagination helpers.

- [ ] **Step 1: Add failing rendered-source assertions**

Assert the UI includes “根据号码自动识别”, “查看待支付订单”, and an import confirmation callback, and that category is not an editable select in `NumberDialog`.

- [ ] **Step 2: Run rendered tests and verify RED**

Run: `node --test tests/rendered-html.test.mjs`

Expected: FAIL.

- [ ] **Step 3: Implement number UX**

- Pass existing numbers to `NumberDialog`.
- Make category derived and read-only.
- Disable phone identity changes for rented numbers.
- Show duplicate and price errors.
- Make import confirmation append valid records.
- Restrict actions by number status.
- Apply controlled pagination.

- [ ] **Step 4: Run rendered tests and verify GREEN**

Run: `node --test tests/rendered-html.test.mjs`

Expected: PASS.

### Task 6: Package Configuration UX

**Files:**
- Modify: `prototype/app/rental-admin.tsx`
- Modify: `prototype/app/globals.css`
- Modify: `prototype/tests/rendered-html.test.mjs`

**Interfaces:**
- Consumes: priority sorting and package state.

- [ ] **Step 1: Add failing rendered-source assertions**

Assert the UI includes package sort editing, number status filtering, “查看号码”, and accessible enable/disable labels.

- [ ] **Step 2: Run rendered tests and verify RED**

Run: `node --test tests/rendered-html.test.mjs`

Expected: FAIL.

- [ ] **Step 3: Implement package UX**

- Calculate summary counts dynamically.
- Sort package rows by `sort`, then `id`.
- Sort selectable numbers by priority.
- Display number status and default to configurable statuses.
- Add package sort to the form.
- Validate name, count, prices, and scope.
- Add a read-only number detail modal.
- Add accessible names to switches.

- [ ] **Step 4: Run rendered tests and verify GREEN**

Run: `node --test tests/rendered-html.test.mjs`

Expected: PASS.

### Task 7: Rental Filters and Safe Manual Actions

**Files:**
- Modify: `prototype/app/rental-admin.tsx`
- Modify: `prototype/app/globals.css`
- Modify: `prototype/tests/rendered-html.test.mjs`

**Interfaces:**
- Consumes: `filterRentals`, `paginateRows`, `getRemainingSeconds`, and guarded `applyRentalAction`.

- [ ] **Step 1: Add failing rendered-source assertions**

Assert that the source includes controlled package and payment filters, the copy “后台免费调整”, and “不自动退款”, and no longer includes “自定义列”.

- [ ] **Step 2: Run rendered tests and verify RED**

Run: `node --test tests/rendered-html.test.mjs`

Expected: FAIL.

- [ ] **Step 3: Implement rental UX**

- Separate draft filters from applied filters.
- Filter by mode and payment method.
- Reset all filter values.
- Render real pending countdown.
- Hide usage adjustment for unlimited rentals.
- Rename renewal/upgrade actions as free admin adjustments.
- Add non-refund warnings.
- Use package name snapshots.
- Apply real pagination.

- [ ] **Step 4: Run rendered tests and verify GREEN**

Run: `node --test tests/rendered-html.test.mjs`

Expected: PASS.

### Task 8: Final Verification

**Files:**
- Verify all modified prototype and test files.

**Interfaces:**
- Consumes: all previous tasks.

- [ ] **Step 1: Run full verification**

Run:

```bash
npm test
git diff --check
```

Expected: build succeeds, all tests pass, and no whitespace errors are reported.

- [ ] **Step 2: Confirm local server**

Run: `curl -I http://localhost:3000/`

Expected: `HTTP/1.1 200 OK`.

- [ ] **Step 3: Commit**

```bash
git add prototype docs/superpowers
git commit -m "feat: improve rental admin prototype usability"
```
