/**
 * 全站外观与阅读偏好管理（Settings）
 * 支持明暗主题 × 画风主题（朴素纸墨 / 现代留白）正交组合并持久化保存。
 */
import { STORAGE_KEYS, GOOGLE_FONT_FAMILIES } from '../core/constants.js?v=0.11.8';
import { readPref, writePref, toast, errorMessage, icons, reducedMotion } from '../core/common.js?v=0.11.8';
import { openDialog, closeDialog } from './shell.js?v=0.11.8';
import { syncSelects, closeSelects } from './selects.js?v=0.11.8';

const DEFAULTS = {
  style: 'modern',
  theme: 'system',
  textSize: 'standard',
  textWeight: 'normal',
  siteFont: 'wenkai',
  keywordLine: false,
  keywordThickness: 'standard',
  cardSpeed: '100',
  motion: 'standard',
  typewriter: true,
  typingSpeed: 'standard',
  spotlightEnabled: true,
  spotlightSize: 200,
  spotlightAlpha: 9,
  spotlightFeather: 70,
  showFps: true,
  editMode: false
};

const RANGES = {
  spotlightSize: [120, 360],
  spotlightAlpha: [2, 30],
  spotlightFeather: [40, 90]
};

const ENUMS = {
  style: ['classic', 'modern'],
  theme: ['system', 'light', 'dark'],
  textSize: ['xs', 'compact', 'standard', 'large', 'xlarge'],
  textWeight: ['normal', 'medium', 'bold'],
  siteFont: ['default', 'system', 'noto-sans', 'noto-serif', 'wenkai', 'xiaowei', 'brush'],
  keywordThickness: ['thin', 'standard', 'bold'],
  cardSpeed: ['50', '75', '100', '125', '150'],
  motion: ['standard', 'reduced'],
  typingSpeed: ['slow', 'standard', 'fast']
};

const darkMedia = matchMedia('(prefers-color-scheme: dark)');
let state = { ...DEFAULTS };
let currentTab = 'display';
let onDataTabOpen = null;

export function sanitizeSettings(value) {
  const result = { ...DEFAULTS };
  if (!value || typeof value !== 'object') return result;

  const cloned = { ...value };
  const legacyFont =
    cloned.readingFont === 'sans'
      ? 'noto-sans'
      : cloned.readingFont === 'serif'
        ? 'noto-serif'
        : cloned.readingFont;

  if ((!ENUMS.siteFont.includes(cloned.siteFont) || cloned.siteFont === 'default') && ENUMS.siteFont.includes(legacyFont) && legacyFont !== 'default') {
    cloned.siteFont = legacyFont;
  }
  if ((!ENUMS.textSize.includes(cloned.textSize) || cloned.textSize === 'standard') && ENUMS.textSize.includes(cloned.cardTextSize)) {
    cloned.textSize = cloned.cardTextSize;
  }
  if (!ENUMS.textWeight.includes(cloned.textWeight) && ENUMS.textWeight.includes(cloned.cardWeight)) {
    cloned.textWeight = cloned.cardWeight;
  }

  for (const key of Object.keys(DEFAULTS)) {
    if (ENUMS[key]?.includes(String(cloned[key]))) {
      result[key] = String(cloned[key]);
    } else if (typeof DEFAULTS[key] === 'boolean' && typeof cloned[key] === 'boolean') {
      result[key] = cloned[key];
    } else if (RANGES[key] && Number.isFinite(Number(cloned[key]))) {
      const [min, max] = RANGES[key];
      result[key] = Math.min(max, Math.max(min, Math.round(Number(cloned[key]))));
    }
  }
  return result;
}

function resolvedTheme() {
  return state.theme === 'system' ? (darkMedia.matches ? 'dark' : 'light') : state.theme;
}

function syncControls() {
  document.querySelectorAll('[data-setting]').forEach(el => {
    const key = el.dataset.setting;
    const value = state[key];
    if (el.type === 'checkbox') el.checked = value;
    else el.value = value;
    if (el.type === 'range') {
      const out = document.querySelector('[data-range-val="' + key + '"]');
      if (out) out.textContent = value + (el.dataset.unit || '');
    }
  });
  syncSelects();
}

function loadFonts() {
  const key = state.siteFont;
  if (!GOOGLE_FONT_FAMILIES[key] || document.getElementById('font-' + key)) return;
  const link = document.createElement('link');
  link.id = 'font-' + key;
  link.rel = 'stylesheet';
  link.href = 'https://fonts.googleapis.com/css2?family=' + GOOGLE_FONT_FAMILIES[key] + '&display=swap';
  document.head.appendChild(link);
}

export function applySettings() {
  const root = document.documentElement;
  const theme = resolvedTheme();
  const isModern = state.style === 'modern';

  Object.assign(root.dataset, {
    style: state.style,
    theme,
    textSize: state.textSize,
    textWeight: state.textWeight,
    siteFont: state.siteFont,
    keywordLine: state.keywordLine ? 'on' : 'off',
    keywordThickness: state.keywordThickness,
    motion: state.motion,
    spotlight: state.spotlightEnabled ? 'on' : 'off',
    fps: state.showFps ? 'on' : 'off',
    editMode: state.editMode ? 'on' : 'off'
  });

  root.style.setProperty('--spotlight-size', state.spotlightSize + 'px');
  root.style.setProperty('--spotlight-alpha', (state.spotlightAlpha / 100).toFixed(2));
  root.style.setProperty('--spotlight-feather', state.spotlightFeather + '%');

  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    if (isModern) meta.content = theme === 'dark' ? '#0b0f17' : '#fbfdff';
    else meta.content = theme === 'dark' ? '#10110f' : '#f3f0e8';
  }

  const themeBtn = document.getElementById('themeToggle');
  if (themeBtn) {
    themeBtn.innerHTML = '<i data-lucide="' + (theme === 'dark' ? 'sun' : 'moon') + '"></i>';
  }

  const styleBtn = document.getElementById('styleToggle');
  if (styleBtn) {
    styleBtn.classList.toggle('is-modern', isModern);
    styleBtn.setAttribute('aria-pressed', String(isModern));
    styleBtn.title = isModern ? '当前：现代留白（点击切换朴素纸墨）' : '当前：朴素纸墨（点击切换现代留白）';
    styleBtn.innerHTML = '<i data-lucide="' + (isModern ? 'feather' : 'sparkles') + '"></i>';
  }

  syncControls();
  loadFonts();
  icons();
}

export function getSettings() {
  return { ...state, resolvedTheme: resolvedTheme() };
}

function emit(changed) {
  document.dispatchEvent(new CustomEvent('sanqian-settings-change', { detail: { ...getSettings(), changed } }));
}

export function reloadSettings() {
  let value = {};
  try {
    value = JSON.parse(readPref(STORAGE_KEYS.settings, '{}')) || {};
  } catch {
    toast('设置格式无效，已使用默认外观，原内容不受影响。', true);
  }
  if (!value.theme) {
    const old = readPref(STORAGE_KEYS.legacyTheme);
    if (old === 'light' || old === 'dark') value.theme = old;
  }
  state = sanitizeSettings(value);
  applySettings();
  emit('reload');
}

export function setSetting(key, value) {
  if (!(key in DEFAULTS)) return false;
  const next = sanitizeSettings({ ...state, [key]: value });
  try {
    writePref(STORAGE_KEYS.settings, JSON.stringify(next));
  } catch (error) {
    syncControls();
    toast(errorMessage(error), true);
    return false;
  }
  state = next;
  applySettings();
  emit(key);
  return true;
}

// 使用 View Transitions API 实现圆形波纹扩散切换（切换期间禁用子元素 transition 消除边框白闪）
function runCircularTransition(updateFn, originEvent) {
  if (typeof document.startViewTransition !== 'function' || reducedMotion(state.motion)) {
    return updateFn();
  }
  let x = innerWidth - 64;
  let y = 26;
  if (originEvent && typeof originEvent.clientX === 'number' && (originEvent.clientX || originEvent.clientY)) {
    x = originEvent.clientX;
    y = originEvent.clientY;
  } else if (originEvent?.currentTarget?.getBoundingClientRect) {
    const rect = originEvent.currentTarget.getBoundingClientRect();
    x = rect.left + rect.width / 2;
    y = rect.top + rect.height / 2;
  }
  const endRadius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  const root = document.documentElement;
  root.classList.add('is-theme-switching');
  let result = false;
  const transition = document.startViewTransition(() => {
    result = updateFn();
  });
  transition.ready
    .then(() => {
      root.animate(
        {
          clipPath: [
            `circle(0px at ${x}px ${y}px)`,
            `circle(${endRadius}px at ${x}px ${y}px)`
          ]
        },
        {
          duration: 520,
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
          pseudoElement: '::view-transition-new(root)'
        }
      );
    })
    .catch(() => {});
  transition.finished.finally(() => {
    root.classList.remove('is-theme-switching');
  });
  return result;
}

export function resetSpotlightDefaults() {
  const next = sanitizeSettings({
    ...state,
    spotlightEnabled: DEFAULTS.spotlightEnabled,
    spotlightSize: DEFAULTS.spotlightSize,
    spotlightAlpha: DEFAULTS.spotlightAlpha,
    spotlightFeather: DEFAULTS.spotlightFeather
  });
  try {
    writePref(STORAGE_KEYS.settings, JSON.stringify(next));
  } catch (error) {
    syncControls();
    toast(errorMessage(error), true);
    return false;
  }
  state = next;
  applySettings();
  emit('spotlight');
  return true;
}

export function resetAllSettings() {
  const next = { ...DEFAULTS };
  try {
    writePref(STORAGE_KEYS.settings, JSON.stringify(next));
    localStorage.removeItem(STORAGE_KEYS.legacyTheme);
  } catch (err) {
    toast(errorMessage(err), true);
    return false;
  }
  state = next;
  applySettings();
  emit('reload');
  toast('已恢复全部默认设置');
  return true;
}

export function toggleTheme(event) {
  return runCircularTransition(() => setSetting('theme', resolvedTheme() === 'dark' ? 'light' : 'dark'), event);
}

export function toggleStyle(event) {
  const nextStyle = state.style === 'modern' ? 'classic' : 'modern';
  return runCircularTransition(() => {
    const ok = setSetting('style', nextStyle);
    if (ok) toast(nextStyle === 'modern' ? '已切换为「现代留白」画风' : '已切换为「朴素纸墨」画风');
    return ok;
  }, event);
}

function showTab(name) {
  currentTab = ['display', 'data'].includes(name) ? name : 'display';
  document.querySelectorAll('[data-settings-tab]').forEach(button => {
    const active = button.dataset.settingsTab === currentTab;
    button.setAttribute('aria-selected', String(active));
    button.tabIndex = active ? 0 : -1;
  });
  document.querySelectorAll('[role="tabpanel"]').forEach(panel => {
    panel.hidden = panel.id !== 'panel-' + currentTab;
  });
  closeSelects();
  const list = document.querySelector('.settings-list');
  if (list) list.scrollTop = 0;
  if (currentTab === 'data') onDataTabOpen?.();
}

export function openSettingsDialog() {
  const dialog = document.getElementById('settingsDialog');
  syncControls();
  showTab(currentTab);
  openDialog(dialog);
}

export function initSettings({ onOpenDataTab } = {}) {
  onDataTabOpen = onOpenDataTab || null;
  const dialog = document.getElementById('settingsDialog');
  if (!dialog) return;

  dialog.addEventListener('input', event => {
    const el = event.target.closest('input[type="range"][data-setting]');
    if (el) setSetting(el.dataset.setting, Number(el.value));
  });

  dialog.addEventListener('change', event => {
    const el = event.target.closest('[data-setting]');
    if (!el || el.type === 'range') return;
    const key = el.dataset.setting;
    const val = el.type === 'checkbox' ? el.checked : el.value;
    if (key === 'theme' || key === 'style') {
      runCircularTransition(() => setSetting(key, val), { currentTarget: el.closest('.setting-row') });
    } else {
      setSetting(key, val);
    }
  });

  dialog.querySelector('[data-settings-close]').onclick = () => closeDialog(dialog);
  dialog.addEventListener('cancel', event => { event.preventDefault(); closeDialog(dialog); });
  dialog.onclick = event => { if (event.target === dialog) closeDialog(dialog); };
  const resetSpotlightBtn = dialog.querySelector('#resetSpotlight');
  if (resetSpotlightBtn) resetSpotlightBtn.onclick = resetSpotlightDefaults;
  const resetAllBtn = dialog.querySelector('#resetAllSettings');
  if (resetAllBtn) resetAllBtn.onclick = resetAllSettings;

  dialog.querySelectorAll('[data-settings-tab]').forEach(button => {
    button.onclick = () => showTab(button.dataset.settingsTab);
    button.onkeydown = event => {
      const keys = ['ArrowLeft', 'ArrowRight', 'Home', 'End'];
      if (!keys.includes(event.key)) return;
      event.preventDefault();
      const buttons = [...dialog.querySelectorAll('[data-settings-tab]')];
      const at = buttons.indexOf(button);
      const index =
        event.key === 'Home'
          ? 0
          : event.key === 'End'
            ? buttons.length - 1
            : (at + (event.key === 'ArrowRight' ? 1 : buttons.length - 1)) % buttons.length;
      buttons[index].click();
      buttons[index].focus();
    };
  });

  darkMedia.addEventListener('change', () => {
    if (state.theme === 'system') {
      applySettings();
      emit('theme');
    }
  });

  matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', () => emit('motion'));

  window.addEventListener('storage', event => {
    if (event.key === STORAGE_KEYS.settings || event.key === null) reloadSettings();
  });

  reloadSettings();
}
