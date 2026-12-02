import fs from "node:fs";
import path from "node:path";
import type {
  CuadDocumentDetail,
  CuadDocumentSummary,
  CuadQaRecord,
  DemoCatalogEntry,
  DemoLabelRecord,
  HumanReviewRecord,
  ProcessedDocument,
} from "../types";

function resolveRepoRoot(): string {
  const candidates = [
    path.resolve(process.cwd(), ".."),
    process.cwd(),
    path.resolve(process.cwd(), "../.."),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, "data", "demo_manifest.json"))) {
      return dir;
    }
  }
  return path.resolve(process.cwd(), "..");
}

export const REPO_ROOT = resolveRepoRoot();

function readJson<T>(relPath: string): T {
  const full = path.join(/*turbopackIgnore: true*/ REPO_ROOT, relPath);
  return JSON.parse(fs.readFileSync(/*turbopackIgnore: true*/ full, "utf-8")) as T;
}

function readJsonl<T>(relPath: string): T[] {
  const full = path.join(/*turbopackIgnore: true*/ REPO_ROOT, relPath);
  const raw = fs.readFileSync(/*turbopackIgnore: true*/ full, "utf-8");
  return raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line) => JSON.parse(line) as T);
}

let cachedDemoDocs: ProcessedDocument[] | null = null;
let cachedDemoLabels: DemoLabelRecord[] | null = null;
let cachedCuadSummaries: CuadDocumentSummary[] | null = null;

export function getDemoManifest(): {
  documents: number;
  labeled_clauses: number;
  planted_risky_clauses: number;
  non_target_risk_clauses: number;
  human_reviewed: number;
  origin: string;
  license_note: string;
  split_note: string;
  evaluation_note: string;
  catalog: DemoCatalogEntry[];
} {
  return readJson("data/demo_manifest.json");
}

export function getDemoDocuments(): ProcessedDocument[] {
  if (!cachedDemoDocs) {
    cachedDemoDocs = readJsonl<ProcessedDocument>("data/processed/demo_inputs.jsonl").map(
      (doc) => ({
        ...doc,
        extractor_engine: "precomputed_dataset",
      })
    );
  }
  return cachedDemoDocs;
}

export function getDemoDocumentById(idOrDatasetId: string): ProcessedDocument | null {
  const docs = getDemoDocuments();
  return (
    docs.find(
      (d) => d.dataset_id === idOrDatasetId || d.document_id === idOrDatasetId
    ) ?? null
  );
}

export function getDemoDraftLabels(): DemoLabelRecord[] {
  if (!cachedDemoLabels) {
    cachedDemoLabels = readJsonl<DemoLabelRecord>("data/labels/demo_risk_draft.jsonl");
  }
  return cachedDemoLabels;
}

export function getHumanReviewTemplate(): HumanReviewRecord[] {
  return readJsonl<HumanReviewRecord>("data/labels/human_review_template.jsonl");
}

export function getCuadManifest(): {
  documents: number;
  contexts: number;
  qa_records: number;
  answer_spans: number;
  unanswerable_qa_records: number;
  categories: string[];
  license: string;
  attribution: string;
  split_policy: string;
  note: string;
  seed: number;
} {
  return readJson("data/cuad/manifest.json");
}

interface RawCuadInput {
  schema_version: string;
  document_id: string;
  context_id: string;
  source_title: string;
  split: "dev" | "test";
  language: string;
  raw_text: string;
}

export function getCuadSummaries(): CuadDocumentSummary[] {
  if (cachedCuadSummaries) return cachedCuadSummaries;

  const inputs = readJsonl<RawCuadInput>("data/cuad/inputs.jsonl");
  const qas = readJsonl<CuadQaRecord>("data/cuad/gold_qa.jsonl");

  const qaStats = new Map<
    string,
    { total: number; answerable: number; spans: number }
  >();
  for (const qa of qas) {
    const stat = qaStats.get(qa.context_id) ?? {
      total: 0,
      answerable: 0,
      spans: 0,
    };
    stat.total += 1;
    if (!qa.is_impossible && qa.answers.length > 0) {
      stat.answerable += 1;
      stat.spans += qa.answers.length;
    }
    qaStats.set(qa.context_id, stat);
  }

  cachedCuadSummaries = inputs.map((doc) => {
    const s = qaStats.get(doc.context_id) ?? { total: 0, answerable: 0, spans: 0 };
    return {
      document_id: doc.document_id,
      context_id: doc.context_id,
      source_title: doc.source_title,
      split: doc.split,
      language: doc.language,
      char_count: Array.from(doc.raw_text).length,
      qa_total: s.total,
      qa_answerable: s.answerable,
      answer_spans: s.spans,
    };
  });

  return cachedCuadSummaries;
}

export function getCuadDocumentDetail(contextIdOrDocId: string): CuadDocumentDetail | null {
  const inputs = readJsonl<RawCuadInput>("data/cuad/inputs.jsonl");
  const doc = inputs.find(
    (x) => x.context_id === contextIdOrDocId || x.document_id === contextIdOrDocId
  );
  if (!doc) return null;

  const qas = readJsonl<CuadQaRecord>("data/cuad/gold_qa.jsonl").filter(
    (q) => q.context_id === doc.context_id
  );
  const answerable = qas.filter((q) => !q.is_impossible && q.answers.length > 0);
  const spans = answerable.reduce((acc, q) => acc + q.answers.length, 0);

  return {
    document_id: doc.document_id,
    context_id: doc.context_id,
    source_title: doc.source_title,
    split: doc.split,
    language: doc.language,
    char_count: Array.from(doc.raw_text).length,
    qa_total: qas.length,
    qa_answerable: answerable.length,
    answer_spans: spans,
    raw_text: doc.raw_text,
    qa_records: qas,
  };
}

export function getVerificationSnapshot(): Record<string, unknown> | null {
  try {
    return readJson<Record<string, unknown>>("docs/verification.json");
  } catch {
    return null;
  }
}
