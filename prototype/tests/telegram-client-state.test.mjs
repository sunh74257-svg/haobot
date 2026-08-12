import assert from "node:assert/strict";
import test from "node:test";

import { createPrototypeState } from "../app/prototype-state.mjs";
import {
  confirmRechargeOrder,
  createRechargeOrder,
  detectRechargeOrder,
} from "../app/recharge-order-state.mjs";
import {
  adjustUserBalance,
  CLIENT_USER_ID,
  chargeUserBalance,
  getUserById,
  rechargeUserBalance,
  setUserFrozen,
} from "../app/user-account-state.mjs";
import {
  applyClientCoupon,
  cancelClientRechargeOrder,
  cancelClientOrder,
  completeClientPayment,
  confirmClientRechargeOrder,
  createClientRechargeOrder,
  createPendingOrder,
  createRenewalOrder,
  createTelegramClientState,
  createUpgradeOrder,
  detectClientRechargeOrder,
  expireClientRechargeOrders,
  getApplicablePackages,
  getClientNumbers,
  loadPersistedPrototype,
  navigateClientScene,
  settleClientRechargeOrder,
  serializePrototype,
  TELEGRAM_STATE_VERSION,
} from "../app/telegram-client-state.mjs";
import * as telegramClientState from "../app/telegram-client-state.mjs";
import {
  claimVerificationCodeOrder,
  completeVerificationCodeOrder,
  expireVerificationCodeOrders,
  failVerificationCodeOrder,
} from "../app/verification-code-order-state.mjs";

function withoutFundClassification(transaction) {
  const legacyTransaction = { ...transaction };
  delete legacyTransaction.usageCategory;
  delete legacyTransaction.referenceType;
  return legacyTransaction;
}

function createActualBaseVersionThreePayload() {
  // This removes exactly the fields absent from commit 513f7a4's v3 serializer.
  const payload = JSON.parse(serializePrototype(
    createPrototypeState(),
    createTelegramClientState(),
  ));
  payload.version = 3;
  delete payload.business.verificationCodeOrders;
  delete payload.client.activeCodeOrderId;
  payload.business.rechargeSettings.network = "TRC20";
  delete payload.business.rechargeSettings.decimalPrecision;
  delete payload.business.rechargeSettings.requiredConfirmations;
  delete payload.business.rechargeSettings.autoCredit;
  for (const order of payload.business.rechargeOrders) {
    delete order.userName;
    delete order.network;
    delete order.address;
    delete order.requiredConfirmations;
    delete order.confirmations;
    delete order.fromAddress;
  }
  payload.business.accountTransactions =
    payload.business.accountTransactions.map(
      withoutFundClassification,
    );
  return payload;
}

function assertVersionThreeMutationRejected(mutate, label) {
  const fallbackBusiness = createPrototypeState();
  const fallbackClient = createTelegramClientState();
  const persisted = JSON.parse(
    serializePrototype(fallbackBusiness, fallbackClient),
  );
  mutate(persisted.business, persisted.client);

  const restored = loadPersistedPrototype(
    JSON.stringify(persisted),
    fallbackBusiness,
    fallbackClient,
  );
  assert.deepEqual(restored.business, fallbackBusiness, label);
  assert.deepEqual(restored.client, fallbackClient, label);
}

test("migrates an actual base-version v3 payload to v10 without losing state", () => {
  const payload = createActualBaseVersionThreePayload();
  payload.business.rechargeSettings.receivingAddress = "TLegacySharedAddress";
  payload.business.rechargeSettings.minBaseAmount = 20;
  payload.business.rechargeSettings.maxBaseAmount = 8000;
  payload.business.rechargeSettings.expiryMinutes = 30;
  payload.client.activeOrderId = payload.business.rentals[0].id;
  payload.client.activeRentalId = payload.business.rentals[0].id;
  payload.client.activeRechargeOrderId = payload.business.rechargeOrders[0].id;
  const legacyCollections = structuredClone({
    users: payload.business.users,
    rentals: payload.business.rentals,
    rechargeRecords: payload.business.rechargeRecords,
    accountTransactions: payload.business.accountTransactions,
    assetPurchaseRecords: payload.business.assetPurchaseRecords,
  });
  const legacyClient = structuredClone(payload.client);

  const restored = loadPersistedPrototype(
    JSON.stringify(payload),
    createPrototypeState(),
    createTelegramClientState(),
  );

  assert.equal(TELEGRAM_STATE_VERSION, 10);
  assert.deepEqual({
    users: restored.business.users,
    rentals: restored.business.rentals,
    rechargeRecords: restored.business.rechargeRecords,
    accountTransactions: restored.business.accountTransactions.map(
      withoutFundClassification,
    ),
    assetPurchaseRecords: restored.business.assetPurchaseRecords,
  }, legacyCollections);
  assert.deepEqual(
    restored.business.accountTransactions.map((row) => ({
      usageCategory: row.usageCategory,
      referenceType: row.referenceType,
    })),
    [{
      usageCategory: "RECHARGE",
      referenceType: "RECHARGE_ORDER",
    }],
  );
  assert.deepEqual(restored.client, {
    ...legacyClient,
    activeCodeOrderId: null,
  });
  assert.deepEqual(restored.business.verificationCodeOrders, []);
  assert.deepEqual(restored.business.rechargeSettings, {
    network: "USDT-TRC20",
    receivingAddress: "TLegacySharedAddress",
    minBaseAmount: 20,
    maxBaseAmount: 8000,
    expiryMinutes: 30,
    decimalPrecision: 2,
    requiredConfirmations: 12,
    autoCredit: true,
  });
  assert.deepEqual(
    restored.business.rechargeOrders.map((order) => ({
      userName: order.userName,
      network: order.network,
      address: order.address,
      requiredConfirmations: order.requiredConfirmations,
      confirmations: order.confirmations,
    })),
    [
      ["Mia_002", 0],
      ["telegram_8892", 1],
      ["vast_0427", 12],
      ["gy_user18", 1],
      ["Luna_711", 0],
      ["jacky_998", 0],
    ].map(([userName, confirmations]) => ({
      userName,
      network: "USDT-TRC20",
      address: "TLegacySharedAddress",
      requiredConfirmations: 12,
      confirmations,
    })),
  );
  assert.deepEqual(
    restored.business.rechargeOrders.map((order) => {
      const legacyOrder = structuredClone(order);
      delete legacyOrder.userName;
      delete legacyOrder.network;
      delete legacyOrder.address;
      delete legacyOrder.requiredConfirmations;
      delete legacyOrder.confirmations;
      delete legacyOrder.fromAddress;
      return legacyOrder;
    }),
    payload.business.rechargeOrders,
  );
});

test("rejects malformed base-version v3 payloads instead of blessing them during migration", () => {
  const payload = createActualBaseVersionThreePayload();
  payload.business.rechargeSettings.expiryMinutes = 0;
  const fallbackBusiness = createPrototypeState();
  const fallbackClient = createTelegramClientState();

  const restored = loadPersistedPrototype(
    JSON.stringify(payload),
    fallbackBusiness,
    fallbackClient,
  );

  assert.deepEqual(restored.business, fallbackBusiness);
  assert.deepEqual(restored.client, fallbackClient);
});

test("migrates v4 fund rows to v5 without changing money or references", () => {
  let business = createPrototypeState();
  const fundedUser = business.users.find((user) => user.userName === "vast_0427");
  assert.ok(fundedUser);
  const rental = business.rentals.find((row) => row.userId === fundedUser.userId);
  assert.ok(rental);
  business = adjustUserBalance(business, fundedUser.userId, {
    direction: "CREDIT",
    amount: "10.00",
    reason: "迁移哨兵加款",
    operator: "vast",
    nowIso: "2026-08-01T10:00:00Z",
  });
  business = chargeUserBalance(business, fundedUser.userId, {
    amount: 65,
    referenceNo: rental.orderNo,
    usageCategory: "NUMBER_RENTAL",
    referenceType: "RENTAL_ORDER",
    nowIso: "2026-08-01T11:00:00Z",
  });
  business = setUserFrozen(
    business,
    fundedUser.userId,
    true,
    "2026-08-01T12:00:00Z",
  );
  business.now = "2026-08-01T12:00:00Z";
  const client = createTelegramClientState();
  client.activeOrderId = rental.id;
  client.activeRentalId = rental.id;
  client.activeRechargeOrderId = business.rechargeOrders[0].id;
  const v4Transactions = business.accountTransactions.map(
    withoutFundClassification,
  );
  const payload = JSON.stringify({
    version: 4,
    business: { ...business, accountTransactions: v4Transactions },
    client,
  });
  const fallback = createPrototypeState();
  const fallbackClient = createTelegramClientState();
  assert.notDeepEqual(client, fallbackClient);
  const restored = loadPersistedPrototype(payload, fallback, fallbackClient);
  assert.equal(TELEGRAM_STATE_VERSION, 10);
  assert.notDeepEqual(restored.business, fallback);
  assert.equal(restored.business.now, "2026-08-01T12:00:00Z");
  assert.equal(
    restored.business.users.find((user) => user.userId === fundedUser.userId)
      .status,
    "FROZEN",
  );
  assert.deepEqual(
    {
      ...restored.business,
      accountTransactions: restored.business.accountTransactions.map(
        withoutFundClassification,
      ),
    },
    {
      ...business,
      verificationCodeOrders: [],
      tgAdminNotifications: [],
      rechargeOrders: business.rechargeOrders.map((order) => ({
        ...order,
        fromAddress: null,
      })),
      accountTransactions: v4Transactions,
    },
  );
  assert.deepEqual(restored.client, client);
  assert.notDeepEqual(restored.client, fallbackClient);
  assert.deepEqual(
    restored.business.accountTransactions.map((row) => ({
      id: row.id,
      amount: row.amount,
      beforeBalance: row.beforeBalance,
      afterBalance: row.afterBalance,
      referenceNo: row.referenceNo,
      createdAt: row.createdAt,
    })),
    v4Transactions.map((row) => ({
      id: row.id,
      amount: row.amount,
      beforeBalance: row.beforeBalance,
      afterBalance: row.afterBalance,
      referenceNo: row.referenceNo,
      createdAt: row.createdAt,
    })),
  );
  assert.ok(
    restored.business.accountTransactions.every(
      (row) => "usageCategory" in row && "referenceType" in row,
    ),
  );
  assert.equal(
    restored.business.users.find((user) => user.userId === fundedUser.userId)
      .balance,
    145.01,
  );
  assert.equal(
    restored.business.accountTransactions.find(
      (row) => row.type === "ADMIN_CREDIT",
    ).usageCategory,
    "ADMIN_CREDIT",
  );
  assert.equal(
    restored.business.accountTransactions.find(
      (row) => row.type === "ADMIN_CREDIT",
    ).referenceType,
    "ADMIN_OPERATION",
  );
  assert.equal(
    restored.business.accountTransactions.find(
      (row) => row.referenceNo === rental.orderNo,
    ).usageCategory,
    "NUMBER_RENTAL",
  );
  assert.equal(
    restored.business.accountTransactions.find(
      (row) => row.referenceNo === rental.orderNo,
    ).referenceType,
    "RENTAL_ORDER",
  );
});

test("migrates v5 recharge orders with a null sender address", () => {
  const business = createPrototypeState();
  const client = createTelegramClientState();
  const payload = JSON.parse(serializePrototype(business, client));
  payload.version = 5;
  payload.business.now = "2026-08-07T09:00:00Z";
  payload.client.scene = "PERSONAL_CENTER";
  for (const order of payload.business.rechargeOrders) {
    delete order.fromAddress;
  }

  const restored = loadPersistedPrototype(
    JSON.stringify(payload),
    createPrototypeState(),
    createTelegramClientState(),
  );

  assert.equal(TELEGRAM_STATE_VERSION, 10);
  assert.equal(restored.business.now, payload.business.now);
  assert.equal(restored.client.scene, payload.client.scene);
  assert.ok(
    restored.business.rechargeOrders.every(
      (order) => order.fromAddress === null,
    ),
  );
});

test("version 6 rejects blank non-null recharge sender addresses", () => {
  const fallbackBusiness = createPrototypeState();
  const fallbackClient = createTelegramClientState();
  const payload = JSON.parse(serializePrototype(
    createPrototypeState(),
    createTelegramClientState(),
  ));
  payload.version = 6;
  payload.business.now = "2026-08-07T10:00:00Z";
  payload.client.scene = "PERSONAL_CENTER";
  const baseline = loadPersistedPrototype(
    JSON.stringify(payload),
    fallbackBusiness,
    fallbackClient,
  );
  assert.equal(baseline.business.now, payload.business.now);
  assert.equal(baseline.client.scene, payload.client.scene);

  payload.business.rechargeOrders[0].fromAddress = " ";
  const restored = loadPersistedPrototype(
    JSON.stringify(payload),
    fallbackBusiness,
    fallbackClient,
  );

  assert.deepEqual(restored.business, fallbackBusiness);
  assert.deepEqual(restored.client, fallbackClient);
});

test("migrates version 6 through v9 without losing legacy business data", () => {
  const payload = JSON.parse(serializePrototype(
    createPrototypeState(),
    createTelegramClientState(),
  ));
  payload.version = 6;
  delete payload.business.verificationCodeOrders;
  delete payload.client.activeCodeOrderId;
  payload.business.now = "2026-08-08T09:10:11Z";
  payload.client.scene = "PERSONAL_CENTER";
  const legacyBusiness = structuredClone(payload.business);
  const legacyClient = structuredClone(payload.client);

  const restored = loadPersistedPrototype(
    JSON.stringify(payload),
    createPrototypeState(),
    createTelegramClientState(),
  );

  assert.equal(TELEGRAM_STATE_VERSION, 10);
  assert.deepEqual(restored.business, {
    ...legacyBusiness,
    verificationCodeOrders: [],
    tgAdminAccounts: createPrototypeState().tgAdminAccounts,
    tgAdminNotifications: [],
  });
  assert.deepEqual(restored.client, {
    ...legacyClient,
    activeCodeOrderId: null,
  });
});

test("migrates version 7 with TG administrators and stable handlers", () => {
  const payload = JSON.parse(serializePrototype(
    createPrototypeState(),
    createTelegramClientState(),
  ));
  payload.version = 7;
  delete payload.business.tgAdminAccounts;
  delete payload.business.tgAdminNotifications;
  for (const order of payload.business.verificationCodeOrders) {
    delete order.claimedBy;
    delete order.timeline;
    if (order.handler === "1") order.handler = "vast";
  }
  payload.business.now = "2026-08-10T02:00:00Z";

  const restored = loadPersistedPrototype(
    JSON.stringify(payload),
    createPrototypeState(),
    createTelegramClientState(),
  );
  const serialized = JSON.parse(serializePrototype(
    restored.business,
    restored.client,
  ));

  assert.equal(serialized.version, 10);
  assert.equal(restored.business.tgAdminAccounts.length, 3);
  assert.ok(
    restored.business.verificationCodeOrders.every(
      (order) => Array.isArray(order.timeline),
    ),
  );
  assert.equal(
    restored.business.verificationCodeOrders.find(
      (order) => order.status === "PROCESSING",
    ).claimedBy,
    "1",
  );
});

test("version 10 persists a valid active code order reference", () => {
  const paid = createPaidClientRental();
  const requested = telegramClientState.startClientVerificationCodeRequest(
    paid.business,
    paid.client,
    paid.order.id,
    "2026-07-30T08:30:40Z",
  );
  const client = {
    ...requested.client,
    activeRentalId: requested.order.rentalId,
    activeCodeOrderId: requested.order.id,
  };

  const restored = loadPersistedPrototype(
    serializePrototype(requested.business, client),
    createPrototypeState(),
    createTelegramClientState(),
  );

  assert.equal(restored.client.activeCodeOrderId, requested.order.id);
});

test("version 10 persists package exclusions and rejects malformed exclusion rows", () => {
  const fallbackBusiness = createPrototypeState();
  const fallbackClient = createTelegramClientState();
  const valid = JSON.parse(serializePrototype(fallbackBusiness, fallbackClient));
  valid.business.packages[0].excludedNumberIds = [16];

  const restored = loadPersistedPrototype(
    JSON.stringify(valid),
    fallbackBusiness,
    fallbackClient,
  );
  assert.deepEqual(restored.business.packages[0].excludedNumberIds, [16]);

  const malformed = structuredClone(valid);
  malformed.business.packages[0].excludedNumberIds = "16";
  assert.deepEqual(
    loadPersistedPrototype(
      JSON.stringify(malformed),
      fallbackBusiness,
      fallbackClient,
    ),
    { business: fallbackBusiness, client: fallbackClient },
  );
});

test("auto-match package ids include only enabled configured packages", () => {
  const business = createPrototypeState();
  business.packages.forEach((item) => {
    item.autoMatchNewNumbers = [1, 3, 4, 6].includes(item.id);
  });
  business.packages.find((item) => item.id === 3).enabled = false;

  assert.equal(
    typeof telegramClientState.getAutoMatchPackageIds,
    "function",
  );
  assert.deepEqual(
    telegramClientState.getAutoMatchPackageIds(business.packages),
    [1, 4],
  );
});

test("version 8 migrates package auto-match defaults into version 10", () => {
  const fallbackBusiness = createPrototypeState();
  const fallbackClient = createTelegramClientState();
  const payload = JSON.parse(serializePrototype(fallbackBusiness, fallbackClient));
  payload.version = 8;
  for (const packageItem of payload.business.packages) {
    delete packageItem.autoMatchNewNumbers;
  }

  const restored = loadPersistedPrototype(
    JSON.stringify(payload),
    fallbackBusiness,
    fallbackClient,
  );

  assert.equal(TELEGRAM_STATE_VERSION, 10);
  assert.equal(
    restored.business.packages.find((item) => item.scopeType === "ALL")
      .autoMatchNewNumbers,
    true,
  );
  assert.equal(
    restored.business.packages.find((item) => item.scopeType === "SELECTED")
      .autoMatchNewNumbers,
    false,
  );
});

test("version 10 rejects malformed package auto-match configuration", () => {
  const fallbackBusiness = createPrototypeState();
  const fallbackClient = createTelegramClientState();
  const malformed = JSON.parse(
    serializePrototype(fallbackBusiness, fallbackClient),
  );
  malformed.business.packages[0].autoMatchNewNumbers = "yes";

  assert.deepEqual(
    loadPersistedPrototype(
      JSON.stringify(malformed),
      fallbackBusiness,
      fallbackClient,
    ),
    { business: fallbackBusiness, client: fallbackClient },
  );
});

test("version 9 migrates username rental collections and client selection into version 10", () => {
  const business = createPrototypeState();
  const client = createTelegramClientState();
  const legacy = JSON.parse(serializePrototype(business, client));
  legacy.version = 9;
  delete legacy.business.usernameProducts;
  delete legacy.business.usernamePackages;
  delete legacy.business.usernameRentalOrders;
  delete legacy.business.usernameAdminNotifications;
  delete legacy.client.selectedUsernameCategory;
  delete legacy.client.selectedUsernameId;
  delete legacy.client.selectedUsernamePackageId;
  delete legacy.client.activeUsernameOrderId;

  const restored = loadPersistedPrototype(
    JSON.stringify(legacy),
    business,
    client,
  );

  assert.equal(TELEGRAM_STATE_VERSION, 10);
  assert.equal(restored.business.usernameProducts.length, 8);
  assert.equal(restored.business.usernamePackages.length, 3);
  assert.equal(restored.business.usernameRentalOrders.length, 6);
  assert.equal(restored.client.selectedUsernameCategory, null);
  assert.equal(restored.client.activeUsernameOrderId, null);
});

test("version 10 rejects dangling username rental relationships", () => {
  const fallbackBusiness = createPrototypeState();
  const fallbackClient = createTelegramClientState();
  const malformed = JSON.parse(serializePrototype(fallbackBusiness, fallbackClient));
  malformed.business.usernameRentalOrders[0].usernameId = 99999;

  const restored = loadPersistedPrototype(
    JSON.stringify(malformed),
    fallbackBusiness,
    fallbackClient,
  );
  assert.deepEqual(restored.business, fallbackBusiness);
  assert.deepEqual(restored.client, fallbackClient);
});

test("version 9 rejects an active code order owned by another user or rental", () => {
  const fallbackBusiness = createPrototypeState();
  const fallbackClient = createTelegramClientState();
  const business = createPrototypeState();
  const foreignOrder = business.verificationCodeOrders.find(
    (order) => order.status === "PENDING",
  );
  const foreignUser = {
    ...createTelegramClientState(),
    activeRentalId: foreignOrder.rentalId,
    activeCodeOrderId: foreignOrder.id,
  };
  const foreignRental = {
    ...foreignUser,
    activeRentalId: foreignOrder.rentalId + 1,
  };

  for (const client of [foreignUser, foreignRental]) {
    assert.deepEqual(
      loadPersistedPrototype(
        serializePrototype(business, client),
        fallbackBusiness,
        fallbackClient,
      ),
      { business: fallbackBusiness, client: fallbackClient },
    );
  }
});

test("version 9 rejects malformed code orders and dangling active references", () => {
  const fallbackBusiness = createPrototypeState();
  const fallbackClient = createTelegramClientState();
  const malformed = JSON.parse(serializePrototype(
    createPrototypeState(),
    createTelegramClientState(),
  ));
  assert.ok(Array.isArray(malformed.business.verificationCodeOrders));
  malformed.business.verificationCodeOrders[0].status = "UNKNOWN";
  const numericCode = JSON.parse(serializePrototype(
    createPrototypeState(),
    createTelegramClientState(),
  ));
  numericCode.business.verificationCodeOrders.find(
    (order) => order.status === "COMPLETED",
  ).verificationCode = 783921;
  const mismatchedMask = JSON.parse(serializePrototype(
    createPrototypeState(),
    createTelegramClientState(),
  ));
  mismatchedMask.business.verificationCodeOrders.find(
    (order) => order.status === "COMPLETED",
  ).maskedCode = "99•••9";
  const dangling = JSON.parse(serializePrototype(
    createPrototypeState(),
    createTelegramClientState(),
  ));
  dangling.client.activeCodeOrderId = 999_999;

  for (const payload of [malformed, numericCode, mismatchedMask, dangling]) {
    assert.deepEqual(
      loadPersistedPrototype(
        JSON.stringify(payload),
        fallbackBusiness,
        fallbackClient,
      ),
      { business: fallbackBusiness, client: fallbackClient },
    );
  }
});

test("version 9 rejects two active code orders for the same rental", () => {
  const fallbackBusiness = createPrototypeState();
  const fallbackClient = createTelegramClientState();
  const business = createPrototypeState();
  const pending = business.verificationCodeOrders.find(
    (order) => order.status === "PENDING",
  );
  business.verificationCodeOrders.push({
    ...structuredClone(pending),
    id: 999,
    requestNo: "GYCODE20260730082500999",
  });

  const restored = loadPersistedPrototype(
    serializePrototype(business, createTelegramClientState()),
    fallbackBusiness,
    fallbackClient,
  );

  assert.deepEqual(restored, {
    business: fallbackBusiness,
    client: fallbackClient,
  });
});

test("version 9 rejects code orders whose expiry is not exactly five minutes", () => {
  const fallbackBusiness = createPrototypeState();
  const fallbackClient = createTelegramClientState();
  const business = createPrototypeState();
  business.verificationCodeOrders.find(
    (order) => order.status === "PENDING",
  ).expiresAt = "2026-07-30T09:24:00Z";

  const restored = loadPersistedPrototype(
    serializePrototype(business, createTelegramClientState()),
    fallbackBusiness,
    fallbackClient,
  );

  assert.deepEqual(restored, {
    business: fallbackBusiness,
    client: fallbackClient,
  });
});

test("version 9 rejects invalid verification code timestamp ordering", () => {
  const fallbackBusiness = createPrototypeState();
  const fallbackClient = createTelegramClientState();
  const cases = [
    ["PROCESSING", "processingAt", "2026-07-30T08:22:59Z"],
    ["PROCESSING", "processingAt", "2026-07-30T08:28:00Z"],
    ["COMPLETED", "completedAt", "2026-07-20T04:27:59Z"],
    ["COMPLETED", "completedAt", "2026-07-20T04:32:00Z"],
    ["FAILED", "failedAt", "2026-07-30T08:05:59Z"],
    ["FAILED", "failedAt", "2026-07-30T08:10:00Z"],
  ];

  for (const [status, field, value] of cases) {
    const business = createPrototypeState();
    business.verificationCodeOrders.find(
      (order) => order.status === status,
    )[field] = value;
    assert.deepEqual(
      loadPersistedPrototype(
        serializePrototype(business, createTelegramClientState()),
        fallbackBusiness,
        fallbackClient,
      ),
      { business: fallbackBusiness, client: fallbackClient },
      `${status}.${field}=${value} must be rejected`,
    );
  }
});

test("version 9 rejects malformed TG administrators and notification relations", () => {
  const fallbackBusiness = createPrototypeState();
  const fallbackClient = createTelegramClientState();
  const cases = [];

  const duplicateTgUser = createPrototypeState();
  duplicateTgUser.tgAdminAccounts[1].tgUserId =
    duplicateTgUser.tgAdminAccounts[0].tgUserId;
  cases.push(duplicateTgUser);

  const duplicateOperator = createPrototypeState();
  duplicateOperator.tgAdminAccounts[1].backendOperator =
    duplicateOperator.tgAdminAccounts[0].backendOperator;
  cases.push(duplicateOperator);

  const danglingAdmin = createPrototypeState();
  danglingAdmin.tgAdminNotifications[0].adminId = 999;
  cases.push(danglingAdmin);

  const danglingOrder = createPrototypeState();
  danglingOrder.tgAdminNotifications[0].orderId = 999;
  cases.push(danglingOrder);

  const duplicateNotification = createPrototypeState();
  duplicateNotification.tgAdminNotifications.push({
    ...structuredClone(duplicateNotification.tgAdminNotifications[0]),
    id: 999,
  });
  cases.push(duplicateNotification);

  const notificationWithCode = createPrototypeState();
  notificationWithCode.tgAdminNotifications[0].verificationCode = "729184";
  cases.push(notificationWithCode);

  const missingOwner = createPrototypeState();
  const processing = missingOwner.verificationCodeOrders.find(
    (order) => order.status === "PROCESSING",
  );
  processing.claimedBy = "999";
  processing.handler = "999";
  cases.push(missingOwner);

  for (const business of cases) {
    assert.deepEqual(
      loadPersistedPrototype(
        serializePrototype(business, createTelegramClientState()),
        fallbackBusiness,
        fallbackClient,
      ),
      { business: fallbackBusiness, client: fallbackClient },
    );
  }
});

test("customer verification requests fan out notifications once", () => {
  const paid = createPaidClientRental();
  const requested = telegramClientState.startClientVerificationCodeRequest(
    paid.business,
    paid.client,
    paid.order.id,
    "2026-07-30T08:30:40Z",
  );
  const repeated = telegramClientState.startClientVerificationCodeRequest(
    requested.business,
    requested.client,
    paid.order.id,
    "2026-07-30T08:30:41Z",
  );
  const recipients = repeated.business.tgAdminAccounts.filter(
    (admin) => admin.enabled && admin.notifyNewOrders,
  );
  const rows = repeated.business.tgAdminNotifications.filter(
    (notification) => notification.orderId === requested.order.id,
  );

  assert.equal(rows.length, recipients.length);
  assert.deepEqual(
    rows.map((row) => row.adminId).sort((a, b) => a - b),
    recipients.map((row) => row.id).sort((a, b) => a - b),
  );
});

test("migrates legitimate v4 float tails into exact v5 cents", () => {
  const business = createPrototypeState();
  const user = business.users.find((row) => row.userId === CLIENT_USER_ID);
  assert.ok(user);
  const firstId = Math.max(...business.accountTransactions.map((row) => row.id)) + 1;
  const createdAt = "2026-08-01T10:00:00Z";
  business.accountTransactions.push(
    {
      id: firstId,
      userId: user.userId,
      type: "ADMIN_CREDIT",
      amount: 0.1,
      beforeBalance: 0,
      afterBalance: 0.1,
      reason: "旧版0.1加款",
      operator: "vast",
      referenceNo: null,
      createdAt,
    },
    {
      id: firstId + 1,
      userId: user.userId,
      type: "ADMIN_CREDIT",
      amount: 0.2,
      beforeBalance: 0.1,
      afterBalance: 0.1 + 0.2,
      reason: "旧版0.2加款",
      operator: "vast",
      referenceNo: null,
      createdAt: "2026-08-01T10:01:00Z",
    },
  );
  business.accountTransactions = business.accountTransactions.map(
    withoutFundClassification,
  );
  user.balance = 0.1 + 0.2;
  business.now = "2026-08-01T10:01:00Z";
  const client = createTelegramClientState();
  const fallback = createPrototypeState();
  const restored = loadPersistedPrototype(
    JSON.stringify({ version: 4, business, client }),
    fallback,
    createTelegramClientState(),
  );

  assert.notDeepEqual(restored.business, fallback);
  assert.equal(getUserById(restored.business, CLIENT_USER_ID).balance, 0.3);
  assert.deepEqual(
    restored.business.accountTransactions.slice(-2).map((row) => ({
      amount: row.amount,
      beforeBalance: row.beforeBalance,
      afterBalance: row.afterBalance,
    })),
    [
      { amount: 0.1, beforeBalance: 0, afterBalance: 0.1 },
      { amount: 0.2, beforeBalance: 0.1, afterBalance: 0.3 },
    ],
  );
});

test("rejects ambiguous legacy v4 sub-cent money instead of rounding it", () => {
  const business = createPrototypeState();
  const user = business.users.find((row) => row.userId === CLIENT_USER_ID);
  assert.ok(user);
  business.accountTransactions = business.accountTransactions.map(
    withoutFundClassification,
  );
  business.accountTransactions.push({
    id: Math.max(...business.accountTransactions.map((row) => row.id)) + 1,
    userId: user.userId,
    type: "ADMIN_CREDIT",
    amount: 0.105,
    beforeBalance: 0,
    afterBalance: 0.105,
    reason: "旧版不明确小数",
    operator: "vast",
    referenceNo: null,
    createdAt: "2026-08-01T10:00:00Z",
  });
  user.balance = 0.105;
  business.now = "2026-08-01T10:00:00Z";
  const fallback = createPrototypeState();
  const fallbackClient = createTelegramClientState();

  const restored = loadPersistedPrototype(
    JSON.stringify({ version: 4, business, client: fallbackClient }),
    fallback,
    fallbackClient,
  );
  assert.deepEqual(restored.business, fallback);
  assert.deepEqual(restored.client, fallbackClient);
});

test("classifies v4 renewal and upgrade balance payments from rental order kinds", () => {
  let business = createPrototypeState();
  const user = business.users.find((row) => row.userName === "vast_0427");
  assert.ok(user);
  const initialRental = business.rentals.find(
    (row) => row.userId === user.userId,
  );
  assert.ok(initialRental);
  const renewalOrder = {
    ...structuredClone(initialRental),
    id: 98,
    orderNo: "GYRENT-V4-RENEWAL",
    orderKind: "RENEWAL",
  };
  const upgradeOrder = {
    ...structuredClone(initialRental),
    id: 99,
    orderNo: "GYRENT-V4-UPGRADE",
    orderKind: "UPGRADE",
  };
  business.rentals.push(renewalOrder, upgradeOrder);
  business = chargeUserBalance(business, user.userId, {
    amount: 0,
    referenceNo: renewalOrder.orderNo,
    usageCategory: "RENTAL_RENEWAL",
    referenceType: "RENTAL_ORDER",
    nowIso: "2026-08-01T10:00:00Z",
  });
  business = chargeUserBalance(business, user.userId, {
    amount: 0,
    referenceNo: upgradeOrder.orderNo,
    usageCategory: "PACKAGE_UPGRADE",
    referenceType: "RENTAL_ORDER",
    nowIso: "2026-08-01T11:00:00Z",
  });
  const v4Transactions = business.accountTransactions.map(
    withoutFundClassification,
  );

  const restored = loadPersistedPrototype(
    JSON.stringify({
      version: 4,
      business: { ...business, accountTransactions: v4Transactions },
      client: createTelegramClientState(),
    }),
    createPrototypeState(),
    createTelegramClientState(),
  );

  assert.deepEqual(
    restored.business.accountTransactions
      .filter((row) => [renewalOrder.orderNo, upgradeOrder.orderNo].includes(
        row.referenceNo,
      ))
      .map((row) => [row.usageCategory, row.referenceType]),
    [
      ["RENTAL_RENEWAL", "RENTAL_ORDER"],
      ["PACKAGE_UPGRADE", "RENTAL_ORDER"],
    ],
  );
});

test("classifies v4 admin debits as admin operations", () => {
  let business = createPrototypeState();
  const user = business.users.find((row) => row.userName === "vast_0427");
  assert.ok(user);
  business = adjustUserBalance(business, user.userId, {
    direction: "DEBIT",
    amount: "1.00",
    reason: "迁移哨兵扣款",
    operator: "vast",
    nowIso: "2026-08-01T10:00:00Z",
  });
  const v4Transactions = business.accountTransactions.map(
    withoutFundClassification,
  );

  const restored = loadPersistedPrototype(
    JSON.stringify({
      version: 4,
      business: { ...business, accountTransactions: v4Transactions },
      client: createTelegramClientState(),
    }),
    createPrototypeState(),
    createTelegramClientState(),
  );
  const transaction = restored.business.accountTransactions.find(
    (row) => row.type === "ADMIN_DEBIT",
  );

  assert.ok(transaction);
  assert.equal(transaction.usageCategory, "ADMIN_DEBIT");
  assert.equal(transaction.referenceType, "ADMIN_OPERATION");
});

test("rejects v4 rows that already contain v5 classification fields", () => {
  const fallbackBusiness = createPrototypeState();
  const fallbackClient = createTelegramClientState();
  const invalidClassifications = [
    ["usage category", { usageCategory: "RECHARGE" }],
    ["reference type", { referenceType: "RECHARGE_ORDER" }],
    ["both classification fields", {
      usageCategory: "RECHARGE",
      referenceType: "RECHARGE_ORDER",
    }],
  ];

  for (const [label, classification] of invalidClassifications) {
    const business = createPrototypeState();
    business.now = "2026-08-02T00:00:00Z";
    const v4Transactions = business.accountTransactions.map(
      withoutFundClassification,
    );
    Object.assign(v4Transactions[0], classification);
    const client = {
      ...createTelegramClientState(),
      scene: "ACCOUNT_TRANSACTIONS",
      recordPage: 2,
    };

    const restored = loadPersistedPrototype(
      JSON.stringify({
        version: 4,
        business: { ...business, accountTransactions: v4Transactions },
        client,
      }),
      fallbackBusiness,
      fallbackClient,
    );

    assert.deepEqual(restored.business, fallbackBusiness, label);
    assert.deepEqual(restored.client, fallbackClient, label);
  }
});

test("classifies unmatched v4 balance payments as other consumption", () => {
  let business = createPrototypeState();
  const user = business.users.find((row) => row.userName === "vast_0427");
  assert.ok(user);
  business = chargeUserBalance(business, user.userId, {
    amount: 1,
    referenceNo: "LEGACY-MISSING-ORDER",
    usageCategory: "OTHER_CONSUMPTION",
    referenceType: null,
    nowIso: "2026-08-01T10:00:00Z",
  });
  const v4Transactions = business.accountTransactions.map(
    withoutFundClassification,
  );

  const restored = loadPersistedPrototype(
    JSON.stringify({
      version: 4,
      business: { ...business, accountTransactions: v4Transactions },
      client: createTelegramClientState(),
    }),
    createPrototypeState(),
    createTelegramClientState(),
  );
  const transaction = restored.business.accountTransactions.find(
    (row) => row.referenceNo === "LEGACY-MISSING-ORDER",
  );

  assert.ok(transaction);
  assert.equal(transaction.usageCategory, "OTHER_CONSUMPTION");
  assert.equal(transaction.referenceType, null);
});

test("falls back the whole payload for unknown historical v4 transaction types", () => {
  const business = createPrototypeState();
  business.now = "2026-08-02T00:00:00Z";
  const v4Transactions = business.accountTransactions.map(
    withoutFundClassification,
  );
  v4Transactions.push({
    id: 99,
    userId: CLIENT_USER_ID,
    type: "UNKNOWN",
    amount: 0,
    beforeBalance: 0,
    afterBalance: 0,
    reason: "未知历史交易",
    operator: "legacy",
    referenceNo: null,
    createdAt: "2026-08-01T10:00:00Z",
  });
  const fallback = createPrototypeState();
  const fallbackClient = createTelegramClientState();
  const client = {
    ...createTelegramClientState(),
    scene: "ACCOUNT_TRANSACTIONS",
    recordPage: 2,
  };
  assert.notDeepEqual(business, fallback);
  assert.notDeepEqual(client, fallbackClient);

  const restored = loadPersistedPrototype(
    JSON.stringify({
      version: 4,
      business: { ...business, accountTransactions: v4Transactions },
      client,
    }),
    fallback,
    fallbackClient,
  );

  assert.deepEqual(restored.business, fallback);
  assert.deepEqual(restored.client, fallbackClient);
});

test("rejects unknown fund categories in v5", () => {
  const business = createPrototypeState();
  business.accountTransactions[0].usageCategory = "UNKNOWN";
  const fallback = createPrototypeState();
  const restored = loadPersistedPrototype(
    JSON.stringify({
      version: 5,
      business,
      client: createTelegramClientState(),
    }),
    fallback,
    createTelegramClientState(),
  );
  assert.deepEqual(restored.business, fallback);
});

test("rejects unknown reference types in v5", () => {
  const business = createPrototypeState();
  business.accountTransactions[0].referenceType = "UNKNOWN";
  const fallback = createPrototypeState();
  const restored = loadPersistedPrototype(
    JSON.stringify({
      version: 5,
      business,
      client: createTelegramClientState(),
    }),
    fallback,
    createTelegramClientState(),
  );
  assert.deepEqual(restored.business, fallback);
});

test("rejects sub-cent balances and transaction money in v5", () => {
  const business = createPrototypeState();
  const user = business.users.find((row) => row.userId === CLIENT_USER_ID);
  assert.ok(user);
  user.balance = 0.001;
  business.accountTransactions.push({
    id: 99,
    userId: CLIENT_USER_ID,
    type: "ADMIN_CREDIT",
    usageCategory: "ADMIN_CREDIT",
    referenceType: "ADMIN_OPERATION",
    amount: 0.001,
    beforeBalance: 0,
    afterBalance: 0.001,
    reason: "非法分以下精度",
    operator: "attacker",
    referenceNo: null,
    createdAt: "2026-08-01T12:00:00Z",
  });
  const fallback = createPrototypeState();
  const restored = loadPersistedPrototype(
    JSON.stringify({
      version: 5,
      business,
      client: createTelegramClientState(),
    }),
    fallback,
    createTelegramClientState(),
  );
  assert.deepEqual(restored.business, fallback);
});

function pendingRechargeOrder(template, overrides) {
  return {
    ...template,
    status: "PENDING",
    confirmations: 0,
    receivedAmount: null,
    txHash: null,
    reviewReason: null,
    detectedAt: null,
    confirmedAt: null,
    cancelledAt: null,
    reviewedAt: null,
    ...overrides,
  };
}

function reviewRechargeOrder(template, overrides) {
  return {
    ...template,
    status: "REVIEW",
    confirmations: 1,
    receivedAmount: 50,
    txHash: "0xreview-default",
    reviewReason: "人工复核",
    detectedAt: "2026-07-30T08:26:00Z",
    confirmedAt: null,
    cancelledAt: null,
    reviewedAt: "2026-07-30T08:26:10Z",
    ...overrides,
  };
}

function detectedRechargeOrder(template, overrides) {
  return {
    ...pendingRechargeOrder(template, overrides),
    status: overrides.status ?? "DETECTED",
    confirmations: 1,
    receivedAmount: overrides.payableAmount,
    txHash: overrides.txHash ?? "0xdetected-default",
    detectedAt: "2026-07-30T08:26:00Z",
    ...overrides,
  };
}

function appendSecondSuccessRecharge(business) {
  const template = business.rechargeOrders[0];
  const user = business.users[2];
  const order = detectedRechargeOrder(template, {
    id: 2,
    rechargeNo: "GYRECH-SUCCESS-2",
    userId: user.userId,
    baseAmount: 100,
    decimalSuffix: 0.01,
    payableAmount: 100.01,
    status: "SUCCESS",
    txHash: "0xsuccess-second",
    confirmedAt: "2026-07-30T08:26:10Z",
  });
  business.rechargeOrders.push(order);
  business.rechargeRecords.push({
    id: 2,
    userId: user.userId,
    rechargeNo: order.rechargeNo,
    amount: order.receivedAmount,
    method: "TRC20",
    status: "SUCCESS",
    referenceOrderId: order.id,
    txHash: order.txHash,
    createdAt: order.confirmedAt,
  });
  business.accountTransactions.push({
    id: 2,
    userId: user.userId,
    type: "RECHARGE",
    usageCategory: "RECHARGE",
    referenceType: "RECHARGE_ORDER",
    amount: order.receivedAmount,
    beforeBalance: 0,
    afterBalance: order.receivedAmount,
    reason: "TRC20充值",
    operator: "Telegram Bot",
    referenceNo: order.rechargeNo,
    createdAt: order.confirmedAt,
  });
  user.balance = order.receivedAmount;
  return order;
}

function fundClientBalance(business, amount, nowIso) {
  const created = createRechargeOrder(
    business,
    CLIENT_USER_ID,
    amount,
    nowIso,
  );
  const detected = detectRechargeOrder(
    created.state,
    created.order.id,
    created.order.payableAmount,
    `mock-${created.order.rechargeNo.toLowerCase()}`,
    nowIso,
  );
  return confirmRechargeOrder(detected, created.order.id, nowIso);
}

function appendPersistenceTestUsers(state, count) {
  const template = state.users[0];
  for (let index = 1; index <= count; index += 1) {
    state.users.push({
      ...template,
      userId: `TG-PERSIST-${String(index).padStart(3, "0")}`,
      userName: `persist_${index}`,
      balance: 0,
    });
  }
}

function createQuarantinedRechargeReviewWithoutLedger() {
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
    "0xtimezone-review-evidence",
    "2026-07-30T08:26:00Z",
  );
  const partial = rechargeUserBalance(detected, CLIENT_USER_ID, {
    amount: 100.01,
    method: "TRC20",
    rechargeNo: created.order.rechargeNo,
    referenceOrderId: created.order.id,
    txHash: "0xtimezone-review-evidence",
    nowIso: "2026-07-30T08:26:05Z",
  });
  partial.accountTransactions = partial.accountTransactions.filter(
    (row) => row.referenceNo !== created.order.rechargeNo,
  );
  return confirmRechargeOrder(
    partial,
    created.order.id,
    "2026-07-30T08:26:10Z",
  );
}

function createUnsafeUserBalancePersistenceState() {
  const business = createQuarantinedRechargeReviewWithoutLedger();
  const firstOrder = business.rechargeOrders.find(
    (row) => row.status === "REVIEW" && row.userId === CLIENT_USER_ID,
  );
  assert.ok(firstOrder);
  const firstRecord = business.rechargeRecords.find(
    (row) => row.referenceOrderId === firstOrder.id,
  );
  assert.ok(firstRecord);
  const safeHalfBalance = 45035996273704.96;
  Object.assign(firstOrder, {
    baseAmount: 45035996273704,
    decimalSuffix: 0.96,
    payableAmount: safeHalfBalance,
    receivedAmount: safeHalfBalance,
  });
  firstRecord.amount = safeHalfBalance;

  const secondOrder = {
    ...structuredClone(firstOrder),
    id: 3,
    rechargeNo: "GYRECH-UNSAFE-CENTS-SECOND",
    txHash: "0xunsafe-cents-second",
    createdAt: "2026-07-30T08:25:41Z",
    expiresAt: "2026-07-30T08:40:41.000Z",
    detectedAt: "2026-07-30T08:26:01Z",
    reviewedAt: "2026-07-30T08:26:11Z",
  };
  const secondRecord = {
    ...structuredClone(firstRecord),
    id: 3,
    rechargeNo: secondOrder.rechargeNo,
    referenceOrderId: secondOrder.id,
    txHash: secondOrder.txHash,
    createdAt: "2026-07-30T08:26:06Z",
  };
  business.rechargeOrders.push(secondOrder);
  business.rechargeRecords.push(secondRecord);
  const user = business.users.find((row) => row.userId === CLIENT_USER_ID);
  assert.ok(user);
  user.balance = safeHalfBalance + safeHalfBalance;
  return business;
}

function createUnsafeTransactionMoneyPersistenceState(field) {
  const business = createQuarantinedRechargeReviewWithoutLedger();
  const quarantinedOrder = business.rechargeOrders.find(
    (row) => row.status === "REVIEW" && row.userId === CLIENT_USER_ID,
  );
  assert.ok(quarantinedOrder);
  const transaction = {
    id: 99,
    userId: CLIENT_USER_ID,
    type: "ADMIN_CREDIT",
    usageCategory: "ADMIN_CREDIT",
    referenceType: "ADMIN_OPERATION",
    amount: 0,
    beforeBalance: 0,
    afterBalance: 0,
    reason: "非法安全分值",
    operator: "attacker",
    referenceNo: quarantinedOrder.rechargeNo,
    createdAt: "2026-07-30T08:27:00Z",
  };
  transaction[field] = 90071992547409.92;
  business.accountTransactions.push(transaction);
  return business;
}

for (const [label, createBusiness] of [
  ["user balance", createUnsafeUserBalancePersistenceState],
  ["transaction amount", () =>
    createUnsafeTransactionMoneyPersistenceState("amount")],
  ["transaction before balance", () =>
    createUnsafeTransactionMoneyPersistenceState("beforeBalance")],
  ["transaction after balance", () =>
    createUnsafeTransactionMoneyPersistenceState("afterBalance")],
]) {
  test(`rejects unsafe-cent ${label} in v5`, () => {
    const business = createBusiness();
    business.now = "2026-08-02T00:00:00Z";
    const client = {
      ...createTelegramClientState(),
      scene: "ACCOUNT_TRANSACTIONS",
      recordPage: 2,
    };
    const fallbackBusiness = createPrototypeState();
    const fallbackClient = createTelegramClientState();

    const restored = loadPersistedPrototype(
      serializePrototype(business, client),
      fallbackBusiness,
      fallbackClient,
    );

    assert.deepEqual(restored.business, fallbackBusiness, label);
    assert.deepEqual(restored.client, fallbackClient, label);
  });
}

for (const [label, mutate, createBusiness = createPrototypeState] of [
  ["number 30-day price", (business) => {
    business.numbers[0].prices[30] = 90071992547409.92;
  }],
  ["number 60-day price", (business) => {
    business.numbers[0].prices[60] = 90071992547409.92;
  }],
  ["number 90-day price", (business) => {
    business.numbers[0].prices[90] = 90071992547409.92;
  }],
  ["number revenue", (business) => {
    business.numbers[0].revenue = 90071992547409.92;
  }],
  ["package base price", (business) => {
    business.packages[0].basePrice = 90071992547409.92;
  }],
  ["package unlimited extra fee", (business) => {
    business.packages[0].unlimitedExtraFee = 90071992547409.92;
  }],
  ["rental original amount", (business) => {
    business.rentals[0].originalAmount = 90071992547409.92;
  }],
  ["rental extra amount", (business) => {
    business.rentals[0].extraAmount = 90071992547409.92;
  }],
  ["rental discount amount", (business) => {
    business.rentals[0].discountAmount = 90071992547409.92;
  }],
  ["rental payable amount", (business) => {
    business.rentals[0].payableAmount = 90071992547409.92;
  }],
  ["rental paid amount", (business) => {
    business.rentals[0].paidAmount = 90071992547409.92;
  }],
  ["asset purchase amount", (business) => {
    business.assetPurchaseRecords[0].amount = 90071992547409.92;
  }],
]) {
  test(`rejects unsafe-cent persisted ${label} in v5`, () => {
    const business = createBusiness();
    business.now = "2026-08-03T00:00:00Z";
    const client = {
      ...createTelegramClientState(),
      scene: "ACCOUNT_TRANSACTIONS",
      recordPage: 3,
    };
    const fallbackBusiness = createPrototypeState();
    const fallbackClient = createTelegramClientState();
    const baseline = loadPersistedPrototype(
      serializePrototype(business, client),
      fallbackBusiness,
      fallbackClient,
    );
    assert.equal(baseline.business.now, business.now, `${label} baseline`);
    assert.deepEqual(baseline.client, client, `${label} baseline client`);

    const mutated = structuredClone(business);
    mutate(mutated);
    const restored = loadPersistedPrototype(
      serializePrototype(mutated, client),
      fallbackBusiness,
      fallbackClient,
    );

    assert.deepEqual(restored.business, fallbackBusiness, label);
    assert.deepEqual(restored.client, fallbackClient, label);
  });
}

for (const [label, mutate] of [
  ["recharge order base amount", (business) => {
    business.rechargeOrders[0].baseAmount = 90071992547410;
  }],
  ["recharge order payable amount", (business) => {
    business.rechargeOrders[0].payableAmount = 90071992547409.92;
  }],
]) {
  test(`already rejects unsafe-cent persisted ${label} in v5`, () => {
    const business = createPrototypeState();
    business.now = "2026-08-03T00:00:00Z";
    mutate(business);
    const fallbackBusiness = createPrototypeState();
    const fallbackClient = createTelegramClientState();

    const restored = loadPersistedPrototype(
      serializePrototype(business, createTelegramClientState()),
      fallbackBusiness,
      fallbackClient,
    );

    assert.deepEqual(restored.business, fallbackBusiness, label);
    assert.deepEqual(restored.client, fallbackClient, label);
  });
}

for (const [label, mutate] of [
  ["max base amount", (settings) => {
    settings.maxBaseAmount = 90071992547410;
  }],
  ["min and max base amounts", (settings) => {
    settings.minBaseAmount = 90071992547410;
    settings.maxBaseAmount = 90071992547410;
  }],
]) {
  test(`rejects unsafe-cent persisted recharge settings ${label} in v5`, () => {
    const business = createPrototypeState();
    business.now = "2026-08-04T00:00:00Z";
    const client = {
      ...createTelegramClientState(),
      scene: "ACCOUNT_TRANSACTIONS",
      recordPage: 4,
    };
    const fallbackBusiness = createPrototypeState();
    const fallbackClient = createTelegramClientState();
    const baseline = loadPersistedPrototype(
      serializePrototype(business, client),
      fallbackBusiness,
      fallbackClient,
    );
    assert.equal(baseline.business.now, business.now, `${label} baseline`);
    assert.deepEqual(baseline.client, client, `${label} baseline client`);

    const mutated = structuredClone(business);
    mutate(mutated.rechargeSettings);
    const restored = loadPersistedPrototype(
      serializePrototype(mutated, client),
      fallbackBusiness,
      fallbackClient,
    );

    assert.deepEqual(restored.business, fallbackBusiness, label);
    assert.deepEqual(restored.client, fallbackClient, label);
  });
}

test("round-trips over-precision recharge review evidence in v5", () => {
  const selectEvidence = (order) => ({
    status: order.status,
    receivedAmount: order.receivedAmount,
    txHash: order.txHash,
    detectedAt: order.detectedAt,
    reviewedAt: order.reviewedAt,
    reviewReason: order.reviewReason,
    reviewKind: order.reviewKind,
    previousStatus: order.previousStatus,
    confirmations: order.confirmations,
    confirmedAt: order.confirmedAt,
    cancelledAt: order.cancelledAt,
  });
  const expectedEvidence = {
    status: "REVIEW",
    receivedAmount: 100.014,
    txHash: "0xpersist-over-precision-review",
    detectedAt: "2026-07-30T08:26:00Z",
    reviewedAt: "2026-07-30T08:26:00Z",
    reviewReason: "到账金额不匹配",
    reviewKind: null,
    previousStatus: "PENDING",
    confirmations: 1,
    confirmedAt: null,
    cancelledAt: null,
  };
  const created = createRechargeOrder(
    createPrototypeState(),
    CLIENT_USER_ID,
    100,
    "2026-07-30T08:25:40Z",
  );
  const reviewed = detectRechargeOrder(
    created.state,
    created.order.id,
    100.014,
    "0xpersist-over-precision-review",
    "2026-07-30T08:26:00Z",
  );
  reviewed.now = "2026-08-04T00:00:00Z";
  const evidence = reviewed.rechargeOrders.find(
    (order) => order.id === created.order.id,
  );
  assert.deepEqual(selectEvidence(evidence), expectedEvidence);
  const client = {
    ...createTelegramClientState(),
    scene: "RECHARGE_RESULT",
    activeRechargeOrderId: created.order.id,
  };
  const fallbackBusiness = createPrototypeState();
  const fallbackClient = createTelegramClientState();

  const restored = loadPersistedPrototype(
    serializePrototype(reviewed, client),
    fallbackBusiness,
    fallbackClient,
  );
  const restoredEvidence = restored.business.rechargeOrders.find(
    (order) => order.id === created.order.id,
  );

  assert.equal(restored.business.now, reviewed.now);
  assert.deepEqual(restored.client, client);
  assert.deepEqual(selectEvidence(restoredEvidence), expectedEvidence);
  assert.equal(restored.business.users.find(
    (user) => user.userId === CLIENT_USER_ID,
  ).balance, 0);
  assert.equal(restored.business.rechargeRecords.some(
    (record) => record.referenceOrderId === created.order.id,
  ), false);
});

test("client state starts at home without a duplicate balance", () => {
  const client = createTelegramClientState();

  assert.equal(client.scene, "HOME");
  assert.equal("balance" in client, false);
  assert.equal(client.userId, CLIENT_USER_ID);
  assert.equal(client.numberPage, 1);
  assert.equal(client.recordPage, 1);
  assert.equal(client.activeRechargeOrderId, null);
  assert.equal(client.activeCodeOrderId, null);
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
  assert.equal(JSON.parse(serializePrototype(business, client)).version, 10);
  assert.equal(restored.business.users.length, business.users.length);
  assert.equal(restored.business.numbers.length, business.numbers.length);
});

test("version 3 round-trips all 99 cent suffixes at 10U and 10000U", () => {
  let business = createPrototypeState();
  const fixtureOrderCount = business.rechargeOrders.length;
  appendPersistenceTestUsers(business, 198);
  let userIndex = business.users.length - 198;

  for (const baseAmount of [10, 10_000]) {
    for (let cents = 1; cents <= 99; cents += 1) {
      const userId = business.users[userIndex].userId;
      userIndex += 1;
      const created = createRechargeOrder(
        business,
        userId,
        baseAmount,
        "2026-07-30T08:25:40Z",
      );
      business = detectRechargeOrder(
        created.state,
        created.order.id,
        Number(`${baseAmount}.${String(cents).padStart(2, "0")}`),
        `0xpersist-${baseAmount}-${cents}`,
        "2026-07-30T08:26:00Z",
      );
    }
  }

  const restored = loadPersistedPrototype(
    serializePrototype(business, createTelegramClientState()),
    createPrototypeState(),
    createTelegramClientState(),
  );

  assert.equal(
    restored.business.rechargeOrders.length,
    fixtureOrderCount + 198,
  );
  for (const baseAmount of [10, 10_000]) {
    const orders = restored.business.rechargeOrders.filter(
      (order) => order.baseAmount === baseAmount,
    );
    assert.equal(orders.length, 99);
    assert.ok(orders.every((order) => order.status === "DETECTED"));
    assert.deepEqual(
      orders.map((order) => order.decimalSuffix),
      Array.from({ length: 99 }, (_, index) => (index + 1) / 100),
    );
  }
});

test("version 3 accepts only explicitly quarantined recharge review evidence", () => {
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
    "0xpersistence-review-evidence",
    "2026-07-30T08:26:00Z",
  );
  const partial = rechargeUserBalance(detected, CLIENT_USER_ID, {
    amount: 100.01,
    method: "TRC20",
    rechargeNo: created.order.rechargeNo,
    referenceOrderId: created.order.id,
    txHash: "0xpersistence-review-evidence",
    nowIso: "2026-07-30T08:26:05Z",
  });
  partial.accountTransactions = partial.accountTransactions.filter(
    (row) => row.referenceNo !== created.order.rechargeNo,
  );
  const reviewed = confirmRechargeOrder(
    partial,
    created.order.id,
    "2026-07-30T08:26:10Z",
  );
  const fallbackBusiness = createPrototypeState();
  const fallbackClient = createTelegramClientState();

  const restored = loadPersistedPrototype(
    serializePrototype(reviewed, createTelegramClientState()),
    fallbackBusiness,
    fallbackClient,
  );
  assert.deepEqual(restored.business, reviewed);

  const unmarked = structuredClone(reviewed);
  delete unmarked.rechargeOrders.find(
    (order) => order.id === created.order.id,
  ).reviewKind;
  const rejected = loadPersistedPrototype(
    serializePrototype(unmarked, createTelegramClientState()),
    fallbackBusiness,
    fallbackClient,
  );
  assert.deepEqual(rejected.business, fallbackBusiness);

  const unrelatedMutations = [
    ["arithmetic", {
      amount: 5,
      beforeBalance: 100.01,
      afterBalance: 106,
      userBalance: 106,
    }],
    ["chain order", {
      amount: 5,
      beforeBalance: 999,
      afterBalance: 1004,
      userBalance: 1004,
    }],
    ["final balance", {
      amount: 5,
      beforeBalance: 100.01,
      afterBalance: 105.01,
      userBalance: 999,
    }],
  ];

  for (const [label, values] of unrelatedMutations) {
    const forged = structuredClone(reviewed);
    forged.accountTransactions.push({
      id: 99,
      userId: CLIENT_USER_ID,
      type: "ADMIN_CREDIT",
      usageCategory: "ADMIN_CREDIT",
      referenceType: "ADMIN_OPERATION",
      amount: values.amount,
      beforeBalance: values.beforeBalance,
      afterBalance: values.afterBalance,
      reason: "无关伪造账变",
      operator: "attacker",
      referenceNo: "UNRELATED-FORGED-ENTRY",
      createdAt: "2026-07-30T08:27:00Z",
    });
    getUserById(forged, CLIENT_USER_ID).balance = values.userBalance;

    const forgedRestored = loadPersistedPrototype(
      serializePrototype(forged, createTelegramClientState()),
      fallbackBusiness,
      fallbackClient,
    );
    assert.deepEqual(forgedRestored.business, fallbackBusiness, label);
  }
});

for (const [offsetKind, laterAt, earlierAt] of [
  [
    "positive",
    "2026-07-30T11:00:00Z",
    "2026-07-30T20:00:00+10:00",
  ],
  [
    "negative",
    "2026-07-30T09:00:00-10:00",
    "2026-07-30T18:00:00Z",
  ],
]) {
  test(`version 3 rejects descending ledger times with a ${offsetKind} timezone offset`, () => {
    const fallbackBusiness = createPrototypeState();
    const fallbackClient = createTelegramClientState();
    const forged = createQuarantinedRechargeReviewWithoutLedger();
    forged.accountTransactions.push(
      {
        id: 98,
        userId: CLIENT_USER_ID,
        type: "ADMIN_CREDIT",
        usageCategory: "ADMIN_CREDIT",
        referenceType: "ADMIN_OPERATION",
        amount: 5,
        beforeBalance: 100.01,
        afterBalance: 105.01,
        reason: "无关伪造账变一",
        operator: "attacker",
        referenceNo: "UNRELATED-FORGED-ONE",
        createdAt: laterAt,
      },
      {
        id: 99,
        userId: CLIENT_USER_ID,
        type: "ADMIN_CREDIT",
        usageCategory: "ADMIN_CREDIT",
        referenceType: "ADMIN_OPERATION",
        amount: 5,
        beforeBalance: 105.01,
        afterBalance: 110.01,
        reason: "无关伪造账变二",
        operator: "attacker",
        referenceNo: "UNRELATED-FORGED-TWO",
        createdAt: earlierAt,
      },
    );
    getUserById(forged, CLIENT_USER_ID).balance = 110.01;

    const restored = loadPersistedPrototype(
      serializePrototype(forged, createTelegramClientState()),
      fallbackBusiness,
      fallbackClient,
    );
    assert.deepEqual(restored.business, fallbackBusiness);
  });
}

test("version 3 round-trips absolute ledger order across a quarantine boundary", () => {
  const business = createQuarantinedRechargeReviewWithoutLedger();
  business.accountTransactions.push(
    {
      id: 98,
      userId: CLIENT_USER_ID,
      type: "ADMIN_CREDIT",
      usageCategory: "ADMIN_CREDIT",
      referenceType: "ADMIN_OPERATION",
      amount: 5,
      beforeBalance: 0,
      afterBalance: 5,
      reason: "隔离前合法账变",
      operator: "admin",
      referenceNo: "VALID-BEFORE-QUARANTINE",
      createdAt: "2026-07-30T18:00:00+10:00",
    },
    {
      id: 99,
      userId: CLIENT_USER_ID,
      type: "ADMIN_CREDIT",
      usageCategory: "ADMIN_CREDIT",
      referenceType: "ADMIN_OPERATION",
      amount: 5,
      beforeBalance: 105.01,
      afterBalance: 110.01,
      reason: "隔离后合法账变",
      operator: "admin",
      referenceNo: "VALID-AFTER-QUARANTINE",
      createdAt: "2026-07-30T09:00:00Z",
    },
  );
  getUserById(business, CLIENT_USER_ID).balance = 110.01;

  const restored = loadPersistedPrototype(
    serializePrototype(business, createTelegramClientState()),
    createPrototypeState(),
    createTelegramClientState(),
  );

  assert.deepEqual(restored.business, business);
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

test("version 3 round-trips historical orders outside the current creation range", () => {
  const business = createPrototypeState();
  const client = createTelegramClientState();
  business.rechargeSettings.minBaseAmount = 300;
  business.rechargeSettings.maxBaseAmount = 400;

  const restored = loadPersistedPrototype(
    serializePrototype(business, client),
    createPrototypeState(),
    client,
  );

  assert.deepEqual(restored.business, business);
});

test("version 3 persistence rejects recharge collection invariant violations", () => {
  const cases = [
    ["base amount below the immutable global minimum", (business) => {
      business.rechargeOrders.push(pendingRechargeOrder(
        business.rechargeOrders[0],
        {
          id: 2,
          rechargeNo: "GYRECH-PENDING-2",
          userId: business.users[2].userId,
          baseAmount: 0,
          decimalSuffix: 0.01,
          payableAmount: 0.01,
        },
      ));
    }],
    ["suffix is not an integer cent", (business) => {
      business.rechargeOrders.push(pendingRechargeOrder(
        business.rechargeOrders[0],
        {
          id: 2,
          rechargeNo: "GYRECH-PENDING-2",
          userId: business.users[2].userId,
          baseAmount: 100,
          decimalSuffix: 0.011,
          payableAmount: 100.01,
        },
      ));
    }],
    ["same user has multiple active orders", (business) => {
      const template = business.rechargeOrders[0];
      business.rechargeOrders.push(
        pendingRechargeOrder(template, {
          id: 2,
          rechargeNo: "GYRECH-PENDING-2",
          userId: business.users[2].userId,
          baseAmount: 100,
          decimalSuffix: 0.01,
          payableAmount: 100.01,
        }),
        pendingRechargeOrder(template, {
          id: 3,
          rechargeNo: "GYRECH-PENDING-3",
          userId: business.users[2].userId,
          baseAmount: 200,
          decimalSuffix: 0.01,
          payableAmount: 200.01,
        }),
      );
    }],
    ["active orders reuse one base and suffix", (business) => {
      const template = business.rechargeOrders[0];
      business.rechargeOrders.push(
        pendingRechargeOrder(template, {
          id: 2,
          rechargeNo: "GYRECH-PENDING-2",
          userId: business.users[2].userId,
          baseAmount: 100,
          decimalSuffix: 0.01,
          payableAmount: 100.01,
        }),
        pendingRechargeOrder(template, {
          id: 3,
          rechargeNo: "GYRECH-PENDING-3",
          userId: business.users[3].userId,
          baseAmount: 100,
          decimalSuffix: 0.01,
          payableAmount: 100.01,
        }),
      );
    }],
    ["duplicate recharge order id", (business) => {
      const template = business.rechargeOrders[0];
      business.rechargeOrders.push(
        pendingRechargeOrder(template, {
          id: 2,
          rechargeNo: "GYRECH-PENDING-2",
          userId: business.users[2].userId,
          baseAmount: 100,
          decimalSuffix: 0.01,
          payableAmount: 100.01,
        }),
        pendingRechargeOrder(template, {
          id: 2,
          rechargeNo: "GYRECH-PENDING-3",
          userId: business.users[3].userId,
          baseAmount: 200,
          decimalSuffix: 0.01,
          payableAmount: 200.01,
        }),
      );
    }],
    ["duplicate recharge order number", (business) => {
      const template = business.rechargeOrders[0];
      business.rechargeOrders.push(
        pendingRechargeOrder(template, {
          id: 2,
          rechargeNo: "GYRECH-PENDING-DUP",
          userId: business.users[2].userId,
          baseAmount: 100,
          decimalSuffix: 0.01,
          payableAmount: 100.01,
        }),
        pendingRechargeOrder(template, {
          id: 3,
          rechargeNo: "GYRECH-PENDING-DUP",
          userId: business.users[3].userId,
          baseAmount: 200,
          decimalSuffix: 0.01,
          payableAmount: 200.01,
        }),
      );
    }],
    ["duplicate normalized order transaction hash", (business) => {
      const template = business.rechargeOrders[0];
      business.rechargeOrders.push(
        reviewRechargeOrder(template, {
          id: 2,
          rechargeNo: "GYRECH-REVIEW-2",
          userId: business.users[2].userId,
          baseAmount: 100,
          decimalSuffix: 0.01,
          payableAmount: 100.01,
          txHash: "0xdup",
        }),
        reviewRechargeOrder(template, {
          id: 3,
          rechargeNo: "GYRECH-REVIEW-3",
          userId: business.users[3].userId,
          baseAmount: 200,
          decimalSuffix: 0.01,
          payableAmount: 200.01,
          txHash: "0xdup",
        }),
      );
    }],
    ["duplicate recharge record id", (business) => {
      business.rechargeRecords.push({
        id: business.rechargeRecords[0].id,
        userId: CLIENT_USER_ID,
        rechargeNo: "GYRECH-MOCK-2",
        amount: 10,
        method: "MOCK",
        status: "SUCCESS",
        createdAt: "2026-07-30T08:00:00Z",
      });
    }],
    ["duplicate recharge record number", (business) => {
      business.rechargeRecords.push({
        id: 2,
        userId: CLIENT_USER_ID,
        rechargeNo: business.rechargeRecords[0].rechargeNo,
        amount: 10,
        method: "MOCK",
        status: "SUCCESS",
        createdAt: "2026-07-30T08:00:00Z",
      });
    }],
  ];

  for (const [label, mutate] of cases) {
    assertVersionThreeMutationRejected(mutate, label);
  }
});

test("version 3 persistence enforces the recharge order status field matrix", () => {
  const cases = [
    ["pending carries detection fields", (business) => {
      business.rechargeOrders.push({
        ...pendingRechargeOrder(business.rechargeOrders[0], {
          id: 2,
          rechargeNo: "GYRECH-PENDING-INVALID",
          userId: business.users[2].userId,
          baseAmount: 100,
          decimalSuffix: 0.01,
          payableAmount: 100.01,
        }),
        receivedAmount: 100.01,
        txHash: "0xpending-invalid",
        detectedAt: "2026-07-30T08:26:00Z",
      });
    }],
    ["detected is missing detectedAt", (business) => {
      business.rechargeOrders.push(detectedRechargeOrder(
        business.rechargeOrders[0],
        {
          id: 2,
          rechargeNo: "GYRECH-DETECTED-INVALID",
          userId: business.users[2].userId,
          baseAmount: 100,
          decimalSuffix: 0.01,
          payableAmount: 100.01,
          detectedAt: null,
        },
      ));
    }],
    ["confirming amount does not match", (business) => {
      business.rechargeOrders.push(detectedRechargeOrder(
        business.rechargeOrders[0],
        {
          id: 2,
          rechargeNo: "GYRECH-CONFIRMING-INVALID",
          userId: business.users[2].userId,
          baseAmount: 100,
          decimalSuffix: 0.01,
          payableAmount: 100.01,
          status: "CONFIRMING",
          receivedAmount: 100,
        },
      ));
    }],
    ["success is missing confirmedAt", (business) => {
      const order = appendSecondSuccessRecharge(business);
      order.confirmedAt = null;
    }],
    ["success carries a quarantine marker", (business) => {
      const order = appendSecondSuccessRecharge(business);
      order.reviewKind = "RECHARGE_EFFECTS_INCONSISTENT";
    }],
    ["review is missing reason and reviewedAt", (business) => {
      business.rechargeOrders.push(reviewRechargeOrder(
        business.rechargeOrders[0],
        {
          id: 2,
          rechargeNo: "GYRECH-REVIEW-INVALID",
          userId: business.users[2].userId,
          baseAmount: 100,
          decimalSuffix: 0.01,
          payableAmount: 100.01,
          reviewReason: null,
          reviewedAt: null,
        },
      ));
    }],
    ["expired carries success terminal fields", (business) => {
      business.rechargeOrders.push({
        ...pendingRechargeOrder(business.rechargeOrders[0], {
          id: 2,
          rechargeNo: "GYRECH-EXPIRED-INVALID",
          userId: business.users[2].userId,
          baseAmount: 100,
          decimalSuffix: 0.01,
          payableAmount: 100.01,
          status: "EXPIRED",
        }),
        confirmedAt: "2026-07-30T08:26:10Z",
      });
    }],
    ["cancelled is missing cancellation", (business) => {
      business.rechargeOrders.push(pendingRechargeOrder(
        business.rechargeOrders[0],
        {
          id: 2,
          rechargeNo: "GYRECH-CANCELLED-INVALID",
          userId: business.users[2].userId,
          baseAmount: 100,
          decimalSuffix: 0.01,
          payableAmount: 100.01,
          status: "CANCELLED",
          cancelledAt: null,
        },
      ));
    }],
    ["cancelled carries a quarantine marker", (business) => {
      business.rechargeOrders.push(pendingRechargeOrder(
        business.rechargeOrders[0],
        {
          id: 2,
          rechargeNo: "GYRECH-CANCELLED-MARKED",
          userId: business.users[2].userId,
          baseAmount: 100,
          decimalSuffix: 0.01,
          payableAmount: 100.01,
          status: "CANCELLED",
          cancelledAt: "2026-07-30T08:26:10Z",
          reviewKind: "RECHARGE_EFFECTS_INCONSISTENT",
        },
      ));
    }],
  ];

  for (const [label, mutate] of cases) {
    assertVersionThreeMutationRejected(mutate, label);
  }
});

test("version 3 persistence rejects inconsistent TRC20 success side effects", () => {
  const cases = [
    ["success order has no record", (business) => {
      business.rechargeRecords = [];
    }],
    ["record references no order", (business) => {
      business.rechargeRecords[0].referenceOrderId = 999;
    }],
    ["record references a non-success order", (business) => {
      const order = business.rechargeOrders.find(
        (row) => row.id === business.rechargeRecords[0].referenceOrderId,
      );
      order.status = "REVIEW";
      order.reviewReason = "人工复核";
      order.reviewedAt = "2026-07-29T09:02:00Z";
      order.confirmedAt = null;
    }],
    ["record user differs from order", (business) => {
      business.rechargeRecords[0].userId = CLIENT_USER_ID;
    }],
    ["record amount differs from order", (business) => {
      business.rechargeRecords[0].amount = 200.02;
    }],
    ["record number differs from order", (business) => {
      business.rechargeRecords[0].rechargeNo = "GYRECH-MISMATCH";
    }],
    ["record hash differs from order", (business) => {
      business.rechargeRecords[0].txHash = "0xdifferent-hash";
    }],
    ["another logical order reuses a record hash", (business) => {
      const template = business.rechargeOrders[0];
      business.rechargeOrders.push(reviewRechargeOrder(template, {
        id: 2,
        rechargeNo: "GYRECH-REVIEW-CROSS-HASH",
        userId: business.users[2].userId,
        baseAmount: 100,
        decimalSuffix: 0.01,
        payableAmount: 100.01,
        txHash: business.rechargeRecords[0].txHash,
      }));
    }],
    ["success record has no ledger", (business) => {
      business.accountTransactions = [];
    }],
    ["success record has duplicate ledgers", (business) => {
      business.accountTransactions.push({
        ...business.accountTransactions[0],
        id: 2,
      });
    }],
    ["success reference is reused by another transaction", (business) => {
      const transaction = business.accountTransactions[0];
      business.accountTransactions.push({
        ...transaction,
        id: 2,
        type: "BALANCE_PAYMENT",
        amount: 0,
        beforeBalance: transaction.afterBalance,
        afterBalance: transaction.afterBalance,
      });
    }],
    ["ledger user differs from record", (business) => {
      business.accountTransactions[0].userId = CLIENT_USER_ID;
    }],
    ["ledger amount differs from record", (business) => {
      business.accountTransactions[0].amount = 200.02;
      business.accountTransactions[0].afterBalance = 200.02;
    }],
    ["ledger reference differs from record", (business) => {
      business.accountTransactions[0].referenceNo = "GYRECH-MISMATCH";
    }],
    ["user balance differs from ledger", (business) => {
      const order = business.rechargeOrders.find(
        (row) => row.id === business.rechargeRecords[0].referenceOrderId,
      );
      business.users.find((user) => user.userId === order.userId).balance = 0;
    }],
  ];

  for (const [label, mutate] of cases) {
    assertVersionThreeMutationRejected(mutate, label);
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

test("number package selection updates automatic exclusions and selected scopes immutably", () => {
  const business = createPrototypeState();
  const original = structuredClone(business.packages);

  assert.equal(typeof telegramClientState.getNumberPackageSelection, "function");
  assert.equal(typeof telegramClientState.applyNumberPackageSelection, "function");

  assert.deepEqual(
    telegramClientState.getNumberPackageSelection(business.packages, 16),
    [1, 2, 3, 4],
  );

  const updated = telegramClientState.applyNumberPackageSelection(
    business.packages,
    16,
    [2, 3, 4, 5],
  );

  assert.deepEqual(business.packages, original, "input packages must not mutate");
  assert.deepEqual(telegramClientState.getNumberPackageSelection(updated, 16), [2, 3, 4, 5]);
  assert.deepEqual(
    telegramClientState.getNumberPackageSelection(updated, 17),
    telegramClientState.getNumberPackageSelection(original, 17),
    "another number keeps its package eligibility",
  );
  assert.deepEqual(
    getApplicablePackages(updated, 16).map((item) => item.id),
    [2, 3, 4, 5],
  );
  assert.deepEqual(
    updated.find((item) => item.id === 1)?.excludedNumberIds,
    [16],
  );
  assert.ok(updated.find((item) => item.id === 5)?.numberIds.includes(16));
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

test("Task 1 recharge flow adds shared balance plus recharge and ledger records", () => {
  const business = createPrototypeState();
  const next = fundClientBalance(business, 100, business.now);

  assert.equal(getUserById(next, CLIENT_USER_ID).balance, 100.01);
  assert.equal(next.rechargeRecords.at(-1).amount, 100.01);
  assert.equal(next.accountTransactions.at(-1).type, "RECHARGE");
  assert.equal(getUserById(business, CLIENT_USER_ID).balance, 0);
  assert.throws(
    () => createRechargeOrder(next, CLIENT_USER_ID, 0, business.now),
    /充值金额无效/,
  );
});

test("balance payment deducts shared balance, records it, and activates the rental", () => {
  const nowIso = "2026-07-30T08:25:40Z";
  const funded = fundClientBalance(createPrototypeState(), 100, nowIso);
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

  assert.equal(
    Number(getUserById(result.business, CLIENT_USER_ID).balance.toFixed(2)),
    35.01,
  );
  assert.equal(result.business.accountTransactions.at(-1).type, "BALANCE_PAYMENT");
  assert.equal(
    result.business.accountTransactions.at(-1).usageCategory,
    "NUMBER_RENTAL",
  );
  assert.equal(
    result.business.accountTransactions.at(-1).referenceType,
    "RENTAL_ORDER",
  );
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
  const initial = createPrototypeState();
  const business = fundClientBalance(
    initial,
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
  assert.equal(getUserById(business, CLIENT_USER_ID).balance, 100.01);
  assert.equal(
    business.accountTransactions.length,
    initial.accountTransactions.length + 1,
  );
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

function manualCodeClientApi() {
  assert.equal(
    typeof telegramClientState.startClientVerificationCodeRequest,
    "function",
    "manual verification-code requests must be exposed",
  );
  assert.equal(
    typeof telegramClientState.synchronizeClientVerificationCode,
    "function",
    "admin results must synchronize back to the client",
  );
  return telegramClientState;
}

function createPaidClientRental() {
  const nowIso = "2026-07-30T08:25:40Z";
  const funded = fundClientBalance(createPrototypeState(), 100, nowIso);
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
  return paid;
}

test("manual code request creates one owned pending order and reuses it on duplicate click", () => {
  const { startClientVerificationCodeRequest } = manualCodeClientApi();
  const nowIso = "2026-07-30T08:30:40Z";
  const paid = createPaidClientRental();

  const first = startClientVerificationCodeRequest(
    paid.business,
    paid.client,
    paid.order.id,
    nowIso,
  );
  const again = startClientVerificationCodeRequest(
    first.business,
    first.client,
    paid.order.id,
    nowIso,
  );

  assert.equal(first.order.status, "PENDING");
  assert.equal(first.client.activeRentalId, paid.order.id);
  assert.equal(first.client.activeCodeOrderId, first.order.id);
  assert.equal(first.client.scene, "CODE_WAITING");
  assert.equal(again.order.id, first.order.id);
  assert.equal(
    again.business.verificationCodeOrders.filter(
      (order) => order.rentalId === paid.order.id,
    ).length,
    1,
  );
  assert.equal(again.client.scene, "CODE_WAITING");
});

test("manual code request rejects a rental owned by another user", () => {
  const { startClientVerificationCodeRequest } = manualCodeClientApi();

  assert.throws(
    () => startClientVerificationCodeRequest(
      createPrototypeState(),
      createTelegramClientState(),
      101,
      "2026-07-30T08:30:40Z",
    ),
    /无权操作该租赁/,
  );
});

test("pending and processing orders keep the client waiting without usage", () => {
  const {
    startClientVerificationCodeRequest,
    synchronizeClientVerificationCode,
  } = manualCodeClientApi();
  const paid = createPaidClientRental();
  const requested = startClientVerificationCodeRequest(
    paid.business,
    paid.client,
    paid.order.id,
    "2026-07-30T08:30:40Z",
  );
  const pendingClient = synchronizeClientVerificationCode(
    requested.business,
    requested.client,
  );
  const processingBusiness = claimVerificationCodeOrder(
    requested.business,
    requested.order.id,
    "vast",
    "2026-07-30T08:31:00Z",
  );
  const processingClient = synchronizeClientVerificationCode(
    processingBusiness,
    pendingClient,
  );

  assert.equal(pendingClient.scene, "CODE_WAITING");
  assert.equal(processingClient.scene, "CODE_WAITING");
  assert.deepEqual(processingClient.usageRecords, []);
});

test("completed order delivers the full code exactly once to client usage", () => {
  const {
    startClientVerificationCodeRequest,
    synchronizeClientVerificationCode,
  } = manualCodeClientApi();
  const paid = createPaidClientRental();
  const requested = startClientVerificationCodeRequest(
    paid.business,
    paid.client,
    paid.order.id,
    "2026-07-30T08:30:40Z",
  );
  const claimed = claimVerificationCodeOrder(
    requested.business,
    requested.order.id,
    "vast",
    "2026-07-30T08:31:00Z",
  );
  const completed = completeVerificationCodeOrder(
    claimed,
    requested.order.id,
    "vast",
    "68392",
    "2026-07-30T08:32:00Z",
  );

  const firstSync = synchronizeClientVerificationCode(
    completed,
    requested.client,
  );
  const secondSync = synchronizeClientVerificationCode(completed, firstSync);
  const record = secondSync.usageRecords.at(-1);

  assert.equal(secondSync.scene, "CODE_SUCCESS");
  assert.equal(secondSync.lastVerificationCode, "68392");
  assert.equal(secondSync.usageRecords.length, 1);
  assert.equal(record.codeOrderId, requested.order.id);
  assert.equal(record.verificationCode, "68392");
});

test("client synchronization never exposes a code from another user or rental", () => {
  const { synchronizeClientVerificationCode } = manualCodeClientApi();
  const paid = createPaidClientRental();
  const requested = telegramClientState.startClientVerificationCodeRequest(
    paid.business,
    paid.client,
    paid.order.id,
    "2026-07-30T08:30:40Z",
  );
  const claimed = claimVerificationCodeOrder(
    requested.business,
    requested.order.id,
    "vast",
    "2026-07-30T08:31:00Z",
  );
  const completed = completeVerificationCodeOrder(
    claimed,
    requested.order.id,
    "vast",
    "68392",
    "2026-07-30T08:32:00Z",
  );
  const wrongRentalClient = {
    ...requested.client,
    activeRentalId: requested.order.rentalId + 1,
  };
  const foreignBusiness = structuredClone(completed);
  foreignBusiness.verificationCodeOrders.find(
    (order) => order.id === requested.order.id,
  ).userId = "TG_FOREIGN";

  for (const [business, client] of [
    [completed, wrongRentalClient],
    [foreignBusiness, requested.client],
  ]) {
    const synchronized = synchronizeClientVerificationCode(business, client);
    assert.deepEqual(synchronized, client);
    assert.equal(synchronized.lastVerificationCode, undefined);
    assert.deepEqual(synchronized.usageRecords, []);
  }
});

test("failed order does not add usage and retry creates a new request", () => {
  const {
    startClientVerificationCodeRequest,
    synchronizeClientVerificationCode,
  } = manualCodeClientApi();
  const paid = createPaidClientRental();
  const requested = startClientVerificationCodeRequest(
    paid.business,
    paid.client,
    paid.order.id,
    "2026-07-30T08:30:40Z",
  );
  const claimed = claimVerificationCodeOrder(
    requested.business,
    requested.order.id,
    "vast",
    "2026-07-30T08:31:00Z",
  );
  const failed = failVerificationCodeOrder(
    claimed,
    requested.order.id,
    "vast",
    "未收到短信",
    "2026-07-30T08:32:00Z",
  );
  const failedClient = synchronizeClientVerificationCode(
    failed,
    requested.client,
  );
  const retried = startClientVerificationCodeRequest(
    failed,
    failedClient,
    paid.order.id,
    "2026-07-30T08:33:00Z",
  );

  assert.equal(failedClient.scene, "CODE_FAILED");
  assert.deepEqual(failedClient.usageRecords, []);
  assert.notEqual(retried.order.id, requested.order.id);
  assert.equal(retried.client.scene, "CODE_WAITING");
});

test("expired order does not add usage and can be retried", () => {
  const {
    startClientVerificationCodeRequest,
    synchronizeClientVerificationCode,
  } = manualCodeClientApi();
  const paid = createPaidClientRental();
  const requested = startClientVerificationCodeRequest(
    paid.business,
    paid.client,
    paid.order.id,
    "2026-07-30T08:30:40Z",
  );
  const expired = expireVerificationCodeOrders(
    requested.business,
    "2026-07-30T08:35:41Z",
  );
  const expiredClient = synchronizeClientVerificationCode(
    expired,
    requested.client,
  );
  const retried = startClientVerificationCodeRequest(
    expired,
    expiredClient,
    paid.order.id,
    "2026-07-30T08:35:41Z",
  );

  assert.equal(expiredClient.scene, "CODE_FAILED");
  assert.deepEqual(expiredClient.usageRecords, []);
  assert.notEqual(retried.order.id, requested.order.id);
  assert.equal(retried.order.status, "PENDING");
});

test("completed manual code order consumes one limited quota and records masked rental usage", () => {
  const { startClientVerificationCodeRequest } = manualCodeClientApi();
  const paid = createPaidClientRental();
  const requested = startClientVerificationCodeRequest(
    paid.business,
    paid.client,
    paid.order.id,
    "2026-07-30T08:30:40Z",
  );
  const claimed = claimVerificationCodeOrder(
    requested.business,
    requested.order.id,
    "vast",
    "2026-07-30T08:31:00Z",
  );
  const completed = completeVerificationCodeOrder(
    claimed,
    requested.order.id,
    "vast",
    "68392",
    "2026-07-30T08:32:00Z",
  );
  const rental = completed.rentals.find((item) => item.id === paid.order.id);

  assert.equal(rental.usedUsageCount, 1);
  assert.equal(rental.usageRecords.at(-1).verificationCode, "68••2");
  assert.equal(rental.usageRecords.at(-1).codeOrderId, requested.order.id);
});

test("zero remaining quota blocks a manual request without releasing the number", () => {
  const { startClientVerificationCodeRequest } = manualCodeClientApi();
  const business = createPrototypeState();
  const rental = business.rentals.find((item) => item.id === 101);
  rental.usedUsageCount = rental.totalUsageCount;
  rental.rentalStatus = "QUOTA_USED";
  const client = {
    ...createTelegramClientState(),
    userId: rental.userId,
  };

  assert.throws(
    () => startClientVerificationCodeRequest(
      business,
      client,
      rental.id,
      "2026-07-30T08:30:40Z",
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
  const funded = fundClientBalance(createPrototypeState(), 500, nowIso);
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
  active.business.numbers.find((item) => item.id === target.numberId).prices[30] = 999;
  const originalEndsAt = target.endsAt;
  const originalQuota = target.totalUsageCount;
  const renewal = createRenewalOrder(
    active.business,
    active.client,
    target.id,
    30,
    "2026-07-30T08:25:40Z",
  );
  assert.equal(renewal.order.originalAmount, 65, "renewal price comes from the package");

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
  assert.equal(
    paid.business.accountTransactions.at(-1).usageCategory,
    "RENTAL_RENEWAL",
  );
  assert.equal(
    paid.business.accountTransactions.at(-1).referenceType,
    "RENTAL_ORDER",
  );
});

test("paid upgrade changes a limited rental to unlimited", () => {
  const active = createActiveClientRental();
  const target = active.business.rentals.find(
    (item) => item.id === active.order.id,
  );
  active.business.packages.find(
    (item) => item.mode === "UNLIMITED" && item.durationDays === target.durationDays,
  ).unlimitedExtraFee = 13;
  const upgrade = createUpgradeOrder(
    active.business,
    active.client,
    target.id,
    "2026-07-30T08:25:40Z",
  );
  assert.equal(upgrade.order.originalAmount, 13, "upgrade fee comes from the package");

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
  assert.equal(
    paid.business.accountTransactions.at(-1).usageCategory,
    "PACKAGE_UPGRADE",
  );
  assert.equal(
    paid.business.accountTransactions.at(-1).referenceType,
    "RENTAL_ORDER",
  );
});

test("creating a recharge order opens the exact-amount scene", () => {
  const result = createClientRechargeOrder(
    createPrototypeState(),
    createTelegramClientState(),
    100,
    "2026-07-30T08:25:40Z",
  );

  assert.equal(result.client.scene, "RECHARGE_ORDER");
  assert.equal(result.client.activeRechargeOrderId, result.order.id);
  assert.equal(result.order.payableAmount, 100.01);
});

test("recharge adapters preserve the rental-order return target", () => {
  const client = navigateClientScene(
    { ...createTelegramClientState(), scene: "ORDER_PENDING" },
    "RECHARGE",
    "余额充值",
  );
  const created = createClientRechargeOrder(
    createPrototypeState(),
    client,
    50,
    "2026-07-30T08:25:40Z",
  );
  const detected = detectClientRechargeOrder(
    created.business,
    created.client,
    created.order.payableAmount,
    "0xclient-recharge-test",
    "2026-07-30T08:26:00Z",
  );
  const confirmed = confirmClientRechargeOrder(
    detected.business,
    detected.client,
    "2026-07-30T08:26:10Z",
  );

  assert.equal(confirmed.order.status, "SUCCESS");
  assert.equal(confirmed.order.fromAddress, "TUserDemoFromAddress88800001");
  assert.equal(confirmed.client.scene, "RECHARGE_RESULT");
  assert.equal(confirmed.client.activeRechargeOrderId, created.order.id);
  assert.equal(confirmed.client.rechargeReturnScene, "ORDER_PENDING");
});

test("cancelling a recharge order opens a result without losing its reference", () => {
  const created = createClientRechargeOrder(
    createPrototypeState(),
    createTelegramClientState(),
    200,
    "2026-07-30T08:25:40Z",
  );
  const cancelled = cancelClientRechargeOrder(
    created.business,
    created.client,
    "2026-07-30T08:26:00Z",
  );

  assert.equal(cancelled.order.status, "CANCELLED");
  assert.equal(cancelled.client.scene, "RECHARGE_RESULT");
  assert.equal(cancelled.client.activeRechargeOrderId, created.order.id);
});

test("refreshing an expired recharge order restores its result scene", () => {
  const created = createClientRechargeOrder(
    createPrototypeState(),
    createTelegramClientState(),
    500,
    "2026-07-30T08:25:40Z",
  );
  const expired = expireClientRechargeOrders(
    created.business,
    created.client,
    "2026-07-30T08:40:40Z",
  );

  assert.equal(expired.order.status, "EXPIRED");
  assert.equal(expired.client.scene, "RECHARGE_RESULT");
  assert.equal(expired.client.activeRechargeOrderId, created.order.id);
});

test("atomic recharge settlement stops at review when a stale pending order expired", () => {
  const created = createClientRechargeOrder(
    createPrototypeState(),
    createTelegramClientState(),
    100,
    "2026-07-30T08:25:40Z",
  );

  const settled = settleClientRechargeOrder(
    created.business,
    created.client,
    created.order.payableAmount,
    "mock-stale-pending-order",
    "2026-07-30T08:40:40Z",
  );

  assert.equal(settled.order.status, "REVIEW");
  assert.equal(settled.client.scene, "RECHARGE_RESULT");
  assert.equal(getUserById(settled.business, CLIENT_USER_ID).balance, 0);
});
