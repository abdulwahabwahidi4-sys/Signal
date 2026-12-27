/* AI Trading Pro V8 - Phase 2 candle-based SMC research engine.
   This module is an experimental OHLCV heuristic, not institutional order-flow data. */
(() => {
 "use strict";
 const API="https://fapi.binance.com";
 const $=id=>document.getElementById(id);
 const sleep=ms=>new Promise(r=>setTimeout(r,ms));
 async function get(path){
  const c=new AbortController(),t=setTimeout(()=>c.abort(),10000);
  try{const r=await fetch(API+path,{cache:"no-store",signal:c.signal});if(!r.ok)throw Error("HTTP "+r.status);return r.json()}
  finally{clearTimeout(t)}
 }
 const num=k=>({o:+k[1],h:+k[2],l:+k[3],c:+k[4],v:+k[5],t:+k[0]});
 function pivots(a,left=3,right=3){
  const highs=[],lows=[];
  for(let i=left;i<a.length-right;i++){
   let hi=true,lo=true;
   for(let j=i-left;j<=i+right;j++){if(j===i)continue;if(a[j].h>=a[i].h)hi=false;if(a[j].l<=a[i].l)lo=false}
   if(hi)highs.push({i,p:a[i].h});if(lo)lows.push({i,p:a[i].l});
  }
  return {highs,lows};
 }
 function atr(a,n=14){
  const tr=[];for(let i=1;i<a.length;i++)tr.push(Math.max(a[i].h-a[i].l,Math.abs(a[i].h-a[i-1].c),Math.abs(a[i].l-a[i-1].c)));
  const x=tr.slice(-n);return x.length?x.reduce((s,v)=>s+v,0)/x.length:0;
 }
 function structure(a){
  if(a.length<35)throw Error("کندل ناکافی");
  const p=pivots(a),last=a[a.length-1],prev=a[a.length-2],vol=atr(a);
  const sh=p.highs.at(-1),sl=p.lows.at(-1),priorHigh=p.highs.at(-2),priorLow=p.lows.at(-2);
  let event="بدون شکست معتبر",bias=0;
  if(sh&&last.c>sh.p){bias=1;event=priorLow&&a.slice(priorLow.i+1).some(x=>x.c<priorLow.p)?"BOS صعودی":"شکست سقف (نیازمند تأیید)"}
  else if(sl&&last.c<sl.p){bias=-1;event=priorHigh&&a.slice(priorHigh.i+1).some(x=>x.c>priorHigh.p)?"BOS نزولی":"شکست کف (نیازمند تأیید)"}
  else if(priorHigh&&priorLow){
   const recent=a.slice(-12);
   if(recent.some(x=>x.c>priorHigh.p)&&recent.at(-1).c<priorHigh.p){bias=-1;event="CHoCH احتمالی نزولی"}
   else if(recent.some(x=>x.c<priorLow.p)&&recent.at(-1).c>priorLow.p){bias=1;event="CHoCH احتمالی صعودی"}
  }
  let fvg="یافت نشد",fvgDir=0;
  for(let i=a.length-2;i>=2;i--){
   const older=a[i-2],newer=a[i];
   if(newer.l>older.h){fvg="FVG صعودی";fvgDir=1;break}
   if(newer.h<older.l){fvg="FVG نزولی";fvgDir=-1;break}
  }
  let ob="یافت نشد",obDir=0;
  if(bias!==0){
   for(let i=a.length-3;i>=Math.max(0,a.length-18);i--){
    const k=a[i],after=a.slice(i+1,Math.min(i+4,a.length));
    if(bias===1&&k.c<k.o&&after.some(x=>x.c>k.h)){ob="ناحیه تقاضای احتمالی";obDir=1;break}
    if(bias===-1&&k.c>k.o&&after.some(x=>x.c<k.l)){ob="ناحیه عرضه احتمالی";obDir=-1;break}
   }
  }
  const eq=(levels)=>levels.length>1&&Math.abs(levels.at(-1).p-levels.at(-2).p)<=Math.max(vol*.18,last.c*.0015);
  const eqh=eq(p.highs.slice(-4)),eql=eq(p.lows.slice(-4));
  const liquidity=eqh&&eql?"EQH و EQL":eqh?"EQH / نقدینگی بالای سقف‌ها":eql?"EQL / نقدینگی زیر کف‌ها":sh&&sl?"آخرین Swing High/Low":"سطح واضح یافت نشد";
  const stopHunt=!!((sh&&last.h>sh.p&&last.c<sh.p)||(sl&&last.l<sl.p&&last.c>sl.p));
  return {event,bias,fvg,fvgDir,ob,obDir,liquidity,stopHunt,atr:vol,lastClose:last.c};
 }
 function render(items){
  $("smc-rows").innerHTML=items.map(x=>`<tr><td>${x.symbol}</td><td>${x.s.event}</td><td>${x.s.fvg}</td><td>${x.s.ob}</td><td>${x.s.liquidity}</td><td class="${x.s.stopHunt?"wait":""}">${x.s.stopHunt?"احتمال شکار نقدینگی":"تشخیص نشد"}</td></tr>`).join("")||'<tr><td colspan="6">داده ساختاری موجود نیست.</td></tr>';
 }
 async function run(){
  const status=$("smc-status");if(!status)return;
  status.textContent="دریافت کندل‌های 15M و تحلیل ساختار ۱۰ قرارداد پرحجم...";
  $("smc-rows").innerHTML='<tr><td colspan="6">در حال بررسی...</td></tr>';
  try{
   const [info,ticks]=await Promise.all([get("/fapi/v1/exchangeInfo"),get("/fapi/v1/ticker/24hr")]);
   const active=new Set(info.symbols.filter(s=>s.status==="TRADING"&&s.contractType==="PERPETUAL"&&s.quoteAsset==="USDT").map(s=>s.symbol));
   const top=ticks.filter(t=>active.has(t.symbol)&&+t.quoteVolume>0).sort((a,b)=>+b.quoteVolume-+a.quoteVolume).slice(0,10);
   const out=[];let idx=0;
   const workers=Array.from({length:2},async()=>{while(idx<top.length){const t=top[idx++];try{
    const raw=await get(`/fapi/v1/klines?symbol=${t.symbol}&interval=15m&limit=100`);
    out.push({symbol:t.symbol,s:structure(raw.slice(0,-1).map(num))});
   }catch(e){out.push({symbol:t.symbol,s:{event:"خطای داده",fvg:"—",ob:"—",liquidity:"—",stopHunt:false}})}await sleep(100)}});
   await Promise.all(workers);render(out);
   status.textContent=`تحلیل ساختاری ${out.length} قرارداد پرحجم تکمیل شد. این نتایج آزمایشی‌اند و هنوز وارد امتیاز نهایی LONG/SHORT/WAIT نشده‌اند.`;
  }catch(e){status.textContent="موتور ساختار اجرا نشد: "+e.message;$("smc-rows").innerHTML='<tr><td colspan="6">داده دریافت نشد.</td></tr>'}
 }
 const runButton=$("run");
 if(runButton)runButton.addEventListener("click",()=>{setTimeout(run,700)});
 const engineObserver=new MutationObserver(()=>{
  const el=$("engines");if(!el)return;
  const map=[
   ["08 SMC & ICT Engine","فعال آزمایشی: ساختار کندلی محدود؛ ICT کامل نیست"],
   ["09 Order Block (OB)","فعال آزمایشی: ناحیه احتمالی بر اساس کندل"],
   ["13 Fair Value Gap (FVG)","فعال آزمایشی: FVG کندلی"],
   ["15 BOS & CHoCH","فعال آزمایشی: شکست Swing/تغییر ساختار احتمالی"],
   ["16 Liquidity Mapping","فعال آزمایشی: Swing و EQH/EQL"],
   ["24 Stop Hunt Detector","فعال آزمایشی: عبور سایه و بازگشت کندل"]
  ];
  for(const node of el.querySelectorAll(".engine"))for(const [name,label] of map)if(node.textContent.includes(name)){const b=node.querySelector(".status");if(b)b.textContent=label}
 });
 const target=$("engines");if(target){engineObserver.observe(target,{childList:true,subtree:true});for(const node of target.querySelectorAll(".engine"))for(const [name,label] of [
  ["08 SMC & ICT Engine","فعال آزمایشی: ساختار کندلی محدود؛ ICT کامل نیست"],
  ["09 Order Block (OB)","فعال آزمایشی: ناحیه احتمالی بر اساس کندل"],
  ["13 Fair Value Gap (FVG)","فعال آزمایشی: FVG کندلی"],
  ["15 BOS & CHoCH","فعال آزمایشی: شکست Swing/تغییر ساختار احتمالی"],
  ["16 Liquidity Mapping","فعال آزمایشی: Swing و EQH/EQL"],
  ["24 Stop Hunt Detector","فعال آزمایشی: عبور سایه و بازگشت کندل"]
 ])if(node.textContent.includes(name)){const b=node.querySelector(".status");if(b)b.textContent=label}}
})();