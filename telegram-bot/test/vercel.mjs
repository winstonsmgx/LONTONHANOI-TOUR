// Offline test of the Vercel entry point: fake Upstash REST API + fake Telegram.
Object.assign(process.env,{BOT_TOKEN:"T",WEBHOOK_SECRET:"sec",BOT_USERNAME:"LontonBot",KV_REST_API_URL:"https://redis.test",KV_REST_API_TOKEN:"R"});
const db=new Map(),calls=[];let id=100,locks=0;const wait=ms=>new Promise(r=>setTimeout(r,ms));
globalThis.fetch=async(url,init)=>{const b=JSON.parse(init.body);
  if(url==="https://redis.test"){await wait(2);const[c,k,...a]=b;let result=null;
    if(c==="GET")result=db.get(k)??null;else if(c==="SET"){if(a.includes("NX")&&db.has(k))result=null;else{if(a.includes("NX"))locks++;db.set(k,a[0]);result="OK";}}
    else if(c==="DEL")result=db.delete(k)?1:0;else if(c==="EVAL"){if(db.get(b[3])===b[4]){db.delete(b[3]);result=1;}else result=0;}
    return Response.json({result});}
  await wait(5);const m=url.split("/").pop();calls.push([m,b]);return Response.json({ok:true,result:m==="setWebhook"?true:{message_id:++id}});};
const {GET,POST}=await import("../../api/bot/[action].mjs");
const O="https://site.example/api/bot/",assert=(c,m)=>{if(!c){console.error("FAIL",m);process.exitCode=1}else console.log("ok",m)};
const post=(p,b,h={})=>POST(new Request(O+p,{method:"POST",headers:h,body:JSON.stringify(b)}));
const st={la:21.03,lo:105.85,f:2};
const j=await(await post("push",{v:1,l:"en",t:"Test",st:"08:00",s:["A","B","C","D","E"].map(n=>({...st,n}))})).json();assert(/start=\w{10}$/.test(j.chat),"push");
assert((await(await GET(new Request(O+"p"))).text()).includes("LontonHanoi"),"push page");
assert((await post("tg",{})).status===403,"webhook needs secret");
let u=1;const hook=x=>post("tg",{update_id:u++,...x},{"x-telegram-bot-api-secret-token":"sec"});
await hook({message:{chat:{id:7},text:"/start "+j.code}});
const cb=d=>hook({callback_query:{id:d,data:d,message:{chat:{id:7},message_id:1}}});
await Promise.all([cb("d:0"),cb("d:1"),cb("s:2"),cb("d:3")]);
assert(JSON.stringify(JSON.parse(db.get("lonton:c:7:state")).mark)==="[1,1,2,1,0]","four simultaneous taps all kept");
assert(!db.has("lonton:c:7:lock")&&locks===5,"locks released");
const s=await GET(new Request(O+"setup?key=sec"));assert((await s.text()).includes("Webhook set"),"setup");
assert(calls.find(c=>c[0]==="setWebhook")[1].url===O+"tg","webhook address");
