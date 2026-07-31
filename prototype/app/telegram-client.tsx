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
import { useEffect, useRef, useState } from "react";

type ClientProps = {
  businessState: any;
  setBusinessState: (value: any) => void;
  clientState: any;
  setClientState: (value: any) => void;
  nowIso: string;
  onReturnAdmin: () => void;
};

type InlineAction = {
  label: string;
  scene?: string;
  tone?: "accent" | "danger";
  onClick?: () => void;
};

const customMenu = [
  ["💎 号码租赁", "NUMBER_CATEGORY"],
  ["👤 我的号码", "MY_NUMBERS"],
  ["📋 我的订单", "MY_ORDERS"],
  ["🎟 优惠码", "COUPON"],
  ["💰 余额充值", "RECHARGE"],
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

function InlineKeyboard({
  actions,
  onNavigate,
}: {
  actions: InlineAction[];
  onNavigate: (scene: string, label: string) => void;
}) {
  return (
    <div className="tg-inline-keyboard">
      {actions.map((action) => (
        <button
          key={action.label}
          className={action.tone ? `tone-${action.tone}` : ""}
          onClick={() =>
            action.onClick?.() ||
            (action.scene && onNavigate(action.scene, action.label))
          }
        >
          {action.label}
        </button>
      ))}
    </div>
  );
}

function BotMessage({
  children,
  actions,
  nowIso,
  onNavigate,
}: {
  children: React.ReactNode;
  actions?: InlineAction[];
  nowIso: string;
  onNavigate: (scene: string, label: string) => void;
}) {
  return (
    <div className="tg-message-group">
      <article className="tg-bubble tg-bot-bubble">
        <div className="tg-message-copy">{children}</div>
        <time>{timeLabel(nowIso)}</time>
      </article>
      {actions && (
        <InlineKeyboard actions={actions} onNavigate={onNavigate} />
      )}
    </div>
  );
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
        { label: "👤 我的号码", scene: "MY_NUMBERS" },
        { label: "📋 我的订单", scene: "MY_ORDERS" },
        { label: "💰 余额充值", scene: "RECHARGE" },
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
  clientState,
  setClientState,
  nowIso,
  onReturnAdmin,
}: ClientProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [keyboardOpen, setKeyboardOpen] = useState(true);
  const [toast, setToast] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);

  const navigate = (scene: string, label: string) => {
    setClientState((current: any) => ({
      ...current,
      scene,
      lastUserMessage: label,
    }));
  };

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
        <p>全部支付、链上查询与验证码均为本地 Mock 数据。</p>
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
              balance={clientState.balance}
              nowIso={nowIso}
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
          {!["HOME", "RULES", "SUPPORT"].includes(clientState.scene) && (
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
