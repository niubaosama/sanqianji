(() => {
  const C = window.SANQIAN_CORE, KEY = 'sanqian-settings-v1';
  const defaults = { theme:'system', textSize:'standard', textWeight:'normal', siteFont:'default', keywordLine:true, keywordThickness:'standard', cardSpeed:'100', motion:'standard', typewriter:true, typingSpeed:'standard', editMode:false };
  const enums = {
    theme:['system','light','dark'], textSize:['compact','standard','large'], textWeight:['normal','medium','bold'],
    siteFont:['default','system','noto-sans','noto-serif','wenkai','xiaowei','brush'],
    keywordThickness:['thin','standard','bold'], cardSpeed:['50','75','100','125','150'], motion:['standard','reduced'], typingSpeed:['slow','standard','fast']
  };
  const media = matchMedia('(prefers-color-scheme: dark)');
  let state, tab = 'display';
  function sanitize(value) {
    const result = { ...defaults };
    if (!value || typeof value !== 'object') return result;
    // 旧备份仍可直接读取；从三套文字偏好归并到全站设置，不改个人收录。
    value = {...value};
    const legacyFont = value.readingFont === 'sans' ? 'noto-sans' : value.readingFont === 'serif' ? 'noto-serif' : value.readingFont;
    if ((!enums.siteFont.includes(value.siteFont) || value.siteFont === 'default') && enums.siteFont.includes(legacyFont) && legacyFont !== 'default') value.siteFont = legacyFont;
    if ((!enums.textSize.includes(value.textSize) || value.textSize === 'standard') && enums.textSize.includes(value.cardTextSize)) value.textSize = value.cardTextSize;
    if (!enums.textWeight.includes(value.textWeight) && enums.textWeight.includes(value.cardWeight)) value.textWeight = value.cardWeight;
    for (const key of Object.keys(defaults)) {
      if (enums[key]?.includes(String(value[key]))) result[key] = String(value[key]);
      else if (typeof defaults[key] === 'boolean' && typeof value[key] === 'boolean') result[key] = value[key];
    }
    return result;
  }
  function resolvedTheme() { return state.theme === 'system' ? (media.matches ? 'dark' : 'light') : state.theme; }
  function syncControls() {
    document.querySelectorAll('[data-setting]').forEach(el => { const value = state[el.dataset.setting]; if (el.type === 'checkbox') el.checked = value; else el.value = value; });
    window.SANQIAN_SELECTS?.sync();
  }
  function loadFonts() {
    const families = { 'noto-sans':'Noto+Sans+SC:wght@400;500;600;700', 'noto-serif':'Noto+Serif+SC:wght@400;500;600;700', wenkai:'LXGW+WenKai', xiaowei:'ZCOOL+XiaoWei', brush:'Ma+Shan+Zheng' };
    const key = state.siteFont;
    if (!families[key] || document.getElementById('font-' + key)) return;
    const link = document.createElement('link'); link.id = 'font-' + key; link.rel = 'stylesheet';
    link.href = 'https://fonts.googleapis.com/css2?family=' + families[key] + '&display=swap';
    document.head.appendChild(link);
  }
  function apply() {
    const root = document.documentElement;
    Object.assign(root.dataset, { theme:resolvedTheme(), textSize:state.textSize, textWeight:state.textWeight, siteFont:state.siteFont, keywordLine:state.keywordLine ? 'on' : 'off', keywordThickness:state.keywordThickness, motion:state.motion, editMode:state.editMode ? 'on' : 'off' });
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = resolvedTheme() === 'dark' ? '#111210' : '#f4f2ed';
    const button = document.getElementById('themeToggle');
    button.innerHTML = '<i data-lucide="' + (resolvedTheme() === 'dark' ? 'sun' : 'moon') + '"></i>';
    syncControls(); loadFonts(); C.icons();
  }
  function get() { return { ...state, resolvedTheme:resolvedTheme() }; }
  function emit(changed) { document.dispatchEvent(new CustomEvent('sanqian-settings-change', { detail:{ ...get(), changed } })); }
  function reload() {
    let value = {};
    try { value = JSON.parse(C.readPref(KEY, '{}')) || {}; }
    catch { C.toast('设置格式无效，已使用默认外观，原内容不受影响。', true); }
    if (!value.theme) { const old = C.readPref('sanqian-theme'); if (old === 'light' || old === 'dark') value.theme = old; }
    state = sanitize(value); apply(); emit('reload');
  }
  function set(key, value) {
    if (!(key in defaults)) return false;
    const next = sanitize({ ...state, [key]:value });
    try { C.writePref(KEY, JSON.stringify(next)); }
    catch (error) { syncControls(); C.toast(C.errorMessage(error), true); return false; }
    state = next; apply(); emit(key); return true;
  }
  function showTab(name) {
    tab = ['display','data'].includes(name) ? name : 'display';
    document.querySelectorAll('[data-settings-tab]').forEach(button => { const active = button.dataset.settingsTab === tab; button.setAttribute('aria-selected', String(active)); button.tabIndex = active ? 0 : -1; });
    document.querySelectorAll('[role="tabpanel"]').forEach(panel => { panel.hidden = panel.id !== 'panel-' + tab; });
    window.SANQIAN_SELECTS?.close();
    document.querySelector('.settings-list').scrollTop = 0;
    if (tab === 'data') window.SANQIAN_BACKUP?.refresh();
  }
  const dialog = document.getElementById('settingsDialog');
  dialog.addEventListener('change', e => { const el = e.target.closest('[data-setting]'); if (el) set(el.dataset.setting, el.type === 'checkbox' ? el.checked : el.value); });
  dialog.querySelector('[data-settings-close]').onclick = () => window.SANQIAN_DIALOGS.close(dialog);
  dialog.querySelectorAll('[data-settings-tab]').forEach(button => {
    button.onclick = () => showTab(button.dataset.settingsTab);
    button.onkeydown = e => {
      const keys = ['ArrowLeft','ArrowRight','Home','End']; if (!keys.includes(e.key)) return;
      e.preventDefault();
      const buttons = [...dialog.querySelectorAll('[data-settings-tab]')], at = buttons.indexOf(button);
      const index = e.key === 'Home' ? 0 : e.key === 'End' ? buttons.length - 1 : (at + (e.key === 'ArrowRight' ? 1 : buttons.length - 1)) % buttons.length;
      buttons[index].click(); buttons[index].focus();
    };
  });
  media.addEventListener('change', () => { if (state.theme === 'system') { apply(); emit('theme'); } });
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', () => emit('motion'));
  window.addEventListener('storage', e => { if (e.key === KEY || e.key === null) reload(); });
  window.SANQIAN_SETTINGS = { get, set, apply, reload, sanitize, toggleTheme:() => set('theme', resolvedTheme() === 'dark' ? 'light' : 'dark'), openDialog:() => { syncControls(); showTab(tab); window.SANQIAN_DIALOGS.open(dialog); } };
  reload();
})();
