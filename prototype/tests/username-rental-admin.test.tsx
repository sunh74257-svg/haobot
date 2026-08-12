import assert from "node:assert/strict";
/* eslint-disable @typescript-eslint/no-explicit-any */
import test from "node:test";
import React, { useState } from "react";
import TestRenderer, { act } from "react-test-renderer";
import UsernameRentalAdminPage from "../app/username-rental-admin";
import { createPrototypeState } from "../app/prototype-state.mjs";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const text = (node: TestRenderer.ReactTestInstance): string => node.children.map((c) => typeof c === "string" ? c : text(c)).join("");
const button = (root: TestRenderer.ReactTestInstance, label: string) => root.findAllByType("button").find((n) => text(n).includes(label))!;

test("username backend exposes pool delivery orders and package configuration", async () => {
  let latest = createPrototypeState();
  function Harness() { const [state, setState] = useState(latest); return <UsernameRentalAdminPage state={state} setState={(next: any) => setState((current: any) => { latest = typeof next === "function" ? next(current) : next; return latest; })} setToast={() => {}} nowIso={state.now} onOpenAdminBot={() => {}} />; }
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => { renderer = TestRenderer.create(<Harness />); });
  for (const label of ["用户名池", "交付订单", "套餐配置", "新增用户名", "@app0", "四字用户名"]) assert.match(text(renderer.root), new RegExp(label));
  await act(async () => button(renderer.root, "交付订单").props.onClick());
  assert.match(text(renderer.root), /GYUSER2026073000000501/);
  assert.match(text(renderer.root), /待绑定/);
  const row = renderer.root.findAllByType("tr").find((n) => text(n).includes("GYUSER2026073000000501"))!;
  await act(async () => row.findAllByType("button").find((n) => text(n) === "处理")!.props.onClick());
  assert.equal(latest.usernameRentalOrders.find((o: any) => o.id === 501)?.status, "PROCESSING");
  await act(async () => button(renderer.root, "套餐配置").props.onClick());
  assert.match(text(renderer.root), /30天用户名租赁/);
  assert.match(text(renderer.root), /自动匹配/);
});

test("username product editor uses a centered overlay and structured modal", async () => {
  const state = createPrototypeState();
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(
      <UsernameRentalAdminPage
        state={state}
        setState={() => {}}
        setToast={() => {}}
        nowIso={state.now}
        onOpenAdminBot={() => {}}
      />,
    );
  });

  await act(async () => button(renderer.root, "新增用户名").props.onClick());

  const overlay = renderer.root.findAll(
    (node) => typeof node.props.className === "string"
      && node.props.className.split(" ").includes("modal-overlay"),
  );
  assert.equal(overlay.length, 1);
  assert.equal(
    overlay[0].findAll(
      (node) => typeof node.props.className === "string"
        && node.props.className.split(" ").includes("modal-body"),
    ).length,
    1,
  );
  assert.equal(
    overlay[0].findAll(
      (node) => typeof node.props.className === "string"
        && node.props.className.split(" ").includes("modal-footer"),
    ).length,
    1,
  );
});
