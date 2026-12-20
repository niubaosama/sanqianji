/**
 * 全站搜索弹窗（Search Dialog）
 * 复用详情页快捷面板（.reader-quick-dialog / .reader-quick-item）视觉风格，
 * 支持按全部、正文（按字）、作者、出处实时检索并直达阅读视图。
 */
import * as Common from '../core/common.js?v=0.11.7';
import { openDialog, closeDialog } from './shell.js?v=0.11.7';

const QUICK_HINTS = ['刘备', '苏轼', '鲁迅', '论语', '三国志', '时间', '自由', '勇气'];

const FIELDS = [
  ['all', '全部'],
  ['content', '正文'],
  ['author', '作者'],
  ['source', '出处']
];

const DIALOG_MARKUP =
  '<dialog class="reader-quick-dialog search-dialog" id="searchDialog" aria-labelledby="searchDialogTitle">' +
    '<section class="reader-quick-panel search-panel">' +
      '<header>' +
        '<div><small>站内检索</small><strong id="searchDialogTitle">搜索摘句</strong></div>' +
        '<button type="button" id="searchClose" aria-label="关闭搜索"><i data-lucide="x"></i></button>' +
      '</header>' +
      '<div class="search-controls">' +
        '<div class="search-input-wrap">' +
          '<i data-lucide="search"></i>' +
          '<input id="searchInput" type="search" placeholder="输入字词、作者或出处（支持空格多词）…" autocomplete="off" spellcheck="false" />' +
          '<button type="button" class="search-clear" id="searchClear" aria-label="清空输入" hidden><i data-lucide="x"></i></button>' +
        '</div>' +
        '<div class="search-fields" id="searchFields" role="tablist" aria-label="搜索范围">' +
          FIELDS.map(([key, label], i) =>
            '<button type="button" role="tab" class="search-field-chip' + (i === 0 ? ' active' : '') + '" data-search-field="' + key + '" aria-selected="' + (i === 0) + '">' + label + '</button>'
          ).join('') +
        '</div>' +
      '</div>' +
      '<div class="reader-quick-list search-results" id="searchResults"></div>' +
    '</section>' +
  '</dialog>';

// 高亮匹配关键词（已做 HTML 转义）
function highlight(text, terms) {
  const safe = Common.esc(text || '');
  if (!terms.length || !safe) return safe;
  const pattern = terms
    .map(t => Common.esc(t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .filter(Boolean)
    .join('|');
  if (!pattern) return safe;
  return safe.replace(new RegExp('(' + pattern + ')', 'gi'), '<mark class="search-hit">$1</mark>');
}

export function initSearch({ getRecords = () => [], onSelect = null } = {}) {
  let dialog = document.getElementById('searchDialog');
  if (!dialog) {
    document.body.insertAdjacentHTML('beforeend', DIALOG_MARKUP);
    dialog = document.getElementById('searchDialog');
    Common.icons();
  }

  const input = document.getElementById('searchInput');
  const clearBtn = document.getElementById('searchClear');
  const fieldsEl = document.getElementById('searchFields');
  const resultsEl = document.getElementById('searchResults');
  const titleEl = document.getElementById('searchDialogTitle');
  const closeBtn = document.getElementById('searchClose');

  let field = 'all';
  let matches = [];
  let limit = 60;
  let lastTerms = [];

  function allQuotes() {
    return Common.select('quote', getRecords(), { tag: 'all' });
  }

  function renderResults() {
    const query = input.value.trim();
    clearBtn.hidden = !query;

    if (!query) {
      const total = allQuotes().length;
      titleEl.textContent = '搜索摘句 · 共 ' + total + ' 条';
      resultsEl.innerHTML =
        '<div class="search-empty">' +
          '<p>可按任意字词、作者名或作品出处快速定位摘句</p>' +
          '<div class="search-hints">' +
            QUICK_HINTS.map(word => '<button type="button" class="search-hint-chip" data-search-hint="' + Common.esc(word) + '">' + Common.esc(word) + '</button>').join('') +
          '</div>' +
        '</div>';
      return;
    }

    titleEl.textContent = '找到 ' + matches.length + ' 条匹配';
    if (!matches.length) {
      resultsEl.innerHTML = '<div class="search-empty"><p>没有找到与“' + Common.esc(query) + '”相关的摘句，试试换个关键词或切换检索范围。</p></div>';
      return;
    }

    resultsEl.innerHTML =
      matches
        .slice(0, limit)
        .map(item => {
          const author = (item.author || '').trim();
          const source = Common.cleanSource(item.source);
          const meta = author && source ? author + '  ' + source : (author || source || '来路不明');
          return (
            '<button class="reader-quick-item search-result-item" type="button" data-search-id="' + Common.esc(item.id) + '">' +
              '<span>' + highlight(item.content, field === 'all' || field === 'content' ? lastTerms : []) + '</span>' +
              '<small>' + highlight(meta, field === 'all' || field === 'author' || field === 'source' ? lastTerms : []) + '</small>' +
            '</button>'
          );
        })
        .join('') +
      (limit < matches.length
        ? '<button class="load-more" type="button" data-search-more>加载更多（' + limit + ' / ' + matches.length + '）</button>'
        : '');
  }

  function runSearch() {
    const query = input.value.trim();
    lastTerms = query ? query.toLowerCase().split(/\s+/).filter(Boolean) : [];
    limit = 60;

    if (!lastTerms.length) {
      matches = [];
      renderResults();
      return;
    }

    const pool = allQuotes();
    matches = pool.filter(item => {
      const content = (item.content || '').toLowerCase();
      const author = ((item.author || '').trim() || (!Common.cleanSource(item.source) ? '来路不明' : '')).toLowerCase();
      const source = Common.cleanSource(item.source).toLowerCase();
      return lastTerms.every(term => {
        if (field === 'content') return content.includes(term);
        if (field === 'author') return author.includes(term);
        if (field === 'source') return source.includes(term);
        return content.includes(term) || author.includes(term) || source.includes(term);
      });
    });

    renderResults();
    resultsEl.scrollTop = 0;
  }

  function openSearch(initialQuery = '') {
    if (typeof initialQuery === 'string' && initialQuery) {
      input.value = initialQuery;
    }
    openDialog(dialog);
    runSearch();
    requestAnimationFrame(() => {
      input.focus();
      input.select();
    });
  }

  function closeSearch() {
    closeDialog(dialog);
  }

  // 绑定顶栏搜索按钮
  const triggerBtn = document.getElementById('searchToggle');
  if (triggerBtn) triggerBtn.onclick = () => openSearch();

  closeBtn.onclick = closeSearch;
  dialog.addEventListener('cancel', event => { event.preventDefault(); closeSearch(); });
  dialog.onclick = event => { if (event.target === dialog) closeSearch(); };

  input.addEventListener('input', runSearch);
  clearBtn.onclick = () => {
    input.value = '';
    runSearch();
    input.focus();
  };

  fieldsEl.onclick = event => {
    const btn = event.target.closest('[data-search-field]');
    if (!btn) return;
    field = btn.dataset.searchField;
    fieldsEl.querySelectorAll('[data-search-field]').forEach(el => {
      const active = el === btn;
      el.classList.toggle('active', active);
      el.setAttribute('aria-selected', String(active));
    });
    runSearch();
    input.focus();
  };

  resultsEl.onclick = event => {
    const hint = event.target.closest('[data-search-hint]');
    if (hint) {
      input.value = hint.dataset.searchHint;
      runSearch();
      input.focus();
      return;
    }
    if (event.target.closest('[data-search-more]')) {
      limit += 60;
      renderResults();
      return;
    }
    const row = event.target.closest('[data-search-id]');
    if (!row) return;
    const picked = matches.find(item => String(item.id) === row.dataset.searchId);
    closeSearch();
    if (picked) onSelect?.(picked);
  };

  // 全局快捷键：/ 或 Ctrl+K / Cmd+K 呼出搜索
  window.addEventListener('keydown', event => {
    const inInput = !!event.target?.closest?.('input,textarea,select,[contenteditable="true"]');
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      if (dialog.open) closeSearch();
      else openSearch();
      return;
    }
    if (!inInput && !event.ctrlKey && !event.metaKey && !event.altKey && event.key === '/' && !document.querySelector('dialog[open]')) {
      event.preventDefault();
      openSearch();
    }
  });

  return { open: openSearch, close: closeSearch };
}
