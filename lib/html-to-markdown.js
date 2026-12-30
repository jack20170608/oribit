const NAMED_ENTITIES = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  mdash: '—',
  ndash: '–',
  hellip: '…',
  rsquo: '’',
  lsquo: '‘',
  ldquo: '“',
  rdquo: '”',
  copy: '©',
  reg: '®',
  trade: '™',
  middot: '·',
  bull: '•',
  laquo: '«',
  raquo: '»',
};

export function decodeEntities(text) {
  return String(text ?? '').replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (m, code) => {
    if (code[0] === '#') {
      const isHex = code[1] === 'x' || code[1] === 'X';
      const n = parseInt(isHex ? code.slice(2) : code.slice(1), isHex ? 16 : 10);
      if (Number.isFinite(n) && n > 0 && n < 0x110000) {
        try {
          return String.fromCodePoint(n);
        } catch {
          return m;
        }
      }
      return m;
    }
    return NAMED_ENTITIES[code.toLowerCase()] ?? m;
  });
}

function absoluteUrl(href, baseUrl) {
  try {
    return new URL(href, baseUrl).toString();
  } catch {
    return href;
  }
}

/**
 * Lightweight offline HTML -> Markdown conversion for paste / web clipping.
 */
export function htmlToMarkdown(html, { baseUrl } = {}) {
  let s = String(html ?? '');
  const codeBlocks = [];
  s = s.replace(/<!--[\s\S]*?-->/g, '');
  s = s.replace(/<(script|style|noscript|svg|head|template)[\s\S]*?<\/\1>/gi, '');
  s = s.replace(/<pre[^>]*>([\s\S]*?)<\/pre>/gi, (_m, inner) => {
    const langMatch = /class=["'][^"']*language-([\w+-]+)/i.exec(inner);
    const code = decodeEntities(
      inner
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<[^>]+>/g, ''),
    ).trim();
    const token = `\u0000CODE${codeBlocks.length}\u0000`;
    codeBlocks.push(`\`\`\`${langMatch ? langMatch[1] : ''}\n${code}\n\`\`\``);
    return `\n\n${token}\n\n`;
  });
  s = s.replace(/<(h[1-6])[^>]*>([\s\S]*?)<\/\1>/gi, (_m, tag, inner) => {
    const level = Number(tag[1]);
    return `\n\n${'#'.repeat(level)} ${inner.trim().replace(/\s+/g, ' ')}\n\n`;
  });
  s = s.replace(/<blockquote[^>]*>([\s\S]*?)<\/blockquote>/gi, (_m, inner) => {
    const text = inner.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    return `\n\n> ${text}\n\n`;
  });
  s = s.replace(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (_m, href, inner) => {
    const label = inner.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim() || href;
    return `[${label}](${absoluteUrl(decodeEntities(href), baseUrl)})`;
  });
  s = s.replace(/<img\b[^>]*>/gi, (tag) => {
    const src = /src=["']([^"']+)["']/i.exec(tag)?.[1] || '';
    const alt = /alt=["']([^"']*)["']/i.exec(tag)?.[1] || '';
    return src ? `![${alt}](${absoluteUrl(decodeEntities(src), baseUrl)})` : '';
  });
  s = s.replace(/<(strong|b)[^>]*>([\s\S]*?)<\/\1>/gi, (_m, _t, inner) => `**${inner.trim()}**`);
  s = s.replace(/<(em|i)[^>]*>([\s\S]*?)<\/\1>/gi, (_m, _t, inner) => `*${inner.trim()}*`);
  s = s.replace(/<(code)[^>]*>([\s\S]*?)<\/\1>/gi, (_m, _t, inner) => `\`${decodeEntities(inner).replace(/`/g, '\\`')}\``);
  s = s.replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, (_m, inner) => `\n- ${inner.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()}`);
  s = s.replace(/<(ul|ol)[^>]*>/gi, '\n').replace(/<\/(ul|ol)>/gi, '\n');
  s = s.replace(/<br\s*\/?>/gi, '\n');
  s = s.replace(/<hr\s*\/?>/gi, '\n\n---\n\n');
  s = s.replace(/<\/(p|div|section|article|header|footer|main|tr|table|figure)>/gi, '\n\n');
  s = s.replace(/<(p|div|section|article|header|footer|main|tr|table|figure)[^>]*>/gi, '\n');
  s = s.replace(/<\/?[^>]+>/g, '');
  s = decodeEntities(s);
  s = s
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/g, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  s = s.replace(/\u0000CODE(\d+)\u0000/g, (_m, i) => codeBlocks[Number(i)] || '');
  return s.trim();
}
