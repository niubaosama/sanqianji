(() => {
  const C = window.SANQIAN_CORE;
  const root = document.getElementById('trafficStage');
  const lanes = [], grid = document.createElement('div');
  grid.className = 'traffic-grid'; root.replaceChildren(grid);
  let slot = 0, current = null;
  function card() {
    const node = document.createElement('article');
    node.className = 'flow-card'; node.dataset.slot = String(++slot);
    node.innerHTML = '<div class="flow-card-link"><div class="flow-card-top"><div class="flow-tags"></div><span class="flow-source"></span></div><blockquote></blockquote></div><div class="flow-card-bottom"><div class="card-utilities"><button class="flow-likes" type="button"><i data-lucide="heart"></i><span>0</span></button><button class="card-copy" type="button" aria-label="复制摘句" title="复制完整摘句"><i data-lucide="copy"></i></button></div><a class="card-read"><strong></strong><i data-lucide="arrow-up-right"></i></a></div><div class="item-actions"><button type="button" data-action="edit" data-type="quote" aria-label="编辑"><i data-lucide="pencil"></i></button><button class="danger" type="button" data-action="delete" data-type="quote" aria-label="删除"><i data-lucide="trash-2"></i></button></div>';
    node.parts = {
      tags:node.querySelector('.flow-tags'), source:node.querySelector('.flow-source'), quote:node.querySelector('blockquote'),
      like:node.querySelector('.flow-likes'), count:node.querySelector('.flow-likes span'), copy:node.querySelector('.card-copy'),
      read:node.querySelector('.card-read'), author:node.querySelector('.card-read strong'), actions:[...node.querySelectorAll('[data-action]')]
    };
    return node;
  }
  function fill(node,item,scope,duplicate) {
    const p = node.parts, id = String(item.id), href = C.readerUrl('quote',id,scope);
    const contentChanged = node.item?.content !== item.content;
    if (contentChanged) p.quote.innerHTML = window.SANQIAN_KEYWORDS.toHTML(item.content,{limit:3});
    const tags = item.tags.slice(0,2);
    while (p.tags.children.length < tags.length) p.tags.appendChild(document.createElement('span'));
    while (p.tags.children.length > tags.length) p.tags.lastElementChild.remove();
    tags.forEach((tag,i) => { p.tags.children[i].textContent = tag; p.tags.children[i].dataset.tagName = tag; });
    const source = /^(网络|来源网络|网络观点)$/.test(item.source || '') ? '' : item.source || '';
    p.source.textContent = source; p.source.title = source; p.author.textContent = item.author || '来自网络';
    node.dataset.readerUrl = href; node.dataset.itemId = id; node.style.setProperty('--kind',item.kind === 'network' ? '#c97867' : '#6788d6');
    p.read.href = href; p.read.setAttribute('aria-label','阅读全文：' + item.content); p.read.title = '阅读全文';
    p.like.dataset.likeId = p.copy.dataset.copyId = id; p.actions.forEach(button => { button.dataset.id = id; });
    const liked = current.likes.has(id);
    p.like.classList.toggle('liked',liked); p.like.setAttribute('aria-pressed',String(liked));
    p.like.setAttribute('aria-label',liked ? '取消喜欢' : '喜欢'); p.count.textContent = liked ? '1' : '0';
    node.hidden = false;
    if (duplicate) node.setAttribute('aria-hidden','true'); else node.removeAttribute('aria-hidden');
    node.querySelectorAll('a,button').forEach(el => { el.tabIndex = duplicate ? -1 : 0; });
    node.item = item;
  }
  // 卡片槽位只增不重建，筛选、随机和字体设置只更新槽位内容。
  function fillSet(set,items,scope,duplicate = false) {
    while (set.children.length < items.length) set.appendChild(card());
    [...set.children].forEach((node,i) => {
      if (i < items.length) fill(node,items[i],scope,duplicate);
      else { node.hidden = true; node.item = null; }
    });
  }
  function createLane(index) {
    const node = document.createElement('div'), track = document.createElement('div');
    node.className = 'traffic-lane'; track.className = 'lane-track';
    const first = document.createElement('div'), mirror = document.createElement('div');
    first.className = mirror.className = 'lane-set'; mirror.setAttribute('aria-hidden','true');
    track.append(first,mirror); node.appendChild(track); root.appendChild(node);
    const lane = {node,track,first,mirror,animation:null,distance:0,baseSpeed:18+Math.random()*24,direction:Math.random()<.5 ? 'normal' : 'reverse'};
    track.dataset.lane = String(index); return lane;
  }
  function animate(lane) {
    const distance = lane.first.getBoundingClientRect().width;
    if (!distance) return;
    const duration = distance / (lane.baseSpeed * Number(current.speed) / 100) * 1000;
    if (!lane.animation) {
      lane.animation = lane.track.animate([{transform:'translateX(0)'},{transform:'translateX(-' + distance + 'px)'}],{duration,iterations:Infinity,easing:'linear',direction:lane.direction});
      lane.animation.id = 'sanqian-lane-' + lane.track.dataset.lane;
      lane.animation.currentTime = Math.random() * duration;
    } else {
      const matrix = new DOMMatrixReadOnly(getComputedStyle(lane.track).transform), oldX = matrix.m41;
      lane.animation.effect.setKeyframes([{transform:'translateX(0)'},{transform:'translateX(-' + distance + 'px)'}]);
      lane.animation.effect.updateTiming({duration});
      const offset = ((-oldX % distance) + distance) % distance;
      lane.animation.currentTime = (lane.direction === 'reverse' ? 1-offset/distance : offset/distance) * duration;
    }
    lane.distance = distance; lane.track.dataset.speed = (lane.baseSpeed * Number(current.speed) / 100).toFixed(2);
  }
  function syncPlayback() {
    const paused = document.body.dataset.activeView !== 'quote' || document.hidden || document.documentElement.classList.contains('modal-open') || document.body.classList.contains('lightbox-open') ||
      document.body.dataset.flowPaused === 'true' || document.body.dataset.flowSelecting === 'true';
    lanes.forEach(lane => { if (lane.animation) { if (paused || lane.node.hidden || root.hidden) lane.animation.pause(); else lane.animation.play(); } });
  }
  function render(items,{scope,speed,limit}) {
    current = {scope,speed,likes:C.likes()};
    root.hidden = false;
    const gap = innerWidth <= 600 ? 10 : 12, width = Math.min(396,innerWidth < 640 ? 304 : innerWidth-32);
    const availableWidth = Math.max(1,root.clientWidth-32), columns = Math.max(1,Math.floor((availableWidth+gap)/(width+gap)));
    const fixed = limit != null || items.length <= Math.max(3,columns);
    root.style.setProperty('--card-width',width + 'px'); root.style.setProperty('--grid-columns',columns);
    root.className = 'traffic-stage' + (fixed ? ' quote-grid' : '') + (!items.length ? ' empty' : '');
    root.hidden = !items.length;
    grid.hidden = !fixed; lanes.forEach(lane => { lane.node.hidden = true; });
    if (!items.length) { syncPlayback(); return {fixed:true,shown:0}; }
    if (fixed) {
      const shown = limit == null ? items : items.slice(0,limit); fillSet(grid,shown,scope); syncPlayback();
      return {fixed:true,shown:shown.length};
    }
    const availableHeight = innerHeight-document.getElementById('topbar').getBoundingClientRect().height-document.querySelector('.site-footer').getBoundingClientRect().height-28;
    const rows = Math.min(Math.max(1,Math.floor((availableHeight+gap)/(172+gap))),Math.max(1,Math.floor(items.length/(columns+1))));
    // 窗口只保留有限槽位；随机切换可以继续查看完整候选池。
    const shown = items.slice(0,Math.max(48,rows*(columns+2)));
    const groups = Array.from({length:rows},() => []); shown.forEach((item,i) => groups[i%rows].push(item));
    for (let i=0;i<rows;i++) {
      const lane = lanes[i] || (lanes[i] = createLane(i)); lane.node.hidden = false;
      fillSet(lane.first,groups[i],scope); fillSet(lane.mirror,groups[i],scope,true); animate(lane);
    }
    syncPlayback(); return {fixed:false,shown:shown.length};
  }
  new MutationObserver(syncPlayback).observe(document.documentElement,{attributes:true,attributeFilter:['class']});
  new MutationObserver(syncPlayback).observe(document.body,{attributes:true,attributeFilter:['class','data-flow-paused','data-flow-selecting','data-page-hidden','data-active-view']});
  document.addEventListener('visibilitychange',syncPlayback);
  window.SANQIAN_TRAFFIC = {render,syncPlayback};
})();
