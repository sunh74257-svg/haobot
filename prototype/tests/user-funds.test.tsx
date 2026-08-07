import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import TestRenderer, { act } from "react-test-renderer";

import { createPrototypeState } from "../app/prototype-state.mjs";
import {
  chargeUserBalance,
  rechargeUserBalance,
} from "../app/user-account-state.mjs";
import {
  GlobalUserFundLedger,
  UserBalanceSummary,
  UserFundLedger,
  type FundPreset,
} from "../app/user-funds";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean })
  .IS_REACT_ACT_ENVIRONMENT = true;

type BusinessState = ReturnType<typeof createPrototypeState>;
type FundTransactionFixture = {
  id: string | number;
  userId: string;
  type: string;
  usageCategory: string;
  referenceType: string | null;
  amount: number;
  beforeBalance: number;
  afterBalance: number;
  reason: string;
  operator: string;
  referenceNo: string | null;
  createdAt: string;
};

function fundTransactions(state: BusinessState) {
  return state.accountTransactions as unknown as FundTransactionFixture[];
}

function textContent(node: TestRenderer.ReactTestInstance): string {
  return node.children.map((child) =>
    typeof child === "string" ? child : textContent(child)
  ).join("");
}

function findButtonByText(
  root: TestRenderer.ReactTestInstance,
  label: string,
) {
  const button = root.findAllByType("button").find(
    (item) => textContent(item) === label,
  );
  assert.ok(button, `missing button: ${label}`);
  return button;
}

async function clickButton(
  root: TestRenderer.ReactTestInstance,
  label: string,
) {
  await act(async () => findButtonByText(root, label).props.onClick());
}

async function changeSelect(
  root: TestRenderer.ReactTestInstance,
  label: string,
  value: string,
) {
  await act(async () => root.findByProps({ "aria-label": label }).props.onChange({
    target: { value },
  }));
}

async function fillInput(
  root: TestRenderer.ReactTestInstance,
  label: string,
  value: string,
) {
  await act(async () => root.findByProps({ "aria-label": label }).props.onChange({
    target: { value },
  }));
}

function ledgerRows(root: TestRenderer.ReactTestInstance) {
  const body = root.findAllByType("tbody")[0];
  return body ? body.findAllByType("tr") : [];
}

function findLedgerRow(
  root: TestRenderer.ReactTestInstance,
  token: string,
) {
  const row = ledgerRows(root).find((item) => textContent(item).includes(token));
  assert.ok(row, `missing ledger row: ${token}`);
  return row;
}

async function renderLedger(
  state: BusinessState,
  userId: string,
  options: {
    initialPreset?: FundPreset;
    onOpenRechargeOrder?: (referenceNo: string) => void;
    onOpenRental?: (referenceNo: string) => void;
  } = {},
) {
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(
      <UserFundLedger
        state={state}
        userId={userId}
        initialPreset={options.initialPreset ?? "ALL"}
        onOpenRechargeOrder={options.onOpenRechargeOrder ?? (() => {})}
        onOpenRental={options.onOpenRental ?? (() => {})}
      />,
    );
  });
  return renderer;
}

async function renderGlobalLedger(
  state: BusinessState,
  options: {
    onOpenRechargeOrder?: (referenceNo: string) => void;
    onOpenRental?: (referenceNo: string) => void;
  } = {},
) {
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(
      <GlobalUserFundLedger
        state={state}
        onOpenRechargeOrder={options.onOpenRechargeOrder ?? (() => {})}
        onOpenRental={options.onOpenRental ?? (() => {})}
      />,
    );
  });
  return renderer;
}

function BalanceUsageRefreshHarness({
  initialState,
  userId,
}: {
  initialState: BusinessState;
  userId: string;
}) {
  const [state, setState] = React.useState(initialState);
  return (
    <>
      <button
        type="button"
        onClick={() => setState((current) => rechargeUserBalance(
          current,
          userId,
          {
            amount: 100,
            method: "MOCK",
            nowIso: "2026-08-03T08:00:00Z",
          },
        ) as BusinessState)}
      >
        测试充值
      </button>
      <button
        type="button"
        onClick={() => setState((current) => chargeUserBalance(
          current,
          userId,
          {
            amount: 25,
            referenceNo: "GYRENT-SUMMARY-REFRESH",
            usageCategory: "NUMBER_RENTAL",
            referenceType: "RENTAL_ORDER",
            nowIso: "2026-08-03T09:00:00Z",
          },
        ) as BusinessState)}
      >
        测试余额支付
      </button>
      <UserBalanceSummary state={state} userId={userId} />
      <UserFundLedger
        state={state}
        userId={userId}
        initialPreset="ALL"
        onOpenRechargeOrder={() => {}}
        onOpenRental={() => {}}
      />
    </>
  );
}

function createStateWithRechargeAndRentalFundRows() {
  const state = createPrototypeState();
  const rental = state.rentals.find((row) => row.userName === "vast_0427");
  assert.ok(rental);
  return {
    state: chargeUserBalance(state, rental.userId, {
      amount: 65,
      referenceNo: rental.orderNo,
      usageCategory: "NUMBER_RENTAL",
      referenceType: "RENTAL_ORDER",
      nowIso: "2026-08-01T10:00:00Z",
    }) as BusinessState,
    userId: rental.userId,
    rechargeNo: "GYRECH202607290900000001",
    rentalOrderNo: rental.orderNo,
  };
}

const individualCategories = [
  ["RECHARGE", "充值"],
  ["NUMBER_RENTAL", "号码租赁"],
  ["RENTAL_RENEWAL", "续租"],
  ["PACKAGE_UPGRADE", "套餐升级"],
  ["OTHER_CONSUMPTION", "其他消费"],
  ["ADMIN_CREDIT", "后台加款"],
  ["ADMIN_DEBIT", "后台扣款"],
] as const;

function createStateWithEveryFundCategory() {
  const state = createPrototypeState();
  const transactions = fundTransactions(state);
  const user = state.users.find((candidate) =>
    !transactions.some((row) => row.userId === candidate.userId)
  );
  assert.ok(user);
  transactions.push(...individualCategories.map(
    ([usageCategory], index) => {
      const income = usageCategory === "RECHARGE" || usageCategory === "ADMIN_CREDIT";
      const amount = income ? index + 1 : -(index + 1);
      return {
        id: 10_000 + index,
        userId: user.userId,
        type:
          usageCategory === "RECHARGE"
            ? "RECHARGE"
            : usageCategory.startsWith("ADMIN_")
              ? usageCategory
              : "BALANCE_PAYMENT",
        usageCategory,
        referenceType: usageCategory.startsWith("ADMIN_")
          ? "ADMIN_OPERATION"
          : null,
        amount,
        beforeBalance: 0,
        afterBalance: amount,
        reason: `CATEGORY:${usageCategory}`,
        operator: "测试操作人",
        referenceNo: null,
        createdAt: `2026-08-0${index + 1}T08:00:00Z`,
      };
    },
  ));
  return { state, userId: user.userId };
}

function createPaginationFixture(total = 25) {
  const state = createPrototypeState();
  const transactions = fundTransactions(state);
  const user = state.users.find((candidate) =>
    !transactions.some((row) => row.userId === candidate.userId)
  );
  assert.ok(user);
  transactions.push(...Array.from({ length: total }, (_, index) => ({
    id: 20_000 + index,
    userId: user.userId,
    type: "ADMIN_CREDIT",
    usageCategory: "ADMIN_CREDIT",
    referenceType: "ADMIN_OPERATION",
    amount: 1,
    beforeBalance: index,
    afterBalance: index + 1,
    reason: `分页-${String(index + 1).padStart(2, "0")}`,
    operator: "测试操作人",
    referenceNo: null,
    createdAt: `2026-08-${String(index + 1).padStart(2, "0")}T08:00:00Z`,
  })));
  return { state, userId: user.userId };
}

function createGlobalPaginationFixture(total = 25) {
  const state = createPrototypeState();
  const transactions = fundTransactions(state);
  transactions.splice(0);
  const user = state.users[0];
  transactions.push(...Array.from({ length: total }, (_, index) => ({
    id: 40_000 + index,
    userId: user.userId,
    type: "ADMIN_CREDIT",
    usageCategory: "ADMIN_CREDIT",
    referenceType: "ADMIN_OPERATION",
    amount: 1,
    beforeBalance: index,
    afterBalance: index + 1,
    reason: `全局分页-${String(index + 1).padStart(2, "0")}`,
    operator: "测试操作人",
    referenceNo: null,
    createdAt: `2026-08-${String(index + 1).padStart(2, "0")}T08:00:00Z`,
  })));
  return state;
}

test("fund summary renders six values and an explicit reconciliation result", async () => {
  const state = createPrototypeState();
  const userId = state.users.find((user) => user.balance > 0)!.userId;
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(
      <UserBalanceSummary state={state} userId={userId} />,
    );
  });

  const rendered = textContent(renderer.root);
  for (const label of [
    "当前余额",
    "累计充值",
    "累计消费",
    "后台加款",
    "后台扣款",
    "后台净调整",
    "账务平衡",
  ]) {
    assert.match(rendered, new RegExp(label));
  }
  assert.equal(renderer.root.findAllByProps({ className: "fund-summary-card" }).length, 6);
  const status = renderer.root.findByProps({
    className: "fund-balance-status balanced",
  });
  const icon = status.findByProps({ className: "fund-balance-status-icon" });
  assert.equal(textContent(icon), "✓");
  assert.equal(icon.props["aria-hidden"], "true");
});

test("fund summary exposes an imbalance and its exact difference", async () => {
  const state = createPrototypeState();
  const user = state.users.find((candidate) => candidate.balance > 0);
  assert.ok(user);
  user.balance += 1;
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(
      <UserBalanceSummary state={state} userId={user.userId} />,
    );
  });

  assert.match(textContent(renderer.root), /账务异常/);
  assert.match(textContent(renderer.root), /差额 1\.00 U/);
  const status = renderer.root.findByProps({
    className: "fund-balance-status unbalanced",
  });
  const icon = status.findByProps({ className: "fund-balance-status-icon" });
  assert.equal(textContent(icon), "!");
  assert.equal(icon.props["aria-hidden"], "true");
});

test("recharge and rental payment refresh the same rendered summary and ledger", async () => {
  const state = createPrototypeState();
  const transactions = fundTransactions(state);
  const user = state.users.find((candidate) =>
    candidate.status === "ACTIVE" &&
    !transactions.some((row) => row.userId === candidate.userId)
  );
  assert.ok(user);
  user.balance = 0;

  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(
      <BalanceUsageRefreshHarness initialState={state} userId={user.userId} />,
    );
  });

  const overview = () => textContent(
    renderer.root.findByProps({ "aria-label": "用户资金概览" }),
  );
  assert.match(overview(), /当前余额0\.00 U/);
  assert.match(overview(), /累计充值0\.00 U/);
  assert.match(overview(), /累计消费0\.00 U/);

  await clickButton(renderer.root, "测试充值");
  assert.match(overview(), /当前余额100\.00 U/);
  assert.match(overview(), /累计充值100\.00 U/);
  assert.match(textContent(renderer.root), /模拟充值/);

  await clickButton(renderer.root, "测试余额支付");
  assert.match(overview(), /当前余额75\.00 U/);
  assert.match(overview(), /累计充值100\.00 U/);
  assert.match(overview(), /累计消费25\.00 U/);
  assert.match(overview(), /账务平衡/);
  assert.match(textContent(renderer.root), /GYRENT-SUMMARY-REFRESH/);
  assert.match(textContent(renderer.root), /-25\.00 U/);
});

test("fund ledger combines filters and opens an existing recharge business", async () => {
  const fixture = createStateWithRechargeAndRentalFundRows();
  const opened: Array<[string, string]> = [];
  const renderer = await renderLedger(fixture.state, fixture.userId, {
    onOpenRechargeOrder: (referenceNo) => opened.push(["RECHARGE", referenceNo]),
    onOpenRental: (referenceNo) => opened.push(["RENTAL", referenceNo]),
  });

  await changeSelect(renderer.root, "资金类型", "RECHARGE");
  await fillInput(renderer.root, "关联业务单号", "gyrech20260729");
  await clickButton(renderer.root, "查询");

  assert.equal(ledgerRows(renderer.root).length, 1);
  assert.match(textContent(renderer.root), new RegExp(fixture.rechargeNo));
  await clickButton(renderer.root, "查看关联业务");
  assert.deepEqual(opened, [["RECHARGE", fixture.rechargeNo]]);
});

test("fund ledger validates dates before applying and reset restores all history", async () => {
  const fixture = createStateWithRechargeAndRentalFundRows();
  const renderer = await renderLedger(fixture.state, fixture.userId);

  await changeSelect(renderer.root, "资金类型", "NUMBER_RENTAL");
  await fillInput(renderer.root, "资金开始日期", "2026-08-01");
  await fillInput(renderer.root, "资金结束日期", "2026-08-01");
  await clickButton(renderer.root, "查询");
  assert.equal(ledgerRows(renderer.root).length, 1);
  assert.match(textContent(renderer.root), new RegExp(fixture.rentalOrderNo));

  await fillInput(renderer.root, "资金开始日期", "2026-08-02");
  await changeSelect(renderer.root, "资金类型", "RECHARGE");
  await clickButton(renderer.root, "查询");
  assert.match(textContent(renderer.root), /结束日期不得早于开始日期/);
  assert.match(textContent(renderer.root), new RegExp(fixture.rentalOrderNo));
  assert.doesNotMatch(textContent(renderer.root), new RegExp(fixture.rechargeNo));

  await clickButton(renderer.root, "重置");
  assert.equal(renderer.root.findByProps({ "aria-label": "资金开始日期" }).props.value, "");
  assert.equal(renderer.root.findByProps({ "aria-label": "资金结束日期" }).props.value, "");
  assert.equal(renderer.root.findByProps({ "aria-label": "资金类型" }).props.value, "ALL");
  assert.equal(renderer.root.findByProps({ "aria-label": "关联业务单号" }).props.value, "");
  assert.doesNotMatch(textContent(renderer.root), /结束日期不得早于开始日期/);
  assert.match(textContent(renderer.root), new RegExp(fixture.rechargeNo));
  assert.match(textContent(renderer.root), new RegExp(fixture.rentalOrderNo));
});

test("fund ledger renders and applies ALL plus all seven individual categories", async () => {
  const fixture = createStateWithEveryFundCategory();
  const renderer = await renderLedger(fixture.state, fixture.userId);
  const select = renderer.root.findByProps({ "aria-label": "资金类型" });
  assert.deepEqual(
    select.findAllByType("option").map((option) => option.props.value),
    [
      "ALL",
      "RECHARGE",
      "NUMBER_RENTAL",
      "RENTAL_RENEWAL",
      "PACKAGE_UPGRADE",
      "OTHER_CONSUMPTION",
      "ADMIN_CREDIT",
      "ADMIN_DEBIT",
      "CONSUMPTION",
      "ADMIN",
    ],
  );
  assert.equal(ledgerRows(renderer.root).length, 7);

  for (const [preset, label] of individualCategories) {
    await changeSelect(renderer.root, "资金类型", preset);
    await clickButton(renderer.root, "查询");
    const rows = ledgerRows(renderer.root);
    assert.equal(rows.length, 1, `${preset} must select one row`);
    assert.match(textContent(rows[0]), new RegExp(label));
    assert.match(textContent(rows[0]), new RegExp(`CATEGORY:${preset}`));
  }
});

test("aggregate consumption and admin presets select their complete groups", async () => {
  const fixture = createStateWithEveryFundCategory();
  const renderer = await renderLedger(fixture.state, fixture.userId);

  await changeSelect(renderer.root, "资金类型", "CONSUMPTION");
  await clickButton(renderer.root, "查询");
  assert.equal(ledgerRows(renderer.root).length, 4);
  const consumption = textContent(renderer.root);
  for (const category of [
    "NUMBER_RENTAL",
    "RENTAL_RENEWAL",
    "PACKAGE_UPGRADE",
    "OTHER_CONSUMPTION",
  ]) {
    assert.match(consumption, new RegExp(`CATEGORY:${category}`));
  }
  assert.doesNotMatch(consumption, /CATEGORY:ADMIN_CREDIT/);

  await changeSelect(renderer.root, "资金类型", "ADMIN");
  await clickButton(renderer.root, "查询");
  assert.equal(ledgerRows(renderer.root).length, 2);
  const admin = textContent(renderer.root);
  assert.match(admin, /CATEGORY:ADMIN_CREDIT/);
  assert.match(admin, /CATEGORY:ADMIN_DEBIT/);
  assert.doesNotMatch(admin, /CATEGORY:NUMBER_RENTAL/);
});

test("fund ledger paginates locally at 10 or 20 rows", async () => {
  const fixture = createPaginationFixture();
  const renderer = await renderLedger(fixture.state, fixture.userId);

  assert.equal(ledgerRows(renderer.root).length, 10);
  assert.match(textContent(renderer.root), /共 25 条/);
  assert.match(textContent(renderer.root), /分页-25/);
  assert.doesNotMatch(textContent(renderer.root), /分页-01/);
  assert.equal(
    renderer.root.findByProps({ "aria-label": "上一页" }).props.disabled,
    true,
  );
  assert.equal(
    renderer.root.findByProps({ "aria-label": "下一页" }).props.disabled,
    false,
  );
  assert.equal(
    renderer.root.findByProps({ "aria-label": "第 1 页" }).props["aria-current"],
    "page",
  );

  await changeSelect(renderer.root, "每页条数", "20");
  assert.equal(ledgerRows(renderer.root).length, 20);
  assert.equal(renderer.root.findByProps({ "aria-label": "每页条数" }).props.value, 20);

  await clickButton(renderer.root, "2");
  assert.equal(ledgerRows(renderer.root).length, 5);
  assert.match(textContent(renderer.root), /分页-01/);
  assert.doesNotMatch(textContent(renderer.root), /分页-25/);
  assert.equal(
    renderer.root.findByProps({ "aria-label": "上一页" }).props.disabled,
    false,
  );
  assert.equal(
    renderer.root.findByProps({ "aria-label": "下一页" }).props.disabled,
    true,
  );
  assert.equal(
    renderer.root.findByProps({ "aria-label": "第 2 页" }).props["aria-current"],
    "page",
  );
});

test("fund ledger distinguishes no history from a filtered empty result", async () => {
  const state = createPrototypeState();
  const transactions = fundTransactions(state);
  const emptyUser = state.users.find((candidate) =>
    !transactions.some((row) => row.userId === candidate.userId)
  );
  assert.ok(emptyUser);
  const emptyRenderer = await renderLedger(state, emptyUser.userId);
  assert.match(textContent(emptyRenderer.root), /该用户暂无资金变动/);
  assert.doesNotMatch(textContent(emptyRenderer.root), /没有符合当前条件的资金明细/);

  const fixture = createStateWithRechargeAndRentalFundRows();
  const filteredRenderer = await renderLedger(fixture.state, fixture.userId);
  await fillInput(filteredRenderer.root, "关联业务单号", "NO-SUCH-REFERENCE");
  await clickButton(filteredRenderer.root, "查询");
  assert.match(textContent(filteredRenderer.root), /没有符合当前条件的资金明细/);
  assert.doesNotMatch(textContent(filteredRenderer.root), /该用户暂无资金变动/);
});

test("fund ledger renders income and expense directions with signed amounts", async () => {
  const fixture = createStateWithRechargeAndRentalFundRows();
  fundTransactions(fixture.state).push({
    id: 30_000,
    userId: fixture.userId,
    type: "BALANCE_PAYMENT",
    usageCategory: "OTHER_CONSUMPTION",
    referenceType: null,
    amount: 0,
    beforeBalance: 0,
    afterBalance: 0,
    reason: "中性账变",
    operator: "测试操作人",
    referenceNo: null,
    createdAt: "2026-08-02T09:00:00Z",
  });
  const renderer = await renderLedger(fixture.state, fixture.userId);

  assert.match(textContent(renderer.root.findByType("thead")), /收支方向/);
  const rechargeRow = findLedgerRow(renderer.root, fixture.rechargeNo);
  assert.match(textContent(rechargeRow), /收入/);
  assert.match(textContent(rechargeRow), /\+\d+\.\d{2} U/);
  assert.ok(rechargeRow.findByProps({ className: "ledger-amount credit" }));
  const rentalRow = findLedgerRow(renderer.root, fixture.rentalOrderNo);
  assert.match(textContent(rentalRow), /支出/);
  assert.match(textContent(rentalRow), /-65\.00 U/);
  assert.ok(rentalRow.findByProps({ className: "ledger-amount debit" }));
  const neutralRow = findLedgerRow(renderer.root, "中性账变");
  assert.match(textContent(neutralRow), /不变/);
  assert.match(textContent(neutralRow), /\+0\.00 U/);
  assert.ok(neutralRow.findByProps({ className: "ledger-amount neutral" }));
});

test("fund ledger opens exact rental references and disables missing references", async () => {
  const fixture = createStateWithRechargeAndRentalFundRows();
  const missingReference = "GYRENT-MISSING-0001";
  fundTransactions(fixture.state).push({
    id: 30_001,
    userId: fixture.userId,
    type: "BALANCE_PAYMENT",
    usageCategory: "NUMBER_RENTAL",
    referenceType: "RENTAL_ORDER",
    amount: -1,
    beforeBalance: 1,
    afterBalance: 0,
    reason: "缺失业务测试",
    operator: "测试操作人",
    referenceNo: missingReference,
    createdAt: "2026-08-02T10:00:00Z",
  });
  const opened: string[] = [];
  const renderer = await renderLedger(fixture.state, fixture.userId, {
    onOpenRental: (referenceNo) => opened.push(referenceNo),
  });

  const rentalRow = findLedgerRow(renderer.root, fixture.rentalOrderNo);
  const rentalButton = rentalRow.findAllByType("button").find(
    (button) => textContent(button) === "查看关联业务",
  );
  assert.ok(rentalButton);
  assert.equal(
    rentalButton.props["aria-label"],
    `查看关联业务：${fixture.rentalOrderNo}`,
  );
  assert.equal(
    rentalRow.findByProps({ className: "fund-reference-number" }).props.title,
    fixture.rentalOrderNo,
  );
  await act(async () => rentalButton.props.onClick());
  assert.deepEqual(opened, [fixture.rentalOrderNo]);

  const missingRow = findLedgerRow(renderer.root, missingReference);
  assert.match(textContent(missingRow), /关联业务已失效/);
  const missingReferenceNumber = missingRow.findByProps({
    className: "fund-reference-number",
  });
  assert.equal(textContent(missingReferenceNumber), missingReference);
  assert.equal(missingReferenceNumber.props.title, missingReference);
  assert.equal(
    textContent(missingRow.findByProps({ className: "fund-reference-missing" })),
    "关联业务已失效",
  );
  assert.equal(missingRow.findAllByType("button").length, 0);
});

test("global fund ledger renders exact columns and combines user and category filters", async () => {
  const fixture = createStateWithRechargeAndRentalFundRows();
  const opened: Array<[string, string]> = [];
  const renderer = await renderGlobalLedger(fixture.state, {
    onOpenRechargeOrder: (referenceNo) => opened.push(["RECHARGE", referenceNo]),
    onOpenRental: (referenceNo) => opened.push(["RENTAL", referenceNo]),
  });

  assert.deepEqual(
    renderer.root.findAllByType("th").map(textContent),
    [
      "发生时间",
      "用户名 / UID",
      "资金类型",
      "收支方向",
      "变动金额",
      "变动后余额",
      "关联业务单号",
      "操作人",
    ],
  );
  assert.deepEqual(
    renderer.root
      .findByProps({ "aria-label": "全局资金类型" })
      .findAllByType("option")
      .map((option) => option.props.value),
    [
      "ALL",
      "RECHARGE",
      "NUMBER_RENTAL",
      "RENTAL_RENEWAL",
      "PACKAGE_UPGRADE",
      "OTHER_CONSUMPTION",
      "ADMIN_CREDIT",
      "ADMIN_DEBIT",
    ],
  );
  await fillInput(renderer.root, "资金用户关键词", "vast_0427");
  await changeSelect(renderer.root, "全局资金类型", "RECHARGE");
  await clickButton(renderer.root, "查询");
  assert.equal(ledgerRows(renderer.root).length, 1);
  assert.match(
    textContent(ledgerRows(renderer.root)[0]),
    /vast_0427TG82075421/,
  );
  await clickButton(renderer.root, "查看关联业务");
  assert.deepEqual(opened, [["RECHARGE", fixture.rechargeNo]]);

  await changeSelect(renderer.root, "全局资金类型", "NUMBER_RENTAL");
  await clickButton(renderer.root, "查询");
  assert.equal(ledgerRows(renderer.root).length, 1);
  assert.match(textContent(ledgerRows(renderer.root)[0]), /-65\.00 U/);
  assert.doesNotMatch(textContent(ledgerRows(renderer.root)[0]), /→/);
  await clickButton(renderer.root, "查看关联业务");
  assert.deepEqual(opened, [
    ["RECHARGE", fixture.rechargeNo],
    ["RENTAL", fixture.rentalOrderNo],
  ]);
});

test("global fund ledger validates dates resets filters and distinguishes empty states", async () => {
  const fixture = createStateWithRechargeAndRentalFundRows();
  const renderer = await renderGlobalLedger(fixture.state);

  await fillInput(renderer.root, "资金用户关键词", "vast_0427");
  await fillInput(renderer.root, "资金开始日期", "2026-08-01");
  await fillInput(renderer.root, "资金结束日期", "2026-08-01");
  await changeSelect(renderer.root, "全局资金类型", "NUMBER_RENTAL");
  await clickButton(renderer.root, "查询");
  assert.equal(ledgerRows(renderer.root).length, 1);
  assert.match(textContent(renderer.root), new RegExp(fixture.rentalOrderNo));

  await fillInput(renderer.root, "资金开始日期", "2026-08-02");
  await clickButton(renderer.root, "查询");
  assert.match(textContent(renderer.root), /结束日期不得早于开始日期/);
  assert.match(textContent(renderer.root), new RegExp(fixture.rentalOrderNo));

  await clickButton(renderer.root, "重置");
  assert.equal(
    renderer.root.findByProps({ "aria-label": "资金用户关键词" }).props.value,
    "",
  );
  assert.equal(
    renderer.root.findByProps({ "aria-label": "资金开始日期" }).props.value,
    "",
  );
  assert.equal(
    renderer.root.findByProps({ "aria-label": "资金结束日期" }).props.value,
    "",
  );
  assert.equal(
    renderer.root.findByProps({ "aria-label": "全局资金类型" }).props.value,
    "ALL",
  );
  assert.equal(
    renderer.root.findByProps({ "aria-label": "关联业务单号" }).props.value,
    "",
  );
  assert.doesNotMatch(textContent(renderer.root), /结束日期不得早于开始日期/);

  await fillInput(renderer.root, "资金用户关键词", "NO-SUCH-USER");
  await clickButton(renderer.root, "查询");
  assert.match(textContent(renderer.root), /没有符合当前条件的资金明细/);
  assert.doesNotMatch(textContent(renderer.root), /暂无用户资金变动/);

  const emptyState = createPrototypeState();
  fundTransactions(emptyState).splice(0);
  const emptyRenderer = await renderGlobalLedger(emptyState);
  assert.match(textContent(emptyRenderer.root), /暂无用户资金变动/);
  assert.doesNotMatch(
    textContent(emptyRenderer.root),
    /没有符合当前条件的资金明细/,
  );
});

test("global fund ledger paginates locally at 10 or 20 rows", async () => {
  const renderer = await renderGlobalLedger(createGlobalPaginationFixture());

  assert.equal(ledgerRows(renderer.root).length, 10);
  assert.match(textContent(renderer.root), /共 25 条/);
  assert.deepEqual(
    ledgerRows(renderer.root).map((row) => textContent(row.findAllByType("td")[5])),
    Array.from({ length: 10 }, (_, index) => `${25 - index}.00 U`),
  );

  await changeSelect(renderer.root, "每页条数", "20");
  assert.equal(ledgerRows(renderer.root).length, 20);
  assert.equal(
    renderer.root.findByProps({ "aria-label": "每页条数" }).props.value,
    20,
  );

  await clickButton(renderer.root, "2");
  assert.equal(ledgerRows(renderer.root).length, 5);
  assert.deepEqual(
    ledgerRows(renderer.root).map((row) => textContent(row.findAllByType("td")[5])),
    ["5.00 U", "4.00 U", "3.00 U", "2.00 U", "1.00 U"],
  );
});
