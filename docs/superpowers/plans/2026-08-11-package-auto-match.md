# Package Auto Match Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Allow administrators to configure which enabled packages are selected by default for newly created or imported numbers without changing existing number-package relationships.

**Architecture:** Store `autoMatchNewNumbers` on each package and expose one selector helper as the only default-matching rule. Persist it in schema version 9 with an explicit v8 migration, then reuse the helper in single-number and batch-import flows. Keep actual applicability in the existing `scopeType`, `numberIds`, and `excludedNumberIds` relationship model.

**Tech Stack:** React 19, TypeScript/TSX, JavaScript ES modules, Node test runner, react-test-renderer, vinext/Vite.

## Global Constraints

- Package pricing remains the only price source.
- Changing auto-match configuration affects only numbers created afterward.
- Disabled packages never participate in auto matching.
- New packages default to auto matching off.
- Existing version 8 data migrates `ALL` packages to on and `SELECTED` packages to off.
- No new dependency is introduced.

---

### Task 1: Package auto-match domain rule and persistence

**Files:**
- Modify: `prototype/app/prototype-state.mjs`
- Modify: `prototype/app/telegram-client-state.mjs`
- Test: `prototype/tests/telegram-client-state.test.mjs`

**Interfaces:**
- Produces: `getAutoMatchPackageIds(packages): number[]`
- Produces: persisted package field `autoMatchNewNumbers: boolean`
- Consumes: existing `getApplicablePackages` and `applyNumberPackageSelection`

- [ ] **Step 1: Write failing fixture, selector, validation, and migration tests**

```js
test("auto-match package ids include only enabled configured packages", () => {
  const business = createPrototypeState();
  business.packages[0].autoMatchNewNumbers = true;
  business.packages[1].autoMatchNewNumbers = false;
  business.packages[2].enabled = false;
  business.packages[2].autoMatchNewNumbers = true;
  assert.deepEqual(getAutoMatchPackageIds(business.packages), [1, 4]);
});

test("version 8 migrates package auto-match defaults into version 9", () => {
  const payload = createVersionEightPayload();
  const restored = loadPersistedPrototype(JSON.stringify(payload), fallbackBusiness, fallbackClient);
  assert.equal(restored.business.packages.find((row) => row.scopeType === "ALL").autoMatchNewNumbers, true);
  assert.equal(restored.business.packages.find((row) => row.scopeType === "SELECTED").autoMatchNewNumbers, false);
});
```

- [ ] **Step 2: Run the focused tests and verify they fail**

Run: `cd prototype && node --import tsx --test tests/telegram-client-state.test.mjs`

Expected: FAIL because `getAutoMatchPackageIds` and schema version 9 do not exist.

- [ ] **Step 3: Add fixture defaults, schema version 9, migration, and selector**

```js
export function getAutoMatchPackageIds(packages) {
  return [...packages]
    .filter((item) => item.enabled && item.autoMatchNewNumbers)
    .sort((a, b) => a.sort - b.sort || a.id - b.id)
    .map((item) => item.id);
}

function migrateVersionEightToNine(parsed) {
  const migrated = structuredClone(parsed);
  migrated.business.packages = migrated.business.packages.map((item) => ({
    ...item,
    autoMatchNewNumbers: item.scopeType === "ALL",
  }));
  migrated.version = 9;
  return migrated;
}
```

Require `typeof row.autoMatchNewNumbers === "boolean"` in package validation and set fixture values from the existing scope rule.

- [ ] **Step 4: Run the focused tests and verify they pass**

Run: `cd prototype && node --import tsx --test tests/telegram-client-state.test.mjs`

Expected: all tests pass.

- [ ] **Step 5: Commit the domain change**

```bash
git add prototype/app/prototype-state.mjs prototype/app/telegram-client-state.mjs prototype/tests/telegram-client-state.test.mjs
git commit -m "feat: add package auto match rule"
```

### Task 2: Single-number and batch-import matching

**Files:**
- Modify: `prototype/app/rental-admin.tsx`
- Test: `prototype/tests/rental-admin.test.tsx`

**Interfaces:**
- Consumes: `getAutoMatchPackageIds(packages): number[]`
- Consumes: `applyNumberPackageSelection(packages, numberId, selectedPackageIds)`
- Produces: one atomic state update for imported numbers plus package relationships

- [ ] **Step 1: Write failing rendered interaction tests**

```tsx
test("new number auto mode uses configured package defaults", async () => {
  const initialState = createPrototypeState();
  initialState.packages.forEach((item) => {
    item.autoMatchNewNumbers = item.id === 2;
  });
  function Harness() {
    const [state, setState] = React.useState(initialState);
    return <NumbersPage state={state} setState={setState} setToast={() => {}}
      navigate={() => {}} nowIso={state.now} />;
  }
  let renderer;
  await act(async () => { renderer = TestRenderer.create(<Harness />); });
  await clickButton(renderer.root, "新增号码");
  assert.equal(renderer.root.findByProps({
    "aria-label": "选择套餐：30天无限次",
  }).props.checked, true);
  assert.equal(renderer.root.findByProps({
    "aria-label": "选择套餐：30天限次（2次）",
  }).props.checked, false);
});

test("batch import applies the same configured package defaults", async () => {
  const initialState = createPrototypeState();
  initialState.packages.forEach((item) => {
    item.autoMatchNewNumbers = item.id === 2 || item.id === 5;
  });
  let latestState = initialState;
  function Harness() {
    const [state, setState] = React.useState(initialState);
    latestState = state;
    return <NumbersPage state={state} setState={setState} setToast={() => {}}
      navigate={() => {}} nowIso={state.now} />;
  }
  let renderer;
  await act(async () => { renderer = TestRenderer.create(<Harness />); });
  await clickButton(renderer.root, "批量导入");
  await changeField(renderer.root, "号码内容", "+888 0112 2233");
  await clickButton(renderer.root, "开始校验");
  await clickButton(renderer.root, "确认导入");
  const created = latestState.numbers.find((item) => item.phoneNumber === "+888 0112 2233");
  assert.ok(created);
  assert.deepEqual(
    getApplicablePackages(latestState.packages, created.id).map((item) => item.id),
    [2, 5],
  );
});
```

- [ ] **Step 2: Run the rendered tests and verify they fail**

Run: `cd prototype && node --import tsx --test tests/rental-admin.test.tsx`

Expected: FAIL because the dialog still derives defaults from `scopeType === "ALL"` and import only appends numbers.

- [ ] **Step 3: Reuse the selector in new/edit number and batch import flows**

```ts
const autoPackageIds = getAutoMatchPackageIds(packages);

const packages = created.reduce(
  (currentPackages, number) =>
    applyNumberPackageSelection(currentPackages, number.id, autoPackageIds),
  current.packages,
);
return { ...current, numbers: [...current.numbers, ...created], packages };
```

Keep the existing edit-mode equality check and custom package behavior unchanged.

- [ ] **Step 4: Run the rendered tests and verify they pass**

Run: `cd prototype && node --import tsx --test tests/rental-admin.test.tsx`

Expected: all tests pass.

- [ ] **Step 5: Commit number matching flows**

```bash
git add prototype/app/rental-admin.tsx prototype/tests/rental-admin.test.tsx
git commit -m "feat: apply configured package defaults to numbers"
```

### Task 3: Package management UI

**Files:**
- Modify: `prototype/app/rental-admin.tsx`
- Modify: `prototype/app/globals.css`
- Test: `prototype/tests/rental-admin.test.tsx`

**Interfaces:**
- Consumes and writes: `package.autoMatchNewNumbers: boolean`
- Produces: list switch and package-form switch with identical labels and disabled behavior
- Produces: exported `PackagesPage` for rendered interaction coverage

- [ ] **Step 1: Write failing package UI tests**

```tsx
test("package management configures new-number auto matching without changing existing relationships", async () => {
  const initialState = createPrototypeState();
  let latestState = initialState;
  const originalRelationships = initialState.packages.map(({ id, numberIds, excludedNumberIds }) => ({
    id,
    numberIds: [...numberIds],
    excludedNumberIds: [...excludedNumberIds],
  }));
  function Harness() {
    const [state, setState] = React.useState(initialState);
    latestState = state;
    return <PackagesPage state={state} setState={setState} setToast={() => {}} />;
  }
  let renderer;
  await act(async () => { renderer = TestRenderer.create(<Harness />); });
  const autoSwitch = renderer.root.findByProps({
    "aria-label": "新增号码默认匹配：30天无限次",
  });
  await act(async () => autoSwitch.props.onClick());
  assert.equal(latestState.packages.find((item) => item.id === 2).autoMatchNewNumbers, true);
  assert.deepEqual(
    latestState.packages.map(({ id, numberIds, excludedNumberIds }) => ({
      id,
      numberIds: [...numberIds],
      excludedNumberIds: [...excludedNumberIds],
    })),
    originalRelationships,
  );
  const packageRow = renderer.root.findAllByType("tr")
    .find((row) => textContent(row).includes("30天无限次"));
  assert.ok(packageRow);
  await act(async () => packageRow.findByProps({ "aria-label": "停用套餐" }).props.onClick());
  assert.equal(renderer.root.findByProps({
    "aria-label": "新增号码默认匹配：30天无限次",
  }).props.disabled, true);
});
```

- [ ] **Step 2: Run the rendered tests and verify they fail**

Run: `cd prototype && node --import tsx --test tests/rental-admin.test.tsx`

Expected: FAIL because the column, list switch, and form field do not exist.

- [ ] **Step 3: Add the list column and form switch**

Use the visible label `新增号码默认匹配`, helper copy `只影响后续新增号码，不修改已有号码`, and the existing switch style. In the list, disable the auto-match switch whenever `package.enabled === false`; do not clear the stored value.

- [ ] **Step 4: Run rendered tests and verify they pass**

Run: `cd prototype && node --import tsx --test tests/rental-admin.test.tsx`

Expected: all tests pass.

- [ ] **Step 5: Commit package management UI**

```bash
git add prototype/app/rental-admin.tsx prototype/app/globals.css prototype/tests/rental-admin.test.tsx
git commit -m "feat: configure package auto matching"
```

### Task 4: Full verification and local prototype

**Files:**
- Verify: `prototype/app/*.mjs`
- Verify: `prototype/app/*.tsx`
- Verify: `prototype/tests/*`

**Interfaces:**
- Verifies the complete admin-to-client package relationship flow.

- [ ] **Step 1: Run formatting and diff checks**

Run: `git diff --check`

Expected: no whitespace errors.

- [ ] **Step 2: Run the full test pipeline**

Run: `cd prototype && npm test`

Expected: typecheck, production build, and every test pass.

- [ ] **Step 3: Check the lint baseline**

Run: `cd prototype && npm run lint`

Expected: no new lint findings beyond the repository's existing baseline.

- [ ] **Step 4: Verify the UI in a browser**

Verify: package list switch, disabled behavior, package form default-off behavior, new-number automatic selections, custom override, batch-import relationship, client package prices, no console errors, and no desktop horizontal overflow. Restore demo data afterward.

- [ ] **Step 5: Commit any verification fixes**

```bash
git add prototype
git commit -m "fix: finalize package auto matching"
```
