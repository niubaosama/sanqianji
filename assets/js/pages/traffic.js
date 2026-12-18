/**
 * 首页流动长廊引擎（Traffic Stage）
 * 负责卡片槽位复用、自适应多行流动动画（Web Animations API）与静态等宽网格切换。
 */
import { cleanSource, likes, readerUrl } from '../core/common.js?v=0.11.5';
import { toHTML as keywordsToHTML } from '../core/keywords.js?v=0.11.5';

let root = null;
const lanes = [];
const grid = document.createElement('div');
grid.className = 'traffic-grid';

let slot = 0;
let current = null;
let observersBound = false;
let suppressClickUntil = 0;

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

// 给每条流动轨道绑定桌面端鼠标拖拽 & 移动端左右滑动加速（带惯性衰减）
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
  });

  lane.node.addEventListener('pointermove', event => {
    if (event.pointerId !== activeId) return;
    const dx = event.clientX - lastX;
    const totalX = event.clientX - startX;
    const totalY = event.clientY - startY;

    if (!dragging) {
      if (Math.abs(totalX) > 8 && Math.abs(totalX) > Math.abs(totalY)) {
        dragging = true;
        lane.node.classList.add('is-dragging');
        try { lane.node.setPointerCapture(event.pointerId); } catch {}
      } else if (Math.abs(totalY) > 12) {
        activeId = null;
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
      if (Math.abs(velocity) > 0.08) runInertia();
    }
  };

  lane.node.addEventListener('pointerup', endDrag);
  lane.node.addEventListener('pointercancel', endDrag);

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
        '<button class="flow-likes" type="button"><i data-lucide="heart"></i><span>0</span></button>' +
        '<button class="card-copy" type="button" aria-label="复制摘句" title="复制完整摘句"><i data-lucide="copy"></i></button>' +
      '</div>' +
      '<a class="card-read"><strong></strong></a>' +
    '</div>' +
    '<div class="item-actions">' +
      '<button type="button" data-action="edit" data-type="quote" aria-label="编辑"><i data-lucide="pencil"></i></button>' +
      '<button class="danger" type="button" data-action="delete" data-type="quote" aria-label="删除"><i data-lucide="trash-2"></i></button>' +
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

  const source = cleanSource(item.source);
  p.source.textContent = source;
  p.source.title = source;
  p.author.textContent = item.author || '来自网络';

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
  while (set.children.length < items.length) set.appendChild(createCard());
  [...set.children].forEach((node, i) => {
    if (i < items.length) fillCard(node, items[i], scope, duplicate);
    else {
      node.hidden = true;
      node.item = null;
    }
  });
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
  root.appendChild(node);

  const lane = {
    node,
    track,
    first,
    mirror,
    animation: null,
    distance: 0,
    baseSpeed: 18 + Math.random() * 24,
    direction: Math.random() < 0.5 ? 'normal' : 'reverse'
  };
  track.dataset.lane = String(index);
  bindLaneScrub(lane);
  return lane;
}

function animateLane(lane) {
  const distance = lane.first.getBoundingClientRect().width;
  if (!distance) return;
  const duration = (distance / ((lane.baseSpeed * Number(current.speed)) / 100)) * 1000;

  if (!lane.animation) {
    lane.animation = lane.track.animate(
      [{ transform: 'translateX(0)' }, { transform: 'translateX(-' + distance + 'px)' }],
      { duration, iterations: Infinity, easing: 'linear', direction: lane.direction }
    );
    lane.animation.id = 'sanqian-lane-' + lane.track.dataset.lane;
    lane.animation.currentTime = Math.random() * duration;
  } else {
    const matrix = new DOMMatrixReadOnly(getComputedStyle(lane.track).transform);
    const oldX = matrix.m41;
    lane.animation.effect.setKeyframes([{ transform: 'translateX(0)' }, { transform: 'translateX(-' + distance + 'px)' }]);
    lane.animation.effect.updateTiming({ duration });
    const offset = ((-oldX % distance) + distance) % distance;
    lane.animation.currentTime = (lane.direction === 'reverse' ? 1 - offset / distance : offset / distance) * duration;
  }
  lane.distance = distance;
  lane.track.dataset.speed = ((lane.baseSpeed * Number(current.speed)) / 100).toFixed(2);
}

export function syncPlayback() {
  if (!root) return;
  const paused =
    document.body.dataset.activeView !== 'quote' ||
    document.hidden ||
    document.documentElement.classList.contains('modal-open') ||
    document.body.classList.contains('lightbox-open') ||
    document.body.dataset.flowPaused === 'true' ||
    document.body.dataset.flowSelecting === 'true';

  lanes.forEach(lane => {
    if (!lane.animation) return;
    if (paused || lane.node.hidden || root.hidden) lane.animation.pause();
    else lane.animation.play();
  });
}

export function initTraffic() {
  root = document.getElementById('trafficStage');
  if (!root) return;
  root.replaceChildren(grid);

  if (!observersBound) {
    observersBound = true;
    root.addEventListener('click', event => {
      if (performance.now() < suppressClickUntil) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    }, true);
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
  current = { scope, speed, likes: likes() };
  root.hidden = false;

  const isMobile = innerWidth <= 640;
  const gap = isMobile ? 10 : 14;
  const cardHeight = isMobile ? 164 : 172;
  const width = Math.min(396, isMobile ? Math.min(320, innerWidth - 28) : innerWidth - 32);
  const availableWidth = Math.max(1, root.clientWidth - (isMobile ? 28 : 32));
  const columns = Math.max(1, Math.floor((availableWidth + gap) / (width + gap)));
  const fixed = limit != null || items.length <= Math.max(3, columns);

  root.style.setProperty('--card-width', width + 'px');
  root.style.setProperty('--grid-columns', columns);
  root.className = 'traffic-stage' + (fixed ? ' quote-grid' : '') + (!items.length ? ' empty' : '');
  root.hidden = !items.length;
  grid.hidden = !fixed;
  lanes.forEach(lane => { lane.node.hidden = true; });

  if (!items.length) {
    syncPlayback();
    return { fixed: true, shown: 0 };
  }

  if (fixed) {
    const shown = limit == null ? items : items.slice(0, limit);
    fillSet(grid, shown, scope);
    syncPlayback();
    return { fixed: true, shown: shown.length };
  }

  const availableHeight =
    innerHeight -
    document.getElementById('topbar').getBoundingClientRect().height -
    document.querySelector('.site-footer').getBoundingClientRect().height -
    28;
  const rows = Math.min(
    Math.max(1, Math.floor((availableHeight + gap) / (cardHeight + gap))),
    Math.max(1, Math.floor(items.length / (columns + 1)))
  );

  // 窗口只保留有限槽位；随机切换可继续浏览完整候选池
  const shown = items.slice(0, Math.max(48, rows * (columns + 2)));
  const groups = Array.from({ length: rows }, () => []);
  shown.forEach((item, i) => groups[i % rows].push(item));

  for (let i = 0; i < rows; i++) {
    const lane = lanes[i] || (lanes[i] = createLane(i));
    lane.node.hidden = false;
    fillSet(lane.first, groups[i], scope);
    fillSet(lane.mirror, groups[i], scope, true);
    animateLane(lane);
  }

  syncPlayback();
  return { fixed: false, shown: shown.length };
}
