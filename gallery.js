import PhotoSwipeLightbox from 'https://cdn.jsdelivr.net/npm/photoswipe@5.4.4/dist/photoswipe-lightbox.esm.js';

const lightbox = new PhotoSwipeLightbox({
  gallery: '#imageGrid',
  children: 'a.image-card',
  pswpModule: () => import('https://cdn.jsdelivr.net/npm/photoswipe@5.4.4/dist/photoswipe.esm.js'),
  bgOpacity: 0.94,
  wheelToZoom: true,
  showHideAnimationType: 'zoom',
  paddingFn: () => ({ top: 24, bottom: 24, left: 24, right: 24 })
});

lightbox.on('uiRegister', () => {
  lightbox.pswp.ui.registerElement({
    name: 'sanqian-caption',
    order: 9,
    isButton: false,
    appendTo: 'root',
    html: '',
    onInit: (el, pswp) => {
      el.className = 'pswp__sanqian-caption';
      const sync = () => {
        const source = pswp.currSlide?.data?.element;
        const caption = source?.dataset?.caption || '';
        const origin = source?.dataset?.source || '';
        el.replaceChildren();
        if (!caption && !origin) return;
        if (caption) {
          const p = document.createElement('p');
          p.textContent = caption;
          el.appendChild(p);
        }
        if (origin) {
          const small = document.createElement('small');
          small.textContent = origin;
          el.appendChild(small);
        }
      };
      pswp.on('change', sync);
      sync();
    }
  });
});

lightbox.init();
window.SANQIAN_GALLERY = lightbox;
