(() => {
  const topbar = `
  <header class="topbar" id="topbar">
    <a class="brand" href="./index.html#quote" aria-label="叁仟雧首页">
      <span class="brand-mark" aria-hidden="true">雧</span>
      <span class="brand-name">叁仟雧</span>
    </a>
    <nav class="view-switch" aria-label="内容类型">
      <a class="view-btn" data-nav-view="quote" href="./index.html#quote"><span>摘句</span><small class="view-count" id="quoteStat">0</small></a>
      <a class="view-btn" data-nav-view="image" href="./index.html#image"><span>图集</span><small class="view-count" id="imageStat">0</small></a>
      <a class="view-btn" data-nav-view="article" href="./index.html#article"><span>长文</span><small class="view-count" id="articleStat">0</small></a>
    </nav>
    <div class="top-actions">
      <button class="icon-btn" id="searchToggle" aria-label="搜索" title="搜索"><i data-lucide="search"></i></button>
      <button class="icon-btn" id="themeToggle" aria-label="切换明暗模式" title="切换明暗模式"><i data-lucide="moon"></i></button>
      <button class="icon-btn" id="settingsToggle" aria-label="设置" title="设置"><i data-lucide="settings-2"></i></button>
      <button class="add-btn" id="openComposer"><i data-lucide="plus"></i><span>收录</span></button>
    </div>
  </header>`;

  const settings = `
  <dialog class="settings-dialog" id="settingsDialog">
    <form class="settings-card" method="dialog">
      <header class="settings-head">
        <div><span class="dialog-kicker">设置</span><h2>显示与阅读</h2></div>
        <button class="close-btn" type="button" data-settings-close aria-label="关闭"><i data-lucide="x"></i></button>
      </header>
      <div class="settings-list">
        <label class="setting-row"><span><b>外观</b><small>跟随系统或固定主题</small></span><select data-setting="theme"><option value="system">跟随系统</option><option value="light">浅色</option><option value="dark">深色</option></select></label>
        <label class="setting-row"><span><b>字号</b><small>影响列表与阅读正文</small></span><select data-setting="textSize"><option value="compact">较小</option><option value="standard">标准</option><option value="large">较大</option></select></label>
        <label class="setting-row"><span><b>卡片字重</b><small>只影响摘句卡片正文</small></span><select data-setting="cardWeight"><option value="normal">正常</option><option value="medium">中等</option><option value="bold">加粗</option></select></label>
        <label class="setting-row"><span><b>全站字体</b><small>修改时同步阅读字体</small></span><select data-setting="siteFont"><option value="system">系统默认</option><option value="noto-sans">思源黑体</option><option value="noto-serif">思源宋体</option><option value="wenkai">霞鹜文楷</option><option value="xiaowei">站酷小薇</option><option value="brush">毛笔手写</option></select></label>
        <label class="setting-row"><span><b>阅读字体</b><small>只影响句子与文章正文</small></span><select data-setting="readingFont"><option value="system">系统默认</option><option value="noto-sans">思源黑体</option><option value="noto-serif">思源宋体</option><option value="wenkai">霞鹜文楷</option><option value="xiaowei">站酷小薇</option><option value="brush">毛笔手写</option></select></label>
        <label class="setting-row setting-switch"><span><b>关键词线</b><small>卡片与阅读页的手写标记</small></span><input type="checkbox" data-setting="keywordLine"><i></i></label>
        <label class="setting-row"><span><b>关键词线粗细</b><small>调整手写标记的笔触</small></span><select data-setting="keywordThickness"><option value="thin">细</option><option value="standard">标准</option><option value="bold">粗</option></select></label>
        <label class="setting-row"><span><b>卡片速度</b><small>统一调整车流速度</small></span><select data-setting="cardSpeed"><option value="50">50%</option><option value="75">75%</option><option value="100">100%</option><option value="125">125%</option><option value="150">150%</option></select></label>
        <label class="setting-row"><span><b>动画</b><small>减少位移与氛围动画</small></span><select data-setting="motion"><option value="standard">标准</option><option value="reduced">减少</option></select></label>
        <label class="setting-row setting-switch"><span><b>打字机</b><small>进入句子时逐字显示</small></span><input type="checkbox" data-setting="typewriter"><i></i></label>
        <label class="setting-row"><span><b>打字速度</b><small>只影响打字机效果</small></span><select data-setting="typingSpeed"><option value="slow">慢</option><option value="standard">标准</option><option value="fast">快</option></select></label>
        <label class="setting-row setting-switch"><span><b>编辑模式</b><small>显示编辑与删除操作</small></span><input type="checkbox" data-setting="editMode"><i></i></label>
      </div>
    </form>
  </dialog>`;

  const topMount = document.getElementById('topbarMount');
  if (topMount) topMount.outerHTML = topbar;
  const settingsMount = document.getElementById('settingsMount');
  if (settingsMount) settingsMount.outerHTML = settings;

  // One modal lock for settings, composer and reader quick browse.
  let lockCount = 0;
  function lock(dialog) {
    if (!dialog || dialog.dataset.scrollLocked === '1') return;
    dialog.dataset.scrollLocked = '1';
    lockCount += 1;
    document.documentElement.classList.add('modal-open');
  }
  function unlock(dialog) {
    if (!dialog || dialog.dataset.scrollLocked !== '1') return;
    delete dialog.dataset.scrollLocked;
    lockCount = Math.max(0, lockCount - 1);
    if (!lockCount) document.documentElement.classList.remove('modal-open');
  }
  function bind(dialog) {
    if (!dialog || dialog.dataset.modalLockBound === '1') return;
    dialog.dataset.modalLockBound = '1';
    dialog.addEventListener('close', () => unlock(dialog));
  }
  function open(dialog) {
    if (!dialog) return;
    bind(dialog);
    if (!dialog.open) dialog.showModal();
    lock(dialog);
  }
  function close(dialog) {
    if (dialog?.open) dialog.close();
  }
  window.SANQIAN_DIALOGS = { open, close, lock, unlock };

  let active = document.body.dataset.activeView || 'quote';
  if (document.body.classList.contains('reader-page')) active = new URLSearchParams(location.search).get('type') === 'article' ? 'article' : 'quote';
  document.querySelectorAll('[data-nav-view]').forEach(el => el.classList.toggle('active', el.dataset.navView === active));
})();
