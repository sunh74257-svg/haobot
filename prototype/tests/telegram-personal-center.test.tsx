import assert from "node:assert/strict";
import test from "node:test";
import type { ReactElement, ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { BotMessage, InlineKeyboard } from "../app/telegram-chat-ui";
import {
  PersonalCenterScene,
  PersonalCenterScenes,
} from "../app/telegram-personal-center";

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
