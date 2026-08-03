# Personal Center and User Admin Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a Telegram Bot personal center and a matching backend user center whose profile, balance, recharge, ledger, asset history, rental, adjustment, and freeze interactions share one local Mock data source.

**Architecture:** Extend the existing business prototype state with users and immutable financial records, and move balance ownership out of the client-only state. Keep pure account mutations in a new `user-account-state.mjs`, render client scenes from a focused `telegram-personal-center.tsx`, and render the admin page from a focused `user-admin.tsx`; the existing shell files only coordinate navigation and shared state.

**Tech Stack:** React 19, TypeScript JSX, JavaScript state modules, lucide-react, CSS, Node test runner, vinext/Vite.

## Global Constraints

- This is a local interactive prototype only; do not add real Telegram, payment, blockchain, or backend integrations.
- Anonymous-number and username purchases are history-only; do not add purchase flows.
- Keep one backend sidebar menu named `用户中心`; do not split recharge or ledger into new menus.
- Balance adjustments require a positive amount and non-empty reason; deductions cannot produce a negative balance.
- Every recharge, balance payment, admin credit, and admin debit creates an immutable account transaction.
- Frozen accounts can read history but cannot recharge or pay by balance; freezing does not cancel orders or release numbers.
- Preserve the existing admin visual language and Telegram chat-scene interaction model.

---

## File Structure

- Create `prototype/app/user-account-state.mjs`: user fixtures, shared account selectors, filters, metrics, recharge/payment/admin adjustment mutations, and freeze mutation.
- Create `prototype/app/telegram-chat-ui.tsx`: reusable Bot message and inline keyboard primitives shared by Telegram scenes.
- Create `prototype/app/telegram-personal-center.tsx`: personal-center, asset-history, recharge-history, and account-ledger Bot scenes.
- Create `prototype/app/admin-ui.tsx`: reusable backend pagination component.
- Create `prototype/app/user-admin.tsx`: backend user list, statistics, detail drawer, balance adjustment dialog, and freeze control.
- Modify `prototype/app/prototype-state.mjs`: compose user/account fixtures into the business state.
- Modify `prototype/app/telegram-client-state.mjs`: persistence version migration and shared-business balance mutations.
- Modify `prototype/app/telegram-client.tsx`: personal-center navigation, contextual recharge return, and shared balance reads.
- Modify `prototype/app/rental-admin.tsx`: add the `users` page and render `UserAdminPage`.
- Modify `prototype/app/globals.css`: style the new client records and backend user center.
- Create `prototype/tests/user-account-state.test.mjs`: pure shared-account behavior tests.
- Modify `prototype/tests/telegram-client-state.test.mjs`: persistence and client payment/recharge integration tests.
- Modify `prototype/tests/rendered-html.test.mjs`: client and backend structural acceptance tests.

---

### Task 1: Shared User and Account State

**Files:**
- Create: `prototype/app/user-account-state.mjs`
- Modify: `prototype/app/prototype-state.mjs`
- Create: `prototype/tests/user-account-state.test.mjs`

**Interfaces:**
- Produces: `CLIENT_USER_ID = "TG88800001"`.
- Produces: `createUserAccountFixtures(rentals): { users, rechargeRecords, accountTransactions, assetPurchaseRecords }`.
- Produces: `getUserById(state, userId)`, `filterUsers(state, filters)`, `getUserCenterMetrics(state, nowIso)`, and `getUserDetail(state, userId)`.
- Produces: `rechargeUserBalance(state, userId, input)`, `chargeUserBalance(state, userId, input)`, `adjustUserBalance(state, userId, input)`, and `setUserFrozen(state, userId, frozen, nowIso)`; every mutation returns a cloned complete business state.

- [ ] **Step 1: Write failing fixture and selector tests**

Create `prototype/tests/user-account-state.test.mjs` with focused assertions:

```js
import assert from "node:assert/strict";
import test from "node:test";
import { createPrototypeState } from "../app/prototype-state.mjs";
import {
  CLIENT_USER_ID,
  filterUsers,
  getUserCenterMetrics,
  getUserDetail,
} from "../app/user-account-state.mjs";

test("prototype state exposes one shared account for the demo client", () => {
  const state = createPrototypeState();
  const user = state.users.find((item) => item.userId === CLIENT_USER_ID);
  assert.equal(user.userName, "telegram_demo");
  assert.equal(typeof user.balance, "number");
  assert.ok(state.rechargeRecords.every((item) => item.userId));
  assert.ok(state.accountTransactions.every((item) => item.userId));
});

test("user filters combine keyword and status", () => {
  const state = createPrototypeState();
  assert.deepEqual(
    filterUsers(state, { keyword: "TG88800001", status: "ACTIVE" })
      .map((item) => item.userId),
    [CLIENT_USER_ID],
  );
});

test("user detail and metrics derive related records and rentals", () => {
  const state = createPrototypeState();
  const detail = getUserDetail(state, CLIENT_USER_ID);
  const metrics = getUserCenterMetrics(state, state.now);
  assert.equal(detail.user.userId, CLIENT_USER_ID);
  assert.ok(Array.isArray(detail.assetPurchases));
  assert.equal(metrics.totalUsers, state.users.length);
});
```

- [ ] **Step 2: Run the new test and verify RED**

Run: `node --test tests/user-account-state.test.mjs`

Expected: FAIL because `user-account-state.mjs` and `state.users` do not exist.

- [ ] **Step 3: Implement fixtures and read selectors**

Create `prototype/app/user-account-state.mjs` with the fixed current identity, users derived from rental fixtures, and explicit demo history:

```js
export const CLIENT_USER_ID = "TG88800001";

export function createUserAccountFixtures(rentals) {
  const rentalUsers = [...new Map(
    rentals.map((rental) => [
      rental.userId,
      {
        userId: rental.userId,
        userName: rental.userName,
        balance: 0,
        status: "ACTIVE",
        registeredAt: rental.createdAt,
        lastActiveAt: rental.createdAt,
      },
    ]),
  ).values()];
  return structuredClone({
    users: [
      {
        userId: CLIENT_USER_ID,
        userName: "telegram_demo",
        balance: 0,
        status: "ACTIVE",
        registeredAt: "2026-07-01T08:00:00Z",
        lastActiveAt: "2026-07-30T08:25:40Z",
      },
      ...rentalUsers,
    ],
    rechargeRecords: [],
    accountTransactions: [],
    assetPurchaseRecords: [
      {
        id: 1,
        userId: CLIENT_USER_ID,
        assetType: "ANONYMOUS_NUMBER",
        assetValue: "+888 0618 2209",
        orderNo: "GYASSET202607120001",
        amount: 28,
        status: "COMPLETED",
        createdAt: "2026-07-12T09:30:00Z",
      },
    ],
  });
}
```

Add selectors that sort records newest-first and derive active rental count and total recharge from shared state. Import `createUserAccountFixtures` in `prototype-state.mjs`, first create the package-enriched rental array, call `createUserAccountFixtures(rentals)`, and spread its four arrays into `createPrototypeState()`.

- [ ] **Step 4: Run selector tests and verify GREEN**

Run: `node --test tests/user-account-state.test.mjs`

Expected: PASS for fixture, filter, detail, and metric tests.

- [ ] **Step 5: Write failing account mutation tests**

Append tests covering immutable admin credit/debit, negative-balance rejection, recharge ledger creation, payment ledger creation, and frozen accounts:

```js
test("admin adjustment updates balance and appends an immutable ledger row", () => {
  const state = createPrototypeState();
  const result = adjustUserBalance(state, CLIENT_USER_ID, {
    direction: "CREDIT",
    amount: 25,
    reason: "补偿测试",
    operator: "vast",
    nowIso: state.now,
  });
  assert.equal(getUserById(state, CLIENT_USER_ID).balance, 0);
  assert.equal(getUserById(result, CLIENT_USER_ID).balance, 25);
  assert.equal(result.accountTransactions.at(-1).type, "ADMIN_CREDIT");
});

test("frozen users cannot recharge or pay by balance", () => {
  const frozen = setUserFrozen(
    createPrototypeState(), CLIENT_USER_ID, true, "2026-07-30T09:00:00Z",
  );
  assert.throws(
    () => rechargeUserBalance(frozen, CLIENT_USER_ID, {
      amount: 10, method: "MOCK", nowIso: frozen.now,
    }),
    /账户已冻结/,
  );
});
```

- [ ] **Step 6: Run mutation tests and verify RED**

Run: `node --test tests/user-account-state.test.mjs`

Expected: FAIL because mutation exports are not implemented.

- [ ] **Step 7: Implement shared account mutations**

Implement a private `appendTransaction` helper and the public mutations. Use this exact input shape:

```js
adjustUserBalance(state, userId, {
  direction: "CREDIT" | "DEBIT",
  amount: number,
  reason: string,
  operator: string,
  nowIso: string,
})

rechargeUserBalance(state, userId, {
  amount: number,
  method: "MOCK",
  nowIso: string,
})

chargeUserBalance(state, userId, {
  amount: number,
  referenceNo: string,
  nowIso: string,
})
```

Transaction rows must include `id`, `userId`, `type`, signed `amount`, `beforeBalance`, `afterBalance`, `reason`, `operator`, `referenceNo`, and `createdAt`. Recharge also appends a recharge row with `rechargeNo`, `amount`, `method`, `status: "SUCCESS"`, and `createdAt`.

- [ ] **Step 8: Run state tests and commit**

Run: `node --test tests/user-account-state.test.mjs tests/prototype-state.test.mjs`

Expected: PASS.

```bash
git add prototype/app/user-account-state.mjs prototype/app/prototype-state.mjs prototype/tests/user-account-state.test.mjs
git commit -m "feat: add shared user account state"
```

---

### Task 2: Move Client Recharge and Balance Payment to Shared State

**Files:**
- Modify: `prototype/app/telegram-client-state.mjs`
- Modify: `prototype/app/telegram-client.tsx`
- Modify: `prototype/tests/telegram-client-state.test.mjs`

**Interfaces:**
- Consumes: `CLIENT_USER_ID`, `getUserById`, `rechargeUserBalance`, and `chargeUserBalance` from Task 1.
- Changes: `rechargeClientBalance(businessState, amount, nowIso)` returns a complete business state.
- Changes: `completeClientPayment(...)` returns `{ business, client, order }` while reading and charging the shared user balance.
- Produces: client navigation state `rechargeReturnScene: "PERSONAL_CENTER" | "ORDER_PENDING"`.

- [ ] **Step 1: Update tests to describe the new balance owner**

Replace client-only balance assertions with shared-user assertions:

```js
test("client state starts at home without a duplicate balance", () => {
  const client = createTelegramClientState();
  assert.equal(client.scene, "HOME");
  assert.equal("balance" in client, false);
  assert.equal(client.userId, CLIENT_USER_ID);
});

test("recharge adds shared balance plus recharge and ledger records", () => {
  const business = createPrototypeState();
  const next = rechargeClientBalance(business, 100, business.now);
  assert.equal(getUserById(next, CLIENT_USER_ID).balance, 100);
  assert.equal(next.rechargeRecords.at(-1).amount, 100);
  assert.equal(next.accountTransactions.at(-1).type, "RECHARGE");
});
```

Update the balance-payment test to seed balance through `rechargeClientBalance`, then assert the shared user balance decreased and a `BALANCE_PAYMENT` transaction was appended.

- [ ] **Step 2: Run client-state tests and verify RED**

Run: `node --test tests/telegram-client-state.test.mjs`

Expected: FAIL because client state still owns `balance` and old recharge signatures are active.

- [ ] **Step 3: Implement the persistence and payment migration**

In `telegram-client-state.mjs`:

- Set `TELEGRAM_STATE_VERSION = 2`.
- Remove `balance` from `createTelegramClientState()`.
- Add `userId: CLIENT_USER_ID`, `recordPage: 1`, and `rechargeReturnScene: "PERSONAL_CENTER"`.
- Make `loadPersistedPrototype` require `business.users`, `business.rechargeRecords`, `business.accountTransactions`, and `business.assetPurchaseRecords`; older version 1 data falls back safely.
- Make `rechargeClientBalance` call `rechargeUserBalance`.
- In `completeClientPayment`, call `chargeUserBalance` only for `BALANCE`; keep transfer and OkPay behavior unchanged.

In `telegram-client.tsx`, derive once per render:

```tsx
const currentUser = getUserById(businessState, clientState.userId);
const balance = currentUser?.balance ?? 0;
```

Pass `balance` to existing presentation components. Update `recharge()` to call `setBusinessState(rechargeClientBalance(...))`; it must not mutate `clientState.balance`.

- [ ] **Step 4: Run client-state and rendered tests**

Run: `node --test tests/telegram-client-state.test.mjs tests/rendered-html.test.mjs`

Expected: PASS after updating old source assertions that refer to `clientState.balance`.

- [ ] **Step 5: Commit the migration**

```bash
git add prototype/app/telegram-client-state.mjs prototype/app/telegram-client.tsx prototype/tests/telegram-client-state.test.mjs prototype/tests/rendered-html.test.mjs
git commit -m "refactor: share client account balance"
```

---

### Task 3: Telegram Personal Center Scenes

**Files:**
- Create: `prototype/app/telegram-chat-ui.tsx`
- Create: `prototype/app/telegram-personal-center.tsx`
- Modify: `prototype/app/telegram-client.tsx`
- Modify: `prototype/app/globals.css`
- Modify: `prototype/tests/rendered-html.test.mjs`

**Interfaces:**
- Consumes: `getUserDetail(state, userId)` from Task 1.
- Produces: scenes `PERSONAL_CENTER`, `ANONYMOUS_HISTORY`, `USERNAME_HISTORY`, `RECHARGE_RECORDS`, and `ACCOUNT_TRANSACTIONS`.
- Produces: `PersonalCenterScenes({ scene, detail, nowIso, page, onPage, onNavigate })`.

- [ ] **Step 1: Write failing source/render acceptance tests**

Add a rendered HTML test that requires both entry points and all scene labels:

```js
test("telegram client exposes a complete personal center", async () => {
  const clientSource = await readFile(
    new URL("../app/telegram-client.tsx", import.meta.url), "utf8",
  );
  const profileSource = await readFile(
    new URL("../app/telegram-personal-center.tsx", import.meta.url), "utf8",
  );
  assert.match(clientSource, /个人中心/);
  for (const label of [
    "匿名号码历史", "用户名购买历史", "充值记录", "账变记录",
  ]) assert.match(profileSource, new RegExp(label));
  assert.match(profileSource, /暂无.*记录/);
  assert.match(profileSource, /返回个人中心/);
});
```

- [ ] **Step 2: Run rendered test and verify RED**

Run: `node --test tests/rendered-html.test.mjs`

Expected: FAIL because `telegram-personal-center.tsx` does not exist.

- [ ] **Step 3: Implement focused personal-center components**

Create `telegram-personal-center.tsx` with:

- `PersonalCenterScene`: name, UID, state, balance, active rental count, and six fixed buttons.
- `AssetHistoryScene`: filter `assetPurchases` by `ANONYMOUS_NUMBER` or `USERNAME`, page 5 rows, display empty state.
- `RechargeRecordScene`: recharge number, amount, method, status, and time.
- `AccountTransactionScene`: signed amount, before/after balance, type, reason, and time.
- `PersonalCenterScenes`: scene switch that returns one of the four views.

Move `InlineAction`, `InlineKeyboard`, and `BotMessage` from `telegram-client.tsx` into `telegram-chat-ui.tsx`. Import the primitives in both `telegram-client.tsx` and `telegram-personal-center.tsx`; do not duplicate message or keyboard markup.

- [ ] **Step 4: Wire navigation and contextual recharge return**

In `telegram-client.tsx`:

- Add “👤 个人中心” to `HomeScene` actions and the bottom `customMenu`.
- Remove any placeholder handling for these new scenes.
- On entering recharge, store whether the source scene was `PERSONAL_CENTER` or `ORDER_PENDING`.
- In `RechargeScene`, render `返回个人中心` or `返回订单` from `rechargeReturnScene`.
- If `currentUser.status === "FROZEN"`, disable recharge actions and show `账户已冻结，请联系客服`.
- Keep all personal-center data derived from shared business state so admin updates appear immediately.

- [ ] **Step 5: Add Telegram-style record UI styles**

In `globals.css`, add scoped classes under `.telegram-prototype` for:

- `.tg-profile-summary`
- `.tg-profile-meta`
- `.tg-record-list`
- `.tg-record-item`
- `.tg-record-amount.credit` and `.tg-record-amount.debit`
- `.tg-empty-records`
- `.tg-record-pagination`

Reuse existing bubble widths, colors, inline keyboard, and mobile guardrails.

- [ ] **Step 6: Run tests and commit**

Run: `node --test tests/rendered-html.test.mjs tests/telegram-client-state.test.mjs`

Expected: PASS.

```bash
git add prototype/app/telegram-chat-ui.tsx prototype/app/telegram-personal-center.tsx prototype/app/telegram-client.tsx prototype/app/globals.css prototype/tests/rendered-html.test.mjs
git commit -m "feat: add telegram personal center"
```

---

### Task 4: Backend User Center and Admin Actions

**Files:**
- Create: `prototype/app/admin-ui.tsx`
- Create: `prototype/app/user-admin.tsx`
- Modify: `prototype/app/rental-admin.tsx`
- Modify: `prototype/app/globals.css`
- Modify: `prototype/tests/rendered-html.test.mjs`
- Modify: `prototype/tests/user-account-state.test.mjs`

**Interfaces:**
- Consumes: `filterUsers`, `getUserCenterMetrics`, `getUserDetail`, `adjustUserBalance`, and `setUserFrozen` from Task 1.
- Produces: `UserAdminPage({ state, setState, setToast, nowIso })`.
- Changes: admin `PageKey` adds `"users"` and menu label `用户中心`.

- [ ] **Step 1: Write failing backend acceptance tests**

Append source acceptance checks:

```js
test("admin exposes a unified user center", async () => {
  const shell = await readFile(
    new URL("../app/rental-admin.tsx", import.meta.url), "utf8",
  );
  const users = await readFile(
    new URL("../app/user-admin.tsx", import.meta.url), "utf8",
  );
  assert.match(shell, /用户中心/);
  for (const label of [
    "用户总数", "账户余额合计", "今日充值", "冻结账户",
    "查看详情", "调整余额", "资产历史", "租赁订单",
  ]) assert.match(users, new RegExp(label));
  assert.match(users, /调整原因/);
});
```

Add a pure-state test asserting debit validation rejects an empty reason and an amount larger than the current balance.

- [ ] **Step 2: Run tests and verify RED**

Run: `node --test tests/user-account-state.test.mjs tests/rendered-html.test.mjs`

Expected: FAIL because the user admin page and new menu do not exist.

- [ ] **Step 3: Implement the user list page**

Move the existing `Pagination` component from `rental-admin.tsx` into `admin-ui.tsx` and import it from both admin modules. Create `user-admin.tsx` with local filter, pagination, selected user, drawer tab, adjustment dialog, and freeze confirmation state. Render:

- Four summary cards from `getUserCenterMetrics`.
- Keyword and status filters with query/reset buttons.
- Columns from the approved design.
- Fixed row actions `查看详情`, `调整余额`, and a freeze switch.
- Shared `Pagination` from `admin-ui.tsx`, preserving the existing page-size and page-clamping behavior.

- [ ] **Step 4: Implement the detail drawer**

Render five fixed tabs: `基本资料`, `资产历史`, `充值记录`, `账变记录`, and `租赁订单`. Each tab reads arrays from `getUserDetail`. Empty arrays display `暂无记录`; no tab mutates historical rows.

- [ ] **Step 5: Implement adjustment and freeze interactions**

Balance dialog fields and validation:

```tsx
{
  direction: "CREDIT" | "DEBIT",
  amount: string,
  reason: string,
}
```

Before confirmation display `当前余额` and `调整后余额`. Submit with `operator: "vast"` and `nowIso`. Keep the dialog open on validation error and show the returned error message. Freeze requires a confirmation dialog; unfreeze updates through the same switch control. The switch label is stable and unsupported actions remain disabled rather than disappearing.

- [ ] **Step 6: Wire the admin shell**

In `rental-admin.tsx`:

```tsx
type PageKey = "overview" | "resources" | "rentals" | "users";
```

Add the `用户中心` menu item and description, then render `UserAdminPage` with the existing shared state setters. Ensure top tabs, close behavior, reset behavior, and client-prototype entry continue to work.

- [ ] **Step 7: Add backend styles**

Add scoped styles for user summary cards, account-state chips, fixed user actions, ledger amount colors, detail records, adjustment preview, and freeze confirmation. Match existing panel borders, blue primary actions, sticky action column, drawer tabs, and disabled-control appearance.

- [ ] **Step 8: Run focused tests and commit**

Run: `node --test tests/user-account-state.test.mjs tests/rendered-html.test.mjs`

Expected: PASS.

```bash
git add prototype/app/admin-ui.tsx prototype/app/user-admin.tsx prototype/app/rental-admin.tsx prototype/app/globals.css prototype/tests/user-account-state.test.mjs prototype/tests/rendered-html.test.mjs
git commit -m "feat: add backend user center"
```

---

### Task 5: Cross-Surface Verification and Local Handoff

**Files:**
- Modify only files required by failures found during verification.

**Interfaces:**
- Verifies the complete shared-state contract across Tasks 1–4.

- [ ] **Step 1: Add an end-to-end state test for the shared account loop**

In `user-account-state.test.mjs`, model this sequence with pure functions:

```js
let state = createPrototypeState();
state = rechargeUserBalance(state, CLIENT_USER_ID, {
  amount: 100, method: "MOCK", nowIso: state.now,
});
state = adjustUserBalance(state, CLIENT_USER_ID, {
  direction: "DEBIT", amount: 20, reason: "后台纠正", operator: "vast", nowIso: state.now,
});
assert.equal(getUserById(state, CLIENT_USER_ID).balance, 80);
assert.deepEqual(
  state.accountTransactions.slice(-2).map((item) => item.type),
  ["RECHARGE", "ADMIN_DEBIT"],
);
```

- [ ] **Step 2: Run the complete suite**

Run: `npm test`

Expected: build succeeds and every `tests/*.test.mjs` test passes with zero failures.

- [ ] **Step 3: Run repository hygiene checks**

Run: `git diff --check`

Expected: no output and exit code 0.

Run: `git status --short`

Expected: only intentional task files before the final commit.

- [ ] **Step 4: Verify the live local prototype**

Start or reuse `npm run dev` in `prototype/` at `http://localhost:3000/`. Verify:

1. Client prototype → personal center → each history view → return.
2. Client simulated recharge increases balance and adds both record types.
3. Backend user center finds `telegram_demo` and shows the same balance.
4. Backend credit/debit immediately changes the client balance.
5. Backend freeze disables client recharge and balance payment; unfreeze restores them.

- [ ] **Step 5: Commit verification corrections**

If Step 2–4 required source changes:

```bash
git add prototype/app prototype/tests
git commit -m "test: verify shared user account flows"
```

If no files changed, do not create an empty commit.
