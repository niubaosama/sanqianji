const DATA=window.SANQIAN_DATA||{quotes:[],articles:[]};
const STORE=window.SANQIAN_STORE;
const KEYWORDS=window.SANQIAN_KEYWORDS;
const KIND_COLOR={quote:'#6788d6',network:'#c97867'};
const LIKE_KEY='sanqian-reader-likes-v2';
const BROWSE_KEY='sanqian-reader-browse-mode-v2';
const HOME_STATE_KEY='sanqian-home-state-v2';
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)];
const esc=(v='')=>String(v).replace(/[&<>'"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));
const params=new URLSearchParams(location.search);
let type=params.get('type')==='article'?'article':'quote',items=[],records=[],index=0,typingTimer=null,transitioning=false,wheelLocked=false,touchStartY=0,touchStartX=0;
let browseMode=localStorage.getItem(BROWSE_KEY)==='random'?'random':'sequence';
let likedIds=(()=>{try{return new Set(JSON.parse(localStorage.getItem(LIKE_KEY)||'[]').map(String))}catch(_){return new Set()}})();
const plural=t=>t==='article'?'articles':'quotes';

function icons(){try{window.lucide?.createIcons?.()}catch(_){} }
function editModeEnabled(){return window.SANQIAN_SETTINGS?.get?.().editMode===true}
function merged(t){
  const mergedItems=STORE.merge(DATA[plural(t)]||[],records,t);
  if(t!=='quote')return mergedItems.map(item=>({...item,tags:Array.isArray(item.tags)&&item.tags.length?item.tags:['其它']}));
  return mergedItems.map(q=>{const network=q.kind==='network'||q.author==='佚名'||String(q.source||'').startsWith('网络')||/误署|署名待核/.test(String(q.source||''));return {...q,kind:q.kind||(network?'network':'quote'),author:q.author==='佚名'?'来自网络':q.author,likes:0,tags:Array.isArray(q.tags)&&q.tags.length?q.tags:['其它']}})
}
function isSeed(t,id){return (DATA[plural(t)]||[]).some(x=>String(x.id)===String(id))}
function sourceLabel(source){const s=String(source||'').trim();return /^(网络|来源网络|网络观点)$/.test(s)?'':s}
function saveLikes(){try{localStorage.setItem(LIKE_KEY,JSON.stringify([...likedIds]))}catch(_){} }
function currentLikes(item){return item&&likedIds.has(String(item.id))?1:0}
function syncLike(item){const b=$('#readerLike');if(!b||!item)return;const liked=likedIds.has(String(item.id));b.classList.toggle('liked',liked);b.setAttribute('aria-pressed',String(liked));b.setAttribute('aria-label',liked?'取消喜欢':'喜欢');$('#readerLikes').textContent=currentLikes(item)}
function toggleCurrentLike(){if(type!=='quote'||!items[index])return;const id=String(items[index].id);likedIds.has(id)?likedIds.delete(id):likedIds.add(id);saveLikes();syncLike(items[index]);const b=$('#readerLike');b.classList.remove('like-pop');requestAnimationFrame(()=>b.classList.add('like-pop'))}
function syncThemeButton(){const b=$('#themeToggle');if(b)b.innerHTML=`<i data-lucide="${document.documentElement.dataset.theme==='dark'?'sun':'moon'}"></i>`;icons()}
function toggleTheme(){window.SANQIAN_SETTINGS?.toggleTheme();syncThemeButton()}
function desiredId(){return params.get('id')||''}
function stopTyping(){clearTimeout(typingTimer);typingTimer=null}
function typingOptions(){const cfg=window.SANQIAN_SETTINGS?.get?.()||{};const speed=({slow:1.55,standard:1,fast:.56})[cfg.typingSpeed]||1;return{enabled:cfg.typewriter!==false,speed}}
function delayFor(ch,speed){let base;if(/[。！？!?]/.test(ch))base=150;else if(/[，、；：,;:]/.test(ch))base=70;else if(/\s/.test(ch))base=10;else base=20+Math.random()*13;return Math.max(6,base*speed)}
function quoteSegments(text){return KEYWORDS?.segments?.(text,{limit:5,salt:text})||[{text:String(text||''),keyword:false}]}
function prepareHighlightedNodes(el,text){
  el.replaceChildren();
  const chars=[];
  for(const part of quoteSegments(text)){
    const mark=part.keyword?document.createElement('mark'):null;
    if(mark){mark.className='keyword-highlight';mark.dataset.hl=String(part.style??0);}
    const parent=mark||el;
    if(mark)el.appendChild(mark);
    for(let idx=0;idx<Array.from(part.text).length;idx++){
      const ch=Array.from(part.text)[idx];
      const span=document.createElement('span');
      span.className='reader-char';
      span.setAttribute('aria-hidden','true');
      span.textContent=ch;
      parent.appendChild(span);
      chars.push({span,ch,mark,isLast:Boolean(mark)&&idx===Array.from(part.text).length-1});
    }
  }
  return chars;
}
function revealAll(chars){
  for(const current of chars){current.span.classList.add('is-visible');if(current.mark&&current.isLast)current.mark.classList.add('is-ready');}
}
function renderHighlightedQuote(text){const el=$('#readerTyping');if(!el)return;const chars=prepareHighlightedNodes(el,text);revealAll(chars)}
function typeQuote(text){
  stopTyping(); const el=$('#readerTyping'); if(!el)return; const opt=typingOptions();
  const chars=prepareHighlightedNodes(el,text);
  if(!opt.enabled){revealAll(chars);return}
  let i=0;
  const step=()=>{
    if(i>=chars.length){typingTimer=null;return}
    const batch=chars.length>260&&Math.random()>.66?2:1; let last='';
    for(let n=0;n<batch&&i<chars.length;n++,i++){const current=chars[i];current.span.classList.add('is-visible');if(current.mark&&current.isLast)current.mark.classList.add('is-ready');last=current.ch}
    typingTimer=setTimeout(step,delayFor(last,opt.speed));
  };
  typingTimer=setTimeout(step,Math.max(50,120*opt.speed));
}
function setQuoteLength(card,text){const n=String(text||'').length;card.classList.toggle('is-long',n>82);card.classList.toggle('is-very-long',n>210);card.scrollTop=0}
function syncBrowseMode(){
  const b=$('#browseMode'); if(!b)return;
  const random=browseMode==='random';
  b.innerHTML=`<span class="dock-mode-glyph"><i data-lucide="${random?'shuffle':'list-ordered'}"></i></span>`;
  b.setAttribute('aria-label',`当前${random?'随机浏览':'顺序浏览'}，点击切换`);
  b.setAttribute('title',`${random?'随机浏览':'顺序浏览'} · 点击切换`);
  icons();
}
function toggleBrowseMode(){browseMode=browseMode==='random'?'sequence':'random';try{localStorage.setItem(BROWSE_KEY,browseMode)}catch(_){}syncBrowseMode()}
function updateItemPosition(){
  const disabled=items.length<=1; $('#prevItem').disabled=disabled; $('#nextItem').disabled=disabled; $('#browseMode').disabled=disabled; syncBrowseMode();
}
function quickBrowseOpen(){const panel=$('#readerQuickPanel');return Boolean(panel?.open)}
function anyModalOpen(){return Boolean(document.querySelector('dialog[open]'))}
function closeQuickBrowse(){
  const panel=$('#readerQuickPanel'); if(panel?.open)(window.SANQIAN_DIALOGS?.close(panel) || panel.close());
  $$('.reader-meta-link,.reader-tag-link').forEach(btn=>btn.setAttribute('aria-expanded','false'));
}
function quickMatches(kind,value){
  if(type!=='quote')return [];
  const v=String(value||'').trim();
  if(kind==='tag')return items.filter(q=>(q.tags||['其它']).includes(v));
  if(kind==='source')return items.filter(q=>sourceLabel(q.source)===v);
  if(kind==='author')return items.filter(q=>String(q.author||'来自网络')===v);
  return [];
}
function openQuickBrowse(button){
  if(!button||type!=='quote')return;
  const kind=button.dataset.quickType,value=button.dataset.quickValue||'',panel=$('#readerQuickPanel'),list=$('#readerQuickList'),title=$('#readerQuickTitle'),kindLabel=$('#readerQuickKind'); if(!panel||!list||!title)return;
  const sameOpen=panel.open&&button.getAttribute('aria-expanded')==='true';
  $$('.reader-meta-link,.reader-tag-link').forEach(btn=>btn.setAttribute('aria-expanded','false'));
  if(sameOpen){window.SANQIAN_DIALOGS?.close(panel) || panel.close();return}
  const matches=quickMatches(kind,value);
  const labels={tag:'同标签',source:'同出处',author:'同作者'};
  if(kindLabel)kindLabel.textContent=labels[kind]||'快捷浏览';
  title.textContent=`${value||'相关内容'} · ${matches.length} 条`;
  list.innerHTML=matches.length?matches.slice(0,80).map(item=>`<button class="reader-quick-item ${String(item.id)===String(items[index]?.id)?'current':''}" type="button" data-quick-id="${esc(item.id)}"><span>${esc(item.content||'')}</span><small>${esc(item.author||sourceLabel(item.source)||'来自网络')}</small></button>`).join(''):`<div class="reader-quick-empty">暂无相关内容</div>`;
  button.setAttribute('aria-expanded','true');
  if(!panel.open)(window.SANQIAN_DIALOGS?.open(panel) || panel.showModal());
  list.scrollTop=0; icons();
}
function goQuick(id){const target=items.findIndex(item=>String(item.id)===String(id));if(target>=0){closeQuickBrowse();goTo(target)}}
function fillQuote(q){
  document.body.classList.remove('article-mode'); $$('.quote-only').forEach(el=>el.classList.remove('hidden')); $('#articleReader').classList.add('hidden');
  const card=$('#quoteReader'); card.classList.remove('hidden'); const color=KIND_COLOR[q.kind]||KIND_COLOR.quote; const tags=q.tags||['其它']; const source=sourceLabel(q.source);
  const author=$('#readerAuthor'); author.textContent=q.author||'来自网络'; author.dataset.quickType='author'; author.dataset.quickValue=q.author||'来自网络'; author.setAttribute('aria-expanded','false');
  const sourceButton=$('#readerSourceMeta'); sourceButton.textContent=source; sourceButton.dataset.quickType='source'; sourceButton.dataset.quickValue=source; sourceButton.classList.toggle('hidden',!source); sourceButton.setAttribute('aria-expanded','false');
  $('#readerTags').innerHTML=tags.map(t=>`<button class="reader-tag-link" type="button" data-tag-name="${esc(t)}" data-quick-type="tag" data-quick-value="${esc(t)}" aria-expanded="false">${esc(t)}</button>`).join('');
  document.documentElement.style.setProperty('--reader-accent',color); setQuoteLength(card,q.content); syncLike(q);
  history.replaceState(null,'',`./reader.html?type=quote&id=${encodeURIComponent(q.id)}`); typeQuote(q.content||''); updateItemPosition(); document.title=`${String(q.content||'').slice(0,18)} · 叁仟雧`; icons();
}
function paragraphs(text){return String(text||'').split(/\n\s*\n/).map(p=>p.trim()).filter(Boolean).map(p=>`<p>${esc(p).replace(/\n/g,'<br>')}</p>`).join('')}
function fillArticle(a){
  stopTyping(); document.body.classList.add('article-mode'); $$('.quote-only').forEach(el=>el.classList.add('hidden')); $('#quoteReader').classList.add('hidden'); const article=$('#articleReader'); article.classList.remove('hidden');
  $('#articleReaderSource').textContent=a.source||''; $('#articleReaderTitle').textContent=a.title||'无题'; $('#articleReaderSummary').textContent=a.summary||''; $('#articleReaderSummary').classList.toggle('hidden',!a.summary); $('#articleReaderAuthor').textContent=a.author||'来自网络';
  $('#articleReaderDate').textContent=a.createdAt?new Intl.DateTimeFormat('zh-CN',{year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(a.createdAt)):''; $('#articleReaderBody').innerHTML=paragraphs(a.body); $('#articleReaderTags').innerHTML=(a.tags||[]).map(t=>`<span>${esc(t)}</span>`).join('');
  history.replaceState(null,'',`./reader.html?type=article&id=${encodeURIComponent(a.id)}`); scrollTo(0,0); updateItemPosition(); document.title=`${a.title||'文章'} · 叁仟雧`; icons();
}
function fill(item){if(!item)return;closeQuickBrowse();type==='article'?fillArticle(item):fillQuote(item)}
function goTo(target){if(transitioning||!items.length)return;const normalized=((target%items.length)+items.length)%items.length;if(normalized===index)return;transitioning=true;stopTyping();const active=type==='article'?$('#articleReader'):$('#quoteReader');active.classList.add('is-leaving');setTimeout(()=>{index=normalized;fill(items[index]);active.classList.remove('is-leaving');transitioning=false},150)}
function randomTarget(){if(items.length<=1)return index;let target=Math.floor(Math.random()*(items.length-1));if(target>=index)target+=1;return target}
function previous(){browseMode==='random'?goTo(randomTarget()):goTo(index-1)}
function next(){browseMode==='random'?goTo(randomTarget()):goTo(index+1)}
function returnHome(){let hasHome=false;try{hasHome=Boolean(sessionStorage.getItem(HOME_STATE_KEY))}catch(_){}try{if(hasHome&&history.length>1){history.back();return}}catch(_){}location.href=`./index.html#${type}`}
function editCurrent(){if(!editModeEnabled())return;const item=items[index];if(!item)return;location.href=`./index.html?edit=${encodeURIComponent(type+':'+item.id)}#${type}`}
async function deleteCurrent(){if(!editModeEnabled())return;const item=items[index];if(!item)return;const label=type==='quote'?'这条句子':'这篇文章';if(!confirm(`删除${label}？`))return;if(isSeed(type,item.id))await STORE.put({id:item.id,type,__deleted:true});else await STORE.remove(item.id);records=await STORE.getAll().catch(()=>[]);items=merged(type);if(!items.length){location.href=`./index.html#${type}`;return}index=Math.min(index,items.length-1);fill(items[index])}
function bindTopbar(){
  const brand=$('.brand');if(brand)brand.onclick=e=>{e.preventDefault();returnHome()};
  $$('[data-nav-view]').forEach(link=>{if(link.dataset.navView===type)link.onclick=e=>{e.preventDefault();returnHome()}});
  $('#themeToggle').onclick=toggleTheme; $('#settingsToggle').onclick=()=>window.SANQIAN_SETTINGS?.openDialog(); $('#searchToggle').onclick=()=>location.href=`./index.html?search=1#${type}`; $('#openComposer').onclick=()=>location.href=`./index.html?compose=1&type=${type}#${type}`;
}
function bindReaderEvents(){
  bindTopbar(); $('#prevItem').onclick=previous; $('#nextItem').onclick=next; $('#browseMode').onclick=toggleBrowseMode; $('#replayTyping').onclick=()=>{if(type==='quote'&&items[index])typeQuote(items[index].content||'')}; $('#readerLike').onclick=toggleCurrentLike; $('#readerEdit').onclick=editCurrent; $('#readerDelete').onclick=deleteCurrent; $('#articleEdit').onclick=editCurrent; $('#articleDelete').onclick=deleteCurrent;
  $('#readerAuthor').onclick=e=>openQuickBrowse(e.currentTarget); $('#readerSourceMeta').onclick=e=>openQuickBrowse(e.currentTarget); $('#readerTags').onclick=e=>{const btn=e.target.closest('[data-quick-type]');if(btn)openQuickBrowse(btn)}; $('#readerQuickClose').onclick=closeQuickBrowse; $('#readerQuickList').onclick=e=>{const btn=e.target.closest('[data-quick-id]');if(btn)goQuick(btn.dataset.quickId)};
  $('#readerQuickPanel').addEventListener('click',e=>{if(e.target===$('#readerQuickPanel'))closeQuickBrowse()});
  $('#readerQuickPanel').addEventListener('cancel',e=>{e.preventDefault();closeQuickBrowse()});
  document.addEventListener('sanqian-settings-change',()=>{syncThemeButton();if(type==='quote'&&items[index]){const cfg=window.SANQIAN_SETTINGS?.get?.()||{};if(cfg.typewriter===false){stopTyping();renderHighlightedQuote(items[index].content||'')}}});
  window.addEventListener('wheel',e=>{if(anyModalOpen()||type!=='quote'||wheelLocked||transitioning||Math.abs(e.deltaY)<18)return;const card=$('#quoteReader'),scrollable=card.scrollHeight>card.clientHeight+2;if(scrollable){const atTop=card.scrollTop<=1,atBottom=card.scrollTop+card.clientHeight>=card.scrollHeight-1;if((e.deltaY>0&&!atBottom)||(e.deltaY<0&&!atTop))return}wheelLocked=true;e.deltaY>0?next():previous();setTimeout(()=>wheelLocked=false,560)},{passive:true});
  window.addEventListener('keydown',e=>{if(quickBrowseOpen()){if(e.key==='Escape'){e.preventDefault();closeQuickBrowse()}return}if(anyModalOpen())return;if(e.key==='Escape'){returnHome();return}if(type==='article'){if(e.key==='ArrowLeft')previous();if(e.key==='ArrowRight')next();return}if(['ArrowDown','ArrowRight','PageDown',' '].includes(e.key)){e.preventDefault();next()}if(['ArrowUp','ArrowLeft','PageUp'].includes(e.key)){e.preventDefault();previous()}});
  window.addEventListener('touchstart',e=>{if(anyModalOpen()||type!=='quote')return;touchStartY=e.changedTouches[0].clientY;touchStartX=e.changedTouches[0].clientX},{passive:true});
  window.addEventListener('touchend',e=>{if(anyModalOpen()||type!=='quote')return;const dy=e.changedTouches[0].clientY-touchStartY,dx=e.changedTouches[0].clientX-touchStartX;if(Math.max(Math.abs(dx),Math.abs(dy))<48)return;if(Math.abs(dx)>Math.abs(dy)){dx<0?next():previous();return}const card=$('#quoteReader'),scrollable=card.scrollHeight>card.clientHeight+2;if(scrollable){const atTop=card.scrollTop<=1,atBottom=card.scrollTop+card.clientHeight>=card.scrollHeight-1;if((dy<0&&!atBottom)||(dy>0&&!atTop))return}dy<0?next():previous()},{passive:true});
}
(async function init(){
  try{
    window.SANQIAN_SETTINGS?.apply(); bindReaderEvents(); syncThemeButton(); $$('[data-nav-view]').forEach(el=>el.classList.toggle('active',el.dataset.navView===type));
    const id=desiredId(); let renderedId='',renderedSnapshot='';
    items=merged(type); const seedFound=id?items.findIndex(item=>String(item.id)===String(id)):(items.length?0:-1);
    if(seedFound>=0){index=seedFound;renderedId=String(items[index].id);renderedSnapshot=JSON.stringify(items[index]);fill(items[index]);icons()}
    records=await STORE.getAll().catch(()=>[]); const refreshed=merged(type); if(!refreshed.length)throw new Error('No content');
    const targetId=id||renderedId; const found=targetId?refreshed.findIndex(item=>String(item.id)===String(targetId)):-1; items=refreshed; index=found>=0?found:0;
    const current=items[index]; if(!renderedId || String(current.id)!==renderedId || JSON.stringify(current)!==renderedSnapshot)fill(current);
    icons();
  }
  catch(err){console.error(err);const quote=$('#quoteReader');if(quote){quote.classList.remove('hidden');$('#readerTyping').textContent=type==='article'?'暂无文章':'暂无内容'}$('#readerDock').classList.add('hidden')}
})();
