import fs from "node:fs";
import path from "node:path";

const META_FILENAME = ".vault-meta.json";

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
