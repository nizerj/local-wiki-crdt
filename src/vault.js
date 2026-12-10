import fs from "node:fs";
import path from "node:path";

const META_FILENAME = ".vault-meta.json";
const WIKILINK_RE = /\[\[([^[\]]+)\]\]/g;

export function slugify(input) {
  return String(input || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function extractTitle(content, fallbackSlug) {
  const match = String(content || "").match(/^\s*#\s+(.+)$/m);
  if (match) return match[1].trim();
  return fallbackSlug
    .split("-")
    .map((part) => (part ? part[0].toUpperCase() + part.slice(1) : ""))
    .join(" ");
}

export function rewriteWikilinks(markdownText, oldSlug, newSlug) {
  const cleanOld = slugify(oldSlug);
  const cleanNew = slugify(newSlug);
  if (!cleanOld || !cleanNew || cleanOld === cleanNew) {
    return { content: String(markdownText || ""), count: 0 };
  }

  let count = 0;
  const updated = String(markdownText || "").replace(WIKILINK_RE, (full, inner) => {
    const pipeIdx = inner.indexOf("|");
    const rawTarget = (pipeIdx === -1 ? inner : inner.slice(0, pipeIdx)).trim();
    const alias = pipeIdx === -1 ? null : inner.slice(pipeIdx + 1);
    const hashIdx = rawTarget.indexOf("#");
    const targetName = hashIdx === -1 ? rawTarget : rawTarget.slice(0, hashIdx);
    const heading = hashIdx === -1 ? "" : rawTarget.slice(hashIdx);

    if (slugify(targetName) !== cleanOld) {
      return full;
    }

    count += 1;
    const nextTarget = `${cleanNew}${heading}`;
    return alias !== null ? `[[${nextTarget}|${alias}]]` : `[[${nextTarget}]]`;
  });

  return { content: updated, count };
}

export class NoteVault {
  constructor(vaultDir) {
    this.vaultDir = path.resolve(vaultDir);
    this.metaPath = path.join(this.vaultDir, META_FILENAME);
    fs.mkdirSync(this.vaultDir, { recursive: true });
  }

  _readMeta() {
    if (!fs.existsSync(this.metaPath)) return {};
    try {
      return JSON.parse(fs.readFileSync(this.metaPath, "utf-8"));
    } catch {
      return {};
    }
  }

  _writeMeta(meta) {
    fs.writeFileSync(this.metaPath, JSON.stringify(meta, null, 2) + "\n", "utf-8");
  }

  listNotes() {
    const meta = this._readMeta();
    const files = fs
      .readdirSync(this.vaultDir)
      .filter((name) => name.endsWith(".md"))
      .sort();

    return files.map((fileName) => {
      const slug = fileName.slice(0, -3);
      const fullPath = path.join(this.vaultDir, fileName);
      const content = fs.readFileSync(fullPath, "utf-8");
      const stat = fs.statSync(fullPath);
      const record = meta[slug] || {};
      return {
        slug,
        title: record.title || extractTitle(content, slug),
        content,
        updatedAt: record.updatedAt || stat.mtimeMs,
        clientId: record.clientId || "local",
        revision: Number.isInteger(record.revision) ? record.revision : 1,
      };
    });
  }

  getNote(slugOrName) {
    const slug = slugify(slugOrName);
    if (!slug) return null;
    const filePath = path.join(this.vaultDir, `${slug}.md`);
    if (!fs.existsSync(filePath)) return null;
    const content = fs.readFileSync(filePath, "utf-8");
    const stat = fs.statSync(filePath);
    const meta = this._readMeta()[slug] || {};
    return {
      slug,
      title: meta.title || extractTitle(content, slug),
      content,
      updatedAt: meta.updatedAt || stat.mtimeMs,
      clientId: meta.clientId || "local",
      revision: Number.isInteger(meta.revision) ? meta.revision : 1,
    };
  }

  saveNote({ slug, title, content, updatedAt, clientId = "local" }) {
    const cleanSlug = slugify(slug || title);
    if (!cleanSlug) {
      throw new Error("Note slug or title must contain alphanumeric characters.");
    }
    const existing = this.getNote(cleanSlug);
    const body = String(content ?? "");
    const resolvedTitle = String(title || extractTitle(body, cleanSlug)).trim();
    const ts = typeof updatedAt === "number" ? updatedAt : Date.now();
    const revision = existing ? existing.revision + 1 : 1;

    fs.writeFileSync(path.join(this.vaultDir, `${cleanSlug}.md`), body, "utf-8");
    const meta = this._readMeta();
    meta[cleanSlug] = {
      title: resolvedTitle,
      updatedAt: ts,
      clientId,
      revision,
    };
    this._writeMeta(meta);

    return {
      slug: cleanSlug,
      title: resolvedTitle,
      content: body,
      updatedAt: ts,
      clientId,
      revision,
    };
  }

  renameNote(
    slugOrName,
    { newSlug, title, content, updatedAt, clientId = "local", rewriteLinks = true } = {}
  ) {
    const existing = this.getNote(slugOrName);
    if (!existing) return null;

    const oldSlug = existing.slug;
    const requestedSlug = newSlug ?? (title && title !== existing.title ? title : oldSlug);
    const targetSlug = slugify(requestedSlug);
    if (!targetSlug) {
      throw new Error("Note slug or title must contain alphanumeric characters.");
    }

    const renamed = targetSlug !== oldSlug;
    if (renamed && this.getNote(targetSlug)) {
      const err = new Error(`Note '${targetSlug}' already exists.`);
      err.statusCode = 409;
      throw err;
    }

    let body = content !== undefined ? String(content) : existing.content;
    if (renamed && rewriteLinks) {
      body = rewriteWikilinks(body, oldSlug, targetSlug).content;
    }

    const resolvedTitle =
      title !== undefined && String(title).trim()
        ? String(title).trim()
        : renamed
          ? extractTitle(body, targetSlug)
          : existing.title;
    const ts = typeof updatedAt === "number" ? updatedAt : Date.now();
    const revision = existing.revision + 1;

    const meta = this._readMeta();
    if (renamed) {
      fs.writeFileSync(path.join(this.vaultDir, `${targetSlug}.md`), body, "utf-8");
      fs.unlinkSync(path.join(this.vaultDir, `${oldSlug}.md`));
      delete meta[oldSlug];
    } else {
      fs.writeFileSync(path.join(this.vaultDir, `${oldSlug}.md`), body, "utf-8");
    }

    meta[targetSlug] = {
      title: resolvedTitle,
      updatedAt: ts,
      clientId,
      revision,
    };

    const rewrittenNotes = [];
    if (renamed && rewriteLinks) {
      const files = fs
        .readdirSync(this.vaultDir)
        .filter((name) => name.endsWith(".md"))
        .sort();

      for (const fileName of files) {
        const otherSlug = fileName.slice(0, -3);
        if (otherSlug === targetSlug) continue;
        const fullPath = path.join(this.vaultDir, fileName);
        const otherContent = fs.readFileSync(fullPath, "utf-8");
        const { content: nextContent, count } = rewriteWikilinks(otherContent, oldSlug, targetSlug);
        if (count > 0) {
          fs.writeFileSync(fullPath, nextContent, "utf-8");
          const prevRecord = meta[otherSlug] || {};
          meta[otherSlug] = {
            title: prevRecord.title || extractTitle(nextContent, otherSlug),
            updatedAt: ts,
            clientId,
            revision: Number.isInteger(prevRecord.revision) ? prevRecord.revision + 1 : 2,
          };
          rewrittenNotes.push({ slug: otherSlug, linksUpdated: count });
        }
      }
    }

    this._writeMeta(meta);

    return {
      note: {
        slug: targetSlug,
        title: resolvedTitle,
        content: body,
        updatedAt: ts,
        clientId,
        revision,
      },
      previousSlug: oldSlug,
      renamed,
      rewrittenNotes,
    };
  }

  deleteNote(slugOrName) {
    const slug = slugify(slugOrName);
    const filePath = path.join(this.vaultDir, `${slug}.md`);
    if (!fs.existsSync(filePath)) return false;
    fs.unlinkSync(filePath);
    const meta = this._readMeta();
    delete meta[slug];
    this._writeMeta(meta);
    return true;
  }
}
