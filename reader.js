const DATA = window.SANQIAN_DATA || {quotes:[]};
const DB_NAME='sanqianji-v02', STORE='items';
const $=s=>document.querySelector(s);
const esc=(v='')=>String(v).replace(/[&<>'"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));
const palettes={
  hot:[['#1b1816','#3a241e','#ff8a6c'],['#171718','#382326','#ff9a86']],
  god:[['#17161b','#2c2641','#c6b5ff'],['#18171d','#302343','#d5a9ff']],
  famous:[['#141a17','#1c382b','#b8e0ca'],['#151a19','#173a34','#98e0d4']],
  insight:[['#14191d','#193345','#9fd5f4'],['#15181c','#26304b','#aebcf5']],
  tucao:[['#1c1914','#46351e','#ffd08a'],['#191815','#40352a','#f7c678']],
  long:[['#171918','#2b302d','#cad3cc'],['#181917','#343229','#d7cfb0']]
};
const categoryName={hot:'热评',god:'神评',famous:'名言',insight:'见解',tucao:'吐槽',long:'长段'};
let quotes=[],index=0,typingTimer=null,wheelLocked=false,touchStartY=0,touchStartX=0,transitioning=false;

function openDb(){return new Promise((resolve,reject)=>{const req=indexedDB.open(DB_NAME,1);req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains(STORE))req.result.createObjectStore(STORE,{keyPath:'id'})};req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)})}
async function dbGetAll(){const db=await openDb();return new Promise((resolve,reject)=>{const r=db.transaction(STORE,'readonly').objectStore(STORE).getAll();r.onsuccess=()=>resolve(r.result||[]);r.onerror=()=>reject(r.error)})}
function desiredId(){return new URLSearchParams(location.search).get('id')}
function two(n){return String(n).padStart(2,'0')}
function themeFor(q){const options=palettes[q.category]||palettes.insight;const n=Math.abs(String(q.id).split('').reduce((a,c)=>a+(c.charCodeAt(0)||0),0));return options[n%options.length]}
function applyTheme(q){const [a,b,accent]=themeFor(q);document.body.style.setProperty('--reader-a',a);document.body.style.setProperty('--reader-b',b);document.body.style.setProperty('--reader-accent',accent)}
function stopTyping(){clearTimeout(typingTimer);typingTimer=null}
function delayFor(ch){if(/[。！？!?]/.test(ch))return 190;if(/[，、；：,;:]/.test(ch))return 100;if(/\s/.test(ch))return 18;return 24+Math.random()*42}
function typeQuote(text){stopTyping();const el=$('#readerTyping'),caret=$('#typeCaret');el.textContent='';caret.classList.remove('done');let i=0;const step=()=>{if(i>=text.length){caret.classList.add('done');return}const batch=(text.length>150&&Math.random()>.55)?2:1;el.textContent+=text.slice(i,i+batch);const last=text[Math.min(text.length-1,i+batch-1)];i+=batch;typingTimer=setTimeout(step,delayFor(last))};typingTimer=setTimeout(step,180)}
function fill(q){applyTheme(q);$('#readerCategory').textContent=categoryName[q.category]||'收录';$('#readerSource').textContent=q.source||'三千集';$('#readerAuthor').textContent=`— ${q.author||'未署名'}`;$('#readerLikes').textContent=Number(q.likes||0).toLocaleString('zh-CN');$('#readerTags').innerHTML=(q.tags||[]).map(t=>`<span>${esc(t)}</span>`).join('');const length=(q.content||'').length;const long=length>95||q.category==='long';const veryLong=length>220;$('#readerContent').classList.toggle('is-long',long);$('#readerContent').classList.toggle('is-very-long',veryLong);$('#readerContent').scrollTop=0;$('#readerIndex').textContent=two(index+1);$('#readerTotal').textContent=two(quotes.length);$('#readerProgress').style.width=`${((index+1)/quotes.length)*100}%`;$('#prevQuote').disabled=index===0;$('#nextQuote').disabled=index===quotes.length-1;history.replaceState(null,'',`./reader.html?id=${encodeURIComponent(q.id)}`);typeQuote(q.content)}
function renderInitial(){const q=quotes[index];fill(q);$('#readerLoading').classList.add('hidden');$('#readerContent').classList.remove('hidden');$('#readerContent').classList.add('is-entering');setTimeout(()=>$('#readerContent').classList.remove('is-entering'),560)}
function goTo(target){if(transitioning||target<0||target>=quotes.length||target===index)return;transitioning=true;stopTyping();const card=$('#readerContent');card.classList.add('is-leaving');setTimeout(()=>{index=target;fill(quotes[index]);card.classList.remove('is-leaving');card.classList.add('is-entering');setTimeout(()=>{card.classList.remove('is-entering');transitioning=false},520)},190)}
function previous(){goTo(index-1)}function next(){goTo(index+1)}

$('#prevQuote').onclick=previous;$('#nextQuote').onclick=next;$('#replayTyping').onclick=()=>typeQuote(quotes[index].content);
$('#readerLike').onclick=()=>{$('#readerLike').classList.toggle('liked');$('#readerLike span').textContent=$('#readerLike').classList.contains('liked')?'♥':'♡'};
$('#progressTrack').onclick=e=>{if(!quotes.length)return;const r=e.currentTarget.getBoundingClientRect();const ratio=Math.max(0,Math.min(1,(e.clientX-r.left)/r.width));goTo(Math.min(quotes.length-1,Math.floor(ratio*quotes.length)))};
addEventListener('wheel',e=>{if(wheelLocked||transitioning||Math.abs(e.deltaY)<18)return;const card=$('#readerContent');const scrollable=card.scrollHeight>card.clientHeight+2;if(scrollable){const atTop=card.scrollTop<=1;const atBottom=card.scrollTop+card.clientHeight>=card.scrollHeight-1;if((e.deltaY>0&&!atBottom)||(e.deltaY<0&&!atTop))return}wheelLocked=true;e.deltaY>0?next():previous();setTimeout(()=>wheelLocked=false,650)},{passive:true});
addEventListener('keydown',e=>{if(['ArrowDown','ArrowRight','PageDown',' '].includes(e.key)){e.preventDefault();next()}if(['ArrowUp','ArrowLeft','PageUp'].includes(e.key)){e.preventDefault();previous()}if(e.key==='Escape')location.href='./index.html'});
addEventListener('touchstart',e=>{touchStartY=e.changedTouches[0].clientY;touchStartX=e.changedTouches[0].clientX},{passive:true});
addEventListener('touchend',e=>{const dy=e.changedTouches[0].clientY-touchStartY,dx=e.changedTouches[0].clientX-touchStartX;if(Math.max(Math.abs(dx),Math.abs(dy))<45)return;if(Math.abs(dx)>Math.abs(dy)){dx<0?next():previous();return}const card=$('#readerContent');const scrollable=card.scrollHeight>card.clientHeight+2;if(scrollable){const atTop=card.scrollTop<=1;const atBottom=card.scrollTop+card.clientHeight>=card.scrollHeight-1;if((dy<0&&!atBottom)||(dy>0&&!atTop))return}dy<0?next():previous()},{passive:true});

(async function init(){try{const local=await dbGetAll().catch(()=>[]);quotes=[...DATA.quotes,...local.filter(x=>x.type==='quote')];const id=desiredId();const found=quotes.findIndex(q=>String(q.id)===String(id));index=found>=0?found:0;if(!quotes.length)throw new Error('No quotes');renderInitial()}catch(err){console.error(err);$('#readerLoading').textContent='内容加载失败，请返回首页重试。'}})();
