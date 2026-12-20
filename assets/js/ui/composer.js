/**
 * 摘句收录与编辑表单模块（Composer）
 * 专注摘句录入，支持自动保存草稿、已有标签点选与并发冲突保护。
 */
import { esc, merged, toast, errorMessage, icons } from '../core/common.js?v=0.11.8';
import * as Store from '../core/data-store.js?v=0.11.8';
import { openDialog, closeDialog } from './shell.js?v=0.11.8';
import { syncSelects } from './selects.js?v=0.11.8';

const $ = id => document.getElementById(id);
const FIELD_NAMES = ['content', 'author', 'quoteSource', 'kind', 'quoteTags'];

let dialog;
let form;
let editing = null;
let draftId = 'composer:new';
let dirty = false;
let busy = false;
let timer;
let version = 0;
let savedVersion = 0;
let chain = Promise.resolve();
let callbacks = null;

function values() {
  const result = Object.fromEntries(FIELD_NAMES.map(name => [name, form.elements[name].value]));
  result.type = 'quote';
  return result;
}

function parseTags(value) {
  return [...new Set(String(value || '').split(/[,，;；\n]/).map(x => x.trim()).filter(Boolean))];
}

function setError(text) {
  $('composerError').textContent = text;
  $('composerError').hidden = !text;
}

function renderSuggestions() {
  const current = parseTags(form.elements.quoteTags.value);
  const pool = [...new Set(merged('quote', callbacks.records()).flatMap(item => item.tags))].sort((a, b) =>
    a.localeCompare(b, 'zh-CN')
  );
  $('tagSuggestions').innerHTML = pool
    .map(
      tag =>
        '<button class="tag-choice' + (current.includes(tag) ? ' active' : '') + '" type="button" aria-pressed="' + current.includes(tag) + '" data-choose-tag="' + esc(tag) + '">' + esc(tag) + '</button>'
    )
    .join('');
}

function isMeaningful(v) {
  return !!editing || Boolean(v.content.trim());
}

export async function flushDraft() {
  clearTimeout(timer);
  if (!dirty || busy) return chain;
  const captureVersion = version;
  const data = values();
  const record = { id: draftId, values: data, editing, updatedAt: new Date().toISOString() };
  const write = () => (isMeaningful(data) ? Store.saveDraft(record) : Store.clearDraft(draftId));
  chain = chain.then(write, write);
  try {
    await chain;
    if (version === captureVersion) {
      savedVersion = captureVersion;
      $('draftStatus').textContent = isMeaningful(data) ? '草稿已保存，可稍后继续' : '空草稿已清除';
    }
  } catch (err) {
    $('draftStatus').textContent = '草稿保存失败，输入仍保留';
    setError(errorMessage(err));
    throw err;
  }
}

function markChanged() {
  version++;
  dirty = true;
  $('draftStatus').textContent = '正在保存草稿…';
  setError('');
  clearTimeout(timer);
  timer = setTimeout(() => flushDraft().catch(err => toast(errorMessage(err), true)), 450);
}

export async function openComposer(item = null, explicitDraft = null) {
  if (!callbacks || busy) return;
  try {
    draftId = explicitDraft || (item ? 'composer:quote:' + item.id : 'composer:new');
    const draft = await Store.getDraft(draftId);
    form.reset();
    editing = item
      ? { type: 'quote', id: item.id, seed: callbacks.isSeed('quote', item.id), updatedAt: item.updatedAt || '' }
      : null;
    dirty = false;
    version = 0;
    savedVersion = 0;
    setError('');

    if (draft) {
      editing = draft.editing || null;
      for (const name of FIELD_NAMES) {
        form.elements[name].value = draft.values?.[name] || (name === 'kind' ? 'quote' : '');
      }
      if (editing && !callbacks.find('quote', editing.id)) {
        editing = null;
        $('draftStatus').textContent = '原内容已删除，草稿将另存为新收录';
      } else {
        $('draftStatus').textContent = '已恢复未完成草稿';
      }
      if (editing) {
        const latest = callbacks.find('quote', editing.id);
        if (latest && (latest.updatedAt || '') !== editing.updatedAt) {
          editing = null;
          $('draftStatus').textContent = '原内容已更新，旧草稿将另存为新收录，避免覆盖';
        }
      }
      dirty = true;
    } else {
      $('draftStatus').textContent = '输入后自动保存草稿';
      if (item) {
        form.elements.content.value = item.content || '';
        form.elements.author.value = item.author || '';
        form.elements.quoteSource.value = item.source || '';
        form.elements.kind.value = item.kind || 'quote';
        form.elements.quoteTags.value = Array.isArray(item.tags) ? item.tags.join('，') : '';
      }
    }

    $('composerTitle').textContent = editing ? '编辑摘句' : '收录摘句';
    renderSuggestions();
    syncSelects();
    openDialog(dialog);
    icons();
  } catch (err) {
    toast('暂时无法打开收录：' + errorMessage(err), true);
  }
}

async function close(event) {
  event?.preventDefault();
  if (busy) {
    toast('正在保存，请稍候');
    return;
  }
  try {
    await flushDraft();
  } catch {
    toast('草稿尚未保存，请保留窗口并重试，或明确丢弃草稿。', true);
    return;
  }
  closeDialog(dialog);
}

async function save(event) {
  event.preventDefault();
  if (busy) return;
  busy = true;
  form.inert = true;
  form.setAttribute('aria-busy', 'true');
  $('saveContent').disabled = true;
  $('saveContent').textContent = '保存中…';
  clearTimeout(timer);
  setError('');

  const v = values();
  const now = new Date().toISOString();
  const original = editing ? callbacks.find('quote', editing.id) : null;
  const item = {
    ...(original || {}),
    id: editing?.id ?? 'local-q-' + crypto.randomUUID(),
    type: 'quote',
    createdAt: original?.createdAt || now,
    updatedAt: now
  };

  try {
    if (editing && (!original || (original.updatedAt || '') !== editing.updatedAt)) {
      throw new Error('原内容已在其他页面修改或删除。草稿仍保留，请关闭后重新打开编辑。');
    }
    if (!v.content.trim()) throw new Error('请输入摘句内容。');
    const selected = parseTags(v.quoteTags);
    if (selected.length > 2) throw new Error('摘句最多选择 2 个标签，请减少后再保存。');

    Object.assign(item, {
      content: v.content.trim(),
      author: v.author.trim() || '来自网络',
      source: v.quoteSource.trim(),
      kind: v.kind,
      tags: selected.length ? selected : ['生活'],
      likes: original?.likes || 0
    });

    if (editing?.seed) item.__override = true;
    await chain.catch(() => {});
    await Store.saveContent(item, draftId, editing);
    dirty = false;
    savedVersion = version;
    closeDialog(dialog);
    toast(editing ? '修改已保存' : '已收录');
    editing = null;
    await callbacks.refresh(item);
  } catch (err) {
    setError(errorMessage(err));
    toast(errorMessage(err), true);
  } finally {
    busy = false;
    form.inert = false;
    form.removeAttribute('aria-busy');
    $('saveContent').disabled = false;
    $('saveContent').textContent = '保存';
  }
}

export function initComposer(options) {
  callbacks = options;
  dialog = $('composer');
  form = $('composerForm');
  if (!dialog || !form) return;

  form.addEventListener('input', event => {
    if (busy) return;
    markChanged();
    if (event.target.name === 'quoteTags') renderSuggestions();
  });

  form.addEventListener('change', () => {
    if (!busy) markChanged();
  });

  $('tagSuggestions').onclick = event => {
    const button = event.target.closest('[data-choose-tag]');
    if (!button || busy) return;
    const selected = parseTags(form.elements.quoteTags.value);
    const tag = button.dataset.chooseTag;
    const at = selected.indexOf(tag);
    if (at >= 0) selected.splice(at, 1);
    else if (selected.length < 2) selected.push(tag);
    else {
      setError('最多选择 2 个标签。');
      return;
    }
    form.elements.quoteTags.value = selected.join('，');
    renderSuggestions();
    markChanged();
  };

  $('discardDraft').onclick = async () => {
    if (busy || !confirm('丢弃当前未保存的草稿？已收录的原内容不会改变。')) return;
    clearTimeout(timer);
    busy = true;
    try {
      await chain.catch(() => {});
      await Store.clearDraft(draftId);
      dirty = false;
      savedVersion = version;
      closeDialog(dialog);
      toast('草稿已丢弃');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      busy = false;
    }
  };

  $('closeComposer').onclick = close;
  dialog.addEventListener('cancel', close);
  dialog.onclick = event => { if (event.target === dialog) close(); };
  form.addEventListener('submit', save);

  window.addEventListener('beforeunload', event => {
    if (dialog.open && dirty && version > savedVersion) {
      event.preventDefault();
      event.returnValue = '';
    }
  });
  window.addEventListener('pagehide', () => {
    if (dirty && dialog.open && !busy) flushDraft().catch(err => console.error(err));
  });
  document.addEventListener('sanqian-open-draft', event => openComposer(null, event.detail.id));
}
