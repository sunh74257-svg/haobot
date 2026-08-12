import assert from "node:assert/strict";
import test from "node:test";
import React, { useState } from "react";
import TestRenderer, { act } from "react-test-renderer";

import TgAdminBotPrototype from "../app/tg-admin-bot";
import { createPrototypeState } from "../app/prototype-state.mjs";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean })
  .IS_REACT_ACT_ENVIRONMENT = true;

function textContent(node: TestRenderer.ReactTestInstance): string {
  return node.children.map((child) =>
    typeof child === "string" ? child : textContent(child)
  ).join("");
}

function findOrder(root: TestRenderer.ReactTestInstance, orderId: number) {
  const order = root.findAll(
    (node) => node.props["data-admin-order-id"] === orderId,
  )[0];
  assert.ok(order, `missing administrator Bot order ${orderId}`);
  return order;
}

async function clickOrderAction(
  root: TestRenderer.ReactTestInstance,
  orderId: number,
  label: string,
) {
  const button = findOrder(root, orderId).findAllByType("button").find(
    (item) => textContent(item) === label,
  );
  assert.ok(button, `missing ${label} for order ${orderId}`);
  await act(async () => button.props.onClick());
  return button;
}

test("administrator Bot renders the complete private-message order card", async () => {
  const state = createPrototypeState();
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(
      <TgAdminBotPrototype
        businessState={state}
        setBusinessState={() => {}}
        nowIso={state.now}
        initialAdminId={1}
        onReturnAdmin={() => {}}
        onOpenBackendOrder={() => {}}
      />,
    );
  });
  const rendered = textContent(renderer.root);
  for (const label of [
    "Haobot 管理员助手",
    "管理员账号",
    "GYCODE20260730082400201",
    "+888 0576 3924",
    "vast_0427",
    "TG82075421",
    "领取处理",
    "提交验证码",
    "标记失败",
    "后台查看",
    "刷新状态",
  ]) {
    assert.ok(rendered.includes(label), `missing ${label}`);
  }
});

test("administrator Bot renders and completes a username binding order", async () => {
  let latestState = createPrototypeState();
  function Harness() {
    const [state, setState] = useState(latestState);
    return <TgAdminBotPrototype businessState={state} setBusinessState={(next) => setState((current) => { const value = typeof next === "function" ? next(current) : next; latestState = value; return value; })} nowIso={latestState.now} initialAdminId={1} onReturnAdmin={() => {}} onOpenBackendOrder={(orderId) => opened.push(orderId)} />;
  }
  const opened: number[] = [];
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => { renderer = TestRenderer.create(<Harness />); });
  const usernameCard = renderer.root.findAll((node) => node.props["data-username-order-id"] === 501)[0];
  assert.ok(usernameCard);
  for (const label of ["用户名绑定订单", "@mint", "Haobot 产品频道", "领取处理", "完成绑定", "标记失败", "后台查看"]) assert.match(textContent(usernameCard), new RegExp(label));
  const openBackend = usernameCard.findAllByType("button").find((node) => textContent(node) === "后台查看");
  assert.ok(openBackend);
  await act(async () => openBackend.props.onClick());
  assert.deepEqual(opened, [501]);
  const click = async (label: string) => { const card = renderer.root.findAll((node) => node.props["data-username-order-id"] === 501)[0]; const b = card.findAllByType("button").find((n) => textContent(n) === label); assert.ok(b); await act(async () => b.props.onClick()); };
  await click("领取处理");
  assert.equal(latestState.usernameRentalOrders.find((o) => o.id === 501)?.status, "PROCESSING");
  const activeCard = renderer.root.findAll((node) => node.props["data-username-order-id"] === 501)[0];
  const note = activeCard.findAll((node) => node.props["aria-label"] === "用户名处理备注")[0];
  await act(async () => note.props.onChange({ target: { value: "已绑定至目标频道" } }));
  await click("完成绑定");
  assert.equal(latestState.usernameRentalOrders.find((o) => o.id === 501)?.status, "RENTING");
});

test("first TG administrator claim wins and the owner completes with a masked history", async () => {
  let latestState = createPrototypeState();
  const opened: number[] = [];
  function Harness() {
    const [state, setState] = useState(latestState);
    return <TgAdminBotPrototype
      businessState={state}
      setBusinessState={(next) => {
        setState((current) => {
          const resolved = typeof next === "function" ? next(current) : next;
          latestState = resolved;
          return resolved;
        });
      }}
      nowIso={latestState.now}
      initialAdminId={1}
      onReturnAdmin={() => {}}
      onOpenBackendOrder={(orderId) => opened.push(orderId)}
    />;
  }
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(<Harness />);
  });

  await clickOrderAction(renderer.root, 201, "领取处理");
  assert.equal(
    latestState.verificationCodeOrders.find((order) => order.id === 201)
      ?.claimedBy,
    "1",
  );
  const selector = renderer.root.findByProps({ "aria-label": "管理员账号" });
  await act(async () => selector.props.onChange({ target: { value: "2" } }));
  assert.match(textContent(findOrder(renderer.root, 201)), /已由 @vast_admin 领取/);
  const blockedClaim = findOrder(renderer.root, 201).findAllByType("button")
    .find((button) => textContent(button) === "领取处理");
  assert.ok(blockedClaim?.props.disabled);

  await act(async () => selector.props.onChange({ target: { value: "1" } }));
  const codeInput = findOrder(renderer.root, 201).findByProps({
    "aria-label": "管理员验证码",
  });
  await act(async () => codeInput.props.onChange({ target: { value: "729184" } }));
  await clickOrderAction(renderer.root, 201, "提交验证码");
  const completed = latestState.verificationCodeOrders.find(
    (order) => order.id === 201,
  );
  assert.equal(completed?.status, "COMPLETED");
  assert.equal(completed?.maskedCode, "72•••4");
  assert.equal(completed?.timeline.at(-1)?.source, "TG_ADMIN_BOT");
  assert.equal(
    findOrder(renderer.root, 201).findByProps({
      "aria-label": "管理员验证码",
    }).props.value,
    "",
  );
  assert.doesNotMatch(textContent(renderer.root), /729184/);
  assert.match(textContent(renderer.root), /72•••4/);

  await clickOrderAction(renderer.root, 201, "后台查看");
  assert.deepEqual(opened, [201]);
});
