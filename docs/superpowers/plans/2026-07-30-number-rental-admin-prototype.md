# Number Rental Admin Prototype Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a browser-ready, high-fidelity Chinese admin prototype for managing rental numbers, packages, pending payments, and active rentals.

**Architecture:** Use a Vue 3 single-page application with four routed pages inside a shared admin shell. Pinia owns one in-memory prototype state so number, package, rental, dashboard, and action-record data update consistently across pages; refreshing restores fixture data. Element Plus provides admin controls while scoped CSS recreates the supplied dark-blue, dense enterprise layout.

**Tech Stack:** Vue 3.5, TypeScript 5.7, Vite 6, Vue Router 4, Pinia 3, Element Plus 2.9, ECharts 5.6, Vitest 3, Vue Test Utils 2.4, Playwright 1.51.

## Global Constraints

- Only four sidebar menus: 租赁概览、号码池管理、套餐管理、租赁管理.
- Use local front-end fixture data only; do not add Java, APIs, databases, authentication, or payment integrations.
- Match the supplied admin visual language: dark-blue fixed sidebar, white toolbar and tabs, light-gray canvas, dense filters and tables, blue primary actions.
- Support desktop widths of 1280 pixels and above; allow table horizontal scrolling below the ideal width.
- Keep number, package, rental, dashboard, and action-record state synchronized after prototype actions.
- Restore initial fixture data after a full browser refresh.
- Require an operation reason and a confirmation step for cancellation, termination, forced release, renewal, usage adjustment, unlimited upgrade, and manual payment confirmation.
- Do not add user management, coupons, balance flows, parameter configuration, standalone operation logs, or reporting pages.

---

## Planned File Structure

```text
.
├── index.html
├── package.json
├── playwright.config.ts
├── tsconfig.json
├── vite.config.ts
├── src
│   ├── App.vue
│   ├── main.ts
│   ├── styles
│   │   └── theme.css
│   ├── router
│   │   └── index.ts
│   ├── types
│   │   └── rental.ts
│   ├── data
│   │   └── fixtures.ts
│   ├── stores
│   │   ├── prototype.ts
│   │   └── prototype.spec.ts
│   ├── utils
│   │   ├── format.ts
│   │   └── format.spec.ts
│   ├── layout
│   │   ├── AdminLayout.vue
│   │   ├── SidebarNav.vue
│   │   └── TopTabs.vue
│   ├── components
│   │   ├── MetricCard.vue
│   │   ├── StatusTag.vue
│   │   ├── NumberFormDialog.vue
│   │   ├── NumberImportDialog.vue
│   │   ├── PackageFormDialog.vue
│   │   ├── RentalActionDialog.vue
│   │   └── RentalDetailDrawer.vue
│   └── pages
│       ├── OverviewPage.vue
│       ├── NumbersPage.vue
│       ├── PackagesPage.vue
│       └── RentalsPage.vue
└── tests
    ├── admin-navigation.spec.ts
    └── rental-workflow.spec.ts
```

## Shared Interfaces

Create these exact exported types in `src/types/rental.ts`:

```ts
export type NumberStatus =
  | 'AVAILABLE'
  | 'LOCKED'
  | 'RENTED'
  | 'DISABLED'
  | 'MAINTENANCE'

export type RentalStatus =
  | 'PENDING_PAYMENT'
  | 'ACTIVE'
  | 'QUOTA_USED'
  | 'EXPIRED'
  | 'CANCELLED'
  | 'TERMINATED'

export type PaymentStatus = 'UNPAID' | 'PAID' | 'FAILED' | 'REFUNDED'
export type PaymentMethod = 'BALANCE' | 'TRANSFER' | 'OKPAY'
export type PackageMode = 'LIMITED' | 'UNLIMITED'
export type NumberCategory = 'NO_FOUR' | 'HAS_FOUR'

export interface RentalNumber {
  id: number
  phoneNumber: string
  countryCode: string
  category: NumberCategory
  status: NumberStatus
  prices: Record<30 | 60 | 90, number>
  currentUser?: string
  rentalId?: number
  startedAt?: string
  endsAt?: string
  rentalCount: number
  revenue: number
  createdAt: string
}

export interface RentalPackage {
  id: number
  name: string
  category: NumberCategory | 'ALL'
  durationDays: 30 | 60 | 90
  mode: PackageMode
  includedUsageCount: number | null
  basePrice: number
  unlimitedExtraFee: number
  enabled: boolean
  sort: number
}

export interface UsageRecord {
  id: number
  platform: string
  receivedAt: string
  verificationCode: string
  deducted: boolean
  result: 'SUCCESS' | 'FAILED' | 'DUPLICATE'
}

export interface ActionRecord {
  id: number
  action: string
  reason: string
  operator: string
  createdAt: string
  summary: string
}

export interface RentalBusiness {
  id: number
  orderNo: string
  rentalNo?: string
  userName: string
  userId: string
  numberId: number
  packageId: number
  durationDays: 30 | 60 | 90
  packageMode: PackageMode
  totalUsageCount: number | null
  usedUsageCount: number
  originalAmount: number
  extraAmount: number
  discountAmount: number
  payableAmount: number
  paidAmount: number
  paymentMethod: PaymentMethod
  paymentStatus: PaymentStatus
  rentalStatus: RentalStatus
  expiresAt?: string
  startedAt?: string
  endsAt?: string
  createdAt: string
  usageRecords: UsageRecord[]
  actionRecords: ActionRecord[]
}

export type RentalActionType =
  | 'CONFIRM_PAYMENT'
  | 'CANCEL'
  | 'RENEW'
  | 'ADJUST_USAGE'
  | 'UPGRADE_UNLIMITED'
  | 'TERMINATE'
  | 'FORCE_RELEASE'

export interface RentalActionPayload {
  type: RentalActionType
  reason: string
  durationDays?: 30 | 60 | 90
  usageDelta?: number
}
```

---

### Task 1: Application shell and test harness

**Files:**
- Create: `package.json`
- Create: `index.html`
- Create: `tsconfig.json`
- Create: `vite.config.ts`
- Create: `playwright.config.ts`
- Create: `src/main.ts`
- Create: `src/App.vue`
- Create: `src/router/index.ts`
- Create: `src/styles/theme.css`
- Create: `src/layout/AdminLayout.vue`
- Create: `src/layout/SidebarNav.vue`
- Create: `src/layout/TopTabs.vue`
- Create: `tests/admin-navigation.spec.ts`

**Interfaces:**
- Consumes: none.
- Produces: named routes `overview`, `numbers`, `packages`, and `rentals`; `AdminLayout` router shell; persistent top-tab navigation.

- [ ] **Step 1: Create the package and build configuration**

Use these scripts and dependencies in `package.json`:

```json
{
  "name": "haobot-rental-admin-prototype",
  "private": true,
  "version": "0.1.0",
  "type": "module",
  "scripts": {
    "dev": "vite --host 0.0.0.0",
    "build": "vue-tsc -b && vite build",
    "test": "vitest run",
    "test:e2e": "playwright test",
    "check": "npm run test && npm run build"
  },
  "dependencies": {
    "@element-plus/icons-vue": "^2.3.1",
    "echarts": "^5.6.0",
    "element-plus": "^2.9.5",
    "pinia": "^3.0.1",
    "vue": "^3.5.13",
    "vue-echarts": "^7.0.3",
    "vue-router": "^4.5.0"
  },
  "devDependencies": {
    "@playwright/test": "^1.51.1",
    "@vitejs/plugin-vue": "^5.2.3",
    "@vue/test-utils": "^2.4.6",
    "jsdom": "^26.0.0",
    "typescript": "~5.7.2",
    "vite": "^6.2.0",
    "vitest": "^3.0.8",
    "vue-tsc": "^2.2.8"
  }
}
```

Configure Vite for Vue, Vitest with `jsdom`, and Playwright against `http://127.0.0.1:5173`.

- [ ] **Step 2: Write the failing navigation test**

Create `tests/admin-navigation.spec.ts`:

```ts
import { expect, test } from '@playwright/test'

test('opens all four rental admin pages and maintains top tabs', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: '租赁概览' })).toBeVisible()

  for (const label of ['号码池管理', '套餐管理', '租赁管理']) {
    await page.getByRole('menuitem', { name: label }).click()
    await expect(page.getByRole('heading', { name: label })).toBeVisible()
  }

  await expect(page.locator('[data-testid="top-tab"]')).toHaveCount(4)
})
```

- [ ] **Step 3: Run the end-to-end test to verify it fails**

Run: `npm install && npx playwright install chromium && npm run test:e2e -- tests/admin-navigation.spec.ts`

Expected: FAIL because the Vue shell and routes do not exist.

- [ ] **Step 4: Implement the admin shell**

Create four lazy-loaded routes in `src/router/index.ts`:

```ts
export const routes = [
  { path: '/', name: 'overview', component: () => import('../pages/OverviewPage.vue'), meta: { title: '租赁概览' } },
  { path: '/numbers', name: 'numbers', component: () => import('../pages/NumbersPage.vue'), meta: { title: '号码池管理' } },
  { path: '/packages', name: 'packages', component: () => import('../pages/PackagesPage.vue'), meta: { title: '套餐管理' } },
  { path: '/rentals', name: 'rentals', component: () => import('../pages/RentalsPage.vue'), meta: { title: '租赁管理' } }
]
```

Implement a 232-pixel dark-blue sidebar, a 52-pixel white toolbar, and a 42-pixel top-tab strip. `TopTabs.vue` stores opened route names in component state, keeps the overview tab fixed, and marks every tab with `data-testid="top-tab"`.

Create temporary page components with the exact page headings so navigation can pass before deeper page work.

- [ ] **Step 5: Run the navigation test**

Run: `npm run test:e2e -- tests/admin-navigation.spec.ts`

Expected: PASS with all four headings and four open tabs visible.

- [ ] **Step 6: Commit the shell**

```bash
git add package.json package-lock.json index.html tsconfig.json vite.config.ts playwright.config.ts src tests/admin-navigation.spec.ts
git commit -m "feat: scaffold rental admin shell"
```

---

### Task 2: Domain fixtures, formatters, and synchronized prototype store

**Files:**
- Create: `src/types/rental.ts`
- Create: `src/data/fixtures.ts`
- Create: `src/utils/format.ts`
- Create: `src/utils/format.spec.ts`
- Create: `src/stores/prototype.ts`
- Create: `src/stores/prototype.spec.ts`

**Interfaces:**
- Consumes: types defined in the Shared Interfaces section.
- Produces: `usePrototypeStore()`, `formatMoney(value)`, `formatDateTime(value)`, `remainingDays(endsAt)`, and store action `applyRentalAction(rentalId, payload)`.

- [ ] **Step 1: Write failing formatter tests**

Create `src/utils/format.spec.ts`:

```ts
import { describe, expect, it } from 'vitest'
import { formatMoney, remainingDays } from './format'

describe('rental formatters', () => {
  it('formats U amounts with two decimals', () => {
    expect(formatMoney(65)).toBe('65.00 U')
  })

  it('never returns a negative remaining day count', () => {
    expect(remainingDays('2026-01-01T00:00:00Z', new Date('2026-07-30T00:00:00Z'))).toBe(0)
  })
})
```

- [ ] **Step 2: Write failing store workflow tests**

Create `src/stores/prototype.spec.ts`:

```ts
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it } from 'vitest'
import { usePrototypeStore } from './prototype'

describe('prototype rental workflows', () => {
  beforeEach(() => setActivePinia(createPinia()))

  it('confirms a pending payment and rents its number', () => {
    const store = usePrototypeStore()
    const pending = store.rentals.find(item => item.rentalStatus === 'PENDING_PAYMENT')!

    store.applyRentalAction(pending.id, {
      type: 'CONFIRM_PAYMENT',
      reason: '线下转账已核实'
    })

    expect(pending.paymentStatus).toBe('PAID')
    expect(pending.rentalStatus).toBe('ACTIVE')
    expect(pending.rentalNo).toMatch(/^GYR/)
    expect(store.numberById(pending.numberId)?.status).toBe('RENTED')
  })

  it('releases a number when an active rental is terminated', () => {
    const store = usePrototypeStore()
    const active = store.rentals.find(item => item.rentalStatus === 'ACTIVE')!

    store.applyRentalAction(active.id, {
      type: 'TERMINATE',
      reason: '用户申请提前终止'
    })

    expect(active.rentalStatus).toBe('TERMINATED')
    expect(store.numberById(active.numberId)?.status).toBe('AVAILABLE')
  })

  it('adds renewal days without discarding the current end date', () => {
    const store = usePrototypeStore()
    const active = store.rentals.find(item => item.rentalStatus === 'ACTIVE')!
    const previousEnd = new Date(active.endsAt!).getTime()

    store.applyRentalAction(active.id, {
      type: 'RENEW',
      reason: '用户续租',
      durationDays: 30
    })

    expect(new Date(active.endsAt!).getTime() - previousEnd).toBe(30 * 86_400_000)
  })
})
```

- [ ] **Step 3: Run unit tests to verify they fail**

Run: `npm run test -- src/utils/format.spec.ts src/stores/prototype.spec.ts`

Expected: FAIL because the formatters, fixtures, and store do not exist.

- [ ] **Step 4: Implement fixtures and formatters**

Create at least:

- 18 numbers spanning all five number statuses and both categories.
- 6 packages matching the 30, 60, and 90 day limited and unlimited examples.
- 10 rental businesses spanning all six rental statuses and all three payment methods.
- 3 usage records and 2 action records attached to at least one active rental.

Implement:

```ts
export const formatMoney = (value: number) => `${value.toFixed(2)} U`

export const remainingDays = (endsAt: string, now = new Date()) =>
  Math.max(0, Math.ceil((new Date(endsAt).getTime() - now.getTime()) / 86_400_000))

export const formatDateTime = (value?: string) =>
  value ? new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false
  }).format(new Date(value)) : '—'
```

- [ ] **Step 5: Implement the prototype store**

`usePrototypeStore()` clones fixture arrays on creation and exports:

```ts
const numberById = (id: number) => numbers.find(item => item.id === id)
const packageById = (id: number) => packages.find(item => item.id === id)
const rentalById = (id: number) => rentals.find(item => item.id === id)
const metrics = computed(() => ({
  total: numbers.length,
  available: numbers.filter(item => item.status === 'AVAILABLE').length,
  locked: numbers.filter(item => item.status === 'LOCKED').length,
  rented: numbers.filter(item => item.status === 'RENTED').length,
  expiringSoon: rentals.filter(isExpiringWithinSevenDays).length,
  todayOrders: rentals.filter(isCreatedToday).length,
  todayRevenue: rentals.filter(isPaidToday).reduce((sum, item) => sum + item.paidAmount, 0)
}))
```

Implement `applyRentalAction` with exact guards:

- Reject a blank `reason`.
- `CONFIRM_PAYMENT` only accepts `PENDING_PAYMENT`; set payment to `PAID`, rental to `ACTIVE`, generate `rentalNo`, set `startedAt` and `endsAt`, and bind the number as `RENTED`.
- `CANCEL` only accepts `PENDING_PAYMENT`; set rental to `CANCELLED` and release the locked number.
- `RENEW` only accepts `ACTIVE` or `QUOTA_USED`; add `durationDays` to the existing `endsAt`.
- `ADJUST_USAGE` only accepts `ACTIVE` or `QUOTA_USED`; change the total quota by `usageDelta`, clamp at used count, and derive `ACTIVE` or `QUOTA_USED`.
- `UPGRADE_UNLIMITED` only accepts limited `ACTIVE` or `QUOTA_USED`; set mode to `UNLIMITED`, total count to `null`, and status to `ACTIVE`.
- `TERMINATE` and `FORCE_RELEASE` only accept `ACTIVE` or `QUOTA_USED`; set status to `TERMINATED` and release the number.
- Append one `ActionRecord` for every successful action.

- [ ] **Step 6: Run unit tests**

Run: `npm run test -- src/utils/format.spec.ts src/stores/prototype.spec.ts`

Expected: PASS for formatter, payment confirmation, termination, and renewal behavior.

- [ ] **Step 7: Commit the domain state**

```bash
git add src/types src/data src/utils src/stores
git commit -m "feat: add synchronized rental prototype state"
```

---

### Task 3: Overview and number-pool workflows

**Files:**
- Create: `src/components/MetricCard.vue`
- Create: `src/components/StatusTag.vue`
- Create: `src/components/NumberFormDialog.vue`
- Create: `src/components/NumberImportDialog.vue`
- Modify: `src/pages/OverviewPage.vue`
- Modify: `src/pages/NumbersPage.vue`
- Create: `tests/number-pool.spec.ts`

**Interfaces:**
- Consumes: `usePrototypeStore()`, `formatMoney`, `formatDateTime`, `remainingDays`.
- Produces: overview links that route to `rentals`; editable and importable number-pool table; `StatusTag` supporting number, payment, and rental statuses.

- [ ] **Step 1: Write the failing number-pool end-to-end test**

Create `tests/number-pool.spec.ts`:

```ts
import { expect, test } from '@playwright/test'

test('filters numbers and imports valid unique rows', async ({ page }) => {
  await page.goto('/numbers')
  await page.getByPlaceholder('输入完整号码').fill('0576')
  await page.getByRole('button', { name: '查询' }).click()
  await expect(page.locator('tbody tr')).toHaveCount(1)

  await page.getByRole('button', { name: '批量导入' }).click()
  await page.getByLabel('号码内容').fill('+888 0123 5678\\n+888 0576 3924\\ninvalid')
  await page.getByRole('button', { name: '开始校验' }).click()

  await expect(page.getByText('成功 1 条')).toBeVisible()
  await expect(page.getByText('重复 1 条')).toBeVisible()
  await expect(page.getByText('格式错误 1 条')).toBeVisible()
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm run test:e2e -- tests/number-pool.spec.ts`

Expected: FAIL because the overview and number-pool interfaces are still placeholders.

- [ ] **Step 3: Implement shared cards and status tags**

`MetricCard.vue` accepts `label`, `value`, `unit`, `tone`, and `trend`.

`StatusTag.vue` maps statuses to Chinese labels and Element Plus tag types:

```ts
const statusMap = {
  AVAILABLE: ['可租', 'success'],
  LOCKED: ['锁定中', 'warning'],
  RENTED: ['已租', 'primary'],
  DISABLED: ['已停用', 'info'],
  MAINTENANCE: ['维护中', 'danger'],
  PENDING_PAYMENT: ['待支付', 'warning'],
  ACTIVE: ['使用中', 'success'],
  QUOTA_USED: ['次数用完', 'danger'],
  EXPIRED: ['已过期', 'info'],
  CANCELLED: ['已取消', 'info'],
  TERMINATED: ['已终止', 'danger'],
  UNPAID: ['未支付', 'warning'],
  PAID: ['已支付', 'success'],
  FAILED: ['支付失败', 'danger'],
  REFUNDED: ['已退款', 'info']
} as const
```

- [ ] **Step 4: Implement the overview page**

Render seven metric cards from `store.metrics`, one ECharts seven-day line/bar combination, one ECharts status donut, a five-row recent rental table, and a five-row expiring-soon table. Clicking a business number navigates to `/rentals?focus=<id>`.

- [ ] **Step 5: Implement the number-pool page**

Add:

- Inline filter form for number, country code, category, status, user, and date range.
- Data table with sticky action column and horizontal scrolling.
- Pagination set to 10 rows per page.
- Add/edit dialog validating phone format `/^\\+\\d{3}\\s\\d{4}\\s\\d{4}$/`.
- Import dialog that splits newline input, normalizes whitespace, compares with current numbers, and displays categorized validation results.
- Row actions for edit, enable/disable, maintenance, forced release, and rental detail.

Forced release opens `RentalActionDialog` when the number has an active rental; otherwise disable the action.

- [ ] **Step 6: Run the page test**

Run: `npm run test:e2e -- tests/number-pool.spec.ts`

Expected: PASS with one filtered row and the 1/1/1 import validation summary.

- [ ] **Step 7: Commit overview and number pool**

```bash
git add src/components src/pages/OverviewPage.vue src/pages/NumbersPage.vue tests/number-pool.spec.ts
git commit -m "feat: build rental overview and number pool"
```

---

### Task 4: Package management and consolidated rental workflows

**Files:**
- Create: `src/components/PackageFormDialog.vue`
- Create: `src/components/RentalActionDialog.vue`
- Create: `src/components/RentalDetailDrawer.vue`
- Modify: `src/pages/PackagesPage.vue`
- Modify: `src/pages/RentalsPage.vue`
- Create: `tests/rental-workflow.spec.ts`

**Interfaces:**
- Consumes: `usePrototypeStore()`, `applyRentalAction`, `StatusTag`, and shared domain types.
- Produces: package create/edit/duplicate toggles; consolidated rental table; details and action workflows.

- [ ] **Step 1: Write the failing rental workflow test**

Create `tests/rental-workflow.spec.ts`:

```ts
import { expect, test } from '@playwright/test'

test('confirms payment and shows the active rental result', async ({ page }) => {
  await page.goto('/rentals')
  await page.getByRole('tab', { name: '待支付' }).click()
  await page.locator('tbody tr').first().getByRole('button', { name: '查看详情' }).click()

  await page.getByRole('button', { name: '人工确认支付' }).click()
  await page.getByLabel('操作原因').fill('财务已核对到账')
  await page.getByRole('button', { name: '确认处理' }).click()

  await expect(page.getByText('支付状态已更新为已支付')).toBeVisible()
  await expect(page.getByText('使用中')).toBeVisible()
})

test('requires a reason before terminating a rental', async ({ page }) => {
  await page.goto('/rentals')
  await page.locator('tbody tr').filter({ hasText: '使用中' }).first().getByRole('button', { name: '查看详情' }).click()
  await page.getByRole('button', { name: '提前终止' }).click()
  await page.getByRole('button', { name: '确认处理' }).click()
  await expect(page.getByText('请填写操作原因')).toBeVisible()
})
```

- [ ] **Step 2: Run the workflow test to verify it fails**

Run: `npm run test:e2e -- tests/rental-workflow.spec.ts`

Expected: FAIL because the consolidated rental drawer and action dialogs do not exist.

- [ ] **Step 3: Implement package management**

Render the six fixture packages with filters for category, duration, mode, and enabled status.

`PackageFormDialog.vue` must:

- Show included usage count only for `LIMITED`.
- Show unlimited monthly extra fee only for `UNLIMITED`.
- Calculate final price as `basePrice + unlimitedExtraFee * (durationDays / 30)`.
- Validate positive base price, non-negative extra fee, and limited count of at least one.
- Support create, edit, and copy flows.

Enable/disable actions mutate store state and display a success message.

- [ ] **Step 4: Implement consolidated rental management**

`RentalsPage.vue` contains:

- Tabs: 全部租赁、待支付、即将到期.
- Filters specified in the design.
- One dense table that changes the final duration column between payment countdown and remaining rental days.
- Pagination at 10 rows per page.
- A details button opening `RentalDetailDrawer`.
- Query-string support for `?focus=<id>` from the overview or number pool.

`RentalDetailDrawer.vue` contains tabs:

- 基本信息
- 金额与支付
- 租赁状态
- 使用记录
- 处理记录

It exposes `action` events carrying a `RentalActionType`.

`RentalActionDialog.vue`:

- Always displays a required reason field.
- Shows a duration selector for `RENEW`.
- Shows an integer delta field for `ADJUST_USAGE`.
- Shows before/after comparison rows for every action.
- Emits `confirm` with a valid `RentalActionPayload`.

- [ ] **Step 5: Connect all rental actions**

Call `store.applyRentalAction(selectedRental.id, payload)`. Keep the drawer open and update its displayed status after success.

Use these exact success messages:

- `CONFIRM_PAYMENT`: `支付状态已更新为已支付`
- `CANCEL`: `待支付订单已取消`
- `RENEW`: `租赁到期时间已更新`
- `ADJUST_USAGE`: `可用次数已调整`
- `UPGRADE_UNLIMITED`: `套餐已升级为无限次`
- `TERMINATE`: `租赁已提前终止，号码已释放`
- `FORCE_RELEASE`: `号码已强制释放`

- [ ] **Step 6: Run the rental workflow tests**

Run: `npm run test:e2e -- tests/rental-workflow.spec.ts`

Expected: PASS for payment confirmation and required termination reason.

- [ ] **Step 7: Run all unit and end-to-end tests**

Run: `npm run test && npm run test:e2e`

Expected: all formatter, store, navigation, number-pool, and rental-workflow tests pass.

- [ ] **Step 8: Commit package and rental workflows**

```bash
git add src/components src/pages/PackagesPage.vue src/pages/RentalsPage.vue tests/rental-workflow.spec.ts
git commit -m "feat: add package and rental management workflows"
```

---

### Task 5: Visual polish, browser QA, and delivery verification

**Files:**
- Modify: `src/styles/theme.css`
- Modify: `src/layout/AdminLayout.vue`
- Modify: `src/layout/SidebarNav.vue`
- Modify: `src/layout/TopTabs.vue`
- Modify: `src/pages/OverviewPage.vue`
- Modify: `src/pages/NumbersPage.vue`
- Modify: `src/pages/PackagesPage.vue`
- Modify: `src/pages/RentalsPage.vue`
- Create: `.gitignore`

**Interfaces:**
- Consumes: all completed pages and workflows.
- Produces: responsive, visually consistent, verified prototype.

- [ ] **Step 1: Add repository hygiene**

Create `.gitignore`:

```gitignore
node_modules/
dist/
playwright-report/
test-results/
.DS_Store
*.log
```

- [ ] **Step 2: Apply the supplied admin visual system**

Define exact theme tokens in `src/styles/theme.css`:

```css
:root {
  --sidebar-bg: #263b52;
  --sidebar-active: #1f4d78;
  --sidebar-text: #c9d3df;
  --primary: #3b82f6;
  --canvas: #f4f6f9;
  --panel: #ffffff;
  --border: #e5e9f0;
  --text: #303847;
  --muted: #8a94a3;
  --success: #25a66a;
  --warning: #ee9b32;
  --danger: #e45b64;
}
```

Use 14-pixel base text, 12-pixel table metadata, 6-pixel control radii, subtle 1-pixel borders, and card shadows no stronger than `0 2px 8px rgb(37 51 67 / 6%)`.

- [ ] **Step 3: Inspect at target viewport sizes**

Run the Vite server and inspect pages at:

- 1920 × 1080
- 1440 × 900
- 1280 × 800

Verify:

- Sidebar remains fixed and readable.
- Header and tab strip do not overlap content.
- Filter forms wrap without clipped buttons.
- Tables scroll horizontally instead of compressing unreadably.
- Drawers fit within the viewport and keep action bars visible.
- Charts resize without console warnings.

- [ ] **Step 4: Verify keyboard and feedback behavior**

Check:

- Dialogs close on Escape when no unsaved input exists.
- Focus enters the first editable field when a dialog opens.
- Disabled actions include an explanatory tooltip.
- Required reason validation is visible next to the field.
- Success messages match Task 4 exactly.

- [ ] **Step 5: Run the complete verification suite**

Run:

```bash
npm run test
npm run build
npm run test:e2e
```

Expected:

- Vitest exits with code 0.
- `vue-tsc` and Vite build exit with code 0.
- Every Playwright test exits with code 0.
- No TypeScript errors, missing-route errors, or unhandled browser exceptions.

- [ ] **Step 6: Commit the verified prototype**

```bash
git add .gitignore src
git commit -m "style: polish and verify rental admin prototype"
```

