import { safeFetchExternal } from './net-safety.js';
import { htmlToMarkdown, decodeEntities } from './html-to-markdown.js';

function metaContent(html, patterns) {
  for (const re of patterns) {
    const m = re.exec(html);
    if (m && m[1]) return decodeEntities(m[1]).trim();
  }
  return '';
}

function pickMainHtml(html) {
  const candidates = [
    /<article\b[^>]*>([\s\S]*?)<\/article>/i,
    /<main\b[^>]*>([\s\S]*?)<\/main>/i,
    /<div[^>]*(?:id|class)=["'][^"']*(?:content|article|post|markdown|entry)[^"']*["'][^>]*>([\s\S]*?)<\/div>/i,
  ];
  for (const re of candidates) {
    const m = re.exec(html);
    if (m && m[1] && m[1].replace(/<[^>]+>/g, '').trim().length > 200) return m[1];
  }
  const body = /<body\b[^>]*>([\s\S]*?)<\/body>/i.exec(html);
  return body ? body[1] : html;
}

/** Extract readable article markdown from raw HTML. */
export function extractArticle(html, url) {
  const raw = String(html ?? '');
  const title =
    metaContent(raw, [
      /<meta[^>]+property=["']og:title["'][^>]*content=["']([^"']+)["']/i,
      /<meta[^>]+content=["']([^"']+)["'][^>]*property=["']og:title["']/i,
    ]) ||
    metaContent(raw, [/<title[^>]*>([\s\S]*?)<\/title>/i]) ||
    '剪藏笔记';
  const description = metaContent(raw, [
    /<meta[^>]+name=["']description["'][^>]*content=["']([^"']+)["']/i,
    /<meta[^>]+property=["']og:description["'][^>]*content=["']([^"']+)["']/i,
  ]);
  const siteName =
    metaContent(raw, [/<meta[^>]+property=["']og:site_name["'][^>]*content=["']([^"']+)["']/i]) ||
    (() => {
      try {
        return new URL(url).hostname;
      } catch {
        return '';
      }
    })();
  const iconMatch =
    /<link[^>]+rel=["'](?:icon|shortcut icon|apple-touch-icon)["'][^>]*href=["']([^"']+)["']/i.exec(raw) ||
    /<link[^>]+href=["']([^"']+)["'][^>]*rel=["'](?:icon|shortcut icon)["']/i.exec(raw);
  let favicon = iconMatch ? iconMatch[1] : '';
  try {
    if (favicon) favicon = new URL(favicon, url).toString();
  } catch {
    favicon = '';
  }
  let main = pickMainHtml(raw);
  main = main.replace(/<(nav|footer|header|aside|form|button|iframe)\b[\s\S]*?<\/\1>/gi, '');
  const markdown = htmlToMarkdown(main, { baseUrl: url });
  return { title, description, siteName, favicon, markdown };
}

export async function clipWebPage(url) {
  const res = await safeFetchExternal(url, { maxBytes: 2.5 * 1024 * 1024, headers: { accept: 'text/html,*/*' } });
  if (!res.ok) throw new Error(`抓取失败：HTTP ${res.status}`);
  const finalUrl = res.url;
  const article = extractArticle(res.text, finalUrl);
  const markdown = `> 来源：[${article.siteName || finalUrl}](${finalUrl})\n\n${article.markdown}\n`;
  return { ...article, url: finalUrl, markdown };
}

export { extractArticle as parseHtmlArticle };
