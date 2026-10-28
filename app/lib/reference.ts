import { extractPdf } from "./pdf-text";
import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { dataPath } from "@/lib/paths";
import { downloadPublicFile, sanitizeInternetFilename, type DownloadedFile } from "@/lib/safe-download";

/**
 * The reference shelf holds full manuals (PDF, docx, text,
 * markdown) that the voice agent searches on demand. Everything is local to
 * the student's external data directory: no index to host, no service to run.
 * PDFs and docx files are extracted to a text sidecar in reference/.cache/ the first time they are
 * touched, then treated like any other text.
 *
 * This is deliberately not a vector store. At the scale of a shelf of manuals,
 * section-level term search answers "where does the manual talk about X" well
 * enough, and there is nothing to ship, embed, or keep warm.
 */

const REFERENCE_DIR = dataPath("reference");
const CACHE_DIR = path.join(REFERENCE_DIR, ".cache");
const SOURCE_DIR = path.join(REFERENCE_DIR, ".sources");

const EXTRACTABLE = new Set([".pdf", ".docx"]);
const PLAIN_TEXT = new Set([".md", ".txt"]);

/** Sections aim for this size: big enough to be readable, small enough for a voice turn. */
const TARGET_SECTION_CHARS = 1800;
const MAX_SECTION_CHARS = 4000;
const MAX_HITS = 8;
// Vendor manuals routinely carry 40MB of screenshots; the text extracts fine.
const MAX_DOC_BYTES = 80 * 1024 * 1024;

export type ReferenceHit = {
  doc: string;
  section: number;
  heading: string;
  snippet: string;
  score: number;
};

export type ShelvedReference = {
  doc: string;
  bytes: number;
  sha256: string;
  sourceUrl: string;
  searchable: boolean;
  duplicate: boolean;
  warning?: string;
};

// ---------------------------------------------------------------------------
// Listing
// ---------------------------------------------------------------------------

function isReferenceFile(name: string) {
  const ext = path.extname(name).toLowerCase();
  return (EXTRACTABLE.has(ext) || PLAIN_TEXT.has(ext)) && name !== "README.md" && !name.startsWith(".");
}

/** Document names as the artist would say them: filename without extension. */
export function listReferenceDocs(): string[] {
  try {
    return fs
      .readdirSync(REFERENCE_DIR, { withFileTypes: true })
      .filter((entry) => entry.isFile() && isReferenceFile(entry.name))
      .map((entry) => entry.name)
      .sort();
  } catch {
    return [];
  }
}

function resolveDoc(requested: string): string {
  const docs = listReferenceDocs();
  const wanted = requested.trim().toLowerCase();
  const found =
    docs.find((doc) => doc.toLowerCase() === wanted) ??
    docs.find((doc) => doc.toLowerCase().replace(/\.[^.]+$/, "") === wanted) ??
    docs.find((doc) => doc.toLowerCase().includes(wanted));
  if (!found) {
    throw new Error(
      docs.length
        ? `No reference document matches "${requested}". On the shelf: ${docs.join(", ")}.`
        : `The reference shelf is empty. Documents go in the reference/ folder of the student data directory.`,
    );
  }
  return found;
}

// ---------------------------------------------------------------------------
// Extraction (lazy, cached by mtime+size)
// ---------------------------------------------------------------------------

async function extractText(absolute: string, cacheDirectory = CACHE_DIR): Promise<string> {
  const ext = path.extname(absolute).toLowerCase();
  const stat = fs.statSync(absolute);
  if (stat.size > MAX_DOC_BYTES) {
    throw new Error(`${path.basename(absolute)} is over ${MAX_DOC_BYTES / 1024 / 1024}MB; split it before shelving.`);
  }

  if (PLAIN_TEXT.has(ext)) return fs.promises.readFile(absolute, "utf8");

  const cachePath = path.join(cacheDirectory, `${path.basename(absolute)}.${stat.mtimeMs}-${stat.size}.txt`);
  if (fs.existsSync(cachePath)) return fs.promises.readFile(cachePath, "utf8");

  let text: string;
  if (ext === ".pdf") {
    text = (await extractPdf(await fs.promises.readFile(absolute))).text;
  } else {
    const mammoth = await import("mammoth");
    const result = await mammoth.extractRawText({ path: absolute });
    text = result.value ?? "";
  }

  if (!text.trim()) {
    throw new Error(
      `Nothing could be extracted from ${path.basename(absolute)}. It may be a scanned image PDF; export it as text first.`,
    );
  }

  fs.mkdirSync(cacheDirectory, { recursive: true });
  // Drop stale cache entries for the same document before writing the new one.
  for (const entry of fs.readdirSync(cacheDirectory)) {
    if (entry.startsWith(`${path.basename(absolute)}.`)) fs.rmSync(path.join(cacheDirectory, entry), { force: true });
  }
  fs.writeFileSync(cachePath, text, "utf8");
  return text;
}

// ---------------------------------------------------------------------------
// Manual ingestion
// ---------------------------------------------------------------------------

function digest(bytes: Uint8Array) {
  return createHash("sha256").update(bytes).digest("hex");
}

function extensionForMime(mimeType: string) {
  const extensions: Record<string, string> = {
    "application/pdf": ".pdf",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document": ".docx",
    "text/markdown": ".md",
    "text/plain": ".txt",
  };
  return extensions[mimeType] ?? null;
}

function manualFilename(downloaded: DownloadedFile) {
  let name = sanitizeInternetFilename(downloaded.filename);
  let extension = path.extname(name).toLowerCase();
  if (!EXTRACTABLE.has(extension) && !PLAIN_TEXT.has(extension)) {
    const inferred = extensionForMime(downloaded.mimeType);
    if (!inferred) {
      throw new Error("Reference manuals must be PDF, DOCX, Markdown, or plain text.");
    }
    name = `${name}${inferred}`;
    extension = inferred;
  }
  return { name, extension };
}

function ensurePrivateDirectory(directory: string) {
  if (fs.existsSync(directory)) {
    const stat = fs.lstatSync(directory);
    if (stat.isSymbolicLink() || !stat.isDirectory()) throw new Error("The reference shelf is not a safe directory.");
    return;
  }
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
}

function writePrivateAtomic(target: string, bytes: Uint8Array | string) {
  const temporary = path.join(path.dirname(target), `.${path.basename(target)}.${randomUUID()}.tmp`);
  try {
    fs.writeFileSync(temporary, bytes, { flag: "wx", mode: 0o600 });
    fs.renameSync(temporary, target);
  } finally {
    if (fs.existsSync(temporary)) fs.rmSync(temporary, { force: true });
  }
}

function uniqueManualName(referenceDirectory: string, requested: string) {
  if (!fs.existsSync(path.join(referenceDirectory, requested))) return requested;
  const extension = path.extname(requested);
  const stem = requested.slice(0, -extension.length);
  for (let index = 2; index < 10_000; index += 1) {
    const candidate = `${stem}-${index}${extension}`;
    if (!fs.existsSync(path.join(referenceDirectory, candidate))) return candidate;
  }
  throw new Error("Could not choose an unused filename for that manual.");
}

export async function shelveReferenceManual(
  downloaded: DownloadedFile,
  referenceDirectory = REFERENCE_DIR,
): Promise<ShelvedReference> {
  const { name } = manualFilename(downloaded);
  if (!downloaded.bytes.length) throw new Error("The downloaded manual is empty.");
  if (downloaded.bytes.byteLength > MAX_DOC_BYTES) {
    throw new Error(`${name} is over ${MAX_DOC_BYTES / 1024 / 1024}MB; split it before shelving.`);
  }
  ensurePrivateDirectory(referenceDirectory);
  const checksum = digest(downloaded.bytes);
  for (const entry of fs.readdirSync(referenceDirectory, { withFileTypes: true })) {
    if (!entry.isFile() || !isReferenceFile(entry.name)) continue;
    const existing = path.join(referenceDirectory, entry.name);
    if (digest(fs.readFileSync(existing)) !== checksum) continue;
    try {
      await extractText(existing, path.join(referenceDirectory, ".cache"));
      return {
        doc: entry.name,
        bytes: downloaded.bytes.byteLength,
        sha256: checksum,
        sourceUrl: downloaded.finalUrl,
        searchable: true,
        duplicate: true,
      };
    } catch (error) {
      return {
        doc: entry.name,
        bytes: downloaded.bytes.byteLength,
        sha256: checksum,
        sourceUrl: downloaded.finalUrl,
        searchable: false,
        duplicate: true,
        warning: error instanceof Error ? error.message : "The manual could not be indexed.",
      };
    }
  }

  const finalName = uniqueManualName(referenceDirectory, name);
  const target = path.join(referenceDirectory, finalName);
  writePrivateAtomic(target, downloaded.bytes);
  const sourceDirectory = path.join(referenceDirectory, ".sources");
  ensurePrivateDirectory(sourceDirectory);
  writePrivateAtomic(
    path.join(sourceDirectory, `${checksum}.json`),
    `${JSON.stringify({
      version: 1,
      doc: finalName,
      sourceUrl: downloaded.finalUrl,
      retrievedAt: new Date().toISOString(),
      sha256: checksum,
      bytes: downloaded.bytes.byteLength,
      mimeType: downloaded.mimeType,
    }, null, 2)}\n`,
  );

  try {
    await extractText(target, path.join(referenceDirectory, ".cache"));
    return {
      doc: finalName,
      bytes: downloaded.bytes.byteLength,
      sha256: checksum,
      sourceUrl: downloaded.finalUrl,
      searchable: true,
      duplicate: false,
    };
  } catch (error) {
    return {
      doc: finalName,
      bytes: downloaded.bytes.byteLength,
      sha256: checksum,
      sourceUrl: downloaded.finalUrl,
      searchable: false,
      duplicate: false,
      warning: error instanceof Error ? error.message : "The manual could not be indexed.",
    };
  }
}

export async function downloadReferenceManual(input: { url: string; name?: string }) {
  const downloaded = await downloadPublicFile(input.url, input.name, { maxBytes: MAX_DOC_BYTES });
  return shelveReferenceManual(downloaded);
}

// ---------------------------------------------------------------------------
// Sectioning
// ---------------------------------------------------------------------------

type Section = { heading: string; body: string };

/**
 * Markdown splits on headings; extracted PDF text (no reliable headings)
 * splits on paragraph boundaries into roughly TARGET_SECTION_CHARS blocks.
 * Oversized heading sections get subdivided the same way.
 */
function sectionize(text: string): Section[] {
  const lines = text.split("\n");
  const rough: Section[] = [];
  let heading = "(start)";
  let buffer: string[] = [];

  const flush = () => {
    const body = buffer.join("\n").trim();
    if (body) rough.push({ heading, body });
    buffer = [];
  };

  for (const line of lines) {
    const md = /^#{1,4}\s+(.*)/.exec(line);
    // Extracted manuals often shout their headings; short ALL-CAPS lines are
    // the best structural signal a PDF leaves behind.
    const caps = /^[A-Z][A-Z0-9 ,.'&/-]{3,60}$/.test(line.trim()) && line.trim() === line.trim().toUpperCase();
    if (md || caps) {
      flush();
      heading = md ? md[1].trim() : line.trim();
    }
    buffer.push(line);
  }
  flush();

  const sections: Section[] = [];
  for (const section of rough.length ? rough : [{ heading: "(start)", body: text.trim() }]) {
    if (section.body.length <= MAX_SECTION_CHARS) {
      sections.push(section);
      continue;
    }
    const paragraphs = section.body.split(/\n\s*\n/);
    let chunk: string[] = [];
    let size = 0;
    let part = 1;
    for (const paragraph of paragraphs) {
      if (size + paragraph.length > TARGET_SECTION_CHARS && chunk.length) {
        sections.push({ heading: `${section.heading} (${part})`, body: chunk.join("\n\n") });
        part += 1;
        chunk = [];
        size = 0;
      }
      chunk.push(paragraph);
      size += paragraph.length;
    }
    if (chunk.length) sections.push({ heading: `${section.heading} (${part})`, body: chunk.join("\n\n") });
  }
  return sections;
}

const searchableSections = new WeakMap<Section, { body: string; heading: string }>();
const sectionCache = new Map<string, { signature: string; value: Promise<Section[]> }>();
async function loadSections(doc: string): Promise<Section[]> {
  const absolute = path.join(REFERENCE_DIR, doc);
  const stat = await fs.promises.stat(absolute);
  const signature = `${stat.mtimeMs}:${stat.size}`;
  const cached = sectionCache.get(doc);
  if (cached?.signature === signature) return cached.value;
  const value = extractText(absolute).then(sectionize);
  sectionCache.set(doc, { signature, value });
  if (sectionCache.size > 32) sectionCache.delete(sectionCache.keys().next().value!);
  void value.catch(() => { if (sectionCache.get(doc)?.value === value) sectionCache.delete(doc); });
  return value;
}

// ---------------------------------------------------------------------------
// Search and read
// ---------------------------------------------------------------------------

function terms(query: string): string[] {
  return Array.from(new Set(query.toLowerCase().split(/[^a-z0-9'#+-]+/i).filter((term) => term.length > 2)));
}

function snippetAround(body: string, needle: string): string {
  const at = body.toLowerCase().indexOf(needle);
  const start = Math.max(0, (at === -1 ? 0 : at) - 120);
  return body.slice(start, start + 340).replace(/\s+/g, " ").trim();
}

export async function searchReference(query: string, docFilter?: string): Promise<ReferenceHit[]> {
  const wanted = terms(query);
  const phrase = query.trim().toLowerCase();
  if (!wanted.length && !phrase) return [];

  const docs = docFilter ? [resolveDoc(docFilter)] : listReferenceDocs();
  const hits: ReferenceHit[] = [];

  for (const doc of docs) {
    const sections = await loadSections(doc);
    sections.forEach((section, index) => {
      let indexed = searchableSections.get(section);
      if (!indexed) {
        indexed = { body: `${section.heading}\n${section.body}`.toLowerCase(), heading: section.heading.toLowerCase() };
        searchableSections.set(section, indexed);
      }
      const haystack = indexed.body;
      let score = 0;
      let firstTerm = "";
      for (const term of wanted) {
        const count = haystack.split(term).length - 1;
        if (count > 0 && !firstTerm) firstTerm = term;
        score += Math.min(count, 5);
      }
      if (phrase.length > 5 && haystack.includes(phrase)) score += 10;
      if (indexed.heading.includes(phrase) && phrase.length > 3) score += 6;
      if (score > 0) {
        hits.push({
          doc,
          section: index,
          heading: section.heading,
          snippet: snippetAround(section.body, phrase.length > 5 ? phrase : firstTerm),
          score,
        });
      }
    });
  }

  return hits.sort((a, b) => b.score - a.score).slice(0, MAX_HITS);
}

export async function readReferenceSection(
  docRequested: string,
  sectionIndex?: number,
): Promise<{ doc: string; section: number; heading: string; text: string; sectionCount: number }> {
  const doc = resolveDoc(docRequested);
  const sections = await loadSections(doc);
  const index = Math.min(Math.max(sectionIndex ?? 0, 0), sections.length - 1);

  // The neighbouring sections usually carry the sentence that got cut off.
  const parts = [sections[index - 1], sections[index], sections[index + 1]].filter(Boolean) as Section[];
  return {
    doc,
    section: index,
    heading: sections[index].heading,
    text: parts.map((part) => part.body).join("\n\n"),
    sectionCount: sections.length,
  };
}
