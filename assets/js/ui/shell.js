/**
 * 公共壳层（Shell）：挂载极简顶栏、设置弹窗、Dialog 滚动锁与单卡聚光光圈追踪
 */
import { APP_VERSION, FONT_OPTIONS } from '../core/constants.js?v=0.11.6';

let spotlightBound = false;

function renderSelect(key, title, help, options) {
  return (
    '<label class="setting-row"><span><b>' + title + '</b><small>' + help + '</small></span>' +
    '<select data-setting="' + key + '">' +
    options.map(x => '<option value="' + x[0] + '">' + x[1] + '</option>').join('') +
    '</select></label>'
  );
}

function renderToggle(key, title, help) {
  return (
    '<label class="setting-row setting-switch"><span><b>' + title + '</b><small>' + help + '</small></span>' +
    '<input type="checkbox" data-setting="' + key + '"><i aria-hidden="true"></i></label>'
  );
}

function renderRange(key, title, help, min, max, step, unit) {
  return (
    '<label class="setting-row"><span><b>' + title + '</b><small>' + help + '</small></span>' +
    '<span class="setting-range-box">' +
    '<input type="range" data-setting="' + key + '" data-unit="' + unit + '" min="' + min + '" max="' + max + '" step="' + step + '">' +
    '<output class="setting-range-val" data-range-val="' + key + '"></output>' +
    '</span></label>'
  );
}

function syncModalLock() {
  document.documentElement.classList.toggle('modal-open', !!document.querySelector('dialog[open]'));
}

export function openDialog(dialog) {
  if (dialog && !dialog.open) dialog.showModal();
  syncModalLock();
  return true;
}

export function closeDialog(dialog) {
  if (dialog?.open) dialog.close();
  syncModalLock();
  return true;
}

// rAF 实时聚光与光源联动阴影追踪：即便鼠标静止、卡片自行流动，光圈与阴影也会实时切换并跟随
function initCardSpotlight() {
  if (spotlightBound) return;
  spotlightBound = true;

  let mouseX = -9999;
  let mouseY = -9999;
  let pointerInside = false;
  let activeCard = null;
  let rafId = 0;

  const clearHover = () => {
    if (activeCard) {
      activeCard.classList.remove('is-hovered');
      activeCard = null;
    }
  };

  const syncUnderPointer = () => {
    rafId = 0;
    if (!pointerInside || document.hidden || document.querySelector('dialog[open]')) {
      clearHover();
      return;
    }
    const el = document.elementFromPoint(mouseX, mouseY);
    const target = el?.closest?.('.flow-card, .reader-content') || null;
    if (target !== activeCard) {
      clearHover();
      activeCard = target;
      activeCard?.classList.add('is-hovered');
    }
    if (activeCard) {
      const rect = activeCard.getBoundingClientRect();
      const mx = mouseX - rect.left;
      const my = mouseY - rect.top;
      activeCard.style.setProperty('--mx', mx.toFixed(1) + 'px');
      activeCard.style.setProperty('--my', my.toFixed(1) + 'px');

      // 根据鼠标相对卡片中心的偏移，反方向投影产生真实物理光源联动感
      if (rect.width > 0 && rect.height > 0) {
        const nx = Math.max(-1, Math.min(1, (mx / rect.width - 0.5) * 2));
        const ny = Math.max(-1, Math.min(1, (my / rect.height - 0.5) * 2));
        activeCard.style.setProperty('--sx', (-nx * 10).toFixed(1) + 'px');
        activeCard.style.setProperty('--sy', (-ny * 7 + 6).toFixed(1) + 'px');
      }
    }
    // 首页存在流动卡片且未进入站内阅读器时持续每帧同步（卡片自己移动时也能实时过渡光圈）
    if (pointerInside && !document.body.classList.contains('in-reader') && document.querySelector('.traffic-lane:not([hidden])')) {
      rafId = requestAnimationFrame(syncUnderPointer);
    }
  };

  const schedule = () => {
    if (!rafId) rafId = requestAnimationFrame(syncUnderPointer);
  };

  window.addEventListener('pointermove', event => {
    if (event.pointerType === 'touch') return;
    mouseX = event.clientX;
    mouseY = event.clientY;
    pointerInside = true;
    schedule();
  }, { passive: true });

  document.addEventListener('pointerleave', () => {
    pointerInside = false;
    clearHover();
  });

  window.addEventListener('blur', () => {
    pointerInside = false;
    clearHover();
  });
}

export function initShell() {
  const topbarMount = document.getElementById('topbarMount');
  if (topbarMount) {
    topbarMount.outerHTML =
      '<header class="topbar" id="topbar">' +
      '<a class="brand" href="./index.html" aria-label="叁仟雧首页">' +
      '<span class="brand-mark" aria-hidden="true">雧</span>' +
      '<span class="brand-name">叁仟雧</span>' +
      '<small class="brand-version">v' + APP_VERSION + '</small></a>' +
      '<div class="top-actions">' +
      '<button class="icon-btn style-toggle" id="styleToggle" type="button" aria-label="切换界面画风" title="切换画风：朴素 / 现代"><i data-lucide="sparkles"></i></button>' +
      '<button class="icon-btn" id="themeToggle" type="button" aria-label="切换明暗模式" title="切换明暗模式"><i data-lucide="moon"></i></button>' +
      '<button class="icon-btn" id="settingsToggle" type="button" aria-label="设置" title="设置"><i data-lucide="settings-2"></i></button>' +
      '<button class="add-btn" id="openComposer" type="button" aria-label="收录摘句"><i data-lucide="plus"></i><span>收录</span></button>' +
      '</div><div class="browse-tools" id="browseTools"></div></header>';
  }

  const settingsMount = document.getElementById('settingsMount');
  if (settingsMount) {
    settingsMount.outerHTML =
      '<dialog class="settings-dialog" id="settingsDialog" aria-labelledby="settingsTitle"><section class="settings-card">' +
      '<header class="settings-head"><div><span class="dialog-kicker">让阅读更合心意</span><h2 id="settingsTitle">设置</h2></div>' +
      '<button class="close-btn" type="button" data-settings-close aria-label="关闭设置"><i data-lucide="x"></i></button></header>' +
      '<nav class="settings-tabs" role="tablist" aria-label="设置分类">' +
      [['display', '显示与阅读'], ['data', '内容与备份']]
        .map((x, i) => '<button type="button" role="tab" id="tab-' + x[0] + '" data-settings-tab="' + x[0] + '" aria-controls="panel-' + x[0] + '" aria-selected="' + (i === 0) + '" tabindex="' + (i === 0 ? 0 : -1) + '">' + x[1] + '</button>')
        .join('') +
      '</nav>' +
      '<div class="settings-list"><section id="panel-display" role="tabpanel" aria-labelledby="tab-display">' +
      '<h3 class="settings-group-title">界面与文字</h3>' +
      renderSelect('style', '界面画风', '朴素纸墨或现代简约留白', [['classic', '朴素纸墨'], ['modern', '现代留白']]) +
      renderSelect('theme', '明暗外观', '跟随系统或固定主题', [['system', '跟随系统'], ['light', '浅色'], ['dark', '深色']]) +
      renderSelect('siteFont', '全站字体', '导航、卡片、阅读页与表单统一使用', FONT_OPTIONS) +
      renderSelect('textSize', '全站字号', '精确 px 档位切换，保留标题与正文的层级', [['compact', '较小 · 14px'], ['standard', '标准 · 16px'], ['large', '较大 · 18px']]) +
      renderSelect('textWeight', '全站字重', '网页文字共用同一字重', [['normal', '正常'], ['medium', '中等'], ['bold', '加粗']]) +
      '<h3 class="settings-group-title">阅读效果</h3>' +
      renderToggle('keywordLine', '关键词线', '卡片与阅读页统一显示关键词笔触') +
      renderSelect('keywordThickness', '标记粗细', '调整关键词笔触', [['thin', '细'], ['standard', '标准'], ['bold', '粗']]) +
      renderToggle('typewriter', '逐字打字', '阅读页逐字显示并带光标，可立即显示全文') +
      renderSelect('typingSpeed', '打字速度', '增加逐字节奏与标点停顿', [['slow', '慢'], ['standard', '标准'], ['fast', '快']]) +
      '<h3 class="settings-group-title">流动与动画</h3>' +
      renderSelect('cardSpeed', '流动速度', '首页按钮可随时暂停，也支持左右滑动加速', [['50', '50%'], ['75', '75%'], ['100', '100%'], ['125', '125%'], ['150', '150%']]) +
      renderSelect('motion', '动画', '减少动画时静态浏览，并直接显示全文', [['standard', '标准'], ['reduced', '减少']]) +
      '<h3 class="settings-group-title"><span>卡片聚光调试</span><button type="button" class="settings-reset-btn" id="resetSpotlight">恢复默认</button></h3>' +
      renderToggle('spotlightEnabled', '卡片悬浮光圈', '鼠标滑过卡片时显示柔和聚光光圈') +
      renderRange('spotlightSize', '光圈半径', '调整聚光光圈的扩散直径（120px - 360px）', 120, 360, 10, 'px') +
      renderRange('spotlightAlpha', '光圈强度', '调整光圈透明度（2% - 30%）', 2, 30, 1, '%') +
      renderRange('spotlightFeather', '光圈羽化', '调整光圈边缘柔和衰减比例（40% - 90%）', 40, 90, 5, '%') +
      '</section>' +
      '<section id="panel-data" role="tabpanel" aria-labelledby="tab-data" hidden>' +
      renderToggle('editMode', '编辑模式', '显示编辑与删除操作，删除后直接移除') +
      '<div class="data-section"><h3>完整备份</h3><p id="dataSummary" class="subtle">正在读取内容…</p>' +
      '<p class="subtle">个人收录保存在当前浏览器中。完整备份包含个人收录、草稿、喜欢和设置，可用于迁移到其他地址或浏览器。</p>' +
      '<div class="data-actions"><button class="save-btn" type="button" id="backupExport">导出完整备份</button>' +
      '<label class="file-button">选择备份文件<input type="file" id="backupFile" accept=".json,application/json" aria-label="选择备份文件"></label></div>' +
      '<p id="backupStatus" class="status-line" role="status">恢复前先校验文件并预览，不会直接覆盖内容。</p><p id="backupPreview" class="restore-preview" hidden></p>' +
      '<div class="data-actions"><button class="quiet-btn danger" id="backupRestore" type="button" disabled>确认恢复此备份</button>' +
      '<button class="quiet-btn" id="backupUndo" type="button" disabled>撤销上次恢复</button></div></div>' +
      '<details class="data-section"><summary>未完成草稿 <span id="draftCount">0</span></summary><div id="draftList"></div></details>' +
      '</section></div></section></dialog>';
  }

  document.querySelectorAll('dialog').forEach(dialog => {
    new MutationObserver(syncModalLock).observe(dialog, { attributes: true, attributeFilter: ['open'] });
    dialog.addEventListener('close', syncModalLock);
  });

  const topbar = document.getElementById('topbar');
  if (topbar) {
    new ResizeObserver(() => {
      document.documentElement.style.setProperty('--topbar-h', topbar.getBoundingClientRect().height + 'px');
    }).observe(topbar);
  }

  initCardSpotlight();
}
