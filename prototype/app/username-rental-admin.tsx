"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */

import { PackageCheck, Plus, Search, UserRoundCheck, UsersRound, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
  applyUsernamePackageSelection,
  claimUsernameDeliveryOrder,
  completeUsernameBinding,
  completeUsernameUnbinding,
  failUsernameBinding,
  getUsernameAutoMatchPackageIds,
} from "./username-rental-state.mjs";

type State = any;
type Tab = "pool" | "orders" | "packages";
type Props = {
  state: State;
  setState: any;
  setToast: (message: string) => void;
  nowIso: string;
  onOpenAdminBot: (adminId: number) => void;
  focusOrderId?: number | null;
  onFocusConsumed?: () => void;
};

const labels: Record<string, string> = {
  AVAILABLE: "可租",
  LOCKED: "锁定中",
  WAITING_BIND: "待绑定",
  PROCESSING: "处理中",
  RENTED: "已租",
  UNBIND_REQUIRED: "待解绑",
  DISABLED: "已停用",
  PENDING_PAYMENT: "待支付",
  WAITING_PROFILE: "待提交资料",
  RENTING: "租赁中",
  COMPLETED: "已完成",
  CANCELLED: "已取消",
  MANUAL_REVIEW: "人工处理",
};

const money = (value: number) => `${value.toFixed(2)} U`;
const dateTime = (value?: string | null) => value ? value.slice(0, 16).replace("T", " ") : "—";

export default function UsernameRentalAdminPage({
  state,
  setState,
  setToast,
  nowIso,
  onOpenAdminBot,
  focusOrderId = null,
  onFocusConsumed,
}: Props) {
  const [tab, setTab] = useState<Tab>(focusOrderId === null ? "pool" : "orders");
  const [keyword, setKeyword] = useState("");
  const [dialog, setDialog] = useState<"product" | "package" | "handle" | "unbind" | null>(null);
  const [selected, setSelected] = useState<any>(null);
  const [note, setNote] = useState("");

  const products = useMemo(() => [...state.usernameProducts]
    .filter((product: any) => !keyword
      || product.username.toLowerCase().includes(keyword.toLowerCase())
      || (product.currentUser ?? "").toLowerCase().includes(keyword.toLowerCase()))
    .sort((a: any, b: any) => a.priority - b.priority), [state.usernameProducts, keyword]);

  useEffect(() => {
    if (focusOrderId === null) return;
    const timer = window.setTimeout(() => onFocusConsumed?.(), 2400);
    return () => window.clearTimeout(timer);
  }, [focusOrderId, onFocusConsumed]);

  const action = (operation: (current: State) => State, message: string) => {
    try {
      setState((current: State) => operation(current));
      setToast(message);
    } catch (error) {
      setToast(error instanceof Error ? error.message : "操作失败");
    }
  };

  return <section className="username-rental-admin">
    <div className="resource-tabs username-resource-tabs" role="region" aria-label="用户名租赁页签">
      <button className={tab === "pool" ? "active" : ""} onClick={() => setTab("pool")}>
        <UsersRound size={18} />
        <span>用户名池</span>
        <b>{state.usernameProducts.length}</b>
        <small>{state.usernameProducts.filter((product: any) => product.status === "AVAILABLE").length} 个可租</small>
      </button>
      <button className={tab === "orders" ? "active" : ""} onClick={() => setTab("orders")}>
        <UserRoundCheck size={18} />
        <span>交付订单</span>
        <b>{state.usernameRentalOrders.length}</b>
        <small>{state.usernameRentalOrders.filter((order: any) => ["WAITING_BIND", "PROCESSING", "UNBIND_REQUIRED"].includes(order.status)).length} 个待处理</small>
      </button>
      <button className={tab === "packages" ? "active" : ""} onClick={() => setTab("packages")}>
        <PackageCheck size={18} />
        <span>套餐配置</span>
        <b>{state.usernamePackages.length}</b>
        <small>{state.usernamePackages.filter((item: any) => item.enabled).length} 个启用</small>
      </button>
    </div>

    {tab === "pool" && <>
      <div className="panel filter-panel username-filter-panel">
        <label>
          <span>用户名 / 当前租户</span>
          <div className="input-with-icon">
            <Search size={15} />
            <input aria-label="用户名或租户" placeholder="输入用户名或当前租户" value={keyword} onChange={(event) => setKeyword(event.target.value)} />
          </div>
        </label>
        <div className="filter-actions">
          <button className="primary-button">查询</button>
          <button className="plain-button" onClick={() => setKeyword("")}>重置</button>
        </div>
      </div>
      <div className="panel table-panel username-table-panel">
        <div className="table-toolbar">
          <div><h2>用户名商品列表</h2><p>价格由用户名套餐统一管理，共 {products.length} 个商品</p></div>
          <button className="primary-button" onClick={() => { setSelected(null); setDialog("product"); }}><Plus size={15} />新增用户名</button>
        </div>
        <div className="table-wrap"><table>
          <thead><tr><th>优先级</th><th>用户名</th><th>分类</th><th>状态</th><th>适用套餐</th><th>当前租户</th><th>租赁时间</th><th>出租 / 收益</th><th>操作</th></tr></thead>
          <tbody>{products.map((product: any) => <tr key={product.id}>
            <td><span className="sort-chip">{product.priority}</span></td>
            <td><strong className="business-no">{product.username}</strong></td>
            <td><span className="mode-tag">{product.category === "FOUR_CHAR" ? "四字用户名" : "OG用户名"}</span></td>
            <td><span className={`status-pill status-${product.status.toLowerCase()}`}><i />{labels[product.status]}</span></td>
            <td>{state.usernamePackages.filter((item: any) => item.enabled && (item.scopeType === "ALL" ? !item.excludedUsernameIds.includes(product.id) : item.usernameIds.includes(product.id))).length} 个套餐</td>
            <td>{product.currentUser ?? "—"}</td>
            <td><span className="date-stack">{dateTime(product.startedAt)}<small>{dateTime(product.endsAt)}</small></span></td>
            <td>{product.rentalCount} 次<small>{money(product.revenue)}</small></td>
            <td><div className="text-actions"><button onClick={() => { setSelected(product); setDialog("product"); }}>编辑</button><button disabled={!product.orderId} onClick={() => setTab("orders")}>查看订单</button></div></td>
          </tr>)}</tbody>
        </table></div>
      </div>
    </>}

    {tab === "orders" && <div className="panel table-panel username-table-panel">
      <div className="table-toolbar">
        <div><h2>用户名交付订单</h2><p>人工完成频道或群组绑定与到期解绑</p></div>
        <button className="plain-button" onClick={() => onOpenAdminBot(1)}>管理员 Bot 原型</button>
      </div>
      <div className="table-wrap"><table>
        <thead><tr><th>订单号</th><th>用户名</th><th>用户</th><th>套餐 / 金额</th><th>目标资料</th><th>资料截止</th><th>状态</th><th>处理人</th><th>操作</th></tr></thead>
        <tbody>{state.usernameRentalOrders.map((order: any) => {
          const admin = state.tgAdminAccounts.find((item: any) => String(item.id) === order.claimedBy);
          return <tr className={focusOrderId === order.id ? "username-order-focused" : undefined} key={order.id}>
            <td><span className="business-no">{order.orderNo}</span></td><td><strong>{order.usernameSnapshot}</strong></td>
            <td>{order.userName}<small>{order.userId}</small></td><td>{order.packageNameSnapshot}<small>{money(order.payableAmount)}</small></td>
            <td>{order.targetName ?? "待用户提交"}<small>{order.targetReference ?? "—"}</small></td><td>{dateTime(order.profileDueAt)}</td>
            <td><span className={`status-pill status-${order.status.toLowerCase()}`}><i />{labels[order.status]}</span></td><td>{admin ? `@${admin.username}` : "—"}</td>
            <td><div className="text-actions"><button disabled={order.status !== "WAITING_BIND"} onClick={() => action((current) => claimUsernameDeliveryOrder(current, order.id, 1, nowIso, "WEB_ADMIN").business, "订单已领取")}>处理</button><button disabled={!['PROCESSING', 'UNBIND_REQUIRED'].includes(order.status)} onClick={() => { setSelected(order); setNote(""); setDialog(order.status === "UNBIND_REQUIRED" ? "unbind" : "handle"); }}>查看详情</button></div></td>
          </tr>;
        })}</tbody>
      </table></div>
    </div>}

    {tab === "packages" && <div className="panel table-panel username-table-panel">
      <div className="table-toolbar">
        <div><h2>用户名套餐</h2><p>统一维护租期、售价和适用用户名</p></div>
        <button className="primary-button" onClick={() => { setSelected(null); setDialog("package"); }}><Plus size={15} />新增套餐</button>
      </div>
      <div className="table-wrap"><table>
        <thead><tr><th>排序</th><th>套餐名称</th><th>租期</th><th>售价</th><th>适用范围</th><th>自动匹配</th><th>状态</th><th>操作</th></tr></thead>
        <tbody>{[...state.usernamePackages].sort((a: any, b: any) => a.sort - b.sort).map((item: any) => <tr key={item.id}>
          <td><span className="sort-chip">{item.sort}</span></td><td><strong>{item.name}</strong></td><td>{item.durationDays} 天</td><td>{money(item.basePrice)}</td><td>{item.scopeType === "ALL" ? "全部用户名" : `指定 ${item.usernameIds.length} 个`}</td>
          <td><span className="auto-match-cell"><button aria-label={`新增用户名默认匹配：${item.name}`} aria-pressed={item.autoMatchNewUsernames} disabled={!item.enabled} className={`switch ${item.autoMatchNewUsernames ? "on" : ""}`} onClick={() => setState((current: any) => ({ ...current, usernamePackages: current.usernamePackages.map((row: any) => row.id === item.id ? { ...row, autoMatchNewUsernames: !row.autoMatchNewUsernames } : row) }))}><i /></button><small>{item.autoMatchNewUsernames ? "开启" : "关闭"}</small></span></td>
          <td><button aria-label={item.enabled ? "停用套餐" : "启用套餐"} className={`switch ${item.enabled ? "on" : ""}`} onClick={() => setState((current: any) => ({ ...current, usernamePackages: current.usernamePackages.map((row: any) => row.id === item.id ? { ...row, enabled: !row.enabled } : row) }))}><i /></button></td>
          <td><div className="text-actions"><button onClick={() => { setSelected(item); setDialog("package"); }}>编辑</button><button>复制</button></div></td>
        </tr>)}</tbody>
      </table></div>
    </div>}

    {dialog === "product" && <ProductDialog item={selected} packages={state.usernamePackages} onClose={() => setDialog(null)} onSave={(form: any) => {
      setState((current: any) => {
        const id = selected?.id ?? Math.max(0, ...current.usernameProducts.map((product: any) => product.id)) + 1;
        const base = { id, username: form.username, category: form.username.length === 5 ? "FOUR_CHAR" : "OG", priority: form.priority, status: "AVAILABLE", enabled: true, currentUser: null, orderId: null, startedAt: null, endsAt: null, rentalCount: 0, revenue: 0, createdAt: nowIso };
        const nextProducts = selected ? current.usernameProducts.map((product: any) => product.id === id ? { ...product, username: form.username, priority: form.priority } : product) : [...current.usernameProducts, base];
        return { ...current, usernameProducts: nextProducts, usernamePackages: applyUsernamePackageSelection(current.usernamePackages, id, form.packageIds) };
      });
      setDialog(null); setToast(selected ? "用户名已更新" : "用户名已添加");
    }} />}
    {dialog === "package" && <PackageDialog item={selected} products={state.usernameProducts} onClose={() => setDialog(null)} onSave={(form: any) => {
      setState((current: any) => selected ? { ...current, usernamePackages: current.usernamePackages.map((item: any) => item.id === selected.id ? { ...item, ...form } : item) } : { ...current, usernamePackages: [...current.usernamePackages, { ...form, id: Math.max(0, ...current.usernamePackages.map((item: any) => item.id)) + 1, enabled: true, excludedUsernameIds: [] }] });
      setDialog(null); setToast(selected ? "套餐已更新" : "套餐已添加");
    }} />}
    {(dialog === "handle" || dialog === "unbind") && selected && <HandleDialog mode={dialog} order={selected} note={note} setNote={setNote} onClose={() => setDialog(null)} onConfirm={() => {
      action((current) => (dialog === "unbind" ? completeUsernameUnbinding(current, selected.id, 1, note, nowIso, "WEB_ADMIN") : completeUsernameBinding(current, selected.id, 1, note, nowIso, "WEB_ADMIN")).business, dialog === "unbind" ? "用户名已解绑" : "用户名已完成绑定");
      setDialog(null);
    }} onFail={() => action((current) => failUsernameBinding(current, selected.id, 1, note, nowIso, "WEB_ADMIN").business, "订单转人工处理")} />}
  </section>;
}

function ProductDialog({ item, packages, onClose, onSave }: any) {
  const [username, setUsername] = useState(item?.username ?? "@");
  const [priority, setPriority] = useState(item?.priority ?? 100);
  const defaultIds = item ? packages.filter((entry: any) => entry.scopeType === "ALL" ? !entry.excludedUsernameIds.includes(item.id) : entry.usernameIds.includes(item.id)).map((entry: any) => entry.id) : getUsernameAutoMatchPackageIds(packages);
  const [packageIds, setPackageIds] = useState(defaultIds);
  const valid = /^@[A-Za-z0-9_]{4,32}$/.test(username) && Number.isInteger(priority) && priority >= 1;
  return <div className="overlay modal-overlay"><section className="modal username-editor-modal">
    <header><div><h2>{item ? "编辑用户名" : "新增用户名"}</h2><p>一次完成商品属性与适用套餐配置</p></div><button aria-label="关闭弹窗" className="icon-button" onClick={onClose}><X size={18} /></button></header>
    <div className="modal-body">
      <div className="form-grid"><label><span>用户名</span><input aria-label="用户名商品" value={username} onChange={(event) => setUsername(event.target.value)} placeholder="例如 @app0" /><small>以 @ 开头，支持字母、数字和下划线</small></label><label><span>优先级</span><input aria-label="用户名优先级" type="number" value={priority} onChange={(event) => setPriority(Number(event.target.value))} /><small>数字越小，客户端展示越靠前</small></label></div>
      <div className="username-package-section"><div className="section-label"><strong>适用套餐</strong><span>已选择 {packageIds.length} 个</span></div><div className="username-package-checks">{packages.filter((entry: any) => entry.enabled).map((entry: any) => <label key={entry.id}><input type="checkbox" checked={packageIds.includes(entry.id)} onChange={(event) => setPackageIds((ids: number[]) => event.target.checked ? [...ids, entry.id] : ids.filter((id) => id !== entry.id))} /><span>{entry.name}<small>{entry.durationDays} 天</small></span><b>{money(entry.basePrice)}</b></label>)}</div><small>默认勾选已开启“自动匹配”的套餐，可在此单独调整。</small></div>
      <div className="modal-footer"><button className="plain-button" onClick={onClose}>取消</button><button disabled={!valid || packageIds.length === 0} className="primary-button" onClick={() => onSave({ username, priority, packageIds })}>保存用户名</button></div>
    </div>
  </section></div>;
}

function PackageDialog({ item, products, onClose, onSave }: any) {
  const [name, setName] = useState(item?.name ?? "");
  const [days, setDays] = useState(item?.durationDays ?? 30);
  const [price, setPrice] = useState(item?.basePrice ?? 700);
  const [scope, setScope] = useState(item?.scopeType ?? "ALL");
  const [ids, setIds] = useState(item?.usernameIds ?? []);
  const [auto, setAuto] = useState(item?.id ? item.autoMatchNewUsernames : false);
  return <div className="overlay modal-overlay"><section className="modal username-editor-modal wide">
    <header><div><h2>{item ? "编辑用户名套餐" : "新增用户名套餐"}</h2><p>统一维护租期、售价和适用用户名</p></div><button aria-label="关闭弹窗" className="icon-button" onClick={onClose}><X size={18} /></button></header>
    <div className="modal-body">
      <div className="form-grid"><label><span>套餐名称</span><input aria-label="用户名套餐名称" value={name} onChange={(event) => setName(event.target.value)} /></label><label><span>租期</span><select value={days} onChange={(event) => setDays(Number(event.target.value))}><option value="30">30天</option><option value="60">60天</option><option value="90">90天</option></select></label><label><span>售价</span><input aria-label="用户名套餐价格" type="number" value={price} onChange={(event) => setPrice(Number(event.target.value))} /></label><label className="auto-match-field"><span><strong>新增用户名默认匹配</strong><small>只影响后续新增用户名</small></span><button type="button" aria-pressed={auto} className={`switch ${auto ? "on" : ""}`} onClick={() => setAuto(!auto)}><i /></button></label></div>
      <div className="username-package-section"><div className="section-label"><strong>适用范围</strong><span>{scope === "ALL" ? "全部用户名" : `已选 ${ids.length} 个`}</span></div><div className="scope-mode"><button className={scope === "ALL" ? "active" : ""} onClick={() => setScope("ALL")}>全部用户名</button><button className={scope === "SELECTED" ? "active" : ""} onClick={() => setScope("SELECTED")}>指定用户名</button></div>{scope === "SELECTED" && <div className="username-package-checks username-product-checks">{products.map((product: any) => <label key={product.id}><input type="checkbox" checked={ids.includes(product.id)} onChange={(event) => setIds((current: number[]) => event.target.checked ? [...current, product.id] : current.filter((id) => id !== product.id))} /><span>{product.username}<small>{product.category === "FOUR_CHAR" ? "四字用户名" : "OG用户名"}</small></span></label>)}</div>}</div>
      <div className="modal-footer"><button className="plain-button" onClick={onClose}>取消</button><button disabled={!name.trim() || price <= 0 || (scope === "SELECTED" && ids.length === 0)} className="primary-button" onClick={() => onSave({ name, durationDays: days, basePrice: price, scopeType: scope, usernameIds: scope === "SELECTED" ? ids : [], autoMatchNewUsernames: auto, sort: item?.sort ?? 99 })}>保存套餐</button></div>
    </div>
  </section></div>;
}

function HandleDialog({ mode, order, note, setNote, onClose, onConfirm, onFail }: any) {
  return <div className="overlay modal-overlay"><section className="modal compact-modal username-handle-modal">
    <header><div><h2>{mode === "unbind" ? "完成用户名解绑" : "处理用户名绑定"}</h2><p>{order.usernameSnapshot} · {order.targetName}</p></div><button aria-label="关闭弹窗" className="icon-button" onClick={onClose}><X size={18} /></button></header>
    <div className="modal-body"><label className="textarea-label"><span>处理备注</span><textarea aria-label="用户名处理备注" value={note} onChange={(event) => setNote(event.target.value)} placeholder="填写实际处理结果" /></label><div className="modal-footer">{mode === "handle" && <button className="plain-button danger-outline" onClick={onFail}>标记失败</button>}<button className="primary-button" onClick={onConfirm}>{mode === "unbind" ? "完成解绑" : "完成绑定"}</button></div></div>
  </section></div>;
}
