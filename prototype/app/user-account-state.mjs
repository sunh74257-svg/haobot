export const CLIENT_USER_ID = "TG88800001";
export const RECHARGE_EFFECTS_REVIEW_KIND =
  "RECHARGE_EFFECTS_INCONSISTENT";

const ACTIVE_RENTAL_STATUSES = new Set(["ACTIVE", "QUOTA_USED"]);
const CONSUMPTION_CATEGORIES = new Set([
  "NUMBER_RENTAL",
  "RENTAL_RENEWAL",
  "PACKAGE_UPGRADE",
  "OTHER_CONSUMPTION",
]);
const CONSUMPTION_REFERENCE_TYPES = new Set([
  "RENTAL_ORDER",
  "RENTAL",
  null,
]);

const toCents = (amount) => Math.round(amount * 100);
const fromCents = (cents) => cents / 100;

function addSafeCents(left, right) {
  if (!Number.isSafeInteger(left) || !Number.isSafeInteger(right)) {
    throw new Error("金额超过安全范围");
  }
  const result = left + right;
  if (!Number.isSafeInteger(result)) {
    throw new Error("金额超过安全范围");
  }
  return result;
}

function toSafeCents(amount) {
  const cents = toCents(amount);
  if (
    typeof amount !== "number" ||
    !Number.isFinite(amount) ||
    !Number.isSafeInteger(cents) ||
    fromCents(cents) !== amount
  ) {
    throw new Error("金额超过安全范围");
  }
  return cents;
}

function sumMoney(values) {
  return fromCents(
    values.reduce(
      (sum, amount) => addSafeCents(sum, toSafeCents(amount)),
      0,
    ),
  );
}

function newestFirst(a, b) {
  return (b.createdAt ?? "").localeCompare(a.createdAt ?? "");
}

function getUserRentals(state, userId) {
  return state.rentals
    .filter((item) => item.userId === userId)
    .sort(newestFirst);
}

function getUserRechargeRecords(state, userId) {
  return state.rechargeRecords
    .filter((item) => item.userId === userId)
    .sort(newestFirst);
}

function getActiveRentalCount(rentals) {
  return rentals.filter((item) => ACTIVE_RENTAL_STATUSES.has(item.rentalStatus))
    .length;
}

function getTotalRecharge(records) {
  return sumMoney(
    records
      .filter((item) => item.status === "SUCCESS")
      .map((item) => item.amount),
  );
}

export function createUserAccountFixtures(rentals) {
  const rentalUsers = [...new Map(
    rentals.map((rental) => [
      rental.userId,
      {
        userId: rental.userId,
        userName: rental.userName,
        balance: 0,
        status: "ACTIVE",
        registeredAt: rental.createdAt,
        lastActiveAt: rental.createdAt,
      },
    ]),
  ).values()];
  return structuredClone({
    users: [
      {
        userId: CLIENT_USER_ID,
        userName: "telegram_demo",
        balance: 0,
        status: "ACTIVE",
        registeredAt: "2026-07-01T08:00:00Z",
        lastActiveAt: "2026-07-30T08:25:40Z",
      },
      ...rentalUsers,
    ],
    rechargeRecords: [],
    accountTransactions: [],
    assetPurchaseRecords: [
      {
        id: 1,
        userId: CLIENT_USER_ID,
        assetType: "ANONYMOUS_NUMBER",
        assetValue: "+888 0618 2209",
        orderNo: "GYASSET202607120001",
        amount: 28,
        status: "COMPLETED",
        createdAt: "2026-07-12T09:30:00Z",
      },
    ],
  });
}

export function getUserById(state, userId) {
  return state.users.find((item) => item.userId === userId) ?? null;
}

export function filterUsers(state, filters = {}) {
  const keyword = (filters.keyword ?? "").trim().toLocaleLowerCase();
  return state.users
    .filter((user) => {
      const matchesKeyword =
        !keyword ||
        user.userId.toLocaleLowerCase().includes(keyword) ||
        user.userName.toLocaleLowerCase().includes(keyword);
      const matchesStatus = !filters.status || user.status === filters.status;
      return matchesKeyword && matchesStatus;
    })
    .map((user) => {
      const rentals = getUserRentals(state, user.userId);
      const rechargeRecords = getUserRechargeRecords(state, user.userId);
      return {
        ...user,
        activeRentalCount: getActiveRentalCount(rentals),
        totalRecharge: getTotalRecharge(rechargeRecords),
      };
    })
    .sort((a, b) => b.lastActiveAt.localeCompare(a.lastActiveAt));
}

export function getUserCenterMetrics(state, nowIso) {
  const today = nowIso.slice(0, 10);
  return {
    totalUsers: state.users.length,
    totalBalance: sumMoney(state.users.map((user) => user.balance)),
    todayRecharge: sumMoney(
      state.rechargeRecords
        .filter(
          (item) =>
            item.status === "SUCCESS" && item.createdAt.slice(0, 10) === today,
        )
        .map((item) => item.amount),
    ),
    frozenUsers: state.users.filter((user) => user.status === "FROZEN").length,
  };
}

export function getUserDetail(state, userId) {
  const user = getUserById(state, userId);
  if (!user) return null;
  const rentals = getUserRentals(state, userId);
  const rechargeRecords = getUserRechargeRecords(state, userId);
  return {
    user: structuredClone(user),
    activeRentalCount: getActiveRentalCount(rentals),
    totalRecharge: getTotalRecharge(rechargeRecords),
    assetPurchases: state.assetPurchaseRecords
      .filter((item) => item.userId === userId)
      .sort(newestFirst),
    rechargeRecords,
    accountTransactions: state.accountTransactions
      .filter((item) => item.userId === userId)
      .sort(newestFirst),
    rentals,
  };
}

function requireUser(state, userId) {
  const user = getUserById(state, userId);
  if (!user) throw new Error("用户不存在");
  return user;
}

function normalizeCentAmount(amount) {
  try {
    return fromCents(toSafeCents(amount));
  } catch {
    throw new Error("金额最多保留两位小数");
  }
}

function requirePositiveAmount(amount) {
  const numericAmount = Number(amount);
  if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
    throw new Error("金额必须大于0");
  }
  return normalizeCentAmount(numericAmount);
}

function requireNonNegativeAmount(amount) {
  if (typeof amount !== "number" || !Number.isFinite(amount) || amount < 0) {
    throw new Error("金额不能小于0");
  }
  return normalizeCentAmount(amount);
}

function requireActiveUser(user) {
  if (user.status === "FROZEN") throw new Error("账户已冻结");
}

function compactUtc(value) {
  return new Date(value).toISOString().replace(/\D/g, "").slice(0, 14);
}

function appendTransaction(state, user, transaction) {
  const id =
    Math.max(
      0,
      ...state.accountTransactions.map((item) => Number(item.id) || 0),
    ) + 1;
  const beforeBalanceCents = toCents(user.balance);
  const amountCents = toCents(transaction.amount);
  const afterBalanceCents = addSafeCents(beforeBalanceCents, amountCents);
  if (afterBalanceCents < 0) throw new Error("余额不足");
  const beforeBalance = fromCents(beforeBalanceCents);
  const amount = fromCents(amountCents);
  const afterBalance = fromCents(afterBalanceCents);
  user.balance = afterBalance;
  state.accountTransactions.push({
    id,
    userId: user.userId,
    type: transaction.type,
    usageCategory: transaction.usageCategory,
    referenceType: transaction.referenceType,
    amount,
    beforeBalance,
    afterBalance,
    reason: transaction.reason,
    operator: transaction.operator,
    referenceNo: transaction.referenceNo,
    createdAt: transaction.createdAt,
  });
}

function isUserLedgerConsistent(state, userId) {
  const user = getUserById(state, userId);
  if (!user) return false;
  let balanceCents = 0;
  for (const transaction of state.accountTransactions.filter(
    (item) => item.userId === userId,
  )) {
    const beforeBalanceCents = toCents(transaction.beforeBalance);
    const amountCents = toCents(transaction.amount);
    const afterBalanceCents = toCents(transaction.afterBalance);
    let calculatedAfterBalanceCents;
    try {
      calculatedAfterBalanceCents = addSafeCents(
        beforeBalanceCents,
        amountCents,
      );
    } catch {
      return false;
    }
    if (
      !Number.isSafeInteger(afterBalanceCents) ||
      beforeBalanceCents !== balanceCents ||
      afterBalanceCents !== calculatedAfterBalanceCents
    ) {
      return false;
    }
    balanceCents = afterBalanceCents;
  }
  const userBalanceCents = toCents(user.balance);
  return (
    Number.isSafeInteger(userBalanceCents) &&
    userBalanceCents === balanceCents
  );
}

function rechargeEffectsError(message = "充值记录副作用不一致") {
  const error = new Error(message);
  error.code = "RECHARGE_EFFECTS_INCONSISTENT";
  error.reviewKind = RECHARGE_EFFECTS_REVIEW_KIND;
  return error;
}

function normalizeTxHash(value) {
  return typeof value === "string"
    ? value.trim().toLocaleLowerCase()
    : "";
}

export function adjustUserBalance(state, userId, input) {
  const amount = requirePositiveAmount(input.amount);
  if (!["CREDIT", "DEBIT"].includes(input.direction)) {
    throw new Error("调整方向无效");
  }
  const reason = (input.reason ?? "").trim();
  if (!reason) throw new Error("请填写调整原因");
  const operator = (input.operator ?? "").trim();
  if (!operator) throw new Error("请填写操作人");

  const next = structuredClone(state);
  const user = requireUser(next, userId);
  const signedAmount = input.direction === "CREDIT" ? amount : -amount;
  appendTransaction(next, user, {
    type: `ADMIN_${input.direction}`,
    usageCategory:
      input.direction === "CREDIT" ? "ADMIN_CREDIT" : "ADMIN_DEBIT",
    referenceType: "ADMIN_OPERATION",
    amount: signedAmount,
    reason,
    operator,
    referenceNo: null,
    createdAt: input.nowIso,
  });
  return next;
}

export function rechargeUserBalance(state, userId, input) {
  const amount = requirePositiveAmount(input.amount);
  if (!["MOCK", "TRC20"].includes(input.method)) {
    throw new Error("充值方式无效");
  }

  let rechargeNo;
  let referenceOrderId;
  let txHash;
  if (input.method === "TRC20") {
    rechargeNo = (input.rechargeNo ?? "").trim();
    referenceOrderId = input.referenceOrderId;
    txHash = normalizeTxHash(input.txHash);
    if (!rechargeNo || referenceOrderId === null || referenceOrderId === undefined || !txHash) {
      throw new Error("TRC20充值信息不完整");
    }
    const existingRecords = state.rechargeRecords.filter(
      (record) => record.referenceOrderId === referenceOrderId,
    );
    if (existingRecords.length > 1) throw rechargeEffectsError();
    const [existing] = existingRecords;
    if (existing) {
      if (
        existing.userId !== userId ||
        existing.amount !== amount ||
        existing.method !== "TRC20" ||
        existing.rechargeNo !== rechargeNo ||
        normalizeTxHash(existing.txHash) !== txHash
      ) {
        throw rechargeEffectsError("充值订单已存在且信息不匹配");
      }
      const matchingTransactions = state.accountTransactions.filter(
        (transaction) =>
          transaction.referenceNo === rechargeNo,
      );
      if (
        matchingTransactions.length !== 1 ||
        matchingTransactions[0].type !== "RECHARGE" ||
        matchingTransactions[0].userId !== userId ||
        matchingTransactions[0].amount !== amount ||
        !isUserLedgerConsistent(state, userId)
      ) {
        throw rechargeEffectsError();
      }
      return structuredClone(state);
    }
    if (state.rechargeRecords.some(
      (record) => normalizeTxHash(record.txHash) === txHash,
    )) {
      throw new Error("交易哈希已存在");
    }
  }

  const next = structuredClone(state);
  const user = requireUser(next, userId);
  requireActiveUser(user);
  const id =
    Math.max(0, ...next.rechargeRecords.map((item) => Number(item.id) || 0)) +
    1;
  rechargeNo ??=
    `GYRECH${compactUtc(input.nowIso)}${String(id).padStart(4, "0")}`;
  const record = {
    id,
    userId,
    rechargeNo,
    amount,
    method: input.method,
    status: "SUCCESS",
    createdAt: input.nowIso,
  };
  if (input.method === "TRC20") {
    record.referenceOrderId = referenceOrderId;
    record.txHash = txHash;
  }
  next.rechargeRecords.push(record);
  appendTransaction(next, user, {
    type: "RECHARGE",
    usageCategory: "RECHARGE",
    referenceType: "RECHARGE_ORDER",
    amount,
    reason: input.method === "MOCK" ? "模拟充值" : "TRC20充值",
    operator: "Telegram Bot",
    referenceNo: rechargeNo,
    createdAt: input.nowIso,
  });
  return next;
}

export function chargeUserBalance(state, userId, input) {
  const amount = requireNonNegativeAmount(input.amount);
  if (!CONSUMPTION_CATEGORIES.has(input.usageCategory)) {
    throw new Error("资金类型无效");
  }
  const referenceNo = (input.referenceNo ?? "").trim();
  if (!referenceNo) throw new Error("支付单号不能为空");
  const referenceType = input.referenceType === undefined
    ? "RENTAL_ORDER"
    : input.referenceType;
  if (!CONSUMPTION_REFERENCE_TYPES.has(referenceType)) {
    throw new Error("关联业务类型无效");
  }

  const next = structuredClone(state);
  const user = requireUser(next, userId);
  requireActiveUser(user);
  appendTransaction(next, user, {
    type: "BALANCE_PAYMENT",
    usageCategory: input.usageCategory,
    referenceType,
    amount: amount === 0 ? 0 : -amount,
    reason: "余额支付",
    operator: "Telegram Bot",
    referenceNo,
    createdAt: input.nowIso,
  });
  return next;
}

export function setUserFrozen(state, userId, frozen, nowIso) {
  const next = structuredClone(state);
  const user = requireUser(next, userId);
  user.status = frozen ? "FROZEN" : "ACTIVE";
  user.statusUpdatedAt = nowIso;
  return next;
}
