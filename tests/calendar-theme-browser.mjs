// Isolated smoke test; uses only dummy events and never calls production Supabase.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createServer} from 'node:http';
import {readFile,mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import {resolve} from 'node:path';
import {tmpdir} from 'node:os';
const root=resolve('.'),out=resolve('qa-calendar');
await mkdir(out,{recursive:true});
const sample=[
 {id:'qa-family',title:'測試｜親子森林探索',event_date:'2027-03-15',start_time:'10:00',end_time:'12:00',location:'測試地點',description:'僅供版型驗收，非正式活動。',capacity:12,price:600,status:'open',event_type:'family_day',remaining:8},
 {id:'qa-night',title:'測試｜夜間生態觀察',event_date:'2027-03-15',start_time:'19:00',end_time:'21:00',location:'測試地點',description:'僅供版型驗收，非正式活動。',capacity:12,price:600,status:'open',event_type:'night',remaining:3},
 {id:'qa-adult',title:'測試｜大人自然走讀',event_date:'2027-03-20',start_time:'09:00',end_time:'12:00',location:'測試地點',description:'僅供版型驗收。',capacity:14,price:600,status:'open',event_type:'adult',remaining:0},
 {id:'qa-special',title:'測試｜社群活動',event_date:'2027-03-27',start_time:'10:00',end_time:'12:00',location:'測試地點',description:'僅供版型驗收。',capacity:20,price:0,status:'closed',event_type:'special',remaining:18},
 ...['error','empty','invalid'].map((kind,i)=>({id:'qa-'+kind,title:'測試｜名額讀取 '+kind,event_date:'2027-03-'+(21+i),start_time:'10:00',end_time:'12:00',location:'測試地點',capacity:12,price:600,status:'open',event_type:'family_day',remaining:0}))
];
const mock='window.supabase={createClient(){const data='+JSON.stringify(sample)+';const q={select(){return this},neq(){return this},order(){return this},then(resolve){resolve({data,error:null})}};return {from(name){if(name!=="events")throw Error("unexpected fixture table");return q},async rpc(name,{p_event_id}){if(name!=="get_event_public")throw Error("unexpected fixture rpc");const e=data.find(x=>x.id===p_event_id);if(e.id==="qa-error")return {data:null,error:{message:"fixture failure"}};if(e.id==="qa-empty")return {data:[],error:null};if(e.id==="qa-invalid")return {data:[{remaining:null}],error:null};return {data:[{remaining:e.remaining,registered:e.capacity-e.remaining}],error:null}}}}};';
const assets=new Map();
for(const [path,type] of Object.entries({'/shared/brand-v1.css':'text/css','/shared/brand-v1.js':'application/javascript','/assets/07_Logo/logo.webp':'image/webp','/assets/07_Logo/favicon.png':'image/png'})){
 let bytes;if(process.env.WW_ASSET_DIR)bytes=await readFile(resolve(process.env.WW_ASSET_DIR,'.'+path));
 else{const r=await fetch('https://www.weiweipaigu.com'+path);assert.equal(r.status,200);bytes=Buffer.from(await r.arrayBuffer());}
 assets.set(path,{bytes,type});
}
const server=createServer(async(req,res)=>{
 const p=new URL(req.url,'http://127.0.0.1').pathname;
 try{
  if(assets.has(p)){const a=assets.get(p);return res.writeHead(200,{'content-type':a.type}).end(a.bytes);}
  if(p==='/'){let html=await readFile(resolve(root,p==='/lookup/'?'lookup/index.html':'index.html'),'utf8');
   html=html.replaceAll('https://www.weiweipaigu.com/shared/brand-v1','/shared/brand-v1').replaceAll('https://www.weiweipaigu.com/assets/07_Logo/','/assets/07_Logo/');
   html=html.replace('<script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2"></script>','<script>'+mock+'</script>');
   if(html.includes('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2'))throw Error('mock injection failed');
   res.writeHead(200,{'content-type':'text/html; charset=utf-8'}).end(html);
  }else if(['/calendar-theme.css','/calendar-theme.js'].includes(p)){
   res.writeHead(200,{'content-type':p.endsWith('.css')?'text/css':'text/javascript'}).end(await readFile(resolve(root,'.'+p)));
  }else res.writeHead(404).end();
 }catch(e){res.writeHead(500).end(String(e));}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const profile=await mkdtemp(resolve(tmpdir(),'calendar-chrome-'));
const chrome=spawn(process.env.CHROME_BIN||'google-chrome',['--headless=new','--no-sandbox','--disable-dev-shm-usage','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:['ignore','ignore','pipe']});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));let ws,log='';chrome.stderr.on('data',b=>log=(log+b).slice(-3000));chrome.on('error',e=>log+=e.message);
try{
 let port;for(let i=0;i<200&&chrome.exitCode===null;i++){try{port=Number((await readFile(resolve(profile,'DevToolsActivePort'),'utf8')).split('\n')[0]);if(port)break;}catch{}await sleep(100);}
 assert.ok(port,'Chrome startup '+log);
 const pages=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
 ws=new WebSocket(pages.find(p=>p.type==='page').webSocketDebuggerUrl);await new Promise((r,j)=>{ws.addEventListener('open',r,{once:true});ws.addEventListener('error',j,{once:true});});
 let seq=0;const pending=new Map(),errors=[];
 ws.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id){const p=pending.get(m.id);if(p){pending.delete(m.id);m.error?p.reject(Error(JSON.stringify(m.error))):p.resolve(m.result);}}else if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.text+' '+(m.params.exceptionDetails.exception?.description||''));});
 const call=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}));});
 await call('Runtime.enable');await call('Page.enable');await call('Network.enable');await call('Network.setBlockedURLs',{urls:['https://*']});
 await call('Emulation.setTimezoneOverride',{timezoneId:'Asia/Taipei'});
 const ev=async expression=>{const r=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result.value;};
 let oldScript;
 const base='http://127.0.0.1:'+server.address().port+'/';
 for(const [mode,time] of [['day','2027-03-15T02:00:00Z'],['night','2027-03-15T12:00:00Z']]){
  if(oldScript)await call('Page.removeScriptToEvaluateOnNewDocument',{identifier:oldScript});
  oldScript=(await call('Page.addScriptToEvaluateOnNewDocument',{source:'{const OriginalDate=Date; const mockNow=OriginalDate.parse('+JSON.stringify(time)+'); window.Date=class extends OriginalDate{constructor(...args){super(...(args.length?args:[mockNow]));}static now(){return mockNow;}};}'})).identifier;
  for(const [label,width,height,mobile] of [['desktop',1280,1000,false],['mobile',390,844,true],['narrow',320,640,true]]){
   await call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile});
   await call('Page.navigate',{url:base+'?date=2027-03-15'});
   let ready=false;for(let i=0;i<80;i++){ready=await ev("document.querySelectorAll('.day[data-date]').length===31 && document.documentElement.dataset.wwTheme && document.querySelectorAll('.event-card').length===2").catch(()=>false);if(ready)break;await sleep(100);}
   assert.ok(ready,'calendar loaded '+mode+label);
   const state=await ev(`(()=>{const d=document.documentElement,hero=document.querySelector('.hero-box'),art=document.querySelector('.hero-forest'),lead=document.querySelector('.hero .lead'),b=document.querySelector('.control-btn');const h=hero.getBoundingClientRect(),a=art.getBoundingClientRect();return {theme:d.dataset.wwTheme,day:getComputedStyle(art.querySelector('.day-detail')).display,night:getComputedStyle(art.querySelector('.night-detail')).display,background:getComputedStyle(document.body).backgroundColor,overflow:d.scrollWidth>innerWidth,hero: h.left>=0&&h.right<=innerWidth,art: a.width>0&&a.height>0,pointer:getComputedStyle(art).pointerEvents,font:getComputedStyle(lead).fontFamily,btn:b.getBoundingClientRect().height,errorHidden:getComputedStyle(document.querySelector('#loadError')).display==='none',swatch:getComputedStyle(document.querySelector('.event-mini.type-family')).backgroundColor,nightSwatch:getComputedStyle(document.querySelector('.event-mini.type-night')).backgroundColor}})()`);
   assert.equal(state.theme,mode);assert.equal(state.day==='none',mode==='night');assert.equal(state.night==='none',mode==='day');assert.equal(state.background,mode==='day'?'rgb(243, 246, 245)':'rgb(20, 40, 50)');
   assert.ok(!state.overflow&&state.hero&&state.art&&state.pointer==='none');assert.match(state.font,/Noto Sans TC/);assert.ok(state.btn>=44&&state.errorHidden);assert.equal(state.swatch,mode==='day'?'rgb(237, 244, 233)':'rgb(37, 75, 59)');assert.equal(state.nightSwatch,mode==='day'?'rgb(237, 240, 247)':'rgb(41, 72, 98)');
   await sleep(700);await ev("window.scrollTo({top:0,behavior:'instant'})");await sleep(200);assert.ok(await ev("window.scrollY===0 && Math.abs(document.querySelector('.ww-header').getBoundingClientRect().top)<2"),"screenshot starts at unscrolled page");
   if(label!=='narrow'){
    const metrics=await call('Page.getLayoutMetrics'),size=metrics.cssContentSize;
    // A complete phone page and desktop top view; all events are clearly marked dummy data.
    const screenshot=await call('Page.captureScreenshot',{format:'png',captureBeyondViewport:true,clip:{x:0,y:0,width:size.width,height:mobile?Math.min(size.height,1600):Math.min(size.height,1120),scale:1}});
    await writeFile(resolve(out,mode+'-'+label+'.png'),Buffer.from(screenshot.data,'base64'));
   }
   if(label==='desktop'){
    await ev("document.querySelector('[data-filter=night]').click();document.querySelector('.day[data-date=\"2027-03-15\"]').click()");
    assert.ok(await ev("document.querySelector('[data-filter=night]').getAttribute('aria-pressed')==='true'&&document.querySelectorAll('.event-card').length===1&&document.querySelector('.event-card .btn').href==='https://booking.weiweipaigu.com/?event=qa-night'"));
    await ev("document.querySelector('#clear-filter-btn').click();document.querySelector('.day[data-date=\"2027-03-20\"]').click()");
    assert.ok(await ev("(()=>{const b=document.querySelector('.event-card .btn'),badge=document.querySelector('.event-card .availability-badge');return b.getAttribute('aria-disabled')===null&&!b.classList.contains('disabled')&&b.textContent.trim()==='登記備取'&&b.href==='https://booking.weiweipaigu.com/?event=qa-adult'&&badge.classList.contains('full')&&badge.textContent.includes('已額滿');})()"),'open full event exposes active waitlist while retaining full badge');
    for(const [date,id] of [['2027-03-21','qa-error'],['2027-03-22','qa-empty'],['2027-03-23','qa-invalid']]){
     await ev(`document.querySelector('.day[data-date="${date}"]').click()`);
     assert.ok(await ev(`(()=>{const b=document.querySelector('.event-card .btn'),badge=document.querySelector('.event-card .availability-badge');return b.textContent.trim()==='查看報名狀態'&&b.href==='https://booking.weiweipaigu.com/?event=${id}'&&!b.classList.contains('disabled')&&badge.textContent.includes('名額暫時無法確認')&&!badge.textContent.includes('剩餘')&&!badge.classList.contains('full');})()`),'unknown availability must not fabricate seats or imply a waitlist');
    }
    await ev(`document.querySelector('.day[data-date="2027-03-27"]').click()`);
    assert.ok(await ev("(()=>{const b=document.querySelector('.event-card .btn');return b.getAttribute('aria-disabled')==='true'&&b.classList.contains('disabled')&&!b.hasAttribute('href')&&b.textContent.trim()==='目前未開放報名';})()"),'closed event cannot be entered');
    await ev("changeMonth(1)");assert.match(await ev("document.querySelector('#calendar-title').textContent"),/2027 年 4 月/);
    await ev("goToday()");assert.match(await ev("document.querySelector('#calendar-title').textContent"),/2027 年 3 月/);
   }
   assert.ok(await ev(`(()=>{const nav=[...document.querySelectorAll('.ww-nav a')];return nav.length===5&&nav.some(a=>a.dataset.wwLink==='shopping')&&nav.every(a=>{const r=a.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.height>=44;})&&document.querySelector('.ww-brand img').naturalWidth>0&&document.querySelector('.ww-footer a').href==='https://privacy.weiweipaigu.com/';})()`));
   await ev("(()=>{const t=document.querySelector('[data-ww-theme-control]');t.value='"+(mode==='day'?'night':'day')+"';t.dispatchEvent(new Event('change'));})()");
   assert.equal(await ev("document.documentElement.dataset.wwTheme"),mode==='day'?'night':'day');
   await ev("(()=>{const t=document.querySelector('[data-ww-theme-control]');t.value='auto';t.dispatchEvent(new Event('change'));})()");
   assert.equal(await ev("document.documentElement.dataset.wwTheme"),mode);
   console.log(mode,label,state.background,'OK');
  }
 }
 assert.deepEqual(errors,[],'uncaught errors');
 console.log('Calendar day/night, 320/390/1280 layouts, filters, month controls and dummy booking href passed.');
}finally{ws?.close();chrome.kill();server.close();await sleep(250);await rm(profile,{recursive:true,force:true}).catch(()=>{});}
