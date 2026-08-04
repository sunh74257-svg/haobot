# Task 2 Report: Telegram client decimal recharge flow

## Result

Implemented the Telegram client recharge prototype with a shared TRC20 address and a Task 1-backed unique two-decimal payable amount. The client no longer credits balance immediately from the amount picker.

## Implementation

- Added `RechargeAmountScene`, `RechargeOrderScene`, and `RechargeResultScene`.
- Added client-state adapters for create, detect, confirm, cancel, and expiry transitions. Each adapter delegates business mutations to Task 1 and updates only the client scene/current-order reference.
- Wired `RECHARGE`, `RECHARGE_ORDER`, and `RECHARGE_RESULT` into `TelegramClientPrototype`.
- Kept `rechargeReturnScene` intact when recharge starts from a pending rental order.
- Implemented stable mock transaction hashes derived from recharge order numbers and functional business-state detection/confirmation updates.
- Replaced successful-only recharge history rendering with all recharge orders, including status, exact amount, received amount, network, transaction hash summary, and time. Successful totals remain based on `rechargeRecords`.
- Added the requested React 19 component renderer dependencies.
- Updated the obsolete rendered-source expectation from the removed immediate-credit action to the new simulated-arrival action.

## TDD evidence

1. Client-state tests failed because the new recharge adapters were not exported.
2. Component tests failed because `telegram-recharge.tsx` did not exist.
3. Recharge-history test failed because the scene still read successful recharge records only.
4. Each production change was added after its corresponding failure and the focused suites were rerun to green.

## Verification

- Focused Task 2 tests: 50 passed, 0 failed.
- `npm test`: typecheck passed, production build passed, 123 tests passed, 0 failed.
- Directed ESLint passed for all changed files; `telegram-client.tsx` was checked with the repository's pre-existing `no-explicit-any` violations excluded, while all other lint rules remained enabled.
- `git diff --check`: passed.

## Self-review

- Confirmed the exact payable amount is the primary order value and the required instruction copy is verbatim.
- Confirmed address and amount copy actions pass the displayed values.
- Confirmed terminal orders disable refresh/simulate/cancel confirmation actions.
- Confirmed client state does not duplicate balance.
- Confirmed Task 1 remains the only recharge business-state implementation.

## Concerns

- `react-test-renderer` emits its upstream React deprecation notice during tests, but the requested version works and all tests pass.
- `npm install` reports 18 existing dependency audit findings (1 low, 4 moderate, 13 high); dependency remediation was outside Task 2 scope.

## Fix round 1

Addressed all open review findings:

- Terminal success, cancelled, and expired scenes now preserve the exact action names `刷新到账`, `模拟到账`, and `取消充值` as disabled controls.
- The result return action now follows `rechargeReturnScene`, including `返回订单` back to `ORDER_PENDING` when recharge began from a pending rental order.
- Added `settleClientRechargeOrder`, which performs detection and confirms only a genuinely `DETECTED` order. The Telegram client uses one functional business-state update for this atomic result.
- Recharge orders with zero remaining time disable simulation and cancellation before refresh transitions them to `EXPIRED`.
- Removed the obsolete `rechargeClientBalance` export and migrated legacy client-state test funding to the Task 1 exact-amount order flow.
- Added real `TelegramClientPrototype` renderer tests for success, cancellation, dynamic return routing, and expiry refresh behavior.

Fix-round verification:

- Focused Task 2 tests: 54 passed, 0 failed.
- `npm test`: typecheck passed, production build passed, 127 tests passed, 0 failed.

## Fix round 2

- Moved the complete `settleClientRechargeOrder(current, ...)` call inside the functional `setBusinessState` updater so it operates on React's latest queued business state.
- Kept the client scene transition independent, as `RECHARGE_RESULT`, without computing a replacement business snapshot from render-time state.
- Added a real `TelegramClientPrototype` batching regression test that queues an unrelated business clock update immediately before simulated arrival and verifies both the clock change and successful recharge survive.

Fix-round-2 verification:

- Focused Task 2 tests: 55 passed, 0 failed.
- `npm test`: typecheck passed, production build passed, 128 tests passed, 0 failed.
- Directed ESLint and `git diff --check`: passed.
