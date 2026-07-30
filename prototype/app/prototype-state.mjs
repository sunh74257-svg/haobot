const now = new Date("2026-07-30T08:25:40Z");

const numberFixtures = [
  { id: 1, phoneNumber: "+888 0576 3924", countryCode: "+888", category: "HAS_FOUR", status: "RENTED", prices: { 30: 65, 60: 130, 90: 195 }, currentUser: "vast_0427", rentalId: 101, startedAt: "2026-07-18T03:20:00Z", endsAt: "2026-08-17T03:20:00Z", rentalCount: 8, revenue: 520, createdAt: "2026-05-12T02:00:00Z" },
  { id: 2, phoneNumber: "+888 0271 4935", countryCode: "+888", category: "HAS_FOUR", status: "LOCKED", prices: { 30: 65, 60: 130, 90: 195 }, currentUser: "telegram_8892", rentalId: 102, startedAt: null, endsAt: null, rentalCount: 2, revenue: 130, createdAt: "2026-06-03T05:10:00Z" },
  { id: 3, phoneNumber: "+888 0951 7470", countryCode: "+888", category: "HAS_FOUR", status: "AVAILABLE", prices: { 30: 65, 60: 130, 90: 195 }, currentUser: null, rentalId: null, startedAt: null, endsAt: null, rentalCount: 4, revenue: 310, createdAt: "2026-06-08T09:15:00Z" },
  { id: 4, phoneNumber: "+888 0821 3146", countryCode: "+888", category: "HAS_FOUR", status: "MAINTENANCE", prices: { 30: 65, 60: 130, 90: 195 }, currentUser: null, rentalId: null, startedAt: null, endsAt: null, rentalCount: 1, revenue: 65, createdAt: "2026-06-10T06:30:00Z" },
  { id: 5, phoneNumber: "+888 0437 2910", countryCode: "+888", category: "HAS_FOUR", status: "DISABLED", prices: { 30: 65, 60: 130, 90: 195 }, currentUser: null, rentalId: null, startedAt: null, endsAt: null, rentalCount: 0, revenue: 0, createdAt: "2026-06-13T12:10:00Z" },
  { id: 6, phoneNumber: "+888 0391 4249", countryCode: "+888", category: "HAS_FOUR", status: "RENTED", prices: { 30: 65, 60: 130, 90: 195 }, currentUser: "gy_user18", rentalId: 103, startedAt: "2026-06-10T08:10:00Z", endsAt: "2026-08-09T08:10:00Z", rentalCount: 5, revenue: 455, createdAt: "2026-05-22T05:00:00Z" },
  { id: 7, phoneNumber: "+888 0846 1079", countryCode: "+888", category: "HAS_FOUR", status: "AVAILABLE", prices: { 30: 65, 60: 130, 90: 195 }, currentUser: null, rentalId: null, startedAt: null, endsAt: null, rentalCount: 6, revenue: 390, createdAt: "2026-05-25T03:00:00Z" },
  { id: 8, phoneNumber: "+888 0397 1624", countryCode: "+888", category: "HAS_FOUR", status: "AVAILABLE", prices: { 30: 65, 60: 130, 90: 195 }, currentUser: null, rentalId: null, startedAt: null, endsAt: null, rentalCount: 3, revenue: 195, createdAt: "2026-06-01T08:00:00Z" },
  { id: 9, phoneNumber: "+888 0276 4531", countryCode: "+888", category: "HAS_FOUR", status: "RENTED", prices: { 30: 65, 60: 130, 90: 195 }, currentUser: "Luna_711", rentalId: 104, startedAt: "2026-05-02T08:00:00Z", endsAt: "2026-07-31T08:00:00Z", rentalCount: 9, revenue: 715, createdAt: "2026-04-18T08:00:00Z" },
  { id: 10, phoneNumber: "+888 0563 9472", countryCode: "+888", category: "HAS_FOUR", status: "RENTED", prices: { 30: 65, 60: 130, 90: 195 }, currentUser: "jacky_998", rentalId: 105, startedAt: "2026-07-10T08:00:00Z", endsAt: "2026-08-09T08:00:00Z", rentalCount: 2, revenue: 150, createdAt: "2026-06-19T08:00:00Z" },
  { id: 11, phoneNumber: "+888 0341 7652", countryCode: "+888", category: "HAS_FOUR", status: "AVAILABLE", prices: { 30: 65, 60: 130, 90: 195 }, currentUser: null, rentalId: null, startedAt: null, endsAt: null, rentalCount: 1, revenue: 65, createdAt: "2026-06-20T08:00:00Z" },
  { id: 12, phoneNumber: "+888 0261 6491", countryCode: "+888", category: "HAS_FOUR", status: "AVAILABLE", prices: { 30: 65, 60: 130, 90: 195 }, currentUser: null, rentalId: null, startedAt: null, endsAt: null, rentalCount: 2, revenue: 130, createdAt: "2026-06-22T08:00:00Z" },
  { id: 13, phoneNumber: "+888 0794 8572", countryCode: "+888", category: "HAS_FOUR", status: "AVAILABLE", prices: { 30: 65, 60: 130, 90: 195 }, currentUser: null, rentalId: null, startedAt: null, endsAt: null, rentalCount: 0, revenue: 0, createdAt: "2026-06-24T08:00:00Z" },
  { id: 14, phoneNumber: "+888 0913 4527", countryCode: "+888", category: "HAS_FOUR", status: "AVAILABLE", prices: { 30: 65, 60: 130, 90: 195 }, currentUser: null, rentalId: null, startedAt: null, endsAt: null, rentalCount: 0, revenue: 0, createdAt: "2026-06-26T08:00:00Z" },
  { id: 15, phoneNumber: "+888 0457 3632", countryCode: "+888", category: "HAS_FOUR", status: "AVAILABLE", prices: { 30: 65, 60: 130, 90: 195 }, currentUser: null, rentalId: null, startedAt: null, endsAt: null, rentalCount: 0, revenue: 0, createdAt: "2026-06-28T08:00:00Z" },
  { id: 16, phoneNumber: "+888 0286 5317", countryCode: "+888", category: "NO_FOUR", status: "AVAILABLE", prices: { 30: 72, 60: 142, 90: 210 }, currentUser: null, rentalId: null, startedAt: null, endsAt: null, rentalCount: 7, revenue: 604, createdAt: "2026-05-01T08:00:00Z" },
  { id: 17, phoneNumber: "+888 0692 7315", countryCode: "+888", category: "NO_FOUR", status: "AVAILABLE", prices: { 30: 72, 60: 142, 90: 210 }, currentUser: null, rentalId: null, startedAt: null, endsAt: null, rentalCount: 4, revenue: 288, createdAt: "2026-05-06T08:00:00Z" },
  { id: 18, phoneNumber: "+888 0813 6275", countryCode: "+888", category: "NO_FOUR", status: "AVAILABLE", prices: { 30: 72, 60: 142, 90: 210 }, currentUser: null, rentalId: null, startedAt: null, endsAt: null, rentalCount: 3, revenue: 216, createdAt: "2026-05-09T08:00:00Z" },
];

const packageFixtures = [
  { id: 1, name: "30天限次（2次）", category: "ALL", durationDays: 30, mode: "LIMITED", includedUsageCount: 2, basePrice: 65, unlimitedExtraFee: 0, enabled: true, sort: 1 },
  { id: 2, name: "30天无限次", category: "ALL", durationDays: 30, mode: "UNLIMITED", includedUsageCount: null, basePrice: 65, unlimitedExtraFee: 10, enabled: true, sort: 2 },
  { id: 3, name: "60天限次（4次）", category: "ALL", durationDays: 60, mode: "LIMITED", includedUsageCount: 4, basePrice: 130, unlimitedExtraFee: 0, enabled: true, sort: 3 },
  { id: 4, name: "60天无限次", category: "ALL", durationDays: 60, mode: "UNLIMITED", includedUsageCount: null, basePrice: 130, unlimitedExtraFee: 10, enabled: true, sort: 4 },
  { id: 5, name: "90天限次（6次）", category: "ALL", durationDays: 90, mode: "LIMITED", includedUsageCount: 6, basePrice: 195, unlimitedExtraFee: 0, enabled: true, sort: 5 },
  { id: 6, name: "90天无限次", category: "ALL", durationDays: 90, mode: "UNLIMITED", includedUsageCount: null, basePrice: 195, unlimitedExtraFee: 10, enabled: false, sort: 6 },
];

const rentalFixtures = [
  { id: 101, orderNo: "GYRENT20260718032000101", rentalNo: "GYR20260718000101", userName: "vast_0427", userId: "TG82075421", numberId: 1, packageId: 1, durationDays: 30, packageMode: "LIMITED", totalUsageCount: 2, usedUsageCount: 1, originalAmount: 65, extraAmount: 0, discountAmount: 0, payableAmount: 65, paidAmount: 65, paymentMethod: "BALANCE", paymentStatus: "PAID", rentalStatus: "ACTIVE", expiresAt: null, startedAt: "2026-07-18T03:20:00Z", endsAt: "2026-08-17T03:20:00Z", createdAt: "2026-07-18T03:10:00Z", usageRecords: [{ id: 1, platform: "Telegram", receivedAt: "2026-07-20T04:30:00Z", verificationCode: "7•••21", deducted: true, result: "SUCCESS" }], actionRecords: [{ id: 1, action: "余额支付", reason: "用户自助支付", operator: "系统", createdAt: "2026-07-18T03:20:00Z", summary: "订单已支付并开通租赁" }] },
  { id: 102, orderNo: "GYRENT20260730082400102", rentalNo: null, userName: "telegram_8892", userId: "TG53349516", numberId: 2, packageId: 2, durationDays: 30, packageMode: "UNLIMITED", totalUsageCount: null, usedUsageCount: 0, originalAmount: 65, extraAmount: 10, discountAmount: 0, payableAmount: 75, paidAmount: 0, paymentMethod: "TRANSFER", paymentStatus: "UNPAID", rentalStatus: "PENDING_PAYMENT", expiresAt: "2026-07-30T08:34:00Z", startedAt: null, endsAt: null, createdAt: "2026-07-30T08:24:00Z", usageRecords: [], actionRecords: [{ id: 2, action: "创建订单", reason: "用户提交订单", operator: "系统", createdAt: "2026-07-30T08:24:00Z", summary: "号码已锁定 10 分钟" }] },
  { id: 103, orderNo: "GYRENT20260610081000103", rentalNo: "GYR20260610000103", userName: "gy_user18", userId: "TG51714866", numberId: 6, packageId: 3, durationDays: 60, packageMode: "LIMITED", totalUsageCount: 4, usedUsageCount: 4, originalAmount: 130, extraAmount: 0, discountAmount: 0, payableAmount: 130, paidAmount: 130, paymentMethod: "OKPAY", paymentStatus: "PAID", rentalStatus: "QUOTA_USED", expiresAt: null, startedAt: "2026-06-10T08:10:00Z", endsAt: "2026-08-09T08:10:00Z", createdAt: "2026-06-10T08:00:00Z", usageRecords: [], actionRecords: [] },
  { id: 104, orderNo: "GYRENT20260502080000104", rentalNo: "GYR20260502000104", userName: "Luna_711", userId: "TG55733289", numberId: 9, packageId: 5, durationDays: 90, packageMode: "LIMITED", totalUsageCount: 6, usedUsageCount: 2, originalAmount: 195, extraAmount: 0, discountAmount: 10, payableAmount: 185, paidAmount: 185, paymentMethod: "TRANSFER", paymentStatus: "PAID", rentalStatus: "ACTIVE", expiresAt: null, startedAt: "2026-05-02T08:00:00Z", endsAt: "2026-07-31T08:00:00Z", createdAt: "2026-05-02T07:50:00Z", usageRecords: [], actionRecords: [] },
  { id: 105, orderNo: "GYRENT20260710080000105", rentalNo: "GYR20260710000105", userName: "jacky_998", userId: "TG82019818", numberId: 10, packageId: 2, durationDays: 30, packageMode: "UNLIMITED", totalUsageCount: null, usedUsageCount: 11, originalAmount: 65, extraAmount: 10, discountAmount: 0, payableAmount: 75, paidAmount: 75, paymentMethod: "BALANCE", paymentStatus: "PAID", rentalStatus: "ACTIVE", expiresAt: null, startedAt: "2026-07-10T08:00:00Z", endsAt: "2026-08-09T08:00:00Z", createdAt: "2026-07-10T07:52:00Z", usageRecords: [], actionRecords: [] },
  { id: 106, orderNo: "GYRENT20260401070000106", rentalNo: "GYR20260401000106", userName: "Mia_002", userId: "TG54672096", numberId: 3, packageId: 1, durationDays: 30, packageMode: "LIMITED", totalUsageCount: 2, usedUsageCount: 1, originalAmount: 65, extraAmount: 0, discountAmount: 0, payableAmount: 65, paidAmount: 65, paymentMethod: "BALANCE", paymentStatus: "PAID", rentalStatus: "EXPIRED", expiresAt: null, startedAt: "2026-04-01T07:00:00Z", endsAt: "2026-05-01T07:00:00Z", createdAt: "2026-04-01T06:50:00Z", usageRecords: [], actionRecords: [] },
  { id: 107, orderNo: "GYRENT20260729090000107", rentalNo: null, userName: "Noah_77", userId: "TG53352295", numberId: 7, packageId: 1, durationDays: 30, packageMode: "LIMITED", totalUsageCount: 2, usedUsageCount: 0, originalAmount: 65, extraAmount: 0, discountAmount: 0, payableAmount: 65, paidAmount: 0, paymentMethod: "BALANCE", paymentStatus: "UNPAID", rentalStatus: "CANCELLED", expiresAt: "2026-07-29T09:10:00Z", startedAt: null, endsAt: null, createdAt: "2026-07-29T09:00:00Z", usageRecords: [], actionRecords: [] },
];

export function createPrototypeState() {
  return structuredClone({
    now: now.toISOString(),
    numbers: numberFixtures.map((item) => ({
      ...item,
      priority: {
        1: 10, 2: 20, 3: 30, 4: 90, 5: 100, 6: 40,
        7: 50, 8: 60, 9: 15, 10: 25, 11: 70, 12: 80,
        13: 100, 14: 100, 15: 100, 16: 5, 17: 35, 18: 45,
      }[item.id] ?? 100,
    })),
    packages: packageFixtures.map((item) => ({
      ...item,
      scopeType: item.id === 2 || item.id === 5 ? "SELECTED" : "ALL",
      numberIds:
        item.id === 2 ? [1, 3, 7, 16] :
        item.id === 5 ? [2, 6, 9, 10] :
        [],
    })),
    rentals: rentalFixtures,
  });
}

export function sortNumbersByPriority(numbers) {
  return [...numbers].sort(
    (a, b) =>
      a.priority - b.priority ||
      a.createdAt.localeCompare(b.createdAt),
  );
}

export function filterNumbers(numbers, filters = {}) {
  const keyword = (filters.keyword ?? "").trim();
  const filtered = numbers.filter((item) => {
    const matchesKeyword = !keyword || item.phoneNumber.includes(keyword) || (item.currentUser ?? "").includes(keyword);
    const matchesStatus = !filters.status || item.status === filters.status;
    const matchesCategory = !filters.category || item.category === filters.category;
    return matchesKeyword && matchesStatus && matchesCategory;
  });
  return sortNumbersByPriority(filtered);
}

export function toggleFilteredSelection(currentIds, filteredIds, checked) {
  const next = new Set(currentIds);
  for (const id of filteredIds) {
    if (checked) next.add(id);
    else next.delete(id);
  }
  return [...next].sort((a, b) => a - b);
}

export function formatDateTime(value) {
  if (!value) return "—";
  return new Date(value).toISOString().slice(5, 16).replace("-", "/").replace("T", " ");
}

function appendRecord(rental, action, reason, summary) {
  rental.actionRecords.push({
    id: Date.now(),
    action,
    reason,
    operator: "admin_vast",
    createdAt: "2026-07-30T08:25:40Z",
    summary,
  });
}

export function applyRentalAction(state, rentalId, payload) {
  if (!payload.reason?.trim()) throw new Error("请填写操作原因");
  const next = structuredClone(state);
  const rental = next.rentals.find((item) => item.id === rentalId);
  if (!rental) throw new Error("租赁业务不存在");
  const number = next.numbers.find((item) => item.id === rental.numberId);

  if (payload.type === "CONFIRM_PAYMENT") {
    if (rental.rentalStatus !== "PENDING_PAYMENT") throw new Error("当前状态不可确认支付");
    rental.paymentStatus = "PAID";
    rental.paidAmount = rental.payableAmount;
    rental.rentalStatus = "ACTIVE";
    rental.rentalNo = `GYR20260730${String(rental.id).padStart(8, "0")}`;
    rental.startedAt = "2026-07-30T08:25:40Z";
    rental.endsAt = new Date(new Date(rental.startedAt).getTime() + rental.durationDays * 86_400_000).toISOString();
    number.status = "RENTED";
    number.currentUser = rental.userName;
    number.rentalId = rental.id;
    number.startedAt = rental.startedAt;
    number.endsAt = rental.endsAt;
    appendRecord(rental, "人工确认支付", payload.reason, "订单已支付并开通租赁");
  } else if (payload.type === "CANCEL") {
    rental.rentalStatus = "CANCELLED";
    number.status = "AVAILABLE";
    number.currentUser = null;
    number.rentalId = null;
    appendRecord(rental, "取消订单", payload.reason, "待支付订单已取消");
  } else if (payload.type === "RENEW") {
    const days = payload.durationDays ?? 30;
    rental.endsAt = new Date(new Date(rental.endsAt).getTime() + days * 86_400_000).toISOString();
    number.endsAt = rental.endsAt;
    appendRecord(rental, "续租", payload.reason, `租期延长 ${days} 天`);
  } else if (payload.type === "ADJUST_USAGE") {
    const delta = Number(payload.usageDelta ?? 0);
    rental.totalUsageCount = Math.max(rental.usedUsageCount, (rental.totalUsageCount ?? 0) + delta);
    rental.rentalStatus = rental.totalUsageCount === rental.usedUsageCount ? "QUOTA_USED" : "ACTIVE";
    appendRecord(rental, "调整次数", payload.reason, `使用次数调整 ${delta > 0 ? "+" : ""}${delta}`);
  } else if (payload.type === "UPGRADE_UNLIMITED") {
    rental.packageMode = "UNLIMITED";
    rental.totalUsageCount = null;
    rental.rentalStatus = "ACTIVE";
    appendRecord(rental, "升级无限次", payload.reason, "套餐已升级为无限次");
  } else if (payload.type === "TERMINATE" || payload.type === "FORCE_RELEASE") {
    rental.rentalStatus = "TERMINATED";
    number.status = "AVAILABLE";
    number.currentUser = null;
    number.rentalId = null;
    number.startedAt = null;
    number.endsAt = null;
    appendRecord(rental, payload.type === "FORCE_RELEASE" ? "强制释放" : "提前终止", payload.reason, "租赁已结束，号码恢复可租");
  }
  return next;
}
