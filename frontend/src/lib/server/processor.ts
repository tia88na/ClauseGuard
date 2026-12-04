import crypto from "node:crypto";
import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import type { ClauseChunk, ProcessedDocument } from "../types";
import { REPO_ROOT } from "./repo-data";

const execFileAsync = promisify(execFile);

const SCHEMA_VERSION = "1.0";
// Exact port of HEADING regex in src/data/processing.py
const HEADING_REGEX =
  /^[ \t]*(?:(?:madde|article|section)[ \t]+\d+(?:\.\d+)*(?:[.):\-–]?[ \t]+|[.):\-–]?$)|\d+(?:\.\d+)*[.)][ \t]+|\d+\.\d+[ \t]+)/gim;

export class ExtractionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ExtractionError";
  }
}

export function normalizeText(text: string): string {
  return text
    .normalize("NFC")
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Deterministically detects whether extracted contract text is Turkish or English
 * so Turkish contracts uploaded/pasted in EN UI mode still receive Turkish clause analysis
 * and Turkish safer counter-proposals.
 */
export function detectContractLanguage(
  rawText: string,
  fallback: string = "tr"
): "tr" | "en" {
  const sample = rawText.slice(0, 6000);
  const trDiacritics = (sample.match(/[ğĞşŞıİçÇöÖüÜ]/g) || []).length;
  const trKeywords = (
    sample.match(
      /\b(madde|sözleşme|sozlesme|kiracı|kiraya|taraflar|yükümlülük|fesih|teminat|sorumluluk|gizlilik|tazminat|ödeme|bedel)\b/gi
    ) || []
  ).length;
  const enKeywords = (
    sample.match(
      /\b(article|section|agreement|whereas|party|parties|liability|termination|confidential|indemnify|shall|hereby|vendor|customer)\b/gi
    ) || []
  ).length;

  const trScore = trDiacritics * 1.5 + trKeywords * 3;
  const enScore = enKeywords * 2.5;

  if (trScore >= 6 && trScore >= enScore) return "tr";
  if (enScore >= 6 && enScore > trScore) return "en";
  return fallback.toLowerCase().startsWith("en") ? "en" : "tr";
}

function sha256(text: string): string {
  return crypto.createHash("sha256").update(text, "utf-8").digest("hex");
}

function utf16ToCodePointMap(str: string): {
  cpChars: string[];
  utf16IndexToCp: Map<number, number>;
  cpIndexToUtf16: number[];
} {
  const cpChars: string[] = [];
  const utf16IndexToCp = new Map<number, number>();
  const cpIndexToUtf16: number[] = [];
  let u16 = 0;
  let cp = 0;
  for (const ch of str) {
    utf16IndexToCp.set(u16, cp);
    cpIndexToUtf16.push(u16);
    cpChars.push(ch);
    u16 += ch.length;
    cp += 1;
  }
  utf16IndexToCp.set(u16, cp);
  cpIndexToUtf16.push(u16);
  return { cpChars, utf16IndexToCp, cpIndexToUtf16 };
}

function trimCp(cpChars: string[], start: number, end: number): [number, number] {
  while (start < end && /\s/.test(cpChars[start])) start++;
  while (end > start && /\s/.test(cpChars[end - 1])) end--;
  return [start, end];
}

function splitSpanCp(
  cpChars: string[],
  start: number,
  end: number,
  limit: number
): Array<[number, number]> {
  const results: Array<[number, number]> = [];
  let cur = start;
  while (cur < end) {
    let stop = Math.min(cur + limit, end);
    if (stop < end) {
      const halfStart = cur + Math.floor(limit / 2);
      let lastWsStart = -1;
      let inWs = false;
      for (let i = halfStart; i < stop; i++) {
        const isWs = /\s/.test(cpChars[i]);
        if (isWs && !inWs) {
          lastWsStart = i;
          inWs = true;
        } else if (!isWs) {
          inWs = false;
        }
      }
      if (lastWsStart !== -1) {
        stop = lastWsStart;
      }
    }
    const [a, b] = trimCp(cpChars, cur, stop);
    if (a < b) {
      results.push([a, b]);
    }
    cur = stop;
    while (cur < end && /\s/.test(cpChars[cur])) cur++;
  }
  return results;
}

interface TextLocation {
  start: number;
  end: number;
  page: number | null;
  kind: string;
}

/**
 * Exact TypeScript port of `src/data/processing.py:process_text`
 * preserving SHA-256 IDs, Python Unicode code-point offsets, clause IDs, and warnings.
 */
export function processTextTS(
  rawText: string,
  options?: {
    sourceName?: string;
    language?: string;
    maxChars?: number;
    locations?: TextLocation[];
    warnings?: string[];
  }
): ProcessedDocument {
  const sourceName = options?.sourceName ?? "inline.txt";
  const requestedLang = options?.language;
  const language = detectContractLanguage(
    rawText,
    !requestedLang || requestedLang === "auto" ? "tr" : requestedLang
  );
  const maxChars = options?.maxChars ?? 2000;

  if (maxChars < 100) {
    throw new Error("max_chars must be at least 100");
  }
  if (!rawText.trim()) {
    throw new ExtractionError("Boş metin işlenemez.");
  }

  const warnings = [...(options?.warnings ?? [])];
  const { cpChars, utf16IndexToCp } = utf16ToCodePointMap(rawText);
  const cpLen = cpChars.length;
  const locations: TextLocation[] = options?.locations ?? [
    { start: 0, end: cpLen, page: null, kind: "text" },
  ];

  const rawHash = sha256(rawText);
  const documentId = "doc_" + rawHash.slice(0, 20);

  const headings: Array<{ startCp: number; label: string }> = [];
  HEADING_REGEX.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = HEADING_REGEX.exec(rawText)) !== null) {
    const startCp = utf16IndexToCp.get(match.index) ?? 0;
    headings.push({ startCp, label: match[0].trim() });
    if (match[0].length === 0) HEADING_REGEX.lastIndex++;
  }

  const spans: Array<{
    start: number;
    end: number;
    kind: "preamble" | "clause" | "paragraph";
    label: string | null;
  }> = [];

  let strategy: string;
  if (headings.length > 0) {
    const preambleText = cpChars.slice(0, headings[0].startCp).join("");
    if (preambleText.trim()) {
      spans.push({
        start: 0,
        end: headings[0].startCp,
        kind: "preamble",
        label: null,
      });
    }
    for (let i = 0; i < headings.length; i++) {
      const stop = i + 1 < headings.length ? headings[i + 1].startCp : cpLen;
      spans.push({
        start: headings[i].startCp,
        end: stop,
        kind: "clause",
        label: headings[i].label,
      });
    }
    strategy = "line_heading";
  } else {
    const bounds = [0];
    const paraRegex = /\n[ \t]*\n+/g;
    let m: RegExpExecArray | null;
    while ((m = paraRegex.exec(rawText)) !== null) {
      const endUtf16 = m.index + m[0].length;
      const cpPos = utf16IndexToCp.get(endUtf16) ?? cpLen;
      bounds.push(cpPos);
    }
    bounds.push(cpLen);
    for (let i = 0; i < bounds.length - 1; i++) {
      spans.push({
        start: bounds[i],
        end: bounds[i + 1],
        kind: "paragraph",
        label: null,
      });
    }
    strategy = "paragraph_fallback";
    warnings.push(
      "Madde başlığı bulunamadı; paragraflar/parçalar kullanıldı. Bunları doğrulanmış hukuki madde sınırı saymayın."
    );
  }

  const chunks: ClauseChunk[] = [];
  let clauseIndex = 0;

  for (const span of spans) {
    const [s, e] = trimCp(cpChars, span.start, span.end);
    if (s === e) continue;
    clauseIndex += 1;
    const clauseId = `${documentId}:c${String(clauseIndex).padStart(4, "0")}`;
    const parts = splitSpanCp(cpChars, s, e, maxChars);

    parts.forEach(([a, b], idx) => {
      const partIndex = idx + 1;
      const pageSet = new Set<number>();
      for (const loc of locations) {
        if (loc.page !== null && loc.start < b && loc.end > a) {
          pageSet.add(loc.page);
        }
      }
      const pages = Array.from(pageSet).sort((x, y) => x - y);
      const rawSlice = cpChars.slice(a, b).join("");
      chunks.push({
        chunk_id: `${clauseId}:p${String(partIndex).padStart(3, "0")}`,
        clause_id: clauseId,
        clause_index: clauseIndex,
        part_index: partIndex,
        part_count: parts.length,
        kind: span.kind,
        heading: span.label,
        char_start: a,
        char_end: b,
        raw_text: rawSlice,
        text: normalizeText(rawSlice),
        pages,
      });
    });
  }

  if (chunks.some((c) => c.part_count > 1)) {
    warnings.push(
      "Uzun maddeler bölündü; aynı clause_id altındaki tüm parçaları birlikte analiz edin."
    );
  }

  return {
    schema_version: SCHEMA_VERSION,
    document_id: documentId,
    source_name: sourceName,
    language,
    raw_text: rawText,
    normalized_text: normalizeText(rawText),
    raw_sha256: rawHash,
    segmentation_strategy: strategy,
    offset_unit: "python_unicode_characters_in_raw_text_end_exclusive",
    warnings,
    clauses: chunks,
    extractor_engine: "ts_schema_v1_fallback",
  };
}

function findPythonBinaries(): string[] {
  const candidates = [
    path.join(REPO_ROOT, ".venv", "bin", "python"),
    path.join(REPO_ROOT, "venv", "bin", "python"),
    path.join(REPO_ROOT, ".venv", "Scripts", "python.exe"),
    path.join(REPO_ROOT, "venv", "Scripts", "python.exe"),
    "python3",
    "python",
  ];
  return candidates.filter(
    (bin) => !bin.includes(path.sep) || fs.existsSync(/*turbopackIgnore: true*/ bin)
  );
}

/**
 * Attempts to invoke the repo's real `data.py process` CLI so existing Python
 * extraction & segmentation runs whenever Python dependencies are installed.
 */
async function tryPythonProcessFile(
  filePath: string,
  language: string
): Promise<{ ok: true; doc: ProcessedDocument } | { ok: false; userError?: string }> {
  const dataPy = path.join(REPO_ROOT, "data.py");
  if (!fs.existsSync(dataPy)) return { ok: false };

  const outFile = path.join(
    os.tmpdir(),
    `clauseguard_out_${Date.now()}_${Math.random().toString(36).slice(2)}.json`
  );

  for (const pyBin of findPythonBinaries()) {
    try {
      await execFileAsync(
        pyBin,
        [dataPy, "process", filePath, "--output", outFile, "--language", language],
        { cwd: REPO_ROOT, timeout: 15000 }
      );
      if (fs.existsSync(outFile)) {
        const parsed = JSON.parse(fs.readFileSync(outFile, "utf-8")) as ProcessedDocument;
        try {
          fs.unlinkSync(outFile);
        } catch {
          // ignore cleanup error
        }
        return {
          ok: true,
          doc: { ...parsed, extractor_engine: "python_data_py" },
        };
      }
    } catch (err: unknown) {
      const stderr =
        typeof err === "object" && err !== null && "stderr" in err
          ? String((err as { stderr?: string }).stderr ?? "")
          : "";
      // If data.py ran and intentionally raised an ExtractionError (e.g. encrypted/empty PDF), surface it!
      if (
        stderr.includes("Veri işleme hatası:") &&
        !stderr.includes("No module named")
      ) {
        const cleanMsg = stderr
          .replace(/^[\s\S]*Veri işleme hatası:\s*/, "")
          .trim();
        return { ok: false, userError: cleanMsg };
      }
      // Otherwise Python dependency is missing; try next binary or fallback
    } finally {
      if (fs.existsSync(outFile)) {
        try {
          fs.unlinkSync(outFile);
        } catch {
          // ignore
        }
      }
    }
  }
  return { ok: false };
}

/**
 * Node/TypeScript fallback extractor for PDF, DOCX, and TXT matching
 * `src/data/processing.py` error semantics and warnings.
 */
async function extractFallbackBuffer(
  buffer: Buffer,
  fileName: string,
  language: string
): Promise<ProcessedDocument> {
  const ext = path.extname(fileName).toLowerCase();
  const blocks: Array<{ content: string; page: number | null; kind: string }> = [];
  const warnings: string[] = [];

  if (ext === ".txt") {
    const text = buffer.toString("utf-8").replace(/^\uFEFF/, "");
    blocks.push({ content: text, page: null, kind: "text" });
  } else if (ext === ".pdf") {
    try {
      const { extractText } = await import("unpdf");
      const uint8 = new Uint8Array(buffer);
      const result = await extractText(uint8, { mergePages: false });
      const pages: string[] = Array.isArray(result.text)
        ? result.text
        : [String(result.text ?? "")];
      const emptyPages: number[] = [];
      pages.forEach((content, idx) => {
        const pageNum = idx + 1;
        if (!content.trim()) {
          emptyPages.push(pageNum);
        }
        blocks.push({ content, page: pageNum, kind: "page" });
      });
      if (emptyPages.length > 0) {
        throw new ExtractionError(
          `Metinsiz PDF sayfaları: [${emptyPages.join(", ")}]. OCR veya sayfa kontrolü gerekli; kısmi belge analiz edilmedi.`
        );
      }
      warnings.push(
        "PDF okuma sırası sezgiseldir; çok sütun ve karmaşık tabloları kontrol edin. Metin içeren sayfalardaki resim içi yazılar da atlanabilir; OCR uygulanmadı."
      );
    } catch (err: unknown) {
      if (err instanceof ExtractionError) throw err;
      const msg = err instanceof Error ? err.message : String(err);
      if (/password|encrypt/i.test(msg)) {
        throw new ExtractionError(
          "Şifreli PDF desteklenmiyor; şifresiz bir kopya kullanın."
        );
      }
      throw new ExtractionError(`PDF okunamadı: ${msg}`);
    }
  } else if (ext === ".docx") {
    const mammoth = await import("mammoth");
    const res = await mammoth.extractRawText({ buffer });
    const raw = res.value || "";
    const paragraphs = raw
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    for (const p of paragraphs) {
      blocks.push({ content: p, page: null, kind: "paragraph" });
    }
    warnings.push(
      "DOCX ana gövde ve tablolar okundu; sayfa numarası yok. Üst/alt bilgi, metin kutusu ve izlenen değişiklikler kapsam dışı."
    );
  } else {
    throw new ExtractionError(
      `Desteklenmeyen uzantı: ${ext || "(yok)"}. PDF, DOCX veya TXT kullanın.`
    );
  }

  const rawParts: string[] = [];
  const locations: TextLocation[] = [];
  let offsetCp = 0;

  for (const blk of blocks) {
    if (rawParts.length > 0) {
      rawParts.push("\n\n");
      offsetCp += 2;
    }
    const start = offsetCp;
    rawParts.push(blk.content);
    offsetCp += Array.from(blk.content).length;
    locations.push({
      start,
      end: offsetCp,
      page: blk.page,
      kind: blk.kind,
    });
  }

  const raw = rawParts.join("");
  if (!raw.trim()) {
    throw new ExtractionError("Belgeden metin çıkarılamadı.");
  }

  return processTextTS(raw, {
    sourceName: fileName,
    language,
    locations,
    warnings,
  });
}

export async function processUploadedBuffer(
  buffer: Buffer,
  fileName: string,
  language: string = "tr"
): Promise<ProcessedDocument> {
  const safeExt = path.extname(fileName).toLowerCase();
  if (![".pdf", ".docx", ".txt"].includes(safeExt)) {
    throw new ExtractionError(
      `Desteklenmeyen uzantı: ${safeExt || "(yok)"}. PDF, DOCX veya TXT kullanın.`
    );
  }

  // Write to temp file and attempt canonical Python `data.py` first
  const tmpPath = path.join(
    os.tmpdir(),
    `clauseguard_in_${Date.now()}_${Math.random().toString(36).slice(2)}${safeExt}`
  );
  fs.writeFileSync(tmpPath, buffer);
  try {
    const pyRes = await tryPythonProcessFile(
      tmpPath,
      language === "auto" ? "tr" : language
    );
    if (pyRes.ok) {
      const detectedLang = detectContractLanguage(
        pyRes.doc.raw_text || "",
        language === "auto" ? "tr" : language
      );
      return { ...pyRes.doc, source_name: fileName, language: detectedLang };
    }
    if (pyRes.userError) {
      throw new ExtractionError(pyRes.userError);
    }
  } finally {
    try {
      fs.unlinkSync(tmpPath);
    } catch {
      // ignore
    }
  }

  // Seamless fallback to Schema v1.0 TypeScript + unpdf/mammoth engine
  return extractFallbackBuffer(buffer, fileName, language);
}
