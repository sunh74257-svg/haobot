"use client";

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
  onOpenBackendOrder: (orderId: number) => void;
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
      <main className="tg-chat tg-admin-chat"><div className="tg-date-chip">今天</div>{inbox.length === 0 ? <div className="tg-admin-empty">当前账号暂无收码订单通知</div> : inbox.map(({ notification, order }) => {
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
      })}</main>
      <footer className="tg-composer"><button aria-label="返回后台" onClick={onReturnAdmin}><ArrowLeft size={19} /></button><div>管理员命令仅用于原型演示</div><button className="tg-send" aria-label="发送"><Send size={17} /></button></footer>
      {toast && <div className="tg-toast">{toast}</div>}
    </section>
  </div>;
}
