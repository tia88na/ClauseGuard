"use client";

import React, { useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Coins,
  Copy,
  Download,
  FileText,
  Flag,
  Printer,
  Search,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import type {
  AnalysisMethodId,
  AnalysisResponse,
  ClauseRiskFinding,
  Locale,
  ProcessedDocument,
} from "@/lib/types";
import { getCopy } from "@/lib/i18n";
import {
  cn,
  computeWordDiff,
  METHODS_META,
  RISK_TAXONOMY,
} from "@/lib/taxonomy";
import {
  AnimatedNumber,
  EASE_FRESH,
  RiskGauge,
  SPRING_SNAPPY,
} from "./ui/MotionPrimitives";

type CounselDisposition = "accepted" | "escalated" | "dismissed";

interface ClauseFindingsPanelProps {
  locale: Locale;
  document: ProcessedDocument;
  analysis: AnalysisResponse;
  activeMethod: AnalysisMethodId;
  onMethodChange: (m: AnalysisMethodId) => void;
  selectedClauseId: string | null;
  onSelectClause: (clauseId: string) => void;
}

export function ClauseFindingsPanel({
  locale,
  document,
  analysis,
  activeMethod,
  onMethodChange,
  selectedClauseId,
  onSelectClause,
}: ClauseFindingsPanelProps) {
  const t = getCopy(locale);
  const docIsTurkish = (document.language || "").toLowerCase().startsWith("tr");
  const methodRun = analysis.methods[activeMethod];
  const [filter, setFilter] = useState<"all" | "risky" | "safe" | "critic">(
    "all"
  );
  const effectiveFilter =
    filter === "critic" && methodRun.critic_rejected_count === 0
      ? "all"
      : filter;
  const [search, setSearch] = useState("");
  const [diffMode, setDiffMode] = useState<"redline" | "side" | "clean">(
    "redline"
  );
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [expandedCritic, setExpandedCritic] = useState<Record<string, boolean>>(
    {}
  );
  const [dispositions, setDispositions] = useState<
    Record<string, CounselDisposition>
  >({});

  const headingMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of document.clauses) {
      if (!map.has(c.clause_id)) {
        map.set(
          c.clause_id,
          c.raw_text.split("\n")[0]?.trim() || c.heading || c.clause_id
        );
      }
    }
    return map;
  }, [document]);

  const filteredFindings = useMemo(() => {
    return methodRun.findings.filter((f) => {
      if (effectiveFilter === "risky" && !f.is_risky) return false;
      if (effectiveFilter === "safe" && f.is_risky) return false;
      if (
        effectiveFilter === "critic" &&
        f.critic_status !== "rejected_false_positive"
      )
        return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        const heading = headingMap.get(f.clause_id)?.toLowerCase() ?? "";
        const hay = `${heading} ${f.clause_id} ${f.evidence_quote} ${f.explanation_en} ${f.explanation_tr} ${f.risk_categories.join(" ")}`.toLowerCase();
        return hay.includes(q);
      }
      return true;
    });
  }, [methodRun.findings, effectiveFilter, search, headingMap]);

  const resolvedRiskCount = useMemo(() => {
    return methodRun.findings.filter(
      (f) => f.is_risky && Boolean(dispositions[f.clause_id])
    ).length;
  }, [methodRun.findings, dispositions]);

  function copyText(id: string, text: string) {
    void navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
  }

  function toggleDisposition(clauseId: string, status: CounselDisposition) {
    setDispositions((prev) => {
      if (prev[clauseId] === status) {
        const next = { ...prev };
        delete next[clauseId];
        return next;
      }
      return { ...prev, [clauseId]: status };
    });
  }

  function handleExportJson() {
    const payload = {
      schema_version: document.schema_version,
      document_id: document.document_id,
      source_name: document.source_name,
      perspective: analysis.perspective,
      method: activeMethod,
      mode: methodRun.mode,
      model_name: methodRun.model_name,
      latency_ms: methodRun.latency_ms,
      estimated_cost_usd: methodRun.estimated_cost_usd,
      findings: methodRun.findings.map((f) => ({
        document_id: f.document_id,
        clause_id: f.clause_id,
        is_risky: f.is_risky,
        risk_categories: f.risk_categories,
        evidence_quote: f.evidence_quote,
        explanation:
          locale === "en"
            ? f.explanation_en || f.explanation_tr
            : f.explanation_tr || f.explanation_en,
        safer_alternative: docIsTurkish
          ? f.safer_alternative_tr || f.safer_alternative_en
          : f.safer_alternative_en || f.safer_alternative_tr,
        explanation_tr: f.explanation_tr,
        explanation_en: f.explanation_en,
        safer_alternative_tr: f.safer_alternative_tr,
        safer_alternative_en: f.safer_alternative_en,
        counsel_disposition: dispositions[f.clause_id] ?? "pending",
      })),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = window.document.createElement("a");
    a.href = url;
    a.download = `clauseguard_${document.dataset_id || document.document_id}_method_${activeMethod}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function handleExportMemo() {
    const lines = [
      `# ClauseGuard Executive Risk Audit Memorandum`,
      "",
      `- **Agreement:** ${document.source_name}`,
      `- **Document ID:** \`${document.document_id}\``,
      `- **Reviewing Party:** ${analysis.perspective}`,
      `- **Pipeline Architecture:** ${methodRun.name_en}`,
      `- **Risk Exposure:** ${methodRun.risk_score}/100 | **Flagged:** ${methodRun.risky_count}/${methodRun.findings.length}`,
      `- **Telemetry:** ${methodRun.latency_ms} ms | Est. Cost $${methodRun.estimated_cost_usd.toFixed(5)}`,
      "",
      "---",
      "",
    ];
    for (const f of methodRun.findings.filter((x) => x.is_risky)) {
      const h = headingMap.get(f.clause_id) || f.clause_id;
      const expText =
        locale === "en"
          ? f.explanation_en || f.explanation_tr
          : f.explanation_tr || f.explanation_en;
      const saferText = docIsTurkish
        ? f.safer_alternative_tr || f.safer_alternative_en
        : f.safer_alternative_en || f.safer_alternative_tr;
      lines.push(`## ${h} (\`${f.clause_id}\`)`);
      lines.push(
        `**Taxonomy:** ${f.risk_categories
          .map((c) => RISK_TAXONOMY[c]?.label_en ?? c)
          .join(", ")}`
      );
      lines.push(`> "${f.evidence_quote}"`);
      lines.push("");
      lines.push(`**Risk Analysis:** ${expText}`);
      lines.push("");
      lines.push(`**Counter-Proposal:** ${saferText}`);
      lines.push("");
    }
    const blob = new Blob([lines.join("\n")], { type: "text/markdown" });
    const url = URL.createObjectURL(blob);
    const a = window.document.createElement("a");
    a.href = url;
    a.download = `clauseguard_memo_${document.dataset_id || document.document_id}.md`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="surface-card flex flex-col rounded-2xl overflow-hidden lg:h-[780px]">
      {/* Method Selector + Export Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-5 py-3.5">
        <div className="inline-flex rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-1">
          {(["A", "B", "C"] as AnalysisMethodId[]).map((m) => {
            const active = activeMethod === m;
            const meta = METHODS_META[m];
            const run = analysis.methods[m];
            return (
              <button
                key={m}
                type="button"
                onClick={() => onMethodChange(m)}
                className={cn(
                  "relative flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer",
                  active
                    ? "text-[var(--text-primary)]"
                    : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                )}
              >
                {active && (
                  <motion.span
                    layoutId="auditMethodPillFresh"
                    transition={SPRING_SNAPPY}
                    className="absolute inset-0 rounded-lg bg-[var(--bg-surface)] shadow-[var(--shadow-xs)]"
                  />
                )}
                <span className="relative z-10 font-mono font-bold text-[var(--brand)]">
                  {m}
                </span>
                <span className="relative z-10 hidden sm:inline">
                  {locale === "en" ? meta.short_en : meta.short_tr}
                </span>
                <span className="relative z-10 rounded-full badge-risk px-1.5 py-0.2 font-mono text-[10px]">
                  {run.risky_count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5 no-print">
          <button
            type="button"
            onClick={handleExportJson}
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] transition cursor-pointer"
          >
            <Download className="h-3 w-3" />
            <span>JSON</span>
          </button>
          <button
            type="button"
            onClick={handleExportMemo}
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] transition cursor-pointer"
          >
            <FileText className="h-3 w-3" />
            <span>Memo</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] transition cursor-pointer"
          >
            <Printer className="h-3 w-3" />
            <span>PDF</span>
          </button>
        </div>
      </div>

      {/* Airy Executive Risk Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-12 items-center gap-4 border-b border-[var(--border-subtle)] bg-[var(--bg-muted-card)] px-5 py-4">
        <div className="sm:col-span-4 flex items-center gap-3.5">
          <RiskGauge
            score={methodRun.risk_score}
            label={locale === "en" ? "EXPOSURE" : "RİSK"}
            size={86}
          />
          <div className="min-w-0 space-y-1">
            <span
              className={cn(
                "inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold",
                methodRun.mode === "live_llm" ||
                  methodRun.mode === "external_backend"
                  ? "badge-safe"
                  : "badge-brand"
              )}
            >
              {methodRun.mode === "external_backend"
                ? "FastAPI Live"
                : methodRun.mode === "live_llm"
                  ? "Live LLM"
                  : "Simulation"}
            </span>
            <p className="text-xs leading-snug text-[var(--text-secondary)]">
              {locale === "en" ? methodRun.summary_en : methodRun.summary_tr}
            </p>
          </div>
        </div>

        <div className="sm:col-span-8 space-y-2.5">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2 min-w-0">
              <div className="text-[10.5px] font-medium text-[var(--text-muted)]">
                Flagged
              </div>
              <div className="mt-0.5 font-mono text-sm xl:text-[15px] font-bold text-[var(--risk-solid)] truncate">
                <AnimatedNumber value={methodRun.risky_count} />
                <span className="text-xs font-normal text-[var(--text-muted)]">
                  /{methodRun.findings.length}
                </span>
              </div>
            </div>
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2 min-w-0">
              <div className="text-[10.5px] font-medium text-[var(--text-muted)]">
                Grounded
              </div>
              <div className="mt-0.5 font-mono text-sm xl:text-[15px] font-bold text-[var(--safe-solid)] truncate">
                <AnimatedNumber
                  value={methodRun.evidence_verification_rate}
                  suffix="%"
                />
              </div>
            </div>
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2 min-w-0">
              <div className="flex items-center gap-1 text-[10.5px] font-medium text-[var(--text-muted)]">
                <Clock className="h-3 w-3 shrink-0" />
                Latency
              </div>
              <div className="mt-0.5 font-mono text-sm xl:text-[15px] font-bold text-[var(--text-primary)] truncate">
                <AnimatedNumber
                  value={methodRun.latency_ms / 1000}
                  decimals={2}
                  suffix="s"
                />
              </div>
            </div>
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2 min-w-0">
              <div className="flex items-center gap-1 text-[10.5px] font-medium text-[var(--text-muted)]">
                <Coins className="h-3 w-3 shrink-0" />
                Cost
              </div>
              <div className="mt-0.5 font-mono text-[13px] xl:text-sm font-bold text-[var(--brand)] truncate">
                <AnimatedNumber
                  value={methodRun.estimated_cost_usd}
                  decimals={5}
                  prefix="$"
                />
              </div>
            </div>
          </div>

          {methodRun.risky_count > 0 && (
            <div className="flex items-center gap-2.5">
              <span className="text-[11px] font-semibold text-[var(--text-muted)] whitespace-nowrap">
                {t.studio.resolutionLabel}
              </span>
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                <motion.div
                  className="h-full rounded-full bg-[var(--safe-solid)]"
                  animate={{
                    width: `${Math.round((resolvedRiskCount / methodRun.risky_count) * 100)}%`,
                  }}
                  transition={{ duration: 0.35, ease: EASE_FRESH }}
                />
              </div>
              <span className="font-mono text-[11px] font-semibold text-[var(--text-secondary)]">
                {resolvedRiskCount}/{methodRun.risky_count}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Filters & Search */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-5 py-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: "all" as const, label: t.studio.allFilter, count: methodRun.findings.length },
            { id: "risky" as const, label: t.studio.riskyFilter, count: methodRun.risky_count },
            { id: "safe" as const, label: t.studio.safeFilter, count: methodRun.safe_count },
            ...(methodRun.critic_rejected_count > 0
              ? [
                  {
                    id: "critic" as const,
                    label: t.studio.criticFilter,
                    count: methodRun.critic_rejected_count,
                  },
                ]
              : []),
          ].map((f) => {
            const isActive = effectiveFilter === f.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id)}
                className={cn(
                  "relative inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11.5px] font-semibold transition-colors cursor-pointer",
                  isActive
                    ? "text-[var(--brand-ink)]"
                    : "text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                )}
              >
                {isActive && (
                  <motion.span
                    layoutId="findingsFilterPill"
                    transition={SPRING_SNAPPY}
                    className="absolute inset-0 rounded-lg badge-brand"
                  />
                )}
                <span className="relative z-10">{f.label}</span>
                <span className="relative z-10 font-mono text-[10.5px] opacity-80">
                  {f.count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={locale === "en" ? "Filter clauses…" : "Madde ara…"}
            className="w-40 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-input)] py-1 pl-8 pr-2.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--brand)] focus:outline-none"
          />
        </div>
      </div>

      {/* Clause Audit Cards */}
      <div className="flex-1 overflow-y-auto p-5 space-y-3.5">
        <AnimatePresence mode="popLayout">
          {filteredFindings.map((finding, idx) => (
            <ClauseAuditCard
              key={`${activeMethod}-${finding.clause_id}`}
              index={idx}
              locale={locale}
              docIsTurkish={docIsTurkish}
              finding={finding}
              title={headingMap.get(finding.clause_id) || finding.clause_id}
              selected={selectedClauseId === finding.clause_id}
              diffMode={diffMode}
              onDiffModeChange={setDiffMode}
              onSelect={() => onSelectClause(finding.clause_id)}
              copied={copiedId === finding.clause_id}
              onCopy={(text) => copyText(finding.clause_id, text)}
              criticOpen={Boolean(expandedCritic[finding.clause_id])}
              onToggleCritic={() =>
                setExpandedCritic((prev) => ({
                  ...prev,
                  [finding.clause_id]: !prev[finding.clause_id],
                }))
              }
              disposition={dispositions[finding.clause_id]}
              onDisposition={(status) =>
                toggleDisposition(finding.clause_id, status)
              }
            />
          ))}
        </AnimatePresence>

        {filteredFindings.length === 0 && (
          <div className="rounded-xl border border-dashed border-[var(--border-strong)] p-10 text-center text-xs text-[var(--text-muted)]">
            No clauses match the selected filter.
          </div>
        )}
      </div>

      <div className="border-t border-[var(--border-subtle)] bg-[var(--bg-muted-card)] px-5 py-2.5 text-[11px] text-[var(--text-muted)]">
        {t.studio.disclaimer}
      </div>
    </div>
  );
}

interface ClauseAuditCardProps {
  index: number;
  locale: Locale;
  docIsTurkish: boolean;
  finding: ClauseRiskFinding;
  title: string;
  selected: boolean;
  diffMode: "redline" | "side" | "clean";
  onDiffModeChange: (m: "redline" | "side" | "clean") => void;
  onSelect: () => void;
  copied: boolean;
  onCopy: (text: string) => void;
  criticOpen: boolean;
  onToggleCritic: () => void;
  disposition?: CounselDisposition;
  onDisposition: (d: CounselDisposition) => void;
}

function ClauseAuditCard({
  index,
  locale,
  docIsTurkish,
  finding,
  title,
  selected,
  diffMode,
  onDiffModeChange,
  onSelect,
  copied,
  onCopy,
  criticOpen,
  onToggleCritic,
  disposition,
  onDisposition,
}: ClauseAuditCardProps) {
  const t = getCopy(locale);
  // App UI, explanations, and Critic logs follow the active UI locale (default EN),
  // while the editable Counter-Proposal Redline clause always matches the source
  // contract's own language (TR for Turkish agreements, EN for English agreements).
  const explanation =
    locale === "en"
      ? finding.explanation_en || finding.explanation_tr
      : finding.explanation_tr || finding.explanation_en;
  const safer = docIsTurkish
    ? finding.safer_alternative_tr || finding.safer_alternative_en
    : finding.safer_alternative_en || finding.safer_alternative_tr;
  const criticNote =
    locale === "en"
      ? finding.critic_note_en || finding.critic_note_tr
      : finding.critic_note_tr || finding.critic_note_en;

  const isCriticCleared = finding.critic_status === "rejected_false_positive";

  const diffTokens = useMemo(() => {
    if (!finding.is_risky || !finding.evidence_quote || !safer) return [];
    return computeWordDiff(finding.evidence_quote, safer);
  }, [finding.is_risky, finding.evidence_quote, safer]);

  return (
    <motion.article
      layout
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.98 }}
      transition={{
        duration: 0.22,
        delay: Math.min(index * 0.025, 0.18),
        ease: EASE_FRESH,
      }}
      onClick={onSelect}
      className={cn(
        "rounded-2xl border border-l-4 p-4 sm:p-5 transition-all cursor-pointer bg-[var(--bg-surface)]",
        finding.is_risky
          ? "border-[var(--border-subtle)] border-l-[var(--risk-solid)]"
          : isCriticCleared
            ? "border-[var(--border-subtle)] border-l-[var(--critic-solid)]"
            : "border-[var(--border-subtle)] border-l-[var(--safe-solid)]",
        selected
          ? "ring-2 ring-[var(--brand)]/35 border-[var(--brand)] shadow-[var(--shadow-card)]"
          : "hover:border-[var(--border-strong)] shadow-[var(--shadow-xs)]"
      )}
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-start gap-2.5 min-w-0">
          <div
            className={cn(
              "mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg",
              finding.is_risky
                ? "badge-risk"
                : isCriticCleared
                  ? "badge-critic"
                  : "badge-safe"
            )}
          >
            {finding.is_risky ? (
              <ShieldAlert className="h-4 w-4" />
            ) : (
              <ShieldCheck className="h-4 w-4" />
            )}
          </div>
          <div className="min-w-0">
            <h3 className="text-[13.5px] font-bold text-[var(--text-primary)] leading-snug">
              {title}
            </h3>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              {finding.risk_categories.map((catId) => {
                const cat = RISK_TAXONOMY[catId];
                if (!cat) return null;
                return (
                  <span
                    key={catId}
                    className={cn(
                      "rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold",
                      cat.badgeBg
                    )}
                  >
                    {locale === "en" ? cat.label_en : cat.label_tr}
                  </span>
                );
              })}
              {isCriticCleared && (
                <span className="rounded-full badge-critic px-2.5 py-0.5 text-[10.5px] font-semibold">
                  {t.studio.criticFilter}
                </span>
              )}
              {disposition && (
                <span
                  className={cn(
                    "rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide",
                    disposition === "accepted"
                      ? "badge-safe"
                      : disposition === "escalated"
                        ? "badge-warn"
                        : "badge-neutral"
                  )}
                >
                  {disposition}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {finding.is_risky && (
            <span
              className={cn(
                "rounded-md px-2 py-0.5 font-mono text-[10px] font-bold uppercase",
                finding.severity === "high" ? "badge-risk" : "badge-warn"
              )}
            >
              {finding.severity}
            </span>
          )}
          <span className="font-mono text-[11px] font-semibold text-[var(--text-muted)]">
            {Math.round(finding.confidence * 100)}%
          </span>
        </div>
      </div>

      {/* Explanation */}
      <p className="mt-3 text-[13px] leading-relaxed text-[var(--text-secondary)]">
        {explanation}
      </p>

      {/* Verbatim Quote */}
      {finding.evidence_quote && (
        <div className="mt-3 rounded-xl surface-inset p-3.5">
          <div className="mb-1 flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <span
              className={cn(
                "inline-flex items-center gap-1 font-semibold",
                finding.evidence_verified
                  ? "text-[var(--safe-ink)]"
                  : "text-[var(--warn-ink)]"
              )}
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              {finding.evidence_verified
                ? t.studio.verifiedQuote
                : t.studio.unverifiedQuote}
            </span>
            {finding.evidence_span && (
              <span className="font-mono text-[10.5px] text-[var(--text-muted)]">
                raw_text[{finding.evidence_span.start}:{finding.evidence_span.end}]
              </span>
            )}
          </div>
          <p className="text-xs italic leading-relaxed text-[var(--text-primary)]">
            &ldquo;{finding.evidence_quote}&rdquo;
          </p>
        </div>
      )}

      {/* Counter-Proposal Redline Box */}
      {finding.is_risky && safer && (
        <div
          className="mt-3.5 rounded-xl border border-[var(--safe-border)] bg-[var(--safe-soft)] p-4"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-[var(--safe-ink)]">
                {t.studio.counterProposal}
              </span>
              <span className="rounded-md bg-[var(--bg-surface)] border border-[var(--safe-border)] px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-[var(--safe-ink)]">
                {docIsTurkish ? "TR Clause" : "EN Clause"}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <div className="inline-flex rounded-lg border border-[var(--safe-border)] bg-[var(--bg-surface)] p-0.5 text-[10.5px]">
                {(
                  [
                    { id: "redline", label: t.studio.redlineTab },
                    { id: "side", label: t.studio.sideBySideTab },
                    { id: "clean", label: t.studio.cleanTab },
                  ] as const
                ).map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => onDiffModeChange(mode.id)}
                    className={cn(
                      "rounded-md px-2 py-0.5 font-semibold transition cursor-pointer",
                      diffMode === mode.id
                        ? "bg-[var(--safe-soft)] text-[var(--safe-ink)]"
                        : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    )}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => onCopy(safer)}
                className="inline-flex items-center gap-1 rounded-lg bg-[var(--bg-surface)] border border-[var(--safe-border)] px-2.5 py-1 text-[11px] font-semibold text-[var(--safe-ink)] hover:brightness-95 transition cursor-pointer"
              >
                {copied ? (
                  <>
                    <Check className="h-3 w-3" />
                    <span>{t.studio.copied}</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" />
                    <span>{t.studio.copyClause}</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {diffMode === "clean" && (
            <p className="text-[13px] leading-relaxed text-[var(--text-primary)]">
              {safer}
            </p>
          )}

          {diffMode === "redline" && (
            <p className="text-[13px] leading-relaxed">
              {diffTokens.map((tok, i) => {
                if (tok.type === "delete") {
                  return (
                    <del key={i} className="redline-del rounded px-0.5">
                      {tok.value}
                    </del>
                  );
                }
                if (tok.type === "insert") {
                  return (
                    <ins key={i} className="redline-ins rounded px-0.5">
                      {tok.value}
                    </ins>
                  );
                }
                return (
                  <span key={i} className="text-[var(--text-secondary)]">
                    {tok.value}
                  </span>
                );
              })}
            </p>
          )}

          {diffMode === "side" && (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 text-xs leading-relaxed">
              <div className="rounded-lg badge-risk p-3">
                <div className="mb-1 font-mono text-[10px] font-bold uppercase tracking-wider">
                  Original
                </div>
                {finding.evidence_quote}
              </div>
              <div className="rounded-lg bg-[var(--bg-surface)] border border-[var(--safe-border)] p-3 text-[var(--text-primary)]">
                <div className="mb-1 font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--safe-ink)]">
                  Counter-Proposal
                </div>
                {safer}
              </div>
            </div>
          )}

          {/* Counsel Actions */}
          <div className="mt-3.5 flex flex-wrap items-center gap-2 border-t border-[var(--safe-border)] pt-3 no-print">
            <button
              type="button"
              onClick={() => onDisposition("accepted")}
              className={cn(
                "inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer",
                disposition === "accepted"
                  ? "bg-[var(--safe-solid)] border-[var(--safe-solid)] text-white"
                  : "bg-[var(--bg-surface)] border-[var(--border-strong)] text-[var(--text-primary)] hover:border-[var(--safe-solid)]"
              )}
            >
              <Check className="h-3 w-3" />
              {t.studio.acceptAction}
            </button>
            <button
              type="button"
              onClick={() => onDisposition("escalated")}
              className={cn(
                "inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer",
                disposition === "escalated"
                  ? "bg-[var(--warn-solid)] border-[var(--warn-solid)] text-white"
                  : "bg-[var(--bg-surface)] border-[var(--border-strong)] text-[var(--text-primary)] hover:border-[var(--warn-solid)]"
              )}
            >
              <Flag className="h-3 w-3" />
              {t.studio.flagAction}
            </button>
            <button
              type="button"
              onClick={() => onDisposition("dismissed")}
              className={cn(
                "inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer",
                disposition === "dismissed"
                  ? "badge-neutral"
                  : "bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              )}
            >
              <XCircle className="h-3 w-3" />
              {t.studio.dismissAction}
            </button>
          </div>
        </div>
      )}

      {/* Critic Verification Trace */}
      {criticNote && (
        <div
          className="mt-3"
          onClick={(e) => {
            e.stopPropagation();
            onToggleCritic();
          }}
        >
          <button
            type="button"
            className="flex w-full items-center justify-between rounded-xl badge-critic px-3.5 py-2 text-[11.5px] font-semibold transition hover:brightness-95 cursor-pointer"
          >
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5" />
              {t.studio.criticTrace}
            </span>
            <ChevronDown
              className={cn(
                "h-3.5 w-3.5 transition-transform duration-150",
                (criticOpen || isCriticCleared) && "rotate-180"
              )}
            />
          </button>
          <AnimatePresence>
            {(criticOpen || isCriticCleared) && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                className="overflow-hidden"
              >
                <div className="mt-1.5 rounded-xl surface-inset px-3.5 py-2.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                  {criticNote}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}
    </motion.article>
  );
}
