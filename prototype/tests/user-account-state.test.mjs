import assert from "node:assert/strict";
import test from "node:test";
import { createPrototypeState } from "../app/prototype-state.mjs";
import {
  CLIENT_USER_ID,
  adjustUserBalance,
  chargeUserBalance,
  filterUsers,
  getUserCenterMetrics,
  getUserDetail,
  getUserById,
  rechargeUserBalance,
  setUserFrozen,
} from "../app/user-account-state.mjs";

test("prototype state exposes one shared account for the demo client", () => {
  const state = createPrototypeState();
  const user = state.users.find((item) => item.userId === CLIENT_USER_ID);
  assert.equal(user.userName, "telegram_demo");
  assert.equal(typeof user.balance, "number");
  assert.ok(state.rechargeRecords.every((item) => item.userId));
  assert.ok(state.accountTransactions.every((item) => item.userId));
});

test("historical successful recharge fixture has a matching record ledger and balance", () => {
  const state = createPrototypeState();
  const order = state.rechargeOrders.find((item) => item.status === "SUCCESS");
  const record = state.rechargeRecords.find(
    (item) => item.referenceOrderId === order.id,
  );
  const transactions = state.accountTransactions.filter(
    (item) => item.type === "RECHARGE" && item.referenceNo === order.rechargeNo,
  );

  assert.ok(record);
  assert.equal(record.userId, order.userId);
  assert.equal(record.amount, order.receivedAmount);
  assert.equal(record.rechargeNo, order.rechargeNo);
  assert.equal(record.txHash, order.txHash);
  assert.equal(transactions.length, 1);
  assert.equal(transactions[0].userId, order.userId);
  assert.equal(transactions[0].amount, order.receivedAmount);
  assert.equal(getUserById(state, order.userId).balance, order.receivedAmount);
});

test("prototype state exposes exactly one user per rental identity plus demo", () => {
  const state = createPrototypeState();
  const rentalUserIds = new Set(state.rentals.map((item) => item.userId));

  assert.equal(state.users.length, rentalUserIds.size + 1);
  assert.equal(
    new Set(state.users.map((item) => item.userId)).size,
    state.users.length,
  );
  assert.deepEqual(
    state.users.slice(1).map((item) => item.userId),
    [...rentalUserIds],
  );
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

test("user-center money metrics aggregate in cents without float tails", () => {
  const state = createPrototypeState();
  state.users[0].balance = 0.1;
  state.users[1].balance = 0.2;
  state.rechargeRecords = [
    {
      id: 101,
      userId: state.users[0].userId,
      rechargeNo: "GYRECH-CENTS-01",
      amount: 0.1,
      method: "MOCK",
      status: "SUCCESS",
      createdAt: "2026-07-30T09:00:00Z",
    },
    {
      id: 102,
      userId: state.users[1].userId,
      rechargeNo: "GYRECH-CENTS-02",
      amount: 0.2,
      method: "MOCK",
      status: "SUCCESS",
      createdAt: "2026-07-30T10:00:00Z",
    },
  ];

  const metrics = getUserCenterMetrics(state, "2026-07-30T12:00:00Z");
  assert.equal(metrics.totalBalance, 0.3);
  assert.equal(metrics.todayRecharge, 0.3);
});

test("user-center money metrics reject aggregate cent overflow", () => {
  const state = createPrototypeState();
  const individuallySafeCents = Math.floor(Number.MAX_SAFE_INTEGER / 2) + 1;
  state.users[0].balance = individuallySafeCents / 100;
  state.users[1].balance = individuallySafeCents / 100;

  assert.throws(
    () => getUserCenterMetrics(state, state.now),
    /金额超过安全范围/,
  );
});

test("user selectors sort history newest-first and derive recharge totals", () => {
  const state = createPrototypeState();
  state.rechargeRecords.push(
    {
      id: 2,
      userId: CLIENT_USER_ID,
      rechargeNo: "GYRECH-EARLIER",
      amount: 10,
      method: "MOCK",
      status: "SUCCESS",
      createdAt: "2026-07-29T09:00:00Z",
    },
    {
      id: 1,
      userId: CLIENT_USER_ID,
      rechargeNo: "GYRECH-LATER",
      amount: 20,
      method: "MOCK",
      status: "SUCCESS",
      createdAt: "2026-07-30T09:00:00Z",
    },
  );

  const [listedUser] = filterUsers(state, { keyword: CLIENT_USER_ID });
  const detail = getUserDetail(state, CLIENT_USER_ID);
  const metrics = getUserCenterMetrics(state, "2026-07-30T12:00:00Z");

  assert.equal(listedUser.totalRecharge, 30);
  assert.equal(listedUser.activeRentalCount, 0);
  assert.deepEqual(
    detail.rechargeRecords.map((item) => item.rechargeNo),
    ["GYRECH-LATER", "GYRECH-EARLIER"],
  );
  assert.equal(detail.totalRecharge, 30);
  assert.equal(metrics.todayRecharge, 20);
});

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
  assert.equal(
    result.accountTransactions.at(-1).usageCategory,
    "ADMIN_CREDIT",
  );
  assert.equal(
    result.accountTransactions.at(-1).referenceType,
    "ADMIN_OPERATION",
  );
  assert.equal(result.accountTransactions.at(-1).amount, 25);
});

test("admin debit decreases only the cloned balance", () => {
  const funded = adjustUserBalance(createPrototypeState(), CLIENT_USER_ID, {
    direction: "CREDIT",
    amount: 25,
    reason: "预存测试",
    operator: "vast",
    nowIso: "2026-07-30T09:00:00Z",
  });
  const result = adjustUserBalance(funded, CLIENT_USER_ID, {
    direction: "DEBIT",
    amount: 10,
    reason: "纠正测试",
    operator: "vast",
    nowIso: "2026-07-30T09:05:00Z",
  });

  assert.equal(getUserById(funded, CLIENT_USER_ID).balance, 25);
  assert.equal(getUserById(result, CLIENT_USER_ID).balance, 15);
  assert.equal(result.accountTransactions.at(-1).type, "ADMIN_DEBIT");
  assert.equal(
    result.accountTransactions.at(-1).usageCategory,
    "ADMIN_DEBIT",
  );
  assert.equal(
    result.accountTransactions.at(-1).referenceType,
    "ADMIN_OPERATION",
  );
  assert.equal(result.accountTransactions.at(-1).amount, -10);
});

test("admin adjustments accept cents, reject over-precision, and use cent arithmetic", () => {
  const state = createPrototypeState();
  const cents = adjustUserBalance(state, CLIENT_USER_ID, {
    direction: "CREDIT",
    amount: 10.01,
    reason: "两位小数",
    operator: "vast",
    nowIso: "2026-07-30T09:00:00Z",
  });
  assert.equal(getUserById(cents, CLIENT_USER_ID).balance, 10.01);

  const beforeInvalid = structuredClone(cents);
  assert.throws(
    () => adjustUserBalance(cents, CLIENT_USER_ID, {
      direction: "CREDIT",
      amount: 10.001,
      reason: "三位小数",
      operator: "vast",
      nowIso: "2026-07-30T09:01:00Z",
    }),
    /金额最多保留两位小数/,
  );
  assert.throws(
    () => adjustUserBalance(cents, CLIENT_USER_ID, {
      direction: "CREDIT",
      amount: 1e-18,
      reason: "小于一分钱",
      operator: "vast",
      nowIso: "2026-07-30T09:01:30Z",
    }),
    /金额最多保留两位小数/,
  );
  assert.throws(
    () => adjustUserBalance(cents, CLIENT_USER_ID, {
      direction: "CREDIT",
      amount: 10000000000000.002,
      reason: "大额三位小数",
      operator: "vast",
      nowIso: "2026-07-30T09:01:45Z",
    }),
    /金额最多保留两位小数/,
  );
  assert.throws(
    () => adjustUserBalance(cents, CLIENT_USER_ID, {
      direction: "CREDIT",
      amount: Number.MAX_SAFE_INTEGER,
      reason: "超过安全分值",
      operator: "vast",
      nowIso: "2026-07-30T09:01:50Z",
    }),
    /金额最多保留两位小数/,
  );
  assert.deepEqual(cents, beforeInvalid);

  let exact = adjustUserBalance(state, CLIENT_USER_ID, {
    direction: "CREDIT",
    amount: 0.1,
    reason: "第一笔小数",
    operator: "vast",
    nowIso: "2026-07-30T09:02:00Z",
  });
  exact = adjustUserBalance(exact, CLIENT_USER_ID, {
    direction: "CREDIT",
    amount: 0.2,
    reason: "第二笔小数",
    operator: "vast",
    nowIso: "2026-07-30T09:03:00Z",
  });
  assert.equal(getUserById(exact, CLIENT_USER_ID).balance, 0.3);
  assert.deepEqual(
    {
      amount: exact.accountTransactions.at(-1).amount,
      beforeBalance: exact.accountTransactions.at(-1).beforeBalance,
      afterBalance: exact.accountTransactions.at(-1).afterBalance,
    },
    { amount: 0.2, beforeBalance: 0.1, afterBalance: 0.3 },
  );
});

test("admin adjustment rejects a resulting balance outside safe cents", () => {
  let state = adjustUserBalance(createPrototypeState(), CLIENT_USER_ID, {
    direction: "CREDIT",
    amount: 90071992547409.9,
    reason: "达到安全分值上界",
    operator: "vast",
    nowIso: "2026-07-30T09:10:00Z",
  });
  const beforeOverflow = structuredClone(state);

  assert.throws(
    () => adjustUserBalance(state, CLIENT_USER_ID, {
      direction: "CREDIT",
      amount: 0.01,
      reason: "超过安全分值上界",
      operator: "vast",
      nowIso: "2026-07-30T09:11:00Z",
    }),
    /金额超过安全范围/,
  );
  assert.deepEqual(state, beforeOverflow);
});

test("admin debit rejects a resulting negative balance without mutation", () => {
  const state = createPrototypeState();
  const transactionCount = state.accountTransactions.length;

  assert.throws(
    () => adjustUserBalance(state, CLIENT_USER_ID, {
      direction: "DEBIT",
      amount: 1,
      reason: "纠正测试",
      operator: "vast",
      nowIso: state.now,
    }),
    /余额不足/,
  );
  assert.equal(getUserById(state, CLIENT_USER_ID).balance, 0);
  assert.equal(state.accountTransactions.length, transactionCount);
});

test("admin debit requires a reason and sufficient balance", () => {
  const state = createPrototypeState();
  const transactionCount = state.accountTransactions.length;

  assert.throws(
    () => adjustUserBalance(state, CLIENT_USER_ID, {
      direction: "DEBIT",
      amount: 1,
      reason: "",
      operator: "vast",
      nowIso: state.now,
    }),
    /请填写调整原因/,
  );
  assert.throws(
    () => adjustUserBalance(state, CLIENT_USER_ID, {
      direction: "DEBIT",
      amount: getUserById(state, CLIENT_USER_ID).balance + 1,
      reason: "纠正测试",
      operator: "vast",
      nowIso: state.now,
    }),
    /余额不足/,
  );
  assert.equal(getUserById(state, CLIENT_USER_ID).balance, 0);
  assert.equal(state.accountTransactions.length, transactionCount);
});

test("recharge creates a success record and matching income transaction", () => {
  const state = createPrototypeState();
  const result = rechargeUserBalance(state, CLIENT_USER_ID, {
    amount: 100,
    method: "MOCK",
    nowIso: state.now,
  });

  assert.equal(getUserById(state, CLIENT_USER_ID).balance, 0);
  assert.equal(getUserById(result, CLIENT_USER_ID).balance, 100);
  assert.deepEqual(
    {
      userId: result.rechargeRecords.at(-1).userId,
      amount: result.rechargeRecords.at(-1).amount,
      method: result.rechargeRecords.at(-1).method,
      status: result.rechargeRecords.at(-1).status,
    },
    { userId: CLIENT_USER_ID, amount: 100, method: "MOCK", status: "SUCCESS" },
  );
  assert.equal(result.accountTransactions.at(-1).type, "RECHARGE");
  assert.equal(result.accountTransactions.at(-1).usageCategory, "RECHARGE");
  assert.equal(
    result.accountTransactions.at(-1).referenceType,
    "RECHARGE_ORDER",
  );
  assert.equal(result.accountTransactions.at(-1).amount, 100);
});

test("TRC20 recharge stores order references and remains idempotent", () => {
  const state = createPrototypeState();
  const input = {
    amount: 100.01,
    method: "TRC20",
    rechargeNo: "GYRECH202607300825400002",
    referenceOrderId: 2,
    txHash: "0xmock-direct-trc20",
    nowIso: "2026-07-30T08:26:10Z",
  };

  const first = rechargeUserBalance(state, CLIENT_USER_ID, input);
  const second = rechargeUserBalance(first, CLIENT_USER_ID, input);
  const record = second.rechargeRecords.find(
    (item) => item.referenceOrderId === input.referenceOrderId,
  );
  const transaction = second.accountTransactions.find(
    (item) => item.referenceNo === input.rechargeNo,
  );

  assert.throws(
    () => rechargeUserBalance(first, CLIENT_USER_ID, {
      ...input,
      amount: 100.02,
      txHash: "0xmock-conflicting-retry",
    }),
    /充值订单已存在且信息不匹配/,
  );

  assert.equal(getUserById(first, CLIENT_USER_ID).balance, 100.01);
  assert.equal(getUserById(second, CLIENT_USER_ID).balance, 100.01);
  assert.equal(second.rechargeRecords.length, state.rechargeRecords.length + 1);
  assert.deepEqual(
    {
      rechargeNo: record.rechargeNo,
      referenceOrderId: record.referenceOrderId,
      txHash: record.txHash,
      referenceNo: transaction.referenceNo,
    },
    {
      rechargeNo: input.rechargeNo,
      referenceOrderId: input.referenceOrderId,
      txHash: input.txHash,
      referenceNo: input.rechargeNo,
    },
  );
});

test("TRC20 idempotency rejects records with missing ledger or inconsistent balance", () => {
  const input = {
    amount: 100.01,
    method: "TRC20",
    rechargeNo: "GYRECH202607300825400002",
    referenceOrderId: 2,
    txHash: "0xmock-partial-trc20",
    nowIso: "2026-07-30T08:26:10Z",
  };
  const complete = rechargeUserBalance(
    createPrototypeState(),
    CLIENT_USER_ID,
    input,
  );
  const missingLedger = structuredClone(complete);
  missingLedger.accountTransactions = missingLedger.accountTransactions.filter(
    (item) => item.referenceNo !== input.rechargeNo,
  );
  const wrongBalance = structuredClone(complete);
  getUserById(wrongBalance, CLIENT_USER_ID).balance = 0;
  const missingHash = structuredClone(complete);
  delete missingHash.rechargeRecords.find(
    (item) => item.referenceOrderId === input.referenceOrderId,
  ).txHash;
  const duplicateRecord = structuredClone(complete);
  duplicateRecord.rechargeRecords.push({
    ...duplicateRecord.rechargeRecords.find(
      (item) => item.referenceOrderId === input.referenceOrderId,
    ),
    id: 99,
  });
  const duplicateReferenceTransaction = structuredClone(complete);
  const currentBalance = getUserById(
    duplicateReferenceTransaction,
    CLIENT_USER_ID,
  ).balance;
  duplicateReferenceTransaction.accountTransactions.push({
    id: 99,
    userId: CLIENT_USER_ID,
    type: "BALANCE_PAYMENT",
    amount: 0,
    beforeBalance: currentBalance,
    afterBalance: currentBalance,
    reason: "冲突引用",
    operator: "Telegram Bot",
    referenceNo: input.rechargeNo,
    createdAt: "2026-07-30T08:26:20Z",
  });

  assert.throws(
    () => rechargeUserBalance(missingLedger, CLIENT_USER_ID, input),
    /充值记录副作用不一致/,
  );
  assert.throws(
    () => rechargeUserBalance(wrongBalance, CLIENT_USER_ID, input),
    /充值记录副作用不一致/,
  );
  assert.throws(
    () => rechargeUserBalance(missingHash, CLIENT_USER_ID, input),
    /充值订单已存在且信息不匹配/,
  );
  assert.throws(
    () => rechargeUserBalance(duplicateRecord, CLIENT_USER_ID, input),
    /充值记录副作用不一致/,
  );
  assert.throws(
    () => rechargeUserBalance(
      duplicateReferenceTransaction,
      CLIENT_USER_ID,
      input,
    ),
    /充值记录副作用不一致/,
  );

  let structuredError;
  try {
    rechargeUserBalance(missingLedger, CLIENT_USER_ID, input);
  } catch (error) {
    structuredError = error;
  }
  assert.equal(
    structuredError?.reviewKind,
    "RECHARGE_EFFECTS_INCONSISTENT",
  );
});

test("balance payment decreases balance and creates a signed payment transaction", () => {
  const funded = rechargeUserBalance(createPrototypeState(), CLIENT_USER_ID, {
    amount: 100,
    method: "MOCK",
    nowIso: "2026-07-30T09:00:00Z",
  });
  const result = chargeUserBalance(funded, CLIENT_USER_ID, {
    amount: 65,
    referenceNo: "GYRENT202607300001",
    usageCategory: "NUMBER_RENTAL",
    nowIso: "2026-07-30T09:05:00Z",
  });

  assert.equal(getUserById(funded, CLIENT_USER_ID).balance, 100);
  assert.equal(getUserById(result, CLIENT_USER_ID).balance, 35);
  assert.deepEqual(
    {
      type: result.accountTransactions.at(-1).type,
      usageCategory: result.accountTransactions.at(-1).usageCategory,
      referenceType: result.accountTransactions.at(-1).referenceType,
      amount: result.accountTransactions.at(-1).amount,
      beforeBalance: result.accountTransactions.at(-1).beforeBalance,
      afterBalance: result.accountTransactions.at(-1).afterBalance,
      referenceNo: result.accountTransactions.at(-1).referenceNo,
    },
    {
      type: "BALANCE_PAYMENT",
      usageCategory: "NUMBER_RENTAL",
      referenceType: "RENTAL_ORDER",
      amount: -65,
      beforeBalance: 100,
      afterBalance: 35,
      referenceNo: "GYRENT202607300001",
    },
  );
});

test("zero-value balance payment appends an unchanged ledger transaction", () => {
  const state = createPrototypeState();
  const transactionCount = state.accountTransactions.length;
  const result = chargeUserBalance(state, CLIENT_USER_ID, {
    amount: 0,
    referenceNo: "GYRENT202607300000",
    usageCategory: "OTHER_CONSUMPTION",
    nowIso: "2026-07-30T09:05:00Z",
  });

  assert.equal(state.accountTransactions.length, transactionCount);
  assert.deepEqual(
    {
      type: result.accountTransactions.at(-1).type,
      usageCategory: result.accountTransactions.at(-1).usageCategory,
      referenceType: result.accountTransactions.at(-1).referenceType,
      amount: result.accountTransactions.at(-1).amount,
      beforeBalance: result.accountTransactions.at(-1).beforeBalance,
      afterBalance: result.accountTransactions.at(-1).afterBalance,
      referenceNo: result.accountTransactions.at(-1).referenceNo,
    },
    {
      type: "BALANCE_PAYMENT",
      usageCategory: "OTHER_CONSUMPTION",
      referenceType: "RENTAL_ORDER",
      amount: 0,
      beforeBalance: 0,
      afterBalance: 0,
      referenceNo: "GYRENT202607300000",
    },
  );
});

test("balance payment rejects non-number values instead of coercing them to zero", () => {
  const invalidAmounts = [
    null,
    "",
    " ",
    false,
    true,
    "0",
    "12",
    undefined,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    Number.NEGATIVE_INFINITY,
  ];

  for (const amount of invalidAmounts) {
    assert.throws(
      () => chargeUserBalance(createPrototypeState(), CLIENT_USER_ID, {
        amount,
        referenceNo: "GYRENT202607300099",
        usageCategory: "NUMBER_RENTAL",
        nowIso: "2026-07-30T09:05:00Z",
      }),
      /金额不能小于0/,
      `should reject ${String(amount)}`,
    );
  }
});

test("balance payment accepts only explicit consumption categories", () => {
  const allowedCategories = [
    "NUMBER_RENTAL",
    "RENTAL_RENEWAL",
    "PACKAGE_UPGRADE",
    "OTHER_CONSUMPTION",
  ];
  for (const usageCategory of allowedCategories) {
    const result = chargeUserBalance(createPrototypeState(), CLIENT_USER_ID, {
      amount: 0,
      referenceNo: `GYRENT-${usageCategory}`,
      usageCategory,
      nowIso: "2026-07-30T09:05:00Z",
    });
    assert.equal(result.accountTransactions.at(-1).usageCategory, usageCategory);
  }

  for (const usageCategory of [undefined, "RECHARGE", "ADMIN_CREDIT"]) {
    assert.throws(() => chargeUserBalance(
      createPrototypeState(),
      CLIENT_USER_ID,
      {
        amount: 0,
        referenceNo: "GYRENT-INVALID-CATEGORY",
        usageCategory,
        nowIso: "2026-07-30T09:05:00Z",
      },
    ));
  }
});

test("balance payment accepts only coherent consumption reference types", () => {
  for (const referenceType of ["RENTAL_ORDER", "RENTAL", null]) {
    const result = chargeUserBalance(
      createPrototypeState(),
      CLIENT_USER_ID,
      {
        amount: 0,
        referenceNo: `GYREF-${String(referenceType)}`,
        usageCategory: "OTHER_CONSUMPTION",
        referenceType,
        nowIso: "2026-07-30T09:05:00Z",
      },
    );
    assert.equal(result.accountTransactions.at(-1).referenceType, referenceType);
  }

  for (const referenceType of ["RECHARGE_ORDER", "ADMIN_OPERATION", "INVALID"]) {
    const state = createPrototypeState();
    const before = structuredClone(state);
    assert.throws(
      () => chargeUserBalance(state, CLIENT_USER_ID, {
        amount: 0,
        referenceNo: "GYREF-INVALID",
        usageCategory: "OTHER_CONSUMPTION",
        referenceType,
        nowIso: "2026-07-30T09:05:00Z",
      }),
      /关联业务类型无效/,
    );
    assert.deepEqual(state, before);
  }
});

test("balance payment rejects over-precision without mutation", () => {
  const funded = rechargeUserBalance(createPrototypeState(), CLIENT_USER_ID, {
    amount: 10.01,
    method: "MOCK",
    nowIso: "2026-07-30T09:00:00Z",
  });
  const before = structuredClone(funded);

  assert.throws(
    () => chargeUserBalance(funded, CLIENT_USER_ID, {
      amount: 1.001,
      referenceNo: "GYRENT-OVER-PRECISION",
      usageCategory: "NUMBER_RENTAL",
      nowIso: "2026-07-30T09:05:00Z",
    }),
    /金额最多保留两位小数/,
  );
  assert.deepEqual(funded, before);
});

test("frozen users cannot recharge or pay by balance", () => {
  const funded = rechargeUserBalance(createPrototypeState(), CLIENT_USER_ID, {
    amount: 100,
    method: "MOCK",
    nowIso: "2026-07-30T08:55:00Z",
  });
  const frozen = setUserFrozen(
    funded, CLIENT_USER_ID, true, "2026-07-30T09:00:00Z",
  );
  assert.equal(getUserById(funded, CLIENT_USER_ID).status, "ACTIVE");
  assert.equal(getUserById(frozen, CLIENT_USER_ID).status, "FROZEN");
  assert.throws(
    () => rechargeUserBalance(frozen, CLIENT_USER_ID, {
      amount: 10, method: "MOCK", nowIso: frozen.now,
    }),
    /账户已冻结/,
  );
  assert.throws(
    () => chargeUserBalance(frozen, CLIENT_USER_ID, {
      amount: 10,
      referenceNo: "GYRENT202607300002",
      usageCategory: "NUMBER_RENTAL",
      nowIso: frozen.now,
    }),
    /账户已冻结/,
  );
});

test("client recharge and admin debit share one account ledger", () => {
  let state = createPrototypeState();
  state = rechargeUserBalance(state, CLIENT_USER_ID, {
    amount: 100,
    method: "MOCK",
    nowIso: state.now,
  });
  state = adjustUserBalance(state, CLIENT_USER_ID, {
    direction: "DEBIT",
    amount: 20,
    reason: "后台纠正",
    operator: "vast",
    nowIso: state.now,
  });

  assert.equal(getUserById(state, CLIENT_USER_ID).balance, 80);
  assert.deepEqual(
    state.accountTransactions.slice(-2).map((item) => item.type),
    ["RECHARGE", "ADMIN_DEBIT"],
  );
});
