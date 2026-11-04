(() => {
  // 保留原生 select 的值与 change 事件，浮层只负责显示和键盘交互。
  if (!HTMLElement.prototype.showPopover) return;
  const controls = [];
  let active = null, sequence = 0, query = '', queryTime = 0;
  const arrow = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="m6 8 4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  function close(focus = false) {
    if (!active) return;
    const current = active; active = null;
    current.popup.hidePopover(); current.button.setAttribute('aria-expanded','false'); current.button.removeAttribute('aria-activedescendant');
    if (focus) current.button.focus({preventScroll:true});
  }
  function syncOne(control) {
    const { select,button,label } = control, option = select.selectedOptions[0];
    button.querySelector('.select-value').textContent = option?.textContent || '请选择';
    button.setAttribute('aria-label',label + '：' + (option?.textContent || '请选择'));
    button.disabled = select.disabled;
    control.popup.querySelectorAll('[role="option"]').forEach((row,i) => row.setAttribute('aria-selected',String(i === select.selectedIndex)));
  }
  function sync() { controls.forEach(syncOne); }
  function highlight(control,index) {
    const rows = [...control.popup.querySelectorAll('[role="option"]')];
    if (!rows.length) return;
    let at = Math.max(0,Math.min(rows.length - 1,index));
    if (rows[at].disabled) at = rows.findIndex(row => !row.disabled);
    if (at < 0) return;
    control.index = at; rows.forEach((row,i) => row.classList.toggle('is-focused',i === at));
    control.button.setAttribute('aria-activedescendant',rows[at].id);
    rows[at].scrollIntoView({block:'nearest'});
  }
  function open(control) {
    if (control.select.disabled) return;
    if (active === control) { close(); return; }
    close(); active = control;
    control.popup.replaceChildren();
    [...control.select.options].forEach((option,i) => {
      const row = document.createElement('button'); row.type = 'button'; row.role = 'option'; row.tabIndex = -1;
      row.id = control.popup.id + '-' + i; row.textContent = option.textContent; row.disabled = option.disabled;
      row.setAttribute('aria-selected',String(i === control.select.selectedIndex));
      row.onclick = event => {
        event.preventDefault(); event.stopPropagation();
        control.select.value = option.value; close(true);
        control.select.dispatchEvent(new Event('change',{bubbles:true})); syncOne(control);
      };
      row.onpointermove = () => highlight(control,i); control.popup.appendChild(row);
    });
    const rect = control.button.getBoundingClientRect(), width = Math.min(innerWidth - 24,Math.max(rect.width,168));
    const desiredHeight = Math.min(260,control.select.options.length * 36 + 12), below = innerHeight - rect.bottom - 12, above = rect.top - 12;
    const bottom = below >= Math.min(180,desiredHeight) || below >= above;
    const maxHeight = Math.max(52,Math.min(desiredHeight,bottom ? below : above));
    Object.assign(control.popup.style,{width:width + 'px',maxHeight:maxHeight + 'px',left:Math.min(Math.max(12,rect.right-width),innerWidth-width-12) + 'px',top:(bottom ? rect.bottom+6 : rect.top-maxHeight-6) + 'px'});
    control.popup.showPopover(); control.button.setAttribute('aria-expanded','true');
    query = ''; highlight(control,control.select.selectedIndex);
  }
  document.querySelectorAll('select').forEach(select => {
    const wrap = document.createElement('div'); wrap.className = 'custom-select';
    select.before(wrap); wrap.appendChild(select); select.hidden = true; select.classList.add('select-native');
    const label = select.closest('.setting-row')?.querySelector('b')?.textContent || select.closest('.field')?.querySelector('span')?.textContent || select.name || '选择';
    const button = document.createElement('button'); button.type = 'button'; button.className = 'select-trigger';
    button.role = 'combobox'; button.setAttribute('aria-haspopup','listbox'); button.setAttribute('aria-expanded','false');
    button.innerHTML = '<span class="select-value"></span>' + arrow;
    const popup = document.createElement('div'); popup.id = 'select-options-' + (++sequence); popup.className = 'select-options';
    popup.setAttribute('popover','manual'); popup.role = 'listbox'; popup.setAttribute('aria-label',label);
    button.setAttribute('aria-controls',popup.id); wrap.append(button,popup);
    const control = {select,button,popup,label,index:select.selectedIndex}; controls.push(control);
    button.onclick = event => { event.preventDefault(); event.stopPropagation(); open(control); };
    button.onkeydown = event => {
      if (event.key === 'Escape' && active === control) { event.preventDefault(); event.stopPropagation(); close(true); return; }
      if (event.key === 'Tab') { close(); return; }
      if (['ArrowDown','ArrowUp','Home','End'].includes(event.key)) {
        event.preventDefault(); event.stopPropagation();
        if (active !== control) { open(control); return; }
        const next = event.key === 'Home' ? 0 : event.key === 'End' ? select.options.length - 1 : control.index + (event.key === 'ArrowDown' ? 1 : -1);
        highlight(control,next); return;
      }
      if ((event.key === 'Enter' || event.key === ' ') && active === control) {
        event.preventDefault(); event.stopPropagation(); popup.querySelectorAll('[role="option"]')[control.index]?.click(); return;
      }
      if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && event.key !== ' ') {
        event.preventDefault(); if (active !== control) open(control);
        const now = performance.now(); query = now-queryTime > 700 ? event.key : query + event.key; queryTime = now;
        const index = [...select.options].findIndex(option => option.textContent.toLocaleLowerCase().startsWith(query.toLocaleLowerCase()));
        if (index >= 0) highlight(control,index);
      }
    };
    select.addEventListener('change',() => syncOne(control));
    select.form?.addEventListener('reset',() => queueMicrotask(() => syncOne(control)));
    new MutationObserver(() => { syncOne(control); if (select.disabled && active === control) close(); }).observe(select,{attributes:true,attributeFilter:['disabled']});
    select.closest('dialog')?.addEventListener('close',() => { if (active === control) close(); });
    syncOne(control);
  });
  document.addEventListener('pointerdown',event => { if (active && !active.button.contains(event.target) && !active.popup.contains(event.target)) close(); });
  document.addEventListener('scroll',event => { if (active && !active.popup.contains(event.target)) close(); },true);
  window.addEventListener('resize',() => close());
  window.SANQIAN_SELECTS = {sync,close};
})();
