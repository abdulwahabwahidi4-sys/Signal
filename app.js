"use strict";
const API="https://fapi.binance.com";
const $=id=>document.getElementById(id);
const set=(id,v)=>$(id).textContent=v;
const fmt=n=>Number(n).toLocaleString("en-US",{maximumFractionDigits:8});
const engineRows=[
["01 Market Scanner","فعال: قراردادهای USDT Perpetual و رتبه‌بندی حجم"],
["02 Multi-Timeframe Engine","فعال مرحله‌ای: 4H / 1H / 15M / 5M"],
["03 Market Regime Engine","مقدماتی: روند/دامنه با EMA و ATR"],
["04 Strategy Selector","مقدماتی: فیلتر هم‌جهتی روند"],
["05 Pump & Dump Detector","مقدماتی: جهش تغییر/حجم؛ نیازمند توسعه"],
["06 Session Intelligence","در دست توسعه"],
["07 Breakout & Reversal Engine","مقدماتی: هنوز تأیید ساختار نقدینگی ندارد"],
["08 SMC & ICT Engine","در دست توسعه"],
["09 Order Block (OB)","در دست توسعه"],
["10 Breaker Block (BB)","در دست توسعه"],
["11 Mitigation Block (MB)","در دست توسعه"],
["12 Rejection Block","در دست توسعه"],
["13 Fair Value Gap (FVG)","در دست توسعه"],
["14 Inversion FVG (IFVG)","در دست توسعه"],
["15 BOS & CHoCH","در دست توسعه"],
["16 Liquidity Mapping","در دست توسعه"],
["17 Power of Three (PO3/AMD)","در دست توسعه"],
["18 Advanced ICT Concepts","در دست توسعه"],
["19 Order Flow Engine","نیازمند داده معاملات تیک/عمق"],
["20 Footprint & Delta","نیازمند داده تخصصی"],
["21 CVD Analysis","نیازمند جریان معاملات تجمیعی"],
["22 Volume Profile (POC/VAH/VAL)","در دست توسعه"],
["23 Liquidity & Whale Intelligence","نیازمند منبع تخصصی بیرونی"],
["24 Stop Hunt Detector","در دست توسعه"],
["25 Market Maker Behavior","در دست توسعه"],
["26 Divergence Engine","در دست توسعه"],
["27 False Signal Filter","مقدماتی: هم‌جهتی تایم‌فریم و فاصله EMA"],
["28 Live News & Event Engine","نیازمند منبع خبری و سرور"],
["29 Tokenomics & Unlocks","نیازمند منبع توکنومیک"],
["30 Correlation Engine","در دست توسعه"],
["31 Entry Quality & Late Entry","فعال مقدماتی: فاصله از EMA و ATR"],
["32 Entry Timing Engine","مقدماتی: تأیید 5M/15M"],
["33 Dynamic Invalidation","مقدماتی: ATR؛ نه ساختار کامل"],
["34 Scenario Engine","مقدماتی: سناریوی روند/عدم معامله"],
["35 Signal Quality Scoring","فعال آزمایشی؛ امتیاز کالیبره نشده"],
["36 Smart Signal Engine","فعال آزمایشی: LONG/SHORT/WAIT"],
["37 No-Trade Intelligence","فعال مقدماتی"],
["38 Signal Expiry","فعال: اعتبار کوتاه‌مدت نمایشی"],
["39 Uncertainty Transparency","فعال: نمایش دلایل و محدودیت‌ها"],
["40 Execution Cost Engine","در دست توسعه؛ کارمزد/اسلیپیج واقعی لازم"],
["41 Position Sizing & Capital Protection","در دست توسعه"],
["42 Anti-Correlation & Portfolio Guard","در دست توسعه"],
["43 Psychological Protection","در دست توسعه"],
["44 Risk & Leverage Advisor","در دست توسعه"],
["45 Drawdown Protection","در دست توسعه"],
["46 Event Blackout","نیازمند منبع اخبار"],
["47 Low-Liquidity Filter","مقدماتی: فیلتر حجم"],
["48 Backtesting Engine","در دست توسعه"],
["49 Walk-Forward Testing","در دست توسعه"],
["50 Out-of-Sample Testing","در دست توسعه"],
["51 Paper Trading","در دست توسعه"],
["52 Forward Testing (Micro-Live)","در دست توسعه"],
["53 Confidence Calibration","در دست توسعه"],
["54 Adaptive Learning","در دست توسعه"],
["55 Performance Analytics","در دست توسعه"],
["56 Strategy Version A/B Testing","در دست توسعه"],
["57 Data Drift Detection","در دست توسعه"],
["58 Explainable AI","فعال پایه: توضیح قواعد امتیاز"],
["59 Advanced Dashboard","فعال پایه"],
["60 Smart Alerts","در دست توسعه"],
["61 Smart Trading Journal","در دست توسعه"],
["62 Regime Shift Alarm","در دست توسعه"],
["63 Multi-Exchange Support & Failover","در دست توسعه"],
["64 Rate Limit & API Health Manager","فعال پایه: کنترل خطا و هم‌زمانی محدود"],
["65 Order Book Snapshot Storage","در دست توسعه"],
["66 Data Integrity Mode","فعال پایه: بررسی کفایت و بسته‌شدن کندل"],
["67 Operational Health & Security","فعال پایه: بدون کلید خصوصی"]
];
$("engines").innerHTML=engineRows.map(([n,s])=>`<div class="engine"><span>${n}</span><b class="status">${s}</b></div>`).join("");
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function getJSON(path){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
 try{const r=await fetch(API+path,{cache:"no-store",signal:controller.signal});if(!r.ok)throw Error(`HTTP ${r.status}`);return await r.json()}
 finally{clearTimeout(timer)}
}
function ema(a,p){if(a.length<p)return NaN;let v=a[0],k=2/(p+1);for(let i=1;i<a.length;i++)v=a[i]*k+v*(1-k);return v}
function rsi(a,p=14){if(a.length<=p)return NaN;let g=0,l=0;for(let i=a.length-p;i<a.length;i++){let d=a[i]-a[i-1];if(d>0)g+=d;else l-=d}if(l===0)return 100;return 100-100/(1+(g/p)/(l/p))}
function atr(klines,p=14){if(klines.length<p+1)return NaN;let tr=[];for(let i=1;i<klines.length;i++){let h=+klines[i][2],l=+klines[i][3],pc=+klines[i-1][4];tr.push(Math.max(h-l,Math.abs(h-pc),Math.abs(l-pc)))}return tr.slice(-p).reduce((a,b)=>a+b,0)/p}
function closed(ks){return ks.slice(0,-1)}
async function analyzeSymbol(t){
 const specs=[["4h",80],["1h",80],["15m",80],["5m",80]];
 const data={};
 for(const [tf,lim] of specs){data[tf]=closed(await getJSON(`/fapi/v1/klines?symbol=${t.symbol}&interval=${tf}&limit=${lim}`));await sleep(80)}
 const closes={};for(const tf of ["4h","1h","15m","5m"]){closes[tf]=data[tf].map(k=>+k[4]);if(closes[tf].length<55)throw Error("کندل ناکافی")}
 const trend={};for(const tf of ["4h","1h","15m","5m"]){const a=closes[tf];trend[tf]=ema(a,20)>ema(a,50)?1:-1}
 const price=+t.lastPrice, e15=ema(closes["15m"],20), a15=atr(data["15m"]), r15=rsi(closes["15m"]);
 const vol=data["15m"].map(k=>+k[5]),vNow=vol.at(-1),vAvg=vol.slice(-21,-1).reduce((a,b)=>a+b,0)/20;
 const aligned=trend["4h"]===trend["1h"]&&trend["1h"]===trend["15m"];
 const micro=trend["5m"]===trend["15m"];
 const late=Number.isFinite(a15)&&Math.abs(price-e15)>Math.max(a15*1.5,price*.008);
 const direction=trend["4h"];
 let score=0;
 score+=trend["4h"]===direction?20:0;score+=trend["1h"]===direction?20:0;score+=trend["15m"]===direction?20:0;
 score+=micro?10:0;score+=vAvg>0&&vNow/vAvg>1.15?10:0;
 score+=direction===1?(r15>48&&r15<72?10:0):(r15<52&&r15>28?10:0);
 score+=Math.abs(+t.priceChangePercent)>0.2?5:0;
 score-=late?25:0;
 score=Math.max(0,Math.min(95,score));
 let reason=[];
 if(!aligned)reason.push("تایم‌فریم‌های 4H/1H/15M هم‌جهت نیستند");
 if(!micro)reason.push("تأیید 5M وجود ندارد");
 if(late)reason.push("ورود احتمالاً دیرهنگام است");
 if(vAvg>0&&vNow/vAvg<.7)reason.push("حجم کندل اخیر ضعیف است");
 if(!reason.length)reason.push("روند چندتایم‌فریمی و فیلترهای مقدماتی هم‌جهت‌اند");
 return {...t,price,score,direction,aligned,micro,late,atr:a15,rsi:r15,volRatio:vAvg>0?vNow/vAvg:0,reason:reason.join("؛ "),valid:aligned&&micro&&!late&&score>=70&&Number.isFinite(a15)&&a15>0};
}
function clearSignal(){
 for(const id of ["symbol","price","direction","entryQuality","sl","tp1","tp2","tp3","rr","expiry","evidence"])set(id,"—");
 set("decision","WAIT");$("decision").className="wait";set("confidence","—");
}
function renderRows(items){
 $("rows").innerHTML=items.slice(0,15).map(x=>`<tr><td>${x.symbol}</td><td>${fmt(x.price)}</td><td class="${+x.priceChangePercent>=0?"up":"down"}">${(+x.priceChangePercent).toFixed(2)}%</td><td class="${x.direction===1?"up":"down"}">${x.direction===1?"صعودی":"نزولی"}</td><td>${x.score}/100</td><td class="${x.valid?"up":"wait"}">${x.valid?"واجد شرایط مقدماتی":"تأیید نشد"}</td></tr>`).join("");
}
function showBest(best){
 const long=best.direction===1,p=best.price,a=best.atr;
 const sl=long?p-1.5*a:p+1.5*a, risk=Math.abs(p-sl);
 const targets=long?[p+risk,p+2*risk,p+3*risk]:[p-risk,p-2*risk,p-3*risk];
 set("decision",long?"LONG":"SHORT");$("decision").className=long?"up":"down";
 set("confidence",`${best.score}/100 · امتیاز فنی`);
 set("symbol",best.symbol);set("price",fmt(p));set("direction",long?"صعودی":"نزولی");
 set("entryQuality","مقدماتی؛ فقط پس از بررسی دستی");
 set("sl",fmt(sl));set("tp1",fmt(targets[0]));set("tp2",fmt(targets[1]));set("tp3",fmt(targets[2]));
 set("rr","1:1 / 1:2 / 1:3 (مدل ATR)");set("expiry","حداکثر 15 دقیقه؛ سپس تحلیل مجدد");
 set("evidence",`دلایل: ${best.reason}. RSI(15M): ${best.rsi.toFixed(1)}؛ نسبت حجم: ${best.volRatio.toFixed(2)} برابر میانگین.`);
 set("summary",`فرصت مقدماتی ${best.symbol} شناسایی شد. این امتیاز احتمال موفقیت نیست؛ ساختار SMC، دفتر سفارش، اخبار و هزینه اجرای واقعی در این نسخه لحاظ نشده‌اند.`);
}
async function analyze(){
 const btn=$("run");btn.disabled=true;clearSignal();
 set("progress","۱/۴ دریافت اطلاعات قراردادها و تیکرهای زنده...");
 $("health").innerHTML="";
 try{
  const [info,tickers]=await Promise.all([getJSON("/fapi/v1/exchangeInfo"),getJSON("/fapi/v1/ticker/24hr")]);
  const active=new Set(info.symbols.filter(s=>s.contractType==="PERPETUAL"&&s.quoteAsset==="USDT"&&s.status==="TRADING").map(s=>s.symbol));
  const all=tickers.filter(t=>active.has(t.symbol)&&Number(t.quoteVolume)>0).sort((a,b)=>Number(b.quoteVolume)-Number(a.quoteVolume));
  if(!all.length)throw Error("فهرست قراردادهای فعال دریافت نشد");
  set("symbolsCount",active.size.toLocaleString("en-US"));set("updated",new Date().toLocaleString("fa-IR"));
  $("connection").textContent="Binance API متصل";
  const sample=all.slice(0,20);
  set("deepCount",sample.length.toString());
  set("progress",`۲/۴ تحلیل چندتایم‌فریم ${sample.length} قرارداد پرحجم؛ لطفاً صفحه را باز نگه دارید...`);
  const results=[];let index=0;
  const workers=Array.from({length:3},async()=>{
   while(index<sample.length){const t=sample[index++];try{results.push(await analyzeSymbol(t))}catch(e){results.push({...t,price:+t.lastPrice,score:0,direction:+t.priceChangePercent>=0?1:-1,valid:false,reason:"داده ناقص یا خطای API"})}}
  });
  await Promise.all(workers);
  results.sort((a,b)=>b.score-a.score);renderRows(results);
  set("progress","۳/۴ کنترل کیفیت داده و رتبه‌بندی فرصت‌ها...");
  const best=results.find(x=>x.valid);
  if(best){showBest(best);set("marketState","فرصت مقدماتی پیدا شد")}
  else{set("marketState","فرصت تأییدشده پیدا نشد");set("summary","هیچ قرارداد از فیلترهای مقدماتی عبور نکرد. برای جلوگیری از سیگنال اجباری، نتیجه WAIT است.")}
  const errors=results.filter(x=>x.reason==="داده ناقص یا خطای API").length;
  $("health").innerHTML=[
   `<li>قراردادهای فعال شناسایی‌شده: ${active.size}</li>`,
   `<li>تحلیل عمیق 4H/1H/15M/5M: ${sample.length} قرارداد پرحجم، نه تمام قراردادها</li>`,
   `<li>موارد دارای خطای داده در نمونه: ${errors}</li>`,
   `<li>منبع قیمت و کندل: Binance USD-M Futures API عمومی</li>`,
   `<li>اخبار، دفتر سفارش تاریخی، Footprint، CVD، داده نهنگ‌ها و توکنومیک در این مرحله وصل نیستند</li>`,
   `<li>امتیاز فنی کالیبره نشده و بک‌تست مستقل هنوز انجام نشده است</li>`
  ].join("");
  set("progress",`۴/۴ تمام شد. ${best?"یک فرصت مقدماتی یافت شد؛ پیش از هر تصمیم بررسی دستی لازم است.":"هیچ فرصت واجد شرایطی یافت نشد؛ WAIT."}`);
 }catch(e){
  $("connection").textContent="اتصال ناموفق";set("marketState","داده در دسترس نیست");
  set("summary","به دلیل خطای دریافت داده، سیگنال صادر نشد: "+e.message);
  set("progress","اینترنت، دسترسی Binance API یا محدودیت منطقه‌ای را بررسی کنید.");
  $("health").innerHTML="<li>دریافت داده ناموفق بود؛ هیچ سیگنالی صادر نشد.</li>";
 }finally{btn.disabled=false}
}
$("run").addEventListener("click",analyze);
if("serviceWorker"in navigator)window.addEventListener("load",()=>navigator.serviceWorker.register("./sw.js").catch(()=>{}));
