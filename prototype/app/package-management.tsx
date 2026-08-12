"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */

import { BadgeDollarSign, Gauge, PackageCheck, Plus, UserRound, X } from "lucide-react";
import { useState } from "react";

type PackageKind = "NUMBER" | "USERNAME";

const money = (value: number) => `${value.toFixed(2)} U`;

export default function PackageManagementPage({ state, setState, setToast }: any) {
  const [dialog, setDialog] = useState<"choose" | "number" | "username" | null>(null);
  const [selected, setSelected] = useState<any>(null);
  const rows = [
    ...state.packages.map((item: any) => ({ kind: "NUMBER" as PackageKind, item })),
    ...state.usernamePackages.map((item: any) => ({ kind: "USERNAME" as PackageKind, item })),
  ].sort((a, b) => a.item.sort - b.item.sort || a.kind.localeCompare(b.kind) || a.item.id - b.item.id);
  const enabledCount = rows.filter(({ item }) => item.enabled).length;

  const edit = (kind: PackageKind, item: any) => {
    setSelected(item);
    setDialog(kind === "NUMBER" ? "number" : "username");
  };

  return <section className="panel table-panel package-management-page">
    <div className="table-toolbar">
      <div><h2>统一套餐列表</h2><p>号码套餐和用户名套餐在一个页面统一维护</p></div>
      <button className="primary-button" onClick={() => { setSelected(null); setDialog("choose"); }}><Plus size={15} />新增套餐</button>
    </div>
    <div className="package-summary">
      <div><BadgeDollarSign size={20} /><span>号码套餐<strong>{state.packages.length} 个</strong></span></div>
      <div><UserRound size={20} /><span>用户名套餐<strong>{state.usernamePackages.length} 个</strong></span></div>
      <div><Gauge size={20} /><span>当前启用<strong>{enabledCount} 个</strong></span></div>
    </div>
    <div className="table-wrap"><table>
      <thead><tr><th>排序</th><th>套餐名称</th><th>商品类型</th><th>租期</th><th>使用模式</th><th>包含次数</th><th>基础价格</th><th>附加费</th><th>最终售价</th><th>自动匹配</th><th>状态</th><th>操作</th></tr></thead>
      <tbody>{rows.map(({ kind, item }) => {
        const isNumber = kind === "NUMBER";
        const finalPrice = item.basePrice + (isNumber && item.mode === "UNLIMITED" ? item.unlimitedExtraFee * (item.durationDays / 30) : 0);
        const autoMatch = isNumber ? item.autoMatchNewNumbers : item.autoMatchNewUsernames;
        return <tr key={`${kind}-${item.id}`}>
          <td><span className="sort-chip">{item.sort}</span></td>
          <td><strong>{item.name}</strong></td>
          <td><span className={`package-kind-tag ${isNumber ? "number" : "username"}`}>{isNumber ? "号码套餐" : "用户名套餐"}</span></td>
          <td>{item.durationDays} 天</td>
          <td>{isNumber ? <span className={`mode-tag ${item.mode.toLowerCase()}`}>{item.mode === "LIMITED" ? "限次" : "无限次"}</span> : <span className="mode-tag username">按租期</span>}</td>
          <td>{isNumber ? (item.includedUsageCount == null ? "不限" : `${item.includedUsageCount} 次`) : "—"}</td>
          <td>{money(item.basePrice)}</td>
          <td>{isNumber ? money(item.unlimitedExtraFee) : "—"}</td>
          <td className="money-cell">{money(finalPrice)}</td>
          <td><span className="auto-match-cell"><button type="button" aria-label={`${isNumber ? "新增号码" : "新增用户名"}默认匹配：${item.name}`} aria-pressed={autoMatch} disabled={!item.enabled} className={`switch ${autoMatch ? "on" : ""}`} onClick={() => {
            setState((current: any) => isNumber
              ? { ...current, packages: current.packages.map((row: any) => row.id === item.id ? { ...row, autoMatchNewNumbers: !row.autoMatchNewNumbers } : row) }
              : { ...current, usernamePackages: current.usernamePackages.map((row: any) => row.id === item.id ? { ...row, autoMatchNewUsernames: !row.autoMatchNewUsernames } : row) });
            setToast(autoMatch ? "已关闭新增资源默认匹配" : "已开启新增资源默认匹配");
          }}><i /></button><small>{autoMatch ? "开启" : "关闭"}</small></span></td>
          <td><button aria-label={item.enabled ? `停用${isNumber ? "号码" : "用户名"}套餐` : `启用${isNumber ? "号码" : "用户名"}套餐`} className={`switch ${item.enabled ? "on" : ""}`} onClick={() => {
            setState((current: any) => isNumber
              ? { ...current, packages: current.packages.map((row: any) => row.id === item.id ? { ...row, enabled: !row.enabled } : row) }
              : { ...current, usernamePackages: current.usernamePackages.map((row: any) => row.id === item.id ? { ...row, enabled: !row.enabled } : row) });
            setToast(item.enabled ? "套餐已停用" : "套餐已启用");
          }}><i /></button></td>
          <td><div className="text-actions"><button onClick={() => edit(kind, item)}>编辑</button></div></td>
        </tr>;
      })}</tbody>
    </table></div>

    {dialog === "choose" && <PackageTypeDialog onClose={() => setDialog(null)} onChoose={(kind: PackageKind) => setDialog(kind === "NUMBER" ? "number" : "username")} />}
    {dialog === "number" && <NumberPackageDialog item={selected} nextSort={Math.max(0, ...state.packages.map((item: any) => item.sort)) + 1} onClose={() => setDialog(null)} onSave={(form: any) => {
      setState((current: any) => selected
        ? { ...current, packages: current.packages.map((item: any) => item.id === selected.id ? { ...item, ...form } : item) }
        : { ...current, packages: [...current.packages, { ...form, id: Math.max(0, ...current.packages.map((item: any) => item.id)) + 1, scopeType: "ALL", numberIds: [], excludedNumberIds: [], enabled: true }] });
      setDialog(null); setToast(selected ? "号码套餐已更新" : "号码套餐已创建");
    }} />}
    {dialog === "username" && <UsernamePackageDialog item={selected} nextSort={Math.max(0, ...state.usernamePackages.map((item: any) => item.sort)) + 1} onClose={() => setDialog(null)} onSave={(form: any) => {
      setState((current: any) => selected
        ? { ...current, usernamePackages: current.usernamePackages.map((item: any) => item.id === selected.id ? { ...item, ...form } : item) }
        : { ...current, usernamePackages: [...current.usernamePackages, { ...form, id: Math.max(0, ...current.usernamePackages.map((item: any) => item.id)) + 1, scopeType: "ALL", usernameIds: [], excludedUsernameIds: [], enabled: true }] });
      setDialog(null); setToast(selected ? "用户名套餐已更新" : "用户名套餐已创建");
    }} />}
  </section>;
}

function ModalShell({ title, subtitle, wide = false, onClose, children }: any) {
  return <div className="overlay modal-overlay"><section className={`modal package-editor-modal ${wide ? "wide" : ""}`}>
    <header><div><h2>{title}</h2><p>{subtitle}</p></div><button aria-label="关闭弹窗" className="icon-button" onClick={onClose}><X size={18} /></button></header>
    <div className="modal-body">{children}</div>
  </section></div>;
}

function PackageTypeDialog({ onClose, onChoose }: any) {
  return <ModalShell title="选择套餐类型" subtitle="选择后进入对应的套餐配置表单" onClose={onClose}>
    <div className="package-type-options">
      <div><PackageCheck size={24} /><strong>号码租赁</strong><p>支持限次、无限次与按月附加费</p><button className="plain-button" onClick={() => onChoose("NUMBER")}>号码套餐</button></div>
      <div><UserRound size={24} /><strong>用户名租赁</strong><p>按租赁周期统一配置商品售价</p><button className="plain-button" onClick={() => onChoose("USERNAME")}>用户名套餐</button></div>
    </div>
  </ModalShell>;
}

function NumberPackageDialog({ item, nextSort, onClose, onSave }: any) {
  const [name, setName] = useState(item?.name ?? "");
  const [sort, setSort] = useState(item?.sort ?? nextSort);
  const [durationDays, setDurationDays] = useState(item?.durationDays ?? 30);
  const [mode, setMode] = useState(item?.mode ?? "LIMITED");
  const [count, setCount] = useState(item?.includedUsageCount ?? 2);
  const [basePrice, setBasePrice] = useState(item?.basePrice ?? 65);
  const [fee, setFee] = useState(item?.unlimitedExtraFee ?? 10);
  const [autoMatch, setAutoMatch] = useState(item?.id ? item.autoMatchNewNumbers : false);
  const finalPrice = basePrice + (mode === "UNLIMITED" ? fee * (durationDays / 30) : 0);
  const valid = name.trim() && Number.isInteger(sort) && sort > 0 && basePrice >= 0 && (mode === "LIMITED" ? count > 0 : fee >= 0);
  return <ModalShell wide title={item ? "编辑号码套餐" : "新增号码套餐"} subtitle="只维护套餐规则与价格，商品关联在号码池中设置" onClose={onClose}>
    <div className="form-grid">
      <label className="span-2"><span>套餐名称</span><input aria-label="号码套餐名称" value={name} onChange={(event) => setName(event.target.value)} placeholder="例如：30天限次（2次）" /></label>
      <label><span>套餐排序</span><input aria-label="号码套餐排序" type="number" min={1} value={sort} onChange={(event) => setSort(Number(event.target.value))} /><small>数字越小，展示越靠前</small></label>
      <label><span>租赁周期</span><select aria-label="号码套餐租期" value={durationDays} onChange={(event) => setDurationDays(Number(event.target.value))}><option value={30}>30 天</option><option value={60}>60 天</option><option value={90}>90 天</option></select></label>
      <label><span>套餐类型</span><select aria-label="号码套餐模式" value={mode} onChange={(event) => setMode(event.target.value)}><option value="LIMITED">限次套餐</option><option value="UNLIMITED">无限次套餐</option></select></label>
      {mode === "LIMITED" ? <label><span>包含次数</span><input aria-label="号码套餐包含次数" type="number" min={1} value={count} onChange={(event) => setCount(Number(event.target.value))} /></label> : <label><span>每30天附加费</span><input aria-label="号码套餐附加费" type="number" min={0} value={fee} onChange={(event) => setFee(Number(event.target.value))} /></label>}
      <label><span>基础价格</span><input aria-label="号码套餐基础价格" type="number" min={0} value={basePrice} onChange={(event) => setBasePrice(Number(event.target.value))} /></label>
      <label className="span-2 auto-match-field"><span><strong>新增号码默认匹配</strong><small>开启后，新增号码会默认勾选该套餐</small></span><button type="button" aria-label="新增号码默认匹配" aria-pressed={autoMatch} className={`switch ${autoMatch ? "on" : ""}`} onClick={() => setAutoMatch(!autoMatch)}><i /></button></label>
    </div>
    <div className="price-preview"><span>最终售价</span><strong>{money(finalPrice)}</strong><small>仅无限次套餐按租期累计附加费</small></div>
    <div className="modal-footer"><button className="plain-button" onClick={onClose}>取消</button><button disabled={!valid} className="primary-button" onClick={() => onSave({ name: name.trim(), sort, category: "ALL", durationDays, mode, includedUsageCount: mode === "LIMITED" ? count : null, basePrice, unlimitedExtraFee: mode === "UNLIMITED" ? fee : 0, autoMatchNewNumbers: autoMatch })}>保存套餐</button></div>
  </ModalShell>;
}

function UsernamePackageDialog({ item, nextSort, onClose, onSave }: any) {
  const [name, setName] = useState(item?.name ?? "");
  const [sort, setSort] = useState(item?.sort ?? nextSort);
  const [durationDays, setDurationDays] = useState(item?.durationDays ?? 30);
  const [basePrice, setBasePrice] = useState(item?.basePrice ?? 700);
  const [autoMatch, setAutoMatch] = useState(item?.id ? item.autoMatchNewUsernames : false);
  const valid = name.trim() && Number.isInteger(sort) && sort > 0 && basePrice > 0;
  return <ModalShell wide title={item ? "编辑用户名套餐" : "新增用户名套餐"} subtitle="只维护租期与售价，商品关联在用户名池中设置" onClose={onClose}>
    <div className="form-grid">
      <label className="span-2"><span>套餐名称</span><input aria-label="用户名套餐名称" value={name} onChange={(event) => setName(event.target.value)} placeholder="例如：30天用户名租赁" /></label>
      <label><span>套餐排序</span><input aria-label="用户名套餐排序" type="number" min={1} value={sort} onChange={(event) => setSort(Number(event.target.value))} /><small>数字越小，展示越靠前</small></label>
      <label><span>租赁周期</span><select aria-label="用户名套餐租期" value={durationDays} onChange={(event) => setDurationDays(Number(event.target.value))}><option value={30}>30 天</option><option value={60}>60 天</option><option value={90}>90 天</option></select></label>
      <label><span>套餐售价</span><input aria-label="用户名套餐价格" type="number" min={0.01} value={basePrice} onChange={(event) => setBasePrice(Number(event.target.value))} /></label>
      <label className="auto-match-field"><span><strong>新增用户名默认匹配</strong><small>开启后，新增用户名会默认勾选该套餐</small></span><button type="button" aria-label="新增用户名默认匹配" aria-pressed={autoMatch} className={`switch ${autoMatch ? "on" : ""}`} onClick={() => setAutoMatch(!autoMatch)}><i /></button></label>
    </div>
    <div className="price-preview"><span>最终售价</span><strong>{money(basePrice)}</strong><small>用户名套餐不叠加附加费</small></div>
    <div className="modal-footer"><button className="plain-button" onClick={onClose}>取消</button><button disabled={!valid} className="primary-button" onClick={() => onSave({ name: name.trim(), sort, durationDays, basePrice, autoMatchNewUsernames: autoMatch })}>保存套餐</button></div>
  </ModalShell>;
}
