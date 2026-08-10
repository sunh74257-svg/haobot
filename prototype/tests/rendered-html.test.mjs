import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

async function render() {
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("test", `${process.pid}-${Date.now()}`);
  const { default: worker } = await import(workerUrl.href);

  return worker.fetch(
    new Request("http://localhost/", {
      headers: { accept: "text/html" },
    }),
    {
      ASSETS: {
        fetch: async () => new Response("Not found", { status: 404 }),
      },
    },
    {
      waitUntil() {},
      passThroughOnException() {},
    },
  );
}

test("server-renders the focused number-rental admin prototype", async () => {
  const response = await render();
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/i);

  const html = await response.text();
  assert.match(html, /<title>Haobot 号码租赁后台<\/title>/i);
  assert.match(html, /BOT后台控制/);
  assert.match(html, /租赁概览/);
  assert.match(html, /号码资源管理/);
  assert.match(html, /租赁管理/);
  assert.match(html, /可租号码/);
  assert.match(html, /最近租赁/);
  assert.match(html, /恢复演示数据/);
  assert.doesNotMatch(html, /codex-preview|Your site is taking shape|react-loading-skeleton/i);
});

test("keeps the prototype scope limited to rental workflows", async () => {
  const response = await render();
  const html = await response.text();

  assert.doesNotMatch(html, /用户管理/);
  assert.doesNotMatch(html, /优惠码管理/);
  assert.doesNotMatch(html, /余额流水/);
  assert.doesNotMatch(html, /操作日志/);
  assert.doesNotMatch(html, /统计报表/);
  assert.doesNotMatch(html, /<span>号码池管理<\/span>/);
  assert.doesNotMatch(html, /<span>套餐管理<\/span>/);
});

test("resource management exposes number, verification code order, and package tabs", async () => {
  const source = await readFile(
    new URL("../app/rental-admin.tsx", import.meta.url),
    "utf8",
  );

  assert.match(source, /<span>号码池<\/span>/);
  assert.match(source, /<span>收码订单<\/span>/);
  assert.match(source, /<span>套餐配置<\/span>/);
  assert.match(source, /type ResourceTab = "numbers" \| "codeOrders" \| "packages"/);
  assert.ok(
    source.indexOf("<span>号码池</span>") <
      source.indexOf("<span>收码订单</span>") &&
      source.indexOf("<span>收码订单</span>") <
        source.indexOf("<span>套餐配置</span>"),
  );
});

test("prototype UI wires timed synchronization and controlled pagination", async () => {
  const source = await readFile(
    new URL("../app/rental-admin.tsx", import.meta.url),
    "utf8",
  );

  assert.match(source, /synchronizeTimedState/);
  assert.match(source, /getOverviewMetrics/);
  assert.match(source, /pageSize/);
  assert.doesNotMatch(source, />08:20</);
});

test("number pool UI exposes safe category, lock, and import behavior", async () => {
  const source = await readFile(
    new URL("../app/rental-admin.tsx", import.meta.url),
    "utf8",
  );

  assert.match(source, /根据号码自动识别/);
  assert.match(source, />查看订单</);
  assert.match(source, /buildImportedNumbers/);
  assert.match(source, /validateNumberDraft/);
});

test("package UI exposes sortable, inspectable, status-aware number scope", async () => {
  const source = await readFile(
    new URL("../app/rental-admin.tsx", import.meta.url),
    "utf8",
  );

  assert.match(source, /套餐排序/);
  assert.match(source, /筛选号码状态/);
  assert.match(source, /查看号码/);
  assert.match(source, /停用套餐/);
  assert.match(source, /启用套餐/);
});

test("rental UI exposes working filters and explicit admin action risks", async () => {
  const source = await readFile(
    new URL("../app/rental-admin.tsx", import.meta.url),
    "utf8",
  );

  assert.match(source, /filterRentals/);
  assert.match(source, /后台免费调整/);
  assert.match(source, /不自动退款/);
  assert.match(source, /packageNameSnapshot/);
  assert.doesNotMatch(source, /自定义列/);
});

test("admin shell exposes a same-address telegram client entry", async () => {
  const response = await render();
  const html = await response.text();

  assert.match(html, /客户端原型/);
  assert.match(html, /管理员Bot原型/);
  assert.doesNotMatch(html, /href="\/bot"/);
});

test("administrator Bot is a standalone shared-state prototype", async () => {
  const source = await readFile(
    new URL("../app/rental-admin.tsx", import.meta.url),
    "utf8",
  );
  const botSource = await readFile(
    new URL("../app/tg-admin-bot.tsx", import.meta.url),
    "utf8",
  );

  assert.match(source, /TgAdminBotPrototype/);
  assert.match(source, /TELEGRAM_ADMIN/);
  assert.match(botSource, /Haobot 管理员助手/);
  assert.match(botSource, /TG_ADMIN_BOT/);
  assert.match(botSource, /领取处理/);
  assert.match(botSource, /后台查看/);
});

test("decimal recharge prototype exposes the complete client and admin surface", async () => {
  const sourceBundle = await Promise.all([
    "../app/telegram-recharge.tsx",
    "../app/recharge-admin.tsx",
    "../app/user-admin.tsx",
  ].map((path) => readFile(new URL(path, import.meta.url), "utf8"))).then(
    (sources) => sources.join("\n"),
  );

  for (const label of [
    "充值订单",
    "充值配置",
    "复制金额",
    "刷新到账",
    "确认到账",
    "标记异常",
  ]) {
    assert.match(sourceBundle, new RegExp(label));
  }
});

test("recharge order styles keep chain evidence inside a local table scroller", async () => {
  const css = await readFile(
    new URL("../app/globals.css", import.meta.url),
    "utf8",
  );

  assert.match(css, /\.recharge-table-panel table\s*\{[^}]*min-width:\s*1520px/s);
  assert.match(css, /\.chain-value-button\s*\{[^}]*text-overflow:\s*ellipsis/s);
  assert.match(css, /\.table-wrap\s*\{[^}]*overflow-x:\s*auto/s);
  assert.doesNotMatch(css, /\.recharge-table-panel\s*\{[^}]*overflow-x:\s*auto/s);
});

test("global fund filters use a scoped one-row desktop grid", async () => {
  const css = await readFile(
    new URL("../app/globals.css", import.meta.url),
    "utf8",
  );

  assert.match(
    css,
    /\.global-fund-ledger-filter\s*\{[^}]*grid-template-columns:\s*minmax\([^;]+\)\s+\d+px\s+\d+px\s+minmax\([^;]+\)\s+minmax\([^;]+\)\s+auto\s+auto;/s,
  );
});

test("global fund filters use four scoped columns at 1200px", async () => {
  const css = await readFile(
    new URL("../app/globals.css", import.meta.url),
    "utf8",
  );

  assert.match(
    css,
    /@media\s*\(max-width:\s*1200px\)\s*\{\s*\.fund-ledger-filter\s*\{[^}]*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\);[^}]*\}\s*\.global-fund-ledger-filter\s*\{[^}]*grid-template-columns:\s*repeat\(4,\s*minmax\(0,\s*1fr\)\);[^}]*\}\s*\}/s,
  );
  assert.match(
    css,
    /\.fund-ledger-filter\s*\{[^}]*grid-template-columns:\s*repeat\(3,\s*minmax\(0,\s*1fr\)\);/s,
  );
});

test("telegram client provides android chat chrome and custom keyboard", async () => {
  const clientSource = await readFile(
    new URL("../app/telegram-client.tsx", import.meta.url),
    "utf8",
  );
  const css = await readFile(
    new URL("../app/globals.css", import.meta.url),
    "utf8",
  );

  assert.match(clientSource, /七天号码助手/);
  assert.match(clientSource, /@qtdb_number_bot/);
  assert.match(clientSource, /💎 号码租赁/);
  assert.match(clientSource, /👤 我的号码/);
  assert.match(clientSource, /📋 我的订单/);
  assert.match(clientSource, /🏠 返回首页/);
  assert.match(clientSource, /返回后台/);
  assert.match(clientSource, /getUserById\(businessState, clientState\.userId\)/);
  assert.doesNotMatch(clientSource, /clientState\.balance/);
  assert.match(css, /@media \(max-width: 520px\)/);
  assert.match(css, /100dvh/);
});

test("telegram client covers the complete rental lifecycle and mobile guardrails", async () => {
  const clientSource = await readFile(
    new URL("../app/telegram-client.tsx", import.meta.url),
    "utf8",
  );
  const css = await readFile(
    new URL("../app/globals.css", import.meta.url),
    "utf8",
  );

  for (const copy of [
    "QTDAY10",
    "模拟到账",
    "TQ7DAYXXXXXXXXXXXXXXX888",
    "模拟OkPay支付完成",
    "接收验证码",
    "验证码已复制",
    "续租号码",
    "升级无限次",
    "使用记录",
  ]) {
    assert.match(clientSource, new RegExp(copy));
  }
  assert.match(css, /width: 390px/);
  assert.match(css, /overflow-x: hidden/);
});

test("number rows use unified text actions instead of status-specific icons", async () => {
  const source = await readFile(
    new URL("../app/rental-admin.tsx", import.meta.url),
    "utf8",
  );

  assert.match(source, />编辑</);
  assert.match(source, />查看订单</);
  assert.match(source, />强制释放</);
  assert.match(source, /number-enable-control/);
  assert.doesNotMatch(source, /aria-label="编辑号码"><Pencil/);
});
