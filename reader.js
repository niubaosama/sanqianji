const DATA = window.SANQIAN_DATA || { quotes: [], articles: [] };
const DB_NAME = 'sanqianji-v02';
const STORE = 'items';
const CATEGORY = {
  hot: ['热评', '#df806b'], god: ['神评', '#8f83d8'], famous: ['名言', '#63a88f'],
  insight: ['见解', '#6d9ec4'], tucao: ['吐槽', '#c99a4d'], long: ['长段', '#9b7b92']
};
const LIKE_KEY = 'sanqian-reader-likes-v1';
const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];
const esc = (v = '') => String(v).replace(/[&<>'"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[c]));
const two = n => String(n).padStart(2, '0');
const formatDate = value => {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: 'long', day: 'numeric' }).format(d);
};

const params = new URLSearchParams(location.search);
let type = params.get('type') === 'article' ? 'article' : 'quote';
let items = [];
let index = 0;
let typingTimer = null;
let transitioning = false;
let wheelLocked = false;
let touchStartX = 0;
let touchStartY = 0;
let likedIds = (() => {
  try { return new Set(JSON.parse(localStorage.getItem(LIKE_KEY) || '[]').map(String)); } catch (_) { return new Set(); }
})();

function saveLikedIds() {
  try { localStorage.setItem(LIKE_KEY, JSON.stringify([...likedIds])); } catch (_) {}
}
function currentLikeCount(item) {
  return Number(item?.likes || 0) + (item && likedIds.has(String(item.id)) ? 1 : 0);
}
function syncLikeButton(item) {
  const button = $('#readerLike');
  const count = $('#readerLikes');
  if (!button || !count || !item) return;
  const liked = likedIds.has(String(item.id));
  button.classList.toggle('liked', liked);
  button.setAttribute('aria-pressed', String(liked));
  button.setAttribute('aria-label', liked ? '取消喜欢' : '喜欢');
  count.textContent = currentLikeCount(item).toLocaleString('zh-CN');
}
function toggleCurrentLike() {
  if (type !== 'quote' || !items[index]) return;
  const id = String(items[index].id);
  const willLike = !likedIds.has(id);
  willLike ? likedIds.add(id) : likedIds.delete(id);
  saveLikedIds();
  syncLikeButton(items[index]);
  const button = $('#readerLike');
  button?.classList.remove('like-pop');
  requestAnimationFrame(() => button?.classList.add('like-pop'));
}

function icons() {
  try { window.lucide?.createIcons?.(); } catch (e) { console.warn('Icon render skipped', e); }
}
function syncThemeButton() {
  const theme = document.documentElement.dataset.theme || 'light';
  const button = $('#readerThemeToggle');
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
function desiredId() { return params.get('id'); }
function stopTyping() {
  clearTimeout(typingTimer);
  typingTimer = null;
  $('#readerTyping')?.classList.remove('is-typing');
}
function typingOptions() {
  const cfg = window.SANQIAN_SETTINGS?.get?.() || {};
  const speed = { slow: 1.7, standard: 1, fast: .52 }[cfg.typingSpeed] || 1;
  return { enabled: cfg.typewriter !== false, speed };
}
function delayFor(ch, speed = 1) {
  let base = 24;
  if (/[。！？!?]/.test(ch)) base = 150;
  else if (/[，、；：,;:]/.test(ch)) base = 70;
  else if (/\s/.test(ch)) base = 10;
  else base = 20 + Math.random() * 13;
  return Math.max(6, base * speed);
}
function typeQuote(text) {
  stopTyping();
  const el = $('#readerTyping');
  if (!el) return;
  const options = typingOptions();
  if (!options.enabled) {
    el.textContent = text;
    return;
  }
  el.textContent = '';
  el.classList.add('is-typing');
  let i = 0;
  const step = () => {
    if (i >= text.length) {
      el.classList.remove('is-typing');
      return;
    }
    const batch = text.length > 260 && Math.random() > .66 ? 2 : 1;
    el.append(document.createTextNode(text.slice(i, i + batch)));
    const last = text[Math.min(text.length - 1, i + batch - 1)];
    i += batch;
    typingTimer = setTimeout(step, delayFor(last, options.speed));
  };
  typingTimer = setTimeout(step, Math.max(50, 120 * options.speed));
}
function updateItemProgress() {
  $('#readerIndex').textContent = two(index + 1);
  $('#readerTotal').textContent = two(items.length);
  if (type === 'quote') $('#readerProgress').style.width = `${items.length ? ((index + 1) / items.length) * 100 : 0}%`;
  $('#prevItem').disabled = index <= 0;
  $('#nextItem').disabled = index >= items.length - 1;
}
function setQuoteLength(card, text) {
  const length = String(text || '').length;
  card.classList.toggle('is-long', length > 82);
  card.classList.toggle('is-very-long', length > 210);
}
function fillQuote(q) {
  document.body.classList.remove('article-mode');
  $$('.quote-only').forEach(el => el.classList.remove('hidden'));
  $('#articleReader').classList.add('hidden');
  const card = $('#quoteReader');
  card.classList.remove('hidden');
  $('#readerCategory').textContent = CATEGORY[q.category]?.[0] || '收录';
  $('#readerSource').textContent = q.source || '叁仟雧';
  $('#readerAuthor').textContent = q.author || '未署名';
  syncLikeButton(q);
  document.documentElement.style.setProperty('--reader-accent', CATEGORY[q.category]?.[1] || '#8f83d8');
  $('#readerTags').innerHTML = (q.tags || []).map(t => `<span>${esc(t)}</span>`).join('');
  setQuoteLength(card, q.content);
  card.scrollTop = 0;
  history.replaceState(null, '', `./reader.html?type=quote&id=${encodeURIComponent(q.id)}`);
  updateItemProgress();
  typeQuote(q.content || '');
  icons();
}
function paragraphs(text) {
  return String(text || '').split(/\n\s*\n/).map(p => p.trim()).filter(Boolean).map(p => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('');
}
function fillArticle(a) {
  stopTyping();
  document.documentElement.style.setProperty('--reader-accent', '#7f93c8');
  document.body.classList.add('article-mode');
  $$('.quote-only').forEach(el => el.classList.add('hidden'));
  $('#quoteReader').classList.add('hidden');
  const article = $('#articleReader');
  article.classList.remove('hidden');
  $('#articleReaderSource').textContent = a.source || '叁仟雧';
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
function fill(item) {
  if (!item) return;
  type === 'article' ? fillArticle(item) : fillQuote(item);
}
function renderInitial() {
  $('#readerLoading').classList.add('hidden');
  fill(items[index]);
  const active = type === 'article' ? $('#articleReader') : $('#quoteReader');
  active.classList.add('is-entering');
  setTimeout(() => active.classList.remove('is-entering'), 500);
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
    setTimeout(() => { active.classList.remove('is-entering'); transitioning = false; }, 430);
  }, 160);
}
function previous() { goTo(index - 1); }
function next() { goTo(index + 1); }
function updateArticleScrollProgress() {
  if (type !== 'article') return;
  const max = Math.max(1, document.documentElement.scrollHeight - innerHeight);
  const ratio = Math.max(0, Math.min(1, scrollY / max));
  $('#readerProgress').style.width = `${ratio * 100}%`;
}

function bindReaderEvents() {
  $('#prevItem').onclick = previous;
  $('#nextItem').onclick = next;
  $('#replayTyping').onclick = () => { if (type === 'quote' && items[index]) typeQuote(items[index].content || ''); };
  $('#readerThemeToggle').onclick = toggleTheme;
  $('#readerSettingsToggle').onclick = () => window.SANQIAN_SETTINGS?.openDialog();
  document.addEventListener('sanqian-settings-change', () => {
    syncThemeButton();
    if (type === 'quote' && items[index]) {
      const cfg = window.SANQIAN_SETTINGS?.get?.() || {};
      if (cfg.typewriter === false) { stopTyping(); $('#readerTyping').textContent = items[index].content || ''; }
    }
  });
  $('#readerLike').onclick = toggleCurrentLike;
  $('#progressTrack').onclick = e => {
    const r = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - r.left) / Math.max(1, r.width)));
    if (type === 'article') {
      const max = Math.max(0, document.documentElement.scrollHeight - innerHeight);
      scrollTo({ top: max * ratio, behavior: 'smooth' });
    } else if (items.length) {
      const target = Math.min(items.length - 1, Math.floor(ratio * items.length));
      if (target !== index) goTo(target);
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
    setTimeout(() => { wheelLocked = false; }, 560);
  }, { passive: true });
  window.addEventListener('keydown', e => {
    if (e.key === 'Escape') { location.href = './index.html'; return; }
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
}

(async function init() {
  try {
    bindReaderEvents();
    const local = await dbGetAll().catch(() => []);
    items = type === 'article'
      ? [...(DATA.articles || []), ...local.filter(x => x.type === 'article')].sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))
      : [...(DATA.quotes || []), ...local.filter(x => x.type === 'quote')];
    if (!items.length) throw new Error('No content');
    const id = desiredId();
    const found = items.findIndex(item => String(item.id) === String(id));
    index = found >= 0 ? found : 0;
    window.SANQIAN_SETTINGS?.apply();
    syncThemeButton();
    renderInitial();
  } catch (err) {
    console.error(err);
    $('#readerLoading').textContent = type === 'article' ? '暂无文章' : '暂无内容';
    $('#readerDock').classList.add('hidden');
  }
})();
