'use strict';
/* BooJho BZU - live quiz competitions. Static site, no accounts and no own server.
   Host and players exchange small messages through free public MQTT relays (WebSocket). Several relays are used at once
   and duplicates are dropped, so the game keeps working if one relay is blocked or down.
   Hosting is protected by an admin passcode (PBKDF2 hash in config.js). */
(()=>{
const $=id=>document.getElementById(id),app=$('app');
const h=(t,a={},...k)=>{const e=document.createElement(t);for(const[x,v]of Object.entries(a)){if(v==null||v===false)continue;if(x==='class')e.className=v;else if(x.startsWith('on'))e[x]=v;else e.setAttribute(x,v)}k.flat().forEach(c=>{if(c!=null&&c!==false)e.append(c instanceof Node?c:document.createTextNode(c))});return e};
const SH=['\u25B2','\u25C6','\u25CF','\u25A0'],NS='boojho-bzu-v3',NL='\n',ONLINE_MS=15000,MAXQ=100,MAXR=8;
const BROKERS=['wss://broker.hivemq.com:8884/mqtt','wss://broker.emqx.io:8084/mqtt','wss://test.mosquitto.org:8081'];
const {SAMPLE,BANKS}=window.BJ,CFG=window.BJ_CONFIG||{};
const LVN=['Any level','Easy','Medium','Hard'];
let net=null,G=null,S={ph:'lobby'},MY={sc:0,rank:0,last:null,rs:0},meE=-2,ME={},myAns=null,tRecv=0,myCid='',joined=false,got=false;
let tick=null,hostTick=null,sweepT=null,hbT=null,joinT=null,gen=0,RD=[],HINTS=[],fails=0,lockUntil=0;
const rid=()=>Math.random().toString(36).slice(2,10)+Date.now().toString(36).slice(-3);
const shuffle=a=>{a=a.slice();for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};

/* ---------- relay layer ---------- */
function openNet(onMsg){
 const clients=[],seen=new Set(),subs=[];let closed=false,rOk,rNo;
 const ready=new Promise((a,b)=>{rOk=a;rNo=b});
 const timer=setTimeout(()=>{if(!clients.some(c=>c.connected))rNo(new Error('timeout'))},10000);
 BROKERS.forEach(url=>{
  let c;try{c=mqtt.connect(url,{clientId:'bj_'+rid(),clean:true,keepalive:30,reconnectPeriod:3000,connectTimeout:8000})}catch(e){return}
  clients.push(c);
  c.on('connect',()=>{clearTimeout(timer);subs.forEach(t=>c.subscribe(t));rOk()});
  c.on('message',(topic,buf)=>{if(closed)return;let m;try{m=JSON.parse(buf.toString())}catch(e){return}
   if(!m||typeof m!=='object'||typeof m.i!=='string'||seen.has(m.i))return;seen.add(m.i);
   if(seen.size>3000){const a=[...seen].slice(-1500);seen.clear();a.forEach(x=>seen.add(x))}onMsg(topic,m)});
  c.on('error',()=>{});
 });
 return{ready,
  sub(t){subs.push(t);clients.forEach(c=>{if(c.connected)c.subscribe(t)})},
  pub(t,m){m.i=rid();const s=JSON.stringify(m);clients.forEach(c=>{if(c.connected)c.publish(t,s)})},
  up(){return clients.filter(c=>c.connected).length},
  close(){closed=true;clearTimeout(timer);clients.forEach(c=>{try{c.end(true)}catch(e){}})}};
}
const needNet=()=>{if(typeof mqtt==='undefined'){fail('The connection library could not load. Check your internet connection and reload.');return false}return true};
const tH=pin=>NS+'/'+pin+'/h',tAll=pin=>NS+'/'+pin+'/all',tP=(pin,c)=>NS+'/'+pin+'/p/'+c;

/* ---------- questions: parse, text, import ---------- */
const LVL=v=>{v=String(v||'').trim().toLowerCase();return v==='easy'||v==='1'?1:v==='medium'||v==='2'?2:v==='hard'||v==='3'?3:0};
function parse(t){const out=[];for(const b of t.split(/\n\s*\n/)){const L=b.trim().split(NL).map(s=>s.trim()).filter(Boolean);if(!L.length)continue;let q='',o=[],ak='',topic='',lv=0,m;
 for(const l of L){
  if(m=l.match(/^([A-D])[).]\s*(.+)$/i))o.push({k:m[1].toUpperCase(),t:m[2]});
  else if(m=l.match(/^answer\s*[:\-]\s*([A-D])/i))ak=m[1].toUpperCase();
  else if(m=l.match(/^(?:topic|category)\s*[:\-]\s*(.+)$/i))topic=m[1].trim().slice(0,40);
  else if(m=l.match(/^(?:level|difficulty)\s*[:\-]\s*(\w+)/i))lv=LVL(m[1]);
  else if(!o.length)q+=(q?' ':'')+l.replace(/^(Q?\d+[.)]|Q:)\s*/i,'')}
 const a=o.findIndex(x=>x.k===ak);if(!q||o.length<2||o.length>4||a<0)throw new Error('Check this question: \u201C'+(q||L[0]).slice(0,50)+'\u2026\u201D \u2014 it needs 2\u20134 options (A\u2013D) and an \u201CAnswer: X\u201D line.');out.push({t:q,o:o.map(x=>x.t),a,topic,lv})}
 if(!out.length)throw new Error('Add at least one question.');return out}
const toText=qs=>qs.map(q=>[q.t,...q.o.map((t,i)=>'ABCD'[i]+') '+t),'Answer: '+'ABCD'[q.a],q.topic?'Topic: '+q.topic:'',q.lv?'Level: '+LVN[q.lv]:''].filter(Boolean).join(NL)).join(NL+NL);
function csvRows(text){const rows=[];let r=[],c='',q=false;text=text.replace(/^\uFEFF/,'');
 for(let i=0;i<text.length;i++){const ch=text[i];
  if(q){if(ch==='"'){if(text[i+1]==='"'){c+='"';i++}else q=false}else c+=ch}
  else if(ch==='"')q=true;else if(ch===','){r.push(c);c=''}
  else if(ch==='\n'||ch==='\r'){if(ch==='\r'&&text[i+1]==='\n')i++;r.push(c);c='';rows.push(r);r=[]}else c+=ch}
 if(c!==''||r.length){r.push(c);rows.push(r)}return rows.filter(r=>r.some(x=>String(x).trim()))}
function rowsToText(rows){
 if(!rows.length)throw new Error('The file is empty.');
 const norm=s=>String(s==null?'':s).trim();
 const head=rows[0].map(c=>norm(c).toLowerCase());let start=0,idx={q:0,a:1,b:2,c:3,d:4,ans:5,topic:6,lv:7};
 if(head.some(c=>c==='question'||c==='questions')){start=1;const f=(...n)=>head.findIndex(c=>n.includes(c));
  idx={q:f('question','questions'),a:f('a','option a','optiona','option 1'),b:f('b','option b','optionb','option 2'),c:f('c','option c','optionc','option 3'),d:f('d','option d','optiond','option 4'),ans:f('answer','correct','correct answer'),topic:f('topic','category'),lv:f('level','difficulty')}}
 const out=[];
 for(let r=start;r<rows.length;r++){const row=rows[r],g=i=>i>=0?norm(row[i]):'';
  const opts=[g(idx.a),g(idx.b),g(idx.c),g(idx.d)];while(opts.length&&!opts[opts.length-1])opts.pop();
  const q=g(idx.q);if(!q&&!opts.length)continue;
  const ans=g(idx.ans);const a=/^[A-Da-d]$/.test(ans)?'ABCD'.indexOf(ans.toUpperCase()):opts.findIndex(o=>o.toLowerCase()===ans.toLowerCase());
  if(!q||opts.length<2||opts.some(o=>!o)||a<0||a>=opts.length)throw new Error('Row '+(r+1)+' is not valid: it needs a question, 2\u20134 options and the correct answer (A\u2013D).');
  out.push({t:q,o:opts,a,topic:g(idx.topic).slice(0,40),lv:LVL(g(idx.lv))})}
 if(!out.length)throw new Error('No questions found in the file.');return toText(out)}
const TEMPLATE='Question,A,B,C,D,Answer,Topic,Level\n"Which gas contributes most to human-caused warming?","Carbon dioxide","Nitrogen","Argon","Oxygen",A,Climate Change,Easy\n"BOD stands for:","Biological Oxygen Demand","Basic Organic Decay","Bacterial Output Density","Biochemical Oxygen Deficit",A,Pollution Control,Medium\n';
function loadScript(urls){return new Promise((res,rej)=>{let i=0;const next=()=>{if(i>=urls.length)return rej(new Error('Could not load the Excel reader. Save the sheet as CSV and import that instead.'));const s=document.createElement('script');s.src=urls[i++];s.onload=res;s.onerror=()=>{s.remove();next()};document.head.append(s)};next()})}
const ensureXlsx=async()=>{if(window.XLSX)return;await loadScript(['https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js','https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js'])};
async function importFile(f){
 try{const ext=(f.name.split('.').pop()||'').toLowerCase();let text;
  if(ext==='xlsx'||ext==='xls'){await ensureXlsx();const wb=XLSX.read(await f.arrayBuffer(),{type:'array'});text=rowsToText(XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]],{header:1,raw:false,defval:''}))}
  else{const raw=await f.text();text=ext==='csv'?rowsToText(csvRows(raw)):raw}
  const n=parse(text).length;$('qs').value=text;refreshHints();msg('Imported '+n+' question'+(n===1?'':'s')+' from '+f.name+'. Choose \u201CMy custom questions\u201D as the source in a round to use them.')
 }catch(e){msg(e.message)}}

/* ---------- helpers ---------- */
const LS={get(){try{return JSON.parse(localStorage.getItem('boojho.sets')||'{}')}catch(e){return{}}},set(o){try{localStorage.setItem('boojho.sets',JSON.stringify(o))}catch(e){}}};
const msg=t=>{const e=$('herr');if(e)e.textContent=t||''};
function dl(name,text,type){const a=h('a',{href:URL.createObjectURL(new Blob([text],{type})),download:name});document.body.append(a);a.click();a.remove()}
const logo=()=>h('div',{class:'logo'},h('span',{class:'bj'},'BooJho'),h('span',{class:'bz'},'BZU'));
const lb=rows=>h('ul',{class:'lb'},rows.map((r,i)=>h('li',{},h('span',{},(i+1)+'. '+r.n+(r.t?' \u00B7 '+r.t:'')),h('b',{},r.s))));
function cleanup(){gen++;[tick,hostTick,sweepT,hbT,joinT].forEach(clearInterval);tick=hostTick=sweepT=hbT=joinT=null;try{net&&net.close()}catch(e){}net=null;G=null;joined=false;got=false}
function fail(m){cleanup();home(m)}

/* ---------- admin passcode ---------- */
const hex=b=>[...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('');
const unhex=s=>new Uint8Array(s.match(/../g).map(x=>parseInt(x,16)));
async function derive(pass,saltHex,iter){const k=await crypto.subtle.importKey('raw',new TextEncoder().encode(pass),'PBKDF2',false,['deriveBits']);return hex(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:unhex(saltHex),iterations:iter},k,256))}
const unlocked=()=>{try{return sessionStorage.getItem('bj.admin')==='1'}catch(e){return false}};
function passForm(){
 const out=h('div',{});
 const inp=h('input',{id:'npw',type:'password',placeholder:'New passcode (at least 10 characters)',autocomplete:'new-password'});
 const btn=h('button',{onclick:async()=>{out.innerHTML='';const p=inp.value;
  if(p.length<10){out.append(h('p',{class:'err'},'Use at least 10 characters.'));return}
  const salt=hex(crypto.getRandomValues(new Uint8Array(16))),iter=150000,hash=await derive(p,salt,iter);
  const line="window.BJ_CONFIG={ADMIN:{salt:'"+salt+"',iter:"+iter+",hash:'"+hash+"'}};";
  out.append(h('p',{class:'note'},'On GitHub, open config.js, replace its whole content with this line, and commit. The new passcode works after about a minute. Keep the passcode somewhere safe: it cannot be recovered from this line.'),h('pre',{class:'cfg'},line),h('button',{class:'ghost sm',onclick:()=>{try{navigator.clipboard.writeText(line)}catch(e){}}},'Copy line'))}},'Create config line');
 return h('div',{},h('label',{},'New passcode'),inp,h('p',{},btn),out)}
function hostEntry(){if(unlocked())hostSetup();else adminGate()}
function adminGate(m){
 cleanup();app.innerHTML='';app.append(logo());const A=CFG.ADMIN;
 if(!window.crypto||!crypto.subtle){app.append(h('p',{class:'err'},'The passcode check needs a secure (https) page. Open the site from its https address.'),h('button',{onclick:()=>home()},'Back'));return}
 if(!A||!A.hash){app.append(h('div',{class:'card'},h('h2',{},'Admin passcode not set'),h('p',{class:'hint'},'Hosting is locked until an admin passcode is set. Create one below, then paste the line it gives you into config.js in the repository.'),passForm()),h('button',{onclick:()=>home()},'Back'));return}
 const inp=h('input',{id:'apw',type:'password',autocomplete:'current-password',onkeydown:e=>{if(e.key==='Enter')go()}});
 const go=async()=>{const e=$('aerr'),now=Date.now();
  if(now<lockUntil){e.textContent='Too many attempts. Wait '+Math.ceil((lockUntil-now)/1000)+' s.';return}
  const pw=inp.value;if(!pw)return;e.textContent='Checking\u2026';
  let ok=false;try{ok=(await derive(pw,A.salt,A.iter))===A.hash}catch(x){}
  if(ok){fails=0;try{sessionStorage.setItem('bj.admin','1')}catch(x){}hostSetup()}
  else if(++fails>=5){lockUntil=Date.now()+30000;fails=0;e.textContent='Wrong passcode. Locked for 30 seconds.'}else e.textContent='Wrong passcode.'};
 app.append(h('div',{class:'card'},h('h2',{},'Host sign-in'),h('p',{class:'hint'},'Only the programme admin can host a competition. Players do not need a passcode.'),h('label',{},'Admin passcode'),inp,h('p',{id:'aerr',class:'err'},m||''),h('div',{class:'row fit'},h('button',{onclick:go},'Unlock'),h('button',{class:'ghost',onclick:()=>home()},'Back'))));
 inp.focus();
}

/* ---------- home ---------- */
function home(m){
 cleanup();app.innerHTML='';S={ph:'lobby'};MY={sc:0,rank:0,last:null,rs:0};meE=-2;myAns=null;
 const pin=new URLSearchParams(location.search).get('pin')||'';
 app.append(logo(),h('p',{class:'sub'},'Live quiz competitions for classrooms and departments'));
 if(m)app.append(h('p',{class:'err'},m));
 app.append(
  h('div',{class:'card'},h('h2',{},'Join a game'),h('div',{class:'row'},
   h('div',{},h('label',{},'Game PIN'),h('input',{id:'pin',inputmode:'numeric',maxlength:'6',value:pin})),
   h('div',{},h('label',{},'Nickname (use your roll no. if asked)'),h('input',{id:'nick',maxlength:'16'}))),
   h('p',{},h('button',{onclick:join},'Join'))),
  h('div',{class:'card'},h('h2',{},'Host a competition'),h('p',{class:'hint'},'For the programme admin. You will be asked for the admin passcode.'),h('button',{onclick:hostEntry},'Create a game')));
}

/* ---------- host: setup (rounds, banks) ---------- */
const defRound=i=>({name:'Round '+i,src:'@all',lv:0,n:10,sec:20,mult:1});
function poolOf(src){
 if(src==='@custom')return parse($('qs').value).map(q=>({...q,topic:q.topic||'Custom'}));
 if(src==='@all')return Object.entries(BANKS).flatMap(([k,v])=>v.map(q=>({...q,topic:k})));
 return (BANKS[src]||[]).map(q=>({...q,topic:src}))}
function availText(r){let p;try{p=poolOf(r.src)}catch(e){return 'Check your custom questions: '+e.message}
 const n=p.filter(q=>!r.lv||q.lv===r.lv).length;return 'Available: '+n+' question'+(n===1?'':'s')}
function refreshHints(){HINTS.forEach(f=>f());const s=$('sum');if(s){const t=RD.reduce((a,r)=>a+(+r.n||0),0);s.textContent=RD.length+' round'+(RD.length===1?'':'s')+' \u00B7 '+t+' question'+(t===1?'':'s')+' in total (maximum '+MAXQ+')'}}
function renderRounds(){
 const box=$('rounds');box.innerHTML='';HINTS=[];
 RD.forEach((r,i)=>{
  const hint=h('div',{class:'note'});HINTS.push(()=>{hint.textContent=availText(r)});
  const src=h('select',{onchange:e=>{r.src=e.target.value;refreshHints()}},h('option',{value:'@all'},'All built-in banks'),...Object.keys(BANKS).map(k=>h('option',{value:k},k)),h('option',{value:'@custom'},'My custom questions'));src.value=r.src;
  const lv=h('select',{onchange:e=>{r.lv=+e.target.value;refreshHints()}},LVN.map((t,k)=>h('option',{value:k},t)));lv.value=String(r.lv);
  const mu=h('select',{onchange:e=>{r.mult=+e.target.value}},[1,2,3].map(m=>h('option',{value:m},'\u00D7'+m+' points')));mu.value=String(r.mult);
  box.append(h('div',{class:'rc'},
   h('div',{class:'rh'},h('h3',{},'Round '+(i+1)),RD.length>1?h('button',{class:'ghost sm',onclick:()=>{RD.splice(i,1);renderRounds()}},'Remove'):null),
   h('div',{class:'row'},h('div',{},h('label',{},'Round name'),h('input',{value:r.name,maxlength:'30',oninput:e=>{r.name=e.target.value}})),h('div',{},h('label',{},'Questions from'),src)),
   h('div',{class:'row'},h('div',{},h('label',{},'Level'),lv),h('div',{},h('label',{},'Number of questions'),h('input',{type:'number',min:'1',max:'50',value:r.n,oninput:e=>{r.n=+e.target.value;refreshHints()}})),h('div',{},h('label',{},'Seconds each'),h('input',{type:'number',min:'5',max:'120',value:r.sec,oninput:e=>{r.sec=+e.target.value}})),h('div',{},h('label',{},'Points'),mu)),
   hint))});
 refreshHints()}
function setOpts(){const s=LS.get();return [h('option',{value:'sample'},'Sample set')].concat(Object.keys(BANKS).map(k=>h('option',{value:'b:'+k},'Bank \u00B7 '+k)),Object.keys(s).map(k=>h('option',{value:'s:'+k},'Saved \u00B7 '+k)))}
function refreshSets(sel){const p=$('pre');p.innerHTML='';setOpts().forEach(o=>p.append(o));if(sel)p.value=sel}
function hostSetup(){
 cleanup();app.innerHTML='';RD=[defRound(1)];
 app.append(logo(),
  h('div',{class:'card'},h('h2',{},'Competition'),
   h('div',{class:'row'},h('div',{},h('label',{},'Title'),h('input',{id:'ttl',value:'BZU Environmental Quiz'})),
    h('div',{},h('label',{},'Mode'),h('select',{id:'mode'},h('option',{value:'solo'},'Individual'),h('option',{value:'team'},'Teams (team score = average of members)')))),
   h('label',{},'Team names (team mode, comma separated)'),h('input',{id:'teams',value:'Team Red, Team Blue, Team Yellow, Team Green'}),
   h('label',{class:'chk'},h('input',{type:'checkbox',id:'rnd',checked:'checked'}),'Pick and order questions at random (turn off to take them in the written order)'),
   h('label',{class:'chk'},h('input',{type:'checkbox',id:'sho',checked:'checked'}),'Shuffle the answer options for every question')),
  h('div',{class:'card'},h('h2',{},'Rounds'),h('p',{class:'hint'},'Each round has its own source, level, number of questions, time and points. Questions are never repeated across rounds.'),
   h('div',{id:'rounds'}),h('p',{id:'sum',class:'note'}),
   h('button',{class:'ghost',onclick:()=>{if(RD.length>=MAXR)return msg('At most '+MAXR+' rounds.');RD.push(defRound(RD.length+1));renderRounds()}},'+ Add round')),
  h('div',{class:'card'},h('h2',{},'My custom questions'),h('p',{class:'hint'},'Optional. Paste, load, or import your own questions here, then choose \u201CMy custom questions\u201D as the source of a round. Optional lines per question: Topic: ... and Level: Easy/Medium/Hard.'),
   h('div',{class:'row fit'},h('select',{id:'pre'},setOpts()),
    h('button',{class:'ghost',onclick:()=>{const v=$('pre').value,t=$('qs');t.value=v==='sample'?SAMPLE:v.startsWith('b:')?toText(BANKS[v.slice(2)]):(LS.get()[v.slice(2)]||'');refreshHints()}},'Load into editor'),
    h('button',{class:'ghost',onclick:()=>{const v=$('pre').value;if(!v.startsWith('s:'))return msg('Only your own saved sets can be deleted.');const s=LS.get();delete s[v.slice(2)];LS.set(s);refreshSets();msg('Deleted.')}},'Delete saved')),
   h('label',{},'Questions \u2013 blank line between questions, options A\u2013D, then \u201CAnswer: B\u201D'),h('textarea',{id:'qs',oninput:refreshHints},SAMPLE),
   h('div',{class:'row fit'},h('input',{id:'sname',placeholder:'Name to save this set (stored in this browser)'}),
    h('button',{class:'ghost',onclick:()=>{const n=$('sname').value.trim().slice(0,60);if(!n)return msg('Give the set a name first.');try{parse($('qs').value)}catch(e){return msg(e.message)}const s=LS.get();s[n]=$('qs').value;LS.set(s);refreshSets('s:'+n);msg('Saved as \u201C'+n+'\u201D.')}},'Save'),
    h('button',{class:'ghost',onclick:()=>dl('questions.txt',$('qs').value,'text/plain')},'Download .txt'),
    h('button',{class:'ghost',onclick:()=>$('file').click()},'Import .txt / .csv / .xlsx'),
    h('button',{class:'ghost',onclick:()=>dl('question-template.csv',TEMPLATE,'text/csv')},'CSV template'),
    h('input',{id:'file',type:'file',accept:'.txt,.csv,.xlsx,.xls',style:'display:none',onchange:e=>{const f=e.target.files[0];e.target.value='';if(f)importFile(f)}}))),
  h('div',{class:'card'},h('details',{},h('summary',{},'Change admin passcode'),h('p',{class:'note'},'Create a new passcode line for config.js.'),passForm())),
  h('p',{id:'herr',class:'err'}),
  h('div',{class:'row fit'},h('button',{class:'pri',onclick:createGame},'Create game'),h('button',{onclick:()=>home()},'Back')));
 renderRounds();
}
function buildRounds(){
 const used=new Set(),rounds=[];
 if(!RD.length)throw new Error('Add at least one round.');
 RD.forEach((r,i)=>{
  let p;try{p=poolOf(r.src)}catch(e){throw new Error('Round '+(i+1)+': '+e.message)}
  p=p.filter(q=>(!r.lv||q.lv===r.lv)&&!used.has(q.t));
  const n=Math.floor(+r.n);if(!(n>=1&&n<=50))throw new Error('Round '+(i+1)+': the number of questions must be between 1 and 50.');
  if(p.length<n)throw new Error('Round '+(i+1)+' needs '+n+' question'+(n===1?'':'s')+' but only '+p.length+' '+(p.length===1?'is':'are')+' available (after leaving out questions used in earlier rounds). Lower the number or change the source or level.');
  const sec=Math.min(120,Math.max(5,Math.floor(+r.sec)||20));
  let pick=$('rnd').checked?shuffle(p).slice(0,n):p.slice(0,n);pick.forEach(q=>used.add(q.t));
  if($('sho').checked)pick=pick.map(q=>{const idx=shuffle(q.o.map((_,k)=>k));return{...q,o:idx.map(k=>q.o[k]),a:idx.indexOf(q.a)}});
  rounds.push({name:(r.name||'').trim().slice(0,30)||'Round '+(i+1),lim:sec,mult:[1,2,3].includes(+r.mult)?+r.mult:1,qs:pick})});
 const tot=rounds.reduce((a,r)=>a+r.qs.length,0);if(tot>MAXQ)throw new Error('The game has '+tot+' questions in total; the maximum is '+MAXQ+'.');
 return rounds}
function createGame(){
 msg('');let rounds;try{rounds=buildRounds()}catch(e){return msg(e.message)}
 const mode=$('mode').value,teams=$('teams').value.split(',').map(s=>s.trim()).filter(Boolean).slice(0,8);
 if(mode==='team'&&teams.length<2)return msg('Add at least two team names.');
 if(needNet())startHost({title:$('ttl').value.trim()||'Quiz',mode,teams,rounds});
}

/* ---------- host: game ---------- */
async function startHost(cfg){
 cleanup();const g=gen,pin=String(Math.floor(100000+Math.random()*900000));
 app.innerHTML='';app.append(logo(),h('p',{class:'sub'},'Starting game\u2026'));
 const n=openNet((t,m)=>{if(g===gen&&G)onMsg(m)});net=n;n.sub(tH(pin));
 try{await n.ready}catch(e){if(g===gen)fail('Could not reach any relay server. Check your internet connection (or try another network) and try again.');return}
 if(g!==gen)return;
 G={...cfg,pin,ri:0,qi:-1,ph:'lobby',e:0,t0:0,pl:{},cnt:[]};
 sweepT=setInterval(()=>{if(!G)return;let ch=false;const now=Date.now();plist().forEach(p=>{if(p.online&&now-p.seen>ONLINE_MS){p.online=false;ch=true}});if(ch)refresh()},4000);
 hostView();
}
const plist=()=>Object.values(G.pl);
const online=()=>plist().filter(p=>p.online);
const RN=()=>G.rounds[Math.min(G.ri,G.rounds.length-1)];
const multi=()=>G.rounds.length>1;
const nq=()=>G.rounds.reduce((a,r)=>a+r.qs.length,0);
const pubTo=(c,m)=>{if(net&&G)net.pub(tP(G.pin,c),m)};
function onMsg(m){
 if(!G||!m||typeof m.c!=='string'||!m.c)return;
 const p0=plist().find(x=>x.cid===m.c);
 if(m.t==='join'){
  const nick=String(m.nick||'').trim().slice(0,16);if(!nick)return;
  const ex=plist().find(x=>x.nick.toLowerCase()===nick.toLowerCase());
  if(ex&&ex.cid!==m.c&&ex.online)return pubTo(m.c,{t:'err',m:'That nickname is already taken. Pick another.'});
  const team=ex?ex.team:(G.teams.includes(m.team)?m.team:'');
  if(G.mode==='team'&&!team)return pubTo(m.c,{t:'teams',teams:G.teams});
  const p=ex||{id:nick.toLowerCase(),nick,team,sc:0,cor:0,rs:[],res:{},ans:null,last:null};
  p.cid=m.c;p.online=true;p.seen=Date.now();G.pl[p.id]=p;
  pubTo(m.c,{t:'ok',nick:p.nick,team:p.team});sendTo(p);refresh();
 }else if(!p0)return;
 else if(m.t==='bye'){p0.online=false;refresh()}
 else{
  p0.seen=Date.now();if(!p0.online){p0.online=true;refresh()}
  if(m.t==='ans'){
   if(G.ph!=='q'||m.q!==G.qi||m.r!==G.ri||p0.ans)return;
   const i=+m.k;if(!(i>=0&&i<RN().qs[G.qi].o.length))return;
   p0.ans={i,ms:Math.min(RN().lim*1000,Math.max(0,+m.ms||0))};refresh();
  }else if(m.t==='hb'){
   if(m.e!==G.e||((G.ph==='reveal'||G.ph==='rend'||G.ph==='end')&&m.me!==G.e))sendTo(p0);
  }
 }
}
function ranked(){return plist().sort((a,b)=>b.sc-a.sc||b.cor-a.cor||a.nick.localeCompare(b.nick))}
function roundBoard(){return plist().map(p=>({n:p.nick,t:p.team,s:p.rs[G.ri]||0})).sort((a,b)=>b.s-a.s||a.n.localeCompare(b.n))}
function teamBoard(){if(G.mode!=='team')return[];return G.teams.map(t=>{const m=plist().filter(p=>p.team===t);return{n:t,s:m.length?Math.round(m.reduce((a,p)=>a+p.sc,0)/m.length):0,k:m.length}}).sort((a,b)=>b.s-a.s)}
function shared(){const R=RN(),q=R.qs[G.qi],r=ranked();
 const s={ph:G.ph,ri:G.ri,rc:G.rounds.length,rn:R.name,mult:R.mult,qi:G.qi,n:R.qs.length,title:G.title,lim:R.lim,mode:G.mode,e:G.e,board:r.slice(0,10).map(x=>({n:x.nick,t:x.team,s:x.sc})),tb:teamBoard().map(x=>({n:x.n,s:x.s}))};
 if(q&&(G.ph==='q'||G.ph==='reveal')){s.t=q.t;s.o=q.o}
 if(G.ph==='reveal'){s.c=q.a;s.cnt=G.cnt}
 if(G.ph==='rend')s.rb=roundBoard().slice(0,10);
 return s}
const meOf=(p,r)=>({sc:p.sc,rank:r.indexOf(p)+1,last:p.last,team:p.team,rs:p.rs[G.ri]||0});
function sendTo(p){if(!G)return;pubTo(p.cid,{t:'state',s:shared()});pubTo(p.cid,{t:'me',e:G.e,me:meOf(p,ranked())})}
function bcast(){if(!G||!net)return;net.pub(tAll(G.pin),{t:'state',s:shared()});
 if(G.ph==='reveal'||G.ph==='rend'||G.ph==='end'){const r=ranked();online().forEach(p=>pubTo(p.cid,{t:'me',e:G.e,me:meOf(p,r)}))}}
function refresh(){if(!G)return;
 if(G.ph==='q'){const o=online();if(o.length&&o.every(p=>p.ans))return reveal()}
 hostView()}
function setPh(ph){G.ph=ph;G.e++;hostView();bcast()}
function startQ(){if(G.ph==='q')return;G.qi++;plist().forEach(p=>p.ans=null);G.t0=Date.now();clearInterval(hostTick);
 hostTick=setInterval(()=>{const el=(Date.now()-G.t0)/1000,b=$('tb');if(b)b.style.width=Math.max(0,100-el/RN().lim*100)+'%';if(el>=RN().lim)reveal()},250);
 setPh('q')}
function advance(){
 if(!G)return;
 if(G.ph==='lobby'){if(!online().length)return;G.ri=0;G.qi=-1;return multi()?setPh('intro'):startQ()}
 if(G.ph==='intro')return startQ();
 if(G.ph==='reveal'){if(G.qi+1<RN().qs.length)return startQ();return setPh(multi()?'rend':'end')}
 if(G.ph==='rend'){if(G.ri+1<G.rounds.length){G.ri++;G.qi=-1;return setPh('intro')}return setPh('end')}}
function reveal(){if(!G||G.ph!=='q')return;clearInterval(hostTick);
 const R=RN(),q=R.qs[G.qi],key=G.ri+'.'+G.qi;G.cnt=q.o.map(()=>0);
 plist().forEach(p=>{const a=p.ans;if(!a){p.res[key]='';p.last={pts:0,ok:null};return}
  G.cnt[a.i]++;if(a.i===q.a){const pts=Math.round(1000*(1-a.ms/(R.lim*1000)/2))*R.mult;p.sc+=pts;p.rs[G.ri]=(p.rs[G.ri]||0)+pts;p.cor++;p.res[key]=1;p.last={pts,ok:true}}else{p.res[key]=0;p.last={pts:0,ok:false}}});
 setPh('reveal')}
function exportCsv(){
 const esc=v=>{v=String(v).replace(/^[=+@\-]/,'\u2019$&');return '"'+v.replace(/"/g,'""')+'"'};
 const cols=[];G.rounds.forEach((R,i)=>R.qs.forEach((q,j)=>cols.push([i,j])));
 const head=['Rank','Nickname','Team','Score','Correct',...(multi()?G.rounds.map((R,i)=>'Round '+(i+1)+' points'):[]),...cols.map(([i,j])=>multi()?'R'+(i+1)+'Q'+(j+1):'Q'+(j+1))].join(',');
 const rows=ranked().map((p,i)=>[i+1,esc(p.nick),esc(p.team||''),p.sc,p.cor,...(multi()?G.rounds.map((R,k)=>p.rs[k]||0):[]),...cols.map(([a,b])=>{const v=p.res[a+'.'+b];return v===undefined?'':v})].join(','));
 dl('boojho-results-'+G.pin+'.csv','\uFEFF'+[head,...rows].join(NL),'text/csv');
}
function hostView(){
 if(!G)return;app.innerHTML='';const R=RN(),q=R.qs[G.qi],rows=ranked().slice(0,10).map(x=>({n:x.nick,t:x.team,s:x.sc}));
 const tb=teamBoard().map(x=>({n:x.n+' ('+x.k+')',s:x.s})),tag=multi()?'Round '+(G.ri+1)+' of '+G.rounds.length+' \u00B7 '+R.name+(R.mult>1?' \u00B7 \u00D7'+R.mult+' points':'')+' \u00B7 ':'';
 if(G.ph==='lobby'){
  const link=location.origin+location.pathname+'?pin='+G.pin;
  app.append(logo(),h('p',{class:'sub'},G.title+' \u00B7 '+G.rounds.length+' round'+(multi()?'s':'')+' \u00B7 '+nq()+' questions'+(G.mode==='team'?' \u00B7 team mode':'')),
   h('div',{class:'card'},h('div',{class:'hint'},'Join at '+link.replace(/^https?:\/\//,'').replace(/\?pin=.*/,'')+' with Game PIN'),h('div',{class:'pin'},G.pin),h('div',{class:'hint'},'Or open: '+link)),
   h('div',{class:'chips'},online().map(p=>h('span',{class:'chip'},p.nick,p.team?h('i',{},' \u00B7 '+p.team):null))),
   h('p',{},h('b',{},online().length+' joined')),
   h('div',{class:'row fit'},h('button',{class:'pri',id:'go',onclick:advance,disabled:online().length?null:'true'},'Start quiz'),h('button',{onclick:()=>home()},'Cancel')));
  return}
 if(G.ph==='intro'){
  app.append(logo(),h('h2',{},'Round '+(G.ri+1)+' of '+G.rounds.length),h('div',{class:'big'},R.name),h('p',{class:'mut'},R.qs.length+' questions \u00B7 '+R.lim+' s each'+(R.mult>1?' \u00B7 \u00D7'+R.mult+' points':'')),
   h('p',{class:'mut'},online().length+' players ready \u00B7 PIN '+G.pin),h('p',{},h('button',{class:'pri',onclick:advance},'Start round')));return}
 if(G.ph==='q'){const n=online().filter(p=>p.ans).length;
  app.append(h('div',{class:'mut'},tag+'Question '+(G.qi+1)+' of '+R.qs.length+' \u00B7 PIN '+G.pin),h('div',{class:'q'},q.t),
   h('div',{class:'bar'},h('i',{id:'tb',style:'width:'+Math.max(0,100-(Date.now()-G.t0)/(R.lim*1000)*100)+'%'})),h('div',{class:'mut'},n+' / '+online().length+' answered'),
   h('div',{class:'grid'},q.o.map((t,i)=>h('div',{class:'opt o'+i},SH[i]+' '+t))),h('p',{},h('button',{onclick:reveal},'Skip to answer')));return}
 if(G.ph==='reveal'){const mx=Math.max(1,...G.cnt),last=G.qi+1>=R.qs.length;
  app.append(h('div',{class:'mut'},tag+'Question '+(G.qi+1)+' of '+R.qs.length),h('div',{class:'q'},q.t),h('div',{class:'stat'},G.cnt.map((c,i)=>h('div',{class:'o'+i+(i===q.a?'':' dim'),style:'height:'+Math.max(6,c/mx*100)+'%'},c))),
   h('div',{class:'grid'},q.o.map((t,i)=>h('div',{class:'opt o'+i+(i===q.a?'':' dim')},(i===q.a?'\u2713 ':SH[i]+' ')+t))),
   h('div',{class:'h3'},'Top players'),lb(rows),tb.length?h('div',{},h('div',{class:'h3'},'Teams'),lb(tb)):null,
   h('p',{},h('button',{class:'pri',onclick:advance},!last?'Next question':multi()?'Round results':'Final results')));return}
 if(G.ph==='rend'){const rb=roundBoard().slice(0,10),lastR=G.ri+1>=G.rounds.length;
  app.append(h('h2',{},'Round '+(G.ri+1)+' results \u2013 '+R.name),h('div',{class:'h3'},'Round points'),lb(rb),h('div',{class:'h3'},'Overall'),lb(rows),tb.length?h('div',{},h('div',{class:'h3'},'Teams'),lb(tb)):null,
   h('p',{},h('button',{class:'pri',onclick:advance},lastR?'Final results':'Next round')));return}
 const all=ranked().map(x=>({n:x.nick,t:x.team,s:x.sc}));
 app.append(logo(),h('h2',{},'Final leaderboard'),tb.length?h('div',{},h('div',{class:'h3'},'Winning team: '+tb[0].n.replace(/ \(\d+\)$/,'')),lb(tb)):null,lb(all.slice(0,15)),
  h('div',{class:'row fit'},h('button',{class:'pri',onclick:exportCsv},'Export results (CSV)'),h('button',{onclick:()=>home()},'New game')));
}

/* ---------- player ---------- */
async function join(){
 const pin=$('pin').value.trim(),nick=$('nick').value.trim().slice(0,16);
 if(!/^\d{6}$/.test(pin)||!nick)return home('Enter the 6-digit PIN and a nickname.');
 if(!needNet())return;
 cleanup();const g=gen;ME={pin,nick};
 try{myCid=sessionStorage.getItem('bj.cid.'+pin)||''}catch(e){myCid=''}
 if(!myCid){myCid=rid();try{sessionStorage.setItem('bj.cid.'+pin,myCid)}catch(e){}}
 app.innerHTML='';app.append(logo(),h('p',{class:'sub'},'Connecting\u2026'));
 const n=openNet((t,m)=>{if(g===gen)onHost(m)});net=n;
 n.sub(tAll(pin));n.sub(tP(pin,myCid));
 try{await n.ready}catch(e){if(g===gen)fail('Could not reach the relay servers. Check your internet connection (or try another network) and try again.');return}
 if(g!==gen)return;
 const send=team=>n.pub(tH(pin),{t:'join',c:myCid,nick:ME.nick,team});
 ME.send=send;send();
 let tries=0;
 joinT=setInterval(()=>{if(g!==gen)return;if(got){clearInterval(joinT);return}
  if(++tries>=4){fail('No game found with that PIN. Check the PIN and try again.');return}send()},3000);
 hbT=setInterval(()=>n.pub(tH(pin),{t:'hb',c:myCid,e:S.e==null?-1:S.e,me:meE}),4000);
}
function onHost(m){
 if(m.t==='err'){got=true;fail(m.m)}
 else if(m.t==='teams'){got=true;teamPick(m.teams)}
 else if(m.t==='ok'){got=true;joined=true;ME.nick=m.nick;ME.team=m.team}
 else if(m.t==='state'&&joined){const s=m.s;if(!s||typeof s!=='object')return;if(s.e!==S.e||s.ph!==S.ph)tRecv=Date.now();if(s.qi!==S.qi||s.ri!==S.ri)myAns=null;S=s;playerView()}
 else if(m.t==='me'&&joined){if(m.me)MY=m.me;meE=m.e;playerView()}
}
function teamPick(teams){app.innerHTML='';clearInterval(tick);
 app.append(logo(),h('p',{class:'sub'},'Pick your team, '+ME.nick),h('div',{class:'teams'},teams.map(t=>h('button',{onclick:()=>ME.send(t)},t))))}
function answer(i){if(myAns!==null||S.ph!=='q'||!net)return;myAns=i;net.pub(tH(ME.pin),{t:'ans',c:myCid,r:S.ri,q:S.qi,k:i,ms:Date.now()-tRecv});playerView()}
function playerView(){
 app.innerHTML='';clearInterval(tick);const me=MY;
 const tag=S.rc>1?h('div',{class:'rtag'},'Round '+(S.ri+1)+' of '+S.rc+(S.mult>1?' \u00B7 \u00D7'+S.mult+' points':'')):null;
 if(S.ph==='lobby'){app.append(logo(),h('h2',{},'You\u2019re in!'),h('p',{class:'sub'},ME.nick+(ME.team?' \u00B7 '+ME.team:'')+' \u2014 watch the host\u2019s screen. The quiz starts soon.'));return}
 if(S.ph==='intro'){app.append(logo(),h('h2',{},'Round '+(S.ri+1)+' of '+S.rc),h('div',{class:'big'},S.rn),h('p',{class:'mut'},S.n+' questions \u00B7 '+S.lim+' s each'+(S.mult>1?' \u00B7 \u00D7'+S.mult+' points':'')),h('p',{class:'mut'},'Get ready\u2026'));return}
 if(S.ph==='q'){
  if(myAns!==null){app.append(h('div',{class:'big'},'Answer locked in'),h('p',{class:'mut'},'Waiting for others\u2026'));return}
  app.append(tag,h('div',{class:'mut'},'Question '+(S.qi+1)+' of '+S.n),h('div',{class:'q'},S.t||''),h('div',{class:'bar'},h('i',{id:'tb',style:'width:100%'})),
   h('div',{class:'grid'},(S.o||[]).map((t,i)=>h('button',{class:'opt o'+i,onclick:()=>answer(i)},SH[i]+' '+t))));
  tick=setInterval(()=>{const b=$('tb');if(b)b.style.width=Math.max(0,100-(Date.now()-tRecv)/(S.lim*1000)*100)+'%'},250);return}
 if(S.ph==='reveal'){const l=me.last||{};
  app.append(tag,h('div',{class:'big'},l.ok===true?'Correct \u2713':l.ok===false?'Wrong \u2717':l.ok===null?'Time\u2019s up':'\u2026'),h('p',{class:'mut'},'Correct answer: '+((S.o||[])[S.c]||'')),
   h('p',{class:'mut'},(l.pts?'+'+l.pts+' points \u00B7 ':'')+'Score '+me.sc+' \u00B7 Rank #'+me.rank),h('div',{class:'h3'},'Top players'),lb((S.board||[]).slice(0,5)));return}
 if(S.ph==='rend'){app.append(h('h2',{},'Round '+(S.ri+1)+' complete'),h('p',{class:'mut'},'Your round points: '+(me.rs||0)+' \u00B7 Overall: '+me.sc+' (rank #'+me.rank+')'),h('div',{class:'h3'},'Round leaders'),lb((S.rb||[]).slice(0,5)));return}
 app.append(logo(),h('div',{class:'big'},me.rank?'You finished #'+me.rank:'Thanks for playing'),h('p',{class:'mut'},'Score: '+me.sc),
  S.tb&&S.tb.length?h('div',{},h('div',{class:'h3'},'Winning team: '+S.tb[0].n),lb(S.tb)):null,lb((S.board||[]).slice(0,10)));
}
addEventListener('pagehide',()=>{try{if(net&&joined&&ME.pin)net.pub(tH(ME.pin),{t:'bye',c:myCid})}catch(e){}});
home();
})();
