/**
 * 独立阅读页业务编排（Standalone Reader Page · 纯摘句版）
 * 支持首帧同步渲染（不等待 IndexedDB 与网络请求），再静默合并本地收录与远端更新。
 */
import * as Common from '../core/common.js?v=0.11.8';
import * as Store from '../core/data-store.js?v=0.11.8';
import { initShell } from '../ui/shell.js?v=0.11.8';
import { initSelects } from '../ui/selects.js?v=0.11.8';
import { initSettings, getSettings, toggleTheme, toggleStyle, openSettingsDialog } from '../ui/settings.js?v=0.11.8';
import { initBackup, refreshBackup } from '../ui/backup.js?v=0.11.8';
import { createReaderController } from '../ui/reader-view.js?v=0.11.8';
import { initSearch } from '../ui/search.js?v=0.11.8';

const $ = id => document.getElementById(id);

// 1. 初始化公共壳层、设置与备份模块
initShell();
initSelects();
initSettings({ onOpenDataTab: refreshBackup });
initBackup({ hasComposer: false });

const params = new URLSearchParams(location.search);
const initialScope = Object.fromEntries(
  ['tag', 'author', 'source', 'order', 'seed'].filter(key => params.has(key)).map(key => [key, params.get(key)])
);

let records = [];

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

function returnHome() {
  if (fromHome && history.length > 1) {
    history.back();
    return;
  }
  const s = reader.getScope();
  location.href = './index.html' + (s.tag && s.tag !== 'all' ? '?' + new URLSearchParams({ tag: s.tag }) : '');
}

const reader = createReaderController({
  standalone: true,
  getRecords: () => records,
  onReturnHome: returnHome,
  onEdit: item => {
    if (getSettings().editMode) {
      location.href = './index.html?edit=' + encodeURIComponent('quote:' + item.id);
    }
  },
  onDelete: async item => {
    if (!getSettings().editMode) return;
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
  },
  onRetry: () => load()
});

// 顶栏基础交互与搜索弹窗
initSearch({
  getRecords: () => records,
  onSelect: item => reader.openQuote(item.id, { tag: 'all' })
});
document.querySelector('.brand').onclick = event => { event.preventDefault(); returnHome(); };
$('styleToggle').onclick = event => toggleStyle(event);
$('themeToggle').onclick = event => toggleTheme(event);
$('settingsToggle').onclick = openSettingsDialog;
$('openComposer').onclick = () => { location.href = './index.html?compose=1'; };

async function load(keepIndex = false) {
  const desired = new URLSearchParams(location.search).get('id');
  const prevCount = (window.SANQIAN_DATA?.quotes || []).length;

  // 1. 首帧立即用内存内置数据同步渲染，不阻塞在 IndexedDB / 网络请求上
  let renderedFast = false;
  if (!keepIndex && prevCount > 0) {
    const seedHasDesired = !desired || (window.SANQIAN_DATA.quotes || []).some(q => String(q.id) === desired);
    if (seedHasDesired) {
      renderedFast = reader.openQuote(desired, initialScope, {
        historyState: { sanqianReaderFromHome: fromHome }
      });
    }
  }

  // 2. 异步读取 IndexedDB 本地收录；仅当有本地增删改或首帧未命中时才刷新
  try {
    const nextRecords = await Store.getAll();
    const hasLocalChanges = nextRecords.length > 0;
    records = nextRecords;
    if (!renderedFast || hasLocalChanges || keepIndex) {
      const currentId = reader.currentItem()?.id ?? desired;
      reader.openQuote(currentId, keepIndex ? reader.getScope() : initialScope, {
        keepIndex,
        historyState: { sanqianReaderFromHome: fromHome }
      });
    }

    // 3. 后台静默同步最新 content.json，仅在远端数据条数变化时刷新
    Common.loadSeedData().then(latest => {
      const nextCount = (latest?.quotes || []).length;
      if (nextCount && nextCount !== prevCount) {
        const curId = reader.currentItem()?.id ?? desired;
        reader.openQuote(curId, reader.getScope(), {
          historyState: { sanqianReaderFromHome: fromHome }
        });
      }
    });
  } catch (err) {
    if (!renderedFast) {
      reader.showEmpty('暂时无法读取收录', '原内容没有删除。' + Common.errorMessage(err), true);
    }
  }
}

document.addEventListener('sanqian-data-change', event => {
  if (event.detail.external && event.detail.kind !== 'draft') load();
});

document.addEventListener('sanqian-restored', () => {
  reader.refreshBrowseMode();
  load();
});

// 启动加载
load();
