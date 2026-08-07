import {
  getUserById,
  rechargeUserBalance,
  RECHARGE_EFFECTS_REVIEW_KIND,
} from "./user-account-state.mjs";

export const ACTIVE_RECHARGE_STATUSES = new Set([
  "PENDING",
  "DETECTED",
  "CONFIRMING",
]);

function roundMoney(value) {
  return Math.round(value * 100) / 100;
}

function normalizeTxHash(value) {
  return (value ?? "").trim().toLocaleLowerCase();
}

function hasCentPrecision(value) {
  return Number.isFinite(value) && roundMoney(value) === value;
}

function utcDate(value) {
  return new Date(value).toISOString().slice(0, 10);
}

function compactUtc(value) {
  return new Date(value).toISOString().replace(/\D/g, "").slice(0, 14);
}

function requireRechargeBaseAmount(baseAmount, settings) {
  if (
    typeof baseAmount !== "number" ||
    !Number.isFinite(baseAmount) ||
    !Number.isInteger(baseAmount) ||
    baseAmount < settings.minBaseAmount ||
    baseAmount > settings.maxBaseAmount
  ) {
    throw new Error("充值金额无效");
  }
}

export function createRechargeOrder(state, userId, baseAmount, nowIso) {
  const synchronized = expireRechargeOrders(state, nowIso);
  requireRechargeBaseAmount(baseAmount, synchronized.rechargeSettings);
  const existing = synchronized.rechargeOrders.find(
    (order) =>
      order.userId === userId && ACTIVE_RECHARGE_STATUSES.has(order.status),
  );
  if (existing) return { state: synchronized, order: existing, created: false };

  const user = synchronized.users.find((item) => item.userId === userId);
  if (!user) {
    throw new Error("用户不存在");
  }
  const used = new Set(
    synchronized.rechargeOrders
      .filter(
        (order) =>
          order.baseAmount === baseAmount &&
          ACTIVE_RECHARGE_STATUSES.has(order.status),
      )
      .map((order) => Math.round(order.decimalSuffix * 100)),
  );
  const suffixNumber = Array.from({ length: 99 }, (_, index) => index + 1)
    .find((candidate) => !used.has(candidate));
  if (!suffixNumber) throw new Error("当前充值人数较多，请稍后重试");

  const next = structuredClone(synchronized);
  const id = Math.max(
    0,
    ...next.rechargeOrders.map((order) => Number(order.id) || 0),
  ) + 1;
  const decimalSuffix = suffixNumber / 100;
  const payableAmount = roundMoney(baseAmount + decimalSuffix);
  const order = {
    id,
    rechargeNo: `GYRECH${compactUtc(nowIso)}${String(id).padStart(4, "0")}`,
    userId,
    userName: user.userName,
    network: "USDT-TRC20",
    address: next.rechargeSettings.receivingAddress,
    requiredConfirmations: next.rechargeSettings.requiredConfirmations,
    confirmations: 0,
    baseAmount: roundMoney(baseAmount),
    decimalSuffix,
    payableAmount,
    receivedAmount: null,
    fromAddress: null,
    status: "PENDING",
    txHash: null,
    reviewReason: null,
    reviewKind: null,
    previousStatus: null,
    createdAt: nowIso,
    expiresAt: new Date(
      Date.parse(nowIso) + next.rechargeSettings.expiryMinutes * 60_000,
    ).toISOString(),
    detectedAt: null,
    confirmedAt: null,
    cancelledAt: null,
    reviewedAt: null,
  };
  next.rechargeOrders.push(order);
  return { state: next, order, created: true };
}

export function expireRechargeOrders(state, nowIso) {
  const next = structuredClone(state);
  for (const order of next.rechargeOrders) {
    if (
      order.status === "PENDING" &&
      Date.parse(order.expiresAt) <= Date.parse(nowIso)
    ) {
      order.status = "EXPIRED";
    }
  }
  return next;
}

function requireOrder(state, orderId) {
  const order = state.rechargeOrders.find((item) => item.id === orderId);
  if (!order) throw new Error("充值订单不存在");
  return order;
}

function applyReview(
  order,
  reason,
  nowIso,
  reviewKind,
  previousStatus,
) {
  const wasReview = order.status === "REVIEW";
  reviewKind ??= wasReview ? order.reviewKind ?? null : null;
  previousStatus ??=
    wasReview ? order.previousStatus ?? null : order.status;
  order.status = "REVIEW";
  order.reviewReason = reason;
  order.reviewKind = reviewKind;
  order.previousStatus = previousStatus;
  order.reviewedAt = nowIso;
  if (previousStatus !== "SUCCESS") order.confirmedAt = null;
  order.cancelledAt = null;
}

export function detectRechargeOrder(
  state,
  orderId,
  receivedAmount,
  txHash,
  nowIso,
  fromAddress = null,
) {
  const normalizedFromAddress = fromAddress === null
    ? null
    : String(fromAddress).trim();
  if (fromAddress !== null && !normalizedFromAddress) {
    throw new Error("用户转出地址不能为空");
  }
  const normalizedTxHash = normalizeTxHash(txHash);
  if (!normalizedTxHash) throw new Error("交易哈希不能为空");
  if (
    state.rechargeOrders.some(
      (order) =>
        normalizeTxHash(order.txHash) === normalizedTxHash &&
        order.id !== orderId,
    ) ||
    state.rechargeRecords.some(
      (record) => normalizeTxHash(record.txHash) === normalizedTxHash,
    )
  ) {
    throw new Error("交易哈希已存在");
  }
  if (
    typeof receivedAmount !== "number" ||
    !Number.isFinite(receivedAmount) ||
    receivedAmount <= 0
  ) {
    throw new Error("到账金额无效");
  }

  const next = structuredClone(state);
  const order = requireOrder(next, orderId);
  order.fromAddress = normalizedFromAddress;
  if (!["PENDING", "EXPIRED"].includes(order.status)) {
    throw new Error("充值订单状态无效");
  }
  order.receivedAmount = receivedAmount;
  order.txHash = normalizedTxHash;
  order.detectedAt = nowIso;
  order.confirmations = 1;

  const user = getUserById(next, order.userId);
  if (order.status === "EXPIRED" || Date.parse(order.expiresAt) <= Date.parse(nowIso)) {
    applyReview(order, "订单已过期", nowIso);
  } else if (!user || user.status !== "ACTIVE") {
    applyReview(order, "账户已冻结", nowIso);
  } else if (
    !hasCentPrecision(order.receivedAmount) ||
    order.receivedAmount !== order.payableAmount
  ) {
    applyReview(order, "到账金额不匹配", nowIso);
  } else {
    order.status = "DETECTED";
  }
  return next;
}

export function confirmRechargeOrder(state, orderId, nowIso) {
  const next = structuredClone(state);
  const order = requireOrder(next, orderId);
  const previousStatus = order.status;
  const wasSuccessful = order.status === "SUCCESS";
  if (!["DETECTED", "CONFIRMING", "SUCCESS"].includes(order.status)) {
    throw new Error("充值订单状态无效");
  }
  if (
    order.receivedAmount !== order.payableAmount ||
    typeof order.txHash !== "string" ||
    !order.txHash.trim()
  ) {
    throw new Error("充值订单数据无效");
  }

  const user = getUserById(next, order.userId);
  if (!wasSuccessful && (!user || user.status !== "ACTIVE")) {
    applyReview(
      order,
      user ? "账户已冻结，确认转入人工复核" : "用户数据异常，确认转入人工复核",
      nowIso,
      null,
      previousStatus,
    );
    return next;
  }

  if (!wasSuccessful) order.status = "CONFIRMING";
  let funded;
  try {
    funded = rechargeUserBalance(next, order.userId, {
      amount: order.receivedAmount,
      method: "TRC20",
      rechargeNo: order.rechargeNo,
      referenceOrderId: order.id,
      txHash: order.txHash,
      nowIso,
    });
  } catch (error) {
    if (error?.code === "RECHARGE_EFFECTS_INCONSISTENT") {
      applyReview(
        order,
        error.message,
        nowIso,
        error.reviewKind ?? RECHARGE_EFFECTS_REVIEW_KIND,
        previousStatus,
      );
      return next;
    }
    throw error;
  }
  const confirmedOrder = requireOrder(funded, orderId);
  if (!wasSuccessful) {
    confirmedOrder.status = "SUCCESS";
    confirmedOrder.confirmations = confirmedOrder.requiredConfirmations;
    confirmedOrder.confirmedAt = nowIso;
  }
  return funded;
}

export function cancelRechargeOrder(state, orderId, nowIso) {
  const next = structuredClone(state);
  const order = requireOrder(next, orderId);
  if (order.status !== "PENDING") throw new Error("充值订单状态无效");
  order.status = "CANCELLED";
  order.cancelledAt = nowIso;
  return next;
}

export function markRechargeOrderReview(state, orderId, reason, nowIso) {
  const normalizedReason = (reason ?? "").trim();
  if (!normalizedReason) throw new Error("请填写复核原因");
  const next = structuredClone(state);
  const order = requireOrder(next, orderId);
  if (["SUCCESS", "CANCELLED"].includes(order.status)) {
    throw new Error("充值订单状态无效");
  }
  applyReview(order, normalizedReason, nowIso);
  return next;
}

export function getRechargeOrderMetrics(state, nowIso) {
  const today = utcDate(nowIso);
  return {
    pendingCount: state.rechargeOrders.filter((order) => order.status === "PENDING").length,
    confirmingCount: state.rechargeOrders.filter((order) =>
      ["DETECTED", "CONFIRMING"].includes(order.status)
    ).length,
    reviewCount: state.rechargeOrders.filter((order) => order.status === "REVIEW").length,
    todayReceivedAmount: roundMoney(
      state.rechargeOrders
        .filter(
          (order) =>
            order.status === "SUCCESS" &&
            order.confirmedAt && utcDate(order.confirmedAt) === today,
        )
        .reduce((sum, order) => sum + order.receivedAmount, 0),
    ),
  };
}

export function filterRechargeOrders(state, filters = {}) {
  const keyword = (filters.keyword ?? "").trim().toLocaleLowerCase();
  return state.rechargeOrders
    .filter((order) => {
      const matchesKeyword =
        !keyword ||
        order.rechargeNo.toLocaleLowerCase().includes(keyword) ||
        order.userName.toLocaleLowerCase().includes(keyword) ||
        order.userId.toLocaleLowerCase().includes(keyword) ||
        (order.txHash ?? "").toLocaleLowerCase().includes(keyword);
      const matchesStatus = !filters.status || order.status === filters.status;
      const matchesUser = !filters.userId || order.userId === filters.userId;
      const matchesFrom = !filters.fromIso || order.createdAt >= filters.fromIso;
      const matchesTo = !filters.toIso || order.createdAt <= filters.toIso;
      return matchesKeyword && matchesStatus && matchesUser && matchesFrom && matchesTo;
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
