import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import type { ReactElement, ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { BotMessage, InlineKeyboard } from "../app/telegram-chat-ui";
import {
  PersonalCenterScene,
  PersonalCenterScenes,
} from "../app/telegram-personal-center";
import * as TelegramClientScenes from "../app/telegram-client";

const nowIso = "2026-07-30T08:25:40Z";

const detail = {
  user: {
    userName: "telegram_demo",
    userId: "TG88800001",
    status: "ACTIVE",
    balance: 25,
  },
  activeRentalCount: 1,
  assetPurchases: [],
  rechargeRecords: [],
  rechargeOrders: [],
  accountTransactions: [],
};

function clickAction(
  botMessage: ReturnType<typeof PersonalCenterScene>,
  label: string,
) {
  assert.equal(botMessage.type, BotMessage);
  const keyboard = InlineKeyboard({
    actions: botMessage.props.actions ?? [],
    onNavigate: botMessage.props.onNavigate,
  });
  const buttons = (Array.isArray(keyboard.props.children)
    ? keyboard.props.children
    : [keyboard.props.children]) as Array<ReactElement<{
      children: ReactNode;
      onClick: () => void;
    }>>;
  const button = buttons.find((item) => item.props.children === label);
  assert.ok(button, `missing action: ${label}`);
  button.props.onClick();
}

test("personal-center history action invokes navigation", () => {
  const navigations: Array<[string, string]> = [];
  const scene = PersonalCenterScene({
    detail,
    nowIso,
    onNavigate: (target, label) => navigations.push([target, label]),
  });

  clickAction(scene, "匿名号码历史");

  assert.deepEqual(navigations, [["ANONYMOUS_HISTORY", "匿名号码历史"]]);
});

test("missing personal-center user renders an error and can return home", () => {
  const navigations: Array<[string, string]> = [];
  const scene = PersonalCenterScenes({
    scene: "PERSONAL_CENTER",
    detail: null,
    nowIso,
    page: 1,
    onPage: () => {},
    onNavigate: (target, label) => navigations.push([target, label]),
  });

  assert.ok(scene);
  const botMessage = scene.type === BotMessage
    ? scene
    : scene.type(scene.props);
  assert.match(renderToStaticMarkup(scene), /无法加载个人中心/);
  clickAction(botMessage, "🏠 返回首页");
  assert.deepEqual(navigations, [["HOME", "🏠 返回首页"]]);
});

test("recharge history renders pending and successful recharge orders", () => {
  const scene = PersonalCenterScenes({
    scene: "RECHARGE_RECORDS",
    detail: {
      ...detail,
      rechargeOrders: [
        {
          id: 2,
          rechargeNo: "GYRECH-PENDING",
          payableAmount: 100.01,
          receivedAmount: null,
          status: "PENDING",
          network: "TRC20",
          txHash: null,
          createdAt: nowIso,
        },
        {
          id: 3,
          rechargeNo: "GYRECH-SUCCESS",
          payableAmount: 200.02,
          receivedAmount: 200.02,
          status: "SUCCESS",
          network: "TRC20",
          txHash: "0x1234567890abcdef",
          createdAt: nowIso,
        },
      ],
    },
    nowIso,
    page: 1,
    onPage: () => {},
    onNavigate: () => {},
  });

  const markup = renderToStaticMarkup(scene);
  assert.match(markup, /GYRECH-PENDING/);
  assert.match(markup, /待到账/);
  assert.match(markup, /GYRECH-SUCCESS/);
  assert.match(markup, /200\.02U/);
  assert.match(markup, /0x123456…abcdef/);
});

function telegramClientScene(name: string) {
  const scene = (TelegramClientScenes as Record<string, unknown>)[name];
  assert.equal(typeof scene, "function", `${name} must be exported for rendering`);
  return scene as (props: any) => ReactElement;
}

test("manual-code entry and confirmation use the 获取验证码 action label", () => {
  const RentalDetailScene = telegramClientScene("RentalDetailScene");
  const CodeConfirmScene = telegramClientScene("CodeConfirmScene");
  const rental = {
    totalUsageCount: 2,
    usedUsageCount: 0,
    rentalStatus: "ACTIVE",
    packageMode: "LIMITED",
    packageNameSnapshot: "30天/2次",
    endsAt: "2026-08-30T08:25:40Z",
  };
  const number = { phoneNumber: "+888 0000 0001" };

  const detail = renderToStaticMarkup(RentalDetailScene({
    rental,
    number,
    nowIso,
    onNavigate: () => {},
  }));
  const confirm = renderToStaticMarkup(CodeConfirmScene({
    rental,
    number,
    nowIso,
    onStart: () => {},
    onNavigate: () => {},
  }));

  assert.match(detail, />获取验证码</);
  assert.doesNotMatch(detail, /接收验证码/);
  assert.match(confirm, />获取验证码</);
  assert.doesNotMatch(confirm, /开始接收/);
});

test("pending and processing waiting scenes show request status and real countdown", () => {
  const CodeWaitingScene = telegramClientScene("CodeWaitingScene");
  const baseProps = {
    number: { phoneNumber: "+888 0000 0001" },
    nowIso,
    onRefresh: () => {},
    onNavigate: () => {},
  };
  const pending = renderToStaticMarkup(CodeWaitingScene({
    ...baseProps,
    order: {
      requestNo: "GYCODE-PENDING-001",
      status: "PENDING",
      expiresAt: "2026-07-30T08:26:40Z",
    },
  }));
  const processing = renderToStaticMarkup(CodeWaitingScene({
    ...baseProps,
    order: {
      requestNo: "GYCODE-PROCESSING-002",
      status: "PROCESSING",
      expiresAt: "2026-07-30T08:27:10Z",
    },
  }));

  assert.match(pending, /GYCODE-PENDING-001/);
  assert.match(pending, /待后台处理/);
  assert.match(pending, /01:00/);
  assert.match(pending, />刷新进度</);
  assert.match(pending, />返回租赁详情</);
  assert.match(processing, /GYCODE-PROCESSING-002/);
  assert.match(processing, /后台处理中/);
  assert.match(processing, /01:30/);
});

test("completed scene renders the full verification code", () => {
  const CodeSuccessScene = telegramClientScene("CodeSuccessScene");
  const markup = renderToStaticMarkup(CodeSuccessScene({
    rental: {
      totalUsageCount: 2,
      usedUsageCount: 1,
      packageMode: "LIMITED",
    },
    number: { phoneNumber: "+888 0000 0001" },
    code: "68392",
    nowIso,
    onCopy: () => {},
    onAgain: () => {},
    onNavigate: () => {},
  }));

  assert.match(markup, /68392/);
});

test("failed scene explains no deduction and offers retry", () => {
  const CodeFailedScene = telegramClientScene("CodeFailedScene");
  const markup = renderToStaticMarkup(CodeFailedScene({
    order: {
      requestNo: "GYCODE-FAILED-003",
      status: "FAILED",
      failureReason: "未收到短信",
    },
    nowIso,
    onRetry: () => {},
    onNavigate: () => {},
  }));

  assert.match(markup, /本次未扣次数/);
  assert.match(markup, /未收到短信/);
  assert.match(markup, />重新获取</);
  assert.match(markup, />返回租赁详情</);
});

test("code request handler has no timer or hard-coded automatic code path", () => {
  const source = readFileSync(
    new URL("../app/telegram-client.tsx", import.meta.url),
    "utf8",
  );
  const handler = source.slice(
    source.indexOf("const startReceivingCode"),
    source.indexOf("const createRenewal"),
  );

  assert.ok(handler.length > 0, "startReceivingCode handler must exist");
  assert.doesNotMatch(handler, /setTimeout/);
  assert.doesNotMatch(handler, /68392/);
});
