// Offline test: fake KV + fake Telegram API.
import worker from "../src/worker.js";
import {Room} from "../src/worker.js";
const env={BOT_TOKEN:"T",WEBHOOK_SECRET:"sec",BOT_USERNAME:"LontonBot"};
const rooms=new Map();
const storage=()=>{const m=new Map();return{m,get:async k=>structuredClone(m.get(k)),put:async(k,v)=>{m.set(k,structuredClone(v));},delete:async k=>m.delete(k),deleteAll:async()=>m.clear(),setAlarm:async()=>{}};};
env.ROOM={idFromName:n=>n,get:n=>{if(!rooms.has(n)){const s=storage();rooms.set(n,{s,r:new Room({storage:s},env)});}const x=rooms.get(n);return{fetch:(u,i)=>x.r.fetch(new Request(u,i))};}};
const calls=[];let mid=100;
globalThis.fetch=async(url,init)=>{const m=url.split("/").pop(),b=JSON.parse(init.body);calls.push([m,b]);return new Response(JSON.stringify({ok:true,result:m==="setWebhook"?true:{message_id:++mid}}));};
const req=(path,body,h={})=>worker.fetch(new Request("https://bot.example"+path,{method:body?"POST":"GET",headers:{"content-type":"application/json",...h},body:body?JSON.stringify(body):undefined}),env);
const hook=u=>req("/tg",u,{"x-telegram-bot-api-secret-token":"sec"});
const assert=(c,m)=>{if(!c){console.error("FAIL",m);process.exitCode=1}else console.log("ok",m)};
const snap={v:1,l:"vi",t:"Food tour buổi sáng",st:"08:00",s:[
 {n:"Bánh Cuốn Thanh Vân",ne:"Thanh Vân steamed rice rolls",la:21.0361,lo:105.847,k:"Ăn sáng › Bánh cuốn",p:"~40k–60k/người",m:20,ic:"🥟",tm:"08:00",f:1},
 {n:"Chả rươi <Hòe Nhai>",la:21.0417,lo:105.8473,k:"Món lạ",p:"~80k",m:30,ic:"🦪",tm:"08:29",f:2,lm:700,lmin:9},
 {n:"Bún chả 74 Hàng Quạt",la:21.0335,lo:105.849,m:40,ic:"🍜",tm:"09:30",f:8,lm:2500,lmin:13,lr:true}]};
let r=await req("/push",snap);let j=await r.json();assert(j.code&&j.chat==="https://t.me/LontonBot?start="+j.code,"push returns code");
r=await req("/push",{s:[]});assert(r.status===400,"rejects empty tour");
r=await req("/tg",{},{});assert(r.status===403,"webhook needs secret");
r=await req("/p");assert((await r.text()).includes('fetch("push"'),"push page served");
await hook({message:{chat:{id:1},text:"/start "+j.code}});
assert(calls.some(c=>c[0]==="pinChatMessage"),"pins progress");
assert(calls.some(c=>c[0]==="sendVenue"&&c[1].latitude===21.0361),"sends first venue");
const card=calls.filter(c=>c[0]==="sendMessage").pop();assert(card[1].text.includes("Điểm 1/3")&&card[1].reply_markup.inline_keyboard[0][0].callback_data==="d:0","first stop card");
calls.length=0;
await hook({callback_query:{id:"q",data:"d:0",message:{chat:{id:1},message_id:card[1]?103:0}}});
assert(calls.some(c=>c[0]==="editMessageText"&&c[1].text.includes("Đã xong")),"marks done");
const st2=calls.find(c=>c[0]==="sendMessage");assert(st2&&st2[1].text.includes("Điểm 2/3")&&st2[1].text.includes("&lt;Hòe Nhai&gt;")&&st2[1].text.includes("Đi bộ 700 m · 9 phút"),"next stop escaped with walk leg");
assert(calls.some(c=>c[0]==="editMessageText"&&c[1].text.includes("1/3")),"progress updated");
calls.length=0;
await hook({message:{chat:{id:1},location:{latitude:21.0300,longitude:105.847}}});
assert(calls[0][1].text.includes("Bạn cách"),"distance from location: "+calls[0][1].text);
calls.length=0;
await hook({edited_message:{chat:{id:1},location:{latitude:21.04172,longitude:105.84731}}});
assert(calls[0]&&calls[0][1].text.includes("đã tới"),"arrival note on live location");
calls.length=0;
await hook({edited_message:{chat:{id:1},location:{latitude:21.04172,longitude:105.84731}}});
assert(calls.length===0,"arrival said once");
await hook({message:{chat:{id:1},text:"/lang"}});
calls.length=0;
await hook({callback_query:{id:"q",data:"s:1",message:{chat:{id:1},message_id:999}}});
const st3=calls.find(c=>c[0]==="sendMessage");assert(st3&&st3[1].text.includes("Stop 3/3")&&st3[1].text.includes("Take a ride"),"EN after /lang, skip, ride leg");
calls.length=0;
await hook({callback_query:{id:"q",data:"d:2",message:{chat:{id:1},message_id:1000}}});
assert(calls.some(c=>c[0]==="sendMessage"&&c[1].text.includes("You finished")),"finish message");
const pinEdit=calls.find(c=>c[0]==="editMessageText"&&c[1].text.includes("Fullness"));assert(pinEdit[1].text.includes("Pretty full")||pinEdit[1].text.includes("Comfortably")||pinEdit[1].text.includes("full"),"fullness shown: "+pinEdit[1].text.split("\n")[3]);
calls.length=0;
await hook({message:{chat:{id:1},text:"/list"}});assert(calls[0][1].reply_markup.inline_keyboard.length===4,"list keyboard");
await hook({message:{chat:{id:2},text:"/start nope"}});assert(calls.pop()[1].text.includes("hết hạn"),"expired code");
await hook({message:{chat:{id:1},text:"/end"}});assert(!rooms.get("c:1").s.m.has("state"),"end clears state");
// two people tap at the same moment, and Telegram re-sends an update
r=await req("/push",snap);j=await r.json();await hook({update_id:10,message:{chat:{id:5},text:"/start "+j.code}});
const cb=(id,data)=>hook({update_id:id,callback_query:{id:"q"+id,data,message:{chat:{id:5},message_id:1}}});
await Promise.all([cb(11,"d:0"),cb(12,"s:1"),cb(13,"d:0")]);
assert(JSON.stringify(rooms.get("c:5").s.m.get("state").mark)==="[1,2,0]","simultaneous taps all kept");
await cb(15,"t:2");await cb(14,"t:0");assert(JSON.stringify(rooms.get("c:5").s.m.get("state").mark)==="[0,2,1]","out-of-order taps both kept");
calls.length=0;await cb(12,"s:1");assert(calls.length===0,"re-sent update ignored");
r=await req("/setup?key=sec");assert((await r.text()).includes("Webhook set"),"setup");
r=await req("/setup?key=x");assert(r.status===403,"setup protected");
