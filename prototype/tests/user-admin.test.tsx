import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import TestRenderer, { act } from "react-test-renderer";

import { createPrototypeState } from "../app/prototype-state.mjs";
import UserAdminPage, { createBalanceAdjustmentUpdater } from "../app/user-admin";
import {
  chargeUserBalance,
  CLIENT_USER_ID,
  getUserById,
} from "../app/user-account-state.mjs";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean })
  .IS_REACT_ACT_ENVIRONMENT = true;

function textContent(node: TestRenderer.ReactTestInstance): string {
  return node.children.map((child) =>
    typeof child === "string" ? child : textContent(child)
  ).join("");
}

function findButtonByText(root: TestRenderer.ReactTestInstance, label: string) {
  const button = root.findAllByType("button").find(
    (item) => textContent(item) === label,
  );
  assert.ok(button, `missing button: ${label}`);
  return button;
}

function createUserAdminFundFixture() {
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
    }),
    userId: rental.userId,
    rentalOrderNo: rental.orderNo,
    rechargeNo: "GYRECH202607290900000001",
  };
}

function UserAdminIntegrationHarness({
  initialState,
  onOpenRental,
}: {
  initialState: ReturnType<typeof createPrototypeState>;
  onOpenRental: (referenceNo: string) => void;
}) {
  const [state, setState] = React.useState(initialState);
  return (
    <UserAdminPage
      state={state}
      setState={setState}
      setToast={() => {}}
      nowIso={state.now}
      onOpenRental={onOpenRental}
    />
  );
}

async function renderUserAdmin(
  initialState: ReturnType<typeof createPrototypeState>,
  onOpenRental: (referenceNo: string) => void = () => {},
) {
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(
      <UserAdminIntegrationHarness
        initialState={initialState}
        onOpenRental={onOpenRental}
      />,
    );
  });
  return renderer;
}

function findUserRow(root: TestRenderer.ReactTestInstance, userId: string) {
  const row = root.findAllByType("tr").find((item) =>
    textContent(item).includes(userId)
  );
  assert.ok(row, `missing user row: ${userId}`);
  return row;
}

async function clickUserRowAction(
  root: TestRenderer.ReactTestInstance,
  userId: string,
  label: string,
) {
  const button = findUserRow(root, userId).findAllByType("button").find(
    (item) => textContent(item) === label,
  );
  assert.ok(button, `missing ${label} action for ${userId}`);
  await act(async () => button.props.onClick());
}

async function clickRowValue(
  root: TestRenderer.ReactTestInstance,
  userId: string,
  columnLabel: string,
) {
  const headers = root.findAllByType("th");
  const columnIndex = headers.findIndex(
    (header) => textContent(header) === columnLabel,
  );
  assert.notEqual(columnIndex, -1, `missing column: ${columnLabel}`);
  const cell = findUserRow(root, userId).findAllByType("td")[columnIndex];
  assert.ok(cell, `missing ${columnLabel} cell for ${userId}`);
  const button = cell.findAllByType("button")[0];
  assert.ok(button, `${columnLabel} must be interactive`);
  await act(async () => button.props.onClick());
}

async function clickLedgerReference(
  root: TestRenderer.ReactTestInstance,
  referenceNo: string,
) {
  const row = root.findAllByType("tr").find((item) =>
    textContent(item).includes(referenceNo)
  );
  assert.ok(row, `missing ledger row: ${referenceNo}`);
  const button = row.findAllByType("button").find(
    (item) => textContent(item) === "查看关联业务",
  );
  assert.ok(button, `missing business action: ${referenceNo}`);
  await act(async () => button.props.onClick());
}

async function clickFirstUserDetail(root: TestRenderer.ReactTestInstance) {
  const button = root.findAllByType("button").find(
    (item) => textContent(item) === "查看详情",
  );
  assert.ok(button, "missing first 查看详情 action");
  await act(async () => button.props.onClick());
}

function UserAdminHarness({
  initialState,
  capture,
}: {
  initialState: ReturnType<typeof createPrototypeState>;
  capture: (state: ReturnType<typeof createPrototypeState>) => void;
}) {
  const [state, setState] = React.useState(initialState);
  capture(state);
  return (
    <>
      <UserAdminPage state={state} setState={setState} setToast={() => {}} nowIso={state.now} />
      <button onClick={() => setState((current) => ({
        ...current,
        now: new Date(Date.parse(current.now) + 1_000).toISOString(),
      }))}>
        推进时间1秒
      </button>
      <button onClick={() => setState((current) => ({
        ...current,
        now: new Date(Date.parse(current.now) + 2_000).toISOString(),
      }))}>
        推进时间2秒
      </button>
    </>
  );
}

function UserRemovalHarness({
  initialState,
  userId,
  toasts,
}: {
  initialState: ReturnType<typeof createPrototypeState>;
  userId: string;
  toasts: string[];
}) {
  const [state, setState] = React.useState(initialState);
  const removedUser = initialState.users.find((user) => user.userId === userId);
  assert.ok(removedUser);
  return (
    <>
      <UserAdminPage
        state={state}
        setState={setState}
        setToast={(message) => toasts.push(message)}
        nowIso={state.now}
      />
      <button onClick={() => setState((current) => ({
        ...current,
        users: current.users.filter((user) => user.userId !== userId),
      }))}>
        删除测试用户
      </button>
      <button onClick={() => setState((current) => ({
        ...current,
        users: current.users.some((user) => user.userId === userId)
          ? current.users
          : [...current.users, removedUser],
      }))}>
        还原测试用户
      </button>
    </>
  );
}

test("user list exposes the exact balance-usage columns and opens metric presets", async () => {
  const fixture = createUserAdminFundFixture();
  const expectedColumns = [
    "用户名",
    "UID",
    "当前余额",
    "累计充值",
    "累计消费",
    "后台净调整",
    "最近资金变动",
    "账户状态",
    "操作",
  ];

  for (const [column, preset] of [
    ["累计充值", "RECHARGE"],
    ["累计消费", "CONSUMPTION"],
    ["后台净调整", "ADMIN"],
  ] as const) {
    const renderer = await renderUserAdmin(fixture.state);
    assert.deepEqual(
      renderer.root.findAllByType("th").map((header) => textContent(header)),
      expectedColumns,
    );
    const row = findUserRow(renderer.root, fixture.userId);
    assert.equal(
      row.findAllByType("td").filter((cell) =>
        cell.props.className?.includes("fund-money-cell")
      ).length,
      4,
    );
    const metricButton = row.findAllByType("button").find(
      (button) => button.props["aria-label"] ===
        `查看 ${fixture.userId} 的${column}资金明细`,
    );
    assert.ok(metricButton, `${column} must have a contextual accessible name`);
    await clickRowValue(renderer.root, fixture.userId, column);
    assert.match(textContent(renderer.root), /资金明细/);
    assert.equal(
      renderer.root.findByProps({ "aria-label": "资金类型" }).props.value,
      preset,
    );
    await act(async () => renderer.unmount());
  }
});

test("user rows show only exception balance warnings in the current-balance cell", async () => {
  const state = createPrototypeState();
  const balancedUser = state.users.find((user) => user.status === "ACTIVE");
  assert.ok(balancedUser);
  const unbalancedUser = state.users.find(
    (user) => user.userId !== balancedUser.userId,
  );
  assert.ok(unbalancedUser);
  unbalancedUser.balance += 1;
  const renderer = await renderUserAdmin(state);

  const balancedRow = findUserRow(renderer.root, balancedUser.userId);
  assert.doesNotMatch(textContent(balancedRow), /账务平衡/);
  assert.equal(
    balancedRow.findAllByProps({ className: "fund-inline-risk" }).length,
    0,
  );

  const currentBalance = findUserRow(renderer.root, unbalancedUser.userId)
    .findByProps({ className: "fund-money-cell user-current-balance" });
  const warning = currentBalance.findByProps({ className: "fund-inline-risk" });
  assert.match(textContent(warning), /!余额异常/);
  assert.equal(
    warning.findByProps({ "aria-hidden": "true" }).props["aria-hidden"],
    "true",
  );
});

test("user center exposes four ordered tabs and renders the global fund ledger", async () => {
  const renderer = await renderUserAdmin(createPrototypeState());
  const navigation = renderer.root.findByProps({ "aria-label": "用户中心页面" });

  assert.deepEqual(
    navigation.findAllByType("button").map((button) => textContent(button)),
    ["用户账户", "资金明细", "充值订单", "充值配置"],
  );

  await act(async () => findButtonByText(navigation, "资金明细").props.onClick());
  assert.ok(renderer.root.findByProps({ "aria-label": "全局用户资金明细" }));
});

test("user detail uses exactly four tabs and keeps the selected user context", async () => {
  const renderer = await renderUserAdmin(createPrototypeState());
  await clickFirstUserDetail(renderer.root);
  const selectedUserId = renderer.root.findAllByType("aside")[0]
    .findAllByType("p")[0];
  const selectedUserText = textContent(selectedUserId);
  const drawerTabs = renderer.root.findByProps({ className: "drawer-tabs user-drawer-tabs" });
  assert.equal(drawerTabs.props["aria-label"], "用户详情页签");
  assert.deepEqual(
    drawerTabs.findAllByType("button").map((button) => textContent(button)),
    ["账户总览", "资金明细", "租赁记录", "资产历史"],
  );
  assert.equal(
    drawerTabs.findAllByType("button").find(
      (button) => button.props["aria-current"] === "page",
    ) && "账户总览",
    "账户总览",
  );
  for (const tab of ["资金明细", "租赁记录", "资产历史", "账户总览"]) {
    const currentDrawerTabs = renderer.root.findByProps({
      className: "drawer-tabs user-drawer-tabs",
    });
    await act(async () => findButtonByText(currentDrawerTabs, tab).props.onClick());
    assert.match(textContent(renderer.root), new RegExp(selectedUserText));
    assert.equal(
      textContent(renderer.root.findByProps({
        className: "drawer-tabs user-drawer-tabs",
      }).findAllByType("button").find(
        (button) => button.props["aria-current"] === "page",
      )!),
      tab,
    );
  }
  assert.doesNotMatch(textContent(renderer.root), /充值记录账变记录/);
});

test("fund references open the exact recharge order and forward the exact rental number", async () => {
  const fixture = createUserAdminFundFixture();
  const openedRentals: string[] = [];
  const renderer = await renderUserAdmin(
    fixture.state,
    (referenceNo) => openedRentals.push(referenceNo),
  );

  await act(async () => findButtonByText(renderer.root, "资金明细").props.onClick());
  await clickLedgerReference(renderer.root, fixture.rechargeNo);
  assert.match(textContent(renderer.root), /充值订单详情/);
  assert.match(textContent(renderer.root), new RegExp(fixture.rechargeNo));

  await act(async () => findButtonByText(renderer.root, "关闭").props.onClick());
  await act(async () => findButtonByText(renderer.root, "用户账户").props.onClick());
  await act(async () => findButtonByText(renderer.root, "充值订单").props.onClick());
  assert.doesNotMatch(textContent(renderer.root), /充值订单详情/);

  await act(async () => findButtonByText(renderer.root, "资金明细").props.onClick());
  await clickLedgerReference(renderer.root, fixture.rentalOrderNo);
  assert.deepEqual(openedRentals, [fixture.rentalOrderNo]);
});

test("25.00U adjustment refreshes totals, appends a highlighted ADMIN_CREDIT row", async () => {
  const initialState = createPrototypeState();
  const user = initialState.users.find((row) => row.status === "ACTIVE");
  assert.ok(user);
  let latestState = initialState;
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(
      <UserAdminHarness
        initialState={initialState}
        capture={(state) => { latestState = state; }}
      />,
    );
  });

  await clickUserRowAction(renderer.root, user.userId, "查看详情");
  await clickUserRowAction(renderer.root, user.userId, "调整余额");
  const amount = renderer.root.findAllByType("input").find(
    (input) => input.props.type === "number",
  );
  assert.ok(amount);
  await act(async () => amount.props.onChange({ target: { value: "25.00" } }));
  await act(async () => renderer.root.findByType("textarea").props.onChange({
    target: { value: "Task 4 余额调整联动" },
  }));
  await act(async () => findButtonByText(renderer.root, "确认调整").props.onClick());

  assert.equal(getUserById(latestState, user.userId).balance, user.balance + 25);
  const added = (latestState.accountTransactions as unknown as Array<{
    userId: string;
    reason: string;
    type: string;
    amount: number;
  }>).find(
    (row) => row.userId === user.userId && row.reason === "Task 4 余额调整联动",
  );
  assert.ok(added);
  assert.equal(added.type, "ADMIN_CREDIT");
  assert.equal(added.amount, 25);
  const expectedBalance = `${(user.balance + 25).toFixed(2)} U`;
  assert.match(textContent(findUserRow(renderer.root, user.userId)), new RegExp(expectedBalance));
  assert.match(
    textContent(renderer.root.findByProps({ "aria-label": "用户资金概览" })),
    new RegExp(expectedBalance),
  );

  await act(async () => findButtonByText(
    renderer.root.findByProps({ className: "drawer-tabs user-drawer-tabs" }),
    "资金明细",
  ).props.onClick());
  const ledgerRow = renderer.root.findAllByType("tr").find(
    (row) => textContent(row).includes("Task 4 余额调整联动"),
  );
  assert.ok(ledgerRow, "missing new adjustment ledger row");
  assert.match(textContent(ledgerRow), /后台加款/);
  assert.match(textContent(ledgerRow), /\+25\.00 U/);
  const highlightTarget = renderer.root.findByProps({
    className: "fund-row-highlight",
  });
  assert.equal(
    highlightTarget.findByType("tbody").findAllByType("tr")[0],
    ledgerRow,
    "the new adjustment row must be the short-highlight target",
  );

  await act(async () => findButtonByText(renderer.root, "推进时间1秒").props.onClick());
  assert.equal(
    renderer.root.findAllByProps({ className: "fund-row-highlight" }).length,
    1,
    "the highlight wrapper must remain while its 2.4s animation is running",
  );

  await act(async () => findButtonByText(renderer.root, "推进时间2秒").props.onClick());
  assert.equal(
    renderer.root.findAllByProps({ className: "fund-row-highlight" }).length,
    0,
    "the highlight wrapper must be removed after the animation window",
  );
});

test("a vanished selected user closes once and reports a non-destructive toast", async () => {
  const initialState = createPrototypeState();
  const userId = initialState.users[0].userId;
  const toasts: string[] = [];
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(
      <UserRemovalHarness
        initialState={initialState}
        userId={userId}
        toasts={toasts}
      />,
    );
  });
  await clickUserRowAction(renderer.root, userId, "查看详情");
  assert.match(textContent(renderer.root), /用户账户详情/);

  await act(async () => findButtonByText(renderer.root, "删除测试用户").props.onClick());
  assert.doesNotMatch(textContent(renderer.root), /用户账户详情/);
  assert.deepEqual(toasts, ["用户数据已不存在"]);

  await act(async () => findButtonByText(renderer.root, "还原测试用户").props.onClick());
  assert.doesNotMatch(textContent(renderer.root), /用户账户详情/);
  assert.deepEqual(toasts, ["用户数据已不存在"]);
});

test("admin balance updater applies to the latest synchronized state", () => {
  const initial = createPrototypeState();
  const updater = createBalanceAdjustmentUpdater(CLIENT_USER_ID, {
    direction: "CREDIT",
    amount: "25",
    reason: "并发状态测试",
    operator: "vast",
    nowIso: initial.now,
  });
  const synchronized = {
    ...initial,
    now: "2026-07-30T08:25:41.000Z",
    numbers: initial.numbers.map((number) =>
      number.id === 3 ? { ...number, status: "DISABLED" } : number
    ),
  };

  const result = updater(synchronized);

  assert.equal(result.now, "2026-07-30T08:25:41.000Z");
  const updatedNumber = result.numbers.find(
    (number: { id: number }) => number.id === 3,
  );
  assert.ok(updatedNumber);
  assert.equal(updatedNumber.status, "DISABLED");
  assert.equal(getUserById(result, CLIENT_USER_ID).balance, 25);
});

test("rendered balance dialog adjusts the selected user's unique balance", async () => {
  const initialState = createPrototypeState();
  const user = initialState.users[0];
  let latestState = initialState;
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(
      <UserAdminHarness initialState={initialState} capture={(state) => { latestState = state; }} />,
    );
  });
  await clickUserRowAction(renderer.root, user.userId, "调整余额");
  const amount = renderer.root.findAllByType("input").find((input) => input.props.type === "number");
  assert.ok(amount);
  await act(async () => amount.props.onChange({ target: { value: "25" } }));
  const reason = renderer.root.findByType("textarea");
  await act(async () => reason.props.onChange({ target: { value: "组件边界调整测试" } }));
  await act(async () => findButtonByText(renderer.root, "确认调整").props.onClick());

  assert.equal(getUserById(latestState, user.userId).balance, user.balance + 25);
});

test("rendered freeze switch confirms an active user becomes frozen", async () => {
  const initialState = createPrototypeState();
  const activeUser = initialState.users.find((user) => user.status === "ACTIVE");
  assert.ok(activeUser);
  let latestState = initialState;
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(
      <UserAdminHarness initialState={initialState} capture={(state) => { latestState = state; }} />,
    );
  });
  const switchControl = findUserRow(renderer.root, activeUser.userId)
    .findAllByProps({ "aria-label": "账户冻结状态" }).find(
    (button) => button.props["aria-pressed"] === false,
  );
  assert.ok(switchControl);
  await act(async () => switchControl.props.onClick());
  await act(async () => findButtonByText(renderer.root, "确认冻结").props.onClick());

  assert.equal(getUserById(latestState, activeUser.userId).status, "FROZEN");
  const frozenRow = findUserRow(renderer.root, activeUser.userId);
  const adjustment = frozenRow.findAllByType("button").find(
    (button) => textContent(button) === "调整余额",
  );
  assert.ok(adjustment);
  assert.equal(adjustment.props.disabled, true);
  assert.match(textContent(frozenRow), /查看详情调整余额资金冻结/);
});
