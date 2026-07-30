# Resource Management Tabs Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Merge number-pool and package management into one resource-management page, add number priority sorting, and let packages target all or selected numbers.

**Architecture:** Keep the current single-page React prototype and shared fixture state. Replace the two sidebar pages with one `resources` page that owns an internal `numbers`/`packages` tab; add pure state helpers for stable priority sorting and package-number selection so the behavior is directly testable.

**Tech Stack:** React 19, vinext, TypeScript, plain CSS, Node test runner.

## Global Constraints

- Sidebar contains only 租赁概览、号码资源管理、租赁管理.
- 号码资源管理 uses internal tabs 号码池 and 套餐配置.
- Number priority is an integer greater than or equal to 1; lower numbers sort first.
- Equal priorities sort by earlier `createdAt`.
- Package scope is `ALL` or `SELECTED`.
- Selected-number mode supports all/no-four/has-four filtering, search, individual selection, and selecting the current filtered result.
- Selections persist when filters change.
- Selected-number packages cannot save with zero selected numbers.
- Existing rental workflow behavior must remain unchanged.

---

### Task 1: Priority and package-scope domain behavior

**Files:**
- Modify: `prototype/app/prototype-state.mjs`
- Modify: `prototype/tests/prototype-state.test.mjs`

**Interfaces:**
- Consumes: existing `createPrototypeState()` and `filterNumbers(numbers, filters)`.
- Produces: `sortNumbersByPriority(numbers)` and package fields `scopeType` plus `numberIds`.

- [ ] **Step 1: Add failing priority and package-scope tests**

```js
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
```

- [ ] **Step 2: Run the domain tests and confirm they fail**

Run: `node --test prototype/tests/prototype-state.test.mjs`

Expected: FAIL because `sortNumbersByPriority` and scope fields do not exist.

- [ ] **Step 3: Implement minimal state changes**

Add `priority` to every number fixture. Add `scopeType: "ALL" | "SELECTED"` and `numberIds: number[]` to every package fixture.

Implement:

```js
export function sortNumbersByPriority(numbers) {
  return [...numbers].sort(
    (a, b) =>
      a.priority - b.priority ||
      a.createdAt.localeCompare(b.createdAt),
  );
}
```

Update `filterNumbers` to return `sortNumbersByPriority(filteredRows)`.

- [ ] **Step 4: Run domain tests**

Run: `node --test prototype/tests/prototype-state.test.mjs`

Expected: all state tests pass.

---

### Task 2: Combined resource menu and priority form

**Files:**
- Modify: `prototype/app/rental-admin.tsx`
- Modify: `prototype/app/globals.css`
- Modify: `prototype/tests/rendered-html.test.mjs`

**Interfaces:**
- Consumes: sorted `filterNumbers` output and fixture `priority`.
- Produces: `resources` sidebar page, internal `resourceTab`, priority column, and validated priority input.

- [ ] **Step 1: Update the rendered-page test to fail on the old menu**

```js
assert.match(html, /号码资源管理/);
assert.match(html, /号码池/);
assert.match(html, /套餐配置/);
assert.doesNotMatch(html, /<span>号码池管理<\/span>/);
assert.doesNotMatch(html, /<span>套餐管理<\/span>/);
```

- [ ] **Step 2: Run the rendered test and confirm failure**

Run: `npm test --prefix prototype`

Expected: FAIL because the old four-menu shell still renders.

- [ ] **Step 3: Implement the merged resource page**

Change `PageKey` to `"overview" | "resources" | "rentals"`. Replace the number and package sidebar entries with:

```ts
{ key: "resources", label: "号码资源管理", icon: Boxes }
```

Create a `ResourceManagementPage` wrapper with:

```ts
const [resourceTab, setResourceTab] = useState<"numbers" | "packages">("numbers");
```

Render the existing `NumbersPage` and `PackagesPage` under internal tab buttons labelled 号码池 and 套餐配置.

- [ ] **Step 4: Add number priority UI**

Add 优先级 as the first meaningful table column. In `NumberDialog`, initialize new numbers to `100`, accept integers at least `1`, and include `priority` in the saved payload. Disable save for invalid priority.

- [ ] **Step 5: Run the rendered and state tests**

Run: `npm test --prefix prototype`

Expected: build succeeds and all tests pass.

---

### Task 3: Package number selector

**Files:**
- Modify: `prototype/app/rental-admin.tsx`
- Modify: `prototype/app/globals.css`
- Modify: `prototype/tests/prototype-state.test.mjs`

**Interfaces:**
- Consumes: package fields `scopeType` and `numberIds`, plus number category data.
- Produces: package-scope radio controls, persistent checkbox selection, filtered select-all behavior, and selected-count display.

- [ ] **Step 1: Add failing selection-helper test**

Add and test:

```js
export function toggleFilteredSelection(currentIds, filteredIds, checked) {
  const next = new Set(currentIds);
  for (const id of filteredIds) checked ? next.add(id) : next.delete(id);
  return [...next];
}
```

Test that selecting `[1, 2]`, switching filters, and selecting `[3]` produces `[1, 2, 3]`.

- [ ] **Step 2: Run the helper test and confirm failure**

Run: `node --test prototype/tests/prototype-state.test.mjs`

Expected: FAIL because `toggleFilteredSelection` does not exist.

- [ ] **Step 3: Implement the helper**

Add `toggleFilteredSelection(currentIds, filteredIds, checked)` to `prototype-state.mjs`, returning a numerically sorted array of unique IDs.

- [ ] **Step 4: Implement package scope UI**

In `PackageDialog`:

- Add scope cards for 全部号码 and 指定号码.
- In selected mode, render category filter 全部/无4/有4, phone search, select-all-current-results, and per-number checkboxes.
- Store selected IDs independently from current filters.
- Show `已选择 N 个号码`.
- Disable save when selected mode has no IDs.
- Save `scopeType` and `numberIds`.

Update the package table to show 全部号码 or `指定号码 · N个`.

- [ ] **Step 5: Run full verification**

Run:

```bash
npm test --prefix prototype
```

Expected: build succeeds and all domain/render tests pass with zero failures.

- [ ] **Step 6: Commit**

```bash
git add prototype docs/superpowers
git commit -m "feat: merge rental resource management"
```

