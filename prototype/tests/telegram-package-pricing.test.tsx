import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import TestRenderer, { act } from "react-test-renderer";

import { createPrototypeState } from "../app/prototype-state.mjs";
import { getApplicablePackages } from "../app/telegram-client-state.mjs";
import * as TelegramClientModule from "../app/telegram-client";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean })
  .IS_REACT_ACT_ENVIRONMENT = true;

function textContent(node: TestRenderer.ReactTestInstance): string {
  return node.children.map((child) =>
    typeof child === "string" ? child : textContent(child)
  ).join("");
}

test("customer number and renewal scenes render package prices only", async () => {
  const NumberListScene = TelegramClientModule.NumberListScene;
  const NumberDetailScene = TelegramClientModule.NumberDetailScene;
  const RenewalScene = TelegramClientModule.RenewalScene;
  const UpgradeScene = TelegramClientModule.UpgradeScene;
  assert.equal(typeof NumberListScene, "function");
  assert.equal(typeof NumberDetailScene, "function");
  assert.equal(typeof RenewalScene, "function");
  assert.equal(typeof UpgradeScene, "function");

  const business = createPrototypeState();
  const number = business.numbers.find((item) => item.id === 16);
  assert.ok(number);
  number.prices = { 30: 999, 60: 999, 90: 999 };
  const unlimitedPackage = business.packages.find(
    (item) => item.mode === "UNLIMITED" && item.durationDays === 30,
  );
  assert.ok(unlimitedPackage);
  unlimitedPackage.unlimitedExtraFee = 13;
  const packages = getApplicablePackages(business.packages, number.id);

  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(
      <>
        <NumberListScene
          businessState={business}
          clientState={{ selectedCategory: "NO_FOUR", numberPage: 1 }}
          nowIso={business.now}
          onSelect={() => {}}
          onPage={() => {}}
          onNavigate={() => {}}
        />
        <NumberDetailScene
          number={number}
          packages={packages}
          nowIso={business.now}
          onPackage={() => {}}
          onNavigate={() => {}}
        />
        <RenewalScene
          rental={{ ...business.rentals[0], numberId: number.id, packageMode: "LIMITED" }}
          number={number}
          packages={packages}
          nowIso={business.now}
          onRenew={() => {}}
          onNavigate={() => {}}
        />
        <UpgradeScene
          rental={{ ...business.rentals[0], numberId: number.id, durationDays: 30 }}
          number={number}
          packages={packages}
          nowIso={business.now}
          onUpgrade={() => {}}
          onNavigate={() => {}}
        />
      </>,
    );
  });

  const rendered = textContent(renderer.root);
  assert.match(rendered, /点击查看套餐/);
  assert.match(rendered, /30天限次（2次） · 65.00U/);
  assert.match(rendered, /60天限次（4次） · 130.00U/);
  assert.doesNotMatch(rendered, /999/);
  assert.doesNotMatch(rendered, /90天：/);
  assert.doesNotMatch(rendered, /续租30\/60\/90天/);
  assert.match(rendered, /升级补差价：13.00U/);
});
