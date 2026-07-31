import { paginateRows, sortNumbersByPriority } from "./prototype-state.mjs";

export const TELEGRAM_STORAGE_KEY = "haobot.telegram-prototype.v1";
export const TELEGRAM_STATE_VERSION = 1;

export function createTelegramClientState() {
  return {
    scene: "HOME",
    balance: 0,
    selectedCategory: null,
    numberPage: 1,
    selectedNumberId: null,
    selectedPackageId: null,
    activeOrderId: null,
    appliedCoupon: null,
    messages: [],
    usageRecords: [],
  };
}

export function serializePrototype(businessState, clientState) {
  return JSON.stringify({
    version: TELEGRAM_STATE_VERSION,
    business: businessState,
    client: clientState,
  });
}

export function loadPersistedPrototype(
  storageValue,
  fallbackBusinessState,
  fallbackClientState,
) {
  try {
    const parsed = JSON.parse(storageValue ?? "");
    if (
      parsed.version !== TELEGRAM_STATE_VERSION ||
      !parsed.business?.numbers ||
      !parsed.business?.packages ||
      !parsed.business?.rentals ||
      !parsed.client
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
        (item.scopeType === "ALL" || item.numberIds.includes(numberId)),
    )
    .sort((a, b) => a.sort - b.sort || a.id - b.id);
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
