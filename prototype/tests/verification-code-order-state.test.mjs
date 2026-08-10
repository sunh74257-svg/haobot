import assert from "node:assert/strict";
import test from "node:test";
import { createPrototypeState } from "../app/prototype-state.mjs";
import {
  claimVerificationCodeOrder,
  completeVerificationCodeOrder,
  createVerificationCodeOrder,
  expireVerificationCodeOrders,
  failVerificationCodeOrder,
  filterVerificationCodeOrders,
  maskVerificationCode,
  releaseVerificationCodeOrder,
} from "../app/verification-code-order-state.mjs";

const now = "2026-08-10T01:02:03.456Z";

function createState() {
  return {
    ...createPrototypeState(),
    verificationCodeOrders: [],
  };
}

test("creates a five-minute request from the owned rental", () => {
  const state = createState();
  const result = createVerificationCodeOrder(
    state,
    101,
    "TG82075421",
    now,
  );

  assert.deepEqual(result.order, {
    id: 1,
    requestNo: "GYCODE202608100102030001",
    rentalId: 101,
    numberId: 1,
    userId: "TG82075421",
    userName: "vast_0427",
    status: "PENDING",
    requestedAt: now,
    expiresAt: "2026-08-10T01:07:03.456Z",
    handler: null,
    claimedBy: null,
    processingAt: null,
    completedAt: null,
    failedAt: null,
    verificationCode: null,
    maskedCode: null,
    failureReason: null,
    timeline: [],
  });
  assert.equal(result.business.verificationCodeOrders.length, 1);
  assert.equal(state.verificationCodeOrders.length, 0);
});

test("rejects requests made for another user's rental or exhausted quota", () => {
  const state = createState();

  assert.throws(
    () => createVerificationCodeOrder(state, 101, "TG53349516", now),
    /无权/,
  );
  assert.throws(
    () => createVerificationCodeOrder(state, 103, "TG51714866", now),
    /次数已用完/,
  );
});

test("reuses the unfinished request for the same rental", () => {
  const state = createState();
  const first = createVerificationCodeOrder(state, 101, "TG82075421", now);
  const second = createVerificationCodeOrder(
    first.business,
    101,
    "TG82075421",
    now,
  );
  assert.equal(second.order.id, first.order.id);
  assert.equal(second.business.verificationCodeOrders.length, 1);

  const claimed = claimVerificationCodeOrder(
    second.business,
    second.order.id,
    "vast",
    now,
  );
  assert.throws(
    () => claimVerificationCodeOrder(claimed, second.order.id, "other", now),
    /其他管理员/,
  );
  const third = createVerificationCodeOrder(
    claimed,
    101,
    "TG82075421",
    now,
  );
  assert.equal(third.order.id, first.order.id);
  assert.equal(third.business.verificationCodeOrders.length, 1);
});

test("only the claiming administrator can submit 5 or 6 digits", () => {
  const state = createState();
  const created = createVerificationCodeOrder(
    state,
    101,
    "TG82075421",
    now,
  );
  const claimed = claimVerificationCodeOrder(
    created.business,
    created.order.id,
    "vast",
    now,
  );
  assert.throws(
    () =>
      completeVerificationCodeOrder(
        claimed,
        created.order.id,
        "other",
        "68392",
        now,
      ),
    /其他管理员/,
  );
  assert.throws(
    () =>
      completeVerificationCodeOrder(
        claimed,
        created.order.id,
        "vast",
        "1234",
        now,
      ),
    /5至6位数字/,
  );
});

test("claim rejects missing and blank operators", () => {
  const state = createState();
  const created = createVerificationCodeOrder(
    state,
    101,
    "TG82075421",
    now,
  );

  for (const operator of [null, undefined, "", "   "]) {
    assert.throws(
      () =>
        claimVerificationCodeOrder(
          created.business,
          created.order.id,
          operator,
          now,
        ),
      /处理人不能为空/,
    );
  }
  assert.equal(created.business.verificationCodeOrders[0].status, "PENDING");
  assert.equal(created.business.verificationCodeOrders[0].handler, null);
});

test("completion and failure require valid operators and a non-empty handler", () => {
  const state = createState();
  const created = createVerificationCodeOrder(
    state,
    101,
    "TG82075421",
    now,
  );
  const claimed = claimVerificationCodeOrder(
    created.business,
    created.order.id,
    "vast",
    now,
  );

  for (const operator of [null, undefined, "", "   "]) {
    assert.throws(
      () =>
        completeVerificationCodeOrder(
          claimed,
          created.order.id,
          operator,
          "68392",
          now,
        ),
      /处理人不能为空/,
    );
    assert.throws(
      () =>
        failVerificationCodeOrder(
          claimed,
          created.order.id,
          operator,
          "无法识别",
          now,
        ),
      /处理人不能为空/,
    );
  }
  assert.equal(claimed.verificationCodeOrders[0].handler, "vast");

  const missingHandler = structuredClone(claimed);
  missingHandler.verificationCodeOrders[0].handler = "   ";
  assert.throws(
    () =>
      completeVerificationCodeOrder(
        missingHandler,
        created.order.id,
        "vast",
        "68392",
        now,
      ),
    /处理人不能为空/,
  );
  assert.throws(
    () =>
      failVerificationCodeOrder(
        missingHandler,
        created.order.id,
        "vast",
        "无法识别",
        now,
      ),
    /处理人不能为空/,
  );
});

test("claim and ownership checks use trimmed operators", () => {
  const state = createState();
  const created = createVerificationCodeOrder(
    state,
    101,
    "TG82075421",
    now,
  );
  const claimed = claimVerificationCodeOrder(
    created.business,
    created.order.id,
    "  vast  ",
    now,
  );

  assert.equal(claimed.verificationCodeOrders[0].handler, "vast");
  const completed = completeVerificationCodeOrder(
    claimed,
    created.order.id,
    " vast ",
    "68392",
    now,
  );
  assert.equal(completed.verificationCodeOrders[0].status, "COMPLETED");
});

test("completion consumes quota exactly once and stores one masked usage record", () => {
  const state = createState();
  const created = createVerificationCodeOrder(
    state,
    101,
    "TG82075421",
    now,
  );
  const claimed = claimVerificationCodeOrder(
    created.business,
    created.order.id,
    "vast",
    now,
  );
  const completed = completeVerificationCodeOrder(
    claimed,
    created.order.id,
    "vast",
    "683921",
    now,
  );
  const rental = completed.rentals.find((row) => row.id === 101);
  const order = completed.verificationCodeOrders.find(
    (row) => row.id === created.order.id,
  );

  assert.equal(rental.usedUsageCount, 2);
  assert.equal(rental.rentalStatus, "QUOTA_USED");
  assert.equal(rental.usageRecords.length, 2);
  assert.equal(rental.usageRecords.at(-1).codeOrderId, created.order.id);
  assert.equal(rental.usageRecords.at(-1).verificationCode, "68•••1");
  assert.equal(order.status, "COMPLETED");
  assert.equal(order.completedAt, now);
  assert.equal(order.verificationCode, "683921");
  assert.equal(order.maskedCode, "68•••1");
  assert.throws(
    () =>
      completeVerificationCodeOrder(
        completed,
        created.order.id,
        "vast",
        "683921",
        now,
      ),
    /已结束/,
  );
  assert.equal(rental.usedUsageCount, 2);
  assert.equal(rental.usageRecords.length, 2);
});

test("timeout expires pending and processing requests without consuming quota", () => {
  const state = createState();
  const pending = createVerificationCodeOrder(
    state,
    101,
    "TG82075421",
    now,
  );
  const other = createVerificationCodeOrder(
    pending.business,
    104,
    "TG55733289",
    now,
  );
  const processing = claimVerificationCodeOrder(
    other.business,
    other.order.id,
    "vast",
    "2026-08-10T01:03:03.456Z",
  );
  const expired = expireVerificationCodeOrders(
    processing,
    "2026-08-10T01:07:03.456Z",
  );

  assert.deepEqual(
    expired.verificationCodeOrders.map((row) => row.status),
    ["EXPIRED", "EXPIRED"],
  );
  assert.equal(expired.verificationCodeOrders[1].handler, "vast");
  assert.equal(
    expired.verificationCodeOrders[1].processingAt,
    "2026-08-10T01:03:03.456Z",
  );
  assert.equal(expired.rentals.find((row) => row.id === 101).usedUsageCount, 1);
  assert.equal(expired.rentals.find((row) => row.id === 104).usedUsageCount, 2);
});

test("failure requires the claiming administrator and a non-empty reason", () => {
  const state = createState();
  const created = createVerificationCodeOrder(
    state,
    101,
    "TG82075421",
    now,
  );
  assert.throws(
    () =>
      failVerificationCodeOrder(
        created.business,
        created.order.id,
        "vast",
        "无法识别",
        now,
      ),
    /其他管理员正在处理该订单/,
  );
  const claimed = claimVerificationCodeOrder(
    created.business,
    created.order.id,
    "vast",
    now,
  );
  assert.throws(
    () =>
      failVerificationCodeOrder(
        claimed,
        created.order.id,
        "other",
        "无法识别",
        now,
      ),
    /其他管理员/,
  );
  assert.throws(
    () =>
      failVerificationCodeOrder(
        claimed,
        created.order.id,
        "vast",
        "   ",
        now,
      ),
    /请填写失败原因/,
  );

  const failed = failVerificationCodeOrder(
    claimed,
    created.order.id,
    "vast",
    "  无法识别  ",
    now,
  );
  const order = failed.verificationCodeOrders[0];
  const rental = failed.rentals.find((row) => row.id === 101);
  assert.equal(order.status, "FAILED");
  assert.equal(order.failedAt, now);
  assert.equal(order.failureReason, "无法识别");
  assert.equal(rental.usedUsageCount, 1);
  assert.throws(
    () =>
      failVerificationCodeOrder(
        failed,
        created.order.id,
        "vast",
        "再次失败",
        now,
      ),
    /收码订单已结束/,
  );
});

test("unlimited completion records successful usage without a deduction", () => {
  const state = createState();
  const created = createVerificationCodeOrder(
    state,
    105,
    "TG82019818",
    now,
  );
  const claimed = claimVerificationCodeOrder(
    created.business,
    created.order.id,
    "vast",
    now,
  );
  const completed = completeVerificationCodeOrder(
    claimed,
    created.order.id,
    "vast",
    "68392",
    now,
  );
  const rental = completed.rentals.find((row) => row.id === 105);

  assert.equal(rental.usedUsageCount, 12);
  assert.equal(rental.usageRecords.at(-1).deducted, false);
});

test("filters request number, phone, user, and status then sorts newest first", () => {
  const state = createState();
  const first = createVerificationCodeOrder(
    state,
    101,
    "TG82075421",
    "2026-08-10T01:02:03.456Z",
  );
  const second = createVerificationCodeOrder(
    first.business,
    104,
    "TG55733289",
    "2026-08-10T01:03:03.456Z",
  );
  const failed = failVerificationCodeOrder(
    claimVerificationCodeOrder(
      second.business,
      second.order.id,
      "vast",
      "2026-08-10T01:03:13.456Z",
    ),
    second.order.id,
    "vast",
    "无法识别",
    "2026-08-10T01:03:23.456Z",
  );

  assert.deepEqual(
    filterVerificationCodeOrders(
      failed.verificationCodeOrders,
      failed.numbers,
      {},
    ).map((row) => row.id),
    [2, 1],
  );
  for (const keyword of [
    second.order.requestNo,
    "+888 0276 4531",
    "Luna_711",
    "TG55733289",
  ]) {
    assert.deepEqual(
      filterVerificationCodeOrders(
        failed.verificationCodeOrders,
        failed.numbers,
        { keyword, status: "FAILED" },
      ).map((row) => row.id),
      [2],
    );
  }
  assert.deepEqual(
    filterVerificationCodeOrders(
      failed.verificationCodeOrders,
      failed.numbers,
      { status: "PENDING" },
    ).map((row) => row.id),
    [1],
  );
});

test("sorts requested times by absolute time and breaks ties by higher id", () => {
  const orders = [
    {
      id: 1,
      requestNo: "GYCODE1",
      numberId: 1,
      userName: "one",
      userId: "TG1",
      status: "PENDING",
      requestedAt: "2026-08-10T02:30:00+02:00",
    },
    {
      id: 2,
      requestNo: "GYCODE2",
      numberId: 2,
      userName: "two",
      userId: "TG2",
      status: "PENDING",
      requestedAt: "2026-08-10T01:00:00Z",
    },
    {
      id: 3,
      requestNo: "GYCODE3",
      numberId: 3,
      userName: "three",
      userId: "TG3",
      status: "PENDING",
      requestedAt: "2026-08-10T01:00:00Z",
    },
  ];

  assert.deepEqual(
    filterVerificationCodeOrders(orders, [], {}).map((row) => row.id),
    [3, 2, 1],
  );
});

test("masks valid 5 and 6 digit codes and rejects invalid values", () => {
  assert.equal(maskVerificationCode("68392"), "68••2");
  assert.equal(maskVerificationCode("683921"), "68•••1");
  assert.throws(() => maskVerificationCode("1234"), /验证码必须为5至6位数字/);
  assert.throws(() => maskVerificationCode("12a45"), /验证码必须为5至6位数字/);
  assert.throws(() => maskVerificationCode(68392), /验证码必须为5至6位数字/);
});

test("the same stable administrator can claim on web and complete in TG Bot", () => {
  const state = createState();
  const created = createVerificationCodeOrder(state, 101, "TG82075421", now);
  const claimed = claimVerificationCodeOrder(
    created.business,
    created.order.id,
    1,
    now,
    "WEB_ADMIN",
  );
  const completedAt = new Date(Date.parse(now) + 1_000).toISOString();
  const completed = completeVerificationCodeOrder(
    claimed,
    created.order.id,
    1,
    "729184",
    completedAt,
    "TG_ADMIN_BOT",
  );
  const order = completed.verificationCodeOrders[0];

  assert.equal(order.status, "COMPLETED");
  assert.equal(order.handler, "1");
  assert.equal(order.claimedBy, "1");
  assert.deepEqual(
    order.timeline.map((event) => [event.event, event.adminId, event.source]),
    [
      ["CLAIMED", 1, "WEB_ADMIN"],
      ["COMPLETED", 1, "TG_ADMIN_BOT"],
    ],
  );
});

test("the same stable administrator can claim in TG Bot and fail on web", () => {
  const state = createState();
  const created = createVerificationCodeOrder(state, 101, "TG82075421", now);
  const claimed = claimVerificationCodeOrder(
    created.business,
    created.order.id,
    2,
    now,
    "TG_ADMIN_BOT",
  );
  const failedAt = new Date(Date.parse(now) + 1_000).toISOString();
  const failed = failVerificationCodeOrder(
    claimed,
    created.order.id,
    2,
    "Fragment 暂未返回验证码",
    failedAt,
    "WEB_ADMIN",
  );

  assert.deepEqual(
    failed.verificationCodeOrders[0].timeline.map((event) => event.source),
    ["TG_ADMIN_BOT", "WEB_ADMIN"],
  );
  assert.equal(failed.verificationCodeOrders[0].failureReason, "Fragment 暂未返回验证码");
});

test("only the stable owner can release a processing order without extending expiry", () => {
  const state = createState();
  const created = createVerificationCodeOrder(state, 101, "TG82075421", now);
  const claimed = claimVerificationCodeOrder(
    created.business,
    created.order.id,
    1,
    now,
    "WEB_ADMIN",
  );
  const releasedAt = new Date(Date.parse(now) + 1_000).toISOString();

  assert.throws(
    () => releaseVerificationCodeOrder(
      claimed,
      created.order.id,
      2,
      releasedAt,
      "TG_ADMIN_BOT",
    ),
    /其他管理员/,
  );

  const released = releaseVerificationCodeOrder(
    claimed,
    created.order.id,
    1,
    releasedAt,
    "TG_ADMIN_BOT",
  );
  const order = released.verificationCodeOrders[0];
  assert.equal(order.status, "PENDING");
  assert.equal(order.handler, null);
  assert.equal(order.claimedBy, null);
  assert.equal(order.processingAt, null);
  assert.equal(order.expiresAt, "2026-08-10T01:07:03.456Z");
  assert.deepEqual(order.timeline.at(-1), {
    id: 2,
    event: "RELEASED",
    adminId: 1,
    source: "TG_ADMIN_BOT",
    reason: null,
    createdAt: releasedAt,
  });
});

test("terminal retries do not append timeline or consume quota twice", () => {
  const state = createState();
  const created = createVerificationCodeOrder(state, 101, "TG82075421", now);
  const claimed = claimVerificationCodeOrder(created.business, created.order.id, 1, now);
  const completedAt = new Date(Date.parse(now) + 1_000).toISOString();
  const completed = completeVerificationCodeOrder(
    claimed,
    created.order.id,
    1,
    "729184",
    completedAt,
  );
  const timelineLength = completed.verificationCodeOrders[0].timeline.length;
  const usedCount = completed.rentals.find((rental) => rental.id === 101).usedUsageCount;

  assert.throws(
    () => completeVerificationCodeOrder(
      completed,
      created.order.id,
      1,
      "729184",
      completedAt,
    ),
    /已结束/,
  );
  assert.equal(completed.verificationCodeOrders[0].timeline.length, timelineLength);
  assert.equal(
    completed.rentals.find((rental) => rental.id === 101).usedUsageCount,
    usedCount,
  );
});
