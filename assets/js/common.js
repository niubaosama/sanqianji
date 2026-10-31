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
  function haystack(type, item) {
    const fields = type === 'quote' ? [item.content, item.author, item.source] : type === 'image' ? [item.caption, item.source] : [item.title, item.summary, item.body, item.author, item.source];
    return [...fields, ...(item.tags || [])].join(' ').toLocaleLowerCase();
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
    const term = String(scope.q || '').trim().toLocaleLowerCase();
    let items = merged(type, records).filter(item => (!term || haystack(type, item).includes(term)) &&
      (!scope.tag || scope.tag === 'all' || item.tags.includes(scope.tag)) &&
      (!scope.author || (item.author || '来自网络') === scope.author) && (!scope.source || item.source === scope.source));
    items.sort((a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0));
    if (type === 'quote' && scope.order === 'shuffle') items = shuffle(items, scope.seed);
    return items;
  }
  function readerUrl(type, id, scope = {}) {
    const query = new URLSearchParams({ type, id: String(id) });
    for (const key of ['q', 'tag', 'author', 'source', 'order', 'seed']) if (scope[key] && scope[key] !== 'all') query.set(key, scope[key]);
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
  function reducedMotion() { return window.SANQIAN_SETTINGS?.get().motion === 'reduced' || matchMedia('(prefers-reduced-motion: reduce)').matches; }
  window.SANQIAN_CORE = { plural, esc, toast, errorMessage, readPref, writePref, icons, merged, haystack, shuffle, select, readerUrl, date, likes, toggleLike, reducedMotion };
})();
