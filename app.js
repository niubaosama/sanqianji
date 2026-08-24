const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];
const DB_NAME = 'sanqianji-v02';
const DB_VERSION = 1;
const STORE = 'items';

const state = {
  view: 'quote', category: 'all', imageTag: '全部', search: '', sort: 'newest',
  quotes: [], images: [], local: [], objectUrls: new Map()
};

const categoryMeta = {
  hot: ['🔥', '热评'], god: ['★', '神评'], famous: ['🏆', '名言'],
  insight: ['💡', '见解'], tucao: ['◔', '吐槽'], long: ['☰', '长段']
};

function escapeHtml(v = '') {
  return String(v).replace(/[&<>'"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));
}
function parseTags(raw='') { return [...new Set(String(raw).split(/[,，#]/).map(s=>s.trim()).filter(Boolean))].slice(0,8); }
function showToast(text) {
  const el = $('#toast'); el.textContent = text; el.classList.add('show'); clearTimeout(showToast.t);
  showToast.t = setTimeout(() => el.classList.remove('show'), 1800);
}

function openDb() {
  return new Promise((resolve,reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, {keyPath:'id'}); };
    req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error);
  });
}
async function dbGetAll() {
  const db = await openDb();
  return new Promise((resolve,reject)=>{ const r=db.transaction(STORE,'readonly').objectStore(STORE).getAll(); r.onsuccess=()=>resolve(r.result||[]); r.onerror=()=>reject(r.error); });
}
async function dbPut(item) {
  const db = await openDb();
  return new Promise((resolve,reject)=>{ const tx=db.transaction(STORE,'readwrite'); tx.objectStore(STORE).put(item); tx.oncomplete=resolve; tx.onerror=()=>reject(tx.error); });
}

function getImageSrc(item) {
  if (item.imageBlob instanceof Blob) {
    if (!state.objectUrls.has(item.id)) state.objectUrls.set(item.id, URL.createObjectURL(item.imageBlob));
    return state.objectUrls.get(item.id);
  }
  return item.imageUrl || '';
}
function quoteSearchText(q) { return [q.content,q.source,q.author,...(q.tags||[]),categoryMeta[q.category]?.[1]].join(' ').toLowerCase(); }
function imageSearchText(i) { return [i.caption,i.source,...(i.tags||[])].join(' ').toLowerCase(); }

function getQuotes() {
  let items = [...state.quotes, ...state.local.filter(x=>x.type==='quote')];
  const q = state.search.trim().toLowerCase();
  if (q) items = items.filter(x => quoteSearchText(x).includes(q));
  if (state.category !== 'all') items = items.filter(x => x.category === state.category);
  if (state.sort === 'mostLiked') items.sort((a,b)=>(b.likes||0)-(a.likes||0));
  else if (state.sort === 'random') items.sort(()=>Math.random()-.5);
  else items.sort((a,b)=>Number(b.id)-Number(a.id));
  return items;
}
function getImages() {
  let items = [...state.images, ...state.local.filter(x=>x.type==='image')];
  const q = state.search.trim().toLowerCase();
  if (q) items = items.filter(x => imageSearchText(x).includes(q));
  if (state.imageTag !== '全部') items = items.filter(x => (x.tags||[]).includes(state.imageTag));
  if (state.sort === 'random') items.sort(()=>Math.random()-.5);
  else items.sort((a,b)=>new Date(b.createdAt||0)-new Date(a.createdAt||0));
  return items;
}

function renderImageTags() {
  const root = $('#imageCategories');
  const all = [...state.images, ...state.local.filter(x=>x.type==='image')];
  const tags = [...new Set(all.flatMap(x=>x.tags||[]))].slice(0,10);
  const options = ['全部', ...tags];
  if (!options.includes(state.imageTag)) state.imageTag='全部';
  root.innerHTML = options.map(t=>`<button class="category-btn ${state.imageTag===t?'active':''}" data-image-tag="${escapeHtml(t)}">${t==='全部'?'全部':`# ${escapeHtml(t)}`}</button>`).join('');
  $$('[data-image-tag]',root).forEach(btn=>btn.addEventListener('click',()=>{state.imageTag=btn.dataset.imageTag;render();}));
}

function iconFor(category) { const m = categoryMeta[category] || ['❞','收录']; return m[0]; }
function renderQuotes(items) {
  const root = $('#quoteGrid');
  root.innerHTML = items.map(q=>`
    <article class="quote-card" data-id="${escapeHtml(q.id)}" tabindex="0">
      <span class="card-source">${iconFor(q.category)} ${escapeHtml(q.source || categoryMeta[q.category]?.[1] || '三千集')}</span>
      <blockquote class="quote-content ${q.category==='long'?'':'short'}">${escapeHtml(q.content)}</blockquote>
      <div class="quote-card-footer">
        <div class="author-line"><strong>— ${escapeHtml(q.author || '未署名')}</strong>
          <button class="like-button" data-like-id="${escapeHtml(q.id)}" aria-label="点赞">♡ <span>${Number(q.likes||0).toLocaleString('zh-CN')}</span></button>
        </div>
        <div class="card-tags">${(q.tags||[]).map(t=>`<span>${escapeHtml(t)}</span>`).join('')}</div>
      </div>
    </article>`).join('');
  $$('.quote-card',root).forEach(card => {
    const open = e => { if (e?.target?.closest('.like-button')) return; location.href = `./reader.html?id=${encodeURIComponent(card.dataset.id)}`; };
    card.addEventListener('click',open); card.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' ')open(e)});
  });
  $$('.like-button',root).forEach(btn=>btn.addEventListener('click',e=>{e.stopPropagation();btn.classList.toggle('liked');btn.firstChild.textContent=btn.classList.contains('liked')?'♥ ':'♡ ';showToast(btn.classList.contains('liked')?'已喜欢':'已取消');}));
}
function renderImages(items) {
  const root = $('#imageFlow');
  root.innerHTML = items.map(i=>`
    <article class="image-card" data-id="${escapeHtml(i.id)}">
      <img src="${escapeHtml(getImageSrc(i))}" alt="${escapeHtml(i.caption||'三千集收录图片')}" loading="lazy">
      <div class="image-meta">
        ${i.caption?`<p class="image-caption">${escapeHtml(i.caption)}</p>`:''}
        <div class="image-source">${escapeHtml(i.source||'三千集收录')}</div>
        <div class="image-tags">${(i.tags||[]).map(t=>`<span># ${escapeHtml(t)}</span>`).join('')}</div>
      </div>
    </article>`).join('');
  $$('.image-card',root).forEach(card=>card.addEventListener('click',()=>openLightbox(items.find(x=>String(x.id)===String(card.dataset.id)))));
}

function render() {
  const quoteMode = state.view === 'quote';
  $('#quoteCategories').classList.toggle('hidden',!quoteMode);
  $('#imageCategories').classList.toggle('hidden',quoteMode);
  $('#sectionTitle').textContent = quoteMode ? '精选内容' : '图片流';
  const items = quoteMode ? getQuotes() : getImages();
  $('#totalCount').textContent = items.length;
  $('#sectionDescription').innerHTML = quoteMode
    ? `共收录 <strong id="totalCount">${items.length}</strong> 条句子 · 点击卡片进入沉浸阅读`
    : `共展示 <strong id="totalCount">${items.length}</strong> 张图片 · 以独立图片流浏览`;
  $('#emptyState').classList.toggle('hidden',items.length!==0);
  $('#quoteGrid').classList.toggle('hidden',!quoteMode||items.length===0);
  $('#imageFlow').classList.toggle('hidden',quoteMode||items.length===0);
  $('#noMore').classList.toggle('hidden',items.length===0);
  if (quoteMode) renderQuotes(items); else { renderImageTags(); renderImages(items); }
}

function setView(view) {
  state.view=view; state.category='all'; state.imageTag='全部';
  $$('.mode-btn').forEach(b=>b.classList.toggle('active',b.dataset.view===view)); render();
}
function openLightbox(item) {
  if (!item) return;
  $('#lightboxImage').src=getImageSrc(item); $('#lightboxCaption').textContent=item.caption||'未写旁注';
  $('#lightboxSource').textContent=item.source||'三千集收录';
  $('#lightboxTags').innerHTML=(item.tags||[]).map(t=>`<span># ${escapeHtml(t)}</span>`).join('');
  $('#lightbox').showModal();
}

function syncComposerType() {
  const type = new FormData($('#composerForm')).get('type') || 'quote';
  $('#quoteFields').classList.toggle('hidden',type!=='quote'); $('#imageFields').classList.toggle('hidden',type!=='image');
}
function openComposer() { $('#composerForm').reset(); $('#imagePreview').classList.add('hidden'); $('#uploadPlaceholder').classList.remove('hidden'); syncComposerType(); $('#composer').showModal(); }
async function saveItem(e) {
  e.preventDefault(); const fd=new FormData(e.currentTarget); const type=fd.get('type');
  let item;
  if(type==='quote') {
    const content=String(fd.get('content')||'').trim(); if(!content){showToast('先写下内容');return;}
    item={id:Date.now(),type:'quote',content,author:String(fd.get('author')||'').trim()||'未署名',source:String(fd.get('quoteSource')||'').trim()||'三千集收录',category:fd.get('category')||'insight',likes:0,tags:parseTags(fd.get('tags')),createdAt:new Date().toISOString()};
  } else {
    const file=$('#imageInput').files?.[0]; if(!file){showToast('先选择一张图片');return;} if(!file.type.startsWith('image/')){showToast('请选择图片文件');return;}
    item={id:`img-${Date.now()}`,type:'image',imageBlob:file,caption:String(fd.get('caption')||'').trim(),source:String(fd.get('imageSource')||'').trim()||'三千集收录',tags:parseTags(fd.get('tags')),createdAt:new Date().toISOString()};
  }
  try { await dbPut(item); state.local.push(item); $('#composer').close(); setView(type); showToast(type==='quote'?'句子已收录':'图片已收录'); }
  catch(err){console.error(err);showToast('保存失败，请检查浏览器存储');}
}

$$('.mode-btn').forEach(b=>b.addEventListener('click',()=>setView(b.dataset.view)));
$$('#quoteCategories .category-btn').forEach(b=>b.addEventListener('click',()=>{state.category=b.dataset.category;$$('#quoteCategories .category-btn').forEach(x=>x.classList.toggle('active',x===b));render();}));
$('#searchInput').addEventListener('input',e=>{state.search=e.target.value;render();});
$('#sortSelect').addEventListener('change',e=>{state.sort=e.target.value;render();});
$('#openComposer').addEventListener('click',openComposer); $('#closeComposer').addEventListener('click',()=>$('#composer').close());
$('#composerForm').addEventListener('change',e=>{if(e.target.name==='type')syncComposerType();}); $('#composerForm').addEventListener('submit',saveItem);
$('#imageInput').addEventListener('change',e=>{const f=e.target.files?.[0];if(!f)return;$('#imagePreview').src=URL.createObjectURL(f);$('#imagePreview').classList.remove('hidden');$('#uploadPlaceholder').classList.add('hidden');});
$('#closeLightbox').addEventListener('click',()=>$('#lightbox').close());
$('#backToTop').addEventListener('click',()=>scrollTo({top:0,behavior:'smooth'}));
addEventListener('scroll',()=>$('#backToTop').classList.toggle('visible',scrollY>500));
addEventListener('beforeunload',()=>state.objectUrls.forEach(URL.revokeObjectURL));

(async function init(){
  try {
    const [quotesRes,imagesRes,local] = await Promise.all([fetch('./data/quotes.json'),fetch('./data/images.json'),dbGetAll().catch(()=>[])]);
    state.quotes=(await quotesRes.json()).quotes||[]; state.images=(await imagesRes.json()).images||[]; state.local=local;
    $('#loading').classList.add('hidden'); render();
  } catch(err) { console.error(err); $('#loading').innerHTML='加载失败，请确认你是通过 <b>python -m http.server 8000</b> 打开的。'; }
})();
