# Manual Verification Code Orders Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the Telegram client's automatic Mock-code delivery with a five-minute manual verification-code request that an administrator claims and completes from a new backend “收码订单” tab.

**Architecture:** Add a focused pure-state module for verification-code order creation, claiming, completion, failure, filtering, and expiration. Persist that collection in the existing shared prototype state so the admin and Telegram views stay synchronized at the same URL; keep the UI changes inside the existing resource-management and Telegram client components.

**Tech Stack:** Next.js 16, React 19, TypeScript/TSX, JavaScript ESM state modules, Node test runner, react-test-renderer, existing CSS system.

## Global Constraints

- “号码资源管理”页签顺序必须是“号码池、收码订单、套餐配置”。
- 同一租赁订单同时只能存在一笔 `PENDING` 或 `PROCESSING` 收码订单。
- 收码订单创建后 5 分钟超时，`EXPIRED` 和 `FAILED` 均不扣套餐次数。
- 只有 `COMPLETED` 扣减一次限次套餐额度；无限次套餐只累计使用记录。
- 管理员领取后必须锁定给领取人；非领取人不能提交或失败订单。
- 验证码只允许 5～6 位纯数字。
- 后台列表完成记录只展示脱敏验证码，不展示完整验证码。
- 不接入真实 Telegram、短信供应商、WebSocket、附件上传或权限服务。

---

### Task 1: Verification-code order domain state

**Files:**
- Create: `prototype/app/verification-code-order-state.mjs`
- Create: `prototype/tests/verification-code-order-state.test.mjs`

**Interfaces:**
- Produces: `createVerificationCodeOrder(businessState, rentalId, userId, nowIso) -> { business, order }`.
- Produces: `claimVerificationCodeOrder(businessState, orderId, operator, nowIso) -> businessState`.
- Produces: `completeVerificationCodeOrder(businessState, orderId, operator, code, nowIso) -> businessState`.
- Produces: `failVerificationCodeOrder(businessState, orderId, operator, reason, nowIso) -> businessState`.
- Produces: `expireVerificationCodeOrders(businessState, nowIso) -> businessState`.
- Produces: `filterVerificationCodeOrders(orders, numbers, filters) -> order[]`.
- Produces: `maskVerificationCode(code) -> string`.

- [ ] **Step 1: Write failing lifecycle tests**

Create tests that prove uniqueness, ownership, expiration, validation, and exactly-once quota behavior:

```js
test("reuses the unfinished request for the same rental", () => {
  const first = createVerificationCodeOrder(state, 101, "TG82075421", now);
  const second = createVerificationCodeOrder(first.business, 101, "TG82075421", now);
  assert.equal(second.order.id, first.order.id);
  assert.equal(second.business.verificationCodeOrders.length, 1);
});

test("only the claiming administrator can submit 5 or 6 digits", () => {
  const created = createVerificationCodeOrder(state, 101, "TG82075421", now);
  const claimed = claimVerificationCodeOrder(created.business, created.order.id, "vast", now);
  assert.throws(
    () => completeVerificationCodeOrder(claimed, created.order.id, "other", "68392", now),
    /其他管理员/,
  );
  assert.throws(
    () => completeVerificationCodeOrder(claimed, created.order.id, "vast", "1234", now),
    /5至6位数字/,
  );
});

test("completion consumes quota exactly once while timeout consumes none", () => {
  const created = createVerificationCodeOrder(state, 101, "TG82075421", now);
  const claimed = claimVerificationCodeOrder(created.business, created.order.id, "vast", now);
  const completed = completeVerificationCodeOrder(claimed, created.order.id, "vast", "683921", now);
  assert.equal(completed.rentals.find((row) => row.id === 101).usedUsageCount, 2);
  assert.throws(
    () => completeVerificationCodeOrder(completed, created.order.id, "vast", "683921", now),
    /已结束/,
  );
});
```

- [ ] **Step 2: Run the new test file and verify RED**

Run: `cd prototype && node --test tests/verification-code-order-state.test.mjs`

Expected: FAIL because `verification-code-order-state.mjs` does not exist.

- [ ] **Step 3: Implement the pure domain functions**

Use this order shape and terminal-state contract:

```js
{
  id,
  requestNo: `GYCODE${compactUtc(nowIso)}${String(id).padStart(4, "0")}`,
  rentalId,
  numberId: rental.numberId,
  userId: rental.userId,
  userName: rental.userName,
  status: "PENDING",
  requestedAt: nowIso,
  expiresAt: new Date(Date.parse(nowIso) + 300_000).toISOString(),
  handler: null,
  processingAt: null,
  completedAt: null,
  failedAt: null,
  verificationCode: null,
  maskedCode: null,
  failureReason: null,
}
```

`completeVerificationCodeOrder` must change the order to `COMPLETED`, store the full code for client delivery, store `maskVerificationCode(code)` for backend display, increment `usedUsageCount`, update `QUOTA_USED` only when the limited quota becomes exhausted, and append one masked rental usage record containing `codeOrderId`.

- [ ] **Step 4: Run domain tests and verify GREEN**

Run: `cd prototype && node --test tests/verification-code-order-state.test.mjs`

Expected: all new lifecycle tests PASS.

- [ ] **Step 5: Commit the domain state**

```bash
git add prototype/app/verification-code-order-state.mjs prototype/tests/verification-code-order-state.test.mjs
git commit -m "feat: add manual verification code order state"
```

### Task 2: Fixtures, timed expiration, and persisted-state migration

**Files:**
- Modify: `prototype/app/prototype-state.mjs`
- Modify: `prototype/app/telegram-client-state.mjs`
- Modify: `prototype/tests/prototype-state.test.mjs`
- Modify: `prototype/tests/telegram-client-state.test.mjs`

**Interfaces:**
- Consumes: `expireVerificationCodeOrders` from Task 1.
- Produces: `business.verificationCodeOrders` with all five visible statuses.
- Produces: `client.activeCodeOrderId: number | null`.
- Produces: storage schema version `7` and a lossless version-6-to-7 migration.

- [ ] **Step 1: Add failing fixture, expiration, and migration tests**

Assert that fresh demo state contains `PENDING`, `PROCESSING`, `COMPLETED`, `EXPIRED`, and `FAILED`; timed synchronization expires a pending request without changing the rental usage count; and a serialized version-6 payload gains an empty `verificationCodeOrders` collection plus `activeCodeOrderId: null`.

```js
assert.deepEqual(
  new Set(createPrototypeState().verificationCodeOrders.map((row) => row.status)),
  new Set(["PENDING", "PROCESSING", "COMPLETED", "EXPIRED", "FAILED"]),
);
assert.equal(TELEGRAM_STATE_VERSION, 7);
```

- [ ] **Step 2: Run focused tests and verify RED**

Run: `cd prototype && node --test tests/prototype-state.test.mjs tests/telegram-client-state.test.mjs`

Expected: FAIL because the collection, version-7 migration, and client field do not exist.

- [ ] **Step 3: Add fixtures and timed synchronization**

Add five internally consistent fixture rows linked to existing rentals/users. Include `verificationCodeOrders` in `createPrototypeState()`, and finish `synchronizeTimedState()` with:

```js
return expireVerificationCodeOrders(
  expireRechargeOrders(next, nowIso),
  nowIso,
);
```

- [ ] **Step 4: Add version-7 persistence validation and migration**

Add `isVerificationCodeOrderRow`, require the collection in current business-state validation, add `activeCodeOrderId` validation against that collection, and migrate version 6 with:

```js
function migrateVersionSixToSeven(parsed) {
  const migrated = structuredClone(parsed);
  migrated.version = 7;
  migrated.business.verificationCodeOrders = [];
  migrated.client.activeCodeOrderId = null;
  return migrated;
}
```

Update existing migration assertions from version 6 to version 7 without weakening the malformed-payload rejection tests.

- [ ] **Step 5: Run focused tests and verify GREEN**

Run: `cd prototype && node --test tests/prototype-state.test.mjs tests/telegram-client-state.test.mjs`

Expected: all focused tests PASS.

- [ ] **Step 6: Commit persisted state support**

```bash
git add prototype/app/prototype-state.mjs prototype/app/telegram-client-state.mjs prototype/tests/prototype-state.test.mjs prototype/tests/telegram-client-state.test.mjs
git commit -m "feat: persist verification code orders"
```

### Task 3: Backend “收码订单” tab and processing interaction

**Files:**
- Modify: `prototype/app/rental-admin.tsx`
- Modify: `prototype/app/globals.css`
- Modify: `prototype/tests/rental-admin.test.tsx`
- Modify: `prototype/tests/rendered-html.test.mjs`

**Interfaces:**
- Consumes: Task 1 lifecycle and filtering functions.
- Produces: `ResourceTab = "numbers" | "codeOrders" | "packages"`.
- Produces: exported `VerificationCodeOrdersPage` React component for focused interaction tests.

- [ ] **Step 1: Write failing backend rendering and interaction tests**

Render the resource page, select “收码订单”, and assert the five statuses, fields, uniform action labels, claim lock, numeric validation, completion, and failure-reason requirement.

```tsx
await clickButton(renderer.root, "收码订单");
assert.match(textContent(renderer.root), /待处理/);
assert.match(textContent(renderer.root), /处理中/);
assert.match(textContent(renderer.root), /已完成/);
assert.match(textContent(renderer.root), /已超时/);
assert.match(textContent(renderer.root), /处理失败/);
```

The processing test must click “处理”, fill the input labeled “验证码”, submit “提交验证码”, and assert that the selected request becomes `COMPLETED` and its linked limited rental count increments once.

- [ ] **Step 2: Run backend tests and verify RED**

Run: `cd prototype && node --import tsx --test tests/rental-admin.test.tsx tests/rendered-html.test.mjs`

Expected: FAIL because the new tab and processing page are absent.

- [ ] **Step 3: Add the tab, summary, filters, and table**

Insert the resource tabs in this exact order:

```tsx
<button>号码池</button>
<button>收码订单</button>
<button>套餐配置</button>
```

Build four compact metrics (待处理、处理中、今日完成、已超时), keyword/status filters, and the exact table columns from the design. Use “查看详情” on every row and “处理” on every row; disable “处理” for terminal states or a request owned by another administrator.

- [ ] **Step 4: Add the processing drawer**

The drawer must display the request timeline and context. For `PENDING`, “处理” calls `claimVerificationCodeOrder(..., "vast", nowIso)`. For a request claimed by `vast`, show input `aria-label="验证码"`, “提交验证码”, “处理失败”, and a required failure-reason field. Catch domain errors and surface them through the existing toast.

- [ ] **Step 5: Add focused styles**

Add `.code-order-metrics`, `.code-order-filter`, `.code-order-table`, `.code-order-countdown`, and `.code-order-detail` rules. Reuse the existing panel, status-pill, table, drawer, form, button, and disabled-control styles; keep wide-table overflow inside `.table-wrap`.

- [ ] **Step 6: Run backend tests and verify GREEN**

Run: `cd prototype && node --import tsx --test tests/rental-admin.test.tsx tests/rendered-html.test.mjs`

Expected: all focused backend tests PASS.

- [ ] **Step 7: Commit the backend interaction**

```bash
git add prototype/app/rental-admin.tsx prototype/app/globals.css prototype/tests/rental-admin.test.tsx prototype/tests/rendered-html.test.mjs
git commit -m "feat: add verification code order queue"
```

### Task 4: Telegram manual request, progress, and delivery scenes

**Files:**
- Modify: `prototype/app/telegram-client-state.mjs`
- Modify: `prototype/app/telegram-client.tsx`
- Modify: `prototype/app/globals.css`
- Modify: `prototype/tests/telegram-client-state.test.mjs`
- Modify: `prototype/tests/telegram-personal-center.test.tsx`

**Interfaces:**
- Consumes: `createVerificationCodeOrder` and the persisted `activeCodeOrderId`.
- Produces: `startClientVerificationCodeRequest(businessState, clientState, rentalId, nowIso) -> { business, client, order }`.
- Produces: `synchronizeClientVerificationCode(businessState, clientState) -> clientState`.
- Produces: client scenes `CODE_WAITING`, `CODE_SUCCESS`, and `CODE_FAILED`.

- [ ] **Step 1: Write failing client state and UI tests**

Cover request creation, duplicate click reuse, pending/processing copy, completed delivery, timeout/failure retry, and absence of automatic code generation.

```js
const first = startClientVerificationCodeRequest(business, client, 101, now);
const again = startClientVerificationCodeRequest(first.business, first.client, 101, now);
assert.equal(again.order.id, first.order.id);
assert.equal(again.client.scene, "CODE_WAITING");

const synced = synchronizeClientVerificationCode(completedBusiness, again.client);
assert.equal(synced.scene, "CODE_SUCCESS");
assert.equal(synced.lastVerificationCode, "68392");
```

Add a source/render assertion that `startReceivingCode` no longer contains `setTimeout` or the hard-coded value `68392`.

- [ ] **Step 2: Run client tests and verify RED**

Run: `cd prototype && node --import tsx --test tests/telegram-client-state.test.mjs tests/telegram-personal-center.test.tsx`

Expected: FAIL because manual request synchronization functions and scenes are absent.

- [ ] **Step 3: Implement client request and synchronization helpers**

`startClientVerificationCodeRequest` must enforce ownership through Task 1, set `activeRentalId`, set `activeCodeOrderId`, and enter `CODE_WAITING`. `synchronizeClientVerificationCode` must enter `CODE_SUCCESS` once and append one full-code client usage record keyed by `codeOrderId`; `EXPIRED` and `FAILED` must enter `CODE_FAILED` without adding usage.

- [ ] **Step 4: Replace automatic timers with manual request UI**

Change the action label to “获取验证码”. Replace the automatic `receiveMockCode(..., "68392")` path with `startClientVerificationCodeRequest`. The waiting scene must show the request number, pending/processing status, and `MM:SS` derived from `expiresAt`; provide “刷新进度” and “返回租赁详情”. The failed scene must state “本次未扣次数” and provide “重新获取”.

- [ ] **Step 5: Synchronize when shared business state changes**

Add a guarded effect that calls `synchronizeClientVerificationCode` only when the returned client state differs in scene, last code, or usage-record count. This lets an admin complete an order, switch back to the client, and immediately see the result without creating duplicate records.

- [ ] **Step 6: Run client tests and verify GREEN**

Run: `cd prototype && node --import tsx --test tests/telegram-client-state.test.mjs tests/telegram-personal-center.test.tsx`

Expected: all focused client tests PASS.

- [ ] **Step 7: Commit the Telegram flow**

```bash
git add prototype/app/telegram-client-state.mjs prototype/app/telegram-client.tsx prototype/app/globals.css prototype/tests/telegram-client-state.test.mjs prototype/tests/telegram-personal-center.test.tsx
git commit -m "feat: connect Telegram client to manual code queue"
```

### Task 5: Full regression and visual verification

**Files:**
- Modify only files required by failures found in this task.

**Interfaces:**
- Consumes: completed backend and Telegram flow.
- Produces: a locally verified prototype with no type, build, test, console, or primary-flow failures.

- [ ] **Step 1: Run static checks**

Run: `cd prototype && npm run typecheck`

Expected: PASS with no TypeScript errors.

Run: `cd prototype && npm run lint`

Expected: PASS with no ESLint errors.

- [ ] **Step 2: Run the complete automated suite**

Run: `cd prototype && npm test`

Expected: typecheck, build, and every Node/react-test-renderer test PASS.

- [ ] **Step 3: Start the local prototype**

Run: `cd prototype && npm run dev`

Expected: the application serves successfully on the reported localhost URL.

- [ ] **Step 4: Verify the full browser story**

In the admin view, open “号码资源管理 → 收码订单”, verify all statuses, claim a pending request, submit a 5–6 digit code, and confirm the row becomes completed with a masked code. Switch through “客户端原型”, open the linked rental, and confirm the full code and remaining quota appear. Also verify an expired or failed request offers retry and does not change quota.

- [ ] **Step 5: Check browser quality signals**

Verify no console errors, no whole-page horizontal overflow at 1440px and 1180px, and that the code-order table scrolls only inside its table container when needed.

- [ ] **Step 6: Commit any verification fixes**

```bash
git add prototype
git commit -m "fix: polish manual code order prototype"
```
