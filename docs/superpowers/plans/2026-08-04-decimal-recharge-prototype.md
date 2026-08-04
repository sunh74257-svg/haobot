# Unique Decimal Recharge Prototype Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a shared-address USDT-TRC20 recharge prototype that assigns a unique two-decimal payable amount, supports client-side simulated payment, and exposes recharge operations and settings inside the existing backend user center.

**Architecture:** Put all recharge order rules in a pure `recharge-order-state.mjs` module and keep the single account balance in `users[].balance`. Client and backend React components consume the same persisted business state; successful confirmation atomically updates the recharge order, user balance, recharge record, and account transaction. Bump persisted state to version 3 and structurally validate required timestamps and recharge fields before restoring it.

**Tech Stack:** React 19, TypeScript/TSX, JavaScript ES modules, Node test runner, `react-test-renderer` for component-boundary interaction tests, vinext/Vite, localStorage-backed prototype state.

## Global Constraints

- This remains an internal interactive prototype; do not connect a real wallet, chain node, payment provider, or real funds.
- Use one shared demo USDT-TRC20 receiving address.
- Base recharge amounts are integers; the allocator assigns suffixes `0.01` through `0.99`.
- Credit the complete received amount, including the unique suffix.
- Allow at most one `PENDING`, `DETECTED`, or `CONFIRMING` recharge order per user.
- Default order validity is exactly 15 minutes; default amount range is `10U` to `10,000U`.
- Balance remains single-source in `users[].balance`.
- Keep sidebar navigation unchanged; add `用户账户`, `充值订单`, and `充值配置` tabs inside `用户中心`.
- Table actions are always named `查看详情`, `确认到账`, and `标记异常`; unavailable actions remain visible and disabled.
- Do not expose private keys, seed phrases, signing controls, withdrawals, or refunds.
- Preserve the current backend and Telegram visual language.

---

### Task 1: Recharge order state model and safe persistence

**Files:**
- Create: `prototype/app/recharge-order-state.mjs`
- Create: `prototype/tests/recharge-order-state.test.mjs`
- Modify: `prototype/app/prototype-state.mjs`
- Modify: `prototype/app/telegram-client-state.mjs`
- Modify: `prototype/app/user-account-state.mjs`
- Modify: `prototype/tests/telegram-client-state.test.mjs`
- Modify: `prototype/tests/user-account-state.test.mjs`

**Interfaces:**
- Produces: `ACTIVE_RECHARGE_STATUSES`, `createRechargeOrder(state, userId, baseAmount, nowIso)`, `detectRechargeOrder(state, orderId, receivedAmount, txHash, nowIso)`, `confirmRechargeOrder(state, orderId, nowIso)`, `cancelRechargeOrder(state, orderId, nowIso)`, `markRechargeOrderReview(state, orderId, reason, nowIso)`, `expireRechargeOrders(state, nowIso)`, `getRechargeOrderMetrics(state, nowIso)`, and `filterRechargeOrders(state, filters)`.
- Produces state fields: `business.rechargeSettings`, `business.rechargeOrders`, and `client.activeRechargeOrderId`.
- Consumes: `rechargeUserBalance` only when confirming a valid order; it must use the order number as the external reference and remain idempotent.

- [ ] **Step 1: Write failing tests for amount validation, suffix allocation, one-active-order behavior, and expiry**

```js
test("allocates distinct suffixes for active orders with the same base amount", () => {
  let state = createPrototypeState();
  state = createRechargeOrder(state, CLIENT_USER_ID, 100, state.now).state;
  const otherUserId = state.users.find((user) => user.userId !== CLIENT_USER_ID).userId;
  const second = createRechargeOrder(state, otherUserId, 100, state.now);

  assert.equal(second.order.baseAmount, 100);
  assert.equal(second.order.decimalSuffix, 0.02);
  assert.equal(second.order.payableAmount, 100.02);
});

test("returns the existing active order instead of creating a second one", () => {
  const first = createRechargeOrder(createPrototypeState(), CLIENT_USER_ID, 50, "2026-07-30T08:25:40Z");
  const second = createRechargeOrder(first.state, CLIENT_USER_ID, 100, "2026-07-30T08:26:40Z");
  assert.equal(second.order.id, first.order.id);
  assert.equal(second.created, false);
});
```

- [ ] **Step 2: Run the focused state tests and verify RED**

Run: `cd prototype && node --test tests/recharge-order-state.test.mjs`

Expected: FAIL because `recharge-order-state.mjs` and its exported functions do not exist.

- [ ] **Step 3: Add recharge fixtures and implement deterministic order creation**

```js
export const ACTIVE_RECHARGE_STATUSES = new Set(["PENDING", "DETECTED", "CONFIRMING"]);

export function createRechargeOrder(state, userId, baseAmount, nowIso) {
  requireRechargeBaseAmount(baseAmount, state.rechargeSettings);
  const existing = state.rechargeOrders.find(
    (order) => order.userId === userId && ACTIVE_RECHARGE_STATUSES.has(order.status),
  );
  if (existing) return { state, order: existing, created: false };

  const used = new Set(
    state.rechargeOrders
      .filter((order) => order.baseAmount === baseAmount && ACTIVE_RECHARGE_STATUSES.has(order.status))
      .map((order) => Math.round(order.decimalSuffix * 100)),
  );
  const suffixNumber = Array.from({ length: 99 }, (_, index) => index + 1)
    .find((candidate) => !used.has(candidate));
  if (!suffixNumber) throw new Error("当前充值人数较多，请稍后重试");
  // Create the immutable order and return the cloned state.
}
```

Use `Math.round((baseAmount + suffixNumber / 100) * 100) / 100` for all monetary values. Add default `rechargeSettings` and at least one historical successful order to `createPrototypeState()`.

- [ ] **Step 4: Write failing tests for detection, review, idempotent confirmation, and complete-amount crediting**

```js
test("successful confirmation credits the complete unique amount exactly once", () => {
  const created = createRechargeOrder(createPrototypeState(), CLIENT_USER_ID, 100, "2026-07-30T08:25:40Z");
  const detected = detectRechargeOrder(
    created.state,
    created.order.id,
    created.order.payableAmount,
    "0xmock-recharge-10001",
    "2026-07-30T08:26:00Z",
  );
  const first = confirmRechargeOrder(detected, created.order.id, "2026-07-30T08:26:10Z");
  const second = confirmRechargeOrder(first, created.order.id, "2026-07-30T08:26:20Z");

  assert.equal(getUserById(first, CLIENT_USER_ID).balance, 100.01);
  assert.equal(getUserById(second, CLIENT_USER_ID).balance, 100.01);
  assert.equal(second.rechargeRecords.filter((row) => row.referenceOrderId === created.order.id).length, 1);
});
```

- [ ] **Step 5: Run the focused tests and verify the new assertions fail for the intended missing behavior**

Run: `cd prototype && node --test tests/recharge-order-state.test.mjs`

Expected: creation tests PASS; detection/confirmation tests FAIL because those transitions are not implemented.

- [ ] **Step 6: Implement transition, metrics, filter, and expiry functions**

Rules to encode exactly:

```js
// detectRechargeOrder
// PENDING + exact received amount + active user -> DETECTED
// expired, frozen, or mismatched amount -> REVIEW without changing balance
// reject empty or duplicate txHash

// confirmRechargeOrder
// only DETECTED or CONFIRMING may reach SUCCESS
// call rechargeUserBalance with method "TRC20", referenceOrderId,
// txHash, order rechargeNo, and the exact received amount
// append one recharge record and one account transaction only
// repeated SUCCESS confirmation returns unchanged cloned state
```

`expireRechargeOrders` changes only overdue `PENDING` orders to `EXPIRED`. Metrics count `PENDING`, `DETECTED + CONFIRMING`, `REVIEW`, and same-UTC-day `SUCCESS` received amounts.

Extend `rechargeUserBalance` to accept `MOCK` and `TRC20`. For `TRC20`, require `rechargeNo`, `referenceOrderId`, and `txHash`; store those fields on the success recharge record and use `rechargeNo` as the ledger `referenceNo`. Preserve the existing `MOCK` caller and behavior.

- [ ] **Step 7: Add persistence-v3 RED tests for invalid dates and malformed recharge rows**

```js
test("version 3 persistence rejects invalid business and number timestamps", () => {
  const fallbackBusiness = createPrototypeState();
  const fallbackClient = createTelegramClientState();
  const invalidNow = JSON.parse(serializePrototype(fallbackBusiness, fallbackClient));
  invalidNow.business.now = "not-a-date";
  const missingNumberDate = JSON.parse(serializePrototype(fallbackBusiness, fallbackClient));
  delete missingNumberDate.business.numbers[0].createdAt;

  assert.deepEqual(loadPersistedPrototype(JSON.stringify(invalidNow), fallbackBusiness, fallbackClient).business, fallbackBusiness);
  assert.deepEqual(loadPersistedPrototype(JSON.stringify(missingNumberDate), fallbackBusiness, fallbackClient).business, fallbackBusiness);
});
```

- [ ] **Step 8: Bump persistence to version 3 and validate timestamps, settings, orders, and client reference**

Add a reusable validator:

```js
function isTimestamp(value) {
  return isNonEmptyString(value) && Number.isFinite(Date.parse(value));
}
```

Use it for `business.now`, every required `createdAt`, number `createdAt`, and required recharge order timestamps. Validate nullable timestamps with `value === null || isTimestamp(value)`. Reject a client `activeRechargeOrderId` that references no recharge order.

- [ ] **Step 9: Run Task 1 tests and verify GREEN**

Run: `cd prototype && node --test tests/recharge-order-state.test.mjs tests/telegram-client-state.test.mjs tests/user-account-state.test.mjs`

Expected: all focused tests PASS with zero failures.

- [ ] **Step 10: Commit Task 1**

```bash
git add prototype/app/recharge-order-state.mjs prototype/app/prototype-state.mjs prototype/app/telegram-client-state.mjs prototype/app/user-account-state.mjs prototype/tests/recharge-order-state.test.mjs prototype/tests/telegram-client-state.test.mjs prototype/tests/user-account-state.test.mjs
git commit -m "feat: add unique decimal recharge state"
```

---

### Task 2: Telegram client recharge flow

**Files:**
- Create: `prototype/app/telegram-recharge.tsx`
- Create: `prototype/tests/telegram-recharge.test.tsx`
- Modify: `prototype/app/telegram-client.tsx`
- Modify: `prototype/app/telegram-client-state.mjs`
- Modify: `prototype/app/telegram-personal-center.tsx`
- Modify: `prototype/tests/telegram-client-state.test.mjs`
- Modify: `prototype/package.json`
- Modify: `prototype/package-lock.json`

**Interfaces:**
- Consumes Task 1: `createRechargeOrder`, `detectRechargeOrder`, `confirmRechargeOrder`, `cancelRechargeOrder`, `expireRechargeOrders`.
- Produces React components: `RechargeAmountScene`, `RechargeOrderScene`, and `RechargeResultScene`.
- Produces client scenes: `RECHARGE`, `RECHARGE_ORDER`, and `RECHARGE_RESULT`; `client.activeRechargeOrderId` identifies the current order.

- [ ] **Step 1: Write failing client-state tests for scene navigation and current-order restoration**

```js
test("creating a recharge order opens the exact-amount scene", () => {
  const result = createClientRechargeOrder(
    createPrototypeState(),
    createTelegramClientState(),
    100,
    "2026-07-30T08:25:40Z",
  );
  assert.equal(result.client.scene, "RECHARGE_ORDER");
  assert.equal(result.client.activeRechargeOrderId, result.order.id);
  assert.equal(result.order.payableAmount, 100.01);
});
```

- [ ] **Step 2: Run the focused client-state test and verify RED**

Run: `cd prototype && node --test tests/telegram-client-state.test.mjs`

Expected: FAIL because `createClientRechargeOrder` is not exported.

- [ ] **Step 3: Add client recharge adapters and scene transitions**

Implement adapters in `telegram-client-state.mjs` that call Task 1 functions and update only the client scene/reference. Preserve `rechargeReturnScene` so returning from a rental order still goes back to the pending rental order.

- [ ] **Step 4: Add the component-test dependency and write failing component-boundary tests**

Run: `cd prototype && npm install --save-dev react-test-renderer@19.2.6 @types/react-test-renderer`

Use `globalThis.IS_REACT_ACT_ENVIRONMENT = true`, `TestRenderer.create`, and `act` to render the real component before invoking its controls.

```tsx
test("preset amount callback creates the displayed exact recharge amount", async () => {
  const calls: number[] = [];
  let renderer: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(<RechargeAmountScene
      balance={0}
      frozen={false}
      settings={createPrototypeState().rechargeSettings}
      onCreate={(amount) => calls.push(amount)}
      onBack={() => {}}
    />);
  });
  await act(async () => findButtonByText(renderer.root, "100U").props.onClick());
  assert.deepEqual(calls, [100]);
});
```

Also assert that `RechargeOrderScene` renders the shared address, `100.01 USDT`, copy callbacks, countdown text, and disabled confirmation actions after success.

- [ ] **Step 5: Run the new component tests and verify RED**

Run: `cd prototype && node --import tsx --test tests/telegram-recharge.test.tsx`

Expected: FAIL because the recharge scene components do not exist.

- [ ] **Step 6: Implement focused recharge scene components**

`RechargeAmountScene` owns only the custom amount input state and calls `onCreate(integerAmount)`. `RechargeOrderScene` receives a complete order object and callbacks; it never mutates business state. Render the exact amount as the primary value and include this copy verbatim: `请单笔转入完整金额，实际到账金额将全部计入余额。`

- [ ] **Step 7: Wire the scenes into TelegramClientPrototype**

Replace the old immediate `rechargeClientBalance` behavior. The existing quick amounts now create an order. “模拟到账” must generate a stable mock hash from the order number, run detection, then confirmation through functional `setBusinessState` updates. Show success and return-to-personal-center actions without duplicating balance in client state.

- [ ] **Step 8: Change personal-center recharge history to show all recharge orders**

Map order states to Chinese labels and render order number, exact amount, actual received amount, network, transaction hash summary, and time. Successful totals continue to come from `rechargeRecords`, not all orders.

- [ ] **Step 9: Run Task 2 tests and verify GREEN**

Run: `cd prototype && node --import tsx --test tests/telegram-recharge.test.tsx tests/telegram-personal-center.test.tsx tests/telegram-client-state.test.mjs`

Expected: all Task 2 focused tests PASS.

- [ ] **Step 10: Commit Task 2**

```bash
git add prototype/app/telegram-recharge.tsx prototype/app/telegram-client.tsx prototype/app/telegram-client-state.mjs prototype/app/telegram-personal-center.tsx prototype/tests/telegram-recharge.test.tsx prototype/tests/telegram-client-state.test.mjs prototype/package.json prototype/package-lock.json
git commit -m "feat: add client decimal recharge flow"
```

---

### Task 3: Backend recharge orders and settings tabs

**Files:**
- Create: `prototype/app/recharge-admin.tsx`
- Create: `prototype/tests/recharge-admin.test.tsx`
- Modify: `prototype/app/user-admin.tsx`
- Modify: `prototype/tests/user-admin.test.tsx`

**Interfaces:**
- Consumes Task 1: recharge metrics, filters, confirmation, review, and shared settings/state.
- Produces: `RechargeOrdersPanel` and `RechargeSettingsPanel`.
- `UserAdminPage` remains the default export consumed by `rental-admin.tsx`, but now owns an internal `account | orders | settings` tab state.

- [ ] **Step 1: Write a failing real-render test**

Reuse the Task 2 `react-test-renderer` setup with `globalThis.IS_REACT_ACT_ENVIRONMENT = true`, `TestRenderer.create`, and `act`. Write a test that renders `UserAdminPage`, clicks the real `充值订单` tab, and expects table actions named `查看详情`, `确认到账`, and `标记异常`.

- [ ] **Step 2: Run the component test and verify RED**

Run: `cd prototype && node --import tsx --test tests/recharge-admin.test.tsx`

Expected: FAIL because the tabs and recharge panels are missing.

- [ ] **Step 3: Implement internal user-center tabs and recharge order list**

Add tab buttons with `aria-label="用户中心页面"` and `aria-pressed`. `RechargeOrdersPanel` renders four metrics, controlled filters, pagination, and stable action buttons. It receives state and functional `setState`; it does not keep a second business-state copy.

- [ ] **Step 4: Add failing tests for action availability and confirmation through the rendered component**

```tsx
test("confirming a detected order through the rendered backend credits it once", async () => {
  // Render UserAdminPage with a DETECTED order and a state-capturing functional setState.
  // Click 充值订单, then the enabled 确认到账 button.
  assert.equal(getUserById(latestState, CLIENT_USER_ID).balance, order.payableAmount);
  assert.equal(latestState.rechargeOrders.find((row) => row.id === order.id).status, "SUCCESS");
  assert.equal(latestState.rechargeRecords.filter((row) => row.referenceOrderId === order.id).length, 1);
});
```

Assert in the same test suite that a `SUCCESS` row still shows both action names but with `disabled === true`.

- [ ] **Step 5: Run the action tests and verify RED for missing handlers**

Run: `cd prototype && node --import tsx --test tests/recharge-admin.test.tsx`

Expected: tab rendering tests PASS; confirmation tests FAIL until handlers are wired.

- [ ] **Step 6: Implement order detail, confirm, and review interactions**

Use functional setters for every business mutation. Confirmation calls `confirmRechargeOrder`; review opens a reason dialog, rejects blank reasons, and calls `markRechargeOrderReview`. The detail drawer shows amount split, address, status timeline, hash, confirmations, and exception reason.

- [ ] **Step 7: Write failing settings-form interaction tests**

Render the real settings tab, change address, minimum, maximum, validity minutes, confirmation count, and auto-credit switch; click `保存配置`; assert that the functional setter preserves an independently changed `state.now` while updating settings.

- [ ] **Step 8: Implement the recharge settings form and validation**

Reject an empty address, non-integer limits, `minAmount < 1`, `maxAmount <= minAmount`, validity outside `1..1440`, and confirmations outside `1..100`. Keep decimal precision visibly fixed at `2` and disabled. Show one success toast after saving.

- [ ] **Step 9: Add real-render regression tests for the existing balance dialog and freeze control**

In `user-admin.test.tsx`, render `UserAdminPage`, click the first row’s `调整余额`, fill amount and reason through the rendered inputs, confirm, and assert the balance changes. Render an active user, click the real `账户冻结状态` switch, confirm through the dialog, and assert the user becomes `FROZEN`. These tests close the previous component-boundary coverage gap.

- [ ] **Step 10: Run Task 3 tests and verify GREEN**

Run: `cd prototype && node --import tsx --test tests/recharge-admin.test.tsx tests/user-admin.test.tsx`

Expected: all backend component interaction tests PASS without React act warnings.

- [ ] **Step 11: Commit Task 3**

```bash
git add prototype/app/recharge-admin.tsx prototype/app/user-admin.tsx prototype/tests/recharge-admin.test.tsx prototype/tests/user-admin.test.tsx
git commit -m "feat: add backend recharge management"
```

---

### Task 4: Styling, integration, and full acceptance

**Files:**
- Modify: `prototype/app/globals.css`
- Modify: `prototype/tests/rendered-html.test.mjs`
- Modify: `prototype/tests/recharge-order-state.test.mjs`
- Modify: `prototype/tests/telegram-recharge.test.tsx`
- Modify: `prototype/tests/recharge-admin.test.tsx`

**Interfaces:**
- Consumes all Task 1–3 components and state functions.
- Produces the final same-address interactive demo at `http://localhost:3000/`.

- [ ] **Step 1: Add failing acceptance assertions for the complete prototype surface**

```js
for (const label of [
  "充值订单",
  "充值配置",
  "复制金额",
  "刷新到账",
  "确认到账",
  "标记异常",
]) {
  assert.match(sourceBundle, new RegExp(label));
}
```

Add an integration state test that creates `100.01U`, detects it, confirms it from the backend function, and asserts matching order, user balance, recharge record, and ledger amounts.

- [ ] **Step 2: Run the integration and rendered tests and verify any missing surface fails**

Run: `cd prototype && node --import tsx --test tests/rendered-html.test.mjs tests/recharge-order-state.test.mjs tests/telegram-recharge.test.tsx tests/recharge-admin.test.tsx`

Expected: FAIL only for labels or integration behavior not yet exposed by Tasks 1–3.

- [ ] **Step 3: Add responsive styles and missing accessibility labels**

Style the user-center tabs, recharge metric cards, exact-amount card, countdown, settings form, detail timeline, status chips, disabled text actions, and mobile client layout. Keep existing breakpoints and avoid global element selectors that would affect number/rental tables.

- [ ] **Step 4: Run focused tests, strict typecheck, and targeted lint**

Run:

```bash
cd prototype
npm run typecheck
node --import tsx --test tests/recharge-order-state.test.mjs tests/telegram-client-state.test.mjs tests/telegram-recharge.test.tsx tests/recharge-admin.test.tsx tests/user-admin.test.tsx
npx eslint app/recharge-order-state.mjs app/telegram-recharge.tsx app/recharge-admin.tsx app/telegram-client-state.mjs app/user-admin.tsx tests/recharge-order-state.test.mjs tests/telegram-recharge.test.tsx tests/recharge-admin.test.tsx tests/user-admin.test.tsx
```

Expected: every command exits 0 with no new warnings.

- [ ] **Step 5: Run the full verification gate**

Run: `cd prototype && npm test`

Expected: typecheck PASS, production build PASS, and all tests PASS with zero failures.

- [ ] **Step 6: Perform live browser acceptance at the same local URL**

Verify these exact scenarios:

1. Client creates a `100.01U` recharge order and displays address, exact amount, and countdown.
2. Client simulated arrival increases balance by `100.01U` and creates matching order/history/ledger entries.
3. Backend `用户中心 → 充值订单` shows the same order and disabled actions after success.
4. Backend creates or uses a detected order and confirms it once; a second confirmation is disabled and does not change balance.
5. Backend `充值配置` saves a changed demo address and the client displays it on the next order.
6. Frozen user cannot create a recharge order; an already-detected late/frozen payment becomes `REVIEW`.

- [ ] **Step 7: Check repository hygiene and commit Task 4**

Run: `git diff --check && git status --short`

Expected: no whitespace errors and only intended Task 4 files modified.

```bash
git add prototype/app/globals.css prototype/tests/rendered-html.test.mjs prototype/tests/recharge-order-state.test.mjs prototype/tests/telegram-recharge.test.tsx prototype/tests/recharge-admin.test.tsx
git commit -m "test: verify decimal recharge prototype"
```
