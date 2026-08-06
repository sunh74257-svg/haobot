# User Balance Usage Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在现有用户中心中增加每个用户的余额使用汇总、可筛选资金明细、账务核对状态和关联业务跳转，同时保持余额单一来源与现有充值、调账、冻结能力。

**Architecture:** 新建纯状态模块 `user-balance-usage.mjs`，从 `users`、`rechargeRecords` 和 `accountTransactions` 实时派生汇总，不保存第二份余额。新建 `user-funds.tsx` 承载账户资金概览与流水列表，`user-admin.tsx` 仅负责用户上下文、列表和页签编排；持久化升级为 v5，并对 v4 流水补充可验证的业务分类。

**Tech Stack:** React 19、TypeScript/TSX、ES modules、Node test runner、react-test-renderer、vinext/Vite、本地 Mock 状态与 localStorage。

## Global Constraints

- 本期只做前端交互原型和本地 Mock 数据，不接真实后端。
- 不增加用户提现、真实支付、真实权限、审批系统、独立财务中心或自动修账。
- `users[].balance` 继续作为唯一余额事实来源。
- 列表累计数据按用户全部历史记录计算；详情支持时间、资金类型和关联单号筛选。
- 金额计算统一转换为整数分，展示统一保留两位小数并使用 `U` 单位。
- 账务异常只提示，不自动修改余额、不删除流水、不伪造补偿记录。
- 用户中心顶部仍只有“用户账户 / 充值订单 / 充值配置”，后台侧边栏不新增菜单。
- 保留现有充值订单、充值配置、用户筛选、余额调整和资金冻结能力。
- 列表固定操作继续使用“查看详情 / 调整余额 / 资金冻结”，不可操作时保留名称并灰置。
- 旧持久化状态迁移不得修改历史金额、前后余额、用户余额或原始业务单号。

---

## File Structure

- Create `prototype/app/user-balance-usage.mjs`: 资金分类、汇总、核对、筛选和历史分类纯函数。
- Create `prototype/app/user-funds.tsx`: 账户资金概览、资金明细筛选、分页、空状态和关联业务按钮。
- Create `prototype/tests/user-balance-usage.test.mjs`: 资金口径、账务核对、分类和筛选测试。
- Create `prototype/tests/user-funds.test.tsx`: 资金概览与明细真实组件交互测试。
- Modify `prototype/app/user-account-state.mjs`: 新流水写入业务分类、两位小数校验和用户列表资金汇总。
- Modify `prototype/app/telegram-client-state.mjs`: v5 校验与 v4→v5 定向迁移，保留 v3→v4 支持。
- Modify `prototype/app/telegram-client-state.mjs`: 余额支付按租赁、续租、升级写入明确资金分类。
- Modify `prototype/app/prototype-state.mjs`: 演示流水补齐分类字段。
- Modify `prototype/app/user-admin.tsx`: 用户列表字段、详情页签、预设资金筛选和跳转编排。
- Modify `prototype/app/recharge-admin.tsx`: 支持从资金明细定位并打开充值订单详情。
- Modify `prototype/app/rental-admin.tsx`: 支持从资金明细定位并打开租赁订单详情。
- Modify `prototype/app/globals.css`: 资金概览、核对状态、筛选表格、风险行和响应式样式。
- Modify `prototype/tests/user-account-state.test.mjs`: 新流水分类和金额精度回归。
- Modify `prototype/tests/telegram-client-state.test.mjs`: v4→v5 迁移和完整状态往返。
- Modify `prototype/tests/user-admin.test.tsx`: 用户列表、预设筛选和详情整合。
- Modify `prototype/tests/recharge-admin.test.tsx`: 充值订单聚焦打开行为。
- Create `prototype/tests/rental-admin.test.tsx`: 用户资金流水到租赁管理抽屉的父级端到端深链测试。
- Modify `prototype/tests/rendered-html.test.mjs`: 最终页面表面和导航门禁。

---

### Task 1: Balance Usage Domain Model

**Files:**
- Create: `prototype/app/user-balance-usage.mjs`
- Create: `prototype/tests/user-balance-usage.test.mjs`
- Modify: `prototype/app/user-account-state.mjs`
- Modify: `prototype/tests/user-account-state.test.mjs`
- Modify: `prototype/app/telegram-client-state.mjs`
- Modify: `prototype/app/prototype-state.mjs`

**Interfaces:**
- Produces: `FUND_CATEGORIES`, `REFERENCE_TYPES` constants.
- Produces: `getUserBalanceUsage(state, userId)` returning current balance, cumulative recharge/spend, admin credit/debit/net, expected balance, difference, balance status, latest transaction and rental counts.
- Produces: `filterUserFundTransactions(state, userId, filters)` returning newest-first normalized transaction rows.
- Produces: `getUserBalanceUsageRows(state, filters)` returning filtered users enriched with balance usage fields and sorted by latest fund movement.
- Consumes later: `user-funds.tsx` and `user-admin.tsx` call these pure functions; components do not reimplement formulas.

- [ ] **Step 1: Write failing summary, reconciliation, classification and filter tests**

Create `prototype/tests/user-balance-usage.test.mjs` with focused fixtures and these assertions:

```js
import assert from "node:assert/strict";
import test from "node:test";

import { createPrototypeState } from "../app/prototype-state.mjs";
import {
  FUND_CATEGORIES,
  filterUserFundTransactions,
  getUserBalanceUsage,
  getUserBalanceUsageRows,
} from "../app/user-balance-usage.mjs";
import {
  CLIENT_USER_ID,
  adjustUserBalance,
  chargeUserBalance,
  rechargeUserBalance,
} from "../app/user-account-state.mjs";

test("derives lifetime balance usage without storing a second balance", () => {
  const state = createPrototypeState();
  state.users.find((user) => user.userId === CLIENT_USER_ID).balance = 105;
  state.rechargeRecords.push({
    id: 99,
    userId: CLIENT_USER_ID,
    rechargeNo: "GYRECH-USAGE-100",
    amount: 100,
    method: "MOCK",
    status: "SUCCESS",
    createdAt: "2026-08-01T08:00:00Z",
  });
  state.accountTransactions.push(
    {
      id: 99,
      userId: CLIENT_USER_ID,
      type: "RECHARGE",
      usageCategory: FUND_CATEGORIES.RECHARGE,
      referenceType: "RECHARGE_ORDER",
      amount: 100,
      beforeBalance: 0,
      afterBalance: 100,
      reason: "测试充值",
      operator: "Telegram Bot",
      referenceNo: "GYRECH-USAGE-100",
      createdAt: "2026-08-01T08:00:00Z",
    },
    {
      id: 100,
      userId: CLIENT_USER_ID,
      type: "ADMIN_CREDIT",
      usageCategory: FUND_CATEGORIES.ADMIN_CREDIT,
      referenceType: "ADMIN_OPERATION",
      amount: 30,
      beforeBalance: 100,
      afterBalance: 130,
      reason: "补偿",
      operator: "vast",
      referenceNo: null,
      createdAt: "2026-08-01T09:00:00Z",
    },
    {
      id: 101,
      userId: CLIENT_USER_ID,
      type: "BALANCE_PAYMENT",
      usageCategory: FUND_CATEGORIES.NUMBER_RENTAL,
      referenceType: "RENTAL_ORDER",
      amount: -25,
      beforeBalance: 130,
      afterBalance: 105,
      reason: "余额支付",
      operator: "Telegram Bot",
      referenceNo: "GYRENT-USAGE-25",
      createdAt: "2026-08-01T10:00:00Z",
    },
  );

  const summary = getUserBalanceUsage(state, CLIENT_USER_ID);
  assert.equal(summary.currentBalance, 105);
  assert.equal(summary.cumulativeRecharge, 100);
  assert.equal(summary.cumulativeSpend, 25);
  assert.equal(summary.adminCredit, 30);
  assert.equal(summary.adminDebit, 0);
  assert.equal(summary.adminNetAdjustment, 30);
  assert.equal(summary.expectedBalance, 105);
  assert.equal(summary.difference, 0);
  assert.equal(summary.isBalanced, true);
  assert.equal(summary.latestTransaction.id, 101);
});

test("flags a formula mismatch without changing state", () => {
  const state = createPrototypeState();
  const user = state.users[0];
  user.balance += 1;
  const before = structuredClone(state);
  const summary = getUserBalanceUsage(state, user.userId);
  assert.equal(summary.isBalanced, false);
  assert.equal(summary.balanceStatus, "UNBALANCED");
  assert.notEqual(summary.difference, 0);
  assert.deepEqual(before, state);
});

test("flags an invalid before-plus-amount arithmetic row", () => {
  const state = rechargeUserBalance(createPrototypeState(), CLIENT_USER_ID, {
    amount: 100,
    method: "MOCK",
    nowIso: "2026-08-01T08:00:00Z",
  });
  const transaction = state.accountTransactions.find(
    (row) => row.userId === CLIENT_USER_ID,
  );
  assert.ok(transaction);
  transaction.afterBalance += 1;
  const summary = getUserBalanceUsage(state, CLIENT_USER_ID);
  assert.equal(summary.difference, 0);
  assert.equal(summary.isBalanced, false);
  assert.equal(summary.balanceStatus, "UNBALANCED");
});

test("flags a broken ledger chain even when the displayed balance is unchanged", () => {
  let state = rechargeUserBalance(createPrototypeState(), CLIENT_USER_ID, {
    amount: 100,
    method: "MOCK",
    nowIso: "2026-08-01T08:00:00Z",
  });
  state = chargeUserBalance(state, CLIENT_USER_ID, {
    amount: 25,
    referenceNo: "GYRENT-CHAIN-25",
    usageCategory: FUND_CATEGORIES.NUMBER_RENTAL,
    referenceType: "RENTAL_ORDER",
    nowIso: "2026-08-01T09:00:00Z",
  });
  const transactions = state.accountTransactions.filter(
    (row) => row.userId === CLIENT_USER_ID,
  );
  transactions[1].beforeBalance += 1;
  transactions[1].afterBalance += 1;
  const before = structuredClone(state);
  const summary = getUserBalanceUsage(state, CLIENT_USER_ID);
  assert.equal(summary.difference, 0);
  assert.equal(summary.isBalanced, false);
  assert.equal(summary.balanceStatus, "UNBALANCED");
  assert.deepEqual(before, state);
});

test("combines category date and reference filters newest-first", () => {
  let state = rechargeUserBalance(createPrototypeState(), CLIENT_USER_ID, {
    amount: 100,
    method: "MOCK",
    nowIso: "2026-07-01T08:00:00Z",
  });
  state = adjustUserBalance(state, CLIENT_USER_ID, {
    direction: "CREDIT",
    amount: "10.00",
    reason: "组合筛选测试",
    operator: "vast",
    nowIso: "2026-07-05T08:00:00Z",
  });
  state = chargeUserBalance(state, CLIENT_USER_ID, {
    amount: 25,
    referenceNo: "GYRENT-FILTER-25",
    usageCategory: FUND_CATEGORIES.NUMBER_RENTAL,
    referenceType: "RENTAL_ORDER",
    nowIso: "2026-07-10T08:00:00Z",
  });
  state = chargeUserBalance(state, CLIENT_USER_ID, {
    amount: 5,
    referenceNo: "OTHER-FILTER-5",
    usageCategory: FUND_CATEGORIES.OTHER_CONSUMPTION,
    referenceType: null,
    nowIso: "2026-08-01T08:00:00Z",
  });
  const rows = filterUserFundTransactions(state, CLIENT_USER_ID, {
    fromIso: "2026-07-01T00:00:00.000Z",
    toIso: "2026-07-31T23:59:59.999Z",
    categories: [FUND_CATEGORIES.RECHARGE],
    referenceKeyword: "GYRECH",
  });
  assert.equal(rows.length, 1);
  assert.ok(rows.every((row) => row.usageCategory === "RECHARGE"));
  assert.ok(rows.every((row) => row.userId === CLIENT_USER_ID));
  assert.deepEqual(rows, [...rows].sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
});

test("sorts user rows by latest fund movement and leaves no-ledger users last", () => {
  const rows = getUserBalanceUsageRows(createPrototypeState(), {});
  const dated = rows.filter((row) => row.latestTransactionAt);
  const empty = rows.filter((row) => !row.latestTransactionAt);
  assert.ok(dated.length > 0);
  assert.ok(empty.length > 0);
  assert.deepEqual(dated, [...dated].sort((a, b) => b.latestTransactionAt.localeCompare(a.latestTransactionAt)));
  assert.ok(rows.indexOf(empty[0]) >= dated.length);
});
```

- [ ] **Step 2: Run the focused tests and verify RED**

Run:

```bash
cd prototype
node --test tests/user-balance-usage.test.mjs
```

Expected: FAIL because `user-balance-usage.mjs` and exported functions do not exist.

- [ ] **Step 3: Implement integer-cent aggregation and ledger normalization**

Create `prototype/app/user-balance-usage.mjs` with these exact public values and signatures:

```js
export const FUND_CATEGORIES = Object.freeze({
  RECHARGE: "RECHARGE",
  NUMBER_RENTAL: "NUMBER_RENTAL",
  RENTAL_RENEWAL: "RENTAL_RENEWAL",
  PACKAGE_UPGRADE: "PACKAGE_UPGRADE",
  OTHER_CONSUMPTION: "OTHER_CONSUMPTION",
  ADMIN_CREDIT: "ADMIN_CREDIT",
  ADMIN_DEBIT: "ADMIN_DEBIT",
});

export const REFERENCE_TYPES = Object.freeze({
  RECHARGE_ORDER: "RECHARGE_ORDER",
  RENTAL_ORDER: "RENTAL_ORDER",
  RENTAL: "RENTAL",
  ADMIN_OPERATION: "ADMIN_OPERATION",
  NONE: null,
});

const toCents = (amount) => Math.round(amount * 100);
const fromCents = (cents) => cents / 100;

export function getUserBalanceUsage(state, userId) {
  // Require an existing user.
  // Sum successful rechargeRecords, negative BALANCE_PAYMENT rows,
  // ADMIN_CREDIT and ADMIN_DEBIT in integer cents.
  // Check chronological beforeBalance/afterBalance continuity in cents.
  // Return balanceStatus "BALANCED" or "UNBALANCED" without mutation.
}

export function filterUserFundTransactions(state, userId, filters = {}) {
  // Match inclusive UTC range, category array, and case-insensitive referenceNo.
  // Return cloned rows newest-first and add `referenceExists` by exact lookup
  // in rechargeOrders or rentals according to referenceType.
}

export function getUserBalanceUsageRows(state, filters = {}) {
  // Apply current username/UID/status filtering, enrich every user with summary,
  // and sort users with latest fund movement first.
}
```

Return at least these exact summary properties:

```js
{
  userId,
  currentBalance,
  cumulativeRecharge,
  cumulativeSpend,
  adminCredit,
  adminDebit,
  adminNetAdjustment,
  expectedBalance,
  difference,
  isBalanced,
  balanceStatus,
  latestTransactionAt,
  latestTransaction,
  activeRentalCount,
  quotaUsedRentalCount,
}
```

- [ ] **Step 4: Make new transactions explicit and reject over-precision adjustments**

Update `appendTransaction` call sites in `user-account-state.mjs`:

```js
// adjustUserBalance
usageCategory: input.direction === "CREDIT" ? "ADMIN_CREDIT" : "ADMIN_DEBIT",
referenceType: "ADMIN_OPERATION",

// rechargeUserBalance
usageCategory: "RECHARGE",
referenceType: "RECHARGE_ORDER",

// chargeUserBalance
usageCategory: input.usageCategory,
referenceType: input.referenceType ?? "RENTAL_ORDER",
```

Make `chargeUserBalance` require one of `NUMBER_RENTAL`, `RENTAL_RENEWAL`, `PACKAGE_UPGRADE`, or `OTHER_CONSUMPTION`. In `completeClientPayment`, pass:

```js
usageCategory:
  order.orderKind === "RENEWAL"
    ? "RENTAL_RENEWAL"
    : order.orderKind === "UPGRADE"
      ? "PACKAGE_UPGRADE"
      : "NUMBER_RENTAL",
referenceType: "RENTAL_ORDER",
```

Change both positive and non-negative amount validation to reject inputs whose cent-rounded value does not round-trip to the original numeric value. In `appendTransaction`, convert `beforeBalance` and the signed change to integer cents, calculate `afterBalance` in cents, then convert each stored value back to a two-decimal number. Add tests asserting `10.01` passes, `10.001` fails without mutation, and `0.10 + 0.20` stores an exact `0.30` balance rather than a floating-point tail.

Update the demo recharge transaction in `prototype-state.mjs` with `usageCategory: "RECHARGE"` and `referenceType: "RECHARGE_ORDER"`.

- [ ] **Step 5: Run domain tests and verify GREEN**

Run:

```bash
cd prototype
node --test tests/user-balance-usage.test.mjs tests/user-account-state.test.mjs tests/telegram-client-state.test.mjs
```

Expected: all selected tests PASS; no balance, ledger, recharge idempotency, or rental payment regression.

- [ ] **Step 6: Commit the domain model**

```bash
git add prototype/app/user-balance-usage.mjs prototype/app/user-account-state.mjs prototype/app/telegram-client-state.mjs prototype/app/prototype-state.mjs prototype/tests/user-balance-usage.test.mjs prototype/tests/user-account-state.test.mjs
git commit -m "feat: add user balance usage model"
```

---

### Task 2: Persisted v5 Transaction Classification

**Files:**
- Modify: `prototype/app/telegram-client-state.mjs`
- Modify: `prototype/tests/telegram-client-state.test.mjs`

**Interfaces:**
- Consumes: `FUND_CATEGORIES` and `REFERENCE_TYPES` from Task 1.
- Produces: persisted schema v5 accepting only valid fund categories/reference types.
- Produces: v4→v5 migration while preserving existing v3→v4→v5 migration.

- [ ] **Step 1: Write failing v4 migration and malformed v5 tests**

Add tests that serialize the actual v4 shape by removing `usageCategory` and `referenceType` from all transactions and setting `version: 4`:

```js
test("migrates v4 fund rows to v5 without changing money or references", () => {
  let business = createPrototypeState();
  const fundedUser = business.users.find((user) => user.userName === "vast_0427");
  assert.ok(fundedUser);
  const rental = business.rentals.find((row) => row.userId === fundedUser.userId);
  assert.ok(rental);
  business = adjustUserBalance(business, fundedUser.userId, {
    direction: "CREDIT",
    amount: "10.00",
    reason: "迁移哨兵加款",
    operator: "vast",
    nowIso: "2026-08-01T10:00:00Z",
  });
  business = chargeUserBalance(business, fundedUser.userId, {
    amount: 65,
    referenceNo: rental.orderNo,
    usageCategory: "NUMBER_RENTAL",
    referenceType: "RENTAL_ORDER",
    nowIso: "2026-08-01T11:00:00Z",
  });
  business = setUserFrozen(
    business,
    fundedUser.userId,
    true,
    "2026-08-01T12:00:00Z",
  );
  business.now = "2026-08-01T12:00:00Z";
  const client = createTelegramClientState();
  const v4Transactions = business.accountTransactions.map(({ usageCategory, referenceType, ...row }) => row);
  const payload = JSON.stringify({
    version: 4,
    business: { ...business, accountTransactions: v4Transactions },
    client,
  });
  const fallback = createPrototypeState();
  const restored = loadPersistedPrototype(payload, fallback, client);
  assert.equal(TELEGRAM_STATE_VERSION, 5);
  assert.notDeepEqual(restored.business, fallback);
  assert.equal(restored.business.now, "2026-08-01T12:00:00Z");
  assert.equal(
    restored.business.users.find((user) => user.userId === fundedUser.userId).status,
    "FROZEN",
  );
  assert.deepEqual(
    restored.business.accountTransactions.map(({ usageCategory, referenceType, ...row }) => row),
    v4Transactions,
  );
  assert.ok(restored.business.accountTransactions.every((row) => "usageCategory" in row));
  assert.equal(
    restored.business.users.find((user) => user.userId === fundedUser.userId).balance,
    145.01,
  );
  assert.equal(
    restored.business.accountTransactions.find((row) => row.type === "ADMIN_CREDIT").usageCategory,
    "ADMIN_CREDIT",
  );
  assert.equal(
    restored.business.accountTransactions.find((row) => row.type === "ADMIN_CREDIT").referenceType,
    "ADMIN_OPERATION",
  );
  assert.equal(
    restored.business.accountTransactions.find((row) => row.referenceNo === rental.orderNo).usageCategory,
    "NUMBER_RENTAL",
  );
  assert.equal(
    restored.business.accountTransactions.find((row) => row.referenceNo === rental.orderNo).referenceType,
    "RENTAL_ORDER",
  );
});

test("rejects unknown fund categories in v5", () => {
  const business = createPrototypeState();
  business.accountTransactions[0].usageCategory = "UNKNOWN";
  const fallback = createPrototypeState();
  const restored = loadPersistedPrototype(
    JSON.stringify({ version: 5, business, client: createTelegramClientState() }),
    fallback,
    createTelegramClientState(),
  );
  assert.deepEqual(restored.business, fallback);
});
```

Also assert the migrated transaction preserves `id`, `amount`, `beforeBalance`, `afterBalance`, `referenceNo`, `createdAt`, user collections and client references.

- [ ] **Step 2: Run persistence tests and verify RED**

Run:

```bash
cd prototype
node --test tests/telegram-client-state.test.mjs
```

Expected: FAIL because the current schema version is 4 and transaction validation does not require classification.

- [ ] **Step 3: Implement sequential migration and validation**

Change schema constants to:

```js
export const TELEGRAM_STATE_VERSION = 5;
const VERSION_THREE = 3;
const VERSION_FOUR = 4;
```

Retain the current v3→v4 logic as a dedicated function that returns a v4 payload. Add `migrateVersionFourToFive(parsed)` which:

- requires `parsed.version === 4` and the exact validated v4 field shape;
- clones the full payload;
- adds only `usageCategory` and `referenceType` to each transaction;
- maps `RECHARGE`, `ADMIN_CREDIT`, and `ADMIN_DEBIT` directly;
- maps `BALANCE_PAYMENT` by matching `referenceNo` to a rental order; use `orderKind` for renewal/upgrade and otherwise `NUMBER_RENTAL`;
- assigns `OTHER_CONSUMPTION` when a historical balance payment cannot be matched reliably;
- sets `version: 5` and then runs the full v5 validator.

Update `loadPersistedPrototype` to apply migrations sequentially:

```js
let parsed = stored;
if (parsed.version === VERSION_THREE) parsed = migrateVersionThreeToFour(parsed);
if (parsed.version === VERSION_FOUR) parsed = migrateVersionFourToFive(parsed);
```

Update `isUserRow` to require cent precision for `balance`. Update `isTransactionRow` to require valid classification and cent precision for `amount`, `beforeBalance`, and `afterBalance`, while retaining all existing ledger consistency checks.

- [ ] **Step 4: Run persistence and complete state tests**

Run:

```bash
cd prototype
node --test tests/telegram-client-state.test.mjs tests/user-balance-usage.test.mjs tests/user-account-state.test.mjs
```

Expected: all tests PASS, including v3 migration, v4 migration, v5 round-trip, malformed fallback and recharge quarantine fixtures.

- [ ] **Step 5: Commit the schema migration**

```bash
git add prototype/app/telegram-client-state.mjs prototype/tests/telegram-client-state.test.mjs
git commit -m "feat: migrate persisted fund usage data"
```

---

### Task 3: Funds Overview and Ledger Components

**Files:**
- Create: `prototype/app/user-funds.tsx`
- Create: `prototype/tests/user-funds.test.tsx`
- Modify: `prototype/app/globals.css`

**Interfaces:**
- Consumes: `getUserBalanceUsage` and `filterUserFundTransactions` from Task 1.
- Produces: `UserBalanceSummary` component.
- Produces: `UserFundLedger` component with preset filters and business-link callbacks.

- [ ] **Step 1: Write failing rendered component tests**

Create `prototype/tests/user-funds.test.tsx` using the existing React 19 test-renderer harness. Cover these behaviors:

```tsx
function textContent(node: TestRenderer.ReactTestInstance): string {
  return node.children.map((child) => typeof child === "string" ? child : textContent(child)).join("");
}

function findButtonByText(root: TestRenderer.ReactTestInstance, label: string) {
  const button = root.findAllByType("button").find((item) => textContent(item) === label);
  assert.ok(button, `missing button: ${label}`);
  return button;
}

async function clickButton(root: TestRenderer.ReactTestInstance, label: string) {
  await act(async () => findButtonByText(root, label).props.onClick());
}

async function changeSelect(root: TestRenderer.ReactTestInstance, label: string, value: string) {
  await act(async () => root.findByProps({ "aria-label": label }).props.onChange({ target: { value } }));
}

async function fillInput(root: TestRenderer.ReactTestInstance, label: string, value: string) {
  await act(async () => root.findByProps({ "aria-label": label }).props.onChange({ target: { value } }));
}

function createStateWithRechargeAndRentalFundRows() {
  const state = createPrototypeState();
  const rental = state.rentals.find((row) => row.userName === "vast_0427");
  assert.ok(rental);
  return {
    state: chargeUserBalance(state, rental.userId, {
      amount: 65,
      referenceNo: rental.orderNo,
      usageCategory: "NUMBER_RENTAL",
      referenceType: "RENTAL_ORDER",
      nowIso: "2026-08-01T10:00:00Z",
    }),
    userId: rental.userId,
    rechargeNo: "GYRECH202607290900000001",
    rentalOrderNo: rental.orderNo,
  };
}

test("fund summary renders six values and an explicit reconciliation result", async () => {
  const state = createPrototypeState();
  const userId = state.users.find((user) => user.balance > 0)!.userId;
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(<UserBalanceSummary state={state} userId={userId} />);
  });
  const rendered = textContent(renderer.root);
  for (const label of [
    "当前余额",
    "累计充值",
    "累计消费",
    "后台加款",
    "后台扣款",
    "后台净调整",
    "账务平衡",
  ]) assert.match(rendered, new RegExp(label));
});

test("fund ledger combines filters and opens an existing business", async () => {
  const fixture = createStateWithRechargeAndRentalFundRows();
  const opened: Array<[string, string]> = [];
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(
      <UserFundLedger
        state={fixture.state}
        userId={fixture.userId}
        initialPreset="ALL"
        onOpenRechargeOrder={(referenceNo) => opened.push(["RECHARGE", referenceNo])}
        onOpenRental={(referenceNo) => opened.push(["RENTAL", referenceNo])}
      />,
    );
  });
  await changeSelect(renderer.root, "资金类型", "RECHARGE");
  await fillInput(renderer.root, "关联业务单号", "GYRECH");
  await clickButton(renderer.root, "查询");
  assert.match(textContent(renderer.root), /GYRECH/);
  await clickButton(renderer.root, "查看关联业务");
  assert.deepEqual(opened, [["RECHARGE", fixture.rechargeNo]]);
});
```

Add tests for date validation, all seven individual fund-category options, the two aggregate presets, 10/20 pagination, no-record empty state, no-result empty state, and a missing reference showing “关联业务已失效” without a button.

- [ ] **Step 2: Run component tests and verify RED**

Run:

```bash
cd prototype
node --import tsx --test tests/user-funds.test.tsx
```

Expected: FAIL because `user-funds.tsx` does not exist.

- [ ] **Step 3: Implement focused components**

Create `user-funds.tsx` with:

```tsx
export type FundPreset =
  | "ALL"
  | "RECHARGE"
  | "NUMBER_RENTAL"
  | "RENTAL_RENEWAL"
  | "PACKAGE_UPGRADE"
  | "OTHER_CONSUMPTION"
  | "ADMIN_CREDIT"
  | "ADMIN_DEBIT"
  | "CONSUMPTION"
  | "ADMIN";

type FundDraft = {
  fromDate: string;
  toDate: string;
  preset: FundPreset;
  reference: string;
};

type FundRow = {
  id: string | number;
  createdAt: string;
  usageCategory: string;
  referenceType: string | null;
  referenceNo: string | null;
  referenceExists: boolean;
  amount: number;
  beforeBalance: number;
  afterBalance: number;
  reason: string;
  operator: string;
};

const FUND_CATEGORY_LABEL: Record<string, string> = {
  RECHARGE: "充值",
  NUMBER_RENTAL: "号码租赁",
  RENTAL_RENEWAL: "续租",
  PACKAGE_UPGRADE: "套餐升级",
  OTHER_CONSUMPTION: "其他消费",
  ADMIN_CREDIT: "后台加款",
  ADMIN_DEBIT: "后台扣款",
};

const formatMoney = (amount: number) => `${amount.toFixed(2)} U`;
const formatSignedMoney = (amount: number) => `${amount >= 0 ? "+" : "-"}${Math.abs(amount).toFixed(2)} U`;

export function UserBalanceSummary({
  state,
  userId,
}: {
  state: BusinessState;
  userId: string;
}) {
  const summary = getUserBalanceUsage(state, userId);
  const cards = [
    ["当前余额", summary.currentBalance],
    ["累计充值", summary.cumulativeRecharge],
    ["累计消费", summary.cumulativeSpend],
    ["后台加款", summary.adminCredit],
    ["后台扣款", summary.adminDebit],
    ["后台净调整", summary.adminNetAdjustment],
  ] as const;
  return (
    <section className="fund-overview" aria-label="用户资金概览">
      <div className="fund-summary-grid">
        {cards.map(([label, amount]) => (
          <article key={label}>
            <span>{label}</span>
            <strong>{formatMoney(amount)}</strong>
          </article>
        ))}
      </div>
      <div className={`fund-balance-status ${summary.isBalanced ? "balanced" : "unbalanced"}`}>
        <strong>{summary.isBalanced ? "账务平衡" : "账务异常"}</strong>
        {!summary.isBalanced && <span>差额 {formatMoney(summary.difference)}</span>}
      </div>
    </section>
  );
}

export function UserFundLedger({
  state,
  userId,
  initialPreset,
  onOpenRechargeOrder,
  onOpenRental,
}: {
  state: BusinessState;
  userId: string;
  initialPreset: FundPreset;
  onOpenRechargeOrder: (referenceNo: string) => void;
  onOpenRental: (referenceNo: string) => void;
}) {
  const [draft, setDraft] = useState<FundDraft>({ fromDate: "", toDate: "", preset: initialPreset, reference: "" });
  const [applied, setApplied] = useState(draft);
  const [error, setError] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const allRows = filterUserFundTransactions(state, userId, {});
  const rows = filterUserFundTransactions(state, userId, {
    fromIso: applied.fromDate ? `${applied.fromDate}T00:00:00.000Z` : "",
    toIso: applied.toDate ? `${applied.toDate}T23:59:59.999Z` : "",
    categories: PRESET_CATEGORIES[applied.preset],
    referenceKeyword: applied.reference,
  });
  const pageData = paginateRows(rows, page, pageSize);
  const apply = () => {
    if (draft.fromDate && draft.toDate && draft.toDate < draft.fromDate) {
      setError("结束日期不得早于开始日期");
      return;
    }
    setApplied(draft);
    setPage(1);
    setError("");
  };
  const reset = () => {
    const empty: FundDraft = { fromDate: "", toDate: "", preset: "ALL", reference: "" };
    setDraft(empty);
    setApplied(empty);
    setPage(1);
    setError("");
  };
  return (
    <section className="fund-ledger" aria-label="用户资金明细">
      <FundLedgerFilters
        draft={draft}
        setDraft={setDraft}
        error={error}
        onApply={apply}
        onReset={reset}
      />
      <FundLedgerTable
        rows={pageData.rows}
        emptyMessage={allRows.length ? "没有符合当前条件的资金明细" : "该用户暂无资金变动"}
        onOpenRechargeOrder={onOpenRechargeOrder}
        onOpenRental={onOpenRental}
      />
      <Pagination
        total={rows.length}
        page={pageData.page}
        pageSize={pageSize}
        onPageChange={setPage}
        onPageSizeChange={(size) => { setPageSize(size); setPage(1); }}
      />
    </section>
  );
}

function FundLedgerFilters({
  draft,
  setDraft,
  error,
  onApply,
  onReset,
}: {
  draft: FundDraft;
  setDraft: Dispatch<SetStateAction<FundDraft>>;
  error: string;
  onApply: () => void;
  onReset: () => void;
}) {
  return (
    <div className="fund-ledger-filter">
      <input aria-label="资金开始日期" type="date" value={draft.fromDate} onChange={(event) => setDraft((row) => ({ ...row, fromDate: event.target.value }))} />
      <input aria-label="资金结束日期" type="date" value={draft.toDate} onChange={(event) => setDraft((row) => ({ ...row, toDate: event.target.value }))} />
      <select aria-label="资金类型" value={draft.preset} onChange={(event) => setDraft((row) => ({ ...row, preset: event.target.value as FundPreset }))}>
        <option value="ALL">全部资金类型</option>
        <option value="RECHARGE">充值</option>
        <option value="NUMBER_RENTAL">号码租赁</option>
        <option value="RENTAL_RENEWAL">续租</option>
        <option value="PACKAGE_UPGRADE">套餐升级</option>
        <option value="OTHER_CONSUMPTION">其他消费</option>
        <option value="ADMIN_CREDIT">后台加款</option>
        <option value="ADMIN_DEBIT">后台扣款</option>
        <option value="CONSUMPTION">全部消费</option>
        <option value="ADMIN">全部后台调整</option>
      </select>
      <input aria-label="关联业务单号" value={draft.reference} onChange={(event) => setDraft((row) => ({ ...row, reference: event.target.value }))} />
      <button onClick={onApply}>查询</button>
      <button onClick={onReset}>重置</button>
      {error && <div className="user-dialog-error">{error}</div>}
    </div>
  );
}

function FundLedgerTable({
  rows,
  emptyMessage,
  onOpenRechargeOrder,
  onOpenRental,
}: {
  rows: FundRow[];
  emptyMessage: string;
  onOpenRechargeOrder: (referenceNo: string) => void;
  onOpenRental: (referenceNo: string) => void;
}) {
  if (!rows.length) return <div className="user-records-empty">{emptyMessage}</div>;
  return (
    <table className="fund-ledger-table">
      <thead><tr><th>发生时间</th><th>资金类型</th><th>收支方向</th><th>变动金额</th><th>余额变化</th><th>关联业务</th><th>原因</th><th>操作人</th></tr></thead>
      <tbody>{rows.map((row) => (
        <tr key={row.id}>
          <td>{formatDateTime(row.createdAt)}</td>
          <td>{FUND_CATEGORY_LABEL[row.usageCategory]}</td>
          <td>{row.amount > 0 ? "收入" : row.amount < 0 ? "支出" : "不变"}</td>
          <td>{formatSignedMoney(row.amount)}</td>
          <td>{formatMoney(row.beforeBalance)} → {formatMoney(row.afterBalance)}</td>
          <td>
            {row.referenceNo && row.referenceExists && <span title={row.referenceNo}>{row.referenceNo}</span>}
            {row.referenceNo && row.referenceExists && row.referenceType === "RECHARGE_ORDER" && <button className="fund-reference-button" onClick={() => onOpenRechargeOrder(row.referenceNo!)}>查看关联业务</button>}
            {row.referenceNo && row.referenceExists && ["RENTAL", "RENTAL_ORDER"].includes(row.referenceType ?? "") && <button className="fund-reference-button" onClick={() => onOpenRental(row.referenceNo!)}>查看关联业务</button>}
            {row.referenceNo && !row.referenceExists && <span>{row.referenceNo} · 关联业务已失效</span>}
            {!row.referenceNo && <span>—</span>}
          </td>
          <td>{row.reason}</td>
          <td>{row.operator}</td>
        </tr>
      ))}</tbody>
    </table>
  );
}
```

Use stable labels exactly as specified in the design. Treat presets as applied category arrays:

```ts
const PRESET_CATEGORIES = {
  ALL: [],
  RECHARGE: ["RECHARGE"],
  NUMBER_RENTAL: ["NUMBER_RENTAL"],
  RENTAL_RENEWAL: ["RENTAL_RENEWAL"],
  PACKAGE_UPGRADE: ["PACKAGE_UPGRADE"],
  OTHER_CONSUMPTION: ["OTHER_CONSUMPTION"],
  ADMIN_CREDIT: ["ADMIN_CREDIT"],
  ADMIN_DEBIT: ["ADMIN_DEBIT"],
  CONSUMPTION: ["NUMBER_RENTAL", "RENTAL_RENEWAL", "PACKAGE_UPGRADE", "OTHER_CONSUMPTION"],
  ADMIN: ["ADMIN_CREDIT", "ADMIN_DEBIT"],
} as const;
```

Validate date ranges before applying filters. Render status-specific empty states and keep pagination local to the selected user.

- [ ] **Step 4: Add scoped styles and verify both wide and empty layouts**

Add `.fund-summary-grid`, `.fund-balance-status`, `.fund-ledger-filter`, `.fund-ledger-table`, `.fund-reference-button`, `.fund-row-highlight` and empty-state styles under the existing user-center scope. Do not change the global sidebar or unrelated tables.

- [ ] **Step 5: Run component tests and verify GREEN**

Run:

```bash
cd prototype
node --import tsx --test tests/user-funds.test.tsx tests/user-admin.test.tsx
```

Expected: all selected component tests PASS without React act warnings.

- [ ] **Step 6: Commit the fund components**

```bash
git add prototype/app/user-funds.tsx prototype/app/globals.css prototype/tests/user-funds.test.tsx
git commit -m "feat: add user fund overview components"
```

---

### Task 4: User Center Integration and Business Deep Links

**Files:**
- Modify: `prototype/app/user-admin.tsx`
- Modify: `prototype/app/recharge-admin.tsx`
- Modify: `prototype/app/rental-admin.tsx`
- Modify: `prototype/tests/user-admin.test.tsx`
- Modify: `prototype/tests/recharge-admin.test.tsx`
- Create: `prototype/tests/rental-admin.test.tsx`

**Interfaces:**
- Consumes: Task 1 enriched user rows and Task 3 fund components.
- Produces: list-to-ledger presets and user-ledger-to-business navigation.
- Produces: `UserAdminPage` callbacks `onOpenRental(referenceNo)` and internal recharge-order focus state.
- Produces: `RechargeOrdersPanel` prop `focusRechargeNo?: string | null` and `onFocusConsumed?: () => void`.
- Produces: exported `RentalsPage` with props `focusReferenceNo?: string | null` and `onFocusConsumed?: () => void`.

- [ ] **Step 1: Write failing user-list and navigation tests**

Extend `user-admin.test.tsx` with a real harness that holds the business state and captures navigation callbacks. Add these helpers in that test file so each action is scoped to the intended user row and column:

```tsx
function createUserAdminFundFixture() {
  const state = createPrototypeState();
  const rental = state.rentals.find((row) => row.userName === "vast_0427");
  assert.ok(rental);
  return {
    state: chargeUserBalance(state, rental.userId, {
      amount: 65,
      referenceNo: rental.orderNo,
      usageCategory: "NUMBER_RENTAL",
      referenceType: "RENTAL_ORDER",
      nowIso: "2026-08-01T10:00:00Z",
    }),
    userId: rental.userId,
    rentalOrderNo: rental.orderNo,
  };
}

function UserAdminIntegrationHarness({
  initialState,
  onOpenRental,
}: {
  initialState: ReturnType<typeof createPrototypeState>;
  onOpenRental: (referenceNo: string) => void;
}) {
  const [state, setState] = React.useState(initialState);
  return (
    <UserAdminPage
      state={state}
      setState={setState}
      setToast={() => {}}
      nowIso={state.now}
      onOpenRental={onOpenRental}
    />
  );
}

async function renderUserAdmin(
  initialState: ReturnType<typeof createPrototypeState>,
  onOpenRental: (referenceNo: string) => void = () => {},
) {
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(
      <UserAdminIntegrationHarness
        initialState={initialState}
        onOpenRental={onOpenRental}
      />,
    );
  });
  return renderer;
}

function findUserRow(root: TestRenderer.ReactTestInstance, userId: string) {
  const row = root.findAllByType("tr").find((item) => textContent(item).includes(userId));
  assert.ok(row, `missing user row: ${userId}`);
  return row;
}

async function clickRowValue(
  root: TestRenderer.ReactTestInstance,
  userId: string,
  columnLabel: string,
) {
  const headers = root.findAllByType("th");
  const columnIndex = headers.findIndex((header) => textContent(header) === columnLabel);
  assert.notEqual(columnIndex, -1, `missing column: ${columnLabel}`);
  const cell = findUserRow(root, userId).findAllByType("td")[columnIndex];
  assert.ok(cell, `missing ${columnLabel} cell for ${userId}`);
  const button = cell.findAllByType("button")[0];
  assert.ok(button, `${columnLabel} must be interactive`);
  await act(async () => button.props.onClick());
}

async function clickFirstUserDetail(root: TestRenderer.ReactTestInstance) {
  const button = root.findAllByType("button").find((item) => textContent(item) === "查看详情");
  assert.ok(button, "missing first 查看详情 action");
  await act(async () => button.props.onClick());
}
```

Then add the integration assertions:

```tsx
test("user list exposes balance usage and opens a preset ledger", async () => {
  const fixture = createUserAdminFundFixture();
  const renderer = await renderUserAdmin(fixture.state);
  for (const column of [
    "当前余额",
    "累计充值",
    "累计消费",
    "后台净调整",
    "资金状态",
    "最近资金变动",
  ]) assert.match(textContent(renderer.root), new RegExp(column));

  await clickRowValue(renderer.root, fixture.userId, "累计消费");
  assert.match(textContent(renderer.root), /资金明细/);
  assert.equal(renderer.root.findByProps({ "aria-label": "资金类型" }).props.value, "CONSUMPTION");
});

test("user detail uses four tabs and keeps the selected user context", async () => {
  const renderer = await renderUserAdmin(createPrototypeState());
  await clickFirstUserDetail(renderer.root);
  for (const tab of ["账户总览", "资金明细", "租赁记录", "资产历史"]) {
    assert.ok(findButtonByText(renderer.root, tab));
  }
  assert.doesNotMatch(textContent(renderer.root), /充值记录账变记录/);
});
```

Add one test that clicks a recharge reference and asserts the recharge drawer opens, and one that clicks a rental reference and asserts the outer callback receives the exact reference number.

Create `rental-admin.test.tsx` for the parent-level rental deep link. Add a local `renderRentalAdminWithPersistedState` helper that:

1. serializes the fixture with `serializePrototype` into a Map-backed `window.localStorage` stub;
2. stubs `window.setInterval`, `clearInterval`, `setTimeout`, and `clearTimeout` without running timers;
3. renders `RentalAdminPrototype` inside `act` and flushes its hydration effect;
4. returns an `unmountAndRestoreWindow` cleanup that always runs in `finally`.

Use the same row-scoped button helpers as above, then add these two tests:

```tsx
test("rental fund reference navigates the parent and opens the exact rental drawer", async () => {
  const fixture = createUserAdminFundFixture();
  const harness = await renderRentalAdminWithPersistedState(fixture.state);
  try {
    await clickButton(harness.renderer.root, "用户中心");
    await clickUserRowAction(harness.renderer.root, fixture.userId, "查看详情");
    await clickButton(harness.renderer.root, "资金明细");
    await clickLedgerReference(
      harness.renderer.root,
      fixture.rentalOrderNo,
      "查看关联业务",
    );
    const rendered = textContent(harness.renderer.root);
    assert.match(rendered, /租赁业务详情/);
    assert.match(rendered, new RegExp(fixture.rentalOrderNo));
    assert.ok(
      harness.renderer.root
        .findAllByProps({ "aria-current": "page" })
        .some((button) => textContent(button).includes("租赁管理")),
    );
  } finally {
    await harness.unmountAndRestoreWindow();
  }
});

test("rental focus requires an exact orderNo or rentalNo match", async () => {
  const state = createPrototypeState();
  const exact = state.rentals[0].orderNo;
  let consumed = 0;
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(
      <RentalsPage
        state={state}
        setState={() => {}}
        setToast={() => {}}
        nowIso={state.now}
        focusReferenceNo={exact.slice(0, -2)}
        onFocusConsumed={() => { consumed += 1; }}
      />,
    );
  });
  assert.doesNotMatch(textContent(renderer.root), /租赁业务详情/);
  assert.equal(consumed, 1);
});
```

The first test must fail if the outer page only captures a callback but does not switch to “租赁管理”, pass the focus token, open `RentalDrawer`, or clear the token. The second prevents prefix/substring matches from opening the wrong business.

- [ ] **Step 2: Run integration tests and verify RED**

Run:

```bash
cd prototype
node --import tsx --test tests/user-admin.test.tsx tests/recharge-admin.test.tsx tests/rental-admin.test.tsx
```

Expected: FAIL because the table fields, four-tab drawer, focus props and parent rental navigation do not exist.

- [ ] **Step 3: Replace the list projection and detail tabs**

In `UserAdminPage`:

- replace `filterUsers` with `getUserBalanceUsageRows`;
- replace list columns exactly with the ten fields from the design;
- remove effective-rental and last-active columns from the table only;
- add click buttons for recharge, consumption and admin totals;
- store `detailTab` as `"overview" | "funds" | "rentals" | "assets"`;
- store `fundPreset` as `FundPreset`;
- clicking a metric opens the selected user on `funds` with the corresponding preset;
- render `UserBalanceSummary` for overview and add the same user's username, UID, account status, registration time, last active time, using-rental count, quota-used count, and latest fund movement beneath it;
- render `UserFundLedger` for funds with a key derived from `selectedUserId` and `fundPreset`, so opening a different metric or user applies the intended preset without leaking the previous user's draft filters;
- keep the existing rental and asset records in their dedicated tabs;
- if the selected user disappears from state, close the detail drawer and show a non-destructive “用户数据已不存在” toast;
- preserve the selected user when switching internal tabs.

Use integer-cent formatting shared with `user-funds.tsx`; do not calculate totals in JSX.

- [ ] **Step 4: Add recharge and rental deep-link focus**

For recharge orders, let `UserAdminPage` hold `focusedRechargeNo`. When `UserFundLedger` calls `onOpenRechargeOrder`, switch `userCenterTab` to `orders`, pass `focusRechargeNo`, and let `RechargeOrdersPanel` find the exact order, open its drawer and clear the focus token.

For rentals, add these props to `UserAdminPage`:

```ts
onOpenRental?: (referenceNo: string) => void;
```

In `RentalAdminPrototype`, hold `focusedRentalReferenceNo`; the callback navigates to `rentals` and passes the reference into `RentalsPage`. `RentalsPage` selects the exact order/rental by `orderNo` or `rentalNo`, opens the existing `RentalDrawer`, then calls `onFocusConsumed`.

Do not infer an order when multiple rows match; exact match is required.

- [ ] **Step 5: Keep adjustment and freeze behavior stable**

Retain the list operation area with fixed names. Ensure a successful balance adjustment immediately recomputes the selected detail summary and ledger. Add a test that adjusts `25.00U`, verifies the new `ADMIN_CREDIT` row, updated totals and short highlight, and confirms existing frozen-state behavior still passes.

- [ ] **Step 6: Run integration tests and verify GREEN**

Run:

```bash
cd prototype
node --import tsx --test tests/user-admin.test.tsx tests/user-funds.test.tsx tests/recharge-admin.test.tsx tests/rental-admin.test.tsx
```

Expected: all selected tests PASS; existing recharge confirmation, settings and freeze tests remain green.

- [ ] **Step 7: Commit the integration**

```bash
git add prototype/app/user-admin.tsx prototype/app/recharge-admin.tsx prototype/app/rental-admin.tsx prototype/tests/user-admin.test.tsx prototype/tests/recharge-admin.test.tsx prototype/tests/rental-admin.test.tsx
git commit -m "feat: integrate balance usage into user center"
```

---

### Task 5: Styling, Full Acceptance, and Local Prototype Verification

**Files:**
- Modify: `prototype/app/globals.css`
- Modify: `prototype/tests/rendered-html.test.mjs`
- Modify: `prototype/tests/user-admin.test.tsx`
- Modify: `prototype/tests/user-funds.test.tsx`

**Interfaces:**
- Consumes: all Task 1–4 production interfaces.
- Produces: complete accessible prototype surface and acceptance evidence.

- [ ] **Step 1: Add failing full-surface acceptance assertions**

Extend `rendered-html.test.mjs` with a source-surface test. Read and concatenate `user-admin.tsx` and `user-funds.tsx` first, because the default server-rendered route opens the rental overview and does not render a user drawer:

```js
const userCenterSource = await Promise.all([
  "../app/user-admin.tsx",
  "../app/user-funds.tsx",
].map((path) => readFile(new URL(path, import.meta.url), "utf8"))).then(
  (sources) => sources.join("\n"),
);

for (const label of [
  "累计消费",
  "后台净调整",
  "资金状态",
  "最近资金变动",
  "账户总览",
  "资金明细",
  "账务平衡",
  "关联业务已失效",
]) assert.match(userCenterSource, new RegExp(label));
```

Add component acceptance scenarios for:

- normal balanced user;
- user with no fund records;
- user whose displayed balance differs from the derived ledger;
- date range validation;
- filters producing no result;
- recharge, rental payment and admin adjustment refreshing the same summary.

- [ ] **Step 2: Run acceptance tests and verify RED**

Run:

```bash
cd prototype
node --import tsx --test tests/rendered-html.test.mjs tests/user-admin.test.tsx tests/user-funds.test.tsx
```

Expected: FAIL until every final surface, state and empty condition is wired.

- [ ] **Step 3: Finish scoped visual polish and accessibility**

Ensure:

- fund totals are aligned and use tabular numerals;
- credit is green, debit is red, neutral values are gray;
- unbalanced rows and summary states use a visible icon plus text, not color alone;
- long reference numbers truncate visually but retain full accessible text/title;
- fund filters fit at 1440px and wrap predictably at 1180px;
- fund ledger uses a minimum width without changing unrelated tables;
- detail tabs and result counts remain readable with 10/20 pagination;
- empty states distinguish no history from no filtered result;
- buttons have stable accessible names and disabled states.

- [ ] **Step 4: Run targeted quality gates**

Run:

```bash
cd prototype
npx eslint app/user-balance-usage.mjs app/user-account-state.mjs app/user-funds.tsx app/user-admin.tsx app/recharge-admin.tsx tests/user-balance-usage.test.mjs tests/user-funds.test.tsx tests/user-admin.test.tsx tests/recharge-admin.test.tsx
git diff --check
```

Expected: exit 0 for both commands; no new lint warnings.

- [ ] **Step 5: Run the full suite**

Run:

```bash
cd prototype
npm test
```

Expected: strict typecheck PASS, production build PASS, all tests PASS with zero failures.

- [ ] **Step 6: Verify the local prototype in the browser**

Start `npm run dev` and open `http://localhost:3000/`. Verify:

1. Open “用户中心 → 用户账户”.
2. Confirm every row shows current balance, cumulative recharge, cumulative spend, admin net adjustment, fund status and latest fund movement.
3. Click a cumulative spend value and confirm the matching user's “资金明细” opens with consumption preselected.
4. Filter by date, type and reference number; reset and paginate.
5. Open an existing recharge reference and an existing rental reference.
6. Adjust a balance by `25.00U`; confirm current balance, admin net adjustment and a new ledger row refresh together.
7. Inspect a no-fund user and a deliberately inconsistent user state.
8. Confirm recharge orders, recharge settings, freeze controls and the Telegram client still work.

- [ ] **Step 7: Commit final acceptance**

```bash
git add prototype/app/globals.css prototype/tests/rendered-html.test.mjs prototype/tests/user-admin.test.tsx prototype/tests/user-funds.test.tsx
git commit -m "test: verify user balance usage prototype"
```

---

## Final Review Checklist

- [ ] Every design requirement in `docs/superpowers/specs/2026-08-06-user-balance-usage-design.md` maps to a task above.
- [ ] No component stores a duplicate balance or persisted aggregate.
- [ ] All new transaction creation paths write a valid category and reference type.
- [ ] v3, v4 and v5 persisted payload paths are tested.
- [ ] Formula and ledger-chain mismatches are visible but never auto-fixed.
- [ ] List totals remain lifetime totals while detail filters affect detail rows only.
- [ ] Existing recharge, rental, adjustment and freeze flows remain green.
- [ ] Full typecheck, build, tests, lint, diff check and live browser acceptance pass.
