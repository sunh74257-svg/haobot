import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import TestRenderer, { act } from "react-test-renderer";

import RentalAdminPrototype, { RentalsPage } from "../app/rental-admin";
import { createPrototypeState } from "../app/prototype-state.mjs";
import {
  createTelegramClientState,
  serializePrototype,
  TELEGRAM_STORAGE_KEY,
} from "../app/telegram-client-state.mjs";
import { chargeUserBalance } from "../app/user-account-state.mjs";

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

async function clickButton(
  root: TestRenderer.ReactTestInstance,
  label: string,
) {
  await act(async () => findButtonByText(root, label).props.onClick());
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
