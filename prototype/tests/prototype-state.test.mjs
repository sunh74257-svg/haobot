import assert from "node:assert/strict";
import test from "node:test";
import {
  applyRentalAction,
  createPrototypeState,
  filterNumbers,
  formatDateTime,
  sortNumbersByPriority,
  toggleFilteredSelection,
} from "../app/prototype-state.mjs";

test("manual payment confirmation activates a rental and rents the number", () => {
  const state = createPrototypeState();
  const pending = state.rentals.find(
    (item) => item.rentalStatus === "PENDING_PAYMENT",
  );

  const next = applyRentalAction(state, pending.id, {
    type: "CONFIRM_PAYMENT",
    reason: "财务已核对到账",
  });

  const rental = next.rentals.find((item) => item.id === pending.id);
  const number = next.numbers.find((item) => item.id === pending.numberId);
  assert.equal(rental.paymentStatus, "PAID");
  assert.equal(rental.rentalStatus, "ACTIVE");
  assert.match(rental.rentalNo, /^GYR/);
  assert.equal(number.status, "RENTED");
});

test("terminating an active rental releases its number", () => {
  const state = createPrototypeState();
  const active = state.rentals.find((item) => item.rentalStatus === "ACTIVE");

  const next = applyRentalAction(state, active.id, {
    type: "TERMINATE",
    reason: "用户申请提前终止",
  });

  assert.equal(
    next.rentals.find((item) => item.id === active.id).rentalStatus,
    "TERMINATED",
  );
  assert.equal(
    next.numbers.find((item) => item.id === active.numberId).status,
    "AVAILABLE",
  );
});

test("renewal adds time after the current end date", () => {
  const state = createPrototypeState();
  const active = state.rentals.find((item) => item.rentalStatus === "ACTIVE");
  const previousEnd = new Date(active.endsAt).getTime();

  const next = applyRentalAction(state, active.id, {
    type: "RENEW",
    durationDays: 30,
    reason: "用户续租",
  });

  const renewed = next.rentals.find((item) => item.id === active.id);
  assert.equal(new Date(renewed.endsAt).getTime() - previousEnd, 2_592_000_000);
});

test("rental actions reject an empty reason", () => {
  const state = createPrototypeState();
  const active = state.rentals.find((item) => item.rentalStatus === "ACTIVE");

  assert.throws(
    () =>
      applyRentalAction(state, active.id, {
        type: "TERMINATE",
        reason: "  ",
      }),
    /请填写操作原因/,
  );
});

test("number filtering matches phone, status, and category", () => {
  const state = createPrototypeState();
  const result = filterNumbers(state.numbers, {
    keyword: "0576",
    status: "RENTED",
    category: "HAS_FOUR",
  });

  assert.deepEqual(
    result.map((item) => item.phoneNumber),
    ["+888 0576 3924"],
  );
});

test("every number category matches whether its full number contains digit 4", () => {
  const state = createPrototypeState();

  for (const number of state.numbers) {
    assert.equal(
      number.category,
      number.phoneNumber.includes("4") ? "HAS_FOUR" : "NO_FOUR",
      `${number.phoneNumber} has the wrong category`,
    );
  }
});

test("date formatting is stable in UTC across server and browser timezones", () => {
  assert.equal(formatDateTime("2026-07-31T08:00:00Z"), "07/31 08:00");
});

test("numbers sort by lower priority then earlier creation time", () => {
  const rows = sortNumbersByPriority([
    { id: 1, priority: 20, createdAt: "2026-01-02T00:00:00Z" },
    { id: 2, priority: 10, createdAt: "2026-01-03T00:00:00Z" },
    { id: 3, priority: 10, createdAt: "2026-01-01T00:00:00Z" },
  ]);

  assert.deepEqual(rows.map((item) => item.id), [3, 2, 1]);
});

test("fixtures expose valid package scope information", () => {
  const state = createPrototypeState();

  for (const item of state.packages) {
    assert.ok(["ALL", "SELECTED"].includes(item.scopeType));
    assert.ok(item.scopeType === "ALL" || item.numberIds.length > 0);
  }
});

test("filtered selections persist when number filters change", () => {
  const firstSelection = toggleFilteredSelection([], [1, 2], true);
  const secondSelection = toggleFilteredSelection(firstSelection, [3], true);

  assert.deepEqual(secondSelection, [1, 2, 3]);
});
