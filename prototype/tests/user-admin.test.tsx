import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import TestRenderer, { act } from "react-test-renderer";

import { createPrototypeState } from "../app/prototype-state.mjs";
import UserAdminPage, { createBalanceAdjustmentUpdater } from "../app/user-admin";
import { CLIENT_USER_ID, getUserById } from "../app/user-account-state.mjs";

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

function UserAdminHarness({
  initialState,
  capture,
}: {
  initialState: ReturnType<typeof createPrototypeState>;
  capture: (state: ReturnType<typeof createPrototypeState>) => void;
}) {
  const [state, setState] = React.useState(initialState);
  capture(state);
  return <UserAdminPage state={state} setState={setState} setToast={() => {}} nowIso={state.now} />;
}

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
  await act(async () => findButtonByText(renderer.root, "调整余额").props.onClick());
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
  const switchControl = renderer.root.findAllByProps({ "aria-label": "账户冻结状态" }).find(
    (button) => button.props["aria-pressed"] === false,
  );
  assert.ok(switchControl);
  await act(async () => switchControl.props.onClick());
  await act(async () => findButtonByText(renderer.root, "确认冻结").props.onClick());

  assert.equal(getUserById(latestState, activeUser.userId).status, "FROZEN");
});
