import assert from "node:assert/strict";
import test from "node:test";

import { createPrototypeState } from "../app/prototype-state.mjs";
import {
  CLIENT_USER_ID,
  getUserById,
} from "../app/user-account-state.mjs";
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
  navigateClientScene,
  rechargeClientBalance,
  receiveMockCode,
  serializePrototype,
} from "../app/telegram-client-state.mjs";

test("client state starts at home without a duplicate balance", () => {
  const client = createTelegramClientState();

  assert.equal(client.scene, "HOME");
  assert.equal("balance" in client, false);
  assert.equal(client.userId, CLIENT_USER_ID);
  assert.equal(client.numberPage, 1);
  assert.equal(client.recordPage, 1);
  assert.equal(client.activeRechargeOrderId, null);
  assert.equal(client.rechargeReturnScene, "PERSONAL_CENTER");
  assert.deepEqual(client.usageRecords, []);
});

test("personal-center navigation resets record pages and preserves recharge return context", () => {
  const personalCenter = {
    ...createTelegramClientState(),
    scene: "PERSONAL_CENTER",
    recordPage: 4,
  };
  const history = navigateClientScene(
    personalCenter,
    "ANONYMOUS_HISTORY",
    "匿名号码历史",
  );
  const rechargeFromProfile = navigateClientScene(
    personalCenter,
    "RECHARGE",
    "余额充值",
  );
  const rechargeFromOrder = navigateClientScene(
    { ...createTelegramClientState(), scene: "ORDER_PENDING" },
    "RECHARGE",
    "余额充值",
  );

  assert.equal(personalCenter.recordPage, 4);
  assert.equal(history.scene, "ANONYMOUS_HISTORY");
  assert.equal(history.recordPage, 1);
  assert.equal(history.lastUserMessage, "匿名号码历史");
  assert.equal(rechargeFromProfile.rechargeReturnScene, "PERSONAL_CENTER");
  assert.equal(rechargeFromOrder.rechargeReturnScene, "ORDER_PENDING");
});

test("persisted prototype state round-trips with a version", () => {
  const business = createPrototypeState();
  const client = createTelegramClientState();

  const restored = loadPersistedPrototype(
    serializePrototype(business, client),
    createPrototypeState(),
    createTelegramClientState(),
  );

  assert.equal(restored.client.userId, CLIENT_USER_ID);
  assert.equal(JSON.parse(serializePrototype(business, client)).version, 3);
  assert.equal(restored.business.users.length, business.users.length);
  assert.equal(restored.business.numbers.length, business.numbers.length);
});

test("malformed persisted state safely falls back to fresh data", () => {
  const fallbackBusiness = createPrototypeState();
  const fallbackClient = createTelegramClientState();

  const restored = loadPersistedPrototype(
    '{"version":1}',
    fallbackBusiness,
    fallbackClient,
  );

  assert.deepEqual(restored.business, fallbackBusiness);
  assert.deepEqual(restored.client, fallbackClient);
  assert.notEqual(restored.business, fallbackBusiness);
});

test("version 3 persistence rejects empty collections with an empty client", () => {
  const fallbackBusiness = createPrototypeState();
  const fallbackClient = createTelegramClientState();
  const emptyVersionThree = JSON.stringify({
    version: 3,
    business: {
      numbers: [],
      packages: [],
      rentals: [],
      users: [],
      rechargeRecords: [],
      accountTransactions: [],
      assetPurchaseRecords: [],
    },
    client: {},
  });

  const restored = loadPersistedPrototype(
    emptyVersionThree,
    fallbackBusiness,
    fallbackClient,
  );

  assert.deepEqual(restored.business, fallbackBusiness);
  assert.deepEqual(restored.client, fallbackClient);
});

test("version 3 persistence requires the matching demo user and client identity", () => {
  const fallbackBusiness = createPrototypeState();
  const fallbackClient = createTelegramClientState();
  const persisted = JSON.parse(serializePrototype(
    createPrototypeState(),
    createTelegramClientState(),
  ));
  persisted.business.users = persisted.business.users.filter(
    (user) => user.userId !== CLIENT_USER_ID,
  );
  persisted.client.userId = "TG-NOT-THE-DEMO";

  const restored = loadPersistedPrototype(
    JSON.stringify(persisted),
    fallbackBusiness,
    fallbackClient,
  );

  assert.deepEqual(restored.business, fallbackBusiness);
  assert.deepEqual(restored.client, fallbackClient);
});

test("version 3 persistence rejects malformed collection rows", () => {
  const fallbackBusiness = createPrototypeState();
  const fallbackClient = createTelegramClientState();
  const collections = [
    "numbers",
    "packages",
    "rentals",
    "users",
    "rechargeRecords",
    "accountTransactions",
    "assetPurchaseRecords",
  ];

  for (const collection of collections) {
    const persisted = JSON.parse(serializePrototype(
      createPrototypeState(),
      createTelegramClientState(),
    ));
    persisted.business[collection] = [{}];

    const restored = loadPersistedPrototype(
      JSON.stringify(persisted),
      fallbackBusiness,
      fallbackClient,
    );

    assert.deepEqual(
      restored.business,
      fallbackBusiness,
      `${collection} should fall back`,
    );
    assert.deepEqual(restored.client, fallbackClient);
  }
});

test("version 3 persistence rejects invalid business and number timestamps", () => {
  const fallbackBusiness = createPrototypeState();
  const fallbackClient = createTelegramClientState();
  const invalidNow = JSON.parse(serializePrototype(fallbackBusiness, fallbackClient));
  invalidNow.business.now = "not-a-date";
  const missingNumberDate = JSON.parse(serializePrototype(fallbackBusiness, fallbackClient));
  delete missingNumberDate.business.numbers[0].createdAt;

  assert.deepEqual(loadPersistedPrototype(JSON.stringify(invalidNow), fallbackBusiness, fallbackClient).business, fallbackBusiness);
  assert.deepEqual(loadPersistedPrototype(JSON.stringify(missingNumberDate), fallbackBusiness, fallbackClient).business, fallbackBusiness);
});

test("version 3 persistence rejects malformed recharge settings and order rows", () => {
  const fallbackBusiness = createPrototypeState();
  const fallbackClient = createTelegramClientState();
  const mutations = [
    (persisted) => { persisted.business.rechargeSettings.expiryMinutes = 0; },
    (persisted) => { persisted.business.rechargeSettings.network = ""; },
    (persisted) => { persisted.business.rechargeOrders[0].payableAmount = "200.01"; },
    (persisted) => { persisted.business.rechargeOrders[0].createdAt = "yesterday"; },
    (persisted) => { persisted.business.rechargeOrders[0].detectedAt = "invalid"; },
    (persisted) => { persisted.business.rechargeOrders[0].status = "UNKNOWN"; },
  ];

  for (const mutate of mutations) {
    const persisted = JSON.parse(serializePrototype(fallbackBusiness, fallbackClient));
    mutate(persisted);
    const restored = loadPersistedPrototype(
      JSON.stringify(persisted),
      fallbackBusiness,
      fallbackClient,
    );
    assert.deepEqual(restored.business, fallbackBusiness);
    assert.deepEqual(restored.client, fallbackClient);
  }
});

test("version 3 persistence rejects invalid required row timestamps", () => {
  const fallbackBusiness = createPrototypeState();
  const fallbackClient = createTelegramClientState();
  const collections = [
    ["rentals", "createdAt"],
    ["users", "registeredAt"],
    ["rechargeRecords", "createdAt"],
    ["accountTransactions", "createdAt"],
    ["assetPurchaseRecords", "createdAt"],
  ];

  for (const [collection, timestampField] of collections) {
    const persisted = JSON.parse(serializePrototype(fallbackBusiness, fallbackClient));
    if (persisted.business[collection].length === 0) {
      if (collection === "rechargeRecords") {
        persisted.business[collection] = [{
          id: 1,
          userId: CLIENT_USER_ID,
          rechargeNo: "GYRECH202607300825400001",
          amount: 100,
          method: "MOCK",
          status: "SUCCESS",
          createdAt: "not-a-date",
        }];
      } else if (collection === "accountTransactions") {
        persisted.business[collection] = [{
          id: 1,
          userId: CLIENT_USER_ID,
          type: "RECHARGE",
          amount: 100,
          beforeBalance: 0,
          afterBalance: 100,
          reason: "模拟充值",
          createdAt: "not-a-date",
        }];
      }
    } else {
      persisted.business[collection][0][timestampField] = "not-a-date";
    }

    const restored = loadPersistedPrototype(
      JSON.stringify(persisted),
      fallbackBusiness,
      fallbackClient,
    );
    assert.deepEqual(restored.business, fallbackBusiness, collection);
  }
});

test("version 3 persistence rejects scalar nested rental timestamp rows", () => {
  const fallbackBusiness = createPrototypeState();
  const fallbackClient = createTelegramClientState();

  for (const [collection, malformedRow] of [
    ["usageRecords", null],
    ["actionRecords", 42],
  ]) {
    const persisted = JSON.parse(serializePrototype(fallbackBusiness, fallbackClient));
    persisted.business.rentals[0][collection] = [malformedRow];
    const restored = loadPersistedPrototype(
      JSON.stringify(persisted),
      fallbackBusiness,
      fallbackClient,
    );
    assert.deepEqual(restored.business, fallbackBusiness, collection);
  }
});

test("version 3 persistence rejects a dangling active recharge order reference", () => {
  const fallbackBusiness = createPrototypeState();
  const fallbackClient = createTelegramClientState();
  const valid = JSON.parse(serializePrototype(fallbackBusiness, fallbackClient));
  valid.client.activeRechargeOrderId = valid.business.rechargeOrders[0].id;
  const dangling = structuredClone(valid);
  dangling.client.activeRechargeOrderId = "missing-recharge-order";

  assert.equal(
    loadPersistedPrototype(JSON.stringify(valid), fallbackBusiness, fallbackClient)
      .client.activeRechargeOrderId,
    valid.business.rechargeOrders[0].id,
  );
  assert.deepEqual(
    loadPersistedPrototype(JSON.stringify(dangling), fallbackBusiness, fallbackClient),
    { business: fallbackBusiness, client: fallbackClient },
  );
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

test("recharge adds shared balance plus recharge and ledger records", () => {
  const business = createPrototypeState();
  const next = rechargeClientBalance(business, 100, business.now);

  assert.equal(getUserById(next, CLIENT_USER_ID).balance, 100);
  assert.equal(next.rechargeRecords.at(-1).amount, 100);
  assert.equal(next.accountTransactions.at(-1).type, "RECHARGE");
  assert.equal(getUserById(business, CLIENT_USER_ID).balance, 0);
  assert.throws(
    () => rechargeClientBalance(next, 0, business.now),
    /金额必须大于0/,
  );
});

test("balance payment deducts shared balance, records it, and activates the rental", () => {
  const nowIso = "2026-07-30T08:25:40Z";
  const funded = rechargeClientBalance(createPrototypeState(), 100, nowIso);
  const pending = createPendingOrder(
    funded,
    createTelegramClientState(),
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

  assert.equal(getUserById(result.business, CLIENT_USER_ID).balance, 35);
  assert.equal(result.business.accountTransactions.at(-1).type, "BALANCE_PAYMENT");
  assert.equal(result.business.accountTransactions.at(-1).amount, -65);
  assert.equal(
    result.business.accountTransactions.at(-1).referenceNo,
    result.order.orderNo,
  );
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

test("balance payment rejects an order owned by another user", () => {
  const business = rechargeClientBalance(
    createPrototypeState(),
    100,
    "2026-07-30T08:25:40Z",
  );
  const client = createTelegramClientState();

  assert.throws(
    () =>
      completeClientPayment(
        business,
        client,
        102,
        "BALANCE",
        "2026-07-30T08:25:40Z",
      ),
    /无权支付/,
  );
  assert.equal(getUserById(business, CLIENT_USER_ID).balance, 100);
  assert.equal(business.accountTransactions.length, 1);
});

test("fully discounted balance payment records a zero-value ledger row", () => {
  const nowIso = "2026-07-30T08:25:40Z";
  const pending = createPendingOrder(
    createPrototypeState(),
    createTelegramClientState(),
    16,
    1,
    nowIso,
  );
  const order = pending.business.rentals.find(
    (item) => item.id === pending.order.id,
  );
  order.discountAmount = order.originalAmount + order.extraAmount;
  order.payableAmount = 0;

  const result = completeClientPayment(
    pending.business,
    pending.client,
    pending.order.id,
    "BALANCE",
    nowIso,
  );
  const transaction = result.business.accountTransactions.at(-1);

  assert.equal(getUserById(result.business, CLIENT_USER_ID).balance, 0);
  assert.equal(transaction.type, "BALANCE_PAYMENT");
  assert.equal(transaction.amount, 0);
  assert.equal(transaction.beforeBalance, 0);
  assert.equal(transaction.afterBalance, 0);
  assert.equal(transaction.referenceNo, result.order.orderNo);
  assert.equal(result.order.paymentStatus, "PAID");
});

test("successful code receipt consumes one limited quota and records usage", () => {
  const nowIso = "2026-07-30T08:25:40Z";
  const funded = rechargeClientBalance(createPrototypeState(), 100, nowIso);
  const pending = createPendingOrder(
    funded,
    createTelegramClientState(),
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

test("renewal rejects a rental owned by another user", () => {
  const business = createPrototypeState();

  assert.throws(
    () =>
      createRenewalOrder(
        business,
        createTelegramClientState(),
        101,
        30,
        "2026-07-30T08:25:40Z",
      ),
    /无权操作/,
  );
});

test("upgrade rejects a rental owned by another user", () => {
  const business = createPrototypeState();

  assert.throws(
    () =>
      createUpgradeOrder(
        business,
        createTelegramClientState(),
        101,
        "2026-07-30T08:25:40Z",
      ),
    /无权操作/,
  );
});

function createActiveClientRental(nowIso = "2026-07-30T08:25:40Z") {
  const funded = rechargeClientBalance(createPrototypeState(), 500, nowIso);
  const pending = createPendingOrder(
    funded,
    createTelegramClientState(),
    16,
    1,
    nowIso,
  );
  return completeClientPayment(
    pending.business,
    pending.client,
    pending.order.id,
    "BALANCE",
    nowIso,
  );
}

test("paid renewal extends from the original end date and adds limited quota", () => {
  const active = createActiveClientRental();
  const target = active.business.rentals.find(
    (item) => item.id === active.order.id,
  );
  const originalEndsAt = target.endsAt;
  const originalQuota = target.totalUsageCount;
  const renewal = createRenewalOrder(
    active.business,
    active.client,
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
  const active = createActiveClientRental();
  const target = active.business.rentals.find(
    (item) => item.id === active.order.id,
  );
  const upgrade = createUpgradeOrder(
    active.business,
    active.client,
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
