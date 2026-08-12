"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */

import {
  ArrowLeft,
  BatteryFull,
  Bot,
  RefreshCw,
  Send,
  Signal,
  Wifi,
} from "lucide-react";
import {
  useEffect,
  useMemo,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import { createPrototypeState, getRemainingSeconds } from "./prototype-state.mjs";
import {
  claimVerificationCodeOrder,
  completeVerificationCodeOrder,
  failVerificationCodeOrder,
} from "./verification-code-order-state.mjs";
import {
  getTgAdminInbox,
  markTgAdminNotificationRead,
} from "./tg-admin-notification-state.mjs";
import { claimUsernameDeliveryOrder, completeUsernameBinding, completeUsernameUnbinding, failUsernameBinding, getUsernameAdminInbox } from "./username-rental-state.mjs";

type BusinessState = ReturnType<typeof createPrototypeState>;
type AdminInboxItem = {
  notification: BusinessState["tgAdminNotifications"][number];
  order: BusinessState["verificationCodeOrders"][number];
};
type TgAdminBotProps = {
  businessState: BusinessState;
  setBusinessState: Dispatch<SetStateAction<BusinessState>>;
  nowIso: string;
  initialAdminId?: number | null;
  onReturnAdmin: () => void;
  onOpenBackendOrder: (orderId: number, kind?: "CODE" | "USERNAME") => void;
};

const codeOrderStatusLabel: Record<string, string> = {
  PENDING: "待处理",
  PROCESSING: "处理中",
  COMPLETED: "已完成",
  EXPIRED: "已超时",
  FAILED: "处理失败",
};

function countdownLabel(seconds: number) {
  return `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
}

function dateLabel(value?: string | null) {
  return value ? value.slice(0, 16).replace("T", " ") : "—";
}

function getUsageLabel(rental: BusinessState["rentals"][number] | undefined) {
  if (!rental || rental.packageMode === "UNLIMITED" || rental.totalUsageCount === null) {
    return "不限次数";
  }
  return `剩余 ${Math.max(0, rental.totalUsageCount - rental.usedUsageCount)} 次`;
}

export default function TgAdminBotPrototype({
  businessState,
  setBusinessState,
  nowIso,
  initialAdminId = null,
  onReturnAdmin,
  onOpenBackendOrder,
}: TgAdminBotProps) {
  const fallbackAdminId = businessState.tgAdminAccounts.find(
    (admin) => admin.enabled,
  )?.id ?? businessState.tgAdminAccounts[0]?.id ?? 0;
  const [selectedAdminId, setSelectedAdminId] = useState(
    initialAdminId ?? fallbackAdminId,
  );
  const [codes, setCodes] = useState<Record<number, string>>({});
  const [reasons, setReasons] = useState<Record<number, string>>({});
  const [usernameNotes, setUsernameNotes] = useState<Record<number, string>>({});
  const [toast, setToast] = useState("");
  const selectedAdmin = businessState.tgAdminAccounts.find(
    (admin) => admin.id === selectedAdminId,
  ) ?? businessState.tgAdminAccounts[0];
  const inbox = useMemo(
    () => (selectedAdmin
      ? getTgAdminInbox(businessState, selectedAdmin.id)
      : []) as AdminInboxItem[],
    [businessState, selectedAdmin],
  );
  const usernameInbox = useMemo(() => selectedAdmin ? getUsernameAdminInbox(businessState, selectedAdmin.id) : [], [businessState, selectedAdmin]);

  useEffect(() => {
    const unread = inbox.find((item) => item.notification.readAt === null);
    if (!unread) return;
    setBusinessState((current) => markTgAdminNotificationRead(
      current,
      unread.notification.id,
      nowIso,
    ).business);
  }, [inbox, nowIso, setBusinessState]);

  const mutate = (
    operation: (current: BusinessState) => BusinessState,
    successMessage: string,
  ) => {
    try {
      setBusinessState((current) => operation(current));
      setToast(successMessage);
    } catch (error) {
      setToast(error instanceof Error ? error.message : "操作失败");
    }
  };

  return <div className="telegram-prototype tg-admin-prototype">
    <div className="telegram-demo-note tg-admin-demo-note">
      <span>管理员私聊演示</span>
      <strong>Haobot 管理员助手</strong>
      <p>所有启用通知的管理员同时收到订单，领取、提交和后台处理共用同一状态。</p>
      <label><b>管理员账号</b><select aria-label="管理员账号" value={selectedAdmin?.id ?? ""} onChange={(event) => setSelectedAdminId(Number(event.target.value))}>{businessState.tgAdminAccounts.map((admin) => <option key={admin.id} value={admin.id}>@{admin.username} · {admin.displayName}</option>)}</select></label>
      <button onClick={onReturnAdmin}>← 返回后台</button>
    </div>
    <section className="tg-device tg-admin-device">
      <div className="tg-statusbar"><span>{nowIso.slice(11, 16)}</span><div><Signal size={11} /><Wifi size={12} /><BatteryFull size={14} /></div></div>
      <header className="tg-header"><button aria-label="返回后台" onClick={onReturnAdmin}><ArrowLeft size={21} /></button><div className="tg-bot-avatar"><Bot size={22} /></div><div className="tg-bot-identity"><strong>Haobot 管理员助手</strong><span>@haobot_admin_demo_bot · {selectedAdmin ? `@${selectedAdmin.username}` : "未绑定"}</span></div><button aria-label="刷新全部" onClick={() => setToast("状态已刷新")}><RefreshCw size={18} /></button></header>
      <main className="tg-chat tg-admin-chat"><div className="tg-date-chip">今天</div>{inbox.length === 0 && usernameInbox.length === 0 ? <div className="tg-admin-empty">当前账号暂无待处理订单通知</div> : inbox.map(({ notification, order }) => {
        const number = businessState.numbers.find((row) => row.id === order.numberId);
        const rental = businessState.rentals.find((row) => row.id === order.rentalId);
        const owner = businessState.tgAdminAccounts.find(
          (admin) => String(admin.id) === order.claimedBy,
        );
        const isOwner = order.status === "PROCESSING" && order.claimedBy === String(selectedAdmin.id);
        const canClaim = order.status === "PENDING";
        const active = ["PENDING", "PROCESSING"].includes(order.status);
        const completeOrder = () => {
          const code = codes[order.id] ?? "";
          mutate(
            (current) => completeVerificationCodeOrder(
              current,
              order.id,
              selectedAdmin.id,
              code,
              nowIso,
              "TG_ADMIN_BOT",
            ),
            "验证码已提交",
          );
          setCodes((current) => ({ ...current, [order.id]: "" }));
        };
        const failOrder = () => {
          const reason = reasons[order.id] ?? "";
          mutate(
            (current) => failVerificationCodeOrder(
              current,
              order.id,
              selectedAdmin.id,
              reason,
              nowIso,
              "TG_ADMIN_BOT",
            ),
            "订单已标记失败",
          );
          setReasons((current) => ({ ...current, [order.id]: "" }));
        };
        return <article className="tg-message-group tg-admin-order" data-admin-order-id={order.id} key={notification.id}><div className="tg-bubble tg-bot-bubble"><div className="tg-message-copy"><h3>🔐 Fragment 验证码订单</h3><div className="tg-admin-order-status"><span>{codeOrderStatusLabel[order.status]}</span><b>{notification.deliveryStatus === "FAILED" ? "投递失败" : notification.readAt ? "已读" : "未读"}</b></div><p><strong>订单号：</strong>{order.requestNo}</p><p><strong>完整号码：</strong><span className="tg-phone-number">{number?.phoneNumber ?? "号码已删除"}</span></p><p><strong>用户：</strong>{order.userName} / {order.userId}</p><p><strong>租赁订单：</strong>{rental?.rentalNo || rental?.orderNo || "—"}</p><p><strong>套餐：</strong>{rental?.packageNameSnapshot ?? "—"} · {getUsageLabel(rental)}</p><p><strong>申请时间：</strong>{dateLabel(order.requestedAt)}</p>{active ? <div className="tg-countdown"><span>剩余处理时间</span><strong>{countdownLabel(getRemainingSeconds(order.expiresAt, nowIso))}</strong></div> : null}{order.status === "PROCESSING" && owner ? <div className="tg-admin-owner">{isOwner ? "已由你领取" : `已由 @${owner.username} 领取`}</div> : null}{order.status === "COMPLETED" ? <div className="tg-admin-result success">验证码 {order.maskedCode} · {dateLabel(order.completedAt)}</div> : null}{order.status === "FAILED" ? <div className="tg-admin-result failure">{order.failureReason}</div> : null}{order.status === "EXPIRED" ? <div className="tg-admin-result expired">订单已超时</div> : null}<label className="tg-input-label"><span>Fragment 验证码</span><input aria-label="管理员验证码" inputMode="numeric" disabled={!isOwner} value={codes[order.id] ?? ""} onChange={(event) => setCodes((current) => ({ ...current, [order.id]: event.target.value }))} placeholder="输入5至6位数字" /></label><label className="tg-input-label"><span>失败原因</span><input aria-label="管理员失败原因" disabled={!isOwner} value={reasons[order.id] ?? ""} onChange={(event) => setReasons((current) => ({ ...current, [order.id]: event.target.value }))} placeholder="填写失败原因" /></label></div><time>{nowIso.slice(11, 16)}</time></div><div className="tg-inline-keyboard tg-admin-actions-grid"><button disabled={!canClaim} onClick={() => mutate((current) => claimVerificationCodeOrder(current, order.id, selectedAdmin.id, nowIso, "TG_ADMIN_BOT"), "订单已领取")}>领取处理</button><button disabled={!isOwner} onClick={completeOrder}>提交验证码</button><button className="tone-danger" disabled={!isOwner} onClick={failOrder}>标记失败</button><button onClick={() => onOpenBackendOrder(order.id)}>后台查看</button><button onClick={() => setToast("状态已刷新")}><RefreshCw size={12} />刷新状态</button></div></article>;
      })}{usernameInbox.map(({notification,order}:any)=>{const owner=businessState.tgAdminAccounts.find(a=>String(a.id)===order.claimedBy);const isOwner=order.status==="PROCESSING"&&order.claimedBy===String(selectedAdmin.id);const canClaim=order.status==="WAITING_BIND";const canUnbind=order.status==="UNBIND_REQUIRED";const note=usernameNotes[order.id]??"";const run=(fn:any,msg:string)=>mutate((current)=>fn(current).business,msg);return <article className="tg-message-group tg-admin-order" data-username-order-id={order.id} key={`username-${notification.id}`}><div className="tg-bubble tg-bot-bubble"><div className="tg-message-copy"><h3>🏆 用户名绑定订单</h3><div className="tg-admin-order-status"><span>{order.status==="WAITING_BIND"?"待绑定":order.status==="PROCESSING"?"处理中":order.status==="UNBIND_REQUIRED"?"待解绑":order.status==="RENTING"?"租赁中":"已完成"}</span><b>{notification.type==="UNBIND_REQUIRED"?"到期提醒":notification.type==="EXPIRING_SOON"?"即将到期":notification.type==="PAID_WAITING_PROFILE"?"等待资料":"资料已提交"}</b></div><p><strong>订单号：</strong>{order.orderNo}</p><p><strong>用户名：</strong><span className="tg-phone-number">{order.usernameSnapshot}</span></p><p><strong>用户：</strong>{order.userName} / {order.userId}</p><p><strong>套餐：</strong>{order.packageNameSnapshot} · {order.durationDays}天</p><p><strong>目标：</strong>{order.targetType==="CHANNEL"?"频道":order.targetType==="GROUP"?"群组":"待提交"} · {order.targetName??"—"}</p><p><strong>链接 / ID：</strong>{order.targetReference??"—"}</p>{owner&&order.status==="PROCESSING"?<div className="tg-admin-owner">{isOwner?"已由你领取":`已由 @${owner.username} 领取`}</div>:null}<label className="tg-input-label"><span>处理备注</span><input aria-label="用户名处理备注" disabled={!isOwner&&!canUnbind} value={note} onChange={e=>setUsernameNotes(c=>({...c,[order.id]:e.target.value}))} placeholder="填写绑定或解绑结果"/></label></div><time>{nowIso.slice(11,16)}</time></div><div className="tg-inline-keyboard tg-admin-actions-grid"><button disabled={!canClaim} onClick={()=>run((c:any)=>claimUsernameDeliveryOrder(c,order.id,selectedAdmin.id,nowIso,"TG_ADMIN_BOT"),"用户名订单已领取")}>领取处理</button><button disabled={!isOwner} onClick={()=>run((c:any)=>completeUsernameBinding(c,order.id,selectedAdmin.id,note,nowIso,"TG_ADMIN_BOT"),"用户名已完成绑定")}>完成绑定</button><button className="tone-danger" disabled={!isOwner} onClick={()=>run((c:any)=>failUsernameBinding(c,order.id,selectedAdmin.id,note,nowIso,"TG_ADMIN_BOT"),"订单已转人工处理")}>标记失败</button><button disabled={!canUnbind} onClick={()=>run((c:any)=>completeUsernameUnbinding(c,order.id,selectedAdmin.id,note,nowIso,"TG_ADMIN_BOT"),"用户名已完成解绑")}>完成解绑</button><button onClick={()=>onOpenBackendOrder(order.id,"USERNAME")}>后台查看</button><button onClick={()=>setToast("状态已刷新")}><RefreshCw size={12}/>刷新状态</button></div></article>})}</main>
      <footer className="tg-composer"><button aria-label="返回后台" onClick={onReturnAdmin}><ArrowLeft size={19} /></button><div>管理员命令仅用于原型演示</div><button className="tg-send" aria-label="发送"><Send size={17} /></button></footer>
      {toast && <div className="tg-toast">{toast}</div>}
    </section>
  </div>;
}
