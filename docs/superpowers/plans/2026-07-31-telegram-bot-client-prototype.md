# Telegram Bot Client Prototype Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a fully clickable Telegram Android-style number-rental Bot client to the existing admin prototype, with same-address switching and shared persisted Mock state.

**Architecture:** Keep `rental-admin.tsx` as the shared prototype shell and admin view owner, and render a separate `telegram-client.tsx` when client mode is active. Put business transitions in pure functions in `telegram-client-state.mjs`; both views consume the same `numbers`, `packages`, and `rentals` state so client actions are visible in the admin immediately.

**Tech Stack:** React 19, TypeScript, vinext/Vite, Lucide React, CSS, Node test runner, localStorage.

## Global Constraints

- Do not add a backend, Telegram Bot API, real payment, blockchain, phone, or SMS integration.
- Keep both prototypes at the same URL and switch view modes without routing.
- Use only local Mock data and simulated delays.
- Persist client balance, orders, rentals, usage records, and current client state in localStorage.
- Support desktop presentation and approximately 390px mobile width.
- Render the client as live HTML/CSS; do not substitute screenshots.
- Every primary inline button and keyboard button must produce a visible state transition.
- Reuse existing numbers, packages, rental statuses, UTC clock, and state synchronization.

---

## File Map

- Create `prototype/app/telegram-client-state.mjs`: pure client state, order, payment, coupon, code, renewal, and upgrade transitions.
- Create `prototype/app/telegram-client.tsx`: Telegram device shell, chat scenes, inline buttons, keyboard, dialogs, loading, and toasts.
- Create `prototype/tests/telegram-client-state.test.mjs`: unit tests for all client business transitions.
- Modify `prototype/app/rental-admin.tsx`: same-address view switch, shared persistence, reset behavior, and client entry button.
- Modify `prototype/app/globals.css`: Telegram client visual system and responsive layout.
- Modify `prototype/tests/rendered-html.test.mjs`: integration assertions for entry, client rendering, responsive semantics, and return action.

### Task 1: Client State and Persistence Contract

**Files:**
- Create: `prototype/app/telegram-client-state.mjs`
- Create: `prototype/tests/telegram-client-state.test.mjs`

**Interfaces:**
- Consumes: `createPrototypeState()`, `synchronizeTimedState(state, nowIso)`, and the existing number/package/rental shapes.
- Produces:
  - `createTelegramClientState(): TelegramClientState`
  - `loadPersistedPrototype(storageValue, fallbackBusinessState, fallbackClientState)`
  - `serializePrototype(businessState, clientState): string`
  - `getClientOrderTotal(order): number`
  - `getApplicablePackages(packages, numberId): Package[]`
  - `getClientNumbers(numbers, category, page, pageSize)`

- [ ] **Step 1: Write failing state contract tests**

```js
test("client state starts at home with zero balance", () => {
  const client = createTelegramClientState();
  assert.equal(client.scene, "HOME");
  assert.equal(client.balance, 0);
});

test("persisted state round-trips with a version", () => {
  const encoded = serializePrototype(business, client);
  const restored = loadPersistedPrototype(encoded, fallbackBusiness, fallbackClient);
  assert.equal(restored.client.balance, client.balance);
  assert.equal(restored.business.numbers.length, business.numbers.length);
});

test("number list is priority sorted and paged by five", () => {
  const result = getClientNumbers(business.numbers, "HAS_FOUR", 1, 5);
  assert.equal(result.rows.length, 5);
  assert.deepEqual(result.rows.map((item) => item.priority), [...result.rows.map((item) => item.priority)].sort((a, b) => a - b));
});
```

- [ ] **Step 2: Run the new state tests and verify the missing-module failure**

Run: `cd prototype && node --test tests/telegram-client-state.test.mjs`

Expected: FAIL because `telegram-client-state.mjs` does not exist.

- [ ] **Step 3: Implement initial client state, versioned persistence, package filtering, and five-row paging**

```js
export const TELEGRAM_STORAGE_KEY = "haobot.telegram-prototype.v1";
export function createTelegramClientState() {
  return {
    scene: "HOME",
    balance: 0,
    selectedCategory: null,
    numberPage: 1,
    selectedNumberId: null,
    selectedPackageId: null,
    activeOrderId: null,
    appliedCoupon: null,
    messages: [],
    usageRecords: [],
  };
}
```

`loadPersistedPrototype` must reject malformed JSON or a non-`1` version and return structured clones of both fallbacks.

- [ ] **Step 4: Run the state tests**

Run: `cd prototype && node --test tests/telegram-client-state.test.mjs`

Expected: PASS.

- [ ] **Step 5: Commit the state contract**

```bash
git add prototype/app/telegram-client-state.mjs prototype/tests/telegram-client-state.test.mjs
git commit -m "feat: add telegram client state contract"
```

### Task 2: Same-Address Shell, Shared Clock, and Persistence

**Files:**
- Modify: `prototype/app/rental-admin.tsx`
- Modify: `prototype/tests/rendered-html.test.mjs`

**Interfaces:**
- Consumes: Task 1 persistence functions and existing `synchronizeTimedState`.
- Produces:
  - `viewMode: "ADMIN" | "TELEGRAM"`
  - shared `state`, `setState`, `clientState`, `setClientState`, and `nowIso`
  - `resetPrototype()` clearing `TELEGRAM_STORAGE_KEY`
  - `onOpenClient()` and `onReturnAdmin()` callbacks.

- [ ] **Step 1: Add failing rendered-source assertions**

```js
assert.match(source, /客户端原型/);
assert.match(source, /viewMode/);
assert.match(source, /TELEGRAM_STORAGE_KEY/);
assert.match(source, /<TelegramClientPrototype/);
```

- [ ] **Step 2: Run the integration test and verify it fails**

Run: `cd prototype && npm run build && node --test tests/rendered-html.test.mjs`

Expected: FAIL because the admin shell has no client mode or entry.

- [ ] **Step 3: Add shared view mode and persistence**

Initialize business and client states from `localStorage` inside a mount effect, guard persistence with a `hydrated` boolean, and save `{ version: 1, business, client }` after every relevant state change. Continue advancing `nowIso` once per second and synchronize timed business state before persistence.

- [ ] **Step 4: Add the header entry and conditional client rendering**

The admin top-right action must read `客户端原型`. In Telegram mode render:

```tsx
<TelegramClientPrototype
  businessState={state}
  setBusinessState={setState}
  clientState={clientState}
  setClientState={setClientState}
  nowIso={nowIso}
  onReturnAdmin={() => setViewMode("ADMIN")}
/>
```

- [ ] **Step 5: Make reset clear persisted state**

`resetPrototype()` must call `window.localStorage.removeItem(TELEGRAM_STORAGE_KEY)`, restore both initial states, reset the clock, and return to admin mode.

- [ ] **Step 6: Run integration and existing state tests**

Run: `cd prototype && npm test`

Expected: all existing and new tests PASS.

- [ ] **Step 7: Commit the shared shell**

```bash
git add prototype/app/rental-admin.tsx prototype/tests/rendered-html.test.mjs
git commit -m "feat: add same-address telegram client entry"
```

### Task 3: Telegram Client Chrome and Scene Components

**Files:**
- Create: `prototype/app/telegram-client.tsx`
- Modify: `prototype/app/globals.css`
- Modify: `prototype/tests/rendered-html.test.mjs`

**Interfaces:**
- Consumes: shared props from Task 2.
- Produces:
  - `TelegramClientPrototype`
  - `TelegramHeader`
  - `BotMessage`
  - `InlineKeyboard`
  - `CustomMenuKeyboard`
  - `TelegramToast`
  - scene dispatch function `navigateClient(scene, userLabel?)`.

- [ ] **Step 1: Add failing structure assertions**

```js
assert.match(clientSource, /七天号码助手/);
assert.match(clientSource, /@qtdb_number_bot/);
assert.match(clientSource, /号码租赁/);
assert.match(clientSource, /我的号码/);
assert.match(clientSource, /我的订单/);
assert.match(css, /@media \\(max-width: 520px\\)/);
```

- [ ] **Step 2: Run rendered-source tests and verify the client module failure**

Run: `cd prototype && npm run build && node --test tests/rendered-html.test.mjs`

Expected: FAIL because the Telegram client structure is absent.

- [ ] **Step 3: Build the device and chat shell**

Implement status bar, bot header, scrollable doodle chat background, bot and user bubbles, message time, fixed composer, and three-column custom keyboard. The header more button must expose `返回后台`.

- [ ] **Step 4: Add HOME, RULES, and SUPPORT scenes**

HOME must show the requested welcome message and six service buttons. RULES must explain quota deduction, number exclusivity, expiry release, and mock-payment limitations. SUPPORT must show `@qtdb_support_demo` and a copy action.

- [ ] **Step 5: Add responsive Telegram styling**

Desktop: centered 390 × 844 device with rounded border and shadow. Mobile under 520px: device fills `100dvh`, removes outer border/radius, and prevents horizontal overflow. Use a CSS repeating pattern for the green chat background.

- [ ] **Step 6: Run build and rendered tests**

Run: `cd prototype && npm run build && node --test tests/rendered-html.test.mjs`

Expected: PASS.

- [ ] **Step 7: Commit the Telegram shell**

```bash
git add prototype/app/telegram-client.tsx prototype/app/globals.css prototype/tests/rendered-html.test.mjs
git commit -m "feat: build telegram client shell"
```

### Task 4: Number Browse, Package Selection, and Order Creation

**Files:**
- Modify: `prototype/app/telegram-client-state.mjs`
- Modify: `prototype/app/telegram-client.tsx`
- Modify: `prototype/tests/telegram-client-state.test.mjs`

**Interfaces:**
- Produces:
  - `createPendingOrder(businessState, clientState, numberId, packageId, nowIso)`
  - `cancelClientOrder(businessState, orderId, reason, nowIso)`
  - scene actions for `NUMBER_CATEGORY`, `NUMBER_LIST`, `NUMBER_DETAIL`, `RENTAL_CONFIRM`, and `ORDER_PENDING`.

- [ ] **Step 1: Add failing tests for order creation and cancellation**

```js
test("creating an order locks an available number for ten minutes", () => {
  const result = createPendingOrder(business, client, numberId, packageId, nowIso);
  assert.equal(result.business.numbers.find((item) => item.id === numberId).status, "LOCKED");
  assert.equal(result.order.rentalStatus, "PENDING_PAYMENT");
  assert.equal(Date.parse(result.order.expiresAt) - Date.parse(nowIso), 600_000);
});

test("cancelling a pending order releases its number", () => {
  const next = cancelClientOrder(withPending.business, withPending.order.id, "用户取消", nowIso);
  assert.equal(next.numbers.find((item) => item.id === numberId).status, "AVAILABLE");
});
```

- [ ] **Step 2: Run the client state test and verify it fails**

Run: `cd prototype && node --test tests/telegram-client-state.test.mjs`

Expected: FAIL because order transitions are missing.

- [ ] **Step 3: Implement order transitions**

Calculate amount from package snapshots, create a unique `GYRENT` order number, set `expiresAt` to `nowIso + 10 minutes`, and reject non-`AVAILABLE`, disabled-package, or out-of-scope selections. Cancellation only accepts `PENDING_PAYMENT`.

- [ ] **Step 4: Implement browse and confirmation scenes**

Add category counts, five-number pagination, rented-number warning, package buttons in two columns, pricing details, confirmation copy, create/cancel/change-package actions, and a dynamic `MM:SS` order countdown.

- [ ] **Step 5: Run all tests**

Run: `cd prototype && npm test`

Expected: PASS.

- [ ] **Step 6: Commit number and order flow**

```bash
git add prototype/app/telegram-client-state.mjs prototype/app/telegram-client.tsx prototype/tests/telegram-client-state.test.mjs
git commit -m "feat: add telegram number rental order flow"
```

### Task 5: Coupon, Recharge, and Payment Simulations

**Files:**
- Modify: `prototype/app/telegram-client-state.mjs`
- Modify: `prototype/app/telegram-client.tsx`
- Modify: `prototype/tests/telegram-client-state.test.mjs`

**Interfaces:**
- Produces:
  - `applyClientCoupon(businessState, orderId, code)`
  - `rechargeClientBalance(clientState, amount)`
  - `completeClientPayment(businessState, clientState, orderId, method, nowIso)`
  - scenes `BALANCE_INSUFFICIENT`, `RECHARGE`, `TRANSFER_PAYMENT`, and `OKPAY_PAYMENT`.

- [ ] **Step 1: Add failing coupon and payment tests**

```js
test("QTDAY10 discounts a pending order once", () => {
  const discounted = applyClientCoupon(business, orderId, "QTDAY10");
  assert.equal(discounted.rentals.find((item) => item.id === orderId).payableAmount, 55);
  assert.throws(() => applyClientCoupon(discounted, orderId, "QTDAY10"), /已经使用/);
});

test("balance payment deducts balance and activates rental", () => {
  const result = completeClientPayment(business, { ...client, balance: 100 }, orderId, "BALANCE", nowIso);
  assert.equal(result.client.balance, 35);
  assert.equal(result.business.rentals.find((item) => item.id === orderId).rentalStatus, "ACTIVE");
});
```

- [ ] **Step 2: Run tests and verify missing-transition failures**

Run: `cd prototype && node --test tests/telegram-client-state.test.mjs`

Expected: FAIL.

- [ ] **Step 3: Implement coupon, recharge, and payment transitions**

Use fixed coupon `QTDAY10`, clamp totals to zero, reject expired orders and insufficient balance, and activate the number/rental with the selected payment method. Transfer and OkPay do not alter balance.

- [ ] **Step 4: Implement payment scenes and loading**

Add coupon input, invalid/success messages, recharge amount choices, custom amount input, 100U demo recharge, balance confirmation, TRC20 address and amount copy, OkPay receipt, 800ms refresh, 1.2s balance processing, and 1.5s transfer lookup.

- [ ] **Step 5: Run all tests**

Run: `cd prototype && npm test`

Expected: PASS.

- [ ] **Step 6: Commit payment flows**

```bash
git add prototype/app/telegram-client-state.mjs prototype/app/telegram-client.tsx prototype/tests/telegram-client-state.test.mjs
git commit -m "feat: add telegram mock payment flows"
```

### Task 6: My Numbers, Verification Codes, Renewal, and Upgrade

**Files:**
- Modify: `prototype/app/telegram-client-state.mjs`
- Modify: `prototype/app/telegram-client.tsx`
- Modify: `prototype/tests/telegram-client-state.test.mjs`

**Interfaces:**
- Produces:
  - `receiveMockCode(businessState, clientState, rentalId, nowIso, code)`
  - `createRenewalOrder(businessState, clientState, rentalId, durationDays, nowIso)`
  - `createUpgradeOrder(businessState, clientState, rentalId, nowIso)`
  - scenes `MY_NUMBERS`, `RENTAL_DETAIL`, `CODE_CONFIRM`, `CODE_WAITING`, `CODE_SUCCESS`, `QUOTA_EXHAUSTED`, `RENEWAL`, `UPGRADE_UNLIMITED`, `MY_ORDERS`, and `USAGE_RECORDS`.

- [ ] **Step 1: Add failing code and entitlement tests**

```js
test("successful code receipt consumes one limited quota", () => {
  const result = receiveMockCode(business, client, rentalId, nowIso, "68392");
  const rental = result.business.rentals.find((item) => item.id === rentalId);
  assert.equal(rental.usedUsageCount, 1);
  assert.equal(result.client.usageRecords.at(-1).verificationCode, "68392");
});

test("zero remaining quota blocks code receipt without releasing number", () => {
  assert.throws(() => receiveMockCode(exhaustedBusiness, client, rentalId, nowIso, "68392"), /次数已用完/);
  assert.equal(exhaustedBusiness.numbers.find((item) => item.rentalId === rentalId).status, "RENTED");
});

test("renewal entitlement extends from the existing end date", () => {
  const paid = completeClientPayment(withRenewalOrder.business, withRenewalOrder.client, renewalOrderId, "BALANCE", nowIso);
  assert.equal(Date.parse(paid.business.rentals.find((item) => item.id === rentalId).endsAt) - Date.parse(originalEndsAt), 30 * 86_400_000);
});
```

- [ ] **Step 2: Run tests and verify failures**

Run: `cd prototype && node --test tests/telegram-client-state.test.mjs`

Expected: FAIL.

- [ ] **Step 3: Implement code receipt and usage records**

Reject expired, terminated, pending, or exhausted limited rentals. Limited rentals increment `usedUsageCount`; unlimited rentals only increment the count. Store full code in client state, mask it in shared records, and set `QUOTA_USED` when quota reaches zero.

- [ ] **Step 4: Implement renewal and upgrade orders**

Renewal orders snapshot the target rental and add 2/4/6 quota after payment. Upgrade orders calculate `10U × ceil(remainingDays / 30)` and change the original rental to `UNLIMITED` only after payment.

- [ ] **Step 5: Build owned-number, code, order, and records scenes**

Show dynamic remaining time, quota state, 2-second staged code waiting, large monospace code, copy toast, my-orders status actions, renewal choices, upgrade confirmation, and usage history.

- [ ] **Step 6: Run all tests**

Run: `cd prototype && npm test`

Expected: PASS.

- [ ] **Step 7: Commit rental lifecycle flows**

```bash
git add prototype/app/telegram-client-state.mjs prototype/app/telegram-client.tsx prototype/tests/telegram-client-state.test.mjs
git commit -m "feat: complete telegram rental lifecycle"
```

### Task 7: Responsive and Cross-View Acceptance Verification

**Files:**
- Modify: `prototype/tests/rendered-html.test.mjs`
- Modify: `prototype/app/globals.css`
- Modify: `prototype/app/telegram-client.tsx`

**Interfaces:**
- Consumes: all completed client and shared-state interfaces.
- Produces: final verified prototype at `http://localhost:3000/`.

- [ ] **Step 1: Add final acceptance assertions**

Assert the source contains the nine custom keyboard labels, order countdown, coupon code, transfer address, mock payment wording, code-copy action, renewal, unlimited upgrade, usage records, and return-to-admin action. Assert the CSS contains 390px device width, `100dvh`, mobile breakpoint, and overflow protection.

- [ ] **Step 2: Run acceptance tests**

Run: `cd prototype && npm test`

Expected: PASS with zero failed tests.

- [ ] **Step 3: Run formatting and diff checks**

Run: `git diff --check`

Expected: no output and exit code 0.

- [ ] **Step 4: Start the local prototype**

Run: `cd prototype && npm run dev -- --host 127.0.0.1 --port 3000`

Expected: local server reports `http://localhost:3000/`.

- [ ] **Step 5: Verify the running page responds**

Run: `curl -I http://127.0.0.1:3000/`

Expected: HTTP 200 response. If process isolation prevents curl access, confirm the dev-server request log records `GET / 200`.

- [ ] **Step 6: Commit final acceptance refinements**

```bash
git add prototype/app/telegram-client.tsx prototype/app/globals.css prototype/tests/rendered-html.test.mjs
git commit -m "test: verify telegram client prototype"
```

