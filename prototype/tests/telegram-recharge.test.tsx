import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import TestRenderer, { act } from "react-test-renderer";

import { createPrototypeState } from "../app/prototype-state.mjs";
import {
  confirmRechargeOrder,
  createRechargeOrder,
  detectRechargeOrder,
} from "../app/recharge-order-state.mjs";
import {
  RechargeAmountScene,
  RechargeOrderScene,
  RechargeResultScene,
} from "../app/telegram-recharge";
import { CLIENT_USER_ID } from "../app/user-account-state.mjs";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean })
  .IS_REACT_ACT_ENVIRONMENT = true;

const createdAt = "2026-07-30T08:25:40Z";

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

function createPendingOrder() {
  const business = createPrototypeState();
  return createRechargeOrder(business, CLIENT_USER_ID, 100, createdAt);
}

test("preset amount callback creates the displayed exact recharge amount", async () => {
  const calls: number[] = [];
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(
      <RechargeAmountScene
        balance={0}
        frozen={false}
        settings={createPrototypeState().rechargeSettings}
        onCreate={(amount) => calls.push(amount)}
        onBack={() => {}}
      />,
    );
  });

  await act(async () => findButtonByText(renderer.root, "100U").props.onClick());

  assert.deepEqual(calls, [100]);
});

test("custom amount scene owns its input and submits an integer", async () => {
  const calls: number[] = [];
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(
      <RechargeAmountScene
        balance={12.34}
        frozen={false}
        settings={createPrototypeState().rechargeSettings}
        onCreate={(amount) => calls.push(amount)}
        onBack={() => {}}
      />,
    );
  });

  const input = renderer.root.findByType("input");
  await act(async () => input.props.onChange({ target: { value: "123" } }));
  assert.equal(renderer.root.findByType("input").props.value, "123");
  await act(async () => findButtonByText(renderer.root, "生成充值订单").props.onClick());

  assert.deepEqual(calls, [123]);
});

test("order scene displays the shared address exact amount and countdown", async () => {
  const created = createPendingOrder();
  const copies: Array<[string, string]> = [];
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(
      <RechargeOrderScene
        order={created.order}
        settings={created.state.rechargeSettings}
        nowIso="2026-07-30T08:26:40Z"
        onCopyAddress={(value) => copies.push(["address", value])}
        onCopyAmount={(value) => copies.push(["amount", value])}
        onRefresh={() => {}}
        onSimulate={() => {}}
        onCancel={() => {}}
        onBack={() => {}}
      />,
    );
  });

  const rendered = textContent(renderer.root);
  assert.match(rendered, /TMockHaobotRechargeAddress888888/);
  assert.match(rendered, /100\.01 USDT/);
  assert.match(rendered, /剩余支付时间：14:00/);
  assert.match(rendered, /请单笔转入完整金额，实际到账金额将全部计入余额。/);

  await act(async () => findButtonByText(renderer.root, "复制地址").props.onClick());
  await act(async () => findButtonByText(renderer.root, "复制金额").props.onClick());
  assert.deepEqual(copies, [
    ["address", "TMockHaobotRechargeAddress888888"],
    ["amount", "100.01"],
  ]);
});

test("successful order disables confirmation actions", async () => {
  const created = createPendingOrder();
  const detected = detectRechargeOrder(
    created.state,
    created.order.id,
    created.order.payableAmount,
    "0xtelegram-recharge-success",
    "2026-07-30T08:26:00Z",
  );
  const successful = confirmRechargeOrder(
    detected,
    created.order.id,
    "2026-07-30T08:26:10Z",
  );
  const order = successful.rechargeOrders.find(
    (item: { id: string | number }) => item.id === created.order.id,
  );
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(
      <RechargeOrderScene
        order={order}
        settings={successful.rechargeSettings}
        nowIso="2026-07-30T08:26:20Z"
        onCopyAddress={() => {}}
        onCopyAmount={() => {}}
        onRefresh={() => {}}
        onSimulate={() => {}}
        onCancel={() => {}}
        onBack={() => {}}
      />,
    );
  });

  for (const label of ["刷新到账", "模拟到账", "取消充值"]) {
    assert.equal(findButtonByText(renderer.root, label).props.disabled, true, label);
  }
});

test("success result exposes recharge history and personal-center actions", async () => {
  const actions: string[] = [];
  const created = createPendingOrder();
  const order = {
    ...created.order,
    status: "SUCCESS",
    receivedAmount: 100.01,
    txHash: "0xtelegram-recharge-success",
    confirmedAt: "2026-07-30T08:26:10Z",
  };
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(
      <RechargeResultScene
        order={order}
        balance={100.01}
        onViewRecords={() => actions.push("records")}
        onReturn={() => actions.push("return")}
      />,
    );
  });

  assert.match(textContent(renderer.root), /充值成功/);
  assert.match(textContent(renderer.root), /100\.01 USDT/);
  await act(async () => findButtonByText(renderer.root, "查看充值记录").props.onClick());
  await act(async () => findButtonByText(renderer.root, "返回个人中心").props.onClick());
  assert.deepEqual(actions, ["records", "return"]);
});
