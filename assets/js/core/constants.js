/**
 * 全局常量与存储键约定
 * 统一收敛数据库名、偏好存储键、正则规则与枚举，避免硬编码分散在各模块。
 */

export const APP_VERSION = '0.11.0';

// IndexedDB 数据库与仓库配置（保持原库名以兼容已有本地个人库）
export const DB_NAME = 'sanqianji-v02';
export const DB_VERSION = 2;
export const DB_STORES = ['items', 'drafts', 'recovery'];
export const SYNC_CHANNEL = 'sanqian-data-v1';

// localStorage / sessionStorage 键名
export const STORAGE_KEYS = {
  settings: 'sanqian-settings-v1',
  legacyTheme: 'sanqian-theme',
  likes: 'sanqian-reader-likes-v2',
  browseMode: 'sanqian-reader-browse-mode-v2',
  browseLayout: 'sanqian-browse-layout-v1',
  homeState: 'sanqian-home-state-v2'
};

// 完整备份包含的偏好键列表
export const BACKUP_PREF_KEYS = [
  STORAGE_KEYS.settings,
  STORAGE_KEYS.legacyTheme,
  STORAGE_KEYS.likes,
  STORAGE_KEYS.browseMode,
  STORAGE_KEYS.browseLayout
];

// 类型单复数与中文标签映射
export const TYPE_PLURAL = {
  quote: 'quotes',
  image: 'images',
  article: 'articles'
};

export const TYPE_LABELS = {
  quote: '摘句',
  image: '图片',
  article: '长文'
};

// 允许渲染的图片地址（外链、data URL、仓库内 assets/media/ 相对路径）
export const SAFE_IMAGE_URL_RE = /^(?:https?:\/\/|data:image\/|\.?\/assets\/media\/)/i;

// 归类为“无明确出处”的网络来源文案
export const NETWORK_SOURCE_RE = /^(网络|来源网络|网络观点)$/;

// 十种中文标签对应的色相（用于详情页背景光晕与鼠标光点随标签变色）
export const TAG_HUES = {
  生活: 18,
  成长: 145,
  思想: 225,
  教育: 195,
  勇气: 42,
  社会: 278,
  文学: 170,
  时间: 100,
  幽默: 335,
  其它: 210
};

// 设置面板可选字体清单
export const FONT_OPTIONS = [
  ['default', '网站默认'],
  ['system', '系统默认'],
  ['noto-sans', '思源黑体'],
  ['noto-serif', '思源宋体'],
  ['wenkai', '霞鹜文楷'],
  ['xiaowei', '站酷小薇'],
  ['brush', '毛笔手写']
];

export const GOOGLE_FONT_FAMILIES = {
  'noto-sans': 'Noto+Sans+SC:wght@400;500;600;700',
  'noto-serif': 'Noto+Serif+SC:wght@400;500;600;700',
  wenkai: 'LXGW+WenKai',
  xiaowei: 'ZCOOL+XiaoWei',
  brush: 'Ma+Shan+Zheng'
};
