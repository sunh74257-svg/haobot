import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import React, { type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import TestRenderer, { act } from "react-test-renderer";

import { createPrototypeState } from "../app/prototype-state.mjs";
import { BotMessage, InlineKeyboard } from "../app/telegram-chat-ui";
import {
  PersonalCenterScene,
  PersonalCenterScenes,
} from "../app/telegram-personal-center";
import TelegramClientPrototype, * as TelegramClientScenes from
  "../app/telegram-client";
import { createTelegramClientState } from "../app/telegram-client-state.mjs";
import {
  claimVerificationCodeOrder,
  completeVerificationCodeOrder,
} from "../app/verification-code-order-state.mjs";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean })
  .IS_REACT_ACT_ENVIRONMENT = true;

const nowIso = "2026-07-30T08:25:40Z";
type TelegramClientTestState = React.ComponentProps<
  typeof TelegramClientPrototype
>["clientState"];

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
  return scene as (props: Record<string, unknown>) => ReactElement;
}

function textContent(node: TestRenderer.ReactTestInstance): string {
  return node.children.map((child) =>
    typeof child === "string" ? child : textContent(child)
  ).join("");
}

function findButtonByText(
  root: TestRenderer.ReactTestInstance,
  label: string,
) {
  const button = root.findAllByType("button").find(
    (item) => textContent(item) === label,
  );
  assert.ok(button, `missing button: ${label}`);
  return button;
}

function clientForCodeOrder(
  business: ReturnType<typeof createPrototypeState>,
  status: "PENDING" | "COMPLETED",
): TelegramClientTestState {
  const order = business.verificationCodeOrders.find(
    (item) => item.status === status,
  );
  assert.ok(order);
  return {
    ...createTelegramClientState(),
    scene: status === "PENDING" ? "CODE_WAITING" : "CODE_SUCCESS",
    activeRentalId: order.rentalId,
    activeCodeOrderId: order.id,
    ...(status === "COMPLETED"
      ? {
          lastVerificationCode: order.verificationCode,
          usageRecords: [{
            id: 1,
            rentalId: order.rentalId,
            numberId: order.numberId,
            codeOrderId: order.id,
            platform: "Telegram",
            receivedAt: order.completedAt,
            verificationCode: order.verificationCode,
            deducted: true,
            result: "SUCCESS",
          }],
        }
      : {}),
  } as unknown as TelegramClientTestState;
}

function CodeClientHarness({
  initialBusiness,
  initialClient,
  replacementBusiness,
}: {
  initialBusiness: ReturnType<typeof createPrototypeState>;
  initialClient: TelegramClientTestState;
  replacementBusiness?: ReturnType<typeof createPrototypeState>;
}) {
  const [business, setBusiness] = React.useState(initialBusiness);
  const [client, setClient] = React.useState<TelegramClientTestState>(
    initialClient,
  );
  return (
    <>
      <TelegramClientPrototype
        businessState={business}
        setBusinessState={setBusiness}
        clientState={client}
        setClientState={setClient}
        nowIso={nowIso}
        onReturnAdmin={() => {}}
      />
      <output
        data-testid="code-client-state"
        data-client-scene={client.scene}
        data-active-code-order-id={client.activeCodeOrderId}
      />
      {replacementBusiness && (
        <button onClick={() => setBusiness(replacementBusiness)}>
          后台完成订单
        </button>
      )}
    </>
  );
}

function codeClientProbe(root: TestRenderer.ReactTestInstance) {
  return root.findByProps({ "data-testid": "code-client-state" });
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

test("completed scene renders the full code with its stable completion time", () => {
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
    receivedAt: "2026-07-30T08:20:00Z",
    onCopy: () => {},
    onAgain: () => {},
    onNavigate: () => {},
  }));

  assert.match(markup, /68392/);
  assert.match(markup, /2026-07-30 08:20/);
  assert.doesNotMatch(markup, /2026-07-30 08:25/);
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

test("mounted waiting client stays on rental detail after explicit return", async () => {
  const business = createPrototypeState();
  const client = clientForCodeOrder(business, "PENDING");
  const activeCodeOrderId = client.activeCodeOrderId;
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(
      <CodeClientHarness
        initialBusiness={business}
        initialClient={client}
      />,
      { createNodeMock: () => null },
    );
  });

  await act(async () => {
    findButtonByText(renderer.root, "返回租赁详情").props.onClick();
  });

  const probe = codeClientProbe(renderer.root);
  assert.equal(probe.props["data-client-scene"], "RENTAL_DETAIL");
  assert.equal(probe.props["data-active-code-order-id"], activeCodeOrderId);
});

test("mounted completed client stays on usage records after explicit navigation", async () => {
  const business = createPrototypeState();
  const client = clientForCodeOrder(business, "COMPLETED");
  const activeCodeOrderId = client.activeCodeOrderId;
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(
      <CodeClientHarness
        initialBusiness={business}
        initialClient={client}
      />,
      { createNodeMock: () => null },
    );
  });

  await act(async () => {
    findButtonByText(renderer.root, "查看使用记录").props.onClick();
  });

  const probe = codeClientProbe(renderer.root);
  assert.equal(probe.props["data-client-scene"], "USAGE_RECORDS");
  assert.equal(probe.props["data-active-code-order-id"], activeCodeOrderId);
});

test("mounted waiting client automatically receives a completed business result", async () => {
  const business = createPrototypeState();
  const pending = business.verificationCodeOrders.find(
    (item) => item.status === "PENDING",
  );
  assert.ok(pending);
  const rental = business.rentals.find((item) => item.id === pending.rentalId);
  const demoUser = business.users.find((item) => item.userId === "TG88800001");
  assert.ok(rental);
  assert.ok(demoUser);
  rental.userId = demoUser.userId;
  rental.userName = demoUser.userName;
  pending.userId = demoUser.userId;
  pending.userName = demoUser.userName;
  const client = clientForCodeOrder(business, "PENDING");
  const claimed = claimVerificationCodeOrder(
    business,
    pending.id,
    "vast",
    "2026-07-30T08:26:00Z",
  );
  const completed = completeVerificationCodeOrder(
    claimed,
    pending.id,
    "vast",
    "492761",
    "2026-07-30T08:27:00Z",
  );
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(
      <CodeClientHarness
        initialBusiness={business}
        initialClient={client}
        replacementBusiness={completed}
      />,
      { createNodeMock: () => null },
    );
  });

  await act(async () => {
    findButtonByText(renderer.root, "后台完成订单").props.onClick();
  });

  assert.equal(
    codeClientProbe(renderer.root).props["data-client-scene"],
    "CODE_SUCCESS",
  );
  assert.match(textContent(renderer.root), /492761/);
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
