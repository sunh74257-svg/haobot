"use client";

import { useState } from "react";
import { getRemainingSeconds } from "./prototype-state.mjs";
import { BotMessage, type InlineAction } from "./telegram-chat-ui";

type RechargeSettings = {
  network: string;
  receivingAddress: string;
  minBaseAmount: number;
  maxBaseAmount: number;
  expiryMinutes: number;
};

type RechargeOrder = {
  id: string | number;
  rechargeNo: string;
  userName: string;
  network: string;
  address: string;
  confirmations: number;
  baseAmount: number;
  payableAmount: number;
  receivedAmount: number | null;
  status: string;
  txHash: string | null;
  reviewReason?: string | null;
  createdAt: string;
  expiresAt: string;
  confirmedAt?: string | null;
};

const DEFAULT_NOW = "2026-07-30T08:25:40Z";
const PRESET_AMOUNTS = [10, 20, 50, 100];

function amountLabel(value: number) {
  return Number(value).toFixed(2);
}

function countdownLabel(seconds: number) {
  return `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(
    seconds % 60,
  ).padStart(2, "0")}`;
}

function dateLabel(value?: string | null) {
  return value ? value.slice(0, 16).replace("T", " ") : "—";
}

function statusLabel(status: string) {
  return {
    PENDING: "待到账",
    DETECTED: "已检测，确认中",
    CONFIRMING: "确认中",
    SUCCESS: "充值成功",
    EXPIRED: "订单已过期",
    CANCELLED: "订单已取消",
    REVIEW: "等待人工复核",
  }[status] ?? status;
}

export function RechargeAmountScene({
  balance,
  frozen,
  settings,
  onCreate,
  onBack,
}: {
  balance: number;
  frozen: boolean;
  settings: RechargeSettings;
  onCreate: (amount: number) => void;
  onBack: () => void;
}) {
  const [customAmount, setCustomAmount] = useState("");
  const integerAmount = Number(customAmount);
  const customValid = Number.isInteger(integerAmount) &&
    integerAmount >= settings.minBaseAmount &&
    integerAmount <= settings.maxBaseAmount;
  const actions: InlineAction[] = [
    ...PRESET_AMOUNTS.map((amount) => ({
      label: `${amount}U`,
      disabled: frozen,
      onClick: () => onCreate(amount),
    })),
    { label: "返回", onClick: onBack },
  ];

  return (
    <BotMessage nowIso={DEFAULT_NOW} onNavigate={() => {}} actions={actions}>
      <h3>💰 余额充值</h3>
      <p>当前余额：<strong>{amountLabel(balance)}U</strong></p>
      {frozen && <p className="tg-frozen-notice">账户已冻结，请联系客服</p>}
      <p>请选择整数充值金额，系统会生成唯一两位小数的实际转账金额。</p>
      <label className="tg-input-label">
        <span>自定义金额（{settings.minBaseAmount}–{settings.maxBaseAmount}U）</span>
        <div className="tg-inline-input">
          <input
            type="number"
            min={settings.minBaseAmount}
            max={settings.maxBaseAmount}
            step={1}
            disabled={frozen}
            value={customAmount}
            onChange={(event) => setCustomAmount(event.target.value)}
            placeholder="输入整数U金额"
          />
          <button
            disabled={frozen || !customValid}
            onClick={() => onCreate(integerAmount)}
          >
            生成充值订单
          </button>
        </div>
      </label>
    </BotMessage>
  );
}

export function RechargeOrderScene({
  order,
  nowIso,
  onCopyAddress,
  onCopyAmount,
  onRefresh,
  onSimulate,
  onCancel,
  onBack,
}: {
  order: RechargeOrder;
  settings: RechargeSettings;
  nowIso: string;
  onCopyAddress: (value: string) => void;
  onCopyAmount: (value: string) => void;
  onRefresh: () => void;
  onSimulate: () => void;
  onCancel: () => void;
  onBack: () => void;
}) {
  const complete = ["SUCCESS", "EXPIRED", "CANCELLED", "REVIEW"].includes(
    order.status,
  );
  const remaining = getRemainingSeconds(order.expiresAt, nowIso);
  const pending = order.status === "PENDING" && remaining > 0;
  const exactAmount = amountLabel(order.payableAmount);
  const actions: InlineAction[] = [
    {
      label: "复制地址",
      onClick: () => onCopyAddress(order.address),
    },
    { label: "复制金额", onClick: () => onCopyAmount(exactAmount) },
    { label: "刷新到账", disabled: complete, onClick: onRefresh },
    { label: "模拟到账", disabled: !pending, tone: "accent", onClick: onSimulate },
    { label: "取消充值", disabled: !pending, tone: "danger", onClick: onCancel },
    { label: "返回", onClick: onBack },
  ];

  return (
    <BotMessage nowIso={nowIso} onNavigate={() => {}} actions={actions}>
      <h3>💰 请按唯一金额转账</h3>
      <p>订单号：<strong>{order.rechargeNo}</strong></p>
      <p>网络：<strong>{order.network}</strong></p>
      <p>统一收款地址：</p>
      <div className="tg-phone-number">{order.address}</div>
      <div className="tg-balance-line">
        实际转账金额：<strong>{exactAmount} USDT</strong>
      </div>
      <div className="tg-info-box">
        请单笔转入完整金额，实际到账金额将全部计入余额。
      </div>
      <div className="tg-countdown">
        <span>{complete ? statusLabel(order.status) : "剩余支付时间"}</span>
        <strong>{complete ? "—" : countdownLabel(remaining)}</strong>
      </div>
      {!complete && <p>剩余支付时间：{countdownLabel(remaining)}</p>}
      <p>订单状态：{statusLabel(order.status)}</p>
    </BotMessage>
  );
}

export function RechargeResultScene({
  order,
  balance,
  onViewRecords,
  onReturn,
  returnLabel = "返回个人中心",
}: {
  order: RechargeOrder;
  balance: number;
  onViewRecords: () => void;
  onReturn: () => void;
  returnLabel?: string;
}) {
  const successful = order.status === "SUCCESS";
  const actions: InlineAction[] = [
    { label: "刷新到账", disabled: true },
    { label: "模拟到账", disabled: true },
    { label: "取消充值", disabled: true },
    ...(successful
      ? [{ label: "查看充值记录", onClick: onViewRecords }]
      : []),
    { label: returnLabel, tone: "accent", onClick: onReturn },
  ];

  return (
    <BotMessage
      nowIso={order.confirmedAt ?? order.createdAt}
      onNavigate={() => {}}
      actions={actions}
    >
      <h3>{successful ? "✅ 充值成功" : `⚠️ ${statusLabel(order.status)}`}</h3>
      <p>订单号：{order.rechargeNo}</p>
      <p>
        {successful ? "实际到账" : "应付金额"}：
        <strong>
          {amountLabel(successful ? order.receivedAmount ?? 0 : order.payableAmount)} USDT
        </strong>
      </p>
      {successful && <p>当前余额：<strong>{amountLabel(balance)}U</strong></p>}
      {order.reviewReason && <div className="tg-info-box">{order.reviewReason}</div>}
      <p>完成时间：{dateLabel(order.confirmedAt)}</p>
    </BotMessage>
  );
}
