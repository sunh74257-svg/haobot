# Number Package Assignment Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make package configuration the sole pricing source and let administrators confirm or customize package eligibility inside the number form.

**Architecture:** Keep package eligibility as the single relationship source. Add per-package exclusions for automatic `ALL` scopes, reuse `numberIds` for `SELECTED` scopes, and expose pure helpers consumed by both the admin form and Telegram client.

**Tech Stack:** React 19, TypeScript, JavaScript domain modules, Node test runner, react-test-renderer, Vinext.

## Global Constraints

- Existing version 8 local data without `excludedNumberIds` must remain loadable.
- Number `prices` remains an internal compatibility field but must not be rendered or edited.
- Package price remains the only price used to create rental orders.
- No new dependency is introduced.

---

### Task 1: Package eligibility domain

**Files:**
- Modify: `prototype/app/telegram-client-state.mjs`
- Test: `prototype/tests/telegram-client-state.test.mjs`

**Interfaces:**
- Produces: `getApplicablePackages(packages, numberId)` honoring `excludedNumberIds`.
- Produces: `getNumberPackageSelection(packages, numberId)` and `applyNumberPackageSelection(packages, numberId, selectedPackageIds)`.

- [ ] Write failing tests proving an `ALL` package can exclude one number, a `SELECTED` package can include one number, and unrelated numbers are unchanged.
- [ ] Run the focused state test and confirm the new assertions fail because exclusions and assignment helpers are absent.
- [ ] Implement the minimal immutable helper logic with absent exclusions treated as `[]`.
- [ ] Run the focused tests and confirm they pass.

### Task 2: Persistence compatibility

**Files:**
- Modify: `prototype/app/telegram-client-state.mjs`
- Modify: `prototype/app/prototype-state.mjs`
- Test: `prototype/tests/telegram-client-state.test.mjs`
- Test: `prototype/tests/prototype-state.test.mjs`

**Interfaces:**
- Consumes: optional `package.excludedNumberIds`.
- Produces: valid fixtures and round-trippable version 8 state.

- [ ] Write failing persistence tests for valid optional exclusion arrays and invalid non-array values.
- [ ] Run the focused persistence tests and confirm they fail for the missing validation.
- [ ] Add exclusion arrays to fixtures and validate optional persisted arrays without changing the storage version.
- [ ] Run the focused tests and confirm they pass.

### Task 3: Number form and table interaction

**Files:**
- Modify: `prototype/app/rental-admin.tsx`
- Modify: `prototype/app/globals.css`
- Test: `prototype/tests/rental-admin.test.tsx`

**Interfaces:**
- Consumes: package eligibility helpers from Task 1.
- Produces: exported `NumbersPage`, automatic/custom package selector, and atomic number/package updates.

- [ ] Write a failing rendered interaction test that opens “新增号码”, verifies price inputs are absent, switches to custom mode, checks a selected-scope package, saves, and observes the new number’s applicable packages.
- [ ] Run the focused component test and confirm it fails against the current price form.
- [ ] Replace number price inputs with the package selector and update number/package state atomically.
- [ ] Replace the table price column with the applicable package summary and add scoped styles.
- [ ] Run the focused component and state tests and confirm they pass.

### Task 4: Complete verification

**Files:**
- Verify: `prototype/app/*`
- Verify: `prototype/tests/*`

**Interfaces:**
- Consumes: all earlier tasks.
- Produces: a tested, buildable local prototype.

- [ ] Run `npm test` from `prototype/` and require all tests, typecheck, and build to pass.
- [ ] Run `git diff --check` and compare lint output with the known repository baseline.
- [ ] Start or refresh the local server on port 3000.
- [ ] Verify the number creation flow in the browser and confirm no horizontal overflow or application console errors.
- [ ] Commit the completed implementation.

