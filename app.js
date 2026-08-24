const DATA = window.SANQIAN_DATA || { quotes: [], images: [], articles: [] };
const DB_NAME = 'sanqianji-v02';
const STORE = 'items';
const CATEGORY = {
  hot: ['热评', '#ef7458'],
  god: ['神评', '#8a79da'],
  famous: ['名言', '#4d9a72'],
  insight: ['见解', '#4d7fd1'],
  tucao: ['吐槽', '#c98d37'],
  long: ['长段', '#707670']
};

const $ = s => document.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];
const esc = (v = '') => String(v).replace(/[&<>'"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[c]));
const parseTags = v => String(v || '').split(/[,，]/).map(x => x.trim()).filter(Boolean).slice(0, 16);
const formatDate = value => {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
};

const state = {
  view: 'quote',
  category: 'all',
  imageTag: '全部',
  search: '',
  quotes: [...(DATA.quotes || [])],
  images: [...(DATA.images || [])],
  articles: [...(DATA.articles || [])],
  local: [],
  seed: Date.now(),
  objectUrls: new Map(),
  imageLimit: 36,
  articleLimit: 24
};
let toastTimer = null;

function icons() {
  try { window.lucide?.createIcons?.(); } catch (e) { console.warn('Icon render skipped', e); }
}
function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  localStorage.setItem('sanqian-theme', theme);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = theme === 'dark' ? '#0f1110' : '#f5f6f3';
  const button = $('#themeToggle');
  if (button) button.innerHTML = `<i data-lucide="${theme === 'dark' ? 'sun' : 'moon'}">${theme === 'dark' ? '☀' : '◐'}</i>`;
  icons();
}
function toggleTheme() { setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'); }

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function dbGetAll() {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const req = db.transaction(STORE, 'readonly').objectStore(STORE).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}
async function dbPut(item) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(item);
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
}
function getImageSrc(item) {
  if (item.imageBlob instanceof Blob) {
    if (!state.objectUrls.has(item.id)) state.objectUrls.set(item.id, URL.createObjectURL(item.imageBlob));
    return state.objectUrls.get(item.id);
  }
  return item.imageUrl || '';
}
function showToast(text) {
  const t = $('#toast');
  t.textContent = text;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 1700);
}
function seededRandom(seed) {
  let s = Math.abs(Number(seed) || 1) % 2147483647;
  if (!s) s = 1;
  return () => ((s = s * 16807 % 2147483647) - 1) / 2147483646;
}
function shuffled(items, seed) {
  const out = [...items], random = seededRandom(seed);
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function allQuotes() { return [...state.quotes, ...state.local.filter(x => x.type === 'quote')]; }
function allImages() { return [...state.images, ...state.local.filter(x => x.type === 'image')]; }
function allArticles() { return [...state.articles, ...state.local.filter(x => x.type === 'article')]; }
function quoteHaystack(q) { return [q.content, q.author, q.source, ...(q.tags || []), CATEGORY[q.category]?.[0]].join(' ').toLowerCase(); }
function imageHaystack(i) { return [i.caption, i.source, ...(i.tags || [])].join(' ').toLowerCase(); }
function articleHaystack(a) { return [a.title, a.summary, a.body, a.author, a.source, ...(a.tags || [])].join(' ').toLowerCase(); }
function filteredQuotes() {
  let items = allQuotes();
  const term = state.search.trim().toLowerCase();
  if (term) items = items.filter(q => quoteHaystack(q).includes(term));
  if (state.category !== 'all') items = items.filter(q => q.category === state.category);
  return items;
}
function filteredImages() {
  let items = allImages();
  const term = state.search.trim().toLowerCase();
  if (term) items = items.filter(i => imageHaystack(i).includes(term));
  if (state.imageTag !== '全部') items = items.filter(i => (i.tags || []).includes(state.imageTag));
  return items;
}
function filteredArticles() {
  let items = allArticles();
  const term = state.search.trim().toLowerCase();
  if (term) items = items.filter(a => articleHaystack(a).includes(term));
  return items.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
}

function quoteWindowSize() {
  if (innerWidth < 640) return 24;
  if (innerWidth < 1000) return 36;
  return 54;
}
function cardWidth(q, idx) {
  const n = (q.content || '').length;
  if (innerWidth < 640) return n > 80 ? 340 : 300 + (idx % 3) * 14;
  if (n > 120) return 470;
  if (n > 65) return 420 + (idx % 2) * 18;
  return 340 + (idx % 4) * 20;
}
function quoteCard(q, idx) {
  const [name, color] = CATEGORY[q.category] || ['收录', '#707670'];
  return `<a class="flow-card ${q.category === 'long' ? 'long' : ''}" href="./reader.html?type=quote&id=${encodeURIComponent(q.id)}" style="--card-width:${cardWidth(q, idx)}px;--kind:${color}">
    <div class="flow-card-top">
      <span class="flow-kind"><i></i>${esc(name)} · ${esc(q.source || '三千集')}</span>
      <span class="flow-likes">${Number(q.likes || 0).toLocaleString('zh-CN')}</span>
    </div>
    <blockquote>${esc(q.content)}</blockquote>
    <div class="flow-card-bottom"><strong>${esc(q.author || '未署名')}</strong><span class="flow-open">↗</span></div>
  </a>`;
}
function laneCount(count) {
  if (count <= 1) return 1;
  if (count < 7) return 2;
  if (innerWidth < 640) return 3;
  if (innerWidth < 1000) return 4;
  return 5;
}
function renderTraffic() {
  const root = $('#trafficStage');
  const all = filteredQuotes();
  const limit = Math.min(quoteWindowSize(), all.length);
  const windowItems = shuffled(all, state.seed).slice(0, limit);
  $('#quoteResultMeta').textContent = `${windowItems.length} / ${all.length}`;
  if (!all.length) {
    root.className = 'traffic-stage empty';
    root.textContent = '暂无内容';
    return;
  }
  root.className = 'traffic-stage';
  const count = laneCount(windowItems.length);
  const lanes = Array.from({ length: count }, () => []);
  windowItems.forEach((q, i) => lanes[i % count].push(q));
  root.innerHTML = lanes.map((lane, laneIndex) => {
    const direction = ((state.seed + laneIndex * 13) % 2 === 0) ? 'left' : 'right';
    const duration = 54 + ((state.seed + laneIndex * 17) % 27);
    const cards = lane.map((q, i) => quoteCard(q, laneIndex * 20 + i)).join('');
    return `<div class="traffic-lane" data-direction="${direction}"><div class="lane-track" style="--duration:${duration}s"><div class="lane-set">${cards}</div><div class="lane-set" aria-hidden="true">${cards}</div></div></div>`;
  }).join('');
}

function renderImageTags() {
  const tags = [...new Set(allImages().flatMap(i => i.tags || []))].slice(0, 14);
  const options = ['全部', ...tags];
  if (!options.includes(state.imageTag)) state.imageTag = '全部';
  $('#imageTags').innerHTML = options.map(tag => `<button class="filter-chip ${state.imageTag === tag ? 'active' : ''}" data-image-tag="${esc(tag)}">${tag === '全部' ? '全部' : `# ${esc(tag)}`}</button>`).join('');
  $$('[data-image-tag]').forEach(btn => btn.onclick = () => {
    state.imageTag = btn.dataset.imageTag;
    state.imageLimit = 36;
    renderImages();
  });
}
function renderImages() {
  renderImageTags();
  const items = filteredImages();
  const shown = items.slice(0, state.imageLimit);
  $('#imageEmpty').classList.toggle('hidden', items.length > 0);
  $('#imageMoreWrap').classList.toggle('hidden', shown.length >= items.length);
  $('#imageGrid').innerHTML = shown.map(item => `<article class="image-card" data-id="${esc(item.id)}">
    <img src="${esc(getImageSrc(item))}" alt="${esc(item.caption || '三千集图片')}" loading="lazy">
    <div class="image-card-overlay"><p>${esc(item.caption || '无题')}</p><small>${esc(item.source || '')}</small></div>
  </article>`).join('');
  $$('.image-card', $('#imageGrid')).forEach(card => card.onclick = () => openLightbox(shown.find(i => String(i.id) === String(card.dataset.id))));
}
function openLightbox(item) {
  if (!item) return;
  $('#lightboxImage').src = getImageSrc(item);
  $('#lightboxCaption').textContent = item.caption || '无题';
  $('#lightboxSource').textContent = item.source || '';
  $('#lightboxTags').innerHTML = (item.tags || []).map(t => `<span># ${esc(t)}</span>`).join('');
  $('#lightbox').showModal();
  icons();
}

function articleExcerpt(item) {
  return item.summary || String(item.body || '').replace(/\s+/g, ' ').slice(0, 120);
}
function renderArticles() {
  const items = filteredArticles();
  const shown = items.slice(0, state.articleLimit);
  $('#articleResultMeta').textContent = `${items.length} 篇`;
  $('#articleEmpty').classList.toggle('hidden', items.length > 0);
  $('#articleMoreWrap').classList.toggle('hidden', shown.length >= items.length);
  $('#articleGrid').innerHTML = shown.map((item, i) => `<a class="article-card" href="./reader.html?type=article&id=${encodeURIComponent(item.id)}">
    <span class="article-no">${String(i + 1).padStart(2, '0')}</span>
    <div><h3>${esc(item.title || '无题')}</h3><p>${esc(articleExcerpt(item))}</p></div>
    <div class="article-meta"><strong>${esc(item.author || '未署名')}</strong><span>${esc(item.source || '')}</span><span>${esc(formatDate(item.createdAt))}</span></div>
    <span class="article-arrow">↗</span>
  </a>`).join('');
}

function refreshStats() {
  $('#quoteStat').textContent = allQuotes().length;
  $('#imageStat').textContent = allImages().length;
  $('#articleStat').textContent = allArticles().length;
}
function setView(view) {
  state.view = view;
  $$('.view-btn').forEach(btn => btn.classList.toggle('active', btn.dataset.view === view));
  $('#quoteView').classList.toggle('hidden', view !== 'quote');
  $('#imageSection').classList.toggle('hidden', view !== 'image');
  $('#articleSection').classList.toggle('hidden', view !== 'article');
  if (view === 'quote') renderTraffic();
  if (view === 'image') renderImages();
  if (view === 'article') renderArticles();
  icons();
}

function syncComposerType() {
  const type = new FormData($('#composerForm')).get('type') || 'quote';
  $('#quoteFields').classList.toggle('hidden', type !== 'quote');
  $('#imageFields').classList.toggle('hidden', type !== 'image');
  $('#articleFields').classList.toggle('hidden', type !== 'article');
}
function openComposer() {
  const form = $('#composerForm');
  form.reset();
  $('#imagePreview').classList.add('hidden');
  $('#uploadPlaceholder').classList.remove('hidden');
  syncComposerType();
  $('#composer').showModal();
  icons();
}
async function saveItem(event) {
  event.preventDefault();
  const fd = new FormData(event.currentTarget);
  const type = fd.get('type');
  const now = new Date().toISOString();
  let item;

  if (type === 'quote') {
    const content = String(fd.get('content') || '').trim();
    if (!content) return showToast('请输入内容');
    item = {
      id: `q-${Date.now()}`,
      type: 'quote',
      content,
      author: String(fd.get('author') || '').trim() || '未署名',
      source: String(fd.get('quoteSource') || '').trim(),
      category: fd.get('category') || 'insight',
      likes: 0,
      tags: parseTags(fd.get('tags')),
      createdAt: now
    };
  } else if (type === 'image') {
    const file = $('#imageInput').files?.[0];
    if (!file || !file.type.startsWith('image/')) return showToast('请选择图片');
    item = {
      id: `img-${Date.now()}`,
      type: 'image',
      imageBlob: file,
      caption: String(fd.get('caption') || '').trim(),
      source: String(fd.get('imageSource') || '').trim(),
      tags: parseTags(fd.get('tags')),
      createdAt: now
    };
  } else {
    const title = String(fd.get('articleTitle') || '').trim();
    const body = String(fd.get('articleBody') || '').trim();
    if (!title) return showToast('请输入标题');
    if (!body) return showToast('请输入正文');
    item = {
      id: `article-${Date.now()}`,
      type: 'article',
      title,
      summary: String(fd.get('articleSummary') || '').trim(),
      body,
      author: String(fd.get('articleAuthor') || '').trim() || '未署名',
      source: String(fd.get('articleSource') || '').trim(),
      tags: parseTags(fd.get('tags')),
      createdAt: now
    };
  }

  try {
    await dbPut(item);
    state.local.push(item);
    $('#composer').close();
    refreshStats();
    state.imageLimit = 36;
    state.articleLimit = 24;
    setView(type);
    showToast('已保存');
  } catch (err) {
    console.error(err);
    showToast('保存失败');
  }
}

$$('.view-btn').forEach(btn => btn.onclick = () => setView(btn.dataset.view));
$$('[data-category]').forEach(btn => btn.onclick = () => {
  state.category = btn.dataset.category;
  $$('[data-category]').forEach(x => x.classList.toggle('active', x === btn));
  state.seed = Date.now();
  renderTraffic();
});
$('#shuffleButton').onclick = () => { state.seed = Date.now() + Math.floor(Math.random() * 99999); renderTraffic(); };
$('#themeToggle').onclick = toggleTheme;
$('#searchToggle').onclick = () => {
  const panel = $('#searchPanel');
  const open = !panel.classList.contains('open');
  panel.classList.toggle('open', open);
  panel.setAttribute('aria-hidden', String(!open));
  if (open) setTimeout(() => $('#searchInput').focus(), 50);
};
$('#clearSearch').onclick = () => {
  $('#searchInput').value = '';
  state.search = '';
  if (state.view === 'quote') renderTraffic();
  if (state.view === 'image') renderImages();
  if (state.view === 'article') renderArticles();
};
$('#searchInput').oninput = e => {
  state.search = e.target.value;
  state.imageLimit = 36;
  state.articleLimit = 24;
  if (state.view === 'quote') renderTraffic();
  if (state.view === 'image') renderImages();
  if (state.view === 'article') renderArticles();
};
$('#openComposer').onclick = openComposer;
$('#closeComposer').onclick = () => $('#composer').close();
$('#composerForm').onchange = e => { if (e.target.name === 'type') syncComposerType(); };
$('#composerForm').onsubmit = saveItem;
$('#imageInput').onchange = e => {
  const file = e.target.files?.[0];
  if (!file) return;
  const url = URL.createObjectURL(file);
  $('#imagePreview').src = url;
  $('#imagePreview').classList.remove('hidden');
  $('#uploadPlaceholder').classList.add('hidden');
};
$('#closeLightbox').onclick = () => $('#lightbox').close();
$('#imageMore').onclick = () => { state.imageLimit += 36; renderImages(); };
$('#articleMore').onclick = () => { state.articleLimit += 24; renderArticles(); };
window.addEventListener('scroll', () => $('#topbar').classList.toggle('scrolled', scrollY > 6), { passive: true });
let resizeTimer;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => { if (state.view === 'quote') renderTraffic(); }, 160);
});

(async function init() {
  try { state.local = await dbGetAll(); } catch (err) { console.warn('Local storage unavailable', err); }
  refreshStats();
  setTheme(document.documentElement.dataset.theme || 'light');
  renderTraffic();
  icons();
})();
