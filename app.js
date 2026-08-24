const DATA = window.SANQIAN_DATA || {quotes:[],images:[]};
const DB_NAME = 'sanqianji-v02';
const STORE = 'items';
const categoryMeta = {
  hot:['热评','#ff6b4a'], god:['神评','#8c6df2'], famous:['名言','#2aa876'], insight:['见解','#2786d6'], tucao:['吐槽','#e2a329'], long:['长段','#58615c']
};
const cardTones = ['#fbfaf7','#f0f4ef','#f6f0eb','#eef2f4','#f4eff5','#f5f2e9'];
const cardGlows = ['rgba(255,92,53,.15)','rgba(55,139,96,.14)','rgba(88,110,205,.13)','rgba(171,114,185,.13)','rgba(227,164,62,.15)'];
const $ = s => document.querySelector(s);
const $$ = (s,r=document) => [...r.querySelectorAll(s)];
const esc = (v='') => String(v).replace(/[&<>'"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));
const parseTags = v => String(v||'').split(/[,，]/).map(x=>x.trim()).filter(Boolean).slice(0,12);

const state = {view:'quote',category:'all',imageTag:'全部',search:'',quotes:[...DATA.quotes],images:[...DATA.images],local:[],seed:Date.now(),objectUrls:new Map()};
let toastTimer = null;

function openDb(){return new Promise((resolve,reject)=>{const req=indexedDB.open(DB_NAME,1);req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains(STORE))req.result.createObjectStore(STORE,{keyPath:'id'})};req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)})}
async function dbGetAll(){const db=await openDb();return new Promise((resolve,reject)=>{const r=db.transaction(STORE,'readonly').objectStore(STORE).getAll();r.onsuccess=()=>resolve(r.result||[]);r.onerror=()=>reject(r.error)})}
async function dbPut(item){const db=await openDb();return new Promise((resolve,reject)=>{const tx=db.transaction(STORE,'readwrite');tx.objectStore(STORE).put(item);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error)})}
function getImageSrc(item){if(item.imageBlob instanceof Blob){if(!state.objectUrls.has(item.id))state.objectUrls.set(item.id,URL.createObjectURL(item.imageBlob));return state.objectUrls.get(item.id)}return item.imageUrl||''}
function showToast(text){const t=$('#toast');t.textContent=text;t.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.classList.remove('show'),1800)}
function seededRandom(seed){let s=seed%2147483647;if(s<=0)s+=2147483646;return()=>((s=s*16807%2147483647)-1)/2147483646}
function shuffled(items,seed){const out=[...items],rand=seededRandom(seed);for(let i=out.length-1;i>0;i--){const j=Math.floor(rand()*(i+1));[out[i],out[j]]=[out[j],out[i]]}return out}
function allQuotes(){return [...state.quotes,...state.local.filter(x=>x.type==='quote')]}
function allImages(){return [...state.images,...state.local.filter(x=>x.type==='image')]}
function quoteHaystack(q){return [q.content,q.author,q.source,...(q.tags||[]),categoryMeta[q.category]?.[0]].join(' ').toLowerCase()}
function imageHaystack(i){return [i.caption,i.source,...(i.tags||[])].join(' ').toLowerCase()}
function filteredQuotes(){let items=allQuotes();const term=state.search.trim().toLowerCase();if(term)items=items.filter(q=>quoteHaystack(q).includes(term));if(state.category!=='all')items=items.filter(q=>q.category===state.category);return items}
function filteredImages(){let items=allImages();const term=state.search.trim().toLowerCase();if(term)items=items.filter(i=>imageHaystack(i).includes(term));if(state.imageTag!=='全部')items=items.filter(i=>(i.tags||[]).includes(state.imageTag));return items}

function cardWidth(q,idx){const n=(q.content||'').length;if(n>90)return 430+(idx%2)*25;if(n>45)return 370+(idx%3)*18;return 300+(idx%4)*18}
function renderCard(q,idx){const meta=categoryMeta[q.category]||['收录','#ff5c35'];const tone=cardTones[(idx+q.content.length)%cardTones.length];const glow=cardGlows[(idx+String(q.id).length)%cardGlows.length];return `<a class="flow-card ${q.category==='long'?'long':''}" href="./reader.html?id=${encodeURIComponent(q.id)}" style="--card-width:${cardWidth(q,idx)}px;--card-tone:${tone};--glow:${glow};--accent:${meta[1]}">
  <div class="flow-card-top"><span class="flow-kind"><i></i>${esc(meta[0])} · ${esc(q.source||'三千集')}</span><span class="flow-likes">♡ ${Number(q.likes||0).toLocaleString('zh-CN')}</span></div>
  <blockquote>${esc(q.content)}</blockquote>
  <div class="flow-card-bottom"><strong>— ${esc(q.author||'未署名')}</strong><span class="flow-open">→</span></div>
</a>`}
function laneCountForViewport(count){if(count<8)return Math.min(2,Math.max(1,count));const width=innerWidth;if(width<640)return 3+Math.floor((state.seed/17)%2);if(width<1000)return 4+Math.floor((state.seed/13)%2);return 5+Math.floor((state.seed/11)%2)}
function renderTraffic(){const root=$('#trafficStage');const items=filteredQuotes();$('#quoteResultCount').textContent=items.length;if(!items.length){root.className='traffic-stage empty';root.textContent='没有找到符合条件的句子。';return}root.className='traffic-stage';const count=laneCountForViewport(items.length);const mixed=shuffled(items,state.seed);const lanes=Array.from({length:count},()=>[]);mixed.forEach((q,i)=>lanes[i%count].push(q));root.innerHTML=lanes.map((lane,i)=>{
  let set=[...lane];while(set.length<6)set=set.concat(lane);set=set.slice(0,Math.max(6,Math.min(10,set.length)));
  const direction=((state.seed+i*7)%2===0)?'left':'right';
  const duration=42+((state.seed+i*19)%28);
  const cards=set.map((q,j)=>renderCard(q,i*10+j)).join('');
  return `<div class="traffic-lane" data-direction="${direction}"><div class="lane-track" style="--duration:${duration}s"><div class="lane-set">${cards}</div><div class="lane-set" aria-hidden="true">${cards}</div></div></div>`;
}).join('')}
function renderImageTags(){const tags=[...new Set(allImages().flatMap(i=>i.tags||[]))].slice(0,12);const options=['全部',...tags];if(!options.includes(state.imageTag))state.imageTag='全部';$('#imageTags').innerHTML=options.map(t=>`<button class="filter-chip ${state.imageTag===t?'active':''}" data-image-tag="${esc(t)}">${t==='全部'?'全部':`# ${esc(t)}`}</button>`).join('');$$('[data-image-tag]').forEach(btn=>btn.onclick=()=>{state.imageTag=btn.dataset.imageTag;renderImages()})}
function renderImages(){renderImageTags();const items=filteredImages();const root=$('#imageGrid');$('#imageEmpty').classList.toggle('hidden',items.length>0);root.innerHTML=items.map(i=>`<article class="image-card" data-id="${esc(i.id)}"><img src="${esc(getImageSrc(i))}" alt="${esc(i.caption||'三千集收录图片')}" loading="lazy"><div class="image-card-overlay"><p>${esc(i.caption||'无题')}</p><small>${esc(i.source||'三千集收录')}</small></div></article>`).join('');$$('.image-card',root).forEach(card=>card.onclick=()=>openLightbox(items.find(i=>String(i.id)===String(card.dataset.id))))}
function refreshStats(){$('#quoteStat').textContent=allQuotes().length;$('#imageStat').textContent=allImages().length}
function setView(view){state.view=view;$$('.view-btn').forEach(b=>b.classList.toggle('active',b.dataset.view===view));const quoteMode=view==='quote';$('#quoteToolbar').classList.toggle('hidden',!quoteMode);$('#trafficStage').classList.toggle('hidden',!quoteMode);$('#imageSection').classList.toggle('hidden',quoteMode);if(quoteMode)renderTraffic();else renderImages()}

function openLightbox(item){if(!item)return;$('#lightboxImage').src=getImageSrc(item);$('#lightboxCaption').textContent=item.caption||'无题';$('#lightboxSource').textContent=item.source||'三千集收录';$('#lightboxTags').innerHTML=(item.tags||[]).map(t=>`<span># ${esc(t)}</span>`).join('');$('#lightbox').showModal()}
function syncComposerType(){const type=new FormData($('#composerForm')).get('type')||'quote';$('#quoteFields').classList.toggle('hidden',type!=='quote');$('#imageFields').classList.toggle('hidden',type!=='image')}
function openComposer(){const form=$('#composerForm');form.reset();$('#imagePreview').classList.add('hidden');$('#uploadPlaceholder').classList.remove('hidden');syncComposerType();$('#composer').showModal()}
async function saveItem(e){e.preventDefault();const fd=new FormData(e.currentTarget);const type=fd.get('type');let item;if(type==='quote'){const content=String(fd.get('content')||'').trim();if(!content){showToast('先写下内容');return}item={id:Date.now(),type:'quote',content,author:String(fd.get('author')||'').trim()||'未署名',source:String(fd.get('quoteSource')||'').trim()||'三千集收录',category:fd.get('category')||'insight',likes:0,tags:parseTags(fd.get('tags')),createdAt:new Date().toISOString()}}else{const file=$('#imageInput').files?.[0];if(!file){showToast('先选择一张图片');return}if(!file.type.startsWith('image/')){showToast('请选择图片文件');return}item={id:`img-${Date.now()}`,type:'image',imageBlob:file,caption:String(fd.get('caption')||'').trim(),source:String(fd.get('imageSource')||'').trim()||'三千集收录',tags:parseTags(fd.get('tags')),createdAt:new Date().toISOString()}}try{await dbPut(item);state.local.push(item);$('#composer').close();refreshStats();setView(type);showToast(type==='quote'?'句子已收录':'图片已收录')}catch(err){console.error(err);showToast('保存失败，请检查浏览器存储')}}

$$('.view-btn').forEach(b=>b.onclick=()=>setView(b.dataset.view));
$$('[data-category]').forEach(b=>b.onclick=()=>{state.category=b.dataset.category;$$('[data-category]').forEach(x=>x.classList.toggle('active',x===b));renderTraffic()});
$('#shuffleButton').onclick=()=>{state.seed=Date.now()+Math.floor(Math.random()*9999);renderTraffic()};
$('#searchToggle').onclick=()=>{const panel=$('#searchPanel');const open=!panel.classList.contains('open');panel.classList.toggle('open',open);panel.setAttribute('aria-hidden',String(!open));if(open)setTimeout(()=>$('#searchInput').focus(),80)};
$('#clearSearch').onclick=()=>{$('#searchInput').value='';state.search='';state.view==='quote'?renderTraffic():renderImages();$('#searchInput').focus()};
$('#searchInput').oninput=e=>{state.search=e.target.value;state.view==='quote'?renderTraffic():renderImages()};
$('#openComposer').onclick=openComposer;$('#closeComposer').onclick=()=>$('#composer').close();$('#composerForm').onchange=e=>{if(e.target.name==='type')syncComposerType()};$('#composerForm').onsubmit=saveItem;
$('#imageInput').onchange=e=>{const f=e.target.files?.[0];if(!f)return;$('#imagePreview').src=URL.createObjectURL(f);$('#imagePreview').classList.remove('hidden');$('#uploadPlaceholder').classList.add('hidden')};
$('#closeLightbox').onclick=()=>$('#lightbox').close();
addEventListener('scroll',()=>$('#topbar').classList.toggle('scrolled',scrollY>12),{passive:true});
addEventListener('resize',()=>{clearTimeout(window.__sqResize);window.__sqResize=setTimeout(()=>{if(state.view==='quote')renderTraffic()},180)});
addEventListener('keydown',e=>{if(e.key==='Escape'&&$('#searchPanel').classList.contains('open')){$('#searchPanel').classList.remove('open');$('#searchPanel').setAttribute('aria-hidden','true')}});
addEventListener('beforeunload',()=>state.objectUrls.forEach(url=>URL.revokeObjectURL(url)));

(async function init(){try{state.local=await dbGetAll().catch(()=>[]);refreshStats();renderTraffic()}catch(err){console.error(err);renderTraffic()}})();
