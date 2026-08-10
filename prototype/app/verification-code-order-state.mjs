const ACTIVE_ORDER_STATUSES = new Set(["PENDING", "PROCESSING"]);
const ACTIVE_RENTAL_STATUSES = new Set(["ACTIVE", "QUOTA_USED"]);
const ADMIN_SOURCES = new Set(["WEB_ADMIN", "TG_ADMIN_BOT"]);

function compactUtc(value) {
  return new Date(value).toISOString().replace(/\D/g, "").slice(0, 14);
}

function getOrders(state) {
  return state.verificationCodeOrders ?? [];
}

function findOrder(state, orderId) {
  const order = getOrders(state).find((item) => item.id === orderId);
  if (!order) throw new Error("收码订单不存在");
  return order;
}

function requireOperator(operator) {
  const value = typeof operator === "number" ? String(operator) : operator;
  if (typeof value !== "string" || !value.trim()) {
    throw new Error("处理人不能为空");
  }
  return value.trim();
}

function requireSource(source) {
  if (!ADMIN_SOURCES.has(source)) throw new Error("未知处理入口");
  return source;
}

function timelineAdminId(operator) {
  const normalized = requireOperator(operator);
  return /^\d+$/.test(normalized) ? Number(normalized) : normalized;
}

function appendTimeline(order, event, operator, source, createdAt, reason = null) {
  order.timeline ??= [];
  order.timeline.push({
    id: Math.max(0, ...order.timeline.map((row) => Number(row.id) || 0)) + 1,
    event,
    adminId: operator === null ? null : timelineAdminId(operator),
    source,
    reason,
    createdAt,
  });
}

function requireProcessOwner(order, operator) {
  const normalizedOperator = requireOperator(operator);
  if (!ACTIVE_ORDER_STATUSES.has(order.status)) {
    throw new Error("收码订单已结束");
  }
  if (
    order.status !== "PROCESSING" ||
    requireOperator(order.handler) !== normalizedOperator ||
    requireOperator(order.claimedBy ?? order.handler) !== normalizedOperator
  ) {
    throw new Error("其他管理员正在处理该订单");
  }
}

function requireUsableRental(state, rentalId, userId) {
  const rental = state.rentals.find((item) => item.id === rentalId);
  if (!rental || !ACTIVE_RENTAL_STATUSES.has(rental.rentalStatus)) {
    throw new Error("当前租赁不可接收验证码");
  }
  if (rental.userId !== userId) throw new Error("无权操作该租赁");
  if (
    rental.packageMode === "LIMITED" &&
    rental.usedUsageCount >= rental.totalUsageCount
  ) {
    throw new Error("当前套餐收码次数已用完");
  }
  return rental;
}

export function maskVerificationCode(code) {
  if (typeof code !== "string" || !/^\d{5,6}$/.test(code)) {
    throw new Error("验证码必须为5至6位数字");
  }
  return `${code.slice(0, 2)}${"•".repeat(code.length - 3)}${code.at(-1)}`;
}

export function expireVerificationCodeOrders(businessState, nowIso) {
  const business = structuredClone(businessState);
  business.verificationCodeOrders ??= [];
  const now = Date.parse(nowIso);
  for (const order of business.verificationCodeOrders) {
    if (
      ACTIVE_ORDER_STATUSES.has(order.status) &&
      Date.parse(order.expiresAt) <= now
    ) {
      order.status = "EXPIRED";
      appendTimeline(
        order,
        "EXPIRED",
        order.claimedBy ?? order.handler,
        "SYSTEM",
        nowIso,
      );
    }
  }
  return business;
}

export function createVerificationCodeOrder(
  businessState,
  rentalId,
  userId,
  nowIso,
) {
  const business = expireVerificationCodeOrders(businessState, nowIso);
  const rental = requireUsableRental(business, rentalId, userId);
  const existing = business.verificationCodeOrders.find(
    (order) =>
      order.rentalId === rentalId && ACTIVE_ORDER_STATUSES.has(order.status),
  );
  if (existing) return { business, order: existing };

  const id =
    Math.max(
      0,
      ...business.verificationCodeOrders.map(
        (order) => Number(order.id) || 0,
      ),
    ) + 1;
  const order = {
    id,
    requestNo: `GYCODE${compactUtc(nowIso)}${String(id).padStart(4, "0")}`,
    rentalId,
    numberId: rental.numberId,
    userId: rental.userId,
    userName: rental.userName,
    status: "PENDING",
    requestedAt: nowIso,
    expiresAt: new Date(Date.parse(nowIso) + 300_000).toISOString(),
    handler: null,
    claimedBy: null,
    processingAt: null,
    completedAt: null,
    failedAt: null,
    verificationCode: null,
    maskedCode: null,
    failureReason: null,
    timeline: [],
  };
  business.verificationCodeOrders.push(order);
  return { business, order };
}

export function claimVerificationCodeOrder(
  businessState,
  orderId,
  operator,
  nowIso,
  source = "WEB_ADMIN",
) {
  const normalizedOperator = requireOperator(operator);
  const normalizedSource = requireSource(source);
  const business = expireVerificationCodeOrders(businessState, nowIso);
  const order = findOrder(business, orderId);
  if (!ACTIVE_ORDER_STATUSES.has(order.status)) {
    throw new Error("收码订单已结束");
  }
  if (order.status === "PROCESSING") {
    if (requireOperator(order.handler) !== normalizedOperator) {
      throw new Error("其他管理员正在处理该订单");
    }
    return business;
  }
  order.status = "PROCESSING";
  order.handler = normalizedOperator;
  order.claimedBy = normalizedOperator;
  order.processingAt = nowIso;
  appendTimeline(
    order,
    "CLAIMED",
    normalizedOperator,
    normalizedSource,
    nowIso,
  );
  return business;
}

export function completeVerificationCodeOrder(
  businessState,
  orderId,
  operator,
  code,
  nowIso,
  source = "WEB_ADMIN",
) {
  const business = expireVerificationCodeOrders(businessState, nowIso);
  const order = findOrder(business, orderId);
  requireProcessOwner(order, operator);
  const normalizedSource = requireSource(source);
  const maskedCode = maskVerificationCode(code);
  const rental = requireUsableRental(
    business,
    order.rentalId,
    order.userId,
  );

  order.status = "COMPLETED";
  order.completedAt = nowIso;
  order.verificationCode = code;
  order.maskedCode = maskedCode;
  appendTimeline(
    order,
    "COMPLETED",
    operator,
    normalizedSource,
    nowIso,
  );

  rental.usedUsageCount += 1;
  if (
    rental.packageMode === "LIMITED" &&
    rental.usedUsageCount >= rental.totalUsageCount
  ) {
    rental.rentalStatus = "QUOTA_USED";
  }
  rental.usageRecords ??= [];
  const usageId =
    Math.max(
      0,
      ...rental.usageRecords.map((record) => Number(record.id) || 0),
    ) + 1;
  rental.usageRecords.push({
    id: usageId,
    rentalId: rental.id,
    numberId: rental.numberId,
    codeOrderId: order.id,
    platform: "Telegram",
    receivedAt: nowIso,
    verificationCode: maskedCode,
    deducted: rental.packageMode === "LIMITED",
    result: "SUCCESS",
  });
  return business;
}

export function failVerificationCodeOrder(
  businessState,
  orderId,
  operator,
  reason,
  nowIso,
  source = "WEB_ADMIN",
) {
  const business = expireVerificationCodeOrders(businessState, nowIso);
  const order = findOrder(business, orderId);
  requireProcessOwner(order, operator);
  const normalizedSource = requireSource(source);
  const failureReason = (reason ?? "").trim();
  if (!failureReason) throw new Error("请填写失败原因");

  order.status = "FAILED";
  order.failedAt = nowIso;
  order.failureReason = failureReason;
  appendTimeline(
    order,
    "FAILED",
    operator,
    normalizedSource,
    nowIso,
    failureReason,
  );
  return business;
}

export function releaseVerificationCodeOrder(
  businessState,
  orderId,
  operator,
  nowIso,
  source = "WEB_ADMIN",
) {
  const business = expireVerificationCodeOrders(businessState, nowIso);
  const order = findOrder(business, orderId);
  requireProcessOwner(order, operator);
  const normalizedSource = requireSource(source);
  appendTimeline(
    order,
    "RELEASED",
    operator,
    normalizedSource,
    nowIso,
  );
  order.status = "PENDING";
  order.handler = null;
  order.claimedBy = null;
  order.processingAt = null;
  return business;
}

export function filterVerificationCodeOrders(orders, numbers, filters = {}) {
  const keyword = (filters.keyword ?? "").trim();
  return orders
    .filter((order) => {
      const number = numbers.find((item) => item.id === order.numberId);
      const matchesKeyword =
        !keyword ||
        order.requestNo.includes(keyword) ||
        (number?.phoneNumber ?? "").includes(keyword) ||
        order.userName.includes(keyword) ||
        order.userId.includes(keyword);
      const matchesStatus = !filters.status || order.status === filters.status;
      return matchesKeyword && matchesStatus;
    })
    .sort(
      (left, right) =>
        Date.parse(right.requestedAt) - Date.parse(left.requestedAt) ||
        right.id - left.id,
    );
}
