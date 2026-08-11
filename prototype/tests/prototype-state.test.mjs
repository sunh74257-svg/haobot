import assert from "node:assert/strict";
import test from "node:test";
import * as stateTools from "../app/prototype-state.mjs";
import {
  applyRentalAction,
  createPrototypeState,
  filterNumbers,
  formatDateTime,
  sortNumbersByPriority,
  toggleFilteredSelection,
} from "../app/prototype-state.mjs";
import { createRechargeOrder, getRechargeOrderMetrics } from "../app/recharge-order-state.mjs";
import { CLIENT_USER_ID } from "../app/user-account-state.mjs";

test("manual payment confirmation activates a rental and rents the number", () => {
  const state = createPrototypeState();
  const pending = state.rentals.find(
    (item) => item.rentalStatus === "PENDING_PAYMENT",
  );

  const next = applyRentalAction(state, pending.id, {
    type: "CONFIRM_PAYMENT",
    reason: "财务已核对到账",
  });

  const rental = next.rentals.find((item) => item.id === pending.id);
  const number = next.numbers.find((item) => item.id === pending.numberId);
  assert.equal(rental.paymentStatus, "PAID");
  assert.equal(rental.rentalStatus, "ACTIVE");
  assert.match(rental.rentalNo, /^GYR/);
  assert.equal(number.status, "RENTED");
});

test("terminating an active rental releases its number", () => {
  const state = createPrototypeState();
  const active = state.rentals.find((item) => item.rentalStatus === "ACTIVE");

  const next = applyRentalAction(state, active.id, {
    type: "TERMINATE",
    reason: "用户申请提前终止",
  });

  assert.equal(
    next.rentals.find((item) => item.id === active.id).rentalStatus,
    "TERMINATED",
  );
  assert.equal(
    next.numbers.find((item) => item.id === active.numberId).status,
    "AVAILABLE",
  );
});

test("renewal adds time after the current end date", () => {
  const state = createPrototypeState();
  const active = state.rentals.find((item) => item.rentalStatus === "ACTIVE");
  const previousEnd = new Date(active.endsAt).getTime();

  const next = applyRentalAction(state, active.id, {
    type: "RENEW",
    durationDays: 30,
    reason: "用户续租",
  });

  const renewed = next.rentals.find((item) => item.id === active.id);
  assert.equal(new Date(renewed.endsAt).getTime() - previousEnd, 2_592_000_000);
});

test("rental actions reject an empty reason", () => {
  const state = createPrototypeState();
  const active = state.rentals.find((item) => item.rentalStatus === "ACTIVE");

  assert.throws(
    () =>
      applyRentalAction(state, active.id, {
        type: "TERMINATE",
        reason: "  ",
      }),
    /请填写操作原因/,
  );
});

test("number filtering matches phone, status, and category", () => {
  const state = createPrototypeState();
  const result = filterNumbers(state.numbers, {
    keyword: "0576",
    status: "RENTED",
    category: "HAS_FOUR",
  });

  assert.deepEqual(
    result.map((item) => item.phoneNumber),
    ["+888 0576 3924"],
  );
});

test("every number category matches whether its full number contains digit 4", () => {
  const state = createPrototypeState();

  for (const number of state.numbers) {
    assert.equal(
      number.category,
      number.phoneNumber.includes("4") ? "HAS_FOUR" : "NO_FOUR",
      `${number.phoneNumber} has the wrong category`,
    );
  }
});

test("date formatting is stable in UTC across server and browser timezones", () => {
  assert.equal(formatDateTime("2026-07-31T08:00:00Z"), "07/31 08:00");
});

test("numbers sort by lower priority then earlier creation time", () => {
  const rows = sortNumbersByPriority([
    { id: 1, priority: 20, createdAt: "2026-01-02T00:00:00Z" },
    { id: 2, priority: 10, createdAt: "2026-01-03T00:00:00Z" },
    { id: 3, priority: 10, createdAt: "2026-01-01T00:00:00Z" },
  ]);

  assert.deepEqual(rows.map((item) => item.id), [3, 2, 1]);
});

test("fixtures expose valid package scope information", () => {
  const state = createPrototypeState();

  for (const item of state.packages) {
    assert.ok(["ALL", "SELECTED"].includes(item.scopeType));
    assert.ok(item.scopeType === "ALL" || item.numberIds.length > 0);
  }
});

test("fixtures expose three unique TG administrators and code-safe notifications", () => {
  const state = createPrototypeState();
  assert.equal(state.tgAdminAccounts.length, 3);
  assert.equal(
    new Set(state.tgAdminAccounts.map((row) => row.tgUserId)).size,
    3,
  );
  assert.equal(
    new Set(state.tgAdminAccounts.map((row) => row.backendOperator)).size,
    3,
  );
  assert.equal(
    state.tgAdminAccounts.filter(
      (row) => row.enabled && row.notifyNewOrders,
    ).length,
    2,
  );
  for (const notification of state.tgAdminNotifications) {
    assert.ok(
      state.tgAdminAccounts.some((admin) => admin.id === notification.adminId),
    );
    assert.ok(
      state.verificationCodeOrders.some(
        (order) => order.id === notification.orderId,
      ),
    );
    assert.equal("verificationCode" in notification, false);
    assert.equal("maskedCode" in notification, false);
  }
});

test("verification fixtures use stable TG administrator owners and timelines", () => {
  const state = createPrototypeState();
  for (const order of state.verificationCodeOrders) {
    assert.ok(Array.isArray(order.timeline));
    if (["PROCESSING", "COMPLETED", "FAILED"].includes(order.status)) {
      assert.ok(
        state.tgAdminAccounts.some(
          (admin) => String(admin.id) === order.claimedBy,
        ),
      );
      assert.equal(order.handler, order.claimedBy);
    }
  }
});

test("verification code fixtures expose every status with valid relationships", () => {
  const state = createPrototypeState();

  assert.ok(Array.isArray(state.verificationCodeOrders));
  assert.deepEqual(
    new Set(state.verificationCodeOrders.map((row) => row.status)),
    new Set(["PENDING", "PROCESSING", "COMPLETED", "EXPIRED", "FAILED"]),
  );
  for (const order of state.verificationCodeOrders) {
    const rental = state.rentals.find((row) => row.id === order.rentalId);
    const number = state.numbers.find((row) => row.id === order.numberId);
    const user = state.users.find((row) => row.userId === order.userId);
    assert.ok(rental, `${order.requestNo} has no rental`);
    assert.ok(number, `${order.requestNo} has no number`);
    assert.ok(user, `${order.requestNo} has no user`);
    assert.equal(rental.numberId, order.numberId);
    assert.equal(rental.userId, order.userId);
    assert.equal(rental.userName, order.userName);
  }
});

test("completed code fixture matches its single deducted rental usage", () => {
  const state = createPrototypeState();
  const order = state.verificationCodeOrders.find((row) => row.id === 203);
  const rental = state.rentals.find((row) => row.id === order.rentalId);

  assert.equal(rental.usedUsageCount, 1);
  assert.equal(rental.usageRecords.length, 1);
  assert.deepEqual(rental.usageRecords[0], {
    id: 1,
    platform: "Telegram",
    receivedAt: "2026-07-20T04:30:00Z",
    verificationCode: "78•••1",
    codeOrderId: 203,
    deducted: true,
    result: "SUCCESS",
  });
  assert.equal(rental.usageRecords[0].receivedAt, order.completedAt);
  assert.equal(rental.usageRecords[0].verificationCode, order.maskedCode);
});

test("filtered selections persist when number filters change", () => {
  const firstSelection = toggleFilteredSelection([], [1, 2], true);
  const secondSelection = toggleFilteredSelection(firstSelection, [3], true);

  assert.deepEqual(secondSelection, [1, 2, 3]);
});

test("remaining time helpers use the supplied UTC clock", () => {
  assert.equal(
    stateTools.getRemainingSeconds(
      "2026-07-31T08:10:00Z",
      "2026-07-31T08:09:20Z",
    ),
    40,
  );
  assert.equal(
    stateTools.getDaysLeft(
      "2026-08-01T08:00:00Z",
      "2026-07-31T08:00:00Z",
    ),
    1,
  );
});

test("timed synchronization expires pending orders and releases their lock", () => {
  const next = stateTools.synchronizeTimedState(
    createPrototypeState(),
    "2026-07-30T08:40:00Z",
  );

  assert.equal(
    next.rentals.find((item) => item.id === 102).rentalStatus,
    "EXPIRED",
  );
  assert.equal(
    next.numbers.find((item) => item.id === 2).status,
    "AVAILABLE",
  );
});

test("timed synchronization expires active rentals and releases their number", () => {
  const next = stateTools.synchronizeTimedState(
    createPrototypeState(),
    "2026-07-31T08:01:00Z",
  );

  assert.equal(
    next.rentals.find((item) => item.id === 104).rentalStatus,
    "EXPIRED",
  );
  const number = next.numbers.find((item) => item.id === 9);
  assert.equal(number.status, "AVAILABLE");
  assert.equal(number.rentalId, null);
});

test("timed synchronization expires the due recharge order without affecting later pending orders", () => {
  const created = createRechargeOrder(
    createPrototypeState(),
    CLIENT_USER_ID,
    100,
    "2026-07-30T08:00:00Z",
  );

  const next = stateTools.synchronizeTimedState(
    created.state,
    "2026-07-30T08:16:00Z",
  );

  assert.equal(
    next.rechargeOrders.find((order) => order.id === created.order.id).status,
    "EXPIRED",
  );
  assert.equal(getRechargeOrderMetrics(next, next.now).pendingCount, 1);
});

test("timed synchronization expires a pending code request without consuming quota", () => {
  const state = createPrototypeState();
  assert.ok(Array.isArray(state.verificationCodeOrders));
  const pending = state.verificationCodeOrders.find(
    (order) => order.status === "PENDING",
  );
  const usedUsageCount = state.rentals.find(
    (rental) => rental.id === pending.rentalId,
  ).usedUsageCount;

  const next = stateTools.synchronizeTimedState(state, pending.expiresAt);

  assert.equal(
    next.verificationCodeOrders.find((order) => order.id === pending.id).status,
    "EXPIRED",
  );
  assert.equal(
    next.rentals.find((rental) => rental.id === pending.rentalId).usedUsageCount,
    usedUsageCount,
  );
});

test("overview metrics derive status distribution and daily revenue from state", () => {
  const metrics = stateTools.getOverviewMetrics(
    createPrototypeState(),
    "2026-07-30T08:25:40Z",
  );

  assert.equal(metrics.totalNumbers, 18);
  assert.equal(metrics.availableNumbers, 11);
  assert.equal(metrics.statusCounts.AVAILABLE, 11);
  assert.equal(metrics.todayRevenue, 0);
  assert.equal(metrics.expiringSoon, 1);
});

test("number category is derived from the complete phone number", () => {
  assert.equal(stateTools.deriveNumberCategory("+888 0286 5317"), "NO_FOUR");
  assert.equal(stateTools.deriveNumberCategory("+888 0576 3924"), "HAS_FOUR");
});

test("number validation rejects duplicates and invalid priority without validating prices", () => {
  const state = createPrototypeState();
  const validation = stateTools.validateNumberDraft(
    {
      phoneNumber: "+888 0576 3924",
      priority: 0,
      prices: { 30: 65, 60: -1, 90: 195 },
    },
    state.numbers,
    null,
  );

  assert.equal(validation.errors.phoneNumber, "号码已存在");
  assert.equal(validation.errors.priority, "优先级必须为大于等于1的整数");
  assert.equal(validation.errors.prices, undefined);
  assert.equal(validation.valid, false);
});

test("batch import creates only valid unique numbers", () => {
  const state = createPrototypeState();
  const result = stateTools.buildImportedNumbers(
    [
      "+888 0123 5678",
      "invalid",
      "+888 0576 3924",
      "+888 0123 5678",
    ].join("\n"),
    state.numbers,
    19,
    "2026-07-31T08:00:00Z",
  );

  assert.equal(result.created.length, 1);
  assert.equal(result.created[0].id, 19);
  assert.equal(result.created[0].category, "NO_FOUR");
  assert.deepEqual(result.created[0].prices, { 30: 0, 60: 0, 90: 0 });
  assert.deepEqual(result.invalid, ["invalid"]);
  assert.deepEqual(result.duplicates, [
    "+888 0576 3924",
    "+888 0123 5678",
  ]);
});

test("rental filtering combines keyword mode and payment method", () => {
  const state = createPrototypeState();
  const rows = stateTools.filterRentals(state.rentals, state.numbers, {
    tab: "all",
    keyword: "jacky",
    packageMode: "UNLIMITED",
    paymentMethod: "BALANCE",
  });

  assert.deepEqual(rows.map((item) => item.id), [105]);
});

test("pagination clamps the page and returns only the requested slice", () => {
  assert.deepEqual(stateTools.paginateRows([1, 2, 3, 4], 3, 2), {
    rows: [3, 4],
    page: 2,
    pageSize: 2,
    total: 4,
    totalPages: 2,
  });
});

test("unlimited rentals reject usage-count adjustments", () => {
  const state = createPrototypeState();

  assert.throws(
    () =>
      applyRentalAction(state, 105, {
        type: "ADJUST_USAGE",
        usageDelta: 1,
        reason: "人工补次数",
      }),
    /无限次套餐不能调整次数/,
  );
});

test("limited rental renewal extends time and adds matching quota", () => {
  const state = createPrototypeState();
  const previous = state.rentals.find((item) => item.id === 101);

  const next = applyRentalAction(state, 101, {
    type: "RENEW",
    durationDays: 30,
    reason: "后台免费延长",
  });
  const renewed = next.rentals.find((item) => item.id === 101);

  assert.equal(renewed.totalUsageCount, previous.totalUsageCount + 2);
  assert.equal(
    new Date(renewed.endsAt).getTime() - new Date(previous.endsAt).getTime(),
    2_592_000_000,
  );
  assert.match(renewed.actionRecords.at(-1).summary, /后台免费调整/);
});

test("expired pending orders cannot be manually confirmed as paid", () => {
  const state = createPrototypeState();

  assert.throws(
    () =>
      applyRentalAction(state, 102, {
        type: "CONFIRM_PAYMENT",
        reason: "财务补录",
        nowIso: "2026-07-30T08:40:00Z",
      }),
    /订单已超时/,
  );
});

test("early termination records that no refund is automatic", () => {
  const next = applyRentalAction(createPrototypeState(), 101, {
    type: "TERMINATE",
    reason: "用户申请提前终止",
  });

  assert.match(
    next.rentals.find((item) => item.id === 101).actionRecords.at(-1).summary,
    /不自动退款/,
  );
});

test("number action availability stays consistent across statuses", () => {
  assert.deepEqual(stateTools.getNumberActionState("AVAILABLE"), {
    switchOn: true,
    switchEnabled: true,
    canViewOrder: false,
    canForceRelease: false,
  });
  assert.deepEqual(stateTools.getNumberActionState("DISABLED"), {
    switchOn: false,
    switchEnabled: true,
    canViewOrder: false,
    canForceRelease: false,
  });
  assert.deepEqual(stateTools.getNumberActionState("RENTED"), {
    switchOn: true,
    switchEnabled: false,
    canViewOrder: false,
    canForceRelease: true,
  });
  assert.deepEqual(stateTools.getNumberActionState("LOCKED"), {
    switchOn: true,
    switchEnabled: false,
    canViewOrder: true,
    canForceRelease: false,
  });
  assert.deepEqual(stateTools.getNumberActionState("MAINTENANCE"), {
    switchOn: true,
    switchEnabled: false,
    canViewOrder: false,
    canForceRelease: false,
  });
});
