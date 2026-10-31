import PhotoSwipeLightbox from '../vendor/photoswipe/photoswipe-lightbox.esm.js';
const lightbox=new PhotoSwipeLightbox({gallery:'#imageGrid',children:'a.image-card-link',pswpModule:()=>import('../vendor/photoswipe/photoswipe.esm.js'),bgOpacity:.94,closeTitle:'关闭',zoomTitle:'缩放',arrowPrevTitle:'上一张',arrowNextTitle:'下一张',errorMsg:'图片无法加载，原记录仍保留。',wheelToZoom:true,showHideAnimationType:'zoom',paddingFn:()=>({top:24,bottom:24,left:24,right:24})});
lightbox.on('uiRegister',()=>{
  lightbox.pswp.ui.registerElement({
    name:'sanqian-fit',order:7,isButton:true,appendTo:'bar',html:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 3H3v5M16 3h5v5M8 21H3v-5M21 16v5h-5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    onInit:(el,pswp)=>{
      el.classList.add('pswp__button','pswp__button--fit');
      el.setAttribute('aria-label','适应窗口');
      el.setAttribute('title','适应窗口');
      const fit=()=>{
        const slide=pswp.currSlide;if(!slide)return;
        const level=slide.zoomLevels?.fit ?? slide.bounds?.minZoom ?? 1;
        const size=pswp.getViewportSize?.()||{x:window.innerWidth,y:window.innerHeight};
        slide.zoomTo(level,{x:size.x/2,y:size.y/2},220);
      };
      el.addEventListener('click',fit);
    }
  });
  lightbox.pswp.ui.registerElement({name:'sanqian-caption',order:9,isButton:false,appendTo:'root',html:'',onInit:(el,pswp)=>{el.className='pswp__sanqian-caption';const sync=()=>{const source=pswp.currSlide?.data?.element,caption=source?.dataset?.caption||'',origin=source?.dataset?.source||'';el.replaceChildren();if(caption){const p=document.createElement('p');p.textContent=caption;el.appendChild(p)}if(origin){const small=document.createElement('small');small.textContent=origin;el.appendChild(small)}};pswp.on('change',sync);sync();}});
});
lightbox.on('beforeOpen',()=>document.body.classList.add('lightbox-open'));
lightbox.on('destroy',()=>{document.body.classList.remove('lightbox-open');document.dispatchEvent(new CustomEvent('sanqian-gallery-close'));});
document.getElementById('imageGrid').addEventListener('click',event=>{const link=event.target.closest('a.image-card-link');if(link&&link.querySelector('img')?.hidden){event.preventDefault();event.stopImmediatePropagation();window.SANQIAN_CORE.toast('图片未能加载，原记录仍保留。',true);}},{capture:true});
lightbox.init();window.SANQIAN_GALLERY=lightbox;
