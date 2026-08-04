import { BotMessage, type InlineAction } from "./telegram-chat-ui";
import type { ReactNode } from "react";

const PAGE_SIZE = 5;

type Navigate = (scene: string, label: string) => void;

type AssetPurchase = {
  id: string | number;
  assetType: string;
  assetValue: string;
  orderNo: string;
  amount: number;
  status: string;
  createdAt: string;
};

type RechargeRecord = {
  id: string | number;
  rechargeNo: string;
  amount: number;
  method: string;
  status: string;
  createdAt: string;
};

type RechargeOrder = {
  id: string | number;
  rechargeNo: string;
  payableAmount: number;
  receivedAmount: number | null;
  status: string;
  network: string;
  txHash: string | null;
  createdAt: string;
};

type AccountTransaction = {
  id: string | number;
  type: string;
  amount: number;
  beforeBalance: number;
  afterBalance: number;
  reason: string;
  createdAt: string;
};

type UserDetail = {
  user: {
    userName: string;
    userId: string;
    status: string;
    balance: number;
  };
  activeRentalCount: number;
  assetPurchases: AssetPurchase[];
  rechargeRecords: RechargeRecord[];
  rechargeOrders: RechargeOrder[];
  accountTransactions: AccountTransaction[];
};

type SceneProps = {
  detail: UserDetail;
  nowIso: string;
  onNavigate: Navigate;
};

type HistoryProps = SceneProps & {
  page: number;
  onPage: (page: number) => void;
};

const sceneTitles: Record<string, string> = {
  ANONYMOUS_HISTORY: "匿名号码历史",
  USERNAME_HISTORY: "用户名购买历史",
  RECHARGE_RECORDS: "充值记录",
  ACCOUNT_TRANSACTIONS: "账变记录",
};

const transactionTypes: Record<string, string> = {
  RECHARGE: "用户充值",
  BALANCE_PAYMENT: "余额支付",
  ADMIN_CREDIT: "管理员加款",
  ADMIN_DEBIT: "管理员扣款",
};

const rechargeStatuses: Record<string, string> = {
  PENDING: "待到账",
  DETECTED: "已检测",
  CONFIRMING: "确认中",
  SUCCESS: "成功",
  EXPIRED: "已过期",
  CANCELLED: "已取消",
  REVIEW: "人工复核",
};

function money(value: number) {
  return `${Number(value).toFixed(2)}U`;
}

function dateLabel(value?: string | null) {
  return value ? value.slice(0, 16).replace("T", " ") : "—";
}

function hashSummary(value?: string | null) {
  if (!value) return "—";
  return value.length > 14 ? `${value.slice(0, 8)}…${value.slice(-6)}` : value;
}

function pageRows<Row>(rows: Row[], page: number) {
  const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const currentPage = Math.min(Math.max(1, page), totalPages);
  return {
    currentPage,
    totalPages,
    rows: rows.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE),
  };
}

function RecordPagination({
  page,
  totalPages,
  onPage,
}: {
  page: number;
  totalPages: number;
  onPage: (page: number) => void;
}) {
  if (totalPages <= 1) return null;
  return (
    <div className="tg-record-pagination">
      <button disabled={page === 1} onClick={() => onPage(page - 1)}>上一页</button>
      <span>{page} / {totalPages}</span>
      <button disabled={page === totalPages} onClick={() => onPage(page + 1)}>下一页</button>
    </div>
  );
}

function HistoryMessage<Row>({
  title,
  rows,
  page,
  onPage,
  nowIso,
  onNavigate,
  renderRow,
}: {
  title: string;
  rows: Row[];
  page: number;
  onPage: (page: number) => void;
  nowIso: string;
  onNavigate: Navigate;
  renderRow: (row: Row) => ReactNode;
}) {
  const pageData = pageRows(rows, page);
  return (
    <BotMessage
      nowIso={nowIso}
      onNavigate={onNavigate}
      actions={[{ label: "返回个人中心", scene: "PERSONAL_CENTER" }]}
    >
      <h3>📚 {title}</h3>
      {pageData.rows.length ? (
        <div className="tg-record-list">{pageData.rows.map(renderRow)}</div>
      ) : (
        <div className="tg-empty-records">暂无{title}记录</div>
      )}
      <RecordPagination
        page={pageData.currentPage}
        totalPages={pageData.totalPages}
        onPage={onPage}
      />
    </BotMessage>
  );
}

export function PersonalCenterScene({ detail, nowIso, onNavigate }: SceneProps) {
  const actions: InlineAction[] = [
    { label: "匿名号码历史", scene: "ANONYMOUS_HISTORY" },
    { label: "用户名购买历史", scene: "USERNAME_HISTORY" },
    { label: "充值记录", scene: "RECHARGE_RECORDS" },
    { label: "账变记录", scene: "ACCOUNT_TRANSACTIONS" },
    { label: "💰 余额充值", scene: "RECHARGE", tone: "accent" },
    { label: "🏠 返回首页", scene: "HOME" },
  ];
  return (
    <BotMessage nowIso={nowIso} onNavigate={onNavigate} actions={actions}>
      <h3>👤 个人中心</h3>
      <div className="tg-profile-summary">
        <strong>@{detail.user.userName}</strong>
        <span>{detail.user.status === "FROZEN" ? "已冻结" : "正常"}</span>
      </div>
      <div className="tg-profile-meta">
        <span>UID</span><strong>{detail.user.userId}</strong>
        <span>当前余额</span><strong>{money(detail.user.balance)}</strong>
        <span>有效租赁</span><strong>{detail.activeRentalCount} 个</strong>
      </div>
    </BotMessage>
  );
}

export function MissingPersonalCenterUserScene({
  nowIso,
  onNavigate,
}: {
  nowIso: string;
  onNavigate: Navigate;
}) {
  return (
    <BotMessage
      nowIso={nowIso}
      onNavigate={onNavigate}
      actions={[{ label: "🏠 返回首页", scene: "HOME" }]}
    >
      <h3>⚠️ 无法加载个人中心</h3>
      <div className="tg-empty-records">
        未找到当前演示用户资料，请返回首页后重试。
      </div>
    </BotMessage>
  );
}

export function AssetHistoryScene({
  assetType,
  detail,
  page,
  onPage,
  nowIso,
  onNavigate,
}: HistoryProps & { assetType: "ANONYMOUS_NUMBER" | "USERNAME" }) {
  const rows = detail.assetPurchases.filter(
    (item) => item.assetType === assetType,
  );
  const title = assetType === "ANONYMOUS_NUMBER"
    ? sceneTitles.ANONYMOUS_HISTORY
    : sceneTitles.USERNAME_HISTORY;
  return (
    <HistoryMessage
      title={title}
      rows={rows}
      page={page}
      onPage={onPage}
      nowIso={nowIso}
      onNavigate={onNavigate}
      renderRow={(record) => (
        <div className="tg-record-item" key={record.id}>
          <div><strong>{record.assetValue}</strong><b>{money(record.amount)}</b></div>
          <span>订单号：{record.orderNo}</span>
          <small>{record.status === "COMPLETED" ? "已完成" : record.status} · {dateLabel(record.createdAt)}</small>
        </div>
      )}
    />
  );
}

export function RechargeRecordScene({
  detail,
  page,
  onPage,
  nowIso,
  onNavigate,
}: HistoryProps) {
  return (
    <HistoryMessage
      title={sceneTitles.RECHARGE_RECORDS}
      rows={detail.rechargeOrders}
      page={page}
      onPage={onPage}
      nowIso={nowIso}
      onNavigate={onNavigate}
      renderRow={(record) => (
        <div className="tg-record-item" key={record.id}>
          <div><strong>{record.rechargeNo}</strong><b>{money(record.payableAmount)}</b></div>
          <span>实收：{record.receivedAmount == null ? "—" : money(record.receivedAmount)} · 网络：{record.network}</span>
          <span>交易哈希：{hashSummary(record.txHash)}</span>
          <small>{rechargeStatuses[record.status] ?? record.status} · {dateLabel(record.createdAt)}</small>
        </div>
      )}
    />
  );
}

export function AccountTransactionScene({
  detail,
  page,
  onPage,
  nowIso,
  onNavigate,
}: HistoryProps) {
  return (
    <HistoryMessage
      title={sceneTitles.ACCOUNT_TRANSACTIONS}
      rows={detail.accountTransactions}
      page={page}
      onPage={onPage}
      nowIso={nowIso}
      onNavigate={onNavigate}
      renderRow={(record) => {
        const credit = record.amount >= 0;
        return (
          <div className="tg-record-item" key={record.id}>
            <div>
              <strong>{transactionTypes[record.type] ?? record.type}</strong>
              <b className={`tg-record-amount ${credit ? "credit" : "debit"}`}>
                {credit ? "+" : ""}{money(record.amount)}
              </b>
            </div>
            <span>{money(record.beforeBalance)} → {money(record.afterBalance)}</span>
            <small>{record.reason} · {dateLabel(record.createdAt)}</small>
          </div>
        );
      }}
    />
  );
}

export function PersonalCenterScenes({
  scene,
  detail,
  nowIso,
  page,
  onPage,
  onNavigate,
}: {
  scene: string;
  detail: UserDetail | null;
  nowIso: string;
  page: number;
  onPage: (page: number) => void;
  onNavigate: Navigate;
}) {
  if (!detail) {
    return <MissingPersonalCenterUserScene nowIso={nowIso} onNavigate={onNavigate} />;
  }
  if (scene === "PERSONAL_CENTER") {
    return <PersonalCenterScene detail={detail} nowIso={nowIso} onNavigate={onNavigate} />;
  }
  if (scene === "ANONYMOUS_HISTORY" || scene === "USERNAME_HISTORY") {
    return (
      <AssetHistoryScene
        assetType={scene === "ANONYMOUS_HISTORY" ? "ANONYMOUS_NUMBER" : "USERNAME"}
        detail={detail}
        page={page}
        onPage={onPage}
        nowIso={nowIso}
        onNavigate={onNavigate}
      />
    );
  }
  if (scene === "RECHARGE_RECORDS") {
    return <RechargeRecordScene detail={detail} page={page} onPage={onPage} nowIso={nowIso} onNavigate={onNavigate} />;
  }
  if (scene === "ACCOUNT_TRANSACTIONS") {
    return <AccountTransactionScene detail={detail} page={page} onPage={onPage} nowIso={nowIso} onNavigate={onNavigate} />;
  }
  return null;
}
