/**
 * 公共阅读器视图模块（Reader View）
 * 同时支撑首页站内零重载秒开阅读（Overlay 模式）与独立 reader.html 页面的首帧同步渲染。
 */
import { STORAGE_KEYS, TAG_HUES } from '../core/constants.js?v=0.11.8';
import * as Common from '../core/common.js?v=0.11.8';
import * as Keywords from '../core/keywords.js?v=0.11.8';
import { openDialog, closeDialog } from './shell.js?v=0.11.8';
import { getSettings } from './settings.js?v=0.11.8';

const $ = id => document.getElementById(id);

// 首页内嵌阅读器使用的 DOM 模板（与 reader.html 保持完全一致的结构和样式类名）
const OVERLAY_MARKUP =
  '<div class="reader-ambient" id="readerAmbient" aria-hidden="true">' +
    '<span class="reader-orb reader-orb-1"></span>' +
    '<span class="reader-orb reader-orb-2"></span>' +
    '<span class="reader-orb reader-orb-3"></span>' +
  '</div>' +
  '<div class="reader-context">' +
    '<a class="reader-back" id="readerHome" href="./index.html"><i data-lucide="arrow-left"></i>返回浏览</a>' +
    '<span id="readerPosition" role="status"></span>' +
  '</div>' +
  '<main class="reader-stage">' +
    '<section class="empty-state" id="readerEmpty" hidden>' +
      '<h1 id="readerEmptyTitle"></h1>' +
      '<p id="readerEmptyText"></p>' +
      '<div class="data-actions">' +
        '<a class="quiet-btn" id="readerEmptyBack" href="./index.html">返回首页</a>' +
        '<button class="quiet-btn" id="readerRetry" type="button" hidden>重新读取</button>' +
      '</div>' +
    '</section>' +
    '<dialog class="reader-quick-dialog" id="readerQuickPanel" aria-labelledby="readerQuickTitle">' +
      '<section class="reader-quick-panel">' +
        '<header>' +
          '<div><small id="readerQuickKind">快捷浏览</small><strong id="readerQuickTitle"></strong></div>' +
          '<button type="button" id="readerQuickClose" aria-label="关闭"><i data-lucide="x"></i></button>' +
        '</header>' +
        '<div class="reader-quick-list" id="readerQuickList"></div>' +
      '</section>' +
    '</dialog>' +
    '<article class="reader-content reader-quote hidden" id="quoteReader">' +
      '<span class="reader-note-wrap" id="readerNoteWrap" hidden>' +
        '<button class="reader-note-btn" id="readerNoteBtn" type="button" aria-label="查看引用注解" aria-expanded="false"><i data-lucide="info"></i></button>' +
        '<span class="reader-note-tip" id="readerNoteTip" role="tooltip"></span>' +
      '</span>' +
      '<blockquote id="readerQuote">' +
        '<span class="sr-only" id="readerAccessibleQuote"></span>' +
        '<span id="readerTyping" aria-hidden="true"></span>' +
      '</blockquote>' +
      '<footer class="reader-meta">' +
        '<div class="reader-meta-actions">' +
          '<button class="reader-like" id="readerLike" type="button" aria-label="喜欢"><i data-lucide="heart"></i><b id="readerLikes">0</b></button>' +
        '</div>' +
        '<div class="reader-signature">' +
          '<div class="reader-author-block">' +
            '<div class="reader-identity">' +
              '<button class="reader-meta-link reader-author-link" id="readerAuthor" type="button"></button>' +
              '<button class="reader-meta-link reader-source-link hidden" id="readerSourceMeta" type="button"></button>' +
            '</div>' +
            '<div class="reader-tags" id="readerTags"></div>' +
          '</div>' +
          '<div class="reader-maintenance-actions">' +
            '<button class="reader-maintain" id="readerEdit" type="button" aria-label="编辑"><i data-lucide="pencil"></i></button>' +
            '<button class="reader-maintain danger" id="readerDelete" type="button" aria-label="删除"><i data-lucide="trash-2"></i></button>' +
          '</div>' +
        '</div>' +
      '</footer>' +
    '</article>' +
  '</main>' +
  '<nav class="reader-dock" id="readerDock" aria-label="阅读控制">' +
    '<button class="dock-nav dock-prev" id="prevItem" type="button" aria-label="上一条" title="上一条"><span class="dock-nav-icon"><i data-lucide="chevron-left"></i></span></button>' +
    '<span class="dock-divider" aria-hidden="true"></span>' +
    '<button class="dock-nav dock-next" id="nextItem" type="button" aria-label="下一条" title="下一条"><span class="dock-nav-icon"><i data-lucide="chevron-right"></i></span></button>' +
  '</nav>';

export function createReaderController({
  standalone = false,
  overlayEl = null,
  getRecords = () => [],
  onReturnHome = null,
  onLikeChange = null,
  onEdit = null,
  onDelete = null,
  onRetry = null
} = {}) {
  if (!standalone && overlayEl && !overlayEl.children.length) {
    overlayEl.innerHTML = OVERLAY_MARKUP;
    Common.icons();
  }

  // 为 3 枚环境光球分配一次性的随机初始相位（之后持续自然漂浮，切卡绝不重置位置）
  const ambientEl = $('readerAmbient');
  if (ambientEl && !ambientEl.dataset.seeded) {
    ambientEl.dataset.seeded = '1';
    const durations = [23, 29, 37];
    ambientEl.querySelectorAll('.reader-orb').forEach((orb, idx) => {
      const dur = durations[idx] || 29;
      orb.style.animationDelay = (-Math.random() * dur).toFixed(2) + 's';
    });
  }

  let currentHues = [210, 210];
  function updateAmbientColors(hue1 = currentHues[0], hue2 = currentHues[1]) {
    currentHues = [hue1, hue2];
    const cfg = getSettings();
    const isModern = cfg.style === 'modern';
    const isDark = cfg.resolvedTheme === 'dark';
    const hue3 = Math.round((hue1 + hue2) / 2);

    let c1, c2, c3;
    if (isModern && !isDark) {
      c1 = `hsla(${hue1}, 86%, 72%, 0.30)`;
      c2 = `hsla(${hue2}, 84%, 72%, 0.25)`;
      c3 = `hsla(${hue3}, 80%, 76%, 0.18)`;
    } else if (isModern && isDark) {
      c1 = `hsla(${hue1}, 76%, 56%, 0.19)`;
      c2 = `hsla(${hue2}, 74%, 56%, 0.16)`;
      c3 = `hsla(${hue3}, 70%, 58%, 0.12)`;
    } else if (!isModern && isDark) {
      c1 = `hsla(${hue1}, 58%, 52%, 0.14)`;
      c2 = `hsla(${hue2}, 54%, 50%, 0.11)`;
      c3 = `hsla(${hue3}, 50%, 52%, 0.08)`;
    } else {
      c1 = `hsla(${hue1}, 66%, 58%, 0.16)`;
      c2 = `hsla(${hue2}, 62%, 58%, 0.13)`;
      c3 = `hsla(${hue3}, 58%, 60%, 0.10)`;
    }
    const rootStyle = document.documentElement.style;
    rootStyle.setProperty('--reader-hue-1', String(hue1));
    rootStyle.setProperty('--reader-hue-2', String(hue2));
    rootStyle.setProperty('--reader-accent', `hsl(${hue1} 58% 54%)`);
    rootStyle.setProperty('--orb-c1', c1);
    rootStyle.setProperty('--orb-c2', c2);
    rootStyle.setProperty('--orb-c3', c3);
  }

  // 底部 < / > 按钮渐进填充联动（--dock-p 0→1 连续驱动背景圆晕、描边、缩放与箭头位移）
  function resetDockSwipe() {
    for (const id of ['prevItem', 'nextItem']) {
      const btn = $(id);
      if (!btn) continue;
      btn.classList.remove('is-dock-tracking', 'is-dock-armed');
      btn.style.setProperty('--dock-p', '0');
      btn.style.transform = '';
      const icon = btn.querySelector('.dock-nav-icon');
      if (icon) icon.style.transform = '';
    }
  }

  // 计算真正的圆形大弧线姿态：随横向位移连续弯曲倾斜与下沉（绝不中途封顶变平），透明度同步缓降
  function computeArcPose(tx) {
    const R = Math.max(820, innerWidth * 0.78);
    const ty = (tx * tx) / (2 * R) * 1.45;
    const rot = Math.atan2(tx, R) * (180 / Math.PI) * 1.65;
    const fadeRatio = Math.min(1, Math.abs(tx) / Math.max(280, innerWidth * 0.56));
    const op = Math.max(0.26, 1 - Math.pow(fadeRatio, 1.35) * 0.74);
    return { tx, ty, rot, op };
  }

  function syncDockSwipe(dx, fillDist, triggerThreshold) {
    const linear = Math.min(1, Math.abs(dx) / Math.max(1, fillDist));
    // 缓入曲线：刚开始轻斜只淡淡蓄力，快甩出去时才渐近蓄满，节奏更舒服
    const progress = Math.pow(linear, 1.35);
    const armed = Math.abs(dx) >= triggerThreshold;
    const isNext = dx < 0;
    const activeBtn = $(isNext ? 'nextItem' : 'prevItem');
    const idleBtn = $(isNext ? 'prevItem' : 'nextItem');

    if (idleBtn) {
      idleBtn.classList.remove('is-dock-tracking', 'is-dock-armed');
      idleBtn.style.setProperty('--dock-p', '0');
      idleBtn.style.transform = '';
      const idleIcon = idleBtn.querySelector('.dock-nav-icon');
      if (idleIcon) idleIcon.style.transform = '';
    }
    if (activeBtn) {
      activeBtn.classList.add('is-dock-tracking');
      activeBtn.classList.toggle('is-dock-armed', armed);
      activeBtn.style.setProperty('--dock-p', progress.toFixed(3));
      const scale = (1 + progress * 0.14).toFixed(3);
      const nudge = ((isNext ? 1 : -1) * progress * 4.5).toFixed(1);
      activeBtn.style.transform = `scale(${scale})`;
      const icon = activeBtn.querySelector('.dock-nav-icon');
      if (icon) icon.style.transform = `translateX(${nudge}px)`;
    }
  }

  function pulseDock(dir) {
    resetDockSwipe();
    const btn = $(dir > 0 ? 'nextItem' : 'prevItem');
    if (!btn) return;
    const cls = dir > 0 ? 'is-dock-pulse-next' : 'is-dock-pulse-prev';
    btn.classList.remove('is-dock-pulse-prev', 'is-dock-pulse-next');
    void btn.offsetWidth;
    btn.classList.add(cls);
  }

  let active = standalone;
  let scope = {};
  let items = [];
  let index = 0;
  let typingTimer = null;
  let typingCursor = null;
  let typingChars = [];
  let transitioning = false;
  let transitionTimer = null;
  let wheelTotal = 0;
  let wheelLast = 0;
  let wheelUntil = 0;
  let touch = null;
  let swipeCleanupTimer = null;
  // 固定随机浏览 + 双向阅读记忆栈（上一条/下一条都能准确回溯）
  let historyStack = [];
  let historyPos = 0;
  let seenSet = new Set();
  let quickMatches = [];
  let quickLimit = 60;
  let quickScope = null;

  const modalOpen = () => !!document.querySelector('dialog[open]');

  function resetHistory(startIndex) {
    historyStack = [startIndex];
    historyPos = 0;
    seenSet = new Set([startIndex]);
  }

  function pickRandomUnseen() {
    if (items.length <= 1) return index;
    if (seenSet.size >= items.length) {
      seenSet = new Set([index]);
    }
    const candidates = [];
    for (let i = 0; i < items.length; i++) {
      if (!seenSet.has(i)) candidates.push(i);
    }
    const picked = candidates.length
      ? candidates[Math.floor(Math.random() * candidates.length)]
      : (index + 1) % items.length;
    seenSet.add(picked);
    return picked;
  }

  function clearCardMotion(card) {
    if (!card) return;
    clearTimeout(swipeCleanupTimer);
    card.classList.remove('is-swiping', 'is-spring-back', 'is-swipe-out', 'is-swipe-enter', 'is-leaving', 'is-leaving-prev');
    card.style.transform = '';
    card.style.opacity = '';
  }

  function scopeLabel() {
    const labels = [];
    if (scope.tag && scope.tag !== 'all') labels.push('标签：' + scope.tag);
    if (scope.author) labels.push('作者：' + scope.author);
    if (scope.source) labels.push('出处：' + scope.source);
    return labels.join(' · ');
  }

  function updatePosition() {
    $('readerPosition').textContent = scopeLabel();
    $('prevItem').disabled = $('nextItem').disabled = items.length <= 1;
  }

  function syncLike() {
    if (!items[index]) return;
    const liked = Common.likes().has(String(items[index].id));
    $('readerLike').classList.toggle('liked', liked);
    $('readerLike').setAttribute('aria-pressed', String(liked));
    $('readerLike').setAttribute('aria-label', liked ? '取消喜欢' : '喜欢');
    $('readerLikes').textContent = liked ? '1' : '0';
  }

  function stopTyping() {
    clearTimeout(typingTimer);
    typingTimer = null;
    typingCursor?.classList.remove('is-current');
    typingCursor = null;
  }

  function revealAll() {
    stopTyping();
    typingChars.forEach(({ span, mark }) => {
      span.classList.remove('is-future-line');
      span.classList.add('is-visible');
      mark?.classList.add('is-started', 'is-ready');
    });
  }

  function typeQuote(text) {
    stopTyping();
    const target = $('readerTyping');
    $('readerAccessibleQuote').textContent = text;
    const config = getSettings();
    typingChars = [];
    target.replaceChildren();

    if (!config.typewriter || Common.reducedMotion(config.motion) || Array.from(text).length > 600) {
      target.innerHTML = Keywords.toHTML(text, { limit: 5 });
      revealAll();
      return;
    }

    for (const part of Keywords.segments(text, { limit: 5 })) {
      const mark = part.keyword ? document.createElement('mark') : null;
      if (mark) {
        mark.className = 'keyword-highlight';
        mark.dataset.hl = part.style;
        target.appendChild(mark);
      }
      const chars = Array.from(part.text);
      chars.forEach((ch, i) => {
        const span = document.createElement('span');
        span.className = 'reader-char';
        span.textContent = ch;
        (mark || target).appendChild(span);
        typingChars.push({ span, ch, mark, last: i === chars.length - 1, line: 0 });
      });
    }

    // 预测量浏览器按中文避头点规则算出的真实折行（单次读取 <0.2ms）：
    // 第 0 行保留横向占位（杜绝行尾字被句号拖到下一行），后续未打到的行先 display:none（卡片随打字逐行动态增高）
    const lineGroups = [];
    let currentTop = null;
    let lineIdx = 0;
    for (const item of typingChars) {
      const top = item.span.offsetTop;
      if (currentTop === null) {
        currentTop = top;
      } else if (top - currentTop > 6) {
        lineIdx++;
        currentTop = top;
      }
      item.line = lineIdx;
      if (!lineGroups[lineIdx]) lineGroups[lineIdx] = [];
      lineGroups[lineIdx].push(item);
    }
    for (let l = 1; l < lineGroups.length; l++) {
      for (const item of lineGroups[l]) {
        item.span.classList.add('is-future-line');
      }
    }

    let at = 0;
    let activeLine = 0;
    const speed = { slow: 1.65, standard: 1, fast: 0.55 }[config.typingSpeed];

    const step = () => {
      if (at >= typingChars.length) {
        revealAll();
        return;
      }
      const current = typingChars[at++];
      if (current.line > activeLine) {
        for (let l = activeLine + 1; l <= current.line; l++) {
          (lineGroups[l] || []).forEach(item => item.span.classList.remove('is-future-line'));
        }
        activeLine = current.line;
      }
      typingCursor?.classList.remove('is-current');
      typingCursor = current.span;
      current.span.classList.add('is-visible', 'is-current');
      current.mark?.classList.add('is-started');
      if (current.last) current.mark?.classList.add('is-ready');
      // 末字打完后 100ms 干脆收掉光标，避免句号触发长停顿显得拖沓
      const isLastChar = at >= typingChars.length;
      const delay = isLastChar ? 100 : /[。！？!?]/.test(current.ch) ? 320 : /[，、；：,;:]/.test(current.ch) ? 150 : 60;
      typingTimer = setTimeout(step, isLastChar ? delay : delay * speed);
    };
    // 首字极速起打（30ms），避免进入详情页后出现空屏停顿感
    typingTimer = setTimeout(step, 30);
  }

  function closeQuick() {
    closeDialog($('readerQuickPanel'));
    document.querySelectorAll('[data-quick-type]').forEach(button => button.setAttribute('aria-expanded', 'false'));
  }

  function renderQuickRows() {
    $('readerQuickList').innerHTML =
      quickMatches
        .slice(0, quickLimit)
        .map(
          item =>
            '<button class="reader-quick-item' + (String(item.id) === String(items[index]?.id) ? ' current' : '') + '" type="button" data-quick-id="' + Common.esc(item.id) + '">' +
            '<span>' + Common.esc(item.content) + '</span><small>' + Common.esc((item.author || '').trim() || Common.cleanSource(item.source) || '来路不明') + '</small></button>'
        )
        .join('') +
      (quickLimit < quickMatches.length
        ? '<button class="load-more" type="button" data-quick-more>加载更多（' + quickLimit + ' / ' + quickMatches.length + '）</button>'
        : '');
  }

  function openQuick(button) {
    const kind = button.dataset.quickType;
    const value = button.dataset.quickValue;
    quickScope = { [kind]: value };
    quickMatches = Common.select('quote', getRecords(), quickScope);
    quickLimit = 60;
    $('readerQuickKind').textContent = { tag: '同标签', author: '同作者', source: '同出处' }[kind];
    $('readerQuickTitle').textContent = value + ' · ' + quickMatches.length + ' 条';
    renderQuickRows();
    button.setAttribute('aria-expanded', 'true');
    openDialog($('readerQuickPanel'));
    $('readerQuickList').scrollTop = 0;
  }

  function showEmpty(title, text, retry = false) {
    stopTyping();
    $('readerEmpty').hidden = false;
    $('readerEmptyTitle').textContent = title;
    $('readerEmptyText').textContent = text;
    $('readerRetry').hidden = !retry;
    $('quoteReader').classList.add('hidden');
    $('readerDock').hidden = true;
    $('readerPosition').textContent = scopeLabel();
  }

  function fill(item, { pushUrl = false, historyState = null } = {}) {
    if (!item) return;
    closeQuick();
    $('readerEmpty').hidden = true;
    $('readerDock').hidden = false;
    $('quoteReader').classList.remove('hidden');

    const author = (item.author || '').trim();
    const source = Common.cleanSource(item.source);
    const displayAuthor = author || (!source ? '来路不明' : '');

    $('readerAuthor').textContent = displayAuthor;
    $('readerAuthor').classList.toggle('hidden', !displayAuthor);
    $('readerAuthor').dataset.quickType = 'author';
    $('readerAuthor').dataset.quickValue = displayAuthor;

    $('readerSourceMeta').textContent = source;
    $('readerSourceMeta').classList.toggle('hidden', !source);
    $('readerSourceMeta').classList.toggle('is-primary', !author && !!source);
    $('readerSourceMeta').dataset.quickType = 'source';
    $('readerSourceMeta').dataset.quickValue = source;

    $('readerTags').innerHTML = item.tags
      .map(tag => '<button class="reader-tag-link" type="button" data-tag-name="' + Common.esc(tag) + '" data-quick-type="tag" data-quick-value="' + Common.esc(tag) + '" aria-expanded="false">' + Common.esc(tag) + '</button>')
      .join('');

    // 有引用注解时仅显示轻巧 ⓘ 图标，悬停或点击才展开浮层，保持详情页极简克制
    const noteWrap = $('readerNoteWrap');
    const noteTip = $('readerNoteTip');
    const noteBtn = $('readerNoteBtn');
    if (noteWrap && noteTip && noteBtn) {
      const noteText = (item.note || '').trim();
      noteWrap.hidden = !noteText;
      noteWrap.classList.remove('is-open');
      noteBtn.setAttribute('aria-expanded', 'false');
      noteTip.textContent = noteText ? '注：' + noteText : '';
    }

    // 根据单/双标签色相平滑过渡 3 枚漂浮环境光球的色彩（不重置光球位置）
    const tagList = Array.isArray(item.tags) && item.tags.length ? item.tags : ['生活'];
    const hue1 = TAG_HUES[tagList[0]] ?? 210;
    const hue2 = tagList[1] != null ? (TAG_HUES[tagList[1]] ?? hue1) : hue1;
    updateAmbientColors(hue1, hue2);

    $('quoteReader').classList.toggle('is-long', item.content.length > 82);
    $('quoteReader').classList.toggle('is-very-long', item.content.length > 210);
    typeQuote(item.content);
    syncLike();
    document.title = item.content.slice(0, 18) + ' · 叁仟雧';

    const url = Common.readerUrl('quote', item.id, scope);
    if (pushUrl) {
      history.pushState(historyState || { sanqianOverlayReader: true }, '', url);
    } else if (historyState !== false) {
      history.replaceState(historyState || history.state, '', url);
    }
    updatePosition();
    if (scrollY > 0) scrollTo({ top: 0, behavior: 'instant' });
  }

  function enterFromDirection(card, dir) {
    if (Common.reducedMotion(getSettings().motion)) {
      clearCardMotion(card);
      return;
    }
    const enterX = dir > 0 ? 48 : -48;
    const enterRot = dir > 0 ? 1.4 : -1.4;
    card.classList.remove('is-swiping', 'is-spring-back', 'is-swipe-out', 'is-leaving', 'is-leaving-prev');
    card.style.transition = 'none';
    card.style.transform = `translate3d(${enterX}px, 4px, 0) rotate(${enterRot}deg) scale(0.982)`;
    card.style.opacity = '0';
    void card.offsetWidth;
    card.style.transition = '';
    card.classList.add('is-swipe-enter');
    card.style.transform = 'translate3d(0, 0, 0) rotate(0deg) scale(1)';
    card.style.opacity = '1';
    clearTimeout(swipeCleanupTimer);
    swipeCleanupTimer = setTimeout(() => clearCardMotion(card), 360);
  }

  function goTo(target, dir = 1, { fromSwipe = false, swipeTx = 0 } = {}) {
    if (!active || transitioning || items.length < 2) return;
    const normalized = (target + items.length) % items.length;
    if (normalized === index) return;
    transitioning = true;
    stopTyping();
    pulseDock(dir);
    const card = $('quoteReader');
    const reduced = Common.reducedMotion(getSettings().motion);

    if (reduced) {
      index = normalized;
      fill(items[index]);
      clearCardMotion(card);
      transitioning = false;
      return;
    }

    // 顺着同一个圆弧轨迹继续大弧度甩出屏幕（角度持续加大，绝不中途变平）
    const endTx = fromSwipe
      ? swipeTx + (dir > 0 ? -Math.min(innerWidth * 0.44, 420) : Math.min(innerWidth * 0.44, 420))
      : (dir > 0 ? -Math.min(innerWidth * 0.14, 150) : Math.min(innerWidth * 0.14, 150));
    const endPose = computeArcPose(endTx);
    const flyScale = fromSwipe ? 0.94 : 0.972;

    card.classList.remove('is-swiping', 'is-spring-back', 'is-swipe-enter', 'is-leaving', 'is-leaving-prev');
    card.classList.add('is-swipe-out');
    card.style.transform = `translate3d(${endPose.tx.toFixed(1)}px, ${endPose.ty.toFixed(1)}px, 0) rotate(${endPose.rot.toFixed(2)}deg) scale(${flyScale})`;
    card.style.opacity = '0';
    clearTimeout(transitionTimer);
    transitionTimer = setTimeout(() => {
      index = normalized;
      fill(items[index]);
      enterFromDirection(card, dir);
      transitioning = false;
    }, fromSwipe ? 210 : 185);
  }

  function next(options = {}) {
    if (!active || transitioning || items.length < 2) return;
    let target;
    if (historyPos < historyStack.length - 1) {
      historyPos++;
      target = historyStack[historyPos];
    } else {
      target = pickRandomUnseen();
      historyStack.push(target);
      historyPos = historyStack.length - 1;
    }
    goTo(target, 1, options);
  }

  function previous(options = {}) {
    if (!active || transitioning || items.length < 2) return;
    let target;
    if (historyPos > 0) {
      historyPos--;
      target = historyStack[historyPos];
    } else {
      target = pickRandomUnseen();
      historyStack.unshift(target);
      historyPos = 0;
    }
    goTo(target, -1, options);
  }

  function openQuote(desiredId, nextScope = {}, { pushUrl = false, historyState = null, keepIndex = false } = {}) {
    clearTimeout(transitionTimer);
    transitioning = false;
    clearCardMotion($('quoteReader'));
    active = true;
    scope = { ...nextScope };
    items = Common.select('quote', getRecords(), scope);

    const desired = desiredId != null ? String(desiredId) : null;
    const found = desired ? items.findIndex(item => String(item.id) === desired) : -1;

    if (!items.length) {
      showEmpty('当前范围暂无摘句', '可返回浏览，清除筛选或收录新的摘句。');
      return false;
    }
    if (!keepIndex && desired && found < 0) {
      showEmpty('这条摘句不存在或不在当前范围', '内容可能已删除，或不符合当前筛选。返回浏览可以查看现有收录。');
      return false;
    }

    index = keepIndex ? Math.min(index, items.length - 1) : found >= 0 ? found : 0;
    resetHistory(index);
    fill(items[index], { pushUrl, historyState });
    return true;
  }

  function closeView() {
    active = false;
    stopTyping();
    clearTimeout(transitionTimer);
    transitioning = false;
    closeQuick();
  }

  // 绑定阅读器内部交互事件
  $('readerHome').onclick = event => {
    event.preventDefault();
    onReturnHome?.();
  };
  const emptyBack = $('readerEmptyBack');
  if (emptyBack) {
    emptyBack.onclick = event => {
      event.preventDefault();
      onReturnHome?.();
    };
  }

  $('nextItem').onclick = () => next();
  $('prevItem').onclick = () => previous();

  $('readerLike').onclick = () => {
    if (!items[index]) return;
    try {
      const liked = Common.toggleLike(items[index].id);
      syncLike();
      const btn = $('readerLike');
      btn.classList.remove('is-like-pop');
      if (liked) {
        void btn.offsetWidth;
        btn.classList.add('is-like-pop');
      }
      onLikeChange?.(items[index].id, liked);
    } catch (err) {
      Common.toast(Common.errorMessage(err), true);
    }
  };

  $('readerAuthor').onclick = event => openQuick(event.currentTarget);
  $('readerSourceMeta').onclick = event => openQuick(event.currentTarget);
  const noteBtnEl = $('readerNoteBtn');
  if (noteBtnEl) {
    noteBtnEl.onclick = event => {
      event.stopPropagation();
      const wrap = $('readerNoteWrap');
      if (!wrap) return;
      const open = wrap.classList.toggle('is-open');
      noteBtnEl.setAttribute('aria-expanded', String(open));
    };
  }
  document.addEventListener('click', event => {
    const wrap = $('readerNoteWrap');
    if (wrap?.classList.contains('is-open') && !wrap.contains(event.target)) {
      wrap.classList.remove('is-open');
      $('readerNoteBtn')?.setAttribute('aria-expanded', 'false');
    }
  });
  $('readerTags').onclick = event => {
    const button = event.target.closest('[data-quick-type]');
    if (button) openQuick(button);
  };

  $('readerQuickClose').onclick = closeQuick;
  $('readerQuickPanel').addEventListener('cancel', event => { event.preventDefault(); closeQuick(); });
  $('readerQuickPanel').onclick = event => { if (event.target === $('readerQuickPanel')) closeQuick(); };
  $('readerQuickList').onclick = event => {
    if (event.target.closest('[data-quick-more]')) {
      quickLimit += 60;
      renderQuickRows();
      return;
    }
    const button = event.target.closest('[data-quick-id]');
    if (!button) return;
    scope = quickScope;
    items = Common.select('quote', getRecords(), scope);
    index = items.findIndex(item => String(item.id) === button.dataset.quickId);
    resetHistory(index);
    fill(items[index]);
  };

  $('readerEdit').onclick = () => { if (items[index]) onEdit?.(items[index]); };
  $('readerDelete').onclick = () => { if (items[index]) onDelete?.(items[index]); };
  $('readerRetry').onclick = () => onRetry?.();

  // 全局键盘、滚轮与触摸手势（仅在阅读器处于激活态时生效）
  window.addEventListener('keydown', event => {
    if (!active || modalOpen() || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.target.closest('input,textarea,select,[contenteditable="true"]')) return;
    if (event.key === 'Escape') { onReturnHome?.(); return; }
    if (getSelection()?.toString()) return;
    if (event.key === 'ArrowRight') { event.preventDefault(); next(); }
    if (event.key === 'ArrowLeft') { event.preventDefault(); previous(); }
  });

  window.addEventListener('wheel', event => {
    if (!active || modalOpen() || $('readerDock').hidden || transitioning || event.ctrlKey || getSelection()?.toString() || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
    const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? innerHeight : 1);
    const atTop = scrollY <= 2;
    const atBottom = scrollY + innerHeight >= document.documentElement.scrollHeight - 2;
    if ((delta > 0 && !atBottom) || (delta < 0 && !atTop)) {
      wheelTotal = 0;
      return;
    }
    const now = performance.now();
    if (now < wheelUntil) return;
    if (now - wheelLast > 200 || Math.sign(delta) !== Math.sign(wheelTotal)) wheelTotal = 0;
    wheelLast = now;
    wheelTotal += delta;
    if (Math.abs(wheelTotal) >= 20) {
      event.preventDefault();
      wheelTotal > 0 ? next() : previous();
      wheelTotal = 0;
      wheelUntil = now + 340;
    }
  }, { passive: false });

  // 移动端精致跟手左右滑卡（彻底避开微信/手机浏览器下拉刷新冲突；纵向留给正文自然滚动）
  window.addEventListener('touchstart', event => {
    if (!active || transitioning || modalOpen() || items.length < 2 || event.touches.length !== 1) {
      touch = null;
      return;
    }
    if (event.target.closest('button,a,input,textarea,select')) {
      touch = null;
      return;
    }
    const t = event.touches[0];
    // 避开屏幕左右 20px 边缘，避免与系统侧滑返回手势冲突
    if (t.clientX < 20 || t.clientX > innerWidth - 20) {
      touch = null;
      return;
    }
    touch = {
      x: t.clientX,
      y: t.clientY,
      lastX: t.clientX,
      lastTime: performance.now(),
      velocity: 0,
      locked: null
    };
  }, { passive: true });

  window.addEventListener('touchmove', event => {
    if (!touch || !active || transitioning || modalOpen() || event.touches.length !== 1) return;
    if (getSelection()?.toString()) {
      touch = null;
      return;
    }
    const t = event.touches[0];
    const dx = t.clientX - touch.x;
    const dy = t.clientY - touch.y;

    if (!touch.locked) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      if (Math.abs(dx) > Math.abs(dy) * 1.15) {
        touch.locked = 'x';
        const card = $('quoteReader');
        clearCardMotion(card);
        card?.classList.add('is-swiping');
      } else {
        touch.locked = 'y';
        return;
      }
    }

    if (touch.locked !== 'x') return;
    event.preventDefault();

    const now = performance.now();
    const dt = Math.max(4, now - touch.lastTime);
    touch.velocity = (t.clientX - touch.lastX) / dt;
    touch.lastX = t.clientX;
    touch.lastTime = now;

    const card = $('quoteReader');
    if (!card || Common.reducedMotion(getSettings().motion)) return;
    const threshold = Math.min(104, innerWidth * 0.26);
    const fillDist = Math.min(190, innerWidth * 0.48);
    const pose = computeArcPose(dx * 0.96);
    card.style.transform = `translate3d(${pose.tx.toFixed(1)}px, ${pose.ty.toFixed(1)}px, 0) rotate(${pose.rot.toFixed(2)}deg)`;
    card.style.opacity = pose.op.toFixed(3);
    syncDockSwipe(dx, fillDist, threshold);
  }, { passive: false });

  const finishTouchSwipe = event => {
    if (!touch) return;
    const state = touch;
    touch = null;
    if (state.locked !== 'x' || !active || modalOpen()) {
      resetDockSwipe();
      return;
    }

    const endX = event.changedTouches?.[0]?.clientX ?? state.lastX;
    const dx = endX - state.x;
    const threshold = Math.min(104, innerWidth * 0.26);
    const fastFlick = Math.abs(state.velocity) > 0.45 && Math.abs(dx) > 36;
    const card = $('quoteReader');

    if (Math.abs(dx) >= threshold || fastFlick) {
      if (dx < 0) next({ fromSwipe: true, swipeTx: dx * 0.96 });
      else previous({ fromSwipe: true, swipeTx: dx * 0.96 });
      return;
    }

    // 未达切卡阈值时卡片与底部按钮同步带轻回弹复位
    resetDockSwipe();
    if (card) {
      card.classList.remove('is-swiping');
      card.classList.add('is-spring-back');
      card.style.transform = 'translate3d(0, 0, 0) rotate(0deg)';
      card.style.opacity = '1';
      clearTimeout(swipeCleanupTimer);
      swipeCleanupTimer = setTimeout(() => clearCardMotion(card), 380);
    }
  };

  window.addEventListener('touchend', finishTouchSwipe, { passive: true });
  window.addEventListener('touchcancel', finishTouchSwipe, { passive: true });

  // 电脑端鼠标同样支持按住卡片左右轻滑切卡，并与底部 < / > 按钮实时联动
  let mouseDrag = null;
  const quoteCardEl = $('quoteReader');
  if (quoteCardEl) {
    quoteCardEl.addEventListener('pointerdown', event => {
      if (event.pointerType !== 'mouse' || event.button !== 0) return;
      if (!active || transitioning || modalOpen() || items.length < 2) return;
      if (event.target.closest('button,a,input,textarea,select')) return;
      mouseDrag = {
        id: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        lastX: event.clientX,
        lastTime: performance.now(),
        velocity: 0,
        dragging: false
      };
    });

    window.addEventListener('pointermove', event => {
      if (!mouseDrag || event.pointerId !== mouseDrag.id) return;
      const dx = event.clientX - mouseDrag.x;
      const dy = event.clientY - mouseDrag.y;

      if (!mouseDrag.dragging) {
        if (Math.abs(dx) < 12 && Math.abs(dy) < 12) return;
        if (Math.abs(dx) > Math.abs(dy) * 1.25) {
          mouseDrag.dragging = true;
          clearCardMotion(quoteCardEl);
          quoteCardEl.classList.add('is-swiping');
          try { getSelection()?.removeAllRanges(); } catch {}
        } else {
          mouseDrag = null;
          return;
        }
      }

      const now = performance.now();
      const dt = Math.max(4, now - mouseDrag.lastTime);
      mouseDrag.velocity = (event.clientX - mouseDrag.lastX) / dt;
      mouseDrag.lastX = event.clientX;
      mouseDrag.lastTime = now;

      if (Common.reducedMotion(getSettings().motion)) return;
      const threshold = 135;
      const fillDist = 260;
      const pose = computeArcPose(dx * 0.92);
      quoteCardEl.style.transform = `translate3d(${pose.tx.toFixed(1)}px, ${pose.ty.toFixed(1)}px, 0) rotate(${pose.rot.toFixed(2)}deg)`;
      quoteCardEl.style.opacity = pose.op.toFixed(3);
      syncDockSwipe(dx, fillDist, threshold);
    });

    const endMouseDrag = event => {
      if (!mouseDrag || event.pointerId !== mouseDrag.id) return;
      const state = mouseDrag;
      mouseDrag = null;
      if (!state.dragging) return;

      const dx = event.clientX - state.x;
      const threshold = 135;
      const fastFlick = Math.abs(state.velocity) > 0.55 && Math.abs(dx) > 42;
      if (Math.abs(dx) >= threshold || fastFlick) {
        if (dx < 0) next({ fromSwipe: true, swipeTx: dx * 0.92 });
        else previous({ fromSwipe: true, swipeTx: dx * 0.92 });
        return;
      }

      resetDockSwipe();
      quoteCardEl.classList.remove('is-swiping');
      quoteCardEl.classList.add('is-spring-back');
      quoteCardEl.style.transform = 'translate3d(0, 0, 0) rotate(0deg)';
      quoteCardEl.style.opacity = '1';
      clearTimeout(swipeCleanupTimer);
      swipeCleanupTimer = setTimeout(() => clearCardMotion(quoteCardEl), 380);
    };

    window.addEventListener('pointerup', endMouseDrag);
    window.addEventListener('pointercancel', endMouseDrag);
  }

  document.addEventListener('sanqian-settings-change', event => {
    if (!active) return;
    updatePosition();
    updateAmbientColors();
    if (items[index] && ['typewriter', 'typingSpeed', 'motion', 'reload'].includes(event.detail.changed)) {
      typeQuote(items[index].content);
    }
  });

  window.addEventListener('storage', event => {
    if (!active) return;
    if (event.key === STORAGE_KEYS.likes) syncLike();
  });

  window.addEventListener('pagehide', () => {
    stopTyping();
    clearTimeout(transitionTimer);
    clearTimeout(swipeCleanupTimer);
  });

  return {
    isActive: () => active,
    currentItem: () => items[index] || null,
    getScope: () => scope,
    openQuote,
    closeView,
    showEmpty,
    syncLike,
    refreshBrowseMode: () => {
      if (active) updatePosition();
    }
  };
}
