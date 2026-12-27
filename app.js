const API="https://fapi.binance.com";
const $=id=>document.getElementById(id);
const engines=[
["Market Scanner","فعال در این نسخه"],["Multi-Timeframe Engine","فعال محدود"],["Market Regime Engine","فعال محدود"],["Strategy Selector","فعال محدود"],["Pump & Dump Detector","فعال محدود"],
["SMC / ICT کامل","در دست توسعه"],["Order Block / FVG / BOS / CHoCH","در دست توسعه"],["Order Flow / Footprint / CVD","نیازمند داده تخصصی"],["Volume Profile","در دست توسعه"],["Whale Intelligence","نیازمند منبع بیرونی"],
["Live News & Event Engine","نیازمند منبع خبری"],["Tokenomics & Unlocks","نیازمند منبع بیرونی"],["Correlation Engine","در دست توسعه"],["Final Signal Engine","فعال پایه"],["Entry Quality / Late Entry","فعال پایه"],
["Execution Cost / Risk Engine","فعال پایه محدود"],["Backtesting / Walk-Forward","در دست توسعه"],["Paper Trading / Journal","در دست توسعه"],["ML / Bayesian / Monte Carlo","در دست توسعه"],["Self-Audit / Data Integrity","فعال پایه محدود"],
["Bybit / OKX Failover","در دست توسعه"],["Alerts / Dashboard / Security","فعال پایه محدود"]
];
$("engines").innerHTML=engines.map(([n,s])=>`<div class="engine"><span>${n}</span><b class="status">${s}</b></div>`).join("");
const fmt=n=>Number(n).toLocaleString("en-US",{maximumFractionDigits:6});
const set=(id,v)=>$(id).textContent=v;
async function getJSON(path){const r=await fetch(API+path,{cache:"no-store"});if(!r.ok)throw Error("HTTP "+r.status);return r.json()}
function scoreTicker(t){
 const change=Number(t.priceChangePercent), qv=Number(t.quoteVolume);
 let score=Math.min(100,Math.abs(change)*5+Math.log10(Math.max(qv,1))*3);
 let dir=change>0.7?"LONG":change<-.7?"SHORT":"WAIT";
 return {...t,change,qv,score,dir};
}
function renderRows(items){$("rows").innerHTML=items.slice(0,25).map(x=>`<tr><td>${x.symbol}</td><td>${fmt(x.lastPrice)}</td><td class="${x.change>=0?"up":"down"}">${x.change.toFixed(2)}%</td><td>${fmt(x.qv)}</td><td class="${x.dir==="LONG"?"up":x.dir==="SHORT"?"down":"wait"}">${x.dir}</td><td>${x.score.toFixed(0)}</td></tr>`).join("")}
async function analyze(){
 const btn=$("run");btn.disabled=true;set("progress","دریافت فهرست قراردادها و داده‌های بازار...");
 try{
  const [info,tickers]=await Promise.all([getJSON("/fapi/v1/exchangeInfo"),getJSON("/fapi/v1/ticker/24hr")]);
  const active=new Set(info.symbols.filter(s=>s.contractType==="PERPETUAL"&&s.quoteAsset==="USDT"&&s.status==="TRADING").map(s=>s.symbol));
  const all=tickers.filter(t=>active.has(t.symbol)).map(scoreTicker).sort((a,b)=>b.qv-a.qv);
  if(!all.length)throw Error("هیچ قرارداد واجد شرایط دریافت نشد.");
  $("connection").textContent="Binance API متصل";
  set("symbolsCount",active.size.toLocaleString("en-US"));
  set("updated",new Date().toLocaleString("fa-IR"));
  renderRows(all);
  set("progress","در حال بررسی کندل‌های تایم‌فریم و فیلتر ورود...");
  // Deep candle check on the 12 most liquid symbols. This is an initial signal model, not full V8.
  const candidates=all.slice(0,12);
  const checked=await Promise.all(candidates.map(async t=>{
    try{
      const [h1,m15]=await Promise.all([
        getJSON(`/fapi/v1/klines?symbol=${t.symbol}&interval=1h&limit=60`),
        getJSON(`/fapi/v1/klines?symbol=${t.symbol}&interval=15m&limit=60`)
      ]);
      const closes=a=>a.slice(0,-1).map(k=>Number(k[4]));
      const ema=(a,p)=>{let v=a[0],k=2/(p+1);for(let i=1;i<a.length;i++)v=a[i]*k+v*(1-k);return v};
      const c1=closes(h1),c15=closes(m15);
      if(c1.length<50||c15.length<20)return {...t,quality:0,reason:"داده ناکافی"};
      const trend1=ema(c1,20)>ema(c1,50)?1:-1;
      const trend15=ema(c15,20)>ema(c15,50)?1:-1;
      const aligned=trend1===trend15 && Math.sign(t.change)===trend1;
      const distance=Math.abs(Number(t.lastPrice)-ema(c15,20))/Number(t.lastPrice)*100;
      const late=distance>1.8;
      const quality=aligned&&!late?Math.min(90,Math.round(45+Math.abs(t.change)*2+Math.log10(Math.max(t.qv,1)))):0;
      return {...t,quality,trend1,trend15,late,reason:!aligned?"تأیید تایم‌فریم کامل نیست":late?"احتمال ورود دیرهنگام":"تأیید روند اولیه"};
    }catch(e){return {...t,quality:0,reason:"خطا یا محدودیت دریافت کندل"}}
  }));
  const best=checked.filter(x=>x.quality>=65).sort((a,b)=>b.quality-a.quality)[0];
  if(best){
    const long=best.trend1===1;
    const p=Number(best.lastPrice),sl=long?p*.99:p*1.01,tp=long?p*1.02:p*.98;
    set("decision",long?"LONG":"SHORT");$("decision").className=long?"up":"down";
    set("confidence",best.quality+"/100");set("symbol",best.symbol);set("price",fmt(p));
    set("direction",long?"صعودی":"نزولی");set("entryQuality","مقدماتی");
    set("sl",fmt(sl));set("tp1",fmt(tp));
    set("summary",`${best.symbol}: ${best.reason}. این نتیجه فقط بر پایه حجم ۲۴ساعته و هم‌جهتی EMA در 1H و 15M است؛ موتورهای کامل V8 هنوز فعال نیستند.`);
    set("marketState","فرصت مقدماتی شناسایی شد");
  }else{
    set("decision","WAIT");$("decision").className="wait";set("confidence","—");
    set("symbol","—");set("price","—");set("direction","—");set("entryQuality","تأیید نشد");set("sl","—");set("tp1","—");
    set("summary","هیچ فرصت واجد شرایطی در بررسی مقدماتی پیدا نشد. برای جلوگیری از سیگنال ضعیف، سیستم WAIT صادر کرد.");
    set("marketState","فرصت معتبر تأیید نشد");
  }
  set("progress",`تحلیل پایه تمام شد. ${active.size} قرارداد فعال شناسایی شد؛ کندل‌های ${candidates.length} قرارداد پرحجم بررسی شدند. این هنوز تحلیل کامل ۶۷ قابلیت V8 نیست.`);
 }catch(e){
  $("connection").textContent="اتصال ناموفق";set("marketState","داده در دسترس نیست");set("decision","WAIT");$("decision").className="wait";
  set("summary","به دلیل خطای دریافت داده، سیگنال صادر نشد: "+e.message);set("progress","اتصال اینترنت یا دسترسی API را بررسی کنید.");
 }finally{btn.disabled=false}
}
$("run").addEventListener("click",analyze);
if("serviceWorker" in navigator)window.addEventListener("load",()=>navigator.serviceWorker.register("./sw.js").catch(()=>{}));
