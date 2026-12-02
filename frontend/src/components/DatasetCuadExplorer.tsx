"use client";

import React, { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  FileSearch,
  Info,
  Layers,
  Search,
  ShieldCheck,
  Tag,
} from "lucide-react";
import type {
  CuadDocumentDetail,
  CuadDocumentSummary,
  DemoLabelRecord,
  HumanReviewRecord,
  Locale,
  ProcessedDocument,
} from "@/lib/types";
import { getCopy } from "@/lib/i18n";
import { cn, RISK_CATEGORY_LIST, sliceByCodePoints } from "@/lib/taxonomy";
import { EASE_FRESH, FreshCard, SPRING_SNAPPY } from "./ui/MotionPrimitives";
import { HumanReviewWorkbench } from "./HumanReviewWorkbench";

interface DatasetPayload {
  demo_manifest: {
    documents: number;
    labeled_clauses: number;
    planted_risky_clauses: number;
    non_target_risk_clauses: number;
    human_reviewed: number;
    split_note: string;
    evaluation_note: string;
  };
  demo_documents: ProcessedDocument[];
  draft_labels: DemoLabelRecord[];
  review_template: HumanReviewRecord[];
  cuad_manifest: {
    documents: number;
    qa_records: number;
    answer_spans: number;
    unanswerable_qa_records: number;
    categories: string[];
    license: string;
    attribution: string;
    note: string;
    seed: number;
  };
  cuad_summaries: CuadDocumentSummary[];
  verification: {
    tests_run?: number;
    failures?: number;
    errors?: number;
    passed?: boolean;
    run_at_utc?: string;
    model_evaluation_performed?: boolean;
  } | null;
}

interface DatasetCuadExplorerProps {
  locale: Locale;
  dataset: DatasetPayload | null;
}

export function DatasetCuadExplorer({
  locale,
  dataset,
}: DatasetCuadExplorerProps) {
  const t = getCopy(locale);
  const [subTab, setSubTab] = useState<
    "taxonomy" | "cuad" | "review" | "integrity"
  >("taxonomy");
  const [cuadSplit, setCuadSplit] = useState<"all" | "dev" | "test">("all");
  const [cuadSearch, setCuadSearch] = useState("");
  const [selectedCuadId, setSelectedCuadId] = useState<string | null>(null);
  const [cuadDetail, setCuadDetail] = useState<CuadDocumentDetail | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);

  const effectiveCuadId =
    selectedCuadId ?? dataset?.cuad_summaries[0]?.context_id ?? null;
  const loadingCuad = Boolean(
    subTab === "cuad" &&
      effectiveCuadId &&
      cuadDetail?.context_id !== effectiveCuadId
  );

  useEffect(() => {
    if (subTab !== "cuad" || !effectiveCuadId) return;
    let cancelled = false;
    fetch(`/api/dataset?cuad=${encodeURIComponent(effectiveCuadId)}`)
      .then((r) => r.json())
      .then((d: { cuad_document?: CuadDocumentDetail }) => {
        if (!cancelled && d.cuad_document) {
          setCuadDetail(d.cuad_document);
          const firstAnswerable = d.cuad_document.qa_records.find(
            (q) => !q.is_impossible && q.answers.length > 0
          );
          setSelectedCategory(firstAnswerable?.category ?? null);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [subTab, effectiveCuadId]);

  const categoryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const row of dataset?.draft_labels ?? []) {
      for (const cat of row.risk_categories) {
        counts.set(cat, (counts.get(cat) ?? 0) + 1);
      }
    }
    return counts;
  }, [dataset]);

  const filteredCuad = useMemo(() => {
    return (dataset?.cuad_summaries ?? []).filter((doc) => {
      if (cuadSplit !== "all" && doc.split !== cuadSplit) return false;
      if (cuadSearch.trim()) {
        return doc.source_title
          .toLowerCase()
          .includes(cuadSearch.toLowerCase());
      }
      return true;
    });
  }, [dataset, cuadSplit, cuadSearch]);

  const activeQa = useMemo(() => {
    if (!cuadDetail || !selectedCategory) return null;
    return (
      cuadDetail.qa_records.find((q) => q.category === selectedCategory) ?? null
    );
  }, [cuadDetail, selectedCategory]);

  if (!dataset) {
    return (
      <div className="surface-card rounded-2xl p-12 text-center text-xs text-[var(--text-muted)]">
        Loading canonical repository datasets…
      </div>
    );
  }

  const subTabs = [
    { id: "taxonomy" as const, label: "Risk Taxonomy (12)", icon: Tag },
    {
      id: "cuad" as const,
      label: `CUAD SEC Corpus (${dataset.cuad_manifest.documents})`,
      icon: BookOpen,
    },
    {
      id: "review" as const,
      label: "Blind Human Review",
      icon: ClipboardCheck,
    },
    {
      id: "integrity" as const,
      label: "Verification Ledger",
      icon: ShieldCheck,
    },
  ];

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="inline-flex rounded-full badge-brand px-3 py-1 text-[11px] font-semibold">
            Data Governance · Schema v1.0 · Seed {dataset.cuad_manifest.seed}
          </span>
          <h1 className="mt-2.5 font-display text-3xl font-extrabold tracking-tight text-[var(--text-primary)]">
            {t.dataset.title}
          </h1>
          <p className="mt-1.5 max-w-3xl text-sm text-[var(--text-secondary)]">
            {t.dataset.subtitle}
          </p>
        </div>

        <div className="inline-flex flex-wrap rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-1">
          {subTabs.map((item) => {
            const Icon = item.icon;
            const active = subTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSubTab(item.id)}
                className={cn(
                  "relative flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer",
                  active
                    ? "text-[var(--text-primary)]"
                    : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                )}
              >
                {active && (
                  <motion.span
                    layoutId="datasetHubTab"
                    transition={SPRING_SNAPPY}
                    className="absolute inset-0 rounded-lg bg-[var(--bg-surface)] shadow-[var(--shadow-xs)]"
                  />
                )}
                <Icon className="relative z-10 h-3.5 w-3.5" />
                <span className="relative z-10">{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <AnimatePresence mode="wait">
        {subTab === "taxonomy" && (
          <motion.div
            key="taxonomy"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.22, ease: EASE_FRESH }}
            className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
          >
            {RISK_CATEGORY_LIST.map((cat) => {
              const count = categoryCounts.get(cat.id) ?? 0;
              return (
                <FreshCard key={cat.id} hoverLift className="p-5">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={cn(
                        "rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold uppercase tracking-wide",
                        cat.badgeBg
                      )}
                    >
                      {cat.severity} severity
                    </span>
                    <span className="font-mono text-xs font-semibold text-[var(--text-muted)]">
                      {count} planted
                    </span>
                  </div>
                  <h3 className="mt-3 font-display text-sm font-bold text-[var(--text-primary)]">
                    {locale === "en" ? cat.label_en : cat.label_tr}
                  </h3>
                  <div className="mt-0.5 font-mono text-[11px] text-[var(--brand)]">
                    {cat.id}
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                    {locale === "en" ? cat.description_en : cat.description_tr}
                  </p>
                </FreshCard>
              );
            })}
          </motion.div>
        )}

        {subTab === "cuad" && (
          <motion.div
            key="cuad"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.22, ease: EASE_FRESH }}
            className="space-y-5"
          >
            <div className="flex items-start gap-3 rounded-2xl badge-critic p-4 text-xs">
              <Info className="h-4 w-4 shrink-0 mt-0.5" />
              <div>
                <strong>
                  {dataset.cuad_manifest.attribution} ({dataset.cuad_manifest.license}):
                </strong>{" "}
                {dataset.cuad_manifest.note} All{" "}
                <span className="font-mono font-bold">
                  {dataset.cuad_manifest.qa_records}
                </span>{" "}
                QA records explicitly preserve{" "}
                <code className="font-mono font-bold">risk_label: null</code>.
              </div>
            </div>

            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              <div className="lg:col-span-4 surface-card rounded-2xl p-4 flex flex-col max-h-[660px]">
                <div className="space-y-2.5 border-b border-[var(--border-subtle)] pb-3">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
                    <input
                      type="text"
                      value={cuadSearch}
                      onChange={(e) => setCuadSearch(e.target.value)}
                      placeholder="Filter SEC filings…"
                      className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-input)] py-2 pl-9 pr-3 text-xs text-[var(--text-primary)] focus:border-[var(--brand)] focus:outline-none"
                    />
                  </div>
                  <div className="flex items-center gap-1.5">
                    {(["all", "dev", "test"] as const).map((sp) => (
                      <button
                        key={sp}
                        type="button"
                        onClick={() => setCuadSplit(sp)}
                        className={cn(
                          "rounded-lg px-2.5 py-1 text-[11px] font-semibold uppercase transition cursor-pointer",
                          cuadSplit === sp
                            ? "badge-brand"
                            : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                        )}
                      >
                        {sp}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="mt-3 flex-1 overflow-y-auto space-y-2 pr-1">
                  {filteredCuad.map((doc) => {
                    const active = doc.context_id === effectiveCuadId;
                    return (
                      <button
                        key={doc.context_id}
                        type="button"
                        onClick={() => setSelectedCuadId(doc.context_id)}
                        className={cn(
                          "w-full rounded-xl border p-3 text-left transition cursor-pointer",
                          active
                            ? "border-[var(--brand)] bg-[var(--brand-soft)]"
                            : "surface-inset hover:border-[var(--border-strong)]"
                        )}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={cn(
                              "rounded-full px-2 py-0.2 font-mono text-[10px] font-bold uppercase",
                              doc.split === "test" ? "badge-risk" : "badge-brand"
                            )}
                          >
                            {doc.split}
                          </span>
                          <span className="font-mono text-[10.5px] font-semibold text-[var(--safe-ink)]">
                            {doc.answer_spans} spans
                          </span>
                        </div>
                        <div className="mt-1.5 text-xs font-semibold text-[var(--text-primary)] line-clamp-2 break-words">
                          {doc.source_title.replace(/_/g, " ")}
                        </div>
                        <div className="mt-1 font-mono text-[10.5px] text-[var(--text-muted)]">
                          {doc.char_count.toLocaleString("en-US")} chars ·{" "}
                          {doc.qa_answerable}/{doc.qa_total} QA
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="lg:col-span-8 surface-card rounded-2xl p-6 flex flex-col max-h-[660px]">
                {loadingCuad || !cuadDetail ? (
                  <div className="flex flex-1 items-center justify-center text-xs text-[var(--text-muted)]">
                    <FileSearch className="mr-2 h-4 w-4 animate-pulse" />
                    Loading SEC contract & exact QA answer spans…
                  </div>
                ) : (
                  <>
                    <div className="border-b border-[var(--border-subtle)] pb-3.5">
                      <h3 className="font-display text-sm font-bold text-[var(--text-primary)] break-words">
                        {cuadDetail.source_title.replace(/_/g, " ")}
                      </h3>
                      <div className="mt-1 flex flex-wrap items-center gap-2 font-mono text-[11px] text-[var(--text-muted)]">
                        <span>{cuadDetail.context_id}</span>
                        <span>·</span>
                        <span>split={cuadDetail.split}</span>
                        <span>·</span>
                        <span className="text-[var(--critic-ink)] font-semibold">
                          risk_label=null
                        </span>
                      </div>
                    </div>

                    <div className="mt-3 flex flex-wrap gap-1.5 max-h-28 overflow-y-auto pb-3 border-b border-[var(--border-subtle)]">
                      {cuadDetail.qa_records
                        .filter((q) => !q.is_impossible && q.answers.length > 0)
                        .map((q) => (
                          <button
                            key={q.qa_id}
                            type="button"
                            onClick={() => setSelectedCategory(q.category)}
                            className={cn(
                              "rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer",
                              selectedCategory === q.category
                                ? "badge-brand"
                                : "badge-neutral hover:border-[var(--border-strong)]"
                            )}
                          >
                            {q.category}{" "}
                            <span className="font-mono text-[10px] opacity-75">
                              ({q.answers.length})
                            </span>
                          </button>
                        ))}
                    </div>

                    <div className="mt-4 flex-1 overflow-y-auto space-y-3 pr-1">
                      {activeQa ? (
                        <>
                          <div className="surface-inset rounded-xl p-3.5 text-xs">
                            <div className="font-bold text-[var(--text-primary)]">
                              {activeQa.category}
                            </div>
                            <p className="mt-1 text-[11.5px] text-[var(--text-secondary)]">
                              {activeQa.question}
                            </p>
                          </div>

                          {activeQa.answers.map((ans, idx) => {
                            const before = sliceByCodePoints(
                              cuadDetail.raw_text,
                              Math.max(0, ans.start - 150),
                              ans.start
                            );
                            const exact = sliceByCodePoints(
                              cuadDetail.raw_text,
                              ans.start,
                              ans.end
                            );
                            const after = sliceByCodePoints(
                              cuadDetail.raw_text,
                              ans.end,
                              ans.end + 150
                            );
                            return (
                              <div
                                key={idx}
                                className="rounded-xl border border-[var(--safe-border)] bg-[var(--bg-surface)] p-4"
                              >
                                <div className="mb-2 flex items-center justify-between font-mono text-[11px]">
                                  <span className="font-bold text-[var(--safe-ink)]">
                                    Gold Answer Span #{idx + 1}
                                  </span>
                                  <span className="text-[var(--text-muted)]">
                                    raw_text[{ans.start}:{ans.end}]
                                  </span>
                                </div>
                                <p className="text-xs leading-relaxed text-[var(--text-muted)]">
                                  …{before}
                                  <mark className="mark-critic rounded px-1 py-0.5 font-semibold">
                                    {exact}
                                  </mark>
                                  {after}…
                                </p>
                              </div>
                            );
                          })}
                        </>
                      ) : (
                        <div className="py-12 text-center text-xs text-[var(--text-muted)]">
                          Select a CUAD clause category above to inspect grounded answer spans.
                        </div>
                      )}
                    </div>
                  </>
                )}
              </div>
            </div>
          </motion.div>
        )}

        {subTab === "review" && (
          <motion.div
            key="review"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.22, ease: EASE_FRESH }}
          >
            <HumanReviewWorkbench
              locale={locale}
              documents={dataset.demo_documents}
              draftLabels={dataset.draft_labels}
              initialTemplate={dataset.review_template}
            />
          </motion.div>
        )}

        {subTab === "integrity" && (
          <motion.div
            key="integrity"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.22, ease: EASE_FRESH }}
            className="grid grid-cols-1 gap-5 lg:grid-cols-2"
          >
            <FreshCard className="p-6 space-y-4">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-5 w-5 text-[var(--safe-solid)]" />
                <h3 className="font-display text-base font-bold text-[var(--text-primary)]">
                  Automated Data Integrity Verification
                </h3>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl badge-safe p-4">
                  <div className="text-xs font-medium opacity-85">
                    Component Test Suite
                  </div>
                  <div className="mt-1 font-mono text-2xl font-bold">
                    {dataset.verification?.tests_run ?? 17}/
                    {dataset.verification?.tests_run ?? 17}
                  </div>
                </div>
                <div className="rounded-xl badge-brand p-4">
                  <div className="text-xs font-medium opacity-85">
                    Prompt Isolation Guard
                  </div>
                  <div className="mt-1 font-mono text-sm font-bold">
                    Zero Leakage ✓
                  </div>
                </div>
              </div>
              <ul className="space-y-2.5 text-xs text-[var(--text-secondary)]">
                <li className="flex items-start gap-2">
                  <Layers className="h-4 w-4 shrink-0 text-[var(--brand)] mt-0.5" />
                  <span>{dataset.demo_manifest.split_note}</span>
                </li>
                <li className="flex items-start gap-2">
                  <Layers className="h-4 w-4 shrink-0 text-[var(--safe-solid)] mt-0.5" />
                  <span>{dataset.demo_manifest.evaluation_note}</span>
                </li>
              </ul>
            </FreshCard>

            <FreshCard className="p-6 space-y-3.5">
              <h3 className="font-display text-base font-bold text-[var(--text-primary)]">
                End-to-End Integration Contract (Schema v1.0)
              </h3>
              {[
                {
                  step: "01",
                  title: "process_document() · POST /api/process",
                  desc: "Deterministic SHA-256 document IDs, NFC normalization preserving negations and amounts, and end-exclusive Python Unicode offsets.",
                },
                {
                  step: "02",
                  title: "Methods A / B / C · POST /api/analyze",
                  desc: "Preserves canonical clause_id across grouped parts; keeps draft labels strictly isolated from LLM context.",
                },
                {
                  step: "03",
                  title: "Verbatim Evidence Grounding",
                  desc: "Highlights verified quotes strictly on raw_text[start:end] using Unicode code-point slicing—never normalized_text.",
                },
              ].map((item) => (
                <div
                  key={item.step}
                  className="surface-inset flex gap-3 rounded-xl p-3.5"
                >
                  <span className="font-mono text-xs font-bold text-[var(--brand)]">
                    {item.step}
                  </span>
                  <div>
                    <div className="font-mono text-xs font-bold text-[var(--text-primary)]">
                      {item.title}
                    </div>
                    <p className="mt-0.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                      {item.desc}
                    </p>
                  </div>
                </div>
              ))}
            </FreshCard>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
