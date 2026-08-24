(() => {
  const groups = {
    phrases: [
      '一蓑烟雨任平生','知识就是力量','人皆知有用之用','无用之用','认清生活的真相','热爱生活','最遥远的梦想','最朴素的生活',
      '天寒地冻','路远马亡','见义勇为','邪不压正','义正辞严','浩气长存','珍惜当下','自我主宰','再度升起','英雄主义',
      '雨中起舞','摆脱冷气','向上走','不完美和解','内心的淡定与从容','后人哀之','不鉴之','奔赴月亮','置身于繁星之中'
    ],
    concepts: [
      '勇气','自由','智慧','成熟','梦想','青春','生命','光辉','坠落','成长','教育','心灵','火种','知识','力量','记忆','快乐','时间',
      '恐惧','未知','告别','等待','相遇','月亮','繁星','风暴','目的地','出发','复杂','简单','选择','社会','幽默','淡定','从容','真心',
      '夏花','秋叶','绚烂','静美','宇宙','渔网','无知','警示','初心'
    ]
  };

  const terms = [...new Set([...groups.phrases, ...groups.concepts])]
    .filter(Boolean)
    .sort((a, b) => b.length - a.length || a.localeCompare(b, 'zh-CN'));

  function segments(text, options = {}) {
    const source = String(text || '');
    const limit = Number.isFinite(options.limit) ? Math.max(0, options.limit) : 4;
    const out = [];
    let plain = '';
    let hits = 0;
    let i = 0;
    const flush = () => { if (plain) { out.push({ text: plain, keyword: false }); plain = ''; } };

    while (i < source.length) {
      let match = null;
      if (hits < limit) {
        for (const term of terms) {
          if (source.startsWith(term, i)) { match = term; break; }
        }
      }
      if (match) {
        flush();
        out.push({ text: match, keyword: true });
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
    return String(value).replace(/[&<>'"]/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', "'":'&#39;', '"':'&quot;' }[c]));
  }

  function toHTML(text, options = {}) {
    return segments(text, options).map(part => part.keyword
      ? `<mark class="keyword-highlight">${escapeHtml(part.text)}</mark>`
      : escapeHtml(part.text)
    ).join('');
  }

  window.SANQIAN_KEYWORDS = { groups, terms, segments, toHTML };
})();
