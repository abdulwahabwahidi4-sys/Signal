/* AI Trading Pro V8 - connection stability patch */
const API='https://fapi.binance.com';
const $=id=>document.getElementById(id);
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function api(path, timeoutMs=12000){
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),timeoutMs);
  try{
    const res=await fetch(API+path,{cache:'no-store',signal:controller.signal});
    if(!res.ok) throw Error(`Binance پاسخ HTTP ${res.status} داد.`);
    return await res.json();
  }catch(e){
    if(e.name==='AbortError') throw Error('زمان پاسخ Binance تمام شد (۱۲ ثانیه). احتمالاً شبکه یا دسترسی به Binance محدود است.');
    if(e.message && e.message.startsWith('Binance پاسخ')) throw e;
    throw Error('به Binance وصل نشدیم. اینترنت، محدودیت شبکه یا دسترسی مرورگر را بررسی کنید.');
  }finally{clearTimeout(timer)}
}
function ema(a,n){let k=2/(n+1),v=a.slice(0,n).reduce((x,y)=>x+y,0)/n;for(let i=n;i<a.length;i++)v=a[i]*k+v*(1-k);return v}
function rsi(a,n=14){let up=0,dn=0;for(let i=1;i<=n;i++){let d=a[i]-a[i-1];if(d>0)up+=d;else dn-=d}let ag=up/n,al=dn/n;for(let i=n+1;i<a.length;i++){let d=a[i]-a[i-1];ag=(ag*(n-1)+Math.max(d,0))/n;al=(al*(n-1)+Math.max(-d,0))/n}return al===0?100:100-100/(1+ag/al)}
function atr(rows,n=14){let tr=[];for(let i=1;i<rows.length;i++){let h=+rows[i][2],l=+rows[i][3],pc=+rows[i-1][4];tr.push(Math.max(h-l,Math.abs(h-pc),Math.abs(l-pc)))}return tr.slice(-n).reduce((a,b)=>a+b,0)/Math.min(n,tr.length)}
function fmt(x){return Number(x).toLocaleString('en-US',{maximumFractionDigits:8})}
function setProgress(p,msg){$('progressBar').style.width=p+'%';$('status').textContent=msg}
async function deepAnalyze(symbol,ticker){
 const [k15,k1h,k4h]=await Promise.all([
  api(`/fapi/v1/klines?symbol=${symbol}&interval=15m&limit=100`,15000),
  api(`/fapi/v1/klines?symbol=${symbol}&interval=1h&limit=100`,15000),
  api(`/fapi/v1/klines?symbol=${symbol}&interval=4h&limit=100`,15000)
 ]);
 const closes=x=>x.slice(0,-1).map(r=>+r[4]);
 const c15=closes(k15),c1=closes(k1h),c4=closes(k4h);
 if(c15.length<55||c1.length<55||c4.length<55)throw Error('داده کندلی ناکافی');
 const e20=ema(c15,20),e50=ema(c15,50),r=rsi(c15),a=atr(k15.slice(0,-1));
 const trend1=ema(c1,20)>ema(c1,50)?1:-1,trend4=ema(c4,20)>ema(c4,50)?1:-1;
 const trend15=e20>e50?1:-1,last=c15.at(-1),atrPct=a/last*100;
 let score=0;score+=trend1===trend4?2:0;score+=trend15===trend1?2:0;
 score+=trend15===1&&last>e20?1:0;score+=trend15===-1&&last<e20?1:0;
 score+=r>50&&r<68&&trend15===1?1:0;score+=r<50&&r>32&&trend15===-1?1:0;
 score+=atrPct>0.08&&atrPct<3?1:0;
 const side=score>=6?(trend15===1?'LONG':'SHORT'):'WAIT';
 const slDist=Math.max(a*1.6,last*0.002),entry=last,sl=side==='LONG'?entry-slDist:entry+slDist;
 return {symbol,side,score,last,rsi:r,atrPct,volume:+ticker.quoteVolume,entry,sl,
 tp1:side==='LONG'?entry+slDist:entry-slDist,tp2:side==='LONG'?entry+slDist*2:entry-slDist*2,
 tp3:side==='LONG'?entry+slDist*3:entry-slDist*3,
 why:`هم‌جهتی 1H و 4H: ${trend1===trend4?'بله':'خیر'}؛ روند 15m: ${trend15===1?'صعودی':'نزولی'}؛ RSI: ${r.toFixed(1)}.`};
}
function modules(){const rows=[['اسکن قراردادها','فعال'],['روند چندتایم‌فریم','فعال'],['EMA / RSI / ATR','فعال'],['حجم ۲۴ ساعته','فعال'],['مدیریت ریسک مقدماتی','فعال'],['SMC / ICT پیشرفته','در دست توسعه'],['Footprint / CVD واقعی','داده متصل نیست'],['Volume Profile','در دست توسعه'],['CoinGlass / Whale','داده متصل نیست'],['اخبار زنده','نیازمند سرویس سرور'],['Backtest / Calibration','در دست توسعه'],['ML / Bayesian / Monte Carlo','در دست توسعه']];$('modules').innerHTML=rows.map(x=>`<div class="module"><span>${x[0]}</span><em class="${x[1]==='فعال'?'ready':''}">${x[1]}</em></div>`).join('')}
function riskText(){const cap=+$('capital').value||0,p=+$('riskPct').value||0;$('riskInfo').textContent=`سرمایه: ${fmt(cap)} USDT · ریسک مجاز هر معامله: ${fmt(cap*p/100)} USDT (${p}٪)`}
function renderSignal(x){const b=$('signalBadge');b.textContent=x.side;b.className='badge '+x.side.toLowerCase();if(x.side==='WAIT'){$('finalResult').innerHTML=`<div class="empty"><b>فعلاً معامله نکنید (WAIT)</b><p>${x.why}</p><p>امتیاز فنی: ${x.score}/7 · شرایط ورود به حد نصاب نرسید.</p></div>`;return}
 const cap=+$('capital').value||0,risk=cap*(+$('riskPct').value||0)/100,qty=risk/Math.abs(x.entry-x.sl);
 $('finalResult').innerHTML=`<div><b>${x.symbol} — ${x.side}</b><p>${x.why}</p><div class="signalgrid"><div><small>ورود مرجع</small><b>${fmt(x.entry)}</b></div><div><small>حد ضرر تخمینی</small><b>${fmt(x.sl)}</b></div><div><small>هدف اول</small><b>${fmt(x.tp1)}</b></div><div><small>هدف دوم</small><b>${fmt(x.tp2)}</b></div><div><small>هدف سوم</small><b>${fmt(x.tp3)}</b></div><div><small>حجم برآوردی</small><b>${fmt(qty)} واحد</b></div><div><small>ریسک پولی</small><b>${fmt(risk)} USDT</b></div><div><small>امتیاز فنی</small><b>${x.score}/7</b></div></div><p class="muted">سطوح بر پایه ATR و آخرین کندل بسته‌شده‌اند؛ کارمزد، لغزش، Funding و اندازه قرارداد در این محاسبه لحاظ نشده‌اند.</p></div>`}
async function run(){
 const btn=$('runBtn');btn.disabled=true;$('results').innerHTML='';$('finalResult').textContent='در حال دریافت داده از Binance…';$('signalBadge').textContent='RUN';$('signalBadge').className='badge neutral';
 try{
  setProgress(2,'آزمایش اتصال و دریافت فهرست قراردادها…');
  const [info,ticks]=await Promise.all([api('/fapi/v1/exchangeInfo',15000),api('/fapi/v1/ticker/24hr',15000)]);
  const active=new Set(info.symbols.filter(s=>s.status==='TRADING'&&s.contractType==='PERPETUAL'&&s.quoteAsset==='USDT').map(s=>s.symbol));
  const universe=ticks.filter(t=>active.has(t.symbol)&&+t.lastPrice>0).sort((a,b)=>+b.quoteVolume-(+a.quoteVolume));
  $('totalContracts').textContent=universe.length;
  const selected=universe.slice(0,+$('scanLimit').value),results=[];let failed=0;
  for(let i=0;i<selected.length;i++){
   try{results.push(await deepAnalyze(selected[i].symbol,selected[i]));}catch(e){failed++;}
   setProgress(5+Math.round((i+1)/selected.length*90),`تحلیل ${i+1} از ${selected.length}: ${selected[i].symbol} · ناموفق: ${failed}`);
   if(i%3===2)await sleep(250);
  }
  results.sort((a,b)=>b.score-a.score);const qualified=results.filter(x=>x.side!=='WAIT');
  $('opportunities').textContent=qualified.length;$('marketState').textContent=qualified.length?'فرصت محدود':'بدون فرصت قوی';
  $('scanTime').textContent=new Date().toLocaleString('fa-IR');
  $('results').innerHTML=results.slice(0,30).map(x=>`<tr><td><b>${x.symbol}</b></td><td><span class="tag ${x.side.toLowerCase()}">${x.side}</span></td><td>${fmt(x.last)}</td><td>${x.score}/7</td><td>${x.rsi.toFixed(1)}</td><td>${x.atrPct.toFixed(2)}٪</td><td>${(x.volume/1e6).toFixed(1)}M</td></tr>`).join('')||'<tr><td colspan="7">داده قابل تحلیل دریافت نشد.</td></tr>';
  const best=qualified[0];if(best)renderSignal(best);else renderSignal({side:'WAIT',score:Math.max(0,...results.map(x=>x.score)),why:'هیچ نمادی از فیلترهای مقدماتی عبور نکرد.'});
  setProgress(100,`پایان: ${results.length} نماد تحلیل شد؛ ${failed} نماد به‌دلیل خطای دریافت رد شد. از ${universe.length} قرارداد فعال، ${selected.length} نماد پرحجم بررسی شد.`);
 }catch(e){
  $('finalResult').textContent='اتصال/دریافت ناموفق: '+e.message;
  $('marketState').textContent='خطای اتصال';
  setProgress(0,'تحلیل متوقف شد؛ علت خطا در بخش نتیجه نهایی نوشته شده است.');
 }finally{btn.disabled=false}
}
async function ping(){
 $('connection').textContent='در حال آزمایش اتصال (حداکثر ۱۲ ثانیه)…';
 try{await api('/fapi/v1/ping',12000);$('connection').textContent='Binance متصل';$('connection').className='pill ok';setProgress(0,'اتصال Binance برقرار است؛ برای شروع اسکن دکمه تحلیل را بزنید.')}
 catch(e){$('connection').textContent='اتصال ناموفق';$('connection').className='pill bad';setProgress(0,e.message)}
}
$('runBtn').onclick=run;$('capital').oninput=riskText;$('riskPct').oninput=riskText;
riskText();modules();ping();
if('serviceWorker'in navigator)window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(()=>{}));
