import type {
  AnalysisMethodId,
  ClauseRiskFinding,
  MethodRunResult,
  ProcessedDocument,
  RiskCategoryId,
} from "../types";
import { METHODS_META, RISK_TAXONOMY, sliceByCodePoints } from "../taxonomy";

const METHOD_ID_TO_API_PARAM: Record<AnalysisMethodId, string> = {
  A: "single_prompt",
  B: "chunked_checklist",
  C: "two_stage_extractor_critic",
};

/**
 * Exact TypeScript mirror of `DocumentAnalysisResult` returned by
 * `src/api.py` (`uvicorn src.api:app --port 8000`) on `model-engineering`.
 */
export interface FastApiQuoteSpan {
  char_start: number;
  char_end: number;
  utf16_start: number;
  utf16_end: number;
  match_type: "exact_raw" | "normalized_fallback" | "unverified";
}

export interface FastApiClauseRiskResult {
  document_id: string;
  clause_id: string;
  clause_index: number;
  heading: string | null;
  clause_text: string;
  is_risky: boolean;
  risk_categories: string[];
  evidence_quote: string;
  explanation_tr: string;
  safer_alternative_tr: string;
  severity: "none" | "low" | "medium" | "high";
  evidence_span: FastApiQuoteSpan | null;
  clause_char_start: number;
  clause_char_end: number;
  clause_utf16_start: number;
  clause_utf16_end: number;
  pages: number[];
  critic_verdict:
    | "confirmed"
    | "revised"
    | "rejected_false_positive"
    | "confirmed_safe"
    | null;
  critic_notes_tr: string;
  extractor_initial_risky: boolean | null;
}

export interface FastApiAnalysisMetrics {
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

export interface FastApiDocumentAnalysisResult {
  schema_version: string;
  document_id: string;
  source_name: string | null;
  method: string;
  model_name: string;
  perspective: string;
  total_clauses: number;
  risky_clause_count: number;
  clauses: FastApiClauseRiskResult[];
  warnings: string[];
  metrics: FastApiAnalysisMetrics;
  raw_text: string | null;
}

const BUNDLED_DEMO_IDS = new Set([
  "kira_01",
  "kira_02",
  "nda_01",
  "nda_02",
  "hizmet_01",
  "hizmet_02",
]);

export async function checkFastApiHealth(
  baseUrl: string,
  timeoutMs = 700
): Promise<{ reachable: boolean; service?: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${baseUrl.replace(/\/+$/, "")}/health`, {
      signal: controller.signal,
      cache: "no-store",
    });
    if (!res.ok) return { reachable: false };
    const data = (await res.json()) as { status?: string; service?: string };
    return {
      reachable: data.status === "ok",
      service: data.service,
    };
  } catch {
    return { reachable: false };
  } finally {
    clearTimeout(timer);
  }
}

function mapCriticVerdict(
  verdict: FastApiClauseRiskResult["critic_verdict"],
  isRisky: boolean
): ClauseRiskFinding["critic_status"] {
  if (verdict === "confirmed") return "confirmed";
  if (verdict === "revised") return "refined";
  if (verdict === "rejected_false_positive") return "rejected_false_positive";
  if (verdict === "confirmed_safe") return "passed_safe";
  return isRisky ? "confirmed" : "passed_safe";
}

/**
 * Converts a live FastAPI `DocumentAnalysisResult` (`src/api.py`) into the
 * ClauseGuard frontend `MethodRunResult` format while preserving exact offsets,
 * critic verdicts, token telemetry, and real latency.
 */
export function mapFastApiToMethod(
  raw: FastApiDocumentAnalysisResult,
  fallbackRawText: string,
  methodId: AnalysisMethodId = "C"
): MethodRunResult {
  const meta = METHODS_META[methodId];
  const sourceText = raw.raw_text || fallbackRawText;

  const findings: ClauseRiskFinding[] = raw.clauses.map((c) => {
    const validCategories = (c.risk_categories || []).filter(
      (cat): cat is RiskCategoryId => cat in RISK_TAXONOMY
    );

    const span = c.evidence_span;
    const evidenceVerified =
      !c.is_risky ||
      (span !== null &&
        (span.match_type === "exact_raw" ||
          span.match_type === "normalized_fallback"));

    const evidenceSpan =
      span && span.char_end > span.char_start
        ? {
            start: span.char_start,
            end: span.char_end,
            text:
              c.evidence_quote ||
              sliceByCodePoints(sourceText, span.char_start, span.char_end),
          }
        : c.is_risky && c.clause_char_end > c.clause_char_start
          ? {
              start: c.clause_char_start,
              end: c.clause_char_end,
              text:
                c.evidence_quote ||
                sliceByCodePoints(
                  sourceText,
                  c.clause_char_start,
                  c.clause_char_end
                ),
            }
          : null;

    const severity: ClauseRiskFinding["severity"] =
      c.severity === "high" || c.severity === "medium" || c.severity === "low"
        ? c.severity
        : c.is_risky
          ? "high"
          : "safe";

    const explanationTr =
      c.explanation_tr ||
      (c.is_risky
        ? "Bu madde incelenmesi gereken risk unsurları içermektedir."
        : "Hedef risk taksonomisi kapsamında risk tespit edilmedi.");

    const criticNote = c.critic_notes_tr || undefined;

    return {
      document_id: c.document_id || raw.document_id,
      clause_id: c.clause_id,
      is_risky: c.is_risky,
      risk_categories: c.is_risky ? validCategories : [],
      evidence_quote: c.evidence_quote || "",
      explanation_tr: explanationTr,
      safer_alternative_tr: c.is_risky ? c.safer_alternative_tr || "" : "",
      // Preserve live model output seamlessly in EN UI as well
      explanation_en: explanationTr,
      safer_alternative_en: c.is_risky ? c.safer_alternative_tr || "" : "",
      severity: c.is_risky ? severity : "safe",
      confidence:
        c.critic_verdict === "confirmed" ||
        c.critic_verdict === "rejected_false_positive"
          ? 0.96
          : c.critic_verdict === "revised"
            ? 0.92
            : 0.9,
      evidence_verified: evidenceVerified,
      evidence_span: evidenceSpan,
      critic_status: mapCriticVerdict(c.critic_verdict, c.is_risky),
      critic_note_tr: criticNote,
      critic_note_en: criticNote,
      extractor_initial_risky:
        typeof c.extractor_initial_risky === "boolean"
          ? c.extractor_initial_risky
          : undefined,
    };
  });

  const risky = findings.filter((f) => f.is_risky);
  const verifiedRisky = risky.filter((f) => f.evidence_verified).length;
  const riskScore = Math.min(
    98,
    risky.reduce(
      (acc, f) =>
        acc + (f.severity === "high" ? 28 : f.severity === "medium" ? 18 : 10),
      0
    )
  );
  const latencyMs = Math.max(1, Math.round(raw.metrics?.latency_ms ?? 0));
  const fpFiltered = raw.metrics?.false_positives_filtered ?? 0;

  return {
    method: methodId,
    name_tr: meta.name_tr,
    name_en: meta.name_en,
    short_tr: meta.short_tr,
    short_en: meta.short_en,
    description_tr: meta.description_tr,
    description_en: meta.description_en,
    mode: "external_backend",
    model_name: `${raw.model_name} (FastAPI src/api.py)`,
    latency_ms: latencyMs,
    prompt_tokens: raw.metrics?.prompt_tokens ?? 0,
    completion_tokens: raw.metrics?.completion_tokens ?? 0,
    estimated_cost_usd: Number((raw.metrics?.estimated_cost_usd ?? 0).toFixed(6)),
    risk_score: riskScore,
    risky_count: risky.length,
    safe_count: findings.length - risky.length,
    critic_rejected_count: fpFiltered,
    evidence_verification_rate:
      risky.length === 0 ? 100 : Math.round((verifiedRisky / risky.length) * 100),
    summary_tr: `Canlı FastAPI (${raw.model_name} · Yöntem ${methodId}): ${findings.length} maddeden ${risky.length} riskli madde tespit edildi${fpFiltered > 0 ? `, ${fpFiltered} yanlış pozitif elendi` : ""}.`,
    summary_en: `Live FastAPI (${raw.model_name} · Method ${methodId}): ${risky.length} risky clause(s) detected across ${findings.length} clauses${fpFiltered > 0 ? ` (${fpFiltered} false positive(s) filtered)` : ""}.`,
    stage_timings:
      methodId === "C"
        ? [
            {
              label_tr: `Aşama 1: Çıkarıcı (${raw.metrics?.extractor_calls ?? 0} çağrı)`,
              label_en: `Stage 1: Extractor (${raw.metrics?.extractor_calls ?? 0} calls)`,
              ms: Math.round(latencyMs * 0.55),
            },
            {
              label_tr: `Aşama 2: Eleştirmen (${raw.metrics?.critic_calls ?? 0} çağrı)`,
              label_en: `Stage 2: Critic (${raw.metrics?.critic_calls ?? 0} calls)`,
              ms: Math.max(1, latencyMs - Math.round(latencyMs * 0.55)),
            },
          ]
        : [
            {
              label_tr: `Model Çağrıları (${raw.metrics?.extractor_calls ?? 1} çağrı)`,
              label_en: `LLM Calls (${raw.metrics?.extractor_calls ?? 1} calls)`,
              ms: latencyMs,
            },
          ],
    findings,
  };
}

/**
 * Calls the ClauseGuard Python FastAPI bridge (`src/api.py`) for Method A, B, or C
 * using `/api/analyze-demo/{dataset_id}` or `/api/analyze-text`.
 */
export async function analyzeViaFastApi(
  baseUrl: string,
  doc: ProcessedDocument,
  perspective: string,
  methodId: AnalysisMethodId = "C"
): Promise<MethodRunResult> {
  const cleanBase = baseUrl.replace(/\/+$/, "");
  const apiMethod = METHOD_ID_TO_API_PARAM[methodId];
  const useDemoEndpoint =
    doc.dataset_id && BUNDLED_DEMO_IDS.has(doc.dataset_id);

  const url = useDemoEndpoint
    ? `${cleanBase}/api/analyze-demo/${encodeURIComponent(doc.dataset_id!)}?perspective=${encodeURIComponent(perspective)}&method=${encodeURIComponent(apiMethod)}`
    : `${cleanBase}/api/analyze-text`;

  const res = await fetch(url, {
    method: "POST",
    headers: useDemoEndpoint
      ? undefined
      : { "Content-Type": "application/json" },
    body: useDemoEndpoint
      ? undefined
      : JSON.stringify({
          text: doc.raw_text,
          perspective,
          source_name: doc.source_name,
          language: doc.language || "tr",
          method: apiMethod,
        }),
    cache: "no-store",
  });

  if (!res.ok) {
    let detail = `FastAPI error (${res.status})`;
    try {
      const errBody = (await res.json()) as { detail?: string };
      if (errBody.detail) detail = errBody.detail;
    } catch {
      // ignore non-json
    }
    throw new Error(detail);
  }

  const data = (await res.json()) as FastApiDocumentAnalysisResult;
  return mapFastApiToMethod(data, doc.raw_text, methodId);
}
