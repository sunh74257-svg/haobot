"use client";

import {
  ArrowLeft,
  BatteryFull,
  Bot,
  ChevronDown,
  Copy,
  MoreVertical,
  Paperclip,
  Search,
  Send,
  Signal,
  Smile,
  Wifi,
  X,
} from "lucide-react";
import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { getRemainingSeconds } from "./prototype-state.mjs";
import { BotMessage, type InlineAction } from "./telegram-chat-ui";
import { PersonalCenterScenes } from "./telegram-personal-center";
import {
  RechargeAmountScene,
  RechargeOrderScene,
  RechargeResultScene,
} from "./telegram-recharge";
import { getUserById, getUserDetail } from "./user-account-state.mjs";
import {
  applyClientCoupon,
  cancelClientRechargeOrder,
  cancelClientOrder,
  completeClientPayment,
  createClientRechargeOrder,
  createPendingOrder,
  createRenewalOrder,
  createTelegramClientState,
  createUpgradeOrder,
  getApplicablePackages,
  getClientNumbers,
  expireClientRechargeOrders,
  navigateClientScene,
  settleClientRechargeOrder,
  startClientVerificationCodeRequest,
  synchronizeClientVerificationCode,
} from "./telegram-client-state.mjs";
import TelegramUsernameRental from "./telegram-username-rental";

type TelegramClientState = ReturnType<typeof createTelegramClientState> & {
  lastUserMessage?: string;
  lastVerificationCode?: string;
};
type VerificationCodeOrder = {
  id: number;
  rentalId: number;
  requestNo: string;
  status: "PENDING" | "PROCESSING" | "COMPLETED" | "EXPIRED" | "FAILED";
  expiresAt: string;
  completedAt: string | null;
  failureReason: string | null;
};
type VerificationNumber = { phoneNumber?: string };
type VerificationRental = {
  totalUsageCount: number | null;
  usedUsageCount: number;
  packageMode: "LIMITED" | "UNLIMITED";
};
type SceneNavigation = (scene: string, label: string) => void;
type RentalPackage = {
  id: number;
  name: string;
  mode: "LIMITED" | "UNLIMITED";
  durationDays: number;
  basePrice: number;
  unlimitedExtraFee: number;
};

type ClientProps = {
  businessState: any;
  setBusinessState: Dispatch<SetStateAction<any>>;
  clientState: TelegramClientState;
  setClientState: Dispatch<SetStateAction<TelegramClientState>>;
  nowIso: string;
  onReturnAdmin: () => void;
};

const customMenu = [
  ["💎 号码租赁", "NUMBER_CATEGORY"],
  ["🏆 用户名租赁", "USERNAME_CATEGORY"],
  ["👤 我的号码", "MY_NUMBERS"],
  ["📋 我的订单", "MY_ORDERS"],
  ["🎟 优惠码", "COUPON"],
  ["💰 余额充值", "RECHARGE"],
  ["👤 个人中心", "PERSONAL_CENTER"],
  ["🔍 使用记录", "USAGE_RECORDS"],
  ["📖 租赁规则", "RULES"],
  ["👨‍💻 联系客服", "SUPPORT"],
  ["🏠 返回首页", "HOME"],
];

const sceneTitles: Record<string, string> = {
  NUMBER_CATEGORY: "号码租赁",
  MY_NUMBERS: "我的号码",
  MY_ORDERS: "我的订单",
  COUPON: "优惠码",
  RECHARGE: "余额充值",
  USAGE_RECORDS: "使用记录",
};

function timeLabel(nowIso: string) {
  return new Date(nowIso).toISOString().slice(11, 16);
}

function money(value: number) {
  return `${Number(value).toFixed(2)}U`;
}

function countdownLabel(seconds: number) {
  return `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
}

function hasCodeDeliveryChanged(
  current: { scene: string; lastVerificationCode?: string; usageRecords: readonly unknown[] },
  next: { scene: string; lastVerificationCode?: string; usageRecords: readonly unknown[] },
) {
  return next.scene !== current.scene ||
    next.lastVerificationCode !== current.lastVerificationCode ||
    next.usageRecords.length !== current.usageRecords.length;
}

function dateLabel(value?: string | null) {
  return value ? value.slice(0, 16).replace("T", " ") : "—";
}

function rentalRemainingLabel(endsAt: string, nowIso: string) {
  const totalHours = Math.max(
    0,
    Math.ceil((Date.parse(endsAt) - Date.parse(nowIso)) / 3_600_000),
  );
  return `${Math.floor(totalHours / 24)}天${totalHours % 24}小时`;
}

function HomeScene({
  balance,
  nowIso,
  onNavigate,
}: {
  balance: number;
  nowIso: string;
  onNavigate: (scene: string, label: string) => void;
}) {
  return (
    <BotMessage
      nowIso={nowIso}
      onNavigate={onNavigate}
      actions={[
        { label: "💎 租用号码", scene: "NUMBER_CATEGORY", tone: "accent" },
        { label: "🏆 租用用户名", scene: "USERNAME_CATEGORY" },
        { label: "👤 我的号码", scene: "MY_NUMBERS" },
        { label: "📋 我的订单", scene: "MY_ORDERS" },
        { label: "💰 余额充值", scene: "RECHARGE" },
        { label: "👤 个人中心", scene: "PERSONAL_CENTER" },
        { label: "📖 租赁规则", scene: "RULES" },
        { label: "👨‍💻 联系客服", scene: "SUPPORT" },
      ]}
    >
      <h3>👋 欢迎使用七天号码助手</h3>
      <p>您可以在这里租用 +888 号码，用于接收 Telegram 登录验证码。</p>
      <div className="tg-balance-line">
        当前余额：<strong>{balance.toFixed(2)}U</strong>
      </div>
      <p>请选择需要使用的服务：</p>
    </BotMessage>
  );
}

function RulesScene({
  nowIso,
  onNavigate,
}: {
  nowIso: string;
  onNavigate: (scene: string, label: string) => void;
}) {
  return (
    <BotMessage
      nowIso={nowIso}
      onNavigate={onNavigate}
      actions={[{ label: "🏠 返回首页", scene: "HOME" }]}
    >
      <h3>📖 号码租赁规则</h3>
      <p>1. 只有成功收到有效 Telegram 验证码后才扣减次数。</p>
      <p>2. 租赁期间号码不会分配给其他用户。</p>
      <p>3. 次数用完不会释放号码，租期结束后才自动释放。</p>
      <p>4. 当前页面是内部演示原型，所有支付和验证码均为 Mock 数据。</p>
    </BotMessage>
  );
}

function SupportScene({
  nowIso,
  onNavigate,
  onToast,
}: {
  nowIso: string;
  onNavigate: (scene: string, label: string) => void;
  onToast: (message: string) => void;
}) {
  return (
    <BotMessage
      nowIso={nowIso}
      onNavigate={onNavigate}
      actions={[
        {
          label: "复制客服用户名",
          onClick: () => {
            void navigator.clipboard?.writeText("@qtdb_support_demo");
            onToast("已复制到剪贴板");
          },
        },
        { label: "🏠 返回首页", scene: "HOME" },
      ]}
    >
      <h3>👨‍💻 联系客服</h3>
      <p>演示客服：<strong className="tg-blue">@qtdb_support_demo</strong></p>
      <p>服务时间：每日 09:00–22:00（UTC+8）</p>
    </BotMessage>
  );
}

function NumberCategoryScene({
  businessState,
  nowIso,
  onCategory,
  onNavigate,
}: any) {
  const noFourCount = businessState.numbers.filter(
    (item: any) => item.category === "NO_FOUR",
  ).length;
  const hasFourCount = businessState.numbers.filter(
    (item: any) => item.category === "HAS_FOUR",
  ).length;
  return (
    <BotMessage
      nowIso={nowIso}
      onNavigate={onNavigate}
      actions={[
        {
          label: `无4 +888（${noFourCount}）`,
          onClick: () => onCategory("NO_FOUR", "无4 +888"),
        },
        {
          label: `有4 +888（${hasFourCount}）✅`,
          onClick: () => onCategory("HAS_FOUR", "有4 +888"),
        },
        { label: "🏠 返回首页", scene: "HOME" },
      ]}
    >
      <h3>☎️ 选择号码</h3>
      <p>🟢 — 可租</p>
      <p>🔴 — 已租（括号内显示剩余天数）</p>
      <p>⬇️ 请选择号码类型：</p>
    </BotMessage>
  );
}

export function NumberListScene({
  businessState,
  clientState,
  nowIso,
  onSelect,
  onPage,
  onNavigate,
}: any) {
  const pageData = getClientNumbers(
    businessState.numbers,
    clientState.selectedCategory,
    clientState.numberPage,
    5,
  );
  const actions: InlineAction[] = pageData.rows.map((number: any) => ({
    label:
      number.status === "AVAILABLE"
        ? `🟢 ${number.phoneNumber}（点击查看套餐）`
        : `🔴 ${number.phoneNumber}（暂不可租）`,
    onClick: () => onSelect(number),
  }));
  if (pageData.page > 1) {
    actions.push({
      label: "⬅️ 上一页",
      onClick: () => onPage(pageData.page - 1),
    });
  }
  actions.push({ label: `${pageData.page} / ${pageData.totalPages}` });
  if (pageData.page < pageData.totalPages) {
    actions.push({
      label: "➡️ 下一页",
      onClick: () => onPage(pageData.page + 1),
    });
  }
  actions.push({ label: "返回分类", scene: "NUMBER_CATEGORY" });
  return (
    <BotMessage
      nowIso={nowIso}
      onNavigate={onNavigate}
      actions={actions}
    >
      <h3>☎️ 可选号码</h3>
      <p>
        当前分类：
        <strong>
          {clientState.selectedCategory === "NO_FOUR"
            ? "无4 +888"
            : "有4 +888"}
        </strong>
      </p>
      <p>每页展示 5 个号码，请点击号码查看详情。</p>
    </BotMessage>
  );
}

const packageSalePrice = (packageItem: RentalPackage) =>
  packageItem.basePrice + (packageItem.mode === "UNLIMITED"
    ? packageItem.unlimitedExtraFee * (packageItem.durationDays / 30)
    : 0);

export function NumberDetailScene({
  number,
  packages,
  nowIso,
  onPackage,
  onNavigate,
}: any) {
  const actions: InlineAction[] = packages.map((packageItem: RentalPackage) => ({
    label: `${packageItem.name} · ${money(packageSalePrice(packageItem))}`,
    onClick: () => onPackage(packageItem),
  }));
  actions.push({ label: "返回号码列表", scene: "NUMBER_LIST" });
  return (
    <BotMessage
      nowIso={nowIso}
      onNavigate={onNavigate}
      actions={actions}
    >
      <h3>📲 号码详情</h3>
      <p>🟢 可租</p>
      <div className="tg-phone-number">{number.phoneNumber}</div>
      <p><strong>套餐与价格：</strong></p>
      <p>价格由套餐配置统一计算，请选择可用套餐。</p>
      <p>请选择租用套餐：</p>
    </BotMessage>
  );
}

function RentalConfirmScene({
  number,
  packageItem,
  nowIso,
  onConfirm,
  onNavigate,
}: any) {
  const extra =
    packageItem.mode === "UNLIMITED"
      ? packageItem.unlimitedExtraFee * (packageItem.durationDays / 30)
      : 0;
  return (
    <BotMessage
      nowIso={nowIso}
      onNavigate={onNavigate}
      actions={[
        {
          label: "✅ 确认创建订单",
          tone: "accent",
          onClick: onConfirm,
        },
        { label: "🔄 更换套餐", scene: "NUMBER_DETAIL" },
        { label: "❌ 取消", scene: "HOME", tone: "danger" },
      ]}
    >
      <h3>⚠️ 确认租赁信息</h3>
      <p>租赁号码：<strong>{number.phoneNumber}</strong></p>
      <p>套餐类型：{packageItem.name}</p>
      <p>租赁时长：{packageItem.durationDays}天</p>
      <p>
        可收码次数：
        {packageItem.mode === "UNLIMITED"
          ? "不限次数"
          : `${packageItem.includedUsageCount}次`}
      </p>
      <p>应付金额：<strong>{money(packageItem.basePrice + extra)}</strong></p>
      <div className="tg-info-box">
        只有成功收到有效 Telegram 验证码后才扣减次数。租赁期间号码不会分配给其他用户。
      </div>
    </BotMessage>
  );
}

function OrderPendingScene({
  order,
  number,
  balance,
  nowIso,
  refreshing,
  onCancel,
  onRefresh,
  onNavigate,
}: any) {
  const remaining = getRemainingSeconds(order.expiresAt, nowIso);
  const pending = order.rentalStatus === "PENDING_PAYMENT" && remaining > 0;
  const actions: InlineAction[] = pending
    ? [
        { label: "🎟 使用优惠码", scene: "COUPON" },
        { label: "转账支付", scene: "TRANSFER_PAYMENT" },
        { label: "OkPay支付", scene: "OKPAY_PAYMENT" },
        { label: "余额支付", scene: "BALANCE_PAYMENT" },
        { label: "模拟支付成功", scene: "MOCK_PAYMENT" },
        { label: "取消订单", onClick: onCancel, tone: "danger" },
        {
          label: refreshing ? "正在刷新订单…" : "🔄 刷新订单",
          onClick: refreshing ? undefined : onRefresh,
        },
      ]
    : [{ label: "重新选择号码", scene: "NUMBER_CATEGORY" }];
  return (
    <BotMessage
      nowIso={nowIso}
      onNavigate={onNavigate}
      actions={actions}
    >
      <h3>{pending ? "⏳ 待支付订单" : "⌛ 订单已失效"}</h3>
      <p>订单号：<strong>{order.orderNo}</strong></p>
      <p>租赁项目：{number?.phoneNumber}</p>
      <p>租用时长：{order.durationDays}天</p>
      <p>套餐类型：{order.packageNameSnapshot}</p>
      <p>应付金额：<strong>{money(order.payableAmount)}</strong></p>
      <p>订单状态：{pending ? "待支付" : "已过期或取消"}</p>
      <p>您当前余额：{money(balance)}</p>
      {pending && (
        <div className="tg-countdown">
          <span>订单剩余时间</span>
          <strong>{countdownLabel(remaining)}</strong>
        </div>
      )}
    </BotMessage>
  );
}

function CouponScene({
  order,
  code,
  setCode,
  nowIso,
  onApply,
  onNavigate,
}: any) {
  return (
    <BotMessage
      nowIso={nowIso}
      onNavigate={onNavigate}
      actions={[
        { label: "✅ 使用优惠码", onClick: onApply, tone: "accent" },
        { label: "返回订单", scene: "ORDER_PENDING" },
      ]}
    >
      <h3>🎟 使用优惠码</h3>
      <p>订单原价：{money(order.originalAmount + order.extraAmount)}</p>
      <label className="tg-input-label">
        <span>请输入优惠码</span>
        <input
          value={code}
          onChange={(event) => setCode(event.target.value)}
          placeholder="例如 QTDAY10"
        />
      </label>
      <p className="tg-hint">演示有效优惠码：QTDAY10，固定减免 10U。</p>
    </BotMessage>
  );
}

function BalancePaymentScene({
  order,
  balance,
  nowIso,
  loading,
  frozen,
  onPay,
  onNavigate,
}: any) {
  const enough = balance >= order.payableAmount;
  return (
    <BotMessage
      nowIso={nowIso}
      onNavigate={onNavigate}
      actions={
        frozen
          ? [
              { label: "账户已冻结", disabled: true },
              { label: "返回订单", scene: "ORDER_PENDING" },
            ]
          : enough
          ? [
              {
                label: loading ? "处理中…" : `确认支付 ${money(order.payableAmount)}`,
                onClick: loading ? undefined : onPay,
                tone: "accent",
              },
              { label: "返回订单", scene: "ORDER_PENDING" },
            ]
          : [
              { label: "💰 立即充值", scene: "RECHARGE", tone: "accent" },
              { label: "返回订单", scene: "ORDER_PENDING" },
            ]
      }
    >
      <h3>{enough ? "💰 确认余额支付" : "❌ 余额不足"}</h3>
      <p>当前余额：{money(balance)}</p>
      <p>应付金额：{money(order.payableAmount)}</p>
      {frozen && <p className="tg-frozen-notice">账户已冻结，请联系客服</p>}
      {!enough && (
        <p>还需充值：<strong>{money(order.payableAmount - balance)}</strong></p>
      )}
      {enough && <p>确定使用余额支付 {money(order.payableAmount)} 吗？</p>}
      {loading && <div className="tg-loading-line"><i />支付处理中，请稍候…</div>}
    </BotMessage>
  );
}

function TransferPaymentScene({
  order,
  nowIso,
  loading,
  onPay,
  onCopy,
  onNavigate,
}: any) {
  return (
    <BotMessage
      nowIso={nowIso}
      onNavigate={onNavigate}
      actions={[
        { label: "复制地址", onClick: () => onCopy("TQ7DAYXXXXXXXXXXXXXXX888") },
        { label: "复制金额", onClick: () => onCopy(String(order.payableAmount)) },
        { label: "我已完成转账", onClick: () => onNavigate("ORDER_PENDING", "已完成转账") },
        {
          label: loading ? "正在查询链上交易…" : "模拟到账",
          onClick: loading ? undefined : onPay,
          tone: "accent",
        },
        { label: "返回订单", scene: "ORDER_PENDING" },
      ]}
    >
      <h3>💳 USDT转账支付</h3>
      <p>订单号：{order.orderNo}</p>
      <p>应付金额：<strong>{order.payableAmount.toFixed(2)} USDT</strong></p>
      <p>网络：TRON TRC20</p>
      <div className="tg-address">TQ7DAYXXXXXXXXXXXXXXX888</div>
      <p>请严格按照订单金额转账，到账后将自动开通。</p>
      {loading && <div className="tg-loading-line"><i />正在查询链上交易…</div>}
    </BotMessage>
  );
}

function OkPayScene({
  order,
  nowIso,
  loading,
  onPay,
  onNavigate,
}: any) {
  return (
    <BotMessage
      nowIso={nowIso}
      onNavigate={onNavigate}
      actions={[
        {
          label: loading ? "正在确认OkPay付款…" : "模拟OkPay支付完成",
          onClick: loading ? undefined : onPay,
          tone: "accent",
        },
        { label: "返回订单", scene: "ORDER_PENDING" },
      ]}
    >
      <h3>🟣 OkPay支付</h3>
      <p>订单号：{order.orderNo}</p>
      <p>应付金额：<strong>{money(order.payableAmount)}</strong></p>
      <div className="tg-info-box">
        这是内部演示页面，不会跳转或调用真实 OkPay。
      </div>
      {loading && <div className="tg-loading-line"><i />正在确认模拟付款…</div>}
    </BotMessage>
  );
}

function PaymentSuccessScene({
  rental,
  number,
  nowIso,
  onNavigate,
}: any) {
  return (
    <BotMessage
      nowIso={nowIso}
      onNavigate={onNavigate}
      actions={[
        { label: "获取验证码", scene: "CODE_CONFIRM", tone: "accent" },
        { label: "📲 查看号码", scene: "RENTAL_DETAIL" },
        { label: "🔄 续租号码", scene: "RENEWAL" },
        ...(rental.packageMode === "LIMITED"
          ? [{ label: "♾ 升级无限次", scene: "UPGRADE_UNLIMITED" }]
          : []),
        { label: "📋 使用记录", scene: "USAGE_RECORDS" },
        { label: "🏠 返回首页", scene: "HOME" },
      ]}
    >
      <h3>🎉 号码租赁成功</h3>
      <p>租赁号码：<strong>{number.phoneNumber}</strong></p>
      <p>套餐类型：{rental.packageNameSnapshot}</p>
      <p>租赁开始时间：{rental.startedAt.slice(0, 16).replace("T", " ")}</p>
      <p>租赁到期时间：{rental.endsAt.slice(0, 16).replace("T", " ")}</p>
      <p>
        可收码次数：
        {rental.totalUsageCount == null ? "不限次数" : `${rental.totalUsageCount}次`}
      </p>
      <p>已使用次数：{rental.usedUsageCount}次</p>
      <p>租赁状态：<strong>使用中</strong></p>
    </BotMessage>
  );
}

function MyNumbersScene({
  rentals,
  businessState,
  nowIso,
  onSelect,
  onNavigate,
}: any) {
  const actions: InlineAction[] = rentals.map((rental: any) => {
    const number = businessState.numbers.find(
      (item: any) => item.id === rental.numberId,
    );
    return {
      label: `📲 ${number?.phoneNumber || "号码已删除"} · ${
        rental.rentalStatus === "QUOTA_USED" ? "次数用完" : "使用中"
      }`,
      onClick: () => onSelect(rental),
    };
  });
  actions.push({ label: "💎 租用新号码", scene: "NUMBER_CATEGORY" });
  actions.push({ label: "🏠 返回首页", scene: "HOME" });
  return (
    <BotMessage nowIso={nowIso} onNavigate={onNavigate} actions={actions}>
      <h3>📲 我的号码</h3>
      {rentals.length ? (
        <p>您当前有 {rentals.length} 个有效租赁，请选择号码查看详情。</p>
      ) : (
        <p>您当前还没有租赁号码，可以先选择一个号码体验完整流程。</p>
      )}
    </BotMessage>
  );
}

export function RentalDetailScene({
  rental,
  number,
  nowIso,
  onNavigate,
}: any) {
  const remaining =
    rental.totalUsageCount == null
      ? null
      : Math.max(0, rental.totalUsageCount - rental.usedUsageCount);
  return (
    <BotMessage
      nowIso={nowIso}
      onNavigate={onNavigate}
      actions={[
        { label: "获取验证码", scene: "CODE_CONFIRM", tone: "accent" },
        { label: "🔄 续租", scene: "RENEWAL" },
        ...(rental.packageMode === "LIMITED"
          ? [{ label: "♾ 升级无限次", scene: "UPGRADE_UNLIMITED" }]
          : []),
        { label: "📋 使用记录", scene: "USAGE_RECORDS" },
        { label: "返回我的号码", scene: "MY_NUMBERS" },
      ]}
    >
      <h3>📲 我的号码</h3>
      <div className="tg-phone-number">{number?.phoneNumber}</div>
      <p>
        状态：
        <strong>
          {rental.rentalStatus === "QUOTA_USED" ? "次数已用完" : "使用中"}
        </strong>
      </p>
      <p>套餐：{rental.packageNameSnapshot}</p>
      <p>到期时间：{dateLabel(rental.endsAt)}</p>
      <p>剩余时间：{rentalRemainingLabel(rental.endsAt, nowIso)}</p>
      {remaining == null ? (
        <>
          <p>收码次数：不限次数</p>
          <p>已成功收码：{rental.usedUsageCount}次</p>
          <div className="tg-info-box">
            请勿频繁获取验证码，异常请求可能会被临时限制。
          </div>
        </>
      ) : (
        <>
          <p>总收码次数：{rental.totalUsageCount}次</p>
          <p>已使用：{rental.usedUsageCount}次</p>
          <p>剩余：<strong>{remaining}次</strong></p>
        </>
      )}
    </BotMessage>
  );
}

export function CodeConfirmScene({
  rental,
  number,
  nowIso,
  onStart,
  onNavigate,
}: any) {
  const remaining =
    rental.totalUsageCount == null
      ? null
      : Math.max(0, rental.totalUsageCount - rental.usedUsageCount);
  const exhausted = remaining === 0;
  return (
    <BotMessage
      nowIso={nowIso}
      onNavigate={onNavigate}
      actions={
        exhausted
          ? [
              { label: "➕ 购买次数", scene: "RENEWAL" },
              { label: "♾ 升级无限次", scene: "UPGRADE_UNLIMITED" },
              { label: "🔄 续租", scene: "RENEWAL" },
              { label: "返回我的号码", scene: "RENTAL_DETAIL" },
            ]
          : [
              { label: "获取验证码", onClick: onStart, tone: "accent" },
              { label: "❌ 取消", scene: "RENTAL_DETAIL" },
            ]
      }
    >
      <h3>{exhausted ? "⚠️ 当前套餐收码次数已用完" : "📩 获取Telegram验证码"}</h3>
      <p>号码：{number?.phoneNumber}</p>
      {exhausted ? (
        <p>号码仍在您的租赁期限内，但无法继续接收验证码。</p>
      ) : (
        <>
          <p>
            {remaining == null
              ? "当前为无限次套餐，本次不会扣减次数。"
              : "本次成功收到验证码后，将扣减1次收码额度。"}
          </p>
          {remaining != null && <p>当前剩余次数：{remaining}次</p>}
        </>
      )}
    </BotMessage>
  );
}

export function CodeWaitingScene({
  number,
  order,
  nowIso,
  onRefresh,
  onNavigate,
}: {
  number?: VerificationNumber;
  order: VerificationCodeOrder;
  nowIso: string;
  onRefresh: () => void;
  onNavigate: SceneNavigation;
}) {
  const statusLabel = order.status === "PROCESSING"
    ? "后台处理中"
    : "待后台处理";
  const remaining = getRemainingSeconds(order.expiresAt, nowIso);
  return (
    <BotMessage
      nowIso={nowIso}
      onNavigate={onNavigate}
      actions={[
        { label: "刷新进度", onClick: onRefresh, tone: "accent" },
        { label: "返回租赁详情", scene: "RENTAL_DETAIL" },
      ]}
    >
      <h3>📡 验证码申请已提交</h3>
      <p>号码：{number?.phoneNumber}</p>
      <p>申请单号：<strong>{order.requestNo}</strong></p>
      <div className="tg-code-waiting">
        <i />
        <strong>{statusLabel}</strong>
        <span>剩余时间：{countdownLabel(remaining)}</span>
      </div>
    </BotMessage>
  );
}

export function CodeSuccessScene({
  rental,
  number,
  code,
  nowIso,
  receivedAt,
  onCopy,
  onAgain,
  onNavigate,
}: {
  rental: VerificationRental;
  number?: VerificationNumber;
  code: string;
  nowIso: string;
  receivedAt: string | null;
  onCopy: (value: string) => void;
  onAgain: () => void;
  onNavigate: SceneNavigation;
}) {
  const remaining =
    rental.totalUsageCount == null
      ? null
      : Math.max(0, rental.totalUsageCount - rental.usedUsageCount);
  return (
    <BotMessage
      nowIso={nowIso}
      onNavigate={onNavigate}
      actions={[
        { label: "复制验证码", onClick: () => onCopy(code), tone: "accent" },
        { label: "获取验证码", onClick: onAgain },
        { label: "查看使用记录", scene: "USAGE_RECORDS" },
        { label: "返回我的号码", scene: "RENTAL_DETAIL" },
      ]}
    >
      <h3>✅ 已收到Telegram验证码</h3>
      <p>号码：{number?.phoneNumber}</p>
      <div className="tg-verification-code">{code}</div>
      <p>请勿将验证码泄露给任何人。</p>
      <p>接收时间：{dateLabel(receivedAt)}</p>
      {remaining == null ? (
        <p>当前为无限次套餐，累计使用 {rental.usedUsageCount} 次。</p>
      ) : (
        <>
          <p>本次已扣减1次。</p>
          <p>剩余收码次数：{remaining}次。</p>
        </>
      )}
    </BotMessage>
  );
}

export function CodeFailedScene({
  order,
  nowIso,
  onRetry,
  onNavigate,
}: {
  order: Pick<VerificationCodeOrder, "requestNo" | "status" | "failureReason">;
  nowIso: string;
  onRetry: () => void;
  onNavigate: SceneNavigation;
}) {
  const expired = order.status === "EXPIRED";
  return (
    <BotMessage
      nowIso={nowIso}
      onNavigate={onNavigate}
      actions={[
        { label: "重新获取", onClick: onRetry, tone: "accent" },
        { label: "返回租赁详情", scene: "RENTAL_DETAIL" },
      ]}
    >
      <h3>{expired ? "⌛ 验证码申请已超时" : "⚠️ 验证码获取失败"}</h3>
      <p>申请单号：<strong>{order.requestNo}</strong></p>
      {!expired && order.failureReason && <p>失败原因：{order.failureReason}</p>}
      <div className="tg-code-failed">本次未扣次数</div>
    </BotMessage>
  );
}

export function RenewalScene({
  rental,
  number,
  packages,
  nowIso,
  onRenew,
  onNavigate,
}: any) {
  const renewalPackages = packages.filter(
    (packageItem: RentalPackage) => packageItem.mode === rental.packageMode,
  );
  return (
    <BotMessage
      nowIso={nowIso}
      onNavigate={onNavigate}
      actions={[
        ...renewalPackages.map((packageItem: RentalPackage) => ({
          label: `${packageItem.name} · ${money(packageSalePrice(packageItem))}`,
          onClick: () => onRenew(packageItem.durationDays),
        })),
        { label: "返回号码详情", scene: "RENTAL_DETAIL" as const },
      ]}
    >
      <h3>🔄 续租号码</h3>
      <p>当前号码：{number.phoneNumber}</p>
      <p>当前到期时间：{dateLabel(rental.endsAt)}</p>
      <p>请选择续租套餐：</p>
      {rental.packageMode === "LIMITED" && (
        <div className="tg-info-box">
          支付成功后，系统按照所选套餐增加对应租期和收码额度。
        </div>
      )}
    </BotMessage>
  );
}

export function UpgradeScene({
  rental,
  number,
  packages,
  nowIso,
  onUpgrade,
  onNavigate,
}: any) {
  const remainingDays = Math.max(
    1,
    Math.ceil((Date.parse(rental.endsAt) - Date.parse(nowIso)) / 86_400_000),
  );
  const upgradePackage = packages.find(
    (packageItem: RentalPackage) =>
      packageItem.mode === "UNLIMITED" &&
      packageItem.durationDays === rental.durationDays,
  );
  const price = upgradePackage
    ? upgradePackage.unlimitedExtraFee * Math.ceil(remainingDays / 30)
    : null;
  return (
    <BotMessage
      nowIso={nowIso}
      onNavigate={onNavigate}
      actions={[
        ...(price === null ? [] : [
          { label: `确认升级 · ${money(price)}`, onClick: onUpgrade, tone: "accent" as const },
        ]),
        { label: "返回号码详情", scene: "RENTAL_DETAIL" as const },
      ]}
    >
      <h3>♾ 升级无限次</h3>
      <p>当前号码：{number.phoneNumber}</p>
      <p>剩余租期：{remainingDays}天</p>
      {price === null ? (
        <p>当前号码暂无可用的无限次升级套餐。</p>
      ) : (
        <>
          <p>升级补差价：<strong>{money(price)}</strong></p>
          <p>支付成功后，当前租期内接收验证码不再扣减次数。</p>
        </>
      )}
    </BotMessage>
  );
}

function MyOrdersScene({
  orders,
  businessState,
  nowIso,
  onSelect,
  onNavigate,
}: any) {
  const actions: InlineAction[] = [...orders]
    .sort((a: any, b: any) => b.createdAt.localeCompare(a.createdAt))
    .map((order: any) => {
      const number = businessState.numbers.find(
        (item: any) => item.id === order.numberId,
      );
      return {
        label: `${order.paymentStatus === "PAID" ? "✅" : order.rentalStatus === "PENDING_PAYMENT" ? "⏳" : "▫️"} ${number?.phoneNumber} · ${order.rentalStatus === "PENDING_PAYMENT" ? "待支付" : order.paymentStatus === "PAID" ? "已支付" : "已关闭"}`,
        onClick: () => onSelect(order),
      };
    });
  actions.push({ label: "🏠 返回首页", scene: "HOME" });
  return (
    <BotMessage nowIso={nowIso} onNavigate={onNavigate} actions={actions}>
      <h3>📋 我的订单</h3>
      <p>{orders.length ? `共找到 ${orders.length} 笔订单。` : "暂无订单记录。"}</p>
    </BotMessage>
  );
}

function UsageRecordsScene({
  records,
  businessState,
  nowIso,
  onNavigate,
}: any) {
  return (
    <BotMessage
      nowIso={nowIso}
      onNavigate={onNavigate}
      actions={[
        { label: "返回我的号码", scene: "MY_NUMBERS" },
        { label: "🏠 返回首页", scene: "HOME" },
      ]}
    >
      <h3>🔍 使用记录</h3>
      {records.length ? (
        <div className="tg-record-list">
          {[...records].reverse().map((record: any) => {
            const number = businessState.numbers.find(
              (item: any) => item.id === record.numberId,
            );
            return (
              <div key={record.id}>
                <strong>{number?.phoneNumber}</strong>
                <span>Telegram验证码 · {dateLabel(record.receivedAt)}</span>
                <small>{record.deducted ? "已扣减1次" : "无限次套餐"}</small>
              </div>
            );
          })}
        </div>
      ) : (
        <p>当前还没有成功接收验证码的记录。</p>
      )}
    </BotMessage>
  );
}

function PlaceholderScene({
  scene,
  nowIso,
  onNavigate,
}: {
  scene: string;
  nowIso: string;
  onNavigate: (scene: string, label: string) => void;
}) {
  return (
    <BotMessage
      nowIso={nowIso}
      onNavigate={onNavigate}
      actions={[
        { label: "💎 进入号码租赁", scene: "NUMBER_CATEGORY" },
        { label: "🏠 返回首页", scene: "HOME" },
      ]}
    >
      <h3>{sceneTitles[scene] || "功能演示"}</h3>
      <p>请选择下方操作继续体验。</p>
    </BotMessage>
  );
}

export default function TelegramClientPrototype({
  businessState,
  setBusinessState,
  clientState,
  setClientState,
  nowIso,
  onReturnAdmin,
}: ClientProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [keyboardOpen, setKeyboardOpen] = useState(true);
  const [toast, setToast] = useState("");
  const [couponCode, setCouponCode] = useState("");
  const [loading, setLoading] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);

  const navigate = (scene: string, label: string) => {
    setClientState((current) => navigateClientScene(current, scene, label));
  };
  const selectedNumber = businessState.numbers.find(
    (item: any) => item.id === clientState.selectedNumberId,
  );
  const selectedPackage = businessState.packages.find(
    (item: any) => item.id === clientState.selectedPackageId,
  );
  const activeOrder = businessState.rentals.find(
    (item: any) => item.id === clientState.activeOrderId,
  );
  const activeRental = businessState.rentals.find(
    (item: any) => item.id === clientState.activeRentalId,
  );
  const activeCodeOrder = (
    businessState.verificationCodeOrders as VerificationCodeOrder[] | undefined
  )?.find(
    (item) => item.id === clientState.activeCodeOrderId,
  );
  const currentUser = getUserById(businessState, clientState.userId);
  const userDetail = getUserDetail(businessState, clientState.userId);
  const personalDetail = userDetail
    ? {
        ...userDetail,
        rechargeOrders: businessState.rechargeOrders
          .filter((item: any) => item.userId === clientState.userId)
          .map((item: any) => ({ ...item })),
      }
    : null;
  const balance = currentUser?.balance ?? 0;
  const ownedRentals = businessState.rentals.filter(
    (item: any) =>
      item.userName === "telegram_demo" &&
      item.orderKind === "INITIAL" &&
      ["ACTIVE", "QUOTA_USED"].includes(item.rentalStatus),
  );
  const clientOrders = businessState.rentals.filter(
    (item: any) => item.userName === "telegram_demo",
  );
  const activeRechargeOrder = businessState.rechargeOrders.find(
    (item: any) => item.id === clientState.activeRechargeOrderId,
  );
  const applicablePackages = selectedNumber
    ? getApplicablePackages(businessState.packages, selectedNumber.id)
    : [];

  const selectCategory = (category: string, label: string) => {
    setClientState((current: any) => ({
      ...current,
      selectedCategory: category,
      numberPage: 1,
      scene: "NUMBER_LIST",
      lastUserMessage: label,
    }));
  };

  const selectNumber = (number: any) => {
    if (number.status !== "AVAILABLE") {
      setToast("该号码正在租赁中，暂时无法选择");
      return;
    }
    setClientState((current: any) => ({
      ...current,
      selectedNumberId: number.id,
      selectedPackageId: null,
      scene: "NUMBER_DETAIL",
      lastUserMessage: number.phoneNumber,
    }));
  };

  const selectPackage = (packageItem: any) => {
    setClientState((current: any) => ({
      ...current,
      selectedPackageId: packageItem.id,
      scene: "RENTAL_CONFIRM",
      lastUserMessage: packageItem.name,
    }));
  };

  const confirmOrder = () => {
    try {
      const result = createPendingOrder(
        businessState,
        clientState,
        selectedNumber.id,
        selectedPackage.id,
        nowIso,
      );
      setBusinessState(result.business);
      setClientState({
        ...result.client,
        lastUserMessage: "✅ 确认创建订单",
      });
    } catch (error: any) {
      setToast(error.message);
    }
  };

  const cancelOrder = () => {
    try {
      setBusinessState(
        cancelClientOrder(
          businessState,
          activeOrder.id,
          "用户在客户端取消",
          nowIso,
        ),
      );
      setClientState((current: any) => ({
        ...current,
        activeOrderId: null,
        scene: "HOME",
        lastUserMessage: "取消订单",
      }));
      setToast("订单已取消，号码已释放");
    } catch (error: any) {
      setToast(error.message);
    }
  };

  const applyCoupon = () => {
    try {
      const next = applyClientCoupon(
        businessState,
        activeOrder.id,
        couponCode,
      );
      setBusinessState(next);
      setClientState((current: any) => ({
        ...current,
        appliedCoupon: "QTDAY10",
        scene: "ORDER_PENDING",
        lastUserMessage: "使用优惠码 QTDAY10",
      }));
      setToast("优惠码使用成功，已减免10U");
    } catch (error: any) {
      setToast(error.message);
    }
  };

  const createRecharge = (amount: number) => {
    try {
      const result = createClientRechargeOrder(
        businessState,
        clientState,
        amount,
        nowIso,
      );
      setBusinessState(result.business);
      setClientState({
        ...result.client,
        lastUserMessage: `充值 ${amount}U`,
      });
      if (!result.created) setToast("已恢复尚未完成的充值订单");
    } catch (error: any) {
      setToast(error.message);
    }
  };

  const refreshRecharge = () => {
    try {
      const result = expireClientRechargeOrders(
        businessState,
        clientState,
        nowIso,
      );
      setBusinessState(result.business);
      setClientState(result.client);
      setToast(result.order.status === "PENDING" ? "暂未检测到到账" : "订单状态已更新");
    } catch (error: any) {
      setToast(error.message);
    }
  };

  const simulateRecharge = () => {
    if (!activeRechargeOrder) return;
    const mockHash = `mock-${activeRechargeOrder.rechargeNo.toLowerCase()}`;
    try {
      setBusinessState((current: any) =>
        settleClientRechargeOrder(
          current,
          clientState,
          activeRechargeOrder.payableAmount,
          mockHash,
          nowIso,
        ).business
      );
      setClientState((current) => ({
        ...current,
        scene: "RECHARGE_RESULT",
        lastUserMessage: "模拟到账",
      }));
      setToast("已提交模拟到账处理");
    } catch (error: any) {
      setToast(error.message);
    }
  };

  const cancelRecharge = () => {
    try {
      const result = cancelClientRechargeOrder(
        businessState,
        clientState,
        nowIso,
      );
      setBusinessState(result.business);
      setClientState(result.client);
      setToast("充值订单已取消");
    } catch (error: any) {
      setToast(error.message);
    }
  };

  const completePayment = async (method: string, delay: number) => {
    if (!activeOrder || loading) return;
    setLoading(method);
    await new Promise((resolve) => window.setTimeout(resolve, delay));
    try {
      const result = completeClientPayment(
        businessState,
        clientState,
        activeOrder.id,
        method,
        nowIso,
      );
      setBusinessState(result.business);
      setClientState({
        ...result.client,
        lastUserMessage: "模拟支付成功",
      });
      setToast("模拟支付成功，号码租赁已开通");
    } catch (error: any) {
      setToast(error.message);
    } finally {
      setLoading("");
    }
  };

  const copyValue = (value: string) => {
    void navigator.clipboard?.writeText(value);
    setToast("已复制到剪贴板");
  };

  const copyVerificationCode = (value: string) => {
    void navigator.clipboard?.writeText(value);
    setToast("验证码已复制");
  };

  const refreshOrder = async () => {
    if (loading) return;
    setLoading("REFRESH");
    await new Promise((resolve) => window.setTimeout(resolve, 800));
    setLoading("");
    setToast("订单状态已更新");
  };

  const selectOwnedRental = (rental: any) => {
    setClientState((current: any) => ({
      ...current,
      activeRentalId: rental.id,
      scene: "RENTAL_DETAIL",
      lastUserMessage: businessState.numbers.find(
        (item: any) => item.id === rental.numberId,
      )?.phoneNumber,
    }));
  };

  const selectClientOrder = (order: any) => {
    if (order.rentalStatus === "PENDING_PAYMENT") {
      setClientState((current: any) => ({
        ...current,
        activeOrderId: order.id,
        activeRentalId: order.targetRentalId || null,
        scene: "ORDER_PENDING",
        lastUserMessage: order.orderNo,
      }));
      return;
    }
    const rentalId =
      order.orderKind === "INITIAL" ? order.id : order.targetRentalId;
    if (
      businessState.rentals.some(
        (item: any) =>
          item.id === rentalId &&
          ["ACTIVE", "QUOTA_USED"].includes(item.rentalStatus),
      )
    ) {
      setClientState((current: any) => ({
        ...current,
        activeRentalId: rentalId,
        scene: "RENTAL_DETAIL",
        lastUserMessage: order.orderNo,
      }));
    } else {
      setToast("该订单已关闭");
    }
  };

  const startReceivingCode = () => {
    if (!activeRental || loading) return;
    try {
      const result = startClientVerificationCodeRequest(
        businessState,
        clientState,
        activeRental.id,
        nowIso,
      );
      setBusinessState(result.business);
      setClientState({
        ...result.client,
        lastUserMessage: "获取验证码",
      });
    } catch (error: any) {
      setToast(error.message);
    }
  };

  const refreshCodeProgress = () => {
    const synchronized = synchronizeClientVerificationCode(
      businessState,
      clientState,
    );
    if (hasCodeDeliveryChanged(clientState, synchronized)) {
      setClientState(synchronized);
    }
    else setToast("进度已刷新");
  };

  const createRenewal = (durationDays: number) => {
    try {
      const result = createRenewalOrder(
        businessState,
        clientState,
        activeRental.id,
        durationDays,
        nowIso,
      );
      setBusinessState(result.business);
      setClientState({
        ...result.client,
        lastUserMessage: `续租${durationDays}天`,
      });
      setToast("续租订单已创建，请完成模拟支付");
    } catch (error: any) {
      setToast(error.message);
    }
  };

  const createUpgrade = () => {
    try {
      const result = createUpgradeOrder(
        businessState,
        clientState,
        activeRental.id,
        nowIso,
      );
      setBusinessState(result.business);
      setClientState({
        ...result.client,
        lastUserMessage: "升级无限次",
      });
      setToast("升级订单已创建，请完成模拟支付");
    } catch (error: any) {
      setToast(error.message);
    }
  };

  useEffect(() => {
    if (clientState.scene !== "CODE_WAITING") return;
    const synchronized = synchronizeClientVerificationCode(
      businessState,
      clientState,
    );
    if (hasCodeDeliveryChanged(clientState, synchronized)) {
      setClientState(synchronized);
    }
  }, [businessState, clientState, setClientState]);

  useEffect(() => {
    scrollRef.current?.scrollTo({
      top: scrollRef.current.scrollHeight,
      behavior: "smooth",
    });
  }, [clientState.scene, clientState.lastUserMessage]);

  useEffect(() => {
    if (!toast) return;
    const timeout = window.setTimeout(() => setToast(""), 1800);
    return () => window.clearTimeout(timeout);
  }, [toast]);

  return (
    <main className="telegram-prototype">
      <div className="telegram-demo-note">
        <span>内部交互演示</span>
        <strong>Telegram 号码租赁 Bot</strong>
        <p>支付与链上查询为本地演示；验证码申请由后台人工处理。</p>
        <button onClick={onReturnAdmin}>← 返回号码租赁后台</button>
      </div>
      <section className="tg-device" aria-label="Telegram客户端原型">
        <div className="tg-statusbar">
          <span>{timeLabel(nowIso)}</span>
          <div>
            <Signal size={12} />
            <Wifi size={13} />
            <BatteryFull size={16} />
          </div>
        </div>
        <header className="tg-header">
          <button aria-label="返回首页" onClick={() => navigate("HOME", "返回")}>
            <ArrowLeft size={23} />
          </button>
          <div className="tg-bot-avatar"><Bot size={22} /></div>
          <div className="tg-bot-identity">
            <strong>七天号码助手</strong>
            <span>机器人 · @qtdb_number_bot</span>
          </div>
          <button aria-label="搜索"><Search size={20} /></button>
          <div className="tg-more-wrap">
            <button aria-label="更多" onClick={() => setMenuOpen(!menuOpen)}>
              <MoreVertical size={21} />
            </button>
            {menuOpen && (
              <div className="tg-more-menu">
                <button onClick={onReturnAdmin}>返回后台</button>
                <button onClick={() => setMenuOpen(false)}>关闭菜单</button>
              </div>
            )}
          </div>
        </header>

        <div className="tg-chat" ref={scrollRef}>
          <div className="tg-date-chip">7月31日</div>
          {clientState.lastUserMessage && (
            <article className="tg-bubble tg-user-bubble">
              <span>{clientState.lastUserMessage}</span>
              <time>{timeLabel(nowIso)} ✓✓</time>
            </article>
          )}
          {clientState.scene === "HOME" && (
            <HomeScene
              balance={balance}
              nowIso={nowIso}
              onNavigate={navigate}
            />
          )}
          {clientState.scene.startsWith("USERNAME_") && clientState.scene !== "USERNAME_HISTORY" && (
            <TelegramUsernameRental
              businessState={businessState}
              setBusinessState={setBusinessState}
              clientState={clientState}
              setClientState={setClientState}
              nowIso={nowIso}
              onBackHome={() => navigate("HOME", "返回首页")}
            />
          )}
          {[
            "PERSONAL_CENTER",
            "ANONYMOUS_HISTORY",
            "USERNAME_HISTORY",
            "RECHARGE_RECORDS",
            "ACCOUNT_TRANSACTIONS",
          ].includes(clientState.scene) && (
            <PersonalCenterScenes
              scene={clientState.scene}
              detail={personalDetail}
              nowIso={nowIso}
              page={clientState.recordPage}
              onPage={(recordPage: number) =>
                setClientState((current) => ({ ...current, recordPage }))
              }
              onNavigate={navigate}
            />
          )}
          {clientState.scene === "RULES" && (
            <RulesScene nowIso={nowIso} onNavigate={navigate} />
          )}
          {clientState.scene === "SUPPORT" && (
            <SupportScene
              nowIso={nowIso}
              onNavigate={navigate}
              onToast={setToast}
            />
          )}
          {clientState.scene === "NUMBER_CATEGORY" && (
            <NumberCategoryScene
              businessState={businessState}
              nowIso={nowIso}
              onCategory={selectCategory}
              onNavigate={navigate}
            />
          )}
          {clientState.scene === "NUMBER_LIST" && (
            <NumberListScene
              businessState={businessState}
              clientState={clientState}
              nowIso={nowIso}
              onSelect={selectNumber}
              onPage={(numberPage: number) =>
                setClientState((current: any) => ({
                  ...current,
                  numberPage,
                }))
              }
              onNavigate={navigate}
            />
          )}
          {clientState.scene === "NUMBER_DETAIL" && selectedNumber && (
            <NumberDetailScene
              number={selectedNumber}
              packages={applicablePackages}
              nowIso={nowIso}
              onPackage={selectPackage}
              onNavigate={navigate}
            />
          )}
          {clientState.scene === "RENTAL_CONFIRM" &&
            selectedNumber &&
            selectedPackage && (
              <RentalConfirmScene
                number={selectedNumber}
                packageItem={selectedPackage}
                nowIso={nowIso}
                onConfirm={confirmOrder}
                onNavigate={navigate}
              />
            )}
          {clientState.scene === "ORDER_PENDING" && activeOrder && (
            <OrderPendingScene
              order={activeOrder}
              number={businessState.numbers.find(
                (item: any) => item.id === activeOrder.numberId,
              )}
              balance={balance}
              nowIso={nowIso}
              onCancel={cancelOrder}
              onRefresh={refreshOrder}
              onNavigate={navigate}
            />
          )}
          {clientState.scene === "COUPON" && activeOrder && (
            <CouponScene
              order={activeOrder}
              code={couponCode}
              setCode={setCouponCode}
              nowIso={nowIso}
              onApply={applyCoupon}
              onNavigate={navigate}
            />
          )}
          {clientState.scene === "COUPON" && !activeOrder && (
            <PlaceholderScene
              scene="COUPON"
              nowIso={nowIso}
              onNavigate={navigate}
            />
          )}
          {clientState.scene === "RECHARGE" && (
            <RechargeAmountScene
              balance={balance}
              frozen={currentUser?.status === "FROZEN"}
              settings={businessState.rechargeSettings}
              onCreate={createRecharge}
              onBack={() => navigate(
                clientState.rechargeReturnScene,
                clientState.rechargeReturnScene === "ORDER_PENDING"
                  ? "返回订单"
                  : "返回个人中心",
              )}
            />
          )}
          {clientState.scene === "RECHARGE_ORDER" && activeRechargeOrder && (
            <RechargeOrderScene
              order={activeRechargeOrder}
              settings={businessState.rechargeSettings}
              nowIso={nowIso}
              onCopyAddress={copyValue}
              onCopyAmount={copyValue}
              onRefresh={refreshRecharge}
              onSimulate={simulateRecharge}
              onCancel={cancelRecharge}
              onBack={() => navigate(
                clientState.rechargeReturnScene,
                clientState.rechargeReturnScene === "ORDER_PENDING"
                  ? "返回订单"
                  : "返回个人中心",
              )}
            />
          )}
          {clientState.scene === "RECHARGE_RESULT" && activeRechargeOrder && (
            <RechargeResultScene
              order={activeRechargeOrder}
              balance={balance}
              onViewRecords={() => navigate("RECHARGE_RECORDS", "查看充值记录")}
              returnLabel={
                clientState.rechargeReturnScene === "ORDER_PENDING"
                  ? "返回订单"
                  : "返回个人中心"
              }
              onReturn={() => navigate(
                clientState.rechargeReturnScene,
                clientState.rechargeReturnScene === "ORDER_PENDING"
                  ? "返回订单"
                  : "返回个人中心",
              )}
            />
          )}
          {["BALANCE_PAYMENT", "BALANCE_INSUFFICIENT"].includes(
            clientState.scene,
          ) &&
            activeOrder && (
              <BalancePaymentScene
                order={activeOrder}
                balance={balance}
                nowIso={nowIso}
                loading={loading === "BALANCE"}
                frozen={currentUser?.status === "FROZEN"}
                onPay={() => completePayment("BALANCE", 1200)}
                onNavigate={navigate}
              />
            )}
          {clientState.scene === "TRANSFER_PAYMENT" && activeOrder && (
            <TransferPaymentScene
              order={activeOrder}
              nowIso={nowIso}
              loading={loading === "TRANSFER"}
              onPay={() => completePayment("TRANSFER", 1500)}
              onCopy={copyVerificationCode}
              onNavigate={navigate}
            />
          )}
          {clientState.scene === "OKPAY_PAYMENT" && activeOrder && (
            <OkPayScene
              order={activeOrder}
              nowIso={nowIso}
              loading={loading === "OKPAY"}
              onPay={() => completePayment("OKPAY", 1200)}
              onNavigate={navigate}
            />
          )}
          {clientState.scene === "MOCK_PAYMENT" && activeOrder && (
            <OkPayScene
              order={activeOrder}
              nowIso={nowIso}
              loading={loading === "OKPAY"}
              onPay={() => completePayment("OKPAY", 900)}
              onNavigate={navigate}
            />
          )}
          {clientState.scene === "PAYMENT_SUCCESS" &&
            activeOrder &&
            activeOrder.rentalStatus === "ACTIVE" && (
              <PaymentSuccessScene
                rental={activeOrder}
                number={businessState.numbers.find(
                  (item: any) => item.id === activeOrder.numberId,
                )}
                nowIso={nowIso}
                onNavigate={navigate}
              />
            )}
          {clientState.scene === "MY_NUMBERS" && (
            <MyNumbersScene
              rentals={ownedRentals}
              businessState={businessState}
              nowIso={nowIso}
              onSelect={selectOwnedRental}
              onNavigate={navigate}
            />
          )}
          {clientState.scene === "RENTAL_DETAIL" && activeRental && (
            <RentalDetailScene
              rental={activeRental}
              number={businessState.numbers.find(
                (item: any) => item.id === activeRental.numberId,
              )}
              nowIso={nowIso}
              onNavigate={navigate}
            />
          )}
          {clientState.scene === "CODE_CONFIRM" && activeRental && (
            <CodeConfirmScene
              rental={activeRental}
              number={businessState.numbers.find(
                (item: any) => item.id === activeRental.numberId,
              )}
              nowIso={nowIso}
              onStart={startReceivingCode}
              onNavigate={navigate}
            />
          )}
          {clientState.scene === "CODE_WAITING" && activeRental && activeCodeOrder && (
            <CodeWaitingScene
              number={businessState.numbers.find(
                (item: any) => item.id === activeRental.numberId,
              )}
              order={activeCodeOrder}
              nowIso={nowIso}
              onRefresh={refreshCodeProgress}
              onNavigate={navigate}
            />
          )}
          {clientState.scene === "CODE_SUCCESS" && activeRental && (
            <CodeSuccessScene
              rental={activeRental}
              number={businessState.numbers.find(
                (item: any) => item.id === activeRental.numberId,
              )}
              code={clientState.lastVerificationCode ?? ""}
              nowIso={nowIso}
              receivedAt={activeCodeOrder?.completedAt ?? null}
              onCopy={copyValue}
              onAgain={() => navigate("CODE_CONFIRM", "获取验证码")}
              onNavigate={navigate}
            />
          )}
          {clientState.scene === "CODE_FAILED" && activeRental && activeCodeOrder && (
            <CodeFailedScene
              order={activeCodeOrder}
              nowIso={nowIso}
              onRetry={startReceivingCode}
              onNavigate={navigate}
            />
          )}
          {clientState.scene === "RENEWAL" && activeRental && (
            <RenewalScene
              rental={activeRental}
              number={businessState.numbers.find(
                (item: any) => item.id === activeRental.numberId,
              )}
              packages={getApplicablePackages(
                businessState.packages,
                activeRental.numberId,
              )}
              nowIso={nowIso}
              onRenew={createRenewal}
              onNavigate={navigate}
            />
          )}
          {clientState.scene === "UPGRADE_UNLIMITED" && activeRental && (
            <UpgradeScene
              rental={activeRental}
              number={businessState.numbers.find(
                (item: any) => item.id === activeRental.numberId,
              )}
              packages={getApplicablePackages(
                businessState.packages,
                activeRental.numberId,
              )}
              nowIso={nowIso}
              onUpgrade={createUpgrade}
              onNavigate={navigate}
            />
          )}
          {clientState.scene === "MY_ORDERS" && (
            <MyOrdersScene
              orders={clientOrders}
              businessState={businessState}
              nowIso={nowIso}
              onSelect={selectClientOrder}
              onNavigate={navigate}
            />
          )}
          {clientState.scene === "USAGE_RECORDS" && (
            <UsageRecordsScene
              records={clientState.usageRecords}
              businessState={businessState}
              nowIso={nowIso}
              onNavigate={navigate}
            />
          )}
          {![
            "HOME",
            "USERNAME_CATEGORY",
            "USERNAME_LIST",
            "USERNAME_DETAIL",
            "USERNAME_CONFIRM",
            "USERNAME_ORDER",
            "USERNAME_PROFILE",
            "USERNAME_WAITING",
            "RULES",
            "SUPPORT",
            "NUMBER_CATEGORY",
            "NUMBER_LIST",
            "NUMBER_DETAIL",
            "RENTAL_CONFIRM",
            "ORDER_PENDING",
            "COUPON",
            "RECHARGE",
            "BALANCE_PAYMENT",
            "BALANCE_INSUFFICIENT",
            "TRANSFER_PAYMENT",
            "OKPAY_PAYMENT",
            "MOCK_PAYMENT",
            "PAYMENT_SUCCESS",
            "MY_NUMBERS",
            "RENTAL_DETAIL",
            "CODE_CONFIRM",
            "CODE_WAITING",
            "CODE_SUCCESS",
            "CODE_FAILED",
            "RENEWAL",
            "UPGRADE_UNLIMITED",
            "MY_ORDERS",
            "USAGE_RECORDS",
            "PERSONAL_CENTER",
            "ANONYMOUS_HISTORY",
            "USERNAME_HISTORY",
            "RECHARGE_RECORDS",
            "ACCOUNT_TRANSACTIONS",
          ].includes(clientState.scene) && (
            <PlaceholderScene
              scene={clientState.scene}
              nowIso={nowIso}
              onNavigate={navigate}
            />
          )}
        </div>

        <div className="tg-composer">
          <button aria-label="附件"><Paperclip size={24} /></button>
          <div>
            <span>输入消息...</span>
          </div>
          <button aria-label="表情"><Smile size={23} /></button>
          <button className="tg-send" aria-label="发送"><Send size={19} /></button>
        </div>

        <div className={`tg-custom-keyboard ${keyboardOpen ? "" : "collapsed"}`}>
          <button
            className="tg-keyboard-toggle"
            onClick={() => setKeyboardOpen(!keyboardOpen)}
            aria-label="切换菜单键盘"
          >
            {keyboardOpen ? <X size={15} /> : <ChevronDown size={16} />}
            {keyboardOpen ? "收起菜单" : "展开菜单"}
          </button>
          {keyboardOpen && (
            <div className="tg-keyboard-grid">
              {customMenu.map(([label, scene], index) => (
                <button
                  key={label}
                  className={index === 0 ? "primary" : ""}
                  onClick={() => navigate(scene, label)}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
        </div>
        {toast && <div className="tg-toast"><Copy size={15} />{toast}</div>}
      </section>
    </main>
  );
}
