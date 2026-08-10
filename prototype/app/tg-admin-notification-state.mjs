const ACTIVE_CODE_ORDER_STATUSES = new Set(["PENDING", "PROCESSING"]);

function normalizeText(value, label) {
  const normalized = String(value ?? "").trim();
  if (!normalized) throw new Error(`${label}不能为空`);
  return normalized;
}

function normalizeBoolean(value) {
  return value === true;
}

function nextId(rows) {
  return Math.max(0, ...rows.map((row) => Number(row.id) || 0)) + 1;
}

function findAdmin(business, adminId) {
  const admin = business.tgAdminAccounts.find(
    (row) => row.id === Number(adminId),
  );
  if (!admin) throw new Error("TG管理员不存在");
  return admin;
}

function findNotification(business, notificationId) {
  const notification = business.tgAdminNotifications.find(
    (row) => row.id === Number(notificationId),
  );
  if (!notification) throw new Error("管理员通知不存在");
  return notification;
}

function ownsProcessingOrder(business, adminId) {
  return (business.verificationCodeOrders ?? []).some(
    (order) =>
      order.status === "PROCESSING" &&
      String(order.claimedBy ?? order.handler ?? "") === String(adminId),
  );
}

function requireUniqueIdentity(business, candidate, editingId = null) {
  const duplicateTgUser = business.tgAdminAccounts.some(
    (row) => row.id !== editingId && row.tgUserId === candidate.tgUserId,
  );
  if (duplicateTgUser) throw new Error("TG User ID已绑定");
  const duplicateOperator = business.tgAdminAccounts.some(
    (row) =>
      row.id !== editingId &&
      row.backendOperator === candidate.backendOperator,
  );
  if (duplicateOperator) throw new Error("后台操作员已绑定");
}

function normalizeAccountDraft(draft) {
  return {
    tgUserId: normalizeText(draft?.tgUserId, "TG User ID"),
    username: normalizeText(draft?.username, "TG用户名"),
    displayName: normalizeText(draft?.displayName, "显示名称"),
    backendOperator: normalizeText(draft?.backendOperator, "后台操作员"),
    enabled: normalizeBoolean(draft?.enabled),
    notifyNewOrders: normalizeBoolean(draft?.notifyNewOrders),
  };
}

function requireMutableAccount(business, admin, patch) {
  const disablesAccount =
    (Object.hasOwn(patch, "enabled") && patch.enabled !== true) ||
    (Object.hasOwn(patch, "backendOperator") &&
      String(patch.backendOperator ?? "").trim() !== admin.backendOperator);
  if (disablesAccount && ownsProcessingOrder(business, admin.id)) {
    throw new Error("管理员仍有处理中订单，请先释放订单");
  }
}

export function createTgAdminAccount(businessState, draft, nowIso) {
  const business = structuredClone(businessState);
  business.tgAdminAccounts ??= [];
  business.tgAdminNotifications ??= [];
  const normalized = normalizeAccountDraft(draft);
  requireUniqueIdentity(business, normalized);
  const admin = {
    id: nextId(business.tgAdminAccounts),
    ...normalized,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  business.tgAdminAccounts.push(admin);
  return { business, admin };
}

export function updateTgAdminAccount(
  businessState,
  adminId,
  patch,
  nowIso,
) {
  const business = structuredClone(businessState);
  business.tgAdminAccounts ??= [];
  business.tgAdminNotifications ??= [];
  const admin = findAdmin(business, adminId);
  requireMutableAccount(business, admin, patch ?? {});
  const normalized = normalizeAccountDraft({ ...admin, ...patch });
  requireUniqueIdentity(business, normalized, admin.id);
  Object.assign(admin, normalized, { updatedAt: nowIso });
  return { business, admin };
}

export function removeTgAdminAccount(businessState, adminId) {
  const business = structuredClone(businessState);
  business.tgAdminAccounts ??= [];
  business.tgAdminNotifications ??= [];
  const admin = findAdmin(business, adminId);
  if (ownsProcessingOrder(business, admin.id)) {
    throw new Error("管理员仍有处理中订单，请先释放订单");
  }
  business.tgAdminAccounts = business.tgAdminAccounts.filter(
    (row) => row.id !== admin.id,
  );
  business.tgAdminNotifications = business.tgAdminNotifications.filter(
    (row) => row.adminId !== admin.id,
  );
  return { business };
}

function createNotification(business, orderId, adminId, nowIso) {
  const notification = {
    id: nextId(business.tgAdminNotifications),
    orderId,
    adminId,
    deliveryStatus: "DELIVERED",
    readAt: null,
    deliveredAt: nowIso,
    updatedAt: nowIso,
  };
  business.tgAdminNotifications.push(notification);
  return notification;
}

export function ensureVerificationCodeOrderNotifications(
  businessState,
  orderId,
  nowIso,
) {
  const business = structuredClone(businessState);
  business.tgAdminAccounts ??= [];
  business.tgAdminNotifications ??= [];
  const order = (business.verificationCodeOrders ?? []).find(
    (row) => row.id === Number(orderId),
  );
  if (!order) throw new Error("收码订单不存在");
  const created = [];
  for (const admin of business.tgAdminAccounts) {
    if (!admin.enabled || !admin.notifyNewOrders) continue;
    const exists = business.tgAdminNotifications.some(
      (row) => row.orderId === order.id && row.adminId === admin.id,
    );
    if (!exists) {
      created.push(createNotification(business, order.id, admin.id, nowIso));
    }
  }
  return { business, created };
}

export function backfillActiveNotificationsForAdmin(
  businessState,
  adminId,
  nowIso,
) {
  const business = structuredClone(businessState);
  business.tgAdminAccounts ??= [];
  business.tgAdminNotifications ??= [];
  const admin = findAdmin(business, adminId);
  if (!admin.enabled || !admin.notifyNewOrders) {
    return { business, created: [] };
  }
  const created = [];
  for (const order of business.verificationCodeOrders ?? []) {
    if (!ACTIVE_CODE_ORDER_STATUSES.has(order.status)) continue;
    const exists = business.tgAdminNotifications.some(
      (row) => row.orderId === order.id && row.adminId === admin.id,
    );
    if (!exists) {
      created.push(createNotification(business, order.id, admin.id, nowIso));
    }
  }
  return { business, created };
}

export function markTgAdminNotificationRead(
  businessState,
  notificationId,
  nowIso,
) {
  const business = structuredClone(businessState);
  business.tgAdminNotifications ??= [];
  const notification = findNotification(business, notificationId);
  if (notification.readAt === null) notification.readAt = nowIso;
  notification.updatedAt = nowIso;
  return { business, notification };
}

export function retryTgAdminNotification(
  businessState,
  notificationId,
  nowIso,
) {
  const business = structuredClone(businessState);
  business.tgAdminNotifications ??= [];
  const notification = findNotification(business, notificationId);
  if (notification.deliveryStatus === "FAILED") {
    notification.deliveryStatus = "DELIVERED";
    notification.deliveredAt = nowIso;
    notification.updatedAt = nowIso;
  }
  return { business, notification };
}

export function getTgAdminInbox(businessState, adminId) {
  const numericAdminId = Number(adminId);
  return (businessState.tgAdminNotifications ?? [])
    .filter((row) => row.adminId === numericAdminId)
    .map((notification) => ({
      notification,
      order: (businessState.verificationCodeOrders ?? []).find(
        (row) => row.id === notification.orderId,
      ) ?? null,
    }))
    .filter((item) => item.order !== null)
    .sort(
      (left, right) =>
        Date.parse(right.order.requestedAt) -
          Date.parse(left.order.requestedAt) ||
        right.notification.id - left.notification.id,
    );
}
