import assert from "node:assert/strict";
import test from "node:test";

import {
  backfillActiveNotificationsForAdmin,
  createTgAdminAccount,
  ensureVerificationCodeOrderNotifications,
  getTgAdminInbox,
  markTgAdminNotificationRead,
  removeTgAdminAccount,
  retryTgAdminNotification,
  updateTgAdminAccount,
} from "../app/tg-admin-notification-state.mjs";

const NOW = "2026-07-30T08:25:40.000Z";

function admin(overrides = {}) {
  return {
    id: 1,
    tgUserId: "90010001",
    username: "vast_admin",
    displayName: "Vast",
    backendOperator: "vast",
    enabled: true,
    notifyNewOrders: true,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

function codeOrder(overrides = {}) {
  return {
    id: 201,
    requestNo: "GYCODE20260730082400201",
    rentalId: 101,
    numberId: 1,
    userId: "TG82075421",
    userName: "vast_0427",
    status: "PENDING",
    requestedAt: "2026-07-30T08:24:00.000Z",
    expiresAt: "2026-07-30T08:29:00.000Z",
    handler: null,
    claimedBy: null,
    processingAt: null,
    completedAt: null,
    failedAt: null,
    verificationCode: null,
    maskedCode: null,
    failureReason: null,
    timeline: [],
    ...overrides,
  };
}

function state(overrides = {}) {
  return {
    now: NOW,
    tgAdminAccounts: [
      admin(),
      admin({
        id: 2,
        tgUserId: "90010002",
        username: "luna_ops",
        displayName: "Luna",
        backendOperator: "luna",
      }),
      admin({
        id: 3,
        tgUserId: "90010003",
        username: "quiet_ops",
        displayName: "Quiet",
        backendOperator: "quiet",
        notifyNewOrders: false,
      }),
      admin({
        id: 4,
        tgUserId: "90010004",
        username: "disabled_ops",
        displayName: "Disabled",
        backendOperator: "disabled",
        enabled: false,
      }),
    ],
    tgAdminNotifications: [],
    verificationCodeOrders: [
      codeOrder(),
      codeOrder({
        id: 202,
        requestNo: "GYCODE20260730082000202",
        status: "COMPLETED",
        completedAt: "2026-07-30T08:22:00.000Z",
        verificationCode: "783921",
        maskedCode: "78•••1",
      }),
    ],
    ...overrides,
  };
}

test("creates normalized administrators and rejects duplicate identities", () => {
  const base = state({ tgAdminAccounts: [], verificationCodeOrders: [] });
  const created = createTgAdminAccount(base, {
    tgUserId: " 90010001 ",
    username: " vast_admin ",
    displayName: " Vast ",
    backendOperator: " vast ",
    enabled: true,
    notifyNewOrders: true,
  }, NOW);

  assert.deepEqual(
    {
      id: created.admin.id,
      tgUserId: created.admin.tgUserId,
      username: created.admin.username,
      displayName: created.admin.displayName,
      backendOperator: created.admin.backendOperator,
    },
    {
      id: 1,
      tgUserId: "90010001",
      username: "vast_admin",
      displayName: "Vast",
      backendOperator: "vast",
    },
  );
  assert.equal(base.tgAdminAccounts.length, 0);
  assert.throws(
    () => createTgAdminAccount(created.business, {
      tgUserId: "90010001",
      username: "duplicate",
      displayName: "Duplicate",
      backendOperator: "other",
      enabled: true,
      notifyNewOrders: true,
    }, NOW),
    /TG User ID/,
  );
  assert.throws(
    () => createTgAdminAccount(created.business, {
      tgUserId: "90010002",
      username: "duplicate",
      displayName: "Duplicate",
      backendOperator: "vast",
      enabled: true,
      notifyNewOrders: true,
    }, NOW),
    /后台操作员/,
  );
});

test("prevents disabling or removing an administrator who owns processing work", () => {
  const base = state({
    verificationCodeOrders: [codeOrder({
      status: "PROCESSING",
      handler: "1",
      claimedBy: "1",
      processingAt: NOW,
    })],
  });

  assert.throws(
    () => updateTgAdminAccount(base, 1, { enabled: false }, NOW),
    /请先释放订单/,
  );
  assert.throws(
    () => removeTgAdminAccount(base, 1),
    /请先释放订单/,
  );
  assert.equal(base.tgAdminAccounts.length, 4);
});

test("fans out one notification to each enabled notifying administrator", () => {
  const base = state();
  const first = ensureVerificationCodeOrderNotifications(base, 201, NOW);
  const second = ensureVerificationCodeOrderNotifications(first.business, 201, NOW);

  assert.deepEqual(first.created.map((row) => row.adminId), [1, 2]);
  assert.equal(second.created.length, 0);
  assert.equal(second.business.tgAdminNotifications.length, 2);
  assert.equal(base.tgAdminNotifications.length, 0);
  assert.ok(
    second.business.tgAdminNotifications.every(
      (row) => !("verificationCode" in row) && !("maskedCode" in row),
    ),
  );
});

test("backfills only active orders when notifications are enabled", () => {
  const base = state({
    tgAdminAccounts: [admin({ id: 5, tgUserId: "90010005", backendOperator: "new", notifyNewOrders: false })],
    verificationCodeOrders: [
      codeOrder(),
      codeOrder({ id: 202, status: "PROCESSING", handler: "1", claimedBy: "1", processingAt: NOW }),
      codeOrder({ id: 203, status: "FAILED", failedAt: NOW, failureReason: "上游失败" }),
    ],
  });
  const enabled = updateTgAdminAccount(base, 5, { notifyNewOrders: true }, NOW);
  const result = backfillActiveNotificationsForAdmin(enabled.business, 5, NOW);

  assert.deepEqual(result.created.map((row) => row.orderId), [201, 202]);
  assert.equal(result.business.tgAdminNotifications.length, 2);
});

test("marks notifications read and retries failed delivery without changing orders", () => {
  const base = state({
    tgAdminNotifications: [{
      id: 1,
      orderId: 201,
      adminId: 1,
      deliveryStatus: "FAILED",
      readAt: null,
      deliveredAt: null,
      updatedAt: "2026-07-30T08:24:01.000Z",
    }],
  });
  const retried = retryTgAdminNotification(base, 1, NOW);
  const read = markTgAdminNotificationRead(retried.business, 1, "2026-07-30T08:25:41.000Z");

  assert.equal(retried.notification.deliveryStatus, "DELIVERED");
  assert.equal(retried.notification.deliveredAt, NOW);
  assert.equal(read.notification.readAt, "2026-07-30T08:25:41.000Z");
  assert.deepEqual(read.business.verificationCodeOrders, base.verificationCodeOrders);
  assert.equal(base.tgAdminNotifications[0].deliveryStatus, "FAILED");
});

test("returns a newest-first derived inbox for one administrator", () => {
  const base = state({
    tgAdminNotifications: [
      { id: 1, orderId: 202, adminId: 1, deliveryStatus: "DELIVERED", readAt: null, deliveredAt: "2026-07-30T08:20:01.000Z", updatedAt: "2026-07-30T08:20:01.000Z" },
      { id: 2, orderId: 201, adminId: 1, deliveryStatus: "DELIVERED", readAt: null, deliveredAt: "2026-07-30T08:24:01.000Z", updatedAt: "2026-07-30T08:24:01.000Z" },
      { id: 3, orderId: 201, adminId: 2, deliveryStatus: "DELIVERED", readAt: null, deliveredAt: "2026-07-30T08:24:01.000Z", updatedAt: "2026-07-30T08:24:01.000Z" },
    ],
  });

  assert.deepEqual(
    getTgAdminInbox(base, 1).map((item) => [item.notification.id, item.order.id]),
    [[2, 201], [1, 202]],
  );
});
