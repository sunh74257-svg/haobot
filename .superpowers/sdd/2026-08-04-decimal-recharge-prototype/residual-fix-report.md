# Decimal Recharge Residual Fix Report

## Outcome

Status: DONE

Fix base: `b7d0d254817787a7dcb64cd7258aa47d3f8b2d51`

This correction is limited to the four load-bearing findings in `final-re-review.md`.

## Finding Resolution

- Persisted state is now schema v4. A narrowly validated v3-to-v4 migration accepts the real field shape serialized by base commit `513f7a4`, preserves users and balances, rentals, recharge orders and records, account ledger rows, asset purchase records, client references, and prior configurable values, then derives immutable order snapshots and the three new settings defaults before full v4 validation. Malformed v3 state still falls back safely.
- Reconfirming a `SUCCESS` order after the user is frozen verifies the existing idempotent effects and returns a deeply equal cloned state. It does not rewrite the terminal order and still has exactly one balance credit, recharge record, and ledger row.
- Orders now snapshot `requiredConfirmations` separately from actual `confirmations`. Creation starts at `0`, simulated detection advances to `1`, and success advances to the snapshotted threshold. Persistence validates both values against the order status, and the backend continues to label the actual count as `到账确认数`.
- Backend confirmation keeps the functional business updater pure. A tokenized post-commit effect publishes success or review feedback once; immediate validation errors are reported from the click action. The StrictMode regression observes one toast and no updater warning.

## TDD Evidence

- Baseline: `npm test` — typecheck passed, production build passed, 155 tests passed, 0 failed.
- RED focused run: 89 tests total, 84 passed and 5 failed. The failures were the v4 migration/version assertion, separated confirmation snapshot/progress assertions, frozen-after-success deep idempotency assertion, and StrictMode duplicate feedback assertion (two toasts observed).
- GREEN focused run:
  - `node --import tsx --test tests/telegram-client-state.test.mjs tests/recharge-order-state.test.mjs tests/recharge-admin.test.tsx`
  - 89 passed, 0 failed.
- Persistence helper follow-up: `node --test tests/telegram-client-state.test.mjs` — 46 passed, 0 failed.

## Final Verification

- `npm run typecheck` — exit 0.
- Targeted ESLint over the seven changed source/test files — exit 0, no output.
- `npm test` — typecheck passed, production build passed, 160 tests passed, 0 failed.
- `git diff --check` — exit 0.
- `git diff --check a6df090..HEAD` — exit 0 after the residual commit.

The test runner continues to print the repository's existing `react-test-renderer is deprecated` notices; they are upstream notices and not test failures.

## Scope Review

- Changed only persistence/schema migration, recharge confirmation semantics, confirmation-count state, backend confirmation feedback orchestration, their focused tests, and this report.
- No wallet, blockchain node, payment provider, private-key, withdrawal, refund, or unrelated UI functionality was added.

## Concerns

None.
