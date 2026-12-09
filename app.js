'use strict';
/* BooJho BZU – live quiz competitions. Static site, no accounts and no own server.
   Host and players exchange small messages through free public MQTT relays (WebSocket). Several relays are used at once
   and duplicates are dropped, so the game keeps working if one relay is blocked or down. */
(()=>{
const $=id=>document.getElementById(id),app=$('app');
const h=(t,a={},...k)=>{const e=document.createElement(t);for(const[x,v]of Object.entries(a)){if(v==null||v===false)continue;if(x==='class')e.className=v;else if(x.startsWith('on'))e[x]=v;else e.setAttribute(x,v)}k.flat().forEach(c=>{if(c!=null&&c!==false)e.append(c instanceof Node?c:document.createTextNode(c))});return e};
const SH=['▲','◆','●','■'],NS='boojho-bzu-v2',NL='\n',ONLINE_MS=15000;
const BROKERS=['wss://broker.hivemq.com:8884/mqtt','wss://broker.emqx.io:8084/mqtt','wss://test.mosquitto.org:8081'];
const {SAMPLE,PRESETS}=window.BJ;
let net=null,G=null,S={ph:'lobby'},MY={sc:0,rank:0,last:null},meE=-2,ME={},myAns=null,tRecv=0,myCid='',joined=false,got=false;
let tick=null,hostTick=null,sweepT=null,hbT=null,joinT=null,gen=0;
const rid=()=>Math.random().toString(36).slice(2,10)+Date.now().toString(36).slice(-3);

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

/* ---------- helpers ---------- */
const LS={get(){try{return JSON.parse(localStorage.getItem('boojho.sets')||'{}')}catch(e){return{}}},set(o){try{localStorage.setItem('boojho.sets',JSON.stringify(o))}catch(e){}}};
function parse(t){const out=[];for(const b of t.split(/\n\s*\n/)){const L=b.trim().split(NL).map(s=>s.trim()).filter(Boolean);if(!L.length)continue;let q='',o=[],ak='',m;
 for(const l of L){if(m=l.match(/^([A-D])[).]\s*(.+)$/i))o.push({k:m[1].toUpperCase(),t:m[2]});else if(m=l.match(/^answer\s*[:\-]\s*([A-D])/i))ak=m[1].toUpperCase();else if(!o.length)q+=(q?' ':'')+l.replace(/^(Q?\d+[.)]|Q:)\s*/i,'')}
 const a=o.findIndex(x=>x.k===ak);if(!q||o.length<2||o.length>4||a<0)throw new Error('Check this question: “'+(q||L[0]).slice(0,50)+'…” — it needs 2–4 options (A–D) and an “Answer: X” line.');out.push({t:q,o:o.map(x=>x.t),a})}
 if(!out.length)throw new Error('Add at least one question.');return out}
function dl(name,text,type){const a=h('a',{href:URL.createObjectURL(new Blob([text],{type})),download:name});document.body.append(a);a.click();a.remove()}
const logo=()=>h('div',{class:'logo'},h('span',{class:'bj'},'BooJho'),h('span',{class:'bz'},'BZU'));
const lb=rows=>h('ul',{class:'lb'},rows.map((r,i)=>h('li',{},h('span',{},(i+1)+'. '+r.n+(r.t?' · '+r.t:'')),h('b',{},r.s))));
function cleanup(){gen++;[tick,hostTick,sweepT,hbT,joinT].forEach(clearInterval);tick=hostTick=sweepT=hbT=joinT=null;try{net&&net.close()}catch(e){}net=null;G=null;joined=false;got=false}
function fail(msg){cleanup();home(msg)}

/* ---------- home ---------- */
function home(msg){
 cleanup();app.innerHTML='';S={ph:'lobby'};MY={sc:0,rank:0,last:null};meE=-2;myAns=null;
 const pin=new URLSearchParams(location.search).get('pin')||'';
 app.append(logo(),h('p',{class:'sub'},'Live quiz competitions for classrooms and departments'));
 if(msg)app.append(h('p',{class:'err'},msg));
 app.append(
  h('div',{class:'card'},h('h2',{},'Join a game'),h('div',{class:'row'},
   h('div',{},h('label',{},'Game PIN'),h('input',{id:'pin',inputmode:'numeric',maxlength:'6',value:pin})),
   h('div',{},h('label',{},'Nickname (use your roll no. if asked)'),h('input',{id:'nick',maxlength:'16'}))),
   h('p',{},h('button',{onclick:join},'Join'))),
  h('div',{class:'card'},h('h2',{},'Host a competition'),h('p',{class:'hint'},'Open this page on the projector or your laptop. Players join from their phones with the PIN.'),h('button',{onclick:hostSetup},'Create a game')));
}

/* ---------- host: setup ---------- */
function setOpts(){const s=LS.get();return [h('option',{value:'sample'},'Sample set')].concat(Object.keys(PRESETS).map(k=>h('option',{value:'p:'+k},'Preset · '+k)),Object.keys(s).map(k=>h('option',{value:'s:'+k},'Saved · '+k)))}
function refreshSets(sel){const p=$('pre');p.innerHTML='';setOpts().forEach(o=>p.append(o));if(sel)p.value=sel}
function hostSetup(){
 cleanup();app.innerHTML='';
 const msg=t=>{$('herr').textContent=t};
 app.append(logo(),h('div',{class:'card'},h('h2',{},'Set up the competition'),
  h('div',{class:'row'},h('div',{},h('label',{},'Title'),h('input',{id:'ttl',value:'BZU Environmental Quiz'})),h('div',{},h('label',{},'Seconds per question'),h('input',{id:'lim',type:'number',min:'5',max:'120',value:'20'}))),
  h('div',{class:'row'},h('div',{},h('label',{},'Mode'),h('select',{id:'mode'},h('option',{value:'solo'},'Individual'),h('option',{value:'team'},'Teams (team score = average of members)'))),
   h('div',{},h('label',{},'Team names (team mode, comma separated)'),h('input',{id:'teams',value:'Team Red, Team Blue, Team Yellow, Team Green'}))),
  h('label',{},'Question set'),h('div',{class:'row fit'},h('select',{id:'pre'},setOpts()),
   h('button',{class:'ghost',onclick:()=>{const v=$('pre').value,t=$('qs');t.value=v==='sample'?SAMPLE:v.startsWith('p:')?PRESETS[v.slice(2)]:(LS.get()[v.slice(2)]||'')}},'Load'),
   h('button',{class:'ghost',onclick:()=>{const v=$('pre').value;if(!v.startsWith('s:'))return msg('Only your own saved sets can be deleted.');const s=LS.get();delete s[v.slice(2)];LS.set(s);refreshSets();msg('Deleted.')}},'Delete')),
  h('label',{},'Questions – blank line between questions, options A–D, then “Answer: B”'),h('textarea',{id:'qs'},SAMPLE),
  h('div',{class:'row fit'},h('input',{id:'sname',placeholder:'Name to save this set (stored in this browser)'}),
   h('button',{class:'ghost',onclick:()=>{const n=$('sname').value.trim().slice(0,60);if(!n)return msg('Give the set a name first.');try{parse($('qs').value)}catch(e){return msg(e.message)}const s=LS.get();s[n]=$('qs').value;LS.set(s);refreshSets('s:'+n);msg('Saved as “'+n+'”.')}},'Save'),
   h('button',{class:'ghost',onclick:()=>dl('questions.txt',$('qs').value,'text/plain')},'Download .txt'),
   h('button',{class:'ghost',onclick:()=>$('file').click()},'Import .txt'),
   h('input',{id:'file',type:'file',accept:'.txt,text/plain',style:'display:none',onchange:e=>{const f=e.target.files[0];if(!f)return;const r=new FileReader();r.onload=()=>{$('qs').value=String(r.result);msg('Imported '+f.name)};r.readAsText(f)}})),
  h('p',{id:'herr',class:'err'}),
  h('div',{class:'row fit'},h('button',{onclick:createGame},'Create game'),h('button',{class:'ghost',onclick:()=>home()},'Back'))));
}
function createGame(){
 let qs;try{qs=parse($('qs').value)}catch(e){$('herr').textContent=e.message;return}
 const mode=$('mode').value,teams=$('teams').value.split(',').map(s=>s.trim()).filter(Boolean).slice(0,8);
 if(mode==='team'&&teams.length<2){$('herr').textContent='Add at least two team names.';return}
 const cfg={title:$('ttl').value.trim()||'Quiz',lim:Math.min(120,Math.max(5,+$('lim').value||20)),mode,teams,qs};
 if(needNet())startHost(cfg);
}

/* ---------- host: game ---------- */
async function startHost(cfg){
 cleanup();const g=gen,pin=String(Math.floor(100000+Math.random()*900000));
 app.innerHTML='';app.append(logo(),h('p',{class:'sub'},'Starting game…'));
 const n=openNet((t,m)=>{if(g===gen&&G)onMsg(m)});net=n;n.sub(tH(pin));
 try{await n.ready}catch(e){if(g===gen)fail('Could not reach any relay server. Check your internet connection (or try another network) and try again.');return}
 if(g!==gen)return;
 G={...cfg,pin,qi:-1,ph:'lobby',e:0,t0:0,pl:{},cnt:[]};
 sweepT=setInterval(()=>{if(!G)return;let ch=false;const now=Date.now();plist().forEach(p=>{if(p.online&&now-p.seen>ONLINE_MS){p.online=false;ch=true}});if(ch)refresh()},4000);
 hostView();
}
const plist=()=>Object.values(G.pl);
const online=()=>plist().filter(p=>p.online);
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
  const p=ex||{id:nick.toLowerCase(),nick,team,sc:0,cor:0,res:[],ans:null,last:null};
  p.cid=m.c;p.online=true;p.seen=Date.now();G.pl[p.id]=p;
  pubTo(m.c,{t:'ok',nick:p.nick,team:p.team});sendTo(p);refresh();
 }else if(!p0)return;
 else if(m.t==='bye'){p0.online=false;refresh()}
 else{
  p0.seen=Date.now();if(!p0.online){p0.online=true;refresh()}
  if(m.t==='ans'){
   if(G.ph!=='q'||m.q!==G.qi||p0.ans)return;
   const i=+m.k;if(!(i>=0&&i<G.qs[G.qi].o.length))return;
   p0.ans={i,ms:Math.min(G.lim*1000,Math.max(0,+m.ms||0))};refresh();
  }else if(m.t==='hb'){
   if(m.e!==G.e||((G.ph==='reveal'||G.ph==='end')&&m.me!==G.e))sendTo(p0);
  }
 }
}
function ranked(){return plist().sort((a,b)=>b.sc-a.sc||b.cor-a.cor||a.nick.localeCompare(b.nick))}
function teamBoard(){if(G.mode!=='team')return[];return G.teams.map(t=>{const m=plist().filter(p=>p.team===t);return{n:t,s:m.length?Math.round(m.reduce((a,p)=>a+p.sc,0)/m.length):0,k:m.length}}).sort((a,b)=>b.s-a.s)}
function shared(){const q=G.qs[G.qi],r=ranked();
 const s={ph:G.ph,qi:G.qi,n:G.qs.length,title:G.title,lim:G.lim,mode:G.mode,e:G.e,board:r.slice(0,10).map(x=>({n:x.nick,t:x.team,s:x.sc})),tb:teamBoard().map(x=>({n:x.n,s:x.s}))};
 if(q&&G.ph!=='lobby'){s.t=q.t;s.o=q.o}
 if(G.ph==='reveal'||G.ph==='end'){if(q)s.c=q.a;s.cnt=G.cnt}
 return s}
const meOf=(p,r)=>({sc:p.sc,rank:r.indexOf(p)+1,last:p.last,team:p.team});
function sendTo(p){if(!G)return;pubTo(p.cid,{t:'state',s:shared()});pubTo(p.cid,{t:'me',e:G.e,me:meOf(p,ranked())})}
function bcast(){if(!G||!net)return;net.pub(tAll(G.pin),{t:'state',s:shared()});
 if(G.ph==='reveal'||G.ph==='end'){const r=ranked();online().forEach(p=>pubTo(p.cid,{t:'me',e:G.e,me:meOf(p,r)}))}}
function refresh(){if(!G)return;
 if(G.ph==='q'){const o=online();if(o.length&&o.every(p=>p.ans))return reveal()}
 hostView()}
function startQ(){if(G.ph==='q'||!online().length&&G.qi<0)return;G.qi++;G.e++;
 if(G.qi>=G.qs.length){G.ph='end';hostView();bcast();return}
 G.ph='q';G.t0=Date.now();plist().forEach(p=>p.ans=null);clearInterval(hostTick);
 hostTick=setInterval(()=>{const el=(Date.now()-G.t0)/1000,b=$('tb');if(b)b.style.width=Math.max(0,100-el/G.lim*100)+'%';if(el>=G.lim)reveal()},250);
 hostView();bcast()}
function reveal(){if(!G||G.ph!=='q')return;clearInterval(hostTick);G.ph='reveal';G.e++;
 const q=G.qs[G.qi];G.cnt=q.o.map(()=>0);
 plist().forEach(p=>{const a=p.ans;if(!a){p.res[G.qi]='';p.last={pts:0,ok:null};return}
  G.cnt[a.i]++;if(a.i===q.a){const pts=Math.round(1000*(1-a.ms/(G.lim*1000)/2));p.sc+=pts;p.cor++;p.res[G.qi]=1;p.last={pts,ok:true}}else{p.res[G.qi]=0;p.last={pts:0,ok:false}}});
 hostView();bcast()}
function exportCsv(){
 const esc=v=>{v=String(v).replace(/^[=+@\-]/,'’$&');return '"'+v.replace(/"/g,'""')+'"'};
 const head=['Rank','Nickname','Team','Score','Correct',...G.qs.map((_,i)=>'Q'+(i+1))].join(',');
 const rows=ranked().map((p,i)=>[i+1,esc(p.nick),esc(p.team||''),p.sc,p.cor,...G.qs.map((_,k)=>p.res[k]===undefined?'':p.res[k])].join(','));
 dl('boojho-results-'+G.pin+'.csv','﻿'+[head,...rows].join(NL),'text/csv');
}
function hostView(){
 if(!G)return;app.innerHTML='';const q=G.qs[G.qi],rows=ranked().slice(0,10).map(x=>({n:x.nick,t:x.team,s:x.sc}));
 const tb=teamBoard().map(x=>({n:x.n+' ('+x.k+')',s:x.s}));
 if(G.ph==='lobby'){
  const link=location.origin+location.pathname+'?pin='+G.pin;
  app.append(logo(),h('p',{class:'sub'},G.title+' · '+G.qs.length+' questions · '+G.lim+' s each'+(G.mode==='team'?' · team mode':'')),
   h('div',{class:'card'},h('div',{class:'hint'},'Join at '+link.replace(/^https?:\/\//,'').replace(/\?pin=.*/,'')+' with Game PIN'),h('div',{class:'pin'},G.pin),h('div',{class:'hint'},'Or open: '+link)),
   h('div',{class:'chips'},online().map(p=>h('span',{class:'chip'},p.nick,p.team?h('i',{},' · '+p.team):null))),
   h('p',{},h('b',{},online().length+' joined')),
   h('div',{class:'row fit'},h('button',{class:'pri',id:'go',onclick:startQ,disabled:online().length?null:'true'},'Start quiz'),h('button',{onclick:()=>home()},'Cancel')));
  return}
 if(G.ph==='q'){const n=online().filter(p=>p.ans).length;
  app.append(h('div',{class:'mut'},'Question '+(G.qi+1)+' of '+G.qs.length+' · PIN '+G.pin),h('div',{class:'q'},q.t),
   h('div',{class:'bar'},h('i',{id:'tb',style:'width:'+Math.max(0,100-(Date.now()-G.t0)/(G.lim*1000)*100)+'%'})),h('div',{class:'mut'},n+' / '+online().length+' answered'),
   h('div',{class:'grid'},q.o.map((t,i)=>h('div',{class:'opt o'+i},SH[i]+' '+t))),h('p',{},h('button',{onclick:reveal},'Skip to answer')));return}
 if(G.ph==='reveal'){const mx=Math.max(1,...G.cnt);
  app.append(h('div',{class:'q'},q.t),h('div',{class:'stat'},G.cnt.map((c,i)=>h('div',{class:'o'+i+(i===q.a?'':' dim'),style:'height:'+Math.max(6,c/mx*100)+'%'},c))),
   h('div',{class:'grid'},q.o.map((t,i)=>h('div',{class:'opt o'+i+(i===q.a?'':' dim')},(i===q.a?'✓ ':SH[i]+' ')+t))),
   h('div',{class:'h3'},'Top players'),lb(rows),tb.length?h('div',{},h('div',{class:'h3'},'Teams'),lb(tb)):null,
   h('p',{},h('button',{class:'pri',onclick:startQ},G.qi+1<G.qs.length?'Next question':'Final results')));return}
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
 app.innerHTML='';app.append(logo(),h('p',{class:'sub'},'Connecting…'));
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
 else if(m.t==='state'&&joined){const s=m.s;if(!s||typeof s!=='object')return;if(s.e!==S.e||s.ph!==S.ph)tRecv=Date.now();if(s.qi!==S.qi)myAns=null;S=s;playerView()}
 else if(m.t==='me'&&joined){if(m.me)MY=m.me;meE=m.e;playerView()}
}
function teamPick(teams){app.innerHTML='';clearInterval(tick);
 app.append(logo(),h('p',{class:'sub'},'Pick your team, '+ME.nick),h('div',{class:'teams'},teams.map(t=>h('button',{onclick:()=>ME.send(t)},t))))}
function answer(i){if(myAns!==null||S.ph!=='q'||!net)return;myAns=i;net.pub(tH(ME.pin),{t:'ans',c:myCid,q:S.qi,k:i,ms:Date.now()-tRecv});playerView()}
function playerView(){
 app.innerHTML='';clearInterval(tick);const me=MY;
 if(S.ph==='lobby'){app.append(logo(),h('h2',{},'You’re in!'),h('p',{class:'sub'},ME.nick+(ME.team?' · '+ME.team:'')+' — watch the host’s screen. The quiz starts soon.'));return}
 if(S.ph==='q'){
  if(myAns!==null){app.append(h('div',{class:'big'},'Answer locked in'),h('p',{class:'mut'},'Waiting for others…'));return}
  app.append(h('div',{class:'mut'},'Question '+(S.qi+1)+' of '+S.n),h('div',{class:'q'},S.t||''),h('div',{class:'bar'},h('i',{id:'tb',style:'width:100%'})),
   h('div',{class:'grid'},(S.o||[]).map((t,i)=>h('button',{class:'opt o'+i,onclick:()=>answer(i)},SH[i]+' '+t))));
  tick=setInterval(()=>{const b=$('tb');if(b)b.style.width=Math.max(0,100-(Date.now()-tRecv)/(S.lim*1000)*100)+'%'},250);return}
 if(S.ph==='reveal'){const l=me.last||{};
  app.append(h('div',{class:'big'},l.ok===true?'Correct ✓':l.ok===false?'Wrong ✗':l.ok===null?'Time’s up':'…'),h('p',{class:'mut'},'Correct answer: '+((S.o||[])[S.c]||'')),
   h('p',{class:'mut'},(l.pts?'+'+l.pts+' points · ':'')+'Score '+me.sc+' · Rank #'+me.rank),h('div',{class:'h3'},'Top players'),lb((S.board||[]).slice(0,5)));return}
 app.append(logo(),h('div',{class:'big'},me.rank?'You finished #'+me.rank:'Thanks for playing'),h('p',{class:'mut'},'Score: '+me.sc),
  S.tb&&S.tb.length?h('div',{},h('div',{class:'h3'},'Winning team: '+S.tb[0].n),lb(S.tb)):null,lb((S.board||[]).slice(0,10)));
}
addEventListener('pagehide',()=>{try{if(net&&joined&&ME.pin)net.pub(tH(ME.pin),{t:'bye',c:myCid})}catch(e){}});
home();
})();
