import assert from "node:assert/strict";
import test from "node:test";

import { createPrototypeState } from "../app/prototype-state.mjs";
import {
  FUND_CATEGORIES,
  REFERENCE_TYPES,
  filterAllUserFundTransactions,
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

test("rejects cumulative recharge overflow from individually safe records", () => {
  const state = createPrototypeState();
  state.rechargeRecords.push(
    {
      id: 98,
      userId: CLIENT_USER_ID,
      rechargeNo: "GYRECH-SAFE-MAX",
      amount: 90071992547409.9,
      method: "MOCK",
      status: "SUCCESS",
      createdAt: "2026-08-01T08:00:00Z",
    },
    {
      id: 99,
      userId: CLIENT_USER_ID,
      rechargeNo: "GYRECH-SAFE-OVERFLOW-TWO",
      amount: 0.02,
      method: "MOCK",
      status: "SUCCESS",
      createdAt: "2026-08-01T09:00:00Z",
    },
  );
  const before = structuredClone(state);

  assert.throws(
    () => getUserBalanceUsage(state, CLIENT_USER_ID),
    /金额超过安全范围/,
  );
  assert.deepEqual(state, before);
});

test("rejects expected-balance overflow across safe aggregate values", () => {
  const state = createPrototypeState();
  state.rechargeRecords.push({
    id: 98,
    userId: CLIENT_USER_ID,
    rechargeNo: "GYRECH-SAFE-MAX",
    amount: 90071992547409.9,
    method: "MOCK",
    status: "SUCCESS",
    createdAt: "2026-08-01T08:00:00Z",
  });
  state.accountTransactions.push({
    id: 99,
    userId: CLIENT_USER_ID,
    type: "ADMIN_CREDIT",
    usageCategory: FUND_CATEGORIES.ADMIN_CREDIT,
    referenceType: REFERENCE_TYPES.ADMIN_OPERATION,
    amount: 0.02,
    beforeBalance: 0,
    afterBalance: 0.02,
    reason: "安全汇总组合溢出",
    operator: "vast",
    referenceNo: null,
    createdAt: "2026-08-01T09:00:00Z",
  });

  assert.throws(
    () => getUserBalanceUsage(state, CLIENT_USER_ID),
    /金额超过安全范围/,
  );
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

test("orders ledger continuity and fund rows by absolute UTC time", () => {
  const state = createPrototypeState();
  const user = state.users.find((row) => row.userId === CLIENT_USER_ID);
  user.balance = 2;
  state.rechargeRecords.push(
    {
      id: 98,
      userId: CLIENT_USER_ID,
      rechargeNo: "GYRECH-OFFSET-EARLY",
      amount: 1,
      method: "MOCK",
      status: "SUCCESS",
      createdAt: "2026-08-01T10:00:00+08:00",
    },
    {
      id: 99,
      userId: CLIENT_USER_ID,
      rechargeNo: "GYRECH-OFFSET-LATE",
      amount: 1,
      method: "MOCK",
      status: "SUCCESS",
      createdAt: "2026-08-01T03:00:00Z",
    },
  );
  state.accountTransactions.push(
    {
      id: 99,
      userId: CLIENT_USER_ID,
      type: "RECHARGE",
      usageCategory: FUND_CATEGORIES.RECHARGE,
      referenceType: REFERENCE_TYPES.RECHARGE_ORDER,
      amount: 1,
      beforeBalance: 1,
      afterBalance: 2,
      reason: "较晚充值",
      operator: "Telegram Bot",
      referenceNo: "GYRECH-OFFSET-LATE",
      createdAt: "2026-08-01T03:00:00Z",
    },
    {
      id: 98,
      userId: CLIENT_USER_ID,
      type: "RECHARGE",
      usageCategory: FUND_CATEGORIES.RECHARGE,
      referenceType: REFERENCE_TYPES.RECHARGE_ORDER,
      amount: 1,
      beforeBalance: 0,
      afterBalance: 1,
      reason: "较早充值",
      operator: "Telegram Bot",
      referenceNo: "GYRECH-OFFSET-EARLY",
      createdAt: "2026-08-01T10:00:00+08:00",
    },
  );

  assert.equal(getUserBalanceUsage(state, CLIENT_USER_ID).isBalanced, true);
  assert.deepEqual(
    filterUserFundTransactions(state, CLIENT_USER_ID).map((row) => row.id),
    [99, 98],
  );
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

test("global fund rows filter by UID and sort by absolute UTC time", () => {
  const state = createPrototypeState();
  const target = state.users.find((user) => user.userId !== "TG82075421");
  assert.ok(target);
  state.accountTransactions.push(
    {
      id: 9_901,
      userId: target.userId,
      type: "ADMIN_CREDIT",
      usageCategory: FUND_CATEGORIES.ADMIN_CREDIT,
      referenceType: REFERENCE_TYPES.ADMIN_OPERATION,
      amount: 1,
      beforeBalance: 0,
      afterBalance: 1,
      reason: "较早全局账变",
      operator: "vast",
      referenceNo: null,
      createdAt: "2026-08-01T10:00:00+08:00",
    },
    {
      id: 9_902,
      userId: target.userId,
      type: "ADMIN_CREDIT",
      usageCategory: FUND_CATEGORIES.ADMIN_CREDIT,
      referenceType: REFERENCE_TYPES.ADMIN_OPERATION,
      amount: 1,
      beforeBalance: 1,
      afterBalance: 2,
      reason: "较晚全局账变",
      operator: "vast",
      referenceNo: null,
      createdAt: "2026-08-01T03:00:00Z",
    },
  );

  const rows = filterAllUserFundTransactions(state, {
    userKeyword: target.userId.toLocaleLowerCase(),
  });
  assert.deepEqual(rows.map((row) => row.id), [9_902, 9_901]);
  assert.ok(rows.every((row) => row.userName === target.userName));
});

test("normalizes cloned rows and resolves exact business references", () => {
  const state = createPrototypeState();
  const recharge = state.accountTransactions[0];
  const rental = state.rentals.find((row) => row.userId === recharge.userId);
  assert.ok(rental);
  state.accountTransactions.push(
    {
      id: 98,
      userId: recharge.userId,
      type: "BALANCE_PAYMENT",
      usageCategory: FUND_CATEGORIES.NUMBER_RENTAL,
      referenceType: REFERENCE_TYPES.RENTAL,
      amount: 0,
      beforeBalance: recharge.afterBalance,
      afterBalance: recharge.afterBalance,
      reason: "现有租赁",
      operator: "Telegram Bot",
      referenceNo: rental.rentalNo,
      createdAt: "2026-08-01T09:00:00Z",
    },
    {
      id: 99,
      userId: recharge.userId,
      type: "BALANCE_PAYMENT",
      usageCategory: FUND_CATEGORIES.OTHER_CONSUMPTION,
      referenceType: REFERENCE_TYPES.RENTAL_ORDER,
      amount: 0,
      beforeBalance: recharge.afterBalance,
      afterBalance: recharge.afterBalance,
      reason: "失效订单",
      operator: "Telegram Bot",
      referenceNo: "GYRENT-MISSING",
      createdAt: "2026-08-01T10:00:00Z",
    },
  );
  const before = structuredClone(state);

  const rows = filterUserFundTransactions(state, recharge.userId);
  assert.equal(
    rows.find((row) => row.referenceNo === recharge.referenceNo)
      .referenceExists,
    true,
  );
  assert.equal(
    rows.find((row) => row.referenceNo === rental.rentalNo).referenceExists,
    true,
  );
  assert.equal(
    rows.find((row) => row.referenceNo === "GYRENT-MISSING")
      .referenceExists,
    false,
  );
  rows[0].reason = "调用方修改克隆";
  assert.deepEqual(state, before);
});

test("separates active and quota-used rental counts", () => {
  const state = createPrototypeState();
  const activeRental = state.rentals.find(
    (row) => row.rentalStatus === "ACTIVE",
  );
  const quotaUsedRental = state.rentals.find(
    (row) => row.rentalStatus === "QUOTA_USED",
  );
  assert.ok(activeRental);
  assert.ok(quotaUsedRental);

  const active = getUserBalanceUsage(state, activeRental.userId);
  const quotaUsed = getUserBalanceUsage(state, quotaUsedRental.userId);
  assert.equal(active.activeRentalCount, 1);
  assert.equal(active.quotaUsedRentalCount, 0);
  assert.equal(quotaUsed.activeRentalCount, 0);
  assert.equal(quotaUsed.quotaUsedRentalCount, 1);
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

test("filters enriched user rows by username UID and status", () => {
  const state = createPrototypeState();
  const target = state.users.find((user) => user.userName === "vast_0427");
  assert.ok(target);

  assert.deepEqual(
    getUserBalanceUsageRows(state, {
      keyword: "VAST_0427",
      status: target.status,
    }).map((row) => row.userId),
    [target.userId],
  );
  assert.deepEqual(
    getUserBalanceUsageRows(state, {
      keyword: target.userId.toLocaleLowerCase(),
      status: "FROZEN",
    }),
    [],
  );
});
