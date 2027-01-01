'use client';

import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { Compartment, EditorState } from '@codemirror/state';
import {
  EditorView,
  keymap,
  placeholder,
  drawSelection,
  dropCursor,
  highlightActiveLine,
  highlightActiveLineGutter,
  lineNumbers,
} from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { markdown, markdownLanguage, markdownKeymap } from '@codemirror/lang-markdown';
import { languages } from '@codemirror/language-data';
import {
  syntaxHighlighting,
  HighlightStyle,
  indentUnit,
  bracketMatching,
  foldGutter,
  foldKeymap,
  syntaxTree,
} from '@codemirror/language';
import {
  autocompletion,
  completionKeymap,
  startCompletion,
  closeBrackets,
  closeBracketsKeymap,
} from '@codemirror/autocomplete';
import { searchKeymap, highlightSelectionMatches, openSearchPanel } from '@codemirror/search';
import { tags as t } from '@lezer/highlight';
import { htmlToMarkdown } from '@/lib/html-to-markdown.js';
import { todayLocal } from '@/lib/api.js';

const highlightStyle = HighlightStyle.define([
  { tag: t.heading1, color: 'var(--foreground)', fontWeight: '750' },
  { tag: [t.heading2, t.heading3, t.heading4, t.heading5, t.heading6], color: 'var(--foreground)', fontWeight: '700' },
  { tag: t.emphasis, fontStyle: 'italic' },
  { tag: t.strong, fontWeight: '700' },
  { tag: [t.link, t.url], color: 'var(--brand)' },
  { tag: t.monospace, color: 'color-mix(in srgb, var(--foreground) 82%, var(--brand))' },
  { tag: t.quote, color: 'var(--muted-foreground)' },
  { tag: t.list, color: 'var(--muted-foreground)' },
  { tag: [t.meta, t.processingInstruction, t.contentSeparator], color: 'var(--muted-foreground)' },
  { tag: t.comment, color: 'var(--muted-foreground)', fontStyle: 'italic' },
  { tag: [t.atom, t.number, t.bool], color: 'var(--warning)' },
  { tag: [t.keyword, t.operatorKeyword], color: 'var(--brand)' },
  { tag: [t.string, t.special(t.string)], color: 'var(--success)' },
  { tag: t.strikethrough, textDecoration: 'line-through' },
  { tag: t.escape, color: 'var(--muted-foreground)' },
]);

function tableTemplate() {
  const header = '| 列 1 | 列 2 | 列 3 | 列 4 | 列 5 | 列 6 |';
  const sep = '| --- | --- | --- | --- | --- | --- |';
  const row = '|  |  |  |  |  |  |';
  return `${header}\n${sep}\n${row}\n${row}\n${row}\n${row}\n${row}\n`;
}

const MERMAID_FLOW = '```mermaid\nflowchart LR\n  A[开始] --> B{判断}\n  B -->|是| C[执行]\n  B -->|否| D[结束]\n```';
const MERMAID_SEQ = '```mermaid\nsequenceDiagram\n  participant U as 用户\n  participant S as 系统\n  U->>S: 请求\n  S-->>U: 响应\n```';
const QUERY_TEMPLATE = '```orbit-query\ntype: notes\ntag: \nsort: updated\nlimit: 10\n```';

const SLASH_ITEMS = [
  { key: 'h1', label: '/h1', detail: '一级标题', type: 'heading', block: true, insert: '# ', cursor: 2 },
  { key: 'h2', label: '/h2', detail: '二级标题', type: 'heading', block: true, insert: '## ', cursor: 3 },
  { key: 'h3', label: '/h3', detail: '三级标题', type: 'heading', block: true, insert: '### ', cursor: 4 },
  { key: 'todo', label: '/todo', detail: '待办清单', type: 'keyword', block: true, insert: '- [ ] ', cursor: 6 },
  { key: 'quote', label: '/quote', detail: '引用块', type: 'keyword', block: true, insert: '> ', cursor: 2 },
  { key: 'code', label: '/code', detail: '代码块', type: 'keyword', block: true, insert: '```\n\n```', cursor: 4 },
  { key: 'mermaid', label: '/mermaid', detail: 'Mermaid 流程图', type: 'keyword', block: true, insert: MERMAID_FLOW, cursor: MERMAID_FLOW.length },
  { key: 'sequence', label: '/sequence', detail: 'Mermaid 时序图', type: 'keyword', block: true, insert: MERMAID_SEQ, cursor: MERMAID_SEQ.length },
  { key: 'math', label: '/math', detail: 'KaTeX 公式块', type: 'keyword', block: true, insert: '$$\n\n$$', cursor: 3 },
  { key: 'table', label: '/table', detail: '6×6 可视化表格', type: 'keyword', block: true, insert: tableTemplate(), cursor: tableTemplate().indexOf('| 列 1') + 2 },
  { key: 'query', label: '/query', detail: 'orbit-query 动态查询表格', type: 'keyword', block: true, insert: QUERY_TEMPLATE, cursor: QUERY_TEMPLATE.indexOf('tag: ') + 5 },
  { key: 'callout', label: '/callout', detail: '可折叠 Callout 提示框', type: 'keyword', block: true, insert: '> [!note] 标题\n> 内容', cursor: 10 },
  { key: 'hr', label: '/hr', detail: '分割线', type: 'keyword', block: true, insert: '---', cursor: 3 },
  { key: 'date', label: '/date', detail: '插入今天的日期', type: 'keyword', block: false, insert: () => todayLocal() },
  { key: 'asset', label: '/asset', detail: '插入资源库图片 / 附件', type: 'keyword', block: false, action: 'asset' },
  { key: 'image', label: '/image', detail: '上传并插入图片', type: 'keyword', block: false, action: 'asset' },
  { key: 'note', label: '/note', detail: '插入双链 [[笔记]]', type: 'keyword', block: false, insert: '[[' },
  { key: 'preview', label: '/preview', detail: '切换预览模式', type: 'keyword', block: false, action: 'preview' },
];

function applyInsert(view, from, to, text, cursorOffset, { block = false } = {}) {
  let prefix = '';
  if (block) {
    const line = view.state.doc.lineAt(from);
    if (line.text.slice(0, from - line.from).trim().length > 0) prefix = '\n';
  }
  const insert = prefix + text;
  const anchor = from + prefix.length + (cursorOffset != null ? cursorOffset : insert.length);
  view.dispatch({
    changes: { from, to, insert },
    selection: { anchor, head: anchor },
    scrollIntoView: true,
  });
  view.focus();
}

function slashSourceFactory(noteTitlesRef, handlersRef, getView) {
  return (context) => {
    const pos = context.pos;
    const line = context.state.doc.lineAt(pos);
    const before = line.text.slice(0, pos - line.from);
    const match = /(?:^|\s)\/([^\s]*)$/.exec(before);
    if (!match) return null;
    const slashIndex = line.from + before.lastIndexOf('/');
    const typed = match[1] || '';
    // Avoid triggering inside inline code or URLs and when the slash is preceded by a word character.
    const charBefore = slashIndex > line.from ? context.state.sliceDoc(slashIndex - 1, slashIndex) : '';
    if (charBefore && !/\s/.test(charBefore) && !/[(（[{>]/.test(charBefore)) return null;
    if ((context.state.sliceDoc(0, slashIndex).match(/`/g) || []).length % 2 === 1) return null;
    const options = SLASH_ITEMS.filter(
      (item) => !typed || item.label.toLowerCase().includes(typed.toLowerCase()) || item.detail.includes(typed),
    ).map((item) => ({
      label: item.label,
      detail: item.detail,
      type: item.type,
      boost: item.label === `/${typed}` ? 2 : 0,
      apply: (view, _completion, from, to) => {
        if (item.action) {
          view.dispatch({ changes: { from, to, insert: '' } });
          handlersRef.current?.onSlashAction?.(item.action);
          return;
        }
        const raw = typeof item.insert === 'function' ? item.insert() : item.insert;
        applyInsert(view, from, to, raw, item.cursor ?? null, { block: item.block });
      },
    }));
    if (!options.length && typed) return null;
    return { from: slashIndex, options, validFor: /^\/[^\s]*$/ };
  };
}

function wikiSourceFactory(noteTitlesRef) {
  return (context) => {
    const match = context.matchBefore(/\[\[[^\]\n]*$/);
    if (!match) return null;
    const typed = match.text.slice(2);
    const titles = noteTitlesRef.current || [];
    const options = titles
      .filter((title) => !typed || String(title).toLowerCase().includes(typed.toLowerCase()))
      .slice(0, 80)
      .map((title) => ({
        label: title,
        detail: '笔记',
        type: 'text',
        apply: (view, _completion, from, to) => {
          const after = view.state.sliceDoc(to, to + 2);
          const insertText = after === ']]' ? title : `${title}]]`;
          view.dispatch({
            changes: { from, to, insert: insertText },
            selection: { anchor: from + insertText.length },
          });
          view.focus();
        },
      }));
    if (!options.length) return null;
    return { from: match.from + 2, options, validFor: /^[^\[\]\n]*$/ };
  };
}

function detectActiveFormats(state) {
  const sel = state.selection.main;
  const head = sel.head;
  const line = state.doc.lineAt(head);
  const text = line.text;
  const formats = {
    h1: false,
    h2: false,
    h3: false,
    bold: false,
    italic: false,
    strike: false,
    highlight: false,
    inlineCode: false,
    codeBlock: false,
    quote: false,
    ul: false,
    ol: false,
    todo: false,
  };

  if (/^#\s/.test(text)) formats.h1 = true;
  else if (/^##\s/.test(text)) formats.h2 = true;
  else if (/^###\s/.test(text)) formats.h3 = true;

  if (/^\s*[-*+]\s+\[[ xX]\]/.test(text)) formats.todo = true;
  else if (/^\s*[-*+]\s/.test(text)) formats.ul = true;
  else if (/^\s*\d+\.\s/.test(text)) formats.ol = true;
  if (/^\s*>\s?/.test(text)) formats.quote = true;

  try {
    let node = syntaxTree(state).resolveInner(head, -1);
    while (node) {
      const name = node.name;
      if (name === 'ATXHeading1') formats.h1 = true;
      else if (name === 'ATXHeading2') formats.h2 = true;
      else if (name === 'ATXHeading3') formats.h3 = true;
      else if (name === 'StrongEmphasis') formats.bold = true;
      else if (name === 'Emphasis') formats.italic = true;
      else if (name === 'Strikethrough') formats.strike = true;
      else if (name === 'InlineCode') formats.inlineCode = true;
      else if (name === 'FencedCode' || name === 'CodeBlock') formats.codeBlock = true;
      else if (name === 'Blockquote') formats.quote = true;
      else if (name === 'Task') formats.todo = true;
      else if (name === 'OrderedList') formats.ol = true;
      else if (name === 'BulletList' && !formats.todo) formats.ul = true;
      node = node.parent;
    }
  } catch {
    /* ignore syntax tree errors */
  }

  const colOffset = head - line.from;
  const before = text.slice(0, colOffset);
  const after = text.slice(colOffset);
  if ((before.match(/==/g) || []).length % 2 === 1 && after.includes('==')) {
    formats.highlight = true;
  }

  return formats;
}

/**
 * CodeMirror 6 Markdown editor: syntax highlight, slash menu, [[wikilink]]
 * completion, paste image / HTML→Markdown, live cursor & format awareness,
 * progressive section folding, scroll reporting and an imperative handle.
 */
const CodeMirrorMarkdown = forwardRef(function CodeMirrorMarkdown(
  {
    value = '',
    onChange,
    onSave,
    noteTitles = [],
    placeholder: placeholderText = '开始写作…  输入 / 唤出命令菜单，[[ 链接其他笔记',
    onPasteImage,
    onSlashAction,
    onScrollRatio,
    onScrollInfo,
    onCursorChange,
    lineNumbers: showLineNumbers = true,
    autoFocus = false,
    className,
  },
  ref,
) {
  const hostRef = useRef(null);
  const viewRef = useRef(null);
  const onChangeRef = useRef(onChange);
  const onSaveRef = useRef(onSave);
  const onPasteImageRef = useRef(onPasteImage);
  const onSlashActionRef = useRef(onSlashAction);
  const noteTitlesRef = useRef(noteTitles);
  const onScrollRatioRef = useRef(null);
  const onScrollInfoRef = useRef(null);
  const onCursorChangeRef = useRef(null);
  const cursorSigRef = useRef('');
  const internalCopyAt = useRef(0);
  const applyingExternalRef = useRef(false);
  const handlersRef = useRef({ onSlashAction: null });
  const lineNumberCompartmentRef = useRef(new Compartment());

  onChangeRef.current = onChange;
  onSaveRef.current = onSave;
  onPasteImageRef.current = onPasteImage;
  onSlashActionRef.current = onSlashAction;
  onScrollRatioRef.current = onScrollRatio;
  onScrollInfoRef.current = onScrollInfo;
  onCursorChangeRef.current = onCursorChange;
  handlersRef.current.onSlashAction = (action) => onSlashActionRef.current?.(action);
  noteTitlesRef.current = noteTitles;

  useImperativeHandle(
    ref,
    () => ({
      focus: () => viewRef.current?.focus(),
      getValue: () => viewRef.current?.state.doc.toString() ?? '',
      insert: (text, opts = {}) => {
        const view = viewRef.current;
        if (!view) return;
        const sel = view.state.selection.main;
        const from = opts.replaceSelection === false ? sel.to : sel.from;
        const to = opts.replaceSelection === false ? sel.to : sel.to;
        view.dispatch({
          changes: { from, to, insert: text },
          selection: { anchor: from + text.length },
          scrollIntoView: true,
        });
        view.focus();
      },
      insertBlock: (text) => {
        const view = viewRef.current;
        if (!view) return;
        const current = view.state.doc.toString();
        const prefix = current && !current.endsWith('\n') ? '\n\n' : current ? '\n' : '';
        const pos = view.state.doc.length;
        view.dispatch({
          changes: { from: pos, to: pos, insert: `${prefix}${text}\n` },
          selection: { anchor: pos + prefix.length + text.length + 1 },
          scrollIntoView: true,
        });
        view.focus();
      },
      scrollToRatio: (ratio) => {
        const view = viewRef.current;
        if (!view) return;
        const sc = view.scrollDOM;
        const max = sc.scrollHeight - sc.clientHeight;
        if (max > 0) sc.scrollTop = Math.max(0, Math.min(1, ratio)) * max;
      },
      scrollToLine: (lineNumber) => {
        const view = viewRef.current;
        if (!view || !lineNumber) return;
        const clamped = Math.max(1, Math.min(view.state.doc.lines, Number(lineNumber)));
        const target = view.state.doc.line(clamped);
        view.dispatch({
          selection: { anchor: target.from },
          effects: EditorView.scrollIntoView(target.from, { y: 'start', yMargin: 24 }),
        });
        view.focus();
      },
      getScrollRatio: () => {
        const view = viewRef.current;
        if (!view) return 0;
        const sc = view.scrollDOM;
        const max = sc.scrollHeight - sc.clientHeight;
        return max > 0 ? sc.scrollTop / max : 0;
      },
      startCompletion: () => {
        const view = viewRef.current;
        if (view) startCompletion(view);
      },
      openSearch: () => {
        const view = viewRef.current;
        if (view) {
          openSearchPanel(view);
          view.focus();
        }
      },
      getView: () => viewRef.current,
    }),
    [],
  );

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return undefined;

    const emitCursor = (edState) => {
      if (!onCursorChangeRef.current) return;
      const sel = edState.selection.main;
      const lineObj = edState.doc.lineAt(sel.head);
      const line = lineObj.number;
      const col = sel.head - lineObj.from + 1;
      const selectionChars = sel.empty ? 0 : Math.abs(sel.to - sel.from);
      const activeFormats = detectActiveFormats(edState);
      const formatMask = Object.keys(activeFormats)
        .filter((k) => activeFormats[k])
        .join(',');
      const sig = `${line}:${col}:${selectionChars}:${formatMask}`;
      if (sig === cursorSigRef.current) return;
      cursorSigRef.current = sig;
      onCursorChangeRef.current({ line, col, selectionChars, activeFormats });
    };

    const state = EditorState.create({
      doc: String(value ?? ''),
      extensions: [
        lineNumberCompartmentRef.current.of(showLineNumbers ? lineNumbers() : []),
        foldGutter({
          markerDOM: (open) => {
            const el = document.createElement('span');
            el.className = 'cm-fold-marker';
            el.dataset.folded = open ? 'false' : 'true';
            el.title = open ? '折叠段落/代码块' : '展开已折叠内容';
            el.textContent = open ? '▾' : '▸';
            return el;
          },
        }),
        highlightActiveLineGutter(),
        history(),
        drawSelection(),
        dropCursor(),
        EditorState.allowMultipleSelections.of(true),
        indentUnit.of('  '),
        bracketMatching(),
        closeBrackets(),
        autocompletion({
          override: [slashSourceFactory(noteTitlesRef, handlersRef, () => viewRef.current), wikiSourceFactory(noteTitlesRef)],
          activateOnTyping: true,
          icons: false,
          maxRenderedOptions: 60,
          defaultKeymap: true,
          closeOnBlur: true,
        }),
        highlightActiveLine(),
        highlightSelectionMatches(),
        markdown({ base: markdownLanguage, codeLanguages: languages, completeHTMLTags: true }),
        syntaxHighlighting(highlightStyle),
        EditorView.lineWrapping,
        placeholder(placeholderText),
        keymap.of([
          {
            key: 'Mod-s',
            preventDefault: true,
            run: () => {
              onSaveRef.current?.();
              return true;
            },
          },
          ...markdownKeymap,
          ...closeBracketsKeymap,
          ...foldKeymap,
          ...defaultKeymap,
          ...searchKeymap,
          ...historyKeymap,
          ...completionKeymap,
          indentWithTab,
        ]),
        EditorView.updateListener.of((update) => {
          if (update.docChanged && !applyingExternalRef.current) {
            onChangeRef.current?.(update.state.doc.toString());
          }
          if (update.docChanged || update.selectionSet) emitCursor(update.state);
        }),
        EditorView.domEventHandlers({
          copy: () => {
            internalCopyAt.current = Date.now();
            return false;
          },
          cut: () => {
            internalCopyAt.current = Date.now();
            return false;
          },
          paste: (event, view) => {
            const cd = event.clipboardData;
            if (!cd) return false;
            const imageFiles = [];
            for (const item of cd.items || []) {
              if (item.kind === 'file' && String(item.type || '').startsWith('image/')) {
                const file = item.getAsFile();
                if (file) imageFiles.push(file);
              }
            }
            if (imageFiles.length && onPasteImageRef.current) {
              event.preventDefault();
              onPasteImageRef.current(imageFiles);
              return true;
            }
            if (Date.now() - internalCopyAt.current < 4000) return false;
            const html = cd.getData('text/html');
            if (html && /<\/?[a-z][\s\S]*>/i.test(html)) {
              const md = htmlToMarkdown(html);
              if (md.trim()) {
                event.preventDefault();
                const sel = view.state.selection.main;
                view.dispatch({
                  changes: { from: sel.from, to: sel.to, insert: md },
                  selection: { anchor: sel.from + md.length },
                });
                return true;
              }
            }
            return false;
          },
        }),
      ],
    });
    const view = new EditorView({ state, parent: host });
    viewRef.current = view;
    emitCursor(view.state);

    const onScroll = () => {
      const sc = view.scrollDOM;
      const max = sc.scrollHeight - sc.clientHeight;
      const ratio = max > 0 ? sc.scrollTop / max : 0;
      onScrollRatioRef.current?.(ratio);
      if (onScrollInfoRef.current) {
        let topLine = 1;
        try {
          const block = view.lineBlockAtHeight(Math.max(0, sc.scrollTop + 20));
          topLine = view.state.doc.lineAt(block.from).number;
        } catch {
          topLine = 1;
        }
        onScrollInfoRef.current({ ratio, topLine, scrollable: max > 24 });
      }
    };
    view.scrollDOM.addEventListener('scroll', onScroll, { passive: true });
    if (autoFocus) {
      requestAnimationFrame(() => {
        try {
          view.focus();
        } catch {
          /* ignore */
        }
      });
    }
    return () => {
      view.scrollDOM.removeEventListener('scroll', onScroll);
      view.destroy();
      viewRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    try {
      view.dispatch({
        effects: lineNumberCompartmentRef.current.reconfigure(showLineNumbers ? lineNumbers() : []),
      });
    } catch {
      /* ignore */
    }
  }, [showLineNumbers]);

  // External value updates (loaded note, template, or external disk sync):
  // apply a minimal common prefix/suffix patch so cursor & scroll position survive smoothly.
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const current = view.state.doc.toString();
    const nextVal = String(value ?? '');
    if (nextVal === current) return;
    let start = 0;
    const minLen = Math.min(current.length, nextVal.length);
    while (start < minLen && current.charCodeAt(start) === nextVal.charCodeAt(start)) {
      start += 1;
    }
    let endCur = current.length;
    let endNext = nextVal.length;
    while (endCur > start && endNext > start && current.charCodeAt(endCur - 1) === nextVal.charCodeAt(endNext - 1)) {
      endCur -= 1;
      endNext -= 1;
    }
    const prevScrollTop = view.scrollDOM?.scrollTop ?? 0;
    const prevSel = view.state.selection.main;
    const mapPos = (pos) => {
      if (pos <= start) return pos;
      if (pos >= endCur) return Math.max(0, pos + (endNext - endCur));
      return Math.min(nextVal.length, start + (endNext - start));
    };
    const nextAnchor = Math.min(nextVal.length, Math.max(0, mapPos(prevSel.anchor)));
    const nextHead = Math.min(nextVal.length, Math.max(0, mapPos(prevSel.head)));
    applyingExternalRef.current = true;
    try {
      view.dispatch({
        changes: { from: start, to: endCur, insert: nextVal.slice(start, endNext) },
        selection: { anchor: nextAnchor, head: nextHead },
      });
    } finally {
      applyingExternalRef.current = false;
    }
    if (view.scrollDOM && prevScrollTop > 0) {
      requestAnimationFrame(() => {
        if (view.scrollDOM) view.scrollDOM.scrollTop = prevScrollTop;
      });
    }
  }, [value]);

  return <div ref={hostRef} className={`orbit-editor h-full min-h-0 ${className || ''}`} />;
});

export default CodeMirrorMarkdown;
