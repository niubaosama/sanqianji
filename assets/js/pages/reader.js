/**
 * 阅读页业务编排（Reader Page · 纯摘句版）
 * 负责摘句沉浸阅读、逐字打字机动画、滚轮/键盘/触摸切篇与快捷关联查询。
 */
import { STORAGE_KEYS, TAG_HUES } from '../core/constants.js?v=0.11.5';
import * as Common from '../core/common.js?v=0.11.5';
import * as Store from '../core/data-store.js?v=0.11.5';
import * as Keywords from '../core/keywords.js?v=0.11.5';
import { initShell, openDialog, closeDialog } from '../ui/shell.js?v=0.11.5';
import { initSelects } from '../ui/selects.js?v=0.11.5';
import { initSettings, getSettings, toggleTheme, toggleStyle, openSettingsDialog } from '../ui/settings.js?v=0.11.5';
import { initBackup, refreshBackup } from '../ui/backup.js?v=0.11.5';

const $ = id => document.getElementById(id);

// 1. 初始化公共壳层、设置与备份模块
initShell();
initSelects();
initSettings({ onOpenDataTab: refreshBackup });
initBackup({ hasComposer: false });

// 2. 阅读状态
const params = new URLSearchParams(location.search);
let scope = Object.fromEntries(
  ['tag', 'author', 'source', 'order', 'seed'].filter(key => params.has(key)).map(key => [key, params.get(key)])
);

let records = [];
let items = [];
let index = 0;
let typingTimer;
let typingCursor = null;
let typingChars = [];
let transitioning = false;
let transitionTimer;
let wheelTotal = 0;
let wheelLast = 0;
let wheelUntil = 0;
let touch = null;
let randomTrail = [];
let quickMatches = [];
let quickLimit = 60;
let quickScope;

let browseMode = Common.readPref(STORAGE_KEYS.browseMode, 'sequence') === 'random' ? 'random' : 'sequence';

const fromHome =
  !!history.state?.sanqianReaderFromHome ||
  (() => {
    try {
      const url = new URL(document.referrer);
      return url.origin === location.origin && /\/(?:index\.html)?$/.test(url.pathname);
    } catch {
      return false;
    }
  })();

const modalOpen = () => !!document.querySelector('dialog[open]');

function scopeLabel() {
  const labels = [];
  if (scope.tag && scope.tag !== 'all') labels.push('标签：' + scope.tag);
  if (scope.author) labels.push('作者：' + scope.author);
  if (scope.source) labels.push('出处：' + scope.source);
  return labels.join(' · ');
}

function returnHome() {
  if (fromHome && history.length > 1) {
    history.back();
    return;
  }
  location.href = './index.html' + (scope.tag && scope.tag !== 'all' ? '?' + new URLSearchParams({ tag: scope.tag }) : '');
}

function updatePosition() {
  $('readerPosition').textContent = scopeLabel();
  $('prevItem').disabled = $('nextItem').disabled = $('browseMode').disabled = items.length <= 1;
  $('browseMode').innerHTML = '<span class="dock-mode-glyph"><i data-lucide="' + (browseMode === 'random' ? 'shuffle' : 'list-ordered') + '"></i></span>';
  $('browseMode').setAttribute('aria-label', '当前' + (browseMode === 'random' ? '随机浏览' : '顺序浏览') + '，点击切换');
  $('browseMode').title = browseMode === 'random' ? '随机浏览，上一条返回读过的内容' : '顺序浏览，点击切换';
  Common.icons();
}

function syncLike() {
  if (!items[index]) return;
  const liked = Common.likes().has(String(items[index].id));
  $('readerLike').classList.toggle('liked', liked);
  $('readerLike').setAttribute('aria-pressed', String(liked));
  $('readerLike').setAttribute('aria-label', liked ? '取消喜欢' : '喜欢');
  $('readerLikes').textContent = liked ? '1' : '0';
}

function stopTyping() {
  clearTimeout(typingTimer);
  typingTimer = null;
  typingCursor?.classList.remove('is-current');
  typingCursor = null;
}

function revealAll() {
  stopTyping();
  typingChars.forEach(({ span, mark }) => {
    span.classList.add('is-visible');
    mark?.classList.add('is-ready');
  });
}

function typeQuote(text) {
  stopTyping();
  const target = $('readerTyping');
  $('readerAccessibleQuote').textContent = text;
  const config = getSettings();
  typingChars = [];
  target.replaceChildren();

  if (!config.typewriter || Common.reducedMotion(config.motion) || Array.from(text).length > 600) {
    target.innerHTML = Keywords.toHTML(text, { limit: 5 });
    revealAll();
    return;
  }

  for (const part of Keywords.segments(text, { limit: 5 })) {
    const mark = part.keyword ? document.createElement('mark') : null;
    if (mark) {
      mark.className = 'keyword-highlight';
      mark.dataset.hl = part.style;
      target.appendChild(mark);
    }
    const chars = Array.from(part.text);
    chars.forEach((ch, i) => {
      const span = document.createElement('span');
      span.className = 'reader-char';
      span.textContent = ch;
      (mark || target).appendChild(span);
      typingChars.push({ span, ch, mark, last: i === chars.length - 1 });
    });
  }

  let at = 0;
  const speed = { slow: 1.65, standard: 1, fast: 0.55 }[config.typingSpeed];

  const step = () => {
    if (at >= typingChars.length) {
      revealAll();
      return;
    }
    const current = typingChars[at++];
    typingCursor?.classList.remove('is-current');
    typingCursor = current.span;
    current.span.classList.add('is-visible', 'is-current');
    if (current.last) current.mark?.classList.add('is-ready');
    const delay = /[。！？!?]/.test(current.ch) ? 360 : /[，、；：,;:]/.test(current.ch) ? 180 : 70;
    typingTimer = setTimeout(step, delay * speed);
  };
  typingTimer = setTimeout(step, 220);
}

function closeQuick() {
  closeDialog($('readerQuickPanel'));
  document.querySelectorAll('[data-quick-type]').forEach(button => button.setAttribute('aria-expanded', 'false'));
}

function renderQuickRows() {
  $('readerQuickList').innerHTML =
    quickMatches
      .slice(0, quickLimit)
      .map(
        item =>
          '<button class="reader-quick-item' + (String(item.id) === String(items[index]?.id) ? ' current' : '') + '" type="button" data-quick-id="' + Common.esc(item.id) + '">' +
          '<span>' + Common.esc(item.content) + '</span><small>' + Common.esc(item.author || '来自网络') + '</small></button>'
      )
      .join('') +
    (quickLimit < quickMatches.length
      ? '<button class="load-more" type="button" data-quick-more>加载更多（' + quickLimit + ' / ' + quickMatches.length + '）</button>'
      : '');
}

function openQuick(button) {
  const kind = button.dataset.quickType;
  const value = button.dataset.quickValue;
  quickScope = { [kind]: value };
  quickMatches = Common.select('quote', records, quickScope);
  quickLimit = 60;
  $('readerQuickKind').textContent = { tag: '同标签', author: '同作者', source: '同出处' }[kind];
  $('readerQuickTitle').textContent = value + ' · ' + quickMatches.length + ' 条';
  renderQuickRows();
  button.setAttribute('aria-expanded', 'true');
  openDialog($('readerQuickPanel'));
  $('readerQuickList').scrollTop = 0;
}

function fill(item) {
  if (!item) return;
  closeQuick();
  $('readerEmpty').hidden = true;
  $('readerDock').hidden = false;
  $('quoteReader').classList.remove('hidden');

  $('readerAuthor').textContent = item.author || '来自网络';
  $('readerAuthor').dataset.quickType = 'author';
  $('readerAuthor').dataset.quickValue = item.author || '来自网络';

  const source = Common.cleanSource(item.source);
  $('readerSourceMeta').textContent = source;
  $('readerSourceMeta').classList.toggle('hidden', !source);
  $('readerSourceMeta').dataset.quickType = 'source';
  $('readerSourceMeta').dataset.quickValue = source;

  $('readerTags').innerHTML = item.tags
    .map(tag => '<button class="reader-tag-link" type="button" data-tag-name="' + Common.esc(tag) + '" data-quick-type="tag" data-quick-value="' + Common.esc(tag) + '" aria-expanded="false">' + Common.esc(tag) + '</button>')
    .join('');

  // 根据单/双标签色相混合替换详情页背景光晕与双色聚光光圈
  const tagList = Array.isArray(item.tags) && item.tags.length ? item.tags : ['其它'];
  const hue1 = TAG_HUES[tagList[0]] ?? 210;
  const hue2 = tagList[1] != null ? (TAG_HUES[tagList[1]] ?? hue1) : hue1;
  document.documentElement.style.setProperty('--reader-hue-1', String(hue1));
  document.documentElement.style.setProperty('--reader-hue-2', String(hue2));
  document.documentElement.style.setProperty('--reader-accent', `hsl(${hue1} 58% 54%)`);

  $('quoteReader').classList.toggle('is-long', item.content.length > 82);
  $('quoteReader').classList.toggle('is-very-long', item.content.length > 210);
  typeQuote(item.content);
  syncLike();
  document.title = item.content.slice(0, 18) + ' · 叁仟雧';

  history.replaceState({ sanqianReaderFromHome: fromHome }, '', Common.readerUrl('quote', item.id, scope));
  updatePosition();
  scrollTo({ top: 0, behavior: 'instant' });
}

function goTo(target) {
  if (transitioning || items.length < 2) return;
  const normalized = (target + items.length) % items.length;
  if (normalized === index) return;
  transitioning = true;
  stopTyping();
  const active = $('quoteReader');
  active.classList.add('is-leaving');
  clearTimeout(transitionTimer);
  transitionTimer = setTimeout(() => {
    index = normalized;
    fill(items[index]);
    active.classList.remove('is-leaving');
    transitioning = false;
  }, Common.reducedMotion(getSettings().motion) ? 0 : 120);
}

function next() {
  if (transitioning || items.length < 2) return;
  if (browseMode === 'random') {
    randomTrail.push(index);
    let target = Math.floor(Math.random() * (items.length - 1));
    if (target >= index) target++;
    goTo(target);
  } else {
    goTo(index + 1);
  }
}

function previous() {
  if (transitioning || items.length < 2) return;
  if (browseMode === 'random' && randomTrail.length) {
    goTo(randomTrail.pop());
  } else {
    goTo(index - 1);
  }
}

function showEmpty(title, text, retry = false) {
  stopTyping();
  $('readerEmpty').hidden = false;
  $('readerEmptyTitle').textContent = title;
  $('readerEmptyText').textContent = text;
  $('readerRetry').hidden = !retry;
  $('quoteReader').classList.add('hidden');
  $('readerDock').hidden = true;
  $('readerPosition').textContent = scopeLabel();
}

async function load(keepIndex = false) {
  clearTimeout(transitionTimer);
  transitioning = false;
  document.querySelectorAll('.is-leaving').forEach(el => el.classList.remove('is-leaving'));
  try {
    // 优先使用已同步加载的内置数据 + 本地 IndexedDB 秒开渲染，不阻塞在网络请求上
    const prevCount = (window.SANQIAN_DATA?.quotes || []).length;
    records = await Store.getAll();
    items = Common.select('quote', records, scope);
    randomTrail = [];

    const desired = new URLSearchParams(location.search).get('id');
    const found = items.findIndex(item => String(item.id) === desired);
    if (!items.length) {
      showEmpty('当前范围暂无摘句', '可返回浏览，清除筛选或收录新的摘句。');
    } else if (!keepIndex && desired && found < 0) {
      showEmpty('这条摘句不存在或不在当前范围', '内容可能已删除，或不符合当前筛选。返回浏览可以查看现有收录。');
    } else {
      index = keepIndex ? Math.min(index, items.length - 1) : found >= 0 ? found : 0;
      fill(items[index]);
    }

    // 后台静默同步最新 content.json，仅在远端数据有新增/变更时刷新列表
    Common.loadSeedData().then(latest => {
      const nextCount = (latest?.quotes || []).length;
      if (nextCount && nextCount !== prevCount) {
        items = Common.select('quote', records, scope);
        if (!items.length) return;
        const curId = items[index]?.id ?? desired;
        const nextIdx = items.findIndex(item => String(item.id) === String(curId));
        index = nextIdx >= 0 ? nextIdx : 0;
        fill(items[index]);
      }
    });
  } catch (err) {
    showEmpty('暂时无法读取收录', '原内容没有删除。' + Common.errorMessage(err), true);
  }
}

async function deleteCurrent() {
  if (transitioning || !getSettings().editMode || !items[index]) return;
  const item = items[index];
  if (!confirm('确定彻底删除这条摘句？')) return;
  try {
    if (Common.isSeedItem('quote', item.id)) {
      await Store.put({ id: item.id, type: 'quote', __deleted: true, __override: true, deletedAt: new Date().toISOString() });
    } else {
      await Store.remove(item.id);
    }
    await load(true);
    Common.toast('已删除');
  } catch (err) {
    Common.toast(Common.errorMessage(err), true);
  }
}

function editCurrent() {
  if (getSettings().editMode && items[index]) {
    location.href = './index.html?edit=' + encodeURIComponent('quote:' + items[index].id);
  }
}

// 3. 绑定阅读页事件
$('readerHome').onclick = event => { event.preventDefault(); returnHome(); };
document.querySelector('.brand').onclick = $('readerHome').onclick;
$('styleToggle').onclick = event => toggleStyle(event);
$('themeToggle').onclick = event => toggleTheme(event);
$('settingsToggle').onclick = openSettingsDialog;
$('openComposer').onclick = () => { location.href = './index.html?compose=1'; };
$('nextItem').onclick = next;
$('prevItem').onclick = previous;

$('browseMode').onclick = () => {
  try {
    const nextMode = browseMode === 'random' ? 'sequence' : 'random';
    Common.writePref(STORAGE_KEYS.browseMode, nextMode);
    browseMode = nextMode;
    randomTrail = [];
    updatePosition();
  } catch (err) {
    Common.toast(Common.errorMessage(err), true);
  }
};

$('readerLike').onclick = () => {
  if (!items[index]) return;
  try {
    const liked = Common.toggleLike(items[index].id);
    syncLike();
    const btn = $('readerLike');
    btn.classList.remove('is-like-pop');
    if (liked) {
      void btn.offsetWidth;
      btn.classList.add('is-like-pop');
    }
  } catch (err) {
    Common.toast(Common.errorMessage(err), true);
  }
};

$('readerAuthor').onclick = event => openQuick(event.currentTarget);
$('readerSourceMeta').onclick = event => openQuick(event.currentTarget);
$('readerTags').onclick = event => {
  const button = event.target.closest('[data-quick-type]');
  if (button) openQuick(button);
};

$('readerQuickClose').onclick = closeQuick;
$('readerQuickPanel').addEventListener('cancel', event => { event.preventDefault(); closeQuick(); });
$('readerQuickPanel').onclick = event => { if (event.target === $('readerQuickPanel')) closeQuick(); };
$('readerQuickList').onclick = event => {
  if (event.target.closest('[data-quick-more]')) {
    quickLimit += 60;
    renderQuickRows();
    return;
  }
  const button = event.target.closest('[data-quick-id]');
  if (!button) return;
  scope = quickScope;
  items = Common.select('quote', records, scope);
  index = items.findIndex(item => String(item.id) === button.dataset.quickId);
  randomTrail = [];
  fill(items[index]);
};

$('readerEdit').onclick = editCurrent;
$('readerDelete').onclick = deleteCurrent;
$('readerRetry').onclick = () => load();

window.addEventListener('keydown', event => {
  if (modalOpen() || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.target.closest('input,textarea,select,[contenteditable="true"]')) return;
  if (event.key === 'Escape') { returnHome(); return; }
  if (getSelection()?.toString()) return;
  if (event.key === 'ArrowRight') { event.preventDefault(); next(); }
  if (event.key === 'ArrowLeft') { event.preventDefault(); previous(); }
});

// 鼠标滚轮立即响应上下切换（长内容先自然滚动，到达顶/底边界即刻切条）
window.addEventListener('wheel', event => {
  if (modalOpen() || $('readerDock').hidden || transitioning || event.ctrlKey || getSelection()?.toString() || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
  const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? innerHeight : 1);
  const atTop = scrollY <= 2;
  const atBottom = scrollY + innerHeight >= document.documentElement.scrollHeight - 2;
  if ((delta > 0 && !atBottom) || (delta < 0 && !atTop)) {
    wheelTotal = 0;
    return;
  }
  const now = performance.now();
  if (now < wheelUntil) return;
  if (now - wheelLast > 200 || Math.sign(delta) !== Math.sign(wheelTotal)) wheelTotal = 0;
  wheelLast = now;
  wheelTotal += delta;
  if (Math.abs(wheelTotal) >= 20) {
    event.preventDefault();
    wheelTotal > 0 ? next() : previous();
    wheelTotal = 0;
    wheelUntil = now + 340;
  }
}, { passive: false });

// 移动端支持上下滑动与左右滑动切换（长内容在顶/底边界触发上下切换）
window.addEventListener('touchstart', event => {
  touch =
    !modalOpen() && !event.target.closest('button,a,input,textarea,select') && event.touches.length === 1
      ? {
          x: event.touches[0].clientX,
          y: event.touches[0].clientY,
          atTop: scrollY <= 2,
          atBottom: scrollY + innerHeight >= document.documentElement.scrollHeight - 2
        }
      : null;
}, { passive: true });

window.addEventListener('touchend', event => {
  if (!touch || modalOpen() || getSelection()?.toString()) return;
  const dx = event.changedTouches[0].clientX - touch.x;
  const dy = event.changedTouches[0].clientY - touch.y;
  const { atTop, atBottom } = touch;
  touch = null;

  if (Math.abs(dy) > 46 && Math.abs(dy) > Math.abs(dx) * 1.15) {
    if (dy < 0 && atBottom) next();
    else if (dy > 0 && atTop) previous();
    return;
  }
  if (Math.abs(dx) > 56 && Math.abs(dx) > Math.abs(dy) * 1.2) {
    dx < 0 ? next() : previous();
  }
}, { passive: true });

document.addEventListener('sanqian-settings-change', event => {
  updatePosition();
  if (items[index] && ['typewriter', 'typingSpeed', 'motion', 'reload'].includes(event.detail.changed)) {
    typeQuote(items[index].content);
  }
});

document.addEventListener('sanqian-data-change', event => {
  if (event.detail.external && event.detail.kind !== 'draft') load();
});

document.addEventListener('sanqian-restored', () => {
  browseMode = Common.readPref(STORAGE_KEYS.browseMode, 'sequence') === 'random' ? 'random' : 'sequence';
  load();
});

window.addEventListener('storage', event => {
  if (event.key === STORAGE_KEYS.likes) syncLike();
  if (event.key === STORAGE_KEYS.browseMode) {
    browseMode = event.newValue === 'random' ? 'random' : 'sequence';
    randomTrail = [];
    updatePosition();
  }
});

window.addEventListener('pagehide', () => {
  stopTyping();
  clearTimeout(transitionTimer);
});

// 4. 启动加载
load();
