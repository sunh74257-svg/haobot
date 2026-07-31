# Number Table Text Actions Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace state-dependent icon actions in the number table with one fixed set of readable text actions and an enable switch.

**Architecture:** Keep the existing row callbacks and dialogs. Render the same four controls for every number row, derive only `disabled`, switch position, and danger styling from `number.status`.

**Tech Stack:** React 19, TypeScript, CSS, Node test runner, vinext/Vite.

## Global Constraints

- Every row uses the order `编辑`, enable switch, `查看订单`, `强制释放`.
- Only `AVAILABLE` and `DISABLED` allow the enable switch to change state.
- Unsupported actions remain visible, grey, and disabled.
- Existing edit, navigation, status update, and release behavior must not change.

---

### Task 1: Unified Number Row Actions

**Files:**
- Modify: `prototype/app/rental-admin.tsx`
- Modify: `prototype/app/globals.css`
- Modify: `prototype/tests/rendered-html.test.mjs`

**Interfaces:**
- Consumes: existing `updateStatus`, `navigate`, number edit dialog, release dialog, and `number.status`.
- Produces: fixed `.number-text-actions`, `.number-enable-control`, and `.text-action` controls.

- [ ] **Step 1: Add a failing source acceptance test**

```js
assert.match(source, />编辑</);
assert.match(source, />查看订单</);
assert.match(source, />强制释放</);
assert.match(source, /number-enable-control/);
assert.doesNotMatch(source, /aria-label="编辑号码"><Pencil/);
```

- [ ] **Step 2: Run the rendered test**

Run: `cd prototype && npm run build && node --test tests/rendered-html.test.mjs`

Expected: FAIL because row actions still render Lucide icons.

- [ ] **Step 3: Render the fixed action set**

```tsx
<div className="number-text-actions">
  <button className="text-action">编辑</button>
  <button className="number-enable-control" aria-label="启用状态">...</button>
  <button className="text-action" disabled={number.status !== "LOCKED"}>查看订单</button>
  <button className="text-action danger" disabled={number.status !== "RENTED"}>强制释放</button>
</div>
```

The switch is on for every status except `DISABLED`; it is clickable only for `AVAILABLE` and `DISABLED`.

- [ ] **Step 4: Add fixed-width, disabled, switch, and danger styles**

Use a minimum action-column width of 300px, blue text for available actions, grey text for disabled actions, and red text for enabled force release. Keep the sticky white background.

- [ ] **Step 5: Run the complete test suite**

Run: `cd prototype && npm test`

Expected: all tests PASS.

- [ ] **Step 6: Commit**

```bash
git add prototype/app/rental-admin.tsx prototype/app/globals.css prototype/tests/rendered-html.test.mjs
git commit -m "feat: use unified text actions in number table"
```

