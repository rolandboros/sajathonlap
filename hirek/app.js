const $=s=>document.querySelector(s);
const DEF=[ // Indulólista – szerkeszthető az appban (Források)
{n:'Neon Dispatch (példa – írd át!)',u:'https://neondispatch.com/feed/'},
{n:'Ars Technica',u:'https://feeds.arstechnica.com/arstechnica/index'},
{n:'The Verge',u:'https://www.theverge.com/rss/index.xml'},
{n:'BBC News',u:'https://feeds.bbci.co.uk/news/rss.xml'}];
let S=JSON.parse(localStorage.src||'null')||DEF, K=localStorage.key||'', items=[], flt='';
const save=()=>localStorage.src=JSON.stringify(S);
const esc=t=>String(t||'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const cache=JSON.parse(localStorage.tr||'{}');
async function tr(texts){ // magyarra fordít; Claude API-val ha van kulcs, különben Google NMT
 texts=texts.map(t=>t||'');const out=[];
 if(K){try{const r=await fetch('https://api.anthropic.com/v1/messages',{method:'POST',headers:{'content-type':'application/json','x-api-key':K,'anthropic-version':'2023-06-01','anthropic-dangerous-direct-browser-access':'true'},
  body:JSON.stringify({model:'claude-haiku-5-5',max_tokens:8000,messages:[{role:'user',content:'Fordítsd magyarra ezt a JSON tömböt. Csak ugyanilyen hosszú JSON tömböt adj vissza, semmi mást. Ha már magyar, hagyd.\n'+JSON.stringify(texts)}]})});
  const j=await r.json();const a=JSON.parse(j.content[0].text.match(/\[[\s\S]*\]/)[0]);if(a.length==texts.length)return a}catch(e){}}
 for(const t of texts){if(!t.trim()){out.push('');continue}
  try{let res='';for(const ch of t.match(/[\s\S]{1,1500}(\s|$)/g)||[t]){
   const r=await fetch('https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=hu&dt=t&q='+encodeURIComponent(ch));
   res+=(await r.json())[0].map(x=>x[0]).join('')}out.push(res)}catch(e){out.push(t)}}
 return out}
async function load(){
 $('#feed').innerHTML='<p class="pad mut">Betöltés…</p>';items=[];
 await Promise.all(S.map(async s=>{try{
  const r=await fetch('https://api.rss2json.com/v1/api.json?rss_url='+encodeURIComponent(s.u));const j=await r.json();
  (j.items||[]).slice(0,15).forEach(i=>items.push({src:s.n,t:i.title,l:i.link,d:new Date(i.pubDate.replace(' ','T')+'Z'),img:i.thumbnail||(i.enclosure&&i.enclosure.link)||((i.content||'').match(/<img[^>]+src="([^"]+)"/)||[])[1]||''}))}catch(e){}}));
 items.sort((a,b)=>b.d-a.d);render();
 const need=items.filter(i=>!cache[i.t]);
 for(let k=0;k<need.length;k+=10){const b=need.slice(k,k+10);const o=await tr(b.map(i=>i.t));b.forEach((i,x)=>cache[i.t]=o[x]);
  localStorage.tr=JSON.stringify(Object.fromEntries(Object.entries(cache).slice(-400)));render()}}
function render(){
 $('#chips').innerHTML=['Mind',...S.map(s=>s.n)].map(n=>`<button class="${(flt||'Mind')==n?'on':''}" data-n="${esc(n)}">${esc(n)}</button>`).join('');
 const L=items.filter(i=>!flt||i.src==flt);
 $('#feed').innerHTML=L.length?L.map((i,x)=>`<div class="card" data-i="${items.indexOf(i)}">${i.img?`<img loading="lazy" src="${esc(i.img)}">`:''}<div class="b"><div class="meta">${esc(i.src)} · ${i.d.toLocaleDateString('hu')}</div><h3>${esc(cache[i.t]||i.t)}</h3>${cache[i.t]&&cache[i.t]!=i.t?`<div class="orig">${esc(i.t)}</div>`:''}</div></div>`).join(''):'<p class="pad mut">Nincs hír. Add hozzá a forrásaidat (Források).</p>'}
$('#chips').onclick=e=>{const n=e.target.dataset.n;if(n){flt=n=='Mind'?'':n;render()}};
let cur;
$('#feed').onclick=async e=>{const c=e.target.closest('.card');if(!c)return;const i=cur=items[c.dataset.i];
 $('#rl').href=i.l;$('#rl').textContent='megnyitás ↗';$('#ra').innerHTML=`<h2>${esc(cache[i.t]||i.t)}</h2><p class="mut">Cikk betöltése és fordítása…</p>`;$('#rd').showModal();
 try{const r=await fetch('https://r.jina.ai/'+i.l,{headers:{'x-return-format':'text','x-with-images-summary':'false'}});let tx=await r.text();
  tx=tx.replace(/^Title:.*\n|^URL Source:.*\n|^Published Time:.*\n|^Markdown Content:\n/gm,'').replace(/!?\[([^\]]*)\]\([^)]*\)/g,'$1');
  const paras=tx.split(/\n{2,}/).map(p=>p.trim()).filter(p=>p.length>40).slice(0,60);
  $('#ra').innerHTML=`<h2>${esc(cache[i.t]||i.t)}</h2>`+(i.img?`<img src="${esc(i.img)}">`:'')+'<p class="mut">Fordítás…</p>';
  const out=[];for(let k=0;k<paras.length;k+=8){out.push(...await tr(paras.slice(k,k+8)));if(cur!=i)return;
   $('#ra').innerHTML=`<h2>${esc(cache[i.t]||i.t)}</h2>`+(i.img?`<img src="${esc(i.img)}">`:'')+out.map(p=>`<p>${esc(p)}</p>`).join('')}
  window._orig=paras;window._tr=out}catch(e){$('#ra').innerHTML+='<p>Nem sikerült betölteni – nyisd meg az eredetit.</p>'}};
$('#rc').onclick=()=>{cur=null;$('#rd').close()};
$('#ro').onclick=()=>{if(window._orig)$('#ra').innerHTML=`<h2>${esc(cur.t)}</h2>`+window._orig.map(p=>`<p>${esc(p)}</p>`).join('')};
function srcUI(){$('#sb').innerHTML=`<h3>Források</h3>${S.map((s,x)=>`<div class="src"><span><b>${esc(s.n)}</b><br><small class="mut">${esc(s.u)}</small></span><button data-d="${x}">✕</button></div>`).join('')}
<h4>Új forrás</h4><input id="nn" placeholder="Név"><br><br><input id="nu" placeholder="RSS URL (https://…/feed)"><br><br><button class="pri" id="na">Hozzáadás</button>
<h4>Tömeges szerkesztés / Neon Dispatch lista</h4><p class="mut">Soronként: Név | URL</p><textarea id="bk" rows="6">${esc(S.map(s=>s.n+' | '+s.u).join('\n'))}</textarea><br><br><button id="bs">Lista mentése</button>
<h4>Claude API kulcs (opcionális)</h4><p class="mut">Jobb fordítás. Csak a telefonodon tárolódik. Nélküle ingyenes gépi fordítás megy.</p><input id="ky" type="password" value="${esc(K)}"><br><br><button id="kb">Kulcs mentése</button>`}
$('#st').onclick=()=>{srcUI();$('#sd').showModal()};
$('#sc').onclick=()=>{$('#sd').close();load()};
$('#sb').onclick=e=>{const t=e.target;
 if(t.dataset.d){S.splice(t.dataset.d,1);save();srcUI()}
 if(t.id=='na'&&$('#nu').value){S.push({n:$('#nn').value||$('#nu').value,u:$('#nu').value});save();srcUI()}
 if(t.id=='bs'){S=$('#bk').value.split('\n').map(l=>l.split('|').map(x=>x.trim())).filter(a=>a[1]).map(a=>({n:a[0],u:a[1]}));save();srcUI()}
 if(t.id=='kb'){K=$('#ky').value.trim();localStorage.key=K}};
$('#rf').onclick=load;
if('serviceWorker'in navigator)navigator.serviceWorker.register('sw.js');
load();
