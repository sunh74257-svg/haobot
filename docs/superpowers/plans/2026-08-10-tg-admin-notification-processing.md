# TG Admin Notification and Dual-Entry Processing Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add multi-admin TG private-message notifications so a bound administrator can claim and complete the same verification-code order from either the web backend or an administrator Bot prototype.

**Architecture:** Add a focused pure-state module for TG administrator bindings and per-order notification records, then integrate it with the existing verification-code state machine and versioned shared prototype persistence. Keep the customer client unchanged; add a separate administrator Bot React surface that consumes the same business state as the backend and uses the same claim, complete, fail, release, and expiry functions.

**Tech Stack:** React 19, TypeScript/TSX, JavaScript ESM domain modules, Node test runner, react-test-renderer, vinext/Vite, browser-based local verification.

## Global Constraints

- This is an internal interaction prototype; do not connect a real Telegram Bot API, webhook, polling service, database, or server-side lock.
- A verification-code order remains the only business source of truth; notification rows must not duplicate mutable order status or full verification codes.
- TG User ID and backend operator must each be unique among administrator accounts.
- Only `enabled=true` and `notifyNewOrders=true` administrators receive new-order notifications.
- The first administrator to claim an unexpired `PENDING` order becomes its only handler across both entry points.
- Backend and administrator Bot must call the same domain transitions and use the same five-to-six digit code validation and required failure reason.
- Completed administrator history displays only a masked code; the full code remains visible only in the customer client result.
- Failed and expired requests never consume a package use; completion remains idempotent.
- All action labels remain present in every status; unavailable actions are disabled instead of renamed.
- Do not add new explicit `any` or disable ESLint rules.

---

## File Structure

- Create `prototype/app/tg-admin-notification-state.mjs`: administrator binding, notification fan-out, backfill, delivery retry, read state, release protection, and inbox selectors.
- Create `prototype/tests/tg-admin-notification-state.test.mjs`: pure domain coverage for binding, notification idempotency, backfill, claim protection, retry, and selectors.
- Modify `prototype/app/verification-code-order-state.mjs`: stable administrator IDs, source-aware timeline events, and explicit release transition.
- Modify `prototype/tests/verification-code-order-state.test.mjs`: cross-entry ownership, release, source timeline, and terminal idempotency coverage.
- Modify `prototype/app/prototype-state.mjs`: administrator and notification fixtures plus timed notification synchronization.
- Modify `prototype/app/telegram-client-state.mjs`: schema version 8 validation, migration, serialization, and notification creation from customer requests.
- Modify `prototype/tests/telegram-client-state.test.mjs`: version 7→8 migration, malformed v8 payloads, round-trip, and customer-request notification fan-out.
- Create `prototype/app/tg-admin-bot.tsx`: Telegram-style administrator inbox and order-processing conversation.
- Create `prototype/tests/tg-admin-bot.test.tsx`: administrator switching, claim, complete, fail, disabled actions, and backend-jump callback coverage.
- Modify `prototype/app/rental-admin.tsx`: administrator Bot view mode, exact-order focus, settings drawer, and web operator mapping.
- Modify `prototype/tests/rental-admin.test.tsx`: settings, binding protection, Bot entry, backend/Bot cross-entry processing, and exact-order focus.
- Modify `prototype/app/globals.css`: compact administrator settings and Bot-specific responsive styling.
- Modify `prototype/tests/rendered-html.test.mjs`: stable source checks for the two entry labels and new standalone component.

---

### Task 1: TG administrator bindings and notification domain

**Files:**
- Create: `prototype/app/tg-admin-notification-state.mjs`
- Create: `prototype/tests/tg-admin-notification-state.test.mjs`

**Interfaces:**
- Produces: `createTgAdminAccount(state, draft, nowIso)` returning `{ business, admin }`.
- Produces: `updateTgAdminAccount(state, adminId, patch, nowIso)` returning `{ business, admin }`.
- Produces: `removeTgAdminAccount(state, adminId)` returning `{ business }` and rejecting an administrator with an owned `PROCESSING` order.
- Produces: `ensureVerificationCodeOrderNotifications(state, orderId, nowIso)` returning `{ business, created }`.
- Produces: `backfillActiveNotificationsForAdmin(state, adminId, nowIso)` returning `{ business, created }`.
- Produces: `markTgAdminNotificationRead(state, notificationId, nowIso)` and `retryTgAdminNotification(state, notificationId, nowIso)`.
- Produces: `getTgAdminInbox(state, adminId)` sorted newest-first with derived order references.

- [ ] **Step 1: Write failing binding and uniqueness tests**

```js
test("creates a bound TG administrator with unique identities", () => {
  const state = { ...createPrototypeState(), tgAdminAccounts: [], tgAdminNotifications: [] };
  const created = createTgAdminAccount(state, {
    tgUserId: "90010001",
    username: "vast_admin",
    displayName: "Vast",
    backendOperator: "vast",
    enabled: true,
    notifyNewOrders: true,
  }, state.now);
  assert.equal(created.admin.tgUserId, "90010001");
  assert.throws(() => createTgAdminAccount(created.business, {
    ...created.admin,
    id: undefined,
    username: "duplicate",
  }, state.now), /TG User ID/);
});
```

Also assert blank identifiers are rejected, a duplicate `backendOperator` is rejected, and an account with a currently owned processing order cannot be disabled or removed.

- [ ] **Step 2: Run the new domain test and verify RED**

Run: `cd prototype && node --test tests/tg-admin-notification-state.test.mjs`

Expected: FAIL because `tg-admin-notification-state.mjs` does not exist.

- [ ] **Step 3: Implement account normalization and immutable CRUD**

Use exact account fields from the design. Trim all text fields, store `tgUserId` as a string, allocate `id` from the current maximum, reject duplicate TG User ID/backend operator, and clone only the collections being changed. Before disabling or removing, search `verificationCodeOrders` for `status === "PROCESSING" && claimedBy === String(adminId)` and throw `管理员仍有处理中订单，请先释放订单`.

- [ ] **Step 4: Add failing notification fan-out and backfill tests**

```js
test("fans one notification to each enabled notifying administrator", () => {
  const state = createPrototypeState();
  const result = ensureVerificationCodeOrderNotifications(state, 201, state.now);
  assert.deepEqual(
    result.created.map((row) => row.adminId).sort((a, b) => a - b),
    state.tgAdminAccounts
      .filter((row) => row.enabled && row.notifyNewOrders)
      .map((row) => row.id)
      .sort((a, b) => a - b),
  );
  assert.equal(
    ensureVerificationCodeOrderNotifications(result.business, 201, state.now).created.length,
    0,
  );
});
```

Cover disabled/no-notify exclusion, delivery-failure preservation, active-order-only backfill, read timestamps, retry changing `FAILED` to `DELIVERED`, and inbox newest-first ordering.

- [ ] **Step 5: Implement notification functions and selectors**

Notification rows contain only `id`, `orderId`, `adminId`, `deliveryStatus`, `readAt`, `deliveredAt`, and `updatedAt`. Enforce one row per `(orderId, adminId)`. Derive order fields in `getTgAdminInbox`; never copy a verification code or mutable order status into the notification row.

- [ ] **Step 6: Run focused tests and commit**

Run: `cd prototype && node --test tests/tg-admin-notification-state.test.mjs`

Expected: PASS.

```bash
git add prototype/app/tg-admin-notification-state.mjs prototype/tests/tg-admin-notification-state.test.mjs
git commit -m "feat: add TG administrator notification domain"
```

---

### Task 2: Stable handlers, source timeline, and order release

**Files:**
- Modify: `prototype/app/verification-code-order-state.mjs`
- Modify: `prototype/tests/verification-code-order-state.test.mjs`

**Interfaces:**
- Consumes: administrator IDs from `tgAdminAccounts`.
- Changes: `claimVerificationCodeOrder(state, orderId, adminId, nowIso, source = "WEB_ADMIN")`.
- Changes: `completeVerificationCodeOrder(state, orderId, adminId, code, nowIso, source = "WEB_ADMIN")`.
- Changes: `failVerificationCodeOrder(state, orderId, adminId, reason, nowIso, source = "WEB_ADMIN")`.
- Produces: `releaseVerificationCodeOrder(state, orderId, adminId, nowIso, source = "WEB_ADMIN")`.
- Produces: order `timeline` rows shaped `{ id, event, adminId, source, reason, createdAt }`.

- [ ] **Step 1: Write failing stable-identity and source tests**

```js
test("the same administrator can claim on web and complete in TG Bot", () => {
  const state = createPrototypeState();
  const claimed = claimVerificationCodeOrder(state, 201, 1, state.now, "WEB_ADMIN");
  const completed = completeVerificationCodeOrder(
    claimed.business,
    201,
    1,
    "729184",
    new Date(Date.parse(state.now) + 1_000).toISOString(),
    "TG_ADMIN_BOT",
  );
  assert.equal(completed.order.status, "COMPLETED");
  assert.equal(completed.order.timeline.at(-1).source, "TG_ADMIN_BOT");
});
```

Add the reverse entry direction and assert a different administrator ID cannot complete or fail the order.

- [ ] **Step 2: Write failing release and terminal idempotency tests**

Claim an order, release it as the owner, and assert it returns to `PENDING` with `claimedBy`, `handler`, and `processingAt` cleared while expiry remains unchanged. Assert a non-owner cannot release, an expired order cannot be released, and complete/fail after the first terminal transition does not add timeline or usage rows.

- [ ] **Step 3: Run verification domain tests and verify RED**

Run: `cd prototype && node --test tests/verification-code-order-state.test.mjs`

Expected: FAIL because numeric stable identities, `source`, `timeline`, and release are not implemented.

- [ ] **Step 4: Implement source-aware transitions**

Normalize `adminId` to a positive integer string for comparison, accept only `WEB_ADMIN` and `TG_ADMIN_BOT`, append exactly one timeline row per successful transition, and preserve every existing expiry, masking, quota, ownership, and idempotency rule. `releaseVerificationCodeOrder` must not extend `expiresAt`.

- [ ] **Step 5: Run focused tests and commit**

Run: `cd prototype && node --test tests/verification-code-order-state.test.mjs tests/tg-admin-notification-state.test.mjs`

Expected: PASS.

```bash
git add prototype/app/verification-code-order-state.mjs prototype/tests/verification-code-order-state.test.mjs
git commit -m "feat: unify web and TG administrator order handling"
```

---

### Task 3: Fixtures, version-8 persistence, migration, and request fan-out

**Files:**
- Modify: `prototype/app/prototype-state.mjs`
- Modify: `prototype/app/telegram-client-state.mjs`
- Modify: `prototype/tests/prototype-state.test.mjs`
- Modify: `prototype/tests/telegram-client-state.test.mjs`

**Interfaces:**
- Consumes: Task 1 notification functions and Task 2 stable handler/timeline shape.
- Produces: `business.tgAdminAccounts` and `business.tgAdminNotifications` in fresh state.
- Changes: `TELEGRAM_STATE_VERSION` from `7` to `8`.
- Changes: `startClientVerificationCodeRequest` to ensure administrator notifications after creating or reusing an active order.

- [ ] **Step 1: Write failing fixture tests**

Assert fresh state contains exactly three TG administrators: two enabled with notifications, one with notifications disabled. Assert unique TG User IDs/backend operators; fixture notifications reference existing orders/admins; notification rows never include `verificationCode` or `maskedCode`; and existing processing orders use stable administrator IDs.

- [ ] **Step 2: Write failing version 7→8 migration tests**

```js
test("migrates version 7 with TG admins and stable handlers", () => {
  const legacy = JSON.parse(serializePrototype(createPrototypeState(), createTelegramClientState()));
  legacy.version = 7;
  delete legacy.business.tgAdminAccounts;
  delete legacy.business.tgAdminNotifications;
  for (const order of legacy.business.verificationCodeOrders) delete order.timeline;
  const restored = loadPersistedPrototype(JSON.stringify(legacy));
  assert.equal(
    JSON.parse(serializePrototype(restored.business, restored.client)).version,
    8,
  );
  assert.equal(restored.business.tgAdminAccounts.length, 3);
  assert.ok(restored.business.verificationCodeOrders.every((row) => Array.isArray(row.timeline)));
});
```

Assert old `claimedBy: "vast"` maps to the preconfigured vast administrator ID. If an active legacy handler cannot be mapped, assert migration safely releases the order to `PENDING` and appends a migration timeline row.

- [ ] **Step 3: Write failing v8 validation tests**

Reject duplicate TG User IDs/backend operators, dangling notification foreign keys, duplicate `(orderId, adminId)` notification pairs, notification rows containing extra code fields, an order claimed by a missing/disabled admin, malformed source values, and client/business identities that no longer agree.

- [ ] **Step 4: Run persistence tests and verify RED**

Run: `cd prototype && node --test tests/prototype-state.test.mjs tests/telegram-client-state.test.mjs`

Expected: FAIL because version 8 and the new collections are not implemented.

- [ ] **Step 5: Add fixtures, migration, and strict validation**

Add three administrator fixtures and representative delivered/failed/read notifications. Migrate version 7 before current-state validation. Require exact notification fields and referential integrity. Update `serializePrototype` round-trip expectations. Keep every existing money, recharge, rental, verification-code timestamp, and client ownership validation unchanged.

- [ ] **Step 6: Wire customer requests to notification fan-out**

After `createVerificationCodeOrder`, call `ensureVerificationCodeOrderNotifications(result.business, result.order.id, nowIso)`. Reused active orders must only fill missing notifications, never create duplicates. Return the business state containing the notification rows and the same active code-order ID.

- [ ] **Step 7: Run focused tests and commit**

Run: `cd prototype && node --test tests/prototype-state.test.mjs tests/telegram-client-state.test.mjs tests/tg-admin-notification-state.test.mjs tests/verification-code-order-state.test.mjs`

Expected: PASS.

```bash
git add prototype/app/prototype-state.mjs prototype/app/telegram-client-state.mjs prototype/tests/prototype-state.test.mjs prototype/tests/telegram-client-state.test.mjs
git commit -m "feat: persist TG administrator notifications"
```

---

### Task 4: Backend administrator settings and shared web operator

**Files:**
- Modify: `prototype/app/rental-admin.tsx`
- Modify: `prototype/tests/rental-admin.test.tsx`
- Modify: `prototype/app/globals.css`

**Interfaces:**
- Consumes: account CRUD, backfill, retry, inbox, release, and source-aware verification transitions.
- Produces: `TgAdminSettingsDrawer` and callbacks `onOpenAdminBot(adminId)` and `onOpenCodeOrder(orderId)`.
- Produces: web operator resolution from backend operator `vast` to its bound administrator ID.

- [ ] **Step 1: Write failing toolbar and settings tests**

Render the root admin, open `号码资源管理 → 收码订单`, and assert `TG管理员设置` and `管理员Bot原型` are present. Open settings and assert exact columns/fields, three fixtures, unique validation, notification/enable switches, `编辑`, `打开私聊`, and `解除绑定` labels.

- [ ] **Step 2: Write failing binding protection and retry tests**

Use the settings form to add an administrator and assert the list updates. Toggle a manager with an owned processing order and assert the state is unchanged with `管理员仍有处理中订单，请先释放订单`. For a failed notification, click `重试通知` and assert it becomes delivered without changing the order.

- [ ] **Step 3: Write failing web stable-operator and release tests**

Claim a pending order from the web as `vast`, assert `claimedBy` equals vast's administrator ID, and assert a timeline source `WEB_ADMIN`. Release the order and assert it returns to pending. Assert `打开私聊` invokes `onOpenAdminBot` with the exact administrator ID.

- [ ] **Step 4: Run backend component tests and verify RED**

Run: `cd prototype && node --import tsx --test tests/rental-admin.test.tsx`

Expected: FAIL because settings, stable operator mapping, release, and Bot entry are missing.

- [ ] **Step 5: Implement compact settings and shared web operations**

Add a settings drawer instead of a new sidebar menu. Reuse existing drawers, switches, disabled buttons, toast, and form layout conventions. Keep `TG管理员设置` in the code-order toolbar and add `管理员Bot原型` beside the existing top-right customer-client entry. Pass numeric administrator IDs and `WEB_ADMIN` to all web transitions. Add a `释放订单` action only for the current owner of a processing order.

- [ ] **Step 6: Add responsive styling and run tests**

Add scoped classes for the administrator table, compact switches, action group, failure delivery badge, and drawer form. At 1180px keep actions readable and use local overflow rather than document overflow.

Run: `cd prototype && node --import tsx --test tests/rental-admin.test.tsx`

Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add prototype/app/rental-admin.tsx prototype/tests/rental-admin.test.tsx prototype/app/globals.css
git commit -m "feat: add TG administrator settings"
```

---

### Task 5: Telegram administrator Bot prototype and cross-entry flow

**Files:**
- Create: `prototype/app/tg-admin-bot.tsx`
- Create: `prototype/tests/tg-admin-bot.test.tsx`
- Modify: `prototype/app/rental-admin.tsx`
- Modify: `prototype/app/globals.css`
- Modify: `prototype/tests/rendered-html.test.mjs`

**Interfaces:**
- Consumes: shared `BusinessState`, `setBusinessState`, `nowIso`, selected administrator ID, notification selectors, and verification transitions.
- Produces: `TgAdminBotPrototype({ businessState, setBusinessState, nowIso, initialAdminId, onReturnAdmin, onOpenBackendOrder })`.
- Produces: root view mode `ADMIN | TELEGRAM_CUSTOMER | TELEGRAM_ADMIN` and exact-order focus when returning from Bot.

- [ ] **Step 1: Write failing administrator inbox render tests**

Render `TgAdminBotPrototype` for the first notifying administrator. Assert the title, administrator selector, order number, full phone, user/UID, rental number, package/remaining count, status, countdown, and exact action labels `领取处理`, `提交验证码`, `标记失败`, `后台查看`, and `刷新状态`.

- [ ] **Step 2: Write failing multi-admin claim tests**

Use the `vast_admin` fixture to claim a pending order. Render or switch to the second notifying administrator and assert `领取处理` remains visible but disabled and the message contains `已由 @vast_admin 领取`. Switch back to `vast_admin` and assert the code/failure inputs are enabled.

- [ ] **Step 3: Write failing complete, failure, privacy, and backend-jump tests**

Submit `729184` as the owner and assert the linked limited quota increments once, the notification message shows only `72•••4`, and source timeline is `TG_ADMIN_BOT`. Mark another owned order failed with a reason and assert quota is unchanged. Assert terminal action labels remain disabled. Click `后台查看` and assert `onOpenBackendOrder` receives the exact order ID.

- [ ] **Step 4: Run Bot tests and verify RED**

Run: `cd prototype && node --import tsx --test tests/tg-admin-bot.test.tsx`

Expected: FAIL because the component does not exist.

- [ ] **Step 5: Implement the standalone administrator Bot**

Use the existing Telegram visual primitives and CSS naming conventions without importing customer scene state. The selected administrator owns a newest-first notification inbox. Derive every message from the current order. Mark a notification read when opened. Catch domain errors and surface them as Bot reply text/toast. Use `TG_ADMIN_BOT` for every transition and never render `order.verificationCode` after completion.

- [ ] **Step 6: Integrate root view switching and exact backend focus**

Add `管理员Bot原型` beside `客户端原型`. Opening from settings preselects that administrator. `后台查看` switches to admin mode, navigates to resources/code orders, and opens the exact order drawer using an ID focus token consumed once, following the existing rental-focus pattern.

- [ ] **Step 7: Add source and integration tests**

Assert `rendered-html.test.mjs` sees both top-right labels and the standalone component import. In `rental-admin.test.tsx`, verify web claim → Bot completion and Bot claim → web completion both end once with the correct source and masked administrator history.

Run: `cd prototype && node --import tsx --test tests/tg-admin-bot.test.tsx tests/rental-admin.test.tsx && node --test tests/rendered-html.test.mjs`

Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add prototype/app/tg-admin-bot.tsx prototype/tests/tg-admin-bot.test.tsx prototype/app/rental-admin.tsx prototype/app/globals.css prototype/tests/rendered-html.test.mjs prototype/tests/rental-admin.test.tsx
git commit -m "feat: add TG administrator Bot processing"
```

---

### Task 6: Full regression, lint accounting, and browser verification

**Files:**
- Modify only files required by a demonstrated regression.

**Interfaces:**
- Consumes: all previous task deliverables.
- Produces: evidence that the shared multi-admin flow works in the real local browser without regressing the customer client.

- [ ] **Step 1: Run static and full automated verification**

Run:

```bash
cd prototype
npm run typecheck
npm test
npm run lint
```

Expected: typecheck/build/tests PASS. Record the existing repository-wide lint baseline separately; new and modified feature lines must introduce no additional lint violations or rule suppressions.

- [ ] **Step 2: Run diff hygiene checks**

Run:

```bash
git diff --check
git status --short
```

Expected: no whitespace errors and no unexplained files.

- [ ] **Step 3: Start the local prototype and verify meaningful render**

Run: `cd prototype && npm run dev -- --port 3000`

Open `http://localhost:3000/` in the supported browser verification surface. Confirm meaningful content, no framework error overlay, no application console errors, and no document-level horizontal overflow.

- [ ] **Step 4: Verify administrator binding and notification fan-out**

Restore demo data. Open `号码资源管理 → 收码订单 → TG管理员设置`; verify three administrators and their enable/notification states. From the customer client, request a code for an active rental. Return to the administrator Bot and confirm both enabled notifying administrators received exactly one order message while the no-notify administrator did not.

- [ ] **Step 5: Verify both cross-entry processing directions**

Flow A: claim on the web, open the owner in administrator Bot, submit a five-to-six digit code, return to the backend, and confirm `COMPLETED`, masked code, TG source timeline, and one quota deduction.

Flow B: create another request, claim in administrator Bot, return via `后台查看`, submit from the backend, and confirm the Bot messages update for all administrators while the customer receives the full code.

- [ ] **Step 6: Verify contention, failure, release, and protection**

Use administrator A to claim. Switch to B and confirm disabled processing actions and the owner label. Mark an owned order failed and confirm no quota deduction. Claim another order, verify disable/unbind is blocked, release it, then verify another administrator can claim it before expiry.

- [ ] **Step 7: Verify responsive widths**

At 1440×900 and 1180×820, confirm the settings drawer, administrator Bot, notification message actions, and code-order table remain usable. Document width must equal viewport width; wide tables may scroll only inside their own wrapper.

- [ ] **Step 8: Fix only evidenced regressions and rerun their focused tests**

For each browser or automated failure, add a failing test in the owning Task 1–5 test file, confirm RED, implement the minimum correction, rerun the focused command, then rerun `npm test` before completion. Do not create an empty verification commit.

- [ ] **Step 9: Commit verification fixes only when needed**

```bash
git add prototype/app/tg-admin-notification-state.mjs prototype/app/verification-code-order-state.mjs prototype/app/prototype-state.mjs prototype/app/telegram-client-state.mjs prototype/app/tg-admin-bot.tsx prototype/app/rental-admin.tsx prototype/app/globals.css prototype/tests/tg-admin-notification-state.test.mjs prototype/tests/verification-code-order-state.test.mjs prototype/tests/prototype-state.test.mjs prototype/tests/telegram-client-state.test.mjs prototype/tests/tg-admin-bot.test.tsx prototype/tests/rental-admin.test.tsx prototype/tests/rendered-html.test.mjs
git commit -m "fix: verify TG administrator processing flow"
```

---

## Completion Checklist

- [ ] Multiple TG administrator accounts can be bound with unique TG User IDs and backend operators.
- [ ] Only enabled notifying administrators receive one notification per active order.
- [ ] A newly enabled administrator receives current active orders but no terminal history backfill.
- [ ] Web and administrator Bot share one stable handler identity and one order state machine.
- [ ] First claim wins; other administrators keep disabled action labels and see the owner.
- [ ] Both web→Bot and Bot→web processing directions succeed exactly once.
- [ ] Completion sends the full code only to the customer client and masks administrator history.
- [ ] Failure, expiry, and release never deduct quota.
- [ ] Disable/unbind protection prevents orphaned processing orders.
- [ ] Version 7 data migrates safely to version 8 with strict foreign-key and uniqueness validation.
- [ ] Typecheck, build, automated tests, focused lint accounting, diff checks, and browser verification pass.
