import assert from "node:assert/strict";
import test from "node:test";

import { createPrototypeState } from "../app/prototype-state.mjs";
import {
  applyClientCoupon,
  cancelClientOrder,
  completeClientPayment,
  createPendingOrder,
  createRenewalOrder,
  createTelegramClientState,
  createUpgradeOrder,
  getApplicablePackages,
  getClientNumbers,
  loadPersistedPrototype,
  rechargeClientBalance,
  receiveMockCode,
  serializePrototype,
} from "../app/telegram-client-state.mjs";

test("client state starts at home with zero balance", () => {
  const client = createTelegramClientState();

  assert.equal(client.scene, "HOME");
  assert.equal(client.balance, 0);
  assert.equal(client.numberPage, 1);
  assert.deepEqual(client.usageRecords, []);
});

test("persisted prototype state round-trips with a version", () => {
  const business = createPrototypeState();
  const client = { ...createTelegramClientState(), balance: 100 };

  const restored = loadPersistedPrototype(
    serializePrototype(business, client),
    createPrototypeState(),
    createTelegramClientState(),
  );

  assert.equal(restored.client.balance, 100);
  assert.equal(restored.business.numbers.length, business.numbers.length);
});

test("malformed persisted state safely falls back to fresh data", () => {
  const fallbackBusiness = createPrototypeState();
  const fallbackClient = createTelegramClientState();

  const restored = loadPersistedPrototype(
    '{"version":99}',
    fallbackBusiness,
    fallbackClient,
  );

  assert.deepEqual(restored.business, fallbackBusiness);
  assert.deepEqual(restored.client, fallbackClient);
  assert.notEqual(restored.business, fallbackBusiness);
});

test("client number list is priority sorted and paged by five", () => {
  const business = createPrototypeState();

  const result = getClientNumbers(
    business.numbers,
    "HAS_FOUR",
    1,
    5,
  );

  assert.equal(result.rows.length, 5);
  assert.deepEqual(
    result.rows.map((item) => item.priority),
    [10, 15, 20, 25, 30],
  );
  assert.equal(result.totalPages, 3);
});

test("applicable packages respect status and selected-number scope", () => {
  const business = createPrototypeState();

  const packages = getApplicablePackages(business.packages, 16);

  assert.deepEqual(packages.map((item) => item.id), [1, 2, 3, 4]);
});

test("creating a client order locks an available number for ten minutes", () => {
  const business = createPrototypeState();
  const client = createTelegramClientState();
  const nowIso = "2026-07-30T08:25:40Z";

  const result = createPendingOrder(business, client, 16, 1, nowIso);
  const number = result.business.numbers.find((item) => item.id === 16);

  assert.equal(number.status, "LOCKED");
  assert.equal(number.rentalId, result.order.id);
  assert.equal(result.order.rentalStatus, "PENDING_PAYMENT");
  assert.equal(result.order.payableAmount, 65);
  assert.equal(
    Date.parse(result.order.expiresAt) - Date.parse(nowIso),
    600_000,
  );
  assert.equal(result.client.activeOrderId, result.order.id);
});

test("creating an order rejects a rented number", () => {
  assert.throws(
    () =>
      createPendingOrder(
        createPrototypeState(),
        createTelegramClientState(),
        1,
        1,
        "2026-07-30T08:25:40Z",
      ),
    /暂不可租/,
  );
});

test("cancelling a pending client order releases its number", () => {
  const pending = createPendingOrder(
    createPrototypeState(),
    createTelegramClientState(),
    16,
    1,
    "2026-07-30T08:25:40Z",
  );

  const next = cancelClientOrder(
    pending.business,
    pending.order.id,
    "用户取消",
    "2026-07-30T08:26:40Z",
  );
  const order = next.rentals.find((item) => item.id === pending.order.id);
  const number = next.numbers.find((item) => item.id === 16);

  assert.equal(order.rentalStatus, "CANCELLED");
  assert.equal(number.status, "AVAILABLE");
  assert.equal(number.rentalId, null);
});

test("QTDAY10 discounts a pending order once", () => {
  const pending = createPendingOrder(
    createPrototypeState(),
    createTelegramClientState(),
    16,
    1,
    "2026-07-30T08:25:40Z",
  );

  const discounted = applyClientCoupon(
    pending.business,
    pending.order.id,
    "QTDAY10",
  );
  const order = discounted.rentals.find(
    (item) => item.id === pending.order.id,
  );

  assert.equal(order.discountAmount, 10);
  assert.equal(order.payableAmount, 55);
  assert.throws(
    () => applyClientCoupon(discounted, order.id, "QTDAY10"),
    /已经使用/,
  );
});

test("invalid coupon leaves the order unchanged", () => {
  const pending = createPendingOrder(
    createPrototypeState(),
    createTelegramClientState(),
    16,
    1,
    "2026-07-30T08:25:40Z",
  );

  assert.throws(
    () => applyClientCoupon(pending.business, pending.order.id, "BADCODE"),
    /不存在/,
  );
  assert.equal(pending.order.payableAmount, 65);
});

test("recharge adds a positive amount to the client balance", () => {
  const client = rechargeClientBalance(createTelegramClientState(), 100);

  assert.equal(client.balance, 100);
  assert.throws(
    () => rechargeClientBalance(client, 0),
    /充值金额/,
  );
});

test("balance payment deducts balance and activates the rental", () => {
  const nowIso = "2026-07-30T08:25:40Z";
  const pending = createPendingOrder(
    createPrototypeState(),
    { ...createTelegramClientState(), balance: 100 },
    16,
    1,
    nowIso,
  );

  const result = completeClientPayment(
    pending.business,
    pending.client,
    pending.order.id,
    "BALANCE",
    nowIso,
  );
  const rental = result.business.rentals.find(
    (item) => item.id === pending.order.id,
  );
  const number = result.business.numbers.find((item) => item.id === 16);

  assert.equal(result.client.balance, 35);
  assert.equal(rental.paymentStatus, "PAID");
  assert.equal(rental.rentalStatus, "ACTIVE");
  assert.equal(number.status, "RENTED");
  assert.equal(
    Date.parse(rental.endsAt) - Date.parse(nowIso),
    30 * 86_400_000,
  );
});

test("balance payment rejects an insufficient balance", () => {
  const pending = createPendingOrder(
    createPrototypeState(),
    createTelegramClientState(),
    16,
    1,
    "2026-07-30T08:25:40Z",
  );

  assert.throws(
    () =>
      completeClientPayment(
        pending.business,
        pending.client,
        pending.order.id,
        "BALANCE",
        "2026-07-30T08:25:40Z",
      ),
    /余额不足/,
  );
});

test("successful code receipt consumes one limited quota and records usage", () => {
  const nowIso = "2026-07-30T08:25:40Z";
  const pending = createPendingOrder(
    createPrototypeState(),
    { ...createTelegramClientState(), balance: 100 },
    16,
    1,
    nowIso,
  );
  const paid = completeClientPayment(
    pending.business,
    pending.client,
    pending.order.id,
    "BALANCE",
    nowIso,
  );

  const result = receiveMockCode(
    paid.business,
    paid.client,
    paid.order.id,
    "2026-07-30T08:30:40Z",
    "68392",
  );
  const rental = result.business.rentals.find(
    (item) => item.id === paid.order.id,
  );

  assert.equal(rental.usedUsageCount, 1);
  assert.equal(rental.usageRecords.at(-1).verificationCode, "6•••2");
  assert.equal(result.client.usageRecords.at(-1).verificationCode, "68392");
});

test("zero remaining quota blocks code receipt without releasing the number", () => {
  const business = createPrototypeState();
  const rental = business.rentals.find((item) => item.id === 101);
  rental.usedUsageCount = rental.totalUsageCount;
  rental.rentalStatus = "QUOTA_USED";

  assert.throws(
    () =>
      receiveMockCode(
        business,
        createTelegramClientState(),
        rental.id,
        "2026-07-30T08:30:40Z",
        "68392",
      ),
    /次数已用完/,
  );
  assert.equal(
    business.numbers.find((item) => item.rentalId === rental.id).status,
    "RENTED",
  );
});

test("paid renewal extends from the original end date and adds limited quota", () => {
  const business = createPrototypeState();
  const target = business.rentals.find((item) => item.id === 101);
  const originalEndsAt = target.endsAt;
  const originalQuota = target.totalUsageCount;
  const renewal = createRenewalOrder(
    business,
    { ...createTelegramClientState(), balance: 500 },
    target.id,
    30,
    "2026-07-30T08:25:40Z",
  );

  const paid = completeClientPayment(
    renewal.business,
    renewal.client,
    renewal.order.id,
    "BALANCE",
    "2026-07-30T08:26:40Z",
  );
  const renewed = paid.business.rentals.find((item) => item.id === target.id);

  assert.equal(
    Date.parse(renewed.endsAt) - Date.parse(originalEndsAt),
    30 * 86_400_000,
  );
  assert.equal(renewed.totalUsageCount, originalQuota + 2);
});

test("paid upgrade changes a limited rental to unlimited", () => {
  const business = createPrototypeState();
  const target = business.rentals.find((item) => item.id === 101);
  const upgrade = createUpgradeOrder(
    business,
    { ...createTelegramClientState(), balance: 500 },
    target.id,
    "2026-07-30T08:25:40Z",
  );

  const paid = completeClientPayment(
    upgrade.business,
    upgrade.client,
    upgrade.order.id,
    "BALANCE",
    "2026-07-30T08:26:40Z",
  );
  const upgraded = paid.business.rentals.find((item) => item.id === target.id);

  assert.equal(upgraded.packageMode, "UNLIMITED");
  assert.equal(upgraded.totalUsageCount, null);
  assert.equal(upgraded.rentalStatus, "ACTIVE");
});
