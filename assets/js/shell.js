(() => {
  const fontOptions = [['default','网站默认'],['system','系统默认'],['noto-sans','思源黑体'],['noto-serif','思源宋体'],['wenkai','霞鹜文楷'],['xiaowei','站酷小薇'],['brush','毛笔手写']];
  function select(key, title, help, options) {
    return '<label class="setting-row"><span><b>' + title + '</b><small>' + help + '</small></span><select data-setting="' + key + '">' + options.map(x => '<option value="' + x[0] + '">' + x[1] + '</option>').join('') + '</select></label>';
  }
  function toggle(key, title, help) {
    return '<label class="setting-row setting-switch"><span><b>' + title + '</b><small>' + help + '</small></span><input type="checkbox" data-setting="' + key + '"><i aria-hidden="true"></i></label>';
  }
  document.getElementById('topbarMount').outerHTML =
    '<header class="topbar" id="topbar"><a class="brand" href="./index.html#quote" aria-label="叁仟雧首页"><span class="brand-mark" aria-hidden="true">雧</span><span class="brand-name">叁仟雧</span><small class="brand-version">v0.10.3</small></a>' +
    '<nav class="view-switch" aria-label="内容类型">' + [['quote','摘句'],['image','图集'],['article','长文']].map(x => '<a class="view-btn" data-nav-view="' + x[0] + '" href="./index.html#' + x[0] + '"><span>' + x[1] + '</span><small class="view-count" id="' + x[0] + 'Stat">0</small></a>').join('') + '</nav>' +
    '<div class="top-actions">' +
    '<button class="icon-btn" id="themeToggle" type="button" aria-label="切换明暗模式" title="切换明暗模式"><i data-lucide="moon"></i></button><button class="icon-btn" id="settingsToggle" type="button" aria-label="设置" title="设置"><i data-lucide="settings-2"></i></button>' +
    '<button class="add-btn" id="openComposer" type="button" aria-label="收录内容"><i data-lucide="plus"></i><span>收录</span></button></div><div class="browse-tools" id="browseTools"></div></header>';
  document.getElementById('settingsMount').outerHTML =
    '<dialog class="settings-dialog" id="settingsDialog" aria-labelledby="settingsTitle"><section class="settings-card"><header class="settings-head"><div><span class="dialog-kicker">让阅读更合心意</span><h2 id="settingsTitle">设置</h2></div><button class="close-btn" type="button" data-settings-close aria-label="关闭设置"><i data-lucide="x"></i></button></header>' +
    '<nav class="settings-tabs" role="tablist" aria-label="设置分类">' + [['display','显示与阅读'],['data','内容与备份']].map((x,i) => '<button type="button" role="tab" id="tab-' + x[0] + '" data-settings-tab="' + x[0] + '" aria-controls="panel-' + x[0] + '" aria-selected="' + (i === 0) + '" tabindex="' + (i === 0 ? 0 : -1) + '">' + x[1] + '</button>').join('') + '</nav>' +
    '<div class="settings-list"><section id="panel-display" role="tabpanel" aria-labelledby="tab-display">' +
    '<h3 class="settings-group-title">界面与文字</h3>' +
    select('theme','明暗外观','跟随系统或固定主题',[['system','跟随系统'],['light','浅色'],['dark','深色']]) +
    select('siteFont','全站字体','导航、卡片、阅读页与表单统一使用',fontOptions) +
    select('textSize','全站字号','统一缩放所有文字，保留标题与正文的层级',[['compact','较小 · 90%'],['standard','标准 · 100%'],['large','较大 · 110%']]) +
    select('textWeight','全站字重','网页文字共用同一字重',[['normal','正常'],['medium','中等'],['bold','加粗']]) +
    '<h3 class="settings-group-title">阅读效果</h3>' +
    toggle('keywordLine','关键词线','卡片与阅读页统一显示关键词笔触') +
    select('keywordThickness','标记粗细','调整关键词笔触',[['thin','细'],['standard','标准'],['bold','粗']]) +
    toggle('typewriter','逐字打字','阅读页逐字显示并带光标，可立即显示全文') +
    select('typingSpeed','打字速度','增加逐字节奏与标点停顿',[['slow','慢'],['standard','标准'],['fast','快']]) +
    '<h3 class="settings-group-title">流动与动画</h3>' +
    select('cardSpeed','流动速度','首页按钮可随时暂停',[['50','50%'],['75','75%'],['100','100%'],['125','125%'],['150','150%']]) +
    select('motion','动画','减少动画时静态浏览，并直接显示全文',[['standard','标准'],['reduced','减少']]) +
    '</section>' +
    '<section id="panel-data" role="tabpanel" aria-labelledby="tab-data" hidden>' +
    toggle('editMode','编辑模式','显示编辑与删除操作，删除后可在下方恢复') +
    '<div class="data-section"><h3>完整备份</h3><p id="dataSummary" class="subtle">正在读取内容…</p><p class="subtle">个人收录保存在当前浏览器中。完整备份包含图片原文件、修改与删除记录、草稿、喜欢和设置，可用于迁移到其他地址或浏览器。</p>' +
    '<div class="data-actions"><button class="save-btn" type="button" id="backupExport">导出完整备份</button><label class="file-button">选择备份文件<input type="file" id="backupFile" accept=".json,application/json" aria-label="选择备份文件"></label></div>' +
    '<p id="backupStatus" class="status-line" role="status">恢复前先校验文件并预览，不会直接覆盖内容。</p><p id="backupPreview" class="restore-preview" hidden></p>' +
    '<div class="data-actions"><button class="quiet-btn danger" id="backupRestore" type="button" disabled>确认恢复此备份</button><button class="quiet-btn" id="backupUndo" type="button" disabled>撤销上次恢复</button></div></div>' +
    '<details class="data-section"><summary>未完成草稿 <span id="draftCount">0</span></summary><div id="draftList"></div></details>' +
    '<details class="data-section"><summary>最近删除 <span id="deletedCount">0</span></summary><p class="subtle">点击恢复可找回此版本保留的删除记录；旧版本已彻底删除的本地记录需从备份恢复。</p><div id="deletedList"></div></details>' +
    '</section></div></section></dialog>';
  function syncLock() { document.documentElement.classList.toggle('modal-open', !!document.querySelector('dialog[open]')); }
  function open(dialog) { if (dialog && !dialog.open) dialog.showModal(); syncLock(); return true; }
  function close(dialog) { if (dialog?.open) dialog.close(); syncLock(); return true; }
  document.querySelectorAll('dialog').forEach(dialog => {
    new MutationObserver(syncLock).observe(dialog, { attributes: true, attributeFilter: ['open'] });
    dialog.addEventListener('close', syncLock);
  });
  new ResizeObserver(() => document.documentElement.style.setProperty('--topbar-h',document.getElementById('topbar').getBoundingClientRect().height + 'px')).observe(document.getElementById('topbar'));
  window.SANQIAN_DIALOGS = { open, close };
})();
