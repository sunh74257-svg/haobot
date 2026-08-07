"use client";

import {
  CircleDollarSign,
  FileText,
  Search,
  Snowflake,
  UsersRound,
  WalletCards,
  X,
} from "lucide-react";
import {
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from "react";
import { Pagination } from "./admin-ui";
import { RechargeOrdersPanel, RechargeSettingsPanel } from "./recharge-admin";
import {
  createPrototypeState,
  formatDateTime,
  paginateRows,
} from "./prototype-state.mjs";
import {
  adjustUserBalance,
  getUserCenterMetrics,
  getUserDetail,
  setUserFrozen,
} from "./user-account-state.mjs";
import {
  getUserBalanceUsage,
  getUserBalanceUsageRows,
} from "./user-balance-usage.mjs";
import {
  formatMoney,
  formatSignedMoney,
  GlobalUserFundLedger,
  UserBalanceSummary,
  UserFundLedger,
  type FundPreset,
} from "./user-funds";

type DetailTab =
  | "overview"
  | "funds"
  | "rentals"
  | "assets";
type UserCenterTab = "account" | "funds" | "orders" | "settings";

type AdjustmentForm = {
  direction: "CREDIT" | "DEBIT";
  amount: string;
  reason: string;
};

type BalanceAdjustmentInput = AdjustmentForm & {
  operator: string;
  nowIso: string;
};

type BusinessState = ReturnType<typeof createPrototypeState>;
type User = BusinessState["users"][number];
type UserListItem = User & {
  currentBalance: number;
  cumulativeRecharge: number;
  cumulativeSpend: number;
  adminNetAdjustment: number;
  isBalanced: boolean;
  latestTransactionAt: string | null;
};
type AssetPurchase = BusinessState["assetPurchaseRecords"][number];
type Rental = BusinessState["rentals"][number];
type UserDetail = {
  user: User;
  assetPurchases: AssetPurchase[];
  rentals: Rental[];
};

type UserAdminPageProps = {
  state: BusinessState;
  setState: Dispatch<SetStateAction<BusinessState>>;
  setToast: (message: string) => void;
  nowIso: string;
  onOpenRental?: (referenceNo: string) => void;
};

export function createBalanceAdjustmentUpdater(
  userId: string,
  input: BalanceAdjustmentInput,
) {
  return (current: BusinessState) =>
    adjustUserBalance(current, userId, input) as BusinessState;
}

const detailTabs: { key: DetailTab; label: string }[] = [
  { key: "overview", label: "账户总览" },
  { key: "funds", label: "资金明细" },
  { key: "rentals", label: "租赁记录" },
  { key: "assets", label: "资产历史" },
];

const userCenterTabs = [
  ["account", "用户账户"],
  ["funds", "资金明细"],
  ["orders", "充值订单"],
  ["settings", "充值配置"],
] as const;

const money = formatMoney;

const dateTime = (value?: string | null) => formatDateTime(value);

const FUND_HIGHLIGHT_DURATION_MS = 2_400;

function isWithinFundHighlightWindow(
  transactionAt: string | null,
  now: string,
) {
  if (!transactionAt) return false;
  const age = Date.parse(now) - Date.parse(transactionAt);
  return Number.isFinite(age) && age >= 0 && age < FUND_HIGHLIGHT_DURATION_MS;
}

const accountStatusLabel: Record<string, string> = {
  ACTIVE: "正常",
  FROZEN: "已冻结",
};

const assetTypeLabel: Record<string, string> = {
  ANONYMOUS_NUMBER: "匿名号码",
  USERNAME: "用户名",
};

const fundCategoryLabel: Record<string, string> = {
  RECHARGE: "充值",
  NUMBER_RENTAL: "号码租赁",
  RENTAL_RENEWAL: "续租",
  PACKAGE_UPGRADE: "套餐升级",
  OTHER_CONSUMPTION: "其他消费",
  ADMIN_CREDIT: "后台加款",
  ADMIN_DEBIT: "后台扣款",
};

const rentalStatusLabel: Record<string, string> = {
  PENDING_PAYMENT: "待支付",
  ACTIVE: "使用中",
  QUOTA_USED: "次数用完",
  EXPIRED: "已过期",
  CANCELLED: "已取消",
  TERMINATED: "已终止",
  COMPLETED: "已完成",
};

export default function UserAdminPage({
  state,
  setState,
  setToast,
  nowIso,
  onOpenRental,
}: UserAdminPageProps) {
  const [userCenterTab, setUserCenterTab] = useState<UserCenterTab>("account");
  const [draftKeyword, setDraftKeyword] = useState("");
  const [draftStatus, setDraftStatus] = useState("");
  const [filters, setFilters] = useState({ keyword: "", status: "" });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<DetailTab>("overview");
  const [fundPreset, setFundPreset] = useState<FundPreset>("ALL");
  const [focusedRechargeNo, setFocusedRechargeNo] = useState<string | null>(null);
  const [adjustingUserId, setAdjustingUserId] = useState<string | null>(null);
  const [adjustment, setAdjustment] = useState<AdjustmentForm>({
    direction: "CREDIT",
    amount: "",
    reason: "",
  });
  const [adjustmentError, setAdjustmentError] = useState("");
  const [freezeUserId, setFreezeUserId] = useState<string | null>(null);
  const notifiedMissingUserId = useRef<string | null>(null);

  const metrics = getUserCenterMetrics(state, nowIso);
  const filteredRows = getUserBalanceUsageRows(state, filters);
  const pageData = paginateRows(filteredRows, page, pageSize) as {
    rows: UserListItem[];
    page: number;
  };
  const selectedUser = selectedUserId
    ? state.users.find((user) => user.userId === selectedUserId)
    : null;
  const selectedDetail = (selectedUserId && selectedUser
    ? getUserDetail(state, selectedUserId)
    : null) as UserDetail | null;
  const adjustingUser = adjustingUserId
    ? state.users.find((user) => user.userId === adjustingUserId)
    : null;
  const freezingUser = freezeUserId
    ? state.users.find((user) => user.userId === freezeUserId)
    : null;

  useEffect(() => {
    if (!selectedUserId || selectedUser) {
      notifiedMissingUserId.current = null;
      return;
    }
    if (notifiedMissingUserId.current === selectedUserId) return;
    notifiedMissingUserId.current = selectedUserId;
    // The selected entity disappeared outside this component; clear that stale
    // interaction token once so a later sync cannot reopen the drawer.
    setSelectedUserId(null);
    setToast("用户数据已不存在");
  }, [selectedUser, selectedUserId, setToast]);

  const metricCards = [
    {
      label: "用户总数",
      value: metrics.totalUsers,
      unit: "人",
      icon: UsersRound,
      tone: "blue",
    },
    {
      label: "账户余额合计",
      value: money(metrics.totalBalance),
      unit: "",
      icon: WalletCards,
      tone: "green",
    },
    {
      label: "今日充值",
      value: money(metrics.todayRecharge),
      unit: "",
      icon: CircleDollarSign,
      tone: "cyan",
    },
    {
      label: "冻结账户",
      value: metrics.frozenUsers,
      unit: "人",
      icon: Snowflake,
      tone: "red",
    },
  ];

  const applyFilters = () => {
    setFilters({ keyword: draftKeyword, status: draftStatus });
    setPage(1);
  };

  const resetFilters = () => {
    setDraftKeyword("");
    setDraftStatus("");
    setFilters({ keyword: "", status: "" });
    setPage(1);
  };

  const openDetail = (userId: string) => {
    setSelectedUserId(userId);
    setDetailTab("overview");
    setFundPreset("ALL");
  };

  const openFundDetail = (userId: string, preset: FundPreset) => {
    setSelectedUserId(userId);
    setFundPreset(preset);
    setDetailTab("funds");
  };

  const openAdjustment = (userId: string) => {
    setAdjustingUserId(userId);
    setAdjustment({ direction: "CREDIT", amount: "", reason: "" });
    setAdjustmentError("");
  };

  const submitAdjustment = () => {
    if (!adjustingUserId) return;
    const input = {
      direction: adjustment.direction,
      amount: adjustment.amount,
      reason: adjustment.reason,
      operator: "vast",
      nowIso,
    };
    const updateBalance = createBalanceAdjustmentUpdater(
      adjustingUserId,
      input,
    );
    try {
      updateBalance(state);
      setState(updateBalance);
      setAdjustingUserId(null);
      setAdjustmentError("");
      setToast("用户余额已调整");
    } catch (error: unknown) {
      setAdjustmentError(
        error instanceof Error ? error.message : "余额调整失败",
      );
    }
  };

  const toggleFrozen = (user: User) => {
    if (user.status === "FROZEN") {
      setState((current) =>
        setUserFrozen(current, user.userId, false, nowIso) as BusinessState,
      );
      setToast("账户已解冻");
      return;
    }
    setFreezeUserId(user.userId);
  };

  const confirmFreeze = () => {
    if (!freezeUserId) return;
    setState((current) =>
      setUserFrozen(current, freezeUserId, true, nowIso) as BusinessState,
    );
    setFreezeUserId(null);
    setToast("账户已冻结");
  };

  const numericAmount = Number(adjustment.amount);
  const signedAmount =
    adjustment.direction === "CREDIT" ? numericAmount : -numericAmount;
  const previewBalance =
    adjustingUser && Number.isFinite(numericAmount) && numericAmount > 0
      ? adjustingUser.balance + signedAmount
      : adjustingUser?.balance ?? 0;

  return (
    <>
      <nav className="resource-tabs user-center-tabs" aria-label="用户中心页面">
        {userCenterTabs.map(([key, label]) => (
          <button
            key={key}
            aria-pressed={userCenterTab === key}
            className={userCenterTab === key ? "active" : ""}
            onClick={() => setUserCenterTab(key)}
          >
            <strong>{label}</strong>
          </button>
        ))}
      </nav>
      {userCenterTab === "account" && <>
      <section className="user-metrics-grid">
        {metricCards.map(({ label, value, unit, icon: Icon, tone }) => (
          <article className="user-metric-card" key={label}>
            <div className={`metric-icon ${tone}`}>
              <Icon size={21} />
            </div>
            <div>
              <span>{label}</span>
              <strong>
                {value} {unit && <small>{unit}</small>}
              </strong>
            </div>
          </article>
        ))}
      </section>

      <section className="panel filter-panel">
        <div className="user-filter">
          <div className="input-with-icon">
            <Search size={15} />
            <input
              value={draftKeyword}
              onChange={(event) => setDraftKeyword(event.target.value)}
              onKeyDown={(event) => event.key === "Enter" && applyFilters()}
              placeholder="搜索用户名或 UID"
            />
          </div>
          <select
            aria-label="账户状态"
            value={draftStatus}
            onChange={(event) => setDraftStatus(event.target.value)}
          >
            <option value="">全部账户状态</option>
            <option value="ACTIVE">正常</option>
            <option value="FROZEN">已冻结</option>
          </select>
          <button className="primary-button" onClick={applyFilters}>
            <Search size={15} /> 查询
          </button>
          <button className="plain-button" onClick={resetFilters}>
            重置
          </button>
        </div>
      </section>

      <section className="panel table-panel user-table-panel">
        <div className="table-toolbar">
          <div>
            <h2>用户账户列表</h2>
            <p>资料、余额和租赁数据统一展示 · 当前筛选 {filteredRows.length} 条</p>
          </div>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>用户名</th>
                <th>UID</th>
                <th className="fund-money-heading">当前余额</th>
                <th className="fund-money-heading">累计充值</th>
                <th className="fund-money-heading">累计消费</th>
                <th className="fund-money-heading">后台净调整</th>
                <th>最近资金变动</th>
                <th>账户状态</th>
                <th className="sticky-action">操作</th>
              </tr>
            </thead>
            <tbody>
              {pageData.rows.map((user) => (
                <tr
                  className={user.isBalanced ? undefined : "fund-risk-row"}
                  key={user.userId}
                >
                  <td>
                    <span className="user-cell">
                      <i>{user.userName.slice(0, 1).toUpperCase()}</i>
                      <span>{user.userName}</span>
                    </span>
                  </td>
                  <td className="user-id-cell">{user.userId}</td>
                  <td className="fund-money-cell user-current-balance">
                    <span>{money(user.currentBalance)}</span>
                    {!user.isBalanced && (
                      <span className="fund-inline-risk" role="status">
                        <span aria-hidden="true">!</span>余额异常
                      </span>
                    )}
                  </td>
                  <td className="fund-money-cell">
                    <button
                      className="link-button"
                      type="button"
                      aria-label={`查看 ${user.userId} 的累计充值资金明细`}
                      onClick={() => openFundDetail(user.userId, "RECHARGE")}
                    >
                      {money(user.cumulativeRecharge)}
                    </button>
                  </td>
                  <td className="fund-money-cell">
                    <button
                      className="link-button"
                      type="button"
                      aria-label={`查看 ${user.userId} 的累计消费资金明细`}
                      onClick={() => openFundDetail(user.userId, "CONSUMPTION")}
                    >
                      {money(user.cumulativeSpend)}
                    </button>
                  </td>
                  <td className="fund-money-cell">
                    <button
                      className="link-button"
                      type="button"
                      aria-label={`查看 ${user.userId} 的后台净调整资金明细`}
                      onClick={() => openFundDetail(user.userId, "ADMIN")}
                    >
                      {formatSignedMoney(user.adminNetAdjustment)}
                    </button>
                  </td>
                  <td>{dateTime(user.latestTransactionAt)}</td>
                  <td>
                    <span
                      className={`account-state-chip ${user.status.toLowerCase()}`}
                    >
                      <i />
                      {accountStatusLabel[user.status] ?? user.status}
                    </span>
                  </td>
                  <td className="sticky-action">
                    <div className="user-row-actions">
                      <button onClick={() => openDetail(user.userId)}>
                        查看详情
                      </button>
                      <button
                        disabled={user.status === "FROZEN"}
                        onClick={() => openAdjustment(user.userId)}
                      >
                        调整余额
                      </button>
                      <span className="user-freeze-control">
                        <button
                          className={`switch ${user.status === "FROZEN" ? "on frozen" : ""}`}
                          aria-label="账户冻结状态"
                          aria-pressed={user.status === "FROZEN"}
                          title={user.status === "FROZEN" ? "解冻账户" : "冻结账户"}
                          onClick={() => toggleFrozen(user)}
                        >
                          <i />
                        </button>
                        <small>资金冻结</small>
                      </span>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {pageData.rows.length === 0 && (
            <div className="table-empty">没有符合当前条件的用户</div>
          )}
        </div>
        <Pagination
          total={filteredRows.length}
          page={pageData.page}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={(size: number) => {
            setPageSize(size);
            setPage(1);
          }}
        />
      </section>

      {selectedDetail && (
        <UserDetailDrawer
          state={state}
          detail={selectedDetail}
          tab={detailTab}
          fundPreset={fundPreset}
          onTab={setDetailTab}
          onClose={() => setSelectedUserId(null)}
          onOpenRechargeOrder={(referenceNo) => {
            setFocusedRechargeNo(referenceNo);
            setUserCenterTab("orders");
          }}
          onOpenRental={(referenceNo) => onOpenRental?.(referenceNo)}
        />
      )}

      {adjustingUser && (
        <AdjustmentDialog
          user={adjustingUser}
          form={adjustment}
          setForm={setAdjustment}
          previewBalance={previewBalance}
          error={adjustmentError}
          onClose={() => setAdjustingUserId(null)}
          onConfirm={submitAdjustment}
        />
      )}

      {freezingUser && (
        <FreezeDialog
          user={freezingUser}
          onClose={() => setFreezeUserId(null)}
          onConfirm={confirmFreeze}
        />
      )}
      </>}
      {userCenterTab === "funds" && (
        <GlobalUserFundLedger
          state={state}
          onOpenRechargeOrder={(referenceNo) => {
            setFocusedRechargeNo(referenceNo);
            setUserCenterTab("orders");
          }}
          onOpenRental={(referenceNo) => onOpenRental?.(referenceNo)}
        />
      )}
      {userCenterTab === "orders" && (
        <RechargeOrdersPanel
          state={state}
          setState={setState}
          setToast={setToast}
          nowIso={nowIso}
          focusRechargeNo={focusedRechargeNo}
          onFocusConsumed={() => {
            setFocusedRechargeNo((current) =>
              current === focusedRechargeNo ? null : current
            );
          }}
          onOpenUser={(userId) => {
            setUserCenterTab("account");
            openDetail(userId);
          }}
        />
      )}
      {userCenterTab === "settings" && (
        <RechargeSettingsPanel state={state} setState={setState} setToast={setToast} nowIso={nowIso} />
      )}
    </>
  );
}

function UserDetailDrawer({
  state,
  detail,
  tab,
  fundPreset,
  onTab,
  onClose,
  onOpenRechargeOrder,
  onOpenRental,
}: {
  state: BusinessState;
  detail: UserDetail;
  tab: DetailTab;
  fundPreset: FundPreset;
  onTab: (tab: DetailTab) => void;
  onClose: () => void;
  onOpenRechargeOrder: (referenceNo: string) => void;
  onOpenRental: (referenceNo: string) => void;
}) {
  const summary = getUserBalanceUsage(state, detail.user.userId);
  const highlightLatestAdjustment =
    isWithinFundHighlightWindow(summary.latestTransactionAt, state.now) &&
    ["ADMIN_CREDIT", "ADMIN_DEBIT"].includes(
      summary.latestTransaction?.usageCategory ?? "",
    ) &&
    [
      "ALL",
      "ADMIN",
      summary.latestTransaction?.usageCategory,
    ].includes(fundPreset);

  return (
    <div className="overlay">
      <aside className="drawer user-detail-drawer">
        <header>
          <div>
            <span className="eyebrow">用户账户详情</span>
            <h2>{detail.user.userName}</h2>
            <p>{detail.user.userId}</p>
          </div>
          <button className="icon-button" onClick={onClose} aria-label="关闭用户详情">
            <X size={19} />
          </button>
        </header>
        <div className="drawer-status">
          <span
            className={`account-state-chip ${detail.user.status.toLowerCase()}`}
          >
            <i />
            {accountStatusLabel[detail.user.status] ?? detail.user.status}
          </span>
          <span>
            余额 {money(detail.user.balance)}
          </span>
        </div>
        <nav
          className="drawer-tabs user-drawer-tabs"
          aria-label="用户详情页签"
        >
          {detailTabs.map((item) => (
            <button
              type="button"
              key={item.key}
              aria-current={tab === item.key ? "page" : undefined}
              className={tab === item.key ? "active" : ""}
              onClick={() => onTab(item.key)}
            >
              {item.label}
            </button>
          ))}
        </nav>
        <div className="drawer-body">
          {tab === "overview" && (
            <>
              <UserBalanceSummary state={state} userId={detail.user.userId} />
              <UserOverviewDetails state={state} detail={detail} />
            </>
          )}
          {tab === "funds" && (
            <div className={highlightLatestAdjustment ? "fund-row-highlight" : undefined}>
              <UserFundLedger
                key={`${detail.user.userId}:${fundPreset}`}
                state={state}
                userId={detail.user.userId}
                initialPreset={fundPreset}
                onOpenRechargeOrder={onOpenRechargeOrder}
                onOpenRental={onOpenRental}
              />
            </div>
          )}
          {tab === "rentals" && <RentalRecords records={detail.rentals} />}
          {tab === "assets" && <AssetRecords records={detail.assetPurchases} />}
        </div>
        <footer className="drawer-footer">
          <button className="plain-button" onClick={onClose}>
            关闭
          </button>
        </footer>
      </aside>
    </div>
  );
}

function UserOverviewDetails({
  state,
  detail,
}: {
  state: BusinessState;
  detail: UserDetail;
}) {
  const summary = getUserBalanceUsage(state, detail.user.userId);
  const latestMovement = summary.latestTransaction
    ? `${dateTime(summary.latestTransaction.createdAt)} · ${
      fundCategoryLabel[summary.latestTransaction.usageCategory] ??
      summary.latestTransaction.usageCategory ??
      summary.latestTransaction.type
    } · ${formatSignedMoney(summary.latestTransaction.amount)}`
    : "暂无资金变动";
  const items: Array<[string, string]> = [
    ["用户名", detail.user.userName],
    ["UID", detail.user.userId],
    ["账户状态", accountStatusLabel[detail.user.status] ?? detail.user.status],
    ["注册时间", dateTime(detail.user.registeredAt)],
    ["最后活跃时间", dateTime(detail.user.lastActiveAt)],
    ["使用中租赁", `${summary.activeRentalCount} 笔`],
    ["次数已用完", `${summary.quotaUsedRentalCount} 笔`],
    ["最近资金变动", latestMovement],
  ];
  return (
    <div className="user-basic-grid">
      {items.map(([label, value]) => (
        <div key={label}>
          <span>{label}</span>
          <strong>{value}</strong>
        </div>
      ))}
    </div>
  );
}

function AssetRecords({ records }: { records: AssetPurchase[] }) {
  if (!records.length) return <UserRecordsEmpty />;
  return (
    <div className="user-detail-records">
      {records.map((record) => (
        <article key={record.id}>
          <div>
            <strong>{record.assetValue}</strong>
            <span>{assetTypeLabel[record.assetType] ?? record.assetType}</span>
          </div>
          <div className="record-meta">
            <b>{money(record.amount)}</b>
            <small>{dateTime(record.createdAt)}</small>
          </div>
          <p>{record.orderNo} · {record.status}</p>
        </article>
      ))}
    </div>
  );
}

function RentalRecords({ records }: { records: Rental[] }) {
  if (!records.length) return <UserRecordsEmpty />;
  return (
    <div className="user-detail-records">
      {records.map((record) => (
        <article key={record.id}>
          <div>
            <strong>{record.rentalNo || record.orderNo}</strong>
            <span>{record.packageNameSnapshot}</span>
          </div>
          <div className="record-meta">
            <b>{money(record.payableAmount)}</b>
            <small>{dateTime(record.createdAt)}</small>
          </div>
          <p>
            {record.orderNo} · {rentalStatusLabel[record.rentalStatus] ?? record.rentalStatus}
          </p>
        </article>
      ))}
    </div>
  );
}

function UserRecordsEmpty() {
  return (
    <div className="user-records-empty">
      <div><FileText size={25} /></div>
      <strong>暂无记录</strong>
      <span>当前用户还没有相关历史数据</span>
    </div>
  );
}

function AdjustmentDialog({
  user,
  form,
  setForm,
  previewBalance,
  error,
  onClose,
  onConfirm,
}: {
  user: User;
  form: AdjustmentForm;
  setForm: Dispatch<SetStateAction<AdjustmentForm>>;
  previewBalance: number;
  error: string;
  onClose: () => void;
  onConfirm: () => void;
}) {
  return (
    <UserModal
      title="调整余额"
      subtitle={`${user.userName} · ${user.userId}`}
      onClose={onClose}
    >
      <div className="adjustment-preview">
        <div>
          <span>当前余额</span>
          <strong>{money(user.balance)}</strong>
        </div>
        <span>→</span>
        <div>
          <span>调整后余额</span>
          <strong className={previewBalance < 0 ? "invalid" : ""}>
            {money(previewBalance)}
          </strong>
        </div>
      </div>
      <div className="adjustment-form">
        <label>
          <span>调整方向</span>
          <select
            value={form.direction}
            onChange={(event) =>
              setForm((current: AdjustmentForm) => ({
                ...current,
                direction: event.target.value as AdjustmentForm["direction"],
              }))
            }
          >
            <option value="CREDIT">加款</option>
            <option value="DEBIT">扣款</option>
          </select>
        </label>
        <label>
          <span>调整金额</span>
          <input
            type="number"
            min="0.01"
            step="0.01"
            value={form.amount}
            onChange={(event) =>
              setForm((current: AdjustmentForm) => ({
                ...current,
                amount: event.target.value,
              }))
            }
            placeholder="请输入大于 0 的金额"
          />
        </label>
        <label className="span-2 textarea-label">
          <span>调整原因 <b>*</b></span>
          <textarea
            rows={4}
            value={form.reason}
            onChange={(event) =>
              setForm((current: AdjustmentForm) => ({
                ...current,
                reason: event.target.value,
              }))
            }
            placeholder="请填写本次调整原因，便于后续追溯"
          />
        </label>
      </div>
      {error && <div className="user-dialog-error">{error}</div>}
      <div className="modal-footer">
        <button className="plain-button" onClick={onClose}>取消</button>
        <button className="primary-button" onClick={onConfirm}>确认调整</button>
      </div>
    </UserModal>
  );
}

function FreezeDialog({
  user,
  onClose,
  onConfirm,
}: {
  user: User;
  onClose: () => void;
  onConfirm: () => void;
}) {
  return (
    <UserModal title="确认冻结账户" subtitle={`${user.userName} · ${user.userId}`} onClose={onClose}>
      <div className="freeze-confirmation">
        <div><Snowflake size={24} /></div>
        <section>
          <strong>冻结后将限制资金操作</strong>
          <p>用户仍可查看个人中心和历史记录，但无法充值或使用余额支付。</p>
          <small>现有租赁、订单和历史记录不会被删除或改变。</small>
        </section>
      </div>
      <div className="modal-footer">
        <button className="plain-button" onClick={onClose}>取消</button>
        <button className="primary-button freeze-button" onClick={onConfirm}>确认冻结</button>
      </div>
    </UserModal>
  );
}

function UserModal({
  title,
  subtitle,
  onClose,
  children,
}: {
  title: string;
  subtitle: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <div className="overlay modal-overlay">
      <section className="modal user-modal">
        <header>
          <div>
            <h2>{title}</h2>
            <p>{subtitle}</p>
          </div>
          <button className="icon-button" onClick={onClose} aria-label="关闭弹窗">
            <X size={18} />
          </button>
        </header>
        <div className="modal-body">{children}</div>
      </section>
    </div>
  );
}
