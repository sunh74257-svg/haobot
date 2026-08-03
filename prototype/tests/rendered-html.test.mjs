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

test("resource management exposes number and package tabs", async () => {
  const source = await readFile(
    new URL("../app/rental-admin.tsx", import.meta.url),
    "utf8",
  );

  assert.match(source, /<span>号码池<\/span>/);
  assert.match(source, /<span>套餐配置<\/span>/);
  assert.match(source, /type ResourceTab = "numbers" \| "packages"/);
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
  assert.doesNotMatch(html, /href="\/bot"/);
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
    "模拟充值100U",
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

test("telegram client exposes a complete personal center", async () => {
  const clientSource = await readFile(
    new URL("../app/telegram-client.tsx", import.meta.url),
    "utf8",
  );
  const profileSource = await readFile(
    new URL("../app/telegram-personal-center.tsx", import.meta.url),
    "utf8",
  );

  assert.match(clientSource, /个人中心/);
  for (const label of [
    "匿名号码历史",
    "用户名购买历史",
    "充值记录",
    "账变记录",
  ]) {
    assert.match(profileSource, new RegExp(label));
  }
  assert.match(profileSource, /暂无.*记录/);
  assert.match(profileSource, /返回个人中心/);
});

test("admin exposes a unified user center", async () => {
  const shell = await readFile(
    new URL("../app/rental-admin.tsx", import.meta.url),
    "utf8",
  );
  const users = await readFile(
    new URL("../app/user-admin.tsx", import.meta.url),
    "utf8",
  );

  assert.match(shell, /用户中心/);
  for (const label of [
    "用户总数",
    "账户余额合计",
    "今日充值",
    "冻结账户",
    "查看详情",
    "调整余额",
    "资产历史",
    "租赁订单",
  ]) {
    assert.match(users, new RegExp(label));
  }
  assert.match(users, /调整原因/);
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
