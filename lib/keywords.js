const STOPWORDS = new Set([
  'the','and','for','with','that','this','from','have','has','are','was','were','not','but','you','your','our','can','will','would','should','could','into','about','than','then','when','where','which','while','also','more','most','some','such','only','over','under','after','before','between','been','being','because','there','their','they','them','its','it\'s','is','of','to','in','on','at','by','as','or','an','a','be','do','does','did','so','if','we','i','my','me','he','she','his','her','what','how','why','all','any','each','other','same','too','very','just','now','new','use','used','using','via',
  '我们','你们','他们','这个','那个','这些','那些','一个','一些','可以','需要','因为','所以','如果','但是','然后','以及','或者','其中','进行','通过','对于','关于','不是','没有','已经','还是','就是','这样','那样','什么','怎么','为什么','如何','的话','时候','之后','之前','同时','并且','而且','但是','不过','其实','非常','比较','一下','一种','一样','自己','大家','我们','这里','那里',
]);

function stripMarkdown(text) {
  return String(text ?? '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[\[([^\]|#]+)(?:[|#][^\]]*)?\]\]/g, '$1')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^>\s?/gm, '')
    .replace(/\[![A-Za-z]+\][+-]?\s*/g, ' ')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/^\s*\d+\.\s+/gm, '')
    .replace(/[*_~]{1,3}/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\|/g, ' ')
    .replace(/^---$/gm, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function makeExcerpt(markdown, maxLength = 220) {
  const plain = stripMarkdown(markdown).replace(/\s+/g, ' ').trim();
  if (plain.length <= maxLength) return plain;
  return `${plain.slice(0, maxLength - 1).trimEnd()}…`;
}

export function extractKeywords(markdown, max = 10) {
  const plain = stripMarkdown(markdown).toLowerCase();
  const counts = new Map();
  const bump = (word, weight = 1) => {
    if (!word) return;
    counts.set(word, (counts.get(word) || 0) + weight);
  };
  const latin = plain.match(/[a-z][a-z0-9_+#.-]{2,}/g) || [];
  for (const w of latin) {
    if (STOPWORDS.has(w) || w.length > 40) continue;
    bump(w, 1);
  }
  const cjkRuns = plain.match(/[\u3400-\u9fff]{2,}/g) || [];
  for (const run of cjkRuns) {
    const maxLen = Math.min(4, run.length);
    for (let len = maxLen; len >= 2; len -= 1) {
      for (let i = 0; i + len <= run.length; i += 1) {
        const gram = run.slice(i, i + len);
        if (STOPWORDS.has(gram)) continue;
        bump(gram, len >= 3 ? 1.4 : 1);
      }
    }
  }
  const scored = [...counts.entries()]
    .map(([word, count]) => {
      const cjk = /[\u3400-\u9fff]/.test(word);
      const lengthBonus = cjk ? Math.min(word.length, 4) : Math.min(word.length, 12) / 3;
      return { word, score: count * lengthBonus };
    })
    .sort((a, b) => b.score - a.score || a.word.localeCompare(b.word))
    .slice(0, Math.max(max * 2, max));

  const selected = [];
  for (const { word } of scored) {
    if (selected.length >= max) break;
    // avoid near-duplicate overlapping CJK n-grams
    if (/[\u3400-\u9fff]/.test(word) && selected.some((s) => s.includes(word) || word.includes(s))) continue;
    selected.push(word);
  }
  return selected;
}

export { stripMarkdown };
