import assert from "node:assert/strict";
import test from "node:test";

import { createPrototypeState } from "../app/prototype-state.mjs";
import {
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
