import { slugify } from "./vault.js";

function escapeHtml(text) {
  return String(text)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function renderInline(rawText, existingSlugs) {
  let out = escapeHtml(rawText);

  // Protect inline code spans from further formatting replacements
  const codePlaceholders = [];
  out = out.replace(/`([^`]+)`/g, (_m, code) => {
    const token = `\u0000CODE${codePlaceholders.length}\u0000`;
    codePlaceholders.push(`<code>${code}</code>`);
    return token;
  });

  // [[Target|Alias]] or [[Target]]
  out = out.replace(/\[\[([^[\]]+)\]\]/g, (_m, inner) => {
    const parts = inner.split("|");
    const targetRaw = parts[0].trim();
    const label = (parts[1] || targetRaw).trim();
    const targetSlug = slugify(targetRaw);
    const exists = existingSlugs ? existingSlugs.has(targetSlug) : true;
    const cls = exists ? "wikilink" : "wikilink broken";
    return `<a href="#/note/${targetSlug}" data-note-slug="${targetSlug}" class="${cls}">${label}</a>`;
  });

  // Standard markdown links [label](https://...)
  out = out.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (_m, label, url) => {
    return `<a href="${url}" target="_blank" rel="noopener noreferrer">${label}</a>`;
  });

  // Bold & italic
  out = out.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  out = out.replace(/\*([^*]+)\*/g, "<em>$1</em>");

  // Restore inline code spans
  out = out.replace(/\u0000CODE(\d+)\u0000/g, (_m, idx) => codePlaceholders[Number(idx)]);
  return out;
}

/**
 * Basic Markdown-to-HTML renderer supporting headings, lists, code fences,
 * blockquotes, horizontal rules, inline emphasis, links, and [[wikilinks]].
 */
export function renderMarkdown(markdownText, { existingSlugs = null } = {}) {
  const lines = String(markdownText || "").replace(/\r\n/g, "\n").split("\n");
  const html = [];
  let inCodeFence = false;
  let codeLang = "";
  let codeLines = [];
  let listType = null;
  let paragraphLines = [];

  function flushParagraph() {
    if (paragraphLines.length === 0) return;
    html.push(`<p>${renderInline(paragraphLines.join(" "), existingSlugs)}</p>`);
    paragraphLines = [];
  }

  function flushList() {
    if (!listType) return;
    html.push(listType === "ul" ? "</ul>" : "</ol>");
    listType = null;
  }

  for (const line of lines) {
    const fenceMatch = line.match(/^```([A-Za-z0-9_-]*)\s*$/);
    if (fenceMatch) {
      flushParagraph();
      flushList();
      if (!inCodeFence) {
        inCodeFence = true;
        codeLang = fenceMatch[1] || "";
        codeLines = [];
      } else {
        const cls = codeLang ? ` class="language-${escapeHtml(codeLang)}"` : "";
        html.push(`<pre><code${cls}>${escapeHtml(codeLines.join("\n"))}</code></pre>`);
        inCodeFence = false;
        codeLang = "";
        codeLines = [];
      }
      continue;
    }

    if (inCodeFence) {
      codeLines.push(line);
      continue;
    }

    if (!line.trim()) {
      flushParagraph();
      flushList();
      continue;
    }

    if (/^---+$/.test(line.trim())) {
      flushParagraph();
      flushList();
      html.push("<hr>");
      continue;
    }

    const headingMatch = line.match(/^(#{1,6})\s+(.+)$/);
    if (headingMatch) {
      flushParagraph();
      flushList();
      const level = headingMatch[1].length;
      html.push(`<h${level}>${renderInline(headingMatch[2].trim(), existingSlugs)}</h${level}>`);
      continue;
    }

    const quoteMatch = line.match(/^>\s?(.*)$/);
    if (quoteMatch) {
      flushParagraph();
      flushList();
      html.push(`<blockquote>${renderInline(quoteMatch[1], existingSlugs)}</blockquote>`);
      continue;
    }

    const ulMatch = line.match(/^\s*[-*]\s+(.+)$/);
    if (ulMatch) {
      flushParagraph();
      if (listType !== "ul") {
        flushList();
        listType = "ul";
        html.push("<ul>");
      }
      html.push(`<li>${renderInline(ulMatch[1], existingSlugs)}</li>`);
      continue;
    }

    const olMatch = line.match(/^\s*\d+\.\s+(.+)$/);
    if (olMatch) {
      flushParagraph();
      if (listType !== "ol") {
        flushList();
        listType = "ol";
        html.push("<ol>");
      }
      html.push(`<li>${renderInline(olMatch[1], existingSlugs)}</li>`);
      continue;
    }

    flushList();
    paragraphLines.push(line.trim());
  }

  if (inCodeFence) {
    html.push(`<pre><code>${escapeHtml(codeLines.join("\n"))}</code></pre>`);
  }
  flushParagraph();
  flushList();

  return html.join("\n");
}
