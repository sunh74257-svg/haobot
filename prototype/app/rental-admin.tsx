"use client";

import {
  Activity,
  BadgeDollarSign,
  Bell,
  Bot,
  Boxes,
  CalendarClock,
  Check,
  ChevronDown,
  CircleDollarSign,
  Clock3,
  FileText,
  Gauge,
  Import,
  LayoutDashboard,
  Menu,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  ShieldCheck,
  Smartphone,
  Users,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Pagination } from "./admin-ui";
import {
  applyRentalAction,
  buildImportedNumbers,
  createPrototypeState,
  deriveNumberCategory,
  filterNumbers,
  filterRentals,
  formatDateTime,
  getNumberActionState,
  getDaysLeft,
  getOverviewMetrics,
  getRemainingSeconds,
  paginateRows,
  sortNumbersByPriority,
  synchronizeTimedState,
  toggleFilteredSelection,
  validateNumberDraft,
} from "./prototype-state.mjs";
import TelegramClientPrototype from "./telegram-client";
import TgAdminBotPrototype from "./tg-admin-bot";
import {
  applyNumberPackageSelection,
  createTelegramClientState,
  getApplicablePackages,
  getAutoMatchPackageIds,
  getNumberPackageSelection,
  loadPersistedPrototype,
  serializePrototype,
  TELEGRAM_STORAGE_KEY,
} from "./telegram-client-state.mjs";
import {
  claimVerificationCodeOrder,
  completeVerificationCodeOrder,
  failVerificationCodeOrder,
  filterVerificationCodeOrders,
  releaseVerificationCodeOrder,
} from "./verification-code-order-state.mjs";
import {
  backfillActiveNotificationsForAdmin,
  createTgAdminAccount,
  removeTgAdminAccount,
  retryTgAdminNotification,
  updateTgAdminAccount,
} from "./tg-admin-notification-state.mjs";
import UserAdminPage from "./user-admin";
import UsernameRentalAdminPage from "./username-rental-admin";

type PageKey = "overview" | "resources" | "rentals" | "usernameRentals" | "users";
type ResourceTab = "numbers" | "codeOrders" | "packages";
type BusinessState = ReturnType<typeof createPrototypeState>;
type BusinessNumber = BusinessState["numbers"][number];
type BusinessPackage = BusinessState["packages"][number];
type VerificationCodeOrder = {
  id: number;
  requestNo: string;
  rentalId: number;
  numberId: number;
  userId: string;
  userName: string;
  status: "PENDING" | "PROCESSING" | "COMPLETED" | "EXPIRED" | "FAILED";
  requestedAt: string;
  expiresAt: string;
  handler: string | null;
  claimedBy: string | null;
  processingAt: string | null;
  completedAt: string | null;
  failedAt: string | null;
  maskedCode: string | null;
  failureReason: string | null;
  timeline: Array<{
    id: number;
    event: string;
    adminId: number | null;
    source: string;
    reason: string | null;
    createdAt: string;
  }>;
};
type TgAdminAccount = BusinessState["tgAdminAccounts"][number];
type VerificationNumber = { id: number; phoneNumber: string };
type VerificationRental = {
  id: number;
  orderNo: string;
  rentalNo?: string | null;
  packageNameSnapshot?: string | null;
  packageMode: "LIMITED" | "UNLIMITED";
  totalUsageCount: number | null;
  usedUsageCount: number;
};
type VerificationCodeOrdersPageProps = {
  state: BusinessState;
  setState: React.Dispatch<React.SetStateAction<BusinessState>>;
  setToast: (message: string) => void;
  nowIso: string;
  focusOrderId?: number | null;
  onFocusConsumed?: () => void;
  onOpenSettings?: () => void;
  onOpenAdminBot?: (adminId: number) => void;
};
type RentalsPageProps = {
  state: BusinessState;
  setState: React.Dispatch<React.SetStateAction<BusinessState>>;
  setToast: (message: string) => void;
  nowIso: string;
  focusReferenceNo?: string | null;
  onFocusConsumed?: () => void;
};
type ResourceManagementPageProps = {
  state: BusinessState;
  setState: React.Dispatch<React.SetStateAction<BusinessState>>;
  setToast: (message: string) => void;
  navigate: (key: PageKey) => void;
  nowIso: string;
  focusCodeOrderId?: number | null;
  onCodeOrderFocusConsumed?: () => void;
  onOpenAdminBot: (adminId: number) => void;
};

const menus = [
  { key: "overview" as PageKey, label: "租赁概览", icon: LayoutDashboard },
  { key: "resources" as PageKey, label: "号码资源管理", icon: Boxes },
  { key: "rentals" as PageKey, label: "租赁管理", icon: FileText },
  { key: "usernameRentals" as PageKey, label: "用户名租赁", icon: Users },
  { key: "users" as PageKey, label: "用户中心", icon: Users },
];

const statusLabel: Record<string, string> = {
  AVAILABLE: "可租",
  LOCKED: "锁定中",
  RENTED: "已租",
  DISABLED: "已停用",
  MAINTENANCE: "维护中",
  PENDING_PAYMENT: "待支付",
  ACTIVE: "使用中",
  QUOTA_USED: "次数用完",
  EXPIRED: "已过期",
  CANCELLED: "已取消",
  TERMINATED: "已终止",
  COMPLETED: "已完成",
  UNPAID: "未支付",
  PAID: "已支付",
  FAILED: "支付失败",
  REFUNDED: "已退款",
};

const pageDescription: Record<PageKey, string> = {
  overview: "实时掌握号码库存、租赁状态与待处理业务",
  resources: "统一维护号码优先级、适用套餐与收码订单",
  rentals: "统一处理订单支付、租期和使用次数",
  usernameRentals: "维护用户名商品、交付订单与频道群组绑定",
  users: "统一管理用户资料、账户余额与冻结状态",
};

const money = (value: number) =>
  `${new Intl.NumberFormat("en-US", { minimumFractionDigits: 2 }).format(value)} U`;
const dateTime = (value?: string | null) => formatDateTime(value);
const formatCountdown = (seconds: number) =>
  `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;

function StatusPill({ status }: { status: string }) {
  return (
    <span className={`status-pill status-${status.toLowerCase()}`}>
      <i />
      {statusLabel[status] ?? status}
    </span>
  );
}

function EmptyValue({ children }: { children?: React.ReactNode }) {
  return <>{children || <span className="muted">—</span>}</>;
}

export default function RentalAdminPrototype() {
  const [state, setState] = useState<any>(() => createPrototypeState());
  const [clientState, setClientState] = useState<any>(() => createTelegramClientState());
  const [viewMode, setViewMode] = useState<
    "ADMIN" | "TELEGRAM_CUSTOMER" | "TELEGRAM_ADMIN"
  >("ADMIN");
  const [hydrated, setHydrated] = useState(false);
  const [activePage, setActivePage] = useState<PageKey>("overview");
  const [openedTabs, setOpenedTabs] = useState<PageKey[]>(["overview"]);
  const [collapsed, setCollapsed] = useState(false);
  const [nowIso, setNowIso] = useState("2026-07-30T08:25:40Z");
  const [toast, setToast] = useState("");
  const [focusedRentalReferenceNo, setFocusedRentalReferenceNo] = useState<string | null>(null);
  const [focusedCodeOrderId, setFocusedCodeOrderId] = useState<number | null>(null);
  const [focusedUsernameOrderId, setFocusedUsernameOrderId] = useState<number | null>(null);
  const [selectedTgAdminId, setSelectedTgAdminId] = useState<number | null>(1);

  useEffect(() => {
    const restored = loadPersistedPrototype(
      window.localStorage.getItem(TELEGRAM_STORAGE_KEY),
      createPrototypeState(),
      createTelegramClientState(),
    );
    setState(restored.business);
    setClientState(restored.client);
    setNowIso(restored.business.now);
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    window.localStorage.setItem(
      TELEGRAM_STORAGE_KEY,
      serializePrototype(state, clientState),
    );
  }, [clientState, hydrated, state]);

  useEffect(() => {
    const id = window.setInterval(() => {
      setNowIso((previous) => {
        const nextTime = new Date(Date.parse(previous) + 1000).toISOString();
        setState((current: any) => synchronizeTimedState(current, nextTime));
        return nextTime;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(""), 2400);
    return () => window.clearTimeout(id);
  }, [toast]);

  const navigate = (key: PageKey) => {
    setActivePage(key);
    setOpenedTabs((tabs) => (tabs.includes(key) ? tabs : [...tabs, key]));
  };

  const closeTab = (key: PageKey) => {
    if (key === "overview") return;
    const remaining = openedTabs.filter((item) => item !== key);
    setOpenedTabs(remaining);
    if (activePage === key) setActivePage(remaining[remaining.length - 1]);
  };

  const resetPrototype = () => {
    const initial = createPrototypeState();
    setState(initial);
    setClientState(createTelegramClientState());
    setNowIso(initial.now);
    window.localStorage.removeItem(TELEGRAM_STORAGE_KEY);
    setViewMode("ADMIN");
    setToast("已恢复演示数据");
  };

  if (viewMode === "TELEGRAM_CUSTOMER") {
    return (
      <TelegramClientPrototype
        businessState={state}
        setBusinessState={setState}
        clientState={clientState}
        setClientState={setClientState}
        nowIso={nowIso}
        onReturnAdmin={() => setViewMode("ADMIN")}
      />
    );
  }

  if (viewMode === "TELEGRAM_ADMIN") {
    return (
      <TgAdminBotPrototype
        businessState={state}
        setBusinessState={setState}
        nowIso={nowIso}
        initialAdminId={selectedTgAdminId}
        onReturnAdmin={() => setViewMode("ADMIN")}
        onOpenBackendOrder={(orderId, kind) => {
          if (kind === "USERNAME") {
            setFocusedUsernameOrderId(orderId);
            navigate("usernameRentals");
          } else {
            setFocusedCodeOrderId(orderId);
            navigate("resources");
          }
          setViewMode("ADMIN");
        }}
      />
    );
  }

  return (
    <div className={`admin-shell ${collapsed ? "sidebar-collapsed" : ""}`}>
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">H</div>
          {!collapsed && <strong>BOT后台控制</strong>}
        </div>
        <div className="sidebar-section-label">{collapsed ? "•••" : "租赁业务"}</div>
        <nav aria-label="租赁后台菜单">
          {menus.map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              className={activePage === key ? "active" : ""}
              onClick={() => navigate(key)}
              aria-current={activePage === key ? "page" : undefined}
            >
              <Icon size={18} strokeWidth={1.8} />
              {!collapsed && <span>{label}</span>}
              {!collapsed && activePage === key && <span className="nav-active-dot" />}
            </button>
          ))}
        </nav>
        {!collapsed && (
          <div className="sidebar-card">
            <ShieldCheck size={20} />
            <div>
              <strong>原型演示模式</strong>
              <span>刷新页面可恢复数据</span>
            </div>
          </div>
        )}
      </aside>

      <div className="workspace">
        <header className="topbar">
          <button className="icon-button" onClick={() => setCollapsed(!collapsed)} aria-label="折叠菜单">
            <Menu size={20} />
          </button>
          <div className="topbar-spacer" />
          <button className="client-prototype-entry" onClick={() => {
            setSelectedTgAdminId(state.tgAdminAccounts.find((admin: TgAdminAccount) => admin.enabled)?.id ?? null);
            setViewMode("TELEGRAM_ADMIN");
          }}>
            <Bot size={15} />
            管理员Bot原型
          </button>
          <button className="client-prototype-entry" onClick={() => setViewMode("TELEGRAM_CUSTOMER")}>
            <Smartphone size={15} />
            客户端原型
          </button>
          <div className="server-time">
            <Clock3 size={14} />
            <span>服务器时间(UTC)：{nowIso.slice(0, 19).replace("T", " ")}</span>
          </div>
          <button className="notification" aria-label="通知">
            <Bell size={18} />
            <i />
          </button>
          <div className="admin-user">
            <div className="avatar">V</div>
            <span>vast</span>
            <ChevronDown size={14} />
          </div>
        </header>

        <div className="tabbar">
          {openedTabs.map((key) => (
            <button
              key={key}
              className={activePage === key ? "active" : ""}
              onClick={() => setActivePage(key)}
              data-testid="top-tab"
            >
              {menus.find((item) => item.key === key)?.label}
              {key !== "overview" && (
                <X
                  size={13}
                  onClick={(event) => {
                    event.stopPropagation();
                    closeTab(key);
                  }}
                />
              )}
            </button>
          ))}
        </div>

        <main className="content">
          <div className="page-heading">
            <div>
              <div className="breadcrumb">租赁业务后台 / {menus.find((item) => item.key === activePage)?.label}</div>
              <h1>{menus.find((item) => item.key === activePage)?.label}</h1>
              <p>{pageDescription[activePage]}</p>
            </div>
            <button className="ghost-button" onClick={resetPrototype}>
              <RefreshCw size={15} /> 恢复演示数据
            </button>
          </div>

          {activePage === "overview" && (
            <OverviewPage state={state} nowIso={nowIso} navigate={navigate} />
          )}
          {activePage === "resources" && (
            <ResourceManagementPage
              state={state}
              setState={setState}
              setToast={setToast}
              navigate={navigate}
              nowIso={nowIso}
              focusCodeOrderId={focusedCodeOrderId}
              onCodeOrderFocusConsumed={() => setFocusedCodeOrderId(null)}
              onOpenAdminBot={(adminId: number) => {
                setSelectedTgAdminId(adminId);
                setViewMode("TELEGRAM_ADMIN");
              }}
            />
          )}
          {activePage === "rentals" && (
            <RentalsPage
              state={state}
              setState={setState}
              setToast={setToast}
              nowIso={nowIso}
              focusReferenceNo={focusedRentalReferenceNo}
              onFocusConsumed={() => {
                setFocusedRentalReferenceNo((current) =>
                  current === focusedRentalReferenceNo ? null : current
                );
              }}
            />
          )}
          {activePage === "usernameRentals" && (
            <UsernameRentalAdminPage
              state={state}
              setState={setState}
              setToast={setToast}
              nowIso={nowIso}
              focusOrderId={focusedUsernameOrderId}
              onFocusConsumed={() => setFocusedUsernameOrderId(null)}
              onOpenAdminBot={(adminId: number) => {
                setSelectedTgAdminId(adminId);
                setViewMode("TELEGRAM_ADMIN");
              }}
            />
          )}
          {activePage === "users" && (
            <UserAdminPage
              state={state}
              setState={setState}
              setToast={setToast}
              nowIso={nowIso}
              onOpenRental={(referenceNo) => {
                setFocusedRentalReferenceNo(referenceNo);
                navigate("rentals");
              }}
            />
          )}
        </main>
      </div>
      {toast && (
        <div className="toast">
          <Check size={17} />
          {toast}
        </div>
      )}
    </div>
  );
}

function OverviewPage({ state, nowIso, navigate }: { state: any; nowIso: string; navigate: (key: PageKey) => void }) {
  const overview = getOverviewMetrics(state, nowIso);
  const metrics = [
    { label: "号码总数", value: overview.totalNumbers, unit: "个", icon: Boxes, tone: "blue" },
    { label: "可租号码", value: overview.availableNumbers, unit: "个", icon: Phone, tone: "green" },
    { label: "锁定中", value: overview.lockedNumbers, unit: "个", icon: Clock3, tone: "orange" },
    { label: "已租号码", value: overview.rentedNumbers, unit: "个", icon: ShieldCheck, tone: "purple" },
    { label: "7天内到期", value: overview.expiringSoon, unit: "笔", icon: CalendarClock, tone: "red" },
    { label: "今日成交", value: overview.todayRevenue, unit: "U", icon: CircleDollarSign, tone: "cyan" },
  ];
  const recent = [...state.rentals].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 5);
  const expiring = state.rentals
    .filter((r: any) => ["ACTIVE", "QUOTA_USED"].includes(r.rentalStatus) && getDaysLeft(r.endsAt, nowIso) <= 7)
    .sort((a: any, b: any) => a.endsAt.localeCompare(b.endsAt))
    .slice(0, 4);

  return (
    <>
      <section className="metrics-grid">
        {metrics.map(({ label, value, unit, icon: Icon, tone }) => (
          <article className="metric-card" key={label}>
            <div className={`metric-icon ${tone}`}><Icon size={20} /></div>
            <div>
              <span>{label}</span>
              <strong>{value.toLocaleString()} <small>{unit}</small></strong>
            </div>
          </article>
        ))}
      </section>
      <section className="overview-grid">
        <article className="panel chart-panel">
          <PanelHeader title="近7天租赁趋势" subtitle="订单量与成交金额" action="近7天" />
          <div className="chart-legend"><span><i className="legend-blue" />租赁订单</span><span><i className="legend-green" />成交金额</span></div>
          <div className="bar-chart">
            {[36, 52, 44, 68, 56, 82, 74].map((height, index) => (
              <div className="bar-column" key={index}>
                <div className="bar-pair">
                  <i className="bar-orders" style={{ height: `${height}%` }} />
                  <i className="bar-revenue" style={{ height: `${Math.max(20, height - 12)}%` }} />
                </div>
                <span>{`${7 + index}/24`}</span>
              </div>
            ))}
          </div>
        </article>
        <article className="panel status-panel">
          <PanelHeader title="号码状态分布" subtitle="当前号码池" />
          <div className="donut-wrap">
            <div className="donut"><span>{overview.totalNumbers}<small>号码总量</small></span></div>
            <div className="donut-list">
              {[
                ["可租", overview.availableNumbers, "green"],
                ["已租", overview.rentedNumbers, "blue"],
                ["锁定", overview.lockedNumbers, "orange"],
                ["其他", overview.totalNumbers - overview.availableNumbers - overview.rentedNumbers - overview.lockedNumbers, "gray"],
              ].map(([label, value, color]) => (
                <div key={label}><span><i className={color} />{label}</span><strong>{value}</strong></div>
              ))}
            </div>
          </div>
        </article>
      </section>
      <section className="overview-grid lower">
        <article className="panel">
          <PanelHeader title="最近租赁" subtitle="最新创建的租赁业务" action="查看全部" onAction={() => navigate("rentals")} />
          <div className="table-wrap compact">
            <table>
              <thead><tr><th>业务编号</th><th>号码</th><th>用户</th><th>金额</th><th>状态</th></tr></thead>
              <tbody>
                {recent.map((r: any) => {
                  const number = state.numbers.find((n: any) => n.id === r.numberId);
                  return <tr key={r.id}><td className="link-cell">{r.rentalNo || r.orderNo.slice(-12)}</td><td className="phone-cell">{number.phoneNumber}</td><td>{r.userName}</td><td className="money-cell">{money(r.payableAmount)}</td><td><StatusPill status={r.rentalStatus} /></td></tr>;
                })}
              </tbody>
            </table>
          </div>
        </article>
        <article className="panel">
          <PanelHeader title="即将到期" subtitle="优先关注剩余租期" action="查看全部" onAction={() => navigate("rentals")} />
          <div className="expiry-list">
            {expiring.map((r: any) => {
              const number = state.numbers.find((n: any) => n.id === r.numberId);
              return <div key={r.id}><div className="expiry-icon"><Phone size={17} /></div><div><strong>{number.phoneNumber}</strong><span>{r.userName} · {dateTime(r.endsAt)} 到期</span></div><b>{getDaysLeft(r.endsAt, nowIso)}天</b></div>;
            })}
          </div>
        </article>
      </section>
    </>
  );
}

function PanelHeader({ title, subtitle, action, onAction }: { title: string; subtitle?: string; action?: string; onAction?: () => void }) {
  return <header className="panel-header"><div><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div>{action && <button onClick={onAction}>{action}<span>›</span></button>}</header>;
}

function ResourceManagementPage({ state, setState, setToast, navigate, nowIso, focusCodeOrderId = null, onCodeOrderFocusConsumed, onOpenAdminBot }: ResourceManagementPageProps) {
  const [tab, setTab] = useState<ResourceTab>(
    focusCodeOrderId === null ? "numbers" : "codeOrders",
  );
  const [settingsOpen, setSettingsOpen] = useState(false);
  const availableCount = state.numbers.filter((number: any) => number.status === "AVAILABLE").length;
  const enabledPackages = state.packages.filter((item: any) => item.enabled).length;
  const codeOrders = state.verificationCodeOrders as VerificationCodeOrder[];

  return (
    <>
      <section className="resource-tabs" aria-label="号码资源管理页签">
        <button className={tab === "numbers" ? "active" : ""} onClick={() => setTab("numbers")}>
          <Phone size={17} />
          <span>号码池</span>
          <b>{state.numbers.length}</b>
          <small>{availableCount} 个可租</small>
        </button>
        <button className={tab === "codeOrders" ? "active" : ""} onClick={() => setTab("codeOrders")}>
          <Clock3 size={17} />
          <span>收码订单</span>
          <b>{codeOrders.length}</b>
          <small>{codeOrders.filter((order) => ["PENDING", "PROCESSING"].includes(order.status)).length} 个待处理</small>
        </button>
        <button className={tab === "packages" ? "active" : ""} onClick={() => setTab("packages")}>
          <Settings2 size={17} />
          <span>套餐配置</span>
          <b>{state.packages.length}</b>
          <small>{enabledPackages} 个启用</small>
        </button>
      </section>
      {tab === "numbers" ? (
        <NumbersPage state={state} setState={setState} setToast={setToast} navigate={navigate} nowIso={nowIso} />
      ) : tab === "codeOrders" ? (
        <VerificationCodeOrdersPage
          state={state}
          setState={setState}
          setToast={setToast}
          nowIso={nowIso}
          focusOrderId={focusCodeOrderId}
          onFocusConsumed={onCodeOrderFocusConsumed}
          onOpenSettings={() => setSettingsOpen(true)}
          onOpenAdminBot={onOpenAdminBot}
        />
      ) : (
        <PackagesPage state={state} setState={setState} setToast={setToast} />
      )}
      {settingsOpen && (
        <TgAdminSettingsDrawer
          state={state}
          setState={setState}
          setToast={setToast}
          nowIso={nowIso}
          onClose={() => setSettingsOpen(false)}
          onOpenAdminBot={onOpenAdminBot}
        />
      )}
    </>
  );
}

function NumberRowActions({ number, onEdit, onToggle, onViewOrder, onForceRelease }: any) {
  const actionState = getNumberActionState(number.status);

  return (
    <div className="number-text-actions">
      <button className="text-action" onClick={onEdit}>编辑</button>
      <button
        className={`number-enable-control ${actionState.switchOn ? "on" : ""}`}
        type="button"
        disabled={!actionState.switchEnabled}
        aria-label={`启用状态：${actionState.switchOn ? "已开启" : "已关闭"}`}
        aria-pressed={actionState.switchOn}
        onClick={onToggle}
      >
        <i />
      </button>
      <button className="text-action" disabled={!actionState.canViewOrder} onClick={onViewOrder}>查看订单</button>
      <button className="text-action danger" disabled={!actionState.canForceRelease} onClick={onForceRelease}>强制释放</button>
    </div>
  );
}

export function NumbersPage({ state, setState, setToast, navigate, nowIso }: any) {
  const [keyword, setKeyword] = useState("");
  const [status, setStatus] = useState("");
  const [category, setCategory] = useState("");
  const [applied, setApplied] = useState({ keyword: "", status: "", category: "" });
  const [dialog, setDialog] = useState<"number" | "import" | "release" | null>(null);
  const [selected, setSelected] = useState<any>(null);
  const [reason, setReason] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const rows = filterNumbers(state.numbers, applied);
  const paginated = paginateRows(rows, page, pageSize);

  const updateStatus = (number: any, nextStatus: string) => {
    setState((current: any) => ({ ...current, numbers: current.numbers.map((item: any) => item.id === number.id ? { ...item, status: nextStatus } : item) }));
    setToast(`号码状态已更新为${statusLabel[nextStatus]}`);
  };

  return <>
    <section className="panel filter-panel">
      <div className="filter-grid">
        <label><span>号码 / 用户</span><div className="input-with-icon"><Search size={15} /><input aria-label="号码或用户" value={keyword} onChange={(e) => setKeyword(e.target.value)} placeholder="输入完整号码或用户" /></div></label>
        <label><span>号码分类</span><select aria-label="号码分类" value={category} onChange={(e) => setCategory(e.target.value)}><option value="">全部分类</option><option value="NO_FOUR">无4号码</option><option value="HAS_FOUR">有4号码</option></select></label>
        <label><span>号码状态</span><select aria-label="号码状态" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">全部状态</option>{["AVAILABLE","LOCKED","RENTED","DISABLED","MAINTENANCE"].map((s) => <option key={s} value={s}>{statusLabel[s]}</option>)}</select></label>
        <div className="filter-actions"><button className="primary-button" onClick={() => { setApplied({ keyword, status, category }); setPage(1); }}><Search size={15} />查询</button><button className="plain-button" onClick={() => { setKeyword(""); setStatus(""); setCategory(""); setApplied({ keyword: "", status: "", category: "" }); setPage(1); }}>重置</button></div>
      </div>
    </section>
    <section className="panel table-panel">
      <div className="table-toolbar"><div><h2>号码列表</h2><p>共 {rows.length} 个号码，售价由套餐配置统一管理</p></div><div><button className="plain-button" onClick={() => setDialog("import")}><Import size={15} />批量导入</button><button className="primary-button" onClick={() => { setSelected(null); setDialog("number"); }}><Plus size={15} />新增号码</button></div></div>
      <div className="table-wrap">
        <table>
          <thead><tr><th>优先级</th><th>完整号码</th><th>分类</th><th>状态</th><th>适用套餐</th><th>当前用户</th><th>租赁时间</th><th>剩余</th><th>出租 / 收益</th><th className="sticky-action number-action-column">操作</th></tr></thead>
          <tbody>
            {paginated.rows.map((n: any) => { const applicablePackages = getApplicablePackages(state.packages, n.id); return <tr key={n.id}><td><span className="priority-chip">{n.priority}</span></td><td className="phone-cell">{n.phoneNumber}</td><td><span className={`category-tag ${n.category === "NO_FOUR" ? "clean" : ""}`}>{n.category === "NO_FOUR" ? "无4" : "有4"}</span></td><td><StatusPill status={n.status} /></td><td><span className="package-cell"><strong>{applicablePackages.length} 个套餐</strong><small>{applicablePackages.slice(0, 2).map((item: BusinessPackage) => item.name).join("、") || "暂不可售"}</small></span></td><td><EmptyValue>{n.currentUser}</EmptyValue></td><td><span className="date-stack">{dateTime(n.startedAt)}<small>{dateTime(n.endsAt)}</small></span></td><td>{n.endsAt ? <b className={getDaysLeft(n.endsAt, nowIso) <= 3 ? "danger-text" : ""}>{getDaysLeft(n.endsAt, nowIso)}天</b> : "—"}</td><td><span className="date-stack">{n.rentalCount} 次<small>{money(n.revenue)}</small></span></td><td className="sticky-action number-action-column"><NumberRowActions number={n} onEdit={() => { setSelected(n); setDialog("number"); }} onToggle={() => updateStatus(n, n.status === "DISABLED" ? "AVAILABLE" : "DISABLED")} onViewOrder={() => navigate("rentals")} onForceRelease={() => { setSelected(n); setReason(""); setDialog("release"); }} /></td></tr>; })}
          </tbody>
        </table>
      </div>
      <Pagination total={rows.length} page={paginated.page} pageSize={pageSize} onPageChange={setPage} onPageSizeChange={(size: number) => { setPageSize(size); setPage(1); }} />
    </section>
    {dialog === "number" && <NumberDialog selected={selected} numbers={state.numbers} packages={state.packages} onClose={() => setDialog(null)} onSave={(form: any) => { setState((current: any) => { const numberId = selected?.id ?? Math.max(0, ...current.numbers.map((n: any) => n.id)) + 1; const { selectedPackageIds, ...number } = form; const numbers = selected ? current.numbers.map((item: any) => item.id === selected.id ? { ...item, ...number } : item) : [...current.numbers, { ...number, id: numberId, status: "AVAILABLE", currentUser: null, rentalId: null, startedAt: null, endsAt: null, rentalCount: 0, revenue: 0, createdAt: nowIso }]; return { ...current, numbers, packages: applyNumberPackageSelection(current.packages, numberId, selectedPackageIds) }; }); setDialog(null); setToast(selected ? "号码信息与适用套餐已更新" : "号码已添加并匹配套餐"); }} />}
    {dialog === "import" && <ImportDialog onClose={() => setDialog(null)} existing={state.numbers} nowIso={nowIso} onImport={(created: any[]) => { setState((current: any) => { const autoPackageIds = getAutoMatchPackageIds(current.packages); const packages = created.reduce((currentPackages: BusinessPackage[], number: BusinessNumber) => applyNumberPackageSelection(currentPackages, number.id, autoPackageIds), current.packages); return { ...current, numbers: [...current.numbers, ...created], packages }; }); setDialog(null); setToast(`已导入 ${created.length} 个号码并自动匹配套餐`); }} />}
    {dialog === "release" && <ConfirmDialog title="强制释放号码" description={`释放 ${selected?.phoneNumber} 后，当前租赁将立即终止。`} reason={reason} setReason={setReason} onClose={() => setDialog(null)} onConfirm={() => { if (!reason.trim()) return; setState((current: any) => applyRentalAction(current, selected.rentalId, { type: "FORCE_RELEASE", reason })); setDialog(null); setToast("号码已强制释放"); navigate("resources"); }} />}
  </>;
}

function hasSamePackageIds(left: number[], right: number[]) {
  return left.length === right.length && left.every((id) => right.includes(id));
}

function NumberDialog({ selected, numbers, packages, onClose, onSave }: any) {
  const [phoneNumber, setPhoneNumber] = useState(selected?.phoneNumber || "+888 ");
  const [priority, setPriority] = useState(selected?.priority ?? 100);
  const enabledPackages = [...packages]
    .filter((item: BusinessPackage) => item.enabled)
    .sort((a: BusinessPackage, b: BusinessPackage) => a.sort - b.sort || a.id - b.id);
  const autoPackageIds = getAutoMatchPackageIds(packages);
  const initialPackageIds = selected
    ? getNumberPackageSelection(packages, selected.id)
    : autoPackageIds;
  const [packageMode, setPackageMode] = useState<"AUTO" | "CUSTOM">(
    hasSamePackageIds(initialPackageIds, autoPackageIds) ? "AUTO" : "CUSTOM",
  );
  const [selectedPackageIds, setSelectedPackageIds] = useState<number[]>(initialPackageIds);
  const identityLocked = ["RENTED", "LOCKED"].includes(selected?.status);
  const draft = { phoneNumber, priority };
  const validation = validateNumberDraft(draft, numbers, selected?.id ?? null);
  const category = deriveNumberCategory(phoneNumber);
  const selectMode = (mode: "AUTO" | "CUSTOM") => {
    setPackageMode(mode);
    if (mode === "AUTO") setSelectedPackageIds(autoPackageIds);
  };
  const togglePackage = (packageId: number, checked: boolean) => {
    setSelectedPackageIds((current) => toggleFilteredSelection(current, [packageId], checked));
  };
  const packageSelectionValid = selectedPackageIds.length > 0;
  return (
    <Modal
      wide
      title={selected ? "编辑号码" : "新增号码"}
      subtitle="号码属性与适用套餐一次完成，价格由套餐统一维护"
      onClose={onClose}
    >
      <div className="form-grid">
        <label className="span-2">
          <span>完整号码</span>
          <input
            aria-label="完整号码"
            value={phoneNumber}
            disabled={identityLocked}
            onChange={(event) => setPhoneNumber(event.target.value)}
            placeholder="+888 0576 3924"
          />
          <small className={validation.errors.phoneNumber ? "danger-text" : "valid-text"}>
            {validation.errors.phoneNumber || (identityLocked ? "租赁或锁定中的号码不可修改" : "号码格式正确")}
          </small>
        </label>
        <label>
          <span>号码分类</span>
          <div className="readonly-field">
            <span className={`category-tag ${category === "NO_FOUR" ? "clean" : ""}`}>
              {category === "NO_FOUR" ? "无4号码" : "有4号码"}
            </span>
          </div>
          <small>根据号码自动识别</small>
        </label>
        <label>
          <span>优先级</span>
          <input
            aria-label="优先级"
            type="number"
            min={1}
            step={1}
            value={priority}
            onChange={(event) => setPriority(Number(event.target.value))}
          />
          <small className={validation.errors.priority ? "danger-text" : ""}>
            {validation.errors.priority || "数字越小，列表排序越靠前"}
          </small>
        </label>
      </div>
      <div className="scope-section number-package-section">
        <div className="section-label">
          <strong>适用套餐</strong>
          <span>价格统一在套餐配置中维护</span>
        </div>
        <div className="scope-options">
          <button
            type="button"
            aria-pressed={packageMode === "AUTO"}
            className={packageMode === "AUTO" ? "active" : ""}
            onClick={() => selectMode("AUTO")}
          >
            <span className="radio-dot" />
            <strong>自动匹配</strong>
            <small>自动包含所有已开启自动匹配的套餐</small>
          </button>
          <button
            type="button"
            aria-pressed={packageMode === "CUSTOM"}
            className={packageMode === "CUSTOM" ? "active" : ""}
            onClick={() => selectMode("CUSTOM")}
          >
            <span className="radio-dot" />
            <strong>自定义套餐</strong>
            <small>在本页面补充或取消套餐</small>
          </button>
        </div>
        <div className="number-package-check-list">
          {enabledPackages.map((packageItem: BusinessPackage) => {
            const finalPrice = packageItem.basePrice + (packageItem.mode === "UNLIMITED"
              ? packageItem.unlimitedExtraFee * (packageItem.durationDays / 30)
              : 0);
            return (
              <label key={packageItem.id} className={packageMode === "AUTO" ? "disabled" : ""}>
                <input
                  aria-label={`选择套餐：${packageItem.name}`}
                  type="checkbox"
                  disabled={packageMode === "AUTO"}
                  checked={selectedPackageIds.includes(packageItem.id)}
                  onChange={(event) => togglePackage(packageItem.id, event.target.checked)}
                />
                <span>
                  <strong>{packageItem.name}</strong>
                  <small>{packageItem.durationDays}天 · {packageItem.mode === "LIMITED" ? `${packageItem.includedUsageCount}次` : "无限次"}</small>
                </span>
                <b>{money(finalPrice)}</b>
              </label>
            );
          })}
          {enabledPackages.length === 0 && (
            <div className="selector-empty">当前没有已启用套餐，请先前往套餐配置新增或启用套餐</div>
          )}
        </div>
        <div className={`package-selection-summary ${packageSelectionValid ? "" : "invalid"}`}>
          <span>已选择 <b>{selectedPackageIds.length}</b> 个套餐</span>
          <small>
            {packageSelectionValid
              ? (packageMode === "AUTO" ? "后续新增号码会继续按套餐配置自动匹配" : "该号码使用自定义套餐范围")
              : "请至少选择一个套餐"}
          </small>
        </div>
      </div>
      <ModalFooter
        onClose={onClose}
        disabled={!validation.valid || !packageSelectionValid}
        onConfirm={() => onSave({
          phoneNumber,
          countryCode: "+888",
          category,
          priority,
          prices: selected?.prices ?? { 30: 0, 60: 0, 90: 0 },
          selectedPackageIds,
        })}
        label={selected ? "保存修改" : "确认新增"}
      />
    </Modal>
  );
}

function ImportDialog({ onClose, existing, nowIso, onImport }: any) {
  const [content, setContent] = useState("+888 0123 5678\n+888 0576 3924\ninvalid");
  const [checked, setChecked] = useState(false);
  const nextId = Math.max(0, ...existing.map((item: any) => item.id)) + 1;
  const result = buildImportedNumbers(content, existing, nextId, nowIso);
  return <Modal title="批量导入号码" subtitle="每行输入一个完整号码，系统将自动校验" onClose={onClose}><label className="textarea-label"><span>号码内容</span><textarea aria-label="号码内容" rows={8} value={content} onChange={(e) => { setContent(e.target.value); setChecked(false); }} /></label>{checked && <><div className="import-result"><div><strong>{result.created.length}</strong><span>可导入</span></div><div className="warning"><strong>{result.duplicates.length}</strong><span>重复</span></div><div className="danger"><strong>{result.invalid.length}</strong><span>格式错误</span></div></div>{(result.duplicates.length > 0 || result.invalid.length > 0) && <p className="import-hint">重复和格式错误的号码将自动跳过，只导入校验成功的号码。</p>}</>}<div className="modal-footer"><button className="plain-button" onClick={onClose}>取消</button><button className="primary-button" disabled={checked && result.created.length === 0} onClick={() => checked ? onImport(result.created) : setChecked(true)}>{checked ? "确认导入" : "开始校验"}</button></div></Modal>;
}

const verificationCodeOrderStatusLabel: Record<string, string> = {
  PENDING: "待处理",
  PROCESSING: "处理中",
  COMPLETED: "已完成",
  EXPIRED: "已超时",
  FAILED: "处理失败",
};

function VerificationCodeOrderStatus({ order }: { order: VerificationCodeOrder }) {
  return <span className={`status-pill status-${order.status.toLowerCase()}`}><i />{verificationCodeOrderStatusLabel[order.status] ?? order.status}</span>;
}

function getRentalUsageLabel(rental?: VerificationRental | null) {
  if (!rental) return "—";
  const totalUsageCount = rental.totalUsageCount;
  if (rental.packageMode === "UNLIMITED" || totalUsageCount === null) {
    return "不限次数";
  }
  return `剩余 ${Math.max(0, totalUsageCount - rental.usedUsageCount)} 次`;
}

export function VerificationCodeOrdersPage({
  state,
  setState,
  setToast,
  nowIso,
  focusOrderId = null,
  onFocusConsumed,
  onOpenSettings,
  onOpenAdminBot,
}: VerificationCodeOrdersPageProps) {
  const [keyword, setKeyword] = useState("");
  const [status, setStatus] = useState("");
  const [applied, setApplied] = useState({ keyword: "", status: "" });
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const codeOrders = state.verificationCodeOrders as VerificationCodeOrder[];
  const numbers = state.numbers as VerificationNumber[];
  const rentals = state.rentals as VerificationRental[];
  const orders = filterVerificationCodeOrders(codeOrders, numbers, applied) as VerificationCodeOrder[];
  const selected = codeOrders.find((order) => order.id === selectedId) ?? null;
  const webAdmin = state.tgAdminAccounts.find(
    (admin) => admin.backendOperator === "vast" && admin.enabled,
  );
  const webAdminId = webAdmin ? String(webAdmin.id) : null;
  const today = nowIso.slice(0, 10);
  const metrics = [
    ["待处理", codeOrders.filter((order) => order.status === "PENDING").length],
    ["处理中", codeOrders.filter((order) => order.status === "PROCESSING").length],
    ["今日完成", codeOrders.filter((order) => order.status === "COMPLETED" && order.completedAt?.slice(0, 10) === today).length],
    ["已超时", codeOrders.filter((order) => order.status === "EXPIRED").length],
  ];

  useEffect(() => {
    if (focusOrderId === null) return;
    if (codeOrders.some((order) => order.id === focusOrderId)) {
      setSelectedId(focusOrderId);
    }
    onFocusConsumed?.();
  }, [codeOrders, focusOrderId, onFocusConsumed]);

  const processOrder = (order: VerificationCodeOrder) => {
    if (order.status === "PROCESSING" && order.handler === webAdminId) {
      setSelectedId(order.id);
      return;
    }
    if (order.status !== "PENDING") return;
    try {
      if (webAdminId === null) throw new Error("当前后台操作员未绑定 TG 管理员");
      const next = claimVerificationCodeOrder(
        state,
        order.id,
        webAdminId,
        nowIso,
        "WEB_ADMIN",
      );
      setState(next);
      setSelectedId(order.id);
      setToast("收码订单已领取");
    } catch (error) {
      setToast(error instanceof Error ? error.message : "收码订单处理失败");
    }
  };

  return <>
    <section className="code-order-metrics">
      {metrics.map(([label, value]) => <article className="user-metric-card" key={label}><div><span>{label}</span><strong>{value}<small> 单</small></strong></div></article>)}
    </section>
    <section className="panel filter-panel">
      <div className="code-order-filter">
        <div className="input-with-icon"><Search size={15} /><input aria-label="收码订单搜索" value={keyword} onChange={(event) => setKeyword(event.target.value)} placeholder="搜索订单号、号码、用户名或 UID" /></div>
        <select aria-label="收码订单状态" value={status} onChange={(event) => setStatus(event.target.value)}><option value="">全部状态</option>{Object.entries(verificationCodeOrderStatusLabel).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
        <button className="primary-button" onClick={() => setApplied({ keyword, status })}><Search size={15} />查询</button>
        <button className="plain-button" onClick={() => { setKeyword(""); setStatus(""); setApplied({ keyword: "", status: "" }); }}>重置</button>
      </div>
    </section>
    <section className="panel table-panel">
      <div className="table-toolbar"><div><h2>收码订单列表</h2><p>人工领取并处理用户提交的收码请求 · 当前筛选 {orders.length} 条</p></div><div><button className="plain-button" onClick={onOpenSettings}>TG管理员设置</button><button className="primary-button" disabled={!webAdmin} onClick={() => webAdmin && onOpenAdminBot?.(webAdmin.id)}>管理员Bot原型</button></div></div>
      <div className="table-wrap">
        <table className="code-order-table">
          <thead><tr><th>收码订单号</th><th>完整号码</th><th>用户名 / UID</th><th>租赁订单号</th><th>套餐 / 剩余次数</th><th>申请时间</th><th>剩余处理时间</th><th>状态</th><th>处理人</th><th className="sticky-action">操作</th></tr></thead>
          <tbody>{orders.map((order) => {
            const number = numbers.find((item) => item.id === order.numberId);
            const rental = rentals.find((item) => item.id === order.rentalId);
            const active = ["PENDING", "PROCESSING"].includes(order.status);
            const owner = state.tgAdminAccounts.find(
              (admin) => String(admin.id) === order.claimedBy,
            );
            const canProcess = order.status === "PENDING" || (order.status === "PROCESSING" && order.handler === webAdminId);
            return <tr key={order.id}>
              <td><span className="business-no">{order.requestNo}</span></td>
              <td className="phone-cell">{number?.phoneNumber ?? "号码已删除"}</td>
              <td><span className="date-stack">{order.userName}<small>{order.userId}</small></span></td>
              <td><span className="business-no">{rental?.rentalNo || rental?.orderNo || "—"}</span></td>
              <td><span className="date-stack">{rental?.packageNameSnapshot ?? "—"}<small>{getRentalUsageLabel(rental)}</small></span></td>
              <td>{dateTime(order.requestedAt)}</td>
              <td>{active ? <b className="code-order-countdown">{formatCountdown(getRemainingSeconds(order.expiresAt, nowIso))}</b> : "—"}</td>
              <td><span className="date-stack"><VerificationCodeOrderStatus order={order} />{order.status === "COMPLETED" && order.maskedCode ? <small>验证码 {order.maskedCode}</small> : null}</span></td>
              <td><EmptyValue>{owner ? `${owner.displayName} (@${owner.username})` : null}</EmptyValue></td>
              <td className="sticky-action"><div className="code-order-actions"><button className="link-button" onClick={() => setSelectedId(order.id)}>查看详情</button><button className="link-button" disabled={!canProcess} onClick={() => processOrder(order)}>处理</button></div></td>
            </tr>;
          })}</tbody>
        </table>
        {orders.length === 0 && <div className="table-empty">没有符合当前条件的收码订单</div>}
      </div>
    </section>
    {selected && <VerificationCodeOrderDrawer
      order={selected}
      state={state}
      setState={setState}
      setToast={setToast}
      nowIso={nowIso}
      webAdminId={webAdminId}
      onClose={() => setSelectedId(null)}
      onProcess={() => processOrder(selected)}
    />}
  </>;
}

function VerificationCodeOrderDrawer({
  order,
  state,
  setState,
  setToast,
  nowIso,
  webAdminId,
  onClose,
  onProcess,
}: VerificationCodeOrdersPageProps & {
  order: VerificationCodeOrder;
  webAdminId: string | null;
  onClose: () => void;
  onProcess: () => void;
}) {
  const [code, setCode] = useState("");
  const [failureReason, setFailureReason] = useState("");
  const number = (state.numbers as VerificationNumber[]).find(
    (item) => item.id === order.numberId,
  );
  const rental = (state.rentals as VerificationRental[]).find(
    (item) => item.id === order.rentalId,
  );
  const items: [string, React.ReactNode][] = [
    ["收码订单号", order.requestNo],
    ["状态", verificationCodeOrderStatusLabel[order.status]],
    ["完整号码", number?.phoneNumber ?? "号码已删除"],
    ["用户名 / UID", `${order.userName} / ${order.userId}`],
    ["租赁订单号", rental?.rentalNo || rental?.orderNo || "—"],
    ["套餐名称", rental?.packageNameSnapshot ?? "—"],
    ["剩余次数", getRentalUsageLabel(rental)],
    ["申请时间", dateTime(order.requestedAt)],
    ["过期时间", dateTime(order.expiresAt)],
    ["处理人", order.handler || "—"],
  ];
  if (order.status === "PROCESSING") items.push(["领取时间", dateTime(order.processingAt)]);
  if (order.status === "COMPLETED") items.push(["完成时间", dateTime(order.completedAt)], ["验证码", order.maskedCode || "—"]);
  if (order.status === "FAILED") items.push(["失败时间", dateTime(order.failedAt)], ["失败原因", order.failureReason]);
  if (order.status === "EXPIRED") items.push(["超时时间", dateTime(order.expiresAt)]);
  const timeline: Array<[string, string | null]> = [
    ["用户申请收码", order.requestedAt],
  ];
  if (order.processingAt) {
    timeline.push([`${order.handler} 已领取处理`, order.processingAt]);
  }
  if (order.status === "COMPLETED") {
    timeline.push(["验证码已提交", order.completedAt]);
  }
  if (order.status === "FAILED") {
    timeline.push([`处理失败：${order.failureReason}`, order.failedAt]);
  }
  if (order.status === "EXPIRED") {
    timeline.push(["订单已超时", order.expiresAt]);
  }

  const complete = () => {
    try {
      if (webAdminId === null) throw new Error("当前后台操作员未绑定 TG 管理员");
      setState(completeVerificationCodeOrder(state, order.id, webAdminId, code, nowIso, "WEB_ADMIN"));
      setToast("验证码已提交");
      onClose();
    } catch (error) {
      setToast(error instanceof Error ? error.message : "验证码提交失败");
    }
  };
  const fail = () => {
    try {
      if (webAdminId === null) throw new Error("当前后台操作员未绑定 TG 管理员");
      setState(failVerificationCodeOrder(state, order.id, webAdminId, failureReason, nowIso, "WEB_ADMIN"));
      setToast("收码订单已标记为处理失败");
      onClose();
    } catch (error) {
      setToast(error instanceof Error ? error.message : "收码订单处理失败");
    }
  };
  const release = () => {
    try {
      if (webAdminId === null) throw new Error("当前后台操作员未绑定 TG 管理员");
      setState(releaseVerificationCodeOrder(state, order.id, webAdminId, nowIso, "WEB_ADMIN"));
      setToast("收码订单已释放");
      onClose();
    } catch (error) {
      setToast(error instanceof Error ? error.message : "收码订单释放失败");
    }
  };
  const ownedProcessing = order.status === "PROCESSING" && order.handler === webAdminId;

  return <div className="overlay"><aside className="drawer code-order-detail">
    <header><div><span className="eyebrow">收码订单详情</span><h2>{number?.phoneNumber ?? "号码已删除"}</h2><p>{order.requestNo}</p></div><button className="icon-button" onClick={onClose}><X size={19} /></button></header>
    <div className="drawer-status"><VerificationCodeOrderStatus order={order} /><span>{order.userName} · {rental?.packageNameSnapshot}</span></div>
    <div className="drawer-body"><InfoGrid items={items} /><div className="timeline">{timeline.map(([label, time]) => <div className="done" key={label}><i /><span><strong>{label}</strong><small>{dateTime(time)}</small></span></div>)}</div></div>
    <footer className="drawer-footer">
      {order.status === "PENDING" ? <button className="primary-button" onClick={onProcess}>处理</button> : ownedProcessing ? <div className="code-order-process-form"><label><span>验证码</span><input aria-label="验证码" inputMode="numeric" value={code} onChange={(event) => setCode(event.target.value)} placeholder="输入5至6位数字" /></label><button className="primary-button" onClick={complete}>提交验证码</button><label><span>失败原因 <b>*</b></span><input aria-label="失败原因" required value={failureReason} onChange={(event) => setFailureReason(event.target.value)} placeholder="填写失败原因" /></label><button className="plain-button danger-outline" onClick={fail}>处理失败</button><button className="plain-button" onClick={release}>释放订单</button></div> : <button className="primary-button" disabled>处理</button>}
    </footer>
  </aside></div>;
}

type TgAdminDraft = Pick<
  TgAdminAccount,
  | "tgUserId"
  | "username"
  | "displayName"
  | "backendOperator"
  | "enabled"
  | "notifyNewOrders"
>;

function TgAdminSettingsDrawer({
  state,
  setState,
  setToast,
  nowIso,
  onClose,
  onOpenAdminBot,
}: {
  state: BusinessState;
  setState: React.Dispatch<React.SetStateAction<BusinessState>>;
  setToast: (message: string) => void;
  nowIso: string;
  onClose: () => void;
  onOpenAdminBot: (adminId: number) => void;
}) {
  const [editing, setEditing] = useState<TgAdminAccount | "NEW" | null>(null);
  const failedNotifications = state.tgAdminNotifications.filter(
    (notification) => notification.deliveryStatus === "FAILED",
  );

  const updateAccount = (admin: TgAdminAccount, patch: Partial<TgAdminDraft>) => {
    try {
      const updated = updateTgAdminAccount(state, admin.id, patch, nowIso);
      let business = updated.business;
      if (updated.admin.enabled && updated.admin.notifyNewOrders) {
        business = backfillActiveNotificationsForAdmin(
          business,
          admin.id,
          nowIso,
        ).business;
      }
      setState(business);
      setToast("TG管理员配置已更新");
    } catch (error) {
      setToast(error instanceof Error ? error.message : "TG管理员配置更新失败");
    }
  };

  const removeAccount = (admin: TgAdminAccount) => {
    try {
      setState(removeTgAdminAccount(state, admin.id).business);
      setToast("TG管理员已解除绑定");
    } catch (error) {
      setToast(error instanceof Error ? error.message : "解除绑定失败");
    }
  };

  return <div className="overlay"><aside className="drawer tg-admin-settings-drawer">
    <header><div><span className="eyebrow">通知与处理账号</span><h2>TG管理员设置</h2><p>多个管理员可同时接收新收码订单，第一位领取者负责处理</p></div><button className="icon-button" onClick={onClose}><X size={19} /></button></header>
    <div className="drawer-body">
      <div className="tg-admin-toolbar"><div><strong>已绑定 {state.tgAdminAccounts.length} 个账号</strong><span>账号与后台操作员一一对应</span></div><button className="primary-button" onClick={() => setEditing("NEW")}><Plus size={15} />新增管理员</button></div>
      <div className="table-wrap tg-admin-table"><table><thead><tr><th>TG 用户名</th><th>TG User ID</th><th>显示名称</th><th>后台操作员</th><th>新订单通知</th><th>账号启用</th><th>操作</th></tr></thead><tbody>{state.tgAdminAccounts.map((admin) => <tr key={admin.id}><td><strong>@{admin.username}</strong></td><td className="business-no">{admin.tgUserId}</td><td>{admin.displayName}</td><td>{admin.backendOperator}</td><td><button aria-label={`${admin.username}新订单通知`} className={`switch ${admin.notifyNewOrders ? "on" : ""}`} onClick={() => updateAccount(admin, { notifyNewOrders: !admin.notifyNewOrders })}><i /></button></td><td><button aria-label={`${admin.username}账号启用`} className={`switch ${admin.enabled ? "on" : ""}`} onClick={() => updateAccount(admin, { enabled: !admin.enabled })}><i /></button></td><td><div className="tg-admin-actions"><button onClick={() => setEditing(admin)}>编辑</button><button onClick={() => onOpenAdminBot(admin.id)}>打开私聊</button><button className="danger" onClick={() => removeAccount(admin)}>解除绑定</button></div></td></tr>)}</tbody></table></div>
      <section className="tg-delivery-section"><h3>通知投递</h3>{failedNotifications.length === 0 ? <p>当前没有投递失败的通知</p> : failedNotifications.map((notification) => { const admin = state.tgAdminAccounts.find((row) => row.id === notification.adminId); const order = state.verificationCodeOrders.find((row) => row.id === notification.orderId); return <div key={notification.id}><span><b>投递失败</b>{order?.requestNo} → @{admin?.username}</span><button className="plain-button" onClick={() => { setState(retryTgAdminNotification(state, notification.id, nowIso).business); setToast("通知已重新投递"); }}>重试通知</button></div>; })}</section>
    </div>
    {editing && <TgAdminEditor
      account={editing === "NEW" ? null : editing}
      onClose={() => setEditing(null)}
      onSave={(draft) => {
        try {
          if (editing === "NEW") {
            const created = createTgAdminAccount(state, draft, nowIso);
            let business = created.business;
            if (created.admin.enabled && created.admin.notifyNewOrders) {
              business = backfillActiveNotificationsForAdmin(
                business,
                created.admin.id,
                nowIso,
              ).business;
            }
            setState(business);
            setToast("TG管理员已绑定");
          } else {
            updateAccount(editing, draft);
          }
          setEditing(null);
        } catch (error) {
          setToast(error instanceof Error ? error.message : "TG管理员保存失败");
        }
      }}
    />}
  </aside></div>;
}

function TgAdminEditor({
  account,
  onClose,
  onSave,
}: {
  account: TgAdminAccount | null;
  onClose: () => void;
  onSave: (draft: TgAdminDraft) => void;
}) {
  const [draft, setDraft] = useState<TgAdminDraft>({
    tgUserId: account?.tgUserId ?? "",
    username: account?.username ?? "",
    displayName: account?.displayName ?? "",
    backendOperator: account?.backendOperator ?? "",
    enabled: account?.enabled ?? true,
    notifyNewOrders: account?.notifyNewOrders ?? true,
  });
  const changeText = (field: keyof TgAdminDraft, value: string) => {
    setDraft((current) => ({ ...current, [field]: value }));
  };
  return <div className="tg-admin-editor"><header><div><h3>{account ? "编辑管理员" : "新增管理员"}</h3><p>TG User ID 与后台操作员均不可重复</p></div><button className="icon-button" onClick={onClose}><X size={17} /></button></header><div className="form-grid"><label><span>TG 用户名</span><input aria-label="TG 用户名" value={draft.username} onChange={(event) => changeText("username", event.target.value)} placeholder="例如 vast_admin" /></label><label><span>TG User ID</span><input aria-label="TG User ID" value={draft.tgUserId} onChange={(event) => changeText("tgUserId", event.target.value)} placeholder="Telegram 数字 ID" /></label><label><span>显示名称</span><input aria-label="显示名称" value={draft.displayName} onChange={(event) => changeText("displayName", event.target.value)} /></label><label><span>后台操作员</span><input aria-label="后台操作员" value={draft.backendOperator} onChange={(event) => changeText("backendOperator", event.target.value)} /></label><label className="switch-field"><span>新订单通知</span><button aria-pressed={draft.notifyNewOrders} className={`switch ${draft.notifyNewOrders ? "on" : ""}`} onClick={() => setDraft((current) => ({ ...current, notifyNewOrders: !current.notifyNewOrders }))}><i /></button></label><label className="switch-field"><span>账号启用</span><button aria-pressed={draft.enabled} className={`switch ${draft.enabled ? "on" : ""}`} onClick={() => setDraft((current) => ({ ...current, enabled: !current.enabled }))}><i /></button></label></div><div className="modal-actions"><button className="plain-button" onClick={onClose}>取消</button><button className="primary-button" onClick={() => onSave(draft)}>保存管理员</button></div></div>;
}

export function PackagesPage({ state, setState, setToast }: any) {
  const [dialog, setDialog] = useState(false);
  const [selected, setSelected] = useState<any>(null);
  const [viewingNumbers, setViewingNumbers] = useState<any>(null);
  const limitedCount = state.packages.filter((item: any) => item.mode === "LIMITED").length;
  const unlimitedCount = state.packages.filter((item: any) => item.mode === "UNLIMITED").length;
  const enabledCount = state.packages.filter((item: any) => item.enabled).length;
  const sortedPackages = [...state.packages].sort((a: any, b: any) => a.sort - b.sort || a.id - b.id);
  return <section className="panel table-panel">
    <div className="table-toolbar"><div><h2>租赁套餐</h2><p>配置不同租期与使用模式的价格</p></div><button className="primary-button" onClick={() => { setSelected(null); setDialog(true); }}><Plus size={15} />新增套餐</button></div>
    <div className="package-summary"><div><BadgeDollarSign size={20} /><span>限次套餐<strong>{limitedCount} 个</strong></span></div><div><Activity size={20} /><span>无限次套餐<strong>{unlimitedCount} 个</strong></span></div><div><Gauge size={20} /><span>当前启用<strong>{enabledCount} 个</strong></span></div></div>
    <div className="table-wrap"><table><thead><tr><th>排序</th><th>套餐名称</th><th>适用范围</th><th>租期</th><th>套餐类型</th><th>包含次数</th><th>基础价格</th><th>附加费</th><th>最终售价</th><th>自动匹配</th><th>状态</th><th>操作</th></tr></thead><tbody>
      {sortedPackages.map((p: any) => { const finalPrice = p.basePrice + (p.mode === "UNLIMITED" ? p.unlimitedExtraFee * (p.durationDays / 30) : 0); return <tr key={p.id}><td><span className="sort-chip">{p.sort}</span></td><td><strong>{p.name}</strong></td><td><span className="date-stack">{p.scopeType === "SELECTED" ? "指定号码" : "全部号码"}<small>{p.scopeType === "SELECTED" ? <button className="inline-detail-button" onClick={() => setViewingNumbers(p)}>查看号码 · {p.numberIds.length} 个</button> : "有4 / 无4均适用"}</small></span></td><td>{p.durationDays} 天</td><td><span className={`mode-tag ${p.mode.toLowerCase()}`}>{p.mode === "LIMITED" ? "限次" : "无限次"}</span></td><td>{p.includedUsageCount == null ? "不限" : `${p.includedUsageCount} 次`}</td><td>{money(p.basePrice)}</td><td>{money(p.unlimitedExtraFee)}</td><td className="money-cell">{money(finalPrice)}</td><td><span className="auto-match-cell"><button type="button" aria-label={`新增号码默认匹配：${p.name}`} aria-pressed={p.autoMatchNewNumbers} disabled={!p.enabled} className={`switch ${p.autoMatchNewNumbers ? "on" : ""}`} onClick={() => { setState((current: BusinessState) => ({ ...current, packages: current.packages.map((item: BusinessPackage) => item.id === p.id ? { ...item, autoMatchNewNumbers: !item.autoMatchNewNumbers } : item) })); setToast(p.autoMatchNewNumbers ? "已关闭新增号码默认匹配" : "已开启新增号码默认匹配"); }}><i /></button><small>{p.autoMatchNewNumbers ? "开启" : "关闭"}</small></span></td><td><button aria-label={p.enabled ? "停用套餐" : "启用套餐"} className={`switch ${p.enabled ? "on" : ""}`} onClick={() => { setState((current: any) => ({ ...current, packages: current.packages.map((item: any) => item.id === p.id ? { ...item, enabled: !item.enabled } : item) })); setToast(p.enabled ? "套餐已停用" : "套餐已启用"); }}><i /></button></td><td><div className="text-actions"><button onClick={() => { setSelected(p); setDialog(true); }}>编辑</button><button onClick={() => { setSelected({ ...p, id: null, name: `${p.name} 副本` }); setDialog(true); }}>复制</button></div></td></tr>; })}
    </tbody></table></div>
    {dialog && <PackageDialog selected={selected} numbers={state.numbers} nextSort={Math.max(0, ...state.packages.map((item: any) => item.sort)) + 1} onClose={() => setDialog(false)} onSave={(form: any) => { setState((current: any) => selected?.id ? ({ ...current, packages: current.packages.map((p: any) => p.id === selected.id ? { ...p, ...form } : p) }) : ({ ...current, packages: [...current.packages, { ...form, id: Math.max(...current.packages.map((p: any) => p.id)) + 1, enabled: true }] })); setDialog(false); setToast(selected?.id ? "套餐配置已更新" : "新套餐已创建"); }} />}
    {viewingNumbers && <PackageNumberDetailDialog packageItem={viewingNumbers} numbers={state.numbers} onClose={() => setViewingNumbers(null)} />}
  </section>;
}

function PackageDialog({ selected, numbers, nextSort, onClose, onSave }: any) {
  const [name, setName] = useState(selected?.name || "");
  const [sort, setSort] = useState(selected?.sort ?? nextSort);
  const [durationDays, setDuration] = useState(selected?.durationDays || 30);
  const [mode, setMode] = useState(selected?.mode || "LIMITED");
  const [count, setCount] = useState(selected?.includedUsageCount || 2);
  const [basePrice, setBasePrice] = useState(selected?.basePrice || 65);
  const [fee, setFee] = useState(selected?.unlimitedExtraFee || 10);
  const [autoMatchNewNumbers, setAutoMatchNewNumbers] = useState(
    selected?.id ? selected.autoMatchNewNumbers : false,
  );
  const [scopeType, setScopeType] = useState(selected?.scopeType || "ALL");
  const [selectedIds, setSelectedIds] = useState<number[]>(selected?.numberIds || []);
  const [numberCategory, setNumberCategory] = useState("ALL");
  const [numberStatus, setNumberStatus] = useState("CONFIGURABLE");
  const [numberKeyword, setNumberKeyword] = useState("");
  const finalPrice = basePrice + (mode === "UNLIMITED" ? fee * (durationDays / 30) : 0);
  const filteredNumbers = sortNumbersByPriority(numbers).filter((number: any) => {
    const categoryMatches = numberCategory === "ALL" || number.category === numberCategory;
    const statusMatches = numberStatus === "ALL" || !["DISABLED", "MAINTENANCE"].includes(number.status);
    const keywordMatches = !numberKeyword.trim() || number.phoneNumber.includes(numberKeyword.trim());
    return categoryMatches && statusMatches && keywordMatches;
  });
  const filteredIds = filteredNumbers.map((number: any) => number.id);
  const allFilteredSelected = filteredIds.length > 0 && filteredIds.every((id: number) => selectedIds.includes(id));
  const valid = Boolean(name.trim()) && Number.isInteger(sort) && sort >= 1 && basePrice >= 0 && (mode === "LIMITED" ? count > 0 : fee >= 0) && (scopeType === "ALL" || selectedIds.length > 0);
  return <Modal wide title={selected?.id ? "编辑套餐" : "新增套餐"} subtitle="配置价格与套餐适用的号码范围" onClose={onClose}><div className="form-grid"><label className="span-2"><span>套餐名称</span><input value={name} onChange={(e) => setName(e.target.value)} placeholder="例如：30天限次（2次）" /></label><label><span>套餐排序</span><input type="number" min={1} step={1} value={sort} onChange={(e) => setSort(Number(e.target.value))} /><small>数字越小，套餐展示越靠前</small></label><label><span>租赁周期</span><select value={durationDays} onChange={(e) => setDuration(Number(e.target.value))}><option value={30}>30 天</option><option value={60}>60 天</option><option value={90}>90 天</option></select></label><label><span>套餐类型</span><select value={mode} onChange={(e) => setMode(e.target.value)}><option value="LIMITED">限次套餐</option><option value="UNLIMITED">无限次套餐</option></select></label>{mode === "LIMITED" ? <label><span>包含次数</span><input type="number" min={1} value={count} onChange={(e) => setCount(Number(e.target.value))} /></label> : <label><span>每30天附加费</span><input type="number" min={0} value={fee} onChange={(e) => setFee(Number(e.target.value))} /></label>}<label><span>基础价格</span><input type="number" min={0} value={basePrice} onChange={(e) => setBasePrice(Number(e.target.value))} /></label><label className="span-2 auto-match-field"><span><strong>新增号码默认匹配</strong><small>只影响后续新增号码，不修改已有号码</small></span><button type="button" aria-label="新增号码默认匹配" aria-pressed={autoMatchNewNumbers} className={`switch ${autoMatchNewNumbers ? "on" : ""}`} onClick={() => setAutoMatchNewNumbers((current: boolean) => !current)}><i /></button></label></div><div className="scope-section"><div className="section-label"><strong>适用号码</strong><span>选择全部号码时，无4和有4号码会一起包含</span></div><div className="scope-options"><button aria-pressed={scopeType === "ALL"} className={scopeType === "ALL" ? "active" : ""} onClick={() => setScopeType("ALL")}><span className="radio-dot" /><strong>全部号码</strong><small>适用于当前全部号码，可对单个号码排除</small></button><button aria-pressed={scopeType === "SELECTED"} className={scopeType === "SELECTED" ? "active" : ""} onClick={() => setScopeType("SELECTED")}><span className="radio-dot" /><strong>指定号码</strong><small>按分类筛选后勾选具体号码</small></button></div>{scopeType === "SELECTED" && <div className="number-selector"><div className="number-selector-toolbar"><select aria-label="筛选号码分类" value={numberCategory} onChange={(e) => setNumberCategory(e.target.value)}><option value="ALL">全部分类</option><option value="NO_FOUR">无4号码</option><option value="HAS_FOUR">有4号码</option></select><select aria-label="筛选号码状态" value={numberStatus} onChange={(e) => setNumberStatus(e.target.value)}><option value="CONFIGURABLE">可配置号码</option><option value="ALL">全部状态</option></select><div className="input-with-icon"><Search size={14} /><input value={numberKeyword} onChange={(e) => setNumberKeyword(e.target.value)} placeholder="搜索完整号码" /></div><span className="selection-summary">已选择 <b>{selectedIds.length}</b> 个</span></div><label className="select-filtered"><input type="checkbox" checked={allFilteredSelected} onChange={(e) => setSelectedIds(toggleFilteredSelection(selectedIds, filteredIds, e.target.checked))} /><span>全选当前筛选结果（{filteredNumbers.length} 个）</span></label><div className="number-check-list">{filteredNumbers.map((number: any) => <label key={number.id}><input type="checkbox" checked={selectedIds.includes(number.id)} onChange={(e) => setSelectedIds(toggleFilteredSelection(selectedIds, [number.id], e.target.checked))} /><span className="phone-cell">{number.phoneNumber}</span><span className={`category-tag ${number.category === "NO_FOUR" ? "clean" : ""}`}>{number.category === "NO_FOUR" ? "无4" : "有4"}</span><StatusPill status={number.status} /><small>优先级 {number.priority}</small></label>)}{filteredNumbers.length === 0 && <div className="selector-empty">没有匹配的号码</div>}</div>{selectedIds.length === 0 && <small className="danger-text selector-validation">指定号码模式下，请至少勾选一个号码</small>}</div>}</div><div className="price-preview"><span>最终售价</span><strong>{money(finalPrice)}</strong><small>基础价格 {money(basePrice)} {mode === "UNLIMITED" ? `+ 附加费 ${money(fee)} × ${durationDays / 30}个月` : ""}</small></div><ModalFooter onClose={onClose} disabled={!valid} onConfirm={() => onSave({ name, sort, category: "ALL", scopeType, numberIds: scopeType === "ALL" ? [] : selectedIds, excludedNumberIds: scopeType === "ALL" && selected?.scopeType === "ALL" ? selected.excludedNumberIds ?? [] : [], durationDays, mode, includedUsageCount: mode === "LIMITED" ? count : null, basePrice, unlimitedExtraFee: mode === "UNLIMITED" ? fee : 0, autoMatchNewNumbers })} label="保存套餐" /></Modal>;
}

function PackageNumberDetailDialog({ packageItem, numbers, onClose }: any) {
  const rows = sortNumbersByPriority(numbers.filter((item: any) => packageItem.numberIds.includes(item.id)));
  return <Modal title="套餐适用号码" subtitle={`${packageItem.name} · 共 ${rows.length} 个号码`} onClose={onClose}><div className="package-number-detail">{rows.map((number: any) => <div key={number.id}><span className="phone-cell">{number.phoneNumber}</span><span className={`category-tag ${number.category === "NO_FOUR" ? "clean" : ""}`}>{number.category === "NO_FOUR" ? "无4" : "有4"}</span><StatusPill status={number.status} /><small>优先级 {number.priority}</small></div>)}</div><div className="modal-footer"><button className="primary-button" onClick={onClose}>关闭</button></div></Modal>;
}

export function RentalsPage({
  state,
  setState,
  setToast,
  nowIso,
  focusReferenceNo,
  onFocusConsumed,
}: RentalsPageProps) {
  const [tab, setTab] = useState("all");
  const [draftKeyword, setDraftKeyword] = useState("");
  const [draftPackageMode, setDraftPackageMode] = useState("");
  const [draftPaymentMethod, setDraftPaymentMethod] = useState("");
  const [filters, setFilters] = useState({ keyword: "", packageMode: "", paymentMethod: "" });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [selected, setSelected] = useState<any>(null);
  const [action, setAction] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [duration, setDuration] = useState(30);
  const [usageDelta, setUsageDelta] = useState(1);
  const consumedFocusToken = useRef<string | null>(null);
  const filteredRows = filterRentals(state.rentals, state.numbers, { ...filters, tab, nowIso });
  const pageData = paginateRows(filteredRows, page, pageSize);
  const actionLabels: Record<string, string> = { CONFIRM_PAYMENT: "人工确认支付", CANCEL: "取消订单", RENEW: "后台免费延长租期", ADJUST_USAGE: "调整使用次数", UPGRADE_UNLIMITED: "后台免费升级无限次", TERMINATE: "提前终止租赁" };
  const successLabels: Record<string, string> = { CONFIRM_PAYMENT: "支付状态已更新为已支付", CANCEL: "待支付订单已取消", RENEW: "租赁到期时间已更新", ADJUST_USAGE: "可用次数已调整", UPGRADE_UNLIMITED: "套餐已升级为无限次", TERMINATE: "租赁已提前终止，号码已释放" };
  useEffect(() => {
    if (!focusReferenceNo) {
      consumedFocusToken.current = null;
      return;
    }
    if (consumedFocusToken.current === focusReferenceNo) return;
    consumedFocusToken.current = focusReferenceNo;
    const matches = state.rentals.filter(
      (rental) =>
        rental.orderNo === focusReferenceNo ||
        rental.rentalNo === focusReferenceNo,
    );
    setSelected(matches.length === 1 ? matches[0] : null);
    onFocusConsumed?.();
  }, [focusReferenceNo, onFocusConsumed, state.rentals]);
  const applyFilters = () => {
    setFilters({ keyword: draftKeyword, packageMode: draftPackageMode, paymentMethod: draftPaymentMethod });
    setPage(1);
  };
  const resetFilters = () => {
    setDraftKeyword("");
    setDraftPackageMode("");
    setDraftPaymentMethod("");
    setFilters({ keyword: "", packageMode: "", paymentMethod: "" });
    setPage(1);
  };
  const execute = () => {
    if (!reason.trim()) return;
    try {
      setState((current: any) => applyRentalAction(current, selected.id, { type: action, reason, durationDays: duration, usageDelta, nowIso }));
      setSelected((current: any) => ({ ...current }));
      setToast(successLabels[action!] || "操作成功");
      setAction(null);
    } catch (error: any) { setToast(error.message); }
  };
  const confirmationDescription = action === "TERMINATE"
    ? "本操作会释放号码，且不自动退款，请确认已完成线下核对。"
    : ["RENEW", "UPGRADE_UNLIMITED"].includes(action || "")
      ? "这是后台免费调整，不产生支付订单，请确认用户权益变更。"
      : "此操作会同步更新租赁和号码状态，请确认信息无误。";
  return <>
    <section className="rental-tabs"><button className={tab === "all" ? "active" : ""} onClick={() => { setTab("all"); setPage(1); }}>全部租赁 <b>{state.rentals.length}</b></button><button className={tab === "pending" ? "active" : ""} onClick={() => { setTab("pending"); setPage(1); }}>待支付 <b>{state.rentals.filter((r: any) => r.rentalStatus === "PENDING_PAYMENT").length}</b></button><button className={tab === "expiring" ? "active" : ""} onClick={() => { setTab("expiring"); setPage(1); }}>即将到期 <b>{state.rentals.filter((r: any) => ["ACTIVE","QUOTA_USED"].includes(r.rentalStatus) && getDaysLeft(r.endsAt, nowIso) <= 7).length}</b></button></section>
    <section className="panel filter-panel"><div className="rental-filter"><div className="input-with-icon"><Search size={15} /><input value={draftKeyword} onChange={(e) => setDraftKeyword(e.target.value)} onKeyDown={(e) => e.key === "Enter" && applyFilters()} placeholder="搜索订单号、租赁编号、号码或用户" /></div><select aria-label="套餐类型" value={draftPackageMode} onChange={(e) => setDraftPackageMode(e.target.value)}><option value="">全部套餐类型</option><option value="LIMITED">限次套餐</option><option value="UNLIMITED">无限次套餐</option></select><select aria-label="支付方式" value={draftPaymentMethod} onChange={(e) => setDraftPaymentMethod(e.target.value)}><option value="">全部支付方式</option><option value="BALANCE">余额支付</option><option value="TRANSFER">转账支付</option><option value="OKPAY">OkPay</option></select><button className="primary-button" onClick={applyFilters}><Search size={15} />查询</button><button className="plain-button" onClick={resetFilters}>重置</button></div></section>
    <section className="panel table-panel"><div className="table-toolbar"><div><h2>租赁业务列表</h2><p>订单、支付和租赁状态统一展示 · 当前筛选 {filteredRows.length} 条</p></div></div><div className="table-wrap"><table><thead><tr><th>业务编号</th><th>用户</th><th>租赁号码</th><th>套餐</th><th>使用次数</th><th>应付金额</th><th>支付</th><th>租赁状态</th><th>剩余时间</th><th>创建时间</th><th className="sticky-action">操作</th></tr></thead><tbody>{pageData.rows.map((r: any) => { const n = state.numbers.find((item: any) => item.id === r.numberId); return <tr key={r.id}><td><span className="business-no">{r.rentalNo || r.orderNo}</span><small className="sub-id">{r.rentalNo ? r.orderNo : "订单待支付"}</small></td><td><span className="user-cell"><i>{r.userName.slice(0,1).toUpperCase()}</i><span>{r.userName}<small>{r.userId}</small></span></span></td><td className="phone-cell">{n?.phoneNumber || "号码已删除"}</td><td><span className="date-stack">{r.packageNameSnapshot || `${r.durationDays}天套餐`}<small>{r.packageMode === "LIMITED" ? "限次" : "无限次"}</small></span></td><td>{r.totalUsageCount == null ? <span className="unlimited">不限次数</span> : <span>{r.usedUsageCount} / {r.totalUsageCount} 次</span>}</td><td className="money-cell">{money(r.payableAmount)}</td><td><span className="date-stack">{r.paymentMethod === "BALANCE" ? "余额支付" : r.paymentMethod === "TRANSFER" ? "转账支付" : "OkPay"}<small><StatusPill status={r.paymentStatus} /></small></span></td><td><StatusPill status={r.rentalStatus} /></td><td>{r.rentalStatus === "PENDING_PAYMENT" ? <b className="warning-text">{formatCountdown(getRemainingSeconds(r.expiresAt, nowIso))}</b> : r.endsAt ? <b className={getDaysLeft(r.endsAt, nowIso) <= 3 ? "danger-text" : ""}>{getDaysLeft(r.endsAt, nowIso)} 天</b> : "—"}</td><td>{dateTime(r.createdAt)}</td><td className="sticky-action"><button className="link-button" onClick={() => setSelected(r)}>查看详情</button></td></tr>; })}</tbody></table>{pageData.rows.length === 0 && <div className="table-empty">没有符合当前条件的租赁业务</div>}</div><Pagination total={filteredRows.length} page={pageData.page} pageSize={pageSize} onPageChange={setPage} onPageSizeChange={(size: number) => { setPageSize(size); setPage(1); }} /></section>
    {selected && <RentalDrawer rental={state.rentals.find((r: any) => r.id === selected.id) || selected} state={state} nowIso={nowIso} onClose={() => setSelected(null)} onAction={(type: string) => { setAction(type); setReason(""); }} />}
    {action && <ConfirmDialog title={actionLabels[action]} description={confirmationDescription} reason={reason} setReason={setReason} onClose={() => setAction(null)} onConfirm={execute}>{action === "RENEW" && <label><span>免费延长周期</span><select value={duration} onChange={(e) => setDuration(Number(e.target.value))}><option value={30}>延长 30 天</option><option value={60}>延长 60 天</option><option value={90}>延长 90 天</option></select><small>后台免费调整，不产生新的支付订单</small></label>}{action === "ADJUST_USAGE" && <label><span>次数调整</span><input type="number" value={usageDelta} onChange={(e) => setUsageDelta(Number(e.target.value))} /></label>}</ConfirmDialog>}
  </>;
}

function RentalDrawer({ rental, state, nowIso, onClose, onAction }: any) {
  const [tab, setTab] = useState("basic");
  const number = state.numbers.find((n: any) => n.id === rental.numberId);
  const packageName = rental.packageNameSnapshot || `${rental.durationDays}天套餐`;
  return <div className="overlay"><aside className="drawer"><header><div><span className="eyebrow">租赁业务详情</span><h2>{number?.phoneNumber || "号码已删除"}</h2><p>{rental.rentalNo || rental.orderNo}</p></div><button className="icon-button" onClick={onClose}><X size={19} /></button></header><div className="drawer-status"><StatusPill status={rental.rentalStatus} /><span>{rental.userName} · {packageName}</span></div><nav className="drawer-tabs">{[["basic","基本信息"],["payment","金额与支付"],["rental","租赁状态"],["usage","使用记录"],["actions","处理记录"]].map(([key,label]) => <button key={key} className={tab === key ? "active" : ""} onClick={() => setTab(key)}>{label}</button>)}</nav><div className="drawer-body">
    {tab === "basic" && <InfoGrid items={[["订单号", rental.orderNo],["租赁编号", rental.rentalNo || "支付后生成"],["租赁用户", `${rental.userName} (${rental.userId})`],["租赁号码", number?.phoneNumber || "号码已删除"],["套餐", packageName],["租赁周期", `${rental.durationDays} 天`],["创建时间", dateTime(rental.createdAt)],["号码分类", number?.category === "NO_FOUR" ? "无4号码" : "有4号码"]]} />}
    {tab === "payment" && <><InfoGrid items={[["基础金额", money(rental.originalAmount)],["无限次附加费", money(rental.extraAmount)],["优惠金额", money(rental.discountAmount)],["应付金额", money(rental.payableAmount)],["实付金额", money(rental.paidAmount)],["支付方式", rental.paymentMethod],["支付状态", statusLabel[rental.paymentStatus]],["渠道流水号", rental.paymentStatus === "PAID" ? `PAY${rental.id}87219` : "—"]]} /><div className="amount-card"><span>应付总额</span><strong>{money(rental.payableAmount)}</strong><small>价格已经按照套餐配置自动计算</small></div></>}
    {tab === "rental" && <><InfoGrid items={[["开始时间", dateTime(rental.startedAt)],["到期时间", dateTime(rental.endsAt)],["剩余租期", rental.endsAt ? `${getDaysLeft(rental.endsAt, nowIso)} 天` : "—"],["套餐类型", rental.packageMode === "LIMITED" ? "限次套餐" : "无限次套餐"],["已使用次数", `${rental.usedUsageCount} 次`],["总次数", rental.totalUsageCount == null ? "不限次数" : `${rental.totalUsageCount} 次`]]} /><div className="timeline"><div className="done"><i /><span><strong>订单创建</strong><small>{dateTime(rental.createdAt)}</small></span></div><div className={rental.paymentStatus === "PAID" ? "done" : ""}><i /><span><strong>支付完成</strong><small>{rental.paymentStatus === "PAID" ? dateTime(rental.startedAt) : "等待支付"}</small></span></div><div><i /><span><strong>租赁到期</strong><small>{dateTime(rental.endsAt)}</small></span></div></div></>}
    {tab === "usage" && (rental.usageRecords.length ? <div className="usage-list">{rental.usageRecords.map((u: any) => <div key={u.id}><div className="usage-platform">{u.platform.slice(0,1)}</div><div><strong>{u.platform}</strong><span>{dateTime(u.receivedAt)} · 验证码 {u.verificationCode}</span></div><StatusPill status={u.result === "SUCCESS" ? "ACTIVE" : "FAILED"} /></div>)}</div> : <EmptyState text="暂无使用记录" />)}
    {tab === "actions" && (rental.actionRecords.length ? <div className="action-list">{[...rental.actionRecords].reverse().map((a: any) => <div key={a.id}><i /><div><strong>{a.action}<span>{a.operator}</span></strong><p>{a.summary}</p><small>{dateTime(a.createdAt)} · {a.reason}</small></div></div>)}</div> : <EmptyState text="暂无处理记录" />)}
  </div><footer className="drawer-footer">{rental.rentalStatus === "PENDING_PAYMENT" && <><button className="plain-button danger-outline" onClick={() => onAction("CANCEL")}>取消订单</button><button className="primary-button" onClick={() => onAction("CONFIRM_PAYMENT")}>人工确认支付</button></>}{["ACTIVE","QUOTA_USED"].includes(rental.rentalStatus) && <><button className="plain-button danger-outline" onClick={() => onAction("TERMINATE")}>提前终止（不自动退款）</button>{rental.packageMode === "LIMITED" && <><button className="plain-button" onClick={() => onAction("ADJUST_USAGE")}>调整次数</button><button className="plain-button" onClick={() => onAction("UPGRADE_UNLIMITED")}>后台免费升级</button></>}<button className="primary-button" onClick={() => onAction("RENEW")}>后台免费延长</button></>}</footer></aside></div>;
}

function InfoGrid({ items }: { items: [string, any][] }) {
  return <div className="info-grid">{items.map(([label,value]) => <div key={label}><span>{label}</span><strong><EmptyValue>{value}</EmptyValue></strong></div>)}</div>;
}

function EmptyState({ text }: { text: string }) {
  return <div className="empty-state"><div><FileText size={26} /></div><strong>{text}</strong><span>当前业务还没有相关数据</span></div>;
}

function Modal({ title, subtitle, onClose, children, wide = false }: any) {
  return <div className="overlay modal-overlay"><section className={`modal ${wide ? "wide" : ""}`}><header><div><h2>{title}</h2><p>{subtitle}</p></div><button className="icon-button" onClick={onClose}><X size={18} /></button></header><div className="modal-body">{children}</div></section></div>;
}

function ModalFooter({ onClose, onConfirm, label, disabled }: any) {
  return <div className="modal-footer"><button className="plain-button" onClick={onClose}>取消</button><button className="primary-button" disabled={disabled} onClick={onConfirm}>{label}</button></div>;
}

function ConfirmDialog({ title, description, reason, setReason, onClose, onConfirm, children }: any) {
  return <Modal title={title} subtitle={description} onClose={onClose}><div className="change-preview"><div><span>操作影响</span><strong>租赁状态与号码占用状态将同步更新</strong></div><RefreshCw size={18} /></div>{children && <div className="action-extra">{children}</div>}<label className="textarea-label"><span>操作原因 <b>*</b></span><textarea rows={4} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="请填写本次操作原因，便于后续追溯" />{!reason.trim() && <small className="danger-text">请填写操作原因</small>}</label><ModalFooter onClose={onClose} onConfirm={onConfirm} disabled={!reason.trim()} label="确认处理" /></Modal>;
}
