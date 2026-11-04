(() => {
  const C = window.SANQIAN_CORE, S = window.SANQIAN_STORE, SETTINGS = window.SANQIAN_SETTINGS;
  const $ = id => document.getElementById(id), $$ = selector => [...document.querySelectorAll(selector)];
  const HOME_KEY = 'sanqian-home-state-v2';
  const state = {view:'quote',tag:'all',imageTag:'all',articleTag:'all',search:'',records:[],seed:Date.now(),quoteLimit:48,imageLimit:36,articleLimit:24,paused:false,randomized:false,layout:C.readPref('sanqian-browse-layout-v1','flow')};
  const toolbars = {};
  for (const [type,id] of [['quote','quoteView'],['image','imageSection'],['article','articleSection']]) {
    const toolbar = $(id).querySelector('.toolbar'); toolbars[type] = toolbar; $('browseTools').appendChild(toolbar);
  }
  const urls = new Map(); let masonry, resizeTimer, searchTimer, loading = true, deferRefresh = false, homeState;
  try { homeState = history.state?.sanqianHome || JSON.parse(sessionStorage.getItem(HOME_KEY) || 'null'); } catch (err) { console.warn('浏览状态未恢复',err); }
  if (homeState) {
    for (const key of ['view','tag','imageTag','articleTag','search','imageLimit','articleLimit','quoteLimit','paused','randomized']) if (homeState[key] != null) state[key] = homeState[key];
    if (performance.getEntriesByType('navigation')[0]?.type === 'back_forward') state.seed = homeState.seed || state.seed;
  }
  function persistHomeState() {
    const snapshot = {...state,records:undefined,scrollY:scrollY};
    try { sessionStorage.setItem(HOME_KEY,JSON.stringify(snapshot)); history.replaceState({...history.state,sanqianHome:snapshot},'',location.href); }
    catch (err) { C.toast('浏览位置未保存：' + C.errorMessage(err),true); }
  }
  const tagKey = type => type === 'quote' ? 'tag' : type + 'Tag';
  const scope = type => ({q:state.search,tag:state[tagKey(type)]});
  function pool(type, includeTag = true) { return C.select(type,state.records,{q:state.search,tag:includeTag ? state[tagKey(type)] : 'all'}); }
  function isStatic() { return state.layout === 'grid' || C.reducedMotion(); }
  function readingScope(type) { return type === 'quote' && (!isStatic() || state.randomized) ? {...scope(type),order:'shuffle',seed:String(state.seed)} : scope(type); }
  function isSeed(type,id) { return (window.SANQIAN_DATA[C.plural(type)] || []).some(item => String(item.id) === String(id)); }
  function find(type,id) { return C.merged(type,state.records).find(item => String(item.id) === String(id)); }
  function itemActions(type,id) {
    return '<div class="item-actions"><button type="button" data-action="edit" data-type="' + type + '" data-id="' + C.esc(id) + '" aria-label="编辑"><i data-lucide="pencil"></i></button><button class="danger" type="button" data-action="delete" data-type="' + type + '" data-id="' + C.esc(id) + '" aria-label="删除"><i data-lucide="trash-2"></i></button></div>';
  }
  function quoteCard(item,index) {
    const liked = C.likes().has(String(item.id)), color = item.kind === 'network' ? '#c97867' : '#6788d6';
    const width = innerWidth < 640 ? 304 : String(item.content).length > 75 ? 468 : 378 + index % 3 * 18;
    const source = /^(网络|来源网络|网络观点)$/.test(item.source || '') ? '' : item.source || '';
    const href = C.esc(C.readerUrl('quote',item.id,readingScope('quote')));
    return '<article class="flow-card" data-reader-url="' + href + '" style="--card-width:' + width + 'px;--kind:' + color + '"><div class="flow-card-link">' +
      '<div class="flow-card-top"><div class="flow-tags">' + item.tags.slice(0,2).map(tag => '<span data-tag-name="' + C.esc(tag) + '">' + C.esc(tag) + '</span>').join('') + '</div><span class="flow-source" title="' + C.esc(source) + '">' + C.esc(source) + '</span></div>' +
      '<blockquote>' + window.SANQIAN_KEYWORDS.toHTML(item.content,{limit:3}) + '</blockquote></div><div class="flow-card-bottom"><div class="card-utilities"><button class="flow-likes' + (liked ? ' liked' : '') + '" type="button" data-like-id="' + C.esc(item.id) + '" aria-pressed="' + liked + '" aria-label="' + (liked ? '取消喜欢' : '喜欢') + '"><i data-lucide="heart"></i><span>' + (liked ? '1' : '0') + '</span></button><button class="card-copy" type="button" data-copy-id="' + C.esc(item.id) + '" aria-label="复制摘句" title="复制完整摘句"><i data-lucide="copy"></i></button></div><a class="card-read" href="' + href + '" aria-label="阅读全文：' + C.esc(item.content) + '"><strong>' + C.esc(item.author || '来自网络') + '</strong><i data-lucide="arrow-up-right"></i></a></div>' + itemActions('quote',item.id) + '</article>';
  }

  function empty(type) {
    const active = !!state.search.trim() || state[tagKey(type)] !== 'all';
    const noun = {quote:'摘句',image:'图片',article:'长文'}[type];
    return '<div class="empty-content"><i data-lucide="' + (active ? 'search-x' : type === 'image' ? 'images' : 'notebook-pen') + '"></i><h2>' + (active ? '没有找到匹配内容' : '收录你的第一' + (type === 'image' ? '张图片' : type === 'article' ? '篇长文' : '条摘句')) + '</h2><p>' + (active ? '换个关键词，或清除筛选重新看看。' : '把值得留下的片刻，慢慢收集在这里。') + '</p><button class="quiet-btn" type="button" ' + (active ? 'data-clear-filters' : 'data-open-composer="' + type + '"') + '>' + (active ? '清除筛选' : '开始收录') + '</button></div>';
  }
  function setupMotion() {
    if (isStatic() || state.view !== 'quote') return;
    $$('.traffic-lane').forEach((lane,laneIndex) => {
      const track = lane.querySelector('.lane-track'), set = track.querySelector('.lane-set');
      const progress = track.getAnimations()[0]?.effect.getComputedTiming().progress || 0;
      track.querySelectorAll('[aria-hidden="true"]').forEach(el => { if (el.classList.contains('lane-set')) el.remove(); });
      set.querySelectorAll('[data-flow-repeat]').forEach(el => el.remove());
      const initialWidth = set.getBoundingClientRect().width;
      if (!initialWidth) return;
      const originals = [...set.children], repeats = Math.max(1,Math.ceil((innerWidth + 480) / initialWidth));
      for (let round = 1; round < repeats; round++) for (const card of originals) {
        const repeat = card.cloneNode(true); repeat.dataset.flowRepeat = 'true'; repeat.setAttribute('aria-hidden','true');
        repeat.querySelectorAll('a,button').forEach(el => el.tabIndex = -1); set.appendChild(repeat);
      }
      const width = set.getBoundingClientRect().width;
      const clone = set.cloneNode(true); clone.setAttribute('aria-hidden','true');
      clone.querySelectorAll('a,button').forEach(el => el.tabIndex = -1); track.appendChild(clone);
      const speed = (innerWidth < 700 ? 22 : 28) * Number(SETTINGS.get().cardSpeed) / 100;
      const duration = Math.max(28,width / speed) + laneIndex * 3;
      track.style.setProperty('--distance',width + 'px'); track.style.setProperty('--duration',duration + 's'); track.style.setProperty('--delay',(-progress * duration) + 's');
    });
  }
  function renderTraffic() {
    const all = C.select('quote',state.records,readingScope('quote')), staticView = isStatic();
    const limit = staticView ? state.quoteLimit : innerWidth < 640 ? 22 : innerWidth < 1000 ? 34 : 48;
    const shown = all.slice(0,limit), root = $('trafficStage');
    $('pauseFlow').hidden = staticView || !all.length; $('shuffleButton').hidden = all.length < 2;
    $('toggleLayout').disabled = C.reducedMotion();
    $('toggleLayout').setAttribute('aria-label',staticView ? '切换到流动浏览' : '切换到静态浏览');
    $('toggleLayout').innerHTML = '<i data-lucide="' + (staticView ? 'waves' : 'layout-grid') + '"></i><span>' + ($('toggleLayout').disabled ? '静态浏览' : staticView ? '流动浏览' : '静态浏览') + '</span>';
    $('toggleLayout').title = $('toggleLayout').disabled ? '减少动画时使用静态浏览' : '';
    $('quoteMoreWrap').hidden = !staticView || shown.length >= all.length;
    root.className = 'traffic-stage' + (staticView ? ' quote-grid' : '') + (!all.length ? ' empty' : '');
    if (!all.length) { root.innerHTML = empty('quote'); return; }
    if (staticView) { root.classList.add('quote-grid'); root.innerHTML = shown.map(quoteCard).join(''); return; }
    const count = innerWidth < 640 ? Math.min(2,Math.ceil(shown.length / 4)) : Math.min(3,Math.ceil(shown.length / 4));
    const lanes = Array.from({length:Math.max(1,count)},() => []);
    shown.forEach((item,index) => lanes[index % lanes.length].push(item));
    root.innerHTML = lanes.map((items,index) => '<div class="traffic-lane" data-direction="' + (index % 2 ? 'right' : 'left') + '"><div class="lane-track"><div class="lane-set">' + items.map(quoteCard).join('') + '</div></div></div>').join('');
    requestAnimationFrame(setupMotion);
  }
  function revokeImages() { urls.forEach(url => URL.revokeObjectURL(url)); urls.clear(); }
  function imageSrc(item) {
    if (item.imageBlob instanceof Blob) { if (!urls.has(item.id)) urls.set(item.id,URL.createObjectURL(item.imageBlob)); return urls.get(item.id); }
    return /^https?:\/\/|^data:image\//i.test(item.imageUrl || '') ? item.imageUrl : '';
  }
  function layoutImages() {
    masonry?.destroy(); masonry = null;
    const grid = $('imageGrid'); grid.classList.toggle('is-masonry',!!window.Masonry);
    if (!window.Masonry || !grid.children.length) return;
    masonry = new window.Masonry(grid,{itemSelector:'.image-card-wrap',columnWidth:'.image-sizer',gutter:innerWidth <= 700 ? 10 : 16,percentPosition:true,transitionDuration:0});
  }
  function renderImages() {
    const items = pool('image'), shown = items.slice(0,state.imageLimit);
    $('imageEmpty').classList.toggle('hidden',!!items.length); $('imageEmpty').innerHTML = empty('image');
    $('imageMoreWrap').classList.toggle('hidden',shown.length >= items.length);
    $('imageGrid').innerHTML = '<div class="image-sizer" aria-hidden="true"></div>' + shown.map(item => {
      const width = Math.max(1,Number(item.width) || 1600),height = Math.max(1,Number(item.height) || 1200),src = imageSrc(item);
      return '<article class="image-card-wrap"><a class="image-card-link" href="' + C.esc(src) + '" style="--image-ratio:' + Math.max(.7,Math.min(1.65,width / height)) + '" data-pswp-width="' + width + '" data-pswp-height="' + height + '" data-caption="' + C.esc(item.caption || '') + '" data-source="' + C.esc(item.source || '') + '" target="_blank" rel="noopener"><img src="' + C.esc(src) + '" alt="' + C.esc(item.caption || '收录图片') + '" width="' + width + '" height="' + height + '" loading="lazy"><span class="image-failure" hidden>图片加载失败，原记录仍保留</span><div class="image-card-overlay"><p>' + C.esc(item.caption || '无题') + '</p><small>' + C.esc(item.source || '') + '</small></div>' + (height > width * 1.55 ? '<span class="image-long-badge">长图</span>' : '') + '</a>' + itemActions('image',item.id) + '</article>';
    }).join('');
    layoutImages();
    $('imageGrid').querySelectorAll('img').forEach(img => {
      img.onload = () => masonry?.layout();
      img.onerror = () => { img.hidden = true; img.parentElement.querySelector('.image-failure').hidden = false; };
      if (img.complete && !img.naturalWidth) img.onerror();
    });
  }
  function renderArticles() {
    const items = pool('article'), shown = items.slice(0,state.articleLimit);
    $('articleEmpty').classList.toggle('hidden',!!items.length); $('articleEmpty').innerHTML = empty('article');
    $('articleMoreWrap').classList.toggle('hidden',shown.length >= items.length);
    $('articleGrid').innerHTML = shown.map(item => '<article class="article-card"><a class="article-card-link" href="' + C.esc(C.readerUrl('article',item.id,scope('article'))) + '"><div><h3>' + C.esc(item.title) + '</h3><p>' + C.esc(item.summary || item.body.slice(0,150)) + '</p></div><div class="article-meta"><strong>' + C.esc(item.author || '来自网络') + '</strong><span>' + C.esc(item.source || '') + '</span><span>' + C.date(item.createdAt) + '</span></div></a>' + itemActions('article',item.id) + '</article>').join('');
  }
  function renderTags(type) {
    const root = $(type === 'quote' ? 'quoteTags' : type === 'image' ? 'imageTags' : 'articleTags'), key = tagKey(type), items = pool(type,false);
    const focused = root.contains(document.activeElement) ? document.activeElement.dataset.tag : null;
    const counts = new Map(); items.forEach(item => item.tags.forEach(tag => counts.set(tag,(counts.get(tag) || 0) + 1)));
    const entries = [...counts].sort((a,b) => b[1]-a[1] || a[0].localeCompare(b[0],'zh-CN'));
    root.innerHTML = [['all',items.length],...entries].map(([tag,count]) => '<button class="filter-chip' + (state[key] === tag ? ' active' : '') + '" type="button" data-tag="' + C.esc(tag) + '" aria-pressed="' + (state[key] === tag) + '"><span>' + C.esc(tag === 'all' ? '全部' : tag) + '</span><small>' + count + '</small></button>').join('');
    if (state[key] !== 'all' && !counts.has(state[key])) {
      root.insertAdjacentHTML('beforeend','<button class="filter-chip active" type="button" data-tag="' + C.esc(state[key]) + '" aria-pressed="true">' + C.esc(state[key]) + ' <small>0</small></button>');
    }
    if (focused) [...root.querySelectorAll('button')].find(button => button.dataset.tag === focused)?.focus({preventScroll:true});
  }
  function render() {
    ['quote','image','article'].forEach(type => { $(type + 'Stat').textContent = C.merged(type,state.records).length; renderTags(type); });
    if (state.view === 'quote') renderTraffic(); else if (state.view === 'image') renderImages(); else renderArticles();
    document.body.dataset.flowPaused = String(state.paused);
    $('pauseFlow').setAttribute('aria-pressed',String(state.paused));
    $('pauseFlow').innerHTML = '<i data-lucide="' + (state.paused ? 'play' : 'pause') + '"></i><span>' + (state.paused ? '继续' : '暂停') + '</span>';
    $('pauseFlow').setAttribute('aria-label',state.paused ? '继续流动' : '暂停流动'); C.icons();
  }
  function setView(type,pushHash = true) {
    state.view = ['quote','image','article'].includes(type) ? type : 'quote'; document.body.dataset.activeView = state.view;
    ['quote','image','article'].forEach(t => $(t === 'quote' ? 'quoteView' : t === 'image' ? 'imageSection' : 'articleSection').classList.toggle('hidden',t !== state.view));
    Object.entries(toolbars).forEach(([key,toolbar]) => { toolbar.hidden = key !== state.view; });
    $$('[data-nav-view]').forEach(link => { link.classList.toggle('active',link.dataset.navView === state.view); if (link.dataset.navView === state.view) link.setAttribute('aria-current','page'); else link.removeAttribute('aria-current'); });
    if (pushHash) history.replaceState(history.state,'','#' + state.view); render();
  }
  async function reload() {
    try {
      const records = await S.getAll();
      state.records = records; $('storageError').hidden = true; revokeImages(); setView(state.view,false); loading = false;
    } catch (err) {
      $('storageError').hidden = false; $('storageErrorText').textContent = '读取失败，原内容没有删除。' + C.errorMessage(err); loading = true;
      throw err;
    }
  }
  function clearFilters() { state.search = ''; state[tagKey(state.view)] = 'all'; $('searchInput').value = ''; state.quoteLimit = 48; render(); }
  function showSearch(open) { $('searchPanel').hidden = !open; $('searchToggle').setAttribute('aria-expanded',String(open)); if (open) $('searchInput').focus(); }
  async function deleteItem(type,id) {
    if (!SETTINGS.get().editMode) return;
    const item = find(type,id); if (!item || !confirm('删除这' + ({quote:'条摘句',image:'张图片',article:'篇长文'})[type] + '？可以在设置的“最近删除”中恢复。')) return;
    try { await S.put({...item,type,__deleted:true,...(isSeed(type,id) ? {__override:true} : {}),deletedAt:new Date().toISOString()}); await reload(); C.toast('已移入最近删除'); }
    catch (err) { C.toast(C.errorMessage(err),true); }
  }
  window.SANQIAN_COMPOSER.bind({records:() => state.records,find,isSeed,refresh:async item => { state.view = item.type; state.search = ''; state[tagKey(item.type)] = 'all'; $('searchInput').value = ''; await reload(); history.replaceState(history.state,'','#' + state.view); }});
  $$('[data-nav-view]').forEach(link => link.onclick = e => { if (e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); setView(link.dataset.navView); });
  $('searchToggle').onclick = () => showSearch($('searchPanel').hidden);
  $('clearSearch').onclick = clearFilters;
  $('searchInput').oninput = e => { state.search = e.target.value; clearTimeout(searchTimer); state.quoteLimit = 48; searchTimer = setTimeout(render,80); };
  $('searchInput').onkeydown = e => { if (e.key === 'Escape') { showSearch(false); $('searchToggle').focus(); } };
  document.addEventListener('pointerdown',e => { if (!$('searchPanel').hidden && !e.target.closest('#searchPanel,#searchToggle')) showSearch(false); });
  $('themeToggle').onclick = SETTINGS.toggleTheme; $('settingsToggle').onclick = SETTINGS.openDialog;
  $('openComposer').onclick = () => { if (!loading) window.SANQIAN_COMPOSER.open(state.view); else C.toast('请先成功读取本地内容。',true); };
  ['quote','image','article'].forEach(type => {
    $(type === 'quote' ? 'quoteTags' : type + 'Tags').onclick = e => { const button = e.target.closest('[data-tag]'); if (button) { state[tagKey(type)] = button.dataset.tag; state.quoteLimit = 48; state.imageLimit = 36; state.articleLimit = 24; render(); } };
  });
  $('shuffleButton').onclick = () => { state.seed = Date.now(); state.randomized = true; state.quoteLimit = 48; renderTraffic(); C.icons(); };
  $('pauseFlow').onclick = () => { state.paused = !state.paused; document.body.dataset.flowPaused = String(state.paused); $('pauseFlow').setAttribute('aria-pressed',String(state.paused)); $('pauseFlow').setAttribute('aria-label',state.paused ? '继续流动' : '暂停流动'); $('pauseFlow').innerHTML = '<i data-lucide="' + (state.paused ? 'play' : 'pause') + '"></i><span>' + (state.paused ? '继续' : '暂停') + '</span>'; C.icons(); };
  $('toggleLayout').onclick = () => { try { const value = state.layout === 'grid' ? 'flow' : 'grid'; C.writePref('sanqian-browse-layout-v1',value); state.layout = value; render(); } catch (err) { C.toast(C.errorMessage(err),true); } };
  $('quoteMore').onclick = () => { state.quoteLimit += 48; renderTraffic(); C.icons(); };
  $('imageMore').onclick = () => { state.imageLimit += 36; renderImages(); C.icons(); };
  $('articleMore').onclick = () => { state.articleLimit += 24; renderArticles(); C.icons(); };
  $('retryLoad').onclick = () => reload().catch(err => C.toast(C.errorMessage(err),true));
  document.addEventListener('click',e => {
    const reader = e.target.closest('a[href*="reader.html"]');
    if (reader) { if (getSelection()?.toString()) { e.preventDefault(); return; } persistHomeState(); }
    const copy = e.target.closest('[data-copy-id]');
    if (copy) {
      const item = find('quote',copy.dataset.copyId);
      if (item) Promise.resolve().then(() => navigator.clipboard.writeText(item.content)).then(() => C.toast('摘句已复制'),err => C.toast('复制未完成：' + C.errorMessage(err),true));
      return;
    }
    const card = e.target.closest('[data-reader-url]');
    if (card && !e.target.closest('button,a,blockquote') && !getSelection()?.toString()) { persistHomeState(); location.href = card.dataset.readerUrl; return; }
    const like = e.target.closest('[data-like-id]');
    if (like) {
      try { const liked = C.toggleLike(like.dataset.likeId); $$('[data-like-id]').filter(button => button.dataset.likeId === like.dataset.likeId).forEach(button => { button.classList.toggle('liked',liked); button.setAttribute('aria-pressed',String(liked)); button.setAttribute('aria-label',liked ? '取消喜欢' : '喜欢'); button.querySelector('span').textContent = liked ? '1' : '0'; }); }
      catch (err) { C.toast(C.errorMessage(err),true); } return;
    }
    if (e.target.closest('[data-clear-filters]')) clearFilters();
    const compose = e.target.closest('[data-open-composer]'); if (compose && !loading) window.SANQIAN_COMPOSER.open(compose.dataset.openComposer);
    const action = e.target.closest('[data-action]'); if (!action || !SETTINGS.get().editMode || loading) return;
    if (action.dataset.action === 'edit') window.SANQIAN_COMPOSER.open(action.dataset.type,find(action.dataset.type,action.dataset.id)); else deleteItem(action.dataset.type,action.dataset.id);
  });
  document.addEventListener('sanqian-settings-change',e => {
    if (e.detail.changed === 'motion' || e.detail.changed === 'reload') render();
    else if (['textSize','cardTextSize','siteFont','readingFont','cardWeight','cardSpeed'].includes(e.detail.changed)) requestAnimationFrame(setupMotion);
  });
  document.addEventListener('sanqian-data-change',e => {
    if (!e.detail.external || e.detail.kind === 'draft') return;
    if (document.body.classList.contains('lightbox-open')) { deferRefresh = true; return; }
    reload().catch(err => C.toast(C.errorMessage(err),true));
  });
  document.addEventListener('sanqian-restored',() => { state.layout = C.readPref('sanqian-browse-layout-v1','flow'); reload().catch(err => C.toast(C.errorMessage(err),true)); });
  document.addEventListener('sanqian-gallery-close',() => { if (deferRefresh) { deferRefresh = false; reload().catch(err => C.toast(C.errorMessage(err),true)); } });
  window.addEventListener('storage',e => { if (e.key === 'sanqian-reader-likes-v2') { $$('[data-like-id]').forEach(button => { const liked = C.likes().has(button.dataset.likeId); button.setAttribute('aria-pressed',String(liked)); button.classList.toggle('liked',liked); button.querySelector('span').textContent = liked ? '1' : '0'; }); } if (e.key === 'sanqian-browse-layout-v1') { state.layout = e.newValue || 'flow'; render(); } });
  window.addEventListener('resize',() => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => { if (state.view === 'quote') renderTraffic(); else if (state.view === 'image') layoutImages(); C.icons(); },160); });
  document.addEventListener('selectionchange',() => { const selection = getSelection(); document.body.dataset.flowSelecting = String(!!selection?.toString() && !!selection.anchorNode?.parentElement?.closest('#trafficStage')); });
  document.addEventListener('visibilitychange',() => { document.body.dataset.pageHidden = String(document.hidden); });
  window.addEventListener('pagehide',() => { persistHomeState(); revokeImages(); });
  window.addEventListener('pageshow',e => { if (e.persisted) reload().catch(err => C.toast(C.errorMessage(err),true)); });
  (async () => {
    $('trafficStage').innerHTML = '<p class="subtle">正在读取你的收录…</p>';
    try {
      const records = await S.getAll(); state.records = records; loading = false;
      const params = new URLSearchParams(location.search); if (params.has('q')) state.search = params.get('q');
      if (params.has('tag')) state[tagKey(location.hash.slice(1) || state.view)] = params.get('tag');
      $('searchInput').value = state.search;
      setView(location.hash.slice(1) || state.view,false);
      if (params.get('search') === '1') showSearch(true);
      if (params.get('compose') === '1') await window.SANQIAN_COMPOSER.open(params.get('type') || state.view);
      if (params.has('draft')) await window.SANQIAN_COMPOSER.open(state.view,null,params.get('draft'));
      const edit = params.get('edit');
      if (edit && SETTINGS.get().editMode) { const at = edit.indexOf(':'),type = edit.slice(0,at),item = find(type,edit.slice(at+1)); if (item) await window.SANQIAN_COMPOSER.open(type,item); }
      if (homeState?.scrollY) requestAnimationFrame(() => scrollTo(0,homeState.scrollY));
      // 消费一次性的收录/编辑入口，刷新时继续通过草稿恢复，避免反复弹窗。
      if (params.has('compose') || params.has('edit') || params.has('draft')) history.replaceState(history.state,'','./index.html#' + state.view);
    } catch (err) { $('storageError').hidden = false; $('storageErrorText').textContent = '无法读取个人收录，原数据没有删除。' + C.errorMessage(err); $('trafficStage').textContent = ''; loading = true; }
  })();
})();
