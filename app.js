const API="https://fapi.binance.com";
const NEWS_API="https://api.gdeltproject.org/api/v2/doc/doc";
const state={markets:[],busy:false,news:[],newsBusy:false};
const $=id=>document.getElementById(id);

(function ensureLiveNewsPanel(){
 const section=document.getElementById("news");
 if(!section || document.getElementById("liveNewsList")) return;
 const panel=document.createElement("article");
 panel.className="panel news-live-panel";
 panel.innerHTML=`<div class="panel-head"><h2>خبرهای زنده بازار</h2><button id="refreshNews" class="primary">تازه‌سازی خبرها</button></div>
 <p id="newsConnection" class="muted">برای دریافت خبرهای زنده، این بخش را باز کنید.</p>
 <p id="newsSourceStatus" class="pill warn">منبع خبری هنوز بررسی نشده است</p>
 <div id="liveNewsList" class="news-list">خبرها پس از اتصال نمایش داده می‌شوند.</div>
 <p class="notice">منبع: GDELT؛ خبرها به‌صورت تیتر و لینک اصلی نمایش داده می‌شوند. برچسب اثر فقط دسته‌بندی اولیه بر اساس کلمات تیتر است و تحلیل قطعی جهت قیمت نیست. تقویم اقتصادی دقیق و زمان آینده رویدادها هنوز متصل نیست.</p>`;
 section.append(panel);
 const style=document.createElement("style");
 style.textContent=`.news-live-panel{margin-top:18px}.news-list{display:grid;gap:12px;margin-top:14px}.news-card{background:#0d1b2b;border:1px solid #26384b;border-radius:14px;padding:14px;display:grid;gap:9px}.news-card a{color:#e6eef8;text-decoration:none;font-weight:700;line-height:1.8}.news-card small{color:#91a4b8;line-height:1.6}.news-meta{display:flex;justify-content:space-between;gap:8px;align-items:center;color:#8fb4d5;font-size:12px}.news-impact{border-radius:20px;padding:4px 9px;font-size:11px}.news-impact.warn{background:#49330e;color:#ffd166}.news-impact.info{background:#123a55;color:#7dd3fc}.news-impact.muted{background:#263447;color:#cbd5e1}#refreshNews:disabled{opacity:.6}`;
 document.head.append(style);
})();

function toast(msg){const el=$("toast");el.textContent=msg;el.style.display="block";setTimeout(()=>el.style.display="none",3200)}
function fmt(n,d=4){if(!Number.isFinite(n))return "—";return n.toLocaleString("en-US",{maximumFractionDigits:d})}
function pct(n){return (n>=0?"+":"")+fmt(n,2)+"%"}
function tab(name){document.querySelectorAll(".page").forEach(x=>x.classList.toggle("active",x.id===name));document.querySelectorAll(".tab").forEach(x=>x.classList.toggle("active",x.dataset.tab===name));if(name==="news"&&!state.news.length)loadNews()}
document.querySelectorAll(".tab").forEach(b=>b.addEventListener("click",()=>tab(b.dataset.tab)));
async function getJSON(url){const r=await fetch(url);if(!r.ok)throw new Error("HTTP "+r.status);return r.json()}
function ema(values,period){if(values.length<period)return null;const k=2/(period+1);let v=values.slice(0,period).reduce((a,b)=>a+b,0)/period;for(let i=period;i<values.length;i++)v=values[i]*k+v*(1-k);return v}
function rsi(values,period=14){if(values.length<=period)return null;let gain=0,loss=0;for(let i=values.length-period;i<values.length;i++){let d=values[i]-values[i-1];if(d>0)gain+=d;else loss-=d}if(loss===0)return 100;const rs=(gain/period)/(loss/period);return 100-100/(1+rs)}
async function analyze(symbol){
 const intervals=["4h","1h","15m","5m"];
 const results=await Promise.all(intervals.map(i=>getJSON(`${API}/fapi/v1/klines?symbol=${symbol}&interval=${i}&limit=100`)));
 let score=0,signals=[];
 for(let idx=0;idx<results.length;idx++){
  const rows=results[idx],closes=rows.slice(0,-1).map(x=>+x[4]),vols=rows.slice(0,-1).map(x=>+x[5]);
  const e20=ema(closes,20),e50=ema(closes,50),rv=rsi(closes),last=closes.at(-1);
  let s=0;if(e20&&e50){if(last>e20&&e20>e50)s+=1.2;else if(last<e20&&e20<e50)s-=1.2}
  if(rv!==null){if(rv>52&&rv<70)s+=.45;else if(rv<48&&rv>30)s-=.45}
  const recent=vols.slice(-20),avg=recent.slice(0,-1).reduce((a,b)=>a+b,0)/Math.max(1,recent.length-1);
  const volRatio=recent.at(-1)/avg;
  if(volRatio>1.5)s+=Math.sign(closes.at(-1)-closes.at(-2))*.45;
  score+=s*[1.5,1.3,1,.7][idx];
  signals.push({tf:intervals[idx],last,e20,e50,rsi:rv,volRatio});
 }
 const normalized=Math.max(0,Math.min(100,50+score*7));
 let decision="WAIT";if(score>=2.2)decision="LONG";else if(score<=-2.2)decision="SHORT";
 return {score:normalized,decision,signals,price:signals.at(-1).last};
}
function renderSignals(){
 const q=$("searchSymbol").value.trim().toUpperCase(),sort=$("sortBy").value;
 let list=state.markets.filter(x=>!q||x.symbol.includes(q));
 list.sort((a,b)=>sort==="change"?Math.abs(b.change)-Math.abs(a.change):sort==="volume"?b.volume-a.volume:b.score-a.score);
 $("scannerRows").innerHTML="";
 if(!list.length){$("scannerRows").innerHTML='<tr><td colspan="7" class="empty">نتیجه‌ای یافت نشد.</td></tr>';return}
 list.slice(0,250).forEach(x=>{
  const tr=document.createElement("tr"),cls=x.decision.toLowerCase();
  const cells=[x.symbol,fmt(x.price,8),pct(x.change),fmt(x.volume,0),fmt(x.score,0)+"/100",x.decision];
  cells.forEach((v,i)=>{const td=document.createElement("td");td.textContent=v;if(i===5)td.className="signal "+cls;if(i===2)td.className=x.change>=0?"up":"down";tr.append(td)});
  const td=document.createElement("td"),btn=document.createElement("button");btn.className="details";btn.textContent="جزئیات";btn.onclick=()=>showDetails(x);td.append(btn);tr.append(td);$("scannerRows").append(tr);
 });
}
function showDetails(x){
 const rows=x.analysis?.signals||[],text=rows.map(s=>`${s.tf}: RSI ${fmt(s.rsi,1)} | EMA20 ${fmt(s.e20,6)} | EMA50 ${fmt(s.e50,6)} | حجم ${fmt(s.volRatio,2)}x`).join("\n");
 alert(`${x.symbol}\nنتیجه: ${x.decision}\nامتیاز: ${fmt(x.score,0)}/100\nقیمت: ${fmt(x.price,8)}\n\n${text}\n\nاین غربال اولیه است، نه توصیه معامله.`);
}
async function scan(){
 if(state.busy)return;state.busy=true;$("scan").disabled=true;$("refresh").disabled=true;
 $("connection").textContent="در حال دریافت داده";$("binanceStatus").textContent="در حال اتصال";
 try{
  const [info,tickers]=await Promise.all([getJSON(API+"/fapi/v1/exchangeInfo"),getJSON(API+"/fapi/v1/ticker/24hr")]);
  const active=new Set(info.symbols.filter(s=>s.contractType==="PERPETUAL"&&s.quoteAsset==="USDT"&&s.status==="TRADING").map(s=>s.symbol));
  const top=tickers.filter(t=>active.has(t.symbol)).sort((a,b)=>(+b.quoteVolume)-(+a.quoteVolume)).slice(0,80),out=[];
  for(let i=0;i<top.length;i+=8){
   const batch=top.slice(i,i+8),got=await Promise.all(batch.map(async t=>{try{const a=await analyze(t.symbol);return {symbol:t.symbol,price:+t.lastPrice,change:+t.priceChangePercent,volume:+t.quoteVolume,...a,analysis:a}}catch(e){return null}}));
   out.push(...got.filter(Boolean));$("connection").textContent=`تحلیل ${Math.min(i+8,top.length)} از ${top.length}`;
  }
  state.markets=out;
  const longs=out.filter(x=>x.decision==="LONG").length,shorts=out.filter(x=>x.decision==="SHORT").length;
  $("pairsCount").textContent=out.length;$("longCount").textContent=longs;$("shortCount").textContent=shorts;$("waitCount").textContent=out.length-longs-shorts;
  $("binanceStatus").textContent="متصل";$("binanceStatus").className="pill";$("binanceStatus").style.background="#123b2b";$("binanceStatus").style.color="#4ade80";
  $("connection").textContent="داده دریافت شد";
  $("marketNotice").textContent=`${out.length} نماد بررسی شد. این اسکن فقط ۸۰ نماد برتر از نظر حجم ۲۴ ساعته را تحلیل می‌کند؛ کل قراردادها در فهرست بازار موجودند اما برای محدودیت سرعت API اسکن دسته‌ای است.`;
  renderSignals();
  const best=[...out].sort((a,b)=>b.score-a.score).slice(0,6);$("topSignals").innerHTML="";
  if(!best.length)$("topSignals").textContent="تحلیل قابل نمایش نیست.";
  best.forEach(x=>{const d=document.createElement("div");d.className="signal-row";d.innerHTML=`<b>${x.symbol}</b><span class="${x.decision.toLowerCase()}">${x.decision}</span><small>${fmt(x.score,0)}/100 • ${pct(x.change)}</small>`;$("topSignals").append(d)});
  toast("اسکن بازار تکمیل شد.");
 }catch(e){$("connection").textContent="خطای اتصال";$("binanceStatus").textContent="ناموفق";toast("دریافت داده ناموفق بود: "+e.message)}
 finally{state.busy=false;$("scan").disabled=false;$("refresh").disabled=false}
}
$("scan").addEventListener("click",scan);$("refresh").addEventListener("click",scan);$("searchSymbol").addEventListener("input",renderSignals);$("sortBy").addEventListener("change",renderSignals);
$("calculate").addEventListener("click",()=>{
 const capital=+$("capital").value,risk=+$("riskPct").value,entry=+$("entry").value,stop=+$("stop").value;
 if(!(capital>0&&risk>0&&risk<=5&&entry>0&&stop>0&&entry!==stop)){$("riskResult").textContent="لطفاً مقادیر معتبر وارد کنید؛ ریسک را بین ۰٫۱ تا ۵ درصد نگه دارید.";return}
 const riskCash=capital*risk/100,dist=Math.abs(entry-stop)/entry,notional=riskCash/dist,qty=notional/entry;
 $("riskResult").innerHTML=`مقدار ریسک: <b>${fmt(riskCash,2)} USDT</b><br>ارزش تقریبی پوزیشن: <b>${fmt(notional,2)} USDT</b><br>مقدار دارایی: <b>${fmt(qty,6)}</b><br><small>بدون کارمزد، لغزش و Funding؛ این محاسبه تضمین‌کننده جلوگیری از لیکوییدشدن نیست.</small>`;
});

/* LIVE NEWS: GDELT public news index; no API key required. */
const NEWS_QUERIES=[
 '("bitcoin" OR "ethereum" OR cryptocurrency OR crypto exchange OR "digital assets")',
 '("Federal Reserve" OR Fed OR inflation OR CPI OR PCE OR "nonfarm payrolls" OR NFP OR interest rates)',
 '(bitcoin ETF OR ethereum ETF OR crypto regulation OR SEC crypto OR crypto hack OR exchange exploit)',
 '(geopolitical OR sanctions OR war OR oil prices OR "central bank")'
];
function classifyNews(title){
 const t=(title||"").toLowerCase();
 if(/fed|federal reserve|interest rate|inflation|cpi|pce|payroll|nfp|jobs report/.test(t))return "اقتصاد کلان";
 if(/etf|sec |regulation|regulator|law|court|ban|sanction/.test(t))return "قوانین و ETF";
 if(/hack|exploit|breach|bankrupt|insolvency|outage/.test(t))return "ریسک و امنیت";
 if(/war|geopolit|oil|tariff|election/.test(t))return "ژئوپلیتیک";
 return "کریپتو";
}
function newsImpact(title){
 const t=(title||"").toLowerCase();
 if(/hack|exploit|breach|bankrupt|insolvency|war|sanction|ban/.test(t))return {label:"ریسک بالقوه بالا",cls:"warn"};
 if(/fed|federal reserve|interest rate|inflation|cpi|pce|payroll|nfp|etf|sec/.test(t))return {label:"اثر بالقوه مهم",cls:"info"};
 return {label:"اثر نامشخص؛ نیازمند بررسی",cls:"muted"};
}
function safeDate(s){
 if(!s)return "زمان نامشخص";
 const m=String(s).match(/^(\d{4})(\d{2})(\d{2})T?(\d{2})(\d{2})(\d{2})?/);
 if(!m)return s;
 return new Date(Date.UTC(+m[1],+m[2]-1,+m[3],+m[4],+m[5],+(m[6]||0))).toLocaleString("fa-IR");
}
function renderNews(items){
 const box=$("liveNewsList");if(!box)return;box.innerHTML="";
 if(!items.length){box.textContent="در حال حاضر خبری از منبع دریافت نشد؛ بعداً دوباره تلاش کنید.";return}
 items.forEach(item=>{
  const card=document.createElement("article");card.className="news-card";
  const head=document.createElement("div");head.className="news-meta";
  const cat=document.createElement("span");cat.textContent=classifyNews(item.title);
  const impact=newsImpact(item.title),badge=document.createElement("span");badge.className="news-impact "+impact.cls;badge.textContent=impact.label;
  head.append(cat,badge);
  const title=document.createElement("a");title.href=item.url;title.target="_blank";title.rel="noopener noreferrer";title.textContent=item.title||"بدون عنوان";
  const meta=document.createElement("small");meta.textContent=`${item.domain||"منبع نامشخص"} • ${safeDate(item.seendate)}`;
  card.append(head,title,meta);box.append(card);
 });
}
async function loadNews(){
 if(state.newsBusy)return;state.newsBusy=true;
 const status=$("newsConnection"),list=$("liveNewsList"),btn=$("refreshNews");
 if(status)status.textContent="در حال دریافت خبرهای زنده…";if(btn)btn.disabled=true;
 if(list)list.textContent="در حال اتصال به منبع خبری عمومی GDELT…";
 try{
  const query=NEWS_QUERIES.join(" OR ");
  const url=NEWS_API+"?query="+encodeURIComponent(query)+"&mode=ArtList&format=json&maxrecords=50&sort=DateDesc";
  const data=await getJSON(url),articles=(data.articles||[]);
  const seen=new Set(),unique=articles.filter(a=>a.url&&a.title&&!seen.has(a.url)&&seen.add(a.url));
  state.news=unique;
  renderNews(unique);
  if(status)status.textContent=`متصل به GDELT • ${unique.length} خبر • به‌روزرسانی ${new Date().toLocaleTimeString("fa-IR")}`;
  const source=$("newsSourceStatus");if(source)source.textContent="منبع خبر زنده: GDELT";
 }catch(e){
  if(status)status.textContent="اتصال خبر ناموفق بود: "+e.message;
  if(list)list.textContent="خبر زنده دریافت نشد. ممکن است سرویس موقتاً در دسترس نباشد یا مرورگر درخواست را مسدود کرده باشد.";
  const source=$("newsSourceStatus");if(source)source.textContent="منبع خبر در حال حاضر در دسترس نیست";
 }finally{state.newsBusy=false;if(btn)btn.disabled=false}
}
if($("refreshNews"))$("refreshNews").addEventListener("click",loadNews);
if("serviceWorker" in navigator && location.protocol.startsWith("http"))window.addEventListener("load",()=>navigator.serviceWorker.register("./sw.js").catch(()=>{}));
