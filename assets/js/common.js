(() => {
  const plural = type => ({ quote: 'quotes', image: 'images', article: 'articles' })[type];
  const esc = (value = '') => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let toastTimer;
  function toast(message, error = false) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = message; el.className = 'toast show' + (error ? ' error' : '');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), error ? 7000 : 2800);
  }
  function errorMessage(error) {
    if (error?.name === 'QuotaExceededError') return '存储空间不足。输入仍保留，请先导出备份，再整理空间。';
    if (error?.name === 'SecurityError') return '浏览器阻止了本地存储，请允许此网站保存数据后重试。';
    return error?.message || '操作未完成，请重试。';
  }
  function readPref(key, fallback = null) {
    try { return localStorage.getItem(key) ?? fallback; }
    catch (error) { toast(errorMessage(error), true); return fallback; }
  }
  function writePref(key, value) { localStorage.setItem(key, value); }
  function icons() { window.lucide?.createIcons(); }
  function merged(type, records) {
    const base = window.SANQIAN_DATA?.[plural(type)] || [];
    return window.SANQIAN_STORE.merge(base, records, type).map(item => ({
      ...item, tags: Array.isArray(item.tags) && item.tags.length ? item.tags : ['其它'],
      ...(type === 'quote' ? {
        kind: item.kind || (/网络|误署|署名待核/.test(item.source || '') || item.author === '佚名' ? 'network' : 'quote'),
        author: item.author === '佚名' ? '来自网络' : item.author
      } : {})
    }));
  }
  function shuffle(items, seed) {
    let n = Math.abs(Number(seed) || 1) % 2147483647 || 1;
    const result = [...items];
    for (let i = result.length - 1; i > 0; i--) {
      n = n * 16807 % 2147483647;
      const j = Math.floor((n - 1) / 2147483646 * (i + 1));
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  }
  function select(type, records, scope = {}) {
    let items = merged(type, records).filter(item => (!scope.tag || scope.tag === 'all' || item.tags.includes(scope.tag)) &&
      (!scope.author || (item.author || '来自网络') === scope.author) && (!scope.source || item.source === scope.source));
    items.sort((a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0));
    if (type === 'quote' && scope.order === 'shuffle') items = shuffle(items, scope.seed);
    return items;
  }
  function readerUrl(type, id, scope = {}) {
    const query = new URLSearchParams({ type, id: String(id) });
    for (const key of ['tag', 'author', 'source', 'order', 'seed']) if (scope[key] && scope[key] !== 'all') query.set(key, scope[key]);
    return './reader.html?' + query;
  }
  function date(value) {
    if (!value || !Number.isFinite(Date.parse(value))) return '';
    return new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(value));
  }
  function likes() {
    try { const value = JSON.parse(readPref('sanqian-reader-likes-v2', '[]')); return new Set(Array.isArray(value) ? value.map(String) : []); }
    catch { return new Set(); }
  }
  function toggleLike(id) {
    const set = likes(); id = String(id); set.has(id) ? set.delete(id) : set.add(id);
    writePref('sanqian-reader-likes-v2', JSON.stringify([...set]));
    return set.has(id);
  }
  let seedPromise;
  // 动态拉取最新 content.json（不走强缓存），失败时回退到内置 content.js 数据
  function loadSeedData() {
    if (!seedPromise) {
      seedPromise = fetch('./assets/data/content.json', { cache: 'no-cache' })
        .then(res => (res.ok ? res.json() : null))
        .then(data => {
          if (data && typeof data === 'object') {
            window.SANQIAN_DATA = {
              quotes: Array.isArray(data.quotes) ? data.quotes : [],
              images: Array.isArray(data.images) ? data.images : [],
              articles: Array.isArray(data.articles) ? data.articles : []
            };
          }
          return window.SANQIAN_DATA;
        })
        .catch(() => window.SANQIAN_DATA);
    }
    return seedPromise;
  }
  function reducedMotion() { return window.SANQIAN_SETTINGS?.get().motion === 'reduced' || matchMedia('(prefers-reduced-motion: reduce)').matches; }
  window.SANQIAN_CORE = { plural, esc, toast, errorMessage, readPref, writePref, icons, merged, shuffle, select, readerUrl, date, likes, toggleLike, reducedMotion, loadSeedData };
})();
