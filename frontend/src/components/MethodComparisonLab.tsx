"use client";

import React, { useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle,
  ArrowUpRight,
  Award,
  BarChart3,
  BookOpen,
  CheckCircle2,
  Clock,
  Coins,
  Cpu,
  Gauge,
  ShieldAlert,
  ShieldCheck,
  Users,
} from "lucide-react";
import type {
  AnalysisMethodId,
  AnalysisResponse,
  Locale,
  ProcessedDocument,
  RepoMeasuredBenchmarks,
} from "@/lib/types";
import { getCopy } from "@/lib/i18n";
import {
  cn,
  DEMO_MATTER_LABELS,
  METHODS_META,
  RISK_TAXONOMY,
} from "@/lib/taxonomy";
import {
  AnimatedNumber,
  EASE_FRESH,
  FreshCard,
  LiveStatusDot,
  SPRING_SNAPPY,
  StaggerContainer,
  StaggerItem,
} from "./ui/MotionPrimitives";

interface MethodComparisonLabProps {
  locale: Locale;
  document: ProcessedDocument;
  analysis: AnalysisResponse;
  benchmarks: RepoMeasuredBenchmarks | null;
  onInspectInStudio: (method: AnalysisMethodId, clauseId?: string) => void;
}

export function MethodComparisonLab({
  locale,
  document,
  analysis,
  benchmarks,
  onInspectInStudio,
}: MethodComparisonLabProps) {
  const t = getCopy(locale);
  const methods: AnalysisMethodId[] = ["A", "B", "C"];
  const [benchTab, setBenchTab] = useState<"turkish" | "cuad" | "human">(
    "turkish"
  );

  const matterMeta = document.dataset_id
    ? DEMO_MATTER_LABELS[document.dataset_id]
    : undefined;

  const maxLatency = Math.max(
    ...methods.map((m) => analysis.methods[m].latency_ms),
    1
  );
  const maxTokens = Math.max(
    ...methods.map(
      (m) =>
        analysis.methods[m].prompt_tokens +
        analysis.methods[m].completion_tokens
    ),
    1
  );
  const maxCost = Math.max(
    ...methods.map((m) => analysis.methods[m].estimated_cost_usd),
    0.00001
  );

  const matrixRows = useMemo(() => {
    const mapA = new Map(
      analysis.methods.A.findings.map((f) => [f.clause_id, f])
    );
    const mapB = new Map(
      analysis.methods.B.findings.map((f) => [f.clause_id, f])
    );
    const mapC = new Map(
      analysis.methods.C.findings.map((f) => [f.clause_id, f])
    );

    const seen = new Set<string>();
    const rows: Array<{
      clauseId: string;
      title: string;
      a: ReturnType<typeof mapA.get>;
      b: ReturnType<typeof mapB.get>;
      c: ReturnType<typeof mapC.get>;
      diverges: boolean;
    }> = [];

    for (const chunk of document.clauses) {
      if (chunk.kind === "preamble" || seen.has(chunk.clause_id)) continue;
      seen.add(chunk.clause_id);
      const a = mapA.get(chunk.clause_id);
      const b = mapB.get(chunk.clause_id);
      const c = mapC.get(chunk.clause_id);
      const flags = [a?.is_risky, b?.is_risky, c?.is_risky];
      rows.push({
        clauseId: chunk.clause_id,
        title: chunk.raw_text.split("\n")[0]?.trim() || chunk.clause_id,
        a,
        b,
        c,
        diverges: new Set(flags).size > 1,
      });
    }
    return rows;
  }, [document, analysis]);

  const divergenceCount = matrixRows.filter((r) => r.diverges).length;
  const isLive =
    analysis.mode === "live_llm" || analysis.mode === "external_backend";

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full badge-brand px-3 py-1 text-[11px] font-semibold">
            <BarChart3 className="h-3.5 w-3.5" />
            {t.compare.overline}
          </span>
          <h1 className="mt-2.5 font-display text-3xl font-extrabold tracking-tight text-[var(--text-primary)]">
            {t.compare.title}
          </h1>
          <p className="mt-1.5 max-w-3xl text-sm text-[var(--text-secondary)]">
            {t.compare.subtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-xl badge-neutral px-3.5 py-1.5 text-xs font-semibold">
            {matterMeta?.title_en || document.source_name}
          </span>
          <span
            className={cn(
              "inline-flex items-center gap-2 rounded-xl px-3.5 py-1.5 text-xs font-semibold",
              isLive ? "badge-safe" : "badge-brand"
            )}
          >
            <LiveStatusDot tone={isLive ? "safe" : "brand"} pulse={isLive} />
            {analysis.mode === "external_backend"
              ? `FastAPI Live · ${analysis.model_name}`
              : analysis.mode === "live_llm"
                ? `Live LLM · ${analysis.model_name}`
                : `Simulation · ${analysis.model_name}`}
          </span>
        </div>
      </div>

      {/* Three Pipeline Cards (Active Contract Run) */}
      <StaggerContainer
        delay={0.03}
        stagger={0.06}
        className="grid grid-cols-1 gap-5 lg:grid-cols-3"
      >
        {methods.map((m) => {
          const run = analysis.methods[m];
          const meta = METHODS_META[m];
          const isRec = m === "C";
          const costPer1k = run.estimated_cost_usd * 1000;
          return (
            <StaggerItem key={m}>
              <FreshCard
                hoverLift
                spotlight
                className={cn(
                  "h-full p-6 border-t-4",
                  m === "A"
                    ? "border-t-emerald-500"
                    : m === "B"
                      ? "border-t-indigo-500"
                      : "border-t-[var(--brand)] ring-1 ring-[var(--brand)]/20"
                )}
              >
                <div className="flex h-full flex-col justify-between">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2.5">
                          <span
                            className={cn(
                              "flex h-7 w-7 items-center justify-center rounded-lg font-mono text-xs font-bold",
                              isRec
                                ? "bg-[var(--brand)] text-white"
                                : "badge-neutral"
                            )}
                          >
                            {m}
                          </span>
                          <h3 className="font-display text-base font-bold text-[var(--text-primary)]">
                            {locale === "en" ? meta.short_en : meta.short_tr}
                          </h3>
                        </div>
                        <p className="mt-1 text-xs font-medium text-[var(--text-muted)]">
                          {locale === "en" ? meta.tagline_en : meta.tagline_tr}
                        </p>
                      </div>
                      <span
                        className={cn(
                          "rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold",
                          isRec ? "badge-brand" : "badge-neutral"
                        )}
                      >
                        {meta.badge}
                      </span>
                    </div>

                    <p className="mt-3 text-xs leading-relaxed text-[var(--text-secondary)]">
                      {locale === "en" ? meta.description_en : meta.description_tr}
                    </p>

                    {/* Metrics Grid */}
                    <div className="mt-4 grid grid-cols-2 gap-2.5">
                      <div className="surface-inset rounded-xl p-3">
                        <div className="text-[11px] font-medium text-[var(--text-muted)]">
                          Flagged Risks
                        </div>
                        <div className="mt-0.5 font-mono text-xl font-bold text-[var(--risk-solid)]">
                          <AnimatedNumber value={run.risky_count} />
                          <span className="text-xs font-normal text-[var(--text-muted)]">
                            /{run.findings.length}
                          </span>
                        </div>
                      </div>
                      <div className="surface-inset rounded-xl p-3">
                        <div className="text-[11px] font-medium text-[var(--text-muted)]">
                          Critic Cleared
                        </div>
                        <div className="mt-0.5 font-mono text-xl font-bold text-[var(--critic-solid)]">
                          <AnimatedNumber value={run.critic_rejected_count} />
                        </div>
                      </div>
                      <div className="surface-inset rounded-xl p-3">
                        <div className="flex items-center gap-1 text-[11px] font-medium text-[var(--text-muted)]">
                          <Clock className="h-3 w-3" />
                          Latency
                        </div>
                        <div className="mt-0.5 font-mono text-sm font-bold text-[var(--text-primary)]">
                          <AnimatedNumber value={run.latency_ms} suffix=" ms" />
                        </div>
                      </div>
                      <div className="surface-inset rounded-xl p-3">
                        <div className="flex items-center gap-1 text-[11px] font-medium text-[var(--text-muted)]">
                          <Coins className="h-3 w-3" />
                          Per 1k Docs
                        </div>
                        <div className="mt-0.5 font-mono text-sm font-bold text-[var(--brand)]">
                          <AnimatedNumber
                            value={costPer1k}
                            decimals={2}
                            prefix="$"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Stage Timings */}
                    <div className="mt-4 space-y-2">
                      <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                        Stage Latency Breakdown
                      </div>
                      {run.stage_timings.map((st, sIdx) => {
                        const pct = Math.max(
                          8,
                          Math.round((st.ms / Math.max(1, run.latency_ms)) * 100)
                        );
                        return (
                          <div key={sIdx} className="space-y-1">
                            <div className="flex items-center justify-between text-[11.5px]">
                              <span className="truncate text-[var(--text-secondary)]">
                                {locale === "en" ? st.label_en : st.label_tr}
                              </span>
                              <span className="font-mono text-[10.5px] text-[var(--text-muted)]">
                                {st.ms}ms
                              </span>
                            </div>
                            <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                              <motion.div
                                initial={{ width: 0 }}
                                animate={{ width: `${pct}%` }}
                                transition={{
                                  duration: 0.65,
                                  delay: 0.1 + sIdx * 0.06,
                                  ease: EASE_FRESH,
                                }}
                                className={cn(
                                  "h-full rounded-full",
                                  isRec
                                    ? "bg-[var(--brand)]"
                                    : m === "B"
                                      ? "bg-indigo-500"
                                      : "bg-emerald-500"
                                )}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onInspectInStudio(m)}
                    className="mt-5 flex w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-muted-card)] py-2.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--brand)] hover:text-[var(--brand)] transition cursor-pointer"
                  >
                    <span>
                      {locale === "en"
                        ? `Inspect Method ${m} in Studio`
                        : `Yöntem ${m} Bulgularını Stüdyoda İncele`}
                    </span>
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </FreshCard>
            </StaggerItem>
          );
        })}
      </StaggerContainer>

      {/* Published Measured Evaluation Results from `results/` */}
      {benchmarks && (
        <div className="surface-elevated rounded-2xl overflow-hidden">
          <div className="flex flex-col gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-muted-card)] px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full badge-safe px-2.5 py-0.5 text-[10.5px] font-bold">
                  <Award className="h-3 w-3" />
                  Measured · results/*.csv
                </span>
                <span className="font-mono text-[11px] text-[var(--text-muted)]">
                  gemini-3.5-flash-lite · $0.30/$2.50 per 1M tok
                </span>
              </div>
              <h2 className="mt-1.5 font-display text-lg font-bold text-[var(--text-primary)]">
                {locale === "en"
                  ? "Published Evaluation Benchmarks (Verified Live Runs)"
                  : "Ölçülmüş Değerlendirme Sonuçları (Doğrulanmış Canlı Koşumlar)"}
              </h2>
            </div>

            {/* Sub-Tab Selector */}
            <div className="inline-flex rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-1 self-start sm:self-auto">
              {[
                {
                  id: "turkish" as const,
                  label:
                    locale === "en"
                      ? "Turkish Test (6)"
                      : "Türkçe Test (6)",
                  icon: Gauge,
                },
                {
                  id: "cuad" as const,
                  label: "CUAD (20)",
                  icon: BookOpen,
                },
                {
                  id: "human" as const,
                  label:
                    locale === "en"
                      ? "Human vs. AI"
                      : "İnsan vs. Sistem",
                  icon: Users,
                },
              ].map((tab) => {
                const Icon = tab.icon;
                const active = benchTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setBenchTab(tab.id)}
                    className={cn(
                      "relative inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer",
                      active
                        ? "text-[var(--text-primary)]"
                        : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    )}
                  >
                    {active && (
                      <motion.span
                        layoutId="measuredBenchTabPill"
                        transition={SPRING_SNAPPY}
                        className="absolute inset-0 rounded-lg bg-[var(--bg-surface)] shadow-[var(--shadow-xs)]"
                      />
                    )}
                    <Icon className="relative z-10 h-3.5 w-3.5 text-[var(--brand)]" />
                    <span className="relative z-10">{tab.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="p-6">
            <AnimatePresence mode="wait">
              {benchTab === "turkish" && (
                <motion.div
                  key="bench-turkish"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.22, ease: EASE_FRESH }}
                  className="space-y-4"
                >
                  <p className="text-xs text-[var(--text-secondary)]">
                    {locale === "en"
                      ? "Final Turkish contract set — 6 held-out contracts, 56 clauses, 19 planted risks (`results/summary.csv`). On this set, Method A achieved the highest F1 (0.973) with zero false positives at half the cost of Method C."
                      : "Nihai Türkçe sözleşme seti — 6 sözleşme, 56 madde, 19 eklenmiş risk (`results/summary.csv`). Bu sette Yöntem A sıfır yanlış pozitif ve 0.973 F1 ile en yüksek skoru Yöntem C maliyetinin yarısına elde etti."}
                  </p>
                  <div className="overflow-x-auto rounded-xl border border-[var(--border-subtle)]">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-muted-card)] text-[10.5px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                          <th className="px-4 py-3">Method</th>
                          <th className="px-4 py-3">Precision</th>
                          <th className="px-4 py-3">Recall</th>
                          <th className="px-4 py-3">F1 Score</th>
                          <th className="px-4 py-3">FPR</th>
                          <th className="px-4 py-3">Avg Latency</th>
                          <th className="px-4 py-3">Cost / Contract</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border-subtle)]">
                        {benchmarks.turkish_methods.map((row) => {
                          const isTop = row.method_id === "A";
                          return (
                            <tr
                              key={row.method}
                              className={cn(
                                "transition-colors hover:bg-[var(--bg-muted-card)]",
                                isTop && "bg-[var(--safe-soft)]/50"
                              )}
                            >
                              <td className="px-4 py-3 font-semibold text-[var(--text-primary)]">
                                <div className="flex items-center gap-2">
                                  <span
                                    className={cn(
                                      "flex h-6 w-6 items-center justify-center rounded-md font-mono text-[11px] font-bold",
                                      isTop
                                        ? "bg-[var(--safe-solid)] text-white"
                                        : "badge-neutral"
                                    )}
                                  >
                                    {row.method_id}
                                  </span>
                                  <span>
                                    {locale === "en"
                                      ? METHODS_META[row.method_id].short_en
                                      : METHODS_META[row.method_id].short_tr}
                                  </span>
                                  {isTop && (
                                    <span className="rounded-full badge-safe px-2 py-0.5 text-[10px] font-bold">
                                      Best F1
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="px-4 py-3 font-mono font-semibold text-[var(--text-primary)]">
                                {row.precision.toFixed(3)}
                              </td>
                              <td className="px-4 py-3 font-mono font-semibold text-[var(--text-primary)]">
                                {row.recall.toFixed(3)}
                              </td>
                              <td className="px-4 py-3">
                                <div className="flex items-center gap-2.5">
                                  <span className="font-mono font-bold text-[var(--brand)]">
                                    {row.f1.toFixed(3)}
                                  </span>
                                  <div className="hidden sm:block h-2 w-24 overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                                    <motion.div
                                      initial={{ width: 0 }}
                                      animate={{
                                        width: `${Math.round(row.f1 * 100)}%`,
                                      }}
                                      transition={{
                                        duration: 0.7,
                                        ease: EASE_FRESH,
                                      }}
                                      className={cn(
                                        "h-full rounded-full",
                                        isTop
                                          ? "bg-[var(--safe-solid)]"
                                          : "bg-[var(--brand)]"
                                      )}
                                    />
                                  </div>
                                </div>
                              </td>
                              <td className="px-4 py-3 font-mono text-[var(--text-secondary)]">
                                {row.false_positive_rate.toFixed(3)}
                              </td>
                              <td className="px-4 py-3 font-mono text-[var(--text-secondary)]">
                                {row.avg_latency_s.toFixed(2)} s
                              </td>
                              <td className="px-4 py-3 font-mono font-semibold text-[var(--text-primary)]">
                                ${row.avg_cost_usd.toFixed(4)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </motion.div>
              )}

              {benchTab === "cuad" && benchmarks.cuad_summary && (
                <motion.div
                  key="bench-cuad"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.22, ease: EASE_FRESH }}
                  className="space-y-5"
                >
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                    {[
                      {
                        label: "Evaluated",
                        val: `${benchmarks.cuad_summary.contracts_ok}/${benchmarks.cuad_summary.contracts_ok + benchmarks.cuad_summary.contracts_failed}`,
                      },
                      {
                        label: "Precision",
                        val: benchmarks.cuad_summary.precision.toFixed(3),
                      },
                      {
                        label: "Recall",
                        val: benchmarks.cuad_summary.recall.toFixed(3),
                      },
                      {
                        label: "F1 Score",
                        val: benchmarks.cuad_summary.f1.toFixed(3),
                      },
                      {
                        label: "Evidence Overlap",
                        val: `${Math.round(benchmarks.cuad_summary.evidence_overlap_rate * 100)}%`,
                      },
                      {
                        label: "Avg Cost",
                        val: `$${benchmarks.cuad_summary.avg_cost_usd.toFixed(4)}`,
                      },
                    ].map((stat) => (
                      <div
                        key={stat.label}
                        className="surface-inset rounded-xl p-3"
                      >
                        <div className="text-[10.5px] font-medium text-[var(--text-muted)]">
                          {stat.label}
                        </div>
                        <div className="mt-1 font-mono text-base font-bold text-[var(--text-primary)]">
                          {stat.val}
                        </div>
                      </div>
                    ))}
                  </div>

                  {benchmarks.cuad_categories.length > 0 && (
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                      {benchmarks.cuad_categories.map((cat, idx) => (
                        <div
                          key={cat.category}
                          className="surface-inset rounded-xl p-3.5 space-y-2"
                        >
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-semibold text-[var(--text-primary)]">
                              {cat.category}
                            </span>
                            <span className="font-mono font-bold text-[var(--brand)]">
                              F1 {cat.f1.toFixed(3)}
                            </span>
                          </div>
                          <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                            <motion.div
                              initial={{ width: 0 }}
                              animate={{
                                width: `${Math.round(cat.f1 * 100)}%`,
                              }}
                              transition={{
                                duration: 0.65,
                                delay: idx * 0.05,
                                ease: EASE_FRESH,
                              }}
                              className="h-full rounded-full bg-[var(--brand)]"
                            />
                          </div>
                          <div className="flex items-center justify-between font-mono text-[10.5px] text-[var(--text-muted)]">
                            <span>
                              P {cat.precision.toFixed(2)} · R{" "}
                              {cat.recall.toFixed(2)}
                            </span>
                            <span>
                              TP {cat.tp} · FP {cat.fp} · FN {cat.fn}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {benchmarks.cuad_summary.failed_id && (
                    <p className="text-[11.5px] text-[var(--text-muted)]">
                      Note: 1 of 20 CUAD contracts (
                      <code className="font-mono">
                        {benchmarks.cuad_summary.failed_id}
                      </code>
                      ) failed during evaluation and is excluded from averages
                      (`results/cuad/summary.csv`).
                    </p>
                  )}
                </motion.div>
              )}

              {benchTab === "human" && benchmarks.human_vs_system && (
                <motion.div
                  key="bench-human"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.22, ease: EASE_FRESH }}
                  className="grid grid-cols-1 gap-5 lg:grid-cols-2"
                >
                  <div className="surface-inset rounded-xl p-5 space-y-4">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-bold text-[var(--text-primary)]">
                        {locale === "en"
                          ? "Review Speed per Contract"
                          : "Sözleşme Başına İnceleme Süresi"}
                      </h3>
                      <span className="rounded-full badge-safe px-2.5 py-0.5 font-mono text-[11px] font-bold">
                        {(
                          benchmarks.human_vs_system.human_avg_seconds /
                          Math.max(
                            0.1,
                            benchmarks.human_vs_system.system_avg_seconds
                          )
                        ).toFixed(1)}
                        × faster
                      </span>
                    </div>

                    <div className="space-y-3">
                      <div className="space-y-1">
                        <div className="flex justify-between text-xs">
                          <span className="font-medium text-[var(--text-secondary)]">
                            Human Reviewer (non-lawyer)
                          </span>
                          <span className="font-mono font-bold text-[var(--text-primary)]">
                            {benchmarks.human_vs_system.human_avg_seconds} s
                          </span>
                        </div>
                        <div className="h-3 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                          <motion.div
                            initial={{ width: 0 }}
                            animate={{ width: "100%" }}
                            transition={{ duration: 0.7, ease: EASE_FRESH }}
                            className="h-full rounded-full bg-slate-400"
                          />
                        </div>
                      </div>

                      <div className="space-y-1">
                        <div className="flex justify-between text-xs">
                          <span className="font-semibold text-[var(--brand)]">
                            ClauseGuard (Method A)
                          </span>
                          <span className="font-mono font-bold text-[var(--safe-solid)]">
                            {benchmarks.human_vs_system.system_avg_seconds} s
                          </span>
                        </div>
                        <div className="h-3 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                          <motion.div
                            initial={{ width: 0 }}
                            animate={{
                              width: `${Math.max(
                                5,
                                Math.round(
                                  (benchmarks.human_vs_system
                                    .system_avg_seconds /
                                    Math.max(
                                      1,
                                      benchmarks.human_vs_system
                                        .human_avg_seconds
                                    )) *
                                    100
                                )
                              )}%`,
                            }}
                            transition={{
                              duration: 0.7,
                              delay: 0.1,
                              ease: EASE_FRESH,
                            }}
                            className="h-full rounded-full bg-[var(--safe-solid)]"
                          />
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="surface-inset rounded-xl p-5 space-y-3">
                    <h3 className="text-sm font-bold text-[var(--text-primary)]">
                      {locale === "en"
                        ? `Clause Accuracy (${benchmarks.human_vs_system.contracts} Contracts · ${benchmarks.human_vs_system.clauses} Clauses)`
                        : `Madde Doğruluğu (${benchmarks.human_vs_system.contracts} Sözleşme · ${benchmarks.human_vs_system.clauses} Madde)`}
                    </h3>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-3.5">
                        <div className="text-[11px] font-medium text-[var(--text-muted)]">
                          Human Reviewer
                        </div>
                        <div className="mt-1 font-mono text-xl font-bold text-[var(--text-primary)]">
                          {benchmarks.human_vs_system.human_correct}/
                          {benchmarks.human_vs_system.clauses}
                        </div>
                        <div className="mt-1 text-[11px] text-[var(--text-muted)]">
                          Risky:{" "}
                          {benchmarks.human_vs_system.human_risky_found}/
                          {benchmarks.human_vs_system.risky_clauses} ·{" "}
                          {benchmarks.human_vs_system.human_false_alarms} false
                          alarm
                        </div>
                      </div>
                      <div className="rounded-xl badge-safe p-3.5">
                        <div className="text-[11px] font-semibold opacity-85">
                          ClauseGuard (Method A)
                        </div>
                        <div className="mt-1 font-mono text-xl font-bold">
                          {benchmarks.human_vs_system.system_correct}/
                          {benchmarks.human_vs_system.clauses}
                        </div>
                        <div className="mt-1 text-[11px] opacity-90">
                          Risky:{" "}
                          {benchmarks.human_vs_system.system_risky_found}/
                          {benchmarks.human_vs_system.risky_clauses} ·{" "}
                          {benchmarks.human_vs_system.system_false_alarms} false
                          alarms
                        </div>
                      </div>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      )}

      {/* Comparative Telemetry Panel (Active Contract) */}
      <div className="surface-card rounded-2xl p-6">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Cpu className="h-4.5 w-4.5 text-[var(--brand)]" />
            <h2 className="font-display text-base font-bold text-[var(--text-primary)]">
              {t.compare.telemetryTitle}
            </h2>
          </div>
          <span className="font-mono text-xs text-[var(--text-muted)]">
            Profile: gemini-3.5-flash-lite ($0.30/1M in · $2.50/1M out)
          </span>
        </div>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          {/* Latency */}
          <div className="surface-inset space-y-3 rounded-xl p-4">
            <div className="text-xs font-bold text-[var(--text-primary)]">
              End-to-End Latency (ms)
            </div>
            {methods.map((m) => {
              const run = analysis.methods[m];
              const pct = Math.round((run.latency_ms / maxLatency) * 100);
              return (
                <div key={m} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-mono font-semibold text-[var(--text-secondary)]">
                      Method {m}
                    </span>
                    <span className="font-mono font-semibold text-[var(--text-primary)]">
                      {run.latency_ms.toLocaleString("en-US")} ms
                    </span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${pct}%` }}
                      transition={{ duration: 0.7, ease: EASE_FRESH }}
                      className={cn(
                        "h-full rounded-full",
                        m === "A"
                          ? "bg-emerald-500"
                          : m === "B"
                            ? "bg-indigo-500"
                            : "bg-[var(--brand)]"
                      )}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {/* Tokens */}
          <div className="surface-inset space-y-3 rounded-xl p-4">
            <div className="text-xs font-bold text-[var(--text-primary)]">
              Token Footprint (Prompt + Completion)
            </div>
            {methods.map((m) => {
              const run = analysis.methods[m];
              const total = run.prompt_tokens + run.completion_tokens;
              const inPct = Math.round((run.prompt_tokens / maxTokens) * 100);
              const outPct = Math.round(
                (run.completion_tokens / maxTokens) * 100
              );
              return (
                <div key={m} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-mono font-semibold text-[var(--text-secondary)]">
                      Method {m}
                    </span>
                    <span className="font-mono font-semibold text-[var(--text-primary)]">
                      {total.toLocaleString("en-US")} tok
                    </span>
                  </div>
                  <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${inPct}%` }}
                      transition={{ duration: 0.7, ease: EASE_FRESH }}
                      className="h-full bg-[var(--brand)]"
                    />
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${outPct}%` }}
                      transition={{ duration: 0.7, delay: 0.08, ease: EASE_FRESH }}
                      className="h-full bg-emerald-500"
                    />
                  </div>
                </div>
              );
            })}
            <div className="flex items-center gap-4 pt-1 text-[11px] text-[var(--text-muted)]">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[var(--brand)]" />
                Prompt
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-emerald-500" />
                Completion
              </span>
            </div>
          </div>

          {/* Cost */}
          <div className="surface-inset space-y-3 rounded-xl p-4">
            <div className="text-xs font-bold text-[var(--text-primary)]">
              Cost per Agreement (USD)
            </div>
            {methods.map((m) => {
              const run = analysis.methods[m];
              const pct = Math.max(
                8,
                Math.round((run.estimated_cost_usd / maxCost) * 100)
              );
              return (
                <div key={m} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-mono font-semibold text-[var(--text-secondary)]">
                      Method {m}
                    </span>
                    <span className="font-mono font-semibold text-[var(--brand)]">
                      ${run.estimated_cost_usd.toFixed(5)}
                    </span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${pct}%` }}
                      transition={{ duration: 0.7, ease: EASE_FRESH }}
                      className="h-full rounded-full bg-amber-500"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Clause Consensus Matrix */}
      <div className="surface-card rounded-2xl overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-6 py-4">
          <div>
            <h2 className="font-display text-base font-bold text-[var(--text-primary)]">
              {t.compare.matrixTitle}
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Click any row to inspect verbatim grounding in the Contract Audit Studio.
            </p>
          </div>
          {divergenceCount > 0 && (
            <span className="inline-flex items-center gap-1.5 rounded-full badge-warn px-3 py-1 text-xs font-semibold">
              <AlertTriangle className="h-3.5 w-3.5" />
              {divergenceCount} Pipeline Divergence(s)
            </span>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-muted-card)] text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                <th className="px-6 py-3.5">Clause</th>
                <th className="px-4 py-3.5">Method A · Single Prompt</th>
                <th className="px-4 py-3.5">Method B · Checklist</th>
                <th className="px-4 py-3.5 text-[var(--brand)]">
                  Method C · Extractor + Critic
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {matrixRows.map((row) => (
                <tr
                  key={row.clauseId}
                  onClick={() => onInspectInStudio("C", row.clauseId)}
                  className={cn(
                    "transition-colors cursor-pointer hover:bg-[var(--bg-muted-card)]",
                    row.diverges && "bg-[var(--warn-soft)]/45"
                  )}
                >
                  <td className="px-6 py-3.5">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-[var(--text-primary)]">
                        {row.title}
                      </span>
                      {row.diverges && (
                        <span className="rounded-md badge-warn px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase">
                          Diverges
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 font-mono text-[10.5px] text-[var(--text-muted)]">
                      {row.clauseId}
                    </div>
                  </td>
                  {[row.a, row.b, row.c].map((cell, cIdx) => {
                    const isCleared =
                      cell?.critic_status === "rejected_false_positive";
                    const cat = cell?.risk_categories[0]
                      ? RISK_TAXONOMY[cell.risk_categories[0]]
                      : null;
                    return (
                      <td key={cIdx} className="px-4 py-3.5">
                        {cell?.is_risky ? (
                          <div className="inline-flex flex-col gap-1">
                            <span className="inline-flex items-center gap-1 rounded-full badge-risk px-2.5 py-0.5 text-[11px] font-semibold w-fit">
                              <ShieldAlert className="h-3 w-3" />
                              Flagged
                            </span>
                            {cat && (
                              <span className="text-[11px] text-[var(--text-muted)]">
                                {locale === "en" ? cat.short_en : cat.short_tr}
                              </span>
                            )}
                          </div>
                        ) : isCleared ? (
                          <span className="inline-flex items-center gap-1 rounded-full badge-critic px-2.5 py-0.5 text-[11px] font-semibold">
                            <ShieldCheck className="h-3 w-3" />
                            Critic Cleared
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full badge-safe px-2.5 py-0.5 text-[11px] font-semibold">
                            <CheckCircle2 className="h-3 w-3" />
                            Clear
                          </span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
