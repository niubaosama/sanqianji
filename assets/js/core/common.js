/**
 * 核心公共工具层（Core Common）
 * 提供 HTML 转义、Toast 提示、偏好读写、无缓存种子数据拉取、筛选排序与点赞管理。
 */
import { STORAGE_KEYS, TYPE_PLURAL, NETWORK_SOURCE_RE } from './constants.js?v=0.11.7';
import { merge } from './data-store.js?v=0.11.7';

let toastTimer;
let seedPromise;

export const plural = type => TYPE_PLURAL[type];

export const esc = (value = '') =>
  String(value).replace(/[&<>"']/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[c]));

// 过滤“网络”等泛化来源文案
export function cleanSource(source) {
  return NETWORK_SOURCE_RE.test(source || '') ? '' : source || '';
}

export function toast(message, error = false) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = message;
  el.className = 'toast show' + (error ? ' error' : '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), error ? 7000 : 2800);
}

export function errorMessage(error) {
  if (error?.name === 'QuotaExceededError') return '存储空间不足。输入仍保留，请先导出备份，再整理空间。';
  if (error?.name === 'SecurityError') return '浏览器阻止了本地存储，请允许此网站保存数据后重试。';
  return error?.message || '操作未完成，请重试。';
}

export function readPref(key, fallback = null) {
  try {
    return localStorage.getItem(key) ?? fallback;
  } catch (error) {
    toast(errorMessage(error), true);
    return fallback;
  }
}

export function writePref(key, value) {
  localStorage.setItem(key, value);
}

export function icons() {
  window.lucide?.createIcons();
}

// 获取当前内存中的内置种子列表
export function getSeedList(type) {
  return window.SANQIAN_DATA?.[plural(type)] || [];
}

export function isSeedItem(type, id) {
  return getSeedList(type).some(item => String(item.id) === String(id));
}

// 动态拉取最新 content.json（不走强缓存），离线或失败时自动回退到内置 content.js
export function loadSeedData() {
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

export function merged(type, records) {
  const base = getSeedList(type);
  return merge(base, records, type).map(item => ({
    ...item,
    tags: (() => {
      const cleaned = Array.isArray(item.tags) ? item.tags.filter(t => t && t !== '其它') : [];
      return cleaned.length ? cleaned : ['生活'];
    })(),
    ...(type === 'quote'
      ? {
          kind: item.kind || (/网络|误署|署名待核/.test(item.source || '') ? 'network' : 'quote'),
          author: String(item.author || '').trim()
        }
      : {})
  }));
}

// 基于种子的可复现随机洗牌（用于保留阅读页返回首页的同一批顺序）
export function shuffle(items, seed) {
  let n = Math.abs(Number(seed) || 1) % 2147483647 || 1;
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    n = (n * 16807) % 2147483647;
    const j = Math.floor(((n - 1) / 2147483646) * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export function select(type, records, scope = {}) {
  let items = merged(type, records).filter(
    item =>
      (!scope.tag || scope.tag === 'all' || item.tags.includes(scope.tag)) &&
      (!scope.author || (scope.author === '来路不明' ? !(item.author || '').trim() && !cleanSource(item.source) : (item.author || '') === scope.author)) &&
      (!scope.source || item.source === scope.source)
  );
  items.sort((a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0));
  if (type === 'quote' && scope.order === 'shuffle') {
    items = shuffle(items, scope.seed);
  }
  return items;
}

export function readerUrl(type, id, scope = {}) {
  const query = new URLSearchParams({ type, id: String(id) });
  for (const key of ['tag', 'author', 'source', 'order', 'seed']) {
    if (scope[key] && scope[key] !== 'all') query.set(key, scope[key]);
  }
  return './reader.html?' + query;
}

export function formatDate(value) {
  if (!value || !Number.isFinite(Date.parse(value))) return '';
  return new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(value));
}

export function likes() {
  try {
    const value = JSON.parse(readPref(STORAGE_KEYS.likes, '[]'));
    return new Set(Array.isArray(value) ? value.map(String) : []);
  } catch {
    return new Set();
  }
}

export function toggleLike(id) {
  const set = likes();
  const key = String(id);
  if (set.has(key)) set.delete(key);
  else set.add(key);
  writePref(STORAGE_KEYS.likes, JSON.stringify([...set]));
  return set.has(key);
}

export function reducedMotion(currentMotionSetting) {
  return currentMotionSetting === 'reduced' ||
    document.documentElement.dataset.motion === 'reduced' ||
    matchMedia('(prefers-reduced-motion: reduce)').matches;
}
