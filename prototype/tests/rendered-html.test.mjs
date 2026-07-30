import assert from "node:assert/strict";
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
  assert.match(html, /号码池管理/);
  assert.match(html, /套餐管理/);
  assert.match(html, /租赁管理/);
  assert.match(html, /可租号码/);
  assert.match(html, /最近租赁/);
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
});
