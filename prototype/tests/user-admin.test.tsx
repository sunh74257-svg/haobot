import assert from "node:assert/strict";
import test from "node:test";

import { createPrototypeState } from "../app/prototype-state.mjs";
import { createBalanceAdjustmentUpdater } from "../app/user-admin";
import { CLIENT_USER_ID, getUserById } from "../app/user-account-state.mjs";

test("admin balance updater applies to the latest synchronized state", () => {
  const initial = createPrototypeState();
  const updater = createBalanceAdjustmentUpdater(CLIENT_USER_ID, {
    direction: "CREDIT",
    amount: "25",
    reason: "并发状态测试",
    operator: "vast",
    nowIso: initial.now,
  });
  const synchronized = {
    ...initial,
    now: "2026-07-30T08:25:41.000Z",
    numbers: initial.numbers.map((number) =>
      number.id === 3 ? { ...number, status: "DISABLED" } : number
    ),
  };

  const result = updater(synchronized);

  assert.equal(result.now, "2026-07-30T08:25:41.000Z");
  const updatedNumber = result.numbers.find(
    (number: { id: number }) => number.id === 3,
  );
  assert.ok(updatedNumber);
  assert.equal(updatedNumber.status, "DISABLED");
  assert.equal(getUserById(result, CLIENT_USER_ID).balance, 25);
});
