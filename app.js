'use strict';
/* BooJho BZU – live quiz competitions. Static site: the host's browser is the "server".
   Players connect to the host directly over WebRTC using PeerJS (public broker only used for the handshake). */
(()=>{
const $=id=>document.getElementById(id),app=$('app');
const h=(t,a={},...k)=>{const e=document.createElement(t);for(const[x,v]of Object.entries(a)){if(v==null||v===false)continue;if(x==='class')e.className=v;else if(x.startsWith('on'))e[x]=v;else e.setAttribute(x,v)}k.flat().forEach(c=>{if(c!=null&&c!==false)e.append(c instanceof Node?c:document.createTextNode(c))});return e};
const SH=['▲','◆','●','■'],PFX='boojho-bzu-',NL='\n';
const {SAMPLE,PRESETS}=window.BJ;
let peer=null,conn=null,G=null,S={ph:'lobby'},ME={},myAns=null,tRecv=0,tick=null,hostTick=null,gen=0;

/* ---------- helpers ---------- */
const LS={get(){try{return JSON.parse(localStorage.getItem('boojho.sets')||'{}')}catch(e){return{}}},set(o){try{localStorage.setItem('boojho.sets',JSON.stringify(o))}catch(e){}}};
function parse(t){const out=[];for(const b of t.split(/\n\s*\n/)){const L=b.trim().split(NL).map(s=>s.trim()).filter(Boolean);if(!L.length)continue;let q='',o=[],ak='',m;
 for(const l of L){if(m=l.match(/^([A-D])[).]\s*(.+)$/i))o.push({k:m[1].toUpperCase(),t:m[2]});else if(m=l.match(/^answer\s*[:\-]\s*([A-D])/i))ak=m[1].toUpperCase();else if(!o.length)q+=(q?' ':'')+l.replace(/^(Q?\d+[.)]|Q:)\s*/i,'')}
 const a=o.findIndex(x=>x.k===ak);if(!q||o.length<2||o.length>4||a<0)throw new Error('Check this question: “'+(q||L[0]).slice(0,50)+'…” — it needs 2–4 options (A–D) and an “Answer: X” line.');out.push({t:q,o:o.map(x=>x.t),a})}
 if(!out.length)throw new Error('Add at least one question.');return out}
function dl(name,text,type){const a=h('a',{href:URL.createObjectURL(new Blob([text],{type})),download:name});document.body.append(a);a.click();a.remove()}
const logo=()=>h('div',{class:'logo'},h('span',{class:'bj'},'BooJho'),h('span',{class:'bz'},'BZU'));
const lb=rows=>h('ul',{class:'lb'},rows.map((r,i)=>h('li',{},h('span',{},(i+1)+'. '+r.n+(r.t?' · '+r.t:'')),h('b',{},r.s))));
function cleanup(){gen++;clearInterval(tick);clearInterval(hostTick);try{conn&&conn.close()}catch(e){}try{peer&&peer.destroy()}catch(e){}conn=peer=null;G=null}
function fail(msg){cleanup();home(msg)}
const needPeer=()=>{if(typeof Peer==='undefined'){fail('The connection library could not load. Check your internet connection and reload.');return false}return true};

/* ---------- home ---------- */
function home(msg){
 cleanup();app.innerHTML='';S={ph:'lobby'};myAns=null;
 const pin=new URLSearchParams(location.search).get('pin')||'';
 app.append(logo(),h('p',{class:'sub'},'Live quiz competitions for classrooms and departments'));
 if(msg)app.append(h('p',{class:'err'},msg));
 app.append(
  h('div',{class:'card'},h('h2',{},'Join a game'),h('div',{class:'row'},
   h('div',{},h('label',{},'Game PIN'),h('input',{id:'pin',inputmode:'numeric',maxlength:'4',value:pin})),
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
 if(needPeer())startHost(cfg,0);
}

/* ---------- host: game ---------- */
function startHost(cfg,tries){
 cleanup();const g=gen,pin=String(Math.floor(1000+Math.random()*9000));
 app.innerHTML='';app.append(logo(),h('p',{class:'sub'},'Starting game…'));
 const p=new Peer(PFX+pin);peer=p;
 p.on('open',()=>{if(g!==gen)return;G={...cfg,pin,qi:-1,ph:'lobby',e:0,t0:0,pl:{},cnt:[]};p.on('connection',onConn);hostView()});
 p.on('error',e=>{if(g!==gen)return;if(e.type==='unavailable-id'&&tries<5)return startHost(cfg,tries+1);fail('Could not start the game ('+e.type+'). Check your internet connection and try again.')});
}
const plist=()=>Object.values(G.pl);
const online=()=>plist().filter(p=>p.online);
function onConn(c){const g=gen;
 c.on('data',m=>{if(g===gen&&m&&typeof m==='object')onMsg(c,m)});
 c.on('close',()=>{if(g!==gen||!G)return;plist().forEach(p=>{if(p.conn===c)p.online=false});hostUpdate()});
}
function onMsg(c,m){
 if(m.t==='join'){
  const nick=String(m.nick||'').trim().slice(0,16);if(!nick)return;
  const ex=plist().find(p=>p.nick.toLowerCase()===nick.toLowerCase());
  if(ex&&ex.online&&ex.conn!==c&&ex.conn.open)return c.send({t:'err',m:'That nickname is already taken. Pick another.'});
  let team=ex?ex.team:(G.teams.includes(m.team)?m.team:'');
  if(G.mode==='team'&&!team)return c.send({t:'teams',teams:G.teams});
  const p=ex||{id:nick.toLowerCase(),nick,team,sc:0,cor:0,res:[],ans:null,last:null};
  p.conn=c;p.online=true;G.pl[p.id]=p;c.send({t:'ok',nick:p.nick,team:p.team});sendTo(p);hostUpdate();
 }else if(m.t==='ans'){
  const p=plist().find(x=>x.conn===c);if(!p||G.ph!=='q'||m.q!==G.qi||p.ans)return;
  const i=+m.i;if(!(i>=0&&i<G.qs[G.qi].o.length))return;
  p.ans={i,ms:Math.min(G.lim*1000,Math.max(0,+m.ms||0))};hostUpdate();
 }
}
function ranked(){return plist().sort((a,b)=>b.sc-a.sc||b.cor-a.cor||a.nick.localeCompare(b.nick))}
function teamBoard(){if(G.mode!=='team')return[];return G.teams.map(t=>{const m=plist().filter(p=>p.team===t);return{n:t,s:m.length?Math.round(m.reduce((a,p)=>a+p.sc,0)/m.length):0,k:m.length}}).sort((a,b)=>b.s-a.s)}
function stateFor(p){const q=G.qs[G.qi],r=ranked();
 const s={ph:G.ph,qi:G.qi,n:G.qs.length,title:G.title,lim:G.lim,mode:G.mode,e:G.e,board:r.slice(0,10).map(x=>({n:x.nick,t:x.team,s:x.sc})),tb:teamBoard().map(x=>({n:x.n,s:x.s}))};
 if(q&&G.ph!=='lobby'){s.t=q.t;s.o=q.o}
 if(G.ph==='reveal'||G.ph==='end'){if(q)s.c=q.a;s.cnt=G.cnt}
 if(p)s.me={sc:p.sc,rank:r.indexOf(p)+1,last:p.last,team:p.team};return s}
function sendTo(p){try{if(p.conn&&p.conn.open)p.conn.send({t:'state',s:stateFor(p)})}catch(e){}}
function bcast(){online().forEach(sendTo)}
function hostUpdate(){if(!G)return;
 if(G.ph==='q'){const o=online();if(o.length&&o.every(p=>p.ans))return reveal()}
 hostView();bcast()}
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
function join(){
 const pin=$('pin').value.trim(),nick=$('nick').value.trim().slice(0,16);
 if(!/^\d{4}$/.test(pin)||!nick)return home('Enter the 4-digit PIN and a nickname.');
 if(!needPeer())return;
 ME={pin,nick};cleanup();const g=gen;
 app.innerHTML='';app.append(logo(),h('p',{class:'sub'},'Connecting…'));
 const to=setTimeout(()=>{if(g===gen)fail('Could not reach the game. Check the PIN. Some campus Wi-Fi networks block direct connections — try mobile data.')},15000);
 const p=new Peer();peer=p;
 p.on('error',e=>{if(g!==gen)return;clearTimeout(to);fail(e.type==='peer-unavailable'?'No game found with that PIN.':'Connection problem ('+e.type+').')});
 p.on('open',()=>{if(g!==gen)return;const c=p.connect(PFX+pin,{reliable:true});conn=c;
  c.on('open',()=>{if(g===gen)c.send({t:'join',nick})});
  c.on('data',m=>{if(g!==gen||!m)return;
   if(m.t==='err'){clearTimeout(to);fail(m.m)}
   else if(m.t==='teams'){clearTimeout(to);teamPick(m.teams)}
   else if(m.t==='ok'){clearTimeout(to);ME.nick=m.nick;ME.team=m.team}
   else if(m.t==='state'){const s=m.s;if(!S||s.e!==S.e||s.ph!==S.ph)tRecv=Date.now();if(s.qi!==S.qi)myAns=null;S=s;playerView()}});
  c.on('close',()=>{if(g===gen)fail('Disconnected from the host. Join again with the PIN — your score is kept.')})});
}
function teamPick(teams){app.innerHTML='';clearInterval(tick);
 app.append(logo(),h('p',{class:'sub'},'Pick your team, '+ME.nick),h('div',{class:'teams'},teams.map(t=>h('button',{onclick:()=>conn.send({t:'join',nick:ME.nick,team:t})},t))))}
function answer(i){if(myAns!==null||S.ph!=='q')return;myAns=i;conn.send({t:'ans',q:S.qi,i,ms:Date.now()-tRecv});playerView()}
function playerView(){
 app.innerHTML='';clearInterval(tick);const me=S.me||{sc:0,rank:0,last:null};
 if(S.ph==='lobby'){app.append(logo(),h('h2',{},'You’re in!'),h('p',{class:'sub'},ME.nick+(ME.team?' · '+ME.team:'')+' — watch the host’s screen. The quiz starts soon.'));return}
 if(S.ph==='q'){
  if(myAns!==null){app.append(h('div',{class:'big'},'Answer locked in'),h('p',{class:'mut'},'Waiting for others…'));return}
  app.append(h('div',{class:'mut'},'Question '+(S.qi+1)+' of '+S.n),h('div',{class:'q'},S.t||''),h('div',{class:'bar'},h('i',{id:'tb',style:'width:100%'})),
   h('div',{class:'grid'},(S.o||[]).map((t,i)=>h('button',{class:'opt o'+i,onclick:()=>answer(i)},SH[i]+' '+t))));
  tick=setInterval(()=>{const b=$('tb');if(b)b.style.width=Math.max(0,100-(Date.now()-tRecv)/(S.lim*1000)*100)+'%'},250);return}
 if(S.ph==='reveal'){const l=me.last||{};
  app.append(h('div',{class:'big'},l.ok===null||!l.ok&&myAns===null?'Time’s up':l.ok?'Correct ✓':'Wrong ✗'),h('p',{class:'mut'},'Correct answer: '+((S.o||[])[S.c]||'')),
   h('p',{class:'mut'},(l.pts?'+'+l.pts+' points · ':'')+'Score '+me.sc+' · Rank #'+me.rank),h('div',{class:'h3'},'Top players'),lb((S.board||[]).slice(0,5)));return}
 app.append(logo(),h('div',{class:'big'},me.rank?'You finished #'+me.rank:'Thanks for playing'),h('p',{class:'mut'},'Score: '+me.sc),
  S.tb&&S.tb.length?h('div',{},h('div',{class:'h3'},'Winning team: '+S.tb[0].n),lb(S.tb)):null,lb((S.board||[]).slice(0,10)));
}
home();
})();
