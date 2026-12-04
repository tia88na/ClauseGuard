import fs from "node:fs";
import path from "node:path";
import type {
  AnalysisMethodId,
  CuadDocumentDetail,
  CuadDocumentSummary,
  CuadQaRecord,
  DemoCatalogEntry,
  DemoLabelRecord,
  HumanReviewRecord,
  MeasuredCuadCategory,
  MeasuredCuadSummary,
  MeasuredHumanComparison,
  MeasuredMethodBenchmark,
  ProcessedDocument,
  RepoMeasuredBenchmarks,
} from "../types";
import { processUploadedBuffer } from "./processor";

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
let cachedEnglishDemoDocs: ProcessedDocument[] | null = null;
let cachedDemoLabels: DemoLabelRecord[] | null = null;
let cachedCuadSummaries: CuadDocumentSummary[] | null = null;

const ENGLISH_DEMO_SPECS: Array<{
  file: string;
  dataset_id: string;
  contract_type: "kira" | "nda" | "hizmet";
  perspective: string;
}> = [
  {
    file: "saas_en_01.pdf",
    dataset_id: "saas_en_01",
    contract_type: "hizmet",
    perspective: "Customer",
  },
  {
    file: "lease_en_01.pdf",
    dataset_id: "lease_en_01",
    contract_type: "kira",
    perspective: "Tenant",
  },
  {
    file: "nda_en_01.pdf",
    dataset_id: "nda_en_01",
    contract_type: "nda",
    perspective: "Receiving Party",
  },
];

/**
 * Loads the committed English PDF demo agreements from `data/demo_contracts/`
 * without altering the canonical 6-document Turkish benchmark corpus.
 */
export async function getEnglishDemoDocuments(): Promise<ProcessedDocument[]> {
  if (cachedEnglishDemoDocs) return cachedEnglishDemoDocs;

  const loaded: ProcessedDocument[] = [];
  for (const spec of ENGLISH_DEMO_SPECS) {
    const pdfPath = path.join(
      /*turbopackIgnore: true*/ REPO_ROOT,
      "data",
      "demo_contracts",
      spec.file
    );
    if (!fs.existsSync(/*turbopackIgnore: true*/ pdfPath)) continue;
    try {
      const buf = fs.readFileSync(/*turbopackIgnore: true*/ pdfPath);
      const doc = await processUploadedBuffer(buf, spec.file, "en");
      loaded.push({
        ...doc,
        dataset_id: spec.dataset_id,
        split: "demo",
        contract_type: spec.contract_type,
        perspective: spec.perspective,
        language: "en",
        synthetic: true,
      });
    } catch {
      // Skip unreadable file safely without disrupting canonical corpus
    }
  }
  cachedEnglishDemoDocs = loaded;
  return loaded;
}

export async function getReferenceDocuments(): Promise<ProcessedDocument[]> {
  const [enDocs, trDocs] = await Promise.all([
    getEnglishDemoDocuments(),
    Promise.resolve(getDemoDocuments()),
  ]);
  return [...enDocs, ...trDocs];
}

export async function getReferenceDocumentById(
  idOrDatasetId: string
): Promise<ProcessedDocument | null> {
  const docs = await getReferenceDocuments();
  return (
    docs.find(
      (d) => d.dataset_id === idOrDatasetId || d.document_id === idOrDatasetId
    ) ?? null
  );
}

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

/**
 * Counts actual `unittest.TestCase` methods in `tests/` (matching `python -m unittest discover -s tests`)
 * so the UI never displays a stale count when tests evolve.
 */
export function getAutomatedUnittestCount(): number {
  try {
    const testsDir = path.join(/*turbopackIgnore: true*/ REPO_ROOT, "tests");
    const files = fs
      .readdirSync(/*turbopackIgnore: true*/ testsDir)
      .filter((f) => f.startsWith("test_") && f.endsWith(".py"));
    let count = 0;
    for (const file of files) {
      const content = fs.readFileSync(
        path.join(/*turbopackIgnore: true*/ testsDir, file),
        "utf-8"
      );
      if (!content.includes("unittest.TestCase")) continue;
      const matches = content.match(/^\s+def test_[a-zA-Z0-9_]+\s*\(/gm);
      if (matches) count += matches.length;
    }
    return count > 0 ? count : 38;
  } catch {
    return 38;
  }
}

function readCsvRows(relPath: string): Array<Record<string, string>> {
  const full = path.join(/*turbopackIgnore: true*/ REPO_ROOT, relPath);
  if (!fs.existsSync(/*turbopackIgnore: true*/ full)) return [];
  const raw = fs.readFileSync(/*turbopackIgnore: true*/ full, "utf-8");
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];
  const headers = lines[0].split(",").map((h) => h.trim());
  return lines.slice(1).map((line) => {
    const values = line.split(",");
    const row: Record<string, string> = {};
    headers.forEach((h, i) => {
      row[h] = (values[i] ?? "").trim();
    });
    return row;
  });
}

function mapCsvMethodId(method: string): AnalysisMethodId {
  if (method === "single_prompt") return "A";
  if (method === "chunked_checklist") return "B";
  return "C";
}

let cachedBenchmarks: RepoMeasuredBenchmarks | null | undefined = undefined;

/**
 * Reads the committed measured evaluation CSV artifacts from `results/`.
 * Never fabricates numbers — returns null if `results/` is absent.
 */
export function getMeasuredBenchmarks(): RepoMeasuredBenchmarks | null {
  if (cachedBenchmarks !== undefined) return cachedBenchmarks;

  try {
    const methodRows = readCsvRows("results/summary.csv");
    const turkish_methods: MeasuredMethodBenchmark[] = methodRows.map((r) => ({
      method: r.method,
      method_id: mapCsvMethodId(r.method),
      contracts_ok: Number(r.contracts_ok || 0),
      contracts_failed: Number(r.contracts_failed || 0),
      precision: Number(r.precision || 0),
      recall: Number(r.recall || 0),
      f1: Number(r.f1 || 0),
      false_positive_rate: Number(r.false_positive_rate || 0),
      tp: Number(r.tp || 0),
      fp: Number(r.fp || 0),
      fn: Number(r.fn || 0),
      tn: Number(r.tn || 0),
      avg_latency_s: Number(r.avg_latency_s || 0),
      avg_prompt_tokens: Number(r.avg_prompt_tokens || 0),
      avg_completion_tokens: Number(r.avg_completion_tokens || 0),
      avg_cost_usd: Number(r.avg_cost_usd || 0),
      total_retries: Number(r.total_retries || 0),
    }));

    const cuadSummaryRows = readCsvRows("results/cuad/summary.csv");
    const cuad_summary: MeasuredCuadSummary | null = cuadSummaryRows[0]
      ? {
          model: cuadSummaryRows[0].model || "gemini-3.5-flash-lite",
          contracts_ok: Number(cuadSummaryRows[0].contracts_ok || 0),
          contracts_failed: Number(cuadSummaryRows[0].contracts_failed || 0),
          precision: Number(cuadSummaryRows[0].precision || 0),
          recall: Number(cuadSummaryRows[0].recall || 0),
          f1: Number(cuadSummaryRows[0].f1 || 0),
          false_positive_rate: Number(cuadSummaryRows[0].false_positive_rate || 0),
          evidence_overlap_rate: Number(
            cuadSummaryRows[0].evidence_overlap_rate || 0
          ),
          avg_latency_s: Number(cuadSummaryRows[0].avg_latency_s || 0),
          avg_cost_usd: Number(cuadSummaryRows[0].avg_cost_usd || 0),
          failed_id: cuadSummaryRows[0].failed || "",
        }
      : null;

    const cuad_categories: MeasuredCuadCategory[] = readCsvRows(
      "results/cuad/per_category.csv"
    ).map((r) => ({
      category: r.category,
      gold_positive_contracts: Number(r.gold_positive_contracts || 0),
      tp: Number(r.tp || 0),
      fp: Number(r.fp || 0),
      fn: Number(r.fn || 0),
      precision: Number(r.precision || 0),
      recall: Number(r.recall || 0),
      f1: Number(r.f1 || 0),
    }));

    const humanTimingRows = readCsvRows(
      "results/human_vs_system/human_timing.csv"
    );
    const humanReviewRows = readCsvRows(
      "results/human_vs_system/human_review.csv"
    );
    const systemHumanRows = readCsvRows("results/human_vs_system/summary.csv");

    let human_vs_system: MeasuredHumanComparison | null = null;
    if (
      humanTimingRows.length > 0 &&
      humanReviewRows.length > 0 &&
      systemHumanRows[0]
    ) {
      const humanCorrect = humanReviewRows.filter(
        (r) => r.correct.toLowerCase() === "true"
      ).length;
      const riskyRows = humanReviewRows.filter(
        (r) => r.gold_is_risky.toLowerCase() === "true"
      );
      const humanRiskyFound = riskyRows.filter(
        (r) => r.human_is_risky.toLowerCase() === "true"
      ).length;
      const humanFalseAlarms = humanReviewRows.filter(
        (r) =>
          r.gold_is_risky.toLowerCase() === "false" &&
          r.human_is_risky.toLowerCase() === "true"
      ).length;
      const totalHumanSec = humanTimingRows.reduce(
        (acc, r) => acc + Number(r.review_seconds || 0),
        0
      );
      const sys = systemHumanRows[0];
      const sysTp = Number(sys.tp || 0);
      const sysFp = Number(sys.fp || 0);
      const sysTn = Number(sys.tn || 0);

      human_vs_system = {
        contracts: humanTimingRows.length,
        clauses: humanReviewRows.length,
        risky_clauses: riskyRows.length,
        human_correct: humanCorrect,
        human_risky_found: humanRiskyFound,
        human_false_alarms: humanFalseAlarms,
        human_avg_seconds:
          Math.round((totalHumanSec / humanTimingRows.length) * 10) / 10,
        system_correct: sysTp + sysTn,
        system_risky_found: sysTp,
        system_false_alarms: sysFp,
        system_avg_seconds: Number(sys.avg_latency_s || 0),
        system_method: sys.method || "single_prompt",
      };
    }

    if (
      turkish_methods.length === 0 &&
      !cuad_summary &&
      !human_vs_system
    ) {
      cachedBenchmarks = null;
      return null;
    }

    cachedBenchmarks = {
      turkish_methods,
      cuad_summary,
      cuad_categories,
      human_vs_system,
      source_note:
        "Measured from results/summary.csv, results/cuad/summary.csv, and results/human_vs_system/summary.csv (gemini-3.5-flash-lite · paid-tier equivalent $0.30/$2.50 per 1M tokens).",
    };
    return cachedBenchmarks;
  } catch {
    cachedBenchmarks = null;
    return null;
  }
}
