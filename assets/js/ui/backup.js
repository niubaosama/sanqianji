/**
 * 完整备份与事务恢复模块（Backup & Recovery）
 * 支持含图片原文件的 JSON 导出、SHA-256 完整性校验、恢复前预览与撤销上次恢复。
 */
import { APP_VERSION, BACKUP_PREF_KEYS, STORAGE_KEYS, SAFE_IMAGE_URL_RE, TYPE_LABELS } from '../core/constants.js?v=0.11.7';
import { esc, merged, toast, errorMessage, isSeedItem } from '../core/common.js?v=0.11.7';
import * as Store from '../core/data-store.js?v=0.11.7';
import { closeDialog } from './shell.js?v=0.11.7';
import { reloadSettings } from './settings.js?v=0.11.7';

const $ = id => document.getElementById(id);

let candidate = null;
let busy = false;
let canUndo = false;
let hasLocalComposer = false;

export function capturePreferences() {
  return Object.fromEntries(BACKUP_PREF_KEYS.map(key => [key, localStorage.getItem(key)]));
}

function applyPreferences(values) {
  BACKUP_PREF_KEYS.forEach(key => {
    if (values[key] == null) localStorage.removeItem(key);
    else localStorage.setItem(key, values[key]);
  });
}

async function encode(value) {
  if (value instanceof Blob) {
    const data = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(',')[1]);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(value);
    });
    return {
      $blob: {
        data,
        type: value.type,
        size: value.size,
        name: value.name || '',
        lastModified: value.lastModified || 0
      }
    };
  }
  if (Array.isArray(value)) {
    const result = [];
    for (const item of value) result.push(await encode(item));
    return result;
  }
  if (value && typeof value === 'object') {
    const result = {};
    for (const [key, item] of Object.entries(value)) result[key] = await encode(item);
    return result;
  }
  return value;
}

function decode(value) {
  if (!value || typeof value !== 'object') return value;
  if (value.$blob) {
    const blob = value.$blob;
    if (
      Object.keys(value).length !== 1 ||
      typeof blob.data !== 'string' ||
      blob.data.length % 4 !== 0 ||
      /[^A-Za-z0-9+/]/.test(blob.data.replace(/={1,2}$/, '')) ||
      !String(blob.type).startsWith('image/')
    ) {
      throw new Error('备份包含无效的图片数据。');
    }
    const bytes = Uint8Array.from(atob(blob.data), c => c.charCodeAt(0));
    if (bytes.length !== blob.size) throw new Error('图片数据长度不一致，恢复已取消。');
    return blob.name
      ? new File([bytes], blob.name, { type: blob.type, lastModified: blob.lastModified })
      : new Blob([bytes], { type: blob.type });
  }
  if (Array.isArray(value)) return value.map(decode);
  const result = {};
  for (const [key, item] of Object.entries(value)) {
    if (['__proto__', 'prototype', 'constructor'].includes(key)) throw new Error('备份包含不支持的字段。');
    result[key] = decode(item);
  }
  return result;
}

async function checksum(payload) {
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), x => x.toString(16).padStart(2, '0')).join('');
}

export function validateBackup(state) {
  if (!state || !Array.isArray(state.records) || !Array.isArray(state.drafts) || !state.preferences || typeof state.preferences !== 'object' || Array.isArray(state.preferences)) {
    throw new Error('这不是完整的三千集备份。');
  }
  if (Object.keys(state.preferences).some(key => !BACKUP_PREF_KEYS.includes(key)) || BACKUP_PREF_KEYS.some(key => state.preferences[key] != null && typeof state.preferences[key] !== 'string')) {
    throw new Error('备份中的设置格式无效。');
  }
  try {
    const settings = state.preferences[STORAGE_KEYS.settings];
    if (settings != null) {
      const parsed = JSON.parse(settings);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error();
    }
    const likes = state.preferences[STORAGE_KEYS.likes];
    if (likes != null) {
      const parsed = JSON.parse(likes);
      if (!Array.isArray(parsed) || parsed.some(id => !['number', 'string'].includes(typeof id))) throw new Error();
    }
    const enumRules = [
      [STORAGE_KEYS.legacyTheme, ['system', 'light', 'dark']],
      [STORAGE_KEYS.browseMode, ['sequence', 'random']],
      [STORAGE_KEYS.browseLayout, ['grid', 'flow']]
    ];
    for (const [key, values] of enumRules) {
      if (state.preferences[key] != null && !values.includes(state.preferences[key])) throw new Error();
    }
  } catch {
    throw new Error('备份中的偏好设置无法读取，未修改任何数据。');
  }

  const ids = new Set();
  for (const item of state.records) {
    if (!item || !['quote', 'image', 'article'].includes(item.type) || !['number', 'string'].includes(typeof item.id) || String(item.id).length === 0 || ids.has(String(item.id))) {
      throw new Error('备份包含无效或重复的内容编号。');
    }
    ids.add(String(item.id));
    if (item.tags != null && (!Array.isArray(item.tags) || item.tags.some(tag => typeof tag !== 'string'))) {
      throw new Error('备份标签格式无效。');
    }
    if (!item.__deleted) {
      if (item.type === 'quote' && (typeof item.content !== 'string' || !item.content.trim())) throw new Error('摘句正文缺失。');
      if (item.type === 'article' && (typeof item.title !== 'string' || typeof item.body !== 'string' || !item.title.trim() || !item.body.trim())) throw new Error('文章标题或正文缺失。');
      if (item.type === 'image' && !(item.imageBlob instanceof Blob) && !SAFE_IMAGE_URL_RE.test(item.imageUrl || '')) throw new Error('图片原文件缺失或地址不受支持。');
    }
  }

  const draftIds = new Set();
  for (const draft of state.drafts) {
    if (!draft || typeof draft.id !== 'string' || !draft.id.startsWith('composer:') || draftIds.has(draft.id) || !draft.values || typeof draft.values !== 'object' || Array.isArray(draft.values) || Object.values(draft.values).some(value => typeof value !== 'string')) {
      throw new Error('备份草稿格式无效。');
    }
    if (draft.imageFile && (!(draft.imageFile instanceof Blob) || !draft.imageFile.type.startsWith('image/'))) {
      throw new Error('草稿图片格式无效。');
    }
    draftIds.add(draft.id);
  }
  return state;
}

export async function createBackup() {
  const data = await Store.snapshot();
  const payload = {
    exportedAt: new Date().toISOString(),
    appVersion: APP_VERSION,
    records: await encode(data.records),
    drafts: await encode(data.drafts),
    preferences: capturePreferences()
  };
  return { format: 'sanqianji-backup', version: 1, sha256: await checksum(payload), payload };
}

export async function parseBackup(text) {
  let file;
  try {
    file = JSON.parse(text);
  } catch {
    throw new Error('文件不是有效 JSON，未修改任何数据。');
  }
  if (file?.format !== 'sanqianji-backup' || file.version !== 1 || !file.payload || typeof file.sha256 !== 'string') {
    throw new Error('不支持此备份格式或版本。');
  }
  if ((await checksum(file.payload)) !== file.sha256) {
    throw new Error('备份校验失败，文件可能已损坏，未修改任何数据。');
  }
  return { ...validateBackup(decode(file.payload)), exportedAt: file.payload.exportedAt };
}

function setStatus(text, error = false) {
  $('backupStatus').textContent = text;
  $('backupStatus').classList.toggle('is-error', error);
}

function setBusy(value) {
  busy = value;
  ['backupExport', 'backupFile', 'backupRestore', 'backupUndo'].forEach(id => {
    $(id).disabled = value || (id === 'backupRestore' && !candidate) || (id === 'backupUndo' && !canUndo);
  });
}

export async function refreshBackup() {
  try {
    const data = await Store.snapshot();
    // 清理历史上非内置的“最近删除”残留记录
    const staleDeleted = data.records.filter(item => item.__deleted && !isSeedItem(item.type, item.id));
    if (staleDeleted.length) {
      await Promise.all(staleDeleted.map(item => Store.remove(item.id)));
    }
    const quoteCount = merged('quote', data.records).length;
    $('dataSummary').textContent = '当前共收录 ' + quoteCount + ' 条摘句';

    canUndo = !!(await Store.getRecovery());
    $('backupUndo').disabled = busy || !canUndo;

    $('draftCount').textContent = data.drafts.length;
    $('draftList').innerHTML = data.drafts.length
      ? data.drafts
          .map(draft => {
            const label = draft.values?.content || draft.values?.articleTitle || draft.values?.caption || '未完成的' + (TYPE_LABELS[draft.values?.type] || '收录');
            return '<div class="deleted-row"><span>' + esc(label) + '</span><button type="button" class="quiet-btn" data-open-draft="' + esc(draft.id) + '">继续</button></div>';
          })
          .join('')
      : '<p class="subtle">暂无未完成草稿。</p>';
  } catch (error) {
    setStatus(errorMessage(error), true);
  }
}

async function preview(state, label) {
  const current = await Store.snapshot();
  candidate = state;
  const overlap = state.records.filter(item => current.records.some(old => String(old.id) === String(item.id))).length;
  const count = type => merged(type, state.records).length;
  $('backupPreview').hidden = false;
  $('backupPreview').textContent =
    label + '：恢复后共 ' + count('quote') + ' 条摘句，包含 ' + state.drafts.length + ' 份草稿。' +
    '当前有 ' + current.records.length + ' 条本地记录，其中 ' + overlap + ' 个编号重合。' +
    '确认后将以此完整备份替换当前收录与设置，恢复前状态会自动保留，可撤销上次恢复。';
  $('backupRestore').disabled = false;
  setStatus('校验通过，请核对恢复预览后确认。');
}

async function restore() {
  if (!candidate || busy) return;
  setBusy(true);
  let oldPreferences;
  let committed = false;
  try {
    oldPreferences = capturePreferences();
    // 先写入偏好，数据库事务失败时再回滚偏好
    applyPreferences(candidate.preferences);
    await Store.replaceAll(candidate.records, candidate.drafts, oldPreferences);
    committed = true;
    candidate = null;
    $('backupPreview').hidden = true;
    $('backupFile').value = '';
    try {
      sessionStorage.removeItem(STORAGE_KEYS.homeState);
    } catch (error) {
      toast(errorMessage(error), true);
    }
    reloadSettings();
    document.dispatchEvent(new CustomEvent('sanqian-restored'));
    setStatus('恢复完成。请打开首页查看；也可撤销上次恢复。');
    toast('完整备份已恢复');
    await refreshBackup();
  } catch (error) {
    if (oldPreferences && !committed) {
      try {
        applyPreferences(oldPreferences);
      } catch {
        setStatus('偏好恢复失败，请保留备份文件并重试。内容事务已保留原状态。', true);
        setBusy(false);
        return;
      }
    }
    setStatus(errorMessage(error), true);
  } finally {
    setBusy(false);
    await refreshBackup();
  }
}

export function initBackup({ hasComposer = false } = {}) {
  hasLocalComposer = hasComposer;
  const dialog = $('settingsDialog');
  if (!dialog) return;

  $('backupExport').onclick = async () => {
    if (busy) return;
    setBusy(true);
    setStatus('正在打包内容和图片原文件，请稍候…');
    try {
      const backup = await createBackup();
      const blob = new Blob([JSON.stringify(backup)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = '三千集_完整备份_' + new Date().toISOString().replace(/[:.]/g, '-') + '.json';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 3000);
      setStatus('完整备份已生成，请确认浏览器下载完成并妥善保存。');
    } catch (error) {
      setStatus(errorMessage(error), true);
    } finally {
      setBusy(false);
      await refreshBackup();
    }
  };

  $('backupFile').onchange = async event => {
    const file = event.target.files[0];
    candidate = null;
    $('backupRestore').disabled = true;
    $('backupPreview').hidden = true;
    if (!file) return;
    setBusy(true);
    setStatus('正在校验备份和图片…');
    try {
      await preview(await parseBackup(await file.text()), file.name);
    } catch (error) {
      setStatus(errorMessage(error), true);
    } finally {
      setBusy(false);
    }
  };

  $('backupRestore').onclick = restore;

  $('backupUndo').onclick = async () => {
    if (busy) return;
    try {
      const recovery = await Store.getRecovery();
      if (!recovery) throw new Error('暂无可撤销的恢复记录。');
      await preview(validateBackup(recovery), '上次恢复前的状态');
    } catch (error) {
      setStatus(errorMessage(error), true);
    }
  };

  $('draftList').onclick = event => {
    const button = event.target.closest('[data-open-draft]');
    if (!button || busy) return;
    if (hasLocalComposer) {
      closeDialog(dialog);
      document.dispatchEvent(new CustomEvent('sanqian-open-draft', { detail: { id: button.dataset.openDraft } }));
    } else {
      location.href = './index.html?draft=' + encodeURIComponent(button.dataset.openDraft);
    }
  };

  document.addEventListener('sanqian-data-change', () => {
    if (dialog.open) refreshBackup();
  });
  dialog.addEventListener('toggle', () => {
    if (dialog.open) refreshBackup();
  });
}
