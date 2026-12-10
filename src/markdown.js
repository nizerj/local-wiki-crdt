import { slugify } from "./vault.js";

function escapeHtml(text) {
  return String(text)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function stripInlineForText(rawText) {
  return String(rawText || "")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\[\[([^[\]]+)\]\]/g, (_m, inner) => {
      const parts = inner.split("|");
      return (parts[1] || parts[0]).trim();
    })
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/(\*\*\*|___)(.+?)\1/g, "$2")
    .replace(/(\*\*|__)(.+?)\1/g, "$2")
    .replace(/~~(.+?)~~/g, "$1")
    .replace(/(\*|_)(.+?)\1/g, "$2")
    .trim();
}

function createHeadingSlugger() {
  const usedIds = new Set();
  return function nextHeadingId(rawHeadingText) {
    const base = slugify(stripInlineForText(rawHeadingText)) || "section";
    if (!usedIds.has(base)) {
      usedIds.add(base);
      return base;
    }
    let suffix = 2;
    while (usedIds.has(`${base}-${suffix}`)) {
      suffix += 1;
    }
    const candidate = `${base}-${suffix}`;
    usedIds.add(candidate);
    return candidate;
  };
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

  // Protect rendered links so URLs/slugs are never altered by emphasis or #tag rules
  const linkPlaceholders = [];
  const stashLink = (htmlLink) => {
    const token = `\u0000LINK${linkPlaceholders.length}\u0000`;
    linkPlaceholders.push(htmlLink);
    return token;
  };

  // [[Target|Alias]] or [[Target]]
  out = out.replace(/\[\[([^[\]]+)\]\]/g, (_m, inner) => {
    const parts = inner.split("|");
    const targetRaw = parts[0].trim();
    const label = (parts[1] || targetRaw).trim();
    const targetSlug = slugify(targetRaw);
    const exists = existingSlugs ? existingSlugs.has(targetSlug) : true;
    const cls = exists ? "wikilink" : "wikilink broken";
    return stashLink(`<a href="#/note/${targetSlug}" data-note-slug="${targetSlug}" class="${cls}">${label}</a>`);
  });

  // Standard markdown links [label](https://...) or [label](#anchor)
  out = out.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+|#[A-Za-z0-9_-]+)\)/g, (_m, label, url) => {
    if (url.startsWith("#")) {
      return stashLink(`<a href="${url}">${label}</a>`);
    }
    return stashLink(`<a href="${url}" target="_blank" rel="noopener noreferrer">${label}</a>`);
  });

  // Bold, italic, bold-italic, strikethrough
  out = out.replace(/\*\*\*([^*\n]+)\*\*\*/g, "<strong><em>$1</em></strong>");
  out = out.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");
  out = out.replace(/(?<!\w)__([^_\n]+)__(?!\w)/g, "<strong>$1</strong>");
  out = out.replace(/\*([^*\n]+)\*/g, "<em>$1</em>");
  out = out.replace(/(?<!\w)_([^_\n]+)_(?!\w)/g, "<em>$1</em>");
  out = out.replace(/~~([^~\n]+)~~/g, "<del>$1</del>");

  // Inline #tags (safe from &#39; because tag must start with a letter and follow start/space/paren)
  out = out.replace(/(^|[\s(])#([A-Za-z][A-Za-z0-9_-]*(?:\/[A-Za-z0-9_-]+)*)/g, (_m, prefix, tag) => {
    const normalized = tag.toLowerCase();
    return `${prefix}<span class="tag" data-tag="${normalized}">#${tag}</span>`;
  });

  // Restore link and inline code spans
  out = out.replace(/\u0000LINK(\d+)\u0000/g, (_m, idx) => linkPlaceholders[Number(idx)]);
  out = out.replace(/\u0000CODE(\d+)\u0000/g, (_m, idx) => codePlaceholders[Number(idx)]);
  return out;
}

function splitTableCells(line) {
  const cells = [];
  let current = "";
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === "\\" && line[i + 1] === "|") {
      current += "|";
      i += 1;
      continue;
    }
    if (ch === "|") {
      cells.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());

  if (line.trim().startsWith("|") && cells.length > 0 && cells[0] === "") {
    cells.shift();
  }
  if (line.trim().endsWith("|") && cells.length > 0 && cells[cells.length - 1] === "") {
    cells.pop();
  }
  return cells;
}

function parseTableSeparator(line) {
  if (!line || !line.includes("|")) return null;
  const cells = splitTableCells(line);
  if (cells.length === 0) return null;
  const alignments = [];
  for (const cell of cells) {
    if (!/^:?-{1,}:?$/.test(cell)) return null;
    const left = cell.startsWith(":");
    const right = cell.endsWith(":");
    if (left && right) alignments.push("center");
    else if (right) alignments.push("right");
    else if (left) alignments.push("left");
    else alignments.push("");
  }
  return alignments;
}

function isPotentialTableRow(line) {
  const trimmed = line.trim();
  if (!trimmed || !trimmed.includes("|")) return false;
  if (/^(#{1,6})\s+/.test(trimmed)) return false;
  if (/^>\s?/.test(trimmed)) return false;
  if (/^```/.test(trimmed)) return false;
  return true;
}

/**
 * Extract heading outline entries ({ level, text, id }) from Markdown text,
 * ignoring headings inside fenced code blocks.
 */
export function extractOutline(markdownText) {
  const lines = String(markdownText || "").replace(/\r\n/g, "\n").split("\n");
  const outline = [];
  const nextHeadingId = createHeadingSlugger();
  let inCodeFence = false;

  for (const line of lines) {
    if (/^```([A-Za-z0-9_-]*)\s*$/.test(line)) {
      inCodeFence = !inCodeFence;
      continue;
    }
    if (inCodeFence) continue;

    const headingMatch = line.match(/^(#{1,6})\s+(.+?)(?:\s+#+)?\s*$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const rawText = headingMatch[2].trim();
      outline.push({
        level,
        text: stripInlineForText(rawText),
        id: nextHeadingId(rawText),
      });
    }
  }

  return outline;
}

/**
 * Extract unique lowercase #tags from Markdown text, ignoring code blocks,
 * inline code spans, and link/wikilink targets.
 */
export function extractTags(markdownText) {
  const lines = String(markdownText || "").replace(/\r\n/g, "\n").split("\n");
  const cleanLines = [];
  let inCodeFence = false;

  for (const line of lines) {
    if (/^```([A-Za-z0-9_-]*)\s*$/.test(line)) {
      inCodeFence = !inCodeFence;
      continue;
    }
    if (!inCodeFence) {
      cleanLines.push(line);
    }
  }

  let body = cleanLines.join("\n");
  // Strip inline code, wikilinks, and markdown link URLs before tag scanning
  body = body.replace(/`[^`]+`/g, " ");
  body = body.replace(/\[\[[^[\]]+\]\]/g, " ");
  body = body.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1");

  const tags = [];
  const seen = new Set();
  const tagRe = /(?:^|[\s(>])#([A-Za-z][A-Za-z0-9_-]*(?:\/[A-Za-z0-9_-]+)*)/g;
  for (const match of body.matchAll(tagRe)) {
    const normalized = match[1].toLowerCase();
    if (!seen.has(normalized)) {
      seen.add(normalized);
      tags.push(normalized);
    }
  }
  return tags;
}

/**
 * Markdown-to-HTML renderer supporting headings with anchor IDs, GFM pipe tables,
 * multi-line/nested blockquotes, task checkboxes, ordered/unordered lists, code fences,
 * horizontal rules, inline emphasis/code/#tags, links, and [[wikilinks]].
 */
export function renderMarkdown(markdownText, { existingSlugs = null, _slugger = null } = {}) {
  const lines = String(markdownText || "").replace(/\r\n/g, "\n").split("\n");
  const nextHeadingId = _slugger || createHeadingSlugger();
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

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];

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

    if (/^([-*_])(?:\s*\1){2,}\s*$/.test(line.trim())) {
      flushParagraph();
      flushList();
      html.push("<hr>");
      continue;
    }

    const headingMatch = line.match(/^(#{1,6})\s+(.+?)(?:\s+#+)?\s*$/);
    if (headingMatch) {
      flushParagraph();
      flushList();
      const level = headingMatch[1].length;
      const rawHeading = headingMatch[2].trim();
      const anchorId = nextHeadingId(rawHeading);
      html.push(
        `<a id="${anchorId}" class="heading-anchor" href="#${anchorId}"></a><h${level}>${renderInline(rawHeading, existingSlugs)}</h${level}>`
      );
      continue;
    }

    // Group consecutive blockquote lines and render recursively
    if (/^>\s?/.test(line)) {
      flushParagraph();
      flushList();
      const quoteLines = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) {
        quoteLines.push(lines[i].replace(/^>\s?/, ""));
        i += 1;
      }
      i -= 1;
      const innerHtml = renderMarkdown(quoteLines.join("\n"), {
        existingSlugs,
        _slugger: nextHeadingId,
      });
      html.push(`<blockquote>${innerHtml}</blockquote>`);
      continue;
    }

    // GFM-style pipe table: header row + separator row + optional body rows
    if (i + 1 < lines.length && isPotentialTableRow(line)) {
      const alignments = parseTableSeparator(lines[i + 1]);
      if (alignments) {
        const headerCells = splitTableCells(line);
        if (headerCells.length > 0 && headerCells.length === alignments.length) {
          flushParagraph();
          flushList();

          const ths = headerCells
            .map((cell, colIdx) => {
              const align = alignments[colIdx];
              const style = align ? ` style="text-align:${align}"` : "";
              return `<th${style}>${renderInline(cell, existingSlugs)}</th>`;
            })
            .join("");

          const bodyRows = [];
          let rowIdx = i + 2;
          while (rowIdx < lines.length && isPotentialTableRow(lines[rowIdx])) {
            const rowCells = splitTableCells(lines[rowIdx]);
            const tds = alignments
              .map((align, colIdx) => {
                const style = align ? ` style="text-align:${align}"` : "";
                const cellText = rowCells[colIdx] ?? "";
                return `<td${style}>${renderInline(cellText, existingSlugs)}</td>`;
              })
              .join("");
            bodyRows.push(`<tr>${tds}</tr>`);
            rowIdx += 1;
          }

          const tbody = bodyRows.length > 0 ? `\n<tbody>\n${bodyRows.join("\n")}\n</tbody>` : "";
          html.push(`<table>\n<thead><tr>${ths}</tr></thead>${tbody}\n</table>`);
          i = rowIdx - 1;
          continue;
        }
      }
    }

    const ulMatch = line.match(/^\s*[-*+]\s+(.+)$/);
    if (ulMatch) {
      flushParagraph();
      if (listType !== "ul") {
        flushList();
        listType = "ul";
        html.push("<ul>");
      }
      const itemText = ulMatch[1];
      const taskMatch = itemText.match(/^\[( |x|X)\]\s*(.*)$/);
      if (taskMatch) {
        const checked = taskMatch[1].toLowerCase() === "x" ? " checked" : "";
        html.push(
          `<li class="task-list-item"><input type="checkbox" disabled${checked}> ${renderInline(taskMatch[2], existingSlugs)}</li>`
        );
      } else {
        html.push(`<li>${renderInline(itemText, existingSlugs)}</li>`);
      }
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

export function parseMarkdown(markdownText, { existingSlugs = null } = {}) {
  return {
    html: renderMarkdown(markdownText, { existingSlugs }),
    outline: extractOutline(markdownText),
    tags: extractTags(markdownText),
  };
}
