import assert from "node:assert/strict";
import test from "node:test";

import { createPrototypeState } from "../app/prototype-state.mjs";
import {
  cancelClientOrder,
  createPendingOrder,
  createTelegramClientState,
  getApplicablePackages,
  getClientNumbers,
  loadPersistedPrototype,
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
