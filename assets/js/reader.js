(() => {
  const C = window.SANQIAN_CORE, S = window.SANQIAN_STORE, SETTINGS = window.SANQIAN_SETTINGS, D = window.SANQIAN_DIALOGS;
  const $ = id => document.getElementById(id);
  const params = new URLSearchParams(location.search), type = params.get('type') === 'article' ? 'article' : 'quote';
  let scope = Object.fromEntries(['tag','author','source','order','seed'].filter(key => params.has(key)).map(key => [key,params.get(key)]));
  let records = [], items = [], index = 0, typingTimer, typingCursor = null, typingChars = [], transitioning = false, transitionTimer;
  let wheelTotal = 0, wheelLast = 0, wheelUntil = 0, touch = null, randomTrail = [], quickMatches = [], quickLimit = 60;
  let browseMode = C.readPref('sanqian-reader-browse-mode-v2','sequence') === 'random' ? 'random' : 'sequence';
  const fromHome = !!history.state?.sanqianReaderFromHome || (() => { try { const url = new URL(document.referrer); return url.origin === location.origin && /\/(?:index\.html)?$/.test(url.pathname); } catch { return false; } })();
  const modalOpen = () => !!document.querySelector('dialog[open]');
  function scopeLabel() {
    const labels = []; if (scope.tag && scope.tag !== 'all') labels.push('标签：' + scope.tag);
    if (scope.author) labels.push('作者：' + scope.author); if (scope.source) labels.push('出处：' + scope.source);
    return labels.join(' · ') || (type === 'article' ? '全部长文' : '全部摘句');
  }
  function returnHome() {
    if (fromHome && history.length > 1) { history.back(); return; }
    location.href = './index.html' + (scope.tag ? '?' + new URLSearchParams({tag:scope.tag}) : '') + '#' + type;
  }
  function position() {
    $('readerPosition').textContent = scopeLabel() + ' · ' + (items.length ? index + 1 : 0) + ' / ' + items.length;
    $('prevItem').disabled = items.length <= 1 || (browseMode === 'random' && !randomTrail.length);
    $('nextItem').disabled = $('browseMode').disabled = items.length <= 1;
    $('browseMode').innerHTML = '<span class="dock-mode-glyph"><i data-lucide="' + (browseMode === 'random' ? 'shuffle' : 'list-ordered') + '"></i></span>';
    $('browseMode').setAttribute('aria-label','当前' + (browseMode === 'random' ? '随机浏览' : '顺序浏览') + '，点击切换');
    $('browseMode').title = browseMode === 'random' ? '随机浏览，上一条返回读过的内容' : '顺序浏览，点击切换';
    $('readerHelp').textContent = '滚轮 / ← → 切换 · 长内容先滚动阅读';
    C.icons();
  }
  function syncLike() {
    if (type !== 'quote' || !items[index]) return;
    const liked = C.likes().has(String(items[index].id)); $('readerLike').classList.toggle('liked',liked); $('readerLike').setAttribute('aria-pressed',String(liked));
    $('readerLike').setAttribute('aria-label',liked ? '取消喜欢' : '喜欢'); $('readerLikes').textContent = liked ? '1' : '0';
  }
  function stopTyping() { clearTimeout(typingTimer); typingTimer = null; typingCursor?.classList.remove('is-current'); typingCursor = null; }
  function revealAll() {
    stopTyping(); typingChars.forEach(({span,mark}) => { span.classList.add('is-visible'); mark?.classList.add('is-ready'); });
    $('replayTyping').setAttribute('aria-label','重播打字'); $('replayTyping').title = '重播打字';
  }
  function typeQuote(text) {
    stopTyping(); const target = $('readerTyping'); $('readerAccessibleQuote').textContent = text;
    const config = SETTINGS.get(); typingChars = []; target.replaceChildren();
    if (!config.typewriter || C.reducedMotion() || Array.from(text).length > 600) {
      target.innerHTML = window.SANQIAN_KEYWORDS.toHTML(text,{limit:5}); revealAll(); return;
    }
    for (const part of window.SANQIAN_KEYWORDS.segments(text,{limit:5})) {
      const mark = part.keyword ? document.createElement('mark') : null;
      if (mark) { mark.className = 'keyword-highlight'; mark.dataset.hl = part.style; target.appendChild(mark); }
      const chars = Array.from(part.text);
      chars.forEach((ch,i) => { const span = document.createElement('span'); span.className = 'reader-char'; span.textContent = ch; (mark || target).appendChild(span); typingChars.push({span,ch,mark,last:i === chars.length - 1}); });
    }
    let at = 0;
    const speed = {slow:1.65,standard:1,fast:.55}[config.typingSpeed];
    $('replayTyping').setAttribute('aria-label','立即显示全文'); $('replayTyping').title = '立即显示全文';
    const step = () => {
      if (at >= typingChars.length) { revealAll(); return; }
      const current = typingChars[at++];
      typingCursor?.classList.remove('is-current'); typingCursor = current.span;
      current.span.classList.add('is-visible','is-current'); if (current.last) current.mark?.classList.add('is-ready');
      const delay = /[。！？!?]/.test(current.ch) ? 360 : /[，、；：,;:]/.test(current.ch) ? 180 : 70;
      typingTimer = setTimeout(step,delay * speed);
    };
    typingTimer = setTimeout(step,220);
  }
  function closeQuick() {
    D.close($('readerQuickPanel')); document.querySelectorAll('[data-quick-type]').forEach(button => button.setAttribute('aria-expanded','false'));
  }
  function quickRows() {
    $('readerQuickList').innerHTML = quickMatches.slice(0,quickLimit).map(item => '<button class="reader-quick-item' + (String(item.id) === String(items[index]?.id) ? ' current' : '') + '" type="button" data-quick-id="' + C.esc(item.id) + '"><span>' + C.esc(item.content) + '</span><small>' + C.esc(item.author || '来自网络') + '</small></button>').join('') +
      (quickLimit < quickMatches.length ? '<button class="load-more" type="button" data-quick-more>加载更多（' + quickLimit + ' / ' + quickMatches.length + '）</button>' : '');
  }
  let quickScope;
  function openQuick(button) {
    const kind = button.dataset.quickType, value = button.dataset.quickValue;
    quickScope = {[kind]:value}; quickMatches = C.select('quote',records,quickScope); quickLimit = 60;
    $('readerQuickKind').textContent = {tag:'同标签',author:'同作者',source:'同出处'}[kind];
    $('readerQuickTitle').textContent = value + ' · ' + quickMatches.length + ' 条'; quickRows();
    button.setAttribute('aria-expanded','true'); D.open($('readerQuickPanel')); $('readerQuickList').scrollTop = 0;
  }
  function fill(item) {
    if (!item) return;
    closeQuick(); $('readerEmpty').hidden = true; $('readerDock').hidden = false;
    $('quoteReader').classList.toggle('hidden',type !== 'quote'); $('articleReader').classList.toggle('hidden',type !== 'article'); document.body.classList.toggle('article-mode',type === 'article');
    if (type === 'quote') {
      $('readerAuthor').textContent = item.author || '来自网络'; $('readerAuthor').dataset.quickType = 'author'; $('readerAuthor').dataset.quickValue = item.author || '来自网络';
      const source = /^(网络|来源网络|网络观点)$/.test(item.source || '') ? '' : item.source || '';
      $('readerSourceMeta').textContent = source; $('readerSourceMeta').classList.toggle('hidden',!source); $('readerSourceMeta').dataset.quickType = 'source'; $('readerSourceMeta').dataset.quickValue = source;
      $('readerTags').innerHTML = item.tags.map(tag => '<button class="reader-tag-link" type="button" data-tag-name="' + C.esc(tag) + '" data-quick-type="tag" data-quick-value="' + C.esc(tag) + '" aria-expanded="false">' + C.esc(tag) + '</button>').join('');
      document.documentElement.style.setProperty('--reader-accent',item.kind === 'network' ? '#c97867' : '#6788d6');
      $('quoteReader').classList.toggle('is-long',item.content.length > 82); $('quoteReader').classList.toggle('is-very-long',item.content.length > 210);
      typeQuote(item.content); syncLike(); document.title = item.content.slice(0,18) + ' · 叁仟雧';
    } else {
      stopTyping(); $('articleReaderSource').textContent = item.source || ''; $('articleReaderTitle').textContent = item.title;
      $('articleReaderSummary').textContent = item.summary || ''; $('articleReaderSummary').classList.toggle('hidden',!item.summary);
      $('articleReaderAuthor').textContent = item.author || '来自网络'; $('articleReaderDate').textContent = C.date(item.createdAt);
      $('articleReaderBody').innerHTML = String(item.body).split(/\n\s*\n/).map(p => p.trim()).filter(Boolean).map(p => '<p>' + C.esc(p).replace(/\n/g,'<br>') + '</p>').join('');
      $('articleReaderTags').innerHTML = item.tags.map(tag => '<span>' + C.esc(tag) + '</span>').join(''); document.title = item.title + ' · 叁仟雧';
    }
    history.replaceState({sanqianReaderFromHome:fromHome},'',C.readerUrl(type,item.id,scope));
    position(); scrollTo({top:0,behavior:'instant'});
  }
  function goTo(target) {
    if (transitioning || items.length < 2) return;
    const normalized = (target + items.length) % items.length; if (normalized === index) return;
    transitioning = true; stopTyping();
    const active = $(type === 'quote' ? 'quoteReader' : 'articleReader'); active.classList.add('is-leaving');
    clearTimeout(transitionTimer); transitionTimer = setTimeout(() => { index = normalized; fill(items[index]); active.classList.remove('is-leaving'); transitioning = false; },C.reducedMotion() ? 0 : 120);
  }
  function next() {
    if (transitioning || items.length < 2) return;
    if (browseMode === 'random') { randomTrail.push(index); let target = Math.floor(Math.random() * (items.length - 1)); if (target >= index) target++; goTo(target); }
    else goTo(index + 1);
  }
  function previous() {
    if (transitioning || items.length < 2) return;
    if (browseMode === 'random') { if (randomTrail.length) goTo(randomTrail.pop()); }
    else goTo(index - 1);
  }
  function empty(title,text,retry = false) {
    stopTyping(); $('readerEmpty').hidden = false; $('readerEmptyTitle').textContent = title; $('readerEmptyText').textContent = text; $('readerRetry').hidden = !retry;
    $('quoteReader').classList.add('hidden'); $('articleReader').classList.add('hidden'); $('readerDock').hidden = true; $('readerPosition').textContent = scopeLabel();
  }
  async function load(keepIndex = false) {
    clearTimeout(transitionTimer); transitioning = false;
    document.querySelectorAll('.is-leaving').forEach(el => el.classList.remove('is-leaving'));
    try {
      await C.loadSeedData();
      records = await S.getAll(); items = C.select(type,records,scope); randomTrail = [];
      ['quote','image','article'].forEach(t => $(t + 'Stat').textContent = C.merged(t,records).length);
      const desired = new URLSearchParams(location.search).get('id'), found = items.findIndex(item => String(item.id) === desired);
      if (!items.length) { empty('当前范围暂无内容','可返回浏览，清除筛选或收录新的内容。'); return; }
      if (!keepIndex && desired && found < 0) { empty('这条内容不存在或不在当前范围','内容可能已删除，或不符合当前筛选。返回浏览可以查看现有收录。'); return; }
      index = keepIndex ? Math.min(index,items.length - 1) : found >= 0 ? found : 0; fill(items[index]);
    } catch (err) { empty('暂时无法读取收录','原内容没有删除。' + C.errorMessage(err),true); }
  }
  async function deleteCurrent() {
    if (transitioning || !SETTINGS.get().editMode || !items[index]) return;
    const item = items[index]; if (!confirm('删除这条内容？可以在设置的“最近删除”中恢复。')) return;
    try {
      const seed = window.SANQIAN_DATA[C.plural(type)].some(x => String(x.id) === String(item.id));
      await S.put({...item,type,__deleted:true,...(seed ? {__override:true} : {}),deletedAt:new Date().toISOString()});
      await load(true); C.toast('已移入最近删除');
    } catch (err) { C.toast(C.errorMessage(err),true); }
  }
  function editCurrent() { if (SETTINGS.get().editMode && items[index]) location.href = './index.html?edit=' + encodeURIComponent(type + ':' + items[index].id) + '#' + type; }
  $('readerHome').onclick = e => { e.preventDefault(); returnHome(); };
  document.querySelector('.brand').onclick = $('readerHome').onclick;
  document.querySelectorAll('[data-nav-view]').forEach(link => {
    link.classList.toggle('active',link.dataset.navView === type);
    if (link.dataset.navView === type) { link.setAttribute('aria-current','page'); link.onclick = $('readerHome').onclick; }
  });
  $('themeToggle').onclick = SETTINGS.toggleTheme; $('settingsToggle').onclick = SETTINGS.openDialog;
  $('openComposer').onclick = () => location.href = './index.html?compose=1&type=' + type + '#' + type;
  $('nextItem').onclick = next; $('prevItem').onclick = previous;
  $('browseMode').onclick = () => { try { const nextMode = browseMode === 'random' ? 'sequence' : 'random'; C.writePref('sanqian-reader-browse-mode-v2',nextMode); browseMode = nextMode; randomTrail = []; position(); } catch (err) { C.toast(C.errorMessage(err),true); } };
  $('replayTyping').onclick = () => typingTimer ? revealAll() : items[index] && typeQuote(items[index].content);
  $('readerLike').onclick = () => { if (!items[index]) return; try { C.toggleLike(items[index].id); syncLike(); } catch (err) { C.toast(C.errorMessage(err),true); } };
  $('readerAuthor').onclick = e => openQuick(e.currentTarget); $('readerSourceMeta').onclick = e => openQuick(e.currentTarget);
  $('readerTags').onclick = e => { const button = e.target.closest('[data-quick-type]'); if (button) openQuick(button); };
  $('readerQuickClose').onclick = closeQuick; $('readerQuickPanel').addEventListener('cancel',e => { e.preventDefault(); closeQuick(); });
  $('readerQuickPanel').onclick = e => { if (e.target === $('readerQuickPanel')) closeQuick(); };
  $('readerQuickList').onclick = e => {
    if (e.target.closest('[data-quick-more]')) { quickLimit += 60; quickRows(); return; }
    const button = e.target.closest('[data-quick-id]'); if (!button) return;
    scope = quickScope; items = C.select('quote',records,scope); index = items.findIndex(item => String(item.id) === button.dataset.quickId); randomTrail = []; fill(items[index]);
  };
  $('readerEdit').onclick = $('articleEdit').onclick = editCurrent; $('readerDelete').onclick = $('articleDelete').onclick = deleteCurrent;
  $('readerRetry').onclick = () => load();
  window.addEventListener('keydown',e => {
    if (modalOpen() || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.target.closest('input,textarea,select,[contenteditable="true"]')) return;
    if (e.key === 'Escape') { returnHome(); return; }
    if (getSelection()?.toString()) return;
    if (e.key === 'ArrowRight') { e.preventDefault(); next(); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); previous(); }
  });
  window.addEventListener('wheel',e => {
    if (modalOpen() || $('readerDock').hidden || transitioning || e.ctrlKey || getSelection()?.toString() || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    const delta = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1);
    const atTop = scrollY <= 1, atBottom = scrollY + innerHeight >= document.documentElement.scrollHeight - 2;
    if ((e.deltaY > 0 && !atBottom) || (e.deltaY < 0 && !atTop)) { wheelTotal = 0; return; }
    const now = performance.now(); if (now < wheelUntil) return;
    if (now - wheelLast > 180 || Math.sign(e.deltaY) !== Math.sign(wheelTotal)) wheelTotal = 0;
    wheelLast = now; wheelTotal += delta;
    if (Math.abs(wheelTotal) >= 120) { e.preventDefault(); wheelTotal > 0 ? next() : previous(); wheelTotal = 0; wheelUntil = now + 750; }
  },{passive:false});
  window.addEventListener('touchstart',e => {
    touch = !modalOpen() && !e.target.closest('button,a,input,textarea,select') && e.touches.length === 1 ? {x:e.touches[0].clientX,y:e.touches[0].clientY} : null;
  },{passive:true});
  window.addEventListener('touchend',e => {
    if (!touch || modalOpen() || getSelection()?.toString()) return;
    const dx = e.changedTouches[0].clientX-touch.x,dy=e.changedTouches[0].clientY-touch.y; touch = null;
    if (Math.abs(dx)>70 && Math.abs(dx)>Math.abs(dy)*1.3) dx<0 ? next() : previous();
  },{passive:true});
  document.addEventListener('sanqian-settings-change',e => {
    position();
    if (type === 'quote' && items[index] && ['typewriter','typingSpeed','motion','reload'].includes(e.detail.changed)) typeQuote(items[index].content);
  });
  document.addEventListener('sanqian-data-change',e => { if (e.detail.external && e.detail.kind !== 'draft') load(); });
  document.addEventListener('sanqian-restored',() => { browseMode = C.readPref('sanqian-reader-browse-mode-v2','sequence') === 'random' ? 'random' : 'sequence'; load(); });
  window.addEventListener('storage',e => { if (e.key === 'sanqian-reader-likes-v2') syncLike(); if (e.key === 'sanqian-reader-browse-mode-v2') { browseMode = e.newValue === 'random' ? 'random' : 'sequence'; randomTrail=[]; position(); } });
  window.addEventListener('pagehide',() => { stopTyping(); clearTimeout(transitionTimer); });
  window.addEventListener('pageshow',e => { if (e.persisted) { transitioning=false; load(); } });
  load();
})();
