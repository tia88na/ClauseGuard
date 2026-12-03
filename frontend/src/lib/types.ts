export type RiskCategoryId =
  | "unilateral_change"
  | "unconditional_forfeiture"
  | "unlimited_liability"
  | "disproportionate_penalty"
  | "broad_ip_transfer"
  | "mandatory_disclosure_block"
  | "blanket_waiver"
  | "open_ended_payment"
  | "asymmetric_termination"
  | "unrestricted_access"
  | "overbroad_noncompete"
  | "unbounded_scope";

export type AnalysisMethodId = "A" | "B" | "C";

export type Locale = "tr" | "en";

export interface ClauseChunk {
  chunk_id: string;
  clause_id: string;
  clause_index: number;
  part_index: number;
  part_count: number;
  kind: "preamble" | "clause" | "paragraph";
  heading: string | null;
  char_start: number;
  char_end: number;
  raw_text: string;
  text: string;
  pages: number[];
}

export interface ProcessedDocument {
  schema_version: string;
  document_id: string;
  source_name: string;
  language: string;
  raw_text: string;
  normalized_text: string;
  raw_sha256: string;
  segmentation_strategy: "line_heading" | "paragraph_fallback" | string;
  offset_unit: string;
  warnings: string[];
  clauses: ClauseChunk[];
  dataset_id?: string;
  split?: "demo" | "dev" | "test_candidate" | string;
  contract_type?: "kira" | "nda" | "hizmet" | string;
  perspective?: string;
  synthetic?: boolean;
  extractor_engine?: "python_data_py" | "ts_schema_v1_fallback" | "precomputed_dataset";
}

export interface EvidenceSpan {
  start: number;
  end: number;
  text: string;
}

export interface ClauseRiskFinding {
  document_id: string;
  clause_id: string;
  is_risky: boolean;
  risk_categories: RiskCategoryId[];
  evidence_quote: string;
  explanation_tr: string;
  safer_alternative_tr: string;
  explanation_en: string;
  safer_alternative_en: string;
  severity: "high" | "medium" | "low" | "safe";
  confidence: number;
  evidence_verified: boolean;
  evidence_span: EvidenceSpan | null;
  critic_status?: "confirmed" | "rejected_false_positive" | "refined" | "passed_safe";
  critic_note_tr?: string;
  critic_note_en?: string;
  extractor_initial_risky?: boolean;
}

export interface StageTiming {
  label_tr: string;
  label_en: string;
  ms: number;
}

export interface MethodRunResult {
  method: AnalysisMethodId;
  name_tr: string;
  name_en: string;
  short_tr: string;
  short_en: string;
  description_tr: string;
  description_en: string;
  mode: "live_llm" | "demo_simulation" | "external_backend";
  model_name: string;
  latency_ms: number;
  prompt_tokens: number;
  completion_tokens: number;
  estimated_cost_usd: number;
  risk_score: number;
  risky_count: number;
  safe_count: number;
  critic_rejected_count: number;
  evidence_verification_rate: number;
  summary_tr: string;
  summary_en: string;
  stage_timings: StageTiming[];
  findings: ClauseRiskFinding[];
}

export interface AnalysisResponse {
  document_id: string;
  perspective: string;
  analyzed_at: string;
  mode: "live_llm" | "demo_simulation" | "external_backend";
  model_name: string;
  methods: Record<AnalysisMethodId, MethodRunResult>;
}

export interface DemoCatalogEntry {
  dataset_id: string;
  document_id: string;
  split: "demo" | "dev" | "test_candidate";
  type: "kira" | "nda" | "hizmet";
  perspective: string;
  txt: string;
  pdf: string;
  txt_sha256: string;
}

export interface DemoLabelRecord {
  schema_version: string;
  dataset_id: string;
  document_id: string;
  clause_id: string;
  clause_number: number;
  split: string;
  perspective: string;
  task: string;
  is_risky: boolean;
  risk_categories: RiskCategoryId[];
  rationale_tr: string;
  label_origin: string;
  review_status: string;
  reviewed_by: string[];
  evidence: EvidenceSpan[];
  negative_meaning: string;
}

export interface HumanReviewRecord {
  clause_id: string;
  reviewer_1: string | null;
  reviewer_1_is_risky: boolean | null;
  reviewer_2: string | null;
  reviewer_2_is_risky: boolean | null;
  adjudicated_is_risky: boolean | null;
  adjudicated_categories: RiskCategoryId[] | null;
  notes: string;
}

export interface CuadDocumentSummary {
  document_id: string;
  context_id: string;
  source_title: string;
  split: "dev" | "test";
  language: string;
  char_count: number;
  qa_total: number;
  qa_answerable: number;
  answer_spans: number;
}

export interface CuadQaRecord {
  schema_version: string;
  document_id: string;
  context_id: string;
  qa_id: string;
  category: string;
  question: string;
  split: "dev" | "test";
  task: string;
  is_impossible: boolean;
  answers: EvidenceSpan[];
  risk_label: null;
}

export interface CuadDocumentDetail extends CuadDocumentSummary {
  raw_text: string;
  qa_records: CuadQaRecord[];
}

export interface MeasuredMethodBenchmark {
  method: string;
  method_id: AnalysisMethodId;
  contracts_ok: number;
  contracts_failed: number;
  precision: number;
  recall: number;
  f1: number;
  false_positive_rate: number;
  tp: number;
  fp: number;
  fn: number;
  tn: number;
  avg_latency_s: number;
  avg_prompt_tokens: number;
  avg_completion_tokens: number;
  avg_cost_usd: number;
  total_retries: number;
}

export interface MeasuredCuadSummary {
  model: string;
  contracts_ok: number;
  contracts_failed: number;
  precision: number;
  recall: number;
  f1: number;
  false_positive_rate: number;
  evidence_overlap_rate: number;
  avg_latency_s: number;
  avg_cost_usd: number;
  failed_id: string;
}

export interface MeasuredCuadCategory {
  category: string;
  gold_positive_contracts: number;
  tp: number;
  fp: number;
  fn: number;
  precision: number;
  recall: number;
  f1: number;
}

export interface MeasuredHumanComparison {
  contracts: number;
  clauses: number;
  risky_clauses: number;
  human_correct: number;
  human_risky_found: number;
  human_false_alarms: number;
  human_avg_seconds: number;
  system_correct: number;
  system_risky_found: number;
  system_false_alarms: number;
  system_avg_seconds: number;
  system_method: string;
}

export interface RepoMeasuredBenchmarks {
  turkish_methods: MeasuredMethodBenchmark[];
  cuad_summary: MeasuredCuadSummary | null;
  cuad_categories: MeasuredCuadCategory[];
  human_vs_system: MeasuredHumanComparison | null;
  source_note: string;
}
