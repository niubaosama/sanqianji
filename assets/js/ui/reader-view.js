/**
 * 公共阅读器视图模块（Reader View）
 * 同时支撑首页站内零重载秒开阅读（Overlay 模式）与独立 reader.html 页面的首帧同步渲染。
 */
import { STORAGE_KEYS, TAG_HUES } from '../core/constants.js?v=0.11.6';
import * as Common from '../core/common.js?v=0.11.6';
import * as Keywords from '../core/keywords.js?v=0.11.6';
import { openDialog, closeDialog } from './shell.js?v=0.11.6';
import { getSettings } from './settings.js?v=0.11.6';

const $ = id => document.getElementById(id);

// 首页内嵌阅读器使用的 DOM 模板（与 reader.html 保持完全一致的结构和样式类名）
const OVERLAY_MARKUP =
  '<div class="reader-context">' +
    '<a class="reader-back" id="readerHome" href="./index.html"><i data-lucide="arrow-left"></i>返回浏览</a>' +
    '<span id="readerPosition" role="status"></span>' +
  '</div>' +
  '<main class="reader-stage">' +
    '<section class="empty-state" id="readerEmpty" hidden>' +
      '<h1 id="readerEmptyTitle"></h1>' +
      '<p id="readerEmptyText"></p>' +
      '<div class="data-actions">' +
        '<a class="quiet-btn" id="readerEmptyBack" href="./index.html">返回首页</a>' +
        '<button class="quiet-btn" id="readerRetry" type="button" hidden>重新读取</button>' +
      '</div>' +
    '</section>' +
    '<dialog class="reader-quick-dialog" id="readerQuickPanel" aria-labelledby="readerQuickTitle">' +
      '<section class="reader-quick-panel">' +
        '<header>' +
          '<div><small id="readerQuickKind">快捷浏览</small><strong id="readerQuickTitle"></strong></div>' +
          '<button type="button" id="readerQuickClose" aria-label="关闭"><i data-lucide="x"></i></button>' +
        '</header>' +
        '<div class="reader-quick-list" id="readerQuickList"></div>' +
      '</section>' +
    '</dialog>' +
    '<article class="reader-content reader-quote hidden" id="quoteReader">' +
      '<blockquote id="readerQuote">' +
        '<span class="sr-only" id="readerAccessibleQuote"></span>' +
        '<span id="readerTyping" aria-hidden="true"></span>' +
      '</blockquote>' +
      '<footer class="reader-meta">' +
        '<div class="reader-meta-actions">' +
          '<button class="reader-like" id="readerLike" type="button" aria-label="喜欢"><i data-lucide="heart"></i><b id="readerLikes">0</b></button>' +
        '</div>' +
        '<div class="reader-signature">' +
          '<div class="reader-author-block">' +
            '<div class="reader-identity">' +
              '<button class="reader-meta-link reader-author-link" id="readerAuthor" type="button"></button>' +
              '<button class="reader-meta-link reader-source-link hidden" id="readerSourceMeta" type="button"></button>' +
            '</div>' +
            '<div class="reader-tags" id="readerTags"></div>' +
          '</div>' +
          '<div class="reader-maintenance-actions">' +
            '<button class="reader-maintain" id="readerEdit" type="button" aria-label="编辑"><i data-lucide="pencil"></i></button>' +
            '<button class="reader-maintain danger" id="readerDelete" type="button" aria-label="删除"><i data-lucide="trash-2"></i></button>' +
          '</div>' +
        '</div>' +
      '</footer>' +
    '</article>' +
  '</main>' +
  '<nav class="reader-dock" id="readerDock" aria-label="阅读控制">' +
    '<button class="dock-nav dock-prev" id="prevItem" type="button" aria-label="上一条" title="上一条"><span class="dock-nav-icon"><i data-lucide="chevron-left"></i></span></button>' +
    '<button class="dock-mode" id="browseMode" type="button" aria-label="切换浏览模式" title="顺序浏览 · 点击切换"><span class="dock-mode-glyph"><i data-lucide="list-ordered"></i></span></button>' +
    '<button class="dock-nav dock-next" id="nextItem" type="button" aria-label="下一条" title="下一条"><span class="dock-nav-icon"><i data-lucide="chevron-right"></i></span></button>' +
  '</nav>';

export function createReaderController({
  standalone = false,
  overlayEl = null,
  getRecords = () => [],
  onReturnHome = null,
  onLikeChange = null,
  onEdit = null,
  onDelete = null,
  onRetry = null
} = {}) {
  if (!standalone && overlayEl && !overlayEl.children.length) {
    overlayEl.innerHTML = OVERLAY_MARKUP;
    Common.icons();
  }

  let active = standalone;
  let scope = {};
  let items = [];
  let index = 0;
  let typingTimer = null;
  let typingCursor = null;
  let typingChars = [];
  let transitioning = false;
  let transitionTimer = null;
  let wheelTotal = 0;
  let wheelLast = 0;
  let wheelUntil = 0;
  let touch = null;
  let randomTrail = [];
  let quickMatches = [];
  let quickLimit = 60;
  let quickScope = null;
  let browseMode = Common.readPref(STORAGE_KEYS.browseMode, 'sequence') === 'random' ? 'random' : 'sequence';

  const modalOpen = () => !!document.querySelector('dialog[open]');

  function scopeLabel() {
    const labels = [];
    if (scope.tag && scope.tag !== 'all') labels.push('标签：' + scope.tag);
    if (scope.author) labels.push('作者：' + scope.author);
    if (scope.source) labels.push('出处：' + scope.source);
    return labels.join(' · ');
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
      const delay = /[。！？!?]/.test(current.ch) ? 340 : /[，、；：,;:]/.test(current.ch) ? 160 : 62;
      typingTimer = setTimeout(step, delay * speed);
    };
    // 首字极速起打（30ms），避免进入详情页后出现空屏停顿感
    typingTimer = setTimeout(step, 30);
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
    quickMatches = Common.select('quote', getRecords(), quickScope);
    quickLimit = 60;
    $('readerQuickKind').textContent = { tag: '同标签', author: '同作者', source: '同出处' }[kind];
    $('readerQuickTitle').textContent = value + ' · ' + quickMatches.length + ' 条';
    renderQuickRows();
    button.setAttribute('aria-expanded', 'true');
    openDialog($('readerQuickPanel'));
    $('readerQuickList').scrollTop = 0;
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

  function fill(item, { pushUrl = false, historyState = null } = {}) {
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

    // 根据单/双标签色相混合替换详情页背景光晕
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

    const url = Common.readerUrl('quote', item.id, scope);
    if (pushUrl) {
      history.pushState(historyState || { sanqianOverlayReader: true }, '', url);
    } else if (historyState !== false) {
      history.replaceState(historyState || history.state, '', url);
    }
    updatePosition();
    scrollTo({ top: 0, behavior: 'instant' });
  }

  function goTo(target) {
    if (!active || transitioning || items.length < 2) return;
    const normalized = (target + items.length) % items.length;
    if (normalized === index) return;
    transitioning = true;
    stopTyping();
    const card = $('quoteReader');
    card.classList.add('is-leaving');
    clearTimeout(transitionTimer);
    transitionTimer = setTimeout(() => {
      index = normalized;
      fill(items[index]);
      card.classList.remove('is-leaving');
      transitioning = false;
    }, Common.reducedMotion(getSettings().motion) ? 0 : 110);
  }

  function next() {
    if (!active || transitioning || items.length < 2) return;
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
    if (!active || transitioning || items.length < 2) return;
    if (browseMode === 'random' && randomTrail.length) {
      goTo(randomTrail.pop());
    } else {
      goTo(index - 1);
    }
  }

  function openQuote(desiredId, nextScope = {}, { pushUrl = false, historyState = null, keepIndex = false } = {}) {
    clearTimeout(transitionTimer);
    transitioning = false;
    document.querySelectorAll('.is-leaving').forEach(el => el.classList.remove('is-leaving'));
    active = true;
    scope = { ...nextScope };
    items = Common.select('quote', getRecords(), scope);
    randomTrail = [];

    const desired = desiredId != null ? String(desiredId) : null;
    const found = desired ? items.findIndex(item => String(item.id) === desired) : -1;

    if (!items.length) {
      showEmpty('当前范围暂无摘句', '可返回浏览，清除筛选或收录新的摘句。');
      return false;
    }
    if (!keepIndex && desired && found < 0) {
      showEmpty('这条摘句不存在或不在当前范围', '内容可能已删除，或不符合当前筛选。返回浏览可以查看现有收录。');
      return false;
    }

    index = keepIndex ? Math.min(index, items.length - 1) : found >= 0 ? found : 0;
    fill(items[index], { pushUrl, historyState });
    return true;
  }

  function closeView() {
    active = false;
    stopTyping();
    clearTimeout(transitionTimer);
    transitioning = false;
    closeQuick();
  }

  // 绑定阅读器内部交互事件
  $('readerHome').onclick = event => {
    event.preventDefault();
    onReturnHome?.();
  };
  const emptyBack = $('readerEmptyBack');
  if (emptyBack) {
    emptyBack.onclick = event => {
      event.preventDefault();
      onReturnHome?.();
    };
  }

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
      onLikeChange?.(items[index].id, liked);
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
    items = Common.select('quote', getRecords(), scope);
    index = items.findIndex(item => String(item.id) === button.dataset.quickId);
    randomTrail = [];
    fill(items[index]);
  };

  $('readerEdit').onclick = () => { if (items[index]) onEdit?.(items[index]); };
  $('readerDelete').onclick = () => { if (items[index]) onDelete?.(items[index]); };
  $('readerRetry').onclick = () => onRetry?.();

  // 全局键盘、滚轮与触摸手势（仅在阅读器处于激活态时生效）
  window.addEventListener('keydown', event => {
    if (!active || modalOpen() || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.target.closest('input,textarea,select,[contenteditable="true"]')) return;
    if (event.key === 'Escape') { onReturnHome?.(); return; }
    if (getSelection()?.toString()) return;
    if (event.key === 'ArrowRight') { event.preventDefault(); next(); }
    if (event.key === 'ArrowLeft') { event.preventDefault(); previous(); }
  });

  window.addEventListener('wheel', event => {
    if (!active || modalOpen() || $('readerDock').hidden || transitioning || event.ctrlKey || getSelection()?.toString() || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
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

  window.addEventListener('touchstart', event => {
    touch =
      active && !modalOpen() && !event.target.closest('button,a,input,textarea,select') && event.touches.length === 1
        ? {
            x: event.touches[0].clientX,
            y: event.touches[0].clientY,
            atTop: scrollY <= 2,
            atBottom: scrollY + innerHeight >= document.documentElement.scrollHeight - 2
          }
        : null;
  }, { passive: true });

  window.addEventListener('touchend', event => {
    if (!active || !touch || modalOpen() || getSelection()?.toString()) return;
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
    if (!active) return;
    updatePosition();
    if (items[index] && ['typewriter', 'typingSpeed', 'motion', 'reload'].includes(event.detail.changed)) {
      typeQuote(items[index].content);
    }
  });

  window.addEventListener('storage', event => {
    if (!active) return;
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

  return {
    isActive: () => active,
    currentItem: () => items[index] || null,
    getScope: () => scope,
    openQuote,
    closeView,
    showEmpty,
    syncLike,
    refreshBrowseMode: () => {
      browseMode = Common.readPref(STORAGE_KEYS.browseMode, 'sequence') === 'random' ? 'random' : 'sequence';
      randomTrail = [];
      if (active) updatePosition();
    }
  };
}
