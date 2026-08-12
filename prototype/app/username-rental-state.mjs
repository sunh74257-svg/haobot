const DAY_MS = 86_400_000;
const PROFILE_WINDOW_MS = 30 * 60_000;
const ACTIVE_ADMIN_NOTIFICATION_TYPES = new Set([
  "PAID_WAITING_PROFILE",
  "PROFILE_SUBMITTED",
  "EXPIRING_SOON",
  "UNBIND_REQUIRED",
]);

export function createUsernameRentalFixtures() {
  const usernameProducts = [
    [1, "@app0", "FOUR_CHAR", 5, "AVAILABLE", null, null, null, null, 7, 4900],
    [2, "@hongse", "OG", 10, "RENTED", "vast_0427", 503, "2026-07-18T08:00:00.000Z", "2026-08-17T08:00:00.000Z", 4, 3600],
    [3, "@mint", "FOUR_CHAR", 15, "WAITING_BIND", "telegram_demo", 501, null, null, 3, 2100],
    [4, "@orbit", "OG", 20, "PROCESSING", "Luna_711", 502, null, null, 5, 6200],
    [5, "@nova", "FOUR_CHAR", 25, "UNBIND_REQUIRED", "gy_user18", 504, "2026-06-30T08:00:00.000Z", "2026-07-30T08:00:00.000Z", 8, 5600],
    [6, "@alpha", "OG", 30, "DISABLED", null, null, null, null, 2, 1800],
    [7, "@wave", "FOUR_CHAR", 35, "LOCKED", "jacky_998", 505, null, null, 1, 700],
    [8, "@legend", "OG", 40, "AVAILABLE", null, null, null, null, 6, 8400],
  ].map(([id, username, category, priority, status, currentUser, orderId, startedAt, endsAt, rentalCount, revenue]) => ({
    id, username, category, priority, status, currentUser, orderId, startedAt, endsAt, rentalCount, revenue,
    enabled: status !== "DISABLED",
    createdAt: `2026-07-${String(Number(id) + 10).padStart(2, "0")}T08:00:00.000Z`,
  }));
  const usernamePackages = [
    { id: 1, name: "30天用户名租赁", durationDays: 30, basePrice: 700, scopeType: "ALL", usernameIds: [], excludedUsernameIds: [], autoMatchNewUsernames: true, enabled: true, sort: 1 },
    { id: 2, name: "60天用户名租赁", durationDays: 60, basePrice: 1400, scopeType: "ALL", usernameIds: [], excludedUsernameIds: [], autoMatchNewUsernames: true, enabled: true, sort: 2 },
    { id: 3, name: "90天用户名租赁", durationDays: 90, basePrice: 2100, scopeType: "SELECTED", usernameIds: [1, 2, 4, 8], excludedUsernameIds: [], autoMatchNewUsernames: false, enabled: true, sort: 3 },
  ];
  const baseOrder = {
    userId: "TG88800001", userName: "telegram_demo", usernameId: 3, usernameSnapshot: "@mint", packageId: 1,
    packageNameSnapshot: "30天用户名租赁", durationDays: 30, payableAmount: 700, paidAmount: 700, paymentMethod: "BALANCE", paymentStatus: "PAID",
    paymentDueAt: "2026-07-30T08:10:00.000Z", profileDueAt: "2026-07-30T08:31:00.000Z", targetType: "CHANNEL",
    targetName: "Haobot 产品频道", targetReference: "@haobot_product", adminAdded: true, userNote: "绑定后请通知我",
    claimedBy: null, processingAt: null, operatorNote: null, failureReason: null, paidAt: "2026-07-30T08:01:00.000Z",
    profileSubmittedAt: "2026-07-30T08:02:00.000Z", startedAt: null, endsAt: null, completedAt: null,
    createdAt: "2026-07-30T08:00:00.000Z", timeline: [],
  };
  const usernameRentalOrders = [
    { ...baseOrder, id: 501, orderNo: "GYUSER2026073000000501", status: "WAITING_BIND" },
    { ...baseOrder, id: 502, orderNo: "GYUSER2026073000000502", usernameId: 4, usernameSnapshot: "@orbit", userId: "TG55733289", userName: "Luna_711", targetType: "GROUP", targetName: "Luna 社群", targetReference: "-100887766", status: "PROCESSING", claimedBy: "1", processingAt: "2026-07-30T08:04:00.000Z" },
    { ...baseOrder, id: 503, orderNo: "GYUSER2026071800000503", usernameId: 2, usernameSnapshot: "@hongse", userId: "TG82075421", userName: "vast_0427", status: "RENTING", operatorNote: "已完成频道绑定", startedAt: "2026-07-18T08:00:00.000Z", endsAt: "2026-08-17T08:00:00.000Z" },
    { ...baseOrder, id: 504, orderNo: "GYUSER2026063000000504", usernameId: 5, usernameSnapshot: "@nova", userId: "TG51714866", userName: "gy_user18", status: "UNBIND_REQUIRED", operatorNote: "已完成群组绑定", startedAt: "2026-06-30T08:00:00.000Z", endsAt: "2026-07-30T08:00:00.000Z", targetType: "GROUP", targetName: "Nova 群组", targetReference: "-100556677" },
    { ...baseOrder, id: 505, orderNo: "GYUSER2026073000000505", usernameId: 7, usernameSnapshot: "@wave", userId: "TG82019818", userName: "jacky_998", status: "WAITING_PROFILE", targetType: null, targetName: null, targetReference: null, adminAdded: false, userNote: null, profileSubmittedAt: null },
    { ...baseOrder, id: 506, orderNo: "GYUSER2026072900000506", usernameId: 8, usernameSnapshot: "@legend", userId: "TG53349516", userName: "telegram_8892", status: "MANUAL_REVIEW", targetType: null, targetName: null, targetReference: null, adminAdded: false, userNote: null, profileSubmittedAt: null },
  ];
  const usernameAdminNotifications = [
    { id: 1, orderId: 501, adminId: 1, type: "PROFILE_SUBMITTED", deliveryStatus: "DELIVERED", readAt: null, deliveredAt: "2026-07-30T08:02:00.000Z", updatedAt: "2026-07-30T08:02:00.000Z" },
    { id: 2, orderId: 501, adminId: 2, type: "PROFILE_SUBMITTED", deliveryStatus: "DELIVERED", readAt: null, deliveredAt: "2026-07-30T08:02:00.000Z", updatedAt: "2026-07-30T08:02:00.000Z" },
    { id: 3, orderId: 502, adminId: 1, type: "PROFILE_SUBMITTED", deliveryStatus: "DELIVERED", readAt: "2026-07-30T08:04:00.000Z", deliveredAt: "2026-07-30T08:02:00.000Z", updatedAt: "2026-07-30T08:04:00.000Z" },
    { id: 4, orderId: 504, adminId: 1, type: "UNBIND_REQUIRED", deliveryStatus: "DELIVERED", readAt: null, deliveredAt: "2026-07-30T08:25:40.000Z", updatedAt: "2026-07-30T08:25:40.000Z" },
  ];
  return { usernameProducts, usernamePackages, usernameRentalOrders, usernameAdminNotifications };
}

export function getUsernameAdminInbox(businessState, adminId) {
  const newestByOrder = new Set();
  return (businessState.usernameAdminNotifications ?? [])
    .filter((row) => row.adminId === Number(adminId))
    .sort((a, b) => Date.parse(b.deliveredAt) - Date.parse(a.deliveredAt) || b.id - a.id)
    .filter((notification) => {
      if (newestByOrder.has(notification.orderId)) return false;
      newestByOrder.add(notification.orderId);
      return true;
    })
    .map((notification) => ({ notification, order: (businessState.usernameRentalOrders ?? []).find((order) => order.id === notification.orderId) ?? null }))
    .filter((item) => item.order)
    .sort((a, b) => Date.parse(b.notification.deliveredAt) - Date.parse(a.notification.deliveredAt) || b.notification.id - a.notification.id);
}

function clone(state) {
  return structuredClone(state);
}

function nextId(rows) {
  return Math.max(0, ...(rows ?? []).map((row) => Number(row.id) || 0)) + 1;
}

function requireOrder(state, orderId) {
  const order = (state.usernameRentalOrders ?? []).find((row) => row.id === Number(orderId));
  if (!order) throw new Error("用户名订单不存在");
  return order;
}

function requireProduct(state, usernameId) {
  const product = (state.usernameProducts ?? []).find((row) => row.id === Number(usernameId));
  if (!product) throw new Error("用户名商品不存在");
  return product;
}

function requirePackage(state, packageId) {
  const item = (state.usernamePackages ?? []).find((row) => row.id === Number(packageId));
  if (!item) throw new Error("用户名套餐不存在");
  return item;
}

function appendTimeline(order, event, adminId, source, note, createdAt) {
  order.timeline ??= [];
  order.timeline.push({
    id: nextId(order.timeline),
    event,
    adminId: adminId == null ? null : Number(adminId),
    source,
    note: note?.trim() || null,
    createdAt,
  });
}

function ensureNotifications(state, orderId, type, nowIso) {
  if (!ACTIVE_ADMIN_NOTIFICATION_TYPES.has(type)) throw new Error("用户名通知类型不正确");
  state.usernameAdminNotifications ??= [];
  for (const admin of state.tgAdminAccounts ?? []) {
    if (!admin.enabled || !admin.notifyNewOrders) continue;
    const exists = state.usernameAdminNotifications.some(
      (row) => row.orderId === orderId && row.adminId === admin.id && row.type === type,
    );
    if (exists) continue;
    state.usernameAdminNotifications.push({
      id: nextId(state.usernameAdminNotifications),
      orderId,
      adminId: admin.id,
      type,
      deliveryStatus: "DELIVERED",
      readAt: null,
      deliveredAt: nowIso,
      updatedAt: nowIso,
    });
  }
}

function ensureEligiblePackage(packageItem, usernameId) {
  if (!packageItem.enabled) return false;
  if (packageItem.scopeType === "SELECTED") return packageItem.usernameIds.includes(usernameId);
  return !(packageItem.excludedUsernameIds ?? []).includes(usernameId);
}

export function getUsernameAutoMatchPackageIds(packages) {
  return [...packages]
    .filter((item) => item.enabled && item.autoMatchNewUsernames)
    .sort((a, b) => a.sort - b.sort || a.id - b.id)
    .map((item) => item.id);
}

export function applyUsernamePackageSelection(packages, usernameId, selectedPackageIds) {
  const selected = new Set(selectedPackageIds.map(Number));
  return packages.map((item) => {
    if (item.scopeType === "SELECTED") {
      const usernameIds = new Set(item.usernameIds ?? []);
      if (selected.has(item.id)) usernameIds.add(usernameId);
      else usernameIds.delete(usernameId);
      return { ...item, usernameIds: [...usernameIds].sort((a, b) => a - b) };
    }
    const excluded = new Set(item.excludedUsernameIds ?? []);
    if (selected.has(item.id)) excluded.delete(usernameId);
    else excluded.add(usernameId);
    return { ...item, excludedUsernameIds: [...excluded].sort((a, b) => a - b) };
  });
}

export function createUsernameRentalOrder(businessState, draft) {
  const business = clone(businessState);
  business.usernameRentalOrders ??= [];
  business.usernameAdminNotifications ??= [];
  const product = requireProduct(business, draft.usernameId);
  const packageItem = requirePackage(business, draft.packageId);
  if (!product.enabled || product.status !== "AVAILABLE") throw new Error("用户名当前不可租");
  if (!ensureEligiblePackage(packageItem, product.id)) throw new Error("套餐不适用于该用户名");
  const nowIso = draft.nowIso ?? business.now;
  const id = nextId(business.usernameRentalOrders);
  const order = {
    id,
    orderNo: `GYUSER${nowIso.slice(0, 10).replaceAll("-", "")}${String(id).padStart(8, "0")}`,
    userId: String(draft.userId),
    userName: String(draft.userName),
    usernameId: product.id,
    usernameSnapshot: product.username,
    packageId: packageItem.id,
    packageNameSnapshot: packageItem.name,
    durationDays: packageItem.durationDays,
    payableAmount: packageItem.basePrice,
    paidAmount: 0,
    paymentMethod: null,
    paymentStatus: "UNPAID",
    status: "PENDING_PAYMENT",
    paymentDueAt: new Date(Date.parse(nowIso) + 10 * 60_000).toISOString(),
    profileDueAt: null,
    targetType: null,
    targetName: null,
    targetReference: null,
    adminAdded: false,
    userNote: null,
    claimedBy: null,
    processingAt: null,
    operatorNote: null,
    failureReason: null,
    paidAt: null,
    profileSubmittedAt: null,
    startedAt: null,
    endsAt: null,
    completedAt: null,
    createdAt: nowIso,
    timeline: [],
  };
  appendTimeline(order, "CREATED", null, "CUSTOMER_BOT", "用户名已锁定10分钟", nowIso);
  business.usernameRentalOrders.push(order);
  Object.assign(product, { status: "LOCKED", currentUser: order.userName, orderId: order.id });
  return { business, order };
}

export function payUsernameRentalOrder(businessState, orderId, paymentMethod, nowIso) {
  const business = clone(businessState);
  const order = requireOrder(business, orderId);
  if (order.status !== "PENDING_PAYMENT") throw new Error("当前订单不可支付");
  if (Date.parse(order.paymentDueAt) <= Date.parse(nowIso)) throw new Error("支付订单已超时");
  order.paymentMethod = paymentMethod;
  order.paymentStatus = "PAID";
  order.paidAmount = order.payableAmount;
  order.paidAt = nowIso;
  order.profileDueAt = new Date(Date.parse(nowIso) + PROFILE_WINDOW_MS).toISOString();
  order.status = "WAITING_PROFILE";
  appendTimeline(order, "PAID", null, "CUSTOMER_BOT", "支付成功，等待提交频道或群组资料", nowIso);
  ensureNotifications(business, order.id, "PAID_WAITING_PROFILE", nowIso);
  return { business, order };
}

export function submitUsernameTargetProfile(businessState, orderId, draft) {
  const business = clone(businessState);
  const order = requireOrder(business, orderId);
  if (!['WAITING_PROFILE', 'MANUAL_REVIEW'].includes(order.status)) throw new Error("当前订单不可提交资料");
  if (!['CHANNEL', 'GROUP'].includes(draft.targetType)) throw new Error("请选择频道或群组");
  if (!draft.targetName?.trim()) throw new Error("请填写频道或群组名称");
  if (!draft.targetReference?.trim()) throw new Error("请填写链接或 Chat ID");
  if (!draft.adminAdded) throw new Error("请先添加指定管理员并确认");
  const nowIso = draft.nowIso ?? business.now;
  Object.assign(order, {
    targetType: draft.targetType,
    targetName: draft.targetName.trim(),
    targetReference: draft.targetReference.trim(),
    adminAdded: true,
    userNote: draft.note?.trim() || null,
    profileSubmittedAt: nowIso,
    status: "WAITING_BIND",
  });
  const product = requireProduct(business, order.usernameId);
  product.status = "WAITING_BIND";
  appendTimeline(order, "PROFILE_SUBMITTED", null, "CUSTOMER_BOT", order.userNote, nowIso);
  ensureNotifications(business, order.id, "PROFILE_SUBMITTED", nowIso);
  return { business, order };
}

export function claimUsernameDeliveryOrder(businessState, orderId, adminId, nowIso, source) {
  const business = clone(businessState);
  const order = requireOrder(business, orderId);
  if (order.status === "PROCESSING" && String(order.claimedBy) === String(adminId)) return { business, order };
  if (order.status !== "WAITING_BIND") throw new Error("当前订单不可领取");
  order.status = "PROCESSING";
  order.claimedBy = String(adminId);
  order.processingAt = nowIso;
  appendTimeline(order, "CLAIMED", adminId, source, "领取用户名绑定订单", nowIso);
  return { business, order };
}

function requireOwner(order, adminId) {
  if (String(order.claimedBy) !== String(adminId)) throw new Error("仅领取人可以处理订单");
}

export function completeUsernameBinding(businessState, orderId, adminId, note, nowIso, source) {
  const business = clone(businessState);
  const order = requireOrder(business, orderId);
  if (order.status === "RENTING") return { business, order };
  if (order.status !== "PROCESSING") throw new Error("当前订单不可完成绑定");
  requireOwner(order, adminId);
  if (!note?.trim()) throw new Error("请填写处理备注");
  order.status = "RENTING";
  order.operatorNote = note.trim();
  order.startedAt = nowIso;
  order.endsAt = new Date(Date.parse(nowIso) + order.durationDays * DAY_MS).toISOString();
  const product = requireProduct(business, order.usernameId);
  Object.assign(product, {
    status: "RENTED",
    currentUser: order.userName,
    orderId: order.id,
    startedAt: order.startedAt,
    endsAt: order.endsAt,
    rentalCount: (product.rentalCount ?? 0) + 1,
    revenue: (product.revenue ?? 0) + order.paidAmount,
  });
  appendTimeline(order, "BOUND", adminId, source, order.operatorNote, nowIso);
  return { business, order };
}

export function failUsernameBinding(businessState, orderId, adminId, reason, nowIso, source) {
  const business = clone(businessState);
  const order = requireOrder(business, orderId);
  if (order.status !== "PROCESSING") throw new Error("当前订单不可标记失败");
  requireOwner(order, adminId);
  if (!reason?.trim()) throw new Error("请填写失败原因");
  order.status = "MANUAL_REVIEW";
  order.failureReason = reason.trim();
  appendTimeline(order, "FAILED", adminId, source, order.failureReason, nowIso);
  return { business, order };
}

export function synchronizeUsernameRentals(businessState, nowIso) {
  const business = clone(businessState);
  for (const order of business.usernameRentalOrders ?? []) {
    const product = requireProduct(business, order.usernameId);
    if (order.status === "PENDING_PAYMENT" && Date.parse(order.paymentDueAt) <= Date.parse(nowIso)) {
      order.status = "CANCELLED";
      product.status = "AVAILABLE";
      product.currentUser = null;
      product.orderId = null;
      appendTimeline(order, "CANCELLED", null, "SYSTEM", "支付超时自动取消", nowIso);
    } else if (order.status === "WAITING_PROFILE" && Date.parse(order.profileDueAt) <= Date.parse(nowIso)) {
      order.status = "MANUAL_REVIEW";
      product.status = "WAITING_BIND";
      appendTimeline(order, "PROFILE_OVERDUE", null, "SYSTEM", "资料提交超时，转人工处理", nowIso);
    } else if (order.status === "RENTING" && Date.parse(order.endsAt) <= Date.parse(nowIso)) {
      order.status = "UNBIND_REQUIRED";
      product.status = "UNBIND_REQUIRED";
      appendTimeline(order, "UNBIND_REQUIRED", null, "SYSTEM", "租期已到，等待人工解绑", nowIso);
      ensureNotifications(business, order.id, "UNBIND_REQUIRED", nowIso);
    } else if (order.status === "RENTING" && Date.parse(order.endsAt) - Date.parse(nowIso) <= 3 * DAY_MS) {
      ensureNotifications(business, order.id, "EXPIRING_SOON", nowIso);
    }
  }
  business.now = nowIso;
  return business;
}

export function completeUsernameUnbinding(businessState, orderId, adminId, note, nowIso, source) {
  const business = clone(businessState);
  const order = requireOrder(business, orderId);
  if (order.status === "COMPLETED") return { business, order };
  if (order.status !== "UNBIND_REQUIRED") throw new Error("当前订单不可完成解绑");
  if (!note?.trim()) throw new Error("请填写处理备注");
  order.status = "COMPLETED";
  order.completedAt = nowIso;
  order.operatorNote = note.trim();
  const product = requireProduct(business, order.usernameId);
  Object.assign(product, { status: "AVAILABLE", currentUser: null, orderId: null, startedAt: null, endsAt: null });
  appendTimeline(order, "UNBOUND", adminId, source, order.operatorNote, nowIso);
  return { business, order };
}
