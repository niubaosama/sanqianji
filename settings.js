(() => {
  const KEY = 'sanqian-settings-v1';
  const LEGACY_THEME = 'sanqian-theme';
  const defaults = {
    theme: 'system',
    textSize: 'standard',
    cardWeight: 'medium',
    readingFont: 'system',
    siteFont: 'system',
    keywordLine: true,
    keywordThickness: 'standard',
    cardSpeed: '100',
    motion: 'standard',
    typewriter: true,
    typingSpeed: 'standard',
    editMode: false
  };
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (_) {}
  if (!saved.theme) {
    const legacy = localStorage.getItem(LEGACY_THEME);
    if (legacy === 'light' || legacy === 'dark') saved.theme = legacy;
  }
  if (saved.readingFont === 'serif') saved.readingFont = 'system';
  if (saved.readingFont === 'sans') saved.readingFont = 'noto-sans';
  let state = { ...defaults, ...saved };
  const media = matchMedia('(prefers-color-scheme: dark)');

  function resolvedTheme() {
    return state.theme === 'system' ? (media.matches ? 'dark' : 'light') : state.theme;
  }
  function persist() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (_) {}
  }
  function apply() {
    const root = document.documentElement;
    root.dataset.theme = resolvedTheme();
    root.dataset.textSize = state.textSize;
    root.dataset.cardWeight = state.cardWeight;
    root.dataset.readingFont = state.readingFont;
    root.dataset.siteFont = state.siteFont;
    root.dataset.keywordLine = state.keywordLine ? 'on' : 'off';
    root.dataset.keywordThickness = state.keywordThickness;
    root.dataset.motion = state.motion;
    root.dataset.editMode = state.editMode ? 'on' : 'off';
    localStorage.setItem(LEGACY_THEME, root.dataset.theme);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = root.dataset.theme === 'dark' ? '#10131a' : '#f6f3ed';
    syncControls();
  }
  function get() { return { ...state, resolvedTheme: resolvedTheme() }; }
  function set(key, value) {
    if (!(key in defaults)) return;
    state[key] = value;
    if (key === 'siteFont') state.readingFont = value;
    persist();
    apply();
    document.dispatchEvent(new CustomEvent('sanqian-settings-change', { detail: { ...get(), changed: key } }));
  }
  function toggleTheme() { set('theme', resolvedTheme() === 'dark' ? 'light' : 'dark'); }
  function syncControls(root = document) {
    root.querySelectorAll('[data-setting]').forEach(el => {
      const key = el.dataset.setting;
      if (!(key in state)) return;
      if (el.type === 'checkbox') el.checked = Boolean(state[key]);
      else el.value = String(state[key]);
    });
  }
  function bindDialog(dialog) {
    if (!dialog || dialog.dataset.bound === '1') return;
    dialog.dataset.bound = '1';
    dialog.addEventListener('change', e => {
      const el = e.target.closest('[data-setting]');
      if (!el) return;
      set(el.dataset.setting, el.type === 'checkbox' ? el.checked : el.value);
    });
    dialog.querySelectorAll('[data-settings-close]').forEach(btn => btn.addEventListener('click', () => window.SANQIAN_DIALOGS?.close(dialog) || dialog.close()));
  }
  function openDialog(id = 'settingsDialog') {
    const dialog = document.getElementById(id);
    if (!dialog) return;
    bindDialog(dialog);
    syncControls(dialog);
    window.SANQIAN_DIALOGS?.open(dialog) || dialog.showModal();
  }

  media.addEventListener?.('change', () => {
    if (state.theme === 'system') {
      apply();
      document.dispatchEvent(new CustomEvent('sanqian-settings-change', { detail: { ...get(), changed: 'theme' } }));
    }
  });

  window.SANQIAN_SETTINGS = { get, set, apply, toggleTheme, openDialog, syncControls };
  apply();
})();
