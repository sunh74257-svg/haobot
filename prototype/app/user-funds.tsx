"use client";

import {
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";

import { Pagination } from "./admin-ui";
import {
  createPrototypeState,
  formatDateTime,
  paginateRows,
} from "./prototype-state.mjs";
import {
  filterAllUserFundTransactions,
  filterUserFundTransactions,
  getUserBalanceUsage,
} from "./user-balance-usage.mjs";

type BusinessState = ReturnType<typeof createPrototypeState>;

export type FundPreset =
  | "ALL"
  | "RECHARGE"
  | "NUMBER_RENTAL"
  | "RENTAL_RENEWAL"
  | "PACKAGE_UPGRADE"
  | "OTHER_CONSUMPTION"
  | "ADMIN_CREDIT"
  | "ADMIN_DEBIT"
  | "CONSUMPTION"
  | "ADMIN";

type FundDraft = {
  fromDate: string;
  toDate: string;
  preset: FundPreset;
  reference: string;
};

type FundRow = {
  id: string | number;
  createdAt: string;
  usageCategory: string;
  referenceType: string | null;
  referenceNo: string | null;
  referenceExists: boolean;
  amount: number;
  beforeBalance: number;
  afterBalance: number;
  reason: string;
  operator: string;
};

type GlobalFundDraft = FundDraft & { userKeyword: string };
type GlobalFundRow = FundRow & { userName: string; userId: string };
type GlobalFundLedgerFiltersProps = {
  draft: GlobalFundDraft;
  setDraft: Dispatch<SetStateAction<GlobalFundDraft>>;
  error: string;
  onApply: () => void;
  onReset: () => void;
};
type GlobalFundLedgerTableProps = {
  rows: GlobalFundRow[];
  emptyMessage: string;
  onOpenRechargeOrder: (referenceNo: string) => void;
  onOpenRental: (referenceNo: string) => void;
};

const PRESET_CATEGORIES: Record<FundPreset, readonly string[]> = {
  ALL: [],
  RECHARGE: ["RECHARGE"],
  NUMBER_RENTAL: ["NUMBER_RENTAL"],
  RENTAL_RENEWAL: ["RENTAL_RENEWAL"],
  PACKAGE_UPGRADE: ["PACKAGE_UPGRADE"],
  OTHER_CONSUMPTION: ["OTHER_CONSUMPTION"],
  ADMIN_CREDIT: ["ADMIN_CREDIT"],
  ADMIN_DEBIT: ["ADMIN_DEBIT"],
  CONSUMPTION: [
    "NUMBER_RENTAL",
    "RENTAL_RENEWAL",
    "PACKAGE_UPGRADE",
    "OTHER_CONSUMPTION",
  ],
  ADMIN: ["ADMIN_CREDIT", "ADMIN_DEBIT"],
};

const FUND_CATEGORY_LABEL: Record<string, string> = {
  RECHARGE: "充值",
  NUMBER_RENTAL: "号码租赁",
  RENTAL_RENEWAL: "续租",
  PACKAGE_UPGRADE: "套餐升级",
  OTHER_CONSUMPTION: "其他消费",
  ADMIN_CREDIT: "后台加款",
  ADMIN_DEBIT: "后台扣款",
};

export const formatMoney = (amount: number) => `${amount.toFixed(2)} U`;

export const formatSignedMoney = (amount: number) =>
  `${amount >= 0 ? "+" : "-"}${Math.abs(amount).toFixed(2)} U`;

export function UserBalanceSummary({
  state,
  userId,
}: {
  state: BusinessState;
  userId: string;
}) {
  const summary = getUserBalanceUsage(state, userId);
  const cards = [
    ["当前余额", summary.currentBalance],
    ["累计充值", summary.cumulativeRecharge],
    ["累计消费", summary.cumulativeSpend],
    ["后台加款", summary.adminCredit],
    ["后台扣款", summary.adminDebit],
    ["后台净调整", summary.adminNetAdjustment],
  ] as const;

  return (
    <section className="fund-overview" aria-label="用户资金概览">
      <div className="fund-summary-grid">
        {cards.map(([label, amount]) => (
          <article className="fund-summary-card" key={label}>
            <span>{label}</span>
            <strong>{formatMoney(amount)}</strong>
          </article>
        ))}
      </div>
      <div
        className={`fund-balance-status ${summary.isBalanced ? "balanced" : "unbalanced"}`}
        role="status"
      >
        <span className="fund-balance-status-leading">
          <span className="fund-balance-status-icon" aria-hidden="true">
            {summary.isBalanced ? "✓" : "!"}
          </span>
          <strong>{summary.isBalanced ? "账务平衡" : "账务异常"}</strong>
        </span>
        {!summary.isBalanced && (
          <span>差额 {formatMoney(summary.difference)}</span>
        )}
      </div>
    </section>
  );
}

export function UserFundLedger({
  state,
  userId,
  initialPreset,
  onOpenRechargeOrder,
  onOpenRental,
}: {
  state: BusinessState;
  userId: string;
  initialPreset: FundPreset;
  onOpenRechargeOrder: (referenceNo: string) => void;
  onOpenRental: (referenceNo: string) => void;
}) {
  const initialDraft: FundDraft = {
    fromDate: "",
    toDate: "",
    preset: initialPreset,
    reference: "",
  };
  const [draft, setDraft] = useState<FundDraft>(initialDraft);
  const [applied, setApplied] = useState<FundDraft>(initialDraft);
  const [error, setError] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const allRows = filterUserFundTransactions(state, userId, {}) as FundRow[];
  const rows = filterUserFundTransactions(state, userId, {
    fromIso: applied.fromDate
      ? `${applied.fromDate}T00:00:00.000Z`
      : "",
    toIso: applied.toDate
      ? `${applied.toDate}T23:59:59.999Z`
      : "",
    categories: PRESET_CATEGORIES[applied.preset],
    referenceKeyword: applied.reference,
  }) as FundRow[];
  const pageData = paginateRows(rows, page, pageSize) as {
    rows: FundRow[];
    page: number;
  };

  const apply = () => {
    if (draft.fromDate && draft.toDate && draft.toDate < draft.fromDate) {
      setError("结束日期不得早于开始日期");
      return;
    }
    setApplied(draft);
    setPage(1);
    setError("");
  };

  const reset = () => {
    const empty: FundDraft = {
      fromDate: "",
      toDate: "",
      preset: "ALL",
      reference: "",
    };
    setDraft(empty);
    setApplied(empty);
    setPage(1);
    setError("");
  };

  return (
    <section className="fund-ledger" aria-label="用户资金明细">
      <FundLedgerFilters
        draft={draft}
        setDraft={setDraft}
        error={error}
        onApply={apply}
        onReset={reset}
      />
      <FundLedgerTable
        rows={pageData.rows}
        emptyMessage={
          allRows.length
            ? "没有符合当前条件的资金明细"
            : "该用户暂无资金变动"
        }
        onOpenRechargeOrder={onOpenRechargeOrder}
        onOpenRental={onOpenRental}
      />
      <Pagination
        total={rows.length}
        page={pageData.page}
        pageSize={pageSize}
        onPageChange={setPage}
        onPageSizeChange={(size: number) => {
          setPageSize(size);
          setPage(1);
        }}
      />
    </section>
  );
}

export function GlobalUserFundLedger({
  state,
  onOpenRechargeOrder,
  onOpenRental,
}: {
  state: BusinessState;
  onOpenRechargeOrder: (referenceNo: string) => void;
  onOpenRental: (referenceNo: string) => void;
}) {
  const emptyDraft: GlobalFundDraft = {
    userKeyword: "",
    fromDate: "",
    toDate: "",
    preset: "ALL",
    reference: "",
  };
  const [draft, setDraft] = useState<GlobalFundDraft>(emptyDraft);
  const [applied, setApplied] = useState<GlobalFundDraft>(emptyDraft);
  const [error, setError] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const allRows = filterAllUserFundTransactions(
    state,
    {},
  ) as GlobalFundRow[];
  const rows = filterAllUserFundTransactions(state, {
    userKeyword: applied.userKeyword,
    fromIso: applied.fromDate
      ? `${applied.fromDate}T00:00:00.000Z`
      : "",
    toIso: applied.toDate
      ? `${applied.toDate}T23:59:59.999Z`
      : "",
    categories: PRESET_CATEGORIES[applied.preset],
    referenceKeyword: applied.reference,
  }) as GlobalFundRow[];
  const pageData = paginateRows(rows, page, pageSize) as {
    rows: GlobalFundRow[];
    page: number;
  };

  const apply = () => {
    if (draft.fromDate && draft.toDate && draft.toDate < draft.fromDate) {
      setError("结束日期不得早于开始日期");
      return;
    }
    setApplied(draft);
    setPage(1);
    setError("");
  };

  const reset = () => {
    setDraft(emptyDraft);
    setApplied(emptyDraft);
    setPage(1);
    setError("");
  };

  return (
    <section className="global-fund-ledger" aria-label="全局用户资金明细">
      <GlobalFundLedgerFilters
        draft={draft}
        setDraft={setDraft}
        error={error}
        onApply={apply}
        onReset={reset}
      />
      <GlobalFundLedgerTable
        rows={pageData.rows}
        emptyMessage={
          allRows.length
            ? "没有符合当前条件的资金明细"
            : "暂无用户资金变动"
        }
        onOpenRechargeOrder={onOpenRechargeOrder}
        onOpenRental={onOpenRental}
      />
      <Pagination
        total={rows.length}
        page={pageData.page}
        pageSize={pageSize}
        onPageChange={setPage}
        onPageSizeChange={(size: number) => {
          setPageSize(size);
          setPage(1);
        }}
      />
    </section>
  );
}

function GlobalFundLedgerFilters({
  draft,
  setDraft,
  error,
  onApply,
  onReset,
}: GlobalFundLedgerFiltersProps) {
  return (
    <div className="fund-ledger-filter global-fund-ledger-filter">
      <input
        aria-label="资金用户关键词"
        value={draft.userKeyword}
        placeholder="用户名 / UID"
        onChange={(event) => setDraft((row) => ({
          ...row,
          userKeyword: event.target.value,
        }))}
      />
      <input
        aria-label="资金开始日期"
        type="date"
        value={draft.fromDate}
        onChange={(event) => setDraft((row) => ({
          ...row,
          fromDate: event.target.value,
        }))}
      />
      <input
        aria-label="资金结束日期"
        type="date"
        value={draft.toDate}
        onChange={(event) => setDraft((row) => ({
          ...row,
          toDate: event.target.value,
        }))}
      />
      <select
        aria-label="全局资金类型"
        value={draft.preset}
        onChange={(event) => setDraft((row) => ({
          ...row,
          preset: event.target.value as FundPreset,
        }))}
      >
        <option value="ALL">全部资金类型</option>
        <option value="RECHARGE">充值</option>
        <option value="NUMBER_RENTAL">号码租赁</option>
        <option value="RENTAL_RENEWAL">续租</option>
        <option value="PACKAGE_UPGRADE">套餐升级</option>
        <option value="OTHER_CONSUMPTION">其他消费</option>
        <option value="ADMIN_CREDIT">后台加款</option>
        <option value="ADMIN_DEBIT">后台扣款</option>
        <option value="CONSUMPTION">全部消费</option>
        <option value="ADMIN">全部后台调整</option>
      </select>
      <input
        aria-label="关联业务单号"
        value={draft.reference}
        placeholder="关联业务单号"
        onChange={(event) => setDraft((row) => ({
          ...row,
          reference: event.target.value,
        }))}
      />
      <button className="primary-button" type="button" onClick={onApply}>
        查询
      </button>
      <button className="plain-button" type="button" onClick={onReset}>
        重置
      </button>
      {error && (
        <div className="user-dialog-error" role="alert">
          {error}
        </div>
      )}
    </div>
  );
}

function GlobalFundLedgerTable({
  rows,
  emptyMessage,
  onOpenRechargeOrder,
  onOpenRental,
}: GlobalFundLedgerTableProps) {
  if (!rows.length) {
    return (
      <div className="user-records-empty fund-ledger-empty">
        <strong>{emptyMessage}</strong>
      </div>
    );
  }

  return (
    <div className="fund-ledger-table-wrap">
      <table className="fund-ledger-table global-fund-ledger-table">
        <thead>
          <tr>
            <th>发生时间</th>
            <th>用户名 / UID</th>
            <th>资金类型</th>
            <th>收支方向</th>
            <th>变动金额</th>
            <th>变动后余额</th>
            <th>关联业务单号</th>
            <th>操作人</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              <td>{formatDateTime(row.createdAt)}</td>
              <td>
                <div className="global-fund-user-cell">
                  <strong>{row.userName}</strong>
                  <span>{row.userId}</span>
                </div>
              </td>
              <td>{FUND_CATEGORY_LABEL[row.usageCategory] ?? row.usageCategory}</td>
              <td>
                {row.amount > 0 ? "收入" : row.amount < 0 ? "支出" : "不变"}
              </td>
              <td
                className={`ledger-amount ${
                  row.amount > 0 ? "credit" : row.amount < 0 ? "debit" : "neutral"
                }`}
              >
                {formatSignedMoney(row.amount)}
              </td>
              <td>{formatMoney(row.afterBalance)}</td>
              <td>
                <div className="fund-reference-cell">
                  {row.referenceNo && row.referenceExists && (
                    <span className="fund-reference-number" title={row.referenceNo}>
                      {row.referenceNo}
                    </span>
                  )}
                  {row.referenceNo &&
                    row.referenceExists &&
                    row.referenceType === "RECHARGE_ORDER" && (
                      <button
                        className="fund-reference-button"
                        type="button"
                        aria-label={`查看关联业务：${row.referenceNo}`}
                        onClick={() => onOpenRechargeOrder(row.referenceNo!)}
                      >
                        查看关联业务
                      </button>
                    )}
                  {row.referenceNo &&
                    row.referenceExists &&
                    ["RENTAL", "RENTAL_ORDER"].includes(row.referenceType ?? "") && (
                      <button
                        className="fund-reference-button"
                        type="button"
                        aria-label={`查看关联业务：${row.referenceNo}`}
                        onClick={() => onOpenRental(row.referenceNo!)}
                      >
                        查看关联业务
                      </button>
                    )}
                  {row.referenceNo && !row.referenceExists && (
                    <>
                      <span className="fund-reference-number" title={row.referenceNo}>
                        {row.referenceNo}
                      </span>
                      <span className="fund-reference-missing">
                        关联业务已失效
                      </span>
                    </>
                  )}
                  {!row.referenceNo && <span>—</span>}
                </div>
              </td>
              <td>{row.operator}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function FundLedgerFilters({
  draft,
  setDraft,
  error,
  onApply,
  onReset,
}: {
  draft: FundDraft;
  setDraft: Dispatch<SetStateAction<FundDraft>>;
  error: string;
  onApply: () => void;
  onReset: () => void;
}) {
  return (
    <div className="fund-ledger-filter">
      <input
        aria-label="资金开始日期"
        type="date"
        value={draft.fromDate}
        onChange={(event) => setDraft((row) => ({
          ...row,
          fromDate: event.target.value,
        }))}
      />
      <input
        aria-label="资金结束日期"
        type="date"
        value={draft.toDate}
        onChange={(event) => setDraft((row) => ({
          ...row,
          toDate: event.target.value,
        }))}
      />
      <select
        aria-label="资金类型"
        value={draft.preset}
        onChange={(event) => setDraft((row) => ({
          ...row,
          preset: event.target.value as FundPreset,
        }))}
      >
        <option value="ALL">全部资金类型</option>
        <option value="RECHARGE">充值</option>
        <option value="NUMBER_RENTAL">号码租赁</option>
        <option value="RENTAL_RENEWAL">续租</option>
        <option value="PACKAGE_UPGRADE">套餐升级</option>
        <option value="OTHER_CONSUMPTION">其他消费</option>
        <option value="ADMIN_CREDIT">后台加款</option>
        <option value="ADMIN_DEBIT">后台扣款</option>
        <option value="CONSUMPTION">全部消费</option>
        <option value="ADMIN">全部后台调整</option>
      </select>
      <input
        aria-label="关联业务单号"
        value={draft.reference}
        placeholder="关联业务单号"
        onChange={(event) => setDraft((row) => ({
          ...row,
          reference: event.target.value,
        }))}
      />
      <button className="primary-button" type="button" onClick={onApply}>
        查询
      </button>
      <button className="plain-button" type="button" onClick={onReset}>
        重置
      </button>
      {error && (
        <div className="user-dialog-error" role="alert">
          {error}
        </div>
      )}
    </div>
  );
}

function FundLedgerTable({
  rows,
  emptyMessage,
  onOpenRechargeOrder,
  onOpenRental,
}: {
  rows: FundRow[];
  emptyMessage: string;
  onOpenRechargeOrder: (referenceNo: string) => void;
  onOpenRental: (referenceNo: string) => void;
}) {
  if (!rows.length) {
    return (
      <div className="user-records-empty fund-ledger-empty">
        <strong>{emptyMessage}</strong>
      </div>
    );
  }

  return (
    <div className="fund-ledger-table-wrap">
      <table className="fund-ledger-table">
        <thead>
          <tr>
            <th>发生时间</th>
            <th>资金类型</th>
            <th>收支方向</th>
            <th>变动金额</th>
            <th>余额变化</th>
            <th>关联业务</th>
            <th>原因</th>
            <th>操作人</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              <td>{formatDateTime(row.createdAt)}</td>
              <td>{FUND_CATEGORY_LABEL[row.usageCategory] ?? row.usageCategory}</td>
              <td>
                {row.amount > 0 ? "收入" : row.amount < 0 ? "支出" : "不变"}
              </td>
              <td
                className={`ledger-amount ${
                  row.amount > 0 ? "credit" : row.amount < 0 ? "debit" : "neutral"
                }`}
              >
                {formatSignedMoney(row.amount)}
              </td>
              <td className="fund-balance-change">
                {formatMoney(row.beforeBalance)} → {formatMoney(row.afterBalance)}
              </td>
              <td>
                <div className="fund-reference-cell">
                  {row.referenceNo && row.referenceExists && (
                    <span className="fund-reference-number" title={row.referenceNo}>
                      {row.referenceNo}
                    </span>
                  )}
                  {row.referenceNo &&
                    row.referenceExists &&
                    row.referenceType === "RECHARGE_ORDER" && (
                      <button
                        className="fund-reference-button"
                        type="button"
                        aria-label={`查看关联业务：${row.referenceNo}`}
                        onClick={() => onOpenRechargeOrder(row.referenceNo!)}
                      >
                        查看关联业务
                      </button>
                    )}
                  {row.referenceNo &&
                    row.referenceExists &&
                    ["RENTAL", "RENTAL_ORDER"].includes(row.referenceType ?? "") && (
                      <button
                        className="fund-reference-button"
                        type="button"
                        aria-label={`查看关联业务：${row.referenceNo}`}
                        onClick={() => onOpenRental(row.referenceNo!)}
                      >
                        查看关联业务
                      </button>
                    )}
                  {row.referenceNo && !row.referenceExists && (
                    <>
                      <span className="fund-reference-number" title={row.referenceNo}>
                        {row.referenceNo}
                      </span>
                      <span className="fund-reference-missing">
                        关联业务已失效
                      </span>
                    </>
                  )}
                  {!row.referenceNo && <span>—</span>}
                </div>
              </td>
              <td>{row.reason}</td>
              <td>{row.operator}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
