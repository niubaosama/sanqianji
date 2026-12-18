/**
 * 关键词提取与手写笔触标记工具
 * 只保留 2-5 字的高辨识度词语，并按稳定哈希分配 6 种手绘 SVG 笔触样式。
 */

export const groups = {
  idioms: [
    '天寒地冻', '路远马亡', '见义勇为', '邪不压正', '浩气长存',
    '珍惜当下', '自我主宰', '无用之用', '雨中起舞', '摆脱冷气', '认清真相'
  ],
  concepts: [
    '勇气', '自由', '智慧', '梦想', '成长', '成熟', '青春', '生命',
    '知识', '力量', '教育', '心灵', '记忆', '快乐', '时间', '恐惧',
    '未知', '告别', '等待', '相遇', '月亮', '繁星', '出发', '选择',
    '社会', '淡定', '从容', '真心', '静美', '光辉', '希望', '初心'
  ]
};

const lengthOf = value => Array.from(String(value || '')).length;

function hash(value) {
  let n = 2166136261;
  for (const ch of String(value || '')) {
    n ^= ch.codePointAt(0);
    n = Math.imul(n, 16777619);
  }
  return n >>> 0;
}

export const terms = [...new Set([...groups.idioms, ...groups.concepts])]
  .filter(term => term && lengthOf(term) >= 2 && lengthOf(term) <= 5)
  .sort((a, b) => lengthOf(b) - lengthOf(a) || a.localeCompare(b, 'zh-CN'));

export function segments(text, options = {}) {
  const source = String(text || '');
  const limit = Number.isFinite(options.limit) ? Math.max(0, options.limit) : 4;
  const salt = String(options.salt || source.slice(0, 24));
  const out = [];
  let plain = '';
  let hits = 0;
  let i = 0;

  const flush = () => {
    if (plain) {
      out.push({ text: plain, keyword: false });
      plain = '';
    }
  };

  while (i < source.length) {
    let match = null;
    if (hits < limit) {
      for (const term of terms) {
        if (source.startsWith(term, i)) {
          match = term;
          break;
        }
      }
    }
    if (match) {
      flush();
      out.push({ text: match, keyword: true, style: hash(`${salt}|${match}|${i}|${hits}`) % 6 });
      hits += 1;
      i += match.length;
    } else {
      plain += source[i];
      i += 1;
    }
  }
  flush();
  return out;
}

function escapeHtml(value = '') {
  return String(value).replace(/[&<>'"]/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    "'": '&#39;',
    '"': '&quot;'
  }[c]));
}

export function toHTML(text, options = {}) {
  return segments(text, options)
    .map(part => (part.keyword
      ? `<mark class="keyword-highlight is-ready" data-hl="${part.style}">${escapeHtml(part.text)}</mark>`
      : escapeHtml(part.text)))
    .join('');
}
