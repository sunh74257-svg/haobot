# Recharge Orders and Global Fund Ledger Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a global user fund-ledger tab and make recharge orders show From address, separate creation/expiry columns, and six clear demo statuses while simplifying the user-account table.

**Architecture:** Keep `accountTransactions` as the only fund-ledger source and add one cross-user selector plus a reusable global ledger component. Extend recharge orders with nullable `fromAddress`, bump persisted state to version 6, and migrate valid version-5 payloads by adding `fromAddress: null`. Keep all UI under the existing User Center page and reuse existing drawers, pagination, filtering, and business deep links.

**Tech Stack:** React 19, TypeScript/TSX, JavaScript state modules, Node test runner, react-test-renderer, ESLint, vinext/Vite, existing CSS design system.

## Global Constraints

- User Center tab order is exactly `用户账户 → 资金明细 → 充值订单 → 充值配置`.
- `fromAddress` means the user's on-chain USDT sender address, never the system receiving address.
- Visible recharge statuses are exactly `待支付、确认中、已到账、人工复核、已过期、已取消`; both `DETECTED` and `CONFIRMING` render as `确认中`.
- `accountTransactions` remains the only fund-ledger source; do not persist aggregate balances or duplicate fund rows.
- Global fund ledger adds filtering and pagination only; do not add charts, export, approval, or reconciliation actions.
- Normal users show no reconciliation badge in the account list; only inconsistent users show `余额异常` beside current balance.
- Long From addresses, hashes, and references retain full accessible text and `title` while visually truncating.
- The page must not create document-level horizontal overflow at 1440px or 1180px; wide tables may scroll only inside their table wrapper.
- Preserve stable action labels in every state; unavailable actions remain visible and disabled.

---

### Task 1: Persist and Populate Recharge From Addresses

**Files:**
- Modify: `prototype/app/recharge-order-state.mjs`
- Modify: `prototype/app/telegram-client-state.mjs`
- Modify: `prototype/app/prototype-state.mjs`
- Test: `prototype/tests/recharge-order-state.test.mjs`
- Test: `prototype/tests/telegram-client-state.test.mjs`

**Interfaces:**
- Consumes: existing `createRechargeOrder`, `detectRechargeOrder`, `serializePrototype`, and `loadPersistedPrototype` state APIs.
- Produces: recharge rows with `fromAddress: string | null`, `TELEGRAM_STATE_VERSION === 6`, and `detectRechargeOrder(state, orderId, receivedAmount, txHash, nowIso, fromAddress?)`.

- [ ] **Step 1: Add failing From-address lifecycle tests**

Add these behaviors to `tests/recharge-order-state.test.mjs`:

```js
test("new recharge orders start without a sender address", () => {
  const created = createRechargeOrder(
    createPrototypeState(),
    CLIENT_USER_ID,
    100,
    "2026-08-07T08:00:00Z",
  );
  assert.equal(created.order.fromAddress, null);
});

test("detected recharge stores the normalized sender address", () => {
  const created = createRechargeOrder(
    createPrototypeState(),
    CLIENT_USER_ID,
    100,
    "2026-08-07T08:00:00Z",
  );
  const detected = detectRechargeOrder(
    created.state,
    created.order.id,
    created.order.payableAmount,
    "0xfrom-address-test",
    "2026-08-07T08:01:00Z",
    "  TUserFromAddress0001  ",
  );
  assert.equal(
    detected.rechargeOrders.find((row) => row.id === created.order.id)
      .fromAddress,
    "TUserFromAddress0001",
  );
});
```

Also assert that blank non-null sender addresses throw `用户转出地址不能为空` without mutating the input.

- [ ] **Step 2: Add failing version-5 migration tests**

In `tests/telegram-client-state.test.mjs`, serialize a current payload, remove every recharge order's `fromAddress`, set `version: 5`, then load it:

```js
test("migrates v5 recharge orders with a null sender address", () => {
  const business = createPrototypeState();
  const client = createTelegramClientState();
  const payload = JSON.parse(serializePrototype(business, client));
  payload.version = 5;
  for (const order of payload.business.rechargeOrders) delete order.fromAddress;
  const restored = loadPersistedPrototype(
    JSON.stringify(payload),
    createPrototypeState(),
    createTelegramClientState(),
  );
  assert.equal(TELEGRAM_STATE_VERSION, 6);
  assert.ok(restored.business.rechargeOrders.every(
    (order) => order.fromAddress === null,
  ));
});
```

Add a version-6 validation case that rejects `fromAddress: " "`.

- [ ] **Step 3: Run the focused tests and verify RED**

Run:

```bash
cd prototype
node --import tsx --test tests/recharge-order-state.test.mjs tests/telegram-client-state.test.mjs
```

Expected: FAIL because new orders and persistence do not yet contain `fromAddress`, and version 5 is treated as the current version.

- [ ] **Step 4: Implement From-address creation and detection**

In `recharge-order-state.mjs`, add `fromAddress: null` to newly created orders. Extend detection without breaking existing callers:

```js
export function detectRechargeOrder(
  state,
  orderId,
  receivedAmount,
  txHash,
  nowIso,
  fromAddress = null,
) {
  const normalizedFromAddress = fromAddress === null
    ? null
    : String(fromAddress).trim();
  if (fromAddress !== null && !normalizedFromAddress) {
    throw new Error("用户转出地址不能为空");
  }
}
```

Place the normalization before the existing `structuredClone`. Immediately after `const order = requireOrder(next, orderId)`, assign:

```js
order.fromAddress = normalizedFromAddress;
```

Keep optional `null` for backward-compatible tests and non-chain mock paths. Update the Telegram client detection adapter to pass the fixed demo source `TUserDemoFromAddress88800001` so the interactive client creates realistic detected rows.

- [ ] **Step 5: Bump persistence to version 6**

In `telegram-client-state.mjs`:

```js
export const TELEGRAM_STATE_VERSION = 6;
const VERSION_FIVE = 5;

function migrateVersionFiveToSix(parsed) {
  if (
    !isRecord(parsed) ||
    parsed.version !== VERSION_FIVE ||
    !isValidVersionFiveBusinessState(parsed.business) ||
    !isValidClientState(parsed.client, parsed.business)
  ) throw new Error("invalid version 5 state");
  const migrated = structuredClone(parsed);
  migrated.version = TELEGRAM_STATE_VERSION;
  migrated.business.rechargeOrders = migrated.business.rechargeOrders.map(
    (order) => ({ ...order, fromAddress: null }),
  );
  return migrated;
}
```

Make `isValidVersionFiveBusinessState` validate a normalized clone with missing From addresses set to `null`. Update the v6 recharge validator so `fromAddress` is `null` or a non-empty string, `hasEmptyDetectionFields` requires `fromAddress === null`, and detected/confirming/success rows require a non-empty From address only when one was actually captured. Preserve `null` compatibility for old non-chain test flows.

Run v3 → v4 → v5 → v6 sequentially in `loadPersistedPrototype`.

- [ ] **Step 6: Add six valid demo recharge statuses**

Replace the single recharge fixture with six valid rows for:

```js
const demoRechargeStatuses = [
  ["PENDING", null],
  ["CONFIRMING", "TFromConfirming0002"],
  ["SUCCESS", "TFromSuccess0003"],
  ["REVIEW", "TFromReview0004"],
  ["EXPIRED", null],
  ["CANCELLED", null],
];
```

Give each row a unique ID, recharge number, user, cent suffix, and status-valid timestamps. Only the SUCCESS row creates a recharge record and account transaction. CONFIRMING uses `confirmations: 3`, REVIEW uses a mismatched received amount plus `reviewReason`, EXPIRED has an expiry before `business.now`, and CANCELLED has `cancelledAt`.

- [ ] **Step 7: Verify Task 1 and commit**

Run:

```bash
cd prototype
node --import tsx --test tests/recharge-order-state.test.mjs tests/telegram-client-state.test.mjs
npx eslint app/recharge-order-state.mjs app/telegram-client-state.mjs app/prototype-state.mjs tests/recharge-order-state.test.mjs tests/telegram-client-state.test.mjs
git diff --check
```

Expected: all focused tests pass and ESLint exits 0.

Commit:

```bash
git add prototype/app/recharge-order-state.mjs prototype/app/telegram-client-state.mjs prototype/app/prototype-state.mjs prototype/tests/recharge-order-state.test.mjs prototype/tests/telegram-client-state.test.mjs
git commit -m "feat: track recharge sender addresses"
```

---

### Task 2: Add a Cross-User Fund Ledger

**Files:**
- Modify: `prototype/app/user-balance-usage.mjs`
- Modify: `prototype/app/user-funds.tsx`
- Test: `prototype/tests/user-balance-usage.test.mjs`
- Test: `prototype/tests/user-funds.test.tsx`

**Interfaces:**
- Consumes: `filterUserFundTransactions`, existing fund categories, existing business-reference resolution, and `Pagination`.
- Produces: `filterAllUserFundTransactions(state, filters)` and `GlobalUserFundLedger`.

- [ ] **Step 1: Add failing cross-user selector tests**

Add to `tests/user-balance-usage.test.mjs`:

```js
test("global fund rows combine user category date and reference filters", () => {
  const state = createPrototypeState();
  const rows = filterAllUserFundTransactions(state, {
    userKeyword: "vast_0427",
    categories: ["RECHARGE"],
    fromIso: "2026-07-29T00:00:00.000Z",
    toIso: "2026-07-29T23:59:59.999Z",
    referenceKeyword: "GYRECH",
  });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].userName, "vast_0427");
  assert.equal(rows[0].userId, "TG82075421");
});
```

Add a UID keyword case and assert results are ordered by absolute timestamp newest-first.

- [ ] **Step 2: Run the selector test and verify RED**

Run:

```bash
cd prototype
node --import tsx --test tests/user-balance-usage.test.mjs
```

Expected: FAIL because `filterAllUserFundTransactions` is not exported.

- [ ] **Step 3: Implement the cross-user selector**

In `user-balance-usage.mjs`:

```js
export function filterAllUserFundTransactions(state, filters = {}) {
  const keyword = (filters.userKeyword ?? "").trim().toLocaleLowerCase();
  return state.users.flatMap((user) =>
    filterUserFundTransactions(state, user.userId, filters).map((row) => ({
      ...row,
      userName: user.userName,
      userId: user.userId,
    })),
  ).filter((row) =>
    !keyword ||
    row.userName.toLocaleLowerCase().includes(keyword) ||
    row.userId.toLocaleLowerCase().includes(keyword)
  ).sort(newestFirst);
}
```

Do not store the result in state or persistence.

- [ ] **Step 4: Add failing rendered global-ledger tests**

Import `GlobalUserFundLedger` in `tests/user-funds.test.tsx` and render it with the prototype state. Assert:

```tsx
assert.deepEqual(
  renderer.root.findAllByType("th").map(textContent),
  ["发生时间", "用户名 / UID", "资金类型", "收支方向", "变动金额", "变动后余额", "关联业务单号", "操作人"],
);
await fillInput(renderer.root, "资金用户关键词", "vast_0427");
await changeSelect(renderer.root, "全局资金类型", "RECHARGE");
await clickButton(renderer.root, "查询");
assert.equal(ledgerRows(renderer.root).length, 1);
assert.match(textContent(ledgerRows(renderer.root)[0]), /vast_0427TG82075421/);
```

Also test date validation, reset, no-result text, 10/20 pagination, recharge deep link, and rental deep link.

- [ ] **Step 5: Run the rendered tests and verify RED**

Run:

```bash
cd prototype
node --import tsx --test tests/user-funds.test.tsx
```

Expected: FAIL because `GlobalUserFundLedger` is missing.

- [ ] **Step 6: Implement `GlobalUserFundLedger`**

Add a global draft shape to `user-funds.tsx`:

```ts
type GlobalFundDraft = FundDraft & { userKeyword: string };
type GlobalFundRow = FundRow & { userName: string; userId: string };
type GlobalFundLedgerFiltersProps = {
  draft: GlobalFundDraft;
  setDraft: Dispatch<SetStateAction<GlobalFundDraft>>;
  error: string;
  onApply: () => void;
  onReset: () => void;
};
type GlobalFundLedgerTableProps = {
  rows: GlobalFundRow[];
  emptyMessage: string;
  onOpenRechargeOrder: (referenceNo: string) => void;
  onOpenRental: (referenceNo: string) => void;
};

export function GlobalUserFundLedger({
  state,
  onOpenRechargeOrder,
  onOpenRental,
}: {
  state: BusinessState;
  onOpenRechargeOrder: (referenceNo: string) => void;
  onOpenRental: (referenceNo: string) => void;
}) {
  const emptyDraft: GlobalFundDraft = {
    userKeyword: "",
    fromDate: "",
    toDate: "",
    preset: "ALL",
    reference: "",
  };
  const [draft, setDraft] = useState<GlobalFundDraft>(emptyDraft);
  const [applied, setApplied] = useState<GlobalFundDraft>(emptyDraft);
  const [error, setError] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const allRows = filterAllUserFundTransactions(state, {}) as GlobalFundRow[];
  const rows = filterAllUserFundTransactions(state, {
    userKeyword: applied.userKeyword,
    fromIso: applied.fromDate ? `${applied.fromDate}T00:00:00.000Z` : "",
    toIso: applied.toDate ? `${applied.toDate}T23:59:59.999Z` : "",
    categories: PRESET_CATEGORIES[applied.preset],
    referenceKeyword: applied.reference,
  }) as GlobalFundRow[];
  const pageData = paginateRows(rows, page, pageSize) as {
    rows: GlobalFundRow[];
    page: number;
  };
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
    setDraft(emptyDraft);
    setApplied(emptyDraft);
    setPage(1);
    setError("");
  };
  return (
    <section className="global-fund-ledger" aria-label="全局用户资金明细">
      <GlobalFundLedgerFilters
        draft={draft}
        setDraft={setDraft}
        error={error}
        onApply={apply}
        onReset={reset}
      />
      <GlobalFundLedgerTable
        rows={pageData.rows}
        emptyMessage={
          allRows.length
            ? "没有符合当前条件的资金明细"
            : "暂无用户资金变动"
        }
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
```

Define `GlobalFundLedgerFilters` and `GlobalFundLedgerTable` in the same file. The filter component renders `资金用户关键词`, start date, end date, `全局资金类型`, reference number, 查询 and 重置. The table component renders the exact eight tested columns, shows only `afterBalance` in “变动后余额”, and reuses the existing accessible business-reference buttons. Use `没有符合当前条件的资金明细` for an empty result and `暂无用户资金变动` only when the whole ledger is empty.

- [ ] **Step 7: Verify Task 2 and commit**

Run:

```bash
cd prototype
node --import tsx --test tests/user-balance-usage.test.mjs tests/user-funds.test.tsx
npx eslint app/user-balance-usage.mjs app/user-funds.tsx tests/user-balance-usage.test.mjs tests/user-funds.test.tsx
git diff --check
```

Commit:

```bash
git add prototype/app/user-balance-usage.mjs prototype/app/user-funds.tsx prototype/tests/user-balance-usage.test.mjs prototype/tests/user-funds.test.tsx
git commit -m "feat: add global user fund ledger"
```

---

### Task 3: Integrate the Fund Tab and Simplify User Accounts

**Files:**
- Modify: `prototype/app/user-admin.tsx`
- Modify: `prototype/app/globals.css`
- Test: `prototype/tests/user-admin.test.tsx`

**Interfaces:**
- Consumes: `GlobalUserFundLedger` from Task 2, existing recharge focus token, and existing rental navigation callback.
- Produces: four ordered user-center tabs and a nine-column user account list with exception-only balance warnings.

- [ ] **Step 1: Add failing user-center tab and column tests**

Update `tests/user-admin.test.tsx` to require:

```tsx
assert.deepEqual(
  renderer.root.findByProps({ "aria-label": "用户中心页面" })
    .findAllByType("button").map(textContent),
  ["用户账户", "资金明细", "充值订单", "充值配置"],
);
assert.deepEqual(
  renderer.root.findAllByType("th").slice(0, 9).map(textContent),
  ["用户名", "UID", "当前余额", "累计充值", "累计消费", "后台净调整", "最近资金变动", "账户状态", "操作"],
);
```

For a balanced row, assert no `账务平衡` text. For a deliberately inconsistent user, assert `余额异常` appears in the current-balance cell.

Click “资金明细”, then assert the global ledger region is rendered. Click a recharge reference and assert the exact recharge drawer opens after switching to “充值订单”.

- [ ] **Step 2: Run the integration tests and verify RED**

Run:

```bash
cd prototype
node --import tsx --test tests/user-admin.test.tsx
```

Expected: FAIL because the funds tab and simplified account columns are not present.

- [ ] **Step 3: Integrate the fourth tab**

Change the page tab type and tab list:

```ts
type UserCenterTab = "account" | "funds" | "orders" | "settings";

const userCenterTabs = [
  ["account", "用户账户"],
  ["funds", "资金明细"],
  ["orders", "充值订单"],
  ["settings", "充值配置"],
] as const;
```

Render `GlobalUserFundLedger` when `userCenterTab === "funds"`. Its recharge callback sets the exact focus token and switches to `orders`; its rental callback forwards the exact reference to `onOpenRental`.

- [ ] **Step 4: Remove normal reconciliation noise**

Remove the “资金状态” header and cell. Change the current-balance cell to:

```tsx
<td className="fund-money-cell user-current-balance">
  <span>{money(user.currentBalance)}</span>
  {!user.isBalanced && (
    <span className="fund-inline-risk" role="status">
      <span aria-hidden="true">!</span>余额异常
    </span>
  )}
</td>
```

Keep `fund-risk-row` for visual scanability and retain the full reconciliation formula inside `UserBalanceSummary` in the detail drawer.

- [ ] **Step 5: Add minimal integration styles**

In `globals.css`, add compact inline warning styles and ensure four equal user-center tabs:

```css
.user-center-tabs { grid-template-columns: repeat(4, minmax(0, 1fr)); }
.user-current-balance { display: flex; align-items: center; gap: 7px; }
.fund-inline-risk { display: inline-flex; align-items: center; gap: 3px; color: #e5484d; font-size: 10px; font-weight: 700; white-space: nowrap; }
```

- [ ] **Step 6: Verify Task 3 and commit**

Run:

```bash
cd prototype
node --import tsx --test tests/user-admin.test.tsx tests/user-funds.test.tsx
npx eslint app/user-admin.tsx app/user-funds.tsx tests/user-admin.test.tsx tests/user-funds.test.tsx
git diff --check
```

Commit:

```bash
git add prototype/app/user-admin.tsx prototype/app/globals.css prototype/tests/user-admin.test.tsx
git commit -m "feat: integrate user fund ledger tab"
```

---

### Task 4: Redesign Recharge Order Presentation

**Files:**
- Modify: `prototype/app/recharge-admin.tsx`
- Modify: `prototype/app/globals.css`
- Test: `prototype/tests/recharge-admin.test.tsx`
- Test: `prototype/tests/rendered-html.test.mjs`

**Interfaces:**
- Consumes: six demo statuses and `fromAddress` from Task 1.
- Produces: exact eleven-column recharge order table, compact metrics/filter layout, copyable From/hash values, and From address in the drawer.

- [ ] **Step 1: Add failing recharge-table acceptance tests**

In `tests/recharge-admin.test.tsx`, require the exact headers:

```tsx
assert.deepEqual(
  renderer.root.findAllByType("th").map(textContent),
  [
    "充值订单号", "创建时间", "过期时间", "用户名 / UID", "From 地址",
    "基础金额", "应付金额", "实收金额", "状态", "交易哈希", "操作",
  ],
);
```

Assert the restored fixture renders all six visible labels, `DETECTED` and `CONFIRMING` both use `确认中`, missing From addresses render `—`, and a detected row renders its full sender address in `title`/accessible text.

Open details and assert `用户转出地址` appears separately from `统一收款地址`.

- [ ] **Step 2: Add failing copy-interaction tests**

Render the panel with `globalThis.navigator.clipboard.writeText` replaced by a capture function. Click `复制用户转出地址：<address>` and `复制交易哈希：<hash>`, then assert the exact full values were written and the toast text is `用户转出地址已复制` / `交易哈希已复制`. Restore the original navigator after the test.

- [ ] **Step 3: Run recharge UI tests and verify RED**

Run:

```bash
cd prototype
node --import tsx --test tests/recharge-admin.test.tsx tests/rendered-html.test.mjs
```

Expected: FAIL on headers, statuses, From address, and copy actions.

- [ ] **Step 4: Implement the simplified status and table**

Change the label map so both chain detection states are simple:

```ts
const statusLabel: Record<string, string> = {
  PENDING: "待支付",
  DETECTED: "确认中",
  CONFIRMING: "确认中",
  SUCCESS: "已到账",
  REVIEW: "人工复核",
  EXPIRED: "已过期",
  CANCELLED: "已取消",
};
```

Render the exact eleven columns from the test. Remove the unique-suffix column from the list but retain it in details. Put `createdAt` and `expiresAt` in separate cells immediately after `rechargeNo`.

- [ ] **Step 5: Add accessible copy buttons**

Add a local component:

```tsx
function CopyableChainValue({
  label,
  value,
  onCopied,
}: {
  label: string;
  value: string | null;
  onCopied: (message: string) => void;
}) {
  if (!value) return <span>—</span>;
  return (
    <button
      type="button"
      className="chain-value-button"
      title={value}
      aria-label={`复制${label}：${value}`}
      onClick={async () => {
        await globalThis.navigator?.clipboard?.writeText(value);
        onCopied(`${label}已复制`);
      }}
    >
      {value}
    </button>
  );
}
```

Use it for From address and transaction hash in the list. Add `DetailItem label="用户转出地址"` before the unified receiving address in the drawer.

- [ ] **Step 6: Compact metrics and filters**

Scope compact behavior to the recharge page instead of shrinking other user-center cards:

```css
.recharge-metrics { grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; }
.recharge-metrics .user-metric-card { min-height: 78px; padding: 14px 16px; }
.recharge-filter { grid-template-columns: minmax(260px, 1.5fr) minmax(140px, .7fr) 150px 150px auto auto; }
.recharge-table-panel table { min-width: 1520px; }
.chain-value-button { max-width: 170px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: #2878d0; }
@media (max-width: 1200px) {
  .recharge-metrics { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .recharge-filter { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
```

Keep the outer page overflow-free; only `.table-wrap` may scroll horizontally.

- [ ] **Step 7: Verify Task 4 and commit**

Run:

```bash
cd prototype
node --import tsx --test tests/recharge-admin.test.tsx tests/rendered-html.test.mjs
npx eslint app/recharge-admin.tsx tests/recharge-admin.test.tsx tests/rendered-html.test.mjs
git diff --check
```

Commit:

```bash
git add prototype/app/recharge-admin.tsx prototype/app/globals.css prototype/tests/recharge-admin.test.tsx prototype/tests/rendered-html.test.mjs
git commit -m "feat: simplify recharge order operations"
```

---

### Task 5: Full Acceptance and Local Browser Verification

**Files:**
- Modify only if a verified acceptance defect requires a focused fix: files already listed in Tasks 1–4.
- Test: all `prototype/tests/*.test.mjs` and `prototype/tests/*.test.tsx`.

**Interfaces:**
- Consumes: complete Task 1–4 implementation.
- Produces: final test evidence and a locally running prototype at `http://localhost:3000/`.

- [ ] **Step 1: Run final automated quality gates**

Run:

```bash
cd prototype
npx eslint app/recharge-order-state.mjs app/telegram-client-state.mjs app/prototype-state.mjs app/user-balance-usage.mjs app/user-funds.tsx app/user-admin.tsx app/recharge-admin.tsx tests/recharge-order-state.test.mjs tests/telegram-client-state.test.mjs tests/user-balance-usage.test.mjs tests/user-funds.test.tsx tests/user-admin.test.tsx tests/recharge-admin.test.tsx tests/rendered-html.test.mjs
npm test
git diff --check
```

Expected: typecheck and production build pass, all tests have zero failures, target ESLint has zero errors or warnings, and diff check is clean.

- [ ] **Step 2: Verify 1440px behavior in the local browser**

Open `http://localhost:3000/`, restore demo data, and verify:

1. User Center tabs are ordered account, funds, recharge orders, recharge settings.
2. Normal users have no reconciliation badge; an injected inconsistent browser state shows `余额异常` only beside the balance.
3. Global fund filters combine user, date, type, and reference; reset restores all rows.
4. Recharge and rental references open the exact business drawers.
5. Recharge orders show six visible statuses, separate created/expiry columns, From address, and stable disabled actions.
6. From address and hash copy the complete untruncated values.
7. Drawer shows both user From address and unified receiving address.

- [ ] **Step 3: Verify 1180px responsive behavior**

Set the viewport to 1180 × 900 and assert:

```js
({
  viewport: innerWidth,
  documentScrollWidth: document.documentElement.scrollWidth,
  rechargeTableScrolls: document.querySelector(".recharge-table-panel .table-wrap").scrollWidth >
    document.querySelector(".recharge-table-panel .table-wrap").clientWidth,
})
```

Expected: `documentScrollWidth === viewport`, while `rechargeTableScrolls === true`. Confirm compact metrics and filters wrap to two columns without overlap.

- [ ] **Step 4: Restore demo state and finalize the browser tab**

Click `恢复演示数据`, reset the viewport, confirm no console errors, and leave one `http://localhost:3000/` tab marked deliverable. Do not stop the existing local server.

- [ ] **Step 5: Route any verified defect back through its owning task**

If browser verification exposes a defect, add a failing automated test in the exact Task 1–4 test file that owns the behavior, run it to verify RED, implement the smallest fix in that task's production file, rerun its focused command, and commit with that task's listed files. If no defect appears, do not create an empty commit.

---

## Final Review Checklist

- [ ] Every requirement in `docs/superpowers/specs/2026-08-07-recharge-orders-fund-ledger-design.md` maps to a task above.
- [ ] `fromAddress` is distinct from the unified receiving `address` in data, list, drawer, and copy behavior.
- [ ] Persistence versions 3, 4, 5, and 6 load through explicit sequential migrations.
- [ ] Global fund rows are derived from `accountTransactions` and never persisted separately.
- [ ] The six visible recharge statuses exist after restoring demo data.
- [ ] User account list has no normal-state reconciliation column or badge.
- [ ] Existing recharge, review, rental, freeze, adjustment, and Telegram client flows remain green.
- [ ] Automated tests, targeted lint, diff check, 1440px verification, and 1180px verification pass.
