(() => {
  const C = window.SANQIAN_CORE, S = window.SANQIAN_STORE, D = window.SANQIAN_DIALOGS;
  const dialog = document.getElementById('composer'), form = document.getElementById('composerForm');
  const $ = id => document.getElementById(id);
  let editing = null, draftId = 'composer:new', imageFile = null, previewUrl = null, dirty = false, busy = false;
  let timer, version = 0, savedVersion = 0, chain = Promise.resolve(), callbacks;
  const fieldNames = ['content','author','quoteSource','kind','quoteTags','caption','imageSource','imageTag','articleTitle','articleSummary','articleBody','articleAuthor','articleSource','articleTag'];
  function values() {
    const result = Object.fromEntries(fieldNames.map(name => [name, form.elements[name].value]));
    result.type = form.querySelector('input[name="type"]:checked').value;
    return result;
  }
  function tags(value) { return [...new Set(String(value || '').split(/[,，;；\n]/).map(x => x.trim()).filter(Boolean))]; }
  function type() { return values().type; }
  function error(text) { $('composerError').textContent = text; $('composerError').hidden = !text; }
  function releasePreview() { if (previewUrl) URL.revokeObjectURL(previewUrl); previewUrl = null; $('imagePreview').removeAttribute('src'); }
  function preview() {
    releasePreview();
    const original = editing ? callbacks.find(editing.type, editing.id) : null;
    const blob = imageFile || original?.imageBlob, remote = original?.imageUrl;
    if (blob) { previewUrl = URL.createObjectURL(blob); $('imagePreview').src = previewUrl; }
    else if (/^https?:\/\/|^data:image\//i.test(remote || '')) $('imagePreview').src = remote;
    const visible = !!$('imagePreview').getAttribute('src');
    $('imagePreview').classList.toggle('hidden', !visible); $('uploadPlaceholder').classList.toggle('hidden', visible);
    $('imageFileMeta').textContent = blob ? ((blob.name || '原图片') + ' · ' + (blob.size / 1024 / 1024).toFixed(2) + ' MB · 原文件保留') : '';
  }
  function suggestions() {
    const current = tags(form.elements.quoteTags.value);
    const pools = ['quote','image','article'].map(t => [...new Set(C.merged(t, callbacks.records()).flatMap(item => item.tags))].sort((a,b) => a.localeCompare(b,'zh-CN')));
    $('tagSuggestions').innerHTML = pools[0].map(tag => '<button class="tag-choice' + (current.includes(tag) ? ' active' : '') + '" type="button" aria-pressed="' + current.includes(tag) + '" data-choose-tag="' + C.esc(tag) + '">' + C.esc(tag) + '</button>').join('');
    $('knownImageTags').innerHTML = pools[1].map(tag => '<option value="' + C.esc(tag) + '"></option>').join('');
    $('knownArticleTags').innerHTML = pools[2].map(tag => '<option value="' + C.esc(tag) + '"></option>').join('');
  }
  function syncType() {
    ['quote','image','article'].forEach(t => $(t + 'Fields').classList.toggle('hidden', t !== type()));
    form.querySelectorAll('input[name="type"]').forEach(input => { input.disabled = !!editing && input.value !== editing.type; });
    $('composerTypeSwitch').classList.toggle('is-locked', !!editing);
    $('composerTitle').textContent = (editing ? '编辑' : '收录') + ({quote:'摘句',image:'图片',article:'长文'})[type()];
    suggestions(); window.SANQIAN_SELECTS?.sync();
  }
  function meaningful(v) {
    return !!editing || !!imageFile || ['content','caption','articleTitle','articleSummary','articleBody'].some(key => v[key].trim());
  }
  async function flushDraft() {
    clearTimeout(timer);
    if (!dirty || busy) return chain;
    const captureVersion = version, data = values();
    const record = { id:draftId, values:data, editing, imageFile, updatedAt:new Date().toISOString() };
    const write = () => meaningful(data) ? S.saveDraft(record) : S.clearDraft(draftId);
    chain = chain.then(write, write);
    try {
      await chain;
      if (version === captureVersion) { savedVersion = captureVersion; $('draftStatus').textContent = meaningful(data) ? '草稿已保存，可稍后继续' : '空草稿已清除'; }
    } catch (err) { $('draftStatus').textContent = '草稿保存失败，输入仍保留'; error(C.errorMessage(err)); throw err; }
  }
  function changed() {
    version++; dirty = true; $('draftStatus').textContent = '正在保存草稿…'; error('');
    clearTimeout(timer); timer = setTimeout(() => flushDraft().catch(err => C.toast(C.errorMessage(err), true)), 450);
  }
  async function open(requestedType = 'quote', item = null, explicitDraft = null) {
    if (!callbacks || busy) return;
    try {
      draftId = explicitDraft || (item ? 'composer:' + requestedType + ':' + item.id : 'composer:new');
      const draft = await S.getDraft(draftId);
      form.reset(); editing = item ? {type:requestedType,id:item.id,seed:callbacks.isSeed(requestedType,item.id),updatedAt:item.updatedAt || ''} : null;
      imageFile = null; dirty = false; version = 0; savedVersion = 0; error('');
      if (draft) {
        editing = draft.editing || null; imageFile = draft.imageFile || null;
        for (const name of fieldNames) form.elements[name].value = draft.values[name] || (name === 'kind' ? 'quote' : '');
        requestedType = ['quote','image','article'].includes(draft.values.type) ? draft.values.type : 'quote';
        if (editing && !callbacks.find(editing.type,editing.id)) { editing = null; $('draftStatus').textContent = '原内容已删除，草稿将另存为新收录'; }
        else $('draftStatus').textContent = '已恢复未完成草稿';
        if (editing) {
          const latest = callbacks.find(editing.type,editing.id);
          if (latest && (latest.updatedAt || '') !== editing.updatedAt) {
            editing = null; $('draftStatus').textContent = '原内容已更新，旧草稿将另存为新收录，避免覆盖';
          }
        }
        dirty = true;
      } else {
        $('draftStatus').textContent = '输入后自动保存草稿';
        if (item) {
          const data = item.type || requestedType;
          if (data === 'quote') Object.assign(form.elements.content,{value:item.content || ''});
          const mappings = requestedType === 'quote' ? {author:'author',quoteSource:'source',kind:'kind',quoteTags:'tags'} : requestedType === 'image' ? {caption:'caption',imageSource:'source',imageTag:'tags'} : {articleTitle:'title',articleSummary:'summary',articleBody:'body',articleAuthor:'author',articleSource:'source',articleTag:'tags'};
          for (const [name,key] of Object.entries(mappings)) form.elements[name].value = Array.isArray(item[key]) ? item[key].join('，') : item[key] || (name === 'kind' ? 'quote' : '');
        }
      }
      form.querySelectorAll('input[name="type"]').forEach(input => { input.checked = input.value === requestedType; input.disabled = false; });
      syncType(); preview(); D.open(dialog); C.icons();
    } catch (err) { C.toast('暂时无法打开收录：' + C.errorMessage(err), true); }
  }
  async function close(event) {
    event?.preventDefault();
    if (busy) { C.toast('正在保存，请稍候'); return; }
    try { await flushDraft(); }
    catch { C.toast('草稿尚未保存，请保留窗口并重试，或明确丢弃草稿。', true); return; }
    D.close(dialog); releasePreview();
  }
  async function imageSize(file) {
    try { const bitmap = await createImageBitmap(file); const result = {width:bitmap.width,height:bitmap.height}; bitmap.close(); return result; }
    catch {
      const url = URL.createObjectURL(file);
      try { const image = new Image(); image.src = url; await image.decode(); return {width:image.naturalWidth,height:image.naturalHeight}; }
      finally { URL.revokeObjectURL(url); }
    }
  }
  async function save(event) {
    event.preventDefault(); if (busy) return;
    busy = true; form.inert = true; form.setAttribute('aria-busy','true');
    $('saveContent').disabled = true; $('saveContent').textContent = '保存中…'; clearTimeout(timer); error('');
    const v = values(), recordType = v.type, now = new Date().toISOString();
    const original = editing ? callbacks.find(editing.type, editing.id) : null;
    let item = { ...(original || {}), id:editing?.id ?? ('local-' + recordType[0] + '-' + crypto.randomUUID()), type:recordType, createdAt:original?.createdAt || now, updatedAt:now };
    try {
      if (editing && (!original || (original.updatedAt || '') !== editing.updatedAt)) throw new Error('原内容已在其他页面修改或删除。草稿仍保留，请关闭后重新打开编辑。');
      if (recordType === 'quote') {
        if (!v.content.trim()) throw new Error('请输入摘句内容。');
        const selected = tags(v.quoteTags); if (selected.length > 2) throw new Error('摘句最多选择 2 个标签，请减少后再保存。');
        Object.assign(item, {content:v.content.trim(),author:v.author.trim() || '来自网络',source:v.quoteSource.trim(),kind:v.kind,tags:selected.length ? selected : ['其它'],likes:0});
      } else if (recordType === 'image') {
        if (!imageFile && !original) throw new Error('请选择一张图片。');
        Object.assign(item, {caption:v.caption.trim(),source:v.imageSource.trim(),tags:[v.imageTag.trim() || '其它']});
        if (imageFile) {
          if (!imageFile.type.startsWith('image/')) throw new Error('请选择有效的图片文件。');
          Object.assign(item, await imageSize(imageFile), {imageBlob:imageFile}); delete item.imageUrl;
        }
      } else {
        if (!v.articleTitle.trim() || !v.articleBody.trim()) throw new Error('请填写长文标题和正文。');
        Object.assign(item,{title:v.articleTitle.trim(),body:v.articleBody.trim(),summary:v.articleSummary.trim(),author:v.articleAuthor.trim() || '来自网络',source:v.articleSource.trim(),tags:[v.articleTag.trim() || '其它']});
      }
      if (editing?.seed) item.__override = true;
      await chain.catch(() => {});
      await S.saveContent(item, draftId, editing);
      dirty = false; savedVersion = version; D.close(dialog); releasePreview();
      C.toast(editing ? '修改已保存' : '已收录'); editing = null; imageFile = null;
      await callbacks.refresh(item);
    } catch (err) { error(C.errorMessage(err)); C.toast(C.errorMessage(err), true); }
    finally { busy = false; form.inert = false; form.removeAttribute('aria-busy'); $('saveContent').disabled = false; $('saveContent').textContent = '保存'; }
  }
  form.addEventListener('input', e => { if (busy) return; changed(); if (e.target.name === 'quoteTags') suggestions(); });
  form.addEventListener('change', e => {
    if (busy) return;
    if (e.target.name === 'type') { syncType(); changed(); }
    if (e.target.id === 'imageInput') { imageFile = e.target.files[0] || null; preview(); changed(); }
  });
  $('tagSuggestions').onclick = e => {
    const button = e.target.closest('[data-choose-tag]'); if (!button || busy) return;
    const selected = tags(form.elements.quoteTags.value), tag = button.dataset.chooseTag, at = selected.indexOf(tag);
    if (at >= 0) selected.splice(at,1); else if (selected.length < 2) selected.push(tag); else { error('最多选择 2 个标签。'); return; }
    form.elements.quoteTags.value = selected.join('，'); suggestions(); changed();
  };
  $('discardDraft').onclick = async () => {
    if (busy || !confirm('丢弃当前未保存的草稿？已收录的原内容不会改变。')) return;
    clearTimeout(timer); busy = true;
    try { await chain.catch(() => {}); await S.clearDraft(draftId); dirty = false; savedVersion = version; D.close(dialog); releasePreview(); C.toast('草稿已丢弃'); }
    catch (err) { error(C.errorMessage(err)); }
    finally { busy = false; }
  };
  $('closeComposer').onclick = close; dialog.addEventListener('cancel', close); form.addEventListener('submit', save);
  window.addEventListener('beforeunload', e => { if (dialog.open && dirty && version > savedVersion) { e.preventDefault(); e.returnValue = ''; } });
  window.addEventListener('pagehide', () => { if (dirty && dialog.open && !busy) flushDraft().catch(err => console.error(err)); releasePreview(); });
  window.addEventListener('pageshow', e => { if (e.persisted && dialog.open) preview(); });
  document.addEventListener('sanqian-open-draft', e => open('quote', null, e.detail.id));
  window.SANQIAN_COMPOSER = { open, bind:options => { callbacks = options; }, flushDraft };
})();
