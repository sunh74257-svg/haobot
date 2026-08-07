"use client";

import { AlertTriangle, CircleDollarSign, Clock3, LoaderCircle, Search, X } from "lucide-react";
import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";

import { Pagination } from "./admin-ui";
import { createPrototypeState, formatDateTime, paginateRows } from "./prototype-state.mjs";
import {
  confirmRechargeOrder,
  filterRechargeOrders,
  getRechargeOrderMetrics,
  markRechargeOrderReview,
} from "./recharge-order-state.mjs";

type BusinessState = ReturnType<typeof createPrototypeState>;
type SetBusinessState = Dispatch<SetStateAction<BusinessState>>;
type RechargeOrder = BusinessState["rechargeOrders"][number];

type RechargePanelProps = {
  state: BusinessState;
  setState: SetBusinessState;
  setToast: (message: string) => void;
  nowIso: string;
  onOpenUser?: (userId: string) => void;
  focusRechargeNo?: string | null;
  onFocusConsumed?: () => void;
};

type RechargeSettingsDraft = {
  receivingAddress: string;
  minBaseAmount: string;
  maxBaseAmount: string;
  expiryMinutes: string;
  requiredConfirmations: string;
  autoCredit: boolean;
};

type ConfirmationRequest = {
  token: number;
  orderId: string | number;
};

function getConfirmationResult(
  state: BusinessState,
  orderId: string | number,
  nowIso: string,
) {
  try {
    return {
      state: confirmRechargeOrder(state, orderId, nowIso) as BusinessState,
      error: null,
    };
  } catch (error: unknown) {
    return {
      state,
      error: error instanceof Error ? error.message : "确认到账失败",
    };
  }
}

const money = (value: number | null) =>
  value == null ? "—" : `${value.toFixed(2)} U`;

const statusLabel: Record<string, string> = {
  PENDING: "待支付",
  DETECTED: "确认中",
  CONFIRMING: "确认中",
  SUCCESS: "已到账",
  REVIEW: "人工复核",
  EXPIRED: "已过期",
  CANCELLED: "已取消",
};

const statusFilterOptions = [
  ["PENDING", "待支付"],
  ["CONFIRMING", "确认中"],
  ["SUCCESS", "已到账"],
  ["REVIEW", "人工复核"],
  ["EXPIRED", "已过期"],
  ["CANCELLED", "已取消"],
] as const;

function matchesStatusFilter(orderStatus: string | null, filterStatus: string) {
  if (!filterStatus) return true;
  if (filterStatus === "CONFIRMING") {
    return ["DETECTED", "CONFIRMING"].includes(orderStatus ?? "");
  }
  return orderStatus === filterStatus;
}

function CopyableChainValue({
  label,
  value,
  onCopied,
}: {
  label: string;
  value: string | null;
  onCopied: (message: string) => void;
}) {
  if (!value) return <span>—</span>;
  return (
    <button
      type="button"
      className="chain-value-button"
      title={value}
      aria-label={`复制${label}：${value}`}
      onClick={async () => {
        await globalThis.navigator?.clipboard?.writeText(value);
        onCopied(`${label}已复制`);
      }}
    >
      {value}
    </button>
  );
}

export function RechargeOrdersPanel({
  state,
  setState,
  setToast,
  nowIso,
  onOpenUser,
  focusRechargeNo,
  onFocusConsumed,
}: RechargePanelProps) {
  const [draftKeyword, setDraftKeyword] = useState("");
  const [draftStatus, setDraftStatus] = useState("");
  const [draftFromDate, setDraftFromDate] = useState("");
  const [draftToDate, setDraftToDate] = useState("");
  const [filters, setFilters] = useState({ keyword: "", status: "", fromIso: "", toIso: "" });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [selectedOrderId, setSelectedOrderId] = useState<string | number | null>(null);
  const [reviewOrderId, setReviewOrderId] = useState<string | number | null>(null);
  const [reviewReason, setReviewReason] = useState("");
  const [reviewError, setReviewError] = useState("");
  const [actionError, setActionError] = useState("");
  const [confirmationRequest, setConfirmationRequest] = useState<ConfirmationRequest | null>(null);
  const nextConfirmationToken = useRef(0);
  const appliedConfirmationToken = useRef<number | null>(null);
  const handledConfirmationToken = useRef<number | null>(null);
  const consumedFocusToken = useRef<string | null>(null);
  const metrics = getRechargeOrderMetrics(state, nowIso);
  const filteredRows = (filterRechargeOrders(state, {
    ...filters,
    status: "",
  }) as RechargeOrder[]).filter(
    (order) => matchesStatusFilter(order.status, filters.status),
  );
  const pageData = paginateRows(filteredRows, page, pageSize) as {
    rows: RechargeOrder[];
    page: number;
  };
  const selectedOrder = state.rechargeOrders.find((order) => order.id === selectedOrderId);
  const reviewOrder = state.rechargeOrders.find((order) => order.id === reviewOrderId);
  const cards = [
    ["待支付订单", metrics.pendingCount, Clock3, "orange"],
    ["到账确认中", metrics.confirmingCount, LoaderCircle, "blue"],
    ["人工复核", metrics.reviewCount, AlertTriangle, "red"],
    ["今日到账", money(metrics.todayReceivedAmount), CircleDollarSign, "green"],
  ] as const;

  useEffect(() => {
    if (!focusRechargeNo) {
      consumedFocusToken.current = null;
      return;
    }
    if (consumedFocusToken.current === focusRechargeNo) return;
    consumedFocusToken.current = focusRechargeNo;
    const matches = state.rechargeOrders.filter(
      (order) => order.rechargeNo === focusRechargeNo,
    );
    setSelectedOrderId(matches.length === 1 ? matches[0].id : null);
    onFocusConsumed?.();
  }, [focusRechargeNo, onFocusConsumed, state.rechargeOrders]);

  useEffect(() => {
    if (
      !confirmationRequest ||
      appliedConfirmationToken.current === confirmationRequest.token
    ) {
      return;
    }
    appliedConfirmationToken.current = confirmationRequest.token;
    setState((current) => getConfirmationResult(
      current,
      confirmationRequest.orderId,
      nowIso,
    ).state);
  }, [confirmationRequest, nowIso, setState]);

  useEffect(() => {
    if (
      !confirmationRequest ||
      appliedConfirmationToken.current !== confirmationRequest.token ||
      handledConfirmationToken.current === confirmationRequest.token
    ) {
      return;
    }
    const order = state.rechargeOrders.find(
      (item) => item.id === confirmationRequest.orderId,
    );
    if (order?.status === "SUCCESS" || order?.status === "REVIEW") {
      handledConfirmationToken.current = confirmationRequest.token;
      setToast(
        order.status === "SUCCESS"
          ? "充值订单已确认到账"
          : "充值订单已转人工复核",
      );
    }
  }, [confirmationRequest, setToast, state]);

  return (
    <>
      <section className="user-metrics-grid recharge-metrics">
        {cards.map(([label, value, Icon, tone]) => (
          <article className="user-metric-card" key={label}>
            <div className={`metric-icon ${tone}`}><Icon size={21} /></div>
            <div><span>{label}</span><strong>{value}</strong></div>
          </article>
        ))}
      </section>
      <section className="panel filter-panel">
        <div className="user-filter recharge-filter">
          <div className="input-with-icon">
            <Search size={15} />
            <input
              aria-label="充值订单关键词"
              value={draftKeyword}
              onChange={(event) => setDraftKeyword(event.target.value)}
              placeholder="搜索订单号、用户名、UID 或交易哈希"
            />
          </div>
          <select
            aria-label="充值订单状态"
            value={draftStatus}
            onChange={(event) => setDraftStatus(event.target.value)}
          >
            <option value="">全部订单状态</option>
            {statusFilterOptions.map(([value, label]) => (
              <option value={value} key={value}>{label}</option>
            ))}
          </select>
          <input
            aria-label="充值开始日期"
            type="date"
            value={draftFromDate}
            onChange={(event) => setDraftFromDate(event.target.value)}
          />
          <input
            aria-label="充值结束日期"
            type="date"
            value={draftToDate}
            onChange={(event) => setDraftToDate(event.target.value)}
          />
          <button className="primary-button" onClick={() => {
            setFilters({
              keyword: draftKeyword,
              status: draftStatus,
              fromIso: draftFromDate ? `${draftFromDate}T00:00:00.000Z` : "",
              toIso: draftToDate ? `${draftToDate}T23:59:59.999Z` : "",
            });
            setPage(1);
          }}><Search size={15} /> 查询</button>
          <button className="plain-button" onClick={() => {
            setDraftKeyword("");
            setDraftStatus("");
            setDraftFromDate("");
            setDraftToDate("");
            setFilters({ keyword: "", status: "", fromIso: "", toIso: "" });
            setPage(1);
          }}>重置</button>
        </div>
        {actionError && <div className="user-dialog-error">{actionError}</div>}
      </section>
      <section className="panel table-panel recharge-table-panel">
        <div className="table-toolbar">
          <div><h2>充值订单列表</h2><p>唯一小数订单与到账状态统一展示 · 当前筛选 {filteredRows.length} 条</p></div>
        </div>
        <div className="table-wrap">
          <table>
            <thead><tr>
              <th>充值订单号</th><th>创建时间</th><th>过期时间</th><th>用户名 / UID</th>
              <th>From 地址</th><th>基础金额</th><th>应付金额</th><th>实收金额</th><th>状态</th><th>交易哈希</th>
              <th className="sticky-action">操作</th>
            </tr></thead>
            <tbody>
              {pageData.rows.map((order) => {
                const orderStatus = order.status ?? "";
                return (
                  <tr key={order.id}>
                    <td className="business-no">{order.rechargeNo}</td>
                    <td>{formatDateTime(order.createdAt)}</td>
                    <td>{formatDateTime(order.expiresAt)}</td>
                    <td>{order.userName}<br /><small>{order.userId}</small></td>
                    <td><CopyableChainValue label="用户转出地址" value={order.fromAddress} onCopied={setToast} /></td>
                    <td>{money(order.baseAmount)}</td>
                    <td className="money-cell">{money(order.payableAmount)}</td>
                    <td>{money(order.receivedAmount)}</td>
                    <td><span className={`account-state-chip recharge-${orderStatus.toLowerCase()}`}><i />{statusLabel[orderStatus] ?? orderStatus}</span></td>
                    <td><CopyableChainValue label="交易哈希" value={order.txHash} onCopied={setToast} /></td>
                    <td className="sticky-action">
                      <div className="user-row-actions recharge-row-actions">
                        <button onClick={() => setSelectedOrderId(order.id)}>查看详情</button>
                        <button
                          disabled={!['DETECTED', 'CONFIRMING'].includes(orderStatus)}
                          onClick={() => {
                            setActionError("");
                            const preview = getConfirmationResult(state, order.id, nowIso);
                            if (preview.error) {
                              setActionError(preview.error);
                              return;
                            }
                            nextConfirmationToken.current += 1;
                            setConfirmationRequest({
                              token: nextConfirmationToken.current,
                              orderId: order.id,
                            });
                          }}
                        >确认到账</button>
                        <button
                          disabled={['SUCCESS', 'CANCELLED'].includes(orderStatus)}
                          onClick={() => {
                            setReviewOrderId(order.id);
                            setReviewReason("");
                            setReviewError("");
                          }}
                        >标记异常</button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <Pagination
          total={filteredRows.length}
          page={pageData.page}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={(size: number) => { setPageSize(size); setPage(1); }}
        />
      </section>
      {selectedOrder && (
        <RechargeOrderDrawer
          order={selectedOrder}
          onClose={() => setSelectedOrderId(null)}
          onOpenUser={onOpenUser}
        />
      )}
      {reviewOrder && (
        <div className="overlay modal-overlay">
          <div className="modal user-modal">
            <header>
              <div><h2>标记异常</h2><p>{reviewOrder.rechargeNo}</p></div>
              <button className="icon-button" aria-label="关闭复核弹窗" onClick={() => setReviewOrderId(null)}><X size={19} /></button>
            </header>
            <div className="modal-body">
              <label className="textarea-label">
                <span>复核原因 <b>*</b></span>
                <textarea
                  aria-label="复核原因"
                  rows={4}
                  value={reviewReason}
                  onChange={(event) => { setReviewReason(event.target.value); setReviewError(""); }}
                  placeholder="请填写需要人工复核的原因"
                />
              </label>
              {reviewError && <div className="user-dialog-error">{reviewError}</div>}
              <div className="modal-footer">
                <button className="plain-button" onClick={() => setReviewOrderId(null)}>取消</button>
                <button className="primary-button" onClick={() => {
                  try {
                    if (!reviewReason.trim()) throw new Error("请填写复核原因");
                    setState((current) => markRechargeOrderReview(
                      current,
                      reviewOrder.id,
                      reviewReason,
                      nowIso,
                    ) as BusinessState);
                    setReviewOrderId(null);
                    setToast("充值订单已标记异常");
                  } catch (error: unknown) {
                    setReviewError(error instanceof Error ? error.message : "标记异常失败");
                  }
                }}>确认标记</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function RechargeOrderDrawer({
  order,
  onClose,
  onOpenUser,
}: {
  order: RechargeOrder;
  onClose: () => void;
  onOpenUser?: (userId: string) => void;
}) {
  const timeline = [
    ["创建时间", order.createdAt],
    ["过期时间", order.expiresAt],
    ["检测时间", order.detectedAt],
    ["到账时间", order.confirmedAt],
    ["取消时间", order.cancelledAt],
    ["复核时间", order.reviewedAt],
  ];
  return (
    <div className="overlay">
      <aside className="drawer user-detail-drawer">
        <header>
          <div><span className="eyebrow">充值订单详情</span><h2>{order.rechargeNo}</h2><p>{order.userName} · {order.userId}</p></div>
          <button className="icon-button" aria-label="关闭充值订单详情" onClick={onClose}><X size={19} /></button>
        </header>
        <div className="drawer-body">
          <div className="user-basic-grid">
            <DetailItem label="基础金额" value={money(order.baseAmount)} />
            <DetailItem label="唯一尾数" value={`+${order.decimalSuffix.toFixed(2)} U`} />
            <DetailItem label="应付金额" value={money(order.payableAmount)} />
            <DetailItem label="实收金额" value={money(order.receivedAmount)} />
            <DetailItem label="网络" value={order.network} />
            <DetailItem label="用户转出地址" value={order.fromAddress ?? "—"} />
            <DetailItem label="统一收款地址" value={order.address} />
            <DetailItem label="订单状态" value={statusLabel[order.status ?? ""] ?? order.status ?? "—"} />
            <DetailItem label="交易哈希" value={order.txHash ?? "—"} />
            <DetailItem label="到账确认数" value={String(order.confirmations)} />
            <DetailItem label="入账结果" value={order.status === "SUCCESS" ? "已计入用户唯一余额" : "尚未入账"} />
            <DetailItem label="异常原因" value={order.reviewReason ?? "—"} />
          </div>
          <section className="recharge-timeline">
            <h3>状态时间线</h3>
            {timeline.map(([label, value]) => (
              <div key={label}><span>{label}</span><strong>{formatDateTime(value)}</strong></div>
            ))}
          </section>
        </div>
        <footer className="drawer-footer">
          {onOpenUser && <button className="primary-button" onClick={() => onOpenUser(order.userId)}>进入用户详情</button>}
          <button className="plain-button" onClick={onClose}>关闭</button>
        </footer>
      </aside>
    </div>
  );
}

function DetailItem({ label, value }: { label: string; value: string }) {
  return <div><span>{label}</span><strong>{value}</strong></div>;
}

export function RechargeSettingsPanel({ state, setState, setToast }: RechargePanelProps) {
  const settings = state.rechargeSettings as typeof state.rechargeSettings & {
    decimalPrecision?: number;
    requiredConfirmations?: number;
    autoCredit?: boolean;
  };
  const [draft, setDraft] = useState<RechargeSettingsDraft>({
    receivingAddress: settings.receivingAddress,
    minBaseAmount: String(settings.minBaseAmount),
    maxBaseAmount: String(settings.maxBaseAmount),
    expiryMinutes: String(settings.expiryMinutes),
    requiredConfirmations: String(settings.requiredConfirmations ?? 12),
    autoCredit: settings.autoCredit ?? true,
  });
  const [error, setError] = useState("");

  const setField = (field: keyof RechargeSettingsDraft, value: string | boolean) => {
    setDraft((current) => ({ ...current, [field]: value }));
    setError("");
  };

  const save = () => {
    const minBaseAmount = Number(draft.minBaseAmount);
    const maxBaseAmount = Number(draft.maxBaseAmount);
    const expiryMinutes = Number(draft.expiryMinutes);
    const requiredConfirmations = Number(draft.requiredConfirmations);
    if (!draft.receivingAddress.trim()) return setError("收款地址不能为空");
    if (!Number.isInteger(minBaseAmount) || minBaseAmount < 10 || minBaseAmount > 10000) {
      return setError("最低充值金额必须为 10 到 10000 的整数");
    }
    if (!Number.isInteger(maxBaseAmount) || maxBaseAmount < 10 || maxBaseAmount > 10000) {
      return setError("最高充值金额必须为 10 到 10000 的整数");
    }
    if (maxBaseAmount <= minBaseAmount) {
      return setError("最高充值金额必须大于最低充值金额");
    }
    if (!Number.isInteger(expiryMinutes) || expiryMinutes < 1 || expiryMinutes > 1440) {
      return setError("订单有效分钟数必须为 1 到 1440 的整数");
    }
    if (!Number.isInteger(requiredConfirmations) || requiredConfirmations < 1 || requiredConfirmations > 100) {
      return setError("到账确认数必须为 1 到 100 的整数");
    }
    setState((current) => ({
      ...current,
      rechargeSettings: {
        ...current.rechargeSettings,
        network: "USDT-TRC20",
        receivingAddress: draft.receivingAddress.trim(),
        minBaseAmount,
        maxBaseAmount,
        expiryMinutes,
        decimalPrecision: 2,
        requiredConfirmations,
        autoCredit: draft.autoCredit,
      },
    }) as BusinessState);
    setError("");
    setToast("充值配置已保存");
  };

  return (
    <section className="panel recharge-settings-panel">
      <div className="panel-header"><div><h2>充值配置</h2><p>统一管理原型充值地址与到账规则</p></div></div>
      <div className="modal-body">
        <div className="form-grid">
          <label><span>网络名称</span><input aria-label="网络名称" value="USDT-TRC20" disabled /></label>
          <label className="span-2"><span>统一收款地址</span><input aria-label="统一收款地址" value={draft.receivingAddress} onChange={(event) => setField("receivingAddress", event.target.value)} /></label>
          <label><span>最低充值金额</span><input aria-label="最低充值金额" type="number" step="1" value={draft.minBaseAmount} onChange={(event) => setField("minBaseAmount", event.target.value)} /></label>
          <label><span>最高充值金额</span><input aria-label="最高充值金额" type="number" step="1" value={draft.maxBaseAmount} onChange={(event) => setField("maxBaseAmount", event.target.value)} /></label>
          <label><span>订单有效分钟数</span><input aria-label="订单有效分钟数" type="number" step="1" value={draft.expiryMinutes} onChange={(event) => setField("expiryMinutes", event.target.value)} /></label>
          <label><span>唯一小数位数</span><input aria-label="唯一小数位数" value="2" disabled /></label>
          <label><span>到账确认数</span><input aria-label="到账确认数" type="number" step="1" value={draft.requiredConfirmations} onChange={(event) => setField("requiredConfirmations", event.target.value)} /></label>
          <label>
            <span>自动入账</span>
            <button
              type="button"
              className={`switch recharge-auto-credit ${draft.autoCredit ? "on" : ""}`}
              aria-label="自动入账"
              aria-pressed={draft.autoCredit}
              onClick={() => setField("autoCredit", !draft.autoCredit)}
            ><i /></button>
          </label>
        </div>
        {error && <div className="user-dialog-error">{error}</div>}
        <div className="modal-footer"><button className="primary-button" onClick={save}>保存配置</button></div>
      </div>
    </section>
  );
}
