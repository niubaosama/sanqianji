const DATA = window.SANQIAN_DATA || { quotes: [], articles: [] };
const DB_NAME = 'sanqianji-v02';
const STORE = 'items';
const CATEGORY = {
  hot: ['热评', '#ef7458'], god: ['神评', '#8a79da'], famous: ['名言', '#4d9a72'],
  insight: ['见解', '#4d7fd1'], tucao: ['吐槽', '#c98d37'], long: ['长段', '#707670']
};
const $ = s => document.querySelector(s);
const esc = (v = '') => String(v).replace(/[&<>'"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[c]));
const two = n => String(n).padStart(2, '0');
const formatDate = value => {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: 'long', day: 'numeric' }).format(d);
};

let type = new URLSearchParams(location.search).get('type') === 'article' ? 'article' : 'quote';
let items = [];
let index = 0;
let typingTimer = null;
let transitioning = false;
let wheelLocked = false;
let touchStartX = 0, touchStartY = 0;

function icons() {
  try { window.lucide?.createIcons?.(); } catch (e) { console.warn('Icon render skipped', e); }
}
function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  localStorage.setItem('sanqian-theme', theme);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = theme === 'dark' ? '#0d0f0e' : '#f3f4f1';
  const button = $('#readerThemeToggle');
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
function desiredId() { return new URLSearchParams(location.search).get('id'); }
function stopTyping() { clearTimeout(typingTimer); typingTimer = null; }
function delayFor(ch) {
  if (/[。！？!?]/.test(ch)) return 165;
  if (/[，、；：,;:]/.test(ch)) return 82;
  if (/\s/.test(ch)) return 14;
  return 22 + Math.random() * 28;
}
function typeQuote(text) {
  stopTyping();
  const el = $('#readerTyping'), caret = $('#typeCaret');
  el.textContent = '';
  caret.classList.remove('done');
  let i = 0;
  const step = () => {
    if (i >= text.length) { caret.classList.add('done'); return; }
    const batch = text.length > 160 ? (Math.random() > .48 ? 2 : 1) : 1;
    el.textContent += text.slice(i, i + batch);
    const last = text[Math.min(text.length - 1, i + batch - 1)];
    i += batch;
    typingTimer = setTimeout(step, delayFor(last));
  };
  typingTimer = setTimeout(step, 160);
}
function setAccent(item) {
  const color = type === 'quote' ? (CATEGORY[item.category]?.[1] || '#5367ff') : '#5367ff';
  document.body.style.setProperty('--reader-accent', color);
}
function updateItemProgress() {
  $('#readerIndex').textContent = two(index + 1);
  $('#readerTotal').textContent = two(items.length);
  if (type === 'quote') $('#readerProgress').style.width = `${items.length ? ((index + 1) / items.length) * 100 : 0}%`;
  $('#prevItem').disabled = index <= 0;
  $('#nextItem').disabled = index >= items.length - 1;
}
function fillQuote(q) {
  document.body.classList.remove('article-mode');
  $$('.quote-only').forEach(el => el.classList.remove('hidden'));
  $('#articleReader').classList.add('hidden');
  const card = $('#quoteReader');
  card.classList.remove('hidden');
  setAccent(q);
  $('#readerCategory').textContent = CATEGORY[q.category]?.[0] || '收录';
  $('#readerSource').textContent = q.source || '三千集';
  $('#readerAuthor').textContent = q.author || '未署名';
  $('#readerLikes').textContent = Number(q.likes || 0).toLocaleString('zh-CN');
  $('#readerTags').innerHTML = (q.tags || []).map(t => `<span>${esc(t)}</span>`).join('');
  const length = String(q.content || '').length;
  card.classList.toggle('is-long', length > 90 || q.category === 'long');
  card.classList.toggle('is-very-long', length > 220);
  card.scrollTop = 0;
  history.replaceState(null, '', `./reader.html?type=quote&id=${encodeURIComponent(q.id)}`);
  updateItemProgress();
  typeQuote(q.content || '');
  icons();
}
function paragraphs(text) {
  return String(text || '')
    .split(/\n\s*\n/)
    .map(p => p.trim())
    .filter(Boolean)
    .map(p => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`)
    .join('');
}
function fillArticle(a) {
  stopTyping();
  document.body.classList.add('article-mode');
  $$('.quote-only').forEach(el => el.classList.add('hidden'));
  $('#quoteReader').classList.add('hidden');
  const article = $('#articleReader');
  article.classList.remove('hidden');
  setAccent(a);
  $('#articleReaderSource').textContent = a.source || '三千集';
  $('#articleReaderTitle').textContent = a.title || '无题';
  $('#articleReaderSummary').textContent = a.summary || '';
  $('#articleReaderSummary').classList.toggle('hidden', !a.summary);
  $('#articleReaderAuthor').textContent = a.author || '未署名';
  $('#articleReaderDate').textContent = formatDate(a.createdAt);
  $('#articleReaderBody').innerHTML = paragraphs(a.body);
  $('#articleReaderTags').innerHTML = (a.tags || []).map(t => `<span>${esc(t)}</span>`).join('');
  history.replaceState(null, '', `./reader.html?type=article&id=${encodeURIComponent(a.id)}`);
  scrollTo(0, 0);
  updateItemProgress();
  updateArticleScrollProgress();
  icons();
}
function fill(item) { type === 'article' ? fillArticle(item) : fillQuote(item); }
function renderInitial() {
  $('#readerLoading').classList.add('hidden');
  fill(items[index]);
  const active = type === 'article' ? $('#articleReader') : $('#quoteReader');
  active.classList.add('is-entering');
  setTimeout(() => active.classList.remove('is-entering'), 560);
}
function goTo(target) {
  if (transitioning || target < 0 || target >= items.length || target === index) return;
  transitioning = true;
  stopTyping();
  const active = type === 'article' ? $('#articleReader') : $('#quoteReader');
  active.classList.add('is-leaving');
  setTimeout(() => {
    index = target;
    fill(items[index]);
    active.classList.remove('is-leaving');
    active.classList.add('is-entering');
    setTimeout(() => { active.classList.remove('is-entering'); transitioning = false; }, 500);
  }, 180);
}
function previous() { goTo(index - 1); }
function next() { goTo(index + 1); }
function updateArticleScrollProgress() {
  if (type !== 'article') return;
  const max = Math.max(1, document.documentElement.scrollHeight - innerHeight);
  const ratio = Math.max(0, Math.min(1, scrollY / max));
  $('#readerProgress').style.width = `${ratio * 100}%`;
}

$('#prevItem').onclick = previous;
$('#nextItem').onclick = next;
$('#replayTyping').onclick = () => { if (type === 'quote') typeQuote(items[index].content || ''); };
$('#readerThemeToggle').onclick = toggleTheme;
$('#readerLike').onclick = () => $('#readerLike').classList.toggle('liked');
$('#progressTrack').onclick = e => {
  const r = e.currentTarget.getBoundingClientRect();
  const ratio = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
  if (type === 'article') {
    const max = Math.max(0, document.documentElement.scrollHeight - innerHeight);
    scrollTo({ top: max * ratio, behavior: 'smooth' });
  } else if (items.length) {
    goTo(Math.min(items.length - 1, Math.floor(ratio * items.length)));
  }
};
window.addEventListener('scroll', updateArticleScrollProgress, { passive: true });
window.addEventListener('wheel', e => {
  if (type !== 'quote' || wheelLocked || transitioning || Math.abs(e.deltaY) < 18) return;
  const card = $('#quoteReader');
  const scrollable = card.scrollHeight > card.clientHeight + 2;
  if (scrollable) {
    const atTop = card.scrollTop <= 1;
    const atBottom = card.scrollTop + card.clientHeight >= card.scrollHeight - 1;
    if ((e.deltaY > 0 && !atBottom) || (e.deltaY < 0 && !atTop)) return;
  }
  wheelLocked = true;
  e.deltaY > 0 ? next() : previous();
  setTimeout(() => wheelLocked = false, 620);
}, { passive: true });
window.addEventListener('keydown', e => {
  if (e.key === 'Escape') location.href = './index.html';
  if (type === 'article') {
    if (e.key === 'ArrowLeft') previous();
    if (e.key === 'ArrowRight') next();
    return;
  }
  if (['ArrowDown', 'ArrowRight', 'PageDown', ' '].includes(e.key)) { e.preventDefault(); next(); }
  if (['ArrowUp', 'ArrowLeft', 'PageUp'].includes(e.key)) { e.preventDefault(); previous(); }
});
window.addEventListener('touchstart', e => {
  if (type !== 'quote') return;
  touchStartY = e.changedTouches[0].clientY;
  touchStartX = e.changedTouches[0].clientX;
}, { passive: true });
window.addEventListener('touchend', e => {
  if (type !== 'quote') return;
  const dy = e.changedTouches[0].clientY - touchStartY;
  const dx = e.changedTouches[0].clientX - touchStartX;
  if (Math.max(Math.abs(dx), Math.abs(dy)) < 48) return;
  if (Math.abs(dx) > Math.abs(dy)) { dx < 0 ? next() : previous(); return; }
  const card = $('#quoteReader');
  const scrollable = card.scrollHeight > card.clientHeight + 2;
  if (scrollable) {
    const atTop = card.scrollTop <= 1;
    const atBottom = card.scrollTop + card.clientHeight >= card.scrollHeight - 1;
    if ((dy < 0 && !atBottom) || (dy > 0 && !atTop)) return;
  }
  dy < 0 ? next() : previous();
}, { passive: true });

(async function init() {
  try {
    const local = await dbGetAll().catch(() => []);
    items = type === 'article'
      ? [...(DATA.articles || []), ...local.filter(x => x.type === 'article')].sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))
      : [...(DATA.quotes || []), ...local.filter(x => x.type === 'quote')];
    if (!items.length) throw new Error('No content');
    const id = desiredId();
    const found = items.findIndex(item => String(item.id) === String(id));
    index = found >= 0 ? found : 0;
    setTheme(document.documentElement.dataset.theme || 'light');
    renderInitial();
  } catch (err) {
    console.error(err);
    $('#readerLoading').textContent = type === 'article' ? '暂无文章' : '暂无内容';
    $('#readerDock').classList.add('hidden');
  }
})();
