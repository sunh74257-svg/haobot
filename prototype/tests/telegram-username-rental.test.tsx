import assert from "node:assert/strict";
/* eslint-disable @typescript-eslint/no-explicit-any */
import test from "node:test";
import React, { useState } from "react";
import TestRenderer, { act } from "react-test-renderer";
import TelegramUsernameRental from "../app/telegram-username-rental";
import { createPrototypeState } from "../app/prototype-state.mjs";
import { createTelegramClientState } from "../app/telegram-client-state.mjs";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT=true;
const text=(n:TestRenderer.ReactTestInstance):string=>n.children.map(c=>typeof c==="string"?c:text(c)).join("");
const click=async(root:TestRenderer.ReactTestInstance,label:string)=>{const b=root.findAllByType("button").find(n=>text(n)===label);assert.ok(b,`missing ${label}`);await act(async()=>b.props.onClick())};

test("customer pays then submits a channel profile before administrators bind it",async()=>{
 let business=createPrototypeState(); let client={...createTelegramClientState(),scene:"USERNAME_CATEGORY"};
 function Harness(){const [b,setB]=useState(business);const [c,setC]=useState(client);return <TelegramUsernameRental businessState={b} setBusinessState={(next:any)=>setB((cur:any)=>{business=typeof next==="function"?next(cur):next;return business})} clientState={c} setClientState={(next:any)=>setC((cur:any)=>{client=typeof next==="function"?next(cur):next;return client})} nowIso={b.now} onBackHome={()=>{}}/>}
 let renderer!:TestRenderer.ReactTestRenderer;await act(async()=>{renderer=TestRenderer.create(<Harness/>)});
 assert.match(text(renderer.root),/四字用户名/);await click(renderer.root,"四字用户名");await click(renderer.root,"@app0");await click(renderer.root,"30天 · 700.00U");await click(renderer.root,"确认下单");await click(renderer.root,"余额支付 700.00U");
 assert.equal(business.usernameRentalOrders.at(-1)?.status,"WAITING_PROFILE");assert.match(text(renderer.root),/30分钟内提交/);
 const set=(label:string,value:any)=>{const el=renderer.root.findByProps({"aria-label":label});return act(async()=>el.props.onChange({target:{value,checked:value}}))};
 await set("目标类型","CHANNEL");await set("频道或群组名称","演示频道");await set("链接或 Chat ID","@demo_channel");await set("已添加指定管理员",true);await click(renderer.root,"提交绑定资料");
 assert.equal(business.usernameRentalOrders.at(-1)?.status,"WAITING_BIND");assert.match(text(renderer.root),/等待管理员绑定/);
});
