/**
 * 首页业务编排（Home Page · 纯摘句版）
 * 统一串联 Shell、Selects、Settings、Backup、Composer 与 Traffic 流动长廊。
 */
import { STORAGE_KEYS } from '../core/constants.js?v=0.11.7';
import * as Common from '../core/common.js?v=0.11.7';
import * as Store from '../core/data-store.js?v=0.11.7';
import { initShell } from '../ui/shell.js?v=0.11.7';
import { initSelects } from '../ui/selects.js?v=0.11.7';
import { initSettings, getSettings, toggleTheme, toggleStyle, openSettingsDialog } from '../ui/settings.js?v=0.11.7';
import { initBackup, refreshBackup } from '../ui/backup.js?v=0.11.7';
import { initComposer, openComposer } from '../ui/composer.js?v=0.11.7';
import { createReaderController } from '../ui/reader-view.js?v=0.11.7';
import { initSearch } from '../ui/search.js?v=0.11.7';
import { initTraffic, renderTrafficStage, syncPlayback } from './traffic.js?v=0.11.7';

const $ = id => document.getElementById(id);
const $$ = selector => [...document.querySelectorAll(selector)];

// 1. 初始化公共壳层与 UI 模块
const initialNavType = performance.getEntriesByType('navigation')[0]?.type;
if ('scrollRestoration' in history && initialNavType !== 'back_forward') {
  history.scrollRestoration = 'manual';
  scrollTo({ top: 0, behavior: 'instant' });
}

initShell();
initSelects();
initSettings({ onOpenDataTab: refreshBackup });
initBackup({ hasComposer: true });
initTraffic();

// 2. 首页状态与浏览位置恢复
const state = {
  tag: 'all',
  records: [],
  seed: Date.now(),
  quoteLimit: 48,
  paused: false,
  randomized: false,
  layout: Common.readPref(STORAGE_KEYS.browseLayout, 'flow')
};

const quoteToolbar = $('quoteView').querySelector('.toolbar');
$('browseTools').appendChild(quoteToolbar);

let resizeTimer;
let lastLayoutWidth = innerWidth;
let loading = true;
let homeState = null;
let savedHomeScrollY = 0;
let savedHomeUrl = location.href;

try {
  homeState = history.state?.sanqianHome || JSON.parse(sessionStorage.getItem(STORAGE_KEYS.homeState) || 'null');
} catch (err) {
  console.warn('浏览状态未恢复', err);
}

if (homeState) {
  for (const key of ['tag', 'quoteLimit', 'paused', 'randomized']) {
    if (homeState[key] != null) state[key] = homeState[key];
  }
  if (performance.getEntriesByType('navigation')[0]?.type === 'back_forward') {
    state.seed = homeState.seed || state.seed;
  }
}

function persistHomeState() {
  const snapshot = { ...state, records: undefined, scrollY };
  try {
    sessionStorage.setItem(STORAGE_KEYS.homeState, JSON.stringify(snapshot));
    history.replaceState({ ...history.state, sanqianHome: snapshot }, '', location.href);
  } catch (err) {
    Common.toast('浏览位置未保存：' + Common.errorMessage(err), true);
  }
}

const isStatic = () => state.layout === 'grid' || Common.reducedMotion(getSettings().motion);

function readingScope() {
  return !isStatic() || state.randomized
    ? { tag: state.tag, order: 'shuffle', seed: String(state.seed) }
    : { tag: state.tag };
}

function findQuote(id) {
  return Common.merged('quote', state.records).find(item => String(item.id) === String(id));
}

function renderEmpty() {
  const active = state.tag !== 'all';
  return (
    '<div class="empty-content">' +
    '<i data-lucide="' + (active ? 'tags' : 'notebook-pen') + '"></i>' +
    '<h2>' + (active ? '没有找到匹配摘句' : '收录你的第一条摘句') + '</h2>' +
    '<p>' + (active ? '换个标签，或清除筛选重新看看。' : '把值得留下的片刻，慢慢收集在这里。') + '</p>' +
    '<button class="quiet-btn" type="button" ' + (active ? 'data-clear-filters' : 'data-open-composer') + '>' +
    (active ? '清除筛选' : '开始收录') + '</button></div>'
  );
}

function renderTags() {
  const rootEl = $('quoteTags');
  const items = Common.select('quote', state.records, { tag: 'all' });
  const focused = rootEl.contains(document.activeElement) ? document.activeElement.dataset.tag : null;
  const counts = new Map();
  items.forEach(item => item.tags.forEach(tag => counts.set(tag, (counts.get(tag) || 0) + 1)));

  const entries = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh-CN'));
  rootEl.innerHTML = [['all', items.length], ...entries]
    .map(
      ([tag, count]) =>
        '<button class="filter-chip' + (state.tag === tag ? ' active' : '') + '" type="button" data-tag="' + Common.esc(tag) + '" aria-pressed="' + (state.tag === tag) + '">' +
        '<span>' + Common.esc(tag === 'all' ? '全部' : tag) + '</span><small>' + count + '</small></button>'
    )
    .join('');

  if (state.tag !== 'all' && !counts.has(state.tag)) {
    rootEl.insertAdjacentHTML(
      'beforeend',
      '<button class="filter-chip active" type="button" data-tag="' + Common.esc(state.tag) + '" aria-pressed="true">' + Common.esc(state.tag) + ' <small>0</small></button>'
    );
  }
  if (focused) {
    [...rootEl.querySelectorAll('button')].find(button => button.dataset.tag === focused)?.focus({ preventScroll: true });
  }
}

function renderTraffic() {
  const scope = readingScope();
  const all = Common.select('quote', state.records, scope);
  const staticView = isStatic();
  const result = renderTrafficStage(all, {
    scope,
    speed: getSettings().cardSpeed,
    limit: staticView ? state.quoteLimit : null
  });

  $('quoteEmpty').hidden = !!all.length;
  if (!all.length) $('quoteEmpty').innerHTML = renderEmpty();
  $('pauseFlow').hidden = result.fixed || !all.length;
  $('shuffleButton').hidden = all.length < 2;
  $('toggleLayout').disabled = Common.reducedMotion(getSettings().motion);

  const label = staticView ? '切换到流动浏览' : '切换到静态浏览';
  $('toggleLayout').setAttribute('aria-label', label);
  $('toggleLayout').title = Common.reducedMotion(getSettings().motion) ? '减少动画时使用静态浏览' : label;

  const glyph = staticView ? 'waves' : 'layout-grid';
  if ($('toggleLayout').dataset.icon !== glyph) {
    $('toggleLayout').innerHTML = '<i data-lucide="' + glyph + '"></i>';
    $('toggleLayout').dataset.icon = glyph;
  }
  // 静态网格已升级为触底自动懒加载，不再展示手动“加载更多摘句”按钮
  $('quoteMoreWrap').hidden = true;
}

// 切换布局或点击随机时平滑过渡：先归位顶部避免高度塌缩跳屏，再轻柔淡入
function swapStageSmooth(action) {
  const stage = $('trafficStage');
  if (scrollY > 0) scrollTo({ top: 0, behavior: 'instant' });
  stage.classList.add('is-stage-swap');
  action();
  requestAnimationFrame(() => {
    requestAnimationFrame(() => stage.classList.remove('is-stage-swap'));
  });
}

function render() {
  renderTags();
  renderTraffic();

  document.body.dataset.flowPaused = String(state.paused);
  $('pauseFlow').setAttribute('aria-pressed', String(state.paused));
  $('pauseFlow').innerHTML = '<i data-lucide="' + (state.paused ? 'play' : 'pause') + '"></i>';
  $('pauseFlow').title = state.paused ? '继续流动' : '暂停流动';
  $('pauseFlow').setAttribute('aria-label', state.paused ? '继续流动' : '暂停流动');
  Common.icons();
}

async function reload() {
  try {
    await Common.loadSeedData();
    const records = await Store.getAll();
    state.records = records;
    $('storageError').hidden = true;
    render();
    loading = false;
  } catch (err) {
    $('storageError').hidden = false;
    $('storageErrorText').textContent = '读取失败，原内容没有删除。' + Common.errorMessage(err);
    loading = true;
    throw err;
  }
}

function clearFilters() {
  state.tag = 'all';
  state.quoteLimit = 48;
  render();
}

async function deleteQuote(id) {
  if (!getSettings().editMode) return;
  const item = findQuote(id);
  if (!item || !confirm('确定彻底删除这条摘句？')) return;
  try {
    if (Common.isSeedItem('quote', id)) {
      await Store.put({ id: item.id, type: 'quote', __deleted: true, __override: true, deletedAt: new Date().toISOString() });
    } else {
      await Store.remove(item.id);
    }
    await reload();
    Common.toast('已删除');
  } catch (err) {
    Common.toast(Common.errorMessage(err), true);
  }
}

// 站内零重载阅读器：点击卡片瞬间切换详情视图，零网络等待、零页面重载
const inlineReader = createReaderController({
  standalone: false,
  overlayEl: $('readerOverlay'),
  getRecords: () => state.records,
  onReturnHome: () => closeInlineReader(false),
  onLikeChange: (id, liked) => {
    const key = String(id);
    $$('[data-like-id]')
      .filter(button => button.dataset.likeId === key)
      .forEach(button => {
        button.classList.toggle('liked', liked);
        button.setAttribute('aria-pressed', String(liked));
        button.setAttribute('aria-label', liked ? '取消喜欢' : '喜欢');
        button.querySelector('span').textContent = liked ? '1' : '0';
      });
  },
  onEdit: item => {
    if (!getSettings().editMode || loading) return;
    closeInlineReader(true);
    openComposer(item);
  },
  onDelete: async item => {
    await deleteQuote(item.id);
    if (inlineReader.isActive()) {
      inlineReader.openQuote(null, inlineReader.getScope(), { keepIndex: true });
    }
  },
  onRetry: () => reload().catch(err => Common.toast(Common.errorMessage(err), true))
});

function openInlineReader(id, scope) {
  if (!inlineReader.isActive()) {
    savedHomeScrollY = scrollY;
    savedHomeUrl = location.href;
  }
  persistHomeState();
  $('readerOverlay').hidden = false;
  document.body.classList.add('in-reader', 'reader-page');
  syncPlayback();
  inlineReader.openQuote(id, scope, {
    pushUrl: !history.state?.sanqianOverlayReader,
    historyState: { sanqianOverlayReader: true, id: String(id), scope }
  });
}

function closeInlineReader(fromPopstate = false) {
  if (!inlineReader.isActive()) return;
  inlineReader.closeView();
  $('readerOverlay').hidden = true;
  document.body.classList.remove('in-reader', 'reader-page');
  document.title = '叁仟雧';

  if (!fromPopstate && history.state?.sanqianOverlayReader) {
    history.back();
  } else if (!fromPopstate && location.pathname.endsWith('reader.html')) {
    history.replaceState({ ...history.state, sanqianOverlayReader: false }, '', savedHomeUrl || './index.html');
  }

  requestAnimationFrame(() => {
    scrollTo({ top: savedHomeScrollY, behavior: 'instant' });
    syncPlayback();
  });
}

window.addEventListener('popstate', event => {
  if (event.state?.sanqianOverlayReader && event.state.id) {
    openInlineReader(event.state.id, event.state.scope || readingScope());
  } else if (inlineReader.isActive()) {
    closeInlineReader(true);
  }
});

const brandLink = document.querySelector('.brand');
if (brandLink) {
  brandLink.addEventListener('click', event => {
    if (inlineReader.isActive()) {
      event.preventDefault();
      closeInlineReader(false);
    }
  });
}

// 3. 绑定搜索弹窗、收录弹窗与交互事件
initSearch({
  getRecords: () => state.records,
  onSelect: item => openInlineReader(item.id, { tag: 'all' })
});

initComposer({
  records: () => state.records,
  find: (_, id) => findQuote(id),
  isSeed: Common.isSeedItem,
  refresh: async () => {
    state.tag = 'all';
    await reload();
  }
});

$('styleToggle').onclick = event => toggleStyle(event);
$('themeToggle').onclick = event => toggleTheme(event);
$('settingsToggle').onclick = openSettingsDialog;
$('openComposer').onclick = () => {
  if (!loading) openComposer();
  else Common.toast('请先成功读取本地内容。', true);
};

$('quoteTags').onclick = event => {
  const button = event.target.closest('[data-tag]');
  if (!button) return;
  state.tag = button.dataset.tag;
  state.seed = Date.now();
  state.randomized = true;
  swapStageSmooth(() => render());
};

$('shuffleButton').onclick = () => {
  state.seed = Date.now();
  state.randomized = true;
  swapStageSmooth(() => renderTraffic());
};

$('pauseFlow').onclick = () => {
  state.paused = !state.paused;
  document.body.dataset.flowPaused = String(state.paused);
  $('pauseFlow').setAttribute('aria-pressed', String(state.paused));
  $('pauseFlow').setAttribute('aria-label', state.paused ? '继续流动' : '暂停流动');
  $('pauseFlow').innerHTML = '<i data-lucide="' + (state.paused ? 'play' : 'pause') + '"></i>';
  $('pauseFlow').title = state.paused ? '继续流动' : '暂停流动';
  Common.icons();
};

$('toggleLayout').onclick = () => {
  try {
    const value = state.layout === 'grid' ? 'flow' : 'grid';
    Common.writePref(STORAGE_KEYS.browseLayout, value);
    state.layout = value;
    swapStageSmooth(() => {
      renderTraffic();
      Common.icons();
    });
  } catch (err) {
    Common.toast(Common.errorMessage(err), true);
  }
};

$('quoteMore').onclick = () => { state.quoteLimit += 48; renderTraffic(); Common.icons(); };
$('retryLoad').onclick = () => reload().catch(err => Common.toast(Common.errorMessage(err), true));

document.addEventListener('click', event => {
  const copy = event.target.closest('[data-copy-id]');
  if (copy) {
    const item = findQuote(copy.dataset.copyId);
    if (item) {
      Promise.resolve()
        .then(() => navigator.clipboard.writeText(item.content))
        .then(() => {
          // 图标原地变形为绿色打勾 + 轻弹动效，替代弹窗 Toast
          const targets = $$('[data-copy-id]').filter(btn => btn.dataset.copyId === copy.dataset.copyId);
          targets.forEach(btn => {
            clearTimeout(btn._copyTimer);
            btn.classList.add('is-copied');
            btn.setAttribute('aria-label', '已复制');
            btn.innerHTML = '<i data-lucide="check"></i>';
            btn._copyTimer = setTimeout(() => {
              btn.classList.remove('is-copied');
              btn.setAttribute('aria-label', '复制摘句');
              btn.innerHTML = '<i data-lucide="copy"></i>';
              Common.icons();
            }, 1400);
          });
          Common.icons();
        }, err => Common.toast('复制未完成：' + Common.errorMessage(err), true));
    }
    return;
  }

  const like = event.target.closest('[data-like-id]');
  if (like) {
    try {
      const liked = Common.toggleLike(like.dataset.likeId);
      $$('[data-like-id]')
        .filter(button => button.dataset.likeId === like.dataset.likeId)
        .forEach(button => {
          button.classList.toggle('liked', liked);
          button.setAttribute('aria-pressed', String(liked));
          button.setAttribute('aria-label', liked ? '取消喜欢' : '喜欢');
          button.querySelector('span').textContent = liked ? '1' : '0';
          button.classList.remove('is-like-pop');
          if (liked) {
            void button.offsetWidth;
            button.classList.add('is-like-pop');
          }
        });
    } catch (err) {
      Common.toast(Common.errorMessage(err), true);
    }
    return;
  }

  if (event.target.closest('[data-clear-filters]')) {
    clearFilters();
    return;
  }

  if (event.target.closest('[data-open-composer]') && !loading) {
    openComposer();
    return;
  }

  const action = event.target.closest('[data-action]');
  if (action && getSettings().editMode && !loading) {
    if (action.dataset.action === 'edit') openComposer(findQuote(action.dataset.id));
    else deleteQuote(action.dataset.id);
    return;
  }

  // 点击卡片任意非按钮区域，直接站内零重载秒开详情阅读视图（支持 Ctrl/Cmd 新标签打开）
  const readerLink = event.target.closest('a[href*="reader.html"]');
  if (readerLink) {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button === 1) {
      persistHomeState();
      return;
    }
    const cardEl = readerLink.closest('[data-item-id]');
    if (cardEl?.dataset.itemId) {
      event.preventDefault();
      openInlineReader(cardEl.dataset.itemId, readingScope());
      return;
    }
    persistHomeState();
    return;
  }

  // 点击点赞/复制缓冲区空白处时直接拦截，避免误触打开详情页
  if (event.target.closest('.card-utilities')) return;

  const card = event.target.closest('[data-reader-url]');
  if (card && !event.target.closest('button,a')) {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) {
      persistHomeState();
      window.open(card.dataset.readerUrl, '_blank', 'noopener');
      return;
    }
    if (card.dataset.itemId) {
      openInlineReader(card.dataset.itemId, readingScope());
      return;
    }
    persistHomeState();
    location.href = card.dataset.readerUrl;
  }
});

document.addEventListener('sanqian-settings-change', event => {
  if (event.detail.changed === 'motion' || event.detail.changed === 'reload') render();
  else if (event.detail.changed === 'cardSpeed') renderTraffic();
  Common.icons();
});

document.addEventListener('sanqian-data-change', event => {
  if (!event.detail.external || event.detail.kind === 'draft') return;
  reload().catch(err => Common.toast(Common.errorMessage(err), true));
});

document.addEventListener('sanqian-restored', () => {
  state.layout = Common.readPref(STORAGE_KEYS.browseLayout, 'flow');
  reload().catch(err => Common.toast(Common.errorMessage(err), true));
});

window.addEventListener('storage', event => {
  if (event.key === STORAGE_KEYS.likes) {
    $$('[data-like-id]').forEach(button => {
      const liked = Common.likes().has(button.dataset.likeId);
      button.setAttribute('aria-pressed', String(liked));
      button.classList.toggle('liked', liked);
      button.querySelector('span').textContent = liked ? '1' : '0';
    });
  }
  if (event.key === STORAGE_KEYS.browseLayout) {
    state.layout = event.newValue || 'flow';
    render();
  }
});

function resizeLayout(force = false) {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    if (loading || inlineReader.isActive()) return;
    if (!force && Math.abs(innerWidth - lastLayoutWidth) < 2) return;
    lastLayoutWidth = innerWidth;
    renderTraffic();
    Common.icons();
  }, 160);
}

window.addEventListener('resize', () => resizeLayout(false));
const boundsObserver = new ResizeObserver(() => resizeLayout(false));
boundsObserver.observe($('topbar'));

document.addEventListener('visibilitychange', () => {
  document.body.dataset.pageHidden = String(document.hidden);
});
window.addEventListener('pagehide', persistHomeState);
window.addEventListener('pageshow', event => {
  if (event.persisted) reload().catch(err => Common.toast(Common.errorMessage(err), true));
});

// 4. 首屏秒开加载 + 后台静默同步 content.json
(async () => {
  $('trafficStage').hidden = true;
  try {
    const prevCount = (window.SANQIAN_DATA?.quotes || []).length;
    const records = await Store.getAll();
    state.records = records;
    loading = false;

    const params = new URLSearchParams(location.search);
    if (params.has('tag')) state.tag = params.get('tag');
    render();

    if (params.get('compose') === '1') await openComposer();
    if (params.has('draft')) await openComposer(null, params.get('draft'));
    const edit = params.get('edit');
    if (edit && getSettings().editMode) {
      const at = edit.indexOf(':');
      const id = at >= 0 ? edit.slice(at + 1) : edit;
      const item = findQuote(id);
      if (item) await openComposer(item);
    }
    if (initialNavType === 'back_forward' && homeState?.scrollY) {
      requestAnimationFrame(() => scrollTo(0, homeState.scrollY));
    } else if (scrollY > 0) {
      scrollTo({ top: 0, behavior: 'instant' });
    }
    if (params.has('compose') || params.has('edit') || params.has('draft')) {
      history.replaceState(history.state, '', './index.html');
    }

    Common.loadSeedData().then(latest => {
      if ((latest?.quotes || []).length !== prevCount) render();
    });
  } catch (err) {
    $('storageError').hidden = false;
    $('storageErrorText').textContent = '无法读取个人收录，原数据没有删除。' + Common.errorMessage(err);
    $('trafficStage').hidden = true;
    loading = true;
  }
})();
