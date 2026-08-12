# Telegram Username Rental Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a working username-rental prototype across the Telegram customer client, web admin, and TG administrator Bot.

**Architecture:** Add an isolated username-rental domain module and fixture collections to the existing shared business state. Render the backend as a dedicated page with pool, order, and package tabs; render customer and administrator interactions as additional scenes/views that call the same domain transitions. Persist the new collections through a schema migration without changing existing number-rental behavior.

**Tech Stack:** React 19, TypeScript/TSX, JavaScript ESM domain modules, Node test runner, react-test-renderer, vinext.

## Global Constraints

- This is an internal prototype with local simulated data only.
- Usernames bind only to Telegram channels or groups.
- Payment succeeds before target information is collected.
- Target information is due within 30 minutes; overdue orders enter manual handling without automatic refund.
- The user must confirm that the designated administrator was added before submitting target information.
- Completing a binding or unbinding requires a non-empty operator note; no screenshot is required.
- Expiry triggers administrator notification and manual unbinding.
- Existing number-rental, recharge, and verification-code flows must remain unchanged.

---

### Task 1: Username rental domain and fixtures

**Files:**
- Create: `prototype/app/username-rental-state.mjs`
- Modify: `prototype/app/prototype-state.mjs`
- Test: `prototype/tests/username-rental-state.test.mjs`

**Interfaces:**
- Produces `createUsernameRentalOrder`, `payUsernameRentalOrder`, `submitUsernameTargetProfile`, `claimUsernameDeliveryOrder`, `completeUsernameBinding`, `failUsernameBinding`, `synchronizeUsernameRentals`, `completeUsernameUnbinding`, `getUsernameAutoMatchPackageIds`, and `applyUsernamePackageSelection`.
- Collections are `usernameProducts`, `usernamePackages`, `usernameRentalOrders`, and `usernameAdminNotifications`.

- [ ] Write failing domain tests for the complete state machine, validation, idempotency, package matching, and fixture consistency.
- [ ] Run `node --test tests/username-rental-state.test.mjs` and verify failures are caused by the missing module.
- [ ] Implement immutable transitions and fixtures with explicit status guards.
- [ ] Re-run the focused test and commit the green domain behavior.

### Task 2: Shared persistence and migration

**Files:**
- Modify: `prototype/app/telegram-client-state.mjs`
- Test: `prototype/tests/telegram-client-state.test.mjs`

**Interfaces:**
- Upgrade persisted state from version 9 to version 10.
- Add client fields `selectedUsernameCategory`, `selectedUsernameId`, `selectedUsernamePackageId`, and `activeUsernameOrderId`.

- [ ] Write failing migration and malformed-payload tests.
- [ ] Run the focused state test and verify the version mismatch failure.
- [ ] Add v9-to-v10 migration, collection validation, and client defaults.
- [ ] Re-run the test and commit the green migration.

### Task 3: Username rental backend

**Files:**
- Create: `prototype/app/username-rental-admin.tsx`
- Modify: `prototype/app/rental-admin.tsx`
- Modify: `prototype/app/globals.css`
- Test: `prototype/tests/username-rental-admin.test.tsx`
- Test: `prototype/tests/rendered-html.test.mjs`

**Interfaces:**
- `UsernameRentalAdminPage` receives shared `state`, `setState`, `setToast`, current time, and an administrator Bot navigation callback.
- Page exposes pool, delivery-order, and package tabs with working dialogs and status-aware actions.

- [ ] Write failing renderer tests for menu navigation, three tabs, add/edit product, package automatic matching, order claiming, binding completion, and unbinding completion.
- [ ] Verify the focused tests fail because the page and menu do not exist.
- [ ] Implement the page and minimal scoped styles using existing admin components and terminology.
- [ ] Re-run focused tests and commit the green backend prototype.

### Task 4: Telegram customer username flow

**Files:**
- Create: `prototype/app/telegram-username-rental.tsx`
- Modify: `prototype/app/telegram-client.tsx`
- Modify: `prototype/app/globals.css`
- Test: `prototype/tests/telegram-username-rental.test.tsx`

**Interfaces:**
- `TelegramUsernameRental` receives shared business/client state mutation adapters and scene navigation callbacks.
- It creates and pays orders through the domain module, then submits channel/group information.

- [ ] Write failing interaction tests for category selection, product and package selection, payment, required target data, administrator confirmation, and waiting/bound result scenes.
- [ ] Verify focused tests fail because the username flow is not rendered.
- [ ] Implement the customer scenes using the existing Telegram message and inline-keyboard style.
- [ ] Re-run focused tests and commit the green customer flow.

### Task 5: TG administrator username notifications

**Files:**
- Modify: `prototype/app/tg-admin-bot.tsx`
- Modify: `prototype/app/username-rental-state.mjs`
- Test: `prototype/tests/tg-admin-bot.test.tsx`
- Test: `prototype/tests/username-rental-state.test.mjs`

**Interfaces:**
- Administrator inbox merges code-order notifications and username-order notifications without copying order state.
- Administrator actions call the same claim, complete, fail, and unbind transitions as the web backend.

- [ ] Write failing tests for paid-waiting-profile, submitted-profile, expiring, and unbind notifications plus cross-entry claiming.
- [ ] Verify focused tests fail on missing username notification cards.
- [ ] Render username order cards with stable action names and state-aware disabled behavior.
- [ ] Re-run focused tests and commit the green administrator flow.

### Task 6: End-to-end verification

**Files:**
- Modify only files required by findings from verification.

- [ ] Run `npm test` and resolve all regressions.
- [ ] Run `npm run lint` and confirm no new findings beyond the recorded baseline.
- [ ] Verify the customer purchase/profile flow, backend handling flow, and administrator Bot flow in the local browser.
- [ ] Verify no application console errors and no document-level horizontal overflow at the target widths.
- [ ] Restore demonstration data, commit final fixes, and keep the local server available at `http://localhost:3000/`.
