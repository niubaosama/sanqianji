/**
 * 首页流动长廊引擎（Traffic Stage）
 * 负责卡片槽位复用、多行不重复渐进滚动（最多 20 行）、单行按住/拖动暂停、
 * 屏外自动暂停节能（IntersectionObserver）与静态等宽网格切换。
 */
import { cleanSource, likes, readerUrl } from '../core/common.js?v=0.11.8';
import { toHTML as keywordsToHTML } from '../core/keywords.js?v=0.11.8';

const MAX_LANES = 20;
const BATCH_APPEND_ROWS = 2;
const GRID_BATCH_SIZE = 36;

// 内联卡片图标 SVG：避免滚动追加新行时调用 lucide.createIcons() 造成主线程阻塞
const ICON_HEART = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/></svg>';
const ICON_COPY = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>';
const ICON_PENCIL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg>';
const ICON_TRASH = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg>';

let root = null;
const lanes = [];
const grid = document.createElement('div');
grid.className = 'traffic-grid';
const sentinel = document.createElement('div');
sentinel.className = 'traffic-sentinel';
sentinel.setAttribute('aria-hidden', 'true');

let slot = 0;
let current = null;
let laneGroups = [];
let renderedRows = 0;
let gridItems = [];
let gridRendered = 0;
let isGridMode = false;
let appendQueueRaf = 0;
let prewarmTimer = 0;
let observersBound = false;
let laneVisObserver = null;
let sentinelObserver = null;
let suppressClickUntil = 0;

// 判断全局是否处于暂停态
function isGloballyPaused() {
  return (
    document.body.dataset.activeView !== 'quote' ||
    document.body.classList.contains('in-reader') ||
    document.hidden ||
    document.documentElement.classList.contains('modal-open') ||
    document.body.classList.contains('lightbox-open') ||
    document.body.dataset.flowPaused === 'true' ||
    document.body.dataset.flowSelecting === 'true'
  );
}

// 同步单条轨道的播放/暂停态（兼顾全局暂停、按住/拖动交互与视口可见性）
function syncLanePlayback(lane) {
  if (!lane?.animation) return;
  const shouldPause =
    isGloballyPaused() ||
    lane.node.hidden ||
    root?.hidden ||
    lane.interacting ||
    lane.inView === false;
  if (shouldPause) lane.animation.pause();
  else lane.animation.play();
}

// 沿轨道方向按像素偏移推进动画进度（正值向右推，负值向左推）
function shiftLaneByPx(lane, deltaPx) {
  if (!lane?.animation || !lane.distance) return;
  const duration = lane.animation.effect?.getTiming?.().duration;
  if (!Number.isFinite(duration) || duration <= 0) return;
  const sign = lane.direction === 'reverse' ? 1 : -1;
  const deltaTime = (deltaPx / lane.distance) * duration * sign;
  const cur = Number(lane.animation.currentTime) || 0;
  lane.animation.currentTime = ((cur + deltaTime) % duration + duration) % duration;
}

// 给每条流动轨道绑定按住即停 + 桌面端鼠标拖拽 & 移动端左右滑动加速（带惯性衰减）
function bindLaneScrub(lane) {
  let activeId = null;
  let startX = 0;
  let startY = 0;
  let lastX = 0;
  let lastTime = 0;
  let velocity = 0;
  let dragging = false;
  let inertiaRaf = 0;

  const stopInertia = () => {
    if (inertiaRaf) {
      cancelAnimationFrame(inertiaRaf);
      inertiaRaf = 0;
    }
  };

  const releaseInteraction = () => {
    lane.interacting = false;
    lane.node.classList.remove('is-holding', 'is-dragging');
    syncLanePlayback(lane);
  };

  const runInertia = () => {
    let prev = performance.now();
    const tick = now => {
      const dt = Math.min(32, now - prev);
      prev = now;
      shiftLaneByPx(lane, velocity * dt);
      velocity *= 0.92;
      if (Math.abs(velocity) > 0.04) {
        inertiaRaf = requestAnimationFrame(tick);
      } else {
        inertiaRaf = 0;
        releaseInteraction();
      }
    };
    inertiaRaf = requestAnimationFrame(tick);
  };

  lane.node.addEventListener('pointerdown', event => {
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    if (event.target.closest('button')) return;
    stopInertia();
    activeId = event.pointerId;
    startX = lastX = event.clientX;
    startY = event.clientY;
    lastTime = performance.now();
    velocity = 0;
    dragging = false;
    // 按下即暂停对应行流动，松手或惯性结束后自动恢复
    lane.interacting = true;
    lane.node.classList.add('is-holding');
    lane.animation?.pause();
  });

  lane.node.addEventListener('pointermove', event => {
    if (event.pointerId !== activeId) return;
    const dx = event.clientX - lastX;
    const totalX = event.clientX - startX;
    const totalY = event.clientY - startY;

    if (!dragging) {
      if (Math.abs(totalX) > 6 && Math.abs(totalX) > Math.abs(totalY)) {
        dragging = true;
        lane.node.classList.add('is-dragging');
        try { lane.node.setPointerCapture(event.pointerId); } catch {}
      } else if (Math.abs(totalY) > 12) {
        // 纵向滚动页面时及时释放按住暂停态，避免卡住行动画
        activeId = null;
        releaseInteraction();
        return;
      } else {
        return;
      }
    }

    const now = performance.now();
    const dt = Math.max(4, now - lastTime);
    shiftLaneByPx(lane, dx * 1.35);
    velocity = (dx * 1.35) / dt;
    lastX = event.clientX;
    lastTime = now;
  });

  const endDrag = event => {
    if (event.pointerId !== activeId) return;
    activeId = null;
    if (dragging) {
      dragging = false;
      lane.node.classList.remove('is-dragging');
      suppressClickUntil = performance.now() + 260;
      if (Math.abs(velocity) > 0.08) {
        runInertia();
        return;
      }
    }
    releaseInteraction();
  };

  lane.node.addEventListener('pointerup', endDrag);
  lane.node.addEventListener('pointercancel', endDrag);
  lane.node.addEventListener('lostpointercapture', event => {
    if (event.pointerId === activeId && !dragging) {
      activeId = null;
      releaseInteraction();
    }
  });

  // 桌面端触控板横向滑动或 Shift+滚轮直接加速该行流动
  lane.node.addEventListener('wheel', event => {
    const horiz = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : (event.shiftKey ? event.deltaY : 0);
    if (!horiz) return;
    event.preventDefault();
    stopInertia();
    shiftLaneByPx(lane, -horiz * 1.4);
  }, { passive: false });
}

function createCard() {
  const node = document.createElement('article');
  node.className = 'flow-card';
  node.dataset.slot = String(++slot);
  node.innerHTML =
    '<div class="flow-card-link">' +
      '<div class="flow-card-top"><div class="flow-tags"></div><span class="flow-source"></span></div>' +
      '<blockquote></blockquote>' +
    '</div>' +
    '<div class="flow-card-bottom">' +
      '<div class="card-utilities">' +
        '<button class="flow-likes" type="button">' + ICON_HEART + '<span>0</span></button>' +
        '<button class="card-copy" type="button" aria-label="复制摘句" title="复制完整摘句">' + ICON_COPY + '</button>' +
      '</div>' +
      '<a class="card-read"><strong></strong></a>' +
    '</div>' +
    '<div class="item-actions">' +
      '<button type="button" data-action="edit" data-type="quote" aria-label="编辑">' + ICON_PENCIL + '</button>' +
      '<button class="danger" type="button" data-action="delete" data-type="quote" aria-label="删除">' + ICON_TRASH + '</button>' +
    '</div>';

  node.parts = {
    tags: node.querySelector('.flow-tags'),
    source: node.querySelector('.flow-source'),
    quote: node.querySelector('blockquote'),
    like: node.querySelector('.flow-likes'),
    count: node.querySelector('.flow-likes span'),
    copy: node.querySelector('.card-copy'),
    read: node.querySelector('.card-read'),
    author: node.querySelector('.card-read strong'),
    actions: [...node.querySelectorAll('[data-action]')]
  };
  return node;
}

function fillCard(node, item, scope, duplicate) {
  const p = node.parts;
  const id = String(item.id);
  const href = readerUrl('quote', id, scope);

  if (node.item?.content !== item.content) {
    p.quote.innerHTML = keywordsToHTML(item.content, { limit: 3 });
  }

  const tags = item.tags.slice(0, 2);
  while (p.tags.children.length < tags.length) p.tags.appendChild(document.createElement('span'));
  while (p.tags.children.length > tags.length) p.tags.lastElementChild.remove();
  tags.forEach((tag, i) => {
    p.tags.children[i].textContent = tag;
    p.tags.children[i].dataset.tagName = tag;
  });

  const author = (item.author || '').trim();
  const source = cleanSource(item.source);
  // 有作者时右上显出处、右下显作者；无作者有出处时用出处顶替；两者皆无兜底显示“来路不明”
  p.source.textContent = author ? source : '';
  p.source.title = author ? source : '';
  p.author.textContent = author || source || '来路不明';

  node.dataset.readerUrl = href;
  node.dataset.itemId = id;

  p.read.href = href;
  p.read.setAttribute('aria-label', '阅读全文：' + item.content);
  p.read.title = '阅读全文';
  p.like.dataset.likeId = p.copy.dataset.copyId = id;
  p.actions.forEach(button => { button.dataset.id = id; });

  const liked = current.likes.has(id);
  p.like.classList.toggle('liked', liked);
  p.like.setAttribute('aria-pressed', String(liked));
  p.like.setAttribute('aria-label', liked ? '取消喜欢' : '喜欢');
  p.count.textContent = liked ? '1' : '0';

  node.hidden = false;
  if (duplicate) node.setAttribute('aria-hidden', 'true');
  else node.removeAttribute('aria-hidden');
  node.querySelectorAll('a,button').forEach(el => { el.tabIndex = duplicate ? -1 : 0; });
  node.item = item;
}

// 卡片槽位只增不重建，筛选、随机和字体设置仅就地更新内容
function fillSet(set, items, scope, duplicate = false) {
  let created = false;
  while (set.children.length < items.length) {
    set.appendChild(createCard());
    created = true;
  }
  [...set.children].forEach((node, i) => {
    if (i < items.length) fillCard(node, items[i], scope, duplicate);
    else {
      node.hidden = true;
      node.item = null;
    }
  });
  return created;
}

function createLane(index) {
  const node = document.createElement('div');
  const track = document.createElement('div');
  node.className = 'traffic-lane';
  track.className = 'lane-track';

  const first = document.createElement('div');
  const mirror = document.createElement('div');
  first.className = mirror.className = 'lane-set';
  mirror.setAttribute('aria-hidden', 'true');

  track.append(first, mirror);
  node.appendChild(track);
  root.insertBefore(node, sentinel);

  const lane = {
    node,
    track,
    first,
    mirror,
    animation: null,
    distance: 0,
    interacting: false,
    inView: true,
    baseSpeed: 18 + Math.random() * 22,
    direction: index % 2 === 0 ? 'normal' : 'reverse'
  };
  node.classList.add('is-in-view');
  node._laneRef = lane;
  track.dataset.lane = String(index);
  bindLaneScrub(lane);
  laneVisObserver?.observe(node);
  return lane;
}

function animateLane(lane, cardCount) {
  // 直接按卡片宽与间距计算轨道总长，彻底消除 getBoundingClientRect 引起的强制同步回流
  const distance = current?.cardWidth && cardCount
    ? cardCount * (current.cardWidth + current.gap)
    : lane.first.getBoundingClientRect().width;
  if (!distance) return;
  const speedVal = (lane.baseSpeed * Number(current.speed)) / 100;
  const speedKey = speedVal.toFixed(2);
  const duration = (distance / speedVal) * 1000;

  // 若轨道距离与速度未变，直接复用现有动画，避免从网格切回卡片流时重建动画导致瞬时闪烁卡顿
  if (lane.animation && lane.distance === distance && lane.track.dataset.speed === speedKey) {
    return;
  }

  let initialOffset = Math.random() * duration;
  if (lane.animation) {
    const timing = lane.animation.effect?.getTiming?.() || {};
    const prevDuration = timing.duration || duration;
    const prevDelay = Number(timing.delay) || 0;
    const activeTime = (Number(lane.animation.currentTime) || 0) - prevDelay;
    const progress = prevDuration > 0 ? ((activeTime % prevDuration) + prevDuration) % prevDuration / prevDuration : 0;
    initialOffset = progress * duration;
    lane.animation.cancel();
  }

  // 使用负 delay 让动画首帧即位于目标偏移，零 translateX(0) 闪烁跳动
  lane.animation = lane.track.animate(
    [{ transform: 'translateX(0)' }, { transform: 'translateX(-' + distance + 'px)' }],
    { duration, delay: -initialOffset, iterations: Infinity, easing: 'linear', direction: lane.direction }
  );
  lane.animation.id = 'sanqian-lane-' + lane.track.dataset.lane;
  lane.distance = distance;
  lane.track.dataset.speed = speedKey;
}

// 渲染单条轨道行
function renderSingleLane(i) {
  const lane = lanes[i] || (lanes[i] = createLane(i));
  lane.node.hidden = false;
  lane.interacting = false;
  lane.node.classList.remove('is-holding', 'is-dragging');
  fillSet(lane.first, laneGroups[i], current.scope);
  fillSet(lane.mirror, laneGroups[i], current.scope, true);
  animateLane(lane, laneGroups[i].length);
  syncLanePlayback(lane);
}

// 渲染指定区间内的轨道行（内联 SVG 无需扫描全页 Lucide，无强制回流）
function renderLaneRange(fromIndex, toIndex) {
  for (let i = fromIndex; i < toIndex; i++) {
    renderSingleLane(i);
  }
  renderedRows = Math.max(renderedRows, toIndex);
  sentinel.hidden = renderedRows >= laneGroups.length;
}

// 分帧逐行追加（每帧仅建 1 行），追加完若哨兵仍在视口预加载区内则自动继续，直到滚出或达 20 行上限
function appendMoreLanes(count = BATCH_APPEND_ROWS) {
  if (!current || renderedRows >= laneGroups.length) {
    sentinel.hidden = true;
    return;
  }
  let remaining = Math.min(count, laneGroups.length - renderedRows);
  if (appendQueueRaf) return;
  const step = () => {
    appendQueueRaf = 0;
    if (!current || renderedRows >= laneGroups.length) {
      sentinel.hidden = true;
      return;
    }
    renderSingleLane(renderedRows);
    renderedRows++;
    remaining--;
    sentinel.hidden = renderedRows >= laneGroups.length;
    if (renderedRows < laneGroups.length) {
      if (remaining > 0 || sentinel.getBoundingClientRect().top <= innerHeight + 700) {
        appendQueueRaf = requestAnimationFrame(step);
      }
    }
  };
  appendQueueRaf = requestAnimationFrame(step);
}

// 首屏完成后的后台空闲预热：每 24ms 静默构建 1 条剩余屏外轨道（屏外行默认隐藏暂停，零掉帧，彻底解决手机快速滑动空白等待）
function schedulePrewarmLanes() {
  clearTimeout(prewarmTimer);
  if (!current || isGridMode || renderedRows >= laneGroups.length) return;
  prewarmTimer = setTimeout(() => {
    prewarmTimer = 0;
    if (!current || isGridMode || renderedRows >= laneGroups.length) return;
    if (document.hidden || document.body.classList.contains('in-reader')) return;
    if (!appendQueueRaf) {
      renderSingleLane(renderedRows);
      renderedRows++;
      sentinel.hidden = renderedRows >= laneGroups.length;
    }
    if (renderedRows < laneGroups.length) schedulePrewarmLanes();
  }, 24);
}
// 静态网格增量追加（只创建/填充新增卡片，绝不重写已有卡片，触底自动懒加载）
function appendMoreGrid(count = GRID_BATCH_SIZE) {
  if (!current || !isGridMode || gridRendered >= gridItems.length) {
    sentinel.hidden = true;
    return;
  }
  const nextEnd = Math.min(gridItems.length, gridRendered + count);
  while (grid.children.length < nextEnd) {
    grid.appendChild(createCard());
  }
  for (let i = gridRendered; i < nextEnd; i++) {
    fillCard(grid.children[i], gridItems[i], current.scope, false);
  }
  gridRendered = nextEnd;
  sentinel.hidden = gridRendered >= gridItems.length;
}

// 统一触底续载入口（同时支持流动长廊分帧追加与静态网格自动懒加载）
function triggerSentinelLoad() {
  if (!current || !root || root.hidden || document.body.classList.contains('in-reader')) return;
  if (isGridMode) {
    if (gridRendered < gridItems.length) appendMoreGrid(GRID_BATCH_SIZE);
  } else if (renderedRows < laneGroups.length) {
    appendMoreLanes(BATCH_APPEND_ROWS);
  }
}
export function syncPlayback() {
  if (!root) return;
  lanes.forEach(syncLanePlayback);
}

export function initTraffic() {
  root = document.getElementById('trafficStage');
  if (!root) return;
  root.replaceChildren(grid, sentinel);
  sentinel.hidden = true;

  if (!observersBound) {
    observersBound = true;
    root.addEventListener('click', event => {
      if (performance.now() < suppressClickUntil) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    }, true);

    // 向下滚动提前 700px 静默续载（IntersectionObserver + passive scroll 双保险，流动长廊与静态网格共用）
    const checkNeedMore = () => {
      if (!current || !root || root.hidden || document.body.classList.contains('in-reader')) return;
      if (sentinel.hidden) return;
      if (sentinel.getBoundingClientRect().top <= innerHeight + 700) {
        triggerSentinelLoad();
      }
    };

    if ('IntersectionObserver' in window) {
      laneVisObserver = new IntersectionObserver(entries => {
        entries.forEach(entry => {
          const lane = entry.target._laneRef;
          if (!lane) return;
          lane.inView = entry.isIntersecting;
          lane.node.classList.toggle('is-in-view', entry.isIntersecting);
          syncLanePlayback(lane);
        });
      }, { rootMargin: '750px 0px' });

      sentinelObserver = new IntersectionObserver(entries => {
        if (entries.some(entry => entry.isIntersecting)) {
          triggerSentinelLoad();
        }
      }, { rootMargin: '1100px 0px' });
      sentinelObserver.observe(sentinel);
    }

    window.addEventListener('scroll', checkNeedMore, { passive: true });

    new MutationObserver(syncPlayback).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    new MutationObserver(syncPlayback).observe(document.body, {
      attributes: true,
      attributeFilter: ['class', 'data-flow-paused', 'data-flow-selecting', 'data-page-hidden', 'data-active-view']
    });
    document.addEventListener('visibilitychange', syncPlayback);
  }
}

export function renderTrafficStage(items, { scope, speed, limit }) {
  if (!root) initTraffic();
  if (appendQueueRaf) {
    cancelAnimationFrame(appendQueueRaf);
    appendQueueRaf = 0;
  }
  clearTimeout(prewarmTimer);
  prewarmTimer = 0;
  const isMobile = innerWidth <= 640;
  const gap = isMobile ? 10 : 14;
  const cardHeight = isMobile ? 164 : 172;
  const width = Math.min(396, isMobile ? Math.min(320, innerWidth - 28) : innerWidth - 32);
  current = { scope, speed, likes: likes(), cardWidth: width, gap };
  root.hidden = false;
  const availableWidth = Math.max(1, root.clientWidth - (isMobile ? 28 : 32));
  const columns = Math.max(1, Math.floor((availableWidth + gap) / (width + gap)));
  const fixed = limit != null || items.length <= Math.max(3, columns);

  root.style.setProperty('--card-width', width + 'px');
  root.style.setProperty('--grid-columns', columns);
  root.classList.toggle('quote-grid', fixed);
  root.classList.toggle('empty', !items.length);
  root.hidden = !items.length;
  grid.hidden = !fixed;
  isGridMode = fixed;
  gridItems = [];
  gridRendered = 0;
  sentinel.hidden = true;
  laneGroups = [];
  renderedRows = 0;
  lanes.forEach(lane => {
    lane.node.hidden = true;
    lane.interacting = false;
    lane.node.classList.remove('is-holding', 'is-dragging');
  });

  if (!items.length) {
    syncPlayback();
    return { fixed: true, shown: 0 };
  }

  if (fixed) {
    gridItems = items;
    const initialCount = Math.min(items.length, GRID_BATCH_SIZE);
    fillSet(grid, items.slice(0, initialCount), scope);
    gridRendered = initialCount;
    sentinel.hidden = gridRendered >= gridItems.length;
    syncPlayback();
    return { fixed: true, shown: gridRendered };
  }

  // 计算不重复多行切分：最多 20 行，单行 6-8 张不重复卡片（宽约 6500px，视野内零重复且显存占用极低）
  const minPerLane = Math.max(columns + 2, isMobile ? 5 : 6);
  const maxPerLane = isMobile ? 6 : 8;
  const maxPossibleRows = Math.max(1, Math.floor(items.length / minPerLane));
  const totalRows = Math.min(MAX_LANES, maxPossibleRows);
  const perLane = Math.min(maxPerLane, Math.max(minPerLane, Math.floor(items.length / totalRows)));

  const totalShown = Math.min(items.length, totalRows * perLane);
  laneGroups = [];
  for (let r = 0; r < totalRows; r++) {
    const slice = items.slice(r * perLane, Math.min(totalShown, (r + 1) * perLane));
    if (slice.length) laneGroups.push(slice);
  }

  // 首屏先渲染覆盖可视区 + 2 行的数量，后续随页面向下滚动自动追加
  const visibleRows = Math.max(3, Math.ceil((innerHeight - 110) / (cardHeight + gap)));
  const initialRows = Math.min(laneGroups.length, Math.max(5, visibleRows + 2));
  renderLaneRange(0, initialRows);

  syncPlayback();
  schedulePrewarmLanes();
  return { fixed: false, shown: totalShown };
}
