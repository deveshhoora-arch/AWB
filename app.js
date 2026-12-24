const $=id=>document.getElementById(id);
const say=t=>$('msg').textContent=t;
const get=(k,d)=>{try{return JSON.parse(localStorage.getItem(k))??d}catch(e){return d}};
const put=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}};
let cfg=get('hd.cfg',null)||JSON.parse(sessionStorage.getItem('cfg')||'{}');
let list=get('hd.list',[]), selected=get('hd.selected',[]), data=get('hd.data',{}), recent=get('hd.recent',[]), file=null;
let queue=get('dispatchQueue',[]);
const saveQ=()=>put('dispatchQueue',queue);
const keep=()=>{put('hd.list',list);put('hd.selected',selected);put('hd.data',data);put('hd.recent',recent)};
// Variants and cut-off spellings of one courier partner count as the same courier.
const partners={delhi:'Delhivery',shadow:'Shadowfax',ekart:'Ekart',xpressbees:'Xpressbees',bluedart:'Blue Dart',dtdc:'DTDC'};
const canon=c=>{const k=String(c).toLowerCase().replace(/[^a-z]/g,''),p=Object.keys(partners).find(x=>k.startsWith(x));return p?partners[p]:String(c).trim()};
const courierKey=c=>canon(c).toLowerCase();
const chosen=()=>selected.map(id=>data[id]).filter(Boolean);
const open_=()=>chosen().filter(d=>d.state!=='Completed');
const fresh=d=>d.rows.filter(r=>r.scanned&&!r.handed);
async function api(action,extra={}){
  if(!cfg.url||!cfg.key)throw Error('Connect in settings first.');
  const r=await fetch(cfg.url,{method:'POST',body:JSON.stringify({action,key:cfg.key,...extra})});
  const j=await r.json();if(!j.ok)throw Error(j.error||'Request failed');return j;
}
// Completed lists show the 10 newest; "Show more" adds 10.
let oldShown=10,signedShown=10;
const completed=()=>list.filter(m=>m.state==='Completed').reverse().sort((a,b)=>String(b.time||'').localeCompare(String(a.time||'')));
function moreButton(id,total,shown){$(id).hidden=total<=shown;$(id).textContent='Show more ('+(total-shown)+' left)'}
// One line per pickup, so a manifest collected in two visits shows both signed PDFs.
function drawSigned(){
  const all=list.flatMap(m=>(m.handovers||[]).map(h=>({...h,id:m.id,courier:m.courier,state:m.state}))).sort((a,b)=>String(b.time).localeCompare(String(a.time)));
  const rows=all.slice(0,signedShown);
  moreButton('signedMore',all.length,signedShown);
  if(!rows.length){$('signedList').textContent='No signed manifests yet.';return}
  const table=document.createElement('table');
  const add=(tag,values)=>{const tr=table.insertRow();for(const v of values){const c=document.createElement(tag);c.append(v);tr.append(c)}};
  add('th',['Signed PDF','Courier','Pickup time']);
  for(const h of rows){
    const link=document.createElement(h.url?'a':'span');link.textContent=h.id;
    if(h.url){link.href=h.url;link.target='_blank';link.rel='noopener'}
    const note=document.createElement('small');note.style.display='block';note.textContent=(h.count?h.count+' parcel(s)':'closed, no new pickup')+(h.state==='Partial'?', partial':'');
    const cell=document.createElement('div');cell.append(link,note);
    add('td',[cell,canon(h.courier),new Date(h.time).toLocaleString('en-IN',{day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit',hour12:true})]);
  }
  $('signedList').replaceChildren(table);
}
function drawSummary(){
  // Totals need the updated Code.gs; until then show a dash rather than a wrong zero.
  const known=list.every(m=>m.total!==undefined);
  const total=list.reduce((n,m)=>n+(m.total||0),0),picked=list.reduce((n,m)=>n+(m.picked||0),0);
  $('sumTotal').textContent=known?total:'–';$('sumPicked').textContent=known?picked:'–';$('sumPending').textContent=known?total-picked-list.reduce((n,m)=>n+(m.removed||0),0):'–';
}
function drawList(){
  drawSummary();
  drawSigned();
  const first=list.find(m=>selected.includes(m.id));
  $('manlist').replaceChildren();$('oldlist').replaceChildren();
  const older=completed(),visible=older.filter((m,i)=>i<oldShown||selected.includes(m.id));
  moreButton('oldMore',older.length,visible.length);
  for(const m of [...list.filter(m=>m.state!=='Completed'),...visible]){
    const label=document.createElement('label'),box=document.createElement('input'),span=document.createElement('span');
    label.className='pick';box.type='checkbox';box.value=m.id;box.checked=selected.includes(m.id);
    box.disabled=!!first&&courierKey(m.courier)!==courierKey(first.courier);
    box.onchange=()=>select(box.checked?[...selected,m.id]:selected.filter(x=>x!==m.id));
    span.textContent=m.id+' · '+canon(m.courier)+' · '+m.state+(m.state==='Partial'?' ('+(m.total-m.picked-(m.removed||0))+' pending)':'');label.append(box,span);
    $(m.state==='Completed'?'oldlist':'manlist').append(label);
  }
  if(!$('manlist').children.length)$('manlist').textContent=list.length?'No open manifests.':'No manifests loaded yet.';
  const openList=list.filter(m=>m.state!=='Completed');
  $('groups').replaceChildren(...[...new Set(openList.map(m=>canon(m.courier)))].map(c=>{
    const ids=openList.filter(m=>canon(m.courier)===c).map(m=>m.id),b=document.createElement('button');
    b.className='plain';b.textContent='Select all open '+c+' ('+ids.length+')';b.onclick=()=>select(ids);return b}));
  $('oldBox').hidden=!$('oldlist').children.length;
  $('picked').textContent=selected.length?selected.length+' selected, courier '+(first?canon(first.courier):''):'Tick one or more from the same courier.';
}
async function manifests(){
  const j=await api('manifests');list=j.manifests;
  selected=selected.filter(id=>list.some(m=>m.id===id));keep();drawList();
}
async function load(){
  await Promise.all(selected.map(async id=>{
    const j=await api('list',{manifest:id});
    for(const q of queue){const r=q.manifest===id&&j.rows.find(x=>x.awb===q.awb);if(r){r.scanned=true;r.time=q.time}}
    data[id]=j;
  }));
  keep();render();
}
function drawRemoved(rows,left){
  $('removed').replaceChildren(...rows.filter(r=>r.reason&&!r.scanned).map(r=>{
    const li=item(r.awb+' · '+r.manifest+' · '+r.reason);
    if(data[r.manifest].state!=='Completed'){const b=document.createElement('button');b.className='plain';b.textContent='Undo';b.onclick=()=>setReason(r.manifest,r.awb,'');li.append(b)}
    return li}));
  $('close').hidden=!closable().length;
}
const closable=()=>open_().filter(d=>d.rows.some(r=>r.reason)&&d.rows.every(r=>r.handed||(r.reason&&!r.scanned)));
async function setReason(manifest,awb,reason){
  try{data[manifest]=await api('exception',{manifest,awb,reason});keep();await manifests();await load();
    say(reason?awb+' removed: '+reason:awb+' is pending again.');return true;
  }catch(e){
    const text=/Unknown action/.test(e.message)?'Apps Script is still running the old code. Paste the new Code.gs and deploy it as a New version.':e.message;
    say(text);alert('Not removed: '+text);
  }
}
$('exSave').onclick=async()=>{
  const awbs=[...new Set($('exAwb').value.toUpperCase().split(/[\s,;]+/).filter(Boolean))],reason=$('exReason').value.trim();
  if(!awbs.length||!reason)return say('Type the AWB(s) and the reason.');
  $('exSave').disabled=true;
  const picks=[],failed=[],problems=[];let done=0;
  try{
    await flush();await load();
    for(const awb of awbs){
      const hits=open_().flatMap(d=>d.rows.filter(r=>r.awb.toUpperCase()===awb).map(r=>({d,r})));
      const hit=hits.find(h=>!h.r.handed&&!(h.r.reason&&!h.r.scanned));
      const waiting=hit&&queue.some(q=>q.manifest===hit.d.manifest&&q.awb===hit.r.awb);
      if(hit&&!waiting){picks.push(hit);continue}
      failed.push(awb);problems.push(awb+': '+(waiting?'scan is still waiting to sync':hits.length?'already handed over or removed':'not on the selected manifests'));
    }
    const picked=new Set(picks.map(p=>p.r));
    const closing=[...new Set(picks.map(p=>p.d))].filter(d=>d.rows.every(r=>picked.has(r)||r.handed||(r.reason&&!r.scanned))).map(d=>d.manifest);
    if(closing.length&&!confirm('Nothing else will be left on '+closing.join(', ')+'. Remove and close? This cannot be undone.'))return;
    for(const [n,{d,r}] of picks.entries()){
      say('Removing '+(n+1)+' of '+picks.length+'…');
      try{
        data[d.manifest]=await api('exception',{manifest:d.manifest,awb:r.awb,reason});
        recent=recent.filter(x=>!(x.awb===r.awb&&x.manifest===d.manifest));done++;
      }catch(e){failed.push(r.awb);problems.push(r.awb+': '+(/Unknown action|already scanned/.test(e.message)?'Apps Script is still running old code. Deploy the new Code.gs as a New version.':e.message))}
    }
    keep();await manifests();await load();render();
    $('exAwb').value=failed.join(', ');if(!failed.length)$('exReason').value='';
    for(const m of closing)await closeManifests(m);
    const text=done+' parcel(s) removed.'+(problems.length?'\nNot removed:\n'+problems.join('\n'):'');
    say(text);if(problems.length)alert(text);
  }catch(e){say(e.message);alert('Not completed: '+e.message)}
  finally{$('exSave').disabled=false}
};
// Strike through a removed AWB wherever its text is found on the page.
function strike(page,item,color=PDFLib.rgb(.75,.1,.1)){
  const x=item.transform[4],y=item.transform[5]+Math.abs(item.transform[3])*.35;
  page.drawLine({start:{x:x-2,y},end:{x:x+item.width+2,y},thickness:1.2,color});
}
// Starts from the last signed PDF, so earlier signatures stay on it.
async function closedPdf(snapshot){
  const src=await api('original',{manifest:snapshot.manifest,latest:true});
  const bytes=Uint8Array.from(atob(src.pdf),c=>c.charCodeAt(0));
  const doc=await PDFLib.PDFDocument.load(bytes),parsed=await pdfDoc(bytes.slice());
  for(let n=0;n<parsed.numPages;n++){
    for(const item of (await(await parsed.getPage(n+1)).getTextContent()).items)
      if(snapshot.rows.some(r=>r.reason&&!r.scanned&&r.awb===item.str.trim()))strike(doc.getPage(n),item);
  }
  removedPage(doc,await doc.embedFont(PDFLib.StandardFonts.Helvetica),snapshot);
  return b64(await doc.save());
}
function removedPage(doc,font,snapshot){
  const rows=snapshot.rows.filter(r=>r.reason&&!r.scanned);
  let page,y=0;
  for(const [i,r] of rows.entries()){
    if(y<50){page=doc.addPage([595,842]);y=790;page.drawText('Removed parcels - '+snapshot.manifest,{x:40,y,size:16,font});y-=30}
    page.drawText((i+1+'. '+r.awb+' - '+r.reason).replace(/[^\x20-\x7E]/g,'?'),{x:40,y,size:10,font});y-=18;
  }
}
async function closeManifests(only){
  $('close').disabled=true;
  try{await load();
    for(const d of closable().filter(d=>!only||d.manifest===only)){say('Closing '+d.manifest+'…');await api('close',{manifest:d.manifest,pdf:await closedPdf(d)});say(d.manifest+' closed.')}
    await manifests();await load();
  }catch(e){say('Not closed yet: '+e.message+' Tap Close manifest to retry.')}
  $('close').disabled=false;
}
$('close').onclick=()=>closeManifests();
function item(text){const li=document.createElement('li');li.textContent=text;return li}
function render(){
  const all=chosen(), isOpen=open_().length>0;
  const rows=all.flatMap(d=>d.rows.map(r=>({...r,manifest:d.manifest})));
  const done=rows.filter(r=>r.scanned), left=rows.filter(r=>!r.scanned&&!r.reason);
  drawRemoved(rows,left);
  $('active').hidden=!all.length;$('scanArea').hidden=!isOpen;$('handover').hidden=!isOpen||open_().length===closable().length;
  $('title').textContent=all.length===1?all[0].manifest+' · '+canon(all[0].courier)+' · '+all[0].state:all.length?all.length+' manifests · '+canon(all[0].courier):'';
  $('total').textContent=rows.length;$('done').textContent=done.length;$('left').textContent=left.length;
  const tag=r=>all.length>1?' · '+r.manifest:'';
  for(const [id,rs] of [['pending',left],['scanned',done]])
    $(id).replaceChildren(...rs.map(r=>item(r.awb+tag(r)+((r.handed?' · already picked up':'')+(r.time?' · '+new Date(r.time).toLocaleString():'')))));
  const mine=recent.filter(r=>selected.includes(r.manifest));
  const status=r=>queue.some(q=>q.manifest===r.manifest&&q.awb===r.awb)?'Waiting to sync':'✓ Saved to sheet';
  $('recent').replaceChildren(...mine.map(r=>item(r.awb+' · '+r.manifest+' · '+new Date(r.time).toLocaleTimeString()+' · '+status(r))));
  $('last').hidden=!mine.length;
  if(mine.length){const b=document.createElement('b'),s=document.createElement('small');b.textContent=mine[0].awb;
    s.textContent=mine[0].manifest+' · '+new Date(mine[0].time).toLocaleString()+' · '+status(mine[0]);$('last').replaceChildren('Last scan',b,s)}
}
async function select(ids){
  await stop();selected=ids;keep();clearSig();$('ack').checked=false;drawList();render();
  try{await load();say(ids.length?'Selection saved.':'Select a manifest.')}catch(e){say('Showing saved data. '+e.message)}
}
$('url').value=cfg.url||'';$('key').value=cfg.key||'';$('setup').open=!cfg.url||!cfg.key;
if(cfg.key)put('hd.cfg',cfg);
$('connect').onclick=async()=>{const old=cfg;try{
  const url=$('url').value.trim();if(!/^https:\/\/script\.google\.com\/macros\/s\/.+\/exec$/.test(url))throw Error('Enter the deployed /exec URL.');
  cfg={url,key:$('key').value};
  const j=await api('manifests');
  if(old.url&&old.url!==url){selected=[];data={};recent=[]}
  list=j.manifests;put('hd.cfg',cfg);keep();drawList();render();if(selected.length)await load();$('setup').open=false;say('Connected.');
}catch(e){cfg=old;say(e.message)}};
$('forget').onclick=()=>{cfg={url:cfg.url};put('hd.cfg',cfg);sessionStorage.removeItem('cfg');$('key').value='';say('Key removed from this device.')};
$('refresh').onclick=()=>manifests().then(load).then(()=>say('Refreshed.')).catch(e=>say(e.message));
$('none').onclick=()=>select([]);
async function pdfDoc(bytes){
  if(!window.pdfjsLib)throw Error('PDF library unavailable');
  pdfjsLib.GlobalWorkerOptions.workerSrc='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
  return pdfjsLib.getDocument({data:bytes,isEvalSupported:false}).promise;
}
// Courier names can contain digits and hyphens. The "To Be Filled By" line has the full name on one line.
function courierName(text){
  const m=text.match(/To\s+Be\s+Filled\s+By\s+(.+?)\s+Logistics\s+Executive/i)
    ||text.match(/Courier\s*:\s*(.+?)(?=\s{2,}|\s+(?:Manifest|Total|Seller|Date|Generated|S\.?\s?no)\b|\s*$)/i);
  return m?m[1].replace(/\s+/g,' ').trim():'';
}
async function read(file){
  const pdf=await pdfDoc(await file.arrayBuffer());let text='',awbs=[],col=null;
  for(let n=1;n<=pdf.numPages;n++){
    const items=(await(await pdf.getPage(n)).getTextContent()).items;
    text+=items.map(i=>i.str).join(' ')+' ';
    const mid=i=>i.transform[4]+i.width/2;
    const head=items.find(i=>/^\s*awb\s*(no|number)?\.?\s*$/i.test(i.str));
    if(head)col=mid(head);
    if(col!==null)for(const i of items){
      const m=Math.abs(mid(i)-col)<55&&i.str.match(/\b(?=[A-Z0-9]*\d{6})[A-Z0-9]{8,22}\b/i);
      if(m)awbs.push(m[0]);
    }
  }
  return {awbs:[...new Set(awbs)],id:(text.match(/Manifest ID\s*:?\s*([A-Z0-9-]+)/i)||[])[1]||'',
    courier:courierName(text),
    count:(text.match(/Total shipments to dispatch\s*:?\s*(\d+)/i)||[])[1]};
}
const b64=bytes=>{let s='';const b=new Uint8Array(bytes);for(let i=0;i<b.length;i+=8192)s+=String.fromCharCode(...b.subarray(i,i+8192));return btoa(s)};
// Upload screen: a batch of PDFs, kept (files included) across reloads.
let batch=[],saving=false;
function store(op,value){return new Promise(res=>{try{
  const o=indexedDB.open('hoora-dispatch',1);o.onupgradeneeded=()=>o.result.createObjectStore('f');o.onerror=()=>res(null);
  o.onsuccess=()=>{const t=o.result.transaction('f','readwrite'),f=t.objectStore('f');
    const q=op==='put'?f.put(value,'batch'):f.get('batch');t.oncomplete=()=>res(q.result);t.onerror=()=>res(null)};
}catch(e){res(null)}})}
const keepBatch=()=>store('put',batch);
function drawBatch(){
  $('batch').replaceChildren(...batch.map(m=>{
    const card=document.createElement('div');card.className='card';
    const el=(tag,text)=>{const n=document.createElement(tag);n.textContent=text||'';card.append(n);return n};
    el('b',m.file.name);
    const info=el('small');info.style.display='block';
    const describe=()=>{const n=m.awbs.split(/\s+/).filter(Boolean).length;info.textContent=n+' AWBs'+(m.count?' of '+m.count+' expected':'')+(m.count&&n!=m.count?', check this one':'')};
    for(const [k,name,tag] of [['id','Manifest ID','input'],['courier','Courier','input'],['awbs','AWBs, one per line','textarea']]){
      const label=el('label',name),f=document.createElement(tag);f.value=m[k];if(k==='awbs')f.rows=4;f.disabled=saving;
      f.oninput=()=>{m[k]=f.value;describe();keepBatch()};label.append(f);
    }
    describe();
    if(m.error)el('small','Not saved: '+m.error).style.color='#b42318';
    const x=el('button','Remove');x.className='plain';x.disabled=saving;x.onclick=()=>{batch=batch.filter(y=>y!==m);keepBatch();drawBatch()};
    return card;
  }));
  $('saveAll').hidden=!batch.length;$('saveAll').disabled=$('files').disabled=saving;
  $('saveAll').textContent='Save all '+batch.length+' manifest(s)';
  $('tabUpload').textContent='Dashboard'+(batch.length?' ('+batch.length+')':'');
}
$('files').onchange=async()=>{
  const files=[...$('files').files];$('files').value='';
  for(const [i,f] of files.entries()){
    say('Reading PDF '+(i+1)+' of '+files.length+'…');
    const m={file:f,id:'',courier:'',awbs:'',count:''};
    try{const r=await read(f);Object.assign(m,{id:r.id,courier:canon(r.courier),awbs:r.awbs.join('\n'),count:r.count||''})}
    catch(e){m.error='PDF extraction failed. Fill in the fields by hand.'}
    batch.push(m);drawBatch();
  }
  keepBatch();say(files.length+' PDF(s) read. Review them, then save.');
};
$('saveAll').onclick=async()=>{
  saving=true;drawBatch();let saved=0;const total=batch.length;
  for(const m of [...batch]){
    try{
      const manifest=m.id.trim(),courier=m.courier.trim(),awbs=m.awbs.trim().split(/\s+/).filter(Boolean);
      if(!manifest||!courier||!awbs.length)throw Error('Manifest ID, courier and AWBs are required.');
      say('Saving '+manifest+'…');
      await api('upload',{manifest,courier,awbs,pdf:b64(await m.file.arrayBuffer())});
      batch=batch.filter(y=>y!==m);saved++;keepBatch();
    }catch(e){m.error=e.message;keepBatch()}
  }
  saving=false;drawBatch();await manifests().catch(()=>{});
  say(saved+' of '+total+' saved.'+(batch.length?' Check the ones still listed.':' Open Dispatch to scan them.'));
};
store('get').then(async b=>{
  if(!b)return;batch=[...b,...batch];drawBatch();
  // Fill couriers that an earlier version could not read.
  for(const m of batch.filter(m=>!m.courier)){
    try{m.courier=canon((await read(m.file)).courier);if(m.courier)delete m.error}catch(e){}
  }
  keepBatch();drawBatch();
});
function screen_(){const tab=['#upload','#signed'].includes(location.hash)?location.hash.slice(1):'dispatch';
  for(const name of ['dispatch','upload','signed']){
    $(name+'Screen').hidden=name!==tab;
    $('tab'+name[0].toUpperCase()+name.slice(1)).setAttribute('aria-current',name===tab?'page':'false');
  }
  $('settingsBox').hidden=tab!=='signed';
  $('overview').hidden=tab!=='upload';
  if(tab!=='dispatch')stop();
  if(tab!=='dispatch'&&cfg.url&&cfg.key)manifests().catch(e=>say('Showing saved list. '+e.message));
}
for(const name of ['Dispatch','Upload','Signed'])$('tab'+name).onclick=()=>location.hash=name.toLowerCase();
$('signedRefresh').onclick=()=>manifests().then(()=>say('Refreshed.')).catch(e=>say(e.message));
window.addEventListener('hashchange',screen_);
const fields=['fe','phone'];
const saveDraft=()=>put('hd.draft',Object.fromEntries(fields.map(k=>[k,$(k).value])));
const draft=get('hd.draft',{});
for(const k of fields){$(k).value=draft[k]||'';$(k).addEventListener('input',saveDraft)}
let flushing=false;
async function flush(){
  if(flushing)return;flushing=true;let rejected='';
  try{while(queue.length){const q=queue[0];
      try{await api('scan',{manifest:q.manifest,awb:q.awb,time:q.time})}
      catch(e){if(!/locked|was removed|not on this manifest|Select an existing/i.test(e.message))throw e;
        rejected='Not saved: '+q.awb+' ('+e.message+')';recent=recent.filter(r=>!(r.awb===q.awb&&r.manifest===q.manifest))}
      queue.shift();saveQ();keep();render();
    }
    await load();if(rejected)say(rejected);
  }catch(e){say('Queue retained for retry: '+e.message)}finally{flushing=false}
}
// Beeps are generated in the browser, so no sound file is needed. They must be unlocked by a tap.
let audio=null;
function unlockSound(){try{audio=audio||new (window.AudioContext||window.webkitAudioContext)();audio.resume()}catch(e){}}
function beep(ok){
  if(!audio)return;
  const o=audio.createOscillator(),g=audio.createGain(),t=audio.currentTime;
  o.type='square';o.frequency.value=ok?1800:300;g.gain.value=.25;
  o.connect(g);g.connect(audio.destination);o.start(t);o.stop(t+(ok?.12:.4));
}
function scan(v){
  const awb=v.trim();if(!open_().length||!awb)return;
  const hits=chosen().flatMap(d=>d.rows.filter(r=>r.awb===awb).map(r=>({d,r})));
  if(!hits.length){beep(false);say('Invalid AWB for the selected manifests: '+awb);return}
  const hit=hits.find(h=>h.d.state!=='Completed'&&!h.r.scanned&&!h.r.reason);
  if(!hit){beep(false);say(hits[0].r.reason&&!hits[0].r.scanned?awb+' was removed ('+hits[0].r.reason+'). Tap Undo first.':'Duplicate or locked scan: '+awb);return}
  const time=new Date().toISOString(),manifest=hit.d.manifest;
  queue.push({manifest,awb,time});saveQ();hit.r.scanned=true;hit.r.time=time;
  recent=[{awb,manifest,time},...recent].slice(0,50);keep();render();beep(true);say('Queued '+awb+' on '+manifest);flush();
}
$('scan').onclick=()=>{unlockSound();scan($('code').value);$('code').value=''};
$('code').onkeydown=e=>{if(e.key==='Enter')$('scan').click()};
$('retry').onclick=flush;window.addEventListener('online',flush);
let scanner=null,running=false,last='',lastAt=0;
async function stop(){if(running){try{await scanner.stop()}catch(e){}running=false}$('camera').textContent='Start camera'}
$('camera').onclick=async()=>{if(running)return stop();
  unlockSound();
  try{scanner=scanner||new Html5Qrcode('reader');await scanner.start({facingMode:'environment'},{fps:10,qrbox:(w,h)=>({width:Math.floor(w*.9),height:Math.max(60,Math.floor(Math.min(h*.6,w*.35)))})},
    t=>{const now=Date.now();if(t!==last||now-lastAt>3000)scan(t);last=t;lastAt=now},()=>{});
    running=true;$('camera').textContent='Stop camera';
  }catch(e){say('Camera unavailable. Use manual entry.')}};
const canvas=$('sig'),ctx=canvas.getContext('2d');let drawing=false,signed=false;
function clearSig(){ctx.clearRect(0,0,canvas.width,canvas.height);signed=false;drawing=false}
function point(e){const r=canvas.getBoundingClientRect();return [(e.clientX-r.left)*canvas.width/r.width,(e.clientY-r.top)*canvas.height/r.height]}
canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);drawing=true;ctx.beginPath();ctx.moveTo(...point(e));ctx.lineWidth=4;ctx.lineCap='round';ctx.strokeStyle='#13233d'};
canvas.onpointermove=e=>{if(drawing){ctx.lineTo(...point(e));ctx.stroke();signed=true}};
canvas.onpointerup=canvas.onpointercancel=()=>drawing=false;$('clear').onclick=clearSig;
// Full-screen signing: on Done, the ink is cropped and fitted into the handover signature box.
const big=$('big'),bx=big.getContext('2d');let box=null,pen=false;
const ratio=()=>window.devicePixelRatio||1;
function sizePad(){
  const r=big.getBoundingClientRect(),w=Math.round(r.width*ratio()),h=Math.round(r.height*ratio());
  if(!w||!h||(w===big.width&&h===big.height))return;
  if(!big.width||!big.height)box=null;
  const old=document.createElement('canvas');old.width=big.width;old.height=big.height;old.getContext('2d').drawImage(big,0,0);
  const k=box?Math.min(1,w/old.width,h/old.height):1;big.width=w;big.height=h;
  if(box){bx.drawImage(old,0,0,old.width*k,old.height*k);box=box.map(v=>v*k)}
}
function clearPad(){bx.clearRect(0,0,big.width,big.height);box=null;pen=false}
function at(e){const r=big.getBoundingClientRect();return [(e.clientX-r.left)*big.width/r.width,(e.clientY-r.top)*big.height/r.height]}
function grow([x,y]){box=box?[Math.min(box[0],x),Math.min(box[1],y),Math.max(box[2],x),Math.max(box[3],y)]:[x,y,x,y]}
big.onpointerdown=e=>{big.setPointerCapture(e.pointerId);pen=true;const p=at(e);bx.beginPath();bx.moveTo(...p);bx.lineWidth=5*ratio();bx.lineCap=bx.lineJoin='round';bx.strokeStyle='#13233d'};
big.onpointermove=e=>{if(!pen)return;const p=at(e);bx.lineTo(...p);bx.stroke();grow(p)};
big.onpointerup=big.onpointercancel=()=>pen=false;
$('zoom').onclick=()=>{$('pad').showModal();sizePad();clearPad()};
window.addEventListener('resize',()=>{if($('pad').open)sizePad()});
$('padClear').onclick=clearPad;$('padCancel').onclick=()=>$('pad').close();
$('padDone').onclick=()=>{
  if(box){
    const m=8*ratio(),x=Math.max(0,box[0]-m),y=Math.max(0,box[1]-m);
    const w=Math.min(big.width,box[2]+m)-x,h=Math.min(big.height,box[3]+m)-y;
    // On an upright phone the FE writes bottom to top, so turn a tall signature upright.
    const turn=big.height>big.width&&h>w,tw=turn?h:w,th=turn?w:h,k=Math.min(canvas.width/tw,canvas.height/th,2);
    clearSig();ctx.save();ctx.translate(canvas.width/2,canvas.height/2);if(turn)ctx.rotate(Math.PI/2);
    ctx.drawImage(big,x,y,w,h,-w*k/2,-h*k/2,w*k,h*k);ctx.restore();signed=true;
  }
  $('pad').close();
};
// Cut the blank margin off the signature so it fills the line on the manifest.
async function trimInk(url){
  const im=new Image();im.src=url;await im.decode();
  const c=document.createElement('canvas');c.width=im.width;c.height=im.height;
  const g=c.getContext('2d');g.drawImage(im,0,0);const d=g.getImageData(0,0,c.width,c.height).data;
  let l=c.width,t=c.height,r=0,b=0;
  for(let y=0;y<c.height;y++)for(let x=0;x<c.width;x++)if(d[(y*c.width+x)*4+3]>20){l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y)}
  if(r<=l||b<=t)return url;
  const out=document.createElement('canvas');out.width=r-l+1;out.height=b-t+1;
  out.getContext('2d').drawImage(c,l,t,out.width,out.height,0,0,out.width,out.height);
  return out.toDataURL('image/png');
}
async function signedPdf(snapshot, when, signature){
  const original=await api('original',{manifest:snapshot.manifest});
  const bytes=Uint8Array.from(atob(original.pdf),c=>c.charCodeAt(0));
  const doc=await PDFLib.PDFDocument.load(bytes);
  const parsed=await pdfDoc(bytes.slice());
  const font=await doc.embedFont(PDFLib.StandardFonts.Helvetica);
  const img=await doc.embedPng(await trimInk(signature));
  let marked=new Set();
  const clean=t=>String(t).replace(/\s/g,' ').replace(/[^\x20-\x7E]/g,'?');
  const picked=fresh(snapshot).length,earlier=snapshot.rows.filter(r=>r.handed).length;
  const pickupTime=clean(when.toLocaleString('en-IN',{day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',hour12:true}));
  // What goes on each blank line of the courier's box, found by its printed label.
  const blanks={pickuptime:pickupTime,fename:clean($('fe').value.trim()),fesignature:img,fephone:clean($('phone').value.trim()),totalitemspicked:picked+' / '+snapshot.rows.length};
  const filled=new Set();
  let layout={start:.176,width:.222,text:5,sig:3,tickX:-9,tickY:2};
  for(let n=0;n<parsed.numPages;n++){
    const p=await parsed.getPage(n+1),items=(await p.getTextContent()).items;
    // Each platform draws its blank lines and AWB tick box in different places.
    if(items.some(i=>/shiprocket/i.test(i.str)))layout={start:.137,width:.16,text:.5,sig:0,tickX:-12,tickY:6};
    const page=doc.getPage(n);
    for(const item of items){
      const text=item.str.trim(),row=snapshot.rows.find(r=>r.awb===text);
      if(row&&row.reason&&!row.scanned){strike(page,item);continue}
      if(row&&row.handed){strike(page,item,PDFLib.rgb(.45,.45,.45));marked.add(row.awb);continue}
      if(row&&!marked.has(row.awb)){
        // Draw a small status mark just to the left of the AWB text.
        const x=item.transform[4]+layout.tickX,y=item.transform[5]+layout.tickY;
        // Green: collected now. Red: still pending.
        const color=row.scanned?PDFLib.rgb(0,.45,.22):PDFLib.rgb(.75,.1,.1);
        if(x>4){
          if(row.scanned){
            page.drawLine({start:{x,y:y+2},end:{x:x+3,y:y-1},thickness:1,color});
            page.drawLine({start:{x:x+3,y:y-1},end:{x:x+8,y:y+6},thickness:1,color});
          }else page.drawText('X',{x,y,size:7,font,color});
          marked.add(row.awb);
        }
      }
    }
    // Blank lines start about 17.6% of the page width to the right of their label and are 22% wide.
    const W=page.getWidth(),unit=W/595;
    for(const item of items){
      const name=item.str.toLowerCase().replace(/[^a-z]/g,''),value=blanks[name];
      if(!value)continue;
      const x=item.transform[4]+W*layout.start+4*unit,y=item.transform[5],room=W*layout.width-8*unit;
      if(value===img){
        const k=Math.min(room/img.width,21*unit/img.height);
        page.drawImage(img,{x:x+(room-img.width*k)/2,y:y+layout.sig*unit,width:img.width*k,height:img.height*k});
      }else{
        const size=Math.min(10*unit,room/font.widthOfTextAtSize(value,1));
        page.drawText(value,{x,y:y+layout.text*unit,size,font});
      }
      filled.add(name);
    }
  }
  // A summary page follows the filled manifest.
  const receipt=doc.addPage([595,842]);
  let y=790;
  function line(s,size=12){const safe=String(s).replace(/[^\x20-\x7E]/g,'?');receipt.drawText(safe.slice(0,90),{x:40,y,size,font});y-=size+10}
  line('Courier handover confirmation',18);line('Manifest: '+snapshot.manifest);
  line('Courier: '+snapshot.courier);line('Pickup: '+pickupTime);
  line('Picked up in this handover: '+picked+' / '+snapshot.rows.length);
  if(earlier)line('Picked up earlier: '+earlier);
  line('FE name: '+$('fe').value.trim());line('FE phone: '+$('phone').value.trim());
  line('Pending: '+snapshot.rows.filter(r=>!r.scanned&&!r.reason).length);
  line(filled.size===5?'FE signature':'Some manifest fields were not found. FE signature');
  receipt.drawImage(img,{x:40,y:y-65,width:195,height:65});
  removedPage(doc,font,snapshot);
  return b64(await doc.save());
}
$('complete').onclick=async()=>{
  const targets=open_().map(d=>d.manifest);
  if(!targets.length)return;
  const feName=$('fe').value.trim(),phone=$('phone').value.trim();
  if(!feName||!/^\+?[0-9 ()-]{7,20}$/.test(phone)||!signed)return say('Enter FE name, valid phone and signature.');
  if(flushing||queue.some(q=>targets.includes(q.manifest)))return say('Sync queued scans before handover.');
  $('complete').disabled=true;let finished=0;
  try{
    await load();
    const left=m=>data[m].rows.filter(r=>!r.scanned&&!r.reason).map(r=>r.awb);
    // Manifests with nothing newly scanned stay as they are.
    const ready=targets.filter(m=>data[m].state!=='Completed'&&fresh(data[m]).length);
    if(!ready.length)throw Error('Scan at least one parcel before handover.');
    if(ready.some(m=>left(m).length)&&!$('ack').checked)throw Error('Acknowledge pending parcels before signing.');
    const when=new Date(),signature=canvas.toDataURL('image/png');
    // The saved image gets a white background so it is readable in Drive; the PDF keeps the clear one.
    const white=document.createElement('canvas');white.width=canvas.width;white.height=canvas.height;
    const wx=white.getContext('2d');wx.fillStyle='#fff';wx.fillRect(0,0,white.width,white.height);wx.drawImage(canvas,0,0);
    const saved=white.toDataURL('image/png');
    for(const m of ready){
      say('Preparing signed PDF for '+m+' ('+(finished+1)+' of '+ready.length+')…');
      const pending=left(m),pdf=await signedPdf(data[m],when,signature);
      await api('complete',{manifest:m,feName,phone,signature:saved,pdf,pending,ack:$('ack').checked});
      finished++;
    }
    clearSig();$('fe').value=$('phone').value='';saveDraft();await manifests();await load();$('ack').checked=false;say('Handover saved for '+finished+' manifest(s).'+(ready.some(m=>data[m].state==='Partial')?' Pending parcels remain under Partial.':''));
  }catch(e){
    await manifests().then(load).catch(()=>{});
    say((finished?finished+' manifest(s) completed. Press again for the rest. ':'')+e.message);
  }finally{$('complete').disabled=false}
};
setInterval(()=>{if(open_().length&&!flushing&&!queue.length)load().catch(()=>{})},30000);
$('oldMore').onclick=()=>{oldShown+=10;drawList()};
$('signedMore').onclick=()=>{signedShown+=10;drawSigned()};
if(!cfg.url||!cfg.key){history.replaceState(null,'','#signed');say('Connect in settings at the bottom of the Signed tab.')}
drawList();render();drawBatch();screen_();
if(cfg.url&&cfg.key)manifests().then(load).then(()=>say('Connected.')).then(flush).catch(e=>say('Showing saved data. '+e.message));
