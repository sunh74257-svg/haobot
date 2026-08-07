export const FUND_CATEGORIES = Object.freeze({
  RECHARGE: "RECHARGE",
  NUMBER_RENTAL: "NUMBER_RENTAL",
  RENTAL_RENEWAL: "RENTAL_RENEWAL",
  PACKAGE_UPGRADE: "PACKAGE_UPGRADE",
  OTHER_CONSUMPTION: "OTHER_CONSUMPTION",
  ADMIN_CREDIT: "ADMIN_CREDIT",
  ADMIN_DEBIT: "ADMIN_DEBIT",
});

export const REFERENCE_TYPES = Object.freeze({
  RECHARGE_ORDER: "RECHARGE_ORDER",
  RENTAL_ORDER: "RENTAL_ORDER",
  RENTAL: "RENTAL",
  ADMIN_OPERATION: "ADMIN_OPERATION",
  NONE: null,
});

const toCents = (amount) => Math.round(amount * 100);
const fromCents = (cents) => cents / 100;

function toSafeCents(amount) {
  const cents = toCents(amount);
  if (!Number.isSafeInteger(cents)) {
    throw new Error("金额超过安全范围");
  }
  return cents;
}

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

function requireUser(state, userId) {
  const user = state.users.find((row) => row.userId === userId);
  if (!user) throw new Error("用户不存在");
  return user;
}

function newestFirst(a, b) {
  const aTime = Date.parse(a.createdAt ?? "");
  const bTime = Date.parse(b.createdAt ?? "");
  if (Number.isFinite(aTime) && Number.isFinite(bTime)) {
    return bTime - aTime;
  }
  return (b.createdAt ?? "").localeCompare(a.createdAt ?? "");
}

function referenceExists(state, transaction) {
  if (!transaction.referenceNo) return false;
  if (transaction.referenceType === REFERENCE_TYPES.RECHARGE_ORDER) {
    return (state.rechargeOrders ?? []).some(
      (order) => order.rechargeNo === transaction.referenceNo,
    );
  }
  if (transaction.referenceType === REFERENCE_TYPES.RENTAL_ORDER) {
    return (state.rentals ?? []).some(
      (rental) => rental.orderNo === transaction.referenceNo,
    );
  }
  if (transaction.referenceType === REFERENCE_TYPES.RENTAL) {
    return (state.rentals ?? []).some(
      (rental) => rental.rentalNo === transaction.referenceNo,
    );
  }
  return false;
}

function isLedgerContinuous(transactions, currentBalanceCents) {
  let runningBalanceCents = 0;
  for (const transaction of transactions) {
    const beforeBalanceCents = toSafeCents(transaction.beforeBalance);
    const amountCents = toSafeCents(transaction.amount);
    const afterBalanceCents = toSafeCents(transaction.afterBalance);
    const calculatedAfterBalanceCents = addSafeCents(
      beforeBalanceCents,
      amountCents,
    );
    if (
      beforeBalanceCents !== runningBalanceCents ||
      calculatedAfterBalanceCents !== afterBalanceCents
    ) {
      return false;
    }
    runningBalanceCents = afterBalanceCents;
  }
  return runningBalanceCents === currentBalanceCents;
}

export function getUserBalanceUsage(state, userId) {
  const user = requireUser(state, userId);
  const transactions = state.accountTransactions
    .filter((row) => row.userId === userId)
    .slice()
    .sort((a, b) => -newestFirst(a, b));
  const currentBalanceCents = toSafeCents(user.balance);
  const cumulativeRechargeCents = state.rechargeRecords
    .filter((row) => row.userId === userId && row.status === "SUCCESS")
    .reduce(
      (sum, row) => addSafeCents(sum, toSafeCents(row.amount)),
      0,
    );
  const cumulativeSpendCents = transactions.reduce((sum, row) => {
    const amountCents = toSafeCents(row.amount);
    return row.type === "BALANCE_PAYMENT" && amountCents < 0
      ? addSafeCents(sum, -amountCents)
      : sum;
  }, 0);
  const adminCreditCents = transactions.reduce(
    (sum, row) =>
      row.type === "ADMIN_CREDIT"
        ? addSafeCents(sum, toSafeCents(row.amount))
        : sum,
    0,
  );
  const adminDebitCents = transactions.reduce(
    (sum, row) =>
      row.type === "ADMIN_DEBIT"
        ? addSafeCents(sum, Math.abs(toSafeCents(row.amount)))
        : sum,
    0,
  );
  const adminNetAdjustmentCents = addSafeCents(
    adminCreditCents,
    -adminDebitCents,
  );
  const expectedBalanceCents = addSafeCents(
    addSafeCents(cumulativeRechargeCents, adminCreditCents),
    addSafeCents(-cumulativeSpendCents, -adminDebitCents),
  );
  const differenceCents = addSafeCents(
    currentBalanceCents,
    -expectedBalanceCents,
  );
  const isBalanced =
    differenceCents === 0 &&
    isLedgerContinuous(transactions, currentBalanceCents);
  const latestTransaction = [...transactions].sort(newestFirst)[0] ?? null;
  const rentals = (state.rentals ?? []).filter(
    (row) => row.userId === userId,
  );

  return {
    userId,
    currentBalance: fromCents(currentBalanceCents),
    cumulativeRecharge: fromCents(cumulativeRechargeCents),
    cumulativeSpend: fromCents(cumulativeSpendCents),
    adminCredit: fromCents(adminCreditCents),
    adminDebit: fromCents(adminDebitCents),
    adminNetAdjustment: fromCents(adminNetAdjustmentCents),
    expectedBalance: fromCents(expectedBalanceCents),
    difference: fromCents(differenceCents),
    isBalanced,
    balanceStatus: isBalanced ? "BALANCED" : "UNBALANCED",
    latestTransactionAt: latestTransaction?.createdAt ?? null,
    latestTransaction: latestTransaction
      ? structuredClone(latestTransaction)
      : null,
    activeRentalCount: rentals.filter(
      (row) => row.rentalStatus === "ACTIVE",
    ).length,
    quotaUsedRentalCount: rentals.filter(
      (row) => row.rentalStatus === "QUOTA_USED",
    ).length,
  };
}

export function filterUserFundTransactions(state, userId, filters = {}) {
  requireUser(state, userId);
  const fromTime = filters.fromIso ? Date.parse(filters.fromIso) : null;
  const toTime = filters.toIso ? Date.parse(filters.toIso) : null;
  const categories = Array.isArray(filters.categories)
    ? filters.categories
    : [];
  const referenceKeyword = (filters.referenceKeyword ?? "")
    .trim()
    .toLocaleLowerCase();

  return state.accountTransactions
    .filter((row) => {
      if (row.userId !== userId) return false;
      const createdTime = Date.parse(row.createdAt);
      const matchesFrom = fromTime === null || createdTime >= fromTime;
      const matchesTo = toTime === null || createdTime <= toTime;
      const matchesCategory =
        categories.length === 0 || categories.includes(row.usageCategory);
      const matchesReference =
        !referenceKeyword ||
        (row.referenceNo ?? "")
          .toLocaleLowerCase()
          .includes(referenceKeyword);
      return (
        matchesFrom &&
        matchesTo &&
        matchesCategory &&
        matchesReference
      );
    })
    .map((row) => ({
      ...structuredClone(row),
      referenceExists: referenceExists(state, row),
    }))
    .sort(newestFirst);
}

export function filterAllUserFundTransactions(state, filters = {}) {
  const keyword = (filters.userKeyword ?? "").trim().toLocaleLowerCase();
  return state.users
    .flatMap((user) =>
      filterUserFundTransactions(state, user.userId, filters).map((row) => ({
        ...row,
        userName: user.userName,
        userId: user.userId,
      })),
    )
    .filter(
      (row) =>
        !keyword ||
        row.userName.toLocaleLowerCase().includes(keyword) ||
        row.userId.toLocaleLowerCase().includes(keyword),
    )
    .sort(newestFirst);
}

export function getUserBalanceUsageRows(state, filters = {}) {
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
    .map((user) => ({
      ...structuredClone(user),
      ...getUserBalanceUsage(state, user.userId),
    }))
    .sort((a, b) => {
      if (a.latestTransactionAt && b.latestTransactionAt) {
        return newestFirst(
          { createdAt: a.latestTransactionAt },
          { createdAt: b.latestTransactionAt },
        );
      }
      if (a.latestTransactionAt) return -1;
      if (b.latestTransactionAt) return 1;
      return 0;
    });
}
