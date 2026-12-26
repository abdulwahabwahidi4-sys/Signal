const API="https://fapi.binance.com";
const state={markets:[],busy:false};
const $=id=>document.getElementById(id);
function toast(msg){const el=$("toast");el.textContent=msg;el.style.display="block";setTimeout(()=>el.style.display="none",3200)}
function fmt(n,d=4){if(!Number.isFinite(n))return "—";return n.toLocaleString("en-US",{maximumFractionDigits:d})}
function pct(n){return (n>=0?"+":"")+fmt(n,2)+"%"}
function tab(name){document.querySelectorAll(".page").forEach(x=>x.classList.toggle("active",x.id===name));document.querySelectorAll(".tab").forEach(x=>x.classList.toggle("active",x.dataset.tab===name))}
document.querySelectorAll(".tab").forEach(b=>b.addEventListener("click",()=>tab(b.dataset.tab)));
async function getJSON(url){const r=await fetch(url);if(!r.ok)throw new Error("HTTP "+r.status);return r.json()}
function ema(values,period){if(values.length<period)return null;const k=2/(period+1);let v=values.slice(0,period).reduce((a,b)=>a+b,0)/period;for(let i=period;i<values.length;i++)v=values[i]*k+v*(1-k);return v}
function rsi(values,period=14){if(values.length<=period)return null;let gain=0,loss=0;for(let i=values.length-period;i<values.length;i++){let d=values[i]-values[i-1];if(d>0)gain+=d;else loss-=d}if(loss===0)return 100;const rs=(gain/period)/(loss/period);return 100-100/(1+rs)}
async function analyze(symbol){
 const intervals=["4h","1h","15m","5m"];
 const results=await Promise.all(intervals.map(i=>getJSON(`${API}/fapi/v1/klines?symbol=${symbol}&interval=${i}&limit=100`)));
 let score=0,signals=[];
 for(let idx=0;idx<results.length;idx++){
   const rows=results[idx], closes=rows.slice(0,-1).map(x=>+x[4]), vols=rows.slice(0,-1).map(x=>+x[5]);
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
 const q=$("searchSymbol").value.trim().toUpperCase();
 const sort=$("sortBy").value;
 let list=state.markets.filter(x=>!q||x.symbol.includes(q));
 list.sort((a,b)=>sort==="change"?Math.abs(b.change)-Math.abs(a.change):sort==="volume"?b.volume-a.volume:b.score-a.score);
 $("scannerRows").innerHTML="";
 if(!list.length){$("scannerRows").innerHTML='<tr><td colspan="7" class="empty">نتیجه‌ای یافت نشد.</td></tr>';return}
 list.slice(0,250).forEach(x=>{
  const tr=document.createElement("tr");
  const cls=x.decision.toLowerCase();
  const cells=[x.symbol,fmt(x.price,8),pct(x.change),fmt(x.volume,0),fmt(x.score,0)+"/100",x.decision];
  cells.forEach((v,i)=>{const td=document.createElement("td");td.textContent=v;if(i===5)td.className="signal "+cls;if(i===2)td.className=x.change>=0?"up":"down";tr.append(td)});
  const td=document.createElement("td"),btn=document.createElement("button");btn.className="details";btn.textContent="جزئیات";btn.onclick=()=>showDetails(x);td.append(btn);tr.append(td);$("scannerRows").append(tr);
 });
}
function showDetails(x){
 const rows=x.analysis?.signals||[];
 const text=rows.map(s=>`${s.tf}: RSI ${fmt(s.rsi,1)} | EMA20 ${fmt(s.e20,6)} | EMA50 ${fmt(s.e50,6)} | حجم ${fmt(s.volRatio,2)}x`).join("\n");
 alert(`${x.symbol}\nنتیجه: ${x.decision}\nامتیاز: ${fmt(x.score,0)}/100\nقیمت: ${fmt(x.price,8)}\n\n${text}\n\nاین غربال اولیه است، نه توصیه معامله.`);
}
async function scan(){
 if(state.busy)return;state.busy=true;$("scan").disabled=true;$("refresh").disabled=true;
 $("connection").textContent="در حال دریافت داده";$("binanceStatus").textContent="در حال اتصال";
 try{
  const [info,tickers]=await Promise.all([getJSON(API+"/fapi/v1/exchangeInfo"),getJSON(API+"/fapi/v1/ticker/24hr")]);
  const active=new Set(info.symbols.filter(s=>s.contractType==="PERPETUAL"&&s.quoteAsset==="USDT"&&s.status==="TRADING").map(s=>s.symbol));
  const top=tickers.filter(t=>active.has(t.symbol)).sort((a,b)=>(+b.quoteVolume)-(+a.quoteVolume)).slice(0,80);
  const out=[];
  for(let i=0;i<top.length;i+=8){
    const batch=top.slice(i,i+8);
    const got=await Promise.all(batch.map(async t=>{
      try{const a=await analyze(t.symbol);return {symbol:t.symbol,price:+t.lastPrice,change:+t.priceChangePercent,volume:+t.quoteVolume,...a,analysis:a}}
      catch(e){return null}
    }));
    out.push(...got.filter(Boolean));
    $("connection").textContent=`تحلیل ${Math.min(i+8,top.length)} از ${top.length}`;
  }
  state.markets=out;
  const longs=out.filter(x=>x.decision==="LONG").length,shorts=out.filter(x=>x.decision==="SHORT").length;
  $("pairsCount").textContent=out.length;$("longCount").textContent=longs;$("shortCount").textContent=shorts;$("waitCount").textContent=out.length-longs-shorts;
  $("binanceStatus").textContent="متصل";$("binanceStatus").className="pill";$("binanceStatus").style.background="#123b2b";$("binanceStatus").style.color="#4ade80";
  $("connection").textContent="داده دریافت شد";
  $("marketNotice").textContent=`${out.length} نماد بررسی شد. این اسکن فقط ۸۰ نماد برتر از نظر حجم ۲۴ ساعته را تحلیل می‌کند؛ کل قراردادها در فهرست بازار موجودند اما برای محدودیت سرعت API اسکن دسته‌ای است.`;
  renderSignals();
  const best=[...out].sort((a,b)=>b.score-a.score).slice(0,6);
  $("topSignals").innerHTML="";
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
if("serviceWorker" in navigator && location.protocol.startsWith("http"))window.addEventListener("load",()=>navigator.serviceWorker.register("./sw.js").catch(()=>{}));
