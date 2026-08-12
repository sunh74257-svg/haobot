import {
  paginateRows,
  sortNumbersByPriority,
  tgAdminAccountFixtures,
} from "./prototype-state.mjs";
import {
  cancelRechargeOrder,
  confirmRechargeOrder,
  createRechargeOrder,
  detectRechargeOrder,
  expireRechargeOrders,
} from "./recharge-order-state.mjs";
import {
  CLIENT_USER_ID,
  chargeUserBalance,
  RECHARGE_EFFECTS_REVIEW_KIND,
} from "./user-account-state.mjs";
import {
  FUND_CATEGORIES,
  REFERENCE_TYPES,
} from "./user-balance-usage.mjs";
import {
  createVerificationCodeOrder,
} from "./verification-code-order-state.mjs";
import {
  ensureVerificationCodeOrderNotifications,
} from "./tg-admin-notification-state.mjs";
import { createUsernameRentalFixtures } from "./username-rental-state.mjs";

export const TELEGRAM_STORAGE_KEY = "haobot.telegram-prototype.v1";
export const TELEGRAM_STATE_VERSION = 10;
const VERSION_THREE = 3;
const VERSION_FOUR = 4;
const VERSION_FIVE = 5;
const VERSION_SIX = 6;
const VERSION_SEVEN = 7;
const VERSION_EIGHT = 8;
const VERSION_NINE = 9;
const DEFAULT_REQUIRED_CONFIRMATIONS = 12;
const FUND_CATEGORY_VALUES = new Set(Object.values(FUND_CATEGORIES));
const REFERENCE_TYPE_VALUES = new Set(Object.values(REFERENCE_TYPES));

export function createTelegramClientState() {
  return {
    scene: "HOME",
    userId: CLIENT_USER_ID,
    selectedCategory: null,
    numberPage: 1,
    recordPage: 1,
    selectedNumberId: null,
    selectedPackageId: null,
    activeOrderId: null,
    activeRentalId: null,
    activeRechargeOrderId: null,
    activeCodeOrderId: null,
    selectedUsernameCategory: null,
    selectedUsernameId: null,
    selectedUsernamePackageId: null,
    activeUsernameOrderId: null,
    appliedCoupon: null,
    rechargeReturnScene: "PERSONAL_CENTER",
    messages: [],
    usageRecords: [],
  };
}

export function navigateClientScene(clientState, scene, label) {
  const next = {
    ...clientState,
    scene,
    lastUserMessage: label,
  };
  if (scene === "RECHARGE") {
    next.rechargeReturnScene = [
      "ORDER_PENDING",
      "BALANCE_PAYMENT",
      "BALANCE_INSUFFICIENT",
    ].includes(clientState.scene)
      ? "ORDER_PENDING"
      : "PERSONAL_CENTER";
  }
  if ([
    "ANONYMOUS_HISTORY",
    "USERNAME_HISTORY",
    "RECHARGE_RECORDS",
    "ACCOUNT_TRANSACTIONS",
  ].includes(scene)) {
    next.recordPage = 1;
  }
  return next;
}

export function serializePrototype(businessState, clientState) {
  return JSON.stringify({
    version: TELEGRAM_STATE_VERSION,
    business: businessState,
    client: clientState,
  });
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function isFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function roundMoney(value) {
  return Math.round(value * 100) / 100;
}

function hasCentPrecision(value) {
  if (!isFiniteNumber(value)) return false;
  const cents = Math.round(value * 100);
  return Number.isSafeInteger(cents) && cents / 100 === value;
}

function normalizeLegacyCentAmount(value) {
  const cents = Math.round(value * 100);
  const normalized = cents / 100;
  const tolerance =
    Number.EPSILON * Math.max(1, Math.abs(value), Math.abs(normalized)) * 4;
  if (
    !Number.isSafeInteger(cents) ||
    Math.abs(value - normalized) > tolerance
  ) {
    throw new Error("ambiguous legacy money value");
  }
  return normalized;
}

function normalizeTxHash(value) {
  return (value ?? "").trim().toLocaleLowerCase();
}

function isNormalizedTxHash(value) {
  return isNonEmptyString(value) && value === normalizeTxHash(value);
}

function isTimestamp(value) {
  return isNonEmptyString(value) && Number.isFinite(Date.parse(value));
}

function timestampValue(value) {
  return Date.parse(value);
}

function isNullableTimestamp(value) {
  return value === null || isTimestamp(value);
}

function isId(value) {
  return (typeof value === "number" && Number.isFinite(value)) ||
    isNonEmptyString(value);
}

function isNullableId(value) {
  return value === null || isId(value);
}

function everyRow(collection, validator) {
  return Array.isArray(collection) && collection.every(validator);
}

function hasUniqueValues(collection, selector) {
  const values = collection.map(selector);
  return new Set(values).size === values.length;
}

function hasExactKeys(record, keys) {
  if (!isRecord(record)) return false;
  const actualKeys = Object.keys(record).sort();
  const expectedKeys = [...keys].sort();
  return actualKeys.length === expectedKeys.length &&
    actualKeys.every((key, index) => key === expectedKeys[index]);
}

function isNumberRow(row) {
  return isRecord(row) &&
    isId(row.id) &&
    isNonEmptyString(row.phoneNumber) &&
    isNonEmptyString(row.status) &&
    isRecord(row.prices) &&
    [30, 60, 90].every((days) => hasCentPrecision(row.prices[days])) &&
    hasCentPrecision(row.revenue) &&
    isTimestamp(row.createdAt) &&
    isNullableTimestamp(row.startedAt) &&
    isNullableTimestamp(row.endsAt);
}

function isPackageRow(row) {
  return isRecord(row) &&
    isId(row.id) &&
    isNonEmptyString(row.name) &&
    hasCentPrecision(row.basePrice) &&
    hasCentPrecision(row.unlimitedExtraFee) &&
    typeof row.enabled === "boolean" &&
    (row.autoMatchNewNumbers === undefined ||
      typeof row.autoMatchNewNumbers === "boolean") &&
    Array.isArray(row.numberIds) &&
    row.numberIds.every(isId) &&
    (row.excludedNumberIds === undefined ||
      (Array.isArray(row.excludedNumberIds) &&
        row.excludedNumberIds.every(isId)));
}

function isRentalRow(row) {
  return isRecord(row) &&
    isId(row.id) &&
    isNonEmptyString(row.orderNo) &&
    isNonEmptyString(row.userId) &&
    isNonEmptyString(row.userName) &&
    isNonEmptyString(row.rentalStatus) &&
    isId(row.numberId) &&
    hasCentPrecision(row.originalAmount) &&
    hasCentPrecision(row.extraAmount) &&
    hasCentPrecision(row.discountAmount) &&
    hasCentPrecision(row.payableAmount) &&
    hasCentPrecision(row.paidAmount) &&
    Array.isArray(row.usageRecords) &&
    Array.isArray(row.actionRecords) &&
    isTimestamp(row.createdAt) &&
    isNullableTimestamp(row.expiresAt) &&
    isNullableTimestamp(row.startedAt) &&
    isNullableTimestamp(row.endsAt) &&
    row.usageRecords.every(
      (record) => isRecord(record) && isTimestamp(record.receivedAt),
    ) &&
    row.actionRecords.every(
      (record) => isRecord(record) && isTimestamp(record.createdAt),
    );
}

function isUserRowWithBalance(row, isValidBalance) {
  return isRecord(row) &&
    isNonEmptyString(row.userId) &&
    isNonEmptyString(row.userName) &&
    isValidBalance(row.balance) &&
    row.balance >= 0 &&
    ["ACTIVE", "FROZEN"].includes(row.status) &&
    isTimestamp(row.registeredAt) &&
    isTimestamp(row.lastActiveAt) &&
    (row.statusUpdatedAt === undefined || isTimestamp(row.statusUpdatedAt));
}

function isVersionFourUserRow(row) {
  return isUserRowWithBalance(row, isFiniteNumber);
}

function isUserRow(row) {
  return isUserRowWithBalance(row, hasCentPrecision);
}

function isRechargeRow(row) {
  return isRecord(row) &&
    isId(row.id) &&
    isNonEmptyString(row.userId) &&
    isNonEmptyString(row.rechargeNo) &&
    hasCentPrecision(row.amount) &&
    row.amount > 0 &&
    ["MOCK", "TRC20"].includes(row.method) &&
    row.status === "SUCCESS" &&
    isTimestamp(row.createdAt) &&
    (
      (
        row.method === "MOCK" &&
        row.referenceOrderId === undefined &&
        row.txHash === undefined
      ) ||
      (
        isId(row.referenceOrderId) &&
        isNormalizedTxHash(row.txHash)
      )
    );
}

function isTransactionRowWithMoney(row, isValidMoney) {
  return isRecord(row) &&
    isId(row.id) &&
    isNonEmptyString(row.userId) &&
    isNonEmptyString(row.type) &&
    isValidMoney(row.amount) &&
    isValidMoney(row.beforeBalance) &&
    row.beforeBalance >= 0 &&
    isValidMoney(row.afterBalance) &&
    row.afterBalance >= 0 &&
    isNonEmptyString(row.reason) &&
    isTimestamp(row.createdAt);
}

function isVersionFourTransactionRow(row) {
  return isTransactionRowWithMoney(row, isFiniteNumber) &&
    !("usageCategory" in row) &&
    !("referenceType" in row);
}

function isTransactionRow(row) {
  return isTransactionRowWithMoney(row, hasCentPrecision) &&
    FUND_CATEGORY_VALUES.has(row.usageCategory) &&
    REFERENCE_TYPE_VALUES.has(row.referenceType);
}

function isAssetPurchaseRow(row) {
  return isRecord(row) &&
    isId(row.id) &&
    isNonEmptyString(row.userId) &&
    isNonEmptyString(row.assetType) &&
    isNonEmptyString(row.assetValue) &&
    isNonEmptyString(row.orderNo) &&
    hasCentPrecision(row.amount) &&
    row.amount >= 0 &&
    isNonEmptyString(row.status) &&
    isTimestamp(row.createdAt);
}

function isRechargeSettings(settings) {
  return isRecord(settings) &&
    settings.network === "USDT-TRC20" &&
    isNonEmptyString(settings.receivingAddress) &&
    Number.isInteger(settings.minBaseAmount) &&
    hasCentPrecision(settings.minBaseAmount) &&
    settings.minBaseAmount > 0 &&
    Number.isInteger(settings.maxBaseAmount) &&
    hasCentPrecision(settings.maxBaseAmount) &&
    settings.maxBaseAmount >= settings.minBaseAmount &&
    Number.isInteger(settings.expiryMinutes) &&
    settings.expiryMinutes > 0 &&
    settings.decimalPrecision === 2 &&
    Number.isInteger(settings.requiredConfirmations) &&
    settings.requiredConfirmations >= 1 &&
    settings.requiredConfirmations <= 100 &&
    typeof settings.autoCredit === "boolean";
}

function isRechargeOrderRow(row) {
  const suffixCents = Math.round(row?.decimalSuffix * 100);
  return isRecord(row) &&
    isId(row.id) &&
    isNonEmptyString(row.rechargeNo) &&
    isNonEmptyString(row.userId) &&
    isNonEmptyString(row.userName) &&
    row.network === "USDT-TRC20" &&
    isNonEmptyString(row.address) &&
    Number.isInteger(row.requiredConfirmations) &&
    row.requiredConfirmations >= 1 &&
    row.requiredConfirmations <= 100 &&
    Number.isInteger(row.confirmations) &&
    row.confirmations >= 0 &&
    row.confirmations <= row.requiredConfirmations &&
    Number.isInteger(row.baseAmount) &&
    hasCentPrecision(row.baseAmount) &&
    row.baseAmount > 0 &&
    isFiniteNumber(row.decimalSuffix) &&
    hasCentPrecision(row.decimalSuffix) &&
    suffixCents >= 1 &&
    suffixCents <= 99 &&
    hasCentPrecision(row.payableAmount) &&
    row.payableAmount ===
      Math.round((row.baseAmount + row.decimalSuffix) * 100) / 100 &&
    (row.receivedAmount === null || (
      isFiniteNumber(row.receivedAmount) && row.receivedAmount > 0
    )) &&
    (row.fromAddress === null || isNonEmptyString(row.fromAddress)) &&
    [
      "PENDING",
      "DETECTED",
      "CONFIRMING",
      "SUCCESS",
      "REVIEW",
      "EXPIRED",
      "CANCELLED",
    ].includes(row.status) &&
    (row.txHash === null || isNormalizedTxHash(row.txHash)) &&
    (row.reviewReason === null || isNonEmptyString(row.reviewReason)) &&
    (
      row.reviewKind === undefined ||
      row.reviewKind === null ||
      row.reviewKind === RECHARGE_EFFECTS_REVIEW_KIND
    ) &&
    (
      row.previousStatus === undefined ||
      row.previousStatus === null ||
      [
        "PENDING",
        "DETECTED",
        "CONFIRMING",
        "SUCCESS",
        "EXPIRED",
      ].includes(row.previousStatus)
    ) &&
    isTimestamp(row.createdAt) &&
    isTimestamp(row.expiresAt) &&
    isNullableTimestamp(row.detectedAt) &&
    isNullableTimestamp(row.confirmedAt) &&
    isNullableTimestamp(row.cancelledAt) &&
    isNullableTimestamp(row.reviewedAt) &&
    isRechargeOrderStatusMatrixValid(row);
}

function isVersionSevenVerificationCodeOrderRow(row) {
  const hasVerificationCode = typeof row?.verificationCode === "string" &&
    /^\d{5,6}$/.test(row.verificationCode);
  const hasMaskedCode = typeof row?.maskedCode === "string" &&
    /^\d{2}•{2,3}\d$/.test(row.maskedCode);
  if (!isRecord(row) ||
    !Number.isInteger(row.id) || row.id < 1 ||
    !isNonEmptyString(row.requestNo) ||
    !Number.isInteger(row.rentalId) || row.rentalId < 1 ||
    !Number.isInteger(row.numberId) || row.numberId < 1 ||
    !isNonEmptyString(row.userId) ||
    !isNonEmptyString(row.userName) ||
    !["PENDING", "PROCESSING", "COMPLETED", "EXPIRED", "FAILED"].includes(
      row.status,
    ) ||
    !isTimestamp(row.requestedAt) ||
    !isTimestamp(row.expiresAt) ||
    timestampValue(row.expiresAt) - timestampValue(row.requestedAt) !== 300_000 ||
    !(row.handler === null || isNonEmptyString(row.handler)) ||
    !isNullableTimestamp(row.processingAt) ||
    !isNullableTimestamp(row.completedAt) ||
    !isNullableTimestamp(row.failedAt) ||
    !(row.verificationCode === null || hasVerificationCode) ||
    !(row.maskedCode === null || hasMaskedCode) ||
    !(row.failureReason === null || isNonEmptyString(row.failureReason))) {
    return false;
  }

  const hasProcessing = isNonEmptyString(row.handler) &&
    isTimestamp(row.processingAt);
  const hasValidProcessingOrder = hasProcessing &&
    timestampValue(row.requestedAt) <= timestampValue(row.processingAt) &&
    timestampValue(row.processingAt) < timestampValue(row.expiresAt);
  const hasNoResult = row.completedAt === null && row.failedAt === null &&
    row.verificationCode === null && row.maskedCode === null &&
    row.failureReason === null;
  if (row.status === "PENDING") {
    return row.handler === null && row.processingAt === null && hasNoResult;
  }
  if (row.status === "PROCESSING") {
    return hasValidProcessingOrder && hasNoResult;
  }
  if (row.status === "COMPLETED") {
    const expectedMaskedCode = hasVerificationCode
      ? `${row.verificationCode.slice(0, 2)}${
        "•".repeat(row.verificationCode.length - 3)
      }${row.verificationCode.at(-1)}`
      : null;
    return hasValidProcessingOrder && isTimestamp(row.completedAt) &&
      timestampValue(row.processingAt) <= timestampValue(row.completedAt) &&
      timestampValue(row.completedAt) < timestampValue(row.expiresAt) &&
      row.failedAt === null && hasVerificationCode && hasMaskedCode &&
      row.maskedCode === expectedMaskedCode && row.failureReason === null;
  }
  if (row.status === "FAILED") {
    return hasValidProcessingOrder && row.completedAt === null &&
      isTimestamp(row.failedAt) &&
      timestampValue(row.processingAt) <= timestampValue(row.failedAt) &&
      timestampValue(row.failedAt) < timestampValue(row.expiresAt) &&
      row.verificationCode === null &&
      row.maskedCode === null && isNonEmptyString(row.failureReason);
  }
  return (
    (row.handler === null && row.processingAt === null) ||
    hasValidProcessingOrder
  ) && hasNoResult;
}

const VERIFICATION_TIMELINE_EVENTS = new Set([
  "CLAIMED",
  "COMPLETED",
  "FAILED",
  "RELEASED",
  "EXPIRED",
  "MIGRATED_RELEASE",
]);
const VERIFICATION_TIMELINE_SOURCES = new Set([
  "WEB_ADMIN",
  "TG_ADMIN_BOT",
  "SYSTEM",
  "MIGRATION",
]);

function isVerificationTimelineRow(row) {
  return hasExactKeys(row, [
    "id",
    "event",
    "adminId",
    "source",
    "reason",
    "createdAt",
  ]) &&
    Number.isInteger(row.id) && row.id >= 1 &&
    VERIFICATION_TIMELINE_EVENTS.has(row.event) &&
    (row.adminId === null || Number.isInteger(row.adminId)) &&
    VERIFICATION_TIMELINE_SOURCES.has(row.source) &&
    (row.reason === null || isNonEmptyString(row.reason)) &&
    isTimestamp(row.createdAt);
}

function isVerificationCodeOrderRow(row) {
  if (!isVersionSevenVerificationCodeOrderRow(row) ||
    !(row.claimedBy === null || /^\d+$/.test(row.claimedBy)) ||
    !Array.isArray(row.timeline) ||
    !row.timeline.every(isVerificationTimelineRow) ||
    !hasUniqueValues(row.timeline, (event) => event.id)) {
    return false;
  }
  if (["PROCESSING", "COMPLETED", "FAILED"].includes(row.status)) {
    return row.claimedBy !== null && row.handler === row.claimedBy;
  }
  if (row.status === "PENDING") {
    return row.claimedBy === null && row.handler === null;
  }
  return row.claimedBy === null || row.handler === row.claimedBy;
}

function isTgAdminAccountRow(row) {
  return hasExactKeys(row, [
    "id",
    "tgUserId",
    "username",
    "displayName",
    "backendOperator",
    "enabled",
    "notifyNewOrders",
    "createdAt",
    "updatedAt",
  ]) &&
    Number.isInteger(row.id) && row.id >= 1 &&
    isNonEmptyString(row.tgUserId) &&
    isNonEmptyString(row.username) &&
    isNonEmptyString(row.displayName) &&
    isNonEmptyString(row.backendOperator) &&
    typeof row.enabled === "boolean" &&
    typeof row.notifyNewOrders === "boolean" &&
    isTimestamp(row.createdAt) &&
    isTimestamp(row.updatedAt);
}

function isTgAdminNotificationRow(row) {
  return hasExactKeys(row, [
    "id",
    "orderId",
    "adminId",
    "deliveryStatus",
    "readAt",
    "deliveredAt",
    "updatedAt",
  ]) &&
    Number.isInteger(row.id) && row.id >= 1 &&
    Number.isInteger(row.orderId) && row.orderId >= 1 &&
    Number.isInteger(row.adminId) && row.adminId >= 1 &&
    ["DELIVERED", "FAILED"].includes(row.deliveryStatus) &&
    isNullableTimestamp(row.readAt) &&
    isNullableTimestamp(row.deliveredAt) &&
    isTimestamp(row.updatedAt) &&
    (row.deliveryStatus === "DELIVERED"
      ? isTimestamp(row.deliveredAt)
      : row.deliveredAt === null);
}

function hasValidVerificationCodeCollections(business) {
  const orders = business.verificationCodeOrders;
  const activeOrders = orders.filter((order) =>
    ["PENDING", "PROCESSING"].includes(order.status)
  );
  if (!hasUniqueValues(orders, (order) => order.id) ||
    !hasUniqueValues(orders, (order) => order.requestNo) ||
    !hasUniqueValues(activeOrders, (order) => order.rentalId)) {
    return false;
  }
  return orders.every((order) => {
    const rental = business.rentals.find((row) => row.id === order.rentalId);
    const number = business.numbers.find((row) => row.id === order.numberId);
    const user = business.users.find((row) => row.userId === order.userId);
    return rental && number && user &&
      rental.numberId === order.numberId &&
      rental.userId === order.userId &&
      rental.userName === order.userName &&
      user.userName === order.userName;
  });
}

function hasValidTgAdminCollections(business) {
  const admins = business.tgAdminAccounts;
  const notifications = business.tgAdminNotifications;
  if (!everyRow(admins, isTgAdminAccountRow) ||
    !everyRow(notifications, isTgAdminNotificationRow) ||
    !hasUniqueValues(admins, (admin) => admin.id) ||
    !hasUniqueValues(admins, (admin) => admin.tgUserId) ||
    !hasUniqueValues(admins, (admin) => admin.backendOperator) ||
    !hasUniqueValues(notifications, (notification) => notification.id) ||
    !hasUniqueValues(
      notifications,
      (notification) => `${notification.orderId}:${notification.adminId}`,
    )) {
    return false;
  }
  const adminIds = new Set(admins.map((admin) => admin.id));
  const orderIds = new Set(
    business.verificationCodeOrders.map((order) => order.id),
  );
  if (!notifications.every(
    (notification) =>
      adminIds.has(notification.adminId) && orderIds.has(notification.orderId),
  )) {
    return false;
  }
  return business.verificationCodeOrders.every((order) => {
    const timelineAdminsAreValid = order.timeline.every(
      (event) => event.adminId === null || adminIds.has(event.adminId),
    );
    if (!timelineAdminsAreValid) return false;
    if (order.claimedBy === null) return true;
    const owner = admins.find((admin) => String(admin.id) === order.claimedBy);
    if (!owner) return false;
    return order.status !== "PROCESSING" || owner.enabled;
  });
}

function hasEmptyDetectionFields(row) {
  return row.receivedAmount === null &&
    row.fromAddress === null &&
    row.txHash === null &&
    row.detectedAt === null;
}

function hasNoReviewKind(row) {
  return row.reviewKind === undefined || row.reviewKind === null;
}

function hasNoPreviousStatus(row) {
  return row.previousStatus === undefined || row.previousStatus === null;
}

function hasNoTerminalFields(row) {
  return row.confirmedAt === null &&
    row.cancelledAt === null &&
    row.reviewReason === null &&
    hasNoReviewKind(row) &&
    hasNoPreviousStatus(row) &&
    row.reviewedAt === null;
}

function hasExactDetectedPayment(row) {
  return hasCentPrecision(row.receivedAmount) &&
    row.receivedAmount === row.payableAmount &&
    isNormalizedTxHash(row.txHash) &&
    isTimestamp(row.detectedAt);
}

function isRechargeOrderStatusMatrixValid(row) {
  if (row.status === "PENDING") {
    return row.confirmations === 0 &&
      hasEmptyDetectionFields(row) && hasNoTerminalFields(row);
  }
  if (["DETECTED", "CONFIRMING"].includes(row.status)) {
    return row.confirmations >= 1 &&
      hasExactDetectedPayment(row) && hasNoTerminalFields(row);
  }
  if (row.status === "SUCCESS") {
    return row.confirmations === row.requiredConfirmations &&
      hasExactDetectedPayment(row) &&
      isTimestamp(row.confirmedAt) &&
      row.cancelledAt === null &&
      row.reviewReason === null &&
      hasNoReviewKind(row) &&
      hasNoPreviousStatus(row) &&
      row.reviewedAt === null;
  }
  if (row.status === "REVIEW") {
    const hasNoDetection = hasEmptyDetectionFields(row);
    const hasCompleteDetection =
      isFiniteNumber(row.receivedAmount) &&
      row.receivedAmount > 0 &&
      isNormalizedTxHash(row.txHash) &&
      isTimestamp(row.detectedAt);
    const preservesSuccessfulAudit =
      row.reviewKind === RECHARGE_EFFECTS_REVIEW_KIND &&
      row.previousStatus === "SUCCESS";
    const hasValidConfirmationEvidence = hasNoDetection
      ? row.confirmations === 0
      : row.confirmations >= 1;
    return hasValidConfirmationEvidence &&
      (hasNoDetection || hasCompleteDetection) &&
      isNonEmptyString(row.reviewReason) &&
      isTimestamp(row.reviewedAt) &&
      (
        preservesSuccessfulAudit
          ? isTimestamp(row.confirmedAt)
          : row.confirmedAt === null
      ) &&
      row.cancelledAt === null;
  }
  if (row.status === "EXPIRED") {
    return row.confirmations === 0 &&
      hasEmptyDetectionFields(row) && hasNoTerminalFields(row);
  }
  if (row.status === "CANCELLED") {
    return row.confirmations === 0 &&
      hasEmptyDetectionFields(row) &&
      isTimestamp(row.cancelledAt) &&
      row.confirmedAt === null &&
      row.reviewReason === null &&
      hasNoReviewKind(row) &&
      hasNoPreviousStatus(row) &&
      row.reviewedAt === null;
  }
  return false;
}

function isQuarantinedRechargeReview(order) {
  return order.status === "REVIEW" &&
    order.reviewKind === RECHARGE_EFFECTS_REVIEW_KIND &&
    ["DETECTED", "CONFIRMING", "SUCCESS"].includes(order.previousStatus) &&
    hasExactDetectedPayment(order);
}

function hasUniqueValuesOrQuarantinedDuplicates(
  collection,
  selector,
  quarantinedOrderIds,
) {
  const groups = new Map();
  for (const row of collection) {
    const key = selector(row);
    const group = groups.get(key) ?? [];
    group.push(row);
    groups.set(key, group);
  }
  return [...groups.values()].every(
    (group) => group.length === 1 || (
      group.every(
        (row) =>
          row.method === "TRC20" &&
          quarantinedOrderIds.has(row.referenceOrderId),
      ) &&
      new Set(group.map((row) => row.referenceOrderId)).size === 1
    ),
  );
}

function hasValidRechargeCollections(business) {
  const orders = business.rechargeOrders;
  const records = business.rechargeRecords;
  const quarantinedOrders = orders.filter(isQuarantinedRechargeReview);
  const quarantinedOrderIds = new Set(
    quarantinedOrders.map((order) => order.id),
  );
  const activeOrders = orders.filter((order) =>
    ["PENDING", "DETECTED", "CONFIRMING"].includes(order.status)
  );
  const orderHashes = orders.filter((order) => order.txHash !== null);
  const recordHashes = records.filter((record) => record.txHash !== undefined);
  if (
    !hasUniqueValues(orders, (order) => order.id) ||
    !hasUniqueValues(orders, (order) => order.rechargeNo) ||
    !hasUniqueValues(records, (record) => record.id) ||
    !hasUniqueValuesOrQuarantinedDuplicates(
      records,
      (record) => record.rechargeNo,
      quarantinedOrderIds,
    ) ||
    !hasUniqueValues(business.accountTransactions, (row) => row.id) ||
    !hasUniqueValues(orderHashes, (order) => normalizeTxHash(order.txHash)) ||
    !hasUniqueValuesOrQuarantinedDuplicates(
      recordHashes,
      (record) => normalizeTxHash(record.txHash),
      quarantinedOrderIds,
    ) ||
    !hasUniqueValues(activeOrders, (order) => order.userId) ||
    !hasUniqueValues(
      activeOrders,
      (order) =>
        `${order.baseAmount}:${Math.round(order.decimalSuffix * 100)}`,
    )
  ) {
    return false;
  }

  const trc20Records = records.filter((record) => record.method === "TRC20");
  for (const record of trc20Records) {
    const matchingOrders = orders.filter(
      (order) => order.id === record.referenceOrderId,
    );
    if (matchingOrders.length !== 1) return false;
    const order = matchingOrders[0];
    const isSuccessEvidence = order.status === "SUCCESS";
    const isQuarantinedEvidence = quarantinedOrderIds.has(order.id);
    if (!isSuccessEvidence && !isQuarantinedEvidence) {
      return false;
    }
    const sameHashOrders = orders.filter(
      (item) =>
        item.txHash !== null &&
        normalizeTxHash(item.txHash) === normalizeTxHash(record.txHash),
    );
    if (
      sameHashOrders.some((item) => item.id !== order.id) ||
      (isSuccessEvidence && sameHashOrders.length !== 1)
    ) {
      return false;
    }
    if (isQuarantinedEvidence) continue;
    if (
      order.userId !== record.userId ||
      order.receivedAmount !== record.amount ||
      order.rechargeNo !== record.rechargeNo ||
      normalizeTxHash(order.txHash) !== normalizeTxHash(record.txHash)
    ) {
      return false;
    }
    const matchingTransactions = business.accountTransactions.filter(
      (transaction) =>
        transaction.referenceNo === record.rechargeNo,
    );
    if (
      matchingTransactions.length !== 1 ||
      matchingTransactions[0].type !== "RECHARGE" ||
      matchingTransactions[0].userId !== record.userId ||
      matchingTransactions[0].amount !== record.amount
    ) {
      return false;
    }
  }
  for (const order of orders.filter((item) => item.status === "SUCCESS")) {
    if (
      trc20Records.filter((record) => record.referenceOrderId === order.id)
        .length !== 1
    ) {
      return false;
    }
  }
  for (const order of quarantinedOrders) {
    if (
      trc20Records.filter((record) => record.referenceOrderId === order.id)
        .length === 0
    ) {
      return false;
    }
  }
  return true;
}

function getQuarantinedBalanceContexts(business) {
  const contexts = new Map();
  for (const order of business.rechargeOrders.filter(
    isQuarantinedRechargeReview,
  )) {
    const records = business.rechargeRecords.filter(
      (record) =>
        record.method === "TRC20" &&
        record.referenceOrderId === order.id,
    );
    const referenceNumbers = new Set([
      order.rechargeNo,
      ...records.map((record) => record.rechargeNo),
    ]);
    const relatedTransactions = business.accountTransactions.filter(
      (transaction) => referenceNumbers.has(transaction.referenceNo),
    );
    const affectedUserIds = new Set([
      order.userId,
      ...records.map((record) => record.userId),
      ...relatedTransactions.map((transaction) => transaction.userId),
    ]);
    const eventAt = [
      order.detectedAt,
      order.confirmedAt,
      ...records.map((record) => record.createdAt),
      ...relatedTransactions.map((transaction) => transaction.createdAt),
      order.reviewedAt,
    ]
      .filter(isTimestamp)
      .map(timestampValue)
      .sort((a, b) => a - b)[0];
    for (const userId of affectedUserIds) {
      const userContexts = contexts.get(userId) ?? [];
      userContexts.push({
        amount: order.receivedAmount,
        eventAt,
        referenceNumbers,
      });
      contexts.set(userId, userContexts);
    }
  }
  return contexts;
}

function expandQuarantinedBalances(balances, amount) {
  const expanded = new Set();
  for (const balance of balances) {
    for (const candidate of [
      roundMoney(balance - amount),
      balance,
      roundMoney(balance + amount),
    ]) {
      if (candidate >= 0) expanded.add(candidate);
    }
  }
  return expanded;
}

function hasConsistentAccountBalances(business) {
  const quarantinedContexts = getQuarantinedBalanceContexts(business);
  for (const user of business.users) {
    const contexts = [...(quarantinedContexts.get(user.userId) ?? [])]
      .sort((a, b) => a.eventAt - b.eventAt);
    const transactions = business.accountTransactions.filter(
      (item) => item.userId === user.userId,
    );
    let balances = new Set([0]);
    let contextIndex = 0;
    let previousCreatedAt = null;
    for (const transaction of transactions) {
      const transactionCreatedAt = timestampValue(transaction.createdAt);
      if (
        previousCreatedAt !== null &&
        transactionCreatedAt < previousCreatedAt
      ) {
        return false;
      }
      previousCreatedAt = transactionCreatedAt;
      while (
        contextIndex < contexts.length &&
        contexts[contextIndex].eventAt <= transactionCreatedAt
      ) {
        balances = expandQuarantinedBalances(
          balances,
          contexts[contextIndex].amount,
        );
        contextIndex += 1;
      }
      const isRelated = contexts.some((context) =>
        context.referenceNumbers.has(transaction.referenceNo)
      );
      if (isRelated) continue;
      const beforeBalance = roundMoney(transaction.beforeBalance);
      const amount = roundMoney(transaction.amount);
      const afterBalance = roundMoney(transaction.afterBalance);
      if (
        !balances.has(beforeBalance) ||
        afterBalance !== roundMoney(beforeBalance + amount)
      ) {
        return false;
      }
      balances = new Set([afterBalance]);
    }
    while (contextIndex < contexts.length) {
      balances = expandQuarantinedBalances(
        balances,
        contexts[contextIndex].amount,
      );
      contextIndex += 1;
    }
    if (!balances.has(roundMoney(user.balance))) return false;
  }
  return true;
}

function isValidBusinessStateWithRows(
  business,
  userValidator,
  transactionValidator,
) {
  if (!isRecord(business) || !isTimestamp(business.now)) return false;
  if (!everyRow(business.numbers, isNumberRow)) return false;
  if (!everyRow(business.packages, isPackageRow)) return false;
  if (!everyRow(business.rentals, isRentalRow)) return false;
  if (!everyRow(business.users, userValidator)) return false;
  if (!everyRow(business.rechargeRecords, isRechargeRow)) return false;
  if (!everyRow(business.accountTransactions, transactionValidator)) {
    return false;
  }
  if (!everyRow(business.assetPurchaseRecords, isAssetPurchaseRow)) return false;
  if (!isRechargeSettings(business.rechargeSettings)) return false;
  if (!everyRow(business.rechargeOrders, isRechargeOrderRow)) return false;
  if (!hasValidRechargeCollections(business)) return false;
  if (!hasConsistentAccountBalances(business)) return false;

  const userIds = new Set(business.users.map((user) => user.userId));
  const demoUser = business.users.find((user) => user.userId === CLIENT_USER_ID);
  if (!demoUser || demoUser.userName !== "telegram_demo") return false;
  return [
    ...business.rentals,
    ...business.rechargeRecords,
    ...business.accountTransactions,
    ...business.assetPurchaseRecords,
    ...business.rechargeOrders,
  ].every((row) => userIds.has(row.userId));
}

function isValidVersionFourBusinessState(business) {
  const normalized = normalizeLegacyRechargeFromAddresses(business);
  return isValidBusinessStateWithRows(
    normalized,
    isVersionFourUserRow,
    isVersionFourTransactionRow,
  );
}

function isValidVersionSixBusinessState(business) {
  return isValidBusinessStateWithRows(
    business,
    isUserRow,
    isTransactionRow,
  );
}

function isValidVersionSevenBusinessState(business) {
  return isValidVersionSixBusinessState(business) &&
    everyRow(
      business.verificationCodeOrders,
      isVersionSevenVerificationCodeOrderRow,
    ) &&
    hasValidVerificationCodeCollections(business);
}

function isValidVersionEightBusinessState(business) {
  return isValidVersionSixBusinessState(business) &&
    everyRow(business.verificationCodeOrders, isVerificationCodeOrderRow) &&
    hasValidVerificationCodeCollections(business) &&
    hasValidTgAdminCollections(business);
}

function isValidVersionNineBusinessState(business) {
  return isValidVersionEightBusinessState(business) &&
    business.packages.every(
      (packageItem) => typeof packageItem.autoMatchNewNumbers === "boolean",
    );
}

function isValidUsernameBusinessState(business) {
  if (!Array.isArray(business.usernameProducts) || !Array.isArray(business.usernamePackages) ||
    !Array.isArray(business.usernameRentalOrders) || !Array.isArray(business.usernameAdminNotifications)) return false;
  const productIds = new Set(business.usernameProducts.map((row) => row.id));
  const packageIds = new Set(business.usernamePackages.map((row) => row.id));
  const orderIds = new Set(business.usernameRentalOrders.map((row) => row.id));
  const adminIds = new Set(business.tgAdminAccounts.map((row) => row.id));
  if (productIds.size !== business.usernameProducts.length || packageIds.size !== business.usernamePackages.length || orderIds.size !== business.usernameRentalOrders.length) return false;
  if (!business.usernameProducts.every((row) => isRecord(row) && Number.isInteger(row.id) && /^@[A-Za-z0-9_]{4,32}$/.test(row.username) && ["FOUR_CHAR", "OG"].includes(row.category) && Number.isInteger(row.priority) && row.priority >= 1)) return false;
  if (!business.usernamePackages.every((row) => isRecord(row) && Number.isInteger(row.id) && isNonEmptyString(row.name) && [30, 60, 90].includes(row.durationDays) && hasCentPrecision(row.basePrice) && typeof row.autoMatchNewUsernames === "boolean" && typeof row.enabled === "boolean" && Array.isArray(row.usernameIds) && row.usernameIds.every((id) => productIds.has(id)) && Array.isArray(row.excludedUsernameIds) && row.excludedUsernameIds.every((id) => productIds.has(id)))) return false;
  if (!business.usernameRentalOrders.every((row) => isRecord(row) && Number.isInteger(row.id) && productIds.has(row.usernameId) && packageIds.has(row.packageId) && isNonEmptyString(row.orderNo) && isNonEmptyString(row.userId) && isNonEmptyString(row.userName) && Array.isArray(row.timeline))) return false;
  return business.usernameAdminNotifications.every((row) => isRecord(row) && Number.isInteger(row.id) && orderIds.has(row.orderId) && adminIds.has(row.adminId) && ["PAID_WAITING_PROFILE", "PROFILE_SUBMITTED", "EXPIRING_SOON", "UNBIND_REQUIRED"].includes(row.type));
}

function isValidBusinessState(business) {
  return isValidVersionNineBusinessState(business) && isValidUsernameBusinessState(business);
}

function normalizeLegacyRechargeFromAddresses(business) {
  if (!isRecord(business) || !Array.isArray(business.rechargeOrders)) {
    return business;
  }
  const normalized = structuredClone(business);
  normalized.rechargeOrders = normalized.rechargeOrders.map((order) =>
    isRecord(order) ? { ...order, fromAddress: null } : order
  );
  return normalized;
}

function isValidVersionFiveBusinessState(business) {
  return isValidVersionSixBusinessState(
    normalizeLegacyRechargeFromAddresses(business),
  );
}

function isValidVersionSixClientState(client, business) {
  return isRecord(client) &&
    isNonEmptyString(client.scene) &&
    client.userId === CLIENT_USER_ID &&
    (client.selectedCategory === null || isNonEmptyString(client.selectedCategory)) &&
    Number.isInteger(client.numberPage) && client.numberPage >= 1 &&
    Number.isInteger(client.recordPage) && client.recordPage >= 1 &&
    isNullableId(client.selectedNumberId) &&
    isNullableId(client.selectedPackageId) &&
    isNullableId(client.activeOrderId) &&
    isNullableId(client.activeRentalId) &&
    isNullableId(client.activeRechargeOrderId) &&
    (
      client.activeRechargeOrderId === null ||
      business.rechargeOrders.some(
        (order) => order.id === client.activeRechargeOrderId,
      )
    ) &&
    (client.appliedCoupon === null || isNonEmptyString(client.appliedCoupon)) &&
    ["PERSONAL_CENTER", "ORDER_PENDING"].includes(client.rechargeReturnScene) &&
    Array.isArray(client.messages) &&
    Array.isArray(client.usageRecords);
}

function isValidClientState(client, business) {
  return isValidVersionSixClientState(client, business) &&
    (client.activeCodeOrderId === null ||
      (Number.isInteger(client.activeCodeOrderId) &&
        business.verificationCodeOrders.some(
          (order) =>
            order.id === client.activeCodeOrderId &&
            order.userId === client.userId &&
            order.rentalId === client.activeRentalId,
        ))) &&
    (client.selectedUsernameCategory === null || ["FOUR_CHAR", "OG"].includes(client.selectedUsernameCategory)) &&
    isNullableId(client.selectedUsernameId) &&
    isNullableId(client.selectedUsernamePackageId) &&
    isNullableId(client.activeUsernameOrderId) &&
    (client.activeUsernameOrderId === null || business.usernameRentalOrders.some((order) => order.id === client.activeUsernameOrderId && order.userId === client.userId));
}

function migrateVersionThreeToFour(parsed) {
  const business = parsed?.business;
  const settings = business?.rechargeSettings;
  if (
    !isRecord(parsed) ||
    parsed.version !== VERSION_THREE ||
    !isRecord(business) ||
    !isRecord(settings) ||
    settings.network !== "TRC20" ||
    !isNonEmptyString(settings.receivingAddress) ||
    !Number.isInteger(settings.minBaseAmount) ||
    settings.minBaseAmount <= 0 ||
    !Number.isInteger(settings.maxBaseAmount) ||
    settings.maxBaseAmount < settings.minBaseAmount ||
    !Number.isInteger(settings.expiryMinutes) ||
    settings.expiryMinutes <= 0 ||
    settings.decimalPrecision !== undefined ||
    settings.requiredConfirmations !== undefined ||
    settings.autoCredit !== undefined ||
    !Array.isArray(business.rechargeOrders) ||
    !Array.isArray(business.users)
  ) {
    throw new Error("invalid version 3 state");
  }

  const migrated = structuredClone(parsed);
  migrated.version = VERSION_FOUR;
  migrated.business.rechargeSettings = {
    ...migrated.business.rechargeSettings,
    network: "USDT-TRC20",
    decimalPrecision: 2,
    requiredConfirmations: DEFAULT_REQUIRED_CONFIRMATIONS,
    autoCredit: true,
  };
  migrated.business.rechargeOrders = migrated.business.rechargeOrders.map(
    (order) => {
      if (
        !isRecord(order) ||
        order.userName !== undefined ||
        order.network !== undefined ||
        order.address !== undefined ||
        order.requiredConfirmations !== undefined ||
        order.confirmations !== undefined
      ) {
        throw new Error("invalid version 3 recharge order");
      }
      const user = migrated.business.users.find(
        (item) => item.userId === order.userId,
      );
      if (!user || !isNonEmptyString(user.userName)) {
        throw new Error("missing version 3 recharge user");
      }
      const hasDetection = order.detectedAt !== null;
      const confirmations = order.status === "SUCCESS"
        ? DEFAULT_REQUIRED_CONFIRMATIONS
        : hasDetection
          ? 1
          : 0;
      return {
        ...order,
        userName: user.userName,
        network: "USDT-TRC20",
        address: settings.receivingAddress,
        requiredConfirmations: DEFAULT_REQUIRED_CONFIRMATIONS,
        confirmations,
      };
    },
  );
  return migrated;
}

function classifyVersionFourTransaction(transaction, business) {
  if (transaction.type === "RECHARGE") {
    return {
      usageCategory: FUND_CATEGORIES.RECHARGE,
      referenceType: REFERENCE_TYPES.RECHARGE_ORDER,
    };
  }
  if (transaction.type === "ADMIN_CREDIT") {
    return {
      usageCategory: FUND_CATEGORIES.ADMIN_CREDIT,
      referenceType: REFERENCE_TYPES.ADMIN_OPERATION,
    };
  }
  if (transaction.type === "ADMIN_DEBIT") {
    return {
      usageCategory: FUND_CATEGORIES.ADMIN_DEBIT,
      referenceType: REFERENCE_TYPES.ADMIN_OPERATION,
    };
  }
  if (transaction.type !== "BALANCE_PAYMENT") {
    throw new Error("unknown version 4 transaction type");
  }

  const matchingRentals = business.rentals.filter(
    (rental) =>
      rental.orderNo === transaction.referenceNo &&
      rental.userId === transaction.userId,
  );
  if (matchingRentals.length !== 1) {
    return {
      usageCategory: FUND_CATEGORIES.OTHER_CONSUMPTION,
      referenceType: REFERENCE_TYPES.NONE,
    };
  }
  const [rental] = matchingRentals;
  const usageCategory = rental.orderKind === "RENEWAL"
    ? FUND_CATEGORIES.RENTAL_RENEWAL
    : rental.orderKind === "UPGRADE"
      ? FUND_CATEGORIES.PACKAGE_UPGRADE
      : FUND_CATEGORIES.NUMBER_RENTAL;
  return {
    usageCategory,
    referenceType: REFERENCE_TYPES.RENTAL_ORDER,
  };
}

function migrateVersionFourToFive(parsed) {
  if (
    !isRecord(parsed) ||
    parsed.version !== VERSION_FOUR ||
    !isValidVersionFourBusinessState(parsed.business) ||
    !isValidVersionSixClientState(parsed.client, parsed.business)
  ) {
    throw new Error("invalid version 4 state");
  }

  const migrated = structuredClone(parsed);
  migrated.business.users = migrated.business.users.map((user) => ({
    ...user,
    balance: normalizeLegacyCentAmount(user.balance),
  }));
  migrated.business.accountTransactions =
    migrated.business.accountTransactions.map((transaction) => ({
      ...transaction,
      amount: normalizeLegacyCentAmount(transaction.amount),
      beforeBalance: normalizeLegacyCentAmount(transaction.beforeBalance),
      afterBalance: normalizeLegacyCentAmount(transaction.afterBalance),
      ...classifyVersionFourTransaction(transaction, migrated.business),
    }));
  migrated.version = VERSION_FIVE;
  if (
    !isValidVersionFiveBusinessState(migrated.business) ||
    !isValidVersionSixClientState(migrated.client, migrated.business)
  ) {
    throw new Error("invalid migrated version 5 state");
  }
  return migrated;
}

function migrateVersionFiveToSix(parsed) {
  if (
    !isRecord(parsed) ||
    parsed.version !== VERSION_FIVE ||
    !isValidVersionFiveBusinessState(parsed.business) ||
    !isValidVersionSixClientState(parsed.client, parsed.business)
  ) {
    throw new Error("invalid version 5 state");
  }
  const migrated = structuredClone(parsed);
  migrated.version = VERSION_SIX;
  migrated.business.rechargeOrders = migrated.business.rechargeOrders.map(
    (order) => ({ ...order, fromAddress: null }),
  );
  return migrated;
}

function migrateVersionSixToSeven(parsed) {
  if (
    !isRecord(parsed) ||
    parsed.version !== VERSION_SIX ||
    !isValidVersionSixBusinessState(parsed.business) ||
    !isValidVersionSixClientState(parsed.client, parsed.business)
  ) {
    throw new Error("invalid version 6 state");
  }
  const migrated = structuredClone(parsed);
  migrated.version = VERSION_SEVEN;
  migrated.business.verificationCodeOrders = [];
  migrated.client.activeCodeOrderId = null;
  return migrated;
}

function timelineEvent(id, event, adminId, source, reason, createdAt) {
  return { id, event, adminId, source, reason, createdAt };
}

function createMigratedTimeline(order, ownerId) {
  const adminId = ownerId === null ? null : Number(ownerId);
  const timeline = [];
  if (order.processingAt && adminId !== null) {
    timeline.push(timelineEvent(
      timeline.length + 1,
      "CLAIMED",
      adminId,
      "WEB_ADMIN",
      null,
      order.processingAt,
    ));
  }
  if (order.status === "COMPLETED") {
    timeline.push(timelineEvent(
      timeline.length + 1,
      "COMPLETED",
      adminId,
      "WEB_ADMIN",
      null,
      order.completedAt,
    ));
  } else if (order.status === "FAILED") {
    timeline.push(timelineEvent(
      timeline.length + 1,
      "FAILED",
      adminId,
      "WEB_ADMIN",
      order.failureReason,
      order.failedAt,
    ));
  } else if (order.status === "EXPIRED") {
    timeline.push(timelineEvent(
      timeline.length + 1,
      "EXPIRED",
      adminId,
      "SYSTEM",
      null,
      order.expiresAt,
    ));
  }
  return timeline;
}

function migrateVersionSevenToEight(parsed) {
  if (
    !isRecord(parsed) ||
    parsed.version !== VERSION_SEVEN ||
    !isValidVersionSevenBusinessState(parsed.business) ||
    !isValidClientState(parsed.client, parsed.business)
  ) {
    throw new Error("invalid version 7 state");
  }
  const migrated = structuredClone(parsed);
  migrated.version = VERSION_EIGHT;
  migrated.business.tgAdminAccounts = structuredClone(tgAdminAccountFixtures);
  migrated.business.tgAdminNotifications = [];
  const adminByOperator = new Map(
    migrated.business.tgAdminAccounts.flatMap((admin) => [
      [admin.backendOperator, admin],
      [String(admin.id), admin],
    ]),
  );

  for (const order of migrated.business.verificationCodeOrders) {
    const legacyHandler = order.handler;
    let owner = legacyHandler === null ? null : adminByOperator.get(legacyHandler);
    if (!owner && legacyHandler !== null && order.status !== "PROCESSING") {
      const id = Math.max(
        0,
        ...migrated.business.tgAdminAccounts.map((admin) => admin.id),
      ) + 1;
      owner = {
        id,
        tgUserId: `legacy-${id}`,
        username: `legacy_admin_${id}`,
        displayName: legacyHandler,
        backendOperator: legacyHandler,
        enabled: false,
        notifyNewOrders: false,
        createdAt: migrated.business.now,
        updatedAt: migrated.business.now,
      };
      migrated.business.tgAdminAccounts.push(owner);
      adminByOperator.set(owner.backendOperator, owner);
      adminByOperator.set(String(owner.id), owner);
    }

    if (order.status === "PROCESSING" && !owner) {
      order.status = "PENDING";
      order.handler = null;
      order.claimedBy = null;
      order.processingAt = null;
      order.timeline = [timelineEvent(
        1,
        "MIGRATED_RELEASE",
        null,
        "MIGRATION",
        "旧处理人无法映射，订单已自动释放",
        migrated.business.now,
      )];
      continue;
    }

    const ownerId = owner === null ? null : String(owner.id);
    order.handler = ownerId;
    order.claimedBy = ownerId;
    order.timeline = createMigratedTimeline(order, ownerId);
  }

  let business = migrated.business;
  for (const order of business.verificationCodeOrders) {
    if (!["PENDING", "PROCESSING"].includes(order.status)) continue;
    business = ensureVerificationCodeOrderNotifications(
      business,
      order.id,
      business.now,
    ).business;
  }
  migrated.business = business;
  if (!isValidVersionEightBusinessState(migrated.business) ||
    !isValidClientState(migrated.client, migrated.business)) {
    throw new Error("invalid migrated version 8 state");
  }
  return migrated;
}

function migrateVersionEightToNine(parsed) {
  if (
    !isRecord(parsed) ||
    parsed.version !== VERSION_EIGHT ||
    !isValidVersionEightBusinessState(parsed.business) ||
    !isValidClientState(parsed.client, parsed.business)
  ) {
    throw new Error("invalid version 8 state");
  }
  const migrated = structuredClone(parsed);
  migrated.version = VERSION_NINE;
  migrated.business.packages = migrated.business.packages.map((item) => ({
    ...item,
    autoMatchNewNumbers: item.scopeType === "ALL",
  }));
  if (!isValidVersionNineBusinessState(migrated.business) ||
    !isValidClientState(migrated.client, migrated.business)) {
    throw new Error("invalid migrated version 9 state");
  }
  return migrated;
}

function migrateVersionNineToTen(parsed) {
  if (!isRecord(parsed) || parsed.version !== VERSION_NINE || !isValidVersionNineBusinessState(parsed.business)) {
    throw new Error("invalid version 9 state");
  }
  const migrated = structuredClone(parsed);
  migrated.version = TELEGRAM_STATE_VERSION;
  const fixtures = createUsernameRentalFixtures();
  for (const [key, value] of Object.entries(fixtures)) {
    if (migrated.business[key] === undefined) migrated.business[key] = value;
  }
  const clientDefaults = {
    selectedUsernameCategory: null, selectedUsernameId: null,
    selectedUsernamePackageId: null, activeUsernameOrderId: null,
  };
  for (const [key, value] of Object.entries(clientDefaults)) {
    if (migrated.client[key] === undefined) migrated.client[key] = value;
  }
  if (!isValidBusinessState(migrated.business) || !isValidClientState(migrated.client, migrated.business)) throw new Error("invalid migrated version 10 state");
  return migrated;
}

export function loadPersistedPrototype(
  storageValue,
  fallbackBusinessState,
  fallbackClientState,
) {
  try {
    const stored = JSON.parse(storageValue ?? "");
    let parsed = stored;
    if (parsed.version === VERSION_THREE) {
      parsed = migrateVersionThreeToFour(parsed);
    }
    if (parsed.version === VERSION_FOUR) {
      parsed = migrateVersionFourToFive(parsed);
    }
    if (parsed.version === VERSION_FIVE) {
      parsed = migrateVersionFiveToSix(parsed);
    }
    if (parsed.version === VERSION_SIX) {
      parsed = migrateVersionSixToSeven(parsed);
    }
    if (parsed.version === VERSION_SEVEN) {
      parsed = migrateVersionSevenToEight(parsed);
    }
    if (parsed.version === VERSION_EIGHT) {
      parsed = migrateVersionEightToNine(parsed);
    }
    if (parsed.version === VERSION_NINE) {
      parsed = migrateVersionNineToTen(parsed);
    }
    if (
      parsed.version !== TELEGRAM_STATE_VERSION ||
      !isValidBusinessState(parsed.business) ||
      !isValidClientState(parsed.client, parsed.business)
    ) {
      throw new Error("incompatible state");
    }
    return {
      business: structuredClone(parsed.business),
      client: structuredClone(parsed.client),
    };
  } catch {
    return {
      business: structuredClone(fallbackBusinessState),
      client: structuredClone(fallbackClientState),
    };
  }
}

export function getClientNumbers(numbers, category, page = 1, pageSize = 5) {
  const filtered = sortNumbersByPriority(
    numbers.filter((item) => !category || item.category === category),
  );
  return paginateRows(filtered, page, pageSize);
}

export function getApplicablePackages(packages, numberId) {
  return [...packages]
    .filter(
      (item) =>
        item.enabled &&
        (item.scopeType === "ALL"
          ? !(item.excludedNumberIds ?? []).includes(numberId)
          : item.numberIds.includes(numberId)),
    )
    .sort((a, b) => a.sort - b.sort || a.id - b.id);
}

export function getAutoMatchPackageIds(packages) {
  return [...packages]
    .filter((item) => item.enabled && item.autoMatchNewNumbers)
    .sort((a, b) => a.sort - b.sort || a.id - b.id)
    .map((item) => item.id);
}

export function getNumberPackageSelection(packages, numberId) {
  return getApplicablePackages(packages, numberId).map((item) => item.id);
}

export function applyNumberPackageSelection(
  packages,
  numberId,
  selectedPackageIds,
) {
  const selected = new Set(selectedPackageIds);
  return packages.map((item) => {
    if (!item.enabled) return structuredClone(item);
    if (item.scopeType === "ALL") {
      const exclusions = new Set(item.excludedNumberIds ?? []);
      if (selected.has(item.id)) exclusions.delete(numberId);
      else exclusions.add(numberId);
      return { ...item, excludedNumberIds: [...exclusions] };
    }
    const numberIds = new Set(item.numberIds);
    if (selected.has(item.id)) numberIds.add(numberId);
    else numberIds.delete(numberId);
    return { ...item, numberIds: [...numberIds] };
  });
}

export function getClientOrderTotal(order) {
  return Math.max(
    0,
    Number(order.originalAmount ?? 0) +
      Number(order.extraAmount ?? 0) -
      Number(order.discountAmount ?? 0),
  );
}

function compactUtc(value) {
  return new Date(value)
    .toISOString()
    .replace(/\D/g, "")
    .slice(0, 14);
}

function releaseNumber(number) {
  number.status = "AVAILABLE";
  number.currentUser = null;
  number.rentalId = null;
  number.startedAt = null;
  number.endsAt = null;
}

export function createPendingOrder(
  businessState,
  clientState,
  numberId,
  packageId,
  nowIso,
) {
  const business = structuredClone(businessState);
  const client = structuredClone(clientState);
  const number = business.numbers.find((item) => item.id === numberId);
  const packageItem = business.packages.find((item) => item.id === packageId);

  if (!number || number.status !== "AVAILABLE") {
    throw new Error("该号码暂不可租");
  }
  if (
    !packageItem ||
    !getApplicablePackages(business.packages, numberId).some(
      (item) => item.id === packageId,
    )
  ) {
    throw new Error("该套餐暂不可用");
  }

  const id =
    Math.max(0, ...business.rentals.map((item) => Number(item.id) || 0)) + 1;
  const extraAmount =
    packageItem.mode === "UNLIMITED"
      ? packageItem.unlimitedExtraFee * (packageItem.durationDays / 30)
      : 0;
  const order = {
    id,
    orderNo: `GYRENT${compactUtc(nowIso)}${String(id).padStart(4, "0")}`,
    rentalNo: null,
    orderKind: "INITIAL",
    userName: "telegram_demo",
    userId: "TG88800001",
    numberId,
    packageId,
    packageNameSnapshot: packageItem.name,
    durationDays: packageItem.durationDays,
    packageMode: packageItem.mode,
    totalUsageCount:
      packageItem.mode === "LIMITED"
        ? packageItem.includedUsageCount
        : null,
    usedUsageCount: 0,
    originalAmount: packageItem.basePrice,
    extraAmount,
    discountAmount: 0,
    payableAmount: packageItem.basePrice + extraAmount,
    paidAmount: 0,
    paymentMethod: null,
    paymentStatus: "UNPAID",
    rentalStatus: "PENDING_PAYMENT",
    expiresAt: new Date(Date.parse(nowIso) + 600_000).toISOString(),
    startedAt: null,
    endsAt: null,
    createdAt: nowIso,
    usageRecords: [],
    actionRecords: [
      {
        id: 1,
        action: "创建订单",
        reason: "用户在客户端确认租赁",
        operator: "Telegram Bot",
        createdAt: nowIso,
        summary: "号码已锁定 10 分钟",
      },
    ],
  };

  number.status = "LOCKED";
  number.currentUser = order.userName;
  number.rentalId = id;
  business.rentals.push(order);
  client.activeOrderId = id;
  client.selectedNumberId = numberId;
  client.selectedPackageId = packageId;
  client.scene = "ORDER_PENDING";
  return { business, client, order };
}

export function cancelClientOrder(
  businessState,
  orderId,
  reason,
  nowIso,
) {
  const business = structuredClone(businessState);
  const order = business.rentals.find((item) => item.id === orderId);
  if (!order || order.rentalStatus !== "PENDING_PAYMENT") {
    throw new Error("当前订单不可取消");
  }
  const number = business.numbers.find((item) => item.id === order.numberId);
  order.rentalStatus = "CANCELLED";
  order.actionRecords.push({
    id: order.actionRecords.length + 1,
    action: "取消订单",
    reason,
    operator: "Telegram Bot",
    createdAt: nowIso,
    summary: "订单已取消，号码锁定已释放",
  });
  if (number?.rentalId === order.id) releaseNumber(number);
  return business;
}

export function applyClientCoupon(businessState, orderId, code) {
  const business = structuredClone(businessState);
  const order = business.rentals.find((item) => item.id === orderId);
  if (!order || order.rentalStatus !== "PENDING_PAYMENT") {
    throw new Error("当前订单不可使用优惠码");
  }
  if (order.couponCode) {
    throw new Error("该订单已经使用优惠码");
  }
  if ((code ?? "").trim().toUpperCase() !== "QTDAY10") {
    throw new Error("优惠码不存在或已经失效");
  }
  order.couponCode = "QTDAY10";
  order.discountAmount = Math.min(
    10,
    Number(order.originalAmount) + Number(order.extraAmount),
  );
  order.payableAmount = getClientOrderTotal(order);
  return business;
}

function currentRechargeOrder(businessState, clientState) {
  const order = businessState.rechargeOrders.find(
    (item) => item.id === clientState.activeRechargeOrderId,
  );
  if (!order) throw new Error("充值订单不存在");
  return order;
}

function rechargeClientResult(business, clientState, order, scene) {
  return {
    business,
    client: {
      ...clientState,
      scene,
      activeRechargeOrderId: order.id,
    },
    order,
  };
}

export function createClientRechargeOrder(
  businessState,
  clientState,
  baseAmount,
  nowIso,
) {
  const result = createRechargeOrder(
    businessState,
    clientState.userId,
    baseAmount,
    nowIso,
  );
  return {
    ...rechargeClientResult(
      result.state,
      clientState,
      result.order,
      "RECHARGE_ORDER",
    ),
    created: result.created,
  };
}

export function detectClientRechargeOrder(
  businessState,
  clientState,
  receivedAmount,
  txHash,
  nowIso,
) {
  const current = currentRechargeOrder(businessState, clientState);
  const business = detectRechargeOrder(
    businessState,
    current.id,
    receivedAmount,
    txHash,
    nowIso,
    "TUserDemoFromAddress88800001",
  );
  const order = currentRechargeOrder(business, clientState);
  return rechargeClientResult(
    business,
    clientState,
    order,
    order.status === "DETECTED" ? "RECHARGE_ORDER" : "RECHARGE_RESULT",
  );
}

export function confirmClientRechargeOrder(
  businessState,
  clientState,
  nowIso,
) {
  const current = currentRechargeOrder(businessState, clientState);
  const business = confirmRechargeOrder(businessState, current.id, nowIso);
  const order = currentRechargeOrder(business, clientState);
  return rechargeClientResult(
    business,
    clientState,
    order,
    "RECHARGE_RESULT",
  );
}

export function settleClientRechargeOrder(
  businessState,
  clientState,
  receivedAmount,
  txHash,
  nowIso,
) {
  const detected = detectClientRechargeOrder(
    businessState,
    clientState,
    receivedAmount,
    txHash,
    nowIso,
  );
  if (detected.order.status !== "DETECTED") return detected;
  return confirmClientRechargeOrder(
    detected.business,
    detected.client,
    nowIso,
  );
}

export function cancelClientRechargeOrder(
  businessState,
  clientState,
  nowIso,
) {
  const current = currentRechargeOrder(businessState, clientState);
  const business = cancelRechargeOrder(businessState, current.id, nowIso);
  const order = currentRechargeOrder(business, clientState);
  return rechargeClientResult(
    business,
    clientState,
    order,
    "RECHARGE_RESULT",
  );
}

export function expireClientRechargeOrders(
  businessState,
  clientState,
  nowIso,
) {
  const business = expireRechargeOrders(businessState, nowIso);
  const order = currentRechargeOrder(business, clientState);
  return rechargeClientResult(
    business,
    clientState,
    order,
    order.status === "EXPIRED" ? "RECHARGE_RESULT" : clientState.scene,
  );
}

function createServiceOrder(
  businessState,
  clientState,
  targetRental,
  kind,
  durationDays,
  payableAmount,
  nowIso,
) {
  const business = structuredClone(businessState);
  const client = structuredClone(clientState);
  const target = business.rentals.find((item) => item.id === targetRental.id);
  const id =
    Math.max(0, ...business.rentals.map((item) => Number(item.id) || 0)) + 1;
  const name =
    kind === "RENEWAL"
      ? `续租${durationDays}天`
      : "升级无限次套餐";
  const order = {
    id,
    orderNo: `GYRENT${compactUtc(nowIso)}${String(id).padStart(4, "0")}`,
    rentalNo: null,
    orderKind: kind,
    targetRentalId: target.id,
    userName: target.userName,
    userId: target.userId,
    numberId: target.numberId,
    packageId: target.packageId,
    packageNameSnapshot: name,
    durationDays,
    packageMode: target.packageMode,
    totalUsageCount: null,
    usedUsageCount: 0,
    originalAmount: payableAmount,
    extraAmount: 0,
    discountAmount: 0,
    payableAmount,
    paidAmount: 0,
    paymentMethod: null,
    paymentStatus: "UNPAID",
    rentalStatus: "PENDING_PAYMENT",
    expiresAt: new Date(Date.parse(nowIso) + 600_000).toISOString(),
    startedAt: null,
    endsAt: null,
    createdAt: nowIso,
    usageRecords: [],
    actionRecords: [
      {
        id: 1,
        action: "创建权益订单",
        reason: "用户在客户端确认",
        operator: "Telegram Bot",
        createdAt: nowIso,
        summary: name,
      },
    ],
  };
  business.rentals.push(order);
  client.activeOrderId = id;
  client.activeRentalId = target.id;
  client.scene = "ORDER_PENDING";
  return { business, client, order };
}

export function createRenewalOrder(
  businessState,
  clientState,
  rentalId,
  durationDays,
  nowIso,
) {
  const rental = businessState.rentals.find((item) => item.id === rentalId);
  if (!rental || !["ACTIVE", "QUOTA_USED"].includes(rental.rentalStatus)) {
    throw new Error("当前租赁不可续租");
  }
  if (rental.userId !== clientState.userId) {
    throw new Error("无权操作该租赁");
  }
  if (![30, 60, 90].includes(durationDays)) {
    throw new Error("续租周期无效");
  }
  const packageItem = getApplicablePackages(
    businessState.packages,
    rental.numberId,
  ).find(
    (item) =>
      item.durationDays === durationDays &&
      item.mode === rental.packageMode,
  );
  if (!packageItem) throw new Error("该号码暂无对应续租套餐");
  const extra = packageItem.mode === "UNLIMITED"
    ? packageItem.unlimitedExtraFee * (durationDays / 30)
    : 0;
  return createServiceOrder(
    businessState,
    clientState,
    rental,
    "RENEWAL",
    durationDays,
    packageItem.basePrice + extra,
    nowIso,
  );
}

export function createUpgradeOrder(
  businessState,
  clientState,
  rentalId,
  nowIso,
) {
  const rental = businessState.rentals.find((item) => item.id === rentalId);
  if (
    !rental ||
    !["ACTIVE", "QUOTA_USED"].includes(rental.rentalStatus) ||
    rental.packageMode !== "LIMITED"
  ) {
    throw new Error("当前租赁不可升级");
  }
  if (rental.userId !== clientState.userId) {
    throw new Error("无权操作该租赁");
  }
  const upgradePackage = getApplicablePackages(
    businessState.packages,
    rental.numberId,
  ).find(
    (item) =>
      item.mode === "UNLIMITED" &&
      item.durationDays === rental.durationDays,
  );
  if (!upgradePackage) throw new Error("该号码暂无无限次升级套餐");
  const remainingDays = Math.max(
    1,
    Math.ceil((Date.parse(rental.endsAt) - Date.parse(nowIso)) / 86_400_000),
  );
  return createServiceOrder(
    businessState,
    clientState,
    rental,
    "UPGRADE",
    0,
    upgradePackage.unlimitedExtraFee * Math.ceil(remainingDays / 30),
    nowIso,
  );
}

export function startClientVerificationCodeRequest(
  businessState,
  clientState,
  rentalId,
  nowIso,
) {
  const result = createVerificationCodeOrder(
    businessState,
    rentalId,
    clientState.userId,
    nowIso,
  );
  const notified = ensureVerificationCodeOrderNotifications(
    result.business,
    result.order.id,
    nowIso,
  );
  const order = notified.business.verificationCodeOrders.find(
    (item) => item.id === result.order.id,
  );
  const client = structuredClone(clientState);
  client.activeRentalId = rentalId;
  client.activeCodeOrderId = order.id;
  client.scene = "CODE_WAITING";
  delete client.lastVerificationCode;
  return { business: notified.business, client, order };
}

export function synchronizeClientVerificationCode(
  businessState,
  clientState,
) {
  const order = businessState.verificationCodeOrders?.find(
    (item) =>
      item.id === clientState.activeCodeOrderId &&
      item.userId === clientState.userId &&
      item.rentalId === clientState.activeRentalId,
  );
  if (!order) return clientState;

  const client = structuredClone(clientState);
  if (["PENDING", "PROCESSING"].includes(order.status)) {
    client.scene = "CODE_WAITING";
    return client;
  }
  if (["EXPIRED", "FAILED"].includes(order.status)) {
    client.scene = "CODE_FAILED";
    return client;
  }
  if (order.status !== "COMPLETED") return client;

  client.scene = "CODE_SUCCESS";
  client.lastVerificationCode = order.verificationCode;
  const alreadyRecorded = client.usageRecords.some(
    (record) => record.codeOrderId === order.id,
  );
  if (!alreadyRecorded) {
    const rental = businessState.rentals.find(
      (item) => item.id === order.rentalId,
    );
    const usageId =
      Math.max(0, ...client.usageRecords.map((item) => Number(item.id) || 0)) + 1;
    client.usageRecords.push({
      id: usageId,
      rentalId: order.rentalId,
      numberId: order.numberId,
      codeOrderId: order.id,
      platform: "Telegram",
      receivedAt: order.completedAt,
      verificationCode: order.verificationCode,
      deducted: rental?.packageMode === "LIMITED",
      result: "SUCCESS",
    });
  }
  return client;
}

export function completeClientPayment(
  businessState,
  clientState,
  orderId,
  method,
  nowIso,
) {
  let business = structuredClone(businessState);
  const client = structuredClone(clientState);
  let order = business.rentals.find((item) => item.id === orderId);
  if (!order || order.rentalStatus !== "PENDING_PAYMENT") {
    throw new Error("当前订单不可支付");
  }
  if (order.userId !== client.userId) {
    throw new Error("无权支付该订单");
  }
  if (Date.parse(order.expiresAt) <= Date.parse(nowIso)) {
    throw new Error("订单已超时");
  }
  if (method === "BALANCE") {
    business = chargeUserBalance(business, client.userId, {
      amount: order.payableAmount,
      referenceNo: order.orderNo,
      usageCategory:
        order.orderKind === "RENEWAL"
          ? "RENTAL_RENEWAL"
          : order.orderKind === "UPGRADE"
            ? "PACKAGE_UPGRADE"
            : "NUMBER_RENTAL",
      referenceType: "RENTAL_ORDER",
      nowIso,
    });
    order = business.rentals.find((item) => item.id === orderId);
  }

  const number = business.numbers.find((item) => item.id === order.numberId);
  order.paymentMethod = method;
  order.paymentStatus = "PAID";
  order.paidAmount = order.payableAmount;
  order.paidAt = nowIso;
  order.actionRecords.push({
    id: order.actionRecords.length + 1,
    action: "模拟支付成功",
    reason: "客户端原型演示",
    operator: "Telegram Bot",
    createdAt: nowIso,
    summary: `使用${method}完成支付`,
  });

  if (order.orderKind === "RENEWAL" || order.orderKind === "UPGRADE") {
    const target = business.rentals.find(
      (item) => item.id === order.targetRentalId,
    );
    if (!target || !["ACTIVE", "QUOTA_USED"].includes(target.rentalStatus)) {
      throw new Error("原租赁状态已变化");
    }
    if (order.orderKind === "RENEWAL") {
      target.endsAt = new Date(
        Date.parse(target.endsAt) + order.durationDays * 86_400_000,
      ).toISOString();
      if (target.packageMode === "LIMITED") {
        const quotaByDays = { 30: 2, 60: 4, 90: 6 };
        target.totalUsageCount += quotaByDays[order.durationDays];
        target.rentalStatus = "ACTIVE";
      }
      if (number?.rentalId === target.id) number.endsAt = target.endsAt;
      target.actionRecords.push({
        id: target.actionRecords.length + 1,
        action: "客户端续租",
        reason: "权益订单支付成功",
        operator: "Telegram Bot",
        createdAt: nowIso,
        summary: `租期延长${order.durationDays}天`,
      });
    } else {
      target.packageMode = "UNLIMITED";
      target.totalUsageCount = null;
      target.rentalStatus = "ACTIVE";
      target.packageNameSnapshot = `${target.durationDays}天无限次`;
      target.actionRecords.push({
        id: target.actionRecords.length + 1,
        action: "升级无限次",
        reason: "升级订单支付成功",
        operator: "Telegram Bot",
        createdAt: nowIso,
        summary: "套餐权益已升级为无限次",
      });
    }
    order.rentalStatus = "COMPLETED";
    client.scene = "RENTAL_DETAIL";
    client.activeRentalId = target.id;
    client.activeOrderId = order.id;
    return { business, client, order };
  }

  if (!number || number.rentalId !== order.id) {
    throw new Error("号码锁定已失效");
  }
  order.rentalStatus = "ACTIVE";
  order.rentalNo = `GYR${compactUtc(nowIso)}${String(order.id).padStart(4, "0")}`;
  order.startedAt = nowIso;
  order.endsAt = new Date(
    Date.parse(nowIso) + order.durationDays * 86_400_000,
  ).toISOString();
  number.status = "RENTED";
  number.currentUser = order.userName;
  number.rentalId = order.id;
  number.startedAt = order.startedAt;
  number.endsAt = order.endsAt;
  client.scene = "PAYMENT_SUCCESS";
  client.activeOrderId = order.id;
  client.activeRentalId = order.id;
  return { business, client, order };
}
