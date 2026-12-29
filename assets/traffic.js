/* Site-wide aggregate counts. Jekit public API, jekit-core 1.5.0 schemas
   https://jekit.cn/docs/more/api/ · https://github.com/heyManNice/jekit-sdk
   Every page uses the same fixed root identifier. No URL, search string,
   author, reader ID or event metadata is encoded in the request. */
const site='https://wwwhales.github.io';
const dashboard='https://jekit.cn/stats/?query='+site+'/';
const rootCode=0x2a0c975e; // Jekit page code for "/"
const lastVisit='academic-visit-day';
const day=86400000;
const beijingDay=ms=>new Date(ms+8*3600000).toISOString().slice(0,10);

// The first 40 bytes of both responses contain the site and page counters.
// Use only the site columns. Stats also contains the 7 preceding complete
// days in chronological order and a server-provided registration timestamp.
function decode(buffer,details,now) {
  if(buffer.byteLength!==(details?164:40)) throw Error('Unrecognized Jekit response');
  const view=new DataView(buffer);
  const u32=offset=>view.getUint32(offset,true);
  const u64=offset=>Number(view.getBigUint64(offset,true));
  const today={date:beijingDay(now),visitors:u32(32),views:u32(24)};
  const total={visitors:u32(16),views:u64(0)};
  if(!Number.isSafeInteger(total.views) || today.visitors>total.visitors || today.views>total.views)
    throw Error('Invalid counters');
  const data={today,total,days:[]};
  if(details) {
    const registered=u64(44);
    if(!registered || !Number.isSafeInteger(registered)) throw Error('Invalid start date');
    data.since=beijingDay(registered);
    for(let i=6;i>=0;i--) {
      const date=beijingDay(now-(7-i)*day);
      if(date<data.since) break;
      data.days.push({date,visitors:u32(108+i*4),views:u32(52+i*4)});
    }
  }
  return data;
}

async function request(status) {
  const details=status===undefined;
  const body=details ? new Uint8Array(4) :
    // Other source/browser/OS. 254 indicates no timing measurements.
    Uint8Array.of(status,1,0,0,0,0,1,1,254,254);
  new DataView(body.buffer).setUint32(details?0:2,rootCode,true);
  const controller=new AbortController();
  // A first cross-origin connection (including the stats preflight) can be
  // slow. Never block page navigation or retry a potentially accepted write.
  const timeout=setTimeout(()=>controller.abort(),20000);
  try {
    const res=await fetch('https://api.jekit.cn/'+(details?'stats':'greet'),{
      method:'POST',mode:'cors',body,credentials:'omit',referrerPolicy:'no-referrer',
      redirect:'error',cache:'no-store',signal:controller.signal,
      headers:details?{'x-query-domain':site}:{}
    });
    if(!res.ok) throw Object.assign(Error('Jekit '+res.status),{status:res.status});
    return decode(await res.arrayBuffer(),details,Date.now());
  } finally { clearTimeout(timeout); }
}

// Serialize first visits across tabs when supported. A blocked storage area
// can't establish uniqueness, so only fetch totals in that case.
let memoryDay;
async function recordView() {
  const today=beijingDay(Date.now());
  let previous;
  try {
    previous=memoryDay===today ? today : localStorage.getItem(lastVisit) || memoryDay;
  } catch { return request(); }
  // First visit / returning on a new Beijing day / repeat view today.
  const result=await request(!previous?1:previous===today?4:2);
  memoryDay=today;
  try { localStorage.setItem(lastVisit,today); } catch { /* Storage may have changed. */ }
  return result;
}
const register=()=>navigator.locks ?
  navigator.locks.request(lastVisit,recordView) : recordView();

function allowsCounting() {
  return location.origin===site && !navigator.webdriver && !navigator.globalPrivacyControl &&
    navigator.doNotTrack!=='1' && !!navigator.userAgent &&
    !/bot|spider|crawl|slurp|archiver|headless/i.test(navigator.userAgent);
}

export function createTraffic({t,date,count,icon,ext}) {
  let button,panel,page,viewed,report,error,open=false,reading=false;
  let rollover;
  let pending=Promise.resolve();
  const allowed=allowsCounting();

  function table() {
    const {today,total,days}=report;
    function row(label,values) {
      return `<tr><th scope="row">${label}</th><td>${count(values.visitors)}</td><td>${count(values.views)}</td></tr>`;
    }
    return `<table aria-labelledby="visits-title">
      <thead><tr><th scope="col">${t('Date','日期')}</th><th scope="col">${t('Visitors','访客数')}</th><th scope="col">${t('Page views','浏览量')}</th></tr></thead>
      <tbody>${row(t('Today','今日'),today)}${days.map(day=>row(`<time datetime="${day.date}">${date(day.date)}</time>`,day)).join('')}</tbody>
      <tfoot>${row(t('All time','累计'),total)}</tfoot>
    </table>`;
  }

  function draw() {
    if(!button?.isConnected) return;
    const current=report?.today.date===beijingDay(Date.now());
    button.hidden=false;
    button.setAttribute('aria-expanded',String(open));
    const label=current ?
      `<span>${t('Visitors today','今日访客')} <b>${count(report.today.visitors)}</b></span>
       <span>${t('Total visitors','累计访客')} <b>${count(report.total.visitors)}</b></span>` :
      `<span>${t('Visitor statistics','访问统计')}</span>`;
    button.innerHTML=icon('visits')+label+icon('chevron');
    button.title=t('Daily visitors and page views on Jekit','查看每日访客数和浏览量 · 见客统计');
    panel.hidden=!open;
    if(!open) return;
    if(!panel.children.length) {
      panel.innerHTML=`<div class="visit-info">
        <h2 id="visits-title">${t('Daily visits','每日访问')}</h2>
        <p class="visit-since"></p>
        <p>${t('Visitors are estimated by browser. Switching devices or clearing site data may count someone again. Repeat visits add page views.','访客数按浏览器估算。更换设备或清除网站数据可能重复计数。重复浏览会增加浏览量。')}</p>
        <div class="visit-actions"><button type="button">${t('Refresh counts','刷新统计')}</button>
          ${ext(dashboard,t('More dates on Jekit','见客统计 · 更多日期')+icon('external'))}</div>
      </div>
      <div><p role="status"></p><div class="visit-table"></div></div>
      <p class="visit-privacy">${t('Jekit receives the site domain and network IP. Only aggregate counts are public.','见客统计可接收站点域名和网络 IP，公开展示汇总数据。')}
        ${ext('https://jekit.cn/docs/faq/impl/',t('Privacy details','隐私说明')+icon('external'))}</p>`;
      panel.querySelector('button').onclick=refresh;
    }
    const since=current && report.since ? t('Since ','自 ')+date(report.since)+t(' · ',' 起 · ') : '';
    panel.querySelector('.visit-since').textContent=since+t('Beijing time (UTC+8)','北京时间');
    panel.querySelector('button').setAttribute('aria-disabled',String(reading));
    panel.querySelector('[role=status]').textContent=reading ? t('Updating…','正在更新…') :
      error?.name==='AbortError' ? t('The statistics request timed out. Please try again.','统计请求超时，请点击“刷新统计”重试。') :
      error?.status===403 && !report ? t('Jekit has no site data available yet. Please check again later.','见客暂未返回本站的访问记录，请稍后刷新。') :
      error ? t('Could not refresh counts. Please try again later.','统计暂时无法更新，请稍后重试。') : '';
    panel.querySelector('.visit-table').innerHTML=current?table():'';
  }

  function queue(readOnly) {
    // Table reads never increment page views. A failed write is not retried.
    pending=pending.then(async()=>{
      try {
        report=await (readOnly?request():register());
        error=null;
        // A tab left open across midnight should not label yesterday as today.
        clearTimeout(rollover);
        rollover=setTimeout(visit,day-(Date.now()+8*3600000)%day+1000);
      } catch (err) { error=err; }
      if(readOnly) reading=false;
      draw();
    });
  }
  function refresh() {
    if(reading) return;
    reading=true;
    draw();
    queue(true);
  }
  function visit() {
    if(document.visibilityState!=='visible') return;
    if(page && page!==viewed) {
      viewed=page;
      if(allowed) queue(false);
    } else if(report && report.today.date!==beijingDay(Date.now())) {
      draw();
      if(allowed || open) refresh();
    }
  }
  document.addEventListener('visibilitychange',visit);
  return (toggle,detail,key)=>{
    if(page!==key) open=false;
    button=toggle; panel=detail; page=key;
    button.onclick=()=>{
      open=!open;
      draw();
      if(open) {
        refresh();
        panel.scrollIntoView({block:'nearest'});
      }
    };
    draw();
    visit();
  };
}
