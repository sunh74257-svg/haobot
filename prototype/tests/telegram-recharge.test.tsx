import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import TestRenderer, { act } from "react-test-renderer";

import { createPrototypeState } from "../app/prototype-state.mjs";
import TelegramClientPrototype from "../app/telegram-client";
import {
  createPendingOrder as createPendingRentalOrder,
  createTelegramClientState,
  navigateClientScene,
} from "../app/telegram-client-state.mjs";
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
(globalThis as unknown as {
  window: { setTimeout: () => number; clearTimeout: () => void };
}).window = { setTimeout: () => 0, clearTimeout: () => {} };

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

type ClientHarnessProps = {
  initialBusiness: ReturnType<typeof createPrototypeState>;
  initialClient: ReturnType<typeof createTelegramClientState>;
  nowIso: string;
};

function ClientHarness({
  initialBusiness,
  initialClient,
  nowIso,
}: ClientHarnessProps) {
  const [business, setBusiness] = React.useState(initialBusiness);
  const [client, setClient] = React.useState(initialClient);
  return (
    <>
      <TelegramClientPrototype
        businessState={business}
        setBusinessState={setBusiness}
        clientState={client}
        setClientState={setClient}
        nowIso={nowIso}
        onReturnAdmin={() => {}}
      />
      <output
        data-testid="client-state"
        data-client-scene={client.scene}
        data-recharge-status={business.rechargeOrders.at(-1)?.status ?? ""}
        data-business-now={business.now}
        data-balance={business.users.find((user) => user.userId === CLIENT_USER_ID)?.balance ?? 0}
        data-recharge-records={business.rechargeRecords.length}
        data-ledger-entries={business.accountTransactions.length}
      />
      <button
        onClick={() => setBusiness((current) => ({
          ...current,
          now: "2026-07-30T08:25:41Z",
        }))}
      >
        排入无关业务更新
      </button>
    </>
  );
}

function rechargeClientState(returnScene = "PERSONAL_CENTER") {
  return {
    ...createTelegramClientState(),
    scene: "RECHARGE",
    rechargeReturnScene: returnScene,
  };
}

function clientStateProbe(root: TestRenderer.ReactTestInstance) {
  return root.findByProps({ "data-testid": "client-state" });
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

test("amount scene exposes exactly the approved preset amounts", async () => {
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

  const presetButtons = renderer.root.findAllByType("button").filter(
    (button) => /^\d+U$/.test(textContent(button)),
  );
  assert.deepEqual(presetButtons.map(textContent), ["10U", "20U", "50U", "100U"]);
  for (const button of presetButtons) await act(async () => button.props.onClick());
  assert.deepEqual(calls, [10, 20, 50, 100]);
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

test("real client keeps terminal action names disabled and returns to rental order", async () => {
  const pendingRental = createPendingRentalOrder(
    createPrototypeState(),
    createTelegramClientState(),
    16,
    1,
    createdAt,
  );
  const rechargeClient = navigateClientScene(
    pendingRental.client,
    "RECHARGE",
    "余额充值",
  );
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(
      <ClientHarness
        initialBusiness={pendingRental.business}
        initialClient={rechargeClient}
        nowIso={createdAt}
      />,
      { createNodeMock: () => null },
    );
  });
  await act(async () => findButtonByText(renderer.root, "100U").props.onClick());
  await act(async () => findButtonByText(renderer.root, "模拟到账").props.onClick());

  assert.equal(clientStateProbe(renderer.root).props["data-client-scene"], "RECHARGE_RESULT");
  assert.equal(clientStateProbe(renderer.root).props["data-recharge-status"], "SUCCESS");
  assert.equal(clientStateProbe(renderer.root).props["data-balance"], 100.01);
  assert.equal(clientStateProbe(renderer.root).props["data-recharge-records"], 2);
  assert.equal(clientStateProbe(renderer.root).props["data-ledger-entries"], 2);
  for (const label of ["刷新到账", "模拟到账", "取消充值"]) {
    assert.equal(findButtonByText(renderer.root, label).props.disabled, true, label);
  }
  await act(async () => findButtonByText(renderer.root, "返回订单").props.onClick());
  assert.equal(clientStateProbe(renderer.root).props["data-client-scene"], "ORDER_PENDING");
  assert.match(textContent(renderer.root), /待支付订单/);
});

test("real client cancellation keeps terminal action names disabled", async () => {
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(
      <ClientHarness
        initialBusiness={createPrototypeState()}
        initialClient={rechargeClientState()}
        nowIso={createdAt}
      />,
      { createNodeMock: () => null },
    );
  });
  await act(async () => findButtonByText(renderer.root, "50U").props.onClick());
  await act(async () => findButtonByText(renderer.root, "取消充值").props.onClick());

  assert.equal(clientStateProbe(renderer.root).props["data-recharge-status"], "CANCELLED");
  for (const label of ["刷新到账", "模拟到账", "取消充值"]) {
    assert.equal(findButtonByText(renderer.root, label).props.disabled, true, label);
  }
});

test("real client disables expired simulation before refresh reaches terminal scene", async () => {
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(
      <ClientHarness
        initialBusiness={createPrototypeState()}
        initialClient={rechargeClientState()}
        nowIso={createdAt}
      />,
      { createNodeMock: () => null },
    );
  });
  await act(async () => findButtonByText(renderer.root, "20U").props.onClick());
  await act(async () => {
    renderer.update(
      <ClientHarness
        initialBusiness={createPrototypeState()}
        initialClient={rechargeClientState()}
        nowIso="2026-07-30T08:40:40Z"
      />,
    );
  });

  assert.equal(findButtonByText(renderer.root, "模拟到账").props.disabled, true);
  await act(async () => findButtonByText(renderer.root, "刷新到账").props.onClick());
  assert.equal(clientStateProbe(renderer.root).props["data-recharge-status"], "EXPIRED");
  assert.equal(clientStateProbe(renderer.root).props["data-client-scene"], "RECHARGE_RESULT");
  for (const label of ["刷新到账", "模拟到账", "取消充值"]) {
    assert.equal(findButtonByText(renderer.root, label).props.disabled, true, label);
  }
});

test("real client settlement preserves an earlier queued business update", async () => {
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(
      <ClientHarness
        initialBusiness={createPrototypeState()}
        initialClient={rechargeClientState()}
        nowIso={createdAt}
      />,
      { createNodeMock: () => null },
    );
  });
  await act(async () => findButtonByText(renderer.root, "100U").props.onClick());

  await act(async () => {
    findButtonByText(renderer.root, "排入无关业务更新").props.onClick();
    findButtonByText(renderer.root, "模拟到账").props.onClick();
  });

  const state = clientStateProbe(renderer.root);
  assert.equal(state.props["data-business-now"], "2026-07-30T08:25:41Z");
  assert.equal(state.props["data-recharge-status"], "SUCCESS");
});
