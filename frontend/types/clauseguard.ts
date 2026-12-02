/**
 * ClauseGuard TypeScript API Contract (v1.0)
 *
 * Mirrors Pydantic models in src/analysis/schemas.py so the Next.js frontend
 * can build UI components, risk cards, and red-highlighted contract views
 * directly against a strict shared contract.
 *
 * Highlighting tip for Next.js:
 * Use `utf16_start` / `utf16_end` with `raw_text.slice(start, end)` in JS/TS.
 */

export type RiskCategory =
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

export type Severity = "none" | "low" | "medium" | "high";

export type CriticVerdict =
  | "confirmed"
  | "revised"
  | "rejected_false_positive"
  | "confirmed_safe";

export type AnalysisMethod =
  | "single_prompt"
  | "chunked_checklist"
  | "two_stage_extractor_critic";

export interface QuoteSpan {
  char_start: number;
  char_end: number;
  utf16_start: number;
  utf16_end: number;
  match_type: "exact_raw" | "normalized_fallback" | "unverified";
}

export interface ClauseRiskResult {
  document_id: string;
  clause_id: string;
  clause_index: number;
  heading: string | null;
  clause_text: string;

  is_risky: boolean;
  risk_categories: RiskCategory[];
  evidence_quote: string;
  explanation_tr: string;
  safer_alternative_tr: string;

  severity: Severity;
  evidence_span: QuoteSpan | null;
  clause_char_start: number;
  clause_char_end: number;
  clause_utf16_start: number;
  clause_utf16_end: number;
  pages: number[];

  critic_verdict: CriticVerdict | null;
  critic_notes_tr: string;
  extractor_initial_risky: boolean | null;
}

export interface AnalysisMetrics {
  latency_ms: number;
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
  estimated_cost_usd: number;
  retry_count: number;
  extractor_calls: number;
  critic_calls: number;
  false_positives_filtered: number;
}

export interface DocumentAnalysisResult {
  schema_version: string;
  document_id: string;
  source_name: string | null;
  method: AnalysisMethod;
  model_name: string;
  perspective: string;
  total_clauses: number;
  risky_clause_count: number;
  clauses: ClauseRiskResult[];
  warnings: string[];
  metrics: AnalysisMetrics;
  raw_text: string | null;
}

export interface AnalyzeTextRequest {
  text: string;
  perspective: string;
  method?: AnalysisMethod;
  source_name?: string;
}

export const RISK_CATEGORY_LABELS_TR: Record<RiskCategory, string> = {
  unilateral_change: "Tek Taraflı Değişiklik",
  unconditional_forfeiture: "Koşulsuz Bedel/Teminat Tutma",
  unlimited_liability: "Sınırsız Sorumluluk",
  disproportionate_penalty: "Orantısız Cezai Şart",
  broad_ip_transfer: "Aşırı Geniş Fikri Mülkiyet Devri",
  mandatory_disclosure_block: "Zorunlu Açıklama Engeli",
  blanket_waiver: "Kapsamlı Peşin Feragat",
  open_ended_payment: "Belirsiz / Süresiz Ödeme",
  asymmetric_termination: "Tek Taraflı / Asimetrik Fesih",
  unrestricted_access: "Sınırsız Veri / Hesap Erişimi",
  overbroad_noncompete: "Aşırı Geniş Rekabet Yasağı",
  unbounded_scope: "Sınırsız İş / Revizyon Kapsamı",
};
