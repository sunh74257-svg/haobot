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
