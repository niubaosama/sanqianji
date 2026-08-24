const DATA = window.SANQIAN_DATA || { quotes: [], images: [], articles: [] };
const DB_NAME = 'sanqianji-v02';
const STORE = 'items';
const CATEGORY = {
  hot: ['热评', '#df806b'],
  god: ['神评', '#8f83d8'],
  famous: ['名言', '#63a88f'],
  insight: ['见解', '#6d9ec4'],
  tucao: ['吐槽', '#c99a4d'],
  long: ['长段', '#9b7b92']
};
const SEED_IMAGE_SIZE = {
  'img-seed-1': [900, 1120],
  'img-seed-2': [900, 680],
  'img-seed-3': [900, 1250],
  'img-seed-4': [900, 1040],
  'img-seed-5': [900, 900]
};

const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];
const esc = (v = '') => String(v).replace(/[&<>'"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[c]));
const parseTags = v => [...new Set(String(v || '').split(/[,，]/).map(x => x.trim()).filter(Boolean))].slice(0, 2);
const formatDate = value => {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
};

const state = {
  view: 'quote', category: 'all', imageTag: '全部', search: '',
  quotes: [...(DATA.quotes || [])], images: [...(DATA.images || [])], articles: [...(DATA.articles || [])],
  local: [], seed: Date.now(), objectUrls: new Map(), imageLimit: 36, articleLimit: 24
};
let toastTimer = null;
let resizeTimer = null;

function icons() {
  try { window.lucide?.createIcons?.(); } catch (e) { console.warn('Icon render skipped', e); }
}
function syncThemeButton() {
  const theme = document.documentElement.dataset.theme || 'light';
  const button = $('#themeToggle');
  if (button) button.innerHTML = `<i data-lucide="${theme === 'dark' ? 'sun' : 'moon'}"></i>`;
  icons();
}
function setTheme(theme) {
  if (window.SANQIAN_SETTINGS) window.SANQIAN_SETTINGS.set('theme', theme);
  else document.documentElement.dataset.theme = theme;
  syncThemeButton();
}
function toggleTheme() {
  if (window.SANQIAN_SETTINGS) window.SANQIAN_SETTINGS.toggleTheme();
  else setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
  syncThemeButton();
}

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
  toastTimer = setTimeout(() => t.classList.remove('show'), 1600);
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
  if (innerWidth < 640) return 22;
  if (innerWidth < 1000) return 34;
  return 48;
}
function cardWidth(q, idx) {
  const n = String(q.content || '').length;
  if (innerWidth < 640) return n > 90 ? 326 : 286 + (idx % 3) * 14;
  if (n > 150) return 490;
  if (n > 75) return 420 + (idx % 2) * 18;
  return 330 + (idx % 4) * 22;
}
function quoteCard(q, idx) {
  const [name, color] = CATEGORY[q.category] || ['收录', '#8a8691'];
  const source = q.source || '叁仟雧';
  const likes = Number(q.likes || 0).toLocaleString('zh-CN');
  return `<a class="flow-card ${q.category === 'long' ? 'long' : ''}" href="./reader.html?type=quote&id=${encodeURIComponent(q.id)}" style="--card-width:${cardWidth(q, idx)}px;--kind:${color}">
    <div class="flow-card-top">
      <span class="flow-kind"><i></i>${esc(name)}</span>
      <span class="flow-source">${esc(source)}</span>
    </div>
    <blockquote>${esc(q.content)}</blockquote>
    <div class="flow-card-bottom">
      <strong>${esc(q.author || '未署名')}</strong>
      <span class="flow-likes"><i data-lucide="heart"></i>${likes}</span>
    </div>
  </a>`;
}
function laneCount(count) {
  if (count <= 3) return 1;
  if (count < 8) return 2;
  if (innerWidth < 640) return 3;
  if (innerWidth < 1000) return 4;
  return 5;
}
function setupTrafficMotion() {
  $$('.traffic-lane').forEach((lane, laneIndex) => {
    const track = $('.lane-track', lane);
    const set = $('.lane-set', lane);
    if (!track || !set) return;
    $$('.lane-set[aria-hidden="true"]', track).forEach(el => el.remove());
    lane.classList.remove('is-moving', 'is-static');
    track.style.removeProperty('--distance');
    track.style.removeProperty('--duration');
    track.getBoundingClientRect();

    const available = lane.clientWidth;
    const contentWidth = set.scrollWidth;
    if (contentWidth <= available - 8) {
      lane.classList.add('is-static');
      return;
    }

    const clone = set.cloneNode(true);
    clone.setAttribute('aria-hidden', 'true');
    clone.querySelectorAll('a').forEach(a => a.setAttribute('tabindex', '-1'));
    track.appendChild(clone);
    const distance = contentWidth;
    const pxPerSecond = innerWidth < 700 ? 22 : 28;
    const duration = Math.max(34, Math.min(88, distance / pxPerSecond));
    track.style.setProperty('--distance', `${distance}px`);
    track.style.setProperty('--duration', `${duration + (laneIndex % 3) * 4}s`);
    lane.classList.add('is-moving');
  });
  icons();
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
    const cards = lane.map((q, i) => quoteCard(q, laneIndex * 20 + i)).join('');
    return `<div class="traffic-lane" data-direction="${direction}"><div class="lane-track"><div class="lane-set">${cards}</div></div></div>`;
  }).join('');
  requestAnimationFrame(() => requestAnimationFrame(setupTrafficMotion));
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
function knownImageSize(item) {
  if (item.width && item.height) return [Number(item.width), Number(item.height)];
  return SEED_IMAGE_SIZE[item.id] || [1600, 1200];
}
function renderImages() {
  renderImageTags();
  const items = filteredImages();
  const shown = items.slice(0, state.imageLimit);
  $('#imageEmpty').classList.toggle('hidden', items.length > 0);
  $('#imageMoreWrap').classList.toggle('hidden', shown.length >= items.length);
  $('#imageGrid').innerHTML = shown.map(item => {
    const src = getImageSrc(item);
    const [width, height] = knownImageSize(item);
    return `<a class="image-card" href="${esc(src)}" data-pswp-width="${width}" data-pswp-height="${height}" data-caption="${esc(item.caption || '')}" data-source="${esc(item.source || '')}" target="_blank" rel="noopener">
      <img src="${esc(src)}" alt="${esc(item.caption || '叁仟雧图片')}" loading="lazy">
      <div class="image-card-overlay"><p>${esc(item.caption || '无题')}</p><small>${esc(item.source || '')}</small></div>
    </a>`;
  }).join('');
  $$('.image-card img', $('#imageGrid')).forEach(img => {
    img.addEventListener('load', () => {
      const anchor = img.closest('.image-card');
      if (!anchor || !img.naturalWidth || !img.naturalHeight) return;
      anchor.dataset.pswpWidth = img.naturalWidth;
      anchor.dataset.pswpHeight = img.naturalHeight;
    }, { once: true });
  });
}

function articleExcerpt(item) {
  return item.summary || String(item.body || '').replace(/\s+/g, ' ').slice(0, 130);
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
    <span class="article-arrow"><i data-lucide="arrow-up-right"></i></span>
  </a>`).join('');
  icons();
}

function syncCategoryFilters() {
  const present = new Set(allQuotes().map(q => q.category));
  $$('#quoteCategories [data-category]').forEach(btn => {
    const cat = btn.dataset.category;
    btn.classList.toggle('hidden', cat !== 'all' && !present.has(cat));
  });
}
function refreshStats() {
  syncCategoryFilters();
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
async function readImageSize(file) {
  try {
    if ('createImageBitmap' in window) {
      const bitmap = await createImageBitmap(file);
      const size = { width: bitmap.width, height: bitmap.height };
      bitmap.close();
      return size;
    }
  } catch (_) {}
  return new Promise(resolve => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { resolve({ width: img.naturalWidth || 1600, height: img.naturalHeight || 1200 }); URL.revokeObjectURL(url); };
    img.onerror = () => { resolve({ width: 1600, height: 1200 }); URL.revokeObjectURL(url); };
    img.src = url;
  });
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
    item = { id: `local-q-${Date.now()}`, type, content, author: String(fd.get('author') || '').trim() || '未署名', source: String(fd.get('quoteSource') || '').trim(), category: fd.get('category') || 'insight', tags: parseTags(fd.get('tags')), likes: 0, createdAt: now };
  } else if (type === 'image') {
    const file = $('#imageInput').files?.[0];
    if (!file) return showToast('请选择图片');
    const size = await readImageSize(file);
    item = { id: `local-i-${Date.now()}`, type, imageBlob: file, width: size.width, height: size.height, caption: String(fd.get('caption') || '').trim(), source: String(fd.get('imageSource') || '').trim(), tags: parseTags(fd.get('tags')), createdAt: now };
  } else {
    const title = String(fd.get('articleTitle') || '').trim();
    const body = String(fd.get('articleBody') || '').trim();
    if (!title || !body) return showToast('请输入标题和正文');
    item = { id: `local-a-${Date.now()}`, type, title, summary: String(fd.get('articleSummary') || '').trim(), body, author: String(fd.get('articleAuthor') || '').trim() || '未署名', source: String(fd.get('articleSource') || '').trim(), tags: parseTags(fd.get('tags')), createdAt: now };
  }

  try {
    await dbPut(item);
    state.local = [item, ...state.local.filter(x => x.id !== item.id)];
    $('#composer').close();
    refreshStats();
    setView(type);
    showToast('已保存');
  } catch (err) {
    console.error(err);
    showToast('保存失败');
  }
}

function bind() {
  $$('.view-btn').forEach(btn => btn.onclick = () => setView(btn.dataset.view));
  $$('#quoteCategories [data-category]').forEach(btn => btn.onclick = () => {
    state.category = btn.dataset.category;
    $$('#quoteCategories [data-category]').forEach(x => x.classList.toggle('active', x === btn));
    state.seed = Date.now();
    renderTraffic();
  });
  $('#shuffleButton').onclick = () => { state.seed = Date.now() + Math.floor(Math.random() * 10000); renderTraffic(); };
  $('#themeToggle').onclick = toggleTheme;
  $('#settingsToggle').onclick = () => window.SANQIAN_SETTINGS?.openDialog();
  document.addEventListener('sanqian-settings-change', () => { syncThemeButton(); if (state.view === 'quote') renderTraffic(); });
  $('#openComposer').onclick = openComposer;
  $('#closeComposer').onclick = () => $('#composer').close();
  $('#composerForm').addEventListener('change', e => { if (e.target.name === 'type') syncComposerType(); });
  $('#composerForm').addEventListener('submit', saveItem);
  $('#imageInput').addEventListener('change', e => {
    const file = e.target.files?.[0];
    if (!file) return;
    const preview = $('#imagePreview');
    preview.src = URL.createObjectURL(file);
    preview.classList.remove('hidden');
    $('#uploadPlaceholder').classList.add('hidden');
  });
  $('#searchToggle').onclick = () => {
    const panel = $('#searchPanel');
    const open = !panel.classList.contains('open');
    panel.classList.toggle('open', open);
    panel.setAttribute('aria-hidden', String(!open));
    if (open) setTimeout(() => $('#searchInput').focus(), 80);
  };
  $('#clearSearch').onclick = () => { $('#searchInput').value = ''; state.search = ''; setView(state.view); };
  $('#searchInput').addEventListener('input', e => { state.search = e.target.value; setView(state.view); });
  $('#imageMore').onclick = () => { state.imageLimit += 36; renderImages(); };
  $('#articleMore').onclick = () => { state.articleLimit += 24; renderArticles(); };
  window.addEventListener('scroll', () => $('#topbar').classList.toggle('scrolled', scrollY > 8), { passive: true });
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => { if (state.view === 'quote') renderTraffic(); }, 180);
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      $('#searchPanel').classList.remove('open');
      if ($('#composer').open) $('#composer').close();
    }
  });
}

(async function init() {
  state.local = await dbGetAll().catch(() => []);
  bind();
  refreshStats();
  window.SANQIAN_SETTINGS?.apply();
  syncThemeButton();
  setView('quote');
  icons();
})();
