import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import TestRenderer, { act } from "react-test-renderer";

import { createPrototypeState } from "../app/prototype-state.mjs";
import { RechargeOrdersPanel } from "../app/recharge-admin";
import { createRechargeOrder, detectRechargeOrder } from "../app/recharge-order-state.mjs";
import UserAdminPage from "../app/user-admin";
import { CLIENT_USER_ID, getUserById, setUserFrozen } from "../app/user-account-state.mjs";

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

function renderRechargePanel(
  state: ReturnType<typeof createPrototypeState>,
  setToast: (message: string) => void = () => {},
) {
  return TestRenderer.create(
    <RechargeOrdersPanel
      state={state}
      setState={() => {}}
      setToast={setToast}
      nowIso={state.now}
    />,
  );
}

const detectRechargeOrderWithSender = detectRechargeOrder as unknown as (
  state: ReturnType<typeof createPrototypeState>,
  orderId: string | number,
  receivedAmount: number,
  txHash: string,
  nowIso: string,
  fromAddress: string,
) => ReturnType<typeof createPrototypeState>;

test("recharge table presents exact columns, simple statuses, and sender evidence", async () => {
  const fixtureState = createPrototypeState();
  let fixtureRenderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    fixtureRenderer = renderRechargePanel(fixtureState);
  });

  assert.deepEqual(
    fixtureRenderer.root.findAllByType("th").map(textContent),
    [
      "充值订单号", "创建时间", "过期时间", "用户名 / UID", "From 地址",
      "基础金额", "应付金额", "实收金额", "状态", "交易哈希", "操作",
    ],
  );
  const fixtureText = textContent(fixtureRenderer.root);
  for (const label of ["待支付", "确认中", "已到账", "人工复核", "已过期", "已取消"]) {
    assert.match(fixtureText, new RegExp(label), label);
  }

  const pendingRow = fixtureRenderer.root.findAllByType("tr").find(
    (row) => textContent(row).includes("待支付"),
  );
  assert.ok(pendingRow);
  assert.equal(textContent(pendingRow.findAllByType("td")[4]), "—");

  const created = createRechargeOrder(
    createPrototypeState(),
    CLIENT_USER_ID,
    100,
    "2026-07-30T08:25:40Z",
  );
  const fromAddress = "TUserFullSenderAddress88800001";
  const detected = detectRechargeOrderWithSender(
    created.state,
    created.order.id,
    created.order.payableAmount,
    "0xdetected-table-evidence",
    "2026-07-30T08:26:00Z",
    fromAddress,
  );
  let detectedRenderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    detectedRenderer = renderRechargePanel(detected);
  });
  const detectedRow = detectedRenderer.root.findAllByType("tr").find(
    (row) => textContent(row).includes(created.order.rechargeNo),
  );
  assert.ok(detectedRow);
  assert.match(textContent(detectedRow), /确认中/);
  const confirmingRow = detectedRenderer.root.findAllByType("tr").find(
    (row) => textContent(row).includes("TFromConfirming0002"),
  );
  assert.ok(confirmingRow);
  assert.match(textContent(confirmingRow), /确认中/);
  const senderButton = detectedRow.findByProps({
    "aria-label": `复制用户转出地址：${fromAddress}`,
  });
  assert.equal(senderButton.props.title, fromAddress);
  assert.equal(textContent(senderButton), fromAddress);

  await act(async () => findButtonByText(detectedRenderer.root, "查看详情").props.onClick());
  const drawer = detectedRenderer.root.findByType("aside");
  assert.match(textContent(drawer), /用户转出地址/);
  assert.match(textContent(drawer), /统一收款地址/);
});

test("recharge chain values copy complete values with visible feedback", async () => {
  const created = createRechargeOrder(
    createPrototypeState(),
    CLIENT_USER_ID,
    100,
    "2026-07-30T08:25:40Z",
  );
  const fromAddress = "TUserCopySenderAddress88800002";
  const txHash = "0xcopy-complete-transaction-hash-0002";
  const detected = detectRechargeOrderWithSender(
    created.state,
    created.order.id,
    created.order.payableAmount,
    txHash,
    "2026-07-30T08:26:00Z",
    fromAddress,
  );
  const copied: string[] = [];
  const toasts: string[] = [];
  const clipboardDescriptor = Object.getOwnPropertyDescriptor(
    globalThis.navigator,
    "clipboard",
  );
  Object.defineProperty(globalThis.navigator, "clipboard", {
    configurable: true,
    value: { writeText: async (value: string) => { copied.push(value); } },
  });

  try {
    let renderer!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = renderRechargePanel(detected, (message) => toasts.push(message));
    });
    await act(async () => renderer.root.findByProps({
      "aria-label": `复制用户转出地址：${fromAddress}`,
    }).props.onClick());
    assert.deepEqual(copied, [fromAddress]);
    assert.deepEqual(toasts, ["用户转出地址已复制"]);

    await act(async () => renderer.root.findByProps({
      "aria-label": `复制交易哈希：${txHash}`,
    }).props.onClick());
    assert.deepEqual(copied, [fromAddress, txHash]);
    assert.deepEqual(toasts, ["用户转出地址已复制", "交易哈希已复制"]);
  } finally {
    if (clipboardDescriptor) {
      Object.defineProperty(globalThis.navigator, "clipboard", clipboardDescriptor);
    } else {
      Reflect.deleteProperty(globalThis.navigator, "clipboard");
    }
  }
});

test("recharge status filter exposes each of the six visible states once", async () => {
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = renderRechargePanel(createPrototypeState());
  });

  const options = renderer.root
    .findByProps({ "aria-label": "充值订单状态" })
    .findAllByType("option")
    .slice(1)
    .map((option) => [option.props.value, textContent(option)]);
  assert.deepEqual(options, [
    ["PENDING", "待支付"],
    ["CONFIRMING", "确认中"],
    ["SUCCESS", "已到账"],
    ["REVIEW", "人工复核"],
    ["EXPIRED", "已过期"],
    ["CANCELLED", "已取消"],
  ]);
});

test("the single confirming filter includes detected and confirming backing states", async () => {
  const created = createRechargeOrder(
    createPrototypeState(),
    CLIENT_USER_ID,
    100,
    "2026-07-30T08:25:40Z",
  );
  const detected = detectRechargeOrderWithSender(
    created.state,
    created.order.id,
    created.order.payableAmount,
    "0xdetected-filter-evidence",
    "2026-07-30T08:26:00Z",
    "TDetectedFilterSender0003",
  );
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = renderRechargePanel(detected);
  });
  const status = renderer.root.findByProps({ "aria-label": "充值订单状态" });
  await act(async () => status.props.onChange({ target: { value: "CONFIRMING" } }));
  const query = renderer.root.findAllByType("button").find(
    (button) => textContent(button).trim() === "查询",
  );
  assert.ok(query);
  await act(async () => query.props.onClick());

  const rendered = textContent(renderer.root);
  assert.match(rendered, new RegExp(created.order.rechargeNo), "DETECTED row");
  assert.match(rendered, /TFromConfirming0002/, "CONFIRMING row");
  assert.doesNotMatch(textContent(renderer.root.findByType("tbody")), /待支付/);
});

function BackendHarness({
  initialState,
  capture,
  toast = () => {},
}: {
  initialState: ReturnType<typeof createPrototypeState>;
  capture: (state: ReturnType<typeof createPrototypeState>) => void;
  toast?: (message: string) => void;
}) {
  const [state, setState] = React.useState(initialState);
  capture(state);
  return (
    <>
      <UserAdminPage
        state={state}
        setState={setState}
        setToast={toast}
        nowIso={state.now}
      />
      <button onClick={() => setState((current) => ({
        ...current,
        now: "2026-07-30T08:25:41.000Z",
      }))}>排入独立状态更新</button>
    </>
  );
}

test("StrictMode recharge focus opens the exact drawer and consumes the token once", async () => {
  const state = createPrototypeState();
  const exact = state.rechargeOrders[0].rechargeNo;
  let consumed = 0;
  let renderer!: TestRenderer.ReactTestRenderer;
  const focusedPanel = (focusRechargeNo: string | null) => (
    <React.StrictMode>
      <RechargeOrdersPanel
        state={state}
        setState={() => {}}
        setToast={() => {}}
        nowIso={state.now}
        focusRechargeNo={focusRechargeNo}
        onFocusConsumed={() => { consumed += 1; }}
      />
    </React.StrictMode>
  );
  await act(async () => {
    renderer = TestRenderer.create(focusedPanel(exact));
  });

  assert.match(textContent(renderer.root), /充值订单详情/);
  assert.match(textContent(renderer.root), new RegExp(exact));
  assert.equal(consumed, 1);

  await act(async () => renderer.update(focusedPanel(null)));
  await act(async () => renderer.update(focusedPanel(exact)));
  assert.equal(consumed, 2, "clearing allows the same recharge token again");
});

test("recharge focus rejects a prefix while still consuming the token", async () => {
  const state = createPrototypeState();
  const exact = state.rechargeOrders[0].rechargeNo;
  let consumed = 0;
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(
      <RechargeOrdersPanel
        state={state}
        setState={() => {}}
        setToast={() => {}}
        nowIso={state.now}
        focusRechargeNo={exact.slice(0, -2)}
        onFocusConsumed={() => { consumed += 1; }}
      />,
    );
  });

  assert.doesNotMatch(textContent(renderer.root), /充值订单详情/);
  assert.equal(consumed, 1);
});

test("user center renders stable recharge order actions", async () => {
  const state = createPrototypeState();
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(
      <UserAdminPage
        state={state}
        setState={() => {}}
        setToast={() => {}}
        nowIso={state.now}
      />,
    );
  });

  await act(async () => findButtonByText(renderer.root, "充值订单").props.onClick());

  assert.equal(
    renderer.root.findByProps({ "aria-label": "用户中心页面" }).type,
    "nav",
  );

  for (const label of ["查看详情", "确认到账", "标记异常"]) {
    assert.ok(findButtonByText(renderer.root, label));
  }
});

test("confirming a detected order through the rendered backend credits it once", async () => {
  const created = createRechargeOrder(
    createPrototypeState(),
    CLIENT_USER_ID,
    100,
    "2026-07-30T08:25:40Z",
  );
  const detected = detectRechargeOrder(
    created.state,
    created.order.id,
    created.order.payableAmount,
    "0xbackend-detected-order",
    "2026-07-30T08:26:00Z",
  );
  let latestState = detected;
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(
      <BackendHarness initialState={detected} capture={(state) => { latestState = state; }} />,
    );
  });
  await act(async () => findButtonByText(renderer.root, "充值订单").props.onClick());
  const confirm = renderer.root.findAllByType("button").find(
    (button) => textContent(button) === "确认到账" && button.props.disabled === false,
  );
  assert.ok(confirm, "missing enabled confirmation action");

  await act(async () => confirm.props.onClick());

  assert.equal(getUserById(latestState, CLIENT_USER_ID).balance, created.order.payableAmount);
  assert.equal(latestState.rechargeOrders.find((row: { id: string | number }) => row.id === created.order.id)?.status, "SUCCESS");
  assert.equal(latestState.rechargeRecords.filter((row: { referenceOrderId?: string | number }) => row.referenceOrderId === created.order.id).length, 1);
});

test("StrictMode confirmation emits one feedback event without updater warnings", async () => {
  const created = createRechargeOrder(
    createPrototypeState(),
    CLIENT_USER_ID,
    100,
    "2026-07-30T08:25:40Z",
  );
  const detected = detectRechargeOrder(
    created.state,
    created.order.id,
    created.order.payableAmount,
    "0xstrict-confirmation",
    "2026-07-30T08:26:00Z",
  );
  const toasts: string[] = [];
  const warnings: string[] = [];
  const originalError = console.error;
  let latestState = detected;
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(
      <React.StrictMode>
        <BackendHarness
          initialState={detected}
          capture={(state) => { latestState = state; }}
          toast={(message) => toasts.push(message)}
        />
      </React.StrictMode>,
    );
  });
  await act(async () => findButtonByText(renderer.root, "充值订单").props.onClick());
  const confirm = renderer.root.findAllByType("button").find(
    (button) => textContent(button) === "确认到账" && button.props.disabled === false,
  );
  assert.ok(confirm);
  console.error = (...args: unknown[]) => warnings.push(args.map(String).join(" "));
  try {
    await act(async () => confirm.props.onClick());
  } finally {
    console.error = originalError;
  }

  assert.equal(latestState.rechargeOrders.at(-1)?.status, "SUCCESS");
  assert.deepEqual(toasts, ["充值订单已确认到账"]);
  assert.equal(
    warnings.filter((message) => /update function|cannot update|setstate/i.test(message)).length,
    0,
  );
});

test("backend confirmation reports review after a detected user's account is frozen", async () => {
  const created = createRechargeOrder(
    createPrototypeState(),
    CLIENT_USER_ID,
    100,
    "2026-07-30T08:25:40Z",
  );
  const detected = detectRechargeOrder(
    created.state,
    created.order.id,
    created.order.payableAmount,
    "0xbackend-frozen-order",
    "2026-07-30T08:26:00Z",
  );
  const frozen = setUserFrozen(
    detected,
    CLIENT_USER_ID,
    true,
    "2026-07-30T08:26:05Z",
  );
  const toasts: string[] = [];
  let latestState = frozen;
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(
      <BackendHarness
        initialState={frozen}
        capture={(state) => { latestState = state; }}
        toast={(message) => toasts.push(message)}
      />,
    );
  });
  await act(async () => findButtonByText(renderer.root, "充值订单").props.onClick());
  const confirm = renderer.root.findAllByType("button").find(
    (button) => textContent(button) === "确认到账" && button.props.disabled === false,
  );
  assert.ok(confirm);
  await act(async () => confirm.props.onClick());

  assert.equal(latestState.rechargeOrders.at(-1)?.status, "REVIEW");
  assert.ok(toasts.some((message) => message.includes("人工复核")));
  assert.ok(!toasts.includes("充值订单已确认到账"));
});

test("backend confirmation exposes unexpected errors without changing the order", async () => {
  const created = createRechargeOrder(
    createPrototypeState(),
    CLIENT_USER_ID,
    100,
    "2026-07-30T08:25:40Z",
  );
  const detected = detectRechargeOrder(
    created.state,
    created.order.id,
    created.order.payableAmount,
    "0xbackend-invalid-order",
    "2026-07-30T08:26:00Z",
  );
  detected.rechargeOrders.at(-1)!.receivedAmount = 99.99;
  let latestState = detected;
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(
      <BackendHarness initialState={detected} capture={(state) => { latestState = state; }} />,
    );
  });
  await act(async () => findButtonByText(renderer.root, "充值订单").props.onClick());
  const confirm = renderer.root.findAllByType("button").find(
    (button) => textContent(button) === "确认到账" && button.props.disabled === false,
  );
  assert.ok(confirm);
  await act(async () => confirm.props.onClick());

  assert.match(textContent(renderer.root), /充值订单数据无效/);
  assert.equal(latestState.rechargeOrders.at(-1)?.status, "DETECTED");
});

test("successful orders retain disabled confirmation and review action names", async () => {
  const state = createPrototypeState();
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(
      <UserAdminPage state={state} setState={() => {}} setToast={() => {}} nowIso={state.now} />,
    );
  });
  await act(async () => findButtonByText(renderer.root, "充值订单").props.onClick());

  for (const label of ["确认到账", "标记异常"]) {
    const action = renderer.root.findAllByType("button").find(
      (button) => textContent(button) === label,
    );
    assert.ok(action, `missing action: ${label}`);
    assert.equal(action.props.disabled, true, label);
  }
});

test("review dialog rejects a blank reason and marks the order after a reason is entered", async () => {
  const created = createRechargeOrder(
    createPrototypeState(),
    CLIENT_USER_ID,
    88,
    "2026-07-30T08:25:40Z",
  );
  let latestState = created.state;
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(
      <BackendHarness initialState={created.state} capture={(state) => { latestState = state; }} />,
    );
  });
  await act(async () => findButtonByText(renderer.root, "充值订单").props.onClick());
  const review = renderer.root.findAllByType("button").find(
    (button) => textContent(button) === "标记异常" && button.props.disabled === false,
  );
  assert.ok(review);
  await act(async () => review.props.onClick());
  await act(async () => findButtonByText(renderer.root, "确认标记").props.onClick());
  assert.match(textContent(renderer.root), /请填写复核原因/);
  assert.equal(latestState.rechargeOrders.at(-1)?.status, "PENDING");

  const reason = renderer.root.findByProps({ "aria-label": "复核原因" });
  await act(async () => reason.props.onChange({ target: { value: "到账信息需人工核验" } }));
  await act(async () => findButtonByText(renderer.root, "确认标记").props.onClick());
  assert.equal(latestState.rechargeOrders.at(-1)?.status, "REVIEW");
  assert.equal(latestState.rechargeOrders.at(-1)?.reviewReason, "到账信息需人工核验");
});

test("order details expose amount split address timeline and transaction evidence", async () => {
  const state = createPrototypeState();
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(
      <UserAdminPage state={state} setState={() => {}} setToast={() => {}} nowIso={state.now} />,
    );
  });
  await act(async () => findButtonByText(renderer.root, "充值订单").props.onClick());
  await act(async () => findButtonByText(renderer.root, "查看详情").props.onClick());
  const rendered = textContent(renderer.root);
  for (const label of ["基础金额", "唯一尾数", "统一收款地址", "状态时间线", "交易哈希", "到账确认数", "异常原因"]) {
    assert.match(rendered, new RegExp(label), label);
  }
});

test("admin filters orders by username and date and opens the matching user detail", async () => {
  const state = createPrototypeState();
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(
      <UserAdminPage state={state} setState={() => {}} setToast={() => {}} nowIso={state.now} />,
    );
  });
  await act(async () => findButtonByText(renderer.root, "充值订单").props.onClick());
  const keyword = renderer.root.findByProps({ "aria-label": "充值订单关键词" });
  const from = renderer.root.findByProps({ "aria-label": "充值开始日期" });
  const to = renderer.root.findByProps({ "aria-label": "充值结束日期" });
  await act(async () => keyword.props.onChange({ target: { value: "vast_0427" } }));
  await act(async () => from.props.onChange({ target: { value: "2026-07-29" } }));
  await act(async () => to.props.onChange({ target: { value: "2026-07-29" } }));
  const query = renderer.root.findAllByType("button").find(
    (button) => textContent(button).trim() === "查询",
  );
  assert.ok(query);
  await act(async () => query.props.onClick());

  const rendered = textContent(renderer.root);
  for (const value of ["vast_0427", "TG82075421", "交易哈希", "创建时间", "过期时间", "0xmock-recharge-history-20001"]) {
    assert.match(rendered, new RegExp(value.replace("/", "\\/")));
  }
  await act(async () => findButtonByText(renderer.root, "查看详情").props.onClick());
  await act(async () => findButtonByText(renderer.root, "进入用户详情").props.onClick());
  assert.match(textContent(renderer.root), /用户账户详情/);
  assert.match(textContent(renderer.root), /vast_0427/);
});

test("saving recharge settings preserves a concurrently changed business time", async () => {
  const initialState = createPrototypeState();
  const toasts: string[] = [];
  let latestState = initialState;
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(
      <BackendHarness
        initialState={initialState}
        capture={(state) => { latestState = state; }}
        toast={(message) => toasts.push(message)}
      />,
    );
  });
  await act(async () => findButtonByText(renderer.root, "充值配置").props.onClick());
  const values: Record<string, string> = {
    "统一收款地址": "TSharedDemoRechargeAddress999999",
    "最低充值金额": "10",
    "最高充值金额": "10000",
    "订单有效分钟数": "30",
    "到账确认数": "19",
  };
  for (const [label, value] of Object.entries(values)) {
    const input = renderer.root.findByProps({ "aria-label": label });
    await act(async () => input.props.onChange({ target: { value } }));
  }
  const autoCredit = renderer.root.findByProps({ "aria-label": "自动入账" });
  await act(async () => autoCredit.props.onClick());
  await act(async () => findButtonByText(renderer.root, "排入独立状态更新").props.onClick());
  await act(async () => findButtonByText(renderer.root, "保存配置").props.onClick());

  assert.equal(latestState.now, "2026-07-30T08:25:41.000Z");
  assert.deepEqual(latestState.rechargeSettings, {
    network: "USDT-TRC20",
    receivingAddress: "TSharedDemoRechargeAddress999999",
    minBaseAmount: 10,
    maxBaseAmount: 10000,
    expiryMinutes: 30,
    decimalPrecision: 2,
    requiredConfirmations: 19,
    autoCredit: false,
  });
  assert.equal(toasts.filter((message) => message === "充值配置已保存").length, 1);
  assert.equal(latestState.rechargeSettings.receivingAddress, "TSharedDemoRechargeAddress999999");
  const precision = renderer.root.findByProps({ "aria-label": "唯一小数位数" });
  assert.equal(precision.props.value, "2");
  assert.equal(precision.props.disabled, true);
});

test("settings form rejects invalid integer ranges before updating state", async () => {
  const initialState = createPrototypeState();
  let latestState = initialState;
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(
      <BackendHarness initialState={initialState} capture={(state) => { latestState = state; }} />,
    );
  });
  await act(async () => findButtonByText(renderer.root, "充值配置").props.onClick());
  const address = renderer.root.findByProps({ "aria-label": "统一收款地址" });
  const minimum = renderer.root.findByProps({ "aria-label": "最低充值金额" });
  await act(async () => address.props.onChange({ target: { value: " " } }));
  await act(async () => minimum.props.onChange({ target: { value: "1.5" } }));
  await act(async () => findButtonByText(renderer.root, "保存配置").props.onClick());

  assert.match(textContent(renderer.root), /收款地址不能为空/);
  assert.deepEqual(latestState.rechargeSettings, initialState.rechargeSettings);
});

test("settings form rejects recharge amounts outside 10 through 10000 and decimals", async (t) => {
  const invalidCases = [
    { label: "最低充值金额", value: "9", message: /10 到 10000/ },
    { label: "最低充值金额", value: "10001", message: /10 到 10000/ },
    { label: "最高充值金额", value: "9", message: /10 到 10000/ },
    { label: "最高充值金额", value: "10001", message: /10 到 10000/ },
    { label: "最低充值金额", value: "10.5", message: /整数/ },
    { label: "最高充值金额", value: "999.5", message: /整数/ },
  ];

  for (const invalidCase of invalidCases) {
    await t.test(`${invalidCase.label} rejects ${invalidCase.value}`, async () => {
      const initialState = createPrototypeState();
      let latestState = initialState;
      let renderer!: TestRenderer.ReactTestRenderer;
      await act(async () => {
        renderer = TestRenderer.create(
          <BackendHarness initialState={initialState} capture={(state) => { latestState = state; }} />,
        );
      });
      await act(async () => findButtonByText(renderer.root, "充值配置").props.onClick());
      const input = renderer.root.findByProps({ "aria-label": invalidCase.label });
      await act(async () => input.props.onChange({ target: { value: invalidCase.value } }));
      await act(async () => findButtonByText(renderer.root, "保存配置").props.onClick());

      assert.match(textContent(renderer.root), invalidCase.message);
      assert.deepEqual(latestState.rechargeSettings, initialState.rechargeSettings);
    });
  }
});
