const DATA = window.SANQIAN_DATA || { quotes: [], images: [], articles: [] };
const STORE = window.SANQIAN_STORE;
const KEYWORDS = window.SANQIAN_KEYWORDS;
const LIKE_KEY = 'sanqian-reader-likes-v2';
const HOME_STATE_KEY = 'sanqian-home-state-v2';
const KIND_COLOR = { quote: '#6788d6', network: '#c97867' };
const TAG_ORDER = ['生活','成长','思想','勇气','社会','文学','教育','幽默','时间','其它'];
const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];
const esc = (v = '') => String(v).replace(/[&<>'"]/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', "'":'&#39;', '"':'&quot;' }[c]));
const parseTags = v => [...new Set(String(v || '').split(/[,，]/).map(x => x.trim()).filter(Boolean))].slice(0, 2);
const formatDate = value => { const d = new Date(value || 0); return Number.isNaN(d.getTime()) ? '' : new Intl.DateTimeFormat('zh-CN', { year:'numeric', month:'2-digit', day:'2-digit' }).format(d); };
const plural = type => ({ quote:'quotes', image:'images', article:'articles' })[type];

const navigationType = performance.getEntriesByType?.('navigation')?.[0]?.type || 'navigate';
const freshSeed = () => Date.now() + Math.floor(Math.random() * 1000000);
const state = { view:'quote', tag:'all', imageTag:'all', articleTag:'all', search:'', records:[], seed:freshSeed(), objectUrls:new Map(), imageLimit:36, articleLimit:24 };
let restoredHomeState = null;
try { restoredHomeState = history.state?.sanqianHome || JSON.parse(sessionStorage.getItem(HOME_STATE_KEY) || 'null'); } catch (_) {}
if (restoredHomeState) {
  if (['quote','image','article'].includes(restoredHomeState.view)) state.view = restoredHomeState.view;
  if (typeof restoredHomeState.tag === 'string') state.tag = restoredHomeState.tag;
  if (typeof restoredHomeState.imageTag === 'string') state.imageTag = restoredHomeState.imageTag;
  if (typeof restoredHomeState.articleTag === 'string') state.articleTag = restoredHomeState.articleTag;
  if (typeof restoredHomeState.search === 'string') state.search = restoredHomeState.search;
  // Back/forward restores the same flow; a real reload intentionally gets a new shuffle.
  if (navigationType === 'back_forward' && Number.isFinite(Number(restoredHomeState.seed))) state.seed = Number(restoredHomeState.seed);
  if (Number.isFinite(Number(restoredHomeState.imageLimit))) state.imageLimit = Number(restoredHomeState.imageLimit);
  if (Number.isFinite(Number(restoredHomeState.articleLimit))) state.articleLimit = Number(restoredHomeState.articleLimit);
}
let editing = null;
let toastTimer = null;
let resizeTimer = null;
let imageMasonry = null;


function homeSnapshot(){
  return { view:state.view, tag:state.tag, imageTag:state.imageTag, articleTag:state.articleTag, search:state.search, seed:state.seed, imageLimit:state.imageLimit, articleLimit:state.articleLimit, scrollY:window.scrollY, savedAt:Date.now() };
}
function persistHomeState(){
  const snapshot=homeSnapshot();
  try { sessionStorage.setItem(HOME_STATE_KEY, JSON.stringify(snapshot)); } catch (_) {}
  try { history.replaceState({ ...(history.state||{}), sanqianHome:snapshot }, '', location.href); } catch (_) {}
}

function icons(){ try { window.lucide?.createIcons?.(); } catch (_) {} }
function showToast(text){ const t=$('#toast'); if(!t)return; t.textContent=text; t.classList.add('show'); clearTimeout(toastTimer); toastTimer=setTimeout(()=>t.classList.remove('show'),1600); }
function syncThemeButton(){ const dark=document.documentElement.dataset.theme==='dark'; const b=$('#themeToggle'); if(b)b.innerHTML=`<i data-lucide="${dark?'sun':'moon'}"></i>`; icons(); }
function toggleTheme(){ window.SANQIAN_SETTINGS?.toggleTheme(); syncThemeButton(); }
function editModeEnabled(){ return window.SANQIAN_SETTINGS?.get?.().editMode === true; }
function likedIds(){ try { return new Set(JSON.parse(localStorage.getItem(LIKE_KEY)||'[]').map(String)); } catch(_){ return new Set(); } }
function displayLikes(q){ return likedIds().has(String(q.id)) ? 1 : 0; }
function saveLikes(ids){ try { localStorage.setItem(LIKE_KEY, JSON.stringify([...ids])); } catch(_){} }
function toggleCardLike(button){
  const id=String(button?.dataset.likeId||''); if(!id)return;
  const ids=likedIds(), liked=ids.has(id);
  liked?ids.delete(id):ids.add(id); saveLikes(ids);
  const next=!liked;
  $$('[data-like-id]').filter(el=>String(el.dataset.likeId)===id).forEach(el=>{
    el.classList.toggle('liked',next); el.setAttribute('aria-pressed',String(next)); el.setAttribute('aria-label',next?'取消喜欢':'喜欢');
    const count=el.querySelector('[data-like-count]'); if(count)count.textContent=next?'1':'0';
  });
  button.classList.remove('like-pop'); requestAnimationFrame(()=>button.classList.add('like-pop'));
}

function merged(type){
  const items=STORE.merge(DATA[plural(type)] || [], state.records, type);
  if(type!=='quote') return items.map(item=>({ ...item, tags:Array.isArray(item.tags)&&item.tags.length?item.tags:['其它'] }));
  return items.map(q=>{
    const network=q.kind==='network'||q.author==='佚名'||String(q.source||'').startsWith('网络')||/误署|署名待核/.test(String(q.source||''));
    return {...q, kind:q.kind||(network?'network':'quote'), author:q.author==='佚名'?'来自网络':q.author, likes:0, tags:Array.isArray(q.tags)&&q.tags.length?q.tags:['其它']};
  });
}
function allQuotes(){ return merged('quote'); }
function allImages(){ return merged('image'); }
function allArticles(){ return merged('article'); }
function isSeed(type,id){ return (DATA[plural(type)]||[]).some(x=>String(x.id)===String(id)); }
function findItem(type,id){ return merged(type).find(x=>String(x.id)===String(id)); }

function quoteHaystack(q){ return [q.content,q.author,q.source,...(q.tags||[])].join(' ').toLowerCase(); }
function imageHaystack(i){ return [i.caption,i.source].join(' ').toLowerCase(); }
function articleHaystack(a){ return [a.title,a.summary,a.body,a.author,a.source,...(a.tags||[])].join(' ').toLowerCase(); }
function quoteSearchPool(){ let items=allQuotes(); const term=state.search.trim().toLowerCase(); if(term)items=items.filter(q=>quoteHaystack(q).includes(term)); return items; }
function filteredQuotes(){ let items=quoteSearchPool(); if(state.tag!=='all')items=items.filter(q=>(q.tags||[]).includes(state.tag)); return items; }
function filteredImages(){ let items=allImages(); const term=state.search.trim().toLowerCase(); if(term)items=items.filter(i=>imageHaystack(i).includes(term)); if(state.imageTag!=='all')items=items.filter(i=>(i.tags||['其它']).includes(state.imageTag)); return items.sort((a,b)=>new Date(b.createdAt||0)-new Date(a.createdAt||0)); }
function filteredArticles(){ let items=allArticles(); const term=state.search.trim().toLowerCase(); if(term)items=items.filter(a=>articleHaystack(a).includes(term)); if(state.articleTag!=='all')items=items.filter(a=>(a.tags||['其它']).includes(state.articleTag)); return items.sort((a,b)=>new Date(b.createdAt||0)-new Date(a.createdAt||0)); }

function getImageSrc(item){
  if(item.imageBlob instanceof Blob){ if(!state.objectUrls.has(item.id))state.objectUrls.set(item.id,URL.createObjectURL(item.imageBlob)); return state.objectUrls.get(item.id); }
  return item.imageUrl || '';
}
function seededRandom(seed){ let s=Math.abs(Number(seed)||1)%2147483647||1; return ()=>((s=s*16807%2147483647)-1)/2147483646; }
function shuffled(items,seed){ const out=[...items],r=seededRandom(seed); for(let i=out.length-1;i>0;i--){const j=Math.floor(r()*(i+1));[out[i],out[j]]=[out[j],out[i]];} return out; }
function quoteWindowSize(){ return innerWidth<640?22:innerWidth<1000?34:48; }
function cardWidth(q,idx){ const n=String(q.content||'').length; if(innerWidth<640)return n>90?338:304+(idx%2)*12; if(n>150)return 520; if(n>75)return 468+(idx%2)*18; return 378+(idx%3)*18; }
function laneGap(){ return innerWidth<700?9:12; }
function estimatedTrackWidth(items){
  return items.reduce((sum,q,i)=>sum+cardWidth(q,i),0)+Math.max(0,items.length-1)*laneGap();
}
function laneCount(items){
  if(items.length<=1)return 1;
  const viewport=Math.max(320,document.documentElement.clientWidth||innerWidth||1200);
  const total=estimatedTrackWidth(items);
  const maxLanes=innerWidth<640?2:3;
  // 先保证每一层都足够长、能够形成真正的横向浏览，再考虑增加层数。
  const targetWidth=viewport*(innerWidth<640?1.12:1.28);
  const minCardsPerLane=innerWidth<640?4:6;
  const byWidth=Math.max(1,Math.floor(total/targetWidth));
  const byCount=Math.max(1,Math.floor(items.length/minCardsPerLane));
  return Math.max(1,Math.min(maxLanes,byWidth,byCount));
}
function splitIntoLanes(items,count){
  if(count<=1)return [[...items]];
  const lanes=Array.from({length:count},()=>[]), widths=Array(count).fill(0), gap=laneGap();
  items.forEach((q,i)=>{
    let target=0;
    for(let n=1;n<count;n++)if(widths[n]<widths[target])target=n;
    lanes[target].push(q);
    widths[target]+=cardWidth(q,i)+gap;
  });
  return lanes.filter(Boolean).filter(lane=>lane.length);
}
function sourceLabel(source){ const s=String(source||'').trim(); return /^(网络|来源网络|网络观点)$/.test(s)?'':s; }
function highlight(text,limit=3){ return KEYWORDS?.toHTML?.(text,{limit,salt:text}) ?? esc(text); }
function itemActions(type,id){ return `<div class="item-actions"><button type="button" data-action="edit" data-type="${type}" data-id="${esc(id)}" aria-label="编辑"><i data-lucide="pencil"></i></button><button class="danger" type="button" data-action="delete" data-type="${type}" data-id="${esc(id)}" aria-label="删除"><i data-lucide="trash-2"></i></button></div>`; }
function quoteCard(q,idx){
  const color=KIND_COLOR[q.kind]||KIND_COLOR.quote;
  const source=sourceLabel(q.source);
  const tags=(q.tags||[]).slice(0,2);
  const likes=displayLikes(q);
  const liked=likes>0;
  return `<article class="flow-card" style="--card-width:${cardWidth(q,idx)}px;--kind:${color}">
    <a class="flow-card-link" href="./reader.html?type=quote&id=${encodeURIComponent(q.id)}">
      <div class="flow-card-top"><div class="flow-tags">${tags.map(t=>`<span data-tag-name="${esc(t)}">${esc(t)}</span>`).join('')}</div>${source?`<span class="flow-source">${esc(source)}</span>`:''}</div>
      <blockquote>${highlight(q.content,3)}</blockquote>
    </a>
    <div class="flow-card-bottom"><button class="flow-likes ${liked?'liked':''}" type="button" data-like-id="${esc(q.id)}" aria-label="${liked?'取消喜欢':'喜欢'}" aria-pressed="${liked}"><i data-lucide="heart"></i><span data-like-count>${likes}</span></button><strong>${esc(q.author||'来自网络')}</strong></div>
    ${itemActions('quote',q.id)}
  </article>`;
}
function setupTrafficMotion(){
  $$('.traffic-lane').forEach((lane,laneIndex)=>{
    const track=$('.lane-track',lane),set=$('.lane-set',lane); if(!track||!set)return;
    $$('.lane-set[aria-hidden="true"]',track).forEach(el=>el.remove()); lane.classList.remove('is-moving','is-static'); track.style.removeProperty('--distance'); track.style.removeProperty('--duration');
    track.getBoundingClientRect(); const available=lane.clientWidth,contentWidth=set.scrollWidth;
    if(contentWidth<=available-8){lane.classList.add('is-static');return;}
    const clone=set.cloneNode(true); clone.setAttribute('aria-hidden','true'); clone.querySelectorAll('a,button').forEach(el=>el.setAttribute('tabindex','-1')); track.appendChild(clone);
    // 恢复 v0.9.1 的车流速度：桌面约 28px/s，移动端约 22px/s。
    const basePxPerSecond=innerWidth<700?22:28; const speedPercent=Number(window.SANQIAN_SETTINGS?.get?.().cardSpeed||100); const pxPerSecond=basePxPerSecond*Math.max(.25,Math.min(2.5,speedPercent/100)); const duration=Math.max(28,Math.min(120,contentWidth/pxPerSecond));
    track.style.setProperty('--distance',`${contentWidth}px`); track.style.setProperty('--duration',`${duration+(laneIndex%3)*4}s`); lane.classList.add('is-moving');
  }); icons();
}
function renderTraffic(){
  const root=$('#trafficStage'),all=filteredQuotes(),limit=Math.min(quoteWindowSize(),all.length),windowItems=shuffled(all,state.seed).slice(0,limit); $('#quoteResultMeta').textContent=`${windowItems.length} / ${all.length}`;
  if(!all.length){root.className='traffic-stage empty';root.textContent='暂无内容';return;}
  root.className='traffic-stage'; const count=laneCount(windowItems),lanes=splitIntoLanes(windowItems,count);
  root.innerHTML=lanes.map((lane,laneIndex)=>{const dir=((state.seed+laneIndex*13)%2===0)?'left':'right';return `<div class="traffic-lane" style="--lane-index:${laneIndex}" data-direction="${dir}"><div class="lane-track"><div class="lane-set">${lane.map((q,i)=>quoteCard(q,laneIndex*20+i)).join('')}</div></div></div>`}).join('');
  requestAnimationFrame(()=>requestAnimationFrame(setupTrafficMotion));
}
function imageDisplayRatio(w,h){
  const ratio=(Number(w)||1600)/(Number(h)||1200);
  return Math.max(.72,Math.min(1.65,ratio));
}
function layoutImageMasonry(){
  const grid=$('#imageGrid'); if(!grid)return;
  if(imageMasonry){try{imageMasonry.destroy()}catch(_){} imageMasonry=null;}
  if(!window.Masonry){grid.classList.remove('is-masonry');return;}
  grid.classList.add('is-masonry');
  const gutter=innerWidth<=700?8:12;
  imageMasonry=new window.Masonry(grid,{itemSelector:'.image-card-wrap',columnWidth:'.image-sizer',gutter,percentPosition:true,transitionDuration:0,horizontalOrder:false});
  $$('img',grid).forEach(img=>{if(!img.complete)img.addEventListener('load',()=>imageMasonry?.layout(),{once:true});});
  requestAnimationFrame(()=>imageMasonry?.layout());
}
function renderImages(){
  const items=filteredImages(),shown=items.slice(0,state.imageLimit); $('#imageResultMeta').textContent=`${items.length} 张`; $('#imageEmpty').classList.toggle('hidden',items.length>0); $('#imageMoreWrap').classList.toggle('hidden',shown.length>=items.length);
  const grid=$('#imageGrid');
  grid.innerHTML=`<div class="image-sizer" aria-hidden="true"></div>`+shown.map(item=>{const src=getImageSrc(item); const w=Number(item.width)||1600,h=Number(item.height)||1200,ratio=imageDisplayRatio(w,h),tall=h/w>1.55; return `<article class="image-card-wrap ${tall?'is-tall':''}"><a class="image-card-link" style="--image-ratio:${ratio}" href="${esc(src)}" data-pswp-width="${w}" data-pswp-height="${h}" data-caption="${esc(item.caption||'')}" data-source="${esc(item.source||'')}" target="_blank" rel="noopener"><img src="${esc(src)}" alt="${esc(item.caption||'图片')}" loading="lazy"><div class="image-card-overlay"><p>${esc(item.caption||'无题')}</p><small>${esc(item.source||'')}</small></div>${tall?'<span class="image-long-badge">长图</span>':''}</a>${itemActions('image',item.id)}</article>`}).join('');
  layoutImageMasonry(); icons();
}
function articleExcerpt(item){return item.summary||String(item.body||'').replace(/\s+/g,' ').slice(0,150);}
function renderArticles(){
  const items=filteredArticles(),shown=items.slice(0,state.articleLimit); $('#articleResultMeta').textContent=`${items.length} 篇`; $('#articleEmpty').classList.toggle('hidden',items.length>0); $('#articleMoreWrap').classList.toggle('hidden',shown.length>=items.length);
  $('#articleGrid').innerHTML=shown.map(item=>`<article class="article-card"><a class="article-card-link" href="./reader.html?type=article&id=${encodeURIComponent(item.id)}"><div><h3>${esc(item.title||'无题')}</h3><p>${esc(articleExcerpt(item))}</p></div><div class="article-meta"><strong>${esc(item.author||'来自网络')}</strong><span>${esc(item.source||'')}</span><span>${esc(formatDate(item.createdAt))}</span></div></a>${itemActions('article',item.id)}</article>`).join(''); icons();
}
function sortedTagEntries(pool,{includeOther=false,max=10}={}){
  const counts=new Map();
  pool.forEach(item=>(item.tags||['其它']).forEach(tag=>counts.set(tag,(counts.get(tag)||0)+1)));
  if(includeOther&&!counts.has('其它'))counts.set('其它',0);
  return [...counts.entries()].sort((a,b)=>{
    if(a[0]==='其它'&&b[0]!=='其它')return 1;if(b[0]==='其它'&&a[0]!=='其它')return -1;
    if(b[1]!==a[1])return b[1]-a[1];
    const ai=TAG_ORDER.indexOf(a[0]),bi=TAG_ORDER.indexOf(b[0]);
    if(ai>=0||bi>=0){if(ai<0)return 1;if(bi<0)return -1;if(ai!==bi)return ai-bi;}
    return a[0].localeCompare(b[0],'zh-CN');
  }).slice(0,max);
}
function renderTagStrip(rootId,pool,selected,onKey,{includeOther=false,unit=''}={}){
  const root=$(rootId); if(!root)return;
  const entries=sortedTagEntries(pool,{includeOther,max:10});
  if(state[onKey]!=='all'&&!entries.some(([tag])=>tag===state[onKey]))state[onKey]='all';
  root.innerHTML=`<button class="filter-chip ${state[onKey]==='all'?'active':''}" data-tag="all"><span>全部</span><small>${pool.length}</small></button>`+entries.map(([tag,count])=>`<button class="filter-chip ${state[onKey]===tag?'active':''}" data-tag="${esc(tag)}"><span>${esc(tag)}</span><small>${count}${unit}</small></button>`).join('');
}
function renderQuoteFilters(){ renderTagStrip('#quoteTags',quoteSearchPool(),'tag','tag',{includeOther:true}); }
function renderImageFilters(){
  let pool=allImages(); const term=state.search.trim().toLowerCase(); if(term)pool=pool.filter(i=>imageHaystack(i).includes(term));
  renderTagStrip('#imageTags',pool,'imageTag','imageTag',{includeOther:true});
}
function renderArticleFilters(){
  let pool=allArticles(); const term=state.search.trim().toLowerCase(); if(term)pool=pool.filter(a=>articleHaystack(a).includes(term));
  renderTagStrip('#articleTags',pool,'articleTag','articleTag',{includeOther:true});
}
function refreshStats(){
  $('#quoteStat').textContent=allQuotes().length; $('#imageStat').textContent=allImages().length; $('#articleStat').textContent=allArticles().length; renderQuoteFilters(); renderImageFilters(); renderArticleFilters();
}
function setView(view,pushHash=true){
  if(!['quote','image','article'].includes(view))view='quote'; state.view=view; document.body.dataset.activeView=view; $$('[data-nav-view]').forEach(el=>el.classList.toggle('active',el.dataset.navView===view));
  $('#quoteView').classList.toggle('hidden',view!=='quote'); $('#imageSection').classList.toggle('hidden',view!=='image'); $('#articleSection').classList.toggle('hidden',view!=='article');
  if(pushHash&&location.hash!==`#${view}`)history.replaceState(history.state,'',`#${view}`); if(view==='quote'){renderQuoteFilters();renderTraffic();} if(view==='image'){renderImageFilters();renderImages();} if(view==='article'){renderArticleFilters();renderArticles();} icons();
}
function renderCurrent(){ refreshStats(); if(state.view==='quote')renderTraffic(); if(state.view==='image')renderImages(); if(state.view==='article')renderArticles(); }

function syncComposerType(){ const type=new FormData($('#composerForm')).get('type')||'quote'; $('#quoteFields').classList.toggle('hidden',type!=='quote'); $('#imageFields').classList.toggle('hidden',type!=='image'); $('#articleFields').classList.toggle('hidden',type!=='article'); }
function lockType(type,locked){ $$('input[name="type"]').forEach(r=>{r.checked=r.value===type;r.disabled=locked&&r.value!==type;}); $('#composerTypeSwitch').classList.toggle('is-locked',locked); }
function resetComposer(){ editing=null; const f=$('#composerForm');f.reset(); lockType('quote',false); $('#composerKicker').textContent='新收录';$('#composerTitle').textContent='添加内容';$('#imagePreview').classList.add('hidden');$('#uploadPlaceholder').classList.remove('hidden');syncComposerType(); }
function openComposer(type='quote',item=null){
  resetComposer(); lockType(type,Boolean(item)); if(item){ editing={type,id:item.id,seed:isSeed(type,item.id)}; $('#composerKicker').textContent='编辑';$('#composerTitle').textContent=type==='quote'?'编辑句子':type==='image'?'编辑图片':'编辑文章';
    const f=$('#composerForm'); if(type==='quote'){f.elements.content.value=item.content||'';f.elements.author.value=item.author||'';f.elements.quoteSource.value=item.source||'';f.elements.kind.value=item.kind||'quote';f.elements.quoteTags.value=(item.tags||[]).join('，');}
    if(type==='image'){f.elements.caption.value=item.caption||'';f.elements.imageSource.value=item.source||'';f.elements.imageTag.value=(item.tags||['其它'])[0]||'其它';const src=getImageSrc(item);if(src){$('#imagePreview').src=src;$('#imagePreview').classList.remove('hidden');$('#uploadPlaceholder').classList.add('hidden');}}
    if(type==='article'){f.elements.articleTitle.value=item.title||'';f.elements.articleSummary.value=item.summary||'';f.elements.articleBody.value=item.body||'';f.elements.articleAuthor.value=item.author||'';f.elements.articleSource.value=item.source||'';f.elements.articleTag.value=(item.tags||['其它'])[0]||'其它';}
  }
  syncComposerType(); window.SANQIAN_DIALOGS?.open($('#composer')) || $('#composer').showModal(); icons();
}
async function readImageSize(file){try{const bitmap=await createImageBitmap(file);const out={width:bitmap.width,height:bitmap.height};bitmap.close?.();return out;}catch(_){return {width:1600,height:1200};}}
async function reloadRecords(){ state.records=await STORE.getAll().catch(()=>[]); }
async function saveItem(e){
  e.preventDefault(); const fd=new FormData(e.currentTarget),type=fd.get('type')||editing?.type||'quote',now=new Date().toISOString(); const original=editing?findItem(editing.type,editing.id):null; let item;
  if(type==='quote'){
    const content=String(fd.get('content')||'').trim(); if(!content)return showToast('请输入内容'); const kind=fd.get('kind')==='network'?'network':'quote'; const author=String(fd.get('author')||'').trim()||(kind==='network'?'来自网络':'未署名');
    item={...(original||{}),id:editing?.id||`local-q-${Date.now()}`,type,content,author,source:String(fd.get('quoteSource')||'').trim(),kind,tags:parseTags(fd.get('quoteTags')),likes:0,createdAt:original?.createdAt||now};
  } else if(type==='image'){
    const file=$('#imageInput').files?.[0]; if(!file&&!original)return showToast('请选择图片'); item={...(original||{}),id:editing?.id||`local-i-${Date.now()}`,type,caption:String(fd.get('caption')||'').trim(),source:String(fd.get('imageSource')||'').trim(),tags:[String(fd.get('imageTag')||'其它').trim()||'其它'],createdAt:original?.createdAt||now};
    if(file){const size=await readImageSize(file);item.imageBlob=file;item.width=size.width;item.height=size.height;delete item.imageUrl; const old=state.objectUrls.get(item.id);if(old){URL.revokeObjectURL(old);state.objectUrls.delete(item.id);}}
  } else {
    const title=String(fd.get('articleTitle')||'').trim(),body=String(fd.get('articleBody')||'').trim(); if(!title||!body)return showToast('请输入标题和正文'); item={...(original||{}),id:editing?.id||`local-a-${Date.now()}`,type,title,summary:String(fd.get('articleSummary')||'').trim(),body,author:String(fd.get('articleAuthor')||'').trim()||'来自网络',source:String(fd.get('articleSource')||'').trim(),tags:[String(fd.get('articleTag')||'其它').trim()||'其它'],createdAt:original?.createdAt||now};
  }
  if(editing?.seed)item.__override=true; await STORE.put(item); await reloadRecords(); window.SANQIAN_DIALOGS?.close($('#composer')) || $('#composer').close(); renderCurrent(); showToast(editing?'已更新':'已保存'); editing=null;
}
async function deleteItem(type,id){
  if(!editModeEnabled())return showToast('请先在设置中开启编辑模式');
  const item=findItem(type,id); if(!item)return; const label=type==='quote'?'这条句子':type==='image'?'这张图片':'这篇文章'; if(!confirm(`删除${label}？`))return;
  if(isSeed(type,id))await STORE.put({id:item.id,type,__deleted:true}); else await STORE.remove(item.id); const url=state.objectUrls.get(item.id);if(url){URL.revokeObjectURL(url);state.objectUrls.delete(item.id);} await reloadRecords(); renderCurrent(); showToast('已删除');
}
function bindActions(){
  document.addEventListener('click',e=>{const readerLink=e.target.closest('a[href*="reader.html"]');if(readerLink)persistHomeState();const like=e.target.closest('[data-like-id]');if(like){e.preventDefault();e.stopPropagation();toggleCardLike(like);return;}const btn=e.target.closest('[data-action]');if(!btn)return;e.preventDefault();e.stopPropagation();if(!editModeEnabled())return;const type=btn.dataset.type,id=btn.dataset.id;if(btn.dataset.action==='edit'){const item=findItem(type,id);if(item)openComposer(type,item);}if(btn.dataset.action==='delete')deleteItem(type,id);});
}
function bindUI(){
  $$('[data-nav-view]').forEach(a=>a.addEventListener('click',e=>{e.preventDefault();setView(a.dataset.navView);}));
  $('#searchToggle').onclick=()=>{const p=$('#searchPanel');p.classList.toggle('open');p.setAttribute('aria-hidden',String(!p.classList.contains('open')));if(p.classList.contains('open'))setTimeout(()=>$('#searchInput').focus(),40);};
  $('#clearSearch').onclick=()=>{$('#searchInput').value='';state.search='';renderCurrent();}; $('#searchInput').oninput=e=>{state.search=e.target.value;renderCurrent();};
  $('#themeToggle').onclick=toggleTheme; $('#settingsToggle').onclick=()=>window.SANQIAN_SETTINGS?.openDialog(); $('#openComposer').onclick=()=>openComposer(state.view==='image'?'image':state.view==='article'?'article':'quote');
  $('#quoteTags').addEventListener('click',e=>{const btn=e.target.closest('[data-tag]');if(!btn)return;state.tag=btn.dataset.tag||'all';renderQuoteFilters();renderTraffic();});
  $('#imageTags').addEventListener('click',e=>{const btn=e.target.closest('[data-tag]');if(!btn)return;state.imageTag=btn.dataset.tag||'all';state.imageLimit=36;renderImageFilters();renderImages();});
  $('#articleTags').addEventListener('click',e=>{const btn=e.target.closest('[data-tag]');if(!btn)return;state.articleTag=btn.dataset.tag||'all';state.articleLimit=24;renderArticleFilters();renderArticles();});
  $('#shuffleButton').onclick=()=>{state.seed=freshSeed();renderTraffic();}; $('#closeComposer').onclick=()=>window.SANQIAN_DIALOGS?.close($('#composer')) || $('#composer').close(); $('#composerForm').addEventListener('change',e=>{if(e.target.name==='type')syncComposerType();}); $('#composerForm').addEventListener('submit',saveItem);
  $('#imageInput').onchange=e=>{const file=e.target.files?.[0];if(!file)return;$('#imagePreview').src=URL.createObjectURL(file);$('#imagePreview').classList.remove('hidden');$('#uploadPlaceholder').classList.add('hidden');};
  $('#imageMore').onclick=()=>{state.imageLimit+=36;renderImages();}; $('#articleMore').onclick=()=>{state.articleLimit+=24;renderArticles();};
  document.addEventListener('sanqian-settings-change',e=>{syncThemeButton();const changed=e.detail?.changed;if(state.view==='quote'&&['textSize','readingFont','siteFont','cardWeight','cardSpeed'].includes(changed))requestAnimationFrame(setupTrafficMotion);}); window.addEventListener('resize',()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(()=>{if(state.view==='quote')renderTraffic();if(state.view==='image')layoutImageMasonry();},180);}); window.addEventListener('sanqian-masonry-ready',()=>{if(state.view==='image')layoutImageMasonry();});
  window.addEventListener('scroll',()=>$('#topbar')?.classList.toggle('scrolled',scrollY>4),{passive:true}); window.addEventListener('pagehide',persistHomeState); bindActions();
}
async function init(){
  await reloadRecords(); window.SANQIAN_SETTINGS?.apply(); bindUI(); syncThemeButton(); refreshStats();
  if(state.search) $('#searchInput').value=state.search;
  const hash=location.hash.slice(1); const initialView=['quote','image','article'].includes(hash)?hash:(restoredHomeState?.view||'quote'); setView(initialView,false);
  if(restoredHomeState && Number.isFinite(Number(restoredHomeState.scrollY))){document.documentElement.classList.add('restoring-home');requestAnimationFrame(()=>requestAnimationFrame(()=>{scrollTo(0,Number(restoredHomeState.scrollY)||0);document.documentElement.classList.remove('restoring-home')}));}
  const params=new URLSearchParams(location.search); if(params.get('search')==='1'){const p=$('#searchPanel');p.classList.add('open');p.setAttribute('aria-hidden','false');setTimeout(()=>$('#searchInput').focus(),40);} if(params.get('compose')==='1')openComposer(params.get('type')||'quote'); const edit=params.get('edit'); if(edit&&editModeEnabled()){const cut=edit.indexOf(':');if(cut>0){const type=edit.slice(0,cut),id=edit.slice(cut+1),item=findItem(type,id);if(item)openComposer(type,item);}}
  icons();
}
init().catch(err=>{console.error(err);showToast('初始化失败');});
