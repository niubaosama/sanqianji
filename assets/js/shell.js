(() => {
  const fontOptions = [['default','网站默认'],['system','系统默认'],['noto-sans','思源黑体'],['noto-serif','思源宋体'],['wenkai','霞鹜文楷'],['xiaowei','站酷小薇'],['brush','毛笔手写']];
  function select(key, title, help, options) {
    return '<label class="setting-row"><span><b>' + title + '</b><small>' + help + '</small></span><select data-setting="' + key + '">' + options.map(x => '<option value="' + x[0] + '">' + x[1] + '</option>').join('') + '</select></label>';
  }
  function toggle(key, title, help) {
    return '<label class="setting-row setting-switch"><span><b>' + title + '</b><small>' + help + '</small></span><input type="checkbox" data-setting="' + key + '"><i aria-hidden="true"></i></label>';
  }
  document.getElementById('topbarMount').outerHTML =
    '<header class="topbar" id="topbar"><a class="brand" href="./index.html#quote" aria-label="叁仟雧首页"><span class="brand-mark" aria-hidden="true">雧</span><span class="brand-name">叁仟雧</span></a>' +
    '<nav class="view-switch" aria-label="内容类型">' + [['quote','摘句'],['image','图集'],['article','长文']].map(x => '<a class="view-btn" data-nav-view="' + x[0] + '" href="./index.html#' + x[0] + '"><span>' + x[1] + '</span><small class="view-count" id="' + x[0] + 'Stat">0</small></a>').join('') + '</nav>' +
    '<div class="top-actions"><button class="icon-btn" id="searchToggle" type="button" aria-label="搜索" title="搜索" aria-expanded="false"><i data-lucide="search"></i></button>' +
    '<button class="icon-btn" id="themeToggle" type="button" aria-label="切换明暗模式" title="切换明暗模式"><i data-lucide="moon"></i></button><button class="icon-btn" id="settingsToggle" type="button" aria-label="设置" title="设置"><i data-lucide="settings-2"></i></button>' +
    '<button class="add-btn" id="openComposer" type="button" aria-label="收录内容"><i data-lucide="plus"></i><span>收录</span></button></div><div class="browse-tools" id="browseTools"></div></header>';
  document.getElementById('settingsMount').outerHTML =
    '<dialog class="settings-dialog" id="settingsDialog" aria-labelledby="settingsTitle"><section class="settings-card"><header class="settings-head"><div><span class="dialog-kicker">让阅读更合心意</span><h2 id="settingsTitle">设置</h2></div><button class="close-btn" type="button" data-settings-close aria-label="关闭设置"><i data-lucide="x"></i></button></header>' +
    '<nav class="settings-tabs" role="tablist" aria-label="设置分类">' + [['appearance','外观'],['reading','阅读'],['data','内容与备份']].map((x,i) => '<button type="button" role="tab" id="tab-' + x[0] + '" data-settings-tab="' + x[0] + '" aria-controls="panel-' + x[0] + '" aria-selected="' + (i === 0) + '" tabindex="' + (i === 0 ? 0 : -1) + '">' + x[1] + '</button>').join('') + '</nav>' +
    '<div class="settings-preview" id="settingsPreview"><small>阅读预览</small><p id="previewQuote">愿你始终保有向前走的勇气，也有慢下来的从容。</p><span>调整即时生效，自动保存到当前浏览器</span></div>' +
    '<div class="settings-list"><section id="panel-appearance" role="tabpanel" aria-labelledby="tab-appearance">' +
    select('theme','外观','跟随系统或固定主题',[['system','跟随系统'],['light','浅色'],['dark','深色']]) +
    select('siteFont','网站字体','网站默认字体适用于全站，可另设阅读字体',fontOptions) +
    select('cardTextSize','卡片字号','流动与静态卡片使用相同字号',[['compact','较小 · 17px'],['standard','默认 · 19px'],['large','较大 · 21px']]) +
    select('cardWeight','卡片字重','只影响摘句卡片正文',[['normal','正常'],['medium','中等'],['bold','加粗']]) +
    select('cardSpeed','流动速度','暂停可直接使用首页按钮',[['50','50%'],['75','75%'],['100','100%'],['125','125%'],['150','150%']]) +
    select('motion','动画','减少动画时自动使用静态浏览',[['standard','标准'],['reduced','减少']]) + '</section>' +
    '<section id="panel-reading" role="tabpanel" aria-labelledby="tab-reading" hidden>' +
    select('textSize','字号','只影响阅读页正文',[['compact','较小'],['standard','标准'],['large','较大']]) +
    select('readingFont','阅读字体','只影响句子与文章正文',fontOptions) +
    toggle('keywordLine','关键词线','少量手写标记，帮助停留与回味') +
    select('keywordThickness','标记粗细','调整关键词笔触',[['thin','细'],['standard','标准'],['bold','粗']]) +
    toggle('typewriter','打字机','可通过阅读页重播按钮立即显示全文') +
    select('typingSpeed','打字速度','减少动画时直接显示全文',[['slow','慢'],['standard','标准'],['fast','快']]) +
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
