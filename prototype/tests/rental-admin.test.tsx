import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import TestRenderer, { act } from "react-test-renderer";

import RentalAdminPrototype, * as RentalAdminModule from "../app/rental-admin";
import PackageManagementPage from "../app/package-management";
import { createPrototypeState } from "../app/prototype-state.mjs";
import {
  createTelegramClientState,
  getApplicablePackages,
  serializePrototype,
  TELEGRAM_STORAGE_KEY,
} from "../app/telegram-client-state.mjs";
import { chargeUserBalance } from "../app/user-account-state.mjs";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean })
  .IS_REACT_ACT_ENVIRONMENT = true;

const { RentalsPage } = RentalAdminModule;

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

async function clickButton(
  root: TestRenderer.ReactTestInstance,
  label: string,
) {
  await act(async () => findButtonByText(root, label).props.onClick());
}

async function clickButtonContaining(
  root: TestRenderer.ReactTestInstance,
  label: string,
) {
  const button = root.findAllByType("button").find(
    (item) => textContent(item).includes(label),
  );
  assert.ok(button, `missing button containing: ${label}`);
  await act(async () => button.props.onClick());
}

function findOrderRow(
  root: TestRenderer.ReactTestInstance,
  requestNo: string,
) {
  const row = root.findAllByType("tr").find(
    (item) => textContent(item).includes(requestNo),
  );
  assert.ok(row, `missing verification code order row: ${requestNo}`);
  return row;
}

async function clickOrderAction(
  root: TestRenderer.ReactTestInstance,
  requestNo: string,
  label: string,
) {
  const row = findOrderRow(root, requestNo);
  const button = row.findAllByType("button").find(
    (item) => textContent(item) === label,
  );
  assert.ok(button, `missing ${label} action for ${requestNo}`);
  await act(async () => button.props.onClick());
}

async function changeField(
  root: TestRenderer.ReactTestInstance,
  ariaLabel: string,
  value: string,
) {
  const field = root.findAll(
    (item) => item.props["aria-label"] === ariaLabel,
  )[0];
  assert.ok(field, `missing field: ${ariaLabel}`);
  await act(async () => field.props.onChange({ target: { value } }));
}

async function setCheckbox(
  root: TestRenderer.ReactTestInstance,
  ariaLabel: string,
  checked: boolean,
) {
  const field = root.findAll(
    (item) => item.props["aria-label"] === ariaLabel,
  )[0];
  assert.ok(field, `missing checkbox: ${ariaLabel}`);
  await act(async () => field.props.onChange({ target: { checked } }));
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
  };
}

async function clickUserRowAction(
  root: TestRenderer.ReactTestInstance,
  userId: string,
  label: string,
) {
  const row = root.findAllByType("tr").find((item) =>
    textContent(item).includes(userId)
  );
  assert.ok(row, `missing user row: ${userId}`);
  const button = row.findAllByType("button").find(
    (item) => textContent(item) === label,
  );
  assert.ok(button, `missing ${label} action for ${userId}`);
  await act(async () => button.props.onClick());
}

async function clickLedgerReference(
  root: TestRenderer.ReactTestInstance,
  referenceNo: string,
  label: string,
) {
  const row = root.findAllByType("tr").find((item) =>
    textContent(item).includes(referenceNo)
  );
  assert.ok(row, `missing ledger row: ${referenceNo}`);
  const button = row.findAllByType("button").find(
    (item) => textContent(item) === label,
  );
  assert.ok(button, `missing ${label} for ${referenceNo}`);
  await act(async () => button.props.onClick());
}

async function renderRentalAdminWithPersistedState(
  initialState: ReturnType<typeof createPrototypeState>,
) {
  const originalWindowDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    "window",
  );
  const storage = new Map<string, string>([
    [
      TELEGRAM_STORAGE_KEY,
      serializePrototype(initialState, createTelegramClientState()),
    ],
  ]);
  const localStorage = {
    getItem(key: string) {
      return storage.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      storage.set(key, String(value));
    },
    removeItem(key: string) {
      storage.delete(key);
    },
    clear() {
      storage.clear();
    },
    key(index: number) {
      return [...storage.keys()][index] ?? null;
    },
    get length() {
      return storage.size;
    },
  };
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    writable: true,
    value: {
      localStorage,
      setInterval: () => 1,
      clearInterval: () => {},
      setTimeout: () => 1,
      clearTimeout: () => {},
    },
  });
  const restoreWindow = () => {
    if (originalWindowDescriptor) {
      Object.defineProperty(globalThis, "window", originalWindowDescriptor);
    } else {
      Reflect.deleteProperty(globalThis, "window");
    }
  };

  let renderer!: TestRenderer.ReactTestRenderer;
  let rendered = false;
  try {
    await act(async () => {
      renderer = TestRenderer.create(<RentalAdminPrototype />);
      rendered = true;
      await Promise.resolve();
    });
  } catch (error) {
    if (rendered) {
      await act(async () => renderer.unmount());
    }
    restoreWindow();
    throw error;
  }
  const mountedRenderer = renderer;

  return {
    renderer: mountedRenderer,
    async unmountAndRestoreWindow() {
      try {
        await act(async () => mountedRenderer.unmount());
      } finally {
        restoreWindow();
      }
    },
  };
}

test("rental fund reference navigates the parent and opens the exact rental drawer", async () => {
  const fixture = createUserAdminFundFixture();
  const harness = await renderRentalAdminWithPersistedState(fixture.state);
  try {
    await clickButton(harness.renderer.root, "用户中心");
    await clickUserRowAction(
      harness.renderer.root,
      fixture.userId,
      "查看详情",
    );
    await clickButton(harness.renderer.root, "资金明细");
    await clickLedgerReference(
      harness.renderer.root,
      fixture.rentalOrderNo,
      "查看关联业务",
    );
    const rendered = textContent(harness.renderer.root);
    assert.match(rendered, /租赁业务详情/);
    assert.match(rendered, new RegExp(fixture.rentalOrderNo));
    assert.ok(
      harness.renderer.root
        .findAllByProps({ "aria-current": "page" })
        .some((button) => textContent(button).includes("租赁管理")),
    );
    assert.ok(
      harness.renderer.root
        .findAllByProps({ "data-testid": "top-tab" })
        .some((button) =>
          textContent(button).includes("租赁管理") &&
          button.props.className === "active"
        ),
      "missing opened active rental top tab",
    );

    const drawer = harness.renderer.root.findAllByType("aside").find(
      (item) => textContent(item).includes("租赁业务详情"),
    );
    assert.ok(drawer);
    const close = drawer.findAllByType("button").find(
      (button) => button.props.className === "icon-button",
    );
    assert.ok(close);
    await act(async () => close.props.onClick());
    await clickButton(harness.renderer.root, "用户中心");
    await clickButton(harness.renderer.root, "租赁管理");
    assert.doesNotMatch(textContent(harness.renderer.root), /租赁业务详情/);
  } finally {
    await harness.unmountAndRestoreWindow();
  }
});

test("package management combines number and username packages behind one sidebar entry", async () => {
  const harness = await renderRentalAdminWithPersistedState(createPrototypeState());
  try {
    await clickButton(harness.renderer.root, "套餐管理");
    const pageText = textContent(harness.renderer.root);
    assert.match(pageText, /统一套餐列表/);
    assert.match(pageText, /号码套餐/);
    assert.match(pageText, /用户名套餐/);
    assert.match(pageText, /30天限次（2次）/);
    assert.match(pageText, /30天用户名租赁/);
    assert.doesNotMatch(pageText, /适用范围/);
    assert.doesNotMatch(pageText, /查看号码/);

    const packageRows = harness.renderer.root.findAllByType("tr").filter(
      (row) => /号码套餐|用户名套餐/.test(textContent(row)),
    );
    assert.ok(packageRows.length > 0);
    packageRows.forEach((row) => {
      const actions = row.findAllByType("button").filter(
        (item) => textContent(item).trim().length > 0,
      );
      assert.deepEqual(actions.map((item) => textContent(item)), ["编辑"]);
    });

    await clickButton(harness.renderer.root, "新增套餐");
    assert.match(textContent(harness.renderer.root), /选择套餐类型/);
    assert.match(textContent(harness.renderer.root), /号码套餐/);
    assert.match(textContent(harness.renderer.root), /用户名套餐/);

    await clickButton(harness.renderer.root, "号码套餐");
    const numberFormText = textContent(harness.renderer.root);
    assert.match(numberFormText, /新增号码套餐/);
    assert.doesNotMatch(numberFormText, /适用号码|适用范围/);
  } finally {
    await harness.unmountAndRestoreWindow();
  }
});

test("new number uses package pricing and saves customized package eligibility", async () => {
  const NumbersPage = RentalAdminModule.NumbersPage;
  assert.equal(typeof NumbersPage, "function");
  const initialState = createPrototypeState();
  let latestState = initialState;

  function Harness() {
    const [state, setState] = React.useState(initialState);
    latestState = state;
    return <NumbersPage
      state={state}
      setState={setState}
      setToast={() => {}}
      navigate={() => {}}
      nowIso={initialState.now}
    />;
  }

  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(<Harness />);
  });
  await clickButton(renderer.root, "新增号码");

  const dialogText = textContent(renderer.root);
  assert.match(dialogText, /自动匹配/);
  assert.match(dialogText, /自动包含所有已开启自动匹配的套餐/);
  assert.match(dialogText, /后续新增号码会继续按套餐配置自动匹配/);
  assert.match(dialogText, /自定义套餐/);
  assert.match(dialogText, /价格统一在套餐配置中维护/);
  assert.doesNotMatch(dialogText, /30天价格|60天价格|90天价格/);

  await changeField(renderer.root, "完整号码", "+888 0111 2222");
  await changeField(renderer.root, "优先级", "1");
  await clickButtonContaining(renderer.root, "自定义套餐");
  await setCheckbox(renderer.root, "选择套餐：30天限次（2次）", false);
  await setCheckbox(renderer.root, "选择套餐：90天限次（6次）", true);
  await clickButton(renderer.root, "确认新增");

  const created = latestState.numbers.find(
    (number) => number.phoneNumber === "+888 0111 2222",
  );
  assert.ok(created);
  assert.deepEqual(
    getApplicablePackages(latestState.packages, created.id).map((item) => item.id),
    [3, 4, 5],
  );
  assert.ok(
    (latestState.packages.find((item) => item.id === 1)
      ?.excludedNumberIds as number[]).includes(created.id),
  );
  assert.ok(
    latestState.packages.find((item) => item.id === 5)
      ?.numberIds.includes(created.id),
  );

  const createdRow = renderer.root.findAllByType("tr").find(
    (row) => textContent(row).includes(created.phoneNumber),
  );
  assert.ok(createdRow);
  assert.match(textContent(createdRow), /3 个套餐/);
  assert.doesNotMatch(textContent(createdRow), /65.*130.*195/);
});

test("new number auto mode uses configured package defaults", async () => {
  const NumbersPage = RentalAdminModule.NumbersPage;
  const initialState = createPrototypeState();
  initialState.packages.forEach((item) => {
    item.autoMatchNewNumbers = item.id === 2;
  });

  function Harness() {
    const [state, setState] = React.useState(initialState);
    return <NumbersPage
      state={state}
      setState={setState}
      setToast={() => {}}
      navigate={() => {}}
      nowIso={state.now}
    />;
  }

  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(<Harness />);
  });
  await clickButton(renderer.root, "新增号码");

  assert.equal(
    renderer.root.findByProps({
      "aria-label": "选择套餐：30天无限次",
    }).props.checked,
    true,
  );
  assert.equal(
    renderer.root.findByProps({
      "aria-label": "选择套餐：30天限次（2次）",
    }).props.checked,
    false,
  );
});

test("batch import applies the configured package defaults", async () => {
  const NumbersPage = RentalAdminModule.NumbersPage;
  const initialState = createPrototypeState();
  initialState.packages.forEach((item) => {
    item.autoMatchNewNumbers = item.id === 2 || item.id === 5;
  });
  let latestState = initialState;

  function Harness() {
    const [state, setState] = React.useState(initialState);
    latestState = state;
    return <NumbersPage
      state={state}
      setState={setState}
      setToast={() => {}}
      navigate={() => {}}
      nowIso={state.now}
    />;
  }

  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(<Harness />);
  });
  await clickButton(renderer.root, "批量导入");
  await changeField(renderer.root, "号码内容", "+888 0112 2233");
  await clickButton(renderer.root, "开始校验");
  await clickButton(renderer.root, "确认导入");

  const created = latestState.numbers.find(
    (item) => item.phoneNumber === "+888 0112 2233",
  );
  assert.ok(created);
  assert.deepEqual(
    getApplicablePackages(latestState.packages, created.id).map(
      (item) => item.id,
    ),
    [2, 5],
  );
});

test("package management changes only future-number auto matching", async () => {
  const initialState = createPrototypeState();
  let latestState = initialState;
  const originalRelationships = initialState.packages.map(
    ({ id, numberIds, excludedNumberIds }) => ({
      id,
      numberIds: [...numberIds],
      excludedNumberIds: [...excludedNumberIds],
    }),
  );

  function Harness() {
    const [state, setState] = React.useState(initialState);
    latestState = state;
    return <PackageManagementPage
      state={state}
      setState={setState}
      setToast={() => {}}
    />;
  }

  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(<Harness />);
  });
  const autoSwitch = renderer.root.findByProps({
    "aria-label": "新增号码默认匹配：30天无限次",
  });
  assert.equal(autoSwitch.props["aria-pressed"], false);
  assert.equal(autoSwitch.props.disabled, false);
  await act(async () => autoSwitch.props.onClick());

  assert.equal(
    latestState.packages.find((item) => item.id === 2)
      ?.autoMatchNewNumbers,
    true,
  );
  assert.deepEqual(
    latestState.packages.map(({ id, numberIds, excludedNumberIds }) => ({
      id,
      numberIds: [...numberIds],
      excludedNumberIds: [...excludedNumberIds],
    })),
    originalRelationships,
  );

  const packageRow = renderer.root.findAllByType("tr").find(
    (row) => textContent(row).includes("30天无限次"),
  );
  assert.ok(packageRow);
  const disableSwitch = packageRow.findByProps({ "aria-label": "停用号码套餐" });
  await act(async () => disableSwitch.props.onClick());
  const disabledAutoSwitch = renderer.root.findByProps({
    "aria-label": "新增号码默认匹配：30天无限次",
  });
  assert.equal(disabledAutoSwitch.props.disabled, true);
  assert.equal(
    latestState.packages.find((item) => item.id === 2)
      ?.autoMatchNewNumbers,
    true,
  );
});

test("new package form defaults future-number auto matching off", async () => {
  const initialState = createPrototypeState();

  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(
      <PackageManagementPage
        state={initialState}
        setState={() => {}}
        setToast={() => {}}
      />,
    );
  });
  await clickButton(renderer.root, "新增套餐");
  await clickButton(renderer.root, "号码套餐");

  const autoSwitch = renderer.root.findByProps({
    "aria-label": "新增号码默认匹配",
  });
  assert.equal(autoSwitch.props["aria-pressed"], false);
  assert.match(
    textContent(renderer.root),
    /新增号码会默认勾选该套餐/,
  );
});

test("resource management exposes the complete verification code order queue safely", async () => {
  const state = createPrototypeState();
  const lockedOrder = state.verificationCodeOrders.find((order) => order.id === 202);
  assert.ok(lockedOrder);
  lockedOrder.handler = "2";
  lockedOrder.claimedBy = "2";
  lockedOrder.timeline[0].adminId = 2;
  const harness = await renderRentalAdminWithPersistedState(state);
  try {
    await clickButton(harness.renderer.root, "号码资源管理");
    await clickButtonContaining(harness.renderer.root, "收码订单");

    const rendered = textContent(harness.renderer.root);
    for (const label of ["待处理", "处理中", "已完成", "已超时", "处理失败"]) {
      assert.match(rendered, new RegExp(label));
    }
    for (const column of [
      "收码订单号",
      "完整号码",
      "用户名 / UID",
      "租赁订单号",
      "套餐 / 剩余次数",
      "申请时间",
      "剩余处理时间",
      "状态",
      "处理人",
      "操作",
    ]) {
      assert.match(rendered, new RegExp(column));
    }
    const headers = harness.renderer.root
      .findByProps({ className: "code-order-table" })
      .findAllByType("th")
      .map(textContent);
    assert.deepEqual(headers, [
      "收码订单号",
      "完整号码",
      "用户名 / UID",
      "租赁订单号",
      "套餐 / 剩余次数",
      "申请时间",
      "剩余处理时间",
      "状态",
      "处理人",
      "操作",
    ]);
    assert.match(rendered, /GYCODE20260720042700203/);
    assert.match(rendered, /78•••1/);
    assert.doesNotMatch(rendered, /783921/);

    for (const order of state.verificationCodeOrders) {
      const row = findOrderRow(harness.renderer.root, order.requestNo);
      const labels = row.findAllByType("button").map(textContent);
      assert.deepEqual(labels, ["查看详情", "处理"]);
      const processButton = row.findAllByType("button").find(
        (button) => textContent(button) === "处理",
      );
      assert.equal(
        processButton?.props.disabled ?? false,
        order.status === "PROCESSING" ||
          ["COMPLETED", "EXPIRED", "FAILED"].includes(order.status),
      );
    }
    await clickOrderAction(
      harness.renderer.root,
      "GYCODE20260720042700203",
      "查看详情",
    );
    assert.doesNotMatch(textContent(harness.renderer.root), /783921/);
  } finally {
    await harness.unmountAndRestoreWindow();
  }
});

test("verification queue exposes TG administrator settings and Bot entries", async () => {
  const harness = await renderRentalAdminWithPersistedState(createPrototypeState());
  try {
    await clickButton(harness.renderer.root, "号码资源管理");
    await clickButtonContaining(harness.renderer.root, "收码订单");
    await clickButton(harness.renderer.root, "TG管理员设置");
    const rendered = textContent(harness.renderer.root);
    for (const label of [
      "TG管理员设置",
      "TG 用户名",
      "TG User ID",
      "显示名称",
      "后台操作员",
      "新订单通知",
      "账号启用",
      "编辑",
      "打开私聊",
      "解除绑定",
    ]) {
      assert.match(rendered, new RegExp(label));
    }
    assert.match(rendered, /vast_admin/);
    assert.match(rendered, /luna_ops/);
    assert.match(rendered, /quiet_ops/);
  } finally {
    await harness.unmountAndRestoreWindow();
  }
});

test("administrator Bot entry returns to the exact backend code order", async () => {
  const harness = await renderRentalAdminWithPersistedState(createPrototypeState());
  try {
    await clickButton(harness.renderer.root, "管理员Bot原型");
    assert.match(textContent(harness.renderer.root), /Haobot 管理员助手/);
    const orderCard = harness.renderer.root.findAll(
      (node) => node.props["data-admin-order-id"] === 201,
    )[0];
    assert.ok(orderCard);
    const backendButton = orderCard.findAllByType("button").find(
      (button) => textContent(button) === "后台查看",
    );
    assert.ok(backendButton);
    await act(async () => backendButton.props.onClick());
    const rendered = textContent(harness.renderer.root);
    assert.match(rendered, /收码订单详情/);
    assert.match(rendered, /GYCODE20260730082400201/);
    assert.ok(
      harness.renderer.root.findAllByType("button").some(
        (button) => textContent(button).includes("收码订单") &&
          button.props.className === "active",
      ),
    );
  } finally {
    await harness.unmountAndRestoreWindow();
  }
});

test("vast claims and completes a verification code order exactly once", async () => {
  const VerificationCodeOrdersPage = RentalAdminModule.VerificationCodeOrdersPage;
  assert.equal(typeof VerificationCodeOrdersPage, "function");

  const initialState = createPrototypeState();
  const pending = initialState.verificationCodeOrders.find(
    (order) => order.status === "PENDING",
  );
  assert.ok(pending);
  const initialRental = initialState.rentals.find(
    (rental) => rental.id === pending.rentalId,
  );
  assert.ok(initialRental);
  const startingUsageCount = initialRental.usedUsageCount;
  let latestState = initialState;
  const toasts: string[] = [];

  function Harness() {
    const [state, setState] = React.useState(initialState);
    latestState = state;
    return <VerificationCodeOrdersPage
      state={state}
      setState={setState}
      setToast={(message: string) => toasts.push(message)}
      nowIso={initialState.now}
    />;
  }

  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(<Harness />);
  });
  await clickOrderAction(renderer.root, pending.requestNo, "处理");
  const claimed = latestState.verificationCodeOrders.find(
    (order) => order.id === pending.id,
  );
  assert.ok(claimed);
  assert.equal(
    claimed.status,
    "PROCESSING",
  );
  assert.equal(claimed.handler, "1");
  assert.equal(claimed.claimedBy, "1");
  assert.equal(claimed.timeline.at(-1)?.source, "WEB_ADMIN");

  await changeField(renderer.root, "验证码", "12a34");
  await clickButton(renderer.root, "提交验证码");
  const stillProcessing = latestState.verificationCodeOrders.find(
    (order) => order.id === pending.id,
  );
  assert.ok(stillProcessing);
  assert.equal(stillProcessing.status, "PROCESSING");
  assert.match(toasts.at(-1) ?? "", /验证码必须为5至6位数字/);

  await changeField(renderer.root, "验证码", "654321");
  await clickButton(renderer.root, "提交验证码");
  const completed = latestState.verificationCodeOrders.find(
    (order) => order.id === pending.id,
  );
  const rental = latestState.rentals.find(
    (item) => item.id === pending.rentalId,
  );
  assert.ok(completed);
  assert.ok(rental);
  assert.equal(completed.status, "COMPLETED");
  assert.equal(completed.maskedCode, "65•••1");
  assert.equal(rental.usedUsageCount, startingUsageCount + 1);
  assert.equal(
    rental.usageRecords.filter((record) => record.codeOrderId === pending.id).length,
    1,
  );
  assert.doesNotMatch(textContent(renderer.root), /654321/);
});

test("verification code failure requires a reason and uses the domain transition", async () => {
  const VerificationCodeOrdersPage = RentalAdminModule.VerificationCodeOrdersPage;
  assert.equal(typeof VerificationCodeOrdersPage, "function");

  const initialState = createPrototypeState();
  const processing = initialState.verificationCodeOrders.find(
    (order) => order.status === "PROCESSING" && order.handler === "1",
  );
  assert.ok(processing);
  let latestState = initialState;
  const toasts: string[] = [];

  function Harness() {
    const [state, setState] = React.useState(initialState);
    latestState = state;
    return <VerificationCodeOrdersPage
      state={state}
      setState={setState}
      setToast={(message: string) => toasts.push(message)}
      nowIso={initialState.now}
    />;
  }

  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(<Harness />);
  });
  await clickOrderAction(renderer.root, processing.requestNo, "查看详情");
  await clickButton(renderer.root, "处理失败");
  const stillProcessing = latestState.verificationCodeOrders.find(
    (order) => order.id === processing.id,
  );
  assert.ok(stillProcessing);
  assert.equal(stillProcessing.status, "PROCESSING");
  assert.match(toasts.at(-1) ?? "", /请填写失败原因/);

  await changeField(renderer.root, "失败原因", "上游通道无响应");
  await clickButton(renderer.root, "处理失败");
  const failed = latestState.verificationCodeOrders.find(
    (order) => order.id === processing.id,
  );
  assert.ok(failed);
  assert.equal(failed.status, "FAILED");
  assert.equal(failed.failureReason, "上游通道无响应");
});

test("StrictMode rental focus opens an exact rentalNo and consumes the token once", async () => {
  const state = createPrototypeState();
  const exact = state.rentals.find((row) => row.rentalNo)?.rentalNo;
  assert.ok(exact);
  let consumed = 0;
  let renderer!: TestRenderer.ReactTestRenderer;
  const focusedPage = (focusReferenceNo: string | null) => (
    <React.StrictMode>
      <RentalsPage
        state={state}
        setState={() => {}}
        setToast={() => {}}
        nowIso={state.now}
        focusReferenceNo={focusReferenceNo}
        onFocusConsumed={() => { consumed += 1; }}
      />
    </React.StrictMode>
  );
  await act(async () => {
    renderer = TestRenderer.create(focusedPage(exact));
  });

  assert.match(textContent(renderer.root), /租赁业务详情/);
  assert.match(textContent(renderer.root), new RegExp(exact));
  assert.equal(consumed, 1);

  await act(async () => renderer.update(focusedPage(null)));
  await act(async () => renderer.update(focusedPage(exact)));
  assert.equal(consumed, 2, "clearing allows the same rental token again");
});

test("rental focus requires an exact orderNo or rentalNo match", async () => {
  const state = createPrototypeState();
  const exact = state.rentals[0].orderNo;
  let consumed = 0;
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(
      <RentalsPage
        state={state}
        setState={() => {}}
        setToast={() => {}}
        nowIso={state.now}
        focusReferenceNo={exact.slice(0, -2)}
        onFocusConsumed={() => { consumed += 1; }}
      />,
    );
  });
  assert.doesNotMatch(textContent(renderer.root), /租赁业务详情/);
  assert.equal(consumed, 1);
});
