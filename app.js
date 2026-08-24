const DB_NAME = 'sanqianji-v01';
const DB_VERSION = 1;
const STORE = 'items';

const seedItems = [
  {
    id: 'q-001', type: 'quote',
    content: '有些画面当时没有意义，过一阵子再看，却会突然成为记忆的入口。',
    author: '', source: '旧备忘',
    tags: ['观看', '生活'], createdAt: '2026-08-22T21:12:00+08:00'
  },
  {
    id: 'q-002', type: 'quote',
    content: '有些东西不是为了派上用场，才值得被留下。',
    author: '', source: '随手记',
    tags: ['收藏', '日常'], createdAt: '2026-08-20T18:40:00+08:00'
  },
  {
    id: 'q-003', type: 'quote',
    content: '收藏并不是占有。很多时候，只是给一次心动留下一个可以返回的位置。',
    author: '', source: '旧备忘',
    tags: ['文学', '世界'], createdAt: '2026-08-18T11:05:00+08:00'
  },
  {
    id: 'q-004', type: 'quote',
    content: '记录不是为了证明我来过，而是为了在以后某个普通的下午，还能重新遇见当时的自己。',
    author: '', source: '备忘录',
    tags: ['记录', '时间'], createdAt: '2026-08-15T22:13:00+08:00'
  },
  {
    id: 'q-005', type: 'quote',
    content: '一本书真正留下来的，常常不是结论，而是某一句话突然改变了看事情的角度。',
    author: '', source: '阅读随记',
    tags: ['阅读'], createdAt: '2026-08-10T09:30:00+08:00'
  },
  {
    id: 'q-006', type: 'quote',
    content: '缓慢并不是停滞。很多重要的东西，本来就只能一点一点长出来。',
    author: '', source: '随手记',
    tags: ['时间', '成长'], createdAt: '2026-08-03T14:12:00+08:00'
  },
  {
    id: 'img-001', type: 'image', imageUrl: './assets/image-01.svg',
    caption: '路过的时候，光正好落在墙面上。', source: '街头', tags: ['光', '城市'], createdAt: '2026-08-21T16:10:00+08:00'
  },
  {
    id: 'img-002', type: 'image', imageUrl: './assets/image-02.svg',
    caption: '一些没有目的地的蓝。', source: '随手保存', tags: ['蓝色', '画面'], createdAt: '2026-08-17T10:24:00+08:00'
  },
  {
    id: 'img-003', type: 'image', imageUrl: './assets/image-03.svg',
    caption: '纸张、影子和下午四点。', source: '桌面', tags: ['阅读', '静物'], createdAt: '2026-08-12T16:02:00+08:00'
  },
  {
    id: 'img-004', type: 'image', imageUrl: './assets/image-04.svg',
    caption: '只想记住这个颜色。', source: '旅途中', tags: ['颜色', '旅行'], createdAt: '2026-08-08T18:48:00+08:00'
  },
  {
    id: 'img-005', type: 'image', imageUrl: './assets/image-05.svg',
    caption: '', source: '随手保存', tags: ['构图', '黑白'], createdAt: '2026-08-01T13:20:00+08:00'
  }
];

const state = {
  items: [],
  view: 'quote',
  search: '',
  tag: '全部',
  sort: 'newest',
  readerIndex: 0,
  readerItems: [],
  objectUrls: new Map()
};

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];

const quoteView = $('#quoteView');
const imageView = $('#imageView');
const emptyState = $('#emptyState');
const quoteCount = $('#quoteCount');
const imageCount = $('#imageCount');
const searchInput = $('#searchInput');
const sortSelect = $('#sortSelect');
const tagRow = $('#tagRow');
const composer = $('#composer');
const composerForm = $('#composerForm');
const quoteFields = $('#quoteFields');
const imageFields = $('#imageFields');
const imageInput = $('#imageInput');
const imagePreview = $('#imagePreview');
const uploadPlaceholder = $('#uploadPlaceholder');
const reader = $('#reader');
const readerContent = $('#readerContent');
const readerCount = $('#readerCount');
const readerPrev = $('#readerPrev');
const readerNext = $('#readerNext');
const toast = $('#toast');

function openDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) {
        const store = db.createObjectStore(STORE, { keyPath: 'id' });
        store.createIndex('type', 'type', { unique: false });
        store.createIndex('createdAt', 'createdAt', { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function dbGetAll() {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly');
    const request = tx.objectStore(STORE).getAll();
    request.onsuccess = () => resolve(request.result || []);
    request.onerror = () => reject(request.error);
    tx.oncomplete = () => db.close();
  });
}

async function dbPut(item) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(item);
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = () => { db.close(); reject(tx.error); };
  });
}

async function seedIfNeeded() {
  const existing = await dbGetAll();
  if (existing.length) return existing;
  for (const item of seedItems) await dbPut(item);
  return dbGetAll();
}

function escapeHtml(value = '') {
  return String(value).replace(/[&<>'"]/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#039;', '"': '&quot;'
  }[char]));
}

function formatDate(dateString) {
  const d = new Date(dateString);
  return Number.isNaN(d.getTime()) ? '' : new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric', month: '2-digit', day: '2-digit'
  }).format(d).replaceAll('/', '.');
}

function itemSearchText(item) {
  return [item.content, item.caption, item.author, item.source, ...(item.tags || [])].filter(Boolean).join(' ').toLowerCase();
}

function filteredItems() {
  let items = state.items.filter(item => item.type === state.view);
  const query = state.search.trim().toLowerCase();
  if (query) items = items.filter(item => itemSearchText(item).includes(query));
  if (state.tag !== '全部') items = items.filter(item => (item.tags || []).includes(state.tag));

  if (state.sort === 'newest') items.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  if (state.sort === 'oldest') items.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
  if (state.sort === 'random') items.sort(() => Math.random() - .5);
  return items;
}

function getImageSrc(item) {
  if (item.imageBlob instanceof Blob) {
    if (!state.objectUrls.has(item.id)) state.objectUrls.set(item.id, URL.createObjectURL(item.imageBlob));
    return state.objectUrls.get(item.id);
  }
  return item.imageUrl || '';
}

function renderCounts() {
  quoteCount.textContent = state.items.filter(item => item.type === 'quote').length;
  imageCount.textContent = state.items.filter(item => item.type === 'image').length;
}

function renderTags() {
  const tags = [...new Set(state.items.filter(item => item.type === state.view).flatMap(item => item.tags || []))].sort((a, b) => a.localeCompare(b, 'zh-CN'));
  const visible = ['全部', ...tags.slice(0, 10)];
  if (!visible.includes(state.tag)) state.tag = '全部';
  tagRow.innerHTML = visible.map(tag => `<button class="tag-chip ${state.tag === tag ? 'active' : ''}" data-tag="${escapeHtml(tag)}"># ${escapeHtml(tag)}</button>`).join('');
  $$('.tag-chip').forEach(button => button.addEventListener('click', () => {
    state.tag = button.dataset.tag;
    render();
  }));
}

function renderQuotes(items) {
  quoteView.innerHTML = items.map((item, index) => `
    <article class="quote-card" data-id="${escapeHtml(item.id)}" tabindex="0" aria-label="打开句子详情">
      <div class="quote-top"><span>${String(index + 1).padStart(2, '0')} · ${formatDate(item.createdAt)}</span><span class="quote-arrow">↗</span></div>
      <blockquote class="quote-text">${escapeHtml(item.content)}</blockquote>
      <div class="quote-meta">
        <div>
          <div class="quote-author">${item.author ? `— ${escapeHtml(item.author)}` : '— 未署名'}</div>
          <div class="quote-source">${escapeHtml(item.source || '私人收录')}</div>
        </div>
        <div class="card-tags">${(item.tags || []).slice(0, 3).map(tag => `<span># ${escapeHtml(tag)}</span>`).join('')}</div>
      </div>
    </article>
  `).join('');

  $$('.quote-card').forEach(card => {
    const open = () => openReader(card.dataset.id, items);
    card.addEventListener('click', open);
    card.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') open(); });
  });
}

function renderImages(items) {
  imageView.innerHTML = items.map((item, index) => `
    <article class="image-card" data-id="${escapeHtml(item.id)}" tabindex="0" aria-label="打开图片详情">
      <div class="image-wrap"><img src="${escapeHtml(getImageSrc(item))}" alt="${escapeHtml(item.caption || '三千集收录图片')}" loading="lazy" /></div>
      <div class="image-info">
        <div>
          ${item.caption ? `<p class="image-caption">${escapeHtml(item.caption)}</p>` : ''}
          <div class="image-source">${escapeHtml(item.source || '私人收录')} · ${formatDate(item.createdAt)}</div>
        </div>
        <span class="image-index">${String(index + 1).padStart(2, '0')}</span>
      </div>
    </article>
  `).join('');

  $$('.image-card').forEach(card => {
    const open = () => openReader(card.dataset.id, items);
    card.addEventListener('click', open);
    card.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') open(); });
  });
}

function render() {
  renderCounts();
  renderTags();
  const items = filteredItems();

  quoteView.classList.toggle('hidden', state.view !== 'quote' || !items.length);
  imageView.classList.toggle('hidden', state.view !== 'image' || !items.length);
  emptyState.classList.toggle('hidden', items.length !== 0);

  if (state.view === 'quote') renderQuotes(items);
  else renderImages(items);
}

function setView(view) {
  state.view = view;
  state.tag = '全部';
  $$('.view-tab').forEach(button => {
    const active = button.dataset.view === view;
    button.classList.toggle('active', active);
    button.setAttribute('aria-selected', String(active));
  });
  render();
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add('show');
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toast.classList.remove('show'), 1800);
}

function openComposer(type = state.view) {
  composerForm.reset();
  imagePreview.src = '';
  imagePreview.classList.add('hidden');
  uploadPlaceholder.classList.remove('hidden');
  const radio = composerForm.querySelector(`input[name="type"][value="${type}"]`);
  if (radio) radio.checked = true;
  syncComposerType();
  composer.showModal();
}

function syncComposerType() {
  const type = new FormData(composerForm).get('type') || 'quote';
  quoteFields.classList.toggle('hidden', type !== 'quote');
  imageFields.classList.toggle('hidden', type !== 'image');
}

function parseTags(raw = '') {
  return [...new Set(raw.split(/[,，#]/).map(s => s.trim()).filter(Boolean))].slice(0, 8);
}

async function saveItem(event) {
  event.preventDefault();
  const data = new FormData(composerForm);
  const type = data.get('type');
  const common = {
    id: `${type === 'quote' ? 'q' : 'img'}-${Date.now()}`,
    type,
    tags: parseTags(data.get('tags')),
    createdAt: new Date().toISOString()
  };

  let item;
  if (type === 'quote') {
    const content = String(data.get('content') || '').trim();
    if (!content) { showToast('先写下一段内容'); $('#contentInput').focus(); return; }
    item = {
      ...common,
      content,
      author: String(data.get('author') || '').trim(),
      source: String(data.get('quoteSource') || '').trim()
    };
  } else {
    const file = imageInput.files?.[0];
    if (!file) { showToast('先选择一张图片'); return; }
    if (!file.type.startsWith('image/')) { showToast('这个文件不是图片'); return; }
    if (file.size > 18 * 1024 * 1024) { showToast('v0.1 建议单张图片小于 18MB'); return; }
    item = {
      ...common,
      imageBlob: file,
      caption: String(data.get('caption') || '').trim(),
      source: String(data.get('imageSource') || '').trim()
    };
  }

  try {
    await dbPut(item);
    state.items.push(item);
    state.view = type;
    $$('.view-tab').forEach(button => {
      const active = button.dataset.view === type;
      button.classList.toggle('active', active);
      button.setAttribute('aria-selected', String(active));
    });
    composer.close();
    render();
    showToast(type === 'quote' ? '句子已收录' : '图片已收录');
  } catch (error) {
    console.error(error);
    showToast('保存失败，请检查浏览器存储空间');
  }
}

function openReader(id, list = filteredItems()) {
  state.readerItems = list;
  state.readerIndex = Math.max(0, list.findIndex(item => item.id === id));
  renderReader();
  reader.showModal();
}

function renderReader() {
  const item = state.readerItems[state.readerIndex];
  if (!item) return;
  readerCount.textContent = `${String(state.readerIndex + 1).padStart(2, '0')} / ${String(state.readerItems.length).padStart(2, '0')}`;
  if (item.type === 'quote') {
    readerContent.innerHTML = `
      <blockquote class="reader-quote">${escapeHtml(item.content)}</blockquote>
      <div class="reader-meta"><span>${item.author ? `— ${escapeHtml(item.author)}` : '— 未署名'}</span><span>${escapeHtml(item.source || '私人收录')} · ${formatDate(item.createdAt)}</span></div>
    `;
  } else {
    readerContent.innerHTML = `
      <img class="reader-image" src="${escapeHtml(getImageSrc(item))}" alt="${escapeHtml(item.caption || '三千集收录图片')}" />
      <div class="reader-image-meta">${item.caption ? escapeHtml(item.caption) : ''}${item.source ? `<div style="margin-top:6px;font:10px ui-sans-serif;color:rgba(242,239,232,.45)">${escapeHtml(item.source)} · ${formatDate(item.createdAt)}</div>` : ''}</div>
    `;
  }
  readerPrev.disabled = state.readerIndex <= 0;
  readerNext.disabled = state.readerIndex >= state.readerItems.length - 1;
}

function shiftReader(delta) {
  const next = state.readerIndex + delta;
  if (next < 0 || next >= state.readerItems.length) return;
  state.readerIndex = next;
  renderReader();
}

$$('.view-tab').forEach(button => button.addEventListener('click', () => setView(button.dataset.view)));
$('#openComposer').addEventListener('click', () => openComposer());
$('#emptyCollect').addEventListener('click', () => openComposer());
$('#searchButton').addEventListener('click', () => searchInput.focus());
searchInput.addEventListener('input', () => { state.search = searchInput.value; render(); });
sortSelect.addEventListener('change', () => { state.sort = sortSelect.value; render(); });
composerForm.addEventListener('change', event => { if (event.target.name === 'type') syncComposerType(); });
composerForm.addEventListener('submit', saveItem);
imageInput.addEventListener('change', () => {
  const file = imageInput.files?.[0];
  if (!file) return;
  imagePreview.src = URL.createObjectURL(file);
  imagePreview.classList.remove('hidden');
  uploadPlaceholder.classList.add('hidden');
});
$('#readerClose').addEventListener('click', () => reader.close());
readerPrev.addEventListener('click', () => shiftReader(-1));
readerNext.addEventListener('click', () => shiftReader(1));

document.addEventListener('keydown', event => {
  const isMetaK = (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k';
  if (isMetaK) { event.preventDefault(); searchInput.focus(); }
  if (reader.open && event.key === 'ArrowLeft') shiftReader(-1);
  if (reader.open && event.key === 'ArrowRight') shiftReader(1);
});

window.addEventListener('beforeunload', () => {
  state.objectUrls.forEach(url => URL.revokeObjectURL(url));
});

(async function init() {
  try {
    state.items = await seedIfNeeded();
    render();
  } catch (error) {
    console.error(error);
    state.items = [...seedItems];
    render();
    showToast('浏览器存储不可用，当前以临时模式运行');
  }
})();
