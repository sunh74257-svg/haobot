import { createUserAccountFixtures } from "./user-account-state.mjs";
import { expireRechargeOrders } from "./recharge-order-state.mjs";
import { expireVerificationCodeOrders } from "./verification-code-order-state.mjs";
import { createUsernameRentalFixtures, synchronizeUsernameRentals } from "./username-rental-state.mjs";

const now = new Date("2026-07-30T08:25:40Z");

const rechargeSettingsFixture = {
  network: "USDT-TRC20",
  receivingAddress: "TMockHaobotRechargeAddress888888",
  minBaseAmount: 10,
  maxBaseAmount: 10000,
  expiryMinutes: 15,
  decimalPrecision: 2,
  requiredConfirmations: 12,
  autoCredit: true,
};

const demoRechargeStatuses = [
  ["PENDING", null],
  ["CONFIRMING", "TFromConfirming0002"],
  ["SUCCESS", "TFromSuccess0003"],
  ["REVIEW", "TFromReview0004"],
  ["EXPIRED", null],
  ["CANCELLED", null],
];

const demoRechargeUsers = [
  ["TG54672096", "Mia_002"],
  ["TG53349516", "telegram_8892"],
  ["TG82075421", "vast_0427"],
  ["TG51714866", "gy_user18"],
  ["TG55733289", "Luna_711"],
  ["TG82019818", "jacky_998"],
];

const rechargeOrderFixtures = demoRechargeStatuses.map(
  ([status, fromAddress], index) => {
    const id = index + 101;
    const [userId, userName] = demoRechargeUsers[index];
    const baseAmount = [120, 150, 200, 250, 300, 350][index];
    const decimalSuffix = [0.02, 0.03, 0.01, 0.04, 0.05, 0.06][index];
    const payableAmount = baseAmount + decimalSuffix;
    const hasDetection = ["CONFIRMING", "SUCCESS", "REVIEW"].includes(status);
    const isSuccess = status === "SUCCESS";
    return {
      id,
      rechargeNo: isSuccess
        ? "GYRECH202607290900000001"
        : `GYRECH20260730080000${String(id).padStart(4, "0")}`,
      userId,
      userName,
      network: "USDT-TRC20",
      address: "TMockHaobotRechargeAddress888888",
      requiredConfirmations: 12,
      confirmations: status === "SUCCESS" ? 12 : hasDetection ? status === "CONFIRMING" ? 3 : 1 : 0,
      baseAmount,
      decimalSuffix,
      payableAmount,
      receivedAmount: hasDetection
        ? status === "REVIEW" ? baseAmount : payableAmount
        : null,
      fromAddress,
      status,
      txHash: hasDetection
        ? isSuccess ? "0xmock-recharge-history-20001" : `0xmock-recharge-status-${id}`
        : null,
      reviewReason: status === "REVIEW" ? "到账金额不匹配" : null,
      reviewKind: null,
      previousStatus: null,
      createdAt: isSuccess
        ? "2026-07-29T09:00:00Z"
        : `2026-07-30T08:00:0${index + 1}Z`,
      expiresAt: isSuccess
        ? "2026-07-29T09:15:00Z"
        : status === "EXPIRED"
        ? "2026-07-30T08:15:00Z"
        : "2026-07-30T08:40:00Z",
      detectedAt: isSuccess
        ? "2026-07-29T09:01:00Z"
        : hasDetection ? "2026-07-30T08:02:00Z" : null,
      confirmedAt: isSuccess ? "2026-07-29T09:01:10Z" : null,
      cancelledAt: status === "CANCELLED" ? "2026-07-30T08:10:00Z" : null,
      reviewedAt: status === "REVIEW" ? "2026-07-30T08:03:00Z" : null,
    };
  },
);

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
  { id: 101, orderNo: "GYRENT20260718032000101", rentalNo: "GYR20260718000101", userName: "vast_0427", userId: "TG82075421", numberId: 1, packageId: 1, durationDays: 30, packageMode: "LIMITED", totalUsageCount: 2, usedUsageCount: 1, originalAmount: 65, extraAmount: 0, discountAmount: 0, payableAmount: 65, paidAmount: 65, paymentMethod: "BALANCE", paymentStatus: "PAID", rentalStatus: "ACTIVE", expiresAt: null, startedAt: "2026-07-18T03:20:00Z", endsAt: "2026-08-17T03:20:00Z", createdAt: "2026-07-18T03:10:00Z", usageRecords: [{ id: 1, platform: "Telegram", receivedAt: "2026-07-20T04:30:00Z", verificationCode: "78•••1", codeOrderId: 203, deducted: true, result: "SUCCESS" }], actionRecords: [{ id: 1, action: "余额支付", reason: "用户自助支付", operator: "系统", createdAt: "2026-07-18T03:20:00Z", summary: "订单已支付并开通租赁" }] },
  { id: 102, orderNo: "GYRENT20260730082400102", rentalNo: null, userName: "telegram_8892", userId: "TG53349516", numberId: 2, packageId: 2, durationDays: 30, packageMode: "UNLIMITED", totalUsageCount: null, usedUsageCount: 0, originalAmount: 65, extraAmount: 10, discountAmount: 0, payableAmount: 75, paidAmount: 0, paymentMethod: "TRANSFER", paymentStatus: "UNPAID", rentalStatus: "PENDING_PAYMENT", expiresAt: "2026-07-30T08:34:00Z", startedAt: null, endsAt: null, createdAt: "2026-07-30T08:24:00Z", usageRecords: [], actionRecords: [{ id: 2, action: "创建订单", reason: "用户提交订单", operator: "系统", createdAt: "2026-07-30T08:24:00Z", summary: "号码已锁定 10 分钟" }] },
  { id: 103, orderNo: "GYRENT20260610081000103", rentalNo: "GYR20260610000103", userName: "gy_user18", userId: "TG51714866", numberId: 6, packageId: 3, durationDays: 60, packageMode: "LIMITED", totalUsageCount: 4, usedUsageCount: 4, originalAmount: 130, extraAmount: 0, discountAmount: 0, payableAmount: 130, paidAmount: 130, paymentMethod: "OKPAY", paymentStatus: "PAID", rentalStatus: "QUOTA_USED", expiresAt: null, startedAt: "2026-06-10T08:10:00Z", endsAt: "2026-08-09T08:10:00Z", createdAt: "2026-06-10T08:00:00Z", usageRecords: [], actionRecords: [] },
  { id: 104, orderNo: "GYRENT20260502080000104", rentalNo: "GYR20260502000104", userName: "Luna_711", userId: "TG55733289", numberId: 9, packageId: 5, durationDays: 90, packageMode: "LIMITED", totalUsageCount: 6, usedUsageCount: 2, originalAmount: 195, extraAmount: 0, discountAmount: 10, payableAmount: 185, paidAmount: 185, paymentMethod: "TRANSFER", paymentStatus: "PAID", rentalStatus: "ACTIVE", expiresAt: null, startedAt: "2026-05-02T08:00:00Z", endsAt: "2026-07-31T08:00:00Z", createdAt: "2026-05-02T07:50:00Z", usageRecords: [], actionRecords: [] },
  { id: 105, orderNo: "GYRENT20260710080000105", rentalNo: "GYR20260710000105", userName: "jacky_998", userId: "TG82019818", numberId: 10, packageId: 2, durationDays: 30, packageMode: "UNLIMITED", totalUsageCount: null, usedUsageCount: 11, originalAmount: 65, extraAmount: 10, discountAmount: 0, payableAmount: 75, paidAmount: 75, paymentMethod: "BALANCE", paymentStatus: "PAID", rentalStatus: "ACTIVE", expiresAt: null, startedAt: "2026-07-10T08:00:00Z", endsAt: "2026-08-09T08:00:00Z", createdAt: "2026-07-10T07:52:00Z", usageRecords: [], actionRecords: [] },
  { id: 106, orderNo: "GYRENT20260401070000106", rentalNo: "GYR20260401000106", userName: "Mia_002", userId: "TG54672096", numberId: 3, packageId: 1, durationDays: 30, packageMode: "LIMITED", totalUsageCount: 2, usedUsageCount: 1, originalAmount: 65, extraAmount: 0, discountAmount: 0, payableAmount: 65, paidAmount: 65, paymentMethod: "BALANCE", paymentStatus: "PAID", rentalStatus: "EXPIRED", expiresAt: null, startedAt: "2026-04-01T07:00:00Z", endsAt: "2026-05-01T07:00:00Z", createdAt: "2026-04-01T06:50:00Z", usageRecords: [], actionRecords: [] },
  { id: 107, orderNo: "GYRENT20260729090000107", rentalNo: null, userName: "Noah_77", userId: "TG53352295", numberId: 7, packageId: 1, durationDays: 30, packageMode: "LIMITED", totalUsageCount: 2, usedUsageCount: 0, originalAmount: 65, extraAmount: 0, discountAmount: 0, payableAmount: 65, paidAmount: 0, paymentMethod: "BALANCE", paymentStatus: "UNPAID", rentalStatus: "CANCELLED", expiresAt: "2026-07-29T09:10:00Z", startedAt: null, endsAt: null, createdAt: "2026-07-29T09:00:00Z", usageRecords: [], actionRecords: [] },
];

const verificationCodeOrderFixtures = [
  {
    id: 201,
    requestNo: "GYCODE20260730082400201",
    rentalId: 101,
    numberId: 1,
    userId: "TG82075421",
    userName: "vast_0427",
    status: "PENDING",
    requestedAt: "2026-07-30T08:24:00Z",
    expiresAt: "2026-07-30T08:29:00Z",
    handler: null,
    claimedBy: null,
    processingAt: null,
    completedAt: null,
    failedAt: null,
    verificationCode: null,
    maskedCode: null,
    failureReason: null,
    timeline: [],
  },
  {
    id: 202,
    requestNo: "GYCODE20260730082300202",
    rentalId: 104,
    numberId: 9,
    userId: "TG55733289",
    userName: "Luna_711",
    status: "PROCESSING",
    requestedAt: "2026-07-30T08:23:00Z",
    expiresAt: "2026-07-30T08:28:00Z",
    handler: "1",
    claimedBy: "1",
    processingAt: "2026-07-30T08:24:00Z",
    completedAt: null,
    failedAt: null,
    verificationCode: null,
    maskedCode: null,
    failureReason: null,
    timeline: [
      { id: 1, event: "CLAIMED", adminId: 1, source: "WEB_ADMIN", reason: null, createdAt: "2026-07-30T08:24:00Z" },
    ],
  },
  {
    id: 203,
    requestNo: "GYCODE20260720042700203",
    rentalId: 101,
    numberId: 1,
    userId: "TG82075421",
    userName: "vast_0427",
    status: "COMPLETED",
    requestedAt: "2026-07-20T04:27:00Z",
    expiresAt: "2026-07-20T04:32:00Z",
    handler: "1",
    claimedBy: "1",
    processingAt: "2026-07-20T04:28:00Z",
    completedAt: "2026-07-20T04:30:00Z",
    failedAt: null,
    verificationCode: "783921",
    maskedCode: "78•••1",
    failureReason: null,
    timeline: [
      { id: 1, event: "CLAIMED", adminId: 1, source: "WEB_ADMIN", reason: null, createdAt: "2026-07-20T04:28:00Z" },
      { id: 2, event: "COMPLETED", adminId: 1, source: "WEB_ADMIN", reason: null, createdAt: "2026-07-20T04:30:00Z" },
    ],
  },
  {
    id: 204,
    requestNo: "GYCODE20260729081000204",
    rentalId: 104,
    numberId: 9,
    userId: "TG55733289",
    userName: "Luna_711",
    status: "EXPIRED",
    requestedAt: "2026-07-29T08:10:00Z",
    expiresAt: "2026-07-29T08:15:00Z",
    handler: null,
    claimedBy: null,
    processingAt: null,
    completedAt: null,
    failedAt: null,
    verificationCode: null,
    maskedCode: null,
    failureReason: null,
    timeline: [
      { id: 1, event: "EXPIRED", adminId: null, source: "SYSTEM", reason: null, createdAt: "2026-07-29T08:15:00Z" },
    ],
  },
  {
    id: 205,
    requestNo: "GYCODE20260730080500205",
    rentalId: 105,
    numberId: 10,
    userId: "TG82019818",
    userName: "jacky_998",
    status: "FAILED",
    requestedAt: "2026-07-30T08:05:00Z",
    expiresAt: "2026-07-30T08:10:00Z",
    handler: "1",
    claimedBy: "1",
    processingAt: "2026-07-30T08:06:00Z",
    completedAt: null,
    failedAt: "2026-07-30T08:08:00Z",
    verificationCode: null,
    maskedCode: null,
    failureReason: "上游未返回验证码",
    timeline: [
      { id: 1, event: "CLAIMED", adminId: 1, source: "WEB_ADMIN", reason: null, createdAt: "2026-07-30T08:06:00Z" },
      { id: 2, event: "FAILED", adminId: 1, source: "WEB_ADMIN", reason: "上游未返回验证码", createdAt: "2026-07-30T08:08:00Z" },
    ],
  },
];

export const tgAdminAccountFixtures = [
  {
    id: 1,
    tgUserId: "90010001",
    username: "vast_admin",
    displayName: "Vast",
    backendOperator: "vast",
    enabled: true,
    notifyNewOrders: true,
    createdAt: "2026-07-25T08:00:00Z",
    updatedAt: "2026-07-30T08:20:00Z",
  },
  {
    id: 2,
    tgUserId: "90010002",
    username: "luna_ops",
    displayName: "Luna",
    backendOperator: "luna",
    enabled: true,
    notifyNewOrders: true,
    createdAt: "2026-07-26T08:00:00Z",
    updatedAt: "2026-07-30T08:20:00Z",
  },
  {
    id: 3,
    tgUserId: "90010003",
    username: "quiet_ops",
    displayName: "Quiet",
    backendOperator: "quiet",
    enabled: true,
    notifyNewOrders: false,
    createdAt: "2026-07-27T08:00:00Z",
    updatedAt: "2026-07-30T08:20:00Z",
  },
];

const tgAdminNotificationFixtures = [
  { id: 1, orderId: 201, adminId: 1, deliveryStatus: "DELIVERED", readAt: null, deliveredAt: "2026-07-30T08:24:00Z", updatedAt: "2026-07-30T08:24:00Z" },
  { id: 2, orderId: 201, adminId: 2, deliveryStatus: "FAILED", readAt: null, deliveredAt: null, updatedAt: "2026-07-30T08:24:00Z" },
  { id: 3, orderId: 202, adminId: 1, deliveryStatus: "DELIVERED", readAt: "2026-07-30T08:24:10Z", deliveredAt: "2026-07-30T08:23:00Z", updatedAt: "2026-07-30T08:24:10Z" },
  { id: 4, orderId: 202, adminId: 2, deliveryStatus: "DELIVERED", readAt: null, deliveredAt: "2026-07-30T08:23:00Z", updatedAt: "2026-07-30T08:23:00Z" },
];

export function createPrototypeState() {
  const rentals = rentalFixtures.map((item) => ({
    ...item,
    packageNameSnapshot:
      packageFixtures.find((packageItem) => packageItem.id === item.packageId)
        ?.name ?? `${item.durationDays}天套餐`,
  }));
  const userAccountFixtures = createUserAccountFixtures(rentals);
  const successfulRechargeOrder = rechargeOrderFixtures.find(
    (order) => order.status === "SUCCESS",
  );
  const successfulRechargeUser = userAccountFixtures.users.find(
    (user) => user.userId === successfulRechargeOrder.userId,
  );
  successfulRechargeUser.balance = successfulRechargeOrder.receivedAmount;
  userAccountFixtures.rechargeRecords.push({
    id: 1,
    userId: successfulRechargeOrder.userId,
    rechargeNo: successfulRechargeOrder.rechargeNo,
    amount: successfulRechargeOrder.receivedAmount,
    method: "TRC20",
    status: "SUCCESS",
    referenceOrderId: successfulRechargeOrder.id,
    txHash: successfulRechargeOrder.txHash,
    createdAt: successfulRechargeOrder.confirmedAt,
  });
  userAccountFixtures.accountTransactions.push({
    id: 1,
    userId: successfulRechargeOrder.userId,
    type: "RECHARGE",
    usageCategory: "RECHARGE",
    referenceType: "RECHARGE_ORDER",
    amount: successfulRechargeOrder.receivedAmount,
    beforeBalance: 0,
    afterBalance: successfulRechargeOrder.receivedAmount,
    reason: "TRC20充值",
    operator: "Telegram Bot",
    referenceNo: successfulRechargeOrder.rechargeNo,
    createdAt: successfulRechargeOrder.confirmedAt,
  });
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
      autoMatchNewNumbers: item.id !== 2 && item.id !== 5,
      excludedNumberIds: [],
      numberIds:
        item.id === 2 ? [1, 3, 7, 16] :
        item.id === 5 ? [2, 6, 9, 10] :
        [],
    })),
    rentals,
    verificationCodeOrders: verificationCodeOrderFixtures,
    tgAdminAccounts: tgAdminAccountFixtures,
    tgAdminNotifications: tgAdminNotificationFixtures,
    rechargeSettings: rechargeSettingsFixture,
    rechargeOrders: rechargeOrderFixtures,
    ...createUsernameRentalFixtures(),
    ...userAccountFixtures,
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

export function deriveNumberCategory(phoneNumber) {
  return phoneNumber.includes("4") ? "HAS_FOUR" : "NO_FOUR";
}

export function getNumberActionState(status) {
  return {
    switchOn: status !== "DISABLED",
    switchEnabled: ["AVAILABLE", "DISABLED"].includes(status),
    canViewOrder: status === "LOCKED",
    canForceRelease: status === "RENTED",
  };
}

export function validateNumberDraft(draft, numbers, editingId = null) {
  const errors = {};
  if (!/^\+\d{3}\s\d{4}\s\d{4}$/.test(draft.phoneNumber ?? "")) {
    errors.phoneNumber = "号码格式不正确";
  } else if (
    numbers.some(
      (item) =>
        item.phoneNumber === draft.phoneNumber && item.id !== editingId,
    )
  ) {
    errors.phoneNumber = "号码已存在";
  }
  if (!Number.isInteger(draft.priority) || draft.priority < 1) {
    errors.priority = "优先级必须为大于等于1的整数";
  }
  return {
    valid: Object.keys(errors).length === 0,
    errors,
    category: deriveNumberCategory(draft.phoneNumber ?? ""),
  };
}

export function buildImportedNumbers(
  content,
  existingNumbers,
  nextId,
  createdAt,
) {
  const existing = new Set(existingNumbers.map((item) => item.phoneNumber));
  const seen = new Set(existing);
  const created = [];
  const duplicates = [];
  const invalid = [];
  const lines = content
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

  for (const phoneNumber of lines) {
    if (!/^\+\d{3}\s\d{4}\s\d{4}$/.test(phoneNumber)) {
      invalid.push(phoneNumber);
      continue;
    }
    if (seen.has(phoneNumber)) {
      duplicates.push(phoneNumber);
      continue;
    }
    seen.add(phoneNumber);
    created.push({
      id: nextId + created.length,
      phoneNumber,
      countryCode: phoneNumber.slice(0, 4),
      category: deriveNumberCategory(phoneNumber),
      status: "AVAILABLE",
      priority: 100,
      prices: { 30: 0, 60: 0, 90: 0 },
      currentUser: null,
      rentalId: null,
      startedAt: null,
      endsAt: null,
      rentalCount: 0,
      revenue: 0,
      createdAt,
    });
  }

  return { created, duplicates, invalid };
}

export function toggleFilteredSelection(currentIds, filteredIds, checked) {
  const next = new Set(currentIds);
  for (const id of filteredIds) {
    if (checked) next.add(id);
    else next.delete(id);
  }
  return [...next].sort((a, b) => a - b);
}

export function filterRentals(rentals, numbers, filters = {}) {
  const keyword = (filters.keyword ?? "").trim();
  return rentals.filter((rental) => {
    const number = numbers.find((item) => item.id === rental.numberId);
    const matchesTab =
      !filters.tab ||
      filters.tab === "all" ||
      (filters.tab === "pending" &&
        rental.rentalStatus === "PENDING_PAYMENT") ||
      (filters.tab === "expiring" &&
        ["ACTIVE", "QUOTA_USED"].includes(rental.rentalStatus) &&
        getDaysLeft(rental.endsAt, filters.nowIso) <= 7);
    const matchesKeyword =
      !keyword ||
      rental.orderNo.includes(keyword) ||
      (rental.rentalNo ?? "").includes(keyword) ||
      rental.userName.includes(keyword) ||
      (number?.phoneNumber ?? "").includes(keyword);
    const matchesMode =
      !filters.packageMode || rental.packageMode === filters.packageMode;
    const matchesPayment =
      !filters.paymentMethod ||
      rental.paymentMethod === filters.paymentMethod;
    return matchesTab && matchesKeyword && matchesMode && matchesPayment;
  });
}

export function paginateRows(rows, requestedPage = 1, pageSize = 10) {
  const safePageSize = Math.max(1, Number(pageSize) || 10);
  const total = rows.length;
  const totalPages = Math.max(1, Math.ceil(total / safePageSize));
  const page = Math.min(Math.max(1, Number(requestedPage) || 1), totalPages);
  const start = (page - 1) * safePageSize;
  return {
    rows: rows.slice(start, start + safePageSize),
    page,
    pageSize: safePageSize,
    total,
    totalPages,
  };
}

export function formatDateTime(value) {
  if (!value) return "—";
  return new Date(value).toISOString().slice(5, 16).replace("-", "/").replace("T", " ");
}

export function getRemainingSeconds(expiresAt, nowIso) {
  if (!expiresAt) return 0;
  return Math.max(
    0,
    Math.ceil((Date.parse(expiresAt) - Date.parse(nowIso)) / 1000),
  );
}

export function getDaysLeft(endsAt, nowIso) {
  if (!endsAt) return 0;
  return Math.max(
    0,
    Math.ceil((Date.parse(endsAt) - Date.parse(nowIso)) / 86_400_000),
  );
}

function clearNumberBinding(number) {
  number.status = "AVAILABLE";
  number.currentUser = null;
  number.rentalId = null;
  number.startedAt = null;
  number.endsAt = null;
}

export function synchronizeTimedState(state, nowIso) {
  const next = structuredClone(state);
  next.now = nowIso;

  for (const rental of next.rentals) {
    const number = next.numbers.find((item) => item.id === rental.numberId);
    if (
      rental.rentalStatus === "PENDING_PAYMENT" &&
      rental.expiresAt &&
      Date.parse(rental.expiresAt) <= Date.parse(nowIso)
    ) {
      rental.rentalStatus = "EXPIRED";
      if (number?.rentalId === rental.id) clearNumberBinding(number);
      continue;
    }

    if (
      ["ACTIVE", "QUOTA_USED"].includes(rental.rentalStatus) &&
      rental.endsAt &&
      Date.parse(rental.endsAt) <= Date.parse(nowIso)
    ) {
      rental.rentalStatus = "EXPIRED";
      if (number?.rentalId === rental.id) clearNumberBinding(number);
    }
  }

  return synchronizeUsernameRentals(expireVerificationCodeOrders(
    expireRechargeOrders(next, nowIso),
    nowIso,
  ), nowIso);
}

export function getOverviewMetrics(state, nowIso) {
  const statusCounts = state.numbers.reduce((counts, number) => {
    counts[number.status] = (counts[number.status] ?? 0) + 1;
    return counts;
  }, {});
  const today = nowIso.slice(0, 10);
  const todayRevenue = state.rentals
    .filter(
      (rental) =>
        rental.paymentStatus === "PAID" &&
        (rental.paidAt ?? rental.startedAt ?? "").slice(0, 10) === today,
    )
    .reduce((sum, rental) => sum + rental.paidAmount, 0);
  const expiringSoon = state.rentals.filter(
    (rental) =>
      ["ACTIVE", "QUOTA_USED"].includes(rental.rentalStatus) &&
      getDaysLeft(rental.endsAt, nowIso) <= 7,
  ).length;

  return {
    totalNumbers: state.numbers.length,
    availableNumbers: statusCounts.AVAILABLE ?? 0,
    lockedNumbers: statusCounts.LOCKED ?? 0,
    rentedNumbers: statusCounts.RENTED ?? 0,
    expiringSoon,
    todayRevenue,
    statusCounts,
  };
}

function appendRecord(rental, action, reason, summary, createdAt) {
  rental.actionRecords.push({
    id: Date.now(),
    action,
    reason,
    operator: "admin_vast",
    createdAt,
    summary,
  });
}

export function applyRentalAction(state, rentalId, payload) {
  if (!payload.reason?.trim()) throw new Error("请填写操作原因");
  const next = structuredClone(state);
  const rental = next.rentals.find((item) => item.id === rentalId);
  if (!rental) throw new Error("租赁业务不存在");
  const number = next.numbers.find((item) => item.id === rental.numberId);
  const actionNow = payload.nowIso ?? state.now ?? "2026-07-30T08:25:40Z";

  if (payload.type === "CONFIRM_PAYMENT") {
    if (rental.rentalStatus !== "PENDING_PAYMENT") throw new Error("当前状态不可确认支付");
    if (
      rental.expiresAt &&
      Date.parse(rental.expiresAt) <= Date.parse(actionNow)
    ) {
      throw new Error("订单已超时，不能确认支付");
    }
    rental.paymentStatus = "PAID";
    rental.paidAmount = rental.payableAmount;
    rental.rentalStatus = "ACTIVE";
    rental.rentalNo = `GYR20260730${String(rental.id).padStart(8, "0")}`;
    rental.startedAt = actionNow;
    rental.paidAt = actionNow;
    rental.endsAt = new Date(new Date(rental.startedAt).getTime() + rental.durationDays * 86_400_000).toISOString();
    number.status = "RENTED";
    number.currentUser = rental.userName;
    number.rentalId = rental.id;
    number.startedAt = rental.startedAt;
    number.endsAt = rental.endsAt;
    appendRecord(rental, "人工确认支付", payload.reason, "订单已支付并开通租赁", actionNow);
  } else if (payload.type === "CANCEL") {
    if (rental.rentalStatus !== "PENDING_PAYMENT") {
      throw new Error("当前状态不可取消订单");
    }
    rental.rentalStatus = "CANCELLED";
    if (number.rentalId === rental.id) clearNumberBinding(number);
    appendRecord(rental, "取消订单", payload.reason, "待支付订单已取消", actionNow);
  } else if (payload.type === "RENEW") {
    if (!["ACTIVE", "QUOTA_USED"].includes(rental.rentalStatus)) {
      throw new Error("当前状态不可延长租期");
    }
    const days = payload.durationDays ?? 30;
    rental.endsAt = new Date(new Date(rental.endsAt).getTime() + days * 86_400_000).toISOString();
    number.endsAt = rental.endsAt;
    if (rental.packageMode === "LIMITED") {
      const addedUsage = { 30: 2, 60: 4, 90: 6 }[days] ?? 0;
      rental.totalUsageCount += addedUsage;
      rental.rentalStatus =
        rental.totalUsageCount > rental.usedUsageCount ? "ACTIVE" : "QUOTA_USED";
    }
    appendRecord(
      rental,
      "人工延长租期",
      payload.reason,
      `租期延长 ${days} 天，后台免费调整`,
      actionNow,
    );
  } else if (payload.type === "ADJUST_USAGE") {
    if (rental.packageMode === "UNLIMITED") {
      throw new Error("无限次套餐不能调整次数");
    }
    if (!["ACTIVE", "QUOTA_USED"].includes(rental.rentalStatus)) {
      throw new Error("当前状态不可调整次数");
    }
    const delta = Number(payload.usageDelta ?? 0);
    rental.totalUsageCount = Math.max(rental.usedUsageCount, (rental.totalUsageCount ?? 0) + delta);
    rental.rentalStatus = rental.totalUsageCount === rental.usedUsageCount ? "QUOTA_USED" : "ACTIVE";
    appendRecord(rental, "调整次数", payload.reason, `使用次数调整 ${delta > 0 ? "+" : ""}${delta}，后台免费调整`, actionNow);
  } else if (payload.type === "UPGRADE_UNLIMITED") {
    if (rental.packageMode !== "LIMITED") {
      throw new Error("当前套餐已经是无限次");
    }
    if (!["ACTIVE", "QUOTA_USED"].includes(rental.rentalStatus)) {
      throw new Error("当前状态不可升级套餐");
    }
    rental.packageMode = "UNLIMITED";
    rental.totalUsageCount = null;
    rental.rentalStatus = "ACTIVE";
    appendRecord(rental, "人工升级无限次", payload.reason, "套餐已免费调整为无限次，不产生支付订单", actionNow);
  } else if (payload.type === "TERMINATE" || payload.type === "FORCE_RELEASE") {
    if (!["ACTIVE", "QUOTA_USED"].includes(rental.rentalStatus)) {
      throw new Error("当前状态不可终止租赁");
    }
    rental.rentalStatus = "TERMINATED";
    if (number.rentalId === rental.id) clearNumberBinding(number);
    appendRecord(
      rental,
      payload.type === "FORCE_RELEASE" ? "强制释放" : "提前终止",
      payload.reason,
      payload.type === "FORCE_RELEASE"
        ? "租赁已结束，号码恢复可租"
        : "租赁已结束，号码恢复可租；本操作不自动退款",
      actionNow,
    );
  }
  return next;
}
