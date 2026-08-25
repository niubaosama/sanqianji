(() => {
  const topbar = `
  <header class="topbar" id="topbar">
    <a class="brand" href="./index.html#quote" aria-label="叁仟雧首页">
      <span class="brand-mark" aria-hidden="true">雧</span>
      <span class="brand-name">叁仟雧</span>
    </a>
    <nav class="view-switch" aria-label="内容类型">
      <a class="view-btn" data-nav-view="quote" href="./index.html#quote">摘句</a>
      <a class="view-btn" data-nav-view="image" href="./index.html#image">图集</a>
      <a class="view-btn" data-nav-view="article" href="./index.html#article">长文</a>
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
        <label class="setting-row"><span><b>全站字体</b><small>导航、标签、按钮与说明文字</small></span><select data-setting="siteFont"><option value="system">系统默认</option><option value="noto-sans">思源黑体</option><option value="noto-serif">思源宋体</option><option value="wenkai">霞鹜文楷</option><option value="xiaowei">站酷小薇</option><option value="brush">毛笔手写</option></select></label>
        <label class="setting-row"><span><b>阅读字体</b><small>句子与文章正文</small></span><select data-setting="readingFont"><option value="system">系统默认</option><option value="noto-sans">思源黑体</option><option value="noto-serif">思源宋体</option><option value="wenkai">霞鹜文楷</option><option value="xiaowei">站酷小薇</option><option value="brush">毛笔手写</option></select></label>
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

  let active = document.body.dataset.activeView || 'quote';
  if (document.body.classList.contains('reader-page')) active = new URLSearchParams(location.search).get('type') === 'article' ? 'article' : 'quote';
  document.querySelectorAll('[data-nav-view]').forEach(el => el.classList.toggle('active', el.dataset.navView === active));
})();
