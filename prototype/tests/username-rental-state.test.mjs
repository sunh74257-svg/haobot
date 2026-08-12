import assert from "node:assert/strict";
import test from "node:test";

import {
  applyUsernamePackageSelection,
  claimUsernameDeliveryOrder,
  completeUsernameBinding,
  completeUsernameUnbinding,
  createUsernameRentalOrder,
  getUsernameAdminInbox,
  getUsernameAutoMatchPackageIds,
  payUsernameRentalOrder,
  submitUsernameTargetProfile,
  synchronizeUsernameRentals,
} from "../app/username-rental-state.mjs";

const NOW = "2026-08-12T08:00:00.000Z";

function fixture() {
  return {
    now: NOW,
    tgAdminAccounts: [
      { id: 1, enabled: true, notifyNewOrders: true, username: "vast_admin" },
      { id: 2, enabled: true, notifyNewOrders: true, username: "luna_ops" },
      { id: 3, enabled: false, notifyNewOrders: true, username: "off_ops" },
    ],
    usernameProducts: [
      { id: 1, username: "@app0", category: "FOUR_CHAR", priority: 10, status: "AVAILABLE", enabled: true, currentUser: null, orderId: null, startedAt: null, endsAt: null, rentalCount: 0, revenue: 0, createdAt: NOW },
      { id: 2, username: "@hongse", category: "OG", priority: 20, status: "AVAILABLE", enabled: true, currentUser: null, orderId: null, startedAt: null, endsAt: null, rentalCount: 0, revenue: 0, createdAt: NOW },
    ],
    usernamePackages: [
      { id: 11, name: "30天用户名租赁", durationDays: 30, basePrice: 700, scopeType: "ALL", usernameIds: [], excludedUsernameIds: [], autoMatchNewUsernames: true, enabled: true, sort: 1 },
      { id: 12, name: "60天用户名租赁", durationDays: 60, basePrice: 1400, scopeType: "SELECTED", usernameIds: [1], excludedUsernameIds: [], autoMatchNewUsernames: false, enabled: true, sort: 2 },
      { id: 13, name: "停用套餐", durationDays: 90, basePrice: 2100, scopeType: "ALL", usernameIds: [], excludedUsernameIds: [], autoMatchNewUsernames: true, enabled: false, sort: 3 },
    ],
    usernameRentalOrders: [],
    usernameAdminNotifications: [],
  };
}

test("username order flows from payment through profile and manual binding", () => {
  let state = fixture();
  const created = createUsernameRentalOrder(state, {
    usernameId: 1,
    packageId: 11,
    userId: "TG88800001",
    userName: "telegram_demo",
    nowIso: NOW,
  });
  state = created.business;
  assert.equal(created.order.status, "PENDING_PAYMENT");
  assert.equal(state.usernameProducts[0].status, "LOCKED");
  assert.equal(created.order.payableAmount, 700);

  const paid = payUsernameRentalOrder(state, created.order.id, "BALANCE", "2026-08-12T08:01:00.000Z");
  state = paid.business;
  assert.equal(paid.order.status, "WAITING_PROFILE");
  assert.equal(paid.order.profileDueAt, "2026-08-12T08:31:00.000Z");
  assert.deepEqual(state.usernameAdminNotifications.map((row) => [row.adminId, row.type]), [
    [1, "PAID_WAITING_PROFILE"],
    [2, "PAID_WAITING_PROFILE"],
  ]);

  assert.throws(() => submitUsernameTargetProfile(state, created.order.id, {
    targetType: "CHANNEL",
    targetName: "产品演示频道",
    targetReference: "@haobot_demo",
    adminAdded: false,
    note: "",
    nowIso: "2026-08-12T08:02:00.000Z",
  }), /请先添加指定管理员/);

  const submitted = submitUsernameTargetProfile(state, created.order.id, {
    targetType: "CHANNEL",
    targetName: "产品演示频道",
    targetReference: "@haobot_demo",
    adminAdded: true,
    note: "绑定后请通知我",
    nowIso: "2026-08-12T08:02:00.000Z",
  });
  state = submitted.business;
  assert.equal(submitted.order.status, "WAITING_BIND");
  assert.equal(state.usernameProducts[0].status, "WAITING_BIND");
  assert.equal(state.usernameAdminNotifications.filter((row) => row.type === "PROFILE_SUBMITTED").length, 2);
  const adminInbox = getUsernameAdminInbox(state, 1);
  assert.equal(adminInbox.filter((item) => item.order.id === created.order.id).length, 1);
  assert.equal(adminInbox.find((item) => item.order.id === created.order.id)?.notification.type, "PROFILE_SUBMITTED");

  const claimed = claimUsernameDeliveryOrder(state, created.order.id, 1, "2026-08-12T08:03:00.000Z", "WEB_ADMIN");
  state = claimed.business;
  assert.equal(claimed.order.status, "PROCESSING");
  assert.equal(claimed.order.claimedBy, "1");
  assert.throws(() => completeUsernameBinding(state, created.order.id, 2, "已绑定", "2026-08-12T08:04:00.000Z", "TG_ADMIN_BOT"), /仅领取人/);

  const completed = completeUsernameBinding(state, created.order.id, 1, "已绑定至目标频道", "2026-08-12T08:04:00.000Z", "TG_ADMIN_BOT");
  assert.equal(completed.order.status, "RENTING");
  assert.equal(completed.order.endsAt, "2026-09-11T08:04:00.000Z");
  assert.equal(completed.business.usernameProducts[0].status, "RENTED");
  assert.equal(completed.business.usernameProducts[0].currentUser, "telegram_demo");
});

test("overdue profile becomes manual handling without releasing the paid username", () => {
  let state = fixture();
  const created = createUsernameRentalOrder(state, { usernameId: 1, packageId: 11, userId: "TG88800001", userName: "telegram_demo", nowIso: NOW });
  state = payUsernameRentalOrder(created.business, created.order.id, "BALANCE", NOW).business;
  const synchronized = synchronizeUsernameRentals(state, "2026-08-12T08:31:00.000Z");
  assert.equal(synchronized.usernameRentalOrders[0].status, "MANUAL_REVIEW");
  assert.equal(synchronized.usernameProducts[0].status, "WAITING_BIND");
  assert.equal(synchronized.usernameRentalOrders[0].paymentStatus, "PAID");
});

test("expired rental requires and completes manual unbinding", () => {
  let state = fixture();
  const created = createUsernameRentalOrder(state, { usernameId: 1, packageId: 11, userId: "TG88800001", userName: "telegram_demo", nowIso: NOW });
  state = payUsernameRentalOrder(created.business, created.order.id, "BALANCE", NOW).business;
  state = submitUsernameTargetProfile(state, created.order.id, { targetType: "GROUP", targetName: "演示群", targetReference: "-100888001", adminAdded: true, note: "", nowIso: NOW }).business;
  state = claimUsernameDeliveryOrder(state, created.order.id, 1, NOW, "WEB_ADMIN").business;
  state = completeUsernameBinding(state, created.order.id, 1, "绑定完成", NOW, "WEB_ADMIN").business;
  const due = synchronizeUsernameRentals(state, "2026-09-11T08:00:00.000Z");
  assert.equal(due.usernameRentalOrders[0].status, "UNBIND_REQUIRED");
  assert.equal(due.usernameProducts[0].status, "UNBIND_REQUIRED");
  assert.equal(due.usernameAdminNotifications.filter((row) => row.type === "UNBIND_REQUIRED").length, 2);
  assert.throws(() => completeUsernameUnbinding(due, created.order.id, 1, "", "2026-09-11T08:01:00.000Z", "WEB_ADMIN"), /处理备注/);
  const unbound = completeUsernameUnbinding(due, created.order.id, 1, "已人工解绑", "2026-09-11T08:01:00.000Z", "WEB_ADMIN");
  assert.equal(unbound.order.status, "COMPLETED");
  assert.equal(unbound.business.usernameProducts[0].status, "AVAILABLE");
  assert.equal(unbound.business.usernameProducts[0].currentUser, null);
});

test("username package assignment and auto matching are explicit", () => {
  const state = fixture();
  assert.deepEqual(getUsernameAutoMatchPackageIds(state.usernamePackages), [11]);
  const packages = applyUsernamePackageSelection(state.usernamePackages, 2, [12]);
  assert.deepEqual(packages.find((row) => row.id === 11).excludedUsernameIds, [2]);
  assert.deepEqual(packages.find((row) => row.id === 12).usernameIds, [1, 2]);
});
