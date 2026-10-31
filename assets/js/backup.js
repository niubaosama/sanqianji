(() => {
  const C = window.SANQIAN_CORE, S = window.SANQIAN_STORE;
  const PREFS = ['sanqian-settings-v1', 'sanqian-theme', 'sanqian-reader-likes-v2', 'sanqian-reader-browse-mode-v2', 'sanqian-browse-layout-v1'];
  const $ = id => document.getElementById(id);
  let candidate = null, busy = false, canUndo = false;
  function capturePreferences() { return Object.fromEntries(PREFS.map(key => [key, localStorage.getItem(key)])); }
  function applyPreferences(values) {
    PREFS.forEach(key => values[key] == null ? localStorage.removeItem(key) : localStorage.setItem(key, values[key]));
  }
  async function encode(value) {
    if (value instanceof Blob) {
      const data = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(',')[1]); reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(value);
      });
      return { $blob: { data, type: value.type, size: value.size, name: value.name || '', lastModified: value.lastModified || 0 } };
    }
    if (Array.isArray(value)) { const result = []; for (const item of value) result.push(await encode(item)); return result; }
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
      if (Object.keys(value).length !== 1 || typeof blob.data !== 'string' || (blob.data.length % 4 !== 0 || /[^A-Za-z0-9+/]/.test(blob.data.replace(/={1,2}$/, ''))) || !String(blob.type).startsWith('image/')) throw new Error('备份包含无效的图片数据。');
      const bytes = Uint8Array.from(atob(blob.data), c => c.charCodeAt(0));
      if (bytes.length !== blob.size) throw new Error('图片数据长度不一致，恢复已取消。');
      return blob.name ? new File([bytes], blob.name, { type: blob.type, lastModified: blob.lastModified }) : new Blob([bytes], { type: blob.type });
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
  function validate(state) {
    if (!state || !Array.isArray(state.records) || !Array.isArray(state.drafts) || !state.preferences || typeof state.preferences !== 'object' || Array.isArray(state.preferences)) throw new Error('这不是完整的三千集备份。');
    if (Object.keys(state.preferences).some(key => !PREFS.includes(key)) || PREFS.some(key => state.preferences[key] != null && typeof state.preferences[key] !== 'string')) throw new Error('备份中的设置格式无效。');
    try {
      const settings = state.preferences['sanqian-settings-v1'];
      if (settings != null) { const parsed = JSON.parse(settings); if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error(); }
      const likes = state.preferences['sanqian-reader-likes-v2'];
      if (likes != null) { const parsed = JSON.parse(likes); if (!Array.isArray(parsed) || parsed.some(id => !['number','string'].includes(typeof id))) throw new Error(); }
      for (const [key, values] of [['sanqian-theme',['system','light','dark']],['sanqian-reader-browse-mode-v2',['sequence','random']],['sanqian-browse-layout-v1',['grid','flow']]]) {
        if (state.preferences[key] != null && !values.includes(state.preferences[key])) throw new Error();
      }
    } catch { throw new Error('备份中的偏好设置无法读取，未修改任何数据。'); }
    const ids = new Set();
    for (const item of state.records) {
      if (!item || !['quote', 'image', 'article'].includes(item.type) || !['number', 'string'].includes(typeof item.id) || String(item.id).length === 0 || ids.has(String(item.id))) throw new Error('备份包含无效或重复的内容编号。');
      ids.add(String(item.id));
      if (item.tags != null && (!Array.isArray(item.tags) || item.tags.some(tag => typeof tag !== 'string'))) throw new Error('备份标签格式无效。');
      if (!item.__deleted) {
        if (item.type === 'quote' && (typeof item.content !== 'string' || !item.content.trim())) throw new Error('摘句正文缺失。');
        if (item.type === 'article' && (typeof item.title !== 'string' || typeof item.body !== 'string' || !item.title.trim() || !item.body.trim())) throw new Error('文章标题或正文缺失。');
        if (item.type === 'image' && !(item.imageBlob instanceof Blob) && !/^https?:\/\/|^data:image\//i.test(item.imageUrl || '')) throw new Error('图片原文件缺失或地址不受支持。');
      }
    }
    const draftIds = new Set();
    for (const draft of state.drafts) {
      if (!draft || typeof draft.id !== 'string' || !draft.id.startsWith('composer:') || draftIds.has(draft.id) || !draft.values || typeof draft.values !== 'object' || Array.isArray(draft.values) || Object.values(draft.values).some(value => typeof value !== 'string')) throw new Error('备份草稿格式无效。');
      if (draft.imageFile && (!(draft.imageFile instanceof Blob) || !draft.imageFile.type.startsWith('image/'))) throw new Error('草稿图片格式无效。');
      draftIds.add(draft.id);
    }
    return state;
  }
  async function createBackup() {
    const data = await S.snapshot();
    const payload = { exportedAt: new Date().toISOString(), appVersion: '0.10.0', records: await encode(data.records), drafts: await encode(data.drafts), preferences: capturePreferences() };
    return { format: 'sanqianji-backup', version: 1, sha256: await checksum(payload), payload };
  }
  async function parseBackup(text) {
    let file;
    try { file = JSON.parse(text); } catch { throw new Error('文件不是有效 JSON，未修改任何数据。'); }
    if (file?.format !== 'sanqianji-backup' || file.version !== 1 || !file.payload || typeof file.sha256 !== 'string') throw new Error('不支持此备份格式或版本。');
    if (await checksum(file.payload) !== file.sha256) throw new Error('备份校验失败，文件可能已损坏，未修改任何数据。');
    return { ...validate(decode(file.payload)), exportedAt: file.payload.exportedAt };
  }
  function status(text, error = false) {
    $('backupStatus').textContent = text; $('backupStatus').classList.toggle('is-error', error);
  }
  function setBusy(value) {
    busy = value;
    ['backupExport', 'backupFile', 'backupRestore', 'backupUndo'].forEach(id => { $(id).disabled = value || (id === 'backupRestore' && !candidate) || (id === 'backupUndo' && !canUndo); });
  }
  async function refresh() {
    try {
      const data = await S.snapshot();
      const counts = ['quote', 'image', 'article'].map(type => C.merged(type, data.records).length);
      $('dataSummary').textContent = counts[0] + ' 条摘句 · ' + counts[1] + ' 张图片 · ' + counts[2] + ' 篇长文';
      canUndo = !!(await S.getRecovery()); $('backupUndo').disabled = busy || !canUndo;
      $('draftCount').textContent = data.drafts.length;
      $('draftList').innerHTML = data.drafts.length ? data.drafts.map(draft => '<div class="deleted-row"><span>' + C.esc(draft.values?.content || draft.values?.articleTitle || draft.values?.caption || '未完成的' + ({quote:'摘句',image:'图片',article:'长文'}[draft.values?.type] || '收录')) + '</span><button type="button" class="quiet-btn" data-open-draft="' + C.esc(draft.id) + '">继续</button></div>').join('') : '<p class="subtle">暂无未完成草稿。</p>';
      const deleted = data.records.filter(item => item.__deleted);
      $('deletedCount').textContent = deleted.length;
      $('deletedList').innerHTML = deleted.length ? deleted.map(item => {
        const seed = window.SANQIAN_DATA?.[C.plural(item.type)]?.find(x => String(x.id) === String(item.id));
        const label = item.title || item.content || item.caption || seed?.content || seed?.title || '已删除的内容';
        return '<div class="deleted-row"><span>' + C.esc(label) + '</span><button type="button" class="quiet-btn" data-restore-id="' + C.esc(item.id) + '">恢复</button></div>';
      }).join('') : '<p class="subtle">暂无删除记录。</p>';
    } catch (error) { status(C.errorMessage(error), true); }
  }
  async function preview(state, label) {
    const current = await S.snapshot();
    candidate = state;
    const overlap = state.records.filter(item => current.records.some(old => String(old.id) === String(item.id))).length;
    const count = type => C.merged(type, state.records).length;
    $('backupPreview').hidden = false;
    $('backupPreview').textContent = label + '：恢复后共 ' + count('quote') + ' 条摘句、' + count('image') + ' 张图片、' + count('article') + ' 篇长文；包含 ' + state.records.filter(x => x.__deleted).length + ' 条删除记录及 ' + state.drafts.length + ' 份草稿。当前有 ' + current.records.length + ' 条本地记录，其中 ' + overlap + ' 个编号重合。确认后将以此完整备份替换当前收录与设置，恢复前状态会自动保留，可撤销上次恢复。';
    $('backupRestore').disabled = false; status('校验通过，请核对恢复预览后确认。');
  }
  async function restore() {
    if (!candidate || busy) return;
    setBusy(true);
    let oldPreferences, committed = false;
    try {
      oldPreferences = capturePreferences();
      // 先写入偏好，数据库事务失败时恢复偏好，避免数据库成功后才遇到偏好写入失败。
      applyPreferences(candidate.preferences);
      await S.replaceAll(candidate.records, candidate.drafts, oldPreferences);
      committed = true;
      candidate = null; $('backupPreview').hidden = true; $('backupFile').value = '';
      try { sessionStorage.removeItem('sanqian-home-state-v2'); } catch (error) { C.toast(C.errorMessage(error), true); }
      window.SANQIAN_SETTINGS.reload();
      document.dispatchEvent(new CustomEvent('sanqian-restored'));
      status('恢复完成。请打开首页查看；也可撤销上次恢复。');
      C.toast('完整备份已恢复'); await refresh();
    } catch (error) {
      if (oldPreferences && !committed) {
        try { applyPreferences(oldPreferences); }
        catch { status('偏好恢复失败，请保留备份文件并重试。内容事务已保留原状态。', true); setBusy(false); return; }
      }
      status(C.errorMessage(error), true);
    } finally { setBusy(false); await refresh(); }
  }
  $('backupExport').onclick = async () => {
    if (busy) return;
    setBusy(true); status('正在打包内容和图片原文件，请稍候…');
    try {
      const backup = await createBackup();
      const blob = new Blob([JSON.stringify(backup)], { type: 'application/json' });
      const url = URL.createObjectURL(blob), link = document.createElement('a');
      link.href = url; link.download = '三千集_完整备份_' + new Date().toISOString().replace(/[:.]/g, '-') + '.json';
      link.click(); setTimeout(() => URL.revokeObjectURL(url), 3000);
      status('完整备份已生成，请确认浏览器下载完成并妥善保存。');
    } catch (error) { status(C.errorMessage(error), true); }
    finally { setBusy(false); await refresh(); }
  };
  $('backupFile').onchange = async e => {
    const file = e.target.files[0]; candidate = null; $('backupRestore').disabled = true; $('backupPreview').hidden = true;
    if (!file) return;
    setBusy(true); status('正在校验备份和图片…');
    try { await preview(await parseBackup(await file.text()), file.name); }
    catch (error) { status(C.errorMessage(error), true); }
    finally { setBusy(false); }
  };
  $('backupRestore').onclick = restore;
  $('backupUndo').onclick = async () => {
    if (busy) return;
    try { const recovery = await S.getRecovery(); if (!recovery) throw new Error('暂无可撤销的恢复记录。'); await preview(validate(recovery), '上次恢复前的状态'); }
    catch (error) { status(C.errorMessage(error), true); }
  };
  $('deletedList').onclick = async e => {
    const button = e.target.closest('[data-restore-id]'); if (!button || busy) return;
    button.disabled = true;
    try {
      const item = (await S.getAll()).find(x => String(x.id) === button.dataset.restoreId);
      if (!item) throw new Error('此记录已在其他页面恢复，请重新查看。');
      if (item.__override || !window.SANQIAN_DATA?.[C.plural(item.type)]?.some(x => String(x.id) === String(item.id))) {
        const { __deleted, deletedAt, ...restored } = item; await S.put(restored);
      } else await S.remove(item.id);
      C.toast('已恢复内容'); document.dispatchEvent(new CustomEvent('sanqian-restored')); await refresh();
    } catch (error) { C.toast(C.errorMessage(error), true); button.disabled = false; }
  };
  $('draftList').onclick = e => {
    const button = e.target.closest('[data-open-draft]'); if (!button || busy) return;
    if (window.SANQIAN_COMPOSER) { window.SANQIAN_DIALOGS.close($('settingsDialog')); document.dispatchEvent(new CustomEvent('sanqian-open-draft',{detail:{id:button.dataset.openDraft}})); }
    else location.href = './index.html?draft=' + encodeURIComponent(button.dataset.openDraft);
  };
  document.addEventListener('sanqian-data-change', () => { if ($('settingsDialog').open) refresh(); });
  document.getElementById('settingsDialog').addEventListener('toggle', () => { if ($('settingsDialog').open) refresh(); });
  window.SANQIAN_BACKUP = { createBackup, parseBackup, validate, refresh, capturePreferences };
})();
