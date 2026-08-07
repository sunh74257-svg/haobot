import assert from "node:assert/strict";
import test from "node:test";

import { createPrototypeState } from "../app/prototype-state.mjs";
import {
  cancelRechargeOrder,
  confirmRechargeOrder,
  createRechargeOrder,
  detectRechargeOrder,
  expireRechargeOrders,
  filterRechargeOrders,
  getRechargeOrderMetrics,
  markRechargeOrderReview,
} from "../app/recharge-order-state.mjs";
import {
  CLIENT_USER_ID,
  getUserById,
  rechargeUserBalance,
  setUserFrozen,
} from "../app/user-account-state.mjs";
import {
  createTelegramClientState,
  loadPersistedPrototype,
  serializePrototype,
} from "../app/telegram-client-state.mjs";

function appendRechargeTestUsers(state, count, prefix) {
  const template = state.users[0];
  for (let index = 1; index <= count; index += 1) {
    state.users.push({
      ...template,
      userId: `${prefix}${String(index).padStart(3, "0")}`,
      userName: `${prefix.toLocaleLowerCase()}_${index}`,
      balance: 0,
    });
  }
}

test("rejects invalid recharge base amounts without changing state", () => {
  const invalidAmounts = [0, -1, 10.5, "100", Number.NaN, Infinity];

  for (const amount of invalidAmounts) {
    const state = createPrototypeState();
    const orderCount = state.rechargeOrders.length;
    assert.throws(
      () => createRechargeOrder(state, CLIENT_USER_ID, amount, state.now),
      /充值金额无效/,
      `should reject ${String(amount)}`,
    );
    assert.equal(state.rechargeOrders.length, orderCount);
  }
});

test("new recharge orders start without a sender address", () => {
  const created = createRechargeOrder(
    createPrototypeState(),
    CLIENT_USER_ID,
    100,
    "2026-08-07T08:00:00Z",
  );

  assert.equal(created.order.fromAddress, null);
});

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
  assert.equal(second.state.rechargeOrders.length, first.state.rechargeOrders.length);
});

test("snapshots payment instructions and user evidence for each new order", () => {
  const initial = createPrototypeState();
  initial.rechargeSettings.receivingAddress = "TOldRechargeAddress";
  initial.rechargeSettings.requiredConfirmations = 12;
  const first = createRechargeOrder(
    initial,
    CLIENT_USER_ID,
    100,
    "2026-07-30T08:25:40Z",
  );
  first.state.rechargeSettings.receivingAddress = "TNewRechargeAddress";
  first.state.rechargeSettings.requiredConfirmations = 19;
  const otherUser = first.state.users.find((user) => user.userId !== CLIENT_USER_ID);
  const second = createRechargeOrder(
    first.state,
    otherUser.userId,
    100,
    "2026-07-30T08:26:40Z",
  );

  assert.deepEqual(
    {
      address: first.order.address,
      network: first.order.network,
      userName: first.order.userName,
      requiredConfirmations: first.order.requiredConfirmations,
      confirmations: first.order.confirmations,
    },
    {
      address: "TOldRechargeAddress",
      network: "USDT-TRC20",
      userName: "telegram_demo",
      requiredConfirmations: 12,
      confirmations: 0,
    },
  );
  assert.equal(second.order.address, "TNewRechargeAddress");
  assert.equal(second.order.requiredConfirmations, 19);
  assert.equal(second.order.confirmations, 0);
});

test("advances actual confirmations independently from the snapshotted threshold", () => {
  const state = createPrototypeState();
  state.rechargeSettings.requiredConfirmations = 19;
  const created = createRechargeOrder(
    state,
    CLIENT_USER_ID,
    100,
    "2026-07-30T08:25:40Z",
  );
  const detected = detectRechargeOrder(
    created.state,
    created.order.id,
    created.order.payableAmount,
    "0xconfirmation-progress",
    "2026-07-30T08:26:00Z",
  );
  const confirmed = confirmRechargeOrder(
    detected,
    created.order.id,
    "2026-07-30T08:26:10Z",
  );

  assert.deepEqual(
    [created.order, detected.rechargeOrders.at(-1), confirmed.rechargeOrders.at(-1)]
      .map((order) => [order.status, order.requiredConfirmations, order.confirmations]),
    [
      ["PENDING", 19, 0],
      ["DETECTED", 19, 1],
      ["SUCCESS", 19, 19],
    ],
  );
});

test("creating after expiry releases the user's active order and decimal suffix", () => {
  const first = createRechargeOrder(
    createPrototypeState(),
    CLIENT_USER_ID,
    100,
    "2026-07-30T08:00:00Z",
  );
  const second = createRechargeOrder(
    first.state,
    CLIENT_USER_ID,
    100,
    "2026-07-30T08:16:00Z",
  );

  assert.equal(second.created, true);
  assert.equal(second.order.decimalSuffix, 0.01);
  assert.equal(
    second.state.rechargeOrders.find((order) => order.id === first.order.id).status,
    "EXPIRED",
  );
});

test("expires only overdue pending recharge orders", () => {
  const created = createRechargeOrder(
    createPrototypeState(),
    CLIENT_USER_ID,
    100,
    "2026-07-30T08:25:40Z",
  );
  const state = structuredClone(created.state);
  const order = state.rechargeOrders.find((item) => item.id === created.order.id);
  order.expiresAt = "2026-07-30T08:26:40Z";

  const beforeDeadline = expireRechargeOrders(state, "2026-07-30T08:26:39Z");
  const afterDeadline = expireRechargeOrders(state, "2026-07-30T08:26:40Z");

  assert.equal(
    beforeDeadline.rechargeOrders.find((item) => item.id === order.id).status,
    "PENDING",
  );
  assert.equal(
    afterDeadline.rechargeOrders.find((item) => item.id === order.id).status,
    "EXPIRED",
  );
  assert.equal(state.rechargeOrders.find((item) => item.id === order.id).status, "PENDING");
});

test("detects an exact payment for an active user without mutating the input", () => {
  const created = createRechargeOrder(
    createPrototypeState(),
    CLIENT_USER_ID,
    100,
    "2026-07-30T08:25:40Z",
  );

  const detected = detectRechargeOrder(
    created.state,
    created.order.id,
    100.01,
    "0xmock-recharge-10001",
    "2026-07-30T08:26:00Z",
  );
  const order = detected.rechargeOrders.find((item) => item.id === created.order.id);

  assert.equal(created.order.status, "PENDING");
  assert.equal(order.status, "DETECTED");
  assert.equal(order.receivedAmount, 100.01);
  assert.equal(order.txHash, "0xmock-recharge-10001");
  assert.equal(order.detectedAt, "2026-07-30T08:26:00Z");
  assert.equal(getUserById(detected, CLIENT_USER_ID).balance, 0);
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

test("rejects a blank sender address without mutating the input", () => {
  const created = createRechargeOrder(
    createPrototypeState(),
    CLIENT_USER_ID,
    100,
    "2026-08-07T08:00:00Z",
  );
  const before = structuredClone(created.state);

  assert.throws(
    () => detectRechargeOrder(
      created.state,
      created.order.id,
      created.order.payableAmount,
      "0xblank-from-address-test",
      "2026-08-07T08:01:00Z",
      "   ",
    ),
    /用户转出地址不能为空/,
  );
  assert.deepEqual(created.state, before);
});

test("demo recharge fixtures cover six statuses with valid sender evidence", () => {
  const state = createPrototypeState();

  assert.deepEqual(
    state.rechargeOrders.map((order) => order.status),
    ["PENDING", "CONFIRMING", "SUCCESS", "REVIEW", "EXPIRED", "CANCELLED"],
  );
  assert.ok(
    state.rechargeOrders
      .filter((order) => ["CONFIRMING", "SUCCESS", "REVIEW"].includes(order.status))
      .every((order) => typeof order.fromAddress === "string" && order.fromAddress),
  );
  assert.ok(
    state.rechargeOrders
      .filter((order) => ["PENDING", "EXPIRED", "CANCELLED"].includes(order.status))
      .every((order) => order.fromAddress === null),
  );
  const successful = state.rechargeOrders.find(
    (order) => order.status === "SUCCESS",
  );
  assert.equal(state.rechargeRecords.length, 1);
  assert.equal(state.rechargeRecords[0].referenceOrderId, successful.id);
  assert.equal(
    state.accountTransactions.filter((row) => row.type === "RECHARGE").length,
    1,
  );
  assert.equal(
    state.accountTransactions.find((row) => row.type === "RECHARGE").referenceNo,
    successful.rechargeNo,
  );
});

test("detects all 99 exact cent suffixes at the minimum and maximum base amounts", () => {
  let state = createPrototypeState();
  appendRechargeTestUsers(state, 198, "TG-CENT-");
  let userIndex = state.users.length - 198;

  for (const baseAmount of [10, 10_000]) {
    for (let cents = 1; cents <= 99; cents += 1) {
      const user = state.users[userIndex];
      userIndex += 1;
      const expectedAmount = Number(
        `${baseAmount}.${String(cents).padStart(2, "0")}`,
      );
      const created = createRechargeOrder(
        state,
        user.userId,
        baseAmount,
        "2026-07-30T08:25:40Z",
      );

      assert.equal(created.order.decimalSuffix, cents / 100);
      assert.equal(created.order.payableAmount, expectedAmount);
      state = detectRechargeOrder(
        created.state,
        created.order.id,
        expectedAmount,
        `0xexact-${baseAmount}-${cents}`,
        "2026-07-30T08:26:00Z",
      );
      assert.equal(
        state.rechargeOrders.find((order) => order.id === created.order.id)
          .status,
        "DETECTED",
        `${expectedAmount} should be detected exactly`,
      );
    }
  }
});

test("routes expired, frozen, and mismatched payments to review without credit", () => {
  const cases = [
    {
      label: "expired",
      prepare: (state) => state,
      receivedAmount: 100.01,
      detectedAt: "2026-07-30T08:40:40Z",
    },
    {
      label: "frozen",
      prepare: (state) => setUserFrozen(
        state,
        CLIENT_USER_ID,
        true,
        "2026-07-30T08:26:00Z",
      ),
      receivedAmount: 100.01,
      detectedAt: "2026-07-30T08:26:10Z",
    },
    {
      label: "mismatched",
      prepare: (state) => state,
      receivedAmount: 100,
      detectedAt: "2026-07-30T08:26:10Z",
    },
  ];

  for (const item of cases) {
    const created = createRechargeOrder(
      createPrototypeState(),
      CLIENT_USER_ID,
      100,
      "2026-07-30T08:25:40Z",
    );
    const state = item.prepare(created.state);
    const reviewed = detectRechargeOrder(
      state,
      created.order.id,
      item.receivedAmount,
      `0xmock-${item.label}`,
      item.detectedAt,
    );
    const order = reviewed.rechargeOrders.find((row) => row.id === created.order.id);

    assert.equal(order.status, "REVIEW", item.label);
    assert.ok(order.reviewReason, item.label);
    assert.equal(order.reviewedAt, item.detectedAt, item.label);
    assert.equal(getUserById(reviewed, CLIENT_USER_ID).balance, 0, item.label);
    assert.equal(reviewed.rechargeRecords.length, state.rechargeRecords.length, item.label);
  }
});

test("routes over-precision received amounts to review without rounding them", () => {
  for (const receivedAmount of [100.014, 100.009]) {
    const created = createRechargeOrder(
      createPrototypeState(),
      CLIENT_USER_ID,
      100,
      "2026-07-30T08:25:40Z",
    );
    const reviewed = detectRechargeOrder(
      created.state,
      created.order.id,
      receivedAmount,
      `0xprecision-${String(receivedAmount).replace(".", "-")}`,
      "2026-07-30T08:26:00Z",
    );
    const order = reviewed.rechargeOrders.find(
      (row) => row.id === created.order.id,
    );

    assert.equal(order.status, "REVIEW", String(receivedAmount));
    assert.equal(order.receivedAmount, receivedAmount, String(receivedAmount));
    assert.equal(getUserById(reviewed, CLIENT_USER_ID).balance, 0);
  }
});

test("rejects a transaction hash already stored on a recharge record", () => {
  const state = createPrototypeState();
  const recordOnlyTxHash = "0xrecord-only-hash";
  state.rechargeRecords.push({
    id: 99,
    userId: state.users[1].userId,
    rechargeNo: "GYRECH-RECORD-ONLY",
    amount: 88.88,
    method: "TRC20",
    status: "SUCCESS",
    referenceOrderId: 999,
    txHash: recordOnlyTxHash,
    createdAt: "2026-07-29T08:00:00Z",
  });
  const created = createRechargeOrder(
    state,
    CLIENT_USER_ID,
    100,
    "2026-07-30T08:25:40Z",
  );

  assert.throws(
    () => detectRechargeOrder(
      created.state,
      created.order.id,
      100.01,
      `  ${recordOnlyTxHash.toLocaleUpperCase()}  `,
      "2026-07-30T08:26:00Z",
    ),
    /交易哈希已存在/,
  );
});

test("rejects empty and duplicate transaction hashes", () => {
  const created = createRechargeOrder(
    createPrototypeState(),
    CLIENT_USER_ID,
    100,
    "2026-07-30T08:25:40Z",
  );

  assert.throws(
    () => detectRechargeOrder(
      created.state,
      created.order.id,
      100.01,
      " ",
      "2026-07-30T08:26:00Z",
    ),
    /交易哈希不能为空/,
  );
  assert.throws(
    () => detectRechargeOrder(
      created.state,
      created.order.id,
      100.01,
      "0xmock-recharge-history-20001",
      "2026-07-30T08:26:00Z",
    ),
    /交易哈希已存在/,
  );

  const firstUser = created.state.users.find(
    (user) => user.userId !== CLIENT_USER_ID,
  );
  const first = createRechargeOrder(
    created.state,
    firstUser.userId,
    200,
    "2026-07-30T08:26:10Z",
  );
  const detected = detectRechargeOrder(
    first.state,
    first.order.id,
    200.01,
    "0xAbC123",
    "2026-07-30T08:26:20Z",
  );
  const secondUser = detected.users.find(
    (user) => ![CLIENT_USER_ID, firstUser.userId].includes(user.userId),
  );
  const second = createRechargeOrder(
    detected,
    secondUser.userId,
    300,
    "2026-07-30T08:26:30Z",
  );

  assert.throws(
    () => detectRechargeOrder(
      second.state,
      second.order.id,
      300.01,
      "0xaBc123",
      "2026-07-30T08:26:40Z",
    ),
    /交易哈希已存在/,
  );
});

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
  const record = first.rechargeRecords.find(
    (row) => row.referenceOrderId === created.order.id,
  );
  const transaction = first.accountTransactions.find(
    (row) => row.referenceNo === created.order.rechargeNo,
  );

  assert.equal(getUserById(first, CLIENT_USER_ID).balance, 100.01);
  assert.equal(getUserById(second, CLIENT_USER_ID).balance, 100.01);
  assert.equal(second.rechargeRecords.filter((row) => row.referenceOrderId === created.order.id).length, 1);
  assert.equal(second.accountTransactions.filter((row) => row.referenceNo === created.order.rechargeNo).length, 1);
  assert.deepEqual(
    {
      amount: record.amount,
      method: record.method,
      rechargeNo: record.rechargeNo,
      referenceOrderId: record.referenceOrderId,
      txHash: record.txHash,
    },
    {
      amount: 100.01,
      method: "TRC20",
      rechargeNo: created.order.rechargeNo,
      referenceOrderId: created.order.id,
      txHash: "0xmock-recharge-10001",
    },
  );
  assert.equal(transaction.amount, 100.01);
  assert.deepEqual(second, first);
  assert.notEqual(second, first);
});

test("confirmation after account freeze enters review instead of escaping", () => {
  const created = createRechargeOrder(
    createPrototypeState(),
    CLIENT_USER_ID,
    100,
    "2026-07-30T08:25:40Z",
  );
  const detected = detectRechargeOrder(
    created.state,
    created.order.id,
    created.order.payableAmount,
    "0xfrozen-after-detection",
    "2026-07-30T08:26:00Z",
  );
  const frozen = setUserFrozen(
    detected,
    CLIENT_USER_ID,
    true,
    "2026-07-30T08:26:05Z",
  );

  const reviewed = confirmRechargeOrder(
    frozen,
    created.order.id,
    "2026-07-30T08:26:10Z",
  );

  const order = reviewed.rechargeOrders.find((row) => row.id === created.order.id);
  assert.equal(order.status, "REVIEW");
  assert.match(order.reviewReason, /账户已冻结/);
  assert.equal(getUserById(reviewed, CLIENT_USER_ID).balance, 0);
});

test("successful confirmation stays deeply idempotent after the user is frozen", () => {
  const created = createRechargeOrder(
    createPrototypeState(),
    CLIENT_USER_ID,
    100,
    "2026-07-30T08:25:40Z",
  );
  const detected = detectRechargeOrder(
    created.state,
    created.order.id,
    created.order.payableAmount,
    "0xsuccess-before-freeze",
    "2026-07-30T08:26:00Z",
  );
  const successful = confirmRechargeOrder(
    detected,
    created.order.id,
    "2026-07-30T08:26:10Z",
  );
  const frozen = setUserFrozen(
    successful,
    CLIENT_USER_ID,
    true,
    "2026-07-30T08:26:15Z",
  );
  const replayed = confirmRechargeOrder(
    frozen,
    created.order.id,
    "2026-07-30T08:26:20Z",
  );

  assert.deepEqual(replayed, frozen);
  assert.notEqual(replayed, frozen);
  assert.equal(getUserById(replayed, CLIENT_USER_ID).balance, 100.01);
  assert.equal(replayed.rechargeRecords.filter(
    (row) => row.referenceOrderId === created.order.id,
  ).length, 1);
  assert.equal(replayed.accountTransactions.filter(
    (row) => row.referenceNo === created.order.rechargeNo,
  ).length, 1);
});

test("100.01U recharge stays consistent from creation through backend confirmation", () => {
  const created = createRechargeOrder(
    createPrototypeState(),
    CLIENT_USER_ID,
    100,
    "2026-07-30T08:25:40Z",
  );
  const detected = detectRechargeOrder(
    created.state,
    created.order.id,
    100.01,
    "0xacceptance-recharge-10001",
    "2026-07-30T08:26:00Z",
  );
  const confirmed = confirmRechargeOrder(
    detected,
    created.order.id,
    "2026-07-30T08:26:10Z",
  );
  const order = confirmed.rechargeOrders.find(
    (item) => item.id === created.order.id,
  );
  const record = confirmed.rechargeRecords.find(
    (item) => item.referenceOrderId === created.order.id,
  );
  const ledger = confirmed.accountTransactions.find(
    (item) => item.referenceNo === created.order.rechargeNo,
  );

  assert.equal(created.order.payableAmount, 100.01);
  assert.equal(order?.status, "SUCCESS");
  assert.equal(order?.receivedAmount, 100.01);
  assert.equal(getUserById(confirmed, CLIENT_USER_ID).balance, 100.01);
  assert.equal(record?.rechargeNo, created.order.rechargeNo);
  assert.equal(record?.amount, 100.01);
  assert.equal(ledger?.referenceNo, created.order.rechargeNo);
  assert.equal(ledger?.amount, 100.01);
});

test("confirmation sends a partial idempotent write to safe review", () => {
  const created = createRechargeOrder(
    createPrototypeState(),
    CLIENT_USER_ID,
    100,
    "2026-07-30T08:25:40Z",
  );
  const detected = detectRechargeOrder(
    created.state,
    created.order.id,
    100.01,
    "0xmock-partial-confirmation",
    "2026-07-30T08:26:00Z",
  );
  const partiallyCredited = rechargeUserBalance(detected, CLIENT_USER_ID, {
    amount: 100.01,
    method: "TRC20",
    rechargeNo: created.order.rechargeNo,
    referenceOrderId: created.order.id,
    txHash: "0xmock-partial-confirmation",
    nowIso: "2026-07-30T08:26:05Z",
  });
  partiallyCredited.accountTransactions =
    partiallyCredited.accountTransactions.filter(
      (item) => item.referenceNo !== created.order.rechargeNo,
    );

  const reviewed = confirmRechargeOrder(
    partiallyCredited,
    created.order.id,
    "2026-07-30T08:26:10Z",
  );
  const order = reviewed.rechargeOrders.find(
    (item) => item.id === created.order.id,
  );

  assert.equal(order.status, "REVIEW");
  assert.match(order.reviewReason, /充值记录副作用不一致/);
  assert.equal(
    reviewed.rechargeRecords.filter(
      (item) => item.referenceOrderId === created.order.id,
    ).length,
    1,
  );
  assert.equal(
    reviewed.accountTransactions.filter(
      (item) => item.referenceNo === created.order.rechargeNo,
    ).length,
    0,
  );
});

test("repeated success confirmation reviews missing idempotent side effects", () => {
  const created = createRechargeOrder(
    createPrototypeState(),
    CLIENT_USER_ID,
    100,
    "2026-07-30T08:25:40Z",
  );
  const detected = detectRechargeOrder(
    created.state,
    created.order.id,
    100.01,
    "0xmock-success-replay",
    "2026-07-30T08:26:00Z",
  );
  const successful = confirmRechargeOrder(
    detected,
    created.order.id,
    "2026-07-30T08:26:10Z",
  );
  const successfulOrder = structuredClone(
    successful.rechargeOrders.find(
      (item) => item.id === created.order.id,
    ),
  );
  successful.accountTransactions = successful.accountTransactions.filter(
    (item) => item.referenceNo !== created.order.rechargeNo,
  );

  const reviewed = confirmRechargeOrder(
    successful,
    created.order.id,
    "2026-07-30T08:26:20Z",
  );
  const order = reviewed.rechargeOrders.find(
    (item) => item.id === created.order.id,
  );

  assert.deepEqual(order, {
    ...successfulOrder,
    status: "REVIEW",
    reviewReason: "充值记录副作用不一致",
    reviewKind: "RECHARGE_EFFECTS_INCONSISTENT",
    reviewedAt: "2026-07-30T08:26:20Z",
    previousStatus: "SUCCESS",
  });

  const restored = loadPersistedPrototype(
    serializePrototype(reviewed, createTelegramClientState()),
    createPrototypeState(),
    createTelegramClientState(),
  );
  assert.deepEqual(restored.business, reviewed);

  const reReviewed = markRechargeOrderReview(
    reviewed,
    created.order.id,
    "人工补充复核说明",
    "2026-07-30T08:26:30Z",
  );
  assert.deepEqual(
    reReviewed.rechargeOrders.find((item) => item.id === created.order.id),
    {
      ...order,
      reviewReason: "人工补充复核说明",
      reviewedAt: "2026-07-30T08:26:30Z",
    },
  );
  const reRestored = loadPersistedPrototype(
    serializePrototype(reReviewed, createTelegramClientState()),
    createPrototypeState(),
    createTelegramClientState(),
  );
  assert.deepEqual(reRestored.business, reReviewed);
});

test("confirmation reviews an existing recharge record with conflicting fields", () => {
  const created = createRechargeOrder(
    createPrototypeState(),
    CLIENT_USER_ID,
    100,
    "2026-07-30T08:25:40Z",
  );
  const detected = detectRechargeOrder(
    created.state,
    created.order.id,
    100.01,
    "0xmock-conflicting-record",
    "2026-07-30T08:26:00Z",
  );
  const credited = rechargeUserBalance(detected, CLIENT_USER_ID, {
    amount: 100.01,
    method: "TRC20",
    rechargeNo: created.order.rechargeNo,
    referenceOrderId: created.order.id,
    txHash: "0xmock-conflicting-record",
    nowIso: "2026-07-30T08:26:05Z",
  });
  credited.rechargeRecords.find(
    (item) => item.referenceOrderId === created.order.id,
  ).amount = 100.02;

  const reviewed = confirmRechargeOrder(
    credited,
    created.order.id,
    "2026-07-30T08:26:10Z",
  );
  const order = reviewed.rechargeOrders.find(
    (item) => item.id === created.order.id,
  );

  assert.equal(order.status, "REVIEW");
  assert.match(order.reviewReason, /充值订单已存在且信息不匹配/);
});

test("effect anomalies enter an auditable review that survives persistence", () => {
  function buildDetected(txHash) {
    const created = createRechargeOrder(
      createPrototypeState(),
      CLIENT_USER_ID,
      100,
      "2026-07-30T08:25:40Z",
    );
    const detected = detectRechargeOrder(
      created.state,
      created.order.id,
      100.01,
      txHash,
      "2026-07-30T08:26:00Z",
    );
    return { created, detected };
  }

  function creditDetected(detected, created, nowIso) {
    const order = detected.rechargeOrders.find(
      (row) => row.id === created.order.id,
    );
    return rechargeUserBalance(detected, CLIENT_USER_ID, {
      amount: 100.01,
      method: "TRC20",
      rechargeNo: created.order.rechargeNo,
      referenceOrderId: created.order.id,
      txHash: order.txHash,
      nowIso,
    });
  }

  const cases = [
    ["missing ledger", (txHash) => {
      const { created, detected } = buildDetected(txHash);
      const state = creditDetected(
        detected,
        created,
        "2026-07-30T08:26:05Z",
      );
      state.accountTransactions = state.accountTransactions.filter(
        (row) => row.referenceNo !== created.order.rechargeNo,
      );
      return { state, orderId: created.order.id };
    }],
    ["wrong balance", (txHash) => {
      const { created, detected } = buildDetected(txHash);
      const state = creditDetected(
        detected,
        created,
        "2026-07-30T08:26:05Z",
      );
      getUserById(state, CLIENT_USER_ID).balance = 0;
      return { state, orderId: created.order.id };
    }],
    ["conflicting record", (txHash) => {
      const { created, detected } = buildDetected(txHash);
      const state = creditDetected(
        detected,
        created,
        "2026-07-30T08:26:05Z",
      );
      state.rechargeRecords.find(
        (row) => row.referenceOrderId === created.order.id,
      ).amount = 100.02;
      return { state, orderId: created.order.id };
    }],
    ["successful retry with missing ledger", (txHash) => {
      const { created, detected } = buildDetected(txHash);
      const state = confirmRechargeOrder(
        detected,
        created.order.id,
        "2026-07-30T08:26:05Z",
      );
      state.accountTransactions = state.accountTransactions.filter(
        (row) => row.referenceNo !== created.order.rechargeNo,
      );
      return { state, orderId: created.order.id };
    }],
  ];

  for (const [index, [label, arrange]] of cases.entries()) {
    const { state, orderId } = arrange(`0xreview-evidence-${index}`);
    const recordsBefore = structuredClone(state.rechargeRecords);
    const transactionsBefore = structuredClone(state.accountTransactions);
    const usersBefore = structuredClone(state.users);
    const reviewed = confirmRechargeOrder(
      state,
      orderId,
      "2026-07-30T08:26:10Z",
    );
    const order = reviewed.rechargeOrders.find((row) => row.id === orderId);

    assert.equal(order.status, "REVIEW", label);
    assert.equal(
      order.reviewKind,
      "RECHARGE_EFFECTS_INCONSISTENT",
      label,
    );
    assert.deepEqual(reviewed.rechargeRecords, recordsBefore, label);
    assert.deepEqual(reviewed.accountTransactions, transactionsBefore, label);
    assert.deepEqual(reviewed.users, usersBefore, label);

    const restored = loadPersistedPrototype(
      serializePrototype(reviewed, createTelegramClientState()),
      createPrototypeState(),
      createTelegramClientState(),
    );
    assert.deepEqual(restored.business, reviewed, `${label} round-trip`);
    assert.equal(
      restored.business.rechargeOrders.find((row) => row.id === orderId)
        .status,
      "REVIEW",
      label,
    );
  }
});

test("confirmation rejects orders that were not detected", () => {
  const created = createRechargeOrder(
    createPrototypeState(),
    CLIENT_USER_ID,
    100,
    "2026-07-30T08:25:40Z",
  );

  assert.throws(
    () => confirmRechargeOrder(
      created.state,
      created.order.id,
      "2026-07-30T08:26:10Z",
    ),
    /充值订单状态无效/,
  );
  assert.equal(getUserById(created.state, CLIENT_USER_ID).balance, 0);
});

test("cancels pending orders and supports explicit review reasons immutably", () => {
  const users = createPrototypeState().users;
  const cancelledCreated = createRechargeOrder(
    createPrototypeState(),
    users[1].userId,
    50,
    "2026-07-30T08:25:40Z",
  );
  const reviewedCreated = createRechargeOrder(
    cancelledCreated.state,
    users[2].userId,
    60,
    "2026-07-30T08:25:50Z",
  );

  const cancelled = cancelRechargeOrder(
    reviewedCreated.state,
    cancelledCreated.order.id,
    "2026-07-30T08:26:00Z",
  );
  const reviewed = markRechargeOrderReview(
    cancelled,
    reviewedCreated.order.id,
    "人工核验交易",
    "2026-07-30T08:26:10Z",
  );

  assert.equal(
    reviewed.rechargeOrders.find((row) => row.id === cancelledCreated.order.id).status,
    "CANCELLED",
  );
  assert.equal(
    reviewed.rechargeOrders.find((row) => row.id === cancelledCreated.order.id).cancelledAt,
    "2026-07-30T08:26:00Z",
  );
  assert.equal(
    reviewed.rechargeOrders.find((row) => row.id === reviewedCreated.order.id).status,
    "REVIEW",
  );
  assert.equal(
    reviewed.rechargeOrders.find((row) => row.id === reviewedCreated.order.id).reviewReason,
    "人工核验交易",
  );
  assert.equal(
    reviewedCreated.state.rechargeOrders.find((row) => row.id === cancelledCreated.order.id).status,
    "PENDING",
  );
});

test("derives recharge metrics and filters matching rows newest-first", () => {
  const state = createPrototypeState();
  const activeUserIds = new Set(
    state.rechargeOrders
      .filter((order) => ["PENDING", "DETECTED", "CONFIRMING"].includes(order.status))
      .map((order) => order.userId),
  );
  const [firstUser, secondUser, thirdUser] = state.users.filter(
    (user) => user.userId !== CLIENT_USER_ID && !activeUserIds.has(user.userId),
  );
  const successful = createRechargeOrder(
    state,
    CLIENT_USER_ID,
    100,
    "2026-07-30T08:25:40Z",
  );
  const detectedSuccess = detectRechargeOrder(
    successful.state,
    successful.order.id,
    100.01,
    "0xmetric-success",
    "2026-07-30T08:26:00Z",
  );
  const confirmed = confirmRechargeOrder(
    detectedSuccess,
    successful.order.id,
    "2026-07-30T08:26:10Z",
  );
  const pending = createRechargeOrder(
    confirmed,
    firstUser.userId,
    200,
    "2026-07-30T08:27:00Z",
  );
  const detecting = createRechargeOrder(
    pending.state,
    secondUser.userId,
    300,
    "2026-07-30T08:28:00Z",
  );
  const detected = detectRechargeOrder(
    detecting.state,
    detecting.order.id,
    300.01,
    "0xmetric-detected",
    "2026-07-30T08:28:10Z",
  );
  const reviewing = createRechargeOrder(
    detected,
    thirdUser.userId,
    400,
    "2026-07-30T08:29:00Z",
  );
  const finalState = detectRechargeOrder(
    reviewing.state,
    reviewing.order.id,
    400,
    "0xmetric-review",
    "2026-07-30T08:29:10Z",
  );

  assert.deepEqual(
    getRechargeOrderMetrics(finalState, "2026-07-30T12:00:00Z"),
    {
      pendingCount: 2,
      confirmingCount: 2,
      reviewCount: 2,
      todayReceivedAmount: 100.01,
    },
  );
  assert.deepEqual(
    filterRechargeOrders(finalState, {
      keyword: "0xmetric",
      status: "REVIEW",
    }).map((order) => order.id),
    [reviewing.order.id],
  );
  assert.deepEqual(
    filterRechargeOrders(finalState, { userId: firstUser.userId })
      .map((order) => order.id),
    [pending.order.id, 103],
  );
});

test("recharge metrics compare success dates in UTC across timezone offsets", () => {
  const state = createPrototypeState();

  assert.equal(
    getRechargeOrderMetrics(state, "2026-07-30T00:30:00+08:00")
      .todayReceivedAmount,
    200.01,
  );
});
